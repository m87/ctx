import { TestBed } from '@angular/core/testing';
import { TimeZoneService } from '../shared/time-zone.service';
import { ContextIntervalItemComponent } from './context-interval-item.component';

function renderInterval(end: string | null, readonly = false) {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: TimeZoneService,
        useValue: {
          formatDate: (stamp: string | null) => stamp?.slice(0, 10) ?? '...',
          formatTime: (stamp: string | null) => stamp?.slice(11, 16) ?? '...',
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ContextIntervalItemComponent);
  fixture.componentRef.setInput('interval', {
    id: 'i1',
    start: '2026-12-19T10:00:00Z',
    end,
    duration: 3600000000000,
    workspaceId: 'w1',
    contextId: 'c1',
  });
  fixture.componentRef.setInput('canMove', true);
  fixture.componentRef.setInput('readonly', readonly);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('ContextIntervalItemComponent', () => {
  it('names the actions and exposes splitting for a closed interval', () => {
    const row = renderInterval('2026-12-19T11:00:00Z');
    expect(
      [...row.querySelectorAll('button')].map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Edit interval', 'Split interval', 'Move interval', 'Delete interval']);
    expect(row.querySelector('[aria-label="Split interval"]:enabled')).toBeTruthy();
  });

  it('keeps the split dialog unavailable until both endpoints are known', () => {
    const row = renderInterval(null);
    expect(row.querySelector('[aria-label="Split interval"]:disabled')).toBeTruthy();
  });

  it('hides editing actions for an archived context', () => {
    expect(renderInterval('2026-12-19T11:00:00Z', true).querySelector('button')).toBeNull();
  });
});
