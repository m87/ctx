//go:build experimental

package server

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/m87/ctx/core"
)

type SyncHandler struct {
	manager *core.ContextManager
}

func NewSyncHandler(manager *core.ContextManager) *SyncHandler {
	return &SyncHandler{manager: manager}
}

func registerSyncRoutes(mux *http.ServeMux, manager *core.ContextManager) {
	syncMux := http.NewServeMux()
	registerSyncHandler(syncMux, manager)
	mux.Handle("/sync/", http.StripPrefix("/sync", syncMux))
	mux.Handle("/sync", http.StripPrefix("/sync", syncMux))
}

func registerSyncHandler(mux *http.ServeMux, manager *core.ContextManager) {
	handler := NewSyncHandler(manager)
	mux.HandleFunc("GET /workspaces", handler.GetWorkspacesToSync)
	mux.HandleFunc("GET /contexts", handler.GetContextsToSync)
	mux.HandleFunc("GET /intervals", handler.GetIntervalsToSync)
	mux.HandleFunc("POST /workspaces", handler.UploadWorkspaces)
	mux.HandleFunc("POST /contexts", handler.UploadContexts)
	mux.HandleFunc("POST /intervals", handler.UploadIntervals)
}

func (h *SyncHandler) UploadWorkspaces(w http.ResponseWriter, r *http.Request) {
	var workspaces []*core.Workspace
	if err := json.NewDecoder(r.Body).Decode(&workspaces); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	if err := h.manager.ImportSyncWorkspaces(workspaces); err != nil {
		writeSyncError(w, err, "FAILED_TO_SAVE_WORKSPACES", "Failed to save workspaces")
		return
	}
}

func (h *SyncHandler) UploadContexts(w http.ResponseWriter, r *http.Request) {
	var contexts []*core.Context
	if err := json.NewDecoder(r.Body).Decode(&contexts); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	if err := h.manager.ImportSyncContexts(contexts); err != nil {
		writeSyncError(w, err, "FAILED_TO_SAVE_CONTEXTS", "Failed to save contexts")
		return
	}
}

func (h *SyncHandler) UploadIntervals(w http.ResponseWriter, r *http.Request) {
	var intervals []*core.Interval
	if err := json.NewDecoder(r.Body).Decode(&intervals); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	if err := h.manager.ImportSyncIntervals(intervals); err != nil {
		writeSyncError(w, err, "FAILED_TO_SAVE_INTERVALS", "Failed to save intervals")
		return
	}
}

func writeSyncError(w http.ResponseWriter, err error, fallbackCode, fallbackDescription string) {
	var validationError *core.SyncValidationError
	if errors.As(err, &validationError) {
		writeError(w, http.StatusBadRequest, "INVALID_SYNC_ITEM", validationError.Error())
		return
	}
	writeError(w, http.StatusInternalServerError, fallbackCode, fallbackDescription)
}

func (h *SyncHandler) GetWorkspacesToSync(w http.ResponseWriter, r *http.Request) {
	workspaces, err := h.manager.WorkspaceRepository.ListToSync(0)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "FAILED_TO_LIST_WORKSPACES", "Failed to list workspaces")
		return
	}
	writeJSON(w, http.StatusOK, workspaces)
}

func (h *SyncHandler) GetContextsToSync(w http.ResponseWriter, r *http.Request) {
	contexts, err := h.manager.ContextRepository.ListToSync(0)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "FAILED_TO_LIST_CONTEXTS", "Failed to list contexts")
		return
	}
	writeJSON(w, http.StatusOK, contexts)
}

func (h *SyncHandler) GetIntervalsToSync(w http.ResponseWriter, r *http.Request) {
	intervals, err := h.manager.IntervalRepository.ListToSync(0)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "FAILED_TO_LIST_INTERVALS", "Failed to list intervals")
		return
	}
	writeJSON(w, http.StatusOK, intervals)
}
