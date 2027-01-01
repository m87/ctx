import { Component, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DetailEditDialogComponent, EditRequest } from './detail-edit-dialog.component';
import { ProjectAssignmentDialogComponent } from './project-assignment-dialog.component';

@Component({
  imports: [DetailEditDialogComponent],
  template: `
    <ctx-detail-edit-dialog
      title="Edit project"
      subject="Website"
      [valid]="valid"
      value="New name"
      (save)="requests.push($event)"
    >
      <ng-template><input aria-label="Name" /></ng-template>
    </ctx-detail-edit-dialog>
  `,
})
class EditTestHost {
  readonly dialog = viewChild.required(DetailEditDialogComponent);
  readonly requests: EditRequest<string>[] = [];
  valid = true;
}

describe('DetailEditDialogComponent', () => {
  it('prevents duplicate submissions and closes only after the save succeeds', () => {
    const fixture = TestBed.createComponent(EditTestHost);
    fixture.detectChanges();
    const host = fixture.componentInstance;
    const dialog = host.dialog();
    dialog.open();
    fixture.detectChanges();
    dialog.submit();
    fixture.detectChanges();
    dialog.submit();
    dialog.close();
    expect(host.requests).toHaveLength(1);
    expect(host.requests[0].value).toBe('New name');
    expect(dialog.opened()).toBe(true);
    expect(dialog.pending()).toBe(true);
    host.requests[0].onSuccess();
    fixture.detectChanges();
    expect(dialog.pending()).toBe(false);
    expect(dialog.opened()).toBe(false);
  });

  it('leaves the draft open on failure and allows a retry', () => {
    const fixture = TestBed.createComponent(EditTestHost);
    fixture.detectChanges();
    const host = fixture.componentInstance;
    const dialog = host.dialog();
    dialog.open();
    dialog.submit();
    host.requests[0].onError();
    expect(dialog.opened()).toBe(true);
    expect(dialog.pending()).toBe(false);
    dialog.submit();
    expect(host.requests).toHaveLength(2);
    expect(host.requests[1].value).toBe('New name');
  });

  it('does not save invalid or cancelled changes', () => {
    const fixture = TestBed.createComponent(EditTestHost);
    fixture.componentInstance.valid = false;
    fixture.detectChanges();
    const host = fixture.componentInstance;
    const dialog = host.dialog();
    dialog.open();
    dialog.submit();
    dialog.close();
    expect(host.requests).toHaveLength(0);
    expect(dialog.opened()).toBe(false);
  });
});

describe('ProjectAssignmentDialogComponent', () => {
  it('requires an available, different parent and discards the previous selection on reopen', () => {
    const fixture = TestBed.createComponent(ProjectAssignmentDialogComponent);
    fixture.componentRef.setInput('title', 'Assign parent project');
    fixture.componentRef.setInput('subject', 'Website');
    fixture.componentRef.setInput('inputId', 'parent-project-search');
    fixture.componentRef.setInput('current', 'root');
    fixture.componentRef.setInput('options', [
      { value: 'root', label: 'Workspace root' },
      { value: 'p1', label: 'Products' },
    ]);
    fixture.detectChanges();
    const dialog = fixture.componentInstance;
    dialog.open();
    expect(dialog.valid()).toBe(false);
    dialog.target.set('deleted');
    expect(dialog.valid()).toBe(false);
    dialog.target.set('p1');
    expect(dialog.valid()).toBe(true);
    dialog.open();
    expect(dialog.target()).toBe('root');
  });
});
