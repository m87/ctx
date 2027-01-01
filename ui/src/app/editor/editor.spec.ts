import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideStore, Store } from '@ngxs/store';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query-experimental';
import { createWidget } from './dashboard/dashboard-definition';
import { SelectWorkspace, WorkspaceState } from '../sidebar/workspace.state';
import {
  EditorComponent,
  DASHBOARD_COLUMN_COUNT,
  DASHBOARD_MINIMUM_ROW_COUNT,
  DASHBOARD_TYPE_OPTIONS,
  dashboardTargetId,
  dashboardsAsOptions,
  dashboardGridRowCount,
  queryPreviewSummary,
  savedQueriesAsOptions,
  selectedSavedQueryText,
} from './editor';
import { contextQueryResultAsListItems } from '../query/query-summary.component';

describe('editor helpers', () => {
  it('uses a 16 by 32 minimum dashboard grid and expands for widgets', () => {
    expect(DASHBOARD_COLUMN_COUNT).toBe(16);
    expect(DASHBOARD_MINIMUM_ROW_COUNT).toBe(32);
    expect(dashboardGridRowCount([])).toBe(32);
    expect(
      dashboardGridRowCount([
        { y: 4, height: 8 },
        { y: 30, height: 7 },
      ]),
    ).toBe(37);
  });

  it('defines workspace-wide custom and insight dashboard types', () => {
    expect(DASHBOARD_TYPE_OPTIONS.map((option) => option.value)).toEqual([
      'custom',
      'workspace',
      'project',
      'context',
      'daily',
    ]);
    expect(dashboardTargetId('workspace', 'workspace-1')).toBe('workspace-1');
    expect(dashboardTargetId('daily', 'workspace-1')).toBe('workspace-1');
    expect(dashboardTargetId('project', 'workspace-1')).toBeUndefined();
    expect(dashboardTargetId('context', 'workspace-1')).toBeUndefined();
    expect(dashboardTargetId('custom', 'workspace-1')).toBeUndefined();
  });

  it('maps saved dashboards to the dashboard selector', () => {
    expect(
      dashboardsAsOptions([
        {
          id: 'dashboard-1',
          workspaceId: 'workspace-1',
          type: 'custom',
          name: 'Focus',
          active: true,
          definition: {},
        },
        {
          id: 'dashboard-2',
          workspaceId: 'workspace-1',
          type: 'project',
          targetId: 'project-1',
          name: 'Project overview',
          active: true,
          definition: {},
        },
      ]),
    ).toEqual([
      {
        value: 'dashboard-1',
        label: 'Focus',
        description: 'Custom',
        keywords: ['custom'],
      },
      {
        value: 'dashboard-2',
        label: 'Project overview',
        description: 'Project insight',
        keywords: ['project'],
      },
    ]);
  });

  it('maps saved queries to side-panel options and resolves the selected query text', () => {
    const queries = [
      {
        id: 'query-1',
        workspaceId: 'workspace-1',
        name: 'Long meetings',
        query: 'project ~ "Meetings" and duration > 1h',
      },
    ];

    expect(savedQueriesAsOptions(queries)).toEqual([
      {
        value: 'query-1',
        label: 'Long meetings',
        description: 'project ~ "Meetings" and duration > 1h',
        keywords: ['project ~ "Meetings" and duration > 1h'],
      },
    ]);
    expect(selectedSavedQueryText(queries, 'query-1')).toBe(
      'project ~ "Meetings" and duration > 1h',
    );
    expect(selectedSavedQueryText(queries, 'missing')).toBe('');
  });

  it('summarizes query preview results', () => {
    expect(
      queryPreviewSummary({
        workspaceId: 'workspace-1',
        query: 'ignored by passthrough interpreter',
        contexts: [
          {
            id: 'context-1',
            workspaceId: 'workspace-1',
            name: 'Focus',
            status: 'stopped',
          },
        ],
        contextStats: [],
        totalDuration: 90 * 60 * 1_000_000_000,
        totalSessions: 3,
      }),
    ).toBe('1 context · 1h 30m · 3 sessions');
    expect(queryPreviewSummary(undefined)).toBe('');
  });

  it('maps query results to the context list used by daily and workspace views', () => {
    const items = contextQueryResultAsListItems({
      workspaceId: 'workspace-1',
      query: 'ignored by passthrough interpreter',
      contexts: [
        {
          id: 'context-1',
          workspaceId: 'workspace-1',
          name: 'Focus',
          project: { id: 'project-1', name: 'Ctx' },
        },
      ],
      contextStats: [
        {
          contextId: 'context-1',
          duration: 90 * 60 * 1_000_000_000,
          percentage: 75,
          intervalCount: 3,
        },
      ],
      totalDuration: 90 * 60 * 1_000_000_000,
      totalSessions: 3,
    });

    expect(items).toEqual([
      expect.objectContaining({
        id: 'context-1',
        name: 'Focus',
        duration: '1h 30m',
        durationValue: 90 * 60 * 1_000_000_000,
        percentage: 75,
        sessions: 3,
        project: { id: 'project-1', name: 'Ctx' },
      }),
    ]);
  });
});

