import { BrnTooltip } from '@spartan-ng/brain/tooltip';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { SidebarStore } from './sidebar.store';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideFocus, lucidePause, lucidePlay, lucidePlus } from '@ng-icons/lucide';
import { ContextMutations } from '../../api/context/context.mutations';
import { ContextQueries } from '../../api/context/context.queries';
import { injectMutation, injectQuery } from '@tanstack/angular-query-experimental';
import { Context } from '../../api/context/context.service';
import { ProjectQueries } from '../../api/project/project.queries';
import { RouterLink } from '@angular/router';
import { Store } from '@ngxs/store';
import { LinkifiedTextComponent } from '../shared/linkified-text.component';
import { WorkspaceState } from './workspace.state';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';

@Component({
  selector: 'ctx-sidebar-context-list',
  imports: [
    HlmInputImports,
    HlmButtonImports,
    BrnTooltip,
    NgIcon,
    RouterLink,
    LinkifiedTextComponent,
    HlmSkeletonImports,
  ],
  providers: [provideIcons({ lucideFocus, lucidePause, lucidePlay, lucidePlus })],
  template: ` <div class="flex flex-col gap-0.5">
    <div class="flex items-center justify-between pl-2.5 sidebar-collapsed:hidden">
      <span class="ui-section-label">Contexts</span>
      <button
        hlmBtn
        variant="ghost"
        size="icon-sm"
        (click)="startAddContext()"
        aria-label="Add new context"
      >
        <ng-icon name="lucidePlus" class="text-muted-foreground" />
      </button>
    </div>
    @if (isAddingContext()) {
      <input
        hlmInput
        #newContextInput
        type="text"
        aria-label="Context name"
        class="h-8 bg-card text-card-foreground text-dense sidebar-collapsed:hidden"
        placeholder="Context name"
        [value]="newContextName()"
        (input)="onNewContextNameInput($event)"
        (keydown.enter)="confirmAddContext()"
        (keydown.escape)="$event.stopPropagation(); cancelAddContext()"
      />
    }
    @if (listContextsQuery.isLoading()) {
      <div class="flex flex-col gap-2 px-2 py-1" role="status">
        <span class="sr-only">Loading contexts</span>
        @for (item of contextSkeletonItems; track item) {
          <div class="h-6 flex items-center gap-2">
            <hlm-skeleton class="h-3 w-full" [class.max-w-36]="item % 2 === 0"></hlm-skeleton>
            <hlm-skeleton class="size-5 ml-auto shrink-0"></hlm-skeleton>
          </div>
        }
      </div>
    } @else {
      @for (context of contexts(); track context.id) {
        <div
          class="relative flex h-8.5 items-center gap-2.5 rounded-md pl-2.5 text-dense font-medium hover:bg-sidebar-accent/65 sidebar-collapsed:justify-center sidebar-collapsed:px-1"
          [class.text-primary]="isActiveContext(context.id)"
        >
          <a
            class="absolute inset-0 rounded-md"
            [routerLink]="['/context', context.id]"
            [attr.aria-label]="context.name"
            [brnTooltip]="context.name"
            position="right"
            [tooltipDisabled]="!sidebar.compact()"
            (click)="sidebar.closeMobile()"
          ></a>
          <ng-icon
            name="lucideFocus"
            class="shrink-0 text-base"
            [class.text-muted-foreground]="!isActiveContext(context.id)"
          />
          <span class="min-w-0 flex-1 truncate sidebar-collapsed:hidden">
            <ctx-linkified-text [text]="context.name" [values]="context" />
          </span>
          <button
            hlmBtn
            variant="ghost"
            size="icon-sm"
            type="button"
            class="relative text-muted-foreground sidebar-collapsed:hidden"
            [class.text-success]="isActiveContext(context.id)"
            [disabled]="contextOperationPending()"
            [attr.aria-busy]="pendingContextId() === context.id"
            [attr.aria-label]="(isActiveContext(context.id) ? 'Pause ' : 'Start ') + context.name"
            [title]="(isActiveContext(context.id) ? 'Pause ' : 'Start ') + context.name"
            (click)="toggleContext($event, context)"
          >
            @if (pendingContextId() === context.id) {
              <span
                class="size-3 rounded-full border-2 border-current border-t-transparent animate-spin"
                aria-hidden="true"
              ></span>
            } @else {
              <ng-icon
                [name]="isActiveContext(context.id) ? 'lucidePause' : 'lucidePlay'"
                class="text-xs pointer-events-none"
              ></ng-icon>
            }
          </button>
        </div>
      }
    }
  </div>`,
})
export class SidebarContextListComponent {
  readonly sidebar = inject(SidebarStore);
  readonly contextSkeletonItems = [0, 1, 2, 3, 4];
  private contextQueries = inject(ContextQueries);
  private contextMutations = inject(ContextMutations);
  private projectQueries = inject(ProjectQueries);
  private store = inject(Store);
  private readonly newContextInput = viewChild<ElementRef<HTMLInputElement>>('newContextInput');

