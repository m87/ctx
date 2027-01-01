import { BrnTooltip } from '@spartan-ng/brain/tooltip';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { SidebarStore } from './sidebar.store';
import { Component, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeft,
  lucideCheck,
  lucideChevronRight,
  lucideFolder,
  lucidePlus,
  lucideX,
} from '@ng-icons/lucide';
import { Store } from '@ngxs/store';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmIcon } from '@spartan-ng/helm/icon';
import { ProjectQueries } from '../../api/project/project.queries';
import { injectMutation, injectQuery } from '@tanstack/angular-query-experimental';
import { ProjectMutations } from '../../api/project/project.mutations';
import { SelectProject, WorkspaceState } from './workspace.state';
import { Router, RouterLink } from '@angular/router';
import { LinkifiedTextComponent } from '../shared/linkified-text.component';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';

@Component({
  selector: 'ctx-project-widget',
  imports: [
    HlmInputImports,
    BrnTooltip,
    NgIcon,
    HlmIcon,
    HlmButtonImports,
    RouterLink,
    LinkifiedTextComponent,
    HlmSkeletonImports,
  ],
  providers: [
    provideIcons({
      lucidePlus,
      lucideArrowLeft,
      lucideCheck,
      lucideX,
      lucideFolder,
      lucideChevronRight,
    }),
  ],
  template: `
    <div class="flex flex-col gap-0.5">
      <div
        class="flex items-center justify-between gap-1 pl-2.5 sidebar-collapsed:justify-center sidebar-collapsed:px-0"
      >
        @if (selectedProjectId()) {
          <button
            hlmBtn
            size="icon-sm"
            variant="ghost"
            aria-label="Parent project"
            brnTooltip="Parent project"
            position="right"
            (click)="selectProject(projectDetailsQuery.data()?.parentId ?? '')"
          >
            <ng-icon name="lucideArrowLeft" />
          </button>
          <div
            class="relative min-w-0 flex-1 truncate text-dense font-semibold sidebar-collapsed:hidden"
          >
            @if (projectDetailsQuery.isLoading()) {
              <hlm-skeleton class="h-3.5 w-24" />
            } @else {
              <a
                class="absolute inset-0 rounded-md"
                [routerLink]="['/project', selectedProjectId()]"
                [attr.aria-label]="projectDetailsQuery.data()?.name"
                (click)="sidebar.closeMobile()"
              ></a>
              <ctx-linkified-text [text]="projectDetailsQuery.data()?.name ?? ''" />
            }
          </div>
        } @else {
          <span class="ui-section-label sidebar-collapsed:hidden">Projects</span>
        }
        <button
          hlmBtn
          variant="ghost"
          size="icon-sm"
          class="sidebar-collapsed:hidden"
          aria-label="Add project"
          [attr.aria-expanded]="newProject()"
          (click)="newProject.set(!newProject())"
        >
          <ng-icon name="lucidePlus" class="text-muted-foreground" />
        </button>
      </div>
      @if (newProject()) {
        <div class="flex items-center gap-1 sidebar-collapsed:hidden">
          <input
            hlmInput
            type="text"
            aria-label="New project name"
            placeholder="New project name"
            class="h-8 min-w-0 flex-1 px-2 text-dense bg-card text-card-foreground"
            [value]="newProjectName()"
            (input)="onNewProjectNameInput($event)"
            (keydown.enter)="createProject()"
            (keydown.escape)="$event.stopPropagation(); cancelProject()"
          />
          <button
            hlmBtn
            variant="ghost"
            size="icon-sm"
            aria-label="Create project"
            [disabled]="!newProjectName().trim() || createProjectMutation.isPending()"
            (click)="createProject()"
          >
            <ng-icon hlm name="lucideCheck" size="15px"></ng-icon>
          </button>
          <button
            hlmBtn
            variant="ghost"
            size="icon-sm"
            aria-label="Cancel"
            (click)="cancelProject()"
          >
            <ng-icon hlm name="lucideX" size="15px"></ng-icon>
          </button>
        </div>
      }

      @if (subprojectsQuery.isLoading()) {
        <div class="px-5 py-2 flex flex-col gap-4" role="status">
          <span class="sr-only">Loading projects</span>
          @for (item of projectSkeletonItems; track item) {
            <div class="flex items-center gap-2">
              <hlm-skeleton class="size-3.5 shrink-0"></hlm-skeleton>
              <hlm-skeleton class="h-3.5 w-full" [class.max-w-28]="item % 2 === 0"></hlm-skeleton>
            </div>
          }
        </div>
      } @else {
        @for (project of subprojectsQuery.data(); track project.id) {
          <div
            class="relative flex h-8.5 items-center gap-2.5 rounded-md px-2.5 text-dense font-medium hover:bg-sidebar-accent/65 sidebar-collapsed:justify-center sidebar-collapsed:px-1"
          >
            <a
              class="absolute inset-0 rounded-md"
              [routerLink]="['/project', project.id]"
              [attr.aria-label]="project.name"
              [brnTooltip]="project.name"
              position="right"
              [tooltipDisabled]="!sidebar.compact()"
              (click)="activateProject(project.id)"
            ></a>
            <ng-icon name="lucideFolder" class="shrink-0 text-base text-muted-foreground" />
            <span class="min-w-0 flex-1 truncate sidebar-collapsed:hidden"
              ><ctx-linkified-text [text]="project.name"
            /></span>
            @if (!sidebar.compact()) {
              <ng-icon name="lucideChevronRight" class="shrink-0 text-muted-foreground" />
            }
          </div>
        }
      }
    </div>
  `,
  styles: [],
})
export class ProjectWidgetComponent {
  readonly sidebar = inject(SidebarStore);
  readonly projectSkeletonItems = [0, 1, 2];
  private readonly store = inject(Store);
  private readonly projectQueries = inject(ProjectQueries);
  private readonly projectMutations = inject(ProjectMutations);
  readonly router = inject(Router);
  readonly subprojectsQuery = injectQuery(() =>
    this.projectQueries.subprojects(
      this.selectedProjectId() ?? '',
      this.selectedWorkspaceId() ?? '',
    ),
  );
  readonly projectDetailsQuery = injectQuery(() =>
    this.projectQueries.get(this.selectedProjectId() ?? ''),
  );
  readonly createProjectMutation = injectMutation(() => this.projectMutations.create());
  readonly selectedProjectId = this.store.selectSignal(WorkspaceState.selectedProjectId);
  readonly selectedWorkspaceId = this.store.selectSignal(WorkspaceState.selectedWorkspaceId);
  newProject = signal(false);
  newProjectName = signal('');

  onNewProjectNameInput(event: Event): void {
    this.newProjectName.set((event.target as HTMLInputElement).value);
  }

  createProject(): void {
    const name = this.newProjectName().trim();
    const workspaceId = this.selectedWorkspaceId();
    if (!name || !workspaceId) {
      return;
    }

    this.createProjectMutation.mutate(
      {
        id: '',
        name,
        workspaceId,
        parentId: this.selectedProjectId() ?? undefined,
      },
      {
        onSuccess: (project) => {
          this.newProject.set(false);
          this.newProjectName.set('');
          this.selectProject(project.id);
        },
      },
    );
  }

  cancelProject(): void {
    this.newProject.set(false);
    this.newProjectName.set('');
  }

  activateProject(projectId: string): void {
    this.store.dispatch(new SelectProject(projectId));
    this.sidebar.closeMobile();
  }

  selectProject(projectId: string): void {
    const normalizedProjectId = projectId || null;
    this.store.dispatch(new SelectProject(normalizedProjectId));
    void this.router.navigate(normalizedProjectId ? ['/project', normalizedProjectId] : ['/day']);
  }
}
