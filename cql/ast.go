package cql

import "strings"

const (
	AstNodeTypeRoot AstNodeType = iota
	AstNodeTypeBinaryOp
	AstNodeTypeUnaryOp
	AstNodeTypeLiteral
	AstNodeTypeIdentifier
	AstNodeTypeFunctionCall
	AstNodeTypeGrouping
	AstNodeTypeList
)

type AstNodeType int

func (t AstNodeType) String() string {
	switch t {
	case AstNodeTypeRoot:
		return "Root"
	case AstNodeTypeBinaryOp:
		return "BinaryOp"
	case AstNodeTypeUnaryOp:
		return "UnaryOp"
	case AstNodeTypeLiteral:
		return "Literal"
	case AstNodeTypeIdentifier:
		return "Identifier"
	case AstNodeTypeFunctionCall:
		return "FunctionCall"
	case AstNodeTypeGrouping:
		return "Grouping"
	case AstNodeTypeList:
		return "List"
	default:
		return "Unknown"
	}
}

type AstNode struct {
	Type     AstNodeType
	Token    *Token
	Children []*AstNode
}

func (n *AstNode) String() string {
	var b strings.Builder
	writeCanonical(&b, n)
	return b.String()
}

func writeCanonical(b *strings.Builder, n *AstNode) {
	if n == nil {
		return
	}
	switch n.Type {
	case AstNodeTypeIdentifier:
		b.WriteString(strings.ToLower(tokenValue(n)))
	case AstNodeTypeLiteral:
		b.WriteString(literalText(n.Token))
	case AstNodeTypeBinaryOp:
		writeCanonical(b, child(n, 0))
		b.WriteString(" ")
		b.WriteString(operatorText(n.Token))
		b.WriteString(" ")
		writeCanonical(b, child(n, 1))
	case AstNodeTypeUnaryOp:
		b.WriteString(operatorText(n.Token))
		b.WriteString(" ")
		writeCanonical(b, child(n, 0))
	case AstNodeTypeGrouping:
		b.WriteString("(")
		writeCanonical(b, child(n, 0))
		b.WriteString(")")
	case AstNodeTypeFunctionCall:
		b.WriteString(strings.ToLower(tokenValue(n)))
		b.WriteString("(")
		writeCanonical(b, child(n, 0))
		b.WriteString(")")
	case AstNodeTypeList:
		b.WriteString("(")
		for i, item := range n.Children {
			if i > 0 {
				b.WriteString(", ")
			}
			writeCanonical(b, item)
		}
		b.WriteString(")")
	}
}

func Sexpr(n *AstNode) string {
	var b strings.Builder
	writeSexpr(&b, n)
	return b.String()
}

func writeSexpr(b *strings.Builder, n *AstNode) {
	if n == nil {
		return
	}
	switch n.Type {
	case AstNodeTypeRoot:
		b.WriteString("(root)")
	case AstNodeTypeIdentifier:
		b.WriteString(tokenValue(n))
	case AstNodeTypeLiteral:
		b.WriteString(literalText(n.Token))
	default:
		b.WriteString("(")
		b.WriteString(sexprHead(n))
		for _, c := range n.Children {
			b.WriteString(" ")
			writeSexpr(b, c)
		}
		b.WriteString(")")
	}
}

func sexprHead(n *AstNode) string {
	switch n.Type {
	case AstNodeTypeGrouping:
		return "group"
	case AstNodeTypeList:
		return "list"
	case AstNodeTypeFunctionCall:
		return "call " + tokenValue(n)
	}
	if n.Token == nil {
		return n.Type.String()
	}
	return strings.ReplaceAll(operatorText(n.Token), " ", "-")
}

func child(n *AstNode, i int) *AstNode {
	if i < len(n.Children) {
		return n.Children[i]
	}
	return nil
}

func tokenValue(n *AstNode) string {
	if n.Token == nil {
		return ""
	}
	return n.Token.Value
}

func operatorText(t *Token) string {
	if t == nil {
		return ""
	}
	if t.Value == "==" {
		return "="
	}
	return t.Value
}

var stringEscaper = strings.NewReplacer(`\`, `\\`, `"`, `\"`, "\n", `\n`, "\r", `\r`, "\t", `\t`)

func literalText(t *Token) string {
	if t == nil {
		return ""
	}
	if t.Type == TokenString {
		return `"` + stringEscaper.Replace(t.Value) + `"`
	}
	return t.Value
}
