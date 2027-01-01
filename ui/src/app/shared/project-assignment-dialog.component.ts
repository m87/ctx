import { Component, computed, input, output, signal, viewChild } from '@angular/core';
import { DetailEditDialogComponent, EditRequest } from './detail-edit-dialog.component';
import { SearchSelectComponent, SearchSelectOption } from './search-select.component';

@Component({
  selector: 'ctx-project-assignment-dialog',
  imports: [DetailEditDialogComponent, SearchSelectComponent],
  host: { class: 'contents' },
  template: `
    <ctx-detail-edit-dialog
      #dialog
      icon="lucideFolder"
      [title]="title()"
      [subject]="subject()"
      submitLabel="Save assignment"
      [valid]="valid()"
      [value]="target()"
      (save)="save.emit($event)"
    >
      <ng-template>
        <ctx-search-select
          [inputId]="inputId()"
          [ariaLabel]="title()"
          searchPlaceholder="Search projects…"
          emptyText="No matching projects"
          [options]="options()"
          [value]="target()"
          [disabled]="dialog.pending()"
          (selectionChange)="target.set($event)"
        />
      </ng-template>
    </ctx-detail-edit-dialog>
  `,
})
export class ProjectAssignmentDialogComponent {
  private readonly dialog = viewChild.required(DetailEditDialogComponent);
  readonly inputId = input.required<string>();
  readonly title = input.required<string>();
  readonly subject = input.required<string>();
  readonly options = input.required<readonly SearchSelectOption[]>();
  readonly current = input.required<string>();
  readonly save = output<EditRequest<string>>();
  readonly target = signal('');
  readonly valid = computed(
    () =>
      this.target() !== this.current() &&
      this.options().some((option) => option.value === this.target()),
  );

  open(): void {
    this.target.set(this.current());
    this.dialog().open();
  }
}
