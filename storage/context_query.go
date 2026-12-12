package storage

import (
	"fmt"
	"strings"
	"time"

	"github.com/m87/ctx/core"
	"github.com/m87/ctx/cql"
)

type ContextQueryCompiler struct{}

func NewContextQueryCompiler() *ContextQueryCompiler { return &ContextQueryCompiler{} }

type queryCompilation struct {
	values cql.Values
	now    string
	scopes map[*cql.AstNode]bool
	args   []any
}

func (c *ContextQueryCompiler) Compile(root *cql.AstNode, check *cql.CheckResult, values cql.Values, now time.Time) (*core.ContextSQLQuery, error) {
	if root == nil || root.Type == cql.AstNodeTypeRoot && len(root.Children) == 0 {
		return &core.ContextSQLQuery{}, nil
	}
	if check == nil {
		return nil, fmt.Errorf("missing CQL check result")
	}
	state := queryCompilation{now: formatInstant(now), values: values, scopes: make(map[*cql.AstNode]bool, len(check.SessionScopes))}
	for _, scope := range check.SessionScopes {
		state.scopes[scope] = true
	}
	sql, err := state.expression(root, false)
	if err != nil {
		return nil, err
	}
	return &core.ContextSQLQuery{WhereClause: "(" + sql + ")", Arguments: state.args}, nil
}

const contextIntervals = " FROM intervals i WHERE i.context_id = contexts.id AND i.workspace_id = contexts.workspace_id"

func sessionExists(condition string) string {
	return "EXISTS (SELECT 1" + contextIntervals + " AND (" + condition + "))"
}

func (q *queryCompilation) expression(n *cql.AstNode, scoped bool) (string, error) {
	if n == nil {
		return "", fmt.Errorf("missing CQL expression")
	}
	if n.Type == cql.AstNodeTypeGrouping && len(n.Children) == 1 {
		group := q.scopes[n]
		sql, err := q.expression(n.Children[0], scoped || group)
		if err != nil {
			return "", err
		}
		if group {
			return sessionExists(sql), nil
		}
		return sql, nil
	}
	if n.Token == nil {
		return "", fmt.Errorf("missing CQL token for %s", n.Type)
	}
	op := strings.ToLower(n.Token.Value)
	if n.Type == cql.AstNodeTypeUnaryOp && op == "not" && len(n.Children) == 1 {
		sql, err := q.expression(n.Children[0], scoped)
		if err != nil {
			return "", err
		}
		return "NOT (" + sql + ")", nil
	}
	if n.Type != cql.AstNodeTypeBinaryOp || len(n.Children) != 2 {
		return "", fmt.Errorf("unexpected CQL expression %s", n.Type)
	}
	if op == "and" || op == "or" {
		left, err := q.expression(n.Children[0], scoped)
		if err != nil {
			return "", err
		}
		right, err := q.expression(n.Children[1], scoped)
		if err != nil {
			return "", err
		}
		return "(" + left + " " + strings.ToUpper(op) + " " + right + ")", nil
	}
	return q.predicate(n.Children[0], op, n.Children[1], scoped)
}

var scalarOperators = map[string]string{
	"==": "=", "!=": "<>", "<": "<", "<=": "<=", ">": ">", ">=": ">=",
}

const effectiveEnd = `CASE WHEN i.status = 'active' THEN ? ELSE i."end" END`
const effectiveDuration = "CASE WHEN i.status = 'active' THEN ctx_elapsed(i.start, ?) ELSE i.duration END"

var sessionColumns = map[string]string{
	"session.start":    "i.start",
	"session.end":      effectiveEnd,
	"session.duration": effectiveDuration,
}

var intervalTotals = map[string]string{
	"start":    "MIN(i.start)",
	"end":      "MAX(" + effectiveEnd + ")",
	"duration": "COALESCE(SUM(" + effectiveDuration + "), 0)",
	"sessions": "COUNT(*)",
}

var aggregateSQL = map[string]string{
	"min":  "MIN(" + effectiveDuration + ")",
	"max":  "MAX(" + effectiveDuration + ")",
	"sum":  "SUM(" + effectiveDuration + ")",
	"mean": "AVG(" + effectiveDuration + ")",
}

