package core

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/m87/ctx/cql"
	ctxlog "github.com/m87/ctx/log"
)

type ContextSQLQuery struct {
	WorkspaceId string
	WhereClause string
	Arguments   []any
}

type ContextQueryResult struct {
	WorkspaceId   string                   `json:"workspaceId"`
	Query         string                   `json:"query"`
	Contexts      []*Context               `json:"contexts"`
	ContextStats  []*WorkspaceContextStats `json:"contextStats"`
	TotalDuration int64                    `json:"totalDuration"`
	TotalSessions int                      `json:"totalSessions"`
}

type ContextQueryInterpreter interface {
	Interpret(query string, env cql.QueryEnv) (*ContextSQLQuery, error)
}

type ContextQueryCompiler interface {
	Compile(root *cql.AstNode, check *cql.CheckResult, values cql.Values, now time.Time) (*ContextSQLQuery, error)
}

type DefaultContextQueryInterpreter struct {
	Compiler ContextQueryCompiler
}

func ValidateContextQuery(query string) error {
	_, _, err := checkContextQuery(query)
	return err
}

func validateContextQueryLength(query string) error {
	if utf8.RuneCountInString(query) > contextQueryMaxLength {
		return &ContextQueryTooLongError{}
	}
	return nil
}

func checkContextQuery(query string) (*cql.AstNode, *cql.CheckResult, error) {
	if err := validateContextQueryLength(query); err != nil {
		return nil, nil, err
	}
	if ctxlog.Logger.Enabled(context.Background(), slog.LevelDebug) {
		logQueryTokens(query)
	}
	node, err := cql.ParseQuery(query)
	if err != nil {
		ctxlog.Logger.Debug("cql parse error", "query", query, "error", err)
		return nil, nil, &InvalidContextQueryError{Err: err}
	}
	ctxlog.Logger.Debug("cql ast", "query", query, "ast", cql.Sexpr(node), "canonical", node.String())

	result, err := cql.Check(node)
	if err != nil {
		ctxlog.Logger.Debug("cql check error", "query", query, "error", err)
		return nil, nil, &InvalidContextQueryError{Err: err}
	}
	ctxlog.Logger.Debug("cql check", "query", query, "session_scopes", formatSessionScopes(result.SessionScopes))

	return node, result, nil
}

func (i *DefaultContextQueryInterpreter) Interpret(query string, env cql.QueryEnv) (*ContextSQLQuery, error) {
	node, result, err := checkContextQuery(query)
	if err != nil {
		return nil, err
	}
	if env.Location == nil {
		env.Location = time.UTC
	}
	values, err := cql.Resolve(result, env)
	if err != nil {
		ctxlog.Logger.Debug("cql values error", "query", query, "error", err)
		return nil, &InvalidContextQueryError{Err: err}
	}
	ctxlog.Logger.Debug("cql values",
		"query", query,
		"now", env.Now.UTC().Format(time.RFC3339Nano),
		"time_zone", env.Location.String(),
		"values", cql.SexprWithValues(node, values),
	)

	var plan *ContextSQLQuery
	switch {
	case i.Compiler != nil:
		plan, err = i.Compiler.Compile(node, result, values, env.Now)
		if err == nil && plan == nil {
			err = fmt.Errorf("compiler returned no plan")
		}
	case strings.TrimSpace(query) == "":
		plan = &ContextSQLQuery{}
	default:
		err = fmt.Errorf("context query compiler is required")
	}
	if err != nil {
		ctxlog.Logger.Debug("cql sql error", "query", query, "error", err)
		return nil, err
	}
	ctxlog.Logger.Debug("cql sql", "query", query, "where", plan.WhereClause, "args", formatSQLArguments(plan.Arguments))
	return plan, nil
}

func formatSQLArguments(arguments []any) string {
	formatted := make([]string, 0, len(arguments))
	for _, argument := range arguments {
		formatted = append(formatted, fmt.Sprintf("%#v", argument))
	}
	return "[" + strings.Join(formatted, ", ") + "]"
}

