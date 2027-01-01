import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideMaximize2, lucideMinimize2 } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { BrnTooltip } from '@spartan-ng/brain/tooltip';
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { injectQuery } from '@tanstack/angular-query-experimental';
import { DateTime } from 'luxon';
import { IntervalQueries } from '../../api/interval/interval.queries';
import { DayIntervalsResponse } from '../../api/interval/interval.service';
import { chartColor } from '../utils';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map, startWith } from 'rxjs/operators';
import { Store } from '@ngxs/store';
import { WorkspaceState } from '../sidebar/workspace.state';
import { TimeZoneService } from '../shared/time-zone.service';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { SettingsQueries } from '../../api/settings/settings.queries';
import {
  createTimelineMarks,
  minuteWithinDay,
  normalizeTimelineRangeMode,
  resolveTimelineRange,
  timelinePosition,
  timelineRangeSettingKey,
  timelineWidth,
} from '../shared/timeline-range';

const EMPTY_DAY_INTERVALS: DayIntervalsResponse = {
  contexts: [],
  intervals: [],
};

@Component({
  providers: [provideIcons({ lucideMaximize2, lucideMinimize2 })],
  imports: [BrnTooltip, NgIcon, HlmButtonImports, RouterLink, HlmSkeletonImports],
  selector: 'ctx-timeline',
  template: `
    <footer class="border-t bg-card text-card-foreground">
      <div class="w-full p-3">
        <div class="mb-1.5 flex h-7 items-center gap-2">
          <h2 class="text-sm font-semibold tracking-tight">Timeline</h2>
          <span class="hidden text-xs text-muted-foreground sm:inline">{{
            formatDate(selectedDay())
          }}</span>
          @if (selectedContext(); as context) {
            <a
              class="min-w-0 truncate text-xs text-primary hover:underline"
              [routerLink]="['/context', context.id]"
              >{{ context.name }}</a
            >
          }
          <span class="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">{{
            rangeLabel()
          }}</span>
          <button
            hlmBtn
            variant="ghost"
            size="icon-sm"
            [disabled]="!intervals().length"
            [attr.aria-label]="rangeMode() === 'full-day' ? 'Show interval range' : 'Show full day'"
            (click)="toggleRange()"
          >
            <ng-icon [name]="rangeMode() === 'full-day' ? 'lucideMinimize2' : 'lucideMaximize2'" />
          </button>
        </div>
        <div class="relative h-4 mb-1">
          @for (mark of hourMarks(); track mark.minute; let first = $first; let last = $last) {
            <div
              class="absolute text-meta text-muted-foreground whitespace-nowrap leading-none"
              [class.-translate-x-1/2]="!first && !last"
              [class.-translate-x-full]="last"
              [style.left.%]="getHourPosition(mark.minute)"
            >
              {{ mark.label }}
            </div>
          }
        </div>

        <div class="relative h-5">
          @for (mark of hourMarks(); track mark.minute) {
            <div
              class="absolute top-0 bottom-0 border-l border-border pointer-events-none"
              [class.-translate-x-full]="$last"
              [style.left.%]="getHourPosition(mark.minute)"
            ></div>
          }

          @if (dayIntervalsQuery.isLoading()) {
            <hlm-skeleton class="h-full w-full"></hlm-skeleton>
          } @else {
            <div class="absolute inset-0 bg-muted rounded-sm"></div>

            @for (interval of intervals(); track interval.id) {
              @if (getWidth(interval.startMinutes, interval.endMinutes) > 0) {
                <button
                  type="button"
                  class="absolute top-0 h-full rounded-sm hover:opacity-80 focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  [style.background-color]="colors().get(interval.contextId)"
                  [brnTooltip]="interval.label"
                  [style.left.%]="getLeft(interval.startMinutes)"
                  [style.width.%]="getWidth(interval.startMinutes, interval.endMinutes)"
                  [attr.aria-label]="interval.label"
                  (click)="selectLegendContext(interval.contextId)"
                ></button>
              }
            }
          }
        </div>

        @if (dayIntervalsQuery.isLoading()) {
          <span class="sr-only" role="status">Loading timeline</span>
        }
      </div>
    </footer>
  `,
})
export class TimelineComponent {
  private intervalQueries = inject(IntervalQueries);
  private settingsQueries = inject(SettingsQueries);
  private router = inject(Router);
  private store = inject(Store);
  private timeZone = inject(TimeZoneService);
  private activeWorkspaceId = this.store.selectSignal(WorkspaceState.selectedWorkspaceId);

