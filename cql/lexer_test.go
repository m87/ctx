package cql

import (
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func newStream(t *testing.T, input string) *TokenStream {
	t.Helper()
	stream := NewLexer(input).Stream()
	t.Cleanup(stream.Stop)
	return stream
}

func requireNext(t *testing.T, stream *TokenStream) Token {
	t.Helper()
	tok, err, ok := stream.Next()
	require.True(t, ok)
	require.NoError(t, err)
	return tok
}

func requireEOF(t *testing.T, stream *TokenStream, pos Position) {
	t.Helper()
	tok := requireNext(t, stream)
	assert.Equal(t, TokenEOF, tok.Type)
	assert.Equal(t, "", tok.Value)
	assert.Equal(t, pos, tok.Position)
}

func requireLexError(t *testing.T, stream *TokenStream, pos Position, message string) {
	t.Helper()
	_, err, ok := stream.Next()
	require.True(t, ok)
	var lexErr *LexError
	require.ErrorAs(t, err, &lexErr)
	assert.Equal(t, pos, lexErr.Position)
	assert.Contains(t, lexErr.Message, message)

	_, _, ok = stream.Next()
	assert.False(t, ok)
}

func TestLexEmptyInput(t *testing.T) {
	stream := newStream(t, "")

	requireEOF(t, stream, Position{Offset: 0, Line: 1, Column: 1})
}

func TestLexBlankInput(t *testing.T) {
	input := "   \n  \t  "
	stream := newStream(t, input)

	requireEOF(t, stream, Position{Offset: len(input), Line: 2, Column: 6})
}

func TestLexSingleRuneOperator(t *testing.T) {
	inputs := []string{"<", ">", "~"}

	for _, input := range inputs {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			tok := requireNext(t, stream)
			assert.Equal(t, TokenOperator, tok.Type)
			assert.Equal(t, input, tok.Value)
			assert.Equal(t, Position{Offset: 0, Line: 1, Column: 1}, tok.Position)

			requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
		})
	}
}

func TestLexSingleExclamationOperator(t *testing.T) {
	input := "!"
	stream := newStream(t, input)

	_, err, _ := stream.Next()
	require.Error(t, err)
	require.IsType(t, &LexError{}, err)
	require.ErrorContains(t, err, "unsupported operator")
}

func TestLexUnsupportedOperator(t *testing.T) {
	inputs := []string{"+", "-", "*", "/", "&", "|", "^", "%"}

	for _, input := range inputs {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			_, err, ok := stream.Next()
			require.True(t, ok)
			var lexErr *LexError
			require.ErrorAs(t, err, &lexErr)
			assert.Equal(t, Position{Offset: 0, Line: 1, Column: 1}, lexErr.Position)
		})
	}
}

func TestLexComplexOperator(t *testing.T) {
	inputs := []string{"==", "!=", "<=", ">="}

	for _, input := range inputs {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			tok := requireNext(t, stream)
			assert.Equal(t, TokenOperator, tok.Type)
			assert.Equal(t, input, tok.Value)
			assert.Equal(t, Position{Offset: 0, Line: 1, Column: 1}, tok.Position)

			requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
		})
	}
}

func TestLexStringLiteral(t *testing.T) {
	input := `"Hello, World!"`
	stream := newStream(t, input)

	tok := requireNext(t, stream)
	assert.Equal(t, TokenString, tok.Type)
	assert.Equal(t, "Hello, World!", tok.Value)
	assert.Equal(t, Position{Offset: 0, Line: 1, Column: 1}, tok.Position)

	requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
}

func TestLexUnterminatedString(t *testing.T) {
	stream := newStream(t, `<= "abc`)

	requireNext(t, stream)

	_, err, ok := stream.Next()
	require.True(t, ok)
	var lexErr *LexError
	require.ErrorAs(t, err, &lexErr)
	assert.Equal(t, Position{Offset: 3, Line: 1, Column: 4}, lexErr.Position)

	_, _, ok = stream.Next()
	assert.False(t, ok)
}

