package core

import (
	"bytes"
	"errors"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/m87/ctx/cql"
	ctxlog "github.com/m87/ctx/log"
	"github.com/stretchr/testify/require"
)

func TestWorkspaceQueryReturnsWorkspaceContextsWithEmptyQuery(t *testing.T) {
	test := NewEmptyTestContextManager()
	_, setupErr := test.Workspaces.Save(&Workspace{Id: "workspace-1", Name: "Workspace"})
	require.NoError(t, setupErr)
	_, err := test.Contexts.Save(&Context{
		Id:          "context-1",
		Name:        "Active",
		WorkspaceId: "workspace-1",
	})
	require.NoError(t, err)
	_, err = test.Contexts.Save(&Context{
		Id:          "context-2",
		Name:        "Archived",
		WorkspaceId: "workspace-1",
		Archived:    true,
	})
	require.NoError(t, err)
	_, err = test.Contexts.Save(&Context{
		Id:          "context-3",
		Name:        "Other workspace",
		WorkspaceId: "workspace-2",
	})
	require.NoError(t, err)

	contexts, err := test.Manager.QueryWorkspaceContexts("workspace-1", " ", "")

	require.NoError(t, err)
	require.Equal(t, &ContextSQLQuery{WorkspaceId: "workspace-1"}, test.Contexts.lastQuery)
	require.Equal(t, []*Context{
		test.Contexts.Get("context-1"),
		test.Contexts.Get("context-2"),
	}, contexts.Contexts)
}

func TestWorkspaceQueryDelegatesToConfiguredInterpreter(t *testing.T) {
	test := NewEmptyTestContextManager()
	_, setupErr := test.Workspaces.Save(&Workspace{Id: "workspace-1", Name: "Workspace"})
	require.NoError(t, setupErr)
	_, err := test.Contexts.Save(&Context{
		Id:          "context-1",
		Name:        "Context",
		WorkspaceId: "workspace-1",
	})
	require.NoError(t, err)

	interpreter := &recordingContextQueryInterpreter{
		err: &InvalidContextQueryError{Err: errors.New("unexpected token")},
	}
	test.Manager.QueryInterpreter = interpreter

	contexts, err := test.Manager.QueryWorkspaceContexts("workspace-1", "broken query", "")

	require.Nil(t, contexts)
	require.EqualError(t, err, "invalid context query: unexpected token")
	require.Equal(t, "broken query", interpreter.query)
	require.Nil(t, test.Contexts.lastQuery)
}

func TestWorkspaceQueryExecutesTheInterpretedSQLPlan(t *testing.T) {
	test := NewEmptyTestContextManager()
	_, setupErr := test.Workspaces.Save(&Workspace{Id: "workspace-1", Name: "Workspace"})
	require.NoError(t, setupErr)
	plan := &ContextSQLQuery{
		WhereClause: "name = ?",
		Arguments:   []any{"Context"},
	}
	interpreter := &recordingContextQueryInterpreter{result: plan}
	test.Manager.QueryInterpreter = interpreter

	_, err := test.Manager.QueryWorkspaceContexts("workspace-1", "name = Context", "")

	require.NoError(t, err)
	require.Equal(t, "name = Context", interpreter.query)
	require.Equal(t, plan.WhereClause, test.Contexts.lastQuery.WhereClause)
	require.Equal(t, plan.Arguments, test.Contexts.lastQuery.Arguments)
}

