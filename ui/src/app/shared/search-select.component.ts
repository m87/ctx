import { HlmInputImports } from '@spartan-ng/helm/input';
import { Component, computed, ElementRef, inject, input, output, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck, lucideSearch } from '@ng-icons/lucide';

export interface SearchSelectOption {
  value: string;
  label: string;
  color?: string;
  description?: string;
  badge?: string;
  keywords?: readonly string[];
}

@Component({
  selector: 'ctx-search-select',
  imports: [NgIcon, HlmInputImports],
  providers: [provideIcons({ lucideCheck, lucideSearch })],
  host: {
    class: 'block min-w-0',
  },
  template: `
    <div
      [class]="
        embedded()
          ? 'overflow-hidden bg-transparent'
          : 'overflow-hidden rounded-xl border border-input bg-popover text-popover-foreground shadow-xs'
      "
      [class.pointer-events-none]="disabled()"
      [class.opacity-60]="disabled()"
      [attr.aria-busy]="disabled()"
    >
      @if (showSearch()) {
        <div class="ui-panel-search text-muted-foreground">
          <ng-icon name="lucideSearch" class="shrink-0 text-sm text-muted-foreground"></ng-icon>
          <input
            [id]="inputId()"
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="true"
            autocomplete="off"
            hlmInput
            class="ui-panel-search-input"
            [attr.aria-label]="ariaLabel()"
            [attr.aria-controls]="listboxId()"
            [attr.aria-activedescendant]="activeOptionId()"
            [placeholder]="searchPlaceholder()"
            [disabled]="disabled()"
            [value]="search()"
            (input)="updateSearch($event)"
            (keydown)="handleSearchKeydown($event)"
          />
        </div>
      }

      <div
        [id]="listboxId()"
        class="ui-panel-list max-h-[min(14rem,35dvh)]"
        role="listbox"
        [attr.aria-label]="ariaLabel()"
      >
        @for (option of filteredOptions(); track option.value; let index = $index) {
          <button
            [id]="optionId(index)"
            type="button"
            class="ui-option focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            role="option"
            [disabled]="disabled()"
            [attr.aria-selected]="value() === option.value"
            [class.is-selected]="
              activeIndex() === index || (activeIndex() === -1 && value() === option.value)
            "
            (click)="selectOption(option)"
            (mouseenter)="activeIndex.set(index)"
          >
            <span
              class="ui-option-dot"
              [style.background-color]="option.color ?? 'var(--muted-foreground)'"
              aria-hidden="true"
            ></span>
            <span class="min-w-0 flex-1">
              <span class="flex min-w-0 items-center gap-2">
                <span class="min-w-0 truncate text-dense font-medium">
                  {{ option.label }}
                </span>
                @if (option.badge) {
                  <span
                    class="max-w-28 shrink-0 truncate rounded-md bg-primary/10 px-1.5 py-0.5 text-caption font-medium text-primary"
                  >
                    {{ option.badge }}
                  </span>
                }
              </span>
              @if (option.description) {
                <span class="block truncate text-meta text-muted-foreground">
                  {{ option.description }}
                </span>
              }
            </span>
            @if (value() === option.value) {
              <ng-icon name="lucideCheck" class="shrink-0 text-sm text-foreground"></ng-icon>
            }
          </button>
        } @empty {
          <div class="px-4 py-8 text-center text-xs text-muted-foreground">
            {{ emptyText() }}
          </div>
        }
      </div>
    </div>
  `,
})
export class SearchSelectComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly inputId = input.required<string>();
  readonly options = input.required<readonly SearchSelectOption[]>();
  readonly value = input('');
  readonly ariaLabel = input('Options');
  readonly searchPlaceholder = input('Search…');
  readonly emptyText = input('No matching options');
  readonly showSearch = input(true);
  readonly embedded = input(false);
  readonly disabled = input(false);
  readonly selectionChange = output<string>();

  readonly search = signal('');
  readonly activeIndex = signal(-1);
  readonly listboxId = computed(() => `${this.inputId()}-listbox`);
  readonly filteredOptions = computed(() => {
    const search = this.search().trim().toLocaleLowerCase();
    if (!search) {
      return this.options();
    }

    return this.options().filter((option) =>
      [option.label, option.description, option.badge, ...(option.keywords ?? [])]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLocaleLowerCase().includes(search)),
    );
  });
  readonly activeOptionId = computed(() => {
    const index = this.activeIndex();
    return index >= 0 && index < this.filteredOptions().length ? this.optionId(index) : null;
  });

  updateSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
    this.activeIndex.set(this.filteredOptions().length > 0 ? 0 : -1);
  }

  handleSearchKeydown(event: KeyboardEvent): void {
    const options = this.filteredOptions();
    if (options.length === 0) {
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const current = this.activeIndex();
      const next = current < 0 ? (direction > 0 ? 0 : options.length - 1) : current + direction;
      const index = (next + options.length) % options.length;
      this.activeIndex.set(index);
      this.host.nativeElement
        .querySelectorAll<HTMLElement>('[role="option"]')
        [index]?.scrollIntoView?.({ block: 'nearest' });
      return;
    }

    if (event.key === 'Enter' && this.activeOptionId() !== null) {
      event.preventDefault();
      this.selectOption(options[this.activeIndex()]);
    }
  }

  selectOption(option: SearchSelectOption): void {
    if (!this.disabled()) {
      this.selectionChange.emit(option.value);
    }
  }

  optionId(index: number): string {
    return `${this.inputId()}-option-${index}`;
  }
}
