package cql

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestParseQuery(t *testing.T) {
	ast, err := ParseQuery("duration >= 2h30")
	require.NoError(t, err)
	require.Equal(t, &AstNode{
		Type:  AstNodeTypeBinaryOp,
		Token: &Token{Type: TokenOperator, Value: ">=", Position: Position{Offset: 9, Line: 1, Column: 10}},
		Children: []*AstNode{
			{Type: AstNodeTypeIdentifier, Token: &Token{Type: TokenIdent, Value: "duration", Position: Position{Line: 1, Column: 1}}},
			{Type: AstNodeTypeLiteral, Token: &Token{Type: TokenDuration, Value: "2h30", Position: Position{Offset: 12, Line: 1, Column: 13}}},
		},
	}, ast)
}

func TestParseQueryValues(t *testing.T) {
	for _, tc := range []struct {
		input string
		kind  TokenType
		value string
	}{
		{"name = \"Łódź\"", TokenString, "Łódź"},
		{"name = \"2h\"", TokenString, "2h"},
		{"project = ctx", TokenIdent, "ctx"},
		{"sessions = -1", TokenNumber, "-1"},
		{"unknown = 3", TokenNumber, "3"},
		{"start >= 2026-11-15", TokenDate, "2026-11-15"},
		{"start>=2026-03-31T12:00:00+02:00", TokenDate, "2026-03-31T12:00:00+02:00"},
		{"start>=2026-03-31T12:00:00-05:30", TokenDate, "2026-03-31T12:00:00-05:30"},
		{"start>=2026-03-31T12:00:00Z", TokenDate, "2026-03-31T12:00:00Z"},
		{"end<=2026-03-31T12:00:00.123456789-05:30", TokenDate, "2026-03-31T12:00:00.123456789-05:30"},
		{"start >= now", TokenRelativeTime, "now"},
		{"start >= -30d", TokenRelativeTime, "-30d"},
		{"archived = true", TokenIdent, "true"},
	} {
		t.Run(tc.input, func(t *testing.T) {
			node, err := ParseQuery(tc.input)
			require.NoError(t, err)
			require.Equal(t, AstNodeTypeBinaryOp, node.Type)
			require.Len(t, node.Children, 2)
			require.Equal(t, tc.kind, node.Children[1].Token.Type)
			require.Equal(t, tc.value, node.Children[1].Token.Value)
		})
	}
}

func TestParseQueryOperators(t *testing.T) {
	for _, op := range []string{"=", "==", "!=", "~", "<", "<=", ">", ">="} {
		t.Run(op, func(t *testing.T) {
			node, err := ParseQuery("field" + op + "3")
			require.NoError(t, err)
			want := op
			if want == "=" {
				want = "=="
			}
			require.Equal(t, want, node.Token.Value)
		})
	}
}

func TestParseQueryEmpty(t *testing.T) {
	for _, input := range []string{"", " \t\r\n"} {
		node, err := ParseQuery(input)
		require.NoError(t, err)
		require.Equal(t, &AstNode{Type: AstNodeTypeRoot}, node)
	}
}

