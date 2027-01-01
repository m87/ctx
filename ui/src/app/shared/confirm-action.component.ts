import { Component, OnDestroy, signal } from '@angular/core';
import { BrnAlertDialogImports } from '@spartan-ng/brain/alert-dialog';
import { HlmAlertDialogImports } from '@spartan-ng/helm/alert-dialog';

type Action = 'Delete' | 'Archive';

@Component({
  selector: 'ctx-confirm-action',
  imports: [BrnAlertDialogImports, HlmAlertDialogImports],
  host: { class: 'contents' },
  template: `
    <hlm-alert-dialog [state]="pending() ? 'open' : 'closed'" (closed)="finish(false)">
      <hlm-alert-dialog-content
        *brnAlertDialogContent="let ctx"
        class="w-[calc(100vw-2rem)] max-w-sm rounded-xl bg-card text-card-foreground"
      >
        <hlm-alert-dialog-header>
          <h3 hlmAlertDialogTitle>{{ action() }} confirmation</h3>
          <p hlmAlertDialogDescription class="wrap-anywhere">{{ message() }}</p>
        </hlm-alert-dialog-header>
        <hlm-alert-dialog-footer>
          <button hlmAlertDialogCancel (click)="finish(false)">Cancel</button>
          <button hlmAlertDialogAction variant="destructive" (click)="finish(true)">
            {{ action() }}
          </button>
        </hlm-alert-dialog-footer>
      </hlm-alert-dialog-content>
    </hlm-alert-dialog>
  `,
})
export class ConfirmActionComponent implements OnDestroy {
  readonly message = signal('');
  readonly action = signal<Action>('Delete');
  readonly pending = signal<((confirmed: boolean) => void) | null>(null);

  ask(message: string, action: Action): Promise<boolean> {
    if (this.pending()) return Promise.resolve(false);
    this.message.set(message);
    this.action.set(action);
    return new Promise((resolve) => this.pending.set(resolve));
  }

  finish(confirmed: boolean): void {
    this.pending()?.(confirmed);
    this.pending.set(null);
  }

  ngOnDestroy(): void {
    this.finish(false);
  }
}
