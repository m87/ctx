package storage

import (
	"testing"
	"time"

	"github.com/m87/ctx/core"
	"github.com/stretchr/testify/require"
)

func TestInstant(t *testing.T) {
	offset := time.Date(2026, 3, 31, 14, 0, 1, 123456789, time.FixedZone("CEST", 7200))
	const canonical = "2026-03-31T12:00:01.123456789Z"
	for _, tc := range []struct{ source, want any }{
		{offset, canonical}, {canonical, canonical}, {[]byte(canonical), canonical},
		{offset.String(), canonical}, {time.Time{}, "0001-01-01T00:00:00.000000000Z"}, {nil, nil},
	} {
		i := instant{&offset}
		require.NoError(t, i.Scan(tc.source))
		stored, err := i.Value()
		require.NoError(t, err)
		require.Equal(t, tc.want, stored)
		var scanned instant
		require.NoError(t, scanned.Scan(stored))
		require.Equal(t, i, scanned)
	}
	var i instant
	require.Error(t, i.Scan("garbage"))
	require.Error(t, i.Scan(123))
	outside := time.Date(10000, 1, 1, 0, 0, 0, 0, time.UTC)
	_, err := (instant{&outside}).Value()
	require.Error(t, err)
}

func TestMigrateIntervalInstants(t *testing.T) {
	s, err := CreateTestInMemoryStorage()
	require.NoError(t, err)
	const canonical = "2026-03-31T12:00:01.123456780Z"
	const legacy = "2026-03-31 12:00:01.12345678 +0000 UTC"
	const zero = "0001-01-01T00:00:00.000000000Z"
	rows := []struct {
		id, start string
		end       any
		wantStart string
		wantEnd   any
	}{
		{"offset", "2026-03-31 14:00:00.1 +0200 CEST m=+0.001", legacy, "2026-03-31T12:00:00.100000000Z", canonical},
		{"zero", legacy, "0001-01-01 00:00:00 +0000 UTC", canonical, zero},
		{"canonical", canonical, nil, canonical, nil},
	}
	for _, r := range rows {
		require.NoError(t, s.DB.Exec(`INSERT INTO intervals(id, start, "end", workspace_id, context_id, status, duration) VALUES (?, ?, ?, 'w','c','inactive',0)`, r.id, r.start, r.end).Error)
	}
	read := func(id string) (string, any) {
		t.Helper()
		var start string
		var end any
		require.NoError(t, s.DB.Raw(`SELECT CAST(start AS TEXT), CAST("end" AS TEXT) FROM intervals WHERE id=?`, id).Row().Scan(&start, &end))
		return start, end
	}
	for _, bad := range []string{"garbage", "2026-02-31T00:00:00.000000000Z"} {
		require.NoError(t, s.DB.Exec(`UPDATE intervals SET "end"=? WHERE id='canonical'`, bad).Error)
		require.Error(t, Migrate(s.DB))
		for _, r := range rows {
			start, end := read(r.id)
			require.Equal(t, r.start, start)
			if r.id == "canonical" {
				require.Equal(t, bad, end)
			} else {
				require.Equal(t, r.end, end)
			}
		}
	}
	require.NoError(t, s.DB.Exec(`UPDATE intervals SET "end"=NULL WHERE id='canonical'`).Error)
	require.NoError(t, Migrate(s.DB))
	for _, r := range rows {
		start, end := read(r.id)
		require.Equal(t, r.wantStart, start)
		require.Equal(t, r.wantEnd, end)
	}
	repo := NewIntervalRepository(s.DB)
	nextDay := time.Date(2026, 4, 1, 0, 0, 0, 0, time.UTC)
	for _, list := range []func() ([]*core.Interval, error){
		func() ([]*core.Interval, error) { return repo.ListByDay(nextDay, "w") },
		func() ([]*core.Interval, error) { return repo.ListOverlapping("w", nextDay, nextDay.Add(time.Hour)) },
	} {
		matches, err := list()
		require.NoError(t, err)
		require.Equal(t, []string{"canonical", "zero"}, intervalIDs(matches))
	}
	changes := func() int {
		t.Helper()
		var n int
		require.NoError(t, s.DB.Raw("SELECT total_changes()").Row().Scan(&n))
		return n
	}
	before := changes()
	require.NoError(t, Migrate(s.DB))
	require.Equal(t, before, changes())
}

func TestMigratePreservesLegacyIntervalTable(t *testing.T) {
	s, err := CreateTestInMemoryStorage()
	require.NoError(t, err)
	const ddl = "CREATE TABLE `intervals` (`id` text,`context_id` text NOT NULL,`start` datetime NOT NULL,`end` datetime,`duration` integer NOT NULL,`status` text NOT NULL,`workspace_id` text NOT NULL,PRIMARY KEY (`id`))"
	require.NoError(t, s.DB.Exec("DROP TABLE intervals").Error)
	require.NoError(t, s.DB.Exec(ddl).Error)
	require.NoError(t, s.DB.Exec("CREATE TRIGGER keep_interval_trigger AFTER INSERT ON intervals BEGIN SELECT 1; END").Error)
	require.NoError(t, Migrate(s.DB))
	var sql string
	require.NoError(t, s.DB.Raw("SELECT sql FROM sqlite_schema WHERE name='intervals'").Row().Scan(&sql))
	require.Equal(t, ddl, sql)
	var count int
	require.NoError(t, s.DB.Raw("SELECT COUNT(*) FROM sqlite_schema WHERE name='keep_interval_trigger'").Row().Scan(&count))
	require.Equal(t, 1, count)
}
