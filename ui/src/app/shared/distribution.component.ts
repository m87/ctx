import { Component, computed, input } from '@angular/core';
import { HlmCard } from '@spartan-ng/helm/card';

export interface DistributionItem {
  id: string;
  name: string;
  percentage: number;
  color: string;
  duration?: string;
}

export function distributionSegments(
  items: readonly DistributionItem[],
): readonly DistributionItem[] {
  if (items.length <= 6) return items;
  return [
    ...items.slice(0, 5),
    {
      id: 'other',
      name: 'Other',
      color: 'var(--muted-foreground)',
      percentage: items.slice(5).reduce((sum, item) => sum + item.percentage, 0),
    },
  ];
}

@Component({
  selector: 'ctx-distribution',
  imports: [HlmCard],
  template: `
    <section hlmCard class="gap-3 border-border/70 p-3.5 shadow-xs md:p-4.5">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-sm font-semibold tracking-tight">{{ label() }}</h2>
        <span class="text-xs tabular-nums text-muted-foreground">{{ total() }}</span>
      </div>
      @if (items().length) {
        <div class="flex h-3.5 gap-0.5 overflow-hidden rounded-md" aria-hidden="true">
          @for (item of segments(); track item.id) {
            <span [style.width.%]="item.percentage" [style.background-color]="item.color"></span>
          }
        </div>
        <ul class="flex flex-wrap gap-x-4 gap-y-1.5 text-meta">
          @for (item of segments(); track item.id) {
            <li class="flex min-w-0 items-center gap-1.5" [title]="item.name">
              <span class="size-2 shrink-0 rounded-sm" [style.background-color]="item.color"></span>
              <span class="truncate">{{ item.name }}</span>
              <span class="text-muted-foreground tabular-nums"
                >{{ item.percentage.toFixed(0) }}%</span
              >
              @if (item.duration) {
                <span class="sr-only">{{ item.duration }}</span>
              }
            </li>
          }
        </ul>
      } @else {
        <div class="h-3.5 rounded-md bg-muted"></div>
        @if (emptyMessage()) {
          <p class="text-xs text-muted-foreground">{{ emptyMessage() }}</p>
        }
      }
    </section>
  `,
})
export class DistributionComponent {
  readonly label = input('Distribution');
  readonly total = input('');
  readonly emptyMessage = input('');
  readonly items = input<readonly DistributionItem[]>([]);
  readonly segments = computed(() => distributionSegments(this.items()));
}
