import { BrnRadioGroupImports } from '@spartan-ng/brain/radio-group';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { injectMutation, injectQuery } from '@tanstack/angular-query-experimental';
import { SettingsMutations } from '../../api/settings/settings.mutations';
import { SettingsQueries } from '../../api/settings/settings.queries';
import { Settings } from '../../api/settings/settings.service';
import {
  browserTimeZonePreference,
  browserTimeZone,
  timeZoneSettingKey,
  TimeZoneService,
} from '../shared/time-zone.service';
import {
  normalizeTimelineRangeMode,
  timelineRangeSettingKey,
  TimelineRangeMode,
} from '../shared/timeline-range';

const themeKey = 'client.general.theme';
const firstDayKey = 'client.general.firstDay';

@Component({
  selector: 'ctx-sidebar-settings-general-section',
  imports: [BrnRadioGroupImports],
  template: `
    <div class="divide-y divide-border/70">
      <div
        class="flex flex-col gap-3 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
      >
        <div class="min-w-0">
          <div class="font-medium text-sm text-card-foreground">Theme mode</div>
          <p class="mt-1 text-xs text-muted-foreground">Choose the appearance of the app.</p>
        </div>
        <div
          brnRadioGroup
          class="ui-tablist shrink-0 self-start sm:self-center"
          aria-label="Theme mode"
          [value]="colorMode()"
          [disabled]="saveSettingsMutation.isPending()"
        >
          <label
            class="ui-tab cursor-pointer has-checked:bg-background has-checked:text-foreground has-checked:shadow-xs has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-default has-disabled:opacity-50"
          >
            <brn-radio value="light" (change)="setColorMode('light')">Light</brn-radio>
          </label>
          <label
            class="ui-tab cursor-pointer has-checked:bg-background has-checked:text-foreground has-checked:shadow-xs has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-default has-disabled:opacity-50"
          >
            <brn-radio value="dark" (change)="setColorMode('dark')">Dark</brn-radio>
          </label>
        </div>
      </div>
      <div
        class="flex flex-col gap-3 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
      >
        <div class="min-w-0">
          <label for="general-time-zone" class="font-medium text-sm text-card-foreground"
            >Time zone</label
          >
          <p class="mt-1 text-xs text-muted-foreground">Used for all recorded times.</p>
        </div>
        <select
          id="general-time-zone"
          class="ui-select-trigger h-9 min-w-0 bg-background text-foreground text-dense sm:w-60"
          [disabled]="saveSettingsMutation.isPending()"
          (change)="setTimeZone(getSelectValue($event))"
        >
          <option
            [value]="browserTimeZonePreference"
            [selected]="selectedTimeZone() === browserTimeZonePreference"
          >
            Browser ({{ browserZone }})
          </option>
          @for (zone of timeZoneOptions(); track zone) {
            <option [value]="zone" [selected]="selectedTimeZone() === zone">{{ zone }}</option>
          }
        </select>
      </div>
      <div
        class="flex flex-col gap-3 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
      >
        <div class="min-w-0">
          <div class="font-medium text-sm text-card-foreground">First day of week</div>
          <p class="mt-1 text-xs text-muted-foreground">Start the calendar on this day.</p>
        </div>
        <div
          brnRadioGroup
          class="ui-tablist shrink-0 self-start sm:self-center"
          aria-label="First day of week"
          [value]="weekStart()"
          [disabled]="saveSettingsMutation.isPending()"
        >
          <label
            class="ui-tab cursor-pointer has-checked:bg-background has-checked:text-foreground has-checked:shadow-xs has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-default has-disabled:opacity-50"
          >
            <brn-radio value="monday" (change)="setWeekStart('monday')">Monday</brn-radio>
          </label>
          <label
            class="ui-tab cursor-pointer has-checked:bg-background has-checked:text-foreground has-checked:shadow-xs has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-default has-disabled:opacity-50"
          >
            <brn-radio value="sunday" (change)="setWeekStart('sunday')">Sunday</brn-radio>
          </label>
        </div>
      </div>
      <div
        class="flex flex-col gap-3 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
      >
        <div class="min-w-0">
          <div class="font-medium text-sm text-card-foreground">Timeline range</div>
          <p class="mt-1 text-xs text-muted-foreground">
            Show a full day or only the hours with recorded intervals.
          </p>
        </div>
        <div
          brnRadioGroup
          class="ui-tablist shrink-0 self-start sm:self-center"
          aria-label="Timeline range"
          [value]="timelineRangeMode()"
          [disabled]="saveSettingsMutation.isPending()"
        >
          <label
            class="ui-tab cursor-pointer has-checked:bg-background has-checked:text-foreground has-checked:shadow-xs has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-default has-disabled:opacity-50"
          >
            <brn-radio value="full-day" (change)="setTimelineRangeMode('full-day')"
              >Full day</brn-radio
            >
          </label>
          <label
            class="ui-tab cursor-pointer has-checked:bg-background has-checked:text-foreground has-checked:shadow-xs has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-default has-disabled:opacity-50"
          >
            <brn-radio value="intervals" (change)="setTimelineRangeMode('intervals')"
              >Fit to intervals</brn-radio
            >
          </label>
        </div>
      </div>
    </div>
  `,
})
export class SidebarSettingsGeneralSectionComponent {
  private settingsQueries = inject(SettingsQueries);
  private settingsMutations = inject(SettingsMutations);
  private timeZone = inject(TimeZoneService);

