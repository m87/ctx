import { inject, Injectable } from '@angular/core';
import { lastValueFrom } from 'rxjs';
import { QueryService } from './query.service';

export const queryKeys = {
  all: ['query'] as const,
  results: () => [...queryKeys.all, 'result'] as const,
  result: (workspaceId: string, query: string, timeZone: string) =>
    [...queryKeys.results(), workspaceId, query, timeZone] as const,
};

@Injectable({ providedIn: 'root' })
export class QueryQueries {
  private readonly queryService = inject(QueryService);

  result(workspaceId: string, query: string, timeZone: string, enabled = true) {
    return {
      queryKey: queryKeys.result(workspaceId, query, timeZone),
      queryFn: () => lastValueFrom(this.queryService.execute({ workspaceId, query, timeZone })),
      enabled: enabled && workspaceId.length > 0,
    };
  }
}