func TestLexMultipleTokens(t *testing.T) {
	input := "<= 'a'\n!= \"b\""
	stream := newStream(t, input)

	expected := []Token{
		{Type: TokenOperator, Value: "<=", Position: Position{Offset: 0, Line: 1, Column: 1}},
		{Type: TokenString, Value: "a", Position: Position{Offset: 3, Line: 1, Column: 4}},
		{Type: TokenOperator, Value: "!=", Position: Position{Offset: 7, Line: 2, Column: 1}},
		{Type: TokenString, Value: "b", Position: Position{Offset: 10, Line: 2, Column: 4}},
	}
	for _, want := range expected {
		assert.Equal(t, want, requireNext(t, stream))
	}

	requireEOF(t, stream, Position{Offset: len(input), Line: 2, Column: 7})
}

func TestLexKeywordToken(t *testing.T) {
	input := "aNd OR not iN"
	stream := newStream(t, input)

	expected := []Token{
		{Type: TokenKeyword, Value: "and", Position: Position{Offset: 0, Line: 1, Column: 1}},
		{Type: TokenKeyword, Value: "or", Position: Position{Offset: 4, Line: 1, Column: 5}},
		{Type: TokenKeyword, Value: "not", Position: Position{Offset: 7, Line: 1, Column: 8}},
		{Type: TokenKeyword, Value: "in", Position: Position{Offset: 11, Line: 1, Column: 12}},
	}
	for _, want := range expected {
		assert.Equal(t, want, requireNext(t, stream))
	}

	requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
}

func TestLexComplexInput(t *testing.T) {
	input := `AND "string" <= 123.45 OR 'another string' != 'string'`
	stream := newStream(t, input)

	expected := []Token{
		{Type: TokenKeyword, Value: "and", Position: Position{Offset: 0, Line: 1, Column: 1}},
		{Type: TokenString, Value: "string", Position: Position{Offset: 4, Line: 1, Column: 5}},
		{Type: TokenOperator, Value: "<=", Position: Position{Offset: 13, Line: 1, Column: 14}},
		{Type: TokenNumber, Value: "123.45", Position: Position{Offset: 16, Line: 1, Column: 17}},
		{Type: TokenKeyword, Value: "or", Position: Position{Offset: 23, Line: 1, Column: 24}},
		{Type: TokenString, Value: "another string", Position: Position{Offset: 26, Line: 1, Column: 27}},
		{Type: TokenOperator, Value: "!=", Position: Position{Offset: 43, Line: 1, Column: 44}},
		{Type: TokenString, Value: "string", Position: Position{Offset: 46, Line: 1, Column: 47}},
	}
	for _, want := range expected {
		assert.Equal(t, want, requireNext(t, stream))
	}
	requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
}

func TestLexIdentToken(t *testing.T) {
	input := "order_id android _x1"
	stream := newStream(t, input)

	expected := []Token{
		{Type: TokenIdent, Value: "order_id", Position: Position{Offset: 0, Line: 1, Column: 1}},
		{Type: TokenIdent, Value: "android", Position: Position{Offset: 9, Line: 1, Column: 10}},
		{Type: TokenIdent, Value: "_x1", Position: Position{Offset: 17, Line: 1, Column: 18}},
	}
	for _, want := range expected {
		assert.Equal(t, want, requireNext(t, stream))
	}

	requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
}

func TestLexNumberToken(t *testing.T) {
	inputs := []string{"0", "42", "123.45"}

	for _, input := range inputs {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			tok := requireNext(t, stream)
			assert.Equal(t, Token{Type: TokenNumber, Value: input, Position: Position{Offset: 0, Line: 1, Column: 1}}, tok)

			requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
		})
	}
}

