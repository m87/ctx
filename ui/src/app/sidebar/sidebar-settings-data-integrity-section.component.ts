import { HlmInputImports } from '@spartan-ng/helm/input';
import { ConfirmActionComponent } from '../shared/confirm-action.component';
import { HlmButton } from '@spartan-ng/helm/button';
import { viewChild, Component, computed, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTrash2 } from '@ng-icons/lucide';
import { injectMutation, injectQuery } from '@tanstack/angular-query-experimental';
import { ContextMutations } from '../../api/context/context.mutations';
import { IntervalMutations } from '../../api/interval/interval.mutations';
import { Interval } from '../../api/interval/interval.service';
import { IntegrityIssue, IntegrityReport } from '../../api/integrity/integrity.service';
import { IntegrityQueries } from '../../api/integrity/integrity.queries';
import { IntegrityMutations } from '../../api/integrity/integrity.mutations';
import { TimeZoneService } from '../shared/time-zone.service';

type IntegrityIssueGroup = {
  key: string;
  issue: IntegrityIssue;
  hiddenIssueCount: number;
};

type IntegrityIntervalTimeField = 'start' | 'end';

type IntegrityIntervalTimeInputs = {
  start?: string;
  end?: string;
};

@Component({
  selector: 'ctx-sidebar-settings-data-integrity-section',
  imports: [HlmInputImports, ConfirmActionComponent, NgIcon, HlmButton],
  providers: [provideIcons({ lucideTrash2 })],
  template: `
    <ctx-confirm-action />

    <div class="space-y-5">
      <div class="space-y-1.5">
        <div class="text-card-foreground text-sm font-semibold">Data integrity</div>
        <div class="text-dense">Check workspace assignments and references after migration.</div>
      </div>

      <button
        type="button"
        hlmBtn
        variant="outline"
        [disabled]="checkIntegrityMutation.isPending()"
        (click)="checkIntegrity()"
      >
        {{ checkIntegrityMutation.isPending() ? 'Checking...' : 'Run integrity check' }}
      </button>

      @if (integrityReport(); as report) {
        @if (hasRepairableIssues(report)) {
          <button
            type="button"
            hlmBtn
            class="h-10 px-4 text-sm"
            [disabled]="repairIntegrityMutation.isPending()"
            (click)="repairIntegrity()"
          >
            {{ repairIntegrityMutation.isPending() ? 'Repairing...' : 'Repair automatically' }}
          </button>
        }
      }

      @if (repairIntegrityMutation.data(); as repairResult) {
        <div class="ui-surface bg-muted/30 p-3 text-dense">
          Repaired {{ repairResult.repairedCount }} records. Issues that cannot be repaired safely
          remain listed below.
        </div>
      }

      @if (integrityReport(); as report) {
        <div
          class="ui-surface"
          [class.border-success]="report.healthy"
          [class.border-destructive]="!report.healthy"
        >
          <div
            class="font-medium"
            [class.text-success]="report.healthy"
            [class.text-destructive]="!report.healthy"
          >
            {{ report.healthy ? 'Integrity check passed' : 'Integrity issues found' }}
          </div>
          <div class="mt-2 text-xs text-muted-foreground">
            {{ report.workspaceCount }} workspaces, {{ report.contextCount }} contexts,
            {{ report.intervalCount }} intervals
          </div>
        </div>

        @if (visibleIntegrityIssueGroups().length > 0) {
          <div class="space-y-2">
            @for (group of visibleIntegrityIssueGroups(); track group.key) {
              @let issue = group.issue;
              <div class="ui-surface p-3 text-dense">
                <div class="flex items-start justify-between gap-3">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-medium text-foreground">{{ issue.code }}</span>
                    <span class="text-meta uppercase text-muted-foreground">
                      {{ issue.entityType }}
                    </span>
                    <span
                      class="rounded-full px-2 py-0.5 text-meta font-medium"
                      [class.bg-success/10]="issue.repairable"
                      [class.text-success]="issue.repairable"
                      [class.bg-warning/10]="!issue.repairable"
                      [class.text-warning]="!issue.repairable"
                    >
                      {{ issue.repairable ? 'Auto-repairable' : 'Manual action required' }}
                    </span>
                  </div>

                  @if (!issue.repairable && issue.entityId) {
                    <button
                      type="button"
                      hlmBtn
                      size="icon-sm"
                      variant="destructive"
                      [disabled]="isDeletingIntegrityEntity()"
                      [attr.aria-label]="'Delete problematic ' + issue.entityType"
                      [title]="'Delete ' + issue.entityType"
                      (click)="deleteIntegrityIssue(issue)"
                    >
                      <ng-icon name="lucideTrash2" class="text-lead"></ng-icon>
                    </button>
                  }
                </div>
                <div class="mt-1">{{ issue.description }}</div>

                @if (group.hiddenIssueCount > 0) {
                  <div
                    class="mt-2 rounded-md bg-muted/40 px-2 py-1.5 text-xs text-muted-foreground"
                  >
                    {{ group.hiddenIssueCount }} more integrity
                    {{ group.hiddenIssueCount === 1 ? 'issue was' : 'issues were' }} detected for
                    this {{ issue.entityType }}. Resolve this first step, then run the check again.
                  </div>
                }

                @if (issue.entityType === 'context' && issue.details?.name) {
                  <div class="mt-2 font-medium text-foreground">
                    {{ issue.details?.name }}
                  </div>
                }

                @if (issue.entityType === 'interval') {
                  <div class="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                    <span class="text-muted-foreground">Interval</span>
                    <span class="text-foreground">
                      {{ formatIntegrityTime(issue.details?.start) }} –
                      {{ formatIntegrityTime(issue.details?.end) }}
                    </span>
                    <span class="text-muted-foreground">Context</span>
                    <span class="font-mono break-all">
                      {{ issue.details?.contextId || '(missing)' }}
                    </span>
                  </div>
                }

                @if (isContextAssignmentIssue(issue)) {
                  <div class="mt-3 flex flex-col sm:flex-row gap-2">
                    <select
                      class="h-9 min-w-0 flex-1 rounded-md border border-border bg-background px-3 text-xs"
                      [value]="selectedIntegrityContext(issue.entityId)"
                      [disabled]="
                        availableIntegrityContexts().length === 0 ||
                        moveIntegrityIntervalMutation.isPending()
                      "
                      (change)="selectIntegrityContext(issue.entityId, getSelectValue($event))"
                    >
                      <option value="">
                        {{
                          integrityContextsQuery.isPending()
                            ? 'Loading contexts...'
                            : availableIntegrityContexts().length === 0
                              ? 'No contexts available'
                              : 'Select context...'
                        }}
                      </option>
                      @for (context of availableIntegrityContexts(); track context.id) {
                        <option [value]="context.id">
                          {{ context.name || '(unnamed context)' }} ·
                          {{ context.workspaceName || context.workspaceId }}
                        </option>
                      }
                    </select>
                    <button
                      type="button"
                      hlmBtn
                      class="h-9 px-3 text-xs"
                      [disabled]="
                        !selectedIntegrityContext(issue.entityId) ||
                        moveIntegrityIntervalMutation.isPending()
                      "
                      (click)="assignIntegrityContext(issue)"
                    >
                      {{ moveIntegrityIntervalMutation.isPending() ? 'Assigning...' : 'Assign' }}
                    </button>
                  </div>
                }

                @if (isIntervalTimeEditIssue(issue)) {
                  <div class="mt-3 rounded-md border bg-muted/20 p-3">
                    <div
                      class="mb-2 text-meta uppercase tracking-label text-muted-foreground font-semibold"
                    >
                      Set interval time
                    </div>
                    <div class="flex flex-col sm:flex-row gap-2 sm:items-end">
                      <label class="flex-1 text-xs text-muted-foreground">
                        Start
                        <input
                          hlmInput
                          type="datetime-local"
                          class="mt-1 h-9 w-full rounded-md border border-border bg-background px-3 text-xs text-foreground"
                          [value]="integrityIntervalTimeInput(issue, 'start')"
                          (input)="
                            setIntegrityIntervalTimeInput(
                              issue.entityId,
                              'start',
                              getInputValue($event)
                            )
                          "
                        />
                      </label>
                      <label class="flex-1 text-xs text-muted-foreground">
                        End
                        <input
                          hlmInput
                          type="datetime-local"
                          class="mt-1 h-9 w-full rounded-md border border-border bg-background px-3 text-xs text-foreground"
                          [value]="integrityIntervalTimeInput(issue, 'end')"
                          (input)="
                            setIntegrityIntervalTimeInput(
                              issue.entityId,
                              'end',
                              getInputValue($event)
                            )
                          "
                        />
                      </label>
                      <button
                        type="button"
                        hlmBtn
                        class="h-9 px-3 text-xs"
                        [disabled]="
                          updateIntegrityIntervalMutation.isPending() || !issue.details?.contextId
                        "
                        (click)="saveIntegrityIntervalTime(issue)"
                      >
                        {{
                          updateIntegrityIntervalMutation.isPending() ? 'Saving...' : 'Save time'
                        }}
                      </button>
                    </div>
                    @if (integrityIntervalTimeError(issue.entityId)) {
                      <div class="mt-2 text-xs text-destructive">
                        {{ integrityIntervalTimeError(issue.entityId) }}
                      </div>
                    }
                    @if (!issue.details?.contextId) {
                      <div class="mt-2 text-xs text-muted-foreground">
                        Assign a context first, then set the interval time.
                      </div>
                    }
                  </div>
                }

                @if (issue.details?.workspaceId && !isContextAssignmentIssue(issue)) {
                  <div class="mt-1 text-xs">
                    <span class="text-muted-foreground">Workspace:</span>
                    <span class="ml-2 font-mono break-all">
                      {{ issue.details?.workspaceId }}
                    </span>
                  </div>
                }

                <div class="mt-2 font-mono text-meta break-all text-muted-foreground">
                  ID: {{ issue.entityId || '(missing id)' }}
                </div>
              </div>
            }
          </div>
        }
      }
    </div>
  `,
})
export class SidebarSettingsDataIntegritySectionComponent {
  private integrityQueries = inject(IntegrityQueries);
  private integrityMutations = inject(IntegrityMutations);
  private contextMutations = inject(ContextMutations);
  private intervalMutations = inject(IntervalMutations);
  private timeZone = inject(TimeZoneService);

