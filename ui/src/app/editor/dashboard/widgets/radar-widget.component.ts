import { ChartValuesComponent } from './chart-values.component';
import { WidgetStatusComponent } from './widget-status.component';
import { WidgetHeaderComponent } from './widget-header.component';
import { Component, computed, input, signal } from '@angular/core';
import { ChartOptions } from '@tanstack/charts/angular';
import {
  DashboardMetricResult,
  DashboardRadarAxis,
} from '../../../../api/dashboard/dashboard.service';
import { RadarWidgetProperties, formatMetric, metricInfo } from '../metric-widget-definition';
import { ChartFrameComponent } from './chart-frame.component';
import { radarChartDefinition, radarEffectiveMaximum } from './radar-chart-definition';

@Component({
  selector: 'ctx-radar-widget',
  imports: [
    ChartValuesComponent,
    WidgetHeaderComponent,
    WidgetStatusComponent,
    ChartFrameComponent,
  ],
  host: { class: 'dashboard-metric-card' },
  template: `
    <ctx-widget-header
      [tableAvailable]="canInspect()"
      [(showTable)]="showTable"
      type="radar"
      [heading]="title()"
      [description]="properties().description"
      [period]="period()"
    />
    @if (properties().axesBy !== 'weekday' && properties().axisKeys.length < 3) {
      <ctx-widget-status
        state="configure"
        message="Choose at least 3 axes to preview the radar chart."
      />
    } @else if (error() || result()?.error) {
      <ctx-widget-status state="error" [message]="error() || result()?.error || ''" />
    } @else if (!result()) {
      <ctx-widget-status state="loading" />
    } @else if (noActivity()) {
      <ctx-widget-status />
    } @else if (!radar()?.axes?.length || allMissing()) {
      <ctx-widget-status message="No data for this period." />
    } @else if (canInspect() && showTable()) {
      <ctx-chart-values
        [heading]="title()"
        [columns]="['Category', metricLabel(), 'Status']"
        [rows]="tableRows()"
      />
    } @else {
      <div class="flex min-h-32 flex-1 flex-col gap-1">
        <ctx-chart-frame class="max-h-96" [chart]="options()" />
        @if (activeAxis(); as axis) {
          <p class="truncate text-center text-meta text-muted-foreground" aria-live="polite">
            <strong class="font-medium text-foreground">{{ axis.label }}</strong
            >: {{ format(axis.value) }}
            @if (axis.observedDays !== null) {
              · {{ axis.observedDays }} observed {{ axis.observedDays === 1 ? 'day' : 'days' }}
            }
            @if (axis.status === 'unobserved') {
              · not observed
            } @else if (axis.status === 'partial') {
              · partial period
            }
          </p>
        }
      </div>
      <footer class="dashboard-widget-footer">
        <span class="flex items-center gap-1.5"
          ><i class="dashboard-radar-legend"></i>{{ metricLabel() }}</span
        >
        @if (properties().showSummary) {
          <span
            >{{ summaryLabel() }}
            <strong class="font-semibold tabular-nums text-card-foreground">{{
              format(radar()?.totalValue ?? null)
            }}</strong></span
          >
        }
        <span>Scale 0–{{ format(effectiveMaximum()) }}</span>
        @if (properties().targetValue !== null) {
          <span>Target {{ format(properties().targetValue) }} per axis</span>
        }
      </footer>
      @if (incompleteCount()) {
        <p class="text-caption text-warning">
          Incomplete data on {{ incompleteCount() }}
          {{ incompleteCount() === 1 ? 'axis' : 'axes' }}.
        </p>
      }
      @if (extendedScale()) {
        <p class="text-caption text-warning">Scale extended to {{ format(effectiveMaximum()) }}.</p>
      }
    }
  `,
})
export class RadarWidgetComponent {
  readonly properties = input.required<RadarWidgetProperties>();
  readonly result = input<DashboardMetricResult>();
  readonly error = input('');
  readonly period = input('');
  readonly editing = input(false);
  readonly showTable = signal(false);
  readonly canInspect = computed(
    () =>
      !this.editing() &&
      !this.noActivity() &&
      !this.allMissing() &&
      !this.error() &&
      !this.result()?.error &&
      (this.properties().axesBy === 'weekday' || this.properties().axisKeys.length >= 3),
  );
  readonly tableRows = computed(() =>
    this.axes().map((axis) => [axis.label, this.format(axis.value), axis.status]),
  );
  readonly activeIndex = signal(0);
  readonly radar = computed(() => {
    const result = this.result();
    return result?.kind === 'radar' ? result.radar : undefined;
  });
  readonly noActivity = computed(() => {
    const result = this.result();
    return result?.kind === 'radar' && !result.hasActivity;
  });
  readonly allMissing = computed(() =>
    (this.radar()?.axes ?? []).every((axis) => axis.value === null),
  );
  readonly axes = computed(() => {
    const axes = this.radar()?.axes ?? [];
    return this.properties().axesBy === 'weekday'
      ? axes
      : this.properties()
          .axisKeys.map((key) => axes.find((axis) => axis.key === key))
          .filter((axis): axis is DashboardRadarAxis => !!axis);
  });
  readonly title = computed(
    () => this.properties().title || metricInfo(this.properties().metric).label,
  );
  readonly metricLabel = computed(() => metricInfo(this.properties().metric).label);
  readonly effectiveMaximum = computed(() => {
    const p = this.properties();
    return radarEffectiveMaximum(
      this.axes().map((axis) => axis.value),
      p.scaleMaximum,
      this.radar()?.unit ?? metricInfo(p.metric).unit,
      p.targetValue,
    );
  });
  readonly extendedScale = computed(
    () =>
      this.properties().scaleMaximum !== null &&
      this.effectiveMaximum() > (this.properties().scaleMaximum ?? 0),
  );
  readonly incompleteCount = computed(
    () => this.axes().filter((axis) => axis.value === null).length,
  );
  readonly activeAxis = computed(() => this.axes()[this.activeIndex()] ?? null);
  readonly summaryLabel = computed(() =>
    this.properties().axesBy === 'weekday' ? 'Period total' : 'Selected categories',
  );
  readonly options = computed<ChartOptions>(() => ({
    definition: radarChartDefinition(this.axes(), this.properties(), this.effectiveMaximum(), {
      value: (value) => this.format(value),
      metric: this.metricLabel(),
    }),
    ariaLabel: `${this.title()}, ${this.scaleDescription()}`,
    ariaDescription: 'Use arrow keys to inspect axes.',
    tabIndex: this.editing() ? -1 : 0,
    onFocusChange: (point) => {
      const index = this.axes().findIndex((axis) => axis.key === point?.xValue);
      if (index >= 0) this.activeIndex.set(index);
    },
  }));
  readonly scaleDescription = computed(
    () =>
      `Shared scale from zero to ${this.format(this.effectiveMaximum())}. Values use radial distance.`,
  );

  format(value: number | null) {
    return value === null ? '—' : formatMetric(value, this.properties());
  }
}
