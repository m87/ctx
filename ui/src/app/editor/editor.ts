import {
  afterRenderEffect,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeft,
  lucideCheck,
  lucideEye,
  lucideGanttChart,
  lucidePencil,
  lucidePlus,
  lucideSettings2,
  lucideTrash2,
  lucideX,
} from '@ng-icons/lucide';
import { BrnAlertDialogImports } from '@spartan-ng/brain/alert-dialog';
import { BrnDialogImports } from '@spartan-ng/brain/dialog';
import { HlmAlertDialogImports } from '@spartan-ng/helm/alert-dialog';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { injectMutation, injectQuery } from '@tanstack/angular-query-experimental';
import { Store } from '@ngxs/store';
import { ContextQueries } from '../../api/context/context.queries';
import { DashboardMutations } from '../../api/dashboard/dashboard.mutations';
import { DashboardQueries } from '../../api/dashboard/dashboard.queries';
import {
  CreateDashboardInput,
  Dashboard,
  DashboardScope,
  DashboardType,
} from '../../api/dashboard/dashboard.service';
import { apiErrorDescription } from '../../api/error';
import { ProjectQueries } from '../../api/project/project.queries';
import { QueryQueries } from '../../api/query/query.queries';
import { ContextQueryResult } from '../../api/query/query.service';
import { SavedQueryQueries } from '../../api/query/saved-query.queries';
import { SavedQuery } from '../../api/query/saved-query.service';
import { ContextListComponent } from '../context/context-list.component';
import {
  addDashboardWidget,
  DashboardWidgetType,
  DashboardWidgetDefinition,
  replaceDashboardWidget,
  deleteTextWidget,
  normalizeDashboardDefinition,
  moveTextWidget,
  resizeTextWidget,
  updateTextWidgetLayout,
  DashboardWidgetLayout,
} from './dashboard/dashboard-definition';
import { DashboardCanvasComponent } from './dashboard/dashboard-canvas.component';
import { GridPoint } from './dashboard/dashboard-layout';
import { WidgetPaletteComponent } from './dashboard/widget-palette.component';
import { WidgetPropertiesComponent } from './dashboard/widgets/widget-properties.component';
import { DashboardPeriod, PERIODS } from './dashboard/metric-widget-definition';
import { injectDashboardMetrics } from '../dashboard/dashboard-metrics';
import { TimeZoneService } from '../shared/time-zone.service';
import { contextQueryResultAsListItems } from '../query/query-summary.component';
import { QueryErrorStateComponent } from '../shared/query-error-state.component';
import { SearchDropdownSelectComponent } from '../shared/search-dropdown-select.component';
import { SearchSelectComponent, SearchSelectOption } from '../shared/search-select.component';
import { SidebarWorkspaceSelectComponent } from '../sidebar/sidebar-workspace-select.component';
import { SelectWorkspace, WorkspaceState } from '../sidebar/workspace.state';
import { colorHash, durationAsHM } from '../utils';

export interface DashboardWidgetPlacement {
  y: number;
  height: number;
}

type DashboardDialogMode = 'create' | 'properties';

export const DASHBOARD_COLUMN_COUNT = 16;
export const DASHBOARD_MINIMUM_ROW_COUNT = 32;

export const DASHBOARD_TYPE_OPTIONS: readonly SearchSelectOption[] = [
  { value: 'custom', label: 'Custom' },
  { value: 'workspace', label: 'Workspace insight' },
  { value: 'project', label: 'Project insight' },
  { value: 'context', label: 'Context insight' },
  { value: 'daily', label: 'Daily insight' },
];

export function isDashboardType(value: string): value is DashboardType {
  return (
    value === 'workspace' ||
    value === 'project' ||
    value === 'context' ||
    value === 'daily' ||
    value === 'custom'
  );
}

export function dashboardTargetId(type: DashboardType, workspaceId: string): string | undefined {
  if (type === 'workspace' || type === 'daily') {
    return workspaceId;
  }
  return undefined;
}

export function dashboardsAsOptions(dashboards: readonly Dashboard[]): SearchSelectOption[] {
  return dashboards.map((dashboard) => ({
    value: dashboard.id,
    label: dashboard.name,
    description:
      DASHBOARD_TYPE_OPTIONS.find((option) => option.value === dashboard.type)?.label ??
      dashboard.type,
    keywords: [dashboard.type],
  }));
}

export function dashboardGridRowCount(widgets: readonly DashboardWidgetPlacement[]): number {
  return widgets.reduce(
    (rowCount, widget) => Math.max(rowCount, widget.y + widget.height),
    DASHBOARD_MINIMUM_ROW_COUNT,
  );
}

export function savedQueriesAsOptions(queries: readonly SavedQuery[]): SearchSelectOption[] {
  return queries.map((query) => ({
    value: query.id,
    label: query.name,
    description: query.query,
    keywords: [query.query],
  }));
}

export function selectedSavedQueryText(
  queries: readonly SavedQuery[],
  selectedQueryId: string,
): string {
  return queries.find((query) => query.id === selectedQueryId)?.query ?? '';
}

export function queryPreviewSummary(result: ContextQueryResult | undefined): string {
  if (!result) {
    return '';
  }

  const contextCount = result.contexts.length;
  const contextLabel = contextCount === 1 ? 'context' : 'contexts';
  const duration = durationAsHM(result.totalDuration).trim() || '0m';
  return `${contextCount} ${contextLabel} · ${duration} · ${result.totalSessions} sessions`;
}

