package bootstrap

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/m87/ctx/core"
	"github.com/stretchr/testify/require"
)

func TestQueryWorkspaceContextsFiltersWithSQLite(t *testing.T) {
	now := time.Date(2026, 3, 31, 12, 0, 0, 0, time.UTC)
	manager := NewTestContextManager(now)
	_, err := manager.WorkspaceRepository.Save(&core.Workspace{Id: "w", Name: "Workspace"})
	require.NoError(t, err)
	for _, c := range []*core.Context{
		{Id: "a", Name: "Łódź", Status: "inactive", WorkspaceId: "w", Tags: []*core.Tag{{Name: "bug"}}},
		{Id: "b", Name: "Kraków", Status: "inactive", WorkspaceId: "w"},
		{Id: "x", Name: "łódź", Status: "inactive", WorkspaceId: "other"},
	} {
		_, err := manager.ContextRepository.Save(c)
		require.NoError(t, err)
	}

	start := now.Add(-2 * time.Hour)
	_, err = manager.IntervalRepository.Save(&core.Interval{Id: "i", WorkspaceId: "w", ContextId: "a", Start: &start, End: &now, Duration: 2 * time.Hour, Status: "completed"})
	require.NoError(t, err)
	runningStart := now.Add(-time.Hour)
	_, err = manager.IntervalRepository.Save(&core.Interval{Id: "running", WorkspaceId: "w", ContextId: "b", Start: &runningStart, Status: "active"})
	require.NoError(t, err)
	clock := &advancingQueryClock{next: now}
	manager.TimeProvider = clock
	result, err := manager.QueryWorkspaceContexts("w", "duration = 1h", "UTC")
	require.NoError(t, err)
	require.Len(t, result.Contexts, 1)
	require.Equal(t, "b", result.Contexts[0].Id)
	require.Equal(t, int64(time.Hour), result.TotalDuration)
	require.Equal(t, 1, clock.calls)
	manager.TimeProvider = NewTestTimeProvider(now)
	idle, err := manager.QueryWorkspaceContexts("w", "sessions = 0", "UTC")
	require.NoError(t, err)
	require.Empty(t, idle.Contexts)
	require.Zero(t, idle.TotalSessions)
	require.Zero(t, idle.TotalDuration)
	for _, query := range []string{"name = 'ŁÓDŹ' or label = BUG", "label in (BUG, urgent)", "duration > 1h", "(session.start >= -2h and session.duration > 1h)"} {
		t.Run(query, func(t *testing.T) {
			result, err := manager.QueryWorkspaceContexts("w", query, "Europe/Warsaw")
			require.NoError(t, err)
			require.Len(t, result.Contexts, 1)
			require.Equal(t, "a", result.Contexts[0].Id)
		})
	}
}

type advancingQueryClock struct {
	next  time.Time
	calls int
}

func (c *advancingQueryClock) Now() time.Time {
	now := c.next
	c.next = now.Add(24 * time.Hour)
	c.calls++
	return now
}

func TestDashboardFiltersIntersectAtEvaluationTimeOnSQLite(t *testing.T) {
	now := time.Date(2026, 3, 30, 22, 30, 0, 0, time.UTC)
	manager := NewTestContextManager(now)
	_, err := manager.WorkspaceRepository.Save(&core.Workspace{Id: "w", Name: "Workspace"})
	require.NoError(t, err)
	for _, tc := range []struct {
		id       string
		archived bool
		end      time.Time
	}{
		{"both", false, now}, {"dashboard", false, now.Add(-time.Minute)}, {"widget", true, now},
	} {
		_, err := manager.ContextRepository.Save(&core.Context{Id: tc.id, Name: tc.id, WorkspaceId: "w", Archived: tc.archived})
		require.NoError(t, err)
		start := tc.end.Add(-10 * time.Minute)
		_, err = manager.IntervalRepository.Save(&core.Interval{Id: tc.id, ContextId: tc.id, WorkspaceId: "w", Start: &start, End: &tc.end, Duration: 10 * time.Minute, Status: "completed"})
		require.NoError(t, err)
	}
	start := now.Add(-15 * time.Minute)
	_, err = manager.ContextRepository.Save(&core.Context{Id: "running", WorkspaceId: "w"})
	require.NoError(t, err)
	_, err = manager.IntervalRepository.Save(&core.Interval{ContextId: "running", WorkspaceId: "w", Status: "active", Start: &start})
	require.NoError(t, err)
	clock := &advancingQueryClock{next: now}
	manager.TimeProvider = clock
	definition := json.RawMessage(`{
		"version":1,"query":"archived = false and end <= now and start >= 2026-03-31",
		"widgets":[{"id":"metric","type":"kpi","layout":{"x":0,"y":0,"width":4,"height":3},"query":"end = now",
		"properties":{"title":"Time","description":"","metric":"duration.sum","period":"today","startDate":"","endDate":"","projectId":"","contextId":"","tag":"","archived":"include","includeRunning":true,"format":"duration","precision":0}}]
	}`)
	result, err := manager.EvaluateDashboard(core.DashboardEvaluationRequest{WorkspaceID: "w", Definition: definition, TimeZone: "Europe/Warsaw"})
	require.NoError(t, err)
	require.Empty(t, result.Widgets["metric"].Error)
	require.NotNil(t, result.Widgets["metric"].Value)
	require.Equal(t, float64((25 * time.Minute).Milliseconds()), *result.Widgets["metric"].Value)
	require.Equal(t, now, result.AsOf)
	require.Equal(t, 1, clock.calls)
}