func TestQueryWorkspaceContextsScopesEmptyQueryResultsAndBuildsSummary(t *testing.T) {
	test := NewEmptyTestContextManager()
	_, err := test.Workspaces.Save(&Workspace{Id: "workspace-1", Name: "Workspace"})
	require.NoError(t, err)
	_, err = test.Contexts.Save(&Context{
		Id:          "context-1",
		Name:        "Tracked",
		WorkspaceId: "workspace-1",
	})
	require.NoError(t, err)
	_, err = test.Contexts.Save(&Context{
		Id:          "context-2",
		Name:        "Untracked",
		WorkspaceId: "workspace-1",
		Archived:    true,
	})
	require.NoError(t, err)
	_, err = test.Contexts.Save(&Context{
		Id:          "context-3",
		Name:        "Other workspace",
		WorkspaceId: "workspace-2",
	})
	require.NoError(t, err)
	_, err = test.Intervals.Save(&Interval{
		Id:          "interval-1",
		ContextId:   "context-1",
		WorkspaceId: "workspace-1",
		Duration:    45 * time.Minute,
		Status:      "completed",
	})
	require.NoError(t, err)

	result, err := test.Manager.QueryWorkspaceContexts(" workspace-1 ", "\t", "")

	require.NoError(t, err)
	require.Equal(t, "workspace-1", result.WorkspaceId)
	require.Equal(t, "\t", result.Query)
	require.Equal(t, "workspace-1", test.Contexts.lastQuery.WorkspaceId)
	require.ElementsMatch(t, []string{"context-1", "context-2"}, []string{
		result.Contexts[0].Id,
		result.Contexts[1].Id,
	})
	require.Equal(t, int64(45*time.Minute), result.TotalDuration)
	require.Equal(t, 1, result.TotalSessions)
	require.Len(t, result.ContextStats, 2)
	require.Equal(t, "context-1", result.ContextStats[0].ContextId)
	require.Equal(t, 45*time.Minute, result.ContextStats[0].Duration)
	require.Equal(t, float64(100), result.ContextStats[0].Percentage)
	require.Equal(t, 1, result.ContextStats[0].IntervalCount)
}

func TestQueryWorkspaceContextsDoesNotMutateInterpreterPlan(t *testing.T) {
	test := NewEmptyTestContextManager()
	_, err := test.Workspaces.Save(&Workspace{Id: "workspace-1", Name: "Workspace"})
	require.NoError(t, err)
	plan := &ContextSQLQuery{WhereClause: "name = ?", Arguments: []any{"Context"}}
	test.Manager.QueryInterpreter = &recordingContextQueryInterpreter{result: plan}

	_, err = test.Manager.QueryWorkspaceContexts("workspace-1", "name = Context", "")

	require.NoError(t, err)
	require.Empty(t, plan.WorkspaceId)
	require.Equal(t, "workspace-1", test.Contexts.lastQuery.WorkspaceId)
}

func TestQueryWorkspaceContextsRequiresExistingWorkspace(t *testing.T) {
	test := NewEmptyTestContextManager()

	result, err := test.Manager.QueryWorkspaceContexts("missing", "\t", "")

	require.Nil(t, result)
	var notFound *WorkspaceNotFoundError
	require.ErrorAs(t, err, &notFound)
}

func captureDebugLog(t *testing.T) *bytes.Buffer {
	t.Helper()
	var logOutput bytes.Buffer
	originalLogger := ctxlog.Logger
	ctxlog.Logger = slog.New(slog.NewTextHandler(&logOutput, &slog.HandlerOptions{Level: slog.LevelDebug}))
	t.Cleanup(func() { ctxlog.Logger = originalLogger })
	return &logOutput
}

func TestDefaultContextQueryInterpreterLogsTokensAtTheirPositions(t *testing.T) {
	logOutput := captureDebugLog(t)

	plan, err := testQueryInterpreter().Interpret(`name = "Ł" and`, testQueryEnv())

	require.ErrorAs(t, err, new(*InvalidContextQueryError))
	require.Nil(t, plan)
	output := logOutput.String()
	require.EqualError(t, err, "invalid context query: 1:15: expected predicate, got end of query")
	require.Equal(t, 5, strings.Count(output, "msg=\"cql token\""))
	require.Contains(t, output, "value=name position=1:1")
	require.Contains(t, output, `value="==" position=1:6`)
	require.Contains(t, output, "value=Ł position=1:8")
	require.Contains(t, output, "value=and position=1:12")
	require.Contains(t, output, "value=\"\" position=1:15")
}

