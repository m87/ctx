import { Component, input, output } from '@angular/core';
import { ContextListItem, ContextListItemComponent } from './context-list-item.component';

@Component({
  selector: 'ctx-context-list-group-item',
  imports: [ContextListItemComponent],
  template: `
    <ctx-context-list-item
      [item]="item()"
      [active]="active()"
      [startPending]="startPending()"
      [startDisabled]="startDisabled()"
      (start)="start.emit($event)"
    />
  `,
})
export class ContextListGroupItemComponent {
  readonly item = input.required<ContextListItem>();
  readonly active = input(false);
  readonly startPending = input(false);
  readonly startDisabled = input(false);
  readonly start = output<ContextListItem>();
}
