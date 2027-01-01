import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query-experimental';
import { vi } from 'vitest';
import { SettingsQueries } from '../../api/settings/settings.queries';
import { TimeZoneService } from '../shared/time-zone.service';
import { DateNavigationComponent } from './date-navigation.component';

function renderDate(day: string) {
  const today = signal('2026-12-31');
  const navigate = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideTanStackQuery(new QueryClient()),
      { provide: Router, useValue: { navigate } },
      { provide: TimeZoneService, useValue: { today } },
      {
        provide: SettingsQueries,
        useValue: { settings: () => ({ queryKey: ['settings'], enabled: false }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(DateNavigationComponent);
  fixture.componentRef.setInput('day', day);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const buttons = () => Array.from(host.querySelectorAll('button'));
  const actions = () =>
    buttons().map((button) => button.getAttribute('aria-label') ?? button.textContent.trim());
  return { fixture, navigate, today, buttons, actions };
}

describe('DateNavigationComponent', () => {
  it('only offers Today within the selector when the current day differs in the chosen zone', () => {
    const { fixture, today, actions, buttons, navigate } = renderDate('2026-12-31');
    expect(actions()).toEqual(['Previous day', 'Select date', 'Next day']);
    today.set('2027-01-01');
    fixture.detectChanges();
    expect(actions()).toEqual(['Previous day', 'Select date', 'Today', 'Next day']);
    expect(buttons()[2].parentElement?.querySelector('hlm-date-picker')).toBeTruthy();
    buttons()[2].click();
    expect(navigate).toHaveBeenCalledWith(['/day', '2027-01-01']);
    fixture.componentRef.setInput('day', '2027-01-01');
    fixture.detectChanges();
    expect(actions()).not.toContain('Today');
    expect(buttons()[1].textContent).toContain('1 Jan 2027');
  });

  it('moves one calendar day in either direction and ignores a cleared selection', () => {
    const { fixture, navigate, buttons } = renderDate('2027-01-01');
    buttons()[0].click();
    expect(navigate).toHaveBeenCalledWith(['/day', '2026-12-31']);
    buttons().at(-1)?.click();
    expect(navigate).toHaveBeenCalledWith(['/day', '2027-01-02']);
    fixture.componentInstance.navigateToDate(undefined);
    expect(navigate).toHaveBeenCalledTimes(2);
  });
});
