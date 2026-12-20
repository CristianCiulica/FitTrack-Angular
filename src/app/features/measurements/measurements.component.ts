import { CommonModule } from '@angular/common';
import { Component, computed, DestroyRef, ElementRef, inject, signal, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NzLayoutModule } from 'ng-zorro-antd/layout';
import { HttpErrorResponse } from '@angular/common/http';
import { ApiService } from '../../core/services/api.service';
import { ProfileService } from '../../core/services/profile.service';
import { AppMenuComponent } from '../../shared/components/app-menu/app-menu.component';
import { ConfirmationService } from '../../shared/components/confirmation';
import { localDateKey } from '../../core/utils/weight-progress';
import { display, parseLength, series, sites, Key, Log, Site, Unit, Values } from './measurements';

// Percentages in the front-view illustration. The person's left is on screen right.
const landmarks: Record<Key, {x: number; y: number; width: number}> = {
  neck: {x: 50, y: 14, width: 15},
  shoulders: {x: 73, y: 19, width: 57},
  chest: {x: 44, y: 23, width: 37},
  waist: {x: 50, y: 34, width: 31},
  hips: {x: 37, y: 45, width: 43},
  leftArm: {x: 74, y: 28, width: 11},
  rightArm: {x: 26, y: 28, width: 11},
  leftForearm: {x: 81, y: 36, width: 11},
  rightForearm: {x: 19, y: 36, width: 11},
  leftThigh: {x: 62, y: 58, width: 20},
  rightThigh: {x: 38, y: 58, width: 20},
  leftCalf: {x: 65, y: 75, width: 16},
  rightCalf: {x: 35, y: 75, width: 16},
};

const endpoint = '/me/measurements';

@Component({
  selector: 'app-measurements',
  standalone: true,
  imports: [CommonModule, FormsModule, NzLayoutModule, AppMenuComponent],
  templateUrl: './measurements.component.html',
  styleUrl: './measurements.component.scss',
})
export class MeasurementsComponent {
  private readonly api = inject(ApiService);
  private readonly profile = inject(ProfileService);
  private readonly destroy = inject(DestroyRef);
  private readonly confirm = inject(ConfirmationService);
  @ViewChild('editor') editor!: ElementRef<HTMLDialogElement>;
  @ViewChild('trendTop') trendTop!: ElementRef<HTMLElement>;
  readonly captions: Partial<Record<Key, string>> = {
    neck: 'Neck', shoulders: 'Shoulders', chest: 'Chest', leftArm: 'Arm', waist: 'Waist',
    leftForearm: 'Forearm', hips: 'Hips', leftThigh: 'Thigh', rightCalf: 'Calf',
  };
  readonly area = signal<Site | null>(null);
  readonly pins = sites.map(site => ({site, ...landmarks[site.key]}));
  readonly focus = computed(() => {
    const site = this.area();
    if (!site) return null;
    const point = landmarks[site.key];
    // Center full-width tape guides on the torso, even for an off-center pin.
    const x = point.width >= 30 ? 50 : point.x;
    const scale = Math.min(4.2, 1.12 / (point.width / 100));
    return { x, y: point.y, width: point.width, transform: `scale(${scale}) translate(${50-x}%, ${50-point.y}%)` };
  });
  readonly units = ['cm','in'] as const;
  readonly sites = sites;
  readonly selected = signal<Site>(sites[0]);
  readonly ranges = [30,90,365,0];
  readonly days = signal(0);
  readonly logs = signal<Log[]>([]);
  readonly limit = signal(8);
  readonly unit = signal<Unit>(this.profile.units() === 'imperial' ? 'in' : 'cm');
  readonly busy = signal(false);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly message = signal('');
  readonly formError = signal('');
  readonly today = signal(localDateKey());
  readonly chart = computed(() => series(this.logs(), this.selected().key, this.days(), this.today()));
  readonly line = computed(() => this.chart().map(p => p.x + ',' + p.y).join(' '));
  readonly current = computed(() => this.chart().at(-1));
  readonly snapshot = computed(() => sites.flatMap(site => {
    const log = this.logs().find(row => row.cm[site.key] != null);
    return log ? [{site, date: log.date, value: log.cm[site.key]!}] : [];
  }));
  date = '';
  original?: Log;
  draft: Partial<Record<Key,string>> = {};
  dirty = false;
  readonly display = display;

