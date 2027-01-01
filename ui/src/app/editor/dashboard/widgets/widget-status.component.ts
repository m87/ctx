import { Component, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCalendarOff, lucideCircleAlert, lucideSettings2 } from '@ng-icons/lucide';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { HlmEmpty } from '@spartan-ng/helm/empty';

@Component({
  selector: 'ctx-widget-status',
  imports: [NgIcon, HlmEmpty, HlmSkeletonImports],
  providers: [provideIcons({ lucideCalendarOff, lucideCircleAlert, lucideSettings2 })],
  host: { class: 'flex min-h-0 flex-1', role: 'status' },
  template: `
    @if (state() === 'loading') {
      <div class="flex w-full flex-col justify-center gap-2 overflow-hidden">
        <span class="sr-only">Loading…</span>
        <hlm-skeleton class="h-5 w-2/5" />
        <hlm-skeleton class="h-2 w-3/4" />
      </div>
    } @else {
      <div
        hlmEmpty
        class="gap-2 bg-muted/40 p-2 text-xs text-muted-foreground md:p-2"
        [class.text-destructive]="state() === 'error'"
      >
        <ng-icon
          aria-hidden="true"
          class="dashboard-status-symbol"
          [name]="
            state() === 'error'
              ? 'lucideCircleAlert'
              : state() === 'configure'
                ? 'lucideSettings2'
                : 'lucideCalendarOff'
          "
        />
        <p>{{ message() }}</p>
      </div>
    }
  `,
})
export class WidgetStatusComponent {
  readonly state = input<'loading' | 'empty' | 'error' | 'configure'>('empty');
  readonly message = input('No activity in the selected period.');
}
