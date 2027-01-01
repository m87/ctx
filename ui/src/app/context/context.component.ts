import { EditRequest } from '../shared/detail-edit-dialog.component';
import { Component, computed, inject, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArchive,
  lucideArchiveRestore,
  lucideChevronRight,
  lucideFolder,
  lucidePause,
  lucidePencil,
  lucidePlay,
  lucideTrash2,
} from '@ng-icons/lucide';
import { BrnTabs, BrnTabsContent, BrnTabsList, BrnTabsTrigger } from '@spartan-ng/brain/tabs';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { map } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { ContextQueries } from '../../api/context/context.queries';
import { injectMutation, injectQuery } from '@tanstack/angular-query-experimental';
import { ContextMutations } from '../../api/context/context.mutations';
import { colorHash, durationAsDecimalHours, durationAsH, durationAsM } from '../utils';
import { Store } from '@ngxs/store';
import { SelectProject, WorkspaceState } from '../sidebar/workspace.state';
import { ConfirmActionComponent } from '../shared/confirm-action.component';
import { NameComponent, NameSaveValue } from '../shared/name.component';
import { QueryErrorStateComponent } from '../shared/query-error-state.component';
import { ContextIntervalListComponent } from './context-interval-list.component';
import { TimeZoneService } from '../shared/time-zone.service';
import { ProjectQueries } from '../../api/project/project.queries';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { DashboardSlotComponent } from '../dashboard/dashboard-slot.component';
import { ProjectAssignmentDialogComponent } from '../shared/project-assignment-dialog.component';
import { SearchSelectOption } from '../shared/search-select.component';

const WORKSPACE_ROOT_VALUE = '__workspace_root__';