@Component({
  selector: 'ctx-editor',
  imports: [
    BrnAlertDialogImports,
    BrnDialogImports,
    HlmAlertDialogImports,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmSkeletonImports,
    HlmTextareaImports,
    DashboardCanvasComponent,
    WidgetPaletteComponent,
    WidgetPropertiesComponent,
    NgIcon,
    ContextListComponent,
    QueryErrorStateComponent,
    RouterLink,
    SearchDropdownSelectComponent,
    SearchSelectComponent,
    SidebarWorkspaceSelectComponent,
  ],
  providers: [
    provideIcons({
      lucideArrowLeft,
      lucideCheck,
      lucideEye,
      lucideGanttChart,
      lucidePencil,
      lucidePlus,
      lucideSettings2,
      lucideTrash2,
      lucideX,
    }),
  ],
  template: `
    <div class="fixed inset-0 z-50 flex h-dvh min-h-0 flex-col bg-background text-foreground">
      <header
        class="flex min-h-15 shrink-0 flex-wrap items-center gap-y-2 border-b bg-card text-card-foreground px-3 py-2 sm:flex-nowrap"
      >
        <div class="flex w-full min-w-0 items-center gap-2 sm:w-auto">
          <a
            routerLink="/"
            hlmBtn
            variant="ghost"
            size="icon-sm"
            class="text-muted-foreground"
            aria-label="Back to application"
            title="Back to application"
          >
            <ng-icon name="lucideArrowLeft"></ng-icon>
          </a>

          <div class="h-5 w-px bg-border"></div>

          <div class="flex min-w-0 items-center gap-2 pl-1">
            <ng-icon name="lucideGanttChart" class="shrink-0 text-primary"></ng-icon>
            <span class="hidden font-semibold tracking-tight text-primary sm:inline">Ctx</span>
            <span class="hidden text-muted-foreground sm:inline">/</span>
            <span class="truncate text-sm font-medium">Editor</span>
          </div>

          <div class="ml-1 hidden h-5 w-px bg-border sm:block"></div>

          <ctx-sidebar-workspace-select
            class="ml-auto w-36 min-w-0 sm:ml-1 md:w-48"
          ></ctx-sidebar-workspace-select>
        </div>

        <div class="ml-auto flex w-full min-w-0 items-center justify-end gap-2 sm:w-auto sm:pl-4">
          <ctx-search-dropdown-select
            class="min-w-0 flex-1 sm:w-36 sm:flex-initial md:w-56"
            panelWidth="max(100%, min(16rem, calc(100vw - 1.5rem)))"
            inputId="editor-dashboard"
            ariaLabel="Dashboard"
            placeholder="Select dashboard…"
            searchPlaceholder="Search dashboards…"
            [emptyText]="dashboardListEmptyText()"
            [disabled]="dashboardEditing() || dashboardsQuery.isLoading()"
            [options]="dashboardOptions()"
            [value]="activeDashboardId()"
            (selectionChange)="selectDashboard($event)"
          ></ctx-search-dropdown-select>

          <button
            hlmBtn
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Create dashboard"
            title="Create dashboard"
            [disabled]="!selectedWorkspaceId() || dashboardEditing()"
            (click)="openCreateDashboardDialog()"
          >
            <ng-icon name="lucidePlus"></ng-icon>
          </button>

          @if (dashboardEditing() || activeDashboard()) {
            @if (dashboardEditing()) {
              <div class="ui-action-bar shrink-0">
                <button
                  hlmBtn
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Edit dashboard properties"
                  title="Edit dashboard properties"
                  [disabled]="updateDashboardMutation.isPending()"
                  (click)="openDashboardPropertiesDialog()"
                >
                  <ng-icon name="lucideSettings2"></ng-icon>
                </button>
                <button
                  hlmBtn
                  type="button"
                  variant="destructive"
                  size="icon-sm"
                  aria-label="Delete dashboard"
                  title="Delete dashboard"
                  [disabled]="updateDashboardMutation.isPending()"
                  (click)="requestDashboardDelete()"
                >
                  <ng-icon name="lucideTrash2"></ng-icon>
                </button>
                <button
                  hlmBtn
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Cancel dashboard changes"
                  title="Cancel dashboard changes"
                  [disabled]="updateDashboardMutation.isPending()"
                  (click)="cancelDashboardEditing()"
                >
                  <ng-icon name="lucideX"></ng-icon>
                </button>
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  class="text-success"
                  aria-label="Save dashboard changes"
                  title="Save dashboard changes"
                  [disabled]="updateDashboardMutation.isPending()"
                  (click)="confirmDashboardEditing()"
                >
                  <ng-icon name="lucideCheck"></ng-icon>
                </button>
              </div>
            } @else {
              <button
                hlmBtn
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Enter dashboard edit mode"
                title="Edit dashboard"
                (click)="startDashboardEditing()"
              >
                <ng-icon name="lucidePencil"></ng-icon>
              </button>
            }
          }
        </div>
      </header>
      @if (updateDashboardMutation.isError()) {
        <p class="ui-notice ui-notice-destructive text-destructive m-3" role="alert">
          {{ updateErrorDescription() ?? 'Save failed' }}
        </p>
      }

      <div class="flex min-h-0 flex-1">
        <aside
          class="hidden w-60 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground md:flex"
          aria-label="Editor tools"
        >
          <section class="flex min-h-0 flex-1 flex-col border-b" aria-label="Query">
            <div class="flex items-center justify-between gap-2 border-b px-3 py-2">
              <div class="ui-section-label">Query</div>

              <hlm-dialog>
                <button
                  hlmBtn
                  hlmDialogTrigger
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  class="text-muted-foreground"
                  aria-label="Preview query"
                  title="Preview query"
                  [disabled]="!selectedWorkspaceId()"
                  (click)="loadQueryPreview()"
                >
                  <ng-icon name="lucideEye"></ng-icon>
                </button>

                <hlm-dialog-content
                  class="editor-preview-dialog flex h-[calc(100dvh-2rem)] max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:h-[min(44rem,calc(100dvh-4rem))]"
                  *brnDialogContent
                >
                  <div hlmDialogHeader class="shrink-0 border-b p-5 pr-12">
                    <h2 hlmDialogTitle>Query preview</h2>
                    <p hlmDialogDescription>
                      {{ previewSummary() || 'Contexts returned for the selected query.' }}
                    </p>
                  </div>
                  <div class="min-h-0 flex-1 overflow-y-auto p-5">
                    @if (previewShowError()) {
                      <ctx-query-error-state
                        [error]="queryPreview.error()"
                        [paused]="queryPreview.isPaused()"
                        resourceName="query preview"
                        [retrying]="queryPreview.isFetching()"
                        (retry)="loadQueryPreview()"
                      ></ctx-query-error-state>
                    } @else if (queryPreview.isLoading()) {
                      <div class="flex flex-col gap-2" role="status" aria-label="Loading contexts">
                        <span class="sr-only">Loading contexts</span>
                        @for (item of previewSkeletonItems; track item) {
                          <div class="rounded-lg border bg-card p-3">
                            <div class="mb-3 flex items-center gap-2">
                              <hlm-skeleton class="size-2 shrink-0"></hlm-skeleton>
                              <hlm-skeleton class="h-3.5 w-2/5"></hlm-skeleton>
                              <hlm-skeleton class="ml-auto h-3 w-12"></hlm-skeleton>
                            </div>
                            <hlm-skeleton class="mb-2 h-1.5 w-full"></hlm-skeleton>
                            <hlm-skeleton class="h-2.5 w-24"></hlm-skeleton>
                          </div>
                        }
                      </div>
                    } @else {
                      <ctx-context-list
                        [items]="previewContexts()"
                        emptyMessage="No contexts match this query."
                      ></ctx-context-list>
                    }
                  </div>
                </hlm-dialog-content>
              </hlm-dialog>
            </div>

            <div class="flex flex-1 items-start gap-3 overflow-y-auto bg-background/40 p-3">
              <div class="font-mono text-xs text-muted-foreground/50" aria-hidden="true">1</div>
              <div
                class="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-xs text-foreground"
              >
                @if (dashboardEditing()) {
                  <textarea
                    hlmTextarea
                    class="dashboard-field-control min-h-32 w-full resize-y font-mono text-xs"
                    aria-label="Dashboard query"
                    [value]="dashboardQueryText()"
                    (input)="updateDashboardQuery($event)"
                  ></textarea>
                } @else {
                  {{ queryText() }}
                }
              </div>
            </div>
          </section>

          <section class="flex min-h-0 flex-1 flex-col" aria-labelledby="saved-queries-title">
            <div class="border-b px-3 py-3">
              <div id="saved-queries-title" class="ui-section-label">Saved queries</div>
            </div>

            <ctx-search-select
              class="min-h-0"
              inputId="editor-saved-query"
              ariaLabel="Saved queries"
              searchPlaceholder="Search saved queries…"
              [emptyText]="savedQueryEmptyText()"
              [disabled]="savedQueriesQuery.isLoading()"
              [options]="savedQueryOptions()"
              [value]="selectedSavedQueryId()"
              [embedded]="true"
              (selectionChange)="selectSavedQuery($event)"
            ></ctx-search-select>
          </section>
        </aside>

        <main
          class="flex min-w-0 flex-1 flex-col items-center overflow-auto bg-muted/40 p-3 sm:p-6"
          [class.dashboard-grid-empty]="!dashboardEditing() && !dashboardWidgets().length"
        >
          @if (dashboardDefinitionError()) {
            <div class="ui-notice ui-notice-destructive mb-3" role="alert">
              {{ dashboardDefinitionError() }}
            </div>
          }
          @if (dashboardDraft() ?? activeDashboard(); as dashboard) {
            @if (
              dashboard.type === 'project' ||
              dashboard.type === 'context' ||
              dashboard.type === 'daily'
            ) {
              <section
                class="mb-3 flex w-full max-w-[1000px] flex-wrap items-end gap-3 rounded-xl border border-border/65 bg-card p-3 shadow-xs"
                aria-label="Dashboard preview scope"
              >
                <div class="min-w-0 flex-1">
                  <div class="ui-section-label">Preview scope</div>
                  @if (dashboard.type === 'project') {
                    <ctx-search-dropdown-select
                      class="mt-2 block max-w-sm"
                      inputId="dashboard-preview-project"
                      ariaLabel="Preview project"
                      placeholder="Choose a project to preview"
                      searchPlaceholder="Search projects…"
                      [options]="projectOptions()"
                      [value]="previewProjectId()"
                      (selectionChange)="previewProjectId.set($event)"
                    ></ctx-search-dropdown-select>
                  } @else if (dashboard.type === 'context') {
                    <ctx-search-dropdown-select
                      class="mt-2 block max-w-sm"
                      inputId="dashboard-preview-context"
                      ariaLabel="Preview context"
                      placeholder="Choose a context to preview"
                      searchPlaceholder="Search contexts…"
                      [options]="contextOptions()"
                      [value]="previewContextId()"
                      (selectionChange)="previewContextId.set($event)"
                    ></ctx-search-dropdown-select>
                  } @else {
                    <label
                      class="mt-2 flex max-w-sm flex-col gap-1 text-xs"
                      for="dashboard-preview-date"
                    >
                      Preview date
                      <input
                        hlmInput
                        id="dashboard-preview-date"
                        type="date"
                        [value]="previewDate() || timeZone.today()"
                        (change)="setPreviewDate($event)"
                      />
                    </label>
                    <p class="mt-1 text-meta text-muted-foreground">
                      Daily Insights always uses this date, regardless of widget periods.
                    </p>
                  }
                </div>
                @if (!previewScopeReady()) {
                  <p class="text-xs text-muted-foreground" role="status">
                    {{
                      dashboard.type === 'project'
                        ? 'Choose a project to preview.'
                        : 'Choose a context to preview.'
                    }}
                  </p>
                }
              </section>
            }
          }
          @if (
            !dashboardEditing() &&
            !dashboardWidgets().length &&
            !dashboardsQuery.isLoading() &&
            !dashboardDefinitionError()
          ) {
            <div
              class="my-auto flex flex-col items-center gap-3 rounded-xl border border-border/70 bg-card p-5 text-center text-card-foreground shadow-xs"
            >
              @if (activeDashboard()) {
                <p class="text-sm font-medium">This dashboard has no widgets yet.</p>
                <button hlmBtn type="button" (click)="startDashboardEditing()">
                  <ng-icon name="lucidePencil"></ng-icon> Edit dashboard
                </button>
              } @else if (selectedWorkspaceId()) {
                <p class="text-sm font-medium">No dashboards in this workspace</p>
                <button hlmBtn type="button" (click)="openCreateDashboardDialog()">
                  <ng-icon name="lucidePlus"></ng-icon> Create a dashboard
                </button>
              } @else {
                <p class="text-sm text-muted-foreground">Select a workspace to get started.</p>
              }
            </div>
          }
          <div
            class="w-full max-w-[1000px] shrink-0 overflow-auto"
            [class.dashboard-canvas-viewport]="dashboardEditing()"
          >
            <ctx-dashboard-canvas
              #dashboardCanvas
              [widgets]="dashboardWidgets()"
              [results]="metrics.results()"
              [error]="metrics.error()"
              [firstDayOfWeek]="metrics.firstDayOfWeek()"
              [editing]="dashboardEditing() && !updateDashboardMutation.isPending()"
              [selectedWidgetId]="selectedWidgetId()"
              (widgetSelected)="selectWidget($event)"
              (widgetAdded)="addWidget($event.type, $event.position)"
              (widgetMoved)="moveWidgetTo($event.id, $event.layout)"
              (widgetResized)="applyWidgetLayout($event.id, $event.layout)"
              (widgetKeydown)="handleWidgetKeydown($event.event, $event.widget)"
            ></ctx-dashboard-canvas>
          </div>
          @if (dashboardEditing()) {
            <p class="mt-2 w-full max-w-[1000px] text-meta text-muted-foreground lg:hidden">
              Scroll the dashboard grid horizontally to arrange widgets.
            </p>
          }
          @if (dashboardEditing()) {
            <section
              class="mt-3 w-full max-w-[1000px] shrink-0 overflow-hidden rounded-xl border border-border/70 bg-card text-card-foreground shadow-xs lg:hidden"
              aria-label="Widget tools"
            >
              <ctx-widget-palette
                [disabled]="updateDashboardMutation.isPending()"
                [draggable]="false"
                (widgetAdded)="addWidget($event)"
              ></ctx-widget-palette>
              @if (selectedWidget(); as widget) {
                <ctx-widget-properties
                  [widget]="widget"
                  [projects]="projectOptions()"
                  [contexts]="contextOptions()"
                  [tags]="tagOptions()"
                  [daily]="dashboardDraft()?.type === 'daily'"
                  [today]="timeZone.today()"
                  idSuffix="-mobile"
                  [disabled]="updateDashboardMutation.isPending()"
                  (widgetChange)="replaceWidget($event)"
                  (deleteRequested)="deleteWidget(widget.id)"
                ></ctx-widget-properties>
              }
            </section>
          }
        </main>

        @if (dashboardEditing()) {
          <aside
            class="hidden w-72 shrink-0 flex-col overflow-y-auto border-l bg-sidebar text-sidebar-foreground lg:flex"
            aria-label="Widget tools"
          >
            <ctx-widget-palette
              [overCanvas]="dashboardCanvas.palettePreviewVisible()"
              [disabled]="updateDashboardMutation.isPending()"
              (widgetAdded)="addWidget($event)"
              (dragStarted)="dashboardCanvas.startPaletteDrag($event)"
              (dragMoved)="dashboardCanvas.movePaletteDrag($event)"
              (dragEnded)="dashboardCanvas.finishPaletteDrag($event)"
            ></ctx-widget-palette>
            @if (selectedWidget(); as widget) {
              <ctx-widget-properties
                [widget]="widget"
                [projects]="projectOptions()"
                [contexts]="contextOptions()"
                [tags]="tagOptions()"
                [daily]="dashboardDraft()?.type === 'daily'"
                [today]="timeZone.today()"
                [disabled]="updateDashboardMutation.isPending()"
                (widgetChange)="replaceWidget($event)"
                (deleteRequested)="deleteWidget(widget.id)"
              ></ctx-widget-properties>
            } @else {
              <div
                class="flex flex-1 flex-col items-center gap-2 border-t border-border/70 px-6 py-8 text-center"
              >
                <ng-icon name="lucideSettings2" class="text-xl text-muted-foreground" />
                <p class="text-xs text-muted-foreground">Select a widget to edit its properties.</p>
              </div>
            }
          </aside>
        }
      </div>

      <hlm-alert-dialog
        [state]="pendingWidgetDelete() ? 'open' : 'closed'"
        (closed)="pendingWidgetDelete.set(null)"
      >
        <hlm-alert-dialog-content *brnAlertDialogContent>
          <hlm-alert-dialog-header>
            <h3 hlmAlertDialogTitle>Delete this widget?</h3>
            <p hlmAlertDialogDescription>
              The widget will be removed from this draft. Save the dashboard to keep the change.
            </p>
          </hlm-alert-dialog-header>
          <hlm-alert-dialog-footer>
            <button hlmBtn type="button" variant="outline" (click)="pendingWidgetDelete.set(null)">
              Cancel
            </button>
            <button hlmBtn type="button" variant="destructive" (click)="confirmWidgetDelete()">
              Delete widget
            </button>
          </hlm-alert-dialog-footer>
        </hlm-alert-dialog-content>
      </hlm-alert-dialog>

      <hlm-dialog
        [state]="dashboardDialogMode() ? 'open' : 'closed'"
        [disableClose]="dashboardMutationPending()"
        (closed)="closeDashboardDialog()"
      >
        <hlm-dialog-content *brnDialogContent class="ui-dialog-form">
          <div hlmDialogHeader>
            <h2 hlmDialogTitle>{{ dashboardDialogTitle() }}</h2>
            <p hlmDialogDescription>
              @if (dashboardDialogContentMode() === 'properties') {
                Change the dashboard name and where it is used. Confirm all editor changes with the
                checkmark in the toolbar.
              } @else {
                Choose where this dashboard is used. Custom dashboards are stored for this
                workspace.
              }
            </p>
          </div>

          <form
            id="dashboard-form"
            class="grid gap-4"
            (submit)="$event.preventDefault(); saveDashboard()"
          >
            <div class="ui-field">
              <label hlmLabel for="dashboard-name">Name</label>
              <input
                hlmInput
                class="dashboard-field-control h-9"
                id="dashboard-name"
                type="text"
                autocomplete="off"
                placeholder="Dashboard name"
                [value]="dashboardFormName()"
                [disabled]="dashboardMutationPending()"
                (input)="setDashboardFormName($event)"
              />
            </div>

            <div class="ui-field">
              <label hlmLabel for="dashboard-type">Type</label>
              <ctx-search-dropdown-select
                inputId="dashboard-type"
                ariaLabel="Dashboard type"
                panelWidth="100%"
                [searchable]="false"
                [disabled]="dashboardMutationPending()"
                [options]="dashboardTypeOptions"
                [value]="dashboardFormType()"
                (selectionChange)="setDashboardFormType($event)"
              ></ctx-search-dropdown-select>
            </div>

            <div class="ui-field">
              <label hlmLabel for="dashboard-period">Default metric period</label>
              <select
                id="dashboard-period"
                class="ui-select-trigger w-full"
                [disabled]="dashboardMutationPending()"
                (change)="setDashboardFormPeriod($event)"
              >
                @for (period of periods; track period.id) {
                  <option [value]="period.id" [selected]="dashboardFormPeriod() === period.id">
                    {{ period.label }}
                  </option>
                }
              </select>
            </div>

            <div class="rounded-lg border bg-muted/25 px-3 py-2.5 text-xs text-muted-foreground">
              {{ dashboardTypeDescription() }}
            </div>

            @if (dashboardDialogContentMode() === 'properties') {
              <div class="ui-field">
                <label hlmLabel for="dashboard-active" class="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="dashboard-active"
                    class="size-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50"
                    aria-describedby="dashboard-active-hint"
                    [checked]="dashboardFormActive()"
                    [disabled]="dashboardMutationPending()"
                    (change)="setDashboardFormActive($event)"
                  />
                  Active
                </label>
                <p id="dashboard-active-hint" class="text-xs text-muted-foreground">
                  @if (dashboardFormType() === 'custom') {
                    Show this dashboard in Lenses.
                  } @else {
                    Use this dashboard in Insights. Activating it replaces the active dashboard of
                    this type in this workspace.
                  }
                </p>
              </div>
            } @else {
              <p class="text-xs text-muted-foreground">
                New dashboards are active automatically.
                @if (dashboardFormType() !== 'custom') {
                  This replaces the active dashboard of this type in this workspace.
                }
              </p>
            }

            @if (dashboardMutationError()) {
              <p class="text-xs text-destructive" role="alert">
                {{ createErrorDescription() ?? 'Could not save the dashboard. Please try again.' }}
              </p>
            }
          </form>

          <div hlmDialogFooter>
            <button
              hlmBtn
              type="button"
              variant="ghost"
              [disabled]="dashboardMutationPending()"
              (click)="closeDashboardDialog()"
            >
              Cancel
            </button>
            <button
              hlmBtn
              type="submit"
              form="dashboard-form"
              [disabled]="!dashboardFormValid() || dashboardMutationPending()"
            >
              @if (dashboardMutationPending()) {
                Saving…
              } @else if (dashboardDialogContentMode() === 'properties') {
                Apply properties
              } @else {
                Create dashboard
              }
            </button>
          </div>
        </hlm-dialog-content>
      </hlm-dialog>

      <hlm-alert-dialog
        [state]="pendingDashboardDelete() ? 'open' : 'closed'"
        (closed)="pendingDashboardDelete.set(null)"
      >
        <hlm-alert-dialog-content *brnAlertDialogContent>
          <hlm-alert-dialog-header>
            <h3 hlmAlertDialogTitle>Delete this dashboard?</h3>
            <p hlmAlertDialogDescription>
              The dashboard definition and its saved layout will be permanently removed.
            </p>
          </hlm-alert-dialog-header>
          <hlm-alert-dialog-footer>
            <button
              hlmAlertDialogCancel
              [disabled]="deleteDashboardMutation.isPending()"
              (click)="pendingDashboardDelete.set(null)"
            >
              Cancel
            </button>
            <button
              hlmAlertDialogAction
              variant="destructive"
              [disabled]="deleteDashboardMutation.isPending()"
              (click)="confirmDeleteDashboard()"
            >
              {{ deleteDashboardMutation.isPending() ? 'Deleting…' : 'Delete' }}
            </button>
          </hlm-alert-dialog-footer>
        </hlm-alert-dialog-content>
      </hlm-alert-dialog>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .editor-preview-dialog {
      width: calc(100vw - 2rem);
      max-width: 72rem;
    }
  `,
})
export class EditorComponent {
  readonly previewSkeletonItems = [0, 1, 2];
  readonly selectedWidgetId = signal<string | null>(null);
  readonly dashboardWidgets = computed<readonly DashboardWidgetDefinition[]>(() => {
    const dashboard = this.dashboardDraft() ?? this.activeDashboard();
    if (!dashboard) return [];
    try {
      return normalizeDashboardDefinition(dashboard.definition).widgets;
    } catch {
      return [];
    }
  });
  private readonly projectQueries = inject(ProjectQueries);
  private readonly contextQueries = inject(ContextQueries);
  private readonly dashboardQueries = inject(DashboardQueries);
  private readonly dashboardMutations = inject(DashboardMutations);
  private readonly queryQueries = inject(QueryQueries);
  private readonly savedQueryQueries = inject(SavedQueryQueries);
  private readonly store = inject(Store);
  private readonly route = inject(ActivatedRoute);
  private openedDashboardId = '';
  readonly requestedDashboardId = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('dashboard') ?? '')),
    { initialValue: '' },
  );
  readonly requestedDashboardQuery = injectQuery(() =>
    this.dashboardQueries.get(this.requestedDashboardId()),
  );

  readonly dashboardTypeOptions = DASHBOARD_TYPE_OPTIONS;
  readonly activeDashboardId = signal('');
  readonly dashboardDraft = signal<Dashboard | null>(null);
  readonly dashboardDialogMode = signal<DashboardDialogMode | null>(null);
  readonly dashboardDialogContentMode = signal<DashboardDialogMode>('create');
  readonly dashboardFormName = signal('');
  readonly dashboardFormType = signal<DashboardType>('custom');
  readonly dashboardFormActive = signal(true);
  readonly pendingDashboardDelete = signal<Dashboard | null>(null);
  readonly pendingWidgetDelete = signal<string | null>(null);
  readonly selectedSavedQueryId = signal('');
  readonly selectedWorkspaceId = this.store.selectSignal(WorkspaceState.selectedWorkspaceId);
  readonly previewProjectId = signal('');
  readonly previewContextId = signal('');
  readonly previewDate = signal('');
  readonly timeZone = inject(TimeZoneService);

  readonly projectsQuery = injectQuery(() =>
    this.projectQueries.all(this.selectedWorkspaceId() ?? ''),
  );
  readonly contextsQuery = injectQuery(() =>
    this.contextQueries.list(this.selectedWorkspaceId(), true),
  );
  readonly savedQueriesQuery = injectQuery(() =>
    this.savedQueryQueries.list(this.selectedWorkspaceId()),
  );
  readonly dashboardsQuery = injectQuery(() =>
    this.dashboardQueries.list(this.selectedWorkspaceId()),
  );
  readonly createDashboardMutation = injectMutation(() => this.dashboardMutations.create());
  readonly updateDashboardMutation = injectMutation(() => this.dashboardMutations.update());
  readonly deleteDashboardMutation = injectMutation(() => this.dashboardMutations.delete());

  readonly dashboards = computed(() => this.dashboardsQuery.data() ?? []);
  readonly activeDashboard = computed(
    () => this.dashboards().find((dashboard) => dashboard.id === this.activeDashboardId()) ?? null,
  );
  readonly previewScope = computed<DashboardScope>(() => {
    const type = (this.dashboardDraft() ?? this.activeDashboard())?.type;
    if (type === 'project' && this.previewProjectId())
      return { projectId: this.previewProjectId() };
    if (type === 'context' && this.previewContextId())
      return { contextId: this.previewContextId() };
    if (type === 'daily') return { date: this.previewDate() || this.timeZone.today() };
    return {};
  });
  readonly previewScopeReady = computed(() => {
    const type = (this.dashboardDraft() ?? this.activeDashboard())?.type;
    return type !== 'project' || !!this.previewProjectId()
      ? type !== 'context' || !!this.previewContextId()
      : false;
  });
  readonly metrics = injectDashboardMetrics(
    () => this.dashboardDraft() ?? this.activeDashboard(),
    () => this.previewScope(),
    () => this.previewScopeReady(),
  );
  readonly periods = PERIODS;
  readonly dashboardFormPeriod = signal<DashboardPeriod>('this_week');
  readonly tagOptions = computed(() =>
    [
      ...new Set(
        (this.contextsQuery.data() ?? []).flatMap((context) =>
          (context.tags ?? []).map((tag) => tag.name),
        ),
      ),
    ].sort(),
  );
  readonly dashboardOptions = computed<SearchSelectOption[]>(() =>
    dashboardsAsOptions(this.dashboards()),
  );
  readonly dashboardEditing = computed(() => this.dashboardDraft() !== null);
  readonly dashboardDefinitionError = computed(() => {
    const dashboard = this.activeDashboard();
    if (!dashboard) return '';
    try {
      normalizeDashboardDefinition(dashboard.definition);
      return '';
    } catch (error) {
      return error instanceof Error ? error.message : 'Dashboard definition is invalid.';
    }
  });
  readonly selectedWidget = computed(
    () => this.dashboardWidgets().find((widget) => widget.id === this.selectedWidgetId()) ?? null,
  );
  readonly dashboardQueryText = computed(() => {
    const dashboard = this.dashboardDraft();
    if (!dashboard) return this.queryText();
    try {
      return normalizeDashboardDefinition(dashboard.definition).query;
    } catch {
      return '';
    }
  });

  private readonly resetEditorOnWorkspaceChange = effect(() => {
    this.selectedWorkspaceId();
    this.previewProjectId.set('');
    this.previewContextId.set('');
    this.previewDate.set('');
    this.activeDashboardId.set('');
    this.dashboardDraft.set(null);
    this.selectedSavedQueryId.set('');
    this.dashboardDialogMode.set(null);
    this.pendingDashboardDelete.set(null);
    this.pendingWidgetDelete.set(null);
  });

  private readonly closeCreatedDashboardDialog = afterRenderEffect(() => {
    if (this.dashboardDialogMode() === 'create' && this.dashboardEditing()) {
      this.closeDashboardDialog();
    }
  });

  private readonly openRequestedDashboard = effect(() => {
    const dashboard = this.requestedDashboardQuery.data();
    if (
      !dashboard ||
      dashboard.id !== this.requestedDashboardId() ||
      this.openedDashboardId === dashboard.id
    )
      return;
    this.openedDashboardId = dashboard.id;
    if (dashboard.workspaceId !== untracked(this.selectedWorkspaceId)) {
      this.store.dispatch(new SelectWorkspace(dashboard.workspaceId));
    }
    this.activeDashboardId.set(dashboard.id);
  });

  private readonly selectAvailableDashboard = effect(() => {
    if (this.dashboardEditing()) return;
    const dashboards = this.dashboards();
    const activeDashboardId = this.activeDashboardId();
    if (!dashboards.some((dashboard) => dashboard.id === activeDashboardId)) {
      const requested = dashboards.find(
        (dashboard) => dashboard.id === this.requestedDashboardId(),
      );
      this.activeDashboardId.set(requested?.id ?? dashboards[0]?.id ?? '');
    }
  });

  readonly projectOptions = computed<SearchSelectOption[]>(() =>
    (this.projectsQuery.data() ?? []).map((project) => ({
      value: project.id,
      label: project.name,
      color: colorHash(`project:${project.id}`),
      description: 'Project',
    })),
  );
  readonly contextOptions = computed<SearchSelectOption[]>(() =>
    (this.contextsQuery.data() ?? []).map((context) => ({
      value: context.id,
      label: context.name,
      color: colorHash(context.id),
      badge: context.project?.name,
      keywords: context.project?.name ? [context.project.name] : [],
    })),
  );
  readonly savedQueryOptions = computed<SearchSelectOption[]>(() =>
    savedQueriesAsOptions(this.savedQueriesQuery.data() ?? []),
  );
  readonly queryText = computed(() =>
    selectedSavedQueryText(this.savedQueriesQuery.data() ?? [], this.selectedSavedQueryId()),
  );
  readonly queryPreview = injectQuery(() =>
    this.queryQueries.result(
      this.selectedWorkspaceId() ?? '',
      this.queryText(),
      this.timeZone.effectiveTimeZone(),
      false,
    ),
  );
  readonly previewSummary = computed(() => queryPreviewSummary(this.queryPreview.data()));
  readonly previewContexts = computed(() =>
    contextQueryResultAsListItems(this.queryPreview.data()),
  );
  readonly previewShowError = computed(
    () =>
      this.queryPreview.data() === undefined &&
      (this.queryPreview.isError() || this.queryPreview.isPaused()),
  );
  readonly savedQueryEmptyText = computed(() => {
    if (this.savedQueriesQuery.isLoading()) {
      return 'Loading saved queries…';
    }
    if (this.savedQueriesQuery.isError()) {
      return 'Unable to load saved queries';
    }
    return 'No saved queries';
  });
  readonly dashboardListEmptyText = computed(() => {
    if (this.dashboardsQuery.isLoading()) {
      return 'Loading dashboards…';
    }
    if (this.dashboardsQuery.isError()) {
      return 'Unable to load dashboards';
    }
    return 'No dashboards';
  });
  readonly dashboardTypeDescription = computed(() => {
    switch (this.dashboardFormType()) {
      case 'workspace':
        return 'This dashboard is used for the selected workspace insight.';
      case 'daily':
        return 'This dashboard appears in Daily Summary. Its query will automatically be limited to the selected day in this workspace.';
      case 'project':
        return 'This dashboard is shared by all projects in this workspace. Its query will automatically be limited to the project being viewed.';
      case 'context':
        return 'This dashboard is shared by all contexts in this workspace. Its query will automatically be limited to the context being viewed.';
      case 'custom':
        return 'Active custom dashboards appear in Lenses in the sidebar.';
      default:
        return '';
    }
  });
  readonly dashboardDialogTitle = computed(() =>
    this.dashboardDialogContentMode() === 'properties'
      ? 'Dashboard properties'
      : 'Create dashboard',
  );
  readonly dashboardMutationPending = computed(() => this.createDashboardMutation.isPending());
  readonly updateErrorDescription = computed(() =>
    apiErrorDescription(this.updateDashboardMutation.error(), 'INVALID_DASHBOARD'),
  );
  readonly createErrorDescription = computed(() =>
    apiErrorDescription(this.createDashboardMutation.error(), 'INVALID_DASHBOARD'),
  );
  readonly dashboardMutationError = computed(() => this.createDashboardMutation.isError());
  readonly dashboardFormValid = computed(() => {
    const workspaceId = this.selectedWorkspaceId();
    const name = this.dashboardFormName().trim();
    return Boolean(workspaceId && name);
  });

  openCreateDashboardDialog(): void {
    if (!this.selectedWorkspaceId() || this.dashboardEditing()) {
      return;
    }
    this.resetDashboardMutations();
    this.dashboardFormName.set('');
    this.dashboardFormType.set('custom');
    this.dashboardFormPeriod.set('this_week');
    this.dashboardFormActive.set(true);
    this.dashboardDialogContentMode.set('create');
    this.dashboardDialogMode.set('create');
  }

  selectDashboard(dashboardId: string): void {
    if (
      this.dashboardEditing() ||
      !this.dashboards().some((dashboard) => dashboard.id === dashboardId)
    ) {
      return;
    }
    this.previewProjectId.set('');
    this.previewContextId.set('');
    this.previewDate.set('');
    this.activeDashboardId.set(dashboardId);
  }

  setPreviewDate(event: Event): void {
    this.previewDate.set((event.target as HTMLInputElement).value);
  }

  startDashboardEditing(): void {
    const dashboard = this.activeDashboard();
    if (!dashboard) {
      return;
    }
    this.resetDashboardMutations();
    try {
      normalizeDashboardDefinition(dashboard.definition);
    } catch {
      return;
    }
    this.dashboardDraft.set({
      ...dashboard,
      definition: normalizeDashboardDefinition(dashboard.definition),
    });
    this.selectedWidgetId.set(null);
  }

  openDashboardPropertiesDialog(): void {
    const dashboard = this.dashboardDraft();
    if (!dashboard || this.updateDashboardMutation.isPending()) {
      return;
    }
    this.updateDashboardMutation.reset();
    this.dashboardFormName.set(dashboard.name);
    this.dashboardFormType.set(dashboard.type);
    this.dashboardFormActive.set(dashboard.active);
    this.dashboardFormPeriod.set(
      normalizeDashboardDefinition(dashboard.definition).period ?? 'this_week',
    );
    this.dashboardDialogContentMode.set('properties');
    this.dashboardDialogMode.set('properties');
  }

  cancelDashboardEditing(): void {
    if (this.updateDashboardMutation.isPending()) {
      return;
    }
    this.dashboardDialogMode.set(null);
    this.dashboardDraft.set(null);
    this.selectedWidgetId.set(null);
    this.pendingWidgetDelete.set(null);
    this.updateDashboardMutation.reset();
  }

  confirmDashboardEditing(): void {
    const dashboard = this.dashboardDraft();
    if (!dashboard || this.updateDashboardMutation.isPending()) {
      return;
    }
    this.updateDashboardMutation.mutate(dashboard, {
      onSuccess: (savedDashboard) => {
        this.activeDashboardId.set(savedDashboard.id);
        this.dashboardDialogMode.set(null);
        this.dashboardDraft.set(null);
      },
    });
  }

  requestDashboardDelete(): void {
    const dashboard = this.activeDashboard();
    if (dashboard && this.dashboardEditing()) {
      this.pendingDashboardDelete.set(dashboard);
    }
  }

  closeDashboardDialog(): void {
    if (this.dashboardMutationPending()) {
      return;
    }
    this.dashboardDialogMode.set(null);
  }

  setDashboardFormName(event: Event): void {
    this.dashboardFormName.set((event.target as HTMLInputElement).value);
  }

  setDashboardFormActive(event: Event): void {
    this.dashboardFormActive.set((event.target as HTMLInputElement).checked);
  }

  setDashboardFormType(value: string): void {
    if (!isDashboardType(value)) {
      return;
    }
    if (this.dashboardFormType() === value) {
      return;
    }
    this.dashboardFormType.set(value);
  }

  saveDashboard(): void {
    const workspaceId = this.selectedWorkspaceId();
    const mode = this.dashboardDialogMode();
    if (!workspaceId || !this.dashboardFormValid() || this.dashboardMutationPending()) {
      return;
    }

    if (!mode) {
      return;
    }
    const type = this.dashboardFormType();
    const targetId = dashboardTargetId(type, workspaceId);
    const name = this.dashboardFormName().trim();

    if (mode === 'properties') {
      const dashboard = this.dashboardDraft();
      if (!dashboard) {
        return;
      }
      this.dashboardDraft.set({
        ...dashboard,
        type,
        targetId,
        name,
        active: this.dashboardFormActive(),
        definition: { ...dashboard.definition, period: this.dashboardFormPeriod() },
      });
      this.dashboardDialogMode.set(null);
      return;
    }

    const input: CreateDashboardInput = {
      workspaceId,
      type,
      targetId,
      name,
      definition: { version: 1, query: '', period: this.dashboardFormPeriod(), widgets: [] },
    };

    this.createDashboardMutation.mutate(input, {
      onSuccess: (dashboard) => {
        if (this.selectedWorkspaceId() !== workspaceId || this.dashboardDialogMode() !== 'create')
          return;
        this.activeDashboardId.set(dashboard.id);
        this.dashboardDraft.set(dashboard);
        this.selectedWidgetId.set(null);
      },
    });
  }

  confirmDeleteDashboard(): void {
    const dashboard = this.pendingDashboardDelete();
    if (!dashboard || this.deleteDashboardMutation.isPending()) {
      return;
    }
    this.deleteDashboardMutation.mutate(dashboard, {
      onSuccess: () => {
        if (this.activeDashboardId() === dashboard.id) {
          this.activeDashboardId.set('');
        }
        this.dashboardDraft.set(null);
        this.pendingDashboardDelete.set(null);
      },
    });
  }

  selectSavedQuery(queryId: string): void {
    this.selectedSavedQueryId.set(queryId);
  }

  loadQueryPreview(): void {
    if (this.selectedWorkspaceId()) {
      void this.queryPreview.refetch();
    }
  }

  private resetDashboardMutations(): void {
    this.createDashboardMutation.reset();
    this.updateDashboardMutation.reset();
  }

  addWidget(type: DashboardWidgetType = 'text', position?: GridPoint): void {
    const dashboard = this.dashboardDraft();
    if (!dashboard || this.updateDashboardMutation.isPending()) return;
    const definition = normalizeDashboardDefinition(dashboard.definition);
    const next = addDashboardWidget(definition, crypto.randomUUID(), type, position);
    if (next === definition) return;
    const widget = next.widgets.at(-1);
    if (widget) {
      this.dashboardDraft.set({ ...dashboard, definition: next });
      this.selectedWidgetId.set(widget.id);
    }
  }

  selectWidget(widgetId: string | null): void {
    this.selectedWidgetId.set(widgetId);
  }

  updateDashboardQuery(event: Event): void {
    const dashboard = this.dashboardDraft();
    if (!dashboard) return;
    const definition = normalizeDashboardDefinition(dashboard.definition);
    this.dashboardDraft.set({
      ...dashboard,
      definition: { ...definition, query: (event.target as HTMLTextAreaElement).value },
    });
  }

  moveWidgetTo(widgetId: string, target: GridPoint): void {
    const dashboard = this.dashboardDraft();
    if (!dashboard || this.updateDashboardMutation.isPending()) return;
    const definition = normalizeDashboardDefinition(dashboard.definition);
    this.dashboardDraft.set({
      ...dashboard,
      definition: moveTextWidget(definition, widgetId, target.x, target.y),
    });
  }

  applyWidgetLayout(widgetId: string, layout: DashboardWidgetLayout): void {
    const dashboard = this.dashboardDraft();
    if (!dashboard || this.updateDashboardMutation.isPending()) return;
    const definition = normalizeDashboardDefinition(dashboard.definition);
    this.dashboardDraft.set({
      ...dashboard,
      definition: updateTextWidgetLayout(definition, widgetId, layout),
    });
  }

  deleteWidget(widgetId: string): void {
    if (this.dashboardEditing() && !this.updateDashboardMutation.isPending())
      this.pendingWidgetDelete.set(widgetId);
  }

  confirmWidgetDelete(): void {
    const widgetId = this.pendingWidgetDelete();
    if (!widgetId || this.updateDashboardMutation.isPending()) return;
    const dashboard = this.dashboardDraft();
    if (!dashboard) return;
    this.dashboardDraft.set({
      ...dashboard,
      definition: deleteTextWidget(normalizeDashboardDefinition(dashboard.definition), widgetId),
    });
    this.selectedWidgetId.set(null);
    this.pendingWidgetDelete.set(null);
  }

  handleWidgetKeydown(event: KeyboardEvent, widget: DashboardWidgetDefinition): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.selectedWidgetId.set(null);
      return;
    }
    if (
      !this.dashboardEditing() ||
      this.updateDashboardMutation.isPending() ||
      !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)
    )
      return;
    event.preventDefault();
    const selected = this.selectedWidgetId() === widget.id;
    if (!selected) {
      this.selectedWidgetId.set(widget.id);
      return;
    }
    const dashboard = this.dashboardDraft();
    if (!dashboard) return;
    const definition = normalizeDashboardDefinition(dashboard.definition);
    const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    const dy = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    const next = event.shiftKey
      ? resizeTextWidget(definition, widget.id, widget.layout.width + dx, widget.layout.height + dy)
      : moveTextWidget(definition, widget.id, widget.layout.x + dx, widget.layout.y + dy);
    this.dashboardDraft.set({ ...dashboard, definition: next });
  }

  replaceWidget(widget: DashboardWidgetDefinition): void {
    const dashboard = this.dashboardDraft();
    if (!dashboard || this.updateDashboardMutation.isPending()) return;
    this.dashboardDraft.set({
      ...dashboard,
      definition: replaceDashboardWidget(
        normalizeDashboardDefinition(dashboard.definition),
        widget,
      ),
    });
  }

  setDashboardFormPeriod(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    const period = PERIODS.find((period) => period.id === value);
    if (period) this.dashboardFormPeriod.set(period.id);
  }
}