func TestDefaultContextQueryInterpreterLogsLexError(t *testing.T) {
	logOutput := captureDebugLog(t)

	plan, err := testQueryInterpreter().Interpret("name = 'abc", testQueryEnv())

	require.ErrorAs(t, err, new(*InvalidContextQueryError))
	require.Nil(t, plan)
	require.Contains(t, logOutput.String(), "msg=\"cql lex error\"")
	require.Contains(t, logOutput.String(), "error=\"1:8: unterminated string\"")
}

func TestDefaultContextQueryInterpreterLogsAst(t *testing.T) {
	logOutput := captureDebugLog(t)

	plan, err := testQueryInterpreter().Interpret(`NAME == "Ł"`, testQueryEnv())

	require.NoError(t, err)
	require.Equal(t, &ContextSQLQuery{}, plan)
	output := logOutput.String()
	require.Equal(t, 1, strings.Count(output, `msg="cql ast"`))
	require.Contains(t, output, `ast="(= NAME \"Ł\")" canonical="name = \"Ł\""`)
	require.NotContains(t, output, "cql parse error")
}

func TestDefaultContextQueryInterpreterLogsParseError(t *testing.T) {
	logOutput := captureDebugLog(t)

	plan, err := testQueryInterpreter().Interpret("name = x y", testQueryEnv())

	require.ErrorAs(t, err, new(*InvalidContextQueryError))
	require.Nil(t, plan)
	output := logOutput.String()
	require.Contains(t, output, `msg="cql parse error" query="name = x y" error="1:10: expected end of query`)
	require.NotContains(t, output, `msg="cql ast"`)
}

func TestDefaultContextQueryInterpreterLogsLexErrorAsParseError(t *testing.T) {
	logOutput := captureDebugLog(t)

	_, err := testQueryInterpreter().Interpret("name = 'abc", testQueryEnv())

	require.ErrorAs(t, err, new(*InvalidContextQueryError))
	require.Contains(t, logOutput.String(), `msg="cql parse error" query="name = 'abc" error="1:8: unterminated string"`)
}

func TestDefaultContextQueryInterpreterLogsCheckWithSessionScopes(t *testing.T) {
	logOutput := captureDebugLog(t)

	plan, err := testQueryInterpreter().Interpret("(session.start >= -7d and session.duration > 1h) or (label = x or (session.end < now))", testQueryEnv())

	require.NoError(t, err)
	require.Equal(t, &ContextSQLQuery{}, plan)
	output := logOutput.String()
	require.Contains(t, output, `msg="cql check"`)
	require.Contains(t, output, `session_scopes=1:1,1:67`)
	require.NotContains(t, output, "cql check error")
}

func TestDefaultContextQueryInterpreterLogsCheckError(t *testing.T) {
	logOutput := captureDebugLog(t)

	plan, err := testQueryInterpreter().Interpret("name = 2h", testQueryEnv())

	require.ErrorAs(t, err, new(*InvalidContextQueryError))
	require.Nil(t, plan)
	output := logOutput.String()
	require.Contains(t, output, `msg="cql ast"`)
	require.Contains(t, output, `msg="cql check error" query="name = 2h" error="1:8: name expects text, got duration 2h`)
	require.NotContains(t, output, `msg="cql check" `)
}

func TestDefaultContextQueryInterpreterSkipsCheckAfterParseError(t *testing.T) {
	logOutput := captureDebugLog(t)

	_, err := testQueryInterpreter().Interpret("name = x y", testQueryEnv())

	require.ErrorAs(t, err, new(*InvalidContextQueryError))
	require.NotContains(t, logOutput.String(), "cql check")
}

