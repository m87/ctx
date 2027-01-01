import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideStore } from '@ngxs/store';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query-experimental';
import { SidebarComponent } from './sidebar';
import { WorkspaceState } from './workspace.state';

describe('SidebarComponent', () => {
  it('hides both item lists as a whole in the collapsed sidebar and keeps primary navigation', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideStore([WorkspaceState]),
        provideTanStackQuery(new QueryClient({ defaultOptions: { queries: { enabled: false } } })),
      ],
    });
    const fixture = TestBed.createComponent(SidebarComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('ctx-project-widget')?.classList).toContain(
      'sidebar-collapsed:hidden',
    );
    expect(host.querySelector('ctx-sidebar-context-list')?.classList).toContain(
      'sidebar-collapsed:hidden',
    );
    expect(host.querySelector('nav')?.classList).not.toContain('sidebar-collapsed:hidden');
  });
});
