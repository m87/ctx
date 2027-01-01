import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TimelineComponent } from './timeline.component';

@Component({
  selector: 'ctx-main',
  imports: [RouterOutlet, TimelineComponent],
  template: `
    <div class="ui-pane overflow-hidden">
      <div class="flex min-h-0 flex-1 justify-center overflow-hidden">
        <router-outlet />
      </div>
      <ctx-timeline class="block shrink-0" />
    </div>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
      height: 100%;
      min-height: 0;
    }
  `,
})
export class MainComponent {}