func TestDefaultContextQueryInterpreterLogsResolvedValuesWithOneClock(t *testing.T) {
	logOutput := captureDebugLog(t)
	interpreter := testQueryInterpreter()

	plan, err := interpreter.Interpret("start >= -1M and end <= now and duration > 2h30 and status = ACTIVE", testQueryEnv())

	require.NoError(t, err)
	require.Equal(t, &ContextSQLQuery{}, plan)
	output := logOutput.String()
	require.Contains(t, output, `msg="cql values" query="start >= -1M and end <= now and duration > 2h30 and status = ACTIVE" now=2026-03-31T12:00:00Z`)
	require.Contains(t, output, `values="(and (and (and (>= start 2026-03-03T12:00:00Z) (<= end 2026-03-31T12:00:00Z)) (> duration 2h30m0s)) (= status active))"`)
}

func TestDefaultContextQueryInterpreterLogsValueError(t *testing.T) {
	logOutput := captureDebugLog(t)
	interpreter := testQueryInterpreter()

	plan, err := interpreter.Interpret("start >= -3000y", testQueryEnv())

	require.ErrorAs(t, err, new(*InvalidContextQueryError))
	require.Nil(t, plan)
	output := logOutput.String()
	require.Contains(t, output, `msg="cql check"`)
	require.Contains(t, output, `msg="cql values error" query="start >= -3000y" error="1:10: -3000y is out of range, the result must be in years 0001-9999"`)
}

func TestWorkspaceQueryUsesManagerClock(t *testing.T) {
	logOutput := captureDebugLog(t)
	test := NewEmptyTestContextManager()
	_, setupErr := test.Workspaces.Save(&Workspace{Id: "workspace-1", Name: "Workspace"})
	require.NoError(t, setupErr)
	test.TimeProvider.Set(testQueryEnv().Now)
	test.Manager.QueryInterpreter = testQueryInterpreter()
	_, err := test.Manager.QueryWorkspaceContexts("workspace-1", "start <= now", "")
	require.NoError(t, err)
	require.Contains(t, logOutput.String(), "now=2026-03-31T12:00:00Z")
}

func TestDefaultContextQueryInterpreterSkipsValuesAfterCheckError(t *testing.T) {
	logOutput := captureDebugLog(t)

	_, err := testQueryInterpreter().Interpret("name = 2h", testQueryEnv())

	require.ErrorAs(t, err, new(*InvalidContextQueryError))
	require.NotContains(t, logOutput.String(), "cql values")
}

func TestDefaultContextQueryInterpreterDoesNotLogAboveDebugLevel(t *testing.T) {
	var logOutput bytes.Buffer
	originalLogger := ctxlog.Logger
	ctxlog.Logger = slog.New(slog.NewTextHandler(&logOutput, &slog.HandlerOptions{Level: slog.LevelInfo}))
	t.Cleanup(func() { ctxlog.Logger = originalLogger })

	_, err := testQueryInterpreter().Interpret("name = x", testQueryEnv())

	require.NoError(t, err)
	require.Empty(t, logOutput.String())
}

type recordingContextQueryInterpreter struct {
	query    string
	location *time.Location
	calls    int
	result   *ContextSQLQuery
	err      error
}

func (i *recordingContextQueryInterpreter) Interpret(query string, env cql.QueryEnv) (*ContextSQLQuery, error) {
	i.query = query
	i.location = env.Location
	i.calls++
	return i.result, i.err
}

func TestWorkspaceQueryPassesClientLocationToInterpreter(t *testing.T) {
	test := NewEmptyTestContextManager()
	_, setupErr := test.Workspaces.Save(&Workspace{Id: "workspace-1", Name: "Workspace"})
	require.NoError(t, setupErr)
	interpreter := &recordingContextQueryInterpreter{result: &ContextSQLQuery{}}
	test.Manager.QueryInterpreter = interpreter

	_, err := test.Manager.QueryWorkspaceContexts("workspace-1", "start >= 2026-03-01", " Europe/Warsaw ")

	require.NoError(t, err)
	require.Equal(t, 1, interpreter.calls)
	require.Equal(t, "Europe/Warsaw", interpreter.location.String())
}

