import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideStore, Store } from '@ngxs/store';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query-experimental';
import { of, throwError } from 'rxjs';
import { QueryService } from '../../api/query/query.service';
import { SavedQueryService } from '../../api/query/saved-query.service';
import { TimeZoneService } from '../shared/time-zone.service';
import { SelectWorkspace, WorkspaceState } from '../sidebar/workspace.state';
import { QueryComponent } from './query.component';

const errors = [
  {
    code: 'INVALID_QUERY',
    description: 'invalid context query: 2:8: expected value',
    query: '\nlabel =',
  },
  {
    code: 'QUERY_TOO_LONG',
    description: 'context query exceeds 8000 characters',
    query: 'x'.repeat(8001),
  },
];

describe('QueryComponent', () => {
  function render(error: (typeof errors)[number]) {
    const failure = new HttpErrorResponse({ status: 400, error });
    const execute = vi.fn(({ query }: { query: string }) =>
      query === error.query
        ? throwError(() => failure)
        : of({
            workspaceId: 'ws',
            query,
            contexts: [],
            contextStats: [],
            totalDuration: 0,
            totalSessions: 0,
          }),
    );
    const create = vi.fn(() => throwError(() => failure));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideStore([WorkspaceState]),
        provideTanStackQuery(new QueryClient({ defaultOptions: { queries: { retry: false } } })),
        { provide: TimeZoneService, useValue: { effectiveTimeZone: () => 'Europe/Warsaw' } },
        { provide: QueryService, useValue: { execute } },
        { provide: SavedQueryService, useValue: { create } },
      ],
    });
    TestBed.inject(Store).dispatch(new SelectWorkspace('ws'));
    const fixture = TestBed.createComponent(QueryComponent);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    return { fixture, page, component: fixture.componentInstance, execute, create };
  }

  it.each(errors)('displays $code and clears it after a successful run', async (error) => {
    const { fixture, page, component, execute } = render(error);
    await vi.waitFor(() =>
      expect(execute).toHaveBeenCalledWith({
        workspaceId: 'ws',
        query: '',
        timeZone: 'Europe/Warsaw',
      }),
    );
    component.queryInput.set(error.query);
    component.runQuery();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(page.querySelector('[role=alert].text-destructive')?.textContent).toContain(
        error.description,
      );
    });
    component.queryInput.set('status = active');
    component.runQuery();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(page.textContent).toContain('No contexts match this query.');
      expect(page.querySelector('[role=alert]')).toBeNull();
    });
  });

  it.each(errors)('shows $code when saving a query', async (error) => {
    const { fixture, page, component, create } = render(error);
    component.queryInput.set(error.query);
    component.startSaving();
    component.saveName.set('Focus');
    component.saveQuery();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(page.querySelector('[role=alert]')?.textContent).toContain(error.description);
    });
    expect(create).toHaveBeenCalledWith({ workspaceId: 'ws', name: 'Focus', query: error.query });
  });
});