func TestLexParentheses(t *testing.T) {
	input := "(a AND b) OR (c != d)"
	stream := newStream(t, input)

	expected := []Token{
		{Type: TokenLeftParen, Value: "(", Position: Position{Offset: 0, Line: 1, Column: 1}},
		{Type: TokenIdent, Value: "a", Position: Position{Offset: 1, Line: 1, Column: 2}},
		{Type: TokenKeyword, Value: "and", Position: Position{Offset: 3, Line: 1, Column: 4}},
		{Type: TokenIdent, Value: "b", Position: Position{Offset: 7, Line: 1, Column: 8}},
		{Type: TokenRightParen, Value: ")", Position: Position{Offset: 8, Line: 1, Column: 9}},
		{Type: TokenKeyword, Value: "or", Position: Position{Offset: 10, Line: 1, Column: 11}},
		{Type: TokenLeftParen, Value: "(", Position: Position{Offset: 13, Line: 1, Column: 14}},
		{Type: TokenIdent, Value: "c", Position: Position{Offset: 14, Line: 1, Column: 15}},
		{Type: TokenOperator, Value: "!=", Position: Position{Offset: 16, Line: 1, Column: 17}},
		{Type: TokenIdent, Value: "d", Position: Position{Offset: 19, Line: 1, Column: 20}},
		{Type: TokenRightParen, Value: ")", Position: Position{Offset: 20, Line: 1, Column: 21}},
	}
	for _, want := range expected {
		assert.Equal(t, want, requireNext(t, stream))
	}

	requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
}

func TestLexCommaToken(t *testing.T) {
	input := "a, b, c"
	stream := newStream(t, input)

	expected := []Token{
		{Type: TokenIdent, Value: "a", Position: Position{Offset: 0, Line: 1, Column: 1}},
		{Type: TokenComma, Value: ",", Position: Position{Offset: 1, Line: 1, Column: 2}},
		{Type: TokenIdent, Value: "b", Position: Position{Offset: 3, Line: 1, Column: 4}},
		{Type: TokenComma, Value: ",", Position: Position{Offset: 4, Line: 1, Column: 5}},
		{Type: TokenIdent, Value: "c", Position: Position{Offset: 6, Line: 1, Column: 7}},
	}
	for _, want := range expected {
		assert.Equal(t, want, requireNext(t, stream))
	}

	requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
}

func TestLexSingleEqualSignOperator(t *testing.T) {
	input := "="
	stream := newStream(t, input)

	tok := requireNext(t, stream)
	assert.Equal(t, TokenOperator, tok.Type)
	assert.Equal(t, "==", tok.Value)
	assert.Equal(t, Position{Offset: 0, Line: 1, Column: 1}, tok.Position)

	requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
}

func TestLexComplexIdentifiers(t *testing.T) {
	input := "session.duration session.start"
	stream := newStream(t, input)

	expected := []Token{
		{Type: TokenIdent, Value: "session.duration", Position: Position{Offset: 0, Line: 1, Column: 1}},
		{Type: TokenIdent, Value: "session.start", Position: Position{Offset: 17, Line: 1, Column: 18}},
	}
	for _, want := range expected {
		assert.Equal(t, want, requireNext(t, stream))
	}

	requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
}

func TestLexEscapedString(t *testing.T) {
	inputs := []string{
		`"Hello \"World\"!"`,
		`'It\'s a test'`,
		`"Line 1\nLine 2"`,
		`'Tab\tCharacter'`,
		`"Backslash\\Test"`,
		`"Carriage\rReturn"`,
	}

	expectedValues := []string{
		`Hello "World"!`,
		`It's a test`,
		"Line 1\nLine 2",
		"Tab\tCharacter",
		"Backslash\\Test",
		"Carriage\rReturn",
	}

	for i, input := range inputs {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			tok := requireNext(t, stream)
			assert.Equal(t, TokenString, tok.Type)
			assert.Equal(t, expectedValues[i], tok.Value)
			assert.Equal(t, Position{Offset: 0, Line: 1, Column: 1}, tok.Position)

			requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
		})
	}

}

func TestLexNewLineInString(t *testing.T) {
	input := "\"Hello\nWorld\""
	stream := newStream(t, input)

	_, err, ok := stream.Next()
	require.True(t, ok)
	var lexErr *LexError
	require.ErrorAs(t, err, &lexErr)
	assert.Equal(t, Position{Offset: 6, Line: 1, Column: 7}, lexErr.Position)
	assert.Equal(t, `newline in string, use \n`, lexErr.Message)

	_, _, ok = stream.Next()
	assert.False(t, ok)
}

func TestLexBackslashAtEndOfString(t *testing.T) {
	stream := newStream(t, "\"Hello\\\"")

	requireLexError(t, stream, Position{Offset: 0, Line: 1, Column: 1}, "unterminated string")
}

