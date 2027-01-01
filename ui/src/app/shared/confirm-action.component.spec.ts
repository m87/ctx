import { TestBed } from '@angular/core/testing';
import { ConfirmActionComponent } from './confirm-action.component';

describe('ConfirmActionComponent', () => {
  it('resolves once and retains the displayed message during closing', async () => {
    const fixture = TestBed.createComponent(ConfirmActionComponent);
    const dialog = fixture.componentInstance;
    const pending = dialog.ask('Delete query "Tracked"?', 'Delete');
    expect(dialog.pending()).toBeTruthy();
    expect(await dialog.ask('Archive contexts?', 'Archive')).toBe(false);
    dialog.finish(true);
    dialog.finish(false);
    expect(await pending).toBe(true);
    expect(dialog.pending()).toBeNull();
    expect(dialog.message()).toBe('Delete query "Tracked"?');
    expect(dialog.action()).toBe('Delete');
  });

  it('cancels the action if the owning screen disappears', async () => {
    const fixture = TestBed.createComponent(ConfirmActionComponent);
    const pending = fixture.componentInstance.ask('Archive context?', 'Archive');
    fixture.destroy();
    expect(await pending).toBe(false);
  });
});
