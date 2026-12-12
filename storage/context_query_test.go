package storage

import (
	"strings"
	"testing"
	"time"

	"github.com/m87/ctx/core"
	"github.com/m87/ctx/cql"
	"github.com/stretchr/testify/require"
)

func TestContextQueryIntervalRepresentation(t *testing.T) {
	storage, err := CreateTestInMemoryStorage()
	require.NoError(t, err)
	start := time.Date(2026, 3, 31, 12, 0, 0, 0, time.UTC)
	end := start.Add(time.Second + 123456780*time.Nanosecond)
	id, err := NewIntervalRepository(storage.DB).Save(&core.Interval{
		Start: &start, End: &end, Duration: end.Sub(start), Status: "inactive",
		ContextId: "c", WorkspaceId: "w",
	})
	require.NoError(t, err)
	var startText, endText, status, startType, endType, durationType string
	var duration int64
	err = storage.DB.Raw(`SELECT CAST(start AS TEXT), CAST("end" AS TEXT), duration, status,
		typeof(start), typeof("end"), typeof(duration) FROM intervals WHERE id = ?`, id).
		Row().Scan(&startText, &endText, &duration, &status, &startType, &endType, &durationType)
	require.NoError(t, err)
	require.Equal(t, "2026-03-31T12:00:00.000000000Z", startText)
	require.Equal(t, "2026-03-31T12:00:01.123456780Z", endText)
	require.Equal(t, int64(1123456780), duration)
	require.Equal(t, "inactive", status)
	require.Equal(t, []string{"text", "text", "integer"}, []string{startType, endType, durationType})
}

var compilerNow = time.Date(2026, 3, 31, 12, 0, 0, 0, time.UTC)

func compileTestQuery(t *testing.T, input string) *core.ContextSQLQuery {
	t.Helper()
	root, err := cql.ParseQuery(input)
	require.NoError(t, err)
	check, err := cql.Check(root)
	require.NoError(t, err)
	values, err := cql.Resolve(check, cql.QueryEnv{Now: compilerNow})
	require.NoError(t, err)
	q, err := NewContextQueryCompiler().Compile(root, check, values, compilerNow)
	require.NoError(t, err)
	require.Empty(t, q.WorkspaceId)
	require.Equal(t, strings.Count(q.WhereClause, "?"), len(q.Arguments))
	return q
}

func TestContextQueryComparisonOperators(t *testing.T) {
	storage, err := CreateTestInMemoryStorage()
	require.NoError(t, err)
	contexts := NewContextRepository(storage.DB)
	for _, id := range []string{"with", "without"} {
		_, err := contexts.Save(&core.Context{Id: id, WorkspaceId: "w"})
		require.NoError(t, err)
	}
	end := compilerNow.Add(time.Second)
	_, err = NewIntervalRepository(storage.DB).Save(&core.Interval{ContextId: "with", WorkspaceId: "w", Start: &compilerNow, End: &end, Duration: time.Second, Status: "inactive"})
	require.NoError(t, err)
	for _, tc := range []struct {
		field, literal      string
		zeroWithoutSessions bool
	}{
		{"start", "now", false}, {"end", "2026-03-31T12:00:01Z", false}, {"duration", "1s", true}, {"sessions", "1", true},
		{"session.start", "now", false}, {"session.end", "2026-03-31T12:00:01Z", false}, {"session.duration", "1s", false},
		{"min(session.duration)", "1s", false}, {"max(session.duration)", "1s", false}, {"sum(session.duration)", "1s", false}, {"mean(session.duration)", "1s", false},
	} {
		for _, op := range []string{"=", "!=", "<", "<=", ">", ">="} {
			input := tc.field + " " + op + " " + tc.literal
			t.Run(input, func(t *testing.T) {
				q := compileTestQuery(t, input)
				q.WorkspaceId = "w"
				rows, err := contexts.Query(q)
				require.NoError(t, err)
				var expected, ids []string
				if op == "=" || op == "<=" || op == ">=" {
					expected = append(expected, "with")
				}
				if tc.zeroWithoutSessions && (op == "!=" || op == "<" || op == "<=") {
					expected = append(expected, "without")
				}
				for _, row := range rows {
					ids = append(ids, row.Id)
				}
				require.ElementsMatch(t, expected, ids)
			})
		}
	}
}

