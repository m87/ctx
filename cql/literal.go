package cql

import (
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode"
)

var (
	numberLiteralPattern = regexp.MustCompile(`^[+-]?[0-9]+(\.[0-9]+)?$`)
	dateLiteralPattern   = regexp.MustCompile(`^[0-9]{4}-[0-9]{2}-[0-9]{2}` +
		`(T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?` +
		`(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9]))?$`)
	durationLiteralPattern        = regexp.MustCompile(`^([0-9]+(\.[0-9]+)?(y|M|w|d|h|m|s))+$`)
	compactDurationLiteralPattern = regexp.MustCompile(`^[0-9]+h[0-5]?[0-9]$`)
)

func isNumericLiteralPart(r rune) bool {
	return unicode.IsLetter(r) || unicode.IsDigit(r) || strings.ContainsRune("_.:+-/%", r)
}

func containsTextOnlyRune(value string) bool {
	return strings.ContainsAny(value, "%/")
}

func (l *Lexer) lexNumericLiteral() (Token, error) {
	startPos := l.position
	for r, ok := l.peek(); ok && isNumericLiteralPart(r); r, ok = l.peek() {
		l.advance()
	}

	value := l.input[startPos.Offset:l.position.Offset]
	unsigned := value
	signed := value[0] == '-' || value[0] == '+'
	if signed {
		unsigned = value[1:]
	}
	if !signed && containsTextOnlyRune(value) {
		return Token{Type: TokenIdent, Value: value, Position: startPos}, nil
	}

	if strings.ContainsAny(unsigned, "-:") {
		return dateToken(value, startPos)
	}
	if numberLiteralPattern.MatchString(value) {
		return Token{Type: TokenNumber, Value: value, Position: startPos}, nil
	}
	if durationLiteralPattern.MatchString(unsigned) || compactDurationLiteralPattern.MatchString(unsigned) {
		tokenType := TokenDuration
		if signed {
			tokenType = TokenRelativeTime
		}
		return Token{Type: tokenType, Value: value, Position: startPos}, nil
	}

	if hint := monthUnitHint(unsigned); hint != "" {
		return Token{}, &LexError{Position: startPos, Message: fmt.Sprintf("invalid duration literal %q: months are written as M, like %s", value, value[:len(value)-len(unsigned)]+hint)}
	}
	return Token{}, &LexError{Position: startPos, Message: fmt.Sprintf("invalid number or duration literal %q", value)}
}

func monthUnitHint(unsigned string) string {
	if !strings.Contains(unsigned, "mo") {
		return ""
	}
	corrected := strings.ReplaceAll(unsigned, "mo", "M")
	if !durationLiteralPattern.MatchString(corrected) {
		return ""
	}
	return corrected
}

func isASCIIDigit(r rune) bool {
	return r >= '0' && r <= '9'
}

func dateToken(value string, position Position) (Token, error) {
	if !dateLiteralPattern.MatchString(value) {
		return Token{}, &LexError{Position: position, Message: fmt.Sprintf("invalid date literal %q", value)}
	}

	layout := time.DateOnly
	if strings.ContainsRune(value, 'T') {
		layout = time.RFC3339Nano
	}
	if _, err := time.Parse(layout, value); err != nil {
		return Token{}, &LexError{Position: position, Message: fmt.Sprintf("invalid date literal %q: %s", value, err)}
	}

	return Token{Type: TokenDate, Value: value, Position: position}, nil
}
