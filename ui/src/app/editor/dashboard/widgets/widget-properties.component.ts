import { Component, computed, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTrash2 } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { widgetIcons } from '../widget-icons';
import { SearchSelectOption } from '../../../shared/search-select.component';
import {
  DashboardWidgetDefinition,
  TextWidgetProperties,
  widgetCatalogEntry,
} from '../dashboard-definition';
import { TextWidgetPropertiesComponent } from './text-widget-properties.component';
import { MetricWidgetPropertiesComponent } from './metric-widget-properties.component';
import { AdvancedWidgetPropertiesComponent } from './advanced-widget-properties.component';

@Component({
  selector: 'ctx-widget-properties',
  providers: [provideIcons({ ...widgetIcons, lucideTrash2 })],
  imports: [
    NgIcon,
    HlmButton,
    TextWidgetPropertiesComponent,
    MetricWidgetPropertiesComponent,
    AdvancedWidgetPropertiesComponent,
  ],
  host: { class: 'flex min-h-0 flex-col border-t border-border/70 lg:flex-1' },
  template: `
    @let item = widget();
    <header
      class="flex shrink-0 items-center gap-2.5 border-b border-border/70 bg-card px-3 py-3 text-card-foreground"
    >
      <span
        class="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
      >
        <ng-icon [name]="entry().icon" class="text-lg" />
      </span>
      <div class="min-w-0 flex-1">
        <h3 class="truncate text-dense font-semibold">
          {{ entry().label }} <span class="sr-only">properties</span>
        </h3>
        <p class="text-meta tabular-nums text-muted-foreground">
          {{ item.layout.width }} columns × {{ item.layout.height }} rows
        </p>
      </div>
      <button
        hlmBtn
        type="button"
        size="icon-sm"
        variant="destructive"
        aria-label="Delete widget"
        title="Delete widget"
        [disabled]="disabled()"
        (click)="deleteRequested.emit()"
      >
        <ng-icon name="lucideTrash2" />
      </button>
    </header>
    <div class="min-h-0 flex-1 bg-card text-card-foreground lg:overflow-y-auto">
      @if (item.type === 'text') {
        <ctx-text-widget-properties
          [widget]="item"
          [disabled]="disabled()"
          [idSuffix]="idSuffix()"
          (propertiesChange)="setTextProperties($event)"
          (queryChange)="setQuery($event)"
        />
      } @else if (item.type === 'kpi' || item.type === 'gauge' || item.type === 'radar') {
        <ctx-metric-widget-properties
          [widget]="item"
          [disabled]="disabled()"
          [idSuffix]="idSuffix()"
          [daily]="daily()"
          [today]="today()"
          [projects]="projects()"
          [contexts]="contexts()"
          [tags]="tags()"
          (widgetChange)="widgetChange.emit($event)"
        />
      } @else if (
        item.type === 'bar' ||
        item.type === 'heatmap' ||
        item.type === 'line' ||
        item.type === 'table'
      ) {
        <ctx-advanced-widget-properties
          [widget]="item"
          [disabled]="disabled()"
          (widgetChange)="widgetChange.emit($event)"
        />
      }
    </div>
  `,
})
export class WidgetPropertiesComponent {
  readonly widget = input.required<DashboardWidgetDefinition>();
  readonly entry = computed(() => widgetCatalogEntry(this.widget().type));
  readonly disabled = input(false);
  readonly daily = input(false);
  readonly today = input('');
  readonly idSuffix = input('');
  readonly projects = input<readonly SearchSelectOption[]>([]);
  readonly contexts = input<readonly SearchSelectOption[]>([]);
  readonly tags = input<readonly string[]>([]);
  readonly widgetChange = output<DashboardWidgetDefinition>();
  readonly deleteRequested = output<void>();
  setTextProperties(properties: TextWidgetProperties): void {
    const widget = this.widget();
    if (widget.type === 'text') this.widgetChange.emit({ ...widget, properties });
  }
  setQuery(query: string): void {
    this.widgetChange.emit({ ...this.widget(), query });
  }
}
