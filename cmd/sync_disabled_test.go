//go:build !experimental

package cmd

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestSyncCommandIsNotRegisteredWithoutExperimentalTag(t *testing.T) {
	for _, command := range rootCmd.Commands() {
		require.NotEqual(t, "sync", command.Name())
	}
}
