package cql

import (
	"fmt"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func checkQuery(t *testing.T, input string) (*CheckResult, error) {
	t.Helper()
	node, err := ParseQuery(input)
	require.NoError(t, err)
	return Check(node)
}

func TestCheckAcceptsSpecificationExamples(t *testing.T) {
	for _, input := range []string{
		"",
		"text ~ review",
		"name = 'ŁÓDŹ'",
		"name ~ 50%",
		"name = ٢٠٢٦-plan",
		"label in (projekt١٢, zadanie_٣, ١٢)",
		"label in (bug, urgent)",
		"project = ctx and duration > 2h",
		"start >= -1M",
		"start >= -1m",
		"start >= -1y",
		"duration > 30d",
		"duration > 720h",
		"mean(session.duration) > 10s",
		"max(session.duration) >= 3h",
		"session.start >= -7d and session.duration > 1h",
		"(session.start >= -7d and session.duration > 1h)",
		"NAME == \"ŁÓDŹ\" AND archived = FALSE",
		"name = \"2h\"",
		"name = android",
		"name ~ \"a_b\"",
		"description = \"\"",
		"label != bug",
		"label not in (bug, urgent)",
		"project != ctx",
		"text != review",
		"sessions = 0",
		"duration = 0",
		"sum(session.duration) = 0",
		"not sum(session.duration) = 0",
		"duration >= 2h30",
		"start >= 2026-01-01T12:00:00+02:00",
		"start >= now",
		"not session.duration > 1h",
		"(not session.duration > 1h)",
		"((session.start >= -7d) and session.duration > 1h)",
		"(session.duration > 1h or label = x)",
		"(session.duration > 1h and mean(session.duration) > 30m)",
		"archived = true or status = active and label = x",
	} {
		t.Run(input, func(t *testing.T) {
			_, err := checkQuery(t, input)
			require.NoError(t, err)
		})
	}
}

func TestCheckAcceptsValues(t *testing.T) {
	for _, input := range []string{
		"Status = ACTIVE",
		"status in (active, 'Inactive')",
		"status not in (inactive)",
		"archived != 'true'",
		"project ~ my-project",
		"label = feature/api",
		"text = \"now\"",
		"name = \"true\"",
		"end < 2026-11-15",
		"end <= \"2026-11-15\"",
		"start > '-30d'",
		"session.end != now",
		"start >= 2026-11-15T12:34:56.123456789Z",
		"start >= -0s",
		"duration < 1w2d3h4m5s",
		"duration > 90m",
		"duration >= '2h30'",
		"duration > 1h5",
		"session.duration <= 0",
		"sessions >= 007",
		"sessions < \"12\"",
		"sessions != 9223372036854775807",
		"MIN(Session.Duration) < 1h and SUM(session.duration) > 1d and mean(session.duration) != 0",
	} {
		t.Run(input, func(t *testing.T) {
			_, err := checkQuery(t, input)
			require.NoError(t, err)
		})
	}
}

func TestCheckOperatorsPerField(t *testing.T) {
	values := map[string]string{
		"text": "x", "name": "x", "description": "x", "label": "x", "project": "x",
		"status": "active", "archived": "true",
		"start": "now", "end": "now", "session.start": "now", "session.end": "now",
		"duration": "1h", "session.duration": "1h", "sessions": "1", "mean(session.duration)": "1h",
	}
	allowed := map[string][]string{
		"text": textOperators, "name": textOperators, "description": textOperators,
		"label": setOperators, "project": setOperators,
		"status": statusOperators, "archived": boolOperators,
		"start": comparisonOperators, "end": comparisonOperators,
		"session.start": comparisonOperators, "session.end": comparisonOperators,
		"duration": comparisonOperators, "session.duration": comparisonOperators,
		"sessions": comparisonOperators, "mean(session.duration)": comparisonOperators,
	}
	every := []string{"==", "!=", "~", "<", "<=", ">", ">=", "in", "not in"}
	for operand, value := range values {
		for _, operator := range every {
			query := fmt.Sprintf("%s %s %s", operand, operator, value)
			if operator == "in" || operator == "not in" {
				query = fmt.Sprintf("%s %s (%s)", operand, operator, value)
			}
			t.Run(query, func(t *testing.T) {
				_, err := checkQuery(t, query)
				if allowsOperator(operandSpec{operators: allowed[operand]}, operator) {
					require.NoError(t, err)
					return
				}
				var semanticErr *SemanticError
				require.ErrorAs(t, err, &semanticErr)
				require.Equal(t, len(operand)+1, semanticErr.Position.Offset)
				require.Contains(t, semanticErr.Message, "is not allowed for")
			})
		}
	}
}

func TestCheckErrors(t *testing.T) {
	for _, tc := range []struct {
		input string
		error string
	}{
		{"unknown = x", `1:1: unknown field "unknown"`},
		{"session.foo > 1h", `1:1: unknown field "session.foo"`},
		{"median(session.duration) > 1h", `1:1: unknown function "median", expected min, max, sum or mean`},
		{"mean(name) > 1h", `1:6: mean accepts only session.duration, got "name"`},
		{"name in (a, b)", `1:6: operator "in" is not allowed for name`},
		{"archived ~ true", `1:10: operator "~" is not allowed for archived`},
		{"duration ~ 1h", `1:10: operator "~" is not allowed for duration`},
		{"mean(session.duration) in (1h)", `1:24: operator "in" is not allowed for mean(session.duration)`},
		{"name = 2h", `1:8: name expects text, got duration 2h; to use it as text, put it in quotes: "2h"`},
		{"name = now", `1:8: name expects text, got relative time now; to use it as text, put it in quotes: "now"`},
		{"label = true", `1:9: label expects text, got word "true"; to use it as text, put it in quotes: "true"`},
		{"project in (ctx, 2026-01-01)", `1:18: project expects text, got date 2026-01-01; to use it as text, put it in quotes: "2026-01-01"`},
		{"status = pending", `1:10: status expects active or inactive, got word "pending"`},
		{"status in (active, done)", `1:20: status expects active or inactive, got word "done"`},
		{"archived = yes", `1:12: archived expects true or false, got word "yes"`},
		{"archived = 1", `1:12: archived expects true or false, got number 1`},
		{"start >= 2h", `1:10: start expects a date, RFC 3339 time, now or relative time like -30d, got duration 2h`},
		{"start >= 5", `1:10: start expects a date, RFC 3339 time, now or relative time like -30d, got number 5`},
		{"start >= -1M2d", `1:10: start relative time allows a single unit like -30d, got compound offset -1M2d`},
		{"start >= -2h30", `1:10: start relative time allows a single unit like -30d, got compound offset -2h30`},
		{"start >= +1d", `1:10: start relative time must point to the past, use -1d instead of +1d`},
		{"start >= -1.5h", `1:10: start relative time does not allow fractions, got -1.5h`},
		{"start >= 0000-01-01", `1:10: start date 0000-01-01 is out of range, years must be 0001-9999`},
		{"start >= -99999999999999999999d", `1:10: start relative time -99999999999999999999d is too large`},
		{"start >= \"yesterday\"", `1:10: start expects a date, RFC 3339 time, now or relative time like -30d, got word "yesterday"`},
		{"start >= \"2026-01-01 x\"", `1:10: start expects a date, RFC 3339 time, now or relative time, got string "2026-01-01 x"`},
		{"start >= \"\"", `1:10: start expects a date, RFC 3339 time, now or relative time, got string ""`},
		{"duration > 5", `1:12: duration expects a duration with a unit like 2h or 30m, got number 5`},
		{"duration > 1.5h", `1:12: duration does not allow fractions, got 1.5h`},
		{"duration > 1M", `1:12: duration does not allow M, months and years are only allowed in relative time like -1M; got 1M`},
		{"duration > 1y", `1:12: duration does not allow y, months and years are only allowed in relative time like -1y; got 1y`},
		{"duration > 1h1h", `1:12: duration units must appear once each in the order w, d, h, m, s; got 1h1h`},
		{"duration > 1m2h", `1:12: duration units must appear once each in the order w, d, h, m, s; got 1m2h`},
		{"duration > -1h", `1:12: duration does not allow negative durations or relative time, got -1h`},
		{"duration > now", `1:12: duration does not allow negative durations or relative time, got now`},
		{"duration > 15251w", `1:12: duration value 15251w is too large`},
		{"duration > 99999999999999999999s", `1:12: duration value 99999999999999999999s is too large`},
		{"duration > \"1y\"", `1:12: duration does not allow y, months and years are only allowed in relative time like -1y; got 1y`},
		{"duration > x", `1:12: duration expects a duration like 2h30 or 45m, got word "x"`},
		{"session.duration > 2026-01-01", `1:20: session.duration expects a duration like 2h30 or 45m, got date 2026-01-01`},
		{"max(session.duration) >= 5", `1:26: max(session.duration) expects a duration with a unit like 2h or 30m, got number 5`},
		{"sessions = -1", `1:12: sessions expects a non-negative whole number written with digits 0-9, got number -1`},
		{"sessions = 1.5", `1:12: sessions expects a non-negative whole number written with digits 0-9, got number 1.5`},
		{"sessions = +1", `1:12: sessions expects a non-negative whole number written with digits 0-9, got number +1`},
		{"sessions = ١٢", `1:12: sessions expects a non-negative whole number written with digits 0-9, got word "١٢"`},
		{"sessions = 9223372036854775808", `1:12: sessions expects a non-negative whole number written with digits 0-9, got number 9223372036854775808`},
		{"name = x and unknown = 1", `1:14: unknown field "unknown"`},
		{"not (label = x or status = pending)", `1:28: status expects active or inactive, got word "pending"`},
		{"ż = 1", `1:1: unknown field "ż"`},
	} {
		t.Run(tc.input, func(t *testing.T) {
			result, err := checkQuery(t, tc.input)
			require.Nil(t, result)
			var semanticErr *SemanticError
			require.ErrorAs(t, err, &semanticErr)
			require.Equal(t, tc.error, err.Error())
		})
	}
}

func TestCheckSessionScopes(t *testing.T) {
	for _, tc := range []struct {
		input  string
		scopes []string
	}{
		{"session.start >= -7d and session.duration > 1h", nil},
		{"(session.start >= -7d and session.duration > 1h)", []string{"1:1"}},
		{"((session.start >= -7d) and session.duration > 1h)", []string{"1:1"}},
		{"(session.duration > 1h)", []string{"1:1"}},
		{"(not session.duration > 1h)", []string{"1:1"}},
		{"not (session.duration > 1h or session.end < -1d)", []string{"1:5"}},
		{"(session.duration > 1h or label = x)", nil},
		{"(label = x or (session.start >= -1d and session.end <= now))", []string{"1:15"}},
		{"(session.duration > 1h and mean(session.duration) > 30m)", nil},
		{"(mean(session.duration) > 30m)", nil},
		{"(session.start > -1d) and (session.end < now) or label = x", []string{"1:1", "1:27"}},
		{"(SESSION.Duration > 1h)", []string{"1:1"}},
		{"label = x", nil},
		{"", nil},
	} {
		t.Run(tc.input, func(t *testing.T) {
			result, err := checkQuery(t, tc.input)
			require.NoError(t, err)
			var scopes []string
			for _, scope := range result.SessionScopes {
				require.Equal(t, AstNodeTypeGrouping, scope.Type)
				scopes = append(scopes, fmt.Sprintf("%d:%d", scope.Token.Position.Line, scope.Token.Position.Column))
			}
			require.Equal(t, tc.scopes, scopes)
		})
	}
}

func TestCheckNilAndEmpty(t *testing.T) {
	result, err := Check(nil)
	require.NoError(t, err)
	require.Empty(t, result.SessionScopes)

	result, err = Check(&AstNode{Type: AstNodeTypeRoot})
	require.NoError(t, err)
	require.Empty(t, result.SessionScopes)
}

func TestCheckKeywordValueHintComesFromParser(t *testing.T) {
	_, err := ParseQuery("project = and")
	require.EqualError(t, err, `1:11: expected value, got "and"; to use it as text, put it in quotes: "and"`)
	require.True(t, strings.Contains(err.Error(), "quotes"))
}
