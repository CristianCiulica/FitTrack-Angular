import { Component, computed, input, signal } from '@angular/core';
import { TrendMotion } from './motion';

@Component({
  selector: 'ft-trend-strip',
  imports: [TrendMotion],
  template: ` @if (active(); as p) {
    <div>
      <strong>{{ title() }}</strong
      ><output>{{ p.date }} · {{ p.label }}</output>
    </div>
    <svg
      role="img"
      [attr.aria-label]="title()"
      viewBox="0 0 300 58"
      [ftTrend]="points()"
      (inspectPoint)="key.set($event)"
    >
      <line x1="6" y1="50" x2="294" y2="50" stroke="var(--hairline)" />
      <polyline
        [attr.points]="line()"
        fill="none"
        stroke="currentColor"
        stroke-width="2.4"
        stroke-linejoin="round"
        stroke-linecap="round"
      />
      <line
        [attr.x1]="p.x"
        [attr.x2]="p.x"
        y1="3"
        y2="55"
        stroke="currentColor"
        opacity=".22"
        stroke-dasharray="3 3"
      />
      <circle [attr.cx]="p.x" [attr.cy]="p.y" r="4" fill="currentColor" />
    </svg>
    <input
      type="range"
      min="0"
      [max]="points().length - 1"
      [value]="points().indexOf(p)"
      (input)="key.set(points()[slider.valueAsNumber].date)"
      #slider
      [attr.aria-label]="title()"
      [attr.aria-valuetext]="p.date + ' ' + p.label"
    />
  }`,
  styles: `
    :host {
      display: block;
      position: relative;
      margin-top: 16px;
      font-size: 13px;
      font-variant-numeric: tabular-nums;
    }
    div {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    svg {
      display: block;
      width: 100%;
      max-height: 104px;
      color: var(--accent);
      margin-top: 5px;
    }
    input {
      position: absolute;
      width: 1px;
      height: 1px;
      opacity: 0;
    }
    :host:focus-within {
      outline: 2px solid var(--accent);
    }
  `,
})
export class TrendStrip {
  readonly title = input.required<string>();
  readonly data = input.required<readonly { date: string; value: number; label: string }[]>();
  readonly key = signal('');
  readonly points = computed(() => {
    const rows = this.data(),
      max = Math.max(1, ...rows.map((p) => p.value));
    return rows.map((p, i) => ({
      ...p,
      x: rows.length === 1 ? 150 : 6 + (288 * i) / (rows.length - 1),
      y: 50 - (42 * p.value) / max,
    }));
  });
  readonly line = computed(() =>
    this.points()
      .map((p) => p.x + ',' + p.y)
      .join(' '),
  );
  readonly active = computed(
    () => this.points().find((p) => p.date === this.key()) ?? this.points().at(-1),
  );
}