func TestParseQuerySyntaxErrors(t *testing.T) {
	for _, tc := range []struct {
		input string
		pos   Position
		error string
	}{
		{"duration >", Position{Offset: 10, Line: 1, Column: 11}, "1:11: expected value, got end of query"},
		{"duration 2h", Position{Offset: 9, Line: 1, Column: 10}, `1:10: expected operator, got "2h"`},
		{"= 2h", Position{Line: 1, Column: 1}, `1:1: expected predicate, got "="`},
		{"name", Position{Offset: 4, Line: 1, Column: 5}, "1:5: expected operator, got end of query"},
		{"name = and", Position{Offset: 7, Line: 1, Column: 8}, `1:8: expected value, got "and"; to use it as text, put it in quotes: "and"`},
		{"name = \"a\" duration > 2", Position{Offset: 11, Line: 1, Column: 12}, `1:12: expected end of query, got "duration"`},
		{"name = \"Ł\" and", Position{Offset: 15, Line: 1, Column: 15}, "1:15: expected predicate, got end of query"},
		{"text ~ \"x\" and", Position{Offset: 14, Line: 1, Column: 15}, "1:15: expected predicate, got end of query"},
		{"ż =\r\n", Position{Offset: 6, Line: 2, Column: 1}, "2:1: expected value, got end of query"},
		{"not", Position{Offset: 3, Line: 1, Column: 4}, "1:4: expected predicate, got end of query"},
		{"(a = 1", Position{Offset: 6, Line: 1, Column: 7}, `1:7: expected ")", got end of query`},
		{"(a = 1 b = 2)", Position{Offset: 7, Line: 1, Column: 8}, `1:8: expected ")", got "b"`},
		{"a = 1)", Position{Offset: 5, Line: 1, Column: 6}, `1:6: expected end of query, got ")"`},
		{"()", Position{Offset: 1, Line: 1, Column: 2}, `1:2: expected predicate, got ")"`},
		{"a = 1 b = 2", Position{Offset: 6, Line: 1, Column: 7}, `1:7: expected end of query, got "b"`},
		{"and a = 1", Position{Line: 1, Column: 1}, `1:1: expected predicate, got "and"`},
		{"a = 1 or or b = 2", Position{Offset: 9, Line: 1, Column: 10}, `1:10: expected predicate, got "or"`},
		{"a = 1 and not", Position{Offset: 13, Line: 1, Column: 14}, "1:14: expected predicate, got end of query"},
		{"\"a\" = 1", Position{Line: 1, Column: 1}, `1:1: expected predicate, got string "a"`},
		{"a = 1 and (b = 2 or)", Position{Offset: 19, Line: 1, Column: 20}, `1:20: expected predicate, got ")"`},
		{"a not = 1", Position{Offset: 6, Line: 1, Column: 7}, `1:7: expected "in", got "="`},
		{"label in ()", Position{Offset: 10, Line: 1, Column: 11}, `1:11: expected value, got ")"`},
		{"label in (bug,)", Position{Offset: 14, Line: 1, Column: 15}, `1:15: expected value, got ")"`},
		{"label in (bug urgent)", Position{Offset: 14, Line: 1, Column: 15}, `1:15: expected "," or ")", got "urgent"`},
		{"label in bug", Position{Offset: 9, Line: 1, Column: 10}, `1:10: expected "(", got "bug"`},
		{"label in (bug", Position{Offset: 13, Line: 1, Column: 14}, `1:14: expected "," or ")", got end of query`},
		{"label in (and)", Position{Offset: 10, Line: 1, Column: 11}, `1:11: expected value, got "and"; to use it as text, put it in quotes: "and"`},
		{"label in", Position{Offset: 8, Line: 1, Column: 9}, `1:9: expected "(", got end of query`},
		{"label not = x", Position{Offset: 10, Line: 1, Column: 11}, `1:11: expected "in", got "="`},
		{"label not x", Position{Offset: 10, Line: 1, Column: 11}, `1:11: expected "in", got "x"`},
		{"label = (bug)", Position{Offset: 8, Line: 1, Column: 9}, `1:9: expected value, got "("`},
		{"mean() > 1h", Position{Offset: 5, Line: 1, Column: 6}, `1:6: expected field, got ")"`},
		{"mean(1h) > 1h", Position{Offset: 5, Line: 1, Column: 6}, `1:6: expected field, got "1h"`},
		{"mean(a, b) > 1h", Position{Offset: 6, Line: 1, Column: 7}, `1:7: expected ")", got ","`},
		{"mean(max(x)) > 1h", Position{Offset: 8, Line: 1, Column: 9}, `1:9: expected ")", got "("`},
		{"mean(x)", Position{Offset: 7, Line: 1, Column: 8}, "1:8: expected operator, got end of query"},
		{"mean(x", Position{Offset: 6, Line: 1, Column: 7}, `1:7: expected ")", got end of query`},
		{"x = mean(y)", Position{Offset: 8, Line: 1, Column: 9}, `1:9: expected end of query, got "("`},
	} {
		t.Run(tc.input, func(t *testing.T) {
			node, err := ParseQuery(tc.input)
			require.Nil(t, node)
			var parseErr *ParseError
			require.ErrorAs(t, err, &parseErr)
			require.Equal(t, tc.pos, parseErr.Position)
			require.Equal(t, tc.error, parseErr.Error())
		})
	}
}