func TestLexInvalidEscapeSequence(t *testing.T) {
	inputs := map[string]Position{
		"\"Hello\\xWorld\"": {Offset: 6, Line: 1, Column: 7},
		`"a\qb"`:            {Offset: 2, Line: 1, Column: 3},
		`"Ł\qb"`:            {Offset: 3, Line: 1, Column: 3},
	}

	for input, pos := range inputs {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			requireLexError(t, stream, pos, "invalid escape sequence")
		})
	}
}

func TestLexInvalidUtf8(t *testing.T) {
	stream := newStream(t, string([]byte{0xff, 0xfe, 0xfd}))

	requireLexError(t, stream, Position{Offset: 0, Line: 1, Column: 1}, "invalid UTF-8 encoding")
}

func TestLexInvalidUtf8AfterToken(t *testing.T) {
	stream := newStream(t, "x\xff")

	requireNext(t, stream)
	requireLexError(t, stream, Position{Offset: 1, Line: 1, Column: 2}, "invalid UTF-8 encoding")
}

func TestLexInvalidUtf8InString(t *testing.T) {
	stream := newStream(t, "name = \"Ła\xffb\"")

	requireNext(t, stream)
	requireNext(t, stream)
	requireLexError(t, stream, Position{Offset: 11, Line: 1, Column: 11}, "invalid UTF-8")
}

func TestLexReplacementCharacterInString(t *testing.T) {
	input := "\"a�b\""
	stream := newStream(t, input)

	assert.Equal(t, Token{Type: TokenString, Value: "a�b", Position: Position{Offset: 0, Line: 1, Column: 1}}, requireNext(t, stream))

	requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: 6})
}

func TestLexMultibyteLetterPositions(t *testing.T) {
	input := `name = "Ł" and`
	stream := newStream(t, input)

	expected := []Token{
		{Type: TokenIdent, Value: "name", Position: Position{Offset: 0, Line: 1, Column: 1}},
		{Type: TokenOperator, Value: "==", Position: Position{Offset: 5, Line: 1, Column: 6}},
		{Type: TokenString, Value: "Ł", Position: Position{Offset: 7, Line: 1, Column: 8}},
		{Type: TokenKeyword, Value: "and", Position: Position{Offset: 12, Line: 1, Column: 12}},
	}
	for _, want := range expected {
		assert.Equal(t, want, requireNext(t, stream))
	}

	requireEOF(t, stream, Position{Offset: 15, Line: 1, Column: 15})
}

func TestLexCRLFWithPolishLetters(t *testing.T) {
	input := "name = 'żółw'\r\nAND opis"
	stream := newStream(t, input)

	expected := []Token{
		{Type: TokenIdent, Value: "name", Position: Position{Offset: 0, Line: 1, Column: 1}},
		{Type: TokenOperator, Value: "==", Position: Position{Offset: 5, Line: 1, Column: 6}},
		{Type: TokenString, Value: "żółw", Position: Position{Offset: 7, Line: 1, Column: 8}},
		{Type: TokenKeyword, Value: "and", Position: Position{Offset: 18, Line: 2, Column: 1}},
		{Type: TokenIdent, Value: "opis", Position: Position{Offset: 22, Line: 2, Column: 5}},
	}
	for _, want := range expected {
		assert.Equal(t, want, requireNext(t, stream))
	}

	requireEOF(t, stream, Position{Offset: len(input), Line: 2, Column: 9})
}

func TestLexTabAndCRLFPositions(t *testing.T) {
	input := "a\tŁ\r\nb"
	stream := newStream(t, input)

	expected := []Token{
		{Type: TokenIdent, Value: "a", Position: Position{Offset: 0, Line: 1, Column: 1}},
		{Type: TokenIdent, Value: "Ł", Position: Position{Offset: 2, Line: 1, Column: 3}},
		{Type: TokenIdent, Value: "b", Position: Position{Offset: 6, Line: 2, Column: 1}},
	}
	for _, want := range expected {
		assert.Equal(t, want, requireNext(t, stream))
	}

	requireEOF(t, stream, Position{Offset: len(input), Line: 2, Column: 2})
}

