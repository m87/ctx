package cql

import "fmt"

type ParseError struct {
	Position Position
	Message  string
}

func (e *ParseError) Error() string {
	return fmt.Sprintf("%d:%d: %s", e.Position.Line, e.Position.Column, e.Message)
}

type Parser interface {
	Parse() (*AstNode, error)
}

type ParserImpl struct {
	stream   *TokenStream
	position Position
}

func NewParser(lexer *Lexer) *ParserImpl {
	return &ParserImpl{stream: lexer.Stream(), position: Position{Line: 1, Column: 1}}
}

func ParseQuery(input string) (*AstNode, error) {
	return NewParser(NewLexer(input)).Parse()
}

func (p *ParserImpl) Parse() (*AstNode, error) {
	defer p.stream.Stop()

	token, err := p.peekToken()
	if err != nil {
		return nil, err
	}
	if token.Type == TokenEOF {
		return &AstNode{Type: AstNodeTypeRoot}, nil
	}

	node, err := p.parseOr()
	if err != nil {
		return nil, err
	}
	token, err = p.peekToken()
	if err != nil {
		return nil, err
	}
	if token.Type != TokenEOF {
		return nil, unexpected("end of query", token)
	}
	return node, nil
}

func (p *ParserImpl) parseOr() (*AstNode, error) {
	return p.parseLeftAssociative("or", p.parseAnd)
}

func (p *ParserImpl) parseAnd() (*AstNode, error) {
	return p.parseLeftAssociative("and", p.parseNot)
}

func (p *ParserImpl) parseLeftAssociative(keyword string, parseOperand func() (*AstNode, error)) (*AstNode, error) {
	left, err := parseOperand()
	if err != nil {
		return nil, err
	}
	for {
		operator, err := p.peekToken()
		if err != nil {
			return nil, err
		}
		if !isKeyword(operator, keyword) {
			return left, nil
		}
		if _, err := p.consumeToken(); err != nil {
			return nil, err
		}
		right, err := parseOperand()
		if err != nil {
			return nil, err
		}
		left = &AstNode{Type: AstNodeTypeBinaryOp, Token: operator, Children: []*AstNode{left, right}}
	}
}

func (p *ParserImpl) parseNot() (*AstNode, error) {
	token, err := p.peekToken()
	if err != nil {
		return nil, err
	}
	if !isKeyword(token, "not") {
		return p.parsePrimary()
	}
	if _, err := p.consumeToken(); err != nil {
		return nil, err
	}
	operand, err := p.parseNot()
	if err != nil {
		return nil, err
	}
	return &AstNode{Type: AstNodeTypeUnaryOp, Token: token, Children: []*AstNode{operand}}, nil
}

func (p *ParserImpl) parsePrimary() (*AstNode, error) {
	token, err := p.peekToken()
	if err != nil {
		return nil, err
	}
	switch token.Type {
	case TokenLeftParen:
		return p.parseGroup()
	case TokenIdent:
		return p.parsePredicate()
	default:
		return nil, unexpected("predicate", token)
	}
}

func (p *ParserImpl) parseGroup() (*AstNode, error) {
	open, err := p.consumeToken()
	if err != nil {
		return nil, err
	}
	inner, err := p.parseOr()
	if err != nil {
		return nil, err
	}
	closing, err := p.consumeToken()
	if err != nil {
		return nil, err
	}
	if closing.Type != TokenRightParen {
		return nil, unexpected(`")"`, closing)
	}
	return &AstNode{Type: AstNodeTypeGrouping, Token: open, Children: []*AstNode{inner}}, nil
}

func (p *ParserImpl) parsePredicate() (*AstNode, error) {
	operand, err := p.parseOperand()
	if err != nil {
		return nil, err
	}

	operator, err := p.consumeToken()
	if err != nil {
		return nil, err
	}
	switch {
	case operator.Type == TokenOperator:
		return p.parseComparison(operand, operator)
	case isKeyword(operator, "in"):
		return p.parseMembership(operand, operator)
	case isKeyword(operator, "not"):
		in, err := p.consumeToken()
		if err != nil {
			return nil, err
		}
		if !isKeyword(in, "in") {
			return nil, unexpected(`"in"`, in)
		}
		notIn := &Token{Type: TokenKeyword, Value: "not in", Position: operator.Position}
		return p.parseMembership(operand, notIn)
	default:
		return nil, unexpected("operator", operator)
	}
}