func (q *queryCompilation) predicate(operand *cql.AstNode, op string, rhs *cql.AstNode, scoped bool) (string, error) {
	if operand == nil || operand.Token == nil || rhs == nil {
		return "", fmt.Errorf("missing CQL operand")
	}
	field := strings.ToLower(operand.Token.Value)
	var column string
	if operand.Type == cql.AstNodeTypeFunctionCall {
		agg, ok := aggregateSQL[field]
		if !ok || len(operand.Children) != 1 {
			return "", fmt.Errorf("unexpected aggregate %q", field)
		}
		arg := operand.Children[0]
		if arg == nil || arg.Type != cql.AstNodeTypeIdentifier || arg.Token == nil || !strings.EqualFold(arg.Token.Value, "session.duration") {
			return "", fmt.Errorf("invalid argument for aggregate %q", field)
		}
		column = "(SELECT " + agg + contextIntervals + ")"
	} else if operand.Type == cql.AstNodeTypeIdentifier && len(operand.Children) == 0 {
		switch field {
		case "text", "name", "description", "label", "project", "status":
			return q.textPredicate(field, op, rhs)
		case "archived":
			column = "contexts.archived"
		default:
			if agg, ok := intervalTotals[field]; ok {
				column = "(SELECT " + agg + contextIntervals + ")"
			} else {
				column = sessionColumns[field]
			}
		}
	} else {
		return "", fmt.Errorf("unexpected CQL operand %s", operand.Type)
	}
	operator, ok := scalarOperators[op]
	if column == "" || !ok {
		return "", fmt.Errorf("unexpected field or operator %q %q", field, op)
	}
	v, ok := q.values[rhs]
	if !ok || rhs.Type != cql.AstNodeTypeLiteral {
		return "", fmt.Errorf("missing resolved literal for %q", field)
	}
	var argument any
	switch v.Kind {
	case cql.ValueInstant:
		argument = formatInstant(v.Instant)
	case cql.ValueDuration:
		argument = int64(v.Duration)
	case cql.ValueCount:
		argument = v.Count
	case cql.ValueBool:
		argument = v.Bool
	default:
		return "", fmt.Errorf("unexpected scalar kind %d", v.Kind)
	}
	if strings.Contains(column, "?") {
		q.args = append(q.args, q.now)
	}
	q.args = append(q.args, argument)
	sql := column + " " + operator + " ?"
	if field == "archived" || field == "duration" || field == "sessions" {
		return sql, nil
	}
	sql = "COALESCE((" + sql + "), 0)"
	if sessionColumns[field] != "" && !scoped {
		sql = sessionExists(sql)
	}
	return sql, nil
}

const labelExists = "EXISTS (SELECT 1 FROM context_tags ct JOIN tag t ON t.id = ct.tag_id WHERE ct.context_id = contexts.id AND "
const projectExists = "EXISTS (SELECT 1 FROM projects p WHERE p.id = contexts.project_id AND p.workspace_id = contexts.workspace_id AND "

var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

func (q *queryCompilation) textPredicate(field, op string, rhs *cql.AstNode) (string, error) {
	items := []*cql.AstNode{rhs}
	suffix := " = ?"
	switch op {
	case "==", "!=":
	case "~":
		suffix = ` LIKE ? ESCAPE '\'`
	case "in", "not in":
		if rhs.Type != cql.AstNodeTypeList || len(rhs.Children) == 0 {
			return "", fmt.Errorf("expected a nonempty CQL list")
		}
		items = rhs.Children
		suffix = " IN (?" + strings.Repeat(", ?", len(items)-1) + ")"
	default:
		return "", fmt.Errorf("unexpected text operator %q", op)
	}
	args := make([]any, 0, len(items))
	for _, item := range items {
		v, ok := q.values[item]
		if !ok || item == nil || item.Type != cql.AstNodeTypeLiteral || (v.Kind != cql.ValueText && v.Kind != cql.ValueStatus) {
			return "", fmt.Errorf("missing resolved text literal")
		}
		value := strings.ToLower(v.Text)
		if op == "~" {
			value = "%" + likeEscaper.Replace(value) + "%"
		}
		args = append(args, value)
	}
	match := func(column string) string {
		q.args = append(q.args, args...)
		return "ctx_lower(COALESCE(" + column + ", ''))" + suffix
	}
	var sql string
	switch field {
	case "name":
		sql = match("contexts.name")
	case "description":
		sql = match("contexts.description")
	case "status":
		sql = match("contexts.status")
	case "label":
		sql = labelExists + match("t.name") + ")"
	case "project":
		sql = projectExists + "(" + match("p.id") + " OR " + match("p.name") + "))"
	case "text":
		sql = "(" + match("contexts.name") + " OR " + match("contexts.description") + " OR " + labelExists + match("t.name") + ") OR " + projectExists + match("p.name") + "))"
	}
	if op == "!=" || op == "not in" {
		sql = "NOT (" + sql + ")"
	}
	return sql, nil
}