func TestWorkspaceQueryDefaultsEmptyTimeZoneToUTC(t *testing.T) {
	test := NewEmptyTestContextManager()
	_, setupErr := test.Workspaces.Save(&Workspace{Id: "workspace-1", Name: "Workspace"})
	require.NoError(t, setupErr)
	interpreter := &recordingContextQueryInterpreter{result: &ContextSQLQuery{}}
	test.Manager.QueryInterpreter = interpreter

	_, err := test.Manager.QueryWorkspaceContexts("workspace-1", "name = x", "  ")

	require.NoError(t, err)
	require.Equal(t, time.UTC, interpreter.location)
}

func TestWorkspaceQueryRejectsInvalidTimeZoneBeforeInterpreting(t *testing.T) {
	test := NewEmptyTestContextManager()
	_, setupErr := test.Workspaces.Save(&Workspace{Id: "workspace-1", Name: "Workspace"})
	require.NoError(t, setupErr)
	interpreter := &recordingContextQueryInterpreter{result: &ContextSQLQuery{}}
	test.Manager.QueryInterpreter = interpreter

	contexts, err := test.Manager.QueryWorkspaceContexts("workspace-1", "name = x", "Mars/Olympus")

	require.Nil(t, contexts)
	var invalidTimeZone *InvalidTimeZoneError
	require.ErrorAs(t, err, &invalidTimeZone)
	require.Equal(t, "Mars/Olympus", invalidTimeZone.TimeZone)
	require.Equal(t, 0, interpreter.calls)
	require.Nil(t, test.Contexts.lastQuery)
}

func TestQueryWorkspaceContextsPassesClientLocationToInterpreter(t *testing.T) {
	test := NewEmptyTestContextManager()
	_, err := test.Workspaces.Save(&Workspace{Id: "workspace-1", Name: "Workspace"})
	require.NoError(t, err)
	interpreter := &recordingContextQueryInterpreter{result: &ContextSQLQuery{}}
	test.Manager.QueryInterpreter = interpreter

	_, err = test.Manager.QueryWorkspaceContexts("workspace-1", "name = x", "America/New_York")

	require.NoError(t, err)
	require.Equal(t, "America/New_York", interpreter.location.String())
}

func TestQueryWorkspaceContextsRejectsInvalidTimeZoneBeforeInterpreting(t *testing.T) {
	test := NewEmptyTestContextManager()
	_, err := test.Workspaces.Save(&Workspace{Id: "workspace-1", Name: "Workspace"})
	require.NoError(t, err)
	interpreter := &recordingContextQueryInterpreter{result: &ContextSQLQuery{}}
	test.Manager.QueryInterpreter = interpreter

	result, err := test.Manager.QueryWorkspaceContexts("workspace-1", "name = x", "Nowhere/Town")

	require.Nil(t, result)
	var invalidTimeZone *InvalidTimeZoneError
	require.ErrorAs(t, err, &invalidTimeZone)
	require.Equal(t, 0, interpreter.calls)
}

func TestDefaultContextQueryInterpreterResolvesDatesInClientLocation(t *testing.T) {
	logOutput := captureDebugLog(t)
	warsaw, err := time.LoadLocation("Europe/Warsaw")
	require.NoError(t, err)
	interpreter := testQueryInterpreter()

	_, err = interpreter.Interpret("start >= 2026-03-01 and end < 2026-04-01", cql.QueryEnv{Location: warsaw})

	require.NoError(t, err)
	output := logOutput.String()
	require.Contains(t, output, `time_zone=Europe/Warsaw`)
	require.Contains(t, output, `values="(and (>= start 2026-02-28T23:00:00Z) (< end 2026-03-31T22:00:00Z))"`)
}

