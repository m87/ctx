package server

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/m87/ctx/bootstrap"
	"github.com/m87/ctx/core"
	"github.com/m87/ctx/cql"
	"github.com/stretchr/testify/require"
)

func TestQueryHandlerReturnsWorkspaceContexts(t *testing.T) {
	manager := newQueryTestManager(t)
	mux := http.NewServeMux()
	registerQueryHandler(mux, manager)

	request := httptest.NewRequest(
		http.MethodPost,
		"/result",
		bytes.NewBufferString(`{"workspaceId":"workspace-1","query":"  "}`),
	)
	response := httptest.NewRecorder()
	mux.ServeHTTP(response, request)

	require.Equal(t, http.StatusOK, response.Code)
	var result core.ContextQueryResult
	require.NoError(t, json.NewDecoder(response.Body).Decode(&result))
	contexts := result.Contexts
	require.Len(t, contexts, 2)
	require.ElementsMatch(
		t,
		[]string{"Active", "Archived"},
		[]string{contexts[0].Name, contexts[1].Name},
	)
}

func TestQueryHandlerValidatesRequest(t *testing.T) {
	manager := newQueryTestManager(t)
	mux := http.NewServeMux()
	registerQueryHandler(mux, manager)

	request := httptest.NewRequest(http.MethodPost, "/result", bytes.NewBufferString(`{`))
	response := httptest.NewRecorder()
	mux.ServeHTTP(response, request)

	require.Equal(t, http.StatusBadRequest, response.Code)
	var body ErrorResponse
	require.NoError(t, json.NewDecoder(response.Body).Decode(&body))
	require.Equal(t, "INVALID_REQUEST_BODY", body.Code)
}

func TestQueryHandlerReturnsInvalidQueryError(t *testing.T) {
	manager := newQueryTestManager(t)

	mux := http.NewServeMux()
	registerQueryHandler(mux, manager)

	request := httptest.NewRequest(
		http.MethodPost,
		"/result",
		bytes.NewBufferString(`{"workspaceId":"workspace-1","query":"text ~ \"x\" and"}`),
	)
	response := httptest.NewRecorder()
	mux.ServeHTTP(response, request)

	require.Equal(t, http.StatusBadRequest, response.Code)
	var body ErrorResponse
	require.NoError(t, json.NewDecoder(response.Body).Decode(&body))
	require.Equal(t, "INVALID_QUERY", body.Code)
	require.Equal(t, "invalid context query: 1:15: expected predicate, got end of query", body.Description)
}

func TestQueryResultReturnsWorkspaceContextsAndSummary(t *testing.T) {
	manager := newQueryTestManager(t)
	start := time.Date(2026, time.September, 7, 9, 0, 0, 0, time.UTC)
	end := start.Add(30 * time.Minute)
	_, err := manager.IntervalRepository.Save(&core.Interval{
		Id:          "interval-1",
		ContextId:   "context-1",
		WorkspaceId: "workspace-1",
		Start:       &start,
		End:         &end,
		Duration:    30 * time.Minute,
		Status:      "completed",
	})
	require.NoError(t, err)
	server := NewServer(manager, nil)

	path := "/api/query/result"
	request := httptest.NewRequest(
		http.MethodPost,
		path,
		bytes.NewBufferString(`{"workspaceId":"workspace-1","query":"archived = false"}`),
	)
	response := httptest.NewRecorder()
	server.Handler().ServeHTTP(response, request)

	require.Equal(t, http.StatusOK, response.Code)
	var result core.ContextQueryResult
	require.NoError(t, json.NewDecoder(response.Body).Decode(&result))
	require.Equal(t, "workspace-1", result.WorkspaceId)
	require.Equal(t, "archived = false", result.Query)
	require.Len(t, result.Contexts, 1)
	require.Equal(t, "Active", result.Contexts[0].Name)
	require.Equal(t, int64(30*time.Minute), result.TotalDuration)
	require.Equal(t, 1, result.TotalSessions)
}