func TestLexKeywordCaseInsensitive(t *testing.T) {
	input := "AND and AnD"
	stream := newStream(t, input)

	expected := []Token{
		{Type: TokenKeyword, Value: "and", Position: Position{Offset: 0, Line: 1, Column: 1}},
		{Type: TokenKeyword, Value: "and", Position: Position{Offset: 4, Line: 1, Column: 5}},
		{Type: TokenKeyword, Value: "and", Position: Position{Offset: 8, Line: 1, Column: 9}},
	}
	for _, want := range expected {
		assert.Equal(t, want, requireNext(t, stream))
	}

	requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
}

func TestLexEquivalentQuotesAndEquals(t *testing.T) {
	input := `'a' "a" = ==`
	stream := newStream(t, input)

	expected := []Token{
		{Type: TokenString, Value: "a", Position: Position{Offset: 0, Line: 1, Column: 1}},
		{Type: TokenString, Value: "a", Position: Position{Offset: 4, Line: 1, Column: 5}},
		{Type: TokenOperator, Value: "==", Position: Position{Offset: 8, Line: 1, Column: 9}},
		{Type: TokenOperator, Value: "==", Position: Position{Offset: 10, Line: 1, Column: 11}},
	}
	for _, want := range expected {
		assert.Equal(t, want, requireNext(t, stream))
	}

	requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
}

func TestLexErrorFormat(t *testing.T) {
	stream := newStream(t, "name = 'abc")

	requireNext(t, stream)
	requireNext(t, stream)
	_, err, ok := stream.Next()
	require.True(t, ok)
	assert.EqualError(t, err, "1:8: unterminated string")
}

func TestLexUnquotedWordsWithPunctuation(t *testing.T) {
	for _, tc := range []struct {
		input string
		kind  TokenType
	}{
		{"my-project", TokenIdent},
		{"feature/api", TokenIdent},
		{"a:b", TokenIdent},
		{"x.y-z/w%", TokenIdent},
		{"_tmp-1", TokenIdent},
		{"b0e4c756-b0e4-4b1e-83eb-43515c163600", TokenIdent},
		{"żółw-1/ą%", TokenIdent},
		{"and-more", TokenIdent},
		{"android", TokenIdent},
		{"now-1", TokenIdent},
		{"in/out", TokenIdent},
		{"50%", TokenIdent},
		{"1/2", TokenIdent},
		{"2026/11", TokenIdent},
		{"2h/day", TokenIdent},
		{"100%-done", TokenIdent},
	} {
		t.Run(tc.input, func(t *testing.T) {
			stream := newStream(t, tc.input)
			assert.Equal(t, Token{Type: tc.kind, Value: tc.input, Position: Position{Line: 1, Column: 1}}, requireNext(t, stream))
			requireEOF(t, stream, Position{Offset: len(tc.input), Line: 1, Column: utf8.RuneCountInString(tc.input) + 1})
		})
	}
}

func TestLexWordStopsAtSeparators(t *testing.T) {
	input := "my-project=feature/api,(50%)'x'~a:b<c"
	stream := newStream(t, input)
	for _, want := range []Token{
		{Type: TokenIdent, Value: "my-project", Position: Position{Offset: 0, Line: 1, Column: 1}},
		{Type: TokenOperator, Value: "==", Position: Position{Offset: 10, Line: 1, Column: 11}},
		{Type: TokenIdent, Value: "feature/api", Position: Position{Offset: 11, Line: 1, Column: 12}},
		{Type: TokenComma, Value: ",", Position: Position{Offset: 22, Line: 1, Column: 23}},
		{Type: TokenLeftParen, Value: "(", Position: Position{Offset: 23, Line: 1, Column: 24}},
		{Type: TokenIdent, Value: "50%", Position: Position{Offset: 24, Line: 1, Column: 25}},
		{Type: TokenRightParen, Value: ")", Position: Position{Offset: 27, Line: 1, Column: 28}},
		{Type: TokenString, Value: "x", Position: Position{Offset: 28, Line: 1, Column: 29}},
		{Type: TokenOperator, Value: "~", Position: Position{Offset: 31, Line: 1, Column: 32}},
		{Type: TokenIdent, Value: "a:b", Position: Position{Offset: 32, Line: 1, Column: 33}},
		{Type: TokenOperator, Value: "<", Position: Position{Offset: 35, Line: 1, Column: 36}},
		{Type: TokenIdent, Value: "c", Position: Position{Offset: 36, Line: 1, Column: 37}},
	} {
		assert.Equal(t, want, requireNext(t, stream))
	}
	requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: len(input) + 1})
}

