import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { QueryQueries, queryKeys } from './query.queries';
import { ContextQueryResult, QueryService } from './query.service';

describe('QueryQueries', () => {
  const result: ContextQueryResult = {
    workspaceId: 'workspace-1',
    query: 'start >= 2026-03-01',
    contexts: [],
    contextStats: [],
    totalDuration: 0,
    totalSessions: 0,
  };
  let execute: ReturnType<typeof vi.fn>;
  let queries: QueryQueries;

  beforeEach(() => {
    execute = vi.fn(() => of(result));
    TestBed.configureTestingModule({
      providers: [{ provide: QueryService, useValue: { execute } }],
    });
    queries = TestBed.inject(QueryQueries);
  });

  it('keys results by workspace, query and time zone', () => {
    const options = queries.result('workspace-1', 'start >= 2026-03-01', 'Europe/Warsaw');

    expect(options.queryKey).toEqual([
      'query',
      'result',
      'workspace-1',
      'start >= 2026-03-01',
      'Europe/Warsaw',
    ]);
    expect(queryKeys.result('workspace-1', 'q', 'UTC')).not.toEqual(
      queryKeys.result('workspace-1', 'q', 'Europe/Warsaw'),
    );
  });

  it('sends the time zone with the query', async () => {
    const options = queries.result('workspace-1', 'start >= 2026-03-01', 'Europe/Warsaw');

    await expect(options.queryFn()).resolves.toEqual(result);
    expect(execute).toHaveBeenCalledWith({
      workspaceId: 'workspace-1',
      query: 'start >= 2026-03-01',
      timeZone: 'Europe/Warsaw',
    });
  });

  it('stays disabled without a workspace or when disabled explicitly', () => {
    expect(queries.result('', 'q', 'UTC').enabled).toBe(false);
    expect(queries.result('workspace-1', 'q', 'UTC', false).enabled).toBe(false);
    expect(queries.result('workspace-1', 'q', 'UTC').enabled).toBe(true);
  });
});
