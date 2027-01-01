import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideStore } from '@ngxs/store';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query-experimental';
import { contextQueryKeys } from '../../api/context/context.queries';
import { ContextIntervalListComponent } from './context-interval-list.component';

describe('ContextIntervalListComponent', () => {
  it('lets the move field shrink while keeping long destination names selectable', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(contextQueryKeys.intervalsFor('src'), [
      {
        id: 'i1',
        contextId: 'src',
        workspaceId: 'w1',
        start: '2026-12-19T10:00:00Z',
        end: '2026-12-19T11:00:00Z',
        duration: 3600000000000,
      },
    ]);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideStore([]),
        provideTanStackQuery(client),
      ],
    });
    const fixture = TestBed.createComponent(ContextIntervalListComponent);
    const name = 'Destination'.repeat(20);
    const project = { id: 'p1', name: 'Project'.repeat(20) };
    fixture.componentRef.setInput('contextId', 'src');
    fixture.componentRef.setInput('contexts', [{ id: 'dst', workspaceId: 'w1', name, project }]);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Move interval"]')?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const field = document.getElementById('move-context-search')?.closest('.ui-field');
    expect(field?.classList).toContain('min-w-0');
    const option = field?.querySelector<HTMLButtonElement>('[role="option"]');
    expect(option?.textContent).toContain(name);
    expect(option?.textContent).toContain(project.name);
    option?.click();
    expect(fixture.componentInstance.moveTargetContextId()).toBe('dst');
  });
});
