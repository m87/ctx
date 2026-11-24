//go:build !experimental

package server

import (
	"net/http"

	"github.com/m87/ctx/core"
)

func registerSyncRoutes(mux *http.ServeMux, manager *core.ContextManager) {}
