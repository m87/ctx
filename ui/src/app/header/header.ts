import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  viewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideClock3,
  lucideFolder,
  lucideHistory,
  lucidePause,
  lucidePlus,
  lucideSearch,
  lucideX,
} from '@ng-icons/lucide';
import { HlmKbd } from '@spartan-ng/helm/kbd';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { SidebarStore } from '../sidebar/sidebar.store';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { injectMutation, injectQuery } from '@tanstack/angular-query-experimental';
import {
  Context,
  ContextService,
  ContextStats,
  ProjectMetadata,
} from '../../api/context/context.service';
import { ContextQueries } from '../../api/context/context.queries';
import { ContextMutations } from '../../api/context/context.mutations';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { catchError, filter, forkJoin, map, of, startWith, switchMap } from 'rxjs';
import { ProjectQueries } from '../../api/project/project.queries';
import { Project } from '../../api/project/project.service';
import { Store } from '@ngxs/store';
import { WorkspaceState } from '../sidebar/workspace.state';
import { IntervalQueries } from '../../api/interval/interval.queries';
import { TimeZoneService } from '../shared/time-zone.service';
import { SearchProjectBadgeComponent } from './search-project-badge.component';
import { parseProjectPicker } from './search-project-picker';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';

@Component({
  selector: 'ctx-header',
  imports: [
    NgIcon,
    HlmInputImports,
    HlmKbd,
    HlmButtonImports,
    RouterLink,
    SearchProjectBadgeComponent,
    HlmSkeletonImports,
  ],
  providers: [
    provideIcons({
      lucideSearch,
      lucidePause,
      lucideX,
      lucidePlus,
      lucideClock3,
      lucideHistory,
      lucideFolder,
    }),
  ],
  host: {
    '(document:keydown.control.k)': 'focusSearch($event)',
    '(document:keydown.meta.k)': 'focusSearch($event)',
  },
  template: `
    <header
      class="relative flex h-13 items-center justify-between gap-2 border-b bg-card px-3.5 text-card-foreground md:h-15 md:gap-3 md:px-7"
    >
      <button
        hlmBtn
        variant="outline"
        size="icon-sm"
        class="md:hidden"
        aria-label="Open search"
        (click)="focusSearch()"
      >
        <ng-icon name="lucideSearch" />
      </button>
      <div
        class="absolute inset-x-3 top-full z-30 mt-1 flex-1 items-center rounded-lg max-md:shadow-sm md:relative md:inset-auto md:mt-0 md:flex md:max-w-120"
        [class.hidden]="!mobileSearchOpen()"
      >
        <ng-icon
          name="lucideSearch"
          class="absolute left-3 top-2.5 text-base text-muted-foreground pointer-events-none"
        />
        <input
          hlmInput
          #searchInput
          type="text"
          placeholder="Search or create context…"
          aria-label="Search or create context"
          aria-keyshortcuts="Control+k Meta+k"
          role="combobox"
          aria-autocomplete="list"
          autocomplete="off"
          [attr.aria-expanded]="showSuggestions()"
          [attr.aria-controls]="showSuggestions() ? 'context-suggestions' : null"
          [attr.aria-activedescendant]="
            activeSuggestionIndex() >= 0 ? 'suggestion-' + activeSuggestionIndex() : null
          "
          class="h-9 w-full min-w-0 bg-background pl-9 pr-10 text-dense text-foreground md:pr-16"
          [value]="searchTerm()"
          (input)="onSearchInput($event)"
          (focus)="onSearchFocus()"
          (blur)="onSearchBlur()"
          (keydown)="onSearchKeydown($event)"
        />
        <kbd hlmKbd class="absolute right-2 hidden text-meta md:inline-flex">Ctrl K</kbd>
        <button
          hlmBtn
          variant="ghost"
          size="icon-sm"
          class="absolute top-0.5 right-1 md:hidden"
          (click)="closeMobileSearch()"
          aria-label="Close search"
        >
          <ng-icon name="lucideX" />
        </button>
        @if (showSuggestions()) {
          <div
            id="context-suggestions"
            role="listbox"
            aria-label="Context suggestions"
            class="ui-panel ui-panel-list absolute top-full inset-x-0 mt-1 max-h-72 overflow-y-auto"
          >
            @if (projectCreationSuggestion(); as project) {
              <button
                type="button"
                tabindex="-1"
                role="option"
                class="ui-option text-xs mb-1"
                [id]="'suggestion-' + 0"
                [attr.aria-selected]="activeSuggestionIndex() === 0"
                [class.is-selected]="activeSuggestionIndex() === 0"
                [class.text-foreground]="activeSuggestionIndex() === 0"
                [class.text-muted-foreground]="activeSuggestionIndex() !== 0"
                (mouseenter)="setActiveSuggestionIndex(0)"
                (mousedown)="$event.preventDefault()"
                (click)="createContextFromTerm(searchTerm().trim(), project)"
              >
                <ng-icon name="lucidePlus" class="text-xs shrink-0"></ng-icon>
                <span class="min-w-0 flex-1 truncate font-medium">{{ searchTerm().trim() }}</span>
                <span
                  class="max-w-40 shrink-0 inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-caption text-primary"
                >
                  <ng-icon name="lucideFolder" class="shrink-0 text-caption"></ng-icon>
                  <span class="truncate">{{ project.name }}</span>
                </span>
              </button>
              <button
                type="button"
                tabindex="-1"
                role="option"
                class="ui-option text-xs mb-1"
                [id]="'suggestion-' + 1"
                [attr.aria-selected]="activeSuggestionIndex() === 1"
                [class.is-selected]="activeSuggestionIndex() === 1"
                [class.text-foreground]="activeSuggestionIndex() === 1"
                [class.text-muted-foreground]="activeSuggestionIndex() !== 1"
                (mouseenter)="setActiveSuggestionIndex(1)"
                (mousedown)="$event.preventDefault()"
                (click)="createContextFromTerm(searchTerm().trim(), null)"
              >
                <ng-icon name="lucidePlus" class="text-xs shrink-0"></ng-icon>
                <span class="min-w-0 flex-1 truncate font-medium">{{ searchTerm().trim() }}</span>
                <span class="shrink-0 text-caption text-muted-foreground">Workspace</span>
              </button>
            } @else if (!projectPickerMode()) {
              <button
                type="button"
                tabindex="-1"
                role="option"
                class="ui-option text-xs mb-1"
                [id]="'suggestion-' + 0"
                [attr.aria-selected]="activeSuggestionIndex() === 0"
                [class.is-selected]="activeSuggestionIndex() === 0"
                [class.text-foreground]="activeSuggestionIndex() === 0"
                [class.text-muted-foreground]="activeSuggestionIndex() !== 0"
                (mouseenter)="setActiveSuggestionIndex(0)"
                (mousedown)="$event.preventDefault()"
                (click)="createContextFromTerm(searchTerm().trim(), null)"
              >
                <ng-icon name="lucidePlus" class="text-xs shrink-0"></ng-icon>
                <span class="min-w-0 flex-1 truncate font-medium">{{ searchTerm().trim() }}</span>
                <span class="shrink-0 text-caption text-muted-foreground">Workspace</span>
              </button>
            }

            @if (matchedProjects().length > 0) {
              <div
                class="px-2 pt-1 pb-1 text-caption uppercase tracking-label text-muted-foreground"
              >
                Project for context
              </div>
            }
            @for (project of matchedProjects(); track project.id) {
              <button
                type="button"
                tabindex="-1"
                role="option"
                class="ui-option flex-wrap justify-between gap-1 text-xs sm:flex-nowrap sm:gap-3"
                [id]="'suggestion-' + projectSuggestionIndex(project.id)"
                [attr.aria-selected]="
                  activeSuggestionIndex() === projectSuggestionIndex(project.id)
                "
                [class.is-selected]="activeSuggestionIndex() === projectSuggestionIndex(project.id)"
                [class.text-foreground]="
                  activeSuggestionIndex() === projectSuggestionIndex(project.id)
                "
                [class.text-muted-foreground]="
                  activeSuggestionIndex() !== projectSuggestionIndex(project.id)
                "
                (mouseenter)="setActiveSuggestionIndex(projectSuggestionIndex(project.id))"
                (mousedown)="$event.preventDefault()"
                (click)="selectProjectSuggestion($event, project)"
              >
                <span class="min-w-0 flex items-center gap-1.5">
                  <ng-icon name="lucideFolder" class="shrink-0 text-meta"></ng-icon>
                  <span class="truncate">{{ project.name }}</span>
                </span>
                <span class="shrink-0 text-caption text-muted-foreground">Project</span>
              </button>
            }

            @if (dayMatchedContexts().length > 0) {
              <div
                class="px-2 pt-1 pb-1 text-caption uppercase tracking-label text-muted-foreground"
              >
                {{ daySectionLabel() }}
              </div>
            }
            @for (context of dayMatchedContexts(); track context.id) {
              <button
                type="button"
                tabindex="-1"
                role="option"
                class="ui-option flex-wrap justify-between gap-1 text-xs sm:flex-nowrap sm:gap-3"
                [id]="'suggestion-' + suggestionIndex(context.id)"
                [attr.aria-selected]="activeSuggestionIndex() === suggestionIndex(context.id)"
                [class.is-selected]="activeSuggestionIndex() === suggestionIndex(context.id)"
                [class.text-foreground]="activeSuggestionIndex() === suggestionIndex(context.id)"
                [class.text-muted-foreground]="
                  activeSuggestionIndex() !== suggestionIndex(context.id)
                "
                (mouseenter)="setActiveSuggestionIndex(suggestionIndex(context.id))"
                (mousedown)="$event.preventDefault()"
                (click)="selectContext(context)"
              >
                <span class="truncate">{{ context.name }}</span>
                <span
                  class="flex max-w-full items-center gap-2 text-caption text-muted-foreground sm:shrink-0"
                >
                  @if (context.project; as project) {
                    <ctx-search-project-badge [project]="project" />
                  }
                  @if (contextTodayDuration(context.id); as todayDuration) {
                    <span class="inline-flex items-center gap-1">
                      <ng-icon name="lucideClock3" class="text-caption"></ng-icon>
                      {{ todayDuration }}
                    </span>
                  }
                  @if (contextTotalDuration(context.id); as totalDuration) {
                    <span class="inline-flex items-center gap-1">
                      <ng-icon name="lucideHistory" class="text-caption"></ng-icon>
                      {{ totalDuration }}
                    </span>
                  }
                </span>
              </button>
            }

            @if (otherMatchedContexts().length > 0) {
              <div class="my-1 border-t border-border/70"></div>
            }
            @for (context of otherMatchedContexts(); track context.id) {
              <button
                type="button"
                tabindex="-1"
                role="option"
                class="ui-option flex-wrap justify-between gap-1 text-xs sm:flex-nowrap sm:gap-3"
                [id]="'suggestion-' + suggestionIndex(context.id)"
                [attr.aria-selected]="activeSuggestionIndex() === suggestionIndex(context.id)"
                [class.is-selected]="activeSuggestionIndex() === suggestionIndex(context.id)"
                [class.text-foreground]="activeSuggestionIndex() === suggestionIndex(context.id)"
                [class.text-muted-foreground]="
                  activeSuggestionIndex() !== suggestionIndex(context.id)
                "
                (mouseenter)="setActiveSuggestionIndex(suggestionIndex(context.id))"
                (mousedown)="$event.preventDefault()"
                (click)="selectContext(context)"
              >
                <span class="truncate">{{ context.name }}</span>
                <span
                  class="flex max-w-full items-center gap-2 text-caption text-muted-foreground sm:shrink-0"
                >
                  @if (context.project; as project) {
                    <ctx-search-project-badge [project]="project" />
                  }
                  @if (contextTodayDuration(context.id); as todayDuration) {
                    <span class="inline-flex items-center gap-1">
                      <ng-icon name="lucideClock3" class="text-caption"></ng-icon>
                      {{ todayDuration }}
                    </span>
                  }
                  @if (contextTotalDuration(context.id); as totalDuration) {
                    <span class="inline-flex items-center gap-1">
                      <ng-icon name="lucideHistory" class="text-caption"></ng-icon>
                      {{ totalDuration }}
                    </span>
                  }
                </span>
              </button>
            }

            @if (archivedMatchedContexts().length > 0) {
              <div class="my-1 border-t border-border/70"></div>
              <div
                class="px-2 pt-1 pb-1 text-caption uppercase tracking-label text-muted-foreground"
              >
                Archived
              </div>
            }
            @for (context of archivedMatchedContexts(); track context.id) {
              <button
                type="button"
                tabindex="-1"
                role="option"
                class="ui-option flex-wrap justify-between gap-1 text-xs sm:flex-nowrap sm:gap-3"
                [id]="'suggestion-' + suggestionIndex(context.id)"
                [attr.aria-selected]="activeSuggestionIndex() === suggestionIndex(context.id)"
                [class.is-selected]="activeSuggestionIndex() === suggestionIndex(context.id)"
                [class.text-foreground]="activeSuggestionIndex() === suggestionIndex(context.id)"
                [class.text-muted-foreground]="
                  activeSuggestionIndex() !== suggestionIndex(context.id)
                "
                (mouseenter)="setActiveSuggestionIndex(suggestionIndex(context.id))"
                (mousedown)="$event.preventDefault()"
                (click)="openContext(context)"
              >
                <span class="truncate">{{ context.name }}</span>
                <span
                  class="flex max-w-full items-center gap-2 text-caption text-muted-foreground sm:shrink-0"
                >
                  @if (context.project; as project) {
                    <ctx-search-project-badge [project]="project" />
                  }
                  <span class="rounded-sm border px-1 py-0.5 leading-none">Archived</span>
                  @if (contextTotalDuration(context.id); as totalDuration) {
                    <span class="inline-flex items-center gap-1">
                      <ng-icon name="lucideHistory" class="text-caption"></ng-icon>
                      {{ totalDuration }}
                    </span>
                  }
                </span>
              </button>
            }
          </div>
        }

        @if (searchFocused() && !searchTerm().trim()) {
          <p class="ui-panel absolute top-full inset-x-0 mt-1.5 p-3 text-xs">
            Enter a name to start tracking. Add #project to choose a project.
          </p>
        }
      </div>
      <div class="flex min-w-0 items-center gap-2 md:ml-auto md:gap-3">
        @if (activeContextQuery.isLoading()) {
          <hlm-skeleton class="h-8 w-24 rounded-lg" />
        } @else if (activeContextQuery.data(); as active) {
          <div
            class="flex h-8.5 min-w-0 max-w-72 items-stretch rounded-lg border border-success/30 bg-success/5 text-success"
          >
            <a
              class="flex min-w-0 flex-1 items-center gap-2 rounded-md px-3 text-xs font-semibold"
              [routerLink]="['/context', active.id]"
            >
              <span class="size-2 shrink-0 rounded-full bg-success" aria-hidden="true"></span>
              <span class="truncate">{{ active.name }}</span>
            </a>
            <button
              hlmBtn
              variant="ghost"
              size="icon-sm"
              class="rounded-l-none border-l border-success/25 hover:bg-success/10 hover:text-success"
              [disabled]="freeContextMutation.isPending()"
              [attr.aria-busy]="freeContextMutation.isPending()"
              (click)="stopContext()"
              aria-label="Stop active context"
            >
              <ng-icon name="lucidePause" />
            </button>
          </div>
        } @else {
          <div class="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            <ng-icon name="lucideClock3" class="shrink-0 text-base" />
            <span class="truncate">No active context</span>
          </div>
        }
      </div>
    </header>
  `,
})
export class HeaderComponent {
  sidebar = inject(SidebarStore);
  private contextQueries = inject(ContextQueries);
  private intervalQueries = inject(IntervalQueries);
  private contextMutations = inject(ContextMutations);
  private projectQueries = inject(ProjectQueries);
  private contextService = inject(ContextService);
  private timeZone = inject(TimeZoneService);
  private readonly store = inject(Store);
  readonly activeWorkspaceId = this.store.selectSignal(WorkspaceState.selectedWorkspaceId);
  private readonly selectedProjectState = this.store.selectSignal(WorkspaceState.selectedProjectId);
  readonly selectedProjectId = computed(() => this.selectedProjectState() ?? '');
  private router = inject(Router);
  today = computed(() => this.timeZone.today());

