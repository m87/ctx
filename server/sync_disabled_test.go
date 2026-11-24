//go:build !experimental

package server

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/m87/ctx/bootstrap"
	"github.com/stretchr/testify/require"
)

func TestSyncRoutesAreNotRegisteredWithoutExperimentalTag(t *testing.T) {
	manager := bootstrap.NewTestContextManager(time.Date(2026, 9, 29, 12, 0, 0, 0, time.UTC))
	handler := NewServer(manager, nil).Handler()

	for _, path := range []string{"/api/sync/intervals", "/sync/intervals", "/api/sync/workspaces", "/sync/contexts"} {
		for _, method := range []string{http.MethodGet, http.MethodPost} {
			t.Run(method+" "+path, func(t *testing.T) {
				request := httptest.NewRequest(method, path, nil)
				request.Header.Set("Accept", "application/json")
				response := httptest.NewRecorder()

				handler.ServeHTTP(response, request)

				require.Equal(t, http.StatusNotFound, response.Code)
			})
		}
	}
}
