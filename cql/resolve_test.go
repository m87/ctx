package cql

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

var (
	endOfMarch   = time.Date(2026, 3, 31, 12, 0, 0, 0, time.UTC)
	dstSwitchDay = time.Date(2026, 3, 29, 12, 0, 0, 0, time.UTC)
)

func warsaw(t *testing.T) *time.Location {
	t.Helper()
	location, err := time.LoadLocation("Europe/Warsaw")
	require.NoError(t, err)
	return location
}

func resolveQuery(t *testing.T, input string, env QueryEnv) (*AstNode, Values, error) {
	t.Helper()
	node, err := ParseQuery(input)
	require.NoError(t, err)
	result, err := Check(node)
	require.NoError(t, err)
	values, err := Resolve(result, env)
	return node, values, err
}

func TestResolveValues(t *testing.T) {
	utc := QueryEnv{Now: endOfMarch}
	for _, tc := range []struct {
		input string
		env   QueryEnv
		want  string
	}{
		{"start >= -1M", utc, "(>= start 2026-03-03T12:00:00Z)"},
		{"start >= -1y", utc, "(>= start 2025-03-31T12:00:00Z)"},
		{"start >= -12M", utc, "(>= start 2025-03-31T12:00:00Z)"},
		{"start >= -1m", utc, "(>= start 2026-03-31T11:59:00Z)"},
		{"start >= -30s", utc, "(>= start 2026-03-31T11:59:30Z)"},
		{"start >= -2h", utc, "(>= start 2026-03-31T10:00:00Z)"},
		{"start >= -1d", utc, "(>= start 2026-03-30T12:00:00Z)"},
		{"start >= -2w", utc, "(>= start 2026-03-17T12:00:00Z)"},
		{"start >= -0s", utc, "(>= start 2026-03-31T12:00:00Z)"},
		{"start >= -15250w", utc, "(>= start 1733-12-22T12:00:00Z)"},
		{"end <= 9999-12-31", QueryEnv{Now: endOfMarch, Location: time.FixedZone("UTC-12", -12*3600)}, "(<= end 9999-12-31T12:00:00Z)"},
		{"end >= 0001-01-01", utc, "(>= end 0001-01-01T00:00:00Z)"},
		{"start >= now", utc, "(>= start 2026-03-31T12:00:00Z)"},
		{"end < 2026-01-01", utc, "(< end 2026-01-01T00:00:00Z)"},
		{"start >= 2026-01-01T12:00:00+02:00", utc, "(>= start 2026-01-01T10:00:00Z)"},
		{"start >= 2026-01-01T12:00:00.123456789Z", utc, "(>= start 2026-01-01T12:00:00.123456789Z)"},
		{"start >= \"-30d\"", utc, "(>= start 2026-03-01T12:00:00Z)"},
		{"session.end != '2026-02-01'", utc, "(!= session.end 2026-02-01T00:00:00Z)"},
		{"duration >= 2h30", utc, "(>= duration 2h30m0s)"},
		{"duration > 1w2d3h4m5s", utc, "(> duration 219h4m5s)"},
		{"duration > 90m", utc, "(> duration 1h30m0s)"},
		{"duration = 0", utc, "(= duration 0s)"},
		{"mean(session.duration) > '10s'", utc, "(> (call mean session.duration) 10s)"},
		{"sessions >= 007", utc, "(>= sessions 7)"},
		{"sessions < \"12\"", utc, "(< sessions 12)"},
		{"status in (ACTIVE, 'Inactive')", utc, "(in status (list active inactive))"},
		{"archived = FALSE or archived != \"true\"", utc, "(or (= archived false) (!= archived true))"},
		{"name = 'ŁÓDŹ' and label in (Bug, \"a\\\"b\")", utc, "(and (= name \"ŁÓDŹ\") (in label (list \"Bug\" \"a\\\"b\")))"},
		{"(session.start >= -7d and session.duration > 1h)", utc, "(group (and (>= session.start 2026-03-24T12:00:00Z) (> session.duration 1h0m0s)))"},
		{"", utc, "(root)"},
	} {
		t.Run(tc.input, func(t *testing.T) {
			node, values, err := resolveQuery(t, tc.input, tc.env)
			require.NoError(t, err)
			require.Equal(t, tc.want, SexprWithValues(node, values))
		})
	}
}

