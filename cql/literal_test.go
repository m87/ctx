package cql

import (
	"testing"
	"unicode/utf8"

	"github.com/stretchr/testify/assert"
)

func TestLexDateLiterals(t *testing.T) {
	inputs := []string{
		"0001-01-01",
		"9999-12-31",
		"2026-11-15",
		"2024-02-29",
		"2000-02-29",
		"2026-11-15T00:00:00Z",
		"2026-11-15T23:59:59Z",
		"2026-11-15T12:34:56.1Z",
		"2026-11-15T12:34:56.123456789Z",
		"2026-11-15T12:34:56+01:00",
		"2026-11-15T12:34:56-05:30",
		"2026-11-15T12:34:56.123+05:45",
	}

	for _, input := range inputs {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			assert.Equal(t, Token{Type: TokenDate, Value: input, Position: Position{Line: 1, Column: 1}}, requireNext(t, stream))
			requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
		})
	}
}

func TestLexInvalidDateLiterals(t *testing.T) {
	inputs := []string{
		"10000-01-01",
		"-0001-12-31",
		"2026-02-29",
		"1900-02-29",
		"2026-04-31",
		"2026-00-15",
		"2026-13-15",
		"2026-11-00",
		"2026-11-32",
		"2026-1-15",
		"2026-11-5",
		"26-11-15",
		"2026-11",
		"2026-11-",
		"2026-11-15T",
		"2026-11-15T12:34Z",
		"2026-11-15T12:34:56",
		"2026-11-15T1:34:56Z",
		"2026-11-15T24:00:00Z",
		"2026-11-15T12:60:00Z",
		"2026-11-15T12:34:60Z",
		"2026-11-15T12:34:56.Z",
		"2026-11-15T12:34:56.1234567890Z",
		"2026-11-15T12:34:56+24:00",
		"2026-11-15T12:34:56-01:60",
		"2026-11-15T12:34:56+0100",
		"2026-11-15T12:34:56+01",
		"2026-11-15t12:34:56z",
		"2026-11-15suffix",
		"2026-11-15T12:34:56Zsuffix",
		"+2026-11-15",
		"-2026-11-15",
	}

	for _, input := range inputs {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			requireLexError(t, stream, Position{Line: 1, Column: 1}, "invalid date literal")
		})
	}
}

func TestLexDurationLiterals(t *testing.T) {
	inputs := []string{
		"0s",
		"30s",
		"15m",
		"2h",
		"30d",
		"2w",
		"1M",
		"1y",
		"1.5h",
		"0.25s",
		"2h30m",
		"2h30m15.5s",
		"1y2M3w4d5h6m7s",
		"2h30",
		"2h0",
		"2h00",
		"2h5",
		"2h59",
	}

	for _, input := range inputs {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			assert.Equal(t, Token{Type: TokenDuration, Value: input, Position: Position{Line: 1, Column: 1}}, requireNext(t, stream))
			requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
		})
	}
}

func TestLexRelativeTimeLiterals(t *testing.T) {
	inputs := []string{
		"-30d",
		"-2w",
		"-1y",
		"-1M",
		"-1m",
		"-1h",
		"-1.5h",
		"-2h30",
		"-2h30m",
		"+30d",
		"+2h30",
		"+1y2M",
		"-0s",
		"now",
	}

	for _, input := range inputs {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			assert.Equal(t, Token{Type: TokenRelativeTime, Value: input, Position: Position{Line: 1, Column: 1}}, requireNext(t, stream))
			requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
		})
	}
}

func TestLexNowLiteral(t *testing.T) {
	inputs := map[string]string{
		"now": "now",
		"NOW": "now",
		"NoW": "now",
	}
	for input, value := range inputs {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			assert.Equal(t, Token{Type: TokenRelativeTime, Value: value, Position: Position{Line: 1, Column: 1}}, requireNext(t, stream))
			requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
		})
	}

	for _, input := range []string{"nowhere", "now.value", "now_1", "now2"} {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			assert.Equal(t, Token{Type: TokenIdent, Value: input, Position: Position{Line: 1, Column: 1}}, requireNext(t, stream))
			requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
		})
	}
}

func TestLexSignedNumbers(t *testing.T) {
	inputs := []string{"-42", "+42", "-0.5", "+0.5", "-0"}

	for _, input := range inputs {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			assert.Equal(t, Token{Type: TokenNumber, Value: input, Position: Position{Line: 1, Column: 1}}, requireNext(t, stream))
			requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: utf8.RuneCountInString(input) + 1})
		})
	}
}