func TestContextQueryInvalidInput(t *testing.T) {
	compiler := NewContextQueryCompiler()
	empty, err := compiler.Compile(nil, nil, nil, compilerNow)
	require.NoError(t, err)
	require.Equal(t, &core.ContextSQLQuery{}, empty)
	for _, tc := range []struct {
		name   string
		change func(*cql.AstNode, cql.Values)
	}{
		{"unknown field", func(n *cql.AstNode, _ cql.Values) { n.Children[0].Token.Value = "arbitrary" }},
		{"unknown operator", func(n *cql.AstNode, _ cql.Values) { n.Token.Value = "arbitrary" }},
		{"missing value", func(n *cql.AstNode, v cql.Values) { delete(v, n.Children[1]) }},
		{"unexpected node", func(n *cql.AstNode, _ cql.Values) { n.Type = cql.AstNodeTypeRoot }},
		{"missing child", func(n *cql.AstNode, _ cql.Values) { n.Children[0] = nil }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			n, err := cql.ParseQuery("name = hello")
			require.NoError(t, err)
			check, err := cql.Check(n)
			require.NoError(t, err)
			values, err := cql.Resolve(check, cql.QueryEnv{Now: compilerNow})
			require.NoError(t, err)
			tc.change(n, values)
			query, err := compiler.Compile(n, check, values, compilerNow)
			require.Error(t, err)
			require.Nil(t, query)
		})
	}
}

func TestContextQuerySQLShape(t *testing.T) {
	for _, tc := range []struct {
		input, sql string
		args       []any
	}{
		{"", "", nil},
		{"name = 'ŁÓDŹ'", "(ctx_lower(COALESCE(contexts.name, '')) = ?)", []any{"łódź"}},
		{"description ~ '50%_'", `(ctx_lower(COALESCE(contexts.description, '')) LIKE ? ESCAPE '\')`, []any{`%50\%\_%`}},
		{"archived = false", "(contexts.archived = ?)", []any{false}},
		{"status not in (inactive, active)", "(NOT (ctx_lower(COALESCE(contexts.status, '')) IN (?, ?)))", []any{"inactive", "active"}},
		{"label != red", "(NOT (EXISTS (SELECT 1 FROM context_tags ct JOIN tag t ON t.id = ct.tag_id WHERE ct.context_id = contexts.id AND ctx_lower(COALESCE(t.name, '')) = ?)))", []any{"red"}},
		{"session.end = now", `(EXISTS (SELECT 1 FROM intervals i WHERE i.context_id = contexts.id AND i.workspace_id = contexts.workspace_id AND (COALESCE((CASE WHEN i.status = 'active' THEN ? ELSE i."end" END = ?), 0))))`, []any{formatInstant(compilerNow), "2026-03-31T12:00:00.000000000Z"}},
		{"session.start = now", `(EXISTS (SELECT 1 FROM intervals i WHERE i.context_id = contexts.id AND i.workspace_id = contexts.workspace_id AND (COALESCE((i.start = ?), 0))))`, []any{"2026-03-31T12:00:00.000000000Z"}},
		{"end = now", `(COALESCE(((SELECT MAX(CASE WHEN i.status = 'active' THEN ? ELSE i."end" END) FROM intervals i WHERE i.context_id = contexts.id AND i.workspace_id = contexts.workspace_id) = ?), 0))`, []any{formatInstant(compilerNow), "2026-03-31T12:00:00.000000000Z"}},
		{"start = now", `(COALESCE(((SELECT MIN(i.start) FROM intervals i WHERE i.context_id = contexts.id AND i.workspace_id = contexts.workspace_id) = ?), 0))`, []any{"2026-03-31T12:00:00.000000000Z"}},
		{"(not session.duration > 1h)", "(EXISTS (SELECT 1 FROM intervals i WHERE i.context_id = contexts.id AND i.workspace_id = contexts.workspace_id AND (NOT (COALESCE((CASE WHEN i.status = 'active' THEN ctx_elapsed(i.start, ?) ELSE i.duration END > ?), 0)))))", []any{formatInstant(compilerNow), int64(time.Hour)}},
	} {
		t.Run(tc.input, func(t *testing.T) {
			q := compileTestQuery(t, tc.input)
			require.Equal(t, tc.sql, q.WhereClause)
			require.Equal(t, tc.args, q.Arguments)
		})
	}
}