func TestQueryResultErrors(t *testing.T) {
	path := "/api/query/result"
	manager := newQueryTestManager(t)
	server := NewServer(manager, nil)
	for _, tc := range []struct{ workspace, query, code, description string }{
		{"", "", "MISSING_WORKSPACE_ID", "Missing workspace ID"},
		{"workspace-1", `text ~ "x" and`, "INVALID_QUERY", "invalid context query: 1:15: expected predicate, got end of query"},
		{"workspace-1", strings.Repeat("Ł", 8001), "QUERY_TOO_LONG", "context query exceeds 8000 characters"},
	} {
		t.Run(path+"/"+tc.code, func(t *testing.T) {
			body, err := json.Marshal(queryRequest{WorkspaceId: tc.workspace, Query: tc.query})
			require.NoError(t, err)
			response := httptest.NewRecorder()
			server.Handler().ServeHTTP(response, httptest.NewRequest(http.MethodPost, path, bytes.NewReader(body)))
			require.Equal(t, http.StatusBadRequest, response.Code)
			var result ErrorResponse
			require.NoError(t, json.NewDecoder(response.Body).Decode(&result))
			require.Equal(t, tc.code, result.Code)
			require.Equal(t, tc.description, result.Description)
		})
	}
	manager.QueryInterpreter = &core.DefaultContextQueryInterpreter{}
	response := httptest.NewRecorder()
	server.Handler().ServeHTTP(response, httptest.NewRequest(http.MethodPost, path, strings.NewReader(`{"workspaceId":"workspace-1","query":"name = x"}`)))
	require.Equal(t, http.StatusInternalServerError, response.Code)
	require.Contains(t, response.Body.String(), "FAILED_TO_QUERY_CONTEXTS")
}

func TestQueryRoutesRemovedWithoutExecuting(t *testing.T) {
	manager := newQueryTestManager(t)
	interpreter := &locationRecordingInterpreter{}
	manager.QueryInterpreter = interpreter
	server := NewServer(manager, nil)

	for _, path := range []string{"/api/query", "/api/query/", "/query", "/query/", "/query/result", "/query/saved"} {
		t.Run(path, func(t *testing.T) {
			request := httptest.NewRequest(
				http.MethodPost,
				path,
				bytes.NewBufferString(`{"workspaceId":"workspace-1","query":""}`),
			)
			response := httptest.NewRecorder()
			server.Handler().ServeHTTP(response, request)

			require.Equal(t, http.StatusNotFound, response.Code)
			require.Empty(t, interpreter.locations)
		})
	}
}

func newQueryTestManager(t *testing.T) *core.ContextManager {
	t.Helper()
	manager := bootstrap.NewTestContextManager(time.Now())
	_, err := manager.WorkspaceRepository.Save(&core.Workspace{Id: "workspace-1", Name: "Workspace"})
	require.NoError(t, err)
	_, err = manager.WorkspaceRepository.Save(&core.Workspace{Id: "workspace-2", Name: "Other"})
	require.NoError(t, err)
	_, err = manager.ContextRepository.Save(&core.Context{
		Id:          "context-1",
		Name:        "Active",
		WorkspaceId: "workspace-1",
	})
	require.NoError(t, err)
	_, err = manager.ContextRepository.Save(&core.Context{
		Id:          "context-2",
		Name:        "Archived",
		WorkspaceId: "workspace-1",
		Archived:    true,
	})
	require.NoError(t, err)
	_, err = manager.ContextRepository.Save(&core.Context{
		Id:          "context-3",
		Name:        "Other workspace",
		WorkspaceId: "workspace-2",
	})
	require.NoError(t, err)
	return manager
}

type locationRecordingInterpreter struct {
	locations []string
}

func (i *locationRecordingInterpreter) Interpret(_ string, env cql.QueryEnv) (*core.ContextSQLQuery, error) {
	i.locations = append(i.locations, env.Location.String())
	return &core.ContextSQLQuery{}, nil
}

func TestQueryRoutesPassClientTimeZoneToInterpreter(t *testing.T) {
	manager := newQueryTestManager(t)
	interpreter := &locationRecordingInterpreter{}
	manager.QueryInterpreter = interpreter
	server := NewServer(manager, nil)
	request := httptest.NewRequest(http.MethodPost, "/api/query/result", bytes.NewBufferString(`{"workspaceId":"workspace-1","query":"start >= 2026-03-01","timeZone":"Europe/Warsaw"}`))
	response := httptest.NewRecorder()

	server.Handler().ServeHTTP(response, request)

	require.Equal(t, http.StatusOK, response.Code)
	require.Equal(t, []string{"Europe/Warsaw"}, interpreter.locations)
}

