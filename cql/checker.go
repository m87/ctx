package cql

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type SemanticError struct {
	Position Position
	Message  string
}

func (e *SemanticError) Error() string {
	return fmt.Sprintf("%d:%d: %s", e.Position.Line, e.Position.Column, e.Message)
}

type CheckResult struct {
	SessionScopes []*AstNode
	literals      []checkedLiteral
}

type checkedLiteral struct {
	node  *AstNode
	kind  ValueKind
	token *Token
}

type ValueKind int

const (
	ValueText ValueKind = iota
	ValueStatus
	ValueBool
	ValueInstant
	ValueDuration
	ValueCount
)

type operandSpec struct {
	kind      ValueKind
	operators []string
}

var (
	comparisonOperators = []string{"==", "!=", "<", "<=", ">", ">="}
	textOperators       = []string{"==", "!=", "~"}
	setOperators        = []string{"==", "!=", "~", "in", "not in"}
	statusOperators     = []string{"==", "!=", "in", "not in"}
	boolOperators       = []string{"==", "!="}
)

var fieldSpecs = map[string]operandSpec{
	"text":             {ValueText, textOperators},
	"name":             {ValueText, textOperators},
	"description":      {ValueText, textOperators},
	"label":            {ValueText, setOperators},
	"project":          {ValueText, setOperators},
	"status":           {ValueStatus, statusOperators},
	"archived":         {ValueBool, boolOperators},
	"start":            {ValueInstant, comparisonOperators},
	"end":              {ValueInstant, comparisonOperators},
	"duration":         {ValueDuration, comparisonOperators},
	"sessions":         {ValueCount, comparisonOperators},
	"session.start":    {ValueInstant, comparisonOperators},
	"session.end":      {ValueInstant, comparisonOperators},
	"session.duration": {ValueDuration, comparisonOperators},
}

var aggregateFunctions = map[string]bool{"min": true, "max": true, "sum": true, "mean": true}

const aggregateArgument = "session.duration"

func Check(root *AstNode) (*CheckResult, error) {
	if root == nil || root.Type == AstNodeTypeRoot {
		return &CheckResult{}, nil
	}
	result := &CheckResult{}
	if err := result.checkExpression(root); err != nil {
		return nil, err
	}
	collectSessionScopes(root, result)
	return result, nil
}

func (r *CheckResult) checkExpression(n *AstNode) error {
	switch {
	case n.Type == AstNodeTypeGrouping || n.Type == AstNodeTypeUnaryOp:
		return r.checkExpression(n.Children[0])
	case isLogicalOperator(n):
		if err := r.checkExpression(n.Children[0]); err != nil {
			return err
		}
		return r.checkExpression(n.Children[1])
	case n.Type == AstNodeTypeBinaryOp:
		return r.checkPredicate(n)
	default:
		return &SemanticError{Position: nodePosition(n), Message: fmt.Sprintf("unexpected %s node", n.Type)}
	}
}

func isLogicalOperator(n *AstNode) bool {
	return n.Type == AstNodeTypeBinaryOp && n.Token != nil &&
		(isKeyword(n.Token, "and") || isKeyword(n.Token, "or"))
}

func (r *CheckResult) checkPredicate(n *AstNode) error {
	operand, value := n.Children[0], n.Children[1]
	spec, name, err := operandSpecOf(operand)
	if err != nil {
		return err
	}
	if !allowsOperator(spec, n.Token.Value) {
		return &SemanticError{
			Position: n.Token.Position,
			Message:  fmt.Sprintf("operator %q is not allowed for %s", operatorText(n.Token), name),
		}
	}
	items := []*AstNode{value}
	if value.Type == AstNodeTypeList {
		items = value.Children
	}
	for _, item := range items {
		literal, err := checkValue(spec.kind, name, item.Token)
		if err != nil {
			return err
		}
		r.literals = append(r.literals, checkedLiteral{node: item, kind: spec.kind, token: literal})
	}
	return nil
}

func operandSpecOf(operand *AstNode) (operandSpec, string, error) {
	if operand.Type == AstNodeTypeFunctionCall {
		return functionSpecOf(operand)
	}
	name := strings.ToLower(operand.Token.Value)
	spec, ok := fieldSpecs[name]
	if !ok {
		return operandSpec{}, "", &SemanticError{Position: operand.Token.Position, Message: fmt.Sprintf("unknown field %q", operand.Token.Value)}
	}
	return spec, name, nil
}

