import { EditRequest } from '../shared/detail-edit-dialog.component';
import { Component, computed, inject, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChevronRight,
  lucideFocus,
  lucideFolder,
  lucidePencil,
  lucideTrash2,
} from '@ng-icons/lucide';
import { BrnTabs, BrnTabsContent, BrnTabsList, BrnTabsTrigger } from '@spartan-ng/brain/tabs';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { injectMutation, injectQuery } from '@tanstack/angular-query-experimental';
import { map } from 'rxjs';
import { Store } from '@ngxs/store';
import { ProjectMutations } from '../../api/project/project.mutations';
import { ProjectQueries } from '../../api/project/project.queries';
import { ConfirmActionComponent } from '../shared/confirm-action.component';
import { NameComponent, NameSaveValue } from '../shared/name.component';
import { QueryErrorStateComponent } from '../shared/query-error-state.component';
import { SelectProject } from '../sidebar/workspace.state';
import { LinkifiedTextComponent } from '../shared/linkified-text.component';
import { colorHash } from '../utils';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { DashboardSlotComponent } from '../dashboard/dashboard-slot.component';
import { ProjectAssignmentDialogComponent } from '../shared/project-assignment-dialog.component';
import { SearchSelectOption } from '../shared/search-select.component';

const WORKSPACE_ROOT_VALUE = '__workspace_root__';

