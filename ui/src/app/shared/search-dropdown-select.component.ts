import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import {
  afterRenderEffect,
  Component,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideLayers,
  lucideCheck,
  lucideChevronDown,
  lucidePlus,
  lucideX,
} from '@ng-icons/lucide';
import { SearchSelectComponent, SearchSelectOption } from './search-select.component';

export type SearchDropdownSelectVariant = 'default' | 'verbose';

@Component({
  selector: 'ctx-search-dropdown-select',
  imports: [HlmButton, HlmInputImports, NgIcon, SearchSelectComponent],
  providers: [provideIcons({ lucideLayers, lucideCheck, lucideChevronDown, lucidePlus, lucideX })],
  host: {
    class: 'block min-w-0',
    '(keydown.escape)': 'dismiss($event)',
    '(focusout)': 'onFocusOut($event)',
  },
  template: `
    <div class="relative">
      <button
        type="button"
        #trigger
        [class]="triggerClasses()"
        aria-haspopup="listbox"
        [attr.aria-expanded]="open()"
        [attr.aria-label]="ariaLabel()"
        [disabled]="disabled()"
        (click)="toggle()"
      >
        @if (variant() === 'verbose') {
          <span
            class="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"
            ><ng-icon name="lucideLayers"
          /></span>
          <span class="flex min-w-0 flex-1 flex-col-reverse gap-0.5">
            @if (selectedOption(); as selected) {
              <span class="truncate text-dense font-semibold leading-tight">
                {{ selected.label }}
              </span>
              <span class="truncate text-meta leading-tight text-muted-foreground">
                {{ selected.description || 'Workspace' }}
              </span>
            } @else {
              <span class="truncate text-dense leading-tight text-muted-foreground">
                {{ placeholder() }}
              </span>
              <span class="text-meta leading-tight text-muted-foreground/70"> Workspace </span>
            }
          </span>
          <span class="shrink-0 text-muted-foreground">
            <ng-icon
              name="lucideChevronDown"
              class="text-xs transition-transform"
              [class.rotate-180]="open()"
            ></ng-icon>
          </span>
        } @else {
          @if (selectedOption(); as selected) {
            <span class="flex min-w-0 items-center gap-1.5">
              <span class="min-w-0 truncate">{{ selected.label }}</span>
              @if (selected.badge) {
                <span
                  class="max-w-20 shrink-0 truncate rounded-md bg-primary/10 px-1.5 py-0.5 text-label font-medium text-primary"
                >
                  {{ selected.badge }}
                </span>
              }
            </span>
          } @else {
            <span class="truncate text-muted-foreground">{{ placeholder() }}</span>
          }
          <ng-icon
            name="lucideChevronDown"
            class="shrink-0 text-xs text-muted-foreground transition-transform"
            [class.rotate-180]="open()"
          ></ng-icon>
        }
      </button>

      @if (open()) {
        <div
          class="ui-panel absolute top-full mt-1.5 min-w-full max-w-[calc(100vw-1.5rem)]"
          [class.left-0]="align() === 'start'"
          [class.right-0]="align() === 'end'"
          [style.width]="panelWidth()"
        >
          <ctx-search-select
            [inputId]="inputId()"
            [ariaLabel]="ariaLabel()"
            [searchPlaceholder]="searchPlaceholder()"
            [emptyText]="emptyText()"
            [options]="options()"
            [value]="value()"
            [showSearch]="searchable()"
            [embedded]="true"
            (selectionChange)="select($event)"
          ></ctx-search-select>

          @if (actionExpanded()) {
            <div class="ui-panel-footer">
              <div class="flex min-w-0 items-center gap-1">
                <input
                  type="text"
                  class="h-8 min-w-0 flex-1 px-2 text-dense"
                  [placeholder]="actionInputPlaceholder()"
                  [attr.aria-label]="actionInputAriaLabel()"
                  [value]="actionValue()"
                  [disabled]="actionPending()"
                  (input)="updateActionValue($event)"
                  (keydown.enter)="actionConfirm.emit()"
                  hlmInput
                  #actionInput
                />
                <button
                  type="button"
                  hlmBtn
                  variant="ghost"
                  size="icon-sm"
                  [attr.aria-label]="actionConfirmAriaLabel()"
                  [disabled]="actionPending()"
                  (click)="actionConfirm.emit()"
                >
                  <ng-icon name="lucideCheck"></ng-icon>
                </button>
                <button
                  type="button"
                  hlmBtn
                  variant="ghost"
                  size="icon-sm"
                  [attr.aria-label]="actionCancelAriaLabel()"
                  [disabled]="actionPending()"
                  (click)="actionCancel.emit()"
                >
                  <ng-icon name="lucideX"></ng-icon>
                </button>
              </div>
            </div>
          } @else if (actionLabel()) {
            <div class="ui-panel-footer">
              <button
                type="button"
                hlmBtn
                variant="ghost"
                size="sm"
                class="w-full justify-start text-dense"
                (click)="triggerAction()"
              >
                <ng-icon name="lucidePlus" class="text-xs"></ng-icon>
                {{ actionLabel() }}
              </button>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class SearchDropdownSelectComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly inputId = input.required<string>();
  readonly options = input.required<readonly SearchSelectOption[]>();
  readonly value = input('');
  readonly ariaLabel = input('Options');
  readonly placeholder = input('Select…');
  readonly searchPlaceholder = input('Search…');
  readonly emptyText = input('No matching options');
  readonly searchable = input(true);
  readonly disabled = input(false);
  readonly variant = input<SearchDropdownSelectVariant>('default');
  readonly align = input<'start' | 'end'>('start');
  readonly panelWidth = input('20rem');
  readonly actionLabel = input('');
  readonly actionExpanded = input(false);
  readonly keepOpenOnAction = input(false);
  readonly actionInputPlaceholder = input('Name');
  readonly actionInputAriaLabel = input('Name');
  readonly actionConfirmAriaLabel = input('Confirm');
  readonly actionCancelAriaLabel = input('Cancel');
  readonly actionValue = input('');
  readonly actionPending = input(false);
  readonly selectionChange = output<string>();
  readonly action = output<void>();
  readonly actionValueChange = output<string>();
  readonly actionConfirm = output<void>();
  readonly actionCancel = output<void>();
  readonly openChange = output<boolean>();

  readonly open = signal(false);
  readonly selectedOption = computed(() =>
    this.options().find((option) => option.value === this.value()),
  );
  readonly triggerClasses = computed(() =>
    this.variant() === 'verbose'
      ? 'ui-select-trigger-lg min-h-12 gap-2.5 bg-card text-card-foreground'
      : 'ui-select-trigger h-8',
  );
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly focusSearch = afterRenderEffect(() => {
    if (this.open() && !this.actionExpanded()) {
      this.host.nativeElement
        .querySelector<HTMLElement>('input[type=search], [role=option]')
        ?.focus();
    }
  });

  dismiss(event: Event): void {
    if (!this.open()) return;
    event.preventDefault();
    event.stopPropagation();
    if (this.actionExpanded()) {
      this.actionCancel.emit();
      return;
    }
    this.setOpen(false);
    this.trigger().nativeElement.focus();
  }

  onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget;
    if (this.open() && next instanceof Node && !this.host.nativeElement.contains(next)) {
      this.setOpen(false);
    }
  }

  private readonly actionInput = viewChild<ElementRef<HTMLInputElement>>('actionInput');
  private readonly focusActionInputEffect = effect(() => {
    if (this.actionExpanded()) {
      this.actionInput()?.nativeElement.focus();
    }
  });

  toggle(): void {
    if (!this.disabled()) {
      this.setOpen(!this.open());
    }
  }

  select(value: string): void {
    this.selectionChange.emit(value);
    this.setOpen(false);
    this.trigger().nativeElement.focus();
  }

  triggerAction(): void {
    this.action.emit();
    if (!this.keepOpenOnAction()) {
      this.setOpen(false);
    }
  }

  updateActionValue(event: Event): void {
    this.actionValueChange.emit((event.target as HTMLInputElement).value);
  }

  @HostListener('document:mousedown', ['$event'])
  closeOnOutsideClick(event: MouseEvent): void {
    const target = event.target as Node | null;
    if (this.open() && target && !this.host.nativeElement.contains(target)) {
      this.setOpen(false);
    }
  }

  private setOpen(open: boolean): void {
    this.open.set(open);
    this.openChange.emit(open);
  }
}