func TestDefaultContextQueryInterpreterLogsUTCForNilLocation(t *testing.T) {
	logOutput := captureDebugLog(t)
	interpreter := testQueryInterpreter()

	_, err := interpreter.Interpret("start >= 2026-03-01", testQueryEnv())

	require.NoError(t, err)
	output := logOutput.String()
	require.Contains(t, output, `time_zone=UTC`)
	require.Contains(t, output, `values="(>= start 2026-03-01T00:00:00Z)"`)
}

type recordingQueryCompiler struct {
	calls  int
	sexpr  string
	scopes int
	values int
	plan   *ContextSQLQuery
	err    error
}

func (c *recordingQueryCompiler) Compile(root *cql.AstNode, check *cql.CheckResult, values cql.Values, now time.Time) (*ContextSQLQuery, error) {
	c.calls++
	c.sexpr = cql.Sexpr(root)
	c.scopes = len(check.SessionScopes)
	c.values = len(values)
	return c.plan, c.err
}

func TestDefaultContextQueryInterpreterReturnsCompiledQuery(t *testing.T) {
	logOutput := captureDebugLog(t)
	compiler := &recordingQueryCompiler{plan: &ContextSQLQuery{WhereClause: "(ctx_lower(COALESCE(contexts.name, '')) = ?)", Arguments: []any{"łódź"}}}
	interpreter := &DefaultContextQueryInterpreter{
		Compiler: compiler,
	}

	plan, err := interpreter.Interpret("name = 'ŁÓDŹ' and (session.duration > 1h)", testQueryEnv())

	require.NoError(t, err)
	require.Equal(t, compiler.plan, plan)
	require.Equal(t, 1, compiler.calls)
	require.Equal(t, `(and (= name "ŁÓDŹ") (group (> session.duration 1h)))`, compiler.sexpr)
	require.Equal(t, 1, compiler.scopes)
	require.Equal(t, 2, compiler.values)
	require.Contains(t, logOutput.String(), `msg="cql sql" query="name = 'ŁÓDŹ' and (session.duration > 1h)" where="(ctx_lower(COALESCE(contexts.name, '')) = ?)" args="[\"łódź\"]"`)
}

func TestDefaultContextQueryInterpreterLogsCompilerError(t *testing.T) {
	logOutput := captureDebugLog(t)
	compiler := &recordingQueryCompiler{err: errors.New("unsupported field")}
	interpreter := &DefaultContextQueryInterpreter{Compiler: compiler}

	plan, err := interpreter.Interpret("name = x", testQueryEnv())

	require.Error(t, err)
	require.Nil(t, plan)
	require.Contains(t, logOutput.String(), `msg="cql sql error" query="name = x" error="unsupported field"`)
}

func TestDefaultContextQueryInterpreterLogsNilCompilerPlanAsError(t *testing.T) {
	logOutput := captureDebugLog(t)
	interpreter := &DefaultContextQueryInterpreter{Compiler: &recordingQueryCompiler{}}

	plan, err := interpreter.Interpret("name = x", testQueryEnv())

	require.Error(t, err)
	require.Nil(t, plan)
	require.Contains(t, logOutput.String(), `msg="cql sql error" query="name = x" error="compiler returned no plan"`)
}

func TestDefaultContextQueryInterpreterDoesNotCompileAfterEarlierErrors(t *testing.T) {
	for _, query := range []string{"name = 'abc", "name = 2h", "start >= -3000y"} {
		t.Run(query, func(t *testing.T) {
			logOutput := captureDebugLog(t)
			compiler := &recordingQueryCompiler{plan: &ContextSQLQuery{}}
			interpreter := &DefaultContextQueryInterpreter{
				Compiler: compiler,
			}

			plan, err := interpreter.Interpret(query, testQueryEnv())

			require.ErrorAs(t, err, new(*InvalidContextQueryError))
			require.Nil(t, plan)
			require.Equal(t, 0, compiler.calls)
			require.NotContains(t, logOutput.String(), `msg="cql sql`)
		})
	}
}

