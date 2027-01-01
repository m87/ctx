import { NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  contentChild,
  input,
  output,
  signal,
  TemplateRef,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck, lucideFolder, lucidePencil } from '@ng-icons/lucide';
import { BrnDialogImports } from '@spartan-ng/brain/dialog';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';

export interface EditRequest<T> {
  value: T;
  onSuccess: () => void;
  onError: () => void;
}

@Component({
  selector: 'ctx-detail-edit-dialog',
  imports: [BrnDialogImports, HlmDialogImports, HlmButtonImports, NgIcon, NgTemplateOutlet],
  providers: [provideIcons({ lucideCheck, lucideFolder, lucidePencil })],
  host: { class: 'contents' },
  template: `
    <hlm-dialog
      [state]="opened() ? 'open' : 'closed'"
      [disableClose]="pending()"
      (closed)="close()"
    >
      <hlm-dialog-content
        *brnDialogContent
        class="flex max-h-dvh w-[calc(100vw-2rem)] min-w-0 max-w-md flex-col gap-0 overflow-hidden rounded-xl bg-card p-0 text-card-foreground sm:max-w-md"
        [class.ui-dialog-form]="!compact()"
        [showCloseButton]="!pending()"
      >
        <div
          hlmDialogHeader
          class="shrink-0 flex-row items-center gap-3 border-b px-5 py-4 pr-12 text-left"
        >
          <span
            class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
          >
            <ng-icon [name]="icon()" />
          </span>
          <div class="min-w-0">
            <h2 hlmDialogTitle>{{ title() }}</h2>
            <p hlmDialogDescription class="mt-1 truncate text-xs">{{ openedSubject() }}</p>
          </div>
        </div>
        <form
          class="flex min-h-0 flex-1 flex-col"
          [attr.aria-busy]="pending()"
          (submit)="$event.preventDefault(); submit()"
        >
          <div class="ui-pane-body grid grid-cols-1 content-start gap-4 p-5">
            <ng-container [ngTemplateOutlet]="fields()" />
            @if (state() === 'failed') {
              <p role="alert" class="ui-notice ui-notice-destructive text-xs">
                Could not save changes. Please try again.
              </p>
            }
          </div>
          <div hlmDialogFooter class="ui-footer-bar flex-row justify-end bg-muted/20 px-5">
            <button type="button" hlmBtn variant="outline" [disabled]="pending()" (click)="close()">
              Cancel
            </button>
            <button type="submit" hlmBtn [disabled]="!valid() || pending()">
              <ng-icon name="lucideCheck" />
              {{ pending() ? 'Saving…' : submitLabel() }}
            </button>
          </div>
        </form>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class DetailEditDialogComponent<T> {
  readonly fields = contentChild.required(TemplateRef);
  readonly title = input.required<string>();
  readonly subject = input.required<string>();
  readonly compact = input(false);
  readonly openedSubject = signal('');
  readonly icon = input<'lucideFolder' | 'lucidePencil'>('lucidePencil');
  readonly submitLabel = input('Save changes');
  readonly valid = input.required<boolean>();
  readonly value = input.required<T>();
  readonly save = output<EditRequest<T>>();

  readonly opened = signal(false);
  readonly state = signal<'idle' | 'saving' | 'failed' | 'saved'>('idle');
  readonly pending = computed(() => this.state() === 'saving');

  constructor() {
    afterRenderEffect(() => {
      if (this.state() === 'saved') this.close();
    });
  }

  open(): void {
    if (this.opened()) return;
    this.openedSubject.set(this.subject());
    this.state.set('idle');
    this.opened.set(true);
  }

  close(): void {
    if (!this.pending()) this.opened.set(false);
  }

  submit(): void {
    if (!this.opened() || !this.valid() || this.pending() || this.state() === 'saved') return;
    this.state.set('saving');
    this.save.emit({
      value: this.value(),
      onError: () => this.state.set('failed'),
      onSuccess: () => this.state.set('saved'),
    });
  }
}