@Component({
  selector: 'ctx-project',
  imports: [
    BrnTabs,
    BrnTabsList,
    BrnTabsTrigger,
    BrnTabsContent,
    HlmBadge,
    ConfirmActionComponent,
    NameComponent,
    NgIcon,
    HlmButtonImports,
    QueryErrorStateComponent,
    RouterLink,
    LinkifiedTextComponent,
    DashboardSlotComponent,
    HlmSkeletonImports,
    ProjectAssignmentDialogComponent,
  ],
  providers: [
    provideIcons({
      lucideTrash2,
      lucideFocus,
      lucideFolder,
      lucideChevronRight,
      lucidePencil,
    }),
  ],
  template: `
    <ctx-confirm-action />
    <div class="ui-pane @container gap-4 overflow-y-auto p-4 md:gap-5 md:p-6">
      @if (showProjectError()) {
        <ctx-query-error-state
          class="flex-1 min-h-0"
          [error]="projectDetailsQuery.error()"
          [paused]="projectDetailsQuery.isPaused()"
          resourceName="project"
          [retrying]="projectDetailsQuery.isFetching()"
          (retry)="retryProject()"
        ></ctx-query-error-state>
      } @else if (projectDetailsQuery.isLoading()) {
        <div class="w-full flex-1 min-h-0" role="status" aria-label="Loading project">
          <span class="sr-only">Loading project</span>
          <div class="flex justify-between gap-4 mb-5">
            <div class="flex-1">
              <hlm-skeleton class="h-2.5 w-14 mb-2"></hlm-skeleton>
              <hlm-skeleton class="h-7 w-52"></hlm-skeleton>
            </div>
            <hlm-skeleton class="size-9 mt-5"></hlm-skeleton>
          </div>
          <hlm-skeleton class="h-14 w-full mb-6"></hlm-skeleton>
          <hlm-skeleton class="h-2.5 w-20 mb-2"></hlm-skeleton>
          <div class="flex flex-col gap-2 mb-6">
            @for (item of listSkeletonItems; track item) {
              <hlm-skeleton class="h-12 w-full"></hlm-skeleton>
            }
          </div>
          <hlm-skeleton class="h-2.5 w-16 mb-2"></hlm-skeleton>
          <div class="flex flex-col gap-2">
            @for (item of listSkeletonItems; track item) {
              <hlm-skeleton class="h-12 w-full"></hlm-skeleton>
            }
          </div>
        </div>
      } @else if (project(); as currentProject) {
        <div class="ui-page-header shrink-0 flex-row items-start gap-2 px-0 sm:items-start">
          <ctx-name
            class="min-w-0 flex-1"
            label="Project"
            [name]="currentProject.name"
            [showDescription]="false"
            namePlaceholder="Project name"
            [savePending]="updateProjectMutation.isPending()"
            (save)="saveProjectName($event)"
          ></ctx-name>

          <div class="flex items-center pt-5">
            <button
              hlmBtn
              variant="destructive"
              size="icon"
              aria-label="Delete project"
              title="Delete"
              [disabled]="deleteProjectMutation.isPending()"
              (click)="deleteProject()"
            >
              <ng-icon name="lucideTrash2"></ng-icon>
            </button>
          </div>
        </div>

        <div brnTabs="overview" #tabs="brnTabs" class="flex w-full flex-col gap-4">
          <div class="ui-tablist" brnTabsList aria-label="Project view">
            <button brnTabsTrigger="overview" class="ui-tab">Overview</button>
            <button brnTabsTrigger="insights" class="ui-tab">Insights</button>
          </div>
          <div
            brnTabsContent="overview"
            class="flex w-full flex-col gap-4 rounded-lg focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            @if (tabs.activeTab() === 'overview') {
              @if (currentProject.parentId && allProjectsQuery.isLoading()) {
                <hlm-skeleton class="h-16 w-full"></hlm-skeleton>
              } @else if (parentProject(); as parent) {
                <div class="tracking-list">
                  <div class="tracking-row tracking-detail">
                    <a
                      class="tracking-link"
                      [routerLink]="['/project', parent.id]"
                      [attr.aria-label]="parent.name"
                      (click)="selectProject(parent.id)"
                    ></a>
                    <span class="tracking-symbol"><ng-icon name="lucideFolder" /></span>
                    <ctx-name
                      class="min-w-0 flex-1"
                      label="Parent project"
                      [name]="parent.name"
                      [showDescription]="false"
                      [readonly]="true"
                      [compact]="true"
                    ></ctx-name>
                    <button
                      type="button"
                      hlmBtn
                      variant="outline"
                      size="icon-sm"
                      class="relative"
                      aria-label="Change parent project"
                      title="Change parent project"
                      aria-haspopup="dialog"
                      (click)="assignment.open()"
                    >
                      <ng-icon name="lucidePencil"></ng-icon>
                    </button>
                    <ng-icon
                      name="lucideChevronRight"
                      class="text-sm shrink-0 text-muted-foreground/70"
                    ></ng-icon>
                  </div>
                </div>
              } @else {
                <button
                  type="button"
                  class="ui-add-slot w-fit px-3"
                  aria-haspopup="dialog"
                  (click)="assignment.open()"
                >
                  <ng-icon name="lucideFolder"></ng-icon>
                  <span>Assign parent project</span>
                </button>
              }

              <div class="flex w-full flex-col gap-5 pb-2">
                <section>
                  <div class="ui-section-label mb-2">Subprojects</div>
                  @if (projectSubprojectsQuery.isLoading()) {
                    <div class="flex flex-col gap-2" role="status">
                      <span class="sr-only">Loading subprojects</span>
                      @for (item of listSkeletonItems; track item) {
                        <hlm-skeleton class="h-12 w-full"></hlm-skeleton>
                      }
                    </div>
                  } @else if ((projectSubprojectsQuery.data() ?? []).length > 0) {
                    <div class="tracking-list">
                      @for (
                        subproject of projectSubprojectsQuery.data() ?? [];
                        track subproject.id
                      ) {
                        <div class="tracking-row tracking-detail">
                          <a
                            class="tracking-link"
                            [routerLink]="['/project', subproject.id]"
                            [attr.aria-label]="subproject.name"
                            (click)="selectProject(subproject.id)"
                          ></a>
                          <div class="flex min-w-0 flex-1 items-center gap-3">
                            <span class="tracking-symbol"><ng-icon name="lucideFolder" /></span>
                            <span class="font-medium min-w-0 flex-1 truncate">
                              <ctx-linkified-text [text]="subproject.name" />
                            </span>
                            <ng-icon
                              name="lucideChevronRight"
                              class="text-sm shrink-0 text-muted-foreground/70"
                            ></ng-icon>
                          </div>
                        </div>
                      }
                    </div>
                  } @else {
                    <p class="ui-empty-state">No subprojects.</p>
                  }
                </section>

                <section>
                  <div class="ui-section-label mb-2">Contexts</div>
                  @if (projectContextsQuery.isLoading()) {
                    <div class="flex flex-col gap-2" role="status">
                      <span class="sr-only">Loading project contexts</span>
                      @for (item of listSkeletonItems; track item) {
                        <hlm-skeleton class="h-12 w-full"></hlm-skeleton>
                      }
                    </div>
                  } @else if ((projectContextsQuery.data() ?? []).length > 0) {
                    <div class="tracking-list">
                      @for (context of projectContextsQuery.data() ?? []; track context.id) {
                        <div class="tracking-row tracking-detail">
                          <a
                            class="tracking-link"
                            [routerLink]="['/context', context.id]"
                            [attr.aria-label]="context.name"
                          ></a>
                          <div class="flex min-w-0 flex-1 items-center gap-3">
                            <span class="tracking-symbol"><ng-icon name="lucideFocus" /></span>
                            <span class="font-medium min-w-0 flex-1 truncate">
                              <ctx-linkified-text [text]="context.name" [values]="context" />
                            </span>
                            @if (context.archived) {
                              <span hlmBadge variant="outline" class="text-muted-foreground">
                                Archived
                              </span>
                            }
                            <ng-icon
                              name="lucideChevronRight"
                              class="text-sm shrink-0 text-muted-foreground/70"
                            ></ng-icon>
                          </div>
                        </div>
                      }
                    </div>
                  } @else {
                    <p class="ui-empty-state">No contexts.</p>
                  }
                </section>
              </div>
            }
          </div>
          <div
            brnTabsContent="insights"
            class="w-full rounded-lg focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            @if (tabs.activeTab() === 'insights') {
              <ctx-dashboard-slot
                [workspaceId]="currentProject.workspaceId"
                type="project"
                [scope]="{ projectId: currentProject.id }"
              />
            }
          </div>
        </div>
        <ctx-project-assignment-dialog
          #assignment
          title="Assign parent project"
          [subject]="currentProject.name"
          inputId="parent-project-search"
          [options]="parentProjectSelectOptions()"
          [current]="currentProject.parentId || workspaceRootValue"
          (save)="assignParentProject($event)"
        />
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
      max-width: 1000px;
      height: 100%;
      min-height: 0;
    }
  `,
})
export class ProjectComponent {
  readonly listSkeletonItems = [0, 1, 2];
  private readonly confirm = viewChild.required(ConfirmActionComponent);
  private readonly projectQueries = inject(ProjectQueries);
  private readonly projectMutations = inject(ProjectMutations);
  private readonly activeRoute = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly store = inject(Store);

