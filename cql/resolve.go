package cql

import (
	"fmt"
	"strconv"
	"strings"
	"time"
)

type QueryEnv struct {
	Now      time.Time
	Location *time.Location
}

type Value struct {
	Kind     ValueKind
	Text     string
	Bool     bool
	Instant  time.Time
	Duration time.Duration
	Count    int64
}

type Values map[*AstNode]Value

func (v Value) String() string {
	switch v.Kind {
	case ValueText:
		return literalText(&Token{Type: TokenString, Value: v.Text})
	case ValueStatus:
		return v.Text
	case ValueBool:
		return strconv.FormatBool(v.Bool)
	case ValueInstant:
		return v.Instant.Format(time.RFC3339Nano)
	case ValueDuration:
		return v.Duration.String()
	case ValueCount:
		return strconv.FormatInt(v.Count, 10)
	default:
		return "?"
	}
}

const (
	minInstantYear    = 1
	maxInstantYear    = 9999
	maxCalendarOffset = (maxInstantYear - minInstantYear + 1) * 12
)

func Resolve(result *CheckResult, env QueryEnv) (Values, error) {
	location := env.Location
	if location == nil {
		location = time.UTC
	}
	values := make(Values, len(result.literals))
	for _, literal := range result.literals {
		value, err := resolveLiteral(literal, env.Now, location)
		if err != nil {
			return nil, err
		}
		values[literal.node] = value
	}
	return values, nil
}

func resolveLiteral(literal checkedLiteral, now time.Time, location *time.Location) (Value, error) {
	token := literal.token
	switch literal.kind {
	case ValueText:
		return Value{Kind: ValueText, Text: token.Value}, nil
	case ValueStatus:
		return Value{Kind: ValueStatus, Text: strings.ToLower(token.Value)}, nil
	case ValueBool:
		return Value{Kind: ValueBool, Bool: strings.EqualFold(token.Value, "true")}, nil
	case ValueCount:
		count, err := strconv.ParseInt(token.Value, 10, 64)
		if err != nil {
			return Value{}, resolveError(literal, fmt.Sprintf("cannot read number %s", token.Value))
		}
		return Value{Kind: ValueCount, Count: count}, nil
	case ValueDuration:
		duration, err := durationValue(token)
		if err != nil {
			return Value{}, resolveError(literal, err.Error())
		}
		return Value{Kind: ValueDuration, Duration: duration}, nil
	case ValueInstant:
		instant, err := instantValue(token, now, location)
		if err != nil {
			return Value{}, resolveError(literal, err.Error())
		}
		if year := instant.Year(); year < minInstantYear || year > maxInstantYear {
			return Value{}, resolveError(literal, fmt.Sprintf("%s is out of range, the result must be in years 0001-9999", token.Value))
		}
		return Value{Kind: ValueInstant, Instant: instant}, nil
	}
	return Value{}, resolveError(literal, "unknown value kind")
}

func resolveError(literal checkedLiteral, message string) error {
	return &SemanticError{Position: literal.node.Token.Position, Message: message}
}

func durationValue(token *Token) (time.Duration, error) {
	if token.Type == TokenNumber {
		return 0, nil
	}
	segments, err := durationSegments(token.Value)
	if err != nil {
		return 0, err
	}
	total, ok := sumSegments(segments)
	if !ok {
		return 0, fmt.Errorf("%s is too large", token.Value)
	}
	return total, nil
}

const maxDuration = time.Duration(1<<63 - 1)

func segmentDuration(segment durationSegment) (time.Duration, error) {
	amount, err := strconv.ParseInt(segment.amount, 10, 64)
	if err != nil {
		return 0, err
	}
	unit := time.Duration(durationUnitSeconds[segment.unit]) * time.Second
	if amount > int64(maxDuration/unit) {
		return 0, fmt.Errorf("overflow")
	}
	return time.Duration(amount) * unit, nil
}

func instantValue(token *Token, now time.Time, location *time.Location) (time.Time, error) {
	switch token.Type {
	case TokenDate:
		if strings.ContainsRune(token.Value, 'T') {
			instant, err := time.Parse(time.RFC3339Nano, token.Value)
			return instant.UTC(), err
		}
		instant, err := time.ParseInLocation(time.DateOnly, token.Value, location)
		return instant.UTC(), err
	case TokenRelativeTime:
		if token.Value == "now" {
			return now.UTC(), nil
		}
		return relativeInstant(token.Value, now, location)
	}
	return time.Time{}, fmt.Errorf("cannot read %s as a point in time", token.Value)
}

func relativeInstant(value string, now time.Time, location *time.Location) (time.Time, error) {
	match := relativeOffsetPattern.FindStringSubmatch(value)
	if match == nil {
		return time.Time{}, fmt.Errorf("cannot read relative time %s", value)
	}
	amount, err := strconv.ParseInt(match[1], 10, 64)
	if err != nil {
		return time.Time{}, fmt.Errorf("%s is too large", value)
	}
	switch unit := match[2]; unit {
	case "M", "y":
		months := amount
		if unit == "y" {
			months = amount * 12
		}
		if amount > maxCalendarOffset || months > maxCalendarOffset {
			return time.Time{}, fmt.Errorf("%s is out of range, the result must be in years 0001-9999", value)
		}
		return now.In(location).AddDate(0, -int(months), 0).UTC(), nil
	default:
		offset, err := segmentDuration(durationSegment{amount: match[1], unit: unit})
		if err != nil {
			return time.Time{}, fmt.Errorf("%s is too large", value)
		}
		return now.Add(-offset).UTC(), nil
	}
}

func SexprWithValues(n *AstNode, values Values) string {
	var b strings.Builder
	writeSexprWithValues(&b, n, values)
	return b.String()
}

func writeSexprWithValues(b *strings.Builder, n *AstNode, values Values) {
	if value, ok := values[n]; ok {
		b.WriteString(value.String())
		return
	}
	switch n.Type {
	case AstNodeTypeRoot, AstNodeTypeIdentifier, AstNodeTypeLiteral:
		writeSexpr(b, n)
	default:
		b.WriteString("(")
		b.WriteString(sexprHead(n))
		for _, c := range n.Children {
			b.WriteString(" ")
			writeSexprWithValues(b, c, values)
		}
		b.WriteString(")")
	}
}
