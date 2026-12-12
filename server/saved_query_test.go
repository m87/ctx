package server

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/m87/ctx/bootstrap"
	"github.com/m87/ctx/core"
	"github.com/stretchr/testify/require"
)

func TestSavedQueryRoutesCreateListAndGet(t *testing.T) {
	basePath := "/api/query/saved"
	manager := bootstrap.NewTestContextManager(time.Now())
	_, err := manager.WorkspaceRepository.Save(&core.Workspace{
		Id:   "workspace-1",
		Name: "Workspace",
	})
	require.NoError(t, err)
	server := NewServer(manager, nil)

	createRequest := httptest.NewRequest(
		http.MethodPost,
		basePath+"/",
		bytes.NewBufferString(
			`{"workspaceId":"workspace-1","name":"Focus","query":"label = focus"}`,
		),
	)
	createResponse := httptest.NewRecorder()
	server.Handler().ServeHTTP(createResponse, createRequest)
	require.Equal(t, http.StatusCreated, createResponse.Code)

	var created core.SavedQuery
	require.NoError(t, json.NewDecoder(createResponse.Body).Decode(&created))
	require.NotEmpty(t, created.Id)
	require.Equal(t, "Focus", created.Name)

	listRequest := httptest.NewRequest(
		http.MethodGet,
		basePath+"/?workspaceId=workspace-1",
		nil,
	)
	listResponse := httptest.NewRecorder()
	server.Handler().ServeHTTP(listResponse, listRequest)
	require.Equal(t, http.StatusOK, listResponse.Code)
	var queries []*core.SavedQuery
	require.NoError(t, json.NewDecoder(listResponse.Body).Decode(&queries))
	require.Equal(t, []*core.SavedQuery{&created}, queries)

	getRequest := httptest.NewRequest(
		http.MethodGet,
		fmt.Sprintf("%s/%s", basePath, created.Id),
		nil,
	)
	getResponse := httptest.NewRecorder()
	server.Handler().ServeHTTP(getResponse, getRequest)
	require.Equal(t, http.StatusOK, getResponse.Code)
	var retrieved core.SavedQuery
	require.NoError(t, json.NewDecoder(getResponse.Body).Decode(&retrieved))
	require.Equal(t, created, retrieved)

	deleteRequest := httptest.NewRequest(
		http.MethodDelete,
		fmt.Sprintf("%s/%s", basePath, created.Id),
		nil,
	)
	deleteResponse := httptest.NewRecorder()
	server.Handler().ServeHTTP(deleteResponse, deleteRequest)
	require.Equal(t, http.StatusNoContent, deleteResponse.Code)

	missingResponse := httptest.NewRecorder()
	server.Handler().ServeHTTP(missingResponse, getRequest)
	require.Equal(t, http.StatusNotFound, missingResponse.Code)
}

func TestSavedQueryHandlerValidatesCreateRequest(t *testing.T) {
	manager := bootstrap.NewTestContextManager(time.Now())
	server := NewServer(manager, nil)
	request := httptest.NewRequest(
		http.MethodPost,
		"/api/query/saved/",
		bytes.NewBufferString(`{"workspaceId":"workspace-1","query":"label = focus"}`),
	)
	response := httptest.NewRecorder()

	server.Handler().ServeHTTP(response, request)

	require.Equal(t, http.StatusBadRequest, response.Code)
	var body ErrorResponse
	require.NoError(t, json.NewDecoder(response.Body).Decode(&body))
	require.Equal(t, "MISSING_SAVED_QUERY_NAME", body.Code)
}

func TestSavedQueryHandlerReturnsNotFound(t *testing.T) {
	manager := bootstrap.NewTestContextManager(time.Now())
	server := NewServer(manager, nil)
	request := httptest.NewRequest(http.MethodGet, "/api/query/saved/missing", nil)
	response := httptest.NewRecorder()

	server.Handler().ServeHTTP(response, request)

	require.Equal(t, http.StatusNotFound, response.Code)
	var body ErrorResponse
	require.NoError(t, json.NewDecoder(response.Body).Decode(&body))
	require.Equal(t, "SAVED_QUERY_NOT_FOUND", body.Code)
}

func TestSavedQueryCQLValidation(t *testing.T) {
	manager := newQueryTestManager(t)
	handler := NewServer(manager, nil).Handler()
	for _, tc := range []struct{ query, code, description string }{
		{"name = ", "INVALID_QUERY", "invalid context query: 1:8: expected value, got end of query"},
		{strings.Repeat("Ł", 8001), "QUERY_TOO_LONG", "context query exceeds 8000 characters"},
		{"  ", "MISSING_QUERY", "Missing query"},
	} {
		t.Run(tc.code, func(t *testing.T) {
			payload, err := json.Marshal(core.SavedQuery{WorkspaceId: "workspace-1", Name: "Focus", Query: tc.query})
			require.NoError(t, err)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, httptest.NewRequest(http.MethodPost, "/api/query/saved", bytes.NewReader(payload)))
			require.Equal(t, http.StatusBadRequest, response.Code)
			var body ErrorResponse
			require.NoError(t, json.NewDecoder(response.Body).Decode(&body))
			require.Equal(t, ErrorResponse{Code: tc.code, Description: tc.description}, body)
		})
	}
	queries, err := manager.ListSavedQueries("workspace-1")
	require.NoError(t, err)
	require.Empty(t, queries)
}

func TestStoredInvalidSavedQueryCanBeReadAndFailsAtExecution(t *testing.T) {
	manager := newQueryTestManager(t)
	id, err := manager.SavedQueryRepository.Save(&core.SavedQuery{WorkspaceId: "workspace-1", Name: "Legacy", Query: "tag = focus"})
	require.NoError(t, err)
	handler := NewServer(manager, nil).Handler()
	stored := httptest.NewRecorder()
	handler.ServeHTTP(stored, httptest.NewRequest(http.MethodGet, "/api/query/saved/"+id, nil))
	require.Equal(t, http.StatusOK, stored.Code)
	var saved core.SavedQuery
	require.NoError(t, json.NewDecoder(stored.Body).Decode(&saved))
	require.Equal(t, "tag = focus", saved.Query)
	payload, err := json.Marshal(queryRequest{WorkspaceId: saved.WorkspaceId, Query: saved.Query})
	require.NoError(t, err)
	run := httptest.NewRecorder()
	handler.ServeHTTP(run, httptest.NewRequest(http.MethodPost, "/api/query/result", bytes.NewReader(payload)))
	require.Equal(t, http.StatusBadRequest, run.Code)
	var body ErrorResponse
	require.NoError(t, json.NewDecoder(run.Body).Decode(&body))
	require.Equal(t, ErrorResponse{Code: "INVALID_QUERY", Description: `invalid context query: 1:1: unknown field "tag"`}, body)
}