func TestLexInvalidNumbersAndDurations(t *testing.T) {
	inputs := []string{
		"1.",
		"1..2",
		"1.2.3",
		"1e3",
		"1_000",
		"123abc",
		"1fortnight",
		"1H",
		"1hour",
		"1mox",
		"2h30foo",
		"2h60",
		"2h300",
		"2h30.5",
		"1.5h30",
		"2h30m5",
		"2h_30m",
		"2h.5m",
		"1h++",
		"--1h",
		"+-1h",
		"-+1h",
		"++1h",
		"-now",
		"+now",
		"- 1h",
		"+ 1h",
		"2hAND",
		"-١٢.٥",
		"-١٢",
		"1٢",
		"+٣d",
	}

	for _, input := range inputs {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			requireLexError(t, stream, Position{Line: 1, Column: 1}, "invalid")
		})
	}
}

func TestLexTemporalQuery(t *testing.T) {
	input := "ż >= 2026-11-15T12:34:56+01:00\r\nand (duration>=2h30 or start in (-30d,now))"
	stream := newStream(t, input)
	expected := []Token{
		{Type: TokenIdent, Value: "ż", Position: Position{Offset: 0, Line: 1, Column: 1}},
		{Type: TokenOperator, Value: ">=", Position: Position{Offset: 3, Line: 1, Column: 3}},
		{Type: TokenDate, Value: "2026-11-15T12:34:56+01:00", Position: Position{Offset: 6, Line: 1, Column: 6}},
		{Type: TokenKeyword, Value: "and", Position: Position{Offset: 33, Line: 2, Column: 1}},
		{Type: TokenLeftParen, Value: "(", Position: Position{Offset: 37, Line: 2, Column: 5}},
		{Type: TokenIdent, Value: "duration", Position: Position{Offset: 38, Line: 2, Column: 6}},
		{Type: TokenOperator, Value: ">=", Position: Position{Offset: 46, Line: 2, Column: 14}},
		{Type: TokenDuration, Value: "2h30", Position: Position{Offset: 48, Line: 2, Column: 16}},
		{Type: TokenKeyword, Value: "or", Position: Position{Offset: 53, Line: 2, Column: 21}},
		{Type: TokenIdent, Value: "start", Position: Position{Offset: 56, Line: 2, Column: 24}},
		{Type: TokenKeyword, Value: "in", Position: Position{Offset: 62, Line: 2, Column: 30}},
		{Type: TokenLeftParen, Value: "(", Position: Position{Offset: 65, Line: 2, Column: 33}},
		{Type: TokenRelativeTime, Value: "-30d", Position: Position{Offset: 66, Line: 2, Column: 34}},
		{Type: TokenComma, Value: ",", Position: Position{Offset: 70, Line: 2, Column: 38}},
		{Type: TokenRelativeTime, Value: "now", Position: Position{Offset: 71, Line: 2, Column: 39}},
		{Type: TokenRightParen, Value: ")", Position: Position{Offset: 74, Line: 2, Column: 42}},
		{Type: TokenRightParen, Value: ")", Position: Position{Offset: 75, Line: 2, Column: 43}},
	}

	for _, want := range expected {
		assert.Equal(t, want, requireNext(t, stream))
	}
	requireEOF(t, stream, Position{Offset: 76, Line: 2, Column: 44})
}

func TestLexLiteralErrorPositions(t *testing.T) {
	for _, literal := range []string{"2026-02-29", "2h99", "-2fortnights", "1.2.3"} {
		t.Run(literal, func(t *testing.T) {
			stream := newStream(t, "ż\r\n\t"+literal)

			requireNext(t, stream)
			requireLexError(t, stream, Position{Offset: 5, Line: 2, Column: 2}, "invalid")
		})
	}
}

func TestLexQuotedTemporalLiteralsRemainStrings(t *testing.T) {
	inputs := map[string]string{
		`"2026-11-15"`: "2026-11-15",
		`'2h30'`:       "2h30",
		`"-30d"`:       "-30d",
		`'NOW'`:        "NOW",
		`"2026-02-29"`: "2026-02-29",
	}
	for input, value := range inputs {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			assert.Equal(t, Token{Type: TokenString, Value: value, Position: Position{Line: 1, Column: 1}}, requireNext(t, stream))
			requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
		})
	}
}
