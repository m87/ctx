import { TrackingSummaryComponent } from '../shared/tracking-summary.component';
import { Component, computed, input, output, signal } from '@angular/core';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { ContextQueryResult } from '../../api/query/query.service';
import { ContextListItem } from '../context/context-list-item.component';
import { DistributionItem } from '../shared/distribution.component';
import { ProjectTimeListItem } from '../shared/project-time-list.component';
import { summarizeContextsByProject, UNASSIGNED_PROJECT_ID } from '../shared/project-time-summary';
import { QueryErrorStateComponent } from '../shared/query-error-state.component';
import { chartColor, durationAsDecimalHours, durationAsHM } from '../utils';

export function contextQueryResultAsListItems(
  result: ContextQueryResult | null | undefined,
): ContextListItem[] {
  const statsByContext = new Map(
    (result?.contextStats ?? []).map((stats) => [stats.contextId, stats]),
  );

  return (result?.contexts ?? [])
    .map((context) => {
      const stats = statsByContext.get(context.id);
      return {
        ...context,
        id: context.id,
        name: context.name,
        duration: durationAsHM(stats?.duration ?? 0).trim() || '0m',
        durationValue: stats?.duration ?? 0,
        percentage: stats?.percentage ?? 0,
        sessions: stats?.intervalCount ?? 0,
        archived: context.archived ?? false,
        project: context.project,
      };
    })
    .sort(
      (left, right) =>
        (right.durationValue ?? 0) - (left.durationValue ?? 0) ||
        left.name.localeCompare(right.name),
    )
    .map((item, index) => ({ ...item, color: chartColor(index) }));
}

@Component({
  selector: 'ctx-query-summary',
  imports: [TrackingSummaryComponent, HlmSkeletonImports, QueryErrorStateComponent],
  template: `
    @if (validationError(); as message) {
      <p class="text-sm text-destructive" role="alert">{{ message }}</p>
    } @else if (showError()) {
      <ctx-query-error-state
        [error]="error()"
        [paused]="paused()"
        [resourceName]="resourceName()"
        [retrying]="retrying()"
        (retry)="retry.emit()"
      ></ctx-query-error-state>
    } @else if (loading()) {
      <div role="status" aria-label="Loading query summary">
        <span class="sr-only">Loading query summary</span>
        <div class="mb-6 grid grid-cols-2 gap-2.5 md:grid-cols-4">
          @for (item of skeletonItems; track item) {
            <div
              class="rounded-xl border border-border/70 bg-card text-card-foreground p-4 shadow-xs"
            >
              <hlm-skeleton class="mb-2 h-2.5 w-20"></hlm-skeleton>
              <hlm-skeleton class="h-5 w-14"></hlm-skeleton>
            </div>
          }
        </div>
        <hlm-skeleton class="mb-4 h-8 w-40"></hlm-skeleton>
        <hlm-skeleton class="mb-6 h-2 w-full"></hlm-skeleton>
        <div class="flex flex-col gap-2">
          @for (item of contextSkeletonItems; track item) {
            <hlm-skeleton class="h-24 w-full rounded-lg"></hlm-skeleton>
          }
        </div>
      </div>
    } @else {
      <ctx-tracking-summary
        [total]="totalTracked()"
        [decimal]="totalTrackedDecimal()"
        [contexts]="contexts().length"
        [sessions]="result()?.totalSessions ?? 0"
        [top]="topContext()"
        [(view)]="summaryView"
        label="Query summary view"
        emptyMessage="No tracked time for this query."
        emptyContexts="No contexts match this query."
        emptyProjects="No tracked projects match this query."
        [items]="contexts()"
        [distribution]="contextDistribution()"
        [projects]="projects()"
      ></ctx-tracking-summary>
    }
  `,
})
export class QuerySummaryComponent {
  readonly skeletonItems = [0, 1, 2, 3];
  readonly contextSkeletonItems = [0, 1, 2];
  readonly summaryView = signal<string | undefined>('contexts');
  readonly result = input<ContextQueryResult | null>(null);
  readonly loading = input(false);
  readonly validationError = input<string | null>(null);
  readonly showError = input(false);
  readonly error = input<unknown>(null);
  readonly paused = input(false);
  readonly retrying = input(false);
  readonly resourceName = input('query result');
  readonly retry = output<void>();

  readonly contexts = computed<ContextListItem[]>(() =>
    contextQueryResultAsListItems(this.result()),
  );

  readonly contextDistribution = computed<DistributionItem[]>(() =>
    this.contexts().filter((context) => (context.durationValue ?? 0) > 0),
  );

  readonly projects = computed<ProjectTimeListItem[]>(() =>
    summarizeContextsByProject({
      contexts: this.result()?.contexts ?? [],
      contextStats: this.result()?.contextStats ?? [],
    }).map((project, index) => ({
      ...project,
      duration: durationAsHM(project.duration).trim() || '0m',
      color: project.id === UNASSIGNED_PROJECT_ID ? 'var(--muted-foreground)' : chartColor(index),
    })),
  );

  readonly totalTracked = computed(
    () => durationAsHM(this.result()?.totalDuration ?? 0).trim() || '0m',
  );
  readonly totalTrackedDecimal = computed(() =>
    durationAsDecimalHours(this.result()?.totalDuration ?? 0),
  );
  readonly topContext = computed(() => {
    const top = this.contexts()[0];
    return top && (top.durationValue ?? 0) > 0 ? top.name : '-';
  });
}