  listContextsQuery = injectQuery(() => this.contextQueries.list(this.activeWorkspaceId(), true));
  allProjectsQuery = injectQuery(() => this.projectQueries.all(this.activeWorkspaceId() ?? ''));
  selectedProjectQuery = injectQuery(() => this.projectQueries.get(this.selectedProjectId()));
  switchContextMutation = injectMutation(() => this.contextMutations.switch());
  freeContextMutation = injectMutation(() => this.contextMutations.free());
  activeContextQuery = injectQuery(() => this.contextQueries.active());
  private routedSelectedDate = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      startWith(null),
      map(() => this.resolveSelectedDate()),
    ),
    { initialValue: this.today() },
  );
  selectedDate = computed(() => this.routedSelectedDate() ?? this.today());
  dayStatsQuery = injectQuery(() =>
    this.intervalQueries.dayStats(
      this.activeWorkspaceId(),
      this.selectedDate(),
      this.timeZone.effectiveTimeZone(),
    ),
  );
  daySectionLabel = computed(() =>
    this.selectedDate() === this.today() ? 'Today' : this.selectedDate(),
  );

  readonly searchTerm = signal<string>('');
  readonly searchFocused = signal<boolean>(false);
  readonly mobileSearchOpen = signal<boolean>(false);
  readonly activeSuggestionIndex = signal<number>(-1);
  readonly contexts = computed<readonly Context[]>(() => this.listContextsQuery.data() ?? []);
  readonly projects = computed<readonly Project[]>(() => this.allProjectsQuery.data() ?? []);
  readonly selectedProject = computed<ProjectMetadata | null>(() => {
    const projectId = this.selectedProjectId();
    if (!projectId) {
      return null;
    }
    return {
      id: projectId,
      name: this.selectedProjectQuery.data()?.name ?? 'Current project',
    };
  });
  readonly projectPicker = computed(() => parseProjectPicker(this.searchTerm()));
  readonly projectPickerMode = computed(() => this.projectPicker() !== null);
  readonly projectCreationSuggestion = computed<ProjectMetadata | null>(() =>
    this.projectPickerMode() ? null : this.selectedProject(),
  );
  readonly filteredContexts = computed<readonly Context[]>(() => {
    if (this.projectPickerMode()) {
      return [];
    }
    const term = this.searchTerm().trim().toLowerCase();
    if (!term) {
      return [];
    }
    return this.contexts().filter((context) => context.name.toLowerCase().includes(term));
  });
  readonly matchedProjects = computed<readonly Project[]>(() => {
    const picker = this.projectPicker();
    if (!picker) {
      return [];
    }
    const term = picker.projectQuery.toLowerCase();
    return this.projects().filter((project) => project.name.toLowerCase().includes(term));
  });
  readonly activeFilteredContexts = computed<readonly Context[]>(() =>
    this.filteredContexts().filter((context) => !context.archived),
  );
  readonly archivedMatchedContexts = computed<readonly Context[]>(() =>
    this.filteredContexts().filter((context) => context.archived),
  );
  readonly usedContextIdsForDay = computed(
    () => new Set(this.dayStatsQuery.data()?.contextStats.map((stats) => stats.contextId) ?? []),
  );
  readonly dayMatchedContexts = computed<readonly Context[]>(() =>
    this.activeFilteredContexts().filter((context) => this.usedContextIdsForDay().has(context.id)),
  );
  readonly otherMatchedContexts = computed<readonly Context[]>(() =>
    this.activeFilteredContexts().filter((context) => !this.usedContextIdsForDay().has(context.id)),
  );
  readonly suggestionContexts = computed<readonly Context[]>(() => [
    ...this.dayMatchedContexts(),
    ...this.otherMatchedContexts(),
    ...this.archivedMatchedContexts(),
  ]);
  readonly creationSuggestionCount = computed(() => {
    if (this.projectPickerMode()) {
      return 0;
    }
    return this.selectedProject() ? 2 : 1;
  });
  readonly suggestionCount = computed<number>(() =>
    this.searchTerm().trim().length > 0
      ? this.suggestionContexts().length +
        this.matchedProjects().length +
        this.creationSuggestionCount()
      : 0,
  );
  readonly statsByContextId = toSignal(
    toObservable(
      computed(() => ({
        contexts: this.filteredContexts(),
        date: this.selectedDate(),
        timeZone: this.timeZone.effectiveTimeZone(),
      })),
    ).pipe(
      switchMap(({ contexts, date, timeZone }) => {
        if (contexts.length === 0) {
          return of({} as Record<string, ContextStats>);
        }

        return forkJoin(
          contexts.map((context) =>
            this.contextService.getStats(context.id, date, timeZone).pipe(
              map((stats) => [context.id, stats] as const),
              catchError(() => of([context.id, null] as const)),
            ),
          ),
        ).pipe(
          map((entries) =>
            Object.fromEntries(
              entries.filter(
                (entry): entry is readonly [string, ContextStats] => entry[1] !== null,
              ),
            ),
          ),
        );
      }),
    ),
    { initialValue: {} as Record<string, ContextStats> },
  );
  readonly showSuggestions = computed<boolean>(
    () => this.searchFocused() && this.searchTerm().trim().length > 0,
  );

  private readonly scrollSuggestion = effect(() => {
    const index = this.activeSuggestionIndex();
    if (index >= 0)
      requestAnimationFrame(() =>
        document.getElementById(`suggestion-${index}`)?.scrollIntoView({ block: 'nearest' }),
      );
  });

  private readonly syncActiveSuggestionEffect = effect(() => {
    const visible = this.showSuggestions();
    const suggestionsLength = this.suggestionCount();
    const currentIndex = this.activeSuggestionIndex();

    if (!visible || suggestionsLength === 0) {
      if (currentIndex !== -1) {
        this.activeSuggestionIndex.set(-1);
      }
      return;
    }

    if (currentIndex < 0 || currentIndex >= suggestionsLength) {
      this.activeSuggestionIndex.set(0);
    }
  });

  onSearchInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.searchTerm.set(target.value);
    this.searchFocused.set(true);
  }

  onSearchFocus(): void {
    this.searchFocused.set(true);
  }

  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly searchInput = viewChild.required<ElementRef<HTMLInputElement>>('searchInput');

  focusSearch(event?: Event): void {
    if (
      this.sidebar.overlay() ||
      document.querySelector('ctx-editor,[role="dialog"], [role="alertdialog"]')
    )
      return;
    event?.preventDefault();
    this.mobileSearchOpen.set(true);
    this.searchFocused.set(true);
    this.changeDetector.detectChanges();
    const field = this.searchInput().nativeElement;
    field.focus();
    field.select();
  }

  closeMobileSearch(): void {
    this.mobileSearchOpen.set(false);
    this.searchFocused.set(false);
    this.activeSuggestionIndex.set(-1);
  }

  onSearchBlur(): void {
    this.closeMobileSearch();
  }

  setActiveSuggestionIndex(index: number): void {
    this.activeSuggestionIndex.set(index);
  }

  selectContext(context: Context): void {
    if (context.archived) {
      this.openContext(context);
      return;
    }
    this.resetSearchUi();
    this.switchContextMutation.mutate(context);
  }

  openContext(context: Context): void {
    this.resetSearchUi();
    this.router.navigate(['/context', context.id]);
  }

  selectProjectSuggestion(event: MouseEvent, project: Project): void {
    event.preventDefault();
    const picker = this.projectPicker();
    if (!picker) {
      return;
    }
    this.createContextFromTerm(picker.contextName, { id: project.id, name: project.name });
  }

  createContextFromTerm(
    term: string,
    project: ProjectMetadata | null = this.selectedProject(),
  ): void {
    const normalizedTerm = term.trim();
    if (!normalizedTerm) {
      return;
    }
    this.resetSearchUi();
    this.switchContextMutation.mutate({
      id: '',
      name: normalizedTerm,
      project: project ?? undefined,
    });
  }

  onSearchKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') {
      if (!this.showSuggestions()) {
        return;
      }
      event.preventDefault();
      const suggestionsLength = this.suggestionCount();
      if (suggestionsLength === 0) {
        return;
      }
      const currentIndex = this.activeSuggestionIndex();
      this.activeSuggestionIndex.set((currentIndex + 1 + suggestionsLength) % suggestionsLength);
      return;
    }

    if (event.key === 'ArrowUp') {
      if (!this.showSuggestions()) {
        return;
      }
      event.preventDefault();
      const suggestionsLength = this.suggestionCount();
      if (suggestionsLength === 0) {
        return;
      }
      const currentIndex = this.activeSuggestionIndex();
      this.activeSuggestionIndex.set((currentIndex - 1 + suggestionsLength) % suggestionsLength);
      return;
    }

    if (event.key === 'Escape') {
      this.searchFocused.set(false);
      this.activeSuggestionIndex.set(-1);
      this.mobileSearchOpen.set(false);
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      this.onSearchEnter();
    }
  }

  onSearchEnter(): void {
    const term = this.searchTerm().trim();
    if (!term) {
      return;
    }

    const activeIndex = Math.max(0, this.activeSuggestionIndex());
    if (this.projectPickerMode()) {
      const project = this.matchedProjects()[activeIndex];
      if (project) {
        const picker = this.projectPicker();
        if (picker) {
          this.createContextFromTerm(picker.contextName, {
            id: project.id,
            name: project.name,
          });
        }
      }
      return;
    }

    const selectedProject = this.selectedProject();
    if (this.showSuggestions() && activeIndex < this.creationSuggestionCount()) {
      this.createContextFromTerm(
        term,
        selectedProject && activeIndex === 0 ? selectedProject : null,
      );
      return;
    }

    if (this.showSuggestions()) {
      const resultIndex = activeIndex - this.creationSuggestionCount();
      const selectedContext = this.suggestionContexts()[resultIndex];
      if (selectedContext) {
        this.selectContext(selectedContext);
        return;
      }
    }

    this.createContextFromTerm(term);
  }

  suggestionIndex(contextId: string): number {
    return (
      this.suggestionContexts().findIndex((context) => context.id === contextId) +
      this.creationSuggestionCount() +
      this.matchedProjects().length
    );
  }

  projectSuggestionIndex(projectId: string): number {
    return (
      this.matchedProjects().findIndex((project) => project.id === projectId) +
      this.creationSuggestionCount()
    );
  }

  contextTodayDuration(contextId: string): string | null {
    const stats = this.statsByContextId()[contextId];
    return this.formatDuration(stats?.duration ?? 0);
  }

  contextTotalDuration(contextId: string): string | null {
    const stats = this.statsByContextId()[contextId];
    return this.formatDuration(stats?.totalDuration ?? 0);
  }

  private resolveSelectedDate(): string | null {
    const dayMatch = this.router.url.match(/\/day\/(\d{4}-\d{2}-\d{2})/);
    return dayMatch?.[1] ?? null;
  }

  private formatDuration(duration: number): string | null {
    const totalMinutes = Math.max(0, Math.floor(duration / 60000000000));
    if (totalMinutes === 0) {
      return null;
    }

    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    if (hours > 0 && minutes > 0) {
      return `${hours}h ${minutes}m`;
    }
    if (hours > 0) {
      return `${hours}h`;
    }
    return `${minutes}m`;
  }

  private resetSearchUi(): void {
    this.searchTerm.set('');
    this.searchFocused.set(false);
    this.activeSuggestionIndex.set(-1);
    this.mobileSearchOpen.set(false);
  }

  stopContext(): void {
    this.freeContextMutation.mutate();
  }
}
