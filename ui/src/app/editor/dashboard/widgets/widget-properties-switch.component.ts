import { Component, input, output } from '@angular/core';
import { BrnSwitchImports } from '@spartan-ng/brain/switch';
import { HlmLabel } from '@spartan-ng/helm/label';

@Component({
  selector: 'ctx-widget-properties-switch',
  imports: [BrnSwitchImports, HlmLabel],
  template: `
    <label hlmLabel class="flex min-h-7 justify-between gap-2 text-xs font-medium leading-snug">
      {{ label() }}
      <brn-switch
        [aria-label]="label()"
        [checked]="checked()"
        [disabled]="disabled()"
        (checkedChange)="checkedChange.emit($event)"
        class="group inline-flex h-5 w-8 shrink-0 items-center rounded-full border border-border/70 bg-muted px-0.5 shadow-xs transition-colors aria-checked:border-primary aria-checked:bg-primary focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        <brn-switch-thumb
          class="block size-3.5 rounded-full bg-muted-foreground transition-transform group-aria-checked:translate-x-3 group-aria-checked:bg-primary-foreground"
        />
      </brn-switch>
    </label>
  `,
})
export class WidgetPropertiesSwitchComponent {
  readonly label = input.required<string>();
  readonly checked = input.required<boolean>();
  readonly disabled = input(false);
  readonly checkedChange = output<boolean>();
}
