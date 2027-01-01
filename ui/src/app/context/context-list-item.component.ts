import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { Component, input, output, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronDown, lucideFocus, lucidePause, lucidePlay } from '@ng-icons/lucide';
import { RouterLink } from '@angular/router';
import { ProjectMetadata } from '../../api/context/context.service';
import { LinkifiedTextComponent } from '../shared/linkified-text.component';
import { ContextListProjectTagComponent } from './context-list-project-tag.component';

export interface ContextListItem {
  id: string;
  name: string;
  duration: string;
  durationValue?: number;
  date?: string;
  start?: string;
  end?: string;
  percentage: number;
  color: string;
  sessions?: number;
  sessionRanges?: readonly string[];
  distributionPercentage?: number;
  archived?: boolean;
  project?: ProjectMetadata;
}

@Component({
  selector: 'ctx-context-list-item',
  imports: [
    HlmBadge,
    HlmButtonImports,
    NgIcon,
    RouterLink,
    LinkifiedTextComponent,
    ContextListProjectTagComponent,
  ],
  providers: [provideIcons({ lucideChevronDown, lucideFocus, lucidePause, lucidePlay })],
  template: `
    <div class="tracking-columns tracking-row gap-y-1">
      <a
        class="tracking-link"
        [routerLink]="['/context', item().id]"
        [attr.aria-label]="item().name"
      ></a>
      <div class="flex min-w-0 items-center gap-3">
        <span class="tracking-symbol">
          <ng-icon name="lucideFocus" />
        </span>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="min-w-0 truncate font-medium" [title]="item().name">
              <ctx-linkified-text [text]="item().name" [values]="item()" />
            </span>
            @if (item().archived) {
              <span hlmBadge variant="outline" class="text-caption text-muted-foreground"
                >Archived</span
              >
            }
          </div>
          @if (item().project; as project) {
            <ctx-context-list-project-tag class="mt-1" [project]="project" />
          }
        </div>
      </div>
      @let ranges = item().sessionRanges ?? [];
      <div
        class="col-start-1 row-start-2 @2xl:block text-xs text-muted-foreground @2xl:col-start-2 @2xl:row-start-1 @2xl:text-center"
        [class.hidden]="!ranges.length && item().sessions === undefined"
      >
        @if (ranges.length > 1) {
          <button
            hlmBtn
            type="button"
            variant="ghost"
            size="sm"
            class="relative h-7 gap-1 px-1.5 text-xs -ml-1.5 @2xl:ml-0"
            [attr.aria-expanded]="expanded()"
            [attr.aria-label]="
              (expanded() ? 'Hide intervals for ' : 'Show intervals for ') + item().name
            "
            (click)="toggleRanges()"
          >
            {{ ranges.length }} sessions
            <ng-icon
              name="lucideChevronDown"
              class="transition-transform"
              [class.rotate-180]="expanded()"
            />
          </button>
        } @else if (ranges.length) {
          {{ ranges[0] }}
        } @else {
          {{ item().sessions ?? '—' }}
          <span class="@2xl:hidden">{{ item().sessions === 1 ? 'session' : 'sessions' }}</span>
        }
      </div>
      <div
        class="sr-only items-center gap-3 text-xs text-muted-foreground @2xl:not-sr-only @2xl:flex"
      >
        <div class="h-1.5 flex-1 rounded-full bg-muted">
          <div
            class="h-full rounded-full"
            [style.width.%]="boundedPercentage(item().percentage)"
            [style.background-color]="item().color"
          ></div>
        </div>
        <span class="w-12 text-right">{{ boundedPercentage(item().percentage).toFixed(1) }}%</span>
      </div>
      <span class="text-right font-semibold">{{ item().duration }}</span>
      @if (!item().archived) {
        <button
          hlmBtn
          size="icon-sm"
          variant="ghost"
          type="button"
          class="relative text-muted-foreground"
          [class.text-success]="active()"
          [class.bg-success/10]="active()"
          [disabled]="startDisabled()"
          [attr.aria-busy]="startPending()"
          [attr.aria-label]="(active() ? 'Pause ' : 'Start ') + item().name"
          [title]="(active() ? 'Pause ' : 'Start ') + item().name"
          (click)="requestStart($event)"
        >
          @if (startPending()) {
            <span
              class="size-3.5 rounded-full border-2 border-current border-t-transparent animate-spin"
              aria-hidden="true"
            ></span>
          } @else {
            <ng-icon
              [name]="active() ? 'lucidePause' : 'lucidePlay'"
              class="text-dense pointer-events-none"
            ></ng-icon>
          }
        </button>
      }
    </div>
    @if (expanded() && ranges.length > 1) {
      <ul
        class="flex max-h-36 flex-wrap gap-x-4 gap-y-1.5 overflow-y-auto border-t border-border/70 bg-muted/25 px-2.5 py-3 text-xs text-muted-foreground tabular-nums @2xl:px-4.5"
        [attr.aria-label]="'Intervals for ' + item().name"
      >
        @for (range of ranges; track $index) {
          <li>{{ range }}</li>
        }
      </ul>
    }
  `,
})
export class ContextListItemComponent {
  readonly item = input.required<ContextListItem>();
  readonly active = input(false);
  readonly startPending = input(false);
  readonly startDisabled = input(false);
  readonly start = output<ContextListItem>();

  readonly expanded = signal(false);

  toggleRanges(): void {
    this.expanded.update((value) => !value);
  }

  requestStart(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.start.emit(this.item());
  }

  boundedPercentage(value: number): number {
    if (!Number.isFinite(value)) {
      return 0;
    }
    return Math.min(100, Math.max(0, value));
  }
}
