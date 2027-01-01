import { TestBed } from '@angular/core/testing';
import { WIDGET_CATALOG } from './dashboard-definition';
import { WidgetPaletteComponent } from './widget-palette.component';

describe('WidgetPaletteComponent', () => {
  it('lets a touch user add each widget without relying on drag and drop', () => {
    const fixture = TestBed.createComponent(WidgetPaletteComponent);
    fixture.componentRef.setInput('draggable', false);
    const added = vi.fn();
    fixture.componentInstance.widgetAdded.subscribe(added);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const buttons = host.querySelectorAll('button');
    expect(buttons).toHaveLength(WIDGET_CATALOG.length);
    for (const [index, entry] of WIDGET_CATALOG.entries()) {
      const button = buttons[index];
      expect(button.getAttribute('aria-label')).toBe('Add ' + entry.label + ' widget');
      button.click();
      expect(added).toHaveBeenLastCalledWith(entry.type);
    }
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    buttons[0].click();
    expect(added).toHaveBeenCalledTimes(WIDGET_CATALOG.length);
  });
});
