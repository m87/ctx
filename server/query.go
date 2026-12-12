package server

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/m87/ctx/core"
)

type queryRequest struct {
	WorkspaceId string `json:"workspaceId"`
	Query       string `json:"query"`
	TimeZone    string `json:"timeZone,omitempty"`
}

type QueryHandler struct {
	manager *core.ContextManager
}

func registerQueryHandler(mux *http.ServeMux, manager *core.ContextManager) {
	handler := &QueryHandler{manager: manager}
	mux.HandleFunc("POST /result", handler.queryContextResult)
	registerSavedQueryHandler(mux, manager)
}

func (h *QueryHandler) queryContextResult(w http.ResponseWriter, r *http.Request) {
	var request queryRequest
	if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_REQUEST_BODY", "Invalid request body")
		return
	}
	if strings.TrimSpace(request.WorkspaceId) == "" {
		writeError(w, http.StatusBadRequest, "MISSING_WORKSPACE_ID", "Missing workspace ID")
		return
	}

	result, err := h.manager.QueryWorkspaceContexts(request.WorkspaceId, request.Query, request.TimeZone)
	if err != nil {
		if writeQueryRequestError(w, err) {
			return
		}
		var workspaceNotFound *core.WorkspaceNotFoundError
		if errors.As(err, &workspaceNotFound) {
			writeError(w, http.StatusNotFound, "WORKSPACE_NOT_FOUND", "Workspace not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "FAILED_TO_QUERY_CONTEXTS", "Failed to query contexts")
		return
	}

	writeJSON(w, http.StatusOK, result)
}

func writeQueryRequestError(w http.ResponseWriter, err error) bool {
	var tooLong *core.ContextQueryTooLongError
	if errors.As(err, &tooLong) {
		writeError(w, http.StatusBadRequest, "QUERY_TOO_LONG", tooLong.Error())
		return true
	}
	var invalidQuery *core.InvalidContextQueryError
	if errors.As(err, &invalidQuery) {
		writeError(w, http.StatusBadRequest, "INVALID_QUERY", invalidQuery.Error())
		return true
	}
	var invalidTimeZone *core.InvalidTimeZoneError
	if errors.As(err, &invalidTimeZone) {
		writeError(w, http.StatusBadRequest, "INVALID_TIME_ZONE", invalidTimeZone.Error())
		return true
	}
	return false
}