func functionSpecOf(call *AstNode) (operandSpec, string, error) {
	name := strings.ToLower(call.Token.Value)
	if !aggregateFunctions[name] {
		return operandSpec{}, "", &SemanticError{Position: call.Token.Position, Message: fmt.Sprintf("unknown function %q, expected min, max, sum or mean", call.Token.Value)}
	}
	argument := call.Children[0].Token
	if strings.ToLower(argument.Value) != aggregateArgument {
		return operandSpec{}, "", &SemanticError{Position: argument.Position, Message: fmt.Sprintf("%s accepts only %s, got %q", name, aggregateArgument, argument.Value)}
	}
	return operandSpec{ValueDuration, comparisonOperators}, name + "(" + aggregateArgument + ")", nil
}

func allowsOperator(spec operandSpec, operator string) bool {
	for _, allowed := range spec.operators {
		if allowed == operator {
			return true
		}
	}
	return false
}

func checkValue(kind ValueKind, name string, token *Token) (*Token, error) {
	if kind == ValueText {
		return token, checkText(name, token)
	}
	literal := token
	if token.Type == TokenString {
		relexed, ok := relexString(token)
		if !ok {
			return nil, valueError(token, fmt.Sprintf("%s expects %s, got %s", name, kindDescription(kind), describeLiteral(token)))
		}
		literal = relexed
	}
	var message string
	switch kind {
	case ValueStatus:
		message = checkStatus(literal)
	case ValueBool:
		message = checkBool(literal)
	case ValueInstant:
		message = checkInstant(literal)
	case ValueDuration:
		message = checkDuration(literal)
	case ValueCount:
		message = checkCount(literal)
	}
	if message == "" {
		return literal, nil
	}
	return nil, valueError(token, fmt.Sprintf("%s %s", name, message))
}

func valueError(token *Token, message string) error {
	return &SemanticError{Position: token.Position, Message: message}
}

func relexString(token *Token) (*Token, bool) {
	stream := NewLexer(token.Value).Stream()
	defer stream.Stop()
	first, err, ok := stream.Next()
	if err != nil || !ok || first.Type == TokenEOF {
		return nil, false
	}
	last, err, ok := stream.Next()
	if err != nil || !ok || last.Type != TokenEOF {
		return nil, false
	}
	first.Position = token.Position
	return &first, true
}

func checkText(name string, token *Token) error {
	switch token.Type {
	case TokenString:
		return nil
	case TokenIdent:
		if !strings.EqualFold(token.Value, "true") && !strings.EqualFold(token.Value, "false") {
			return nil
		}
	}
	return valueError(token, fmt.Sprintf("%s expects text, got %s; to use it as text, put it in quotes: %s",
		name, describeLiteral(token), literalText(&Token{Type: TokenString, Value: token.Value})))
}

func checkStatus(token *Token) string {
	if token.Type == TokenIdent && (strings.EqualFold(token.Value, "active") || strings.EqualFold(token.Value, "inactive")) {
		return ""
	}
	return fmt.Sprintf("expects active or inactive, got %s", describeLiteral(token))
}

func checkBool(token *Token) string {
	if token.Type == TokenIdent && (strings.EqualFold(token.Value, "true") || strings.EqualFold(token.Value, "false")) {
		return ""
	}
	return fmt.Sprintf("expects true or false, got %s", describeLiteral(token))
}

var relativeOffsetPattern = regexp.MustCompile(`^-([0-9]+)(M|y|w|d|h|m|s)$`)

func checkInstant(token *Token) string {
	switch token.Type {
	case TokenDate:
		if strings.HasPrefix(token.Value, "0000") {
			return fmt.Sprintf("date %s is out of range, years must be 0001-9999", token.Value)
		}
		return ""
	case TokenRelativeTime:
		if token.Value == "now" {
			return ""
		}
		if strings.HasPrefix(token.Value, "+") {
			return fmt.Sprintf("relative time must point to the past, use -%s instead of %s", token.Value[1:], token.Value)
		}
		if strings.Contains(token.Value, ".") {
			return fmt.Sprintf("relative time does not allow fractions, got %s", token.Value)
		}
		match := relativeOffsetPattern.FindStringSubmatch(token.Value)
		if match == nil {
			return fmt.Sprintf("relative time allows a single unit like -30d, got compound offset %s", token.Value)
		}
		if _, err := strconv.ParseInt(match[1], 10, 64); err != nil {
			return fmt.Sprintf("relative time %s is too large", token.Value)
		}
		return ""
	}
	return fmt.Sprintf("expects a date, RFC 3339 time, now or relative time like -30d, got %s", describeLiteral(token))
}

var (
	durationSegmentPattern = regexp.MustCompile(`([0-9]+(?:\.[0-9]+)?)(M|y|w|d|h|m|s)`)
	compactDurationPattern = regexp.MustCompile(`^([0-9]+)h([0-9]{1,2})$`)
	durationUnitSeconds    = map[string]int64{"w": 7 * 24 * 3600, "d": 24 * 3600, "h": 3600, "m": 60, "s": 1}
	durationUnitRank       = map[string]int{"w": 0, "d": 1, "h": 2, "m": 3, "s": 4}
)