  integrityQuery = injectQuery(() => this.integrityQueries.integrity());

  private readonly latestIntegrityReport = signal<IntegrityReport | undefined>(undefined);
  readonly integrityReport = computed(
    () => this.latestIntegrityReport() ?? this.integrityQuery.data(),
  );
  integrityContextsQuery = injectQuery(() =>
    this.integrityQueries.integrityContexts(
      this.integrityReport()?.issues.some((issue) => this.isContextAssignmentIssue(issue)) ?? false,
    ),
  );
  readonly availableIntegrityContexts = computed(() => this.integrityContextsQuery.data() ?? []);
  readonly visibleIntegrityIssueGroups = computed(() =>
    this.groupIntegrityIssues(this.integrityReport()?.issues ?? []),
  );

  checkIntegrityMutation = injectMutation(() => this.integrityMutations.checkIntegrity());
  repairIntegrityMutation = injectMutation(() => this.integrityMutations.repairIntegrity());
  deleteIntegrityContextMutation = injectMutation(() => this.contextMutations.delete());
  deleteIntegrityIntervalMutation = injectMutation(() => this.intervalMutations.delete());
  moveIntegrityIntervalMutation = injectMutation(() => this.intervalMutations.move());
  updateIntegrityIntervalMutation = injectMutation(() => this.intervalMutations.update());

