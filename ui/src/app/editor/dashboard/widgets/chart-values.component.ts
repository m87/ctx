import { Component, input } from '@angular/core';
import { HlmTableImports } from '@spartan-ng/helm/table';

@Component({
  selector: 'ctx-chart-values',
  imports: [HlmTableImports],
  host: { class: 'flex min-h-0 flex-1' },
  template: `
    <div hlmTableContainer class="min-h-0 flex-1 overflow-auto rounded-lg border border-border/70">
      <table hlmTable class="text-xs">
        <caption class="sr-only">
          {{
            heading()
          }}
        </caption>
        <thead hlmTHead class="sticky top-0 bg-muted text-muted-foreground">
          <tr hlmTr>
            @for (column of columns(); track $index) {
              <th hlmTh scope="col" class="h-8 text-meta not-first:text-right">{{ column }}</th>
            }
          </tr>
        </thead>
        <tbody hlmTBody>
          @for (row of rows(); track $index) {
            <tr hlmTr>
              @for (cell of row; track $index; let first = $first) {
                @if (first) {
                  <th hlmTh scope="row" class="h-auto py-1.5 text-xs">{{ cell }}</th>
                } @else {
                  <td hlmTd class="py-1.5 text-right tabular-nums">{{ cell }}</td>
                }
              }
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class ChartValuesComponent {
  readonly heading = input.required<string>();
  readonly columns = input.required<readonly string[]>();
  readonly rows = input.required<readonly (readonly string[])[]>();
}
