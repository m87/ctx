import { Component, computed, input, model } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideGripVertical } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { widgetIcons } from '../widget-icons';
import { DashboardWidgetType, widgetCatalogEntry } from '../dashboard-definition';

@Component({
  selector: 'ctx-widget-header',
  imports: [NgIcon, HlmButton],
  providers: [provideIcons({ ...widgetIcons, lucideGripVertical })],
  host: { class: 'block min-w-0 shrink-0' },
  template: `
    <header class="dashboard-widget-header">
      <span class="dashboard-widget-icon" aria-hidden="true">
        <ng-icon role="presentation" [name]="entry().icon" />
      </span>
      <div class="min-w-0 flex-1">
        <h3 class="truncate text-dense font-semibold leading-tight" [title]="heading()">
          {{ heading() }}
        </h3>
        @if (period()) {
          <p
            class="mt-0.5 truncate text-meta text-muted-foreground tabular-nums"
            [title]="period()"
          >
            {{ period() }}
          </p>
        }
      </div>
      @if (tableAvailable()) {
        <button
          hlmBtn
          size="icon-sm"
          type="button"
          variant="ghost"
          class="shrink-0 text-muted-foreground"
          [attr.aria-label]="actionLabel()"
          [title]="actionLabel()"
          (click)="showTable.set(!showTable())"
        >
          <ng-icon [name]="showTable() ? entry().icon : 'lucideTable'" aria-hidden="true" />
        </button>
      }
      <span class="dashboard-widget-grip" aria-hidden="true"
        ><ng-icon role="presentation" name="lucideGripVertical"
      /></span>
    </header>
    @if (description()) {
      <p class="mt-1.5 truncate text-xs text-muted-foreground" [title]="description()">
        {{ description() }}
      </p>
    }
  `,
})
export class WidgetHeaderComponent {
  readonly tableAvailable = input(false);
  readonly showTable = model(false);
  readonly actionLabel = computed(
    () => (this.showTable() ? 'Show chart for ' : 'Show data table for ') + this.heading(),
  );
  readonly type = input.required<DashboardWidgetType>();
  readonly heading = input.required<string>();
  readonly period = input('');
  readonly description = input('');
  readonly entry = computed(() => widgetCatalogEntry(this.type()));
}