  private readonly integrityContextSelections = signal<Record<string, string>>({});
  private readonly integrityIntervalTimeInputs = signal<
    Record<string, IntegrityIntervalTimeInputs>
  >({});
  private readonly integrityIntervalTimeErrors = signal<Record<string, string>>({});

  checkIntegrity(): void {
    this.checkIntegrityMutation.mutate(undefined, {
      onSuccess: (report) => this.updateIntegrityReport(report),
    });
  }

  repairIntegrity(): void {
    this.repairIntegrityMutation.mutate(undefined, {
      onSuccess: (result) => this.updateIntegrityReport(result.report),
    });
  }

  hasRepairableIssues(report: IntegrityReport): boolean {
    return report.issues.some((issue) => issue.repairable);
  }

  isDeletingIntegrityEntity(): boolean {
    return (
      this.deleteIntegrityContextMutation.isPending() ||
      this.deleteIntegrityIntervalMutation.isPending()
    );
  }

  isContextAssignmentIssue(issue: IntegrityIssue): boolean {
    return (
      issue.entityType === 'interval' &&
      (issue.code === 'INTERVAL_MISSING_CONTEXT' || issue.code === 'INTERVAL_CONTEXT_NOT_FOUND')
    );
  }

  isIntervalTimeEditIssue(issue: IntegrityIssue): boolean {
    return issue.entityType === 'interval' && issue.code === 'INACTIVE_INTERVAL_MISSING_TIME';
  }

