package cmd

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/m87/ctx/core"
	"github.com/m87/ctx/server"
	"github.com/spf13/cobra"
	"github.com/stretchr/testify/require"
)

func TestLocalQueryZone(t *testing.T) {
	t.Setenv("TZ", "")
	require.Equal(t, "Europe/Warsaw", localQueryZone("Europe/Warsaw", ""))
	require.Equal(t, "UTC", localQueryZone("Unknown/City", ""))
	require.Equal(t, "UTC", localQueryZone("Local", ""))
	t.Setenv("TZ", ":America/New_York")
	require.Equal(t, "America/New_York", localQueryZone("Local", ""))
	require.NoError(t, os.Unsetenv("TZ"))
	dir := t.TempDir()
	target := filepath.Join(dir, "zoneinfo", "Europe", "Warsaw")
	require.NoError(t, os.MkdirAll(filepath.Dir(target), 0700))
	require.NoError(t, os.WriteFile(target, nil, 0600))
	link := filepath.Join(dir, "localtime")
	require.NoError(t, os.Symlink(target, link))
	require.Equal(t, "Europe/Warsaw", localQueryZone("Local", link))
	require.Equal(t, "UTC", localQueryZone("Local", filepath.Join(dir, "missing")))
}

func TestQueryUsage(t *testing.T) {
	for _, args := range [][]string{nil, {"a", "b", "-w", "workspace"}, {"filter"}, {"--saved", "id", ""}, {"--saved", "id", "-w", ""}, {"--saved", ""}} {
		cmd := NewQueryCmd()
		require.NoError(t, cmd.ParseFlags(args))
		require.Error(t, cmd.ValidateArgs(cmd.Flags().Args()), "%q", args)
	}
}

func TestQueryLocalRemoteParity(t *testing.T) {
	config := filepath.Join(t.TempDir(), "ctx.yaml")
	require.NoError(t, os.WriteFile(config, []byte("{}\n"), 0600))
	oldConfig, oldRemote, oldFormat := cfgFile, RemoteAddr, OutputFormat
	t.Cleanup(func() { cfgFile, RemoteAddr, OutputFormat = oldConfig, oldRemote, oldFormat })
	cfgFile = config
	t.Setenv("REMOTE", "")
	manager := newIsolatedTestManager(t)
	ws, err := manager.WorkspaceRepository.Save(&core.Workspace{Name: "Demo"})
	require.NoError(t, err)
	alpha, err := manager.CreateContext(&core.Context{Name: "Alpha", WorkspaceId: ws})
	require.NoError(t, err)
	beta, err := manager.CreateContext(&core.Context{Name: "Beta", WorkspaceId: ws})
	require.NoError(t, err)
	start := time.Date(2026, 1, 1, 10, 0, 0, 0, time.UTC)
	end := start.Add(30 * time.Minute)
	_, err = manager.CreateInterval(&core.Interval{ContextId: beta, Start: &start, End: &end})
	require.NoError(t, err)
	savedID, err := manager.CreateSavedQuery(&core.SavedQuery{Name: "Beta only", Query: `name == "Beta"`, WorkspaceId: ws})
	require.NoError(t, err)
	srv := httptest.NewServer(server.NewServer(manager, nil).Handler())
	defer srv.Close()

	run := func(addr, format string, args ...string) (string, error) {
		t.Helper()
		command := &cobra.Command{Use: "ctx", SilenceUsage: true, SilenceErrors: true}
		command.PersistentFlags().StringVar(&cfgFile, "config", "", "")
		command.PersistentFlags().StringVar(&RemoteAddr, "remote", "", "")
		command.PersistentFlags().StringVarP(&OutputFormat, "output", "o", "text", "")
		command.AddCommand(NewQueryCmd())
		command.SetArgs(append([]string{"--config", config, "--remote", addr, "-o", format, "query"}, args...))
		var output bytes.Buffer
		command.SetOut(&output)
		err := command.Execute()
		return strings.TrimSpace(output.String()), err
	}
	localText, err := run("", "text", "", "-w", ws)
	require.NoError(t, err)
	expectedRows := []string{"Alpha — 0s — 0", "Beta — 30m0s — 1"}
	rows := strings.Split(localText, "\n")
	require.Len(t, rows, 3)
	require.ElementsMatch(t, expectedRows, rows[:2])
	require.Equal(t, "Suma — 30m0s — 1", rows[2])
	var localIDs []string
	for _, addr := range []string{"", srv.URL} {
		data, err := run(addr, "json", "", "-w", ws)
		require.NoError(t, err)
		var result core.ContextQueryResult
		require.NoError(t, json.Unmarshal([]byte(data), &result))
		require.Len(t, result.Contexts, 2)
		ids := []string{result.Contexts[0].Id, result.Contexts[1].Id}
		require.ElementsMatch(t, []string{alpha, beta}, ids)
		if addr == "" {
			localIDs = ids
		} else {
			require.Equal(t, localIDs, ids)
		}
		text, err := run(addr, "text", "", "-w", ws)
		require.NoError(t, err)
		require.Equal(t, localText, text)
		for i, c := range result.Contexts {
			require.True(t, strings.HasPrefix(rows[i], c.Name+" — "))
		}
		text, err = run(addr, "text", "--saved", savedID)
		require.NoError(t, err)
		require.Equal(t, "Beta — 30m0s — 1\nSuma — 30m0s — 1", text)
		text, err = run(addr, "text", `name == "Missing"`, "-w", ws)
		require.NoError(t, err)
		require.Equal(t, "Suma — 0s — 0", text)
		_, err = run(addr, "text", "name = ", "-w", ws)
		require.EqualError(t, err, "invalid context query: 1:8: expected value, got end of query")
	}
	for format, expected := range map[string]string{"yaml": "totalsessions: 1", "shell": "RESULT_TOTALSESSIONS=1"} {
		text, err := run("", format, "--saved", savedID)
		require.NoError(t, err)
		require.Contains(t, text, expected)
	}
}
