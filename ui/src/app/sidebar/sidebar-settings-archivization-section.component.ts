import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmButton } from '@spartan-ng/helm/button';
import { ConfirmActionComponent } from '../shared/confirm-action.component';
import { viewChild, Component, computed, inject, signal } from '@angular/core';
import { injectMutation, injectQuery } from '@tanstack/angular-query-experimental';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { ContextMutations } from '../../api/context/context.mutations';
import { ContextQueries } from '../../api/context/context.queries';
import { Store } from '@ngxs/store';
import { WorkspaceState } from './workspace.state';
import { QueryErrorStateComponent } from '../shared/query-error-state.component';
import { TimeZoneService } from '../shared/time-zone.service';

const DEFAULT_ARCHIVE_DAYS = '30';
const MAX_ARCHIVE_DAYS = 365000;

@Component({
  selector: 'ctx-sidebar-settings-archivization-section',
  imports: [
    HlmBadge,
    HlmInputImports,
    HlmButton,
    ConfirmActionComponent,
    HlmSkeletonImports,
    QueryErrorStateComponent,
  ],
  template: `
    <ctx-confirm-action />

    <div class="space-y-4">
      <div class="space-y-1.5">
        <div class="flex items-center gap-2">
          <div class="text-card-foreground text-sm font-semibold">Archive inactive contexts</div>
          <span hlmBadge variant="outline" class="text-meta text-muted-foreground">
            Workspace
          </span>
        </div>
        <div class="text-dense">
          Archive every context whose latest interval is older than the selected threshold. Contexts
          without intervals and already archived contexts are ignored.
        </div>
      </div>

      <div class="space-y-2">
        <label for="archive-older-than-days" class="text-foreground font-medium text-sm">
          Inactive for at least
        </label>
        <div class="flex items-center gap-2">
          <input
            hlmInput
            id="archive-older-than-days"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            class="w-32 bg-background text-foreground"
            [value]="daysInput()"
            [attr.aria-invalid]="!validDays()"
            (input)="setDaysInput($event)"
          />
          <span class="text-dense">days</span>
        </div>
        @if (!validDays()) {
          <div class="text-xs text-destructive">
            Enter a whole number between 1 and {{ maxArchiveDays }}.
          </div>
        }
      </div>

      @if (!activeWorkspaceId()) {
        <div class="ui-placeholder p-5">Select a workspace to preview contexts.</div>
      } @else if (validDays()) {
        @if (showPreviewError()) {
          <ctx-query-error-state
            class="min-h-40"
            [error]="archiveCandidatesQuery.error()"
            [paused]="archiveCandidatesQuery.isPaused()"
            resourceName="archive preview"
            [retrying]="archiveCandidatesQuery.isFetching()"
            (retry)="retryPreview()"
          ></ctx-query-error-state>
        } @else if (archiveCandidatesQuery.isLoading()) {
          <div class="space-y-3" role="status">
            <span class="sr-only">Loading archive candidates</span>
            <hlm-skeleton class="h-4 w-64 max-w-full" />
            @for (item of candidateSkeletonItems; track item) {
              <div class="rounded-lg border p-3">
                <hlm-skeleton class="h-3.5 w-2/5 mb-2" />
                <hlm-skeleton class="h-3 w-48 max-w-full" />
              </div>
            }
          </div>
        } @else if (archiveCandidatesQuery.data(); as preview) {
          <div class="space-y-3">
            <div class="text-dense">
              Cutoff:
              <span class="font-medium text-foreground">{{ formatCutoff(preview.cutoff) }}</span>
            </div>

            <div class="flex items-center justify-between gap-3">
              <div class="text-foreground font-medium text-sm">Contexts to archive</div>
              <span hlmBadge variant="outline" class="text-meta text-muted-foreground">
                {{ preview.contexts.length }}
              </span>
            </div>

            @if (preview.contexts.length > 0) {
              <div class="tracking-list">
                @for (context of preview.contexts; track context.id) {
                  <div class="tracking-row tracking-detail">
                    <div class="flex min-w-0 flex-1 items-center justify-between gap-3">
                      <div class="min-w-0">
                        <div class="font-medium text-foreground truncate">{{ context.name }}</div>
                        @if (context.project; as project) {
                          <div class="mt-0.5 text-meta truncate">Project: {{ project.name }}</div>
                        }
                      </div>
                      <div class="shrink-0 text-right text-meta">
                        Latest interval<br />
                        <span class="text-foreground">{{
                          formatLastInterval(context.lastIntervalAt)
                        }}</span>
                      </div>
                    </div>
                  </div>
                }
              </div>

              <button
                type="button"
                hlmBtn
                variant="destructive"
                [disabled]="archiveMutation.isPending() || archiveCandidatesQuery.isFetching()"
                (click)="archiveContexts()"
              >
                {{
                  archiveMutation.isPending()
                    ? 'Archiving...'
                    : 'Archive ' +
                      preview.contexts.length +
                      (preview.contexts.length === 1 ? ' context' : ' contexts')
                }}
              </button>
            } @else {
              <div class="ui-placeholder p-5">No contexts match this threshold.</div>
            }
          </div>
        }
      }

      @if (lastArchivedCount() !== null) {
        <div class="ui-notice ui-notice-success" aria-live="polite">
          Archived {{ lastArchivedCount() }}
          {{ lastArchivedCount() === 1 ? 'context' : 'contexts' }}.
        </div>
      }
    </div>
  `,
})
export class SidebarSettingsArchivizationSectionComponent {
  private readonly store = inject(Store);
  private readonly contextQueries = inject(ContextQueries);
  private readonly contextMutations = inject(ContextMutations);
  private readonly timeZone = inject(TimeZoneService);

