import { provideBrnTooltipDefaultOptions } from '@spartan-ng/brain/tooltip';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { DOCUMENT } from '@angular/common';
import { Component, effect, inject } from '@angular/core';
import { injectQuery } from '@tanstack/angular-query-experimental';
import { HlmToaster } from '@spartan-ng/helm/sonner';
import { toast } from 'ngx-sonner';
import { SettingsQueries } from '../api/settings/settings.queries';
import { HeaderComponent } from './header/header';
import { MainComponent } from './main/main';
import { SidebarComponent } from './sidebar/sidebar';
import { SidebarStore } from './sidebar/sidebar.store';
import { IntegrityQueries } from '../api/integrity/integrity.queries';

const themeKey = 'client.general.theme';

@Component({
  selector: 'ctx-root',
  providers: [
    provideBrnTooltipDefaultOptions({
      tooltipContentClasses:
        'max-w-64 rounded-md border border-border/70 bg-popover text-popover-foreground px-2.5 py-1.5 text-xs shadow-sm wrap-anywhere',
      arrowClasses: () => 'hidden',
    }),
  ],
  imports: [CdkTrapFocus, HeaderComponent, SidebarComponent, MainComponent, HlmToaster],
  template: `
    <div
      class="flex h-dvh bg-background text-foreground has-[ctx-editor]:[&>aside]:hidden has-[ctx-editor]:[&_ctx-header]:hidden has-[ctx-editor]:[&_ctx-timeline]:hidden"
      [class.sidebar-collapsed]="sidebar.compact()"
    >
      @if (sidebar.overlay()) {
        <button
          type="button"
          class="absolute inset-0 z-30 bg-foreground/30 dark:bg-background/65"
          aria-label="Close navigation"
          tabindex="-1"
          (click)="sidebar.closeMobile()"
        ></button>
      }
      <aside
        class="z-40 w-[min(21rem,calc(100vw-3rem))] shrink-0 border-r bg-sidebar text-sidebar-foreground sidebar-collapsed:w-12 md:sidebar-collapsed:w-14 lg:w-66 lg:sidebar-collapsed:w-14"
        [class.absolute]="sidebar.overlay()"
        [class.inset-y-0]="sidebar.overlay()"
        [cdkTrapFocus]="sidebar.overlay()"
        (keydown.escape)="sidebar.closeMobile()"
        aria-label="Time tracker"
      >
        <ctx-sidebar />
      </aside>
      <div class="ui-pane min-w-0" [class.ml-12]="sidebar.overlay()" [inert]="sidebar.overlay()">
        <ctx-header />
        <main class="min-h-0 flex-1"><ctx-main /></main>
      </div>
    </div>
    <hlm-toaster />
  `,
})
export class App {
  sidebar = inject(SidebarStore);
  private document = inject(DOCUMENT);
  private settingsQueries = inject(SettingsQueries);
  private integrityQueries = inject(IntegrityQueries);

  settingsQuery = injectQuery(() => this.settingsQueries.settings());
  integrityQuery = injectQuery(() => this.integrityQueries.integrity());

  constructor() {
    void this.integrityQuery.refetch().then(({ data: report }) => {
      if (report && !report.healthy) {
        toast.warning(
          'Data integrity issues were found. Open Settings and review the Data integrity section.',
        );
      }
    });
  }

  private readonly syncThemeEffect = effect(() => {
    const theme = this.settingsQuery.data()?.[themeKey];
    this.document.documentElement.classList.toggle('dark', theme === 'dark');
  });
}