  private routedDay = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      startWith(null),
      map(() => this.extractDayFromUrl(this.router.url)),
    ),
    {
      initialValue: this.extractDayFromUrl(this.router.url),
    },
  );
  selectedDay = computed(() => this.routedDay() ?? this.timeZone.today());
  dayIntervalsQuery = injectQuery(() =>
    this.intervalQueries.day(
      this.activeWorkspaceId(),
      this.selectedDay(),
      this.timeZone.effectiveTimeZone(),
    ),
  );
  dayIntervals = computed(() => this.dayIntervalsQuery.data() ?? EMPTY_DAY_INTERVALS);
  settingsQuery = injectQuery(() => this.settingsQueries.settings());
  private selectedLegendContextId = signal<string | null>(null);

  intervals = computed(() => {
    const contextsById = new Map(
      this.dayIntervals().contexts.map((context) => [context.id, context]),
    );

    return this.dayIntervals()
      .intervals.map((interval) => {
        const contextId = interval.contextId ?? '';
        const context = contextsById.get(contextId);

        const startMinutes = minuteWithinDay(
          interval.start,
          this.selectedDay(),
          this.timeZone.effectiveTimeZone(),
        );
        const endMinutes = minuteWithinDay(
          interval.end,
          this.selectedDay(),
          this.timeZone.effectiveTimeZone(),
        );
        if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
          return null;
        }
        const durationMinutes = Math.max(
          interval.duration > 0
            ? interval.duration / 60_000_000_000
            : this.timeZone
                .parseInstant(interval.end)
                .diff(this.timeZone.parseInstant(interval.start), 'minutes').minutes,
          0,
        );

        return {
          id: interval.id,
          contextId,
          from: this.timeZone.formatTime(interval.start),
          to: this.timeZone.formatTime(interval.end),
          startMinutes,
          endMinutes,
          durationMinutes,
          label: `${context?.name ?? contextId} · ${this.timeZone.formatTime(interval.start)}–${this.timeZone.formatTime(interval.end)}`,
        };
      })
      .filter(
        (interval): interval is NonNullable<typeof interval> =>
          interval !== null && interval.contextId !== '' && interval.durationMinutes > 0,
      );
  });

  readonly rangeMode = linkedSignal(() =>
    normalizeTimelineRangeMode(this.settingsQuery.data()?.[timelineRangeSettingKey]),
  );
  timelineRange = computed(() => resolveTimelineRange(this.intervals(), this.rangeMode()));
  readonly hourMarks = computed(() => {
    const marks = createTimelineMarks(this.timelineRange());
    return marks.filter(({ minute }, index) => {
      const percent = this.getHourPosition(minute);
      return index === 0 || index === marks.length - 1 || (percent > 14 && percent < 86);
    });
  });
  readonly rangeLabel = computed(() => {
    const intervals = this.intervals();
    if (!intervals.length) return '';
    const first = intervals.reduce((a, b) => (a.startMinutes < b.startMinutes ? a : b));
    const last = intervals.reduce((a, b) => (a.endMinutes > b.endMinutes ? a : b));
    return `${first.from} – ${last.to}`;
  });

  toggleRange(): void {
    this.rangeMode.update((mode) => (mode === 'full-day' ? 'intervals' : 'full-day'));
  }

  todayContexts = computed(() => {
    const durationsByContextId = this.intervals().reduce((result, interval) => {
      result.set(
        interval.contextId,
        (result.get(interval.contextId) ?? 0) + interval.durationMinutes,
      );
      return result;
    }, new Map<string, number>());

    return this.dayIntervals()
      .contexts.filter((context) => durationsByContextId.has(context.id))
      .map((context) => ({
        id: context.id,
        name: context.name,
        durationMinutes: durationsByContextId.get(context.id) ?? 0,
      }))
      .sort(
        (left, right) =>
          right.durationMinutes - left.durationMinutes || left.id.localeCompare(right.id),
      );
  });

  readonly colors = computed(
    () => new Map(this.todayContexts().map((context, index) => [context.id, chartColor(index)])),
  );
  readonly selectedContext = computed(() =>
    this.todayContexts().find((context) => context.id === this.selectedLegendContextId()),
  );

  private extractDayFromUrl(url: string): string | null {
    const normalizedUrl = url.split('?')[0].split('#')[0];
    const dayMatch = normalizedUrl.match(/\/day\/([^/]+)/);

    if (!dayMatch) {
      return null;
    }

    const parsedDate = DateTime.fromFormat(dayMatch[1], 'yyyy-MM-dd');
    return parsedDate.isValid ? dayMatch[1] : null;
  }

  formatDate(date: string): string {
    return DateTime.fromFormat(date, 'yyyy-MM-dd').toFormat('dd.MM.yyyy');
  }

  getHourPosition(minute: number): number {
    return timelinePosition(minute, this.timelineRange());
  }

  getLeft(startMinutes: number): number {
    return timelinePosition(startMinutes, this.timelineRange());
  }

  getWidth(startMinutes: number, endMinutes: number): number {
    return timelineWidth(startMinutes, endMinutes, this.timelineRange());
  }

  selectLegendContext(contextId: string): void {
    this.selectedLegendContextId.set(contextId);
  }
}