func TestQueryRoutesDefaultMissingTimeZoneToUTC(t *testing.T) {
	manager := newQueryTestManager(t)
	interpreter := &locationRecordingInterpreter{}
	manager.QueryInterpreter = interpreter
	server := NewServer(manager, nil)
	request := httptest.NewRequest(
		http.MethodPost,
		"/api/query/result",
		bytes.NewBufferString(`{"workspaceId":"workspace-1","query":"name = x"}`),
	)
	response := httptest.NewRecorder()

	server.Handler().ServeHTTP(response, request)

	require.Equal(t, http.StatusOK, response.Code)
	require.Equal(t, []string{"UTC"}, interpreter.locations)
}

func TestQueryRoutesRejectInvalidTimeZone(t *testing.T) {
	manager := newQueryTestManager(t)
	interpreter := &locationRecordingInterpreter{}
	manager.QueryInterpreter = interpreter
	server := NewServer(manager, nil)
	request := httptest.NewRequest(http.MethodPost, "/api/query/result", bytes.NewBufferString(`{"workspaceId":"workspace-1","query":"name = x","timeZone":"Mars/Olympus"}`))
	response := httptest.NewRecorder()

	server.Handler().ServeHTTP(response, request)

	require.Equal(t, http.StatusBadRequest, response.Code)
	var body ErrorResponse
	require.NoError(t, json.NewDecoder(response.Body).Decode(&body))
	require.Equal(t, "INVALID_TIME_ZONE", body.Code)
	require.Equal(t, `invalid time zone "Mars/Olympus"`, body.Description)
	require.Empty(t, interpreter.locations)
}

func TestQueryResultCountsRunningSessionAtQueryTime(t *testing.T) {
	now := time.Date(2026, 3, 31, 12, 0, 0, 0, time.UTC)
	manager := bootstrap.NewTestContextManager(now)
	_, err := manager.WorkspaceRepository.Save(&core.Workspace{Id: "w"})
	require.NoError(t, err)
	_, err = manager.ContextRepository.Save(&core.Context{Id: "deep", Name: "Deep work", WorkspaceId: "w"})
	require.NoError(t, err)
	running := now.Add(-14 * time.Hour)
	completed := running.Add(-30 * time.Minute)
	for _, interval := range []*core.Interval{
		{Start: &completed, End: &running, Duration: 30 * time.Minute, Status: "completed"},
		{Start: &running, End: &running, Duration: time.Second, Status: "active"},
	} {
		interval.ContextId = "deep"
		interval.WorkspaceId = "w"
		_, err = manager.IntervalRepository.Save(interval)
		require.NoError(t, err)
	}
	handler := NewServer(manager, nil).Handler()
	for _, q := range []string{"duration < 1h", "duration > 1h", "sessions = 2", "duration = 14h30m", "(session.start >= -14h and session.duration > 1h)"} {
		t.Run(q, func(t *testing.T) {
			body, err := json.Marshal(queryRequest{WorkspaceId: "w", Query: q})
			require.NoError(t, err)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, httptest.NewRequest(http.MethodPost, "/api/query/result", bytes.NewReader(body)))
			require.Equal(t, http.StatusOK, response.Code, response.Body.String())
			var result core.ContextQueryResult
			require.NoError(t, json.Unmarshal(response.Body.Bytes(), &result))
			if q == "duration < 1h" {
				require.Empty(t, result.Contexts)
				require.Zero(t, result.TotalDuration)
				return
			}
			require.Len(t, result.Contexts, 1)
			require.Equal(t, "Deep work", result.Contexts[0].Name)
			require.Equal(t, int64(14*time.Hour+30*time.Minute), result.TotalDuration)
			require.Len(t, result.ContextStats, 1)
			require.Equal(t, time.Duration(result.TotalDuration), result.ContextStats[0].Duration)
			require.Equal(t, 2, result.TotalSessions)
		})
	}
}