describe('EditorComponent dashboard creation', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('keeps the form after an error, then closes it and edits the created dashboard', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideStore([WorkspaceState]),
        provideRouter([]),
        provideTanStackQuery(new QueryClient()),
      ],
    });
    const fixture = TestBed.createComponent(EditorComponent);
    const component = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(Store).dispatch(new SelectWorkspace('ws'));
    fixture.detectChanges();
    const previous = {
      id: 'previous',
      name: 'Existing',
      workspaceId: 'ws',
      type: 'custom',
      active: true,
      definition: { version: 1, widgets: [] },
    };
    await vi.waitFor(() => {
      http.expectOne({ method: 'GET', url: '/api/dashboard/?workspaceId=ws' }).flush([previous]);
    });
    component.openCreateDashboardDialog();
    fixture.detectChanges();
    const name = document.querySelector<HTMLInputElement>('#dashboard-name')!;
    name.value = 'Focus';
    name.dispatchEvent(new Event('input'));
    component.saveDashboard();
    const createRequest = () => http.expectOne({ method: 'POST', url: '/api/dashboard/' });
    const failed = await vi.waitFor(createRequest);
    fixture.detectChanges();
    expect(name.disabled).toBe(true);
    failed.flush(
      { code: 'INVALID_DASHBOARD', description: 'Name already taken' },
      { status: 400, statusText: 'Bad Request' },
    );
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelector('#dashboard-form [role=alert]')?.textContent).toContain(
        'Name already taken',
      );
    });
    expect(name.value).toBe('Focus');
    name.value = 'Focus 2';
    name.dispatchEvent(new Event('input'));
    component.saveDashboard();
    const request = await vi.waitFor(createRequest);
    fixture.detectChanges();
    expect(name.disabled).toBe(true);
    const dashboard = { ...request.request.body, id: 'created', active: true };
    request.flush(dashboard);
    await vi.waitFor(() => {
      http
        .expectOne({ method: 'GET', url: '/api/dashboard/?workspaceId=ws' })
        .flush([previous, dashboard]);
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelector('#dashboard-name')).toBeNull();
      expect(fixture.nativeElement.querySelector('.dashboard-grid-editing')).not.toBeNull();
    });
    expect(component.activeDashboardId()).toBe('created');
    expect(component.dashboardDraft()?.name).toBe('Focus 2');
    component.cancelDashboardEditing();
    component.openCreateDashboardDialog();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.querySelector<HTMLInputElement>('#dashboard-name')?.value).toBe('');
    expect(component.dashboardDraft()).toBeNull();
  });
});

describe('EditorComponent dashboard save', () => {
  const widget = createWidget('kpi', 'w2', { x: 0, y: 0, width: 4, height: 3 });
  it.each([
    { filter: 'dashboard', definition: { version: 1, query: 'label =', widgets: [] } },
    {
      filter: 'widget "w2"',
      definition: { version: 1, query: '', widgets: [{ ...widget, query: 'label =' }] },
    },
  ])(
    'displays INVALID_DASHBOARD for the $filter query and keeps the draft',
    async ({ filter, definition }) => {
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideStore([WorkspaceState]),
          provideRouter([]),
          provideTanStackQuery(new QueryClient()),
        ],
      });
      const fixture = TestBed.createComponent(EditorComponent);
      fixture.detectChanges();
      const component = fixture.componentInstance;
      component.dashboardDraft.set({
        id: 'd1',
        workspaceId: 'ws',
        name: 'Focus',
        type: 'custom',
        active: true,
        definition,
      });
      component.confirmDashboardEditing();
      const http = TestBed.inject(HttpTestingController);
      const description = `${filter} query: invalid context query: 1:8: expected value`;
      await vi.waitFor(() => {
        const request = http.expectOne({ method: 'PUT', url: '/api/dashboard/d1' });
        expect(request.request.body.definition).toEqual(definition);
        request.flush(
          { code: 'INVALID_DASHBOARD', description },
          { status: 400, statusText: 'Bad Request' },
        );
      });
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(
          (fixture.nativeElement as HTMLElement).querySelector('[role=alert].text-destructive')
            ?.textContent,
        ).toContain(description);
      });
      expect(component.dashboardDraft()?.definition).toEqual(definition);
    },
  );
});