  ngOnInit() { this.load(); }
  load() {
    this.loading.set(true);
    this.error.set('');
    this.api.get<{entries: Log[]}>(endpoint).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: result => {
        this.logs.set(result.entries);
        this.selected.set(this.snapshot()[0]?.site ?? sites[0]);
        this.loading.set(false);
      },
      error: () => {this.error.set('Could not load measurements. Check your connection.'); this.loading.set(false);},
    });
  }
  select(key: string) {
    const site = sites.find(item => item.key === key);
    if (site) this.selected.set(site);
  }
  describe(log: Log) {
    return sites.filter(site => log.cm[site.key] != null)
      .map(site => site.name + ' ' + display(log.cm[site.key]!, this.unit()) + ' ' + this.unit());
  }
  choose(site: Site | null) {
    this.area.set(site);
    this.formError.set('');
    for (const panel of this.editor.nativeElement.querySelectorAll('.workspace, fieldset')) {
      panel.scrollTop = 0;
    }
  }
  open(date = localDateKey(), site: Site | null = null) {
    this.today.set(localDateKey());
    this.loadDay(date);
    this.editor.nativeElement.showModal();
    this.choose(site);
  }
  loadDay(date: string) {
    this.date = date;
    this.original = this.logs().find(log => log.date === date);
    this.draft = {};
    for (const {key} of sites) {
      const value = this.original?.cm[key];
      if (value != null) this.draft[key] = String(display(value,this.unit()));
    }
    this.dirty = false;
    this.formError.set('');
  }
  save() {
    if (this.busy()) return;
    if (!this.date || this.date > localDateKey() || this.date < '1900-01-01') {
      this.formError.set('Select today or an earlier date.');
      return;
    }
    const cm: Values = {};
    for (const site of sites) {
      const text = this.draft[site.key]?.trim();
      if (!text) continue;
      const previous = this.original?.cm[site.key];
      const value = previous != null && display(previous,this.unit()) === Number(text.replace(',','.'))
        ? previous : parseLength(text,this.unit());
      if (value === null) {
        this.choose(site);
        this.formError.set(site.name + ': enter ' + (this.unit() === 'cm' ? '1–400 cm' : '0.40–157.48 in') + ' with up to two decimals.');
        requestAnimationFrame(() => this.editor.nativeElement.querySelector<HTMLInputElement>('#measure-' + site.key)?.focus());
        return;
      }
      cm[site.key] = value;
    }
    if (!Object.keys(cm).length) { this.formError.set('Enter at least one measurement.'); return; }
    this.busy.set(true);
    this.formError.set('');
    this.api.put<{entry: Log}>(endpoint + '/' + this.date, {cm, revision: this.original?.revision ?? 0})
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: ({entry}) => {
          this.logs.update(logs => [entry, ...logs.filter(row => row.date !== entry.date)]
            .sort((a,b) => b.date.localeCompare(a.date)));
          const active = this.area();
          if (active && cm[active.key] != null) this.selected.set(active);
          else if (cm[this.selected().key] == null) this.select(Object.keys(cm)[0]);
          this.days.set(0);
          this.busy.set(false);
          this.message.set('Measurements saved.');
          this.editor.nativeElement.close();
        },
        error: (e: HttpErrorResponse) => {
          this.busy.set(false);
          this.formError.set(e.status === 409 ? 'Log changed elsewhere. Close and reload before editing.' :
            'Could not save. Your input is still here. Check your connection and try again.');
        },
      });
  }
  remove(log: Log) {
    if (this.busy()) return;
    this.confirm.confirm({nzTitle:'Delete this log?', nzContent:'Remove all measurements for ' + log.date + '?',
      nzOkText:'Delete',nzOkDanger:true,nzCancelText:'Keep log',nzOnOk: () => {
        this.busy.set(true);
        this.api.delete(endpoint + '/' + log.date + '/' + log.revision)
          .pipe(takeUntilDestroyed(this.destroy)).subscribe({
            next: () => {
              this.logs.update(rows => rows.filter(row => row.date !== log.date));
              if (!this.snapshot().some(row => row.site.key === this.selected().key))
                this.selected.set(this.snapshot()[0]?.site ?? sites[0]);
              this.busy.set(false);
              this.message.set('Log deleted.');
            },
            error: () => {this.busy.set(false); this.error.set('Could not delete this log. Refresh to check the latest values.');},
          });
      }});
  }
}
