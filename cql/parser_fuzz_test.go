package cql

import (
	"errors"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func FuzzParser(f *testing.F) {
	for _, input := range []string{
		"",
		"duration >= 2h30",
		"archived = true or status = active and label = x",
		"not (a = 1 and b = 2) or c ~ \"x\\\"y\"",
		"((session.start >= -7d) and session.duration > 1h)",
		"NAME == \"ŁÓDŹ\" AND archived = FALSE",
		"(a = 1",
		"a = 1)",
		"text ~ \"x\" and",
		"label in (bug, urgent)",
		"label not in ('a', b) or not label in (c)",
		"mean(session.duration) > 10s and MAX(session.duration) <= 3h",
		"label in (bug,)",
		"mean(max(x)) > 1h",
		"(session.start >= -7d and session.duration > 1h) or status in (active, 'x')",
		"duration > 1w2d3h4m5s and sessions >= 007 and start >= \"2026-01-01\"",
		"archived = yes or name = 2h or duration > 1M",
		"start >= -1M and end <= 2026-01-01 and start > -3000y",
		"(start>=2026-03-31T12:00:00+02:00 and end<=2026-03-31T12:00:00.123456789-05:30)",
		"end >= 0001-01-01 or start >= -9223372036854775807s",
		"sessions = ١٢ or name = projekt١٢ or start >= -12M",
		"duration > 1M or start >= -1mo",
	} {
		f.Add(input)
	}

	f.Fuzz(func(t *testing.T, input string) {
		node, err := ParseQuery(input)
		if err != nil {
			require.Nil(t, node)
			var parseErr *ParseError
			var lexErr *LexError
			require.True(t, errors.As(err, &parseErr) || errors.As(err, &lexErr), "unexpected error type %T", err)
			return
		}
		require.NotNil(t, node)

		if result, err := Check(node); err != nil {
			require.Nil(t, result)
			var semanticErr *SemanticError
			require.ErrorAs(t, err, &semanticErr)
		} else {
			require.NotNil(t, result)
			values, err := Resolve(result, QueryEnv{Now: time.Date(2026, 3, 31, 12, 0, 0, 0, time.UTC), Location: time.FixedZone("UTC+14", 14*3600)})
			if err != nil {
				require.Nil(t, values)
				var semanticErr *SemanticError
				require.ErrorAs(t, err, &semanticErr)
			}
			for _, value := range values {
				if value.Kind == ValueInstant {
					require.Equal(t, time.UTC, value.Instant.Location())
					require.GreaterOrEqual(t, value.Instant.Year(), 1)
					require.LessOrEqual(t, value.Instant.Year(), 9999)
				}
			}
		}

		canonical := node.String()
		reparsed, err := ParseQuery(canonical)
		require.NoError(t, err, "canonical form %q", canonical)
		require.Equal(t, canonical, reparsed.String())
		require.Equal(t, Sexpr(withLowercaseFields(node)), Sexpr(reparsed))
	})
}