@Component({
  imports: [
    BrnTabs,
    BrnTabsList,
    BrnTabsTrigger,
    BrnTabsContent,
    HlmBadge,
    ConfirmActionComponent,
    NameComponent,
    ContextIntervalListComponent,
    NgIcon,
    HlmButtonImports,
    HlmCardImports,
    QueryErrorStateComponent,
    RouterLink,
    DashboardSlotComponent,
    HlmSkeletonImports,
    ProjectAssignmentDialogComponent,
  ],
  providers: [
    provideIcons({
      lucideArchive,
      lucideArchiveRestore,
      lucideChevronRight,
      lucideFolder,
      lucidePause,
      lucidePencil,
      lucidePlay,
      lucideTrash2,
    }),
  ],
  selector: 'ctx-context',
  template: `
    <ctx-confirm-action />
    <div class="ui-pane @container gap-4 overflow-y-auto p-4 md:gap-5 md:p-6">
      @if (showContextError()) {
        <ctx-query-error-state
          class="flex-1 min-h-0"
          [error]="contextQuery.error()"
          [paused]="contextQuery.isPaused()"
          resourceName="context"
          [retrying]="contextQuery.isFetching()"
          (retry)="retryContext()"
        ></ctx-query-error-state>
      } @else if (contextQuery.isLoading()) {
        <div class="w-full flex-1 min-h-0" role="status" aria-label="Loading context">
          <span class="sr-only">Loading context</span>
          <div class="flex flex-col md:flex-row justify-between gap-4 mb-5">
            <div class="flex-1">
              <hlm-skeleton class="h-2.5 w-16 mb-2"></hlm-skeleton>
              <hlm-skeleton class="h-7 w-52 mb-2"></hlm-skeleton>
              <hlm-skeleton class="h-3 w-80 max-w-full"></hlm-skeleton>
            </div>
            <div class="flex flex-wrap gap-2 md:pt-5">
              @for (item of actionSkeletonItems; track item) {
                <hlm-skeleton class="h-9 w-20"></hlm-skeleton>
              }
            </div>
          </div>
          <hlm-skeleton class="h-14 w-full mb-5"></hlm-skeleton>
          <div class="grid grid-cols-2 @2xl:grid-cols-4 gap-3 mb-5">
            @for (item of statsSkeletonItems; track item) {
              <div
                class="rounded-xl border border-border/70 bg-card p-3 text-card-foreground shadow-xs"
              >
                <hlm-skeleton class="h-2.5 w-20 mb-2"></hlm-skeleton>
                <hlm-skeleton class="h-5 w-14"></hlm-skeleton>
              </div>
            }
          </div>
          <hlm-skeleton class="h-2.5 w-16 mb-4"></hlm-skeleton>
          <hlm-skeleton class="h-24 w-full mb-3"></hlm-skeleton>
          <hlm-skeleton class="h-16 w-full"></hlm-skeleton>
        </div>
      } @else if (context(); as currentContext) {
        <div
          class="ui-page-header shrink-0 px-0 sm:items-start @max-2xl:flex-col @max-2xl:items-start"
        >
          <ctx-name
            class="w-full min-w-0 @2xl:flex-1"
            label="Context"
            accentColor="var(--primary)"
            [name]="currentContext.name"
            [description]="currentContext.description ?? ''"
            [tags]="currentContext.tags ?? []"
            [linkValues]="contextLinkValues()"
            [showTags]="true"
            [readonly]="currentContext.archived ?? false"
            namePlaceholder="Context name"
            descriptionPlaceholder="What this context is for"
            [savePending]="updateContextMutation.isPending()"
            (save)="saveContextName($event)"
          ></ctx-name>

          <div class="flex flex-wrap items-center gap-2 @2xl:pt-5">
            @if (currentContext.archived) {
              <span hlmBadge variant="outline" class="text-muted-foreground"> Archived </span>
            }
            @if (currentContext.archived) {
              <button
                hlmBtn
                variant="outline"
                size="sm"
                class="bg-info/15 text-info"
                [disabled]="restoreContextMutation.isPending()"
                (click)="restoreContext()"
              >
                <ng-icon name="lucideArchiveRestore"></ng-icon>
                <span>Restore</span>
              </button>
            } @else {
              <button
                hlmBtn
                variant="outline"
                size="sm"
                [disabled]="archiveContextMutation.isPending()"
                (click)="archiveContext()"
              >
                <ng-icon name="lucideArchive"></ng-icon>
                <span>Archive</span>
              </button>
            }
            <button
              hlmBtn
              variant="destructive"
              size="icon-sm"
              aria-label="Delete context"
              title="Delete context"
              [disabled]="deleteContextMutation.isPending()"
              (click)="deleteContext()"
            >
              <ng-icon name="lucideTrash2"></ng-icon>
            </button>
            @if (isActiveContext()) {
              <button
                hlmBtn
                variant="outline"
                size="sm"
                class="bg-warning/15 text-warning"
                [disabled]="contextOperationPending()"
                [attr.aria-busy]="contextOperationPending()"
                (click)="pauseContext()"
              >
                @if (freeContextMutation.isPending()) {
                  <span
                    class="size-3.5 shrink-0 rounded-full border-2 border-current border-t-transparent animate-spin"
                    aria-hidden="true"
                  ></span>
                  <span class="font-semibold">Pausing...</span>
                } @else {
                  <ng-icon name="lucidePause"></ng-icon>
                  <span class="font-semibold">Pause</span>
                }
              </button>
            } @else {
              <button
                hlmBtn
                size="sm"
                [disabled]="currentContext.archived || contextOperationPending()"
                [attr.aria-busy]="contextOperationPending()"
                (click)="startContext()"
              >
                @if (switchContextMutation.isPending()) {
                  <span
                    class="size-3.5 shrink-0 rounded-full border-2 border-current border-t-transparent animate-spin"
                    aria-hidden="true"
                  ></span>
                  <span class="font-semibold">Starting...</span>
                } @else {
                  <ng-icon name="lucidePlay"></ng-icon>
                  <span class="font-semibold">Start</span>
                }
              </button>
            }
          </div>
        </div>

        <div brnTabs="overview" #tabs="brnTabs" class="flex w-full flex-col gap-4">
          <div class="ui-tablist" brnTabsList aria-label="Context view">
            <button brnTabsTrigger="overview" class="ui-tab">Overview</button>
            <button brnTabsTrigger="insights" class="ui-tab">Insights</button>
          </div>
          <div
            brnTabsContent="overview"
            class="flex w-full flex-col gap-4 rounded-lg focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            @if (tabs.activeTab() === 'overview') {
              @if (currentContext.project; as project) {
                <div class="tracking-list">
                  <div class="tracking-row tracking-detail">
                    <a
                      class="tracking-link"
                      [routerLink]="['/project', project.id]"
                      [attr.aria-label]="project.name"
                      (click)="selectProject(project.id)"
                    ></a>
                    <span class="tracking-symbol"><ng-icon name="lucideFolder" /></span>
                    <ctx-name
                      class="min-w-0 flex-1"
                      label="Project"
                      [name]="project.name"
                      [showDescription]="false"
                      [readonly]="true"
                      [compact]="true"
                    ></ctx-name>
                    <button
                      type="button"
                      hlmBtn
                      variant="outline"
                      size="icon-sm"
                      class="relative"
                      aria-label="Change project"
                      title="Change project"
                      aria-haspopup="dialog"
                      (click)="assignment.open()"
                    >
                      <ng-icon name="lucidePencil"></ng-icon>
                    </button>
                    <ng-icon
                      name="lucideChevronRight"
                      class="text-sm shrink-0 text-muted-foreground/70"
                    ></ng-icon>
                  </div>
                </div>
              } @else {
                <button
                  type="button"
                  class="ui-add-slot w-fit px-3"
                  aria-haspopup="dialog"
                  (click)="assignment.open()"
                >
                  <ng-icon name="lucideFolder"></ng-icon>
                  <span>Assign to project</span>
                </button>
              }

              @if (showContextStatsError()) {
                <ctx-query-error-state
                  class="w-full min-h-40"
                  [error]="contextStatsQuery.error()"
                  [paused]="contextStatsQuery.isPaused()"
                  resourceName="context statistics"
                  [retrying]="contextStatsQuery.isFetching()"
                  (retry)="retryContextStats()"
                ></ctx-query-error-state>
              } @else if (contextStatsQuery.isLoading()) {
                <div class="grid grid-cols-2 @2xl:grid-cols-4 gap-3 w-full" role="status">
                  <span class="sr-only">Loading context statistics</span>
                  @for (item of statsSkeletonItems; track item) {
                    <div
                      class="rounded-xl border border-border/70 bg-card p-3 text-card-foreground shadow-xs"
                    >
                      <hlm-skeleton class="h-2.5 w-20 mb-2"></hlm-skeleton>
                      <hlm-skeleton class="h-5 w-14"></hlm-skeleton>
                    </div>
                  }
                </div>
              } @else {
                <div class="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
                  <div hlmCard class="min-w-0 gap-1 border-border/70 p-3 shadow-xs">
                    <h3 class="ui-section-label" hlmCardTitle>Total time</h3>
                    <div class="text-lg font-semibold tracking-tight tabular-nums">
                      {{ parseDuration(contextStats()?.totalDuration) }}
                    </div>
                    <div class="text-meta tabular-nums text-muted-foreground">
                      {{ totalTimeDecimal() }}
                    </div>
                  </div>
                  <div hlmCard class="min-w-0 gap-1 border-border/70 p-3 shadow-xs">
                    <h3 class="ui-section-label" hlmCardTitle>Today</h3>
                    <div class="text-lg font-semibold tracking-tight tabular-nums">
                      {{ parseDuration(contextStats()?.duration) }}
                    </div>
                    <div class="text-meta tabular-nums text-muted-foreground">
                      {{ todayDecimal() }}
                    </div>
                  </div>
                  <div hlmCard class="min-w-0 gap-1 border-border/70 p-3 shadow-xs">
                    <h3 class="ui-section-label" hlmCardTitle>Sessions</h3>
                    <div class="text-lg font-semibold tracking-tight tabular-nums">
                      {{ contextStats()?.totalSessions }}
                    </div>
                  </div>
                  <div hlmCard class="min-w-0 gap-1 border-border/70 p-3 shadow-xs">
                    <h3 class="ui-section-label" hlmCardTitle>Today's sessions</h3>
                    <div class="text-lg font-semibold tracking-tight tabular-nums">
                      {{ contextStats()?.sessions }}
                    </div>
                  </div>
                </div>
              }
              <ctx-context-interval-list
                [contextId]="contextId()"
                [activeWorkspaceId]="activeWorkspaceId()"
                [contexts]="contexts()"
                [readonly]="currentContext.archived ?? false"
              ></ctx-context-interval-list>
            }
          </div>
          <div
            brnTabsContent="insights"
            class="w-full rounded-lg focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            @if (tabs.activeTab() === 'insights') {
              <ctx-dashboard-slot
                [workspaceId]="currentContext.workspaceId"
                type="context"
                [scope]="{ contextId: currentContext.id }"
              />
            }
          </div>
        </div>

        <ctx-project-assignment-dialog
          #assignment
          title="Assign to project"
          [subject]="currentContext.name"
          inputId="context-project-search"
          [options]="projectSelectOptions()"
          [current]="currentContext.project?.id ?? workspaceRootValue"
          (save)="assignContextToProject($event)"
        />
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
      max-width: 1000px;
      height: 100%;
      min-height: 0;
    }
  `,
})
export class ContextComponent {
  readonly actionSkeletonItems = [0, 1, 2];
  readonly statsSkeletonItems = [0, 1, 2, 3];
  private readonly confirm = viewChild.required(ConfirmActionComponent);
  private contextQueries = inject(ContextQueries);
  private contextMutations = inject(ContextMutations);
  private router = inject(Router);
  private store = inject(Store);
  private route = inject(ActivatedRoute);
  private timeZone = inject(TimeZoneService);
  private projectQueries = inject(ProjectQueries);
  readonly activeWorkspaceId = this.store.selectSignal(WorkspaceState.selectedWorkspaceId);
  readonly today = computed(() => this.timeZone.today());
  readonly contextId = toSignal(this.route.paramMap.pipe(map((pm) => pm.get('id') ?? '')), {
    initialValue: '',
  });

