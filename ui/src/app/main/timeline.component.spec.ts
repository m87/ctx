import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { Store } from '@ngxs/store';
import { BrnTooltip } from '@spartan-ng/brain/tooltip';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query-experimental';
import { TimelineComponent } from './timeline.component';

describe('TimelineComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Store, useValue: { selectSignal: () => signal(null) } },
        provideTanStackQuery(new QueryClient()),
      ],
    });
  });

  it('fills the padded footer and keeps the final label and tick inside', () => {
    const fixture = TestBed.createComponent(TimelineComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const content = host.querySelector('footer > div');

    expect(content?.classList).toContain('w-full');
    expect(content?.classList).toContain('p-3');
    expect(content?.className).not.toMatch(/\bmax-w-/);

    const endMarks = Array.from(host.querySelectorAll<HTMLElement>('footer [style]')).filter(
      (mark) => mark.style.left === '100%',
    );
    expect(endMarks).toHaveLength(2);
    for (const mark of endMarks) {
      expect(mark.classList).toContain('-translate-x-full');
    }
  });

  it('names the range button for screen readers without showing a tooltip', () => {
    const fixture = TestBed.createComponent(TimelineComponent);
    fixture.detectChanges();
    const button = fixture.debugElement.query(By.css('button'));
    expect(button.providerTokens).not.toContain(BrnTooltip);
    expect(button.attributes['aria-label']).toBe('Show interval range');

    fixture.componentInstance.toggleRange();
    fixture.detectChanges();
    expect(button.attributes['aria-label']).toBe('Show full day');
  });
});
