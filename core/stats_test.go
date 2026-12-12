package core

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func statsTime(day, hour, minute int) time.Time {
	return time.Date(2026, time.March, day, hour, minute, 0, 0, time.UTC)
}

func statsTimePointer(day, hour, minute int) *time.Time {
	value := statsTime(day, hour, minute)
	return &value
}

func TestClipIntervalDurationToDay(t *testing.T) {
	date := statsTime(10, 15, 0)
	now := statsTime(10, 14, 0)

	for _, testCase := range []struct {
		name     string
		interval *Interval
		now      time.Time
		want     time.Duration
	}{
		{
			name: "nil interval",
			want: 0,
		},
		{
			name:     "missing start",
			interval: &Interval{End: statsTimePointer(10, 10, 0), Status: "completed"},
			want:     0,
		},
		{
			name:     "zero start",
			interval: &Interval{Start: &time.Time{}, End: statsTimePointer(10, 10, 0), Status: "completed"},
			want:     0,
		},
		{
			name:     "completed without end",
			interval: &Interval{Start: statsTimePointer(10, 9, 0), Status: "completed"},
			want:     0,
		},
		{
			name:     "inside day",
			interval: &Interval{Start: statsTimePointer(10, 9, 0), End: statsTimePointer(10, 10, 30), Status: "completed"},
			want:     90 * time.Minute,
		},
		{
			name:     "starts on previous day",
			interval: &Interval{Start: statsTimePointer(9, 22, 0), End: statsTimePointer(10, 1, 0), Status: "completed"},
			want:     time.Hour,
		},
		{
			name:     "ends on next day",
			interval: &Interval{Start: statsTimePointer(10, 23, 0), End: statsTimePointer(11, 2, 0), Status: "completed"},
			want:     time.Hour,
		},
		{
			name:     "covers whole day",
			interval: &Interval{Start: statsTimePointer(9, 12, 0), End: statsTimePointer(11, 12, 0), Status: "completed"},
			want:     24 * time.Hour,
		},
		{
			name:     "ends exactly at day start",
			interval: &Interval{Start: statsTimePointer(9, 22, 0), End: statsTimePointer(10, 0, 0), Status: "completed"},
			want:     0,
		},
		{
			name:     "starts exactly at day end",
			interval: &Interval{Start: statsTimePointer(11, 0, 0), End: statsTimePointer(11, 1, 0), Status: "completed"},
			want:     0,
		},
		{
			name:     "before day",
			interval: &Interval{Start: statsTimePointer(8, 9, 0), End: statsTimePointer(8, 10, 0), Status: "completed"},
			want:     0,
		},
		{
			name:     "end before start",
			interval: &Interval{Start: statsTimePointer(10, 10, 0), End: statsTimePointer(10, 9, 0), Status: "completed"},
			want:     0,
		},
		{
			name:     "active runs until now",
			interval: &Interval{Start: statsTimePointer(10, 12, 0), Status: IntervalStatusActive},
			now:      now,
			want:     2 * time.Hour,
		},
		{
			name:     "active started on previous day",
			interval: &Interval{Start: statsTimePointer(9, 23, 0), Status: IntervalStatusActive},
			now:      now,
			want:     14 * time.Hour,
		},
		{
			name:     "active is clipped to day end",
			interval: &Interval{Start: statsTimePointer(10, 20, 0), Status: IntervalStatusActive},
			now:      statsTime(11, 3, 0),
			want:     4 * time.Hour,
		},
		{
			name:     "active starting after now",
			interval: &Interval{Start: statsTimePointer(10, 16, 0), Status: IntervalStatusActive},
			now:      now,
			want:     0,
		},
	} {
		t.Run(testCase.name, func(t *testing.T) {
			require.Equal(t, testCase.want, ClipIntervalDurationToDay(testCase.interval, date, testCase.now))
		})
	}
}

func TestClipIntervalRangeToDayReturnsClippedBoundsInUTC(t *testing.T) {
	warsaw := time.FixedZone("CET", 3600)
	start := time.Date(2026, time.March, 9, 23, 30, 0, 0, warsaw)
	end := time.Date(2026, time.March, 10, 2, 0, 0, 0, warsaw)

	rng, ok := ClipIntervalRangeToDay(
		&Interval{Start: &start, End: &end, Status: "completed"},
		statsTime(10, 12, 0),
		statsTime(10, 12, 0),
	)

	require.True(t, ok)
	require.Equal(t, statsTime(10, 0, 0), rng.Start)
	require.Equal(t, statsTime(10, 1, 0), rng.End)
	require.Equal(t, time.UTC, rng.Start.Location())
	require.Equal(t, time.UTC, rng.End.Location())
}

func TestSumMergedRangesDuration(t *testing.T) {
	for _, testCase := range []struct {
		name   string
		ranges []TimeRange
		want   time.Duration
	}{
		{
			name: "nil",
			want: 0,
		},
		{
			name:   "empty",
			ranges: []TimeRange{},
			want:   0,
		},
		{
			name:   "single",
			ranges: []TimeRange{{Start: statsTime(10, 9, 0), End: statsTime(10, 10, 0)}},
			want:   time.Hour,
		},
		{
			name: "disjoint",
			ranges: []TimeRange{
				{Start: statsTime(10, 9, 0), End: statsTime(10, 10, 0)},
				{Start: statsTime(10, 12, 0), End: statsTime(10, 12, 30)},
			},
			want: 90 * time.Minute,
		},
		{
			name: "overlapping",
			ranges: []TimeRange{
				{Start: statsTime(10, 9, 0), End: statsTime(10, 11, 0)},
				{Start: statsTime(10, 10, 0), End: statsTime(10, 12, 0)},
			},
			want: 3 * time.Hour,
		},
		{
			name: "touching",
			ranges: []TimeRange{
				{Start: statsTime(10, 9, 0), End: statsTime(10, 10, 0)},
				{Start: statsTime(10, 10, 0), End: statsTime(10, 11, 0)},
			},
			want: 2 * time.Hour,
		},
		{
			name: "contained",
			ranges: []TimeRange{
				{Start: statsTime(10, 9, 0), End: statsTime(10, 12, 0)},
				{Start: statsTime(10, 10, 0), End: statsTime(10, 11, 0)},
			},
			want: 3 * time.Hour,
		},
		{
			name: "identical",
			ranges: []TimeRange{
				{Start: statsTime(10, 9, 0), End: statsTime(10, 10, 0)},
				{Start: statsTime(10, 9, 0), End: statsTime(10, 10, 0)},
			},
			want: time.Hour,
		},
		{
			name: "chain of overlaps",
			ranges: []TimeRange{
				{Start: statsTime(10, 9, 0), End: statsTime(10, 10, 0)},
				{Start: statsTime(10, 9, 30), End: statsTime(10, 11, 0)},
				{Start: statsTime(10, 10, 30), End: statsTime(10, 12, 0)},
			},
			want: 3 * time.Hour,
		},
		{
			name: "unsorted",
			ranges: []TimeRange{
				{Start: statsTime(10, 14, 0), End: statsTime(10, 15, 0)},
				{Start: statsTime(10, 9, 0), End: statsTime(10, 10, 0)},
				{Start: statsTime(10, 9, 30), End: statsTime(10, 11, 0)},
			},
			want: 3 * time.Hour,
		},
	} {
		t.Run(testCase.name, func(t *testing.T) {
			require.Equal(t, testCase.want, SumMergedRangesDuration(testCase.ranges))
		})
	}
}