  switchContextMutation = injectMutation(() => this.contextMutations.switch());
  freeContextMutation = injectMutation(() => this.contextMutations.free());
  updateContextMutation = injectMutation(() => this.contextMutations.update());
  deleteContextMutation = injectMutation(() => this.contextMutations.delete());
  archiveContextMutation = injectMutation(() => this.contextMutations.archive());
  restoreContextMutation = injectMutation(() => this.contextMutations.restore());
  contextQuery = injectQuery(() => this.contextQueries.get(this.contextId()));
  contextIntervalsQuery = injectQuery(() => this.contextQueries.intervals(this.contextId()));
  activeContextQuery = injectQuery(() => this.contextQueries.active());
  contextsQuery = injectQuery(() => this.contextQueries.list(this.activeWorkspaceId()));
  context = computed(() => this.contextQuery.data() ?? null);
  readonly contextWorkspaceId = computed(
    () => this.context()?.workspaceId ?? this.activeWorkspaceId() ?? '',
  );
  projectsQuery = injectQuery(() => this.projectQueries.all(this.contextWorkspaceId()));
  readonly availableProjects = computed(() => this.projectsQuery.data() ?? []);
  readonly projectSelectOptions = computed<SearchSelectOption[]>(() => [
    {
      value: WORKSPACE_ROOT_VALUE,
      label: 'Workspace root',
      color: 'var(--muted-foreground)',
      description: 'No project',
    },
    ...this.availableProjects().map((project) => ({
      value: project.id,
      label: project.name,
      color: colorHash(project.id),
    })),
  ]);
  readonly workspaceRootValue = WORKSPACE_ROOT_VALUE;
  isActiveContext = computed(() => this.activeContextQuery.data()?.id === this.contextId());
  readonly contextOperationPending = computed(
    () => this.switchContextMutation.isPending() || this.freeContextMutation.isPending(),
  );
  contextStatsQuery = injectQuery(() =>
    this.contextQueries.stats(this.contextId(), this.today(), this.timeZone.effectiveTimeZone()),
  );
  contextStats = computed(() => this.contextStatsQuery.data());
  totalTimeDecimal = computed(() =>
    durationAsDecimalHours(this.contextStats()?.totalDuration ?? 0),
  );
  todayDecimal = computed(() => durationAsDecimalHours(this.contextStats()?.duration ?? 0));
  readonly contextLinkIntervalBounds = computed(() => {
    let start: string | undefined;
    let end: string | undefined;

    for (const interval of this.contextIntervalsQuery.data() ?? []) {
      if (interval.start && this.timeZone.formatDate(interval.start) === this.today()) {
        if (!start || Date.parse(interval.start) < Date.parse(start)) {
          start = interval.start;
        }
      }
      if (interval.end && this.timeZone.formatDate(interval.end) === this.today()) {
        if (!end || Date.parse(interval.end) > Date.parse(end)) {
          end = interval.end;
        }
      }
    }

    return { start, end };
  });
  readonly contextLinkValues = computed(() => ({
    ...(this.context() ?? {}),
    ...this.contextLinkIntervalBounds(),
    date: this.today(),
    duration: this.parseDuration(this.contextStats()?.duration),
    durationValue: this.contextStats()?.duration ?? 0,
    totalDuration: this.parseDuration(this.contextStats()?.totalDuration),
    totalDurationValue: this.contextStats()?.totalDuration ?? 0,
  }));
  readonly showContextError = computed(
    () =>
      this.contextQuery.data() === undefined &&
      (this.contextQuery.isError() || this.contextQuery.isPaused()),
  );
  readonly showContextStatsError = computed(
    () =>
      this.contextStatsQuery.data() === undefined &&
      (this.contextStatsQuery.isError() || this.contextStatsQuery.isPaused()),
  );
  contexts = computed(() => this.contextsQuery.data() ?? []);