func TestLexLiteralLikeWordsStayErrors(t *testing.T) {
	for _, tc := range []struct {
		input   string
		message string
	}{
		{"-project", "invalid"},
		{"+project", "invalid"},
		{"-50%", "invalid"},
		{"-a/b", "invalid"},
		{"6786c756-b0e4-4b1e-83eb-43515c163600", "invalid date literal"},
		{"3d-printing", "invalid date literal"},
		{"10:30", "invalid date literal"},
		{"2026-02-30", "invalid date literal"},
		{"2h60", "invalid number or duration literal"},
		{"123abc", "invalid number or duration literal"},
	} {
		t.Run(tc.input, func(t *testing.T) {
			stream := newStream(t, tc.input)
			requireLexError(t, stream, Position{Line: 1, Column: 1}, tc.message)
		})
	}
}

func TestLexQuotedPunctuatedTextRemainsString(t *testing.T) {
	for _, value := range []string{"50%", "my-project", "feature/api", "a:b", "123abc", "6786c756-b0e4", "6786c756-b0e4-4b1e-83eb-43515c163600", "-project", "2h60", "2026-02-30"} {
		t.Run(value, func(t *testing.T) {
			stream := newStream(t, `"`+value+`"`)
			assert.Equal(t, Token{Type: TokenString, Value: value, Position: Position{Line: 1, Column: 1}}, requireNext(t, stream))
		})
	}
}

func TestLexUnicodeDigitsStartWords(t *testing.T) {
	inputs := []string{"١٢", "١h", "٢٠٢٦-plan", "projekt١٢", "zadanie_٣", "٣.١٤"}

	for _, input := range inputs {
		t.Run(input, func(t *testing.T) {
			stream := newStream(t, input)

			assert.Equal(t, Token{Type: TokenIdent, Value: input, Position: Position{Line: 1, Column: 1}}, requireNext(t, stream))
			requireEOF(t, stream, Position{Offset: len(input), Line: 1, Column: utf8.RuneCountInString(input) + 1})
		})
	}
}

func TestLexTrailingBackslashOutsideString(t *testing.T) {
	for _, tc := range []struct {
		prefix string
		tokens int
		pos    Position
	}{
		{"", 0, Position{Line: 1, Column: 1}},
		{"x\n'🦊ł'", 2, Position{Offset: 10, Line: 2, Column: 5}},
	} {
		t.Run(tc.prefix+"\\", func(t *testing.T) {
			stream := newStream(t, tc.prefix+"\\")
			for range tc.tokens {
				requireNext(t, stream)
			}
			requireLexError(t, stream, tc.pos, "unexpected character '\\\\'")
		})
	}
}

func TestLexConsumerStopsEarly(t *testing.T) {
	for _, prefix := range [][]string{nil, {"name"}, {"name", "=="}} {
		t.Run("after "+strings.Join(prefix, " "), func(t *testing.T) {
			stream := newStream(t, "name = value and other = 1")
			for _, value := range prefix {
				require.Equal(t, value, requireNext(t, stream).Value)
			}
			stream.Stop()
			_, err, ok := stream.Next()
			require.NoError(t, err)
			require.False(t, ok)
		})
	}
}

func TestLexMonthUnitHint(t *testing.T) {
	cases := []struct {
		input   string
		message string
	}{
		{"-1mo", `invalid duration literal "-1mo": months are written as M, like -1M`},
		{"+1mo", `invalid duration literal "+1mo": months are written as M, like +1M`},
		{"1y2mo", `invalid duration literal "1y2mo": months are written as M, like 1y2M`},
		{"12mo", `invalid duration literal "12mo": months are written as M, like 12M`},
		{"1mox", `invalid number or duration literal "1mox"`},
		{"-1Mo", `invalid number or duration literal "-1Mo"`},
	}

	for _, testCase := range cases {
		t.Run(testCase.input, func(t *testing.T) {
			_, err, ok := newStream(t, testCase.input).Next()
			require.True(t, ok)
			assert.EqualError(t, err, "1:1: "+testCase.message)
		})
	}
}