func TestContextQueryMatches(t *testing.T) {
	storage, err := CreateTestInMemoryStorage()
	require.NoError(t, err)
	projects := NewProjectRepository(storage.DB)
	for _, p := range []*core.Project{
		{Id: "parent", Name: "Parent", WorkspaceId: "w"},
		{Id: "p123", Name: "Gdańsk", WorkspaceId: "w", ParentId: "parent"},
		{Id: "foreign", Name: "Foreign", WorkspaceId: "other"},
	} {
		_, err := projects.Save(p)
		require.NoError(t, err)
	}
	contexts := NewContextRepository(storage.DB)
	for _, c := range []*core.Context{
		{Id: "a", Name: "łódź", Description: `50%_\off`, Status: "active", Archived: true, Project: &core.ProjectMetadata{Id: "p123"}, Tags: []*core.Tag{{Name: "red"}, {Name: "Blue"}}, WorkspaceId: "w"},
		{Id: "b", Name: "blank", Status: "inactive", WorkspaceId: "w"},
		{Id: "c", Name: "other", Description: "500xoff", Status: "inactive", Project: &core.ProjectMetadata{Id: "foreign"}, WorkspaceId: "w"},
		{Id: "x", Name: "blank", Status: "active", WorkspaceId: "other"},
	} {
		_, err := contexts.Save(c)
		require.NoError(t, err)
	}
	intervals := NewIntervalRepository(storage.DB)
	save := func(id, workspace, status string, start time.Time, d time.Duration) {
		t.Helper()
		end := start.Add(d)
		_, err := intervals.Save(&core.Interval{ContextId: id, WorkspaceId: workspace, Start: &start, End: &end, Duration: d, Status: status})
		require.NoError(t, err)
	}
	save("a", "w", "inactive", compilerNow.AddDate(0, 0, -8), 2*time.Hour)
	save("a", "w", "inactive", compilerNow, time.Second)
	save("a", "w", "active", compilerNow.AddDate(0, 0, -20), 24*time.Hour)
	save("b", "w", "active", compilerNow, 24*time.Hour)
	save("b", "other", "inactive", compilerNow, 24*time.Hour)
	start := compilerNow.Add(time.Nanosecond).In(time.FixedZone("CEST", 2*3600))
	save("c", "w", "inactive", start, time.Second)
	save("c", "w", "inactive", compilerNow.Add(2*time.Nanosecond), time.Second+time.Nanosecond)
	for _, tc := range []struct{ input, ids string }{
		{"", "abc"},
		{"NAME = 'ŁÓDŹ'", "a"},
		{"name = Lodz", ""},
		{"name != 'ŁÓDŹ'", "bc"},
		{"name ~ 'ÓD'", "a"},
		{"description = ''", "b"},
		{"description != ''", "ac"},
		{`description ~ "%_\\"`, "a"},
		{`name = "x') OR 1=1 --"`, ""},
		{"name = other or name = blank", "bc"},
		{"text = gdańsk", "a"},
		{"text = blue", "a"},
		{"text = blank", "b"},
		{"text = '500xoff'", "c"},
		{"text = p123", ""},
		{"text != blue", "bc"},
		{"text ~ DAŃ", "a"},
		{"label = blue", "a"},
		{"label != red", "bc"},
		{"label ~ lu", "a"},
		{"label in (green, RED)", "a"},
		{"label not in (blue, green)", "bc"},
		{"project = GDAŃSK", "a"},
		{"project = P123", "a"},
		{"project = parent", ""},
		{"project = foreign", ""},
		{"project != p123", "bc"},
		{"project ~ '12'", "a"},
		{"project in (xyz,Gdańsk)", "a"},
		{"project not in (P123, xyz)", "bc"},
		{"status = active", "a"},
		{"status != active", "bc"},
		{"status in (active,inactive)", "abc"},
		{"status not in (active)", "bc"},
		{"archived = true", "a"},
		{"archived != true", "bc"},
		{"start = -8d", ""},
		{"start != -8d", "abc"},
		{"not start != -8d", ""},
		{"end > now", "ac"},
		{"end = 2026-03-31T12:00:01Z", "a"},
		{"end <= 2026-03-31T12:00:01Z", "ab"},
		{"start = 2026-03-31T12:00:00.000000001Z", "c"},
		{"start > 2026-03-31T12:00:00.000000001Z", ""},
		{"session.start = 2026-03-31T14:00:00.000000001+02:00", "c"},
		{"session.end = 2026-03-31T12:00:01.000000001Z", "c"},
		{"session.end < 2026-03-31T12:00:01.000000001Z", "ab"},
		{"duration = 0", "b"},
		{"duration > 2h", "a"},
		{"sessions = 0", ""},
		{"sessions >= 2", "ac"},
		{"sessions = 3 and max(session.duration) = 480h", "a"},
		{"(session.start >= -21d and session.duration > 24h)", "a"},
		{"sessions = 1 and end = now and session.end = now", "b"},
		{"sum(session.duration) = 0", "b"},
		{"not sum(session.duration) = 0", "ac"},
		{"sum(session.duration) != 0", "ac"},
		{"MIN(SESSION.DURATION) = 1s", "ac"},
		{"max(session.duration) = 2h", ""},
		{"mean(session.duration) > 1s", "ac"},
		{"mean(session.duration) < 2s", "bc"},
		{"session.start >= -7d and session.duration > 1h", "a"},
		{"(session.start >= -7d and session.duration > 1h)", ""},
		{"((session.start >= -7d) and session.duration > 1h)", ""},
		{"not session.duration > 1h", "bc"},
		{"(not session.duration > 1h)", "abc"},
		{"session.duration != 1s", "abc"},
		{"session.end >= now", "abc"},
	} {
		t.Run(tc.input, func(t *testing.T) {
			q := compileTestQuery(t, tc.input)
			q.WorkspaceId = "w"
			rows, err := contexts.Query(q)
			require.NoError(t, err)
			ids := []string{}
			for _, row := range rows {
				ids = append(ids, row.Id)
			}
			require.ElementsMatch(t, strings.Split(tc.ids, ""), ids)
		})
	}
}