func formatSessionScopes(scopes []*cql.AstNode) string {
	positions := make([]string, 0, len(scopes))
	for _, scope := range scopes {
		positions = append(positions, fmt.Sprintf("%d:%d", scope.Token.Position.Line, scope.Token.Position.Column))
	}
	return strings.Join(positions, ",")
}

func logQueryTokens(query string) {
	stream := cql.NewLexer(query).Stream()
	defer stream.Stop()

	for {
		token, err, ok := stream.Next()
		if !ok {
			return
		}
		if err != nil {
			ctxlog.Logger.Debug("cql lex error", "query", query, "error", err)
			return
		}
		ctxlog.Logger.Debug("cql token",
			"type", token.Type,
			"value", token.Value,
			"position", fmt.Sprintf("%d:%d", token.Position.Line, token.Position.Column),
		)
		if token.Type == cql.TokenEOF {
			return
		}
	}
}

const contextQueryMaxLength = 8000

type ContextQueryTooLongError struct{}

func (*ContextQueryTooLongError) Error() string {
	return fmt.Sprintf("context query exceeds %d characters", contextQueryMaxLength)
}

type InvalidContextQueryError struct {
	Err error
}

func (e *InvalidContextQueryError) Error() string {
	if e.Err == nil {
		return "invalid context query"
	}
	return fmt.Sprintf("invalid context query: %s", e.Err)
}

func (e *InvalidContextQueryError) Unwrap() error {
	return e.Err
}

func (m *ContextManager) QueryWorkspaceContexts(workspaceId string, query string, timeZone string) (*ContextQueryResult, error) {
	workspaceId = strings.TrimSpace(workspaceId)
	if workspaceId == "" {
		return nil, &WorkspaceNotFoundError{}
	}
	location, err := queryLocation(timeZone)
	if err != nil {
		return nil, err
	}

	workspace, err := m.WorkspaceRepository.GetById(workspaceId)
	if err != nil {
		return nil, err
	}
	if workspace == nil {
		return nil, &WorkspaceNotFoundError{WorkspaceId: workspaceId}
	}

	now := m.TimeProvider.Now()
	sqlQuery, err := m.interpretContextQuery(query, cql.QueryEnv{Now: now, Location: location})
	if err != nil {
		return nil, err
	}
	sqlQuery.WorkspaceId = workspaceId
	contexts, err := m.ContextRepository.Query(sqlQuery)
	if err != nil {
		return nil, err
	}

	contextStats, totalDuration, totalSessions, err := m.getContextCollectionStats(contexts, func(interval *Interval) (time.Duration, bool) {
		if interval.WorkspaceId != workspaceId {
			return 0, false
		}
		if interval.Status == IntervalStatusActive {
			if interval.Start == nil {
				return 0, true
			}
			return max(0, now.Sub(*interval.Start)), true
		}
		return interval.Duration, true
	})
	if err != nil {
		return nil, err
	}
	return &ContextQueryResult{
		WorkspaceId:   workspaceId,
		Query:         query,
		Contexts:      contexts,
		ContextStats:  contextStats,
		TotalDuration: int64(totalDuration),
		TotalSessions: totalSessions,
	}, nil
}

func queryLocation(timeZone string) (*time.Location, error) {
	timeZone = strings.TrimSpace(timeZone)
	if timeZone == "" {
		return time.UTC, nil
	}
	location, err := time.LoadLocation(timeZone)
	if err != nil {
		return nil, &InvalidTimeZoneError{TimeZone: timeZone}
	}
	return location, nil
}

func (m *ContextManager) interpretContextQuery(query string, env cql.QueryEnv) (*ContextSQLQuery, error) {
	if m.QueryInterpreter == nil {
		return nil, fmt.Errorf("context query interpreter is required")
	}
	sqlQuery, err := m.QueryInterpreter.Interpret(query, env)
	if err != nil {
		return nil, err
	}
	if sqlQuery == nil {
		return nil, fmt.Errorf("context query interpreter returned an empty query")
	}
	return &ContextSQLQuery{
		WorkspaceId: sqlQuery.WorkspaceId,
		WhereClause: sqlQuery.WhereClause,
		Arguments:   append([]any(nil), sqlQuery.Arguments...),
	}, nil
}
