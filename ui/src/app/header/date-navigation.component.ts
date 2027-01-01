import { Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCalendar, lucideChevronLeft, lucideChevronRight } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDatePicker, HlmDatePickerTrigger } from '@spartan-ng/helm/date-picker';
import { injectQuery } from '@tanstack/angular-query-experimental';
import { DateTime } from 'luxon';
import { SettingsQueries } from '../../api/settings/settings.queries';
import { TimeZoneService } from '../shared/time-zone.service';
import { formatHeaderDate, headerDateToLocalDate } from './header-date';

@Component({
  selector: 'ctx-date-navigation',
  imports: [NgIcon, HlmButtonImports, HlmDatePicker, HlmDatePickerTrigger],
  providers: [provideIcons({ lucideCalendar, lucideChevronLeft, lucideChevronRight })],
  template: `
    <div class="flex w-full items-center gap-1" role="group" aria-label="Date navigation">
      <button hlmBtn size="icon-sm" variant="ghost" aria-label="Previous day" (click)="shift(-1)">
        <ng-icon name="lucideChevronLeft" />
      </button>
      <div
        class="flex min-w-0 flex-1 items-center rounded-lg border border-input bg-card text-card-foreground shadow-xs sm:w-48"
      >
        <hlm-date-picker
          align="center"
          class="relative min-w-0 flex-1"
          [date]="value()"
          [formatDate]="formatSelection"
          [autoCloseOnSelect]="true"
          [weekStartsOn]="weekStartsOn()"
          (dateChange)="navigateToDate($event)"
        >
          <hlm-date-picker-trigger
            variant="ghost"
            [class]="'h-8 w-full cursor-pointer justify-center px-1.5 text-xs font-medium tabular-nums min-[360px]:pl-7 min-[360px]:pr-2'"
            aria-label="Select date"
            [showTrigger]="false"
            >{{ label() }}</hlm-date-picker-trigger
          >
          <span
            class="pointer-events-none absolute inset-y-0 left-2.5 hidden items-center text-sm text-muted-foreground min-[360px]:flex"
            aria-hidden="true"
          >
            <ng-icon name="lucideCalendar" />
          </span>
        </hlm-date-picker>
        @if (!isToday()) {
          <span class="h-4 w-px shrink-0 bg-border" aria-hidden="true"></span>
          <button
            type="button"
            hlmBtn
            size="sm"
            variant="ghost"
            class="shrink-0 px-2 text-xs text-primary sm:px-2.5"
            (click)="today()"
          >
            Today
          </button>
        }
      </div>
      <button hlmBtn size="icon-sm" variant="ghost" aria-label="Next day" (click)="shift(1)">
        <ng-icon name="lucideChevronRight" />
      </button>
    </div>
  `,
})
export class DateNavigationComponent {
  private readonly router = inject(Router);
  private readonly timeZone = inject(TimeZoneService);
  private readonly settingsQueries = inject(SettingsQueries);
  private readonly settings = injectQuery(() => this.settingsQueries.settings());
  readonly day = input.required<string>();
  readonly isToday = computed(() => this.day() === this.timeZone.today());
  readonly label = computed(() => formatHeaderDate(this.day()));
  readonly formatSelection = () => this.label();
  readonly value = computed(() => headerDateToLocalDate(this.day()));
  readonly weekStartsOn = computed(() =>
    this.settings.data()?.['client.general.firstDay'] === 'Sunday' ? 0 : 1,
  );

  navigateToDate(date: Date | undefined): void {
    if (!date) return;
    void this.router.navigate(['/day', DateTime.fromJSDate(date).toFormat('yyyy-MM-dd')]);
  }

  shift(days: number): void {
    void this.router.navigate([
      '/day',
      DateTime.fromISO(this.day()).plus({ days }).toFormat('yyyy-MM-dd'),
    ]);
  }

  today(): void {
    void this.router.navigate(['/day', this.timeZone.today()]);
  }
}
