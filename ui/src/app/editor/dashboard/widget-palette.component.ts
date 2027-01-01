import { Component, input, output } from '@angular/core';
import { CdkDrag, CdkDragEnd, CdkDragPreview, CdkDropList } from '@angular/cdk/drag-drop';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { widgetIcons } from './widget-icons';
import { WIDGET_CATALOG, DashboardWidgetType } from './dashboard-definition';
import { GridPoint } from './dashboard-layout';
import { HlmButtonImports } from '@spartan-ng/helm/button';

@Component({
  selector: 'ctx-widget-palette',
  imports: [CdkDrag, CdkDragPreview, CdkDropList, NgIcon, HlmButtonImports],
  providers: [provideIcons(widgetIcons)],
  host: { class: 'block shrink-0 @container' },
  template: `
    <div class="flex items-center justify-between gap-2 px-3 pt-3 pb-2.5">
      <h3 class="ui-section-label">Add widget</h3>
      @if (draggable()) {
        <span class="text-meta text-muted-foreground">Click or drag</span>
      }
    </div>
    <div
      cdkDropList
      [cdkDropListSortingDisabled]="true"
      class="grid grid-cols-4 gap-1.5 px-3 pb-3 @xl:grid-cols-8"
    >
      @for (entry of entries; track entry.type) {
        <button
          cdkDrag
          hlmBtn
          variant="outline"
          [disabled]="disabled()"
          [cdkDragDisabled]="disabled() || !draggable()"
          [cdkDragData]="entry.type"
          type="button"
          class="h-15 w-full min-w-0 flex-col gap-1.5 rounded-lg border-border/70 px-0 text-xs font-medium shadow-xs hover:border-ring/65 hover:shadow-sm focus-visible:ring-2"
          [class.dashboard-palette-item]="draggable()"
          [attr.aria-label]="'Add ' + entry.label + ' widget'"
          [title]="purpose(entry.type)"
          (cdkDragStarted)="startDrag(entry.type)"
          (cdkDragMoved)="dragMoved.emit($event.pointerPosition)"
          (cdkDragEnded)="finishDrag($event)"
          (click)="addFromButton(entry.type)"
        >
          <span class="inline-flex text-primary"
            ><ng-icon [name]="entry.icon" class="text-xl"
          /></span>
          <span class="text-meta">{{ entry.shortLabel }}</span>
          <ng-template cdkDragPreview>
            <div
              class="dashboard-palette-preview flex items-center gap-2 rounded-lg border bg-card p-3 text-card-foreground shadow-xs"
              [class.invisible]="overCanvas()"
            >
              <ng-icon [name]="entry.icon"></ng-icon>
              {{ entry.label }}
            </div>
          </ng-template>
        </button>
      }
    </div>
  `,
})
export class WidgetPaletteComponent {
  readonly entries = WIDGET_CATALOG.map((entry) => ({
    ...entry,
    shortLabel: entry.label.replace(' chart', ''),
  }));
  readonly overCanvas = input(false);
  readonly disabled = input(false);
  readonly draggable = input(true);
  readonly widgetAdded = output<DashboardWidgetType>();
  readonly dragStarted = output<DashboardWidgetType>();
  readonly dragMoved = output<GridPoint>();
  readonly dragEnded = output<GridPoint | null>();
  private dragging = false;
  private suppressClickUntil = 0;

  purpose(type: DashboardWidgetType): string {
    switch (type) {
      case 'text':
        return 'Add a note';
      case 'kpi':
        return 'Show one value';
      case 'gauge':
        return 'Track a goal';
      case 'radar':
        return 'Compare categories';
      case 'bar':
        return 'Rank values';
      case 'heatmap':
        return 'Daily activity';
      case 'line':
        return 'Time series';
      case 'table':
        return 'Compare metrics in a table';
    }
  }

  startDrag(type: DashboardWidgetType): void {
    this.dragging = true;
    this.dragStarted.emit(type);
  }

  finishDrag(event: CdkDragEnd): void {
    this.dragging = false;
    this.suppressClickUntil = Date.now() + 250;
    event.source.reset();
    this.dragEnded.emit(event.event.type === 'touchcancel' ? null : event.dropPoint);
  }

  addFromButton(type: DashboardWidgetType): void {
    if (!this.disabled() && !this.dragging && Date.now() >= this.suppressClickUntil)
      this.widgetAdded.emit(type);
  }
}
