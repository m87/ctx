import { Component, computed, inject, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { BrnTooltip } from '@spartan-ng/brain/tooltip';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideSettings2,
  lucidePanelLeft,
  lucideGanttChart,
  lucideCalendarDays,
  lucidePanelsTopLeft,
  lucideListFilter,
  lucideLayers,
} from '@ng-icons/lucide';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { SidebarContextListComponent } from './sidebar-context-list.component';
import { SidebarSettingsModalComponent } from './sidebar-settings-modal.component';
import { SidebarStore } from './sidebar.store';
import { injectQuery } from '@tanstack/angular-query-experimental';
import { VersionQueries } from '../../api/version/version.queries';
import { SidebarWorkspaceSelectComponent } from './sidebar-workspace-select.component';
import { Store } from '@ngxs/store';
import { WorkspaceState } from './workspace.state';
import { ProjectWidgetComponent } from './project-widget.component';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { SidebarSavedQueryListComponent } from './sidebar-saved-query-list.component';
import { SidebarLensesComponent } from './sidebar-lenses.component';

@Component({
  selector: 'ctx-sidebar',
  imports: [
    HlmButtonImports,
    BrnTooltip,
    SidebarContextListComponent,
    ProjectWidgetComponent,
    HlmSkeletonImports,
    SidebarSavedQueryListComponent,
    SidebarLensesComponent,
    SidebarWorkspaceSelectComponent,
    RouterLink,
    RouterLinkActive,
    NgIcon,
    SidebarSettingsModalComponent,
  ],
  providers: [
    provideIcons({
      lucideSettings2,
      lucidePanelLeft,
      lucideGanttChart,
      lucideCalendarDays,
      lucidePanelsTopLeft,
      lucideListFilter,
      lucideLayers,
    }),
  ],
  template: ` <div class="ui-pane">
    <div
      class="flex h-13 shrink-0 items-center justify-between border-b px-4 sidebar-collapsed:justify-center sidebar-collapsed:px-1 md:h-15"
    >
      <a
        routerLink="/day"
        (click)="sidebar.closeMobile()"
        class="flex items-center gap-2 rounded-md text-xl font-semibold tracking-tight sidebar-collapsed:hidden"
      >
        <ng-icon name="lucideGanttChart" class="text-primary text-2xl" /> Ctx
      </a>
      <button
        hlmBtn
        size="icon-sm"
        variant="ghost"
        aria-label="Toggle sidebar"
        [attr.aria-expanded]="!sidebar.compact()"
        brnTooltip="Toggle sidebar"
        position="right"
        (click)="sidebar.toggleNavigation()"
      >
        <ng-icon name="lucidePanelLeft" />
      </button>
    </div>
    <div class="ui-pane-body flex flex-col gap-3 p-3 pt-4 sidebar-collapsed:px-1.5">
      <ctx-sidebar-workspace-select
        class="sidebar-collapsed:hidden"
        #workspaceSelect
        variant="verbose"
        (selected)="sidebar.closeMobile()"
      />
      <button
        hlmBtn
        size="icon-sm"
        variant="ghost"
        class="hidden self-center sidebar-collapsed:inline-flex"
        aria-label="Workspace selector"
        brnTooltip="Workspace selector"
        position="right"
        (click)="sidebar.toggleNavigation(); workspaceSelect.open()"
      >
        <ng-icon name="lucideLayers" />
      </button>
      <nav class="flex flex-col gap-0.5">
        @for (link of links(); track link.label) {
          <a
            [routerLink]="link.path"
            ariaCurrentWhenActive="page"
            routerLinkActive="bg-sidebar-accent text-sidebar-accent-foreground font-semibold"
            class="flex h-8.5 items-center gap-2.5 rounded-md px-2.5 text-dense font-medium hover:bg-sidebar-accent/65 sidebar-collapsed:justify-center sidebar-collapsed:px-1"
            [brnTooltip]="link.label"
            [tooltipDisabled]="!sidebar.compact()"
            position="right"
            [attr.aria-label]="link.label"
            (click)="sidebar.closeMobile()"
          >
            <ng-icon [name]="link.icon" class="text-base" /><span
              class="sidebar-collapsed:hidden"
              >{{ link.label }}</span
            >
          </a>
        }
      </nav>
      <div class="not-has-[section]:hidden sidebar-collapsed:hidden">
        <ctx-sidebar-saved-query-list />
        <ctx-sidebar-lenses />
      </div>
      <ctx-project-widget class="border-t pt-2 sidebar-collapsed:hidden" />
      <ctx-sidebar-context-list class="border-t pt-2 sidebar-collapsed:hidden" />
    </div>
    <div
      class="flex shrink-0 items-center justify-between border-t p-2.5 sidebar-collapsed:justify-center"
    >
      <button
        hlmBtn
        variant="ghost"
        size="sm"
        class="text-dense sidebar-collapsed:size-8"
        aria-label="Open settings"
        brnTooltip="Settings"
        [tooltipDisabled]="!sidebar.compact()"
        position="right"
        (click)="openSettings()"
      >
        <ng-icon name="lucideSettings2" /> <span class="sidebar-collapsed:hidden">Settings</span>
      </button>
      <div class="sidebar-collapsed:hidden">
        @if (versionQuery.isLoading()) {
          <hlm-skeleton class="h-2.5 w-10" />
        } @else {
          <span class="text-meta text-muted-foreground">v{{ appVersion() }}</span>
        }
      </div>
    </div>
    <ctx-sidebar-settings-modal [open]="isSettingsOpen()" (openChange)="isSettingsOpen.set($event)">
    </ctx-sidebar-settings-modal>
  </div>`,
})
export class SidebarComponent {
  private versionQueries = inject(VersionQueries);
  private store = inject(Store);

  versionQuery = injectQuery(() => this.versionQueries.version());
  readonly appVersion = computed(() => this.versionQuery.data()?.version ?? 'dev');
  readonly isSettingsOpen = signal<boolean>(false);
  readonly selectedWorkspaceId = this.store.selectSignal(WorkspaceState.selectedWorkspaceId);
  readonly workspaceLink = computed(() => {
    const workspaceId = this.selectedWorkspaceId();
    return workspaceId ? ['/workspace', workspaceId] : ['/workspace'];
  });

  readonly links = computed(() => [
    { path: ['/day'], label: 'Daily summary', icon: 'lucideCalendarDays' },
    { path: this.workspaceLink(), label: 'Workspace', icon: 'lucidePanelsTopLeft' },
    { path: ['/query'], label: 'Queries', icon: 'lucideListFilter' },
  ]);

  constructor(public sidebar: SidebarStore) {}

  openSettings(): void {
    this.isSettingsOpen.set(true);
  }
}