  private groupIntegrityIssues(issues: IntegrityIssue[]): IntegrityIssueGroup[] {
    const groupedIssues = new Map<string, IntegrityIssue[]>();
    const keys: string[] = [];

    issues.forEach((issue, index) => {
      const key = issue.entityId
        ? `${issue.entityType}:${issue.entityId}`
        : `${issue.entityType}:missing-id:${index}`;

      if (!groupedIssues.has(key)) {
        groupedIssues.set(key, []);
        keys.push(key);
      }

      groupedIssues.get(key)?.push(issue);
    });

    return keys.map((key) => {
      const groupIssues = groupedIssues.get(key) ?? [];
      const issue =
        groupIssues.find((item) => this.isContextAssignmentIssue(item)) ?? groupIssues[0];

      return {
        key,
        issue,
        hiddenIssueCount: Math.max(0, groupIssues.length - 1),
      };
    });
  }

  selectedIntegrityContext(intervalId: string): string {
    return this.integrityContextSelections()[intervalId] ?? '';
  }

  selectIntegrityContext(intervalId: string, contextId: string): void {
    this.integrityContextSelections.update((selections) => ({
      ...selections,
      [intervalId]: contextId,
    }));
  }

  assignIntegrityContext(issue: IntegrityIssue): void {
    const targetContextId = this.selectedIntegrityContext(issue.entityId);
    if (!this.isContextAssignmentIssue(issue) || !issue.entityId || !targetContextId) {
      return;
    }

    this.moveIntegrityIntervalMutation.mutate(
      { id: issue.entityId, targetContextId },
      { onSuccess: () => this.refreshIntegrityReport() },
    );
  }

  integrityIntervalTimeInput(issue: IntegrityIssue, field: IntegrityIntervalTimeField): string {
    const savedValue = this.integrityIntervalTimeInputs()[issue.entityId]?.[field];
    if (savedValue !== undefined) {
      return savedValue;
    }

    return this.integrityDateTimeToInputValue(issue.details?.[field]);
  }

  setIntegrityIntervalTimeInput(
    intervalId: string,
    field: IntegrityIntervalTimeField,
    value: string,
  ): void {
    this.integrityIntervalTimeInputs.update((inputs) => ({
      ...inputs,
      [intervalId]: {
        ...(inputs[intervalId] ?? {}),
        [field]: value,
      },
    }));
    this.setIntegrityIntervalTimeError(intervalId, '');
  }

  integrityIntervalTimeError(intervalId: string): string {
    return this.integrityIntervalTimeErrors()[intervalId] ?? '';
  }

