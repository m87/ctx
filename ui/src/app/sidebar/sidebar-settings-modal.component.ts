import { BrnTabs, BrnTabsContent, BrnTabsList, BrnTabsTrigger } from '@spartan-ng/brain/tabs';
import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { BrnDialogImports } from '@spartan-ng/brain/dialog';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { SidebarSettingsDataIntegritySectionComponent } from './sidebar-settings-data-integrity-section.component';
import { SidebarSettingsGeneralSectionComponent } from './sidebar-settings-general-section.component';
import { SidebarSettingsLinkRulesSectionComponent } from './sidebar-settings-link-rules-section.component';
import { SidebarSettingsArchivizationSectionComponent } from './sidebar-settings-archivization-section.component';

const settingsSections = ['General', 'Link rules', 'Archivization', 'Data integrity'] as const;

@Component({
  selector: 'ctx-sidebar-settings-modal',
  imports: [
    BrnDialogImports,
    BrnTabs,
    BrnTabsContent,
    BrnTabsList,
    BrnTabsTrigger,
    HlmDialogImports,
    SidebarSettingsGeneralSectionComponent,
    SidebarSettingsLinkRulesSectionComponent,
    SidebarSettingsDataIntegritySectionComponent,
    SidebarSettingsArchivizationSectionComponent,
  ],
  template: `
    <hlm-dialog [state]="open ? 'open' : 'closed'" (closed)="requestClose()">
      <hlm-dialog-content
        *brnDialogContent
        class="flex h-dvh w-screen max-w-full flex-col gap-0 overflow-hidden rounded-none bg-card p-0 text-card-foreground sm:h-[min(30rem,90dvh)] sm:w-[94vw] sm:max-w-2xl sm:rounded-xl"
      >
        <header class="shrink-0 px-4 pt-5 pb-4 sm:px-6">
          <h2 hlmDialogTitle>Settings</h2>
          <p hlmDialogDescription class="sr-only">Manage workspace and tracking preferences</p>
        </header>
        <div class="ui-pane min-w-0" [(brnTabs)]="activeSettingsSection">
          <div class="shrink-0 border-b px-4 pb-4 sm:px-6">
            <div
              class="ui-tablist grid w-full grid-cols-2 sm:grid-cols-4"
              brnTabsList
              aria-label="Settings"
            >
              @for (section of settingsSections; track section) {
                <button type="button" class="ui-tab px-1.5" [brnTabsTrigger]="section">
                  {{ section }}
                </button>
              }
            </div>
          </div>
          @for (section of settingsSections; track section) {
            <div
              [brnTabsContent]="section"
              class="ui-pane-body min-w-0 px-4 py-4 text-dense text-muted-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6"
            >
              @if (activeSettingsSection() === section) {
                @switch (section) {
                  @case ('General') {
                    <ctx-sidebar-settings-general-section />
                  }
                  @case ('Link rules') {
                    <ctx-sidebar-settings-link-rules-section />
                  }
                  @case ('Archivization') {
                    @defer (on immediate) {
                      <ctx-sidebar-settings-archivization-section />
                    } @placeholder {
                      <div class="text-dense">Loading archivization settings...</div>
                    }
                  }
                  @case ('Data integrity') {
                    <ctx-sidebar-settings-data-integrity-section />
                  }
                }
              }
            </div>
          }
        </div>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class SidebarSettingsModalComponent {
  @Input() open = false;
  @Output() openChange = new EventEmitter<boolean>();

  readonly settingsSections = settingsSections;
  readonly activeSettingsSection = signal<string | undefined>('General');

  requestClose(): void {
    this.openChange.emit(false);
  }
}
