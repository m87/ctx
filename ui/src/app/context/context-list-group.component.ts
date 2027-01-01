import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronDown, lucideLayers } from '@ng-icons/lucide';
import { Component, input, output, signal } from '@angular/core';
import { LinkifiedTextComponent } from '../shared/linkified-text.component';
import { ContextListGroupItemComponent } from './context-list-group-item.component';
import { ContextListItem } from './context-list-item.component';

export interface ContextListGroup {
  id: string;
  name: string;
  duration: string;
  percentage: number;
  color: string;
  sessions: number;
  groupedCount: number;
  items: readonly ContextListItem[];
}

@Component({
  selector: 'ctx-context-list-group',
  providers: [provideIcons({ lucideChevronDown, lucideLayers })],
  imports: [NgIcon, ContextListGroupItemComponent, LinkifiedTextComponent],
  template: `
    <div>
      <div class="tracking-columns tracking-row">
        <button
          type="button"
          class="tracking-link"
          [attr.aria-label]="expanded() ? 'Hide smaller contexts' : 'Show smaller contexts'"
          [attr.aria-expanded]="expanded()"
          (click)="toggle()"
        ></button>
        <div class="flex min-w-0 items-center gap-3">
          <span class="tracking-symbol"><ng-icon name="lucideLayers" /></span>
          <div class="min-w-0">
            <div class="truncate font-medium"><ctx-linkified-text [text]="group().name" /></div>
            <div class="text-xs text-muted-foreground">
              {{ group().groupedCount }} {{ group().groupedCount === 1 ? 'context' : 'contexts' }}
            </div>
          </div>
        </div>
        <span class="hidden text-center text-xs text-muted-foreground @2xl:block">{{
          group().sessions
        }}</span>
        <div class="hidden items-center gap-3 text-xs text-muted-foreground @2xl:flex">
          <div class="h-1.5 flex-1 rounded-full bg-muted">
            <div
              class="h-full rounded-full"
              [style.width.%]="boundedPercentage(group().percentage)"
              [style.background-color]="group().color"
            ></div>
          </div>
          <span class="w-12 text-right"
            >{{ boundedPercentage(group().percentage).toFixed(1) }}%</span
          >
        </div>
        <span class="text-right font-semibold">{{ group().duration }}</span>
        <ng-icon
          name="lucideChevronDown"
          class="justify-self-center text-muted-foreground transition-transform"
          [class.rotate-180]="expanded()"
        />
      </div>
      @if (expanded()) {
        @for (item of group().items; track item.id) {
          <ctx-context-list-group-item
            [item]="item"
            [active]="activeContextId() === item.id"
            [startPending]="pendingContextId() === item.id"
            [startDisabled]="startDisabled()"
            (start)="start.emit($event)"
          ></ctx-context-list-group-item>
        }
      }
    </div>
  `,
})
export class ContextListGroupComponent {
  readonly group = input.required<ContextListGroup>();
  readonly activeContextId = input<string | null>(null);
  readonly pendingContextId = input<string | null>(null);
  readonly startDisabled = input(false);
  readonly start = output<ContextListItem>();
  readonly expanded = signal(false);

  toggle(): void {
    this.expanded.update((expanded) => !expanded);
  }

  boundedPercentage(value: number): number {
    if (!Number.isFinite(value)) {
      return 0;
    }
    return Math.min(100, Math.max(0, value));
  }
}