  readonly selectedWorkspaceId = this.store.selectSignal(WorkspaceState.selectedWorkspaceId);
  readonly selectedProject = this.store.selectSignal(WorkspaceState.selectedProjectId);
  readonly selectedProjectId = computed(() => this.selectedProject() ?? '');

  listContextsQuery = injectQuery(() => this.contextQueries.list(this.selectedWorkspaceId()));
  selectedProjectQuery = injectQuery(() => this.projectQueries.get(this.selectedProjectId()));
  activeContextQuery = injectQuery(() => this.contextQueries.active());
  createContextMutation = injectMutation(() => this.contextMutations.create());
  switchContextMutation = injectMutation(() => this.contextMutations.switch());
  freeContextMutation = injectMutation(() => this.contextMutations.free());

  readonly contexts = computed<readonly Context[]>(() =>
    this.filterBySelectedProject(this.listContextsQuery.data() ?? []),
  );
  readonly pendingContextId = signal<string | null>(null);
  readonly contextOperationPending = computed(
    () => this.switchContextMutation.isPending() || this.freeContextMutation.isPending(),
  );
  readonly isAddingContext = signal<boolean>(false);
  readonly newContextName = signal<string>('');

  private readonly focusInputEffect = effect(() => {
    if (this.isAddingContext()) {
      this.newContextInput()?.nativeElement.focus();
    }
  });

  filterBySelectedProject(contexts: readonly Context[]): readonly Context[] {
    const selectedProjectId = this.selectedProject();
    if (!selectedProjectId) {
      return contexts.filter((context) => !context.project || !context.project.id);
    }
    return contexts.filter(
      (context) => context.project && context.project.id === selectedProjectId,
    );
  }

  startAddContext(): void {
    this.isAddingContext.set(true);
    this.newContextName.set('');
  }

  cancelAddContext(): void {
    this.isAddingContext.set(false);
    this.newContextName.set('');
  }

  onNewContextNameInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.newContextName.set(target.value);
  }

  confirmAddContext(): void {
    const name = this.newContextName().trim();
    if (!name) {
      this.cancelAddContext();
      return;
    }

    const projectId = this.selectedProjectId();
    this.createContextMutation.mutate({
      name,
      workspaceId: this.selectedWorkspaceId() ?? '',
      project: projectId
        ? {
            id: projectId,
            name: this.selectedProjectQuery.data()?.name ?? '',
          }
        : undefined,
    });
    this.cancelAddContext();
  }

  isActiveContext(contextId: string): boolean {
    return this.activeContextQuery.data()?.id === contextId;
  }

  toggleContext(event: MouseEvent, context: Context): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.contextOperationPending()) {
      return;
    }
    this.pendingContextId.set(context.id);
    if (this.isActiveContext(context.id)) {
      this.freeContextMutation.mutate(undefined, {
        onSettled: () => this.pendingContextId.set(null),
      });
      return;
    }
    this.switchContextMutation.mutate(context, {
      onSettled: () => this.pendingContextId.set(null),
    });
  }
}