  readonly colorMode = signal<'light' | 'dark'>('light');
  readonly weekStart = signal<'monday' | 'sunday'>('monday');
  readonly timelineRangeMode = signal<TimelineRangeMode>('full-day');
  readonly selectedTimeZone = this.timeZone.preference;
  readonly browserTimeZonePreference = browserTimeZonePreference;
  readonly browserZone = browserTimeZone();
  readonly timeZoneOptions = computed(() => {
    const selectedTimeZone = this.selectedTimeZone();
    const options = this.timeZone.options;
    return selectedTimeZone === browserTimeZonePreference || options.includes(selectedTimeZone)
      ? options
      : [selectedTimeZone, ...options];
  });

  settingsQuery = injectQuery(() => this.settingsQueries.settings());
  saveSettingsMutation = injectMutation(() => this.settingsMutations.save());

  private readonly settings = computed<Settings>(() => this.settingsQuery.data() ?? {});

  private readonly syncSettingsEffect = effect(() => {
    const settings = this.settings();
    const theme = settings[themeKey];
    const firstDay = settings[firstDayKey];
    const selectedTimeZone = settings[timeZoneSettingKey];
    const timelineRangeMode = settings[timelineRangeSettingKey];

    if (theme === 'light' || theme === 'dark') {
      this.colorMode.set(theme);
    }

    if (firstDay === 'Monday') {
      this.weekStart.set('monday');
    }

    if (firstDay === 'Sunday') {
      this.weekStart.set('sunday');
    }

    if (selectedTimeZone) {
      this.timeZone.setPreference(selectedTimeZone);
    }

    this.timelineRangeMode.set(normalizeTimelineRangeMode(timelineRangeMode));
  });

  setColorMode(mode: 'light' | 'dark'): void {
    this.colorMode.set(mode);
    this.saveSettings();
  }

  setWeekStart(day: 'monday' | 'sunday'): void {
    this.weekStart.set(day);
    this.saveSettings();
  }

  setTimeZone(timeZone: string): void {
    this.timeZone.setPreference(timeZone);
    this.saveSettings();
  }

  setTimelineRangeMode(mode: TimelineRangeMode): void {
    this.timelineRangeMode.set(mode);
    this.saveSettings();
  }

  getSelectValue(event: Event): string {
    return (event.target as HTMLSelectElement).value;
  }

  private saveSettings(): void {
    this.saveSettingsMutation.mutate({
      ...this.settings(),
      [themeKey]: this.colorMode(),
      [firstDayKey]: this.weekStart() === 'monday' ? 'Monday' : 'Sunday',
      [timeZoneSettingKey]: this.selectedTimeZone(),
      [timelineRangeSettingKey]: this.timelineRangeMode(),
    });
  }
}