func TestResolveUsesClientLocationForCalendarRules(t *testing.T) {
	env := QueryEnv{Now: dstSwitchDay, Location: warsaw(t)}
	for _, tc := range []struct {
		input string
		want  time.Time
	}{
		{"start >= 2026-01-01", time.Date(2025, 12, 31, 23, 0, 0, 0, time.UTC)},
		{"start >= 2026-07-01", time.Date(2026, 6, 30, 22, 0, 0, 0, time.UTC)},
		{"start >= 2026-01-01T12:00:00+02:00", time.Date(2026, 1, 1, 10, 0, 0, 0, time.UTC)},
		{"start >= -1d", time.Date(2026, 3, 28, 12, 0, 0, 0, time.UTC)},
		{"start >= -24h", time.Date(2026, 3, 28, 12, 0, 0, 0, time.UTC)},
		{"start >= -1M", time.Date(2026, 3, 1, 13, 0, 0, 0, time.UTC)},
		{"start >= -1y", time.Date(2025, 3, 29, 13, 0, 0, 0, time.UTC)},
		{"start >= now", dstSwitchDay},
	} {
		t.Run(tc.input, func(t *testing.T) {
			node, values, err := resolveQuery(t, tc.input, env)
			require.NoError(t, err)
			value := values[node.Children[1]]
			require.Equal(t, ValueInstant, value.Kind)
			require.Equal(t, tc.want, value.Instant)
			require.Equal(t, time.UTC, value.Instant.Location())
		})
	}
}

func TestResolveNilLocationIsUTC(t *testing.T) {
	node, values, err := resolveQuery(t, "start >= 2026-01-01", QueryEnv{Now: endOfMarch})
	require.NoError(t, err)
	require.Equal(t, time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC), values[node.Children[1]].Instant)
}

func TestResolveNowIsSharedAndConvertedToUTC(t *testing.T) {
	now := time.Date(2026, 3, 31, 14, 0, 0, 0, warsaw(t))
	node, values, err := resolveQuery(t, "start >= now and end <= now", QueryEnv{Now: now, Location: warsaw(t)})
	require.NoError(t, err)
	first := values[node.Children[0].Children[1]].Instant
	second := values[node.Children[1].Children[1]].Instant
	require.Equal(t, time.Date(2026, 3, 31, 12, 0, 0, 0, time.UTC), first)
	require.Equal(t, first, second)
}

func TestResolveValueKinds(t *testing.T) {
	node, values, err := resolveQuery(t, "sessions = 3 and duration > 1h and archived = true and status = active and name = x", QueryEnv{Now: endOfMarch})
	require.NoError(t, err)
	var kinds []ValueKind
	var collect func(n *AstNode)
	collect = func(n *AstNode) {
		if value, ok := values[n]; ok {
			kinds = append(kinds, value.Kind)
		}
		for _, c := range n.Children {
			collect(c)
		}
	}
	collect(node)
	require.Equal(t, []ValueKind{ValueCount, ValueDuration, ValueBool, ValueStatus, ValueText}, kinds)
	require.Len(t, values, 5)
}

func TestResolveErrors(t *testing.T) {
	for _, tc := range []struct {
		input string
		env   QueryEnv
		error string
	}{
		{"start >= -3000y", QueryEnv{Now: endOfMarch}, "1:10: -3000y is out of range, the result must be in years 0001-9999"},
		{"start >= -24312M", QueryEnv{Now: endOfMarch}, "1:10: -24312M is out of range, the result must be in years 0001-9999"},
		{"start >= -9999999999y", QueryEnv{Now: endOfMarch}, "1:10: -9999999999y is out of range, the result must be in years 0001-9999"},
		{"start >= -99999999999w", QueryEnv{Now: endOfMarch}, "1:10: -99999999999w is too large"},
		{"start >= -9223372036854775807s", QueryEnv{Now: endOfMarch}, "1:10: -9223372036854775807s is too large"},
		{"start >= -1d", QueryEnv{Now: time.Date(1, 1, 1, 12, 0, 0, 0, time.UTC)}, "1:10: -1d is out of range, the result must be in years 0001-9999"},
		{"name = x and end <= 0001-01-01", QueryEnv{Now: endOfMarch, Location: time.FixedZone("UTC+14", 14*3600)}, "1:21: 0001-01-01 is out of range, the result must be in years 0001-9999"},
		{"label in (a) and start in (now)", QueryEnv{Now: endOfMarch}, ""},
	} {
		t.Run(tc.input, func(t *testing.T) {
			node, err := ParseQuery(tc.input)
			require.NoError(t, err)
			result, err := Check(node)
			if tc.error == "" {
				require.Error(t, err)
				return
			}
			require.NoError(t, err)
			values, err := Resolve(result, tc.env)
			require.Nil(t, values)
			var semanticErr *SemanticError
			require.ErrorAs(t, err, &semanticErr)
			require.EqualError(t, err, tc.error)
		})
	}
}