func TestParseQueryLogic(t *testing.T) {
	for _, tc := range []struct {
		input string
		sexpr string
	}{
		{"a = 1 and b = 2", "(and (= a 1) (= b 2))"},
		{"a = 1 or b = 2", "(or (= a 1) (= b 2))"},
		{"a = 1 or b = 2 and c = 3", "(or (= a 1) (and (= b 2) (= c 3)))"},
		{"a = 1 and b = 2 or c = 3", "(or (and (= a 1) (= b 2)) (= c 3))"},
		{"archived = true or status = active and label = x", "(or (= archived true) (and (= status active) (= label x)))"},
		{"a = 1 and b = 2 and c = 3", "(and (and (= a 1) (= b 2)) (= c 3))"},
		{"a = 1 or b = 2 or c = 3", "(or (or (= a 1) (= b 2)) (= c 3))"},
		{"not a = 1", "(not (= a 1))"},
		{"not not a = 1", "(not (not (= a 1)))"},
		{"not a = 1 and b = 2", "(and (not (= a 1)) (= b 2))"},
		{"a = 1 and not b = 2 or c = 3", "(or (and (= a 1) (not (= b 2))) (= c 3))"},
		{"(a = 1)", "(group (= a 1))"},
		{"((a = 1))", "(group (group (= a 1)))"},
		{"(a = 1 or b = 2) and c = 3", "(and (group (or (= a 1) (= b 2))) (= c 3))"},
		{"not (a = 1 and b = 2)", "(not (group (and (= a 1) (= b 2))))"},
		{"(not session.duration > 1h)", "(group (not (> session.duration 1h)))"},
		{"(session.start >= -7d and session.duration > 1h)", "(group (and (>= session.start -7d) (> session.duration 1h)))"},
		{"((session.start >= -7d) and session.duration > 1h)", "(group (and (group (>= session.start -7d)) (> session.duration 1h)))"},
		{"NAME == \"ŁÓDŹ\" AND archived = FALSE", "(and (= NAME \"ŁÓDŹ\") (= archived FALSE))"},
		{"a = 1 Or B = 2", "(or (= a 1) (= B 2))"},
		{"name = android", "(= name android)"},
		{"name = andy and x = 1", "(and (= name andy) (= x 1))"},
		{"a=x and(b=2)", "(and (= a x) (group (= b 2)))"},
		{"(a=1)or(b=2)", "(or (group (= a 1)) (group (= b 2)))"},
	} {
		t.Run(tc.input, func(t *testing.T) {
			node, err := ParseQuery(tc.input)
			require.NoError(t, err)
			require.Equal(t, tc.sexpr, Sexpr(node))
		})
	}
}

