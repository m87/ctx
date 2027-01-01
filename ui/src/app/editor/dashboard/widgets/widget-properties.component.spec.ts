import { TestBed } from '@angular/core/testing';
import { createWidget, DashboardWidgetType } from '../dashboard-definition';
import { WidgetPropertiesComponent } from './widget-properties.component';

function renderProperties(type: DashboardWidgetType) {
  const fixture = TestBed.createComponent(WidgetPropertiesComponent);
  const widget = createWidget(type, 'draft', { x: 0, y: 0, width: 10, height: 6 });
  const changed = vi.fn();
  fixture.componentInstance.widgetChange.subscribe(changed);
  fixture.componentRef.setInput('widget', widget);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  return { fixture, host, changed, widget };
}

describe('WidgetPropertiesComponent', () => {
  it('identifies the selection and only allows removal while editing', () => {
    const { fixture, host } = renderProperties('bar');
    expect(host.querySelector('header')?.textContent).toContain('Bar chart');
    expect(host.querySelector('header')?.textContent).toContain('10 columns × 6 rows');
    const remove = host.querySelector<HTMLButtonElement>('[aria-label="Delete widget"]');
    if (!remove) throw new Error('Missing widget removal button');
    const deleted = vi.fn();
    fixture.componentInstance.deleteRequested.subscribe(deleted);
    remove.click();
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    remove.click();
    expect(deleted).toHaveBeenCalledTimes(1);
  });

  it('updates chart visibility once per activation', () => {
    const { host, changed } = renderProperties('bar');
    const toggle = host.querySelector<HTMLButtonElement>('[role="switch"][aria-label="Show grid"]');
    if (!toggle) throw new Error('Missing grid toggle');
    toggle.click();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledWith(
      expect.objectContaining({ properties: expect.objectContaining({ showGrid: false }) }),
    );
  });

  it('shows the saved metric of every table column and supports reordering', () => {
    const { widget, host, fixture, changed } = renderProperties('table');
    if (widget.type !== 'table') throw new Error('Expected table');
    const selected = () =>
      Array.from(
        host.querySelectorAll<HTMLSelectElement>('[aria-label="Column metric"]'),
        (select) => select.value,
      );
    const metrics = widget.properties.columns.map((column) => column.metric);
    expect(selected()).toEqual(metrics);
    host.querySelector<HTMLButtonElement>('[aria-label="Move column 2 up"]')?.click();
    expect(changed).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('widget', changed.mock.lastCall?.[0]);
    fixture.detectChanges();
    expect(selected()).toEqual([metrics[1], metrics[0], ...metrics.slice(2)]);
  });
});
