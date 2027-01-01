import { TrackingSummaryComponent } from '../shared/tracking-summary.component';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs/operators';
import { DateTime } from 'luxon';
import { injectQuery } from '@tanstack/angular-query-experimental';
import { DateNavigationComponent } from '../header/date-navigation.component';
import { ContextListItem } from '../context/context-list-item.component';
import { QueryErrorStateComponent } from '../shared/query-error-state.component';
import { chartColor, durationAsDecimalHours, durationAsHM } from '../utils';
import { Store } from '@ngxs/store';
import { WorkspaceState } from '../sidebar/workspace.state';
import { TimeZoneService } from '../shared/time-zone.service';
import { WorkspaceQueries } from '../../api/workspace/workspace.queries';
import { IntervalQueries } from '../../api/interval/interval.queries';
import { DayStats } from '../../api/interval/interval.service';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { ProjectTimeListItem } from '../shared/project-time-list.component';
import { summarizeContextsByProject, UNASSIGNED_PROJECT_ID } from '../shared/project-time-summary';
import { DashboardSlotComponent } from '../dashboard/dashboard-slot.component';

const EMPTY_DAY_STATS: DayStats = {
  date: '',
  contextStats: [],
  contexts: [],
  intervals: {},
  distribution: {},
};

@Component({
  selector: 'ctx-day',
  imports: [
    TrackingSummaryComponent,
    DateNavigationComponent,
    QueryErrorStateComponent,
    DashboardSlotComponent,
    HlmSkeletonImports,
  ],
  template: `
    <div class="ui-pane-body h-full p-3.5 md:p-7">
      <header class="ui-page-header mb-4.5 flex-wrap gap-3 px-0 sm:items-center">
        <div class="min-w-0">
          <div class="ui-page-kicker">Daily summary</div>
          <h1 class="ui-page-title mt-1 text-xl sm:text-2xl">{{ formatDate(selectedDate()) }}</h1>
        </div>
        <ctx-date-navigation class="max-sm:w-full" [day]="selectedDate()" />
      </header>
      @if (showDayError()) {
        <ctx-query-error-state
          class="flex-1 min-h-0"
          [error]="dayError()"
          [paused]="dayErrorPaused()"
          [resourceName]="dayErrorResourceName()"
          [retrying]="dayErrorRetrying()"
          (retry)="retryDayData()"
        ></ctx-query-error-state>
      } @else if (isDayLoading()) {
        <div class="flex-1 min-h-0" role="status" aria-label="Loading daily summary">
          <span class="sr-only">Loading daily summary</span>
          <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5 mb-6">
            @for (item of summarySkeletonItems; track item) {
              <div
                class="rounded-xl border border-border/70 bg-card text-card-foreground p-4 shadow-xs"
              >
                <hlm-skeleton class="h-2.5 w-20 mb-2"></hlm-skeleton>
                <hlm-skeleton class="h-5 w-14"></hlm-skeleton>
              </div>
            }
          </div>
          <hlm-skeleton class="h-8 w-44 mb-4"></hlm-skeleton>
          <hlm-skeleton class="h-2.5 w-20 mb-2"></hlm-skeleton>
          <hlm-skeleton class="h-2 w-full mb-6"></hlm-skeleton>
          <hlm-skeleton class="h-2.5 w-16 mb-2"></hlm-skeleton>
          <div class="flex flex-col gap-2">
            @for (item of contextSkeletonItems; track item) {
              <div class="rounded-lg border bg-card p-3">
                <div class="flex items-center gap-2 mb-3">
                  <hlm-skeleton class="size-2 shrink-0"></hlm-skeleton>
                  <hlm-skeleton class="h-3.5 w-2/5"></hlm-skeleton>
                  <hlm-skeleton class="h-3 w-12 ml-auto"></hlm-skeleton>
                </div>
                <hlm-skeleton class="h-1.5 w-full mb-2"></hlm-skeleton>
                <hlm-skeleton class="h-2.5 w-24"></hlm-skeleton>
              </div>
            }
          </div>
        </div>
      } @else {
        <ctx-tracking-summary
          [total]="totalTracked()"
          [decimal]="totalTrackedDecimal()"
          [contexts]="contexts().length"
          [sessions]="totalSessions()"
          [top]="topContext()"
          [(view)]="summaryView"
          label="Daily summary view"
          emptyMessage="No tracked time for this day."
          emptyContexts="No contexts tracked for this day."
          emptyProjects="No projects tracked for this day."
          [items]="contexts()"
          [distribution]="contexts()"
          [projects]="projectSummaries()"
          ><ng-template
            ><ctx-dashboard-slot
              [workspaceId]="activeWorkspaceId()"
              type="daily"
              [scope]="{ date: selectedDate() }" /></ng-template
        ></ctx-tracking-summary>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
      max-width: 80rem;
      height: 100%;
      min-height: 0;
    }
  `,
})
export class DayComponent {
  readonly summarySkeletonItems = [0, 1, 2, 3];
  readonly contextSkeletonItems = [0, 1, 2];
  readonly summaryView = signal<string | undefined>('contexts');
  private intervalQueries = inject(IntervalQueries);
  private workspaceQueries = inject(WorkspaceQueries);
  private store = inject(Store);
  private timeZone = inject(TimeZoneService);
  readonly activeWorkspaceId = this.store.selectSignal(WorkspaceState.selectedWorkspaceId);
  route = inject(ActivatedRoute);
  today = computed(() => this.timeZone.today());
  private readonly routeDate = toSignal(this.route.paramMap.pipe(map((pm) => pm.get('date'))), {
    initialValue: null,
  });
  readonly selectedDate = computed(() => this.routeDate() ?? this.today());

