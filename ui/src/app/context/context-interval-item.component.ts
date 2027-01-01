import { Component, inject, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowRightLeft,
  lucideClock3,
  lucidePencil,
  lucideSquareSplitHorizontal,
  lucideTrash2,
} from '@ng-icons/lucide';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { Interval } from '../../api/interval/interval.service';
import { durationAsH, durationAsM } from '../utils';
import { TimeZoneService } from '../shared/time-zone.service';

@Component({
  selector: 'ctx-context-interval-item',
  imports: [NgIcon, HlmButtonImports, HlmInput, HlmLabel],
  host: { class: 'block' },
  providers: [
    provideIcons({
      lucideClock3,
      lucidePencil,
      lucideTrash2,
      lucideArrowRightLeft,
      lucideSquareSplitHorizontal,
    }),
  ],
  template: `
    <div class="tracking-row">
      @if (isEditing()) {
        <div class="w-full p-3 @2xl:px-4.5">
          <div class="flex w-full flex-col gap-3 @2xl:flex-row @2xl:items-end">
            <label
              hlmLabel
              class="ui-field min-w-0 flex-1 items-stretch text-xs text-muted-foreground"
            >
              Start
              <input
                hlmInput
                type="datetime-local"
                class="bg-background text-foreground"
                [value]="editStartInput()"
                (input)="editStartInputChange.emit(getInputValue($event))"
              />
            </label>
            <label
              hlmLabel
              class="ui-field min-w-0 flex-1 items-stretch text-xs text-muted-foreground"
            >
              End
              <input
                hlmInput
                type="datetime-local"
                class="bg-background text-foreground"
                [value]="editEndInput()"
                (input)="editEndInputChange.emit(getInputValue($event))"
              />
            </label>
            <button hlmBtn variant="outline" (click)="cancel.emit()">Cancel</button>
            <button hlmBtn [disabled]="updatePending()" (click)="save.emit(interval())">
              Save
            </button>
          </div>
        </div>
      } @else {
        <div class="interval-columns">
          <div class="flex min-w-0 items-center gap-3">
            <span class="tracking-symbol"><ng-icon name="lucideClock3" /></span>
            <div class="min-w-0">
              <div class="font-medium">
                {{ formatTime(interval().start) }}–{{ formatTime(interval().end) }}
              </div>
              <div class="text-xs text-muted-foreground">
                {{
                  intervalStartDateEqEndDate(interval())
                    ? formatDate(interval().start)
                    : formatDate(interval().start) + ' - ' + formatDate(interval().end)
                }}
              </div>
            </div>
          </div>
          <div class="text-right font-semibold">{{ parseDuration(interval().duration) }}</div>
          @if (!readonly()) {
            <div
              class="interval-actions col-span-full flex items-center justify-end gap-1 text-muted-foreground @sm:col-span-1"
            >
              <button
                hlmBtn
                variant="ghost"
                size="icon-sm"
                aria-label="Edit interval"
                title="Edit interval"
                (click)="edit.emit(interval())"
              >
                <ng-icon name="lucidePencil"></ng-icon>
              </button>
              <button
                hlmBtn
                variant="ghost"
                size="icon-sm"
                aria-label="Split interval"
                title="Split interval"
                [disabled]="!canMove() || !interval().start || !interval().end"
                (click)="split.emit(interval())"
              >
                <ng-icon name="lucideSquareSplitHorizontal"></ng-icon>
              </button>
              <button
                hlmBtn
                variant="ghost"
                size="icon-sm"
                aria-label="Move interval"
                title="Move interval"
                [disabled]="!canMove()"
                (click)="move.emit(interval())"
              >
                <ng-icon name="lucideArrowRightLeft"></ng-icon>
              </button>
              <button
                hlmBtn
                variant="destructive"
                size="icon-sm"
                aria-label="Delete interval"
                title="Delete interval"
                [disabled]="deletePending()"
                (click)="delete.emit(interval())"
              >
                <ng-icon name="lucideTrash2"></ng-icon>
              </button>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class ContextIntervalItemComponent {
  private readonly timeZone = inject(TimeZoneService);
  readonly interval = input.required<Interval>();
  readonly isEditing = input(false);
  readonly editStartInput = input('');
  readonly editEndInput = input('');
  readonly updatePending = input(false);
  readonly deletePending = input(false);
  readonly canMove = input(false);
  readonly readonly = input(false);

  readonly editStartInputChange = output<string>();
  readonly editEndInputChange = output<string>();
  readonly edit = output<Interval>();
  readonly save = output<Interval>();
  readonly cancel = output<void>();
  readonly move = output<Interval>();
  readonly delete = output<Interval>();
  readonly split = output<Interval>();

  getInputValue(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  intervalStartDateEqEndDate(interval: Interval): boolean {
    return this.formatDate(interval.start) === this.formatDate(interval.end);
  }

  formatTime(value: string | null): string {
    return this.timeZone.formatTime(value);
  }

  formatDate(value: string | null): string {
    return this.timeZone.formatDate(value);
  }

  parseDuration(duration: number | undefined): string {
    if (duration === undefined) {
      return '0h 0m';
    }
    return `${durationAsH(duration)}h ${durationAsM(duration)}m`;
  }
}
