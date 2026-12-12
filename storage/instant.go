package storage

import (
	"database/sql/driver"
	"fmt"
	"strings"
	"time"
)

const instantLayout = "2006-01-02T15:04:05.000000000Z"

type instant struct {
	value *time.Time
}

func (instant) GormDataType() string { return "datetime" }

func formatInstant(t time.Time) string { return t.UTC().Format(instantLayout) }

func (i instant) Value() (driver.Value, error) {
	if i.value == nil {
		return nil, nil
	}
	value := formatInstant(*i.value)
	if len(value) != len(instantLayout) {
		return nil, fmt.Errorf("interval timestamp outside four-digit UTC year range: %s", value)
	}
	return value, nil
}

func (i *instant) Scan(src any) error {
	var value time.Time
	var err error
	switch v := src.(type) {
	case nil:
		i.value = nil
		return nil
	case time.Time:
		value = v
	case string:
		value, err = parseInstant(v)
	case []byte:
		value, err = parseInstant(string(v))
	default:
		return fmt.Errorf("cannot scan interval timestamp from %T", src)
	}
	if err != nil {
		return err
	}
	value = value.UTC()
	i.value = &value
	return nil
}

func parseInstant(value string) (time.Time, error) {
	date, clockAndZone, ok := strings.Cut(value, " ")
	if ok {
		clock, zone, hasZone := strings.Cut(clockAndZone, " ")
		if hasZone {
			offset, _, _ := strings.Cut(zone, " ")
			return time.Parse("2006-01-02 15:04:05 -0700", date+" "+clock+" "+offset)
		}
		value = date + "T" + clockAndZone
	}
	for _, layout := range []string{time.RFC3339Nano, "2006-01-02T15:04:05", "2006-01-02T15:04", "2006-01-02"} {
		if instant, err := time.Parse(layout, value); err == nil {
			return instant, nil
		}
	}
	return time.Time{}, fmt.Errorf("invalid stored interval timestamp %q", value)
}