  dayStatsQuery = injectQuery(() =>
    this.intervalQueries.dayStats(
      this.activeWorkspaceId(),
      this.selectedDate(),
      this.timeZone.effectiveTimeZone(),
    ),
  );
  workspaceListQuery = injectQuery(() => this.workspaceQueries.list());
  readonly showWorkspaceListError = computed(
    () =>
      this.workspaceListQuery.data() === undefined &&
      (this.workspaceListQuery.isError() || this.workspaceListQuery.isPaused()),
  );
  readonly showDayStatsError = computed(
    () =>
      this.dayStatsQuery.data() === undefined &&
      (this.dayStatsQuery.isError() || this.dayStatsQuery.isPaused()),
  );
  readonly showDayError = computed(() => this.showWorkspaceListError() || this.showDayStatsError());
  readonly isDayLoading = computed(() => {
    if (this.workspaceListQuery.isLoading()) {
      return true;
    }

    const workspaces = this.workspaceListQuery.data() ?? [];
    const workspaceId = this.activeWorkspaceId();
    if (workspaces.length > 0 && !workspaceId) {
      return true;
    }

    return !!workspaceId && this.dayStatsQuery.isLoading();
  });
  readonly dayError = computed(() =>
    this.showWorkspaceListError() ? this.workspaceListQuery.error() : this.dayStatsQuery.error(),
  );
  readonly dayErrorPaused = computed(() =>
    this.showWorkspaceListError()
      ? this.workspaceListQuery.isPaused()
      : this.dayStatsQuery.isPaused(),
  );
  readonly dayErrorResourceName = computed(() =>
    this.showWorkspaceListError() ? 'workspaces' : 'daily summary',
  );
  readonly dayErrorRetrying = computed(() =>
    this.showWorkspaceListError()
      ? this.workspaceListQuery.isFetching()
      : this.dayStatsQuery.isFetching(),
  );
  dayStats = computed(() => this.dayStatsQuery.data() ?? EMPTY_DAY_STATS);
  contexts = computed<ContextListItem[]>(() => {
    const contextsById = new Map(this.dayStats().contexts.map((context) => [context.id, context]));

    const mappedContexts = this.dayStats()
      .contextStats.map((contextStats) => {
        const context = contextsById.get(contextStats.contextId);
        const intervals = this.dayStats().intervals[contextStats.contextId] ?? [];
        const distributionValue = this.dayStats().distribution[contextStats.contextId];
        const distributionPercent = distributionValue ?? contextStats.percentage;
        const start = intervals.reduce<string | null>(
          (first, interval) =>
            interval.start && (!first || Date.parse(interval.start) < Date.parse(first))
              ? interval.start
              : first,
          null,
        );
        const end = intervals.reduce<string | null>(
          (last, interval) =>
            interval.end && (!last || Date.parse(interval.end) > Date.parse(last))
              ? interval.end
              : last,
          null,
        );

        return {
          ...context,
          id: contextStats.contextId,
          name: context?.name ?? contextStats.contextId,
          duration: durationAsHM(contextStats.duration),
          durationValue: contextStats.duration,
          date: this.selectedDate(),
          start: start ?? undefined,
          end: end ?? undefined,
          percentage: distributionPercent,
          distributionPercentage: distributionPercent,
          sessions: contextStats.intervalCount,
          archived: context?.archived ?? false,
          project: context?.project,
          sessionRanges: intervals.map(
            (interval) =>
              `${this.timeZone.formatTime(interval.start)}–${this.timeZone.formatTime(interval.end)}`,
          ),
        };
      })
      .sort((left, right) => right.percentage - left.percentage || left.id.localeCompare(right.id));

    return mappedContexts.map((context, index) => ({ ...context, color: chartColor(index) }));
  });

  projectSummaries = computed<ProjectTimeListItem[]>(() =>
    summarizeContextsByProject(this.dayStats()).map((summary, index) => ({
      ...summary,
      duration: durationAsHM(summary.duration),
      color: summary.id === UNASSIGNED_PROJECT_ID ? 'var(--muted-foreground)' : chartColor(index),
    })),
  );

  totalDuration = computed(() =>
    this.dayStats().contextStats.reduce((sum, context) => sum + context.duration, 0),
  );

  totalTracked = computed(() => durationAsHM(this.totalDuration()));

  totalTrackedDecimal = computed(() => durationAsDecimalHours(this.totalDuration()));

  totalSessions = computed(() =>
    this.dayStats().contextStats.reduce((sum, context) => sum + context.intervalCount, 0),
  );

  topContext = computed(() => this.contexts()[0]?.name ?? '-');

  formatDate(date: string): string {
    return DateTime.fromFormat(date, 'yyyy-MM-dd').setLocale('en-GB').toFormat('cccc d LLLL');
  }

  retryDayData(): void {
    if (this.showWorkspaceListError()) {
      void this.workspaceListQuery.refetch();
      return;
    }

    void this.dayStatsQuery.refetch();
  }
}