func TestParseQueryListsAndCalls(t *testing.T) {
	for _, tc := range []struct {
		input string
		sexpr string
	}{
		{"label in (bug)", "(in label (list bug))"},
		{"label in (bug, urgent)", "(in label (list bug urgent))"},
		{"label not in (bug, urgent)", "(not-in label (list bug urgent))"},
		{"Label NOT IN ('a',b)", "(not-in Label (list \"a\" b))"},
		{"not label in (bug)", "(not (in label (list bug)))"},
		{"not label not in (bug)", "(not (not-in label (list bug)))"},
		{"start in (-30d, now, 2026-11-15, 3, 2h, \"x\")", "(in start (list -30d now 2026-11-15 3 2h \"x\"))"},
		{"label in (a) and project in (b) or status = active", "(or (and (in label (list a)) (in project (list b))) (= status active))"},
		{"(label in (a))", "(group (in label (list a)))"},
		{"mean(session.duration) > 10s", "(> (call mean session.duration) 10s)"},
		{"MAX(session.duration) >= 3h", "(>= (call MAX session.duration) 3h)"},
		{"sum(session.duration) = 0", "(= (call sum session.duration) 0)"},
		{"median(session.duration) > 1h", "(> (call median session.duration) 1h)"},
		{"mean (session.duration) > 1h", "(> (call mean session.duration) 1h)"},
		{"mean(name) > 1h", "(> (call mean name) 1h)"},
		{"mean(session.duration) in (1h, 2h)", "(in (call mean session.duration) (list 1h 2h))"},
		{"not sum(session.duration) = 0", "(not (= (call sum session.duration) 0))"},
		{"(session.duration > 1h and mean(session.duration) > 30m)", "(group (and (> session.duration 1h) (> (call mean session.duration) 30m)))"},
		{"name in (a, b)", "(in name (list a b))"},
	} {
		t.Run(tc.input, func(t *testing.T) {
			node, err := ParseQuery(tc.input)
			require.NoError(t, err)
			require.Equal(t, tc.sexpr, Sexpr(node))
		})
	}
}

func TestParseQueryListAndCallTokens(t *testing.T) {
	node, err := ParseQuery("label not in (bug)")
	require.NoError(t, err)
	require.Equal(t, &Token{Type: TokenKeyword, Value: "not in", Position: Position{Offset: 6, Line: 1, Column: 7}}, node.Token)
	list := node.Children[1]
	require.Equal(t, AstNodeTypeList, list.Type)
	require.Equal(t, &Token{Type: TokenLeftParen, Value: "(", Position: Position{Offset: 13, Line: 1, Column: 14}}, list.Token)
	require.Len(t, list.Children, 1)
	require.Equal(t, AstNodeTypeLiteral, list.Children[0].Type)

	node, err = ParseQuery("mean(session.duration) > 1h")
	require.NoError(t, err)
	call := node.Children[0]
	require.Equal(t, AstNodeTypeFunctionCall, call.Type)
	require.Equal(t, &Token{Type: TokenIdent, Value: "mean", Position: Position{Line: 1, Column: 1}}, call.Token)
	require.Equal(t, []*AstNode{{
		Type:  AstNodeTypeIdentifier,
		Token: &Token{Type: TokenIdent, Value: "session.duration", Position: Position{Offset: 5, Line: 1, Column: 6}},
	}}, call.Children)
}

func TestParseQueryUnquotedPunctuatedWords(t *testing.T) {
	for _, tc := range []struct {
		input     string
		sexpr     string
		canonical string
	}{
		{"project = my-project", "(= project my-project)", "project = my-project"},
		{"project = feature/api", "(= project feature/api)", "project = feature/api"},
		{"name ~ 50%", "(~ name 50%)", "name ~ 50%"},
		{"label in (bug, v2/api, 100%-done)", "(in label (list bug v2/api 100%-done))", "label in (bug, v2/api, 100%-done)"},
		{"project=my-project and name~50%", "(and (= project my-project) (~ name 50%))", "project = my-project and name ~ 50%"},
		{"project = \"6786c756-b0e4\"", "(= project \"6786c756-b0e4\")", "project = \"6786c756-b0e4\""},
	} {
		t.Run(tc.input, func(t *testing.T) {
			node, err := ParseQuery(tc.input)
			require.NoError(t, err)
			require.Equal(t, tc.sexpr, Sexpr(node))
			require.Equal(t, tc.canonical, node.String())
		})
	}
}

func TestParseQueryLogicTokens(t *testing.T) {
	node, err := ParseQuery("not (a = 1) OR b = 2")
	require.NoError(t, err)
	require.Equal(t, AstNodeTypeBinaryOp, node.Type)
	require.Equal(t, &Token{Type: TokenKeyword, Value: "or", Position: Position{Offset: 12, Line: 1, Column: 13}}, node.Token)

	not := node.Children[0]
	require.Equal(t, AstNodeTypeUnaryOp, not.Type)
	require.Equal(t, &Token{Type: TokenKeyword, Value: "not", Position: Position{Line: 1, Column: 1}}, not.Token)

	group := not.Children[0]
	require.Equal(t, AstNodeTypeGrouping, group.Type)
	require.Equal(t, &Token{Type: TokenLeftParen, Value: "(", Position: Position{Offset: 4, Line: 1, Column: 5}}, group.Token)
	require.Len(t, group.Children, 1)
	require.Equal(t, AstNodeTypeBinaryOp, group.Children[0].Type)
}

