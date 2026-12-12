package storage

import (
	"time"

	"github.com/m87/ctx/core"
)

type IntervalEntity struct {
	Id          string  `gorm:"primaryKey"`
	ContextId   string  `gorm:"not null;index"`
	Start       instant `gorm:"not null"`
	End         instant
	Duration    time.Duration `gorm:"not null"`
	Status      string        `gorm:"not null;index"`
	WorkspaceId string        `gorm:"not null;index"`
}

func (IntervalEntity) TableName() string {
	return "intervals"
}

func (e *IntervalEntity) ToModel() *core.Interval {
	return &core.Interval{
		Id:          e.Id,
		ContextId:   e.ContextId,
		Start:       e.Start.value,
		End:         e.End.value,
		Duration:    e.Duration,
		Status:      e.Status,
		WorkspaceId: e.WorkspaceId,
	}
}

func NewIntervalEntityFromModel(interval *core.Interval) *IntervalEntity {
	return &IntervalEntity{
		Id:          interval.Id,
		ContextId:   interval.ContextId,
		Start:       instant{interval.Start},
		End:         instant{interval.End},
		Duration:    interval.Duration,
		Status:      interval.Status,
		WorkspaceId: interval.WorkspaceId,
	}
}
