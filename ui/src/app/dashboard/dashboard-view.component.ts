import { Component, computed, input } from '@angular/core';
import { Dashboard, DashboardScope } from '../../api/dashboard/dashboard.service';
import { DashboardCanvasComponent } from '../editor/dashboard/dashboard-canvas.component';
import { injectDashboardMetrics } from './dashboard-metrics';
import { normalizeDashboardDefinition } from '../editor/dashboard/dashboard-definition';
import { DASHBOARD_WIDGET_INSET } from '../editor/dashboard/dashboard-layout';

@Component({
  selector: 'ctx-dashboard-view',
  imports: [DashboardCanvasComponent],
  host: {
    class: 'block min-h-40 text-foreground',
    '[class]': "embedded() ? '' : 'w-full bg-muted p-3 dark:bg-background sm:p-6'",
    '[style.margin-inline.px]': 'embedded() ? -widgetInset : null',
  },
  template: `
    @if (content(); as content) {
      @if (content.error) {
        <div class="ui-empty-state text-destructive" role="alert">{{ content.error }}</div>
      } @else if (content.definition?.widgets?.length) {
        <ctx-dashboard-canvas
          [class.mx-auto]="!embedded()"
          [style.max-width]="embedded() ? 'none' : null"
          [widgets]="content.definition?.widgets ?? []"
          [results]="metrics.results()"
          [error]="metrics.error()"
          [firstDayOfWeek]="metrics.firstDayOfWeek()"
        ></ctx-dashboard-canvas>
      } @else {
        <div class="ui-empty-state">No widgets in this dashboard yet.</div>
      }
    }
  `,
})
export class DashboardViewComponent {
  readonly dashboard = input.required<Dashboard>();
  readonly scope = input<DashboardScope>({});
  readonly embedded = input(false);
  readonly widgetInset = DASHBOARD_WIDGET_INSET;
  readonly metrics = injectDashboardMetrics(
    () => this.dashboard(),
    () => this.scope(),
  );
  readonly content = computed(() => {
    try {
      return { definition: normalizeDashboardDefinition(this.dashboard().definition), error: '' };
    } catch {
      return {
        definition: null,
        error: 'This dashboard cannot be displayed. Check its definition in the editor.',
      };
    }
  });
}
