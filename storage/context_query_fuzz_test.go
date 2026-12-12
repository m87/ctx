package storage

import (
	"strings"
	"testing"
	"time"

	"github.com/m87/ctx/core"
	"github.com/m87/ctx/cql"
)

func FuzzContextQueryCompiler(f *testing.F) {
	for _, seed := range []string{
		"",
		"name = 'ŁÓDŹ' or label in (bug, urgent)",
		"text ~ \"50%_\" and not project != ctx",
		"(session.start >= -7d and not session.duration > 1h) or sessions = 0",
		"mean(session.duration) > 10s and max(session.duration) <= 3h and start >= -1M",
		"status not in (active) and archived = false and end < 2026-01-01T00:00:00+02:00",
		"((session.end >= now) and session.duration != 1h) or duration >= 2h30",
	} {
		f.Add(seed)
	}

	storage, err := CreateTestInMemoryStorage()
	if err != nil {
		f.Fatal(err)
	}
	contexts := NewContextRepository(storage.DB)
	start := time.Date(2026, 3, 30, 12, 0, 0, 0, time.UTC)
	end := start.Add(time.Hour)
	if _, err := contexts.Save(&core.Context{Id: "a", Name: "Łódź", Status: "active", WorkspaceId: "w", Tags: []*core.Tag{{Name: "bug"}}}); err != nil {
		f.Fatal(err)
	}
	if _, err := NewIntervalRepository(storage.DB).Save(&core.Interval{ContextId: "a", WorkspaceId: "w", Start: &start, End: &end, Duration: time.Hour, Status: "completed"}); err != nil {
		f.Fatal(err)
	}
	env := cql.QueryEnv{Now: time.Date(2026, 3, 31, 12, 0, 0, 0, time.UTC)}
	compiler := NewContextQueryCompiler()

	f.Fuzz(func(t *testing.T, input string) {
		node, err := cql.ParseQuery(input)
		if err != nil {
			return
		}
		check, err := cql.Check(node)
		if err != nil {
			return
		}
		values, err := cql.Resolve(check, env)
		if err != nil {
			return
		}
		plan, err := compiler.Compile(node, check, values, env.Now)
		if err != nil {
			t.Fatalf("checked query %q did not compile: %v", input, err)
		}
		if strings.Count(plan.WhereClause, "?") != len(plan.Arguments) {
			t.Fatalf("query %q: %d placeholders, %d arguments", input, strings.Count(plan.WhereClause, "?"), len(plan.Arguments))
		}
		if plan.WhereClause != "" && (!strings.HasPrefix(plan.WhereClause, "(") || !strings.HasSuffix(plan.WhereClause, ")")) {
			t.Fatalf("query %q: where clause is not parenthesized: %s", input, plan.WhereClause)
		}
		plan.WorkspaceId = "w"
		if _, err := contexts.Query(plan); err != nil {
			t.Fatalf("query %q failed on SQLite: %v\n%s", input, err, plan.WhereClause)
		}
	})
}
