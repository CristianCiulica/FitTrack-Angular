import { Component, computed, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { macroShare, summarize } from './nutrition-math';

@Component({
  selector: 'ft-macro-summary',
  imports: [DecimalPipe],
  host: { '[attr.aria-hidden]': 'total() ? null : true' },
  template: `
    @if (summary(); as data) {
      @if (showSplit()) {
        <div class="split" aria-hidden="true">
          @for (macro of macros; track macro.key) {
            <i
              [style.flex-grow]="share(data.values, macro.key)"
              [style.background]="macro.color"
            ></i>
          }
        </div>
      }
      <dl>
        @for (macro of macros; track macro.key) {
          <div>
            <dt><i [style.background]="macro.color"></i>{{ macro.label }}</dt>
            <dd>
              {{ data.values[macro.key] | number: '1.0-1'
              }}{{ data.incomplete[macro.key] ? '+' : '' }} <small>g</small>
              @if (showSplit()) { <span class="m-only nutrient-share">{{ share(data.values, macro.key) | number:'1.0-0' }}% of energy</span> }
            </dd>
          </div>
        }
      </dl>
      @if (!complete()) {
        <small>+ Partial totals. Some labels are missing values.</small>
      } @else if (showSplit()) {
        <small
          >Energy split · {{ share(data.values, 'protein') | number: '1.0-0' }}% protein ·
          {{ share(data.values, 'carbs') | number: '1.0-0' }}% carbs ·
          {{ share(data.values, 'fat') | number: '1.0-0' }}% fat</small
        >
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 10px;
      font-variant-numeric: tabular-nums;
      --protein: #008579;
      --carbs: #d14956;
      --fat: #ad630b;
    }
    :host-context(html[data-theme='dark']) {
      --protein: #55ccc1;
      --carbs: #ff858f;
      --fat: #f1ab58;
    }
    .split {
      display: flex;
      overflow: hidden;
      border-radius: 8px;
      height: 7px;
    }
    dl {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      margin: 0;
    }
    dt,
    small {
      font-size: 0.82rem;
      color: var(--ink-secondary);
      font-weight: 500;
      line-height: 1.45;
    }
    dt i {
      display: inline-block;
      width: 8px;
      height: 8px;
      margin-right: 5px;
      border-radius: 50%;
    }
    dd {
      margin: 2px 0 0;
      font-size: 1.18rem;
      font-weight: 700;
      line-height: 1.2;
      overflow-wrap: anywhere;
    }
  `,
})
export class MacroSummaryComponent {
  readonly total = input.required<ReturnType<typeof summarize> | null>();
  // Reserve the same rows while the diary is being fetched.
  readonly summary = computed(() => this.total() ?? summarize([]));
  readonly showSplit = computed(() => {
    const { protein, carbs, fat } = this.summary().values;
    return !this.total() || (this.complete() && protein + carbs + fat > 0);
  });
  readonly macros = [
    { key: 'protein', label: 'Protein', color: 'var(--protein)' },
    { key: 'carbs', label: 'Carbs', color: 'var(--carbs)' },
    { key: 'fat', label: 'Fat', color: 'var(--fat)' },
  ] as const;
  readonly share = macroShare;
  readonly complete = computed(() => this.macros.every((m) => !this.total()?.incomplete[m.key]));
}