func checkDuration(token *Token) string {
	switch token.Type {
	case TokenNumber:
		if token.Value == "0" {
			return ""
		}
		return fmt.Sprintf("expects a duration with a unit like 2h or 30m, got %s", describeLiteral(token))
	case TokenRelativeTime:
		return fmt.Sprintf("does not allow negative durations or relative time, got %s", token.Value)
	case TokenDuration:
		return validateDuration(token.Value)
	}
	return fmt.Sprintf("expects a duration like 2h30 or 45m, got %s", describeLiteral(token))
}

func validateDuration(value string) string {
	segments, err := durationSegments(value)
	if err != nil {
		return err.Error()
	}
	if _, ok := sumSegments(segments); !ok {
		return fmt.Sprintf("value %s is too large", value)
	}
	return ""
}

type durationSegment struct {
	amount string
	unit   string
}

func durationSegments(value string) ([]durationSegment, error) {
	if strings.Contains(value, ".") {
		return nil, fmt.Errorf("does not allow fractions, got %s", value)
	}
	if match := compactDurationPattern.FindStringSubmatch(value); match != nil {
		return []durationSegment{{match[1], "h"}, {match[2], "m"}}, nil
	}
	var segments []durationSegment
	previousRank := -1
	for _, match := range durationSegmentPattern.FindAllStringSubmatch(value, -1) {
		unit := match[2]
		rank, fixed := durationUnitRank[unit]
		if !fixed {
			return nil, fmt.Errorf("does not allow %s, months and years are only allowed in relative time like -1%s; got %s", unit, unit, value)
		}
		if rank <= previousRank {
			return nil, fmt.Errorf("units must appear once each in the order w, d, h, m, s; got %s", value)
		}
		previousRank = rank
		segments = append(segments, durationSegment{match[1], unit})
	}
	return segments, nil
}

func sumSegments(segments []durationSegment) (time.Duration, bool) {
	var total time.Duration
	for _, segment := range segments {
		part, err := segmentDuration(segment)
		if err != nil || total > maxDuration-part {
			return 0, false
		}
		total += part
	}
	return total, true
}

func checkCount(token *Token) string {
	if token.Type == TokenNumber {
		if _, err := strconv.ParseUint(token.Value, 10, 63); err == nil {
			return ""
		}
	}
	return fmt.Sprintf("expects a non-negative whole number written with digits 0-9, got %s", describeLiteral(token))
}

func kindDescription(kind ValueKind) string {
	switch kind {
	case ValueStatus:
		return "active or inactive"
	case ValueBool:
		return "true or false"
	case ValueInstant:
		return "a date, RFC 3339 time, now or relative time"
	case ValueDuration:
		return "a duration"
	case ValueCount:
		return "a non-negative whole number"
	default:
		return "text"
	}
}

func describeLiteral(token *Token) string {
	switch token.Type {
	case TokenString:
		return "string " + literalText(token)
	case TokenNumber:
		return "number " + token.Value
	case TokenDate:
		return "date " + token.Value
	case TokenDuration:
		return "duration " + token.Value
	case TokenRelativeTime:
		return "relative time " + token.Value
	default:
		return fmt.Sprintf("word %q", token.Value)
	}
}

func nodePosition(n *AstNode) Position {
	if n.Token == nil {
		return Position{Line: 1, Column: 1}
	}
	return n.Token.Position
}

func collectSessionScopes(n *AstNode, result *CheckResult) {
	if n.Type == AstNodeTypeGrouping && isSessionOnly(n.Children[0]) {
		result.SessionScopes = append(result.SessionScopes, n)
		return
	}
	if n.Type == AstNodeTypeGrouping || n.Type == AstNodeTypeUnaryOp || isLogicalOperator(n) {
		for _, c := range n.Children {
			collectSessionScopes(c, result)
		}
	}
}

func isSessionOnly(n *AstNode) bool {
	switch {
	case n.Type == AstNodeTypeGrouping || n.Type == AstNodeTypeUnaryOp:
		return isSessionOnly(n.Children[0])
	case isLogicalOperator(n):
		return isSessionOnly(n.Children[0]) && isSessionOnly(n.Children[1])
	case n.Type == AstNodeTypeBinaryOp:
		operand := n.Children[0]
		return operand.Type == AstNodeTypeIdentifier && strings.HasPrefix(strings.ToLower(operand.Token.Value), "session.")
	default:
		return false
	}
}
