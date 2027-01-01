import { WidgetStatusComponent } from './widget-status.component';
import { WidgetHeaderComponent } from './widget-header.component';
import { Component, computed, input } from '@angular/core';
import { DashboardMetricResult } from '../../../../api/dashboard/dashboard.service';
import { MetricWidgetProperties, formatMetric, metricInfo } from '../metric-widget-definition';

@Component({
  selector: 'ctx-kpi-widget',
  imports: [WidgetHeaderComponent, WidgetStatusComponent],
  host: { class: 'dashboard-metric-card' },
  template: `
    <ctx-widget-header
      type="kpi"
      [heading]="title()"
      [description]="properties().description"
      [period]="period()"
    />
    @if (error() || result()?.error) {
      <ctx-widget-status state="error" [message]="error() || result()?.error || ''" />
    } @else if (!result()) {
      <ctx-widget-status state="loading" />
    } @else {
      <div class="flex min-h-0 flex-1 items-center">
        <p
          class="dashboard-metric-value"
          [class.text-muted-foreground]="result()?.value === null"
          [title]="value()"
        >
          {{ value() }}
        </p>
      </div>
    }
    @if (result()?.ignoredIntervals) {
      <p class="text-caption text-warning">Some invalid sessions were excluded.</p>
    }
  `,
})
export class KpiWidgetComponent {
  readonly properties = input.required<MetricWidgetProperties>();
  readonly result = input<DashboardMetricResult>();
  readonly error = input('');
  readonly title = computed(
    () => this.properties().title || metricInfo(this.properties().metric).label,
  );
  readonly value = computed(() => formatMetric(this.result()?.value ?? null, this.properties()));
  readonly period = input('');
}
