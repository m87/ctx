import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Store } from '@ngxs/store';
import { LinkRulesService } from '../shared/link-rules.service';
import { ContextListItemComponent } from './context-list-item.component';

function renderContext(sessionRanges: string[]) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: Store, useValue: { dispatch: () => undefined } },
      {
        provide: LinkRulesService,
        useValue: { linkify: (text: string) => [{ text }] },
      },
    ],
  });
  const fixture = TestBed.createComponent(ContextListItemComponent);
  fixture.componentRef.setInput('item', {
    id: 'context-1',
    name: 'Research',
    project: { id: 'project-1', name: 'Website' },
    duration: '1h',
    percentage: 25,
    color: 'var(--chart-1)',
    sessions: sessionRanges.length,
    sessionRanges,
  });
  fixture.detectChanges();
  return { fixture, host: fixture.nativeElement as HTMLElement };
}

describe('ContextListItemComponent', () => {
  it('shows a single interval without a disclosure', () => {
    const { host } = renderContext(['09:00–10:00']);
    expect(host.textContent).toContain('09:00–10:00');
    expect(host.querySelector('button[aria-expanded]')).toBeNull();
  });

  it('keeps the project link in the row when many intervals expand below it', () => {
    const ranges = Array.from({ length: 80 }, () => '09:00–09:01');
    const { host, fixture } = renderContext(ranges);
    const project = host.querySelector('a[href="/project/project-1"]');
    const disclosure = host.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    expect(project?.getAttribute('aria-label')).toBe('Website');
    expect(disclosure.getAttribute('aria-expanded')).toBe('false');
    expect(host.textContent).not.toContain(ranges[0]);
    disclosure.click();
    fixture.detectChanges();
    expect(disclosure.getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelectorAll('li')).toHaveLength(ranges.length);
    expect(host.querySelector('.tracking-row li')).toBeNull();
    expect(host.querySelector('a[href="/project/project-1"]')).toBe(project);
    disclosure.click();
    fixture.detectChanges();
    expect(host.querySelector('li')).toBeNull();
  });
});