func TestContextQueryFutureRunningSession(t *testing.T) {
	db, err := CreateTestInMemoryStorage()
	require.NoError(t, err)
	contexts := NewContextRepository(db.DB)
	_, err = contexts.Save(&core.Context{Id: "future", WorkspaceId: "w"})
	require.NoError(t, err)
	start := compilerNow.Add(time.Nanosecond)
	_, err = NewIntervalRepository(db.DB).Save(&core.Interval{ContextId: "future", WorkspaceId: "w", Status: "active", Start: &start, Duration: time.Hour, End: &start})
	require.NoError(t, err)
	q := compileTestQuery(t, "start > now and sessions = 1 and end = now and (session.end = now and session.duration = 0) and duration = 0")
	q.WorkspaceId = "w"
	rows, err := contexts.Query(q)
	require.NoError(t, err)
	require.Len(t, rows, 1)
}

func TestSQLiteElapsedNanosecondPrecision(t *testing.T) {
	db, err := CreateTestInMemoryStorage()
	require.NoError(t, err)
	start := compilerNow.Add(-time.Hour - time.Nanosecond)
	var ns int64
	require.NoError(t, db.DB.Raw("SELECT ctx_elapsed(?, ?)", formatInstant(start), formatInstant(compilerNow)).Row().Scan(&ns))
	require.Equal(t, int64(time.Hour+time.Nanosecond), ns)
}
