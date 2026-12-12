package cql

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func FuzzLexerStream(f *testing.F) {
	for _, input := range []string{
		"",
		"name = 'Ł' and duration >= 2h30",
		"start in (-30d, now, 2026-11-15T12:34:56+01:00)",
		"end >= 2026-02-29",
		"duration < 2h99",
		"name = '\xff'",
		"-١٢.٥\r\n+1.5h",
		"'unterminated",
		"project = my-project and name ~ 50%",
		"x = feature/api:v2 or y in (1/2, -30d, 3d-printing)",
		"-project",
		"feature/api = 'feature/api' and name ~ '2026-02-30'",
		"x\n'🦊ł'\\",
		"0000-12-31 0001-01-01 9999-12-31 10000-01-01",
		"start >= -1M or start >= -1mo",
		"name = ٢٠٢٦-plan and x = 1٢",
		"'a\r\nb' \"c\\\xff\" d\xffe",
	} {
		f.Add(input)
	}

	f.Fuzz(func(t *testing.T, input string) {
		stream := newStream(t, input)
		previousOffset := -1

		for range len(input) + 1 {
			token, err, ok := stream.Next()
			require.True(t, ok, "stream must end with EOF or a lexical error")
			if err != nil {
				var lexErr *LexError
				require.ErrorAs(t, err, &lexErr)
				require.GreaterOrEqual(t, lexErr.Position.Offset, 0)
				require.LessOrEqual(t, lexErr.Position.Offset, len(input))
				require.Positive(t, lexErr.Position.Line)
				require.Positive(t, lexErr.Position.Column)
				_, _, ok = stream.Next()
				require.False(t, ok)
				return
			}

			require.Greater(t, token.Position.Offset, previousOffset)
			require.LessOrEqual(t, token.Position.Offset, len(input))
			require.Positive(t, token.Position.Line)
			require.Positive(t, token.Position.Column)
			previousOffset = token.Position.Offset
			if token.Type == TokenEOF {
				require.Equal(t, len(input), token.Position.Offset)
				_, _, ok = stream.Next()
				require.False(t, ok)
				return
			}
		}

		t.Fatal("lexer did not terminate within the input length bound")
	})
}
