import { WidgetStatusComponent } from './widget-status.component';
import { WidgetHeaderComponent } from './widget-header.component';
import { Component, computed, input } from '@angular/core';
import { DashboardMetricResult } from '../../../../api/dashboard/dashboard.service';
import {
  GaugeWidgetProperties,
  formatMetric,
  gaugeTone,
  metricInfo,
} from '../metric-widget-definition';

@Component({
  selector: 'ctx-gauge-widget',
  imports: [WidgetHeaderComponent, WidgetStatusComponent],
  host: { class: 'dashboard-metric-card' },
  template: `
    <ctx-widget-header
      type="gauge"
      [heading]="title()"
      [description]="properties().description"
      [period]="period()"
    />
    @if (error() || result()?.error) {
      <ctx-widget-status state="error" [message]="error() || result()?.error || ''" />
    } @else if (!result()) {
      <ctx-widget-status state="loading" />
    } @else {
      <div
        class="dashboard-gauge-chart"
        role="img"
        [attr.aria-label]="accessibleValue()"
        [attr.data-tone]="tone()"
      >
        <div class="dashboard-gauge-ring">
          <svg viewBox="0 0 100 100" aria-hidden="true" class="size-full -rotate-90">
            <circle cx="50" cy="50" r="44" class="dashboard-gauge-track" />
            @if (progress() > 0) {
              <circle
                cx="50"
                cy="50"
                r="44"
                pathLength="100"
                class="dashboard-gauge-progress"
                [attr.stroke-dasharray]="progress() + ' 100'"
              />
            }
          </svg>
          @if (properties().showPercentage && percentage() !== null) {
            <div class="dashboard-gauge-value">
              <strong class="font-semibold tabular-nums tracking-tight">{{ percentage() }}%</strong>
              <span class="text-caption text-muted-foreground">
                of {{ properties().goalMode === 'at_most' ? 'limit' : 'target' }}
              </span>
            </div>
          }
        </div>
        <div class="dashboard-gauge-stats">
          @if (properties().showValue || result()?.value === null) {
            <p
              class="dashboard-metric-value"
              [title]="value()"
              [class.text-muted-foreground]="result()?.value === null"
            >
              {{ value() }}
            </p>
          }
          @if (properties().showTarget && properties().target !== null) {
            <p class="text-xs text-muted-foreground">
              {{ properties().goalMode === 'at_most' ? 'Limit' : 'Target' }}
              <strong class="font-medium tabular-nums text-card-foreground">{{
                format(properties().target)
              }}</strong>
            </p>
          }
          @if (goalStatus()) {
            <p class="flex items-center gap-1.5 text-meta font-medium" role="status">
              <span class="size-1.5 shrink-0 rounded-full bg-current"></span>
              <span class="text-card-foreground">{{ goalStatus() }}</span>
            </p>
          }
        </div>
      </div>
      <div class="dashboard-widget-footer">
        <span>Scale</span>
        <span class="font-medium tabular-nums text-card-foreground"
          >{{ format(properties().minimum) }} – {{ format(properties().maximum) }}</span
        >
      </div>
      @if (result()?.ignoredIntervals) {
        <p class="text-caption text-warning">Some invalid sessions were excluded.</p>
      }
    }
  `,
})
export class GaugeWidgetComponent {
  readonly properties = input.required<GaugeWidgetProperties>();
  readonly result = input<DashboardMetricResult>();
  readonly error = input('');
  readonly period = input('');
  readonly title = computed(
    () => this.properties().title || metricInfo(this.properties().metric).label,
  );
  readonly value = computed(() => this.format(this.result()?.value ?? null));
  readonly progress = computed(() => {
    const p = this.properties(),
      value = this.result()?.value;
    return value == null
      ? 0
      : Math.max(0, Math.min(100, ((value - p.minimum) / (p.maximum - p.minimum)) * 100));
  });
  readonly tone = computed(() => gaugeTone(this.result()?.value ?? null, this.properties()));
  readonly percentage = computed(() => {
    const value = this.result()?.value,
      target = this.properties().target;
    return value == null || !target
      ? null
      : new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(
          (value / target) * 100,
        );
  });
  readonly accessibleValue = computed(
    () =>
      this.title() +
      ': ' +
      this.value() +
      (this.properties().target !== null
        ? ', ' +
          (this.properties().goalMode === 'at_most' ? 'limit ' : 'target ') +
          this.format(this.properties().target)
        : '') +
      ', ' +
      this.period(),
  );
  readonly goalStatus = computed(() => {
    const value = this.result()?.value;
    const target = this.properties().target;
    if (value == null || target === null || this.properties().goalMode === 'informational')
      return '';
    if (this.properties().goalMode === 'at_most')
      return value > target ? 'Limit exceeded' : 'Within limit';
    return value >= target ? 'Target reached' : 'Target not reached';
  });
  format(value: number | null): string {
    return formatMetric(value, this.properties());
  }
}
