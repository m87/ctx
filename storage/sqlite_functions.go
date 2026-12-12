package storage

import (
	"database/sql/driver"
	"fmt"
	"strings"
	"time"

	"modernc.org/sqlite"
)

func init() {
	sqlite.MustRegisterDeterministicScalarFunction("ctx_lower", 1, func(_ *sqlite.FunctionContext, args []driver.Value) (driver.Value, error) {
		value, ok := args[0].(string)
		if !ok {
			return nil, fmt.Errorf("ctx_lower expects text")
		}
		return strings.ToLower(value), nil
	})
	sqlite.MustRegisterDeterministicScalarFunction("ctx_elapsed", 2, sqliteElapsed)
	sqlite.MustRegisterDeterministicScalarFunction("ctx_instant", 1, sqliteInstant)
}

func sqliteInstant(_ *sqlite.FunctionContext, args []driver.Value) (driver.Value, error) {
	if args[0] == nil {
		return nil, nil
	}
	value, ok := args[0].(string)
	if !ok {
		return nil, fmt.Errorf("ctx_instant expects a timestamp")
	}
	t, err := parseInstant(value)
	if err != nil {
		return nil, err
	}
	return (instant{&t}).Value()
}

func sqliteElapsed(_ *sqlite.FunctionContext, args []driver.Value) (driver.Value, error) {
	var times [2]time.Time
	for i, arg := range args {
		value, ok := arg.(string)
		if !ok {
			return nil, fmt.Errorf("ctx_elapsed expects timestamps")
		}
		t, err := parseInstant(value)
		if err != nil {
			return nil, err
		}
		times[i] = t
	}
	return int64(max(0, times[1].Sub(times[0]))), nil
}
