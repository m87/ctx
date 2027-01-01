import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideFolder, lucideChevronRight } from '@ng-icons/lucide';
import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Store } from '@ngxs/store';
import type { ProjectMetadata } from '../../api/context/context.service';
import { SelectProject } from '../sidebar/workspace.state';
import { LinkifiedTextComponent } from './linkified-text.component';

export interface ProjectTimeListItem {
  id: string;
  name: string;
  duration: string;
  percentage: number;
  color: string;
  contextCount: number;
  project?: ProjectMetadata;
}

@Component({
  selector: 'ctx-project-time-list',
  providers: [provideIcons({ lucideFolder, lucideChevronRight })],
  imports: [NgIcon, LinkifiedTextComponent, RouterLink],
  template: `
    @if (items().length > 0) {
      <div class="tracking-list">
        <div class="tracking-columns tracking-head" aria-hidden="true">
          <span>Project</span><span class="text-center">Contexts</span><span>Share</span
          ><span class="text-right">Duration</span>
        </div>
        @for (item of items(); track item.id) {
          <div class="tracking-columns tracking-row">
            @if (item.project; as project) {
              <a
                class="tracking-link"
                [routerLink]="['/project', project.id]"
                [attr.aria-label]="item.name"
                (click)="selectProject(item)"
              ></a>
            }
            <div class="flex min-w-0 items-center gap-3">
              <span class="tracking-symbol"><ng-icon name="lucideFolder" /></span>
              <div class="min-w-0">
                <div class="truncate font-medium"><ctx-linkified-text [text]="item.name" /></div>
                <span class="text-xs text-muted-foreground @2xl:hidden"
                  >{{ item.contextCount }} {{ item.contextCount === 1 ? 'context' : 'contexts' }} ·
                  {{ boundedPercentage(item.percentage).toFixed(1) }}%</span
                >
              </div>
            </div>
            <span class="hidden text-center text-muted-foreground @2xl:block"
              ><span class="sr-only">Contexts </span>{{ item.contextCount }}</span
            >
            <div class="hidden items-center gap-3 text-xs text-muted-foreground @2xl:flex">
              <div class="h-1.5 flex-1 rounded-full bg-muted">
                <div
                  class="h-full rounded-full"
                  [style.width.%]="boundedPercentage(item.percentage)"
                  [style.background-color]="item.color"
                ></div>
              </div>
              <span class="w-12 text-right"
                >{{ boundedPercentage(item.percentage).toFixed(1) }}%</span
              >
            </div>
            <span class="text-right font-semibold">{{ item.duration }}</span>
            @if (item.project) {
              <ng-icon
                name="lucideChevronRight"
                class="justify-self-center text-muted-foreground"
              />
            }
          </div>
        }
      </div>
    } @else if (emptyMessage()) {
      <p class="ui-empty-state">{{ emptyMessage() }}</p>
    }
  `,
})
export class ProjectTimeListComponent {
  private readonly store = inject(Store);

  readonly items = input<readonly ProjectTimeListItem[]>([]);
  readonly emptyMessage = input('');

  selectProject(item: ProjectTimeListItem): void {
    if (item.project) {
      this.store.dispatch(new SelectProject(item.project.id));
    }
  }

  boundedPercentage(value: number): number {
    if (!Number.isFinite(value)) {
      return 0;
    }
    return Math.min(100, Math.max(0, value));
  }
}
