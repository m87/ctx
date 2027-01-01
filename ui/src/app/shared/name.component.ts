import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { HlmLabel } from '@spartan-ng/helm/label';
import { DetailEditDialogComponent, EditRequest } from './detail-edit-dialog.component';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { Component, computed, input, output, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePencil } from '@ng-icons/lucide';
import type { Tag } from '../../api/context/context.service';
import { LinkifiedTextComponent } from './linkified-text.component';
import type { LinkRuleValues } from './link-rules.service';

export interface NameSaveValue {
  name: string;
  description: string;
  tags?: Tag[];
}

export function parseTagNames(value: string): string[] {
  return [
    ...new Set(
      value
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0),
    ),
  ];
}

export function resolveTags(value: string, tags: readonly Tag[]): Tag[] {
  const existingTags = new Map(tags.map((tag) => [tag.name, tag]));
  return parseTagNames(value).map((name) => existingTags.get(name) ?? { id: '', name });
}

@Component({
  selector: 'ctx-name',
  imports: [
    DetailEditDialogComponent,
    HlmFieldImports,
    HlmButtonImports,
    HlmBadge,
    HlmInputImports,
    HlmTextarea,
    HlmLabel,
    NgIcon,
    LinkifiedTextComponent,
  ],
  providers: [provideIcons({ lucidePencil })],
  template: `
    <div class="w-full min-w-0">
      <div class="ui-page-kicker flex items-center gap-2">
        @if (accentColor()) {
          <span class="w-2 h-2 rounded-full" [style.background-color]="accentColor()"></span>
        }
        <span>{{ label() }}</span>
      </div>

      <div class="mt-1 flex items-start gap-3">
        <div class="min-w-0 flex-1">
          @if (compact()) {
            <div class="text-sm font-medium truncate">
              <ctx-linkified-text [text]="name()" [values]="linkValues()" />
            </div>
          } @else {
            <h1 class="ui-page-title text-xl sm:text-2xl">
              <ctx-linkified-text [text]="name()" [values]="linkValues()" />
            </h1>
          }
          @if (showDescription()) {
            @if (description()) {
              <p class="mt-1 whitespace-pre-wrap wrap-anywhere text-sm text-muted-foreground/90">
                <ctx-linkified-text [text]="description() ?? ''" [values]="linkValues()" />
              </p>
            } @else {
              <p class="mt-1 text-sm text-muted-foreground">{{ emptyDescription() }}</p>
            }
          }

          @if (showTags() && tags().length > 0) {
            <div class="flex flex-wrap items-center gap-1.5 md:gap-2 mt-2">
              @for (tag of tags(); track tag.id || tag.name) {
                <span
                  hlmBadge
                  variant="outline"
                  class="max-w-full rounded-md bg-primary/10 px-2 py-0.5 text-meta font-medium text-primary"
                >
                  <span class="truncate">#{{ tag.name }}</span>
                </span>
              }
            </div>
          }
        </div>

        @if (!readonly()) {
          <button
            type="button"
            hlmBtn
            variant="outline"
            size="icon"
            [attr.aria-label]="editTitle()"
            [title]="editTitle()"
            [disabled]="savePending()"
            aria-haspopup="dialog"
            (click)="startEdit(); dialog.open()"
          >
            <ng-icon name="lucidePencil"></ng-icon>
          </button>
        }
      </div>
    </div>
    <ctx-detail-edit-dialog
      #dialog
      [title]="editTitle()"
      [subject]="name()"
      [compact]="!showDescription() && !showTags()"
      [value]="draft()"
      [valid]="!readonly() && !!draft().name"
      (save)="save.emit($event)"
    >
      <ng-template>
        <hlm-field class="min-w-0 gap-2">
          <label hlmLabel for="detail-edit-name">Name</label>
          <input
            hlmInput
            id="detail-edit-name"
            class="bg-background text-foreground"
            [value]="editName()"
            (input)="editName.set(getInputValue($event))"
            [placeholder]="namePlaceholder()"
            [disabled]="dialog.pending()"
            autocomplete="off"
            required
          />
        </hlm-field>
        @if (showDescription()) {
          <hlm-field class="min-w-0 gap-2">
            <label hlmLabel for="detail-edit-description">Description</label>
            <textarea
              hlmTextarea
              id="detail-edit-description"
              class="min-h-24 resize-y bg-background text-foreground"
              [value]="editDescription()"
              (input)="editDescription.set(getInputValue($event))"
              [placeholder]="descriptionPlaceholder()"
              [disabled]="dialog.pending()"
            ></textarea>
          </hlm-field>
        }
        @if (showTags()) {
          <hlm-field class="min-w-0 gap-2">
            <label hlmLabel for="detail-edit-tags">Tags</label>
            <input
              hlmInput
              id="detail-edit-tags"
              aria-describedby="detail-tags-hint"
              class="bg-background text-foreground"
              [value]="editTagsInput()"
              (input)="editTagsInput.set(getInputValue($event))"
              [placeholder]="tagsPlaceholder()"
              [disabled]="dialog.pending()"
              autocomplete="off"
            />
            <p hlmFieldDescription id="detail-tags-hint" class="text-xs">
              Separate tags with commas.
            </p>
          </hlm-field>
          @if (draft().tags?.length) {
            <div class="flex min-w-0 flex-wrap gap-1.5">
              @for (tag of draft().tags; track tag.name) {
                <span
                  hlmBadge
                  variant="outline"
                  class="max-w-full rounded-md bg-primary/10 px-2 py-0.5 text-meta font-medium text-primary"
                >
                  <span class="truncate">#{{ tag.name }}</span>
                </span>
              }
            </div>
          }
        }
      </ng-template>
    </ctx-detail-edit-dialog>
  `,
})
export class NameComponent {
  readonly label = input('Name');
  readonly name = input('');
  readonly description = input<string | null>('');
  readonly tags = input<readonly Tag[]>([]);
  readonly linkValues = input<LinkRuleValues>({});
  readonly showDescription = input(true);
  readonly showTags = input(false);
  readonly savePending = input(false);
  readonly readonly = input(false);
  readonly compact = input(false);
  readonly accentColor = input<string | null>(null);
  readonly emptyDescription = input('No description');
  readonly namePlaceholder = input('Name');
  readonly descriptionPlaceholder = input('Description');
  readonly tagsPlaceholder = input('design, review');
  readonly save = output<EditRequest<NameSaveValue>>();

  readonly editTitle = computed(() => 'Edit ' + this.label().toLowerCase());
  readonly editName = signal('');
  readonly editDescription = signal('');
  readonly editTagsInput = signal('');

  readonly draft = computed<NameSaveValue>(() => ({
    name: this.editName().trim(),
    description: this.editDescription().trim(),
    tags: this.showTags() ? resolveTags(this.editTagsInput(), this.tags()) : undefined,
  }));

  startEdit(): void {
    if (this.readonly()) {
      return;
    }

    this.editName.set(this.name());
    this.editDescription.set(this.description() ?? '');
    this.editTagsInput.set(
      this.tags()
        .map((tag) => tag.name)
        .join(', '),
    );
  }

  getInputValue(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }
}