  startContext() {
    const context = this.context();
    if (!context || context.archived) {
      return;
    }
    this.switchContextMutation.mutate(context);
  }

  pauseContext(): void {
    if (!this.isActiveContext()) {
      return;
    }
    this.freeContextMutation.mutate();
  }

  async deleteContext(): Promise<void> {
    const context = this.context();

    if (!context?.id) {
      return;
    }

    if (
      !(await this.confirm().ask(`Delete context "${context.name}"?`, 'Delete')) ||
      this.context()?.id !== context.id
    ) {
      return;
    }

    this.deleteContextMutation.mutate(context.id, {
      onSuccess: () => {
        this.router.navigate(['/day', this.today()]);
      },
    });
  }

  saveContextName({ value, ...callbacks }: EditRequest<NameSaveValue>): void {
    const context = this.context();
    if (!context || context.archived) {
      callbacks.onError();
      return;
    }

    this.updateContextMutation.mutate(
      {
        id: context.id,
        context: {
          ...context,
          name: value.name,
          description: value.description,
          tags: value.tags ?? [],
        },
      },
      callbacks,
    );
  }

  async archiveContext(): Promise<void> {
    const context = this.context();
    if (!context || context.archived) {
      return;
    }
    if (
      !(await this.confirm().ask(`Archive context "${context.name}"?`, 'Archive')) ||
      this.context()?.id !== context.id
    ) {
      return;
    }

    this.archiveContextMutation.mutate(context.id);
  }

  restoreContext(): void {
    const context = this.context();
    if (!context || !context.archived) {
      return;
    }

    this.restoreContextMutation.mutate(context.id);
  }

  assignContextToProject({ value, ...callbacks }: EditRequest<string>): void {
    const context = this.context();
    const project = this.availableProjects().find((candidate) => candidate.id === value);
    if (!context || (value !== WORKSPACE_ROOT_VALUE && !project)) {
      callbacks.onError();
      return;
    }
    this.updateContextMutation.mutate(
      {
        id: context.id,
        context: {
          ...context,
          project: project ? { id: project.id, name: project.name } : undefined,
        },
      },
      callbacks,
    );
  }

  selectProject(projectId: string): void {
    this.store.dispatch(new SelectProject(projectId));
  }

  parseDuration(duration: number | undefined): string {
    if (duration === undefined) {
      return '0h 0m';
    }
    return `${durationAsH(duration)}h ${durationAsM(duration)}m`;
  }

  retryContext(): void {
    void this.contextQuery.refetch();
  }

  retryContextStats(): void {
    void this.contextStatsQuery.refetch();
  }
}