func (p *ParserImpl) parseOperand() (*AstNode, error) {
	name, err := p.consumeToken()
	if err != nil {
		return nil, err
	}
	next, err := p.peekToken()
	if err != nil {
		return nil, err
	}
	if next.Type != TokenLeftParen {
		return &AstNode{Type: AstNodeTypeIdentifier, Token: name}, nil
	}
	return p.parseCall(name)
}

func (p *ParserImpl) parseCall(name *Token) (*AstNode, error) {
	if _, err := p.consumeToken(); err != nil {
		return nil, err
	}
	argument, err := p.consumeToken()
	if err != nil {
		return nil, err
	}
	if argument.Type != TokenIdent {
		return nil, unexpected("field", argument)
	}
	closing, err := p.consumeToken()
	if err != nil {
		return nil, err
	}
	if closing.Type != TokenRightParen {
		return nil, unexpected(`")"`, closing)
	}
	return &AstNode{
		Type:     AstNodeTypeFunctionCall,
		Token:    name,
		Children: []*AstNode{{Type: AstNodeTypeIdentifier, Token: argument}},
	}, nil
}

func (p *ParserImpl) parseComparison(operand *AstNode, operator *Token) (*AstNode, error) {
	value, err := p.parseValue()
	if err != nil {
		return nil, err
	}
	return &AstNode{Type: AstNodeTypeBinaryOp, Token: operator, Children: []*AstNode{operand, value}}, nil
}

func (p *ParserImpl) parseMembership(operand *AstNode, operator *Token) (*AstNode, error) {
	list, err := p.parseList()
	if err != nil {
		return nil, err
	}
	return &AstNode{Type: AstNodeTypeBinaryOp, Token: operator, Children: []*AstNode{operand, list}}, nil
}

func (p *ParserImpl) parseList() (*AstNode, error) {
	open, err := p.consumeToken()
	if err != nil {
		return nil, err
	}
	if open.Type != TokenLeftParen {
		return nil, unexpected(`"("`, open)
	}
	list := &AstNode{Type: AstNodeTypeList, Token: open}
	for {
		value, err := p.parseValue()
		if err != nil {
			return nil, err
		}
		list.Children = append(list.Children, value)

		separator, err := p.consumeToken()
		if err != nil {
			return nil, err
		}
		switch separator.Type {
		case TokenComma:
		case TokenRightParen:
			return list, nil
		default:
			return nil, unexpected(`"," or ")"`, separator)
		}
	}
}

func (p *ParserImpl) parseValue() (*AstNode, error) {
	value, err := p.consumeToken()
	if err != nil {
		return nil, err
	}
	if value.Type == TokenKeyword {
		err := unexpected("value", value)
		err.Message += fmt.Sprintf("; to use it as text, put it in quotes: %q", value.Value)
		return nil, err
	}
	if !isValue(value) {
		return nil, unexpected("value", value)
	}
	return &AstNode{Type: AstNodeTypeLiteral, Token: value}, nil
}

func isValue(token *Token) bool {
	switch token.Type {
	case TokenString, TokenIdent, TokenNumber, TokenDate, TokenDuration, TokenRelativeTime:
		return true
	default:
		return false
	}
}

func isKeyword(token *Token, keyword string) bool {
	return token.Type == TokenKeyword && token.Value == keyword
}

func unexpected(expected string, got *Token) *ParseError {
	return &ParseError{Position: got.Position, Message: fmt.Sprintf("expected %s, got %s", expected, describeToken(got))}
}

func describeToken(token *Token) string {
	switch token.Type {
	case TokenEOF:
		return "end of query"
	case TokenString:
		return "string " + literalText(token)
	case TokenOperator:
		return fmt.Sprintf("%q", operatorText(token))
	default:
		return fmt.Sprintf("%q", token.Value)
	}
}

func (p *ParserImpl) peekToken() (*Token, error) {
	return p.readResult(p.stream.Peek())
}

func (p *ParserImpl) consumeToken() (*Token, error) {
	return p.readResult(p.stream.Next())
}

func (p *ParserImpl) readResult(token Token, err error, ok bool) (*Token, error) {
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, &ParseError{Position: p.position, Message: "token stream ended without EOF"}
	}
	p.position = token.Position
	return &token, nil
}