  readonly projectId = toSignal(
    this.activeRoute.paramMap.pipe(map((params) => params.get('id') ?? '')),
    { initialValue: '' },
  );
  readonly selectedWorkspaceId = this.store.selectSignal(
    (state) => state.workspace.selectedWorkspaceId,
  );
  readonly projectDetailsQuery = injectQuery(() => this.projectQueries.get(this.projectId()));
  readonly projectWorkspaceId = computed(
    () => this.projectDetailsQuery.data()?.workspaceId ?? this.selectedWorkspaceId() ?? '',
  );
  readonly allProjectsQuery = injectQuery(() => this.projectQueries.all(this.projectWorkspaceId()));
  readonly updateProjectMutation = injectMutation(() => this.projectMutations.update());
  readonly deleteProjectMutation = injectMutation(() => this.projectMutations.delete());
  readonly projectContextsQuery = injectQuery(() => this.projectQueries.contexts(this.projectId()));
  readonly projectSubprojectsQuery = injectQuery(() =>
    this.projectQueries.subprojects(this.projectId(), this.projectWorkspaceId()),
  );
  readonly project = computed(() => this.projectDetailsQuery.data() ?? null);
  readonly parentProject = computed(() => {
    const parentId = this.project()?.parentId;
    return parentId
      ? ((this.allProjectsQuery.data() ?? []).find((project) => project.id === parentId) ?? null)
      : null;
  });
  readonly availableParentProjects = computed(() => {
    const currentProjectId = this.projectId();
    const projects = this.allProjectsQuery.data() ?? [];
    const projectsById = new Map(projects.map((project) => [project.id, project]));

    return projects.filter((candidate) => {
      if (candidate.id === currentProjectId) {
        return false;
      }

      const visited = new Set<string>();
      let ancestorId = candidate.parentId;
      while (ancestorId) {
        if (ancestorId === currentProjectId) {
          return false;
        }
        if (visited.has(ancestorId)) {
          return false;
        }
        visited.add(ancestorId);
        ancestorId = projectsById.get(ancestorId)?.parentId;
      }
      return true;
    });
  });
  readonly parentProjectSelectOptions = computed<SearchSelectOption[]>(() => [
    {
      value: WORKSPACE_ROOT_VALUE,
      label: 'Workspace root',
      color: 'var(--muted-foreground)',
      description: 'No parent project',
    },
    ...this.availableParentProjects().map((project) => ({
      value: project.id,
      label: project.name,
      color: colorHash(project.id),
    })),
  ]);
  readonly workspaceRootValue = WORKSPACE_ROOT_VALUE;
  readonly showProjectError = computed(
    () =>
      this.projectDetailsQuery.data() === undefined &&
      (this.projectDetailsQuery.isError() || this.projectDetailsQuery.isPaused()),
  );

  saveProjectName({ value, ...callbacks }: EditRequest<NameSaveValue>): void {
    const project = this.project();
    if (!project) {
      callbacks.onError();
      return;
    }

    this.updateProjectMutation.mutate(
      {
        ...project,
        name: value.name,
      },
      callbacks,
    );
  }

  assignParentProject({ value, ...callbacks }: EditRequest<string>): void {
    const project = this.project();
    if (!project || !this.parentProjectSelectOptions().some((option) => option.value === value)) {
      callbacks.onError();
      return;
    }

    this.updateProjectMutation.mutate(
      { ...project, parentId: value === WORKSPACE_ROOT_VALUE ? undefined : value },
      callbacks,
    );
  }

  async deleteProject(): Promise<void> {
    const project = this.project();
    if (!project) {
      return;
    }

    if (
      !(await this.confirm().ask(`Delete project "${project.name}"?`, 'Delete')) ||
      this.project()?.id !== project.id
    ) {
      return;
    }

    this.deleteProjectMutation.mutate(project, {
      onSuccess: () => {
        const parentId = project.parentId ?? null;
        this.store.dispatch(new SelectProject(parentId));
        void this.router.navigate(parentId ? ['/project', parentId] : ['/day']);
      },
    });
  }

  selectProject(projectId: string): void {
    this.store.dispatch(new SelectProject(projectId));
  }

  retryProject(): void {
    void this.projectDetailsQuery.refetch();
  }
}
