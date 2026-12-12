package cql

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestAstNodeTypeString(t *testing.T) {
	for nodeType, name := range map[AstNodeType]string{
		AstNodeTypeRoot:         "Root",
		AstNodeTypeBinaryOp:     "BinaryOp",
		AstNodeTypeUnaryOp:      "UnaryOp",
		AstNodeTypeLiteral:      "Literal",
		AstNodeTypeIdentifier:   "Identifier",
		AstNodeTypeFunctionCall: "FunctionCall",
		AstNodeTypeGrouping:     "Grouping",
		AstNodeTypeList:         "List",
		AstNodeType(99):         "Unknown",
	} {
		require.Equal(t, name, nodeType.String())
	}
}

func TestAstPrinting(t *testing.T) {
	for _, tc := range []struct {
		input     string
		sexpr     string
		canonical string
	}{
		{"", "(root)", ""},
		{"duration >= 2h30", "(>= duration 2h30)", "duration >= 2h30"},
		{"NAME == \"Ł\"", "(= NAME \"Ł\")", "name = \"Ł\""},
		{"name='x'", "(= name \"x\")", "name = \"x\""},
		{"name = \"a\\\"b\\\\c\\n\\t\\r\"", "(= name \"a\\\"b\\\\c\\n\\t\\r\")", "name = \"a\\\"b\\\\c\\n\\t\\r\""},
		{"project ~ ctx", "(~ project ctx)", "project ~ ctx"},
		{"sessions != -1", "(!= sessions -1)", "sessions != -1"},
		{"start   <   2026-11-15", "(< start 2026-11-15)", "start < 2026-11-15"},
		{"start > now", "(> start now)", "start > now"},
		{"start <= -30d", "(<= start -30d)", "start <= -30d"},
		{"label in (bug, 'x')", "(in label (list bug \"x\"))", "label in (bug, \"x\")"},
		{"label not in (bug)", "(not-in label (list bug))", "label not in (bug)"},
		{"Mean(Session.Duration) > 1h", "(> (call Mean Session.Duration) 1h)", "mean(session.duration) > 1h"},
	} {
		t.Run(tc.input, func(t *testing.T) {
			node, err := ParseQuery(tc.input)
			require.NoError(t, err)
			require.Equal(t, tc.sexpr, Sexpr(node))
			require.Equal(t, tc.canonical, node.String())
		})
	}
}

func TestAstPrintingNil(t *testing.T) {
	var node *AstNode
	require.Empty(t, Sexpr(node))
	require.Empty(t, node.String())
}