func TestLexStringDiagnostics(t *testing.T) {
	cases := []struct {
		name     string
		input    string
		position Position
		message  string
	}{
		{"unterminated points at opening quote", "name = 'abc", Position{Offset: 7, Line: 1, Column: 8}, "unterminated string"},
		{"unterminated on second line", "x\n\"ab", Position{Offset: 2, Line: 2, Column: 1}, "unterminated string"},
		{"unterminated after escape", `"ab\"`, Position{Offset: 0, Line: 1, Column: 1}, "unterminated string"},
		{"lone backslash at end", `"ab\`, Position{Offset: 0, Line: 1, Column: 1}, "unterminated string"},
		{"LF", "\"a\nb\"", Position{Offset: 2, Line: 1, Column: 3}, `newline in string, use \n`},
		{"CR", "'a\rb'", Position{Offset: 2, Line: 1, Column: 3}, `newline in string, use \r`},
		{"CRLF reported at CR", "\"a\r\nb\"", Position{Offset: 2, Line: 1, Column: 3}, `newline in string, use \r`},
		{"newline after unicode", "\"Łó\n\"", Position{Offset: 5, Line: 1, Column: 4}, `newline in string, use \n`},
		{"invalid escape", `"a\qb"`, Position{Offset: 2, Line: 1, Column: 3}, `invalid escape sequence "\\q"`},
		{"escaped newline", "\"a\\\nb\"", Position{Offset: 2, Line: 1, Column: 3}, `invalid escape sequence "\\\n"`},
		{"escaped unicode letter", `"a\ł"`, Position{Offset: 2, Line: 1, Column: 3}, `invalid escape sequence "\\ł"`},
		{"backslash before invalid UTF-8", "\"a\\\xff\"", Position{Offset: 3, Line: 1, Column: 4}, "invalid UTF-8 encoding"},
		{"invalid UTF-8 in string", "\"a\xffb\"", Position{Offset: 2, Line: 1, Column: 3}, "invalid UTF-8 encoding"},
	}

	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			var lexErr *LexError
			for token, err := range NewLexer(testCase.input).lex() {
				if err != nil {
					require.ErrorAs(t, err, &lexErr)
					break
				}
				require.NotEqual(t, TokenEOF, token.Type, "expected an error")
			}
			require.NotNil(t, lexErr)
			assert.Equal(t, testCase.position, lexErr.Position)
			assert.Equal(t, testCase.message, lexErr.Message)
		})
	}
}

func TestLexInvalidUtf8HasOneMessageEverywhere(t *testing.T) {
	cases := []struct {
		name     string
		input    string
		position Position
	}{
		{"alone", "\xff", Position{Offset: 0, Line: 1, Column: 1}},
		{"inside word", "ab\xffc", Position{Offset: 2, Line: 1, Column: 3}},
		{"inside number", "12\xff", Position{Offset: 2, Line: 1, Column: 3}},
		{"after operator", "name =\xff", Position{Offset: 6, Line: 1, Column: 7}},
		{"inside string", "'a\xff'", Position{Offset: 2, Line: 1, Column: 3}},
		{"second line", "a\n\xff", Position{Offset: 2, Line: 2, Column: 1}},
	}

	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			var lexErr *LexError
			for _, err := range NewLexer(testCase.input).lex() {
				if err != nil {
					require.ErrorAs(t, err, &lexErr)
					break
				}
			}
			require.NotNil(t, lexErr)
			assert.Equal(t, testCase.position, lexErr.Position)
			assert.Equal(t, "invalid UTF-8 encoding", lexErr.Message)
		})
	}
}

func TestLexReplacementCharacterOutsideStringIsUnexpected(t *testing.T) {
	stream := newStream(t, "a �")

	requireNext(t, stream)
	requireLexError(t, stream, Position{Offset: 2, Line: 1, Column: 3}, `unexpected character '�'`)
}

func TestLexStreamEndsAfterDiagnostic(t *testing.T) {
	stream := newStream(t, "name = \"a\nb\" and x = 1")

	requireNext(t, stream)
	requireNext(t, stream)
	requireLexError(t, stream, Position{Offset: 9, Line: 1, Column: 10}, "newline in string")
	_, _, ok := stream.Next()
	assert.False(t, ok)
}
