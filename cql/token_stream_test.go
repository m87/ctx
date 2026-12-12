package cql

import (
	"github.com/stretchr/testify/require"
	"testing"
)

func TestTokenStreamLookahead(t *testing.T) {
	stream := newStream(t, "duration >= 2h30")
	for _, value := range []string{"duration", ">=", "2h30", ""} {
		first, err, ok := stream.Peek()
		require.NoError(t, err)
		require.True(t, ok)
		require.Equal(t, value, first.Value)
		second, err, ok := stream.Peek()
		require.NoError(t, err)
		require.True(t, ok)
		require.Equal(t, first, second)
		require.Equal(t, first, requireNext(t, stream))
	}
	for range 2 {
		_, err, ok := stream.Peek()
		require.NoError(t, err)
		require.False(t, ok)
	}
	_, err, ok := stream.Next()
	require.NoError(t, err)
	require.False(t, ok)
}

func TestTokenStreamMixedRead(t *testing.T) {
	stream := newStream(t, "a = 3")
	require.Equal(t, "a", requireNext(t, stream).Value)
	token, err, ok := stream.Peek()
	require.NoError(t, err)
	require.True(t, ok)
	require.Equal(t, "==", token.Value)
	require.Equal(t, token, requireNext(t, stream))
	require.Equal(t, "3", requireNext(t, stream).Value)
}

func TestTokenStreamBufferedError(t *testing.T) {
	stream := newStream(t, "!")
	_, first, ok := stream.Peek()
	require.True(t, ok)
	require.Error(t, first)
	_, second, ok := stream.Peek()
	require.True(t, ok)
	require.Same(t, first, second)
	_, consumed, ok := stream.Next()
	require.True(t, ok)
	require.Same(t, first, consumed)
	_, _, ok = stream.Next()
	require.False(t, ok)
}

func TestTokenStreamStopDiscardsBufferedToken(t *testing.T) {
	stream := newStream(t, "a = 3")
	_, _, ok := stream.Peek()
	require.True(t, ok)
	stream.Stop()
	for range 2 {
		_, _, ok = stream.Peek()
		require.False(t, ok)
		_, _, ok = stream.Next()
		require.False(t, ok)
	}
}