  readonly maxArchiveDays = MAX_ARCHIVE_DAYS;
  readonly candidateSkeletonItems = [0, 1, 2];
  readonly daysInput = signal(DEFAULT_ARCHIVE_DAYS);
  readonly lastArchivedCount = signal<number | null>(null);
  readonly activeWorkspaceId = this.store.selectSignal(WorkspaceState.selectedWorkspaceId);
  readonly olderThanDays = computed(() => this.parseDays(this.daysInput()));
  readonly validDays = computed(() => this.olderThanDays() !== null);

  readonly archiveCandidatesQuery = injectQuery(() =>
    this.contextQueries.archiveCandidates(
      this.activeWorkspaceId(),
      this.olderThanDays() ?? 0,
      this.timeZone.effectiveTimeZone(),
    ),
  );
  readonly archiveMutation = injectMutation(() => this.contextMutations.bulkArchive());
  readonly showPreviewError = computed(
    () =>
      this.archiveCandidatesQuery.data() === undefined &&
      (this.archiveCandidatesQuery.isError() || this.archiveCandidatesQuery.isPaused()),
  );

  setDaysInput(event: Event): void {
    this.daysInput.set((event.target as HTMLInputElement).value);
    this.lastArchivedCount.set(null);
  }

  readonly confirm = viewChild.required(ConfirmActionComponent);

  async archiveContexts(): Promise<void> {
    const workspaceId = this.activeWorkspaceId();
    const olderThanDays = this.olderThanDays();
    const count = this.archiveCandidatesQuery.data()?.contexts.length ?? 0;
    if (!workspaceId || olderThanDays === null || count === 0) {
      return;
    }

    if (
      !(await this.confirm().ask(
        `Archive ${count} ${count === 1 ? 'context' : 'contexts'}?`,
        'Archive',
      ))
    ) {
      return;
    }

    this.archiveMutation.mutate(
      { workspaceId, olderThanDays, timeZone: this.timeZone.effectiveTimeZone() },
      {
        onSuccess: (result) => this.lastArchivedCount.set(result.archivedCount),
      },
    );
  }

  retryPreview(): void {
    void this.archiveCandidatesQuery.refetch();
  }

  formatCutoff(value: string): string {
    return this.timeZone.formatDate(value);
  }

  formatLastInterval(value: string): string {
    return this.timeZone.formatDateTime(value);
  }

  private parseDays(value: string): number | null {
    const normalized = value.trim();
    if (!/^[1-9]\d*$/.test(normalized)) {
      return null;
    }

    const days = Number(normalized);
    return Number.isSafeInteger(days) && days <= MAX_ARCHIVE_DAYS ? days : null;
  }
}
