import { NgTemplateOutlet } from '@angular/common';
import { BrnTabs, BrnTabsContent, BrnTabsList, BrnTabsTrigger } from '@spartan-ng/brain/tabs';
import { ContextListComponent } from '../context/context-list.component';
import { ContextListGroup } from '../context/context-list-group.component';
import { ContextListItem } from '../context/context-list-item.component';
import { DistributionComponent, DistributionItem } from './distribution.component';
import { ProjectTimeListComponent, ProjectTimeListItem } from './project-time-list.component';
import { Component, computed, input, contentChild, TemplateRef, model } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideActivity,
  lucideClock3,
  lucideLayers,
  lucideTrophy,
  lucideFolder,
  lucideChartColumn,
} from '@ng-icons/lucide';
import { HlmCard } from '@spartan-ng/helm/card';

@Component({
  selector: 'ctx-tracking-summary',
  imports: [
    NgIcon,
    HlmCard,
    BrnTabs,
    BrnTabsContent,
    BrnTabsList,
    BrnTabsTrigger,
    DistributionComponent,
    ContextListComponent,
    ProjectTimeListComponent,
    NgTemplateOutlet,
  ],
  providers: [
    provideIcons({
      lucideClock3,
      lucideLayers,
      lucideActivity,
      lucideTrophy,
      lucideFolder,
      lucideChartColumn,
    }),
  ],
  host: { class: '@container block' },
  template: `
    <dl class="mb-4.5 grid grid-cols-2 gap-2 @2xl:grid-cols-4 @2xl:gap-3">
      @for (metric of metrics(); track metric.label) {
        <div hlmCard class="gap-1 border-border/70 p-2.5 shadow-xs @2xl:gap-2 @2xl:p-4">
          <dt class="flex items-center gap-1.5 text-meta text-muted-foreground @2xl:text-xs">
            <ng-icon [name]="metric.icon" class="shrink-0 text-sm text-primary" />
            {{ metric.label }}
          </dt>
          <dd
            class="flex min-w-0 items-baseline gap-1.5 font-semibold tracking-tight @2xl:text-xl"
            [class.text-primary]="$first"
          >
            <span class="truncate" [title]="metric.value">{{ metric.value }}</span>
            @if ($first && total() !== decimal()) {
              <span class="text-meta font-normal tracking-normal text-muted-foreground">{{
                decimal()
              }}</span>
            }
          </dd>
        </div>
      }
    </dl>
    <div [(brnTabs)]="view">
      <div class="ui-tablist mb-4.5 max-sm:w-full" brnTabsList [attr.aria-label]="label()">
        @for (tab of tabs(); track tab.key) {
          <button
            [brnTabsTrigger]="tab.key"
            class="ui-tab flex items-center justify-center gap-1.5 px-1.5 max-sm:flex-1 aria-selected:bg-card aria-selected:text-primary sm:px-3"
          >
            <span class="hidden text-sm sm:inline-flex"><ng-icon [name]="tab.icon" /></span
            >{{ tab.label }}
          </button>
        }
      </div>
      <div
        brnTabsContent="contexts"
        class="rounded-xl focus-visible:ring-2 focus-visible:ring-ring"
      >
        @if (view() === 'contexts') {
          <ctx-distribution
            class="mb-4.5 block"
            [total]="total()"
            label="Context distribution"
            [items]="distribution()"
            [emptyMessage]="emptyMessage()"
          />
          <ctx-context-list [items]="items()" [group]="group()" [emptyMessage]="emptyContexts()" />
        }
      </div>
      <div
        brnTabsContent="projects"
        class="rounded-xl focus-visible:ring-2 focus-visible:ring-ring"
      >
        @if (view() === 'projects') {
          <ctx-distribution
            class="mb-4.5 block"
            [total]="total()"
            label="Project distribution"
            [items]="projects()"
            [emptyMessage]="emptyMessage()"
          />
          <ctx-project-time-list [items]="projects()" [emptyMessage]="emptyProjects()" />
        }
      </div>
      @if (insights(); as template) {
        <div
          brnTabsContent="insights"
          class="rounded-xl focus-visible:ring-2 focus-visible:ring-ring"
        >
          @if (view() === 'insights') {
            <ng-container [ngTemplateOutlet]="template" />
          }
        </div>
      }
    </div>
  `,
})
export class TrackingSummaryComponent {
  readonly total = input.required<string>();
  readonly decimal = input.required<string>();
  readonly contexts = input.required<number>();
  readonly sessions = input.required<number>();
  readonly top = input.required<string>();
  readonly view = model<string | undefined>('contexts');
  readonly label = input.required<string>();
  readonly emptyMessage = input.required<string>();
  readonly emptyContexts = input.required<string>();
  readonly emptyProjects = input.required<string>();
  readonly items = input.required<readonly ContextListItem[]>();
  readonly distribution = input.required<readonly DistributionItem[]>();
  readonly group = input<ContextListGroup | null>(null);
  readonly projects = input.required<readonly ProjectTimeListItem[]>();
  readonly insights = contentChild(TemplateRef);
  readonly tabs = computed(() => [
    { key: 'contexts', icon: 'lucideLayers', label: 'Contexts' },
    { key: 'projects', icon: 'lucideFolder', label: 'Projects' },
    ...(this.insights() ? [{ key: 'insights', icon: 'lucideChartColumn', label: 'Insights' }] : []),
  ]);
  readonly metrics = computed(() => [
    { label: 'Total tracked', icon: 'lucideClock3', value: this.total() },
    { label: 'Contexts', icon: 'lucideLayers', value: this.contexts() },
    { label: 'Sessions', icon: 'lucideActivity', value: this.sessions() },
    { label: 'Top context', icon: 'lucideTrophy', value: this.top() },
  ]);
}
