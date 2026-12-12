package cmd

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/m87/ctx/bootstrap"
	"github.com/m87/ctx/core"
	"github.com/spf13/cobra"
)

func NewQueryCmd() *cobra.Command {
	var workspaceID, savedID string
	cmd := &cobra.Command{
		Use:   "query [filter] -w <workspace-id> | query --saved <id>",
		Short: "Query contexts in a workspace",
		Args: func(cmd *cobra.Command, args []string) error {
			if cmd.Flags().Changed("saved") {
				if len(args) != 0 || cmd.Flags().Changed("workspace") {
					return fmt.Errorf("--saved cannot be combined with query text or --workspace")
				}
				if strings.TrimSpace(savedID) == "" {
					return fmt.Errorf("--saved requires a saved query ID")
				}
				return nil
			}
			if err := cobra.ExactArgs(1)(cmd, args); err != nil {
				return err
			}
			if strings.TrimSpace(workspaceID) == "" {
				return fmt.Errorf("--workspace is required")
			}
			return nil
		},
		RunE: func(cmd *cobra.Command, args []string) error {
			var query func(string, string, string) (*core.ContextQueryResult, error)
			var getSaved func(string) (*core.SavedQuery, error)
			if resolveRemoteAddr() != "" {
				client := remoteClient()
				query, getSaved = client.QueryContexts, client.GetSavedQuery
			} else {
				manager, err := bootstrap.CreateManager()
				if err != nil {
					return err
				}
				query, getSaved = manager.QueryWorkspaceContexts, manager.GetSavedQuery
			}
			selectedWorkspace := strings.TrimSpace(workspaceID)
			var filter string
			if cmd.Flags().Changed("saved") {
				saved, err := getSaved(savedID)
				if err != nil {
					return err
				}
				selectedWorkspace, filter = saved.WorkspaceId, saved.Query
			} else {
				filter = args[0]
			}
			result, err := query(selectedWorkspace, filter, localQueryZone(time.Local.String(), "/etc/localtime"))
			if err != nil {
				return err
			}
			return printOutput(cmd, result, func() string { return renderQueryText(result) }, nil)
		},
	}
	cmd.Flags().StringVarP(&workspaceID, "workspace", "w", "", "Workspace ID")
	cmd.Flags().StringVar(&savedID, "saved", "", "Saved query ID")
	return cmd
}

func localQueryZone(name, localtime string) string {
	if name == "Local" {
		if tz, ok := os.LookupEnv("TZ"); ok {
			name = strings.TrimPrefix(tz, ":")
		} else {
			name = localtime
		}
	}
	if filepath.IsAbs(name) {
		path, err := filepath.EvalSymlinks(name)
		if err != nil {
			return "UTC"
		}
		_, zone, ok := strings.Cut(filepath.ToSlash(path), "/zoneinfo/")
		if !ok {
			return "UTC"
		}
		name = zone
	}
	if name != "" && name != "Local" {
		if _, err := time.LoadLocation(name); err == nil {
			return name
		}
	}
	return "UTC"
}

func renderQueryText(result *core.ContextQueryResult) string {
	statsByID := make(map[string]core.WorkspaceContextStats, len(result.ContextStats))
	for _, stat := range result.ContextStats {
		if stat != nil {
			statsByID[stat.ContextId] = *stat
		}
	}
	rows := make([]string, 0, len(result.Contexts)+1)
	for _, context := range result.Contexts {
		if context == nil {
			continue
		}
		stat := statsByID[context.Id]
		rows = append(rows, fmt.Sprintf("%s — %s — %d", context.Name, stat.Duration, stat.IntervalCount))
	}
	rows = append(rows, fmt.Sprintf("Suma — %s — %d", time.Duration(result.TotalDuration), result.TotalSessions))
	return strings.Join(rows, "\n")
}

func init() { rootCmd.AddCommand(NewQueryCmd()) }