  saveIntegrityIntervalTime(issue: IntegrityIssue): void {
    if (!this.isIntervalTimeEditIssue(issue) || !issue.entityId) {
      return;
    }

    const contextId = issue.details?.contextId ?? '';
    if (!contextId) {
      this.setIntegrityIntervalTimeError(issue.entityId, 'Assign a context first.');
      return;
    }

    const parsed = this.parseIntegrityIntervalTimeInputs(
      issue.entityId,
      this.integrityIntervalTimeInput(issue, 'start'),
      this.integrityIntervalTimeInput(issue, 'end'),
    );
    if (!parsed) {
      return;
    }

    const interval: Interval = {
      id: issue.entityId,
      contextId,
      start: parsed.start,
      end: parsed.end,
      duration: 0,
      workspaceId: issue.details?.workspaceId ?? '',
    };

    this.updateIntegrityIntervalMutation.mutate(
      { id: issue.entityId, interval },
      {
        onSuccess: () => {
          this.clearIntegrityIntervalTimeState(issue.entityId);
          this.refreshIntegrityReport();
        },
      },
    );
  }

  getSelectValue(event: Event): string {
    return (event.target as HTMLSelectElement).value;
  }

  getInputValue(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  readonly confirm = viewChild.required(ConfirmActionComponent);

  async deleteIntegrityIssue(issue: IntegrityIssue): Promise<void> {
    if (issue.repairable || !issue.entityId) {
      return;
    }

    const entityLabel = issue.details?.name
      ? `${issue.entityType} "${issue.details.name}"`
      : `${issue.entityType} "${issue.entityId}"`;
    if (
      !(await this.confirm().ask(`Delete ${entityLabel}? This action cannot be undone.`, 'Delete'))
    ) {
      return;
    }

    if (issue.entityType === 'context') {
      this.deleteIntegrityContextMutation.mutate(issue.entityId, {
        onSuccess: () => this.refreshIntegrityReport(),
      });
      return;
    }

    this.deleteIntegrityIntervalMutation.mutate(
      {
        id: issue.entityId,
        contextId: issue.details?.contextId ?? '',
      },
      { onSuccess: () => this.refreshIntegrityReport() },
    );
  }

  formatIntegrityTime(value: string | undefined): string {
    if (!value) {
      return 'Not set';
    }

    return this.timeZone.formatDateTime(value);
  }

  private integrityDateTimeToInputValue(value: string | undefined): string {
    return this.timeZone.toInputValue(value);
  }

  private parseIntegrityIntervalTimeInputs(
    intervalId: string,
    startInput: string,
    endInput: string,
  ): { start: string; end: string } | null {
    const start = this.timeZone.inputToUTC(startInput);
    const end = this.timeZone.inputToUTC(endInput);

    if (!start || !end) {
      this.setIntegrityIntervalTimeError(intervalId, 'Set both start and end date/time.');
      return null;
    }

    if (Date.parse(end) <= Date.parse(start)) {
      this.setIntegrityIntervalTimeError(intervalId, 'End must be later than start.');
      return null;
    }

    return {
      start,
      end,
    };
  }

  private setIntegrityIntervalTimeError(intervalId: string, message: string): void {
    this.integrityIntervalTimeErrors.update((errors) => ({
      ...errors,
      [intervalId]: message,
    }));
  }

  private clearIntegrityIntervalTimeState(intervalId: string): void {
    this.integrityIntervalTimeInputs.update((inputs) => {
      const next = { ...inputs };
      delete next[intervalId];
      return next;
    });
    this.integrityIntervalTimeErrors.update((errors) => {
      const next = { ...errors };
      delete next[intervalId];
      return next;
    });
  }

  private refreshIntegrityReport(): void {
    void this.integrityQuery.refetch().then(({ data: report }) => {
      if (report) {
        this.updateIntegrityReport(report);
      }
    });
  }

  private updateIntegrityReport(report: IntegrityReport): void {
    this.latestIntegrityReport.set(report);
    if (report.issues.some((issue) => this.isContextAssignmentIssue(issue))) {
      void this.integrityContextsQuery.refetch();
    }
  }
}