func TestQueryWorkspaceContextsExecutesCompiledPlanAtDebugLevel(t *testing.T) {
	logOutput := captureDebugLog(t)
	test := NewEmptyTestContextManager()
	_, err := test.Workspaces.Save(&Workspace{Id: "workspace-1", Name: "Workspace"})
	require.NoError(t, err)
	_, err = test.Contexts.Save(&Context{Id: "context-1", Name: "Łódź", WorkspaceId: "workspace-1"})
	require.NoError(t, err)
	compiled := &ContextSQLQuery{WhereClause: "(name = ?)", Arguments: []any{"Łódź"}}
	test.Manager.QueryInterpreter = &DefaultContextQueryInterpreter{Compiler: &recordingQueryCompiler{plan: compiled}}

	result, err := test.Manager.QueryWorkspaceContexts("workspace-1", "name = Łódź", "")

	require.NoError(t, err)
	require.Len(t, result.Contexts, 1)
	require.Equal(t, &ContextSQLQuery{WorkspaceId: "workspace-1", WhereClause: "(name = ?)", Arguments: []any{"Łódź"}}, test.Contexts.lastQuery)
	require.Empty(t, compiled.WorkspaceId)
	require.Contains(t, logOutput.String(), `msg="cql sql"`)
}

func TestQueryWorkspaceContextsExecutesCompiledPlanAboveDebugLevel(t *testing.T) {
	var logOutput bytes.Buffer
	originalLogger := ctxlog.Logger
	ctxlog.Logger = slog.New(slog.NewTextHandler(&logOutput, &slog.HandlerOptions{Level: slog.LevelInfo}))
	t.Cleanup(func() { ctxlog.Logger = originalLogger })
	test := NewEmptyTestContextManager()
	_, err := test.Workspaces.Save(&Workspace{Id: "workspace-1", Name: "Workspace"})
	require.NoError(t, err)
	test.Manager.QueryInterpreter = &recordingContextQueryInterpreter{result: &ContextSQLQuery{WhereClause: "(name = ?)"}}

	_, err = test.Manager.QueryWorkspaceContexts("workspace-1", "name = x", "")

	require.NoError(t, err)
	require.Equal(t, "(name = ?)", test.Contexts.lastQuery.WhereClause)
	require.Empty(t, logOutput.String())
}

func TestQueryWorkspaceContextsReturnsRepositoryError(t *testing.T) {
	captureDebugLog(t)
	test := NewEmptyTestContextManager()
	_, err := test.Workspaces.Save(&Workspace{Id: "workspace-1", Name: "Workspace"})
	require.NoError(t, err)
	test.Manager.QueryInterpreter = &recordingContextQueryInterpreter{result: &ContextSQLQuery{WhereClause: "(broken"}}
	test.Contexts.queryErrorFor = "(broken"

	result, err := test.Manager.QueryWorkspaceContexts("workspace-1", "name = x", "")

	require.EqualError(t, err, "syntax error")
	require.Nil(t, result)
}

func testQueryInterpreter() *DefaultContextQueryInterpreter {
	return &DefaultContextQueryInterpreter{Compiler: &recordingQueryCompiler{plan: &ContextSQLQuery{}}}
}

func testQueryEnv() cql.QueryEnv {
	return cql.QueryEnv{Now: time.Date(2026, 3, 31, 12, 0, 0, 0, time.UTC)}
}

func TestContextQueryRuneLimit(t *testing.T) {
	logs := captureDebugLog(t)
	query := "name = " + strings.Repeat("Ł", 7993)
	_, err := testQueryInterpreter().Interpret(query, testQueryEnv())
	require.NoError(t, err)
	logs.Reset()
	_, err = testQueryInterpreter().Interpret(query+"'", testQueryEnv())
	require.ErrorAs(t, err, new(*ContextQueryTooLongError))
	require.Empty(t, logs.String())
}

func TestContextQueryMissingCompiler(t *testing.T) {
	_, err := (&DefaultContextQueryInterpreter{}).Interpret("name = x", testQueryEnv())
	require.EqualError(t, err, "context query compiler is required")
}