func TestParseQueryCanonicalRoundTrip(t *testing.T) {
	for _, tc := range []struct {
		input     string
		canonical string
	}{
		{"a=1 AND b=2", "a = 1 and b = 2"},
		{"A == 1 or NOT b != 'x'", "a = 1 or not b != \"x\""},
		{"  ( a = 1 or b = 2 )  and c = 3", "(a = 1 or b = 2) and c = 3"},
		{"((session.start >= -7d) and session.duration > 1h)", "((session.start >= -7d) and session.duration > 1h)"},
		{"archived = true or status = active and label = x", "archived = true or status = active and label = x"},
		{"not not (x ~ \"a\\\"b\")", "not not (x ~ \"a\\\"b\")"},
		{"name = android", "name = android"},
		{"start >= 2026-11-15T12:34:56+01:00 and start < now", "start >= 2026-11-15T12:34:56+01:00 and start < now"},
		{"Label NOT IN ('a',b)", "label not in (\"a\", b)"},
		{"label in(bug,urgent)", "label in (bug, urgent)"},
		{"MEAN(session.duration)>10s", "mean(session.duration) > 10s"},
		{"mean (session.duration) > 1h", "mean(session.duration) > 1h"},
	} {
		t.Run(tc.input, func(t *testing.T) {
			node, err := ParseQuery(tc.input)
			require.NoError(t, err)
			require.Equal(t, tc.canonical, node.String())

			reparsed, err := ParseQuery(node.String())
			require.NoError(t, err)
			require.Equal(t, Sexpr(withLowercaseFields(node)), Sexpr(reparsed))
			require.Equal(t, node.String(), reparsed.String())
		})
	}
}

func TestParseQueryPreservesLexerErrors(t *testing.T) {
	for _, input := range []string{"!", "name ! 3", "name = \"abc", "name = \"a\" !"} {
		t.Run(input, func(t *testing.T) {
			stream := NewLexer(input).Stream()
			defer stream.Stop()
			var expected error
			for {
				_, err, ok := stream.Next()
				if err != nil {
					expected = err
					break
				}
				if !ok {
					t.Fatal("expected lexer error")
				}
			}
			node, err := ParseQuery(input)
			require.Nil(t, node)
			var lexErr *LexError
			require.ErrorAs(t, err, &lexErr)
			require.Equal(t, expected, err)
		})
	}
}

func TestParserStopsStream(t *testing.T) {
	for _, input := range []string{"name = x", "name x", "", "(a = 1 and (b = 2", "not (a = 1) or b", "label in (a,", "mean(x"} {
		parser := NewParser(NewLexer(input))
		_, _ = parser.Parse()
		_, _, ok := parser.stream.Next()
		require.False(t, ok)
	}
}

func TestParserRejectsExhaustedStream(t *testing.T) {
	parser := NewParser(NewLexer("name = x"))
	parser.stream.Stop()
	node, err := parser.Parse()
	require.Nil(t, node)
	var parseErr *ParseError
	require.ErrorAs(t, err, &parseErr)
	require.Contains(t, parseErr.Message, "without EOF")
}

func withLowercaseFields(node *AstNode) *AstNode {
	if node == nil {
		return nil
	}
	copied := &AstNode{Type: node.Type, Token: node.Token}
	if (node.Type == AstNodeTypeIdentifier || node.Type == AstNodeTypeFunctionCall) && node.Token != nil {
		token := *node.Token
		token.Value = strings.ToLower(token.Value)
		copied.Token = &token
	}
	for _, child := range node.Children {
		copied.Children = append(copied.Children, withLowercaseFields(child))
	}
	return copied
}
