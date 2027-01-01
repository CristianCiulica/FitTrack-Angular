import {SwipeAction,TrendMotion} from '../../shared/motion';
import { HandoffDirective } from '../../shared/handoff.directive';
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

// Contours follow the 887 × 1774 illustration. Reuse the right side for paired muscles.
const arm = 'M195 444 Q244 436 275 402 C300 444 255 539 205 578 Q174 542 195 444Z';
const forearm = 'M172 536 Q194 574 226 570 C242 620 174 719 141 777 L99 764 C114 666 111 608 172 536Z';
const thigh = 'M250 976 L425 994 C409 1063 402 1126 372 1156 Q343 1111 295 1123 Q244 1077 250 976Z';
const calf = 'M274 1212 Q314 1256 354 1214 C404 1363 342 1403 330 1500 L283 1497 C257 1380 214 1325 274 1212Z';

const landmarks: Record<Key, {x: number; y: number; width: number; contour: string; both?: boolean}> = {
  neck: {x: 50, y: 14, width: 15, contour: 'M383 182 Q443 231 501 182 L500 224 L531 262 Q443 299 356 262 L383 224Z'},
  shoulders: {x: 73, y: 19, width: 57, both: true,
    contour: 'M191 418 C174 328 235 276 317 282 Q265 334 279 400 Q242 432 211 448Z'},
  chest: {x: 44, y: 23, width: 37, both: true,
    contour: 'M439 307 Q370 294 318 303 Q274 344 283 398 C315 460 406 467 439 415Z'},
  waist: {x: 50, y: 34, width: 31,
    contour: 'M310 542 Q443 578 576 542 Q557 600 576 667 Q444 705 309 667 Q325 599 310 542Z'},
  hips: {x: 37, y: 45, width: 43,
    contour: 'M299 708 Q443 741 587 708 Q611 778 627 855 Q443 816 258 855 Q274 778 299 708Z'},
  leftArm: {x: 74, y: 28, width: 11, contour: arm},
  rightArm: {x: 26, y: 28, width: 11, contour: arm},
  leftForearm: {x: 81, y: 36, width: 11, contour: forearm},
  rightForearm: {x: 19, y: 36, width: 11, contour: forearm},
  leftThigh: {x: 62, y: 58, width: 20, contour: thigh},
  rightThigh: {x: 38, y: 58, width: 20, contour: thigh},
  leftCalf: {x: 65, y: 75, width: 16, contour: calf},
  rightCalf: {x: 35, y: 75, width: 16, contour: calf},
};

const endpoint = '/me/measurements';

@Component({
  selector: 'app-measurements',
  standalone: true,
  imports: [SwipeAction,TrendMotion,HandoffDirective, CommonModule, FormsModule, NzLayoutModule, AppMenuComponent],
  templateUrl: './measurements.component.html',
  styleUrl: './measurements.component.scss',
})
export class MeasurementsComponent {
 readonly showMap = signal(false);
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
  // Percent coordinates on the compact illustration, in reading order.
  readonly markers: Record<Key, [number, number, number]> = {
    neck:[1,50,17.5], chest:[2,50,24], waist:[3,50,35.5], hips:[4,67,48],
    rightArm:[5,16,30], leftArm:[6,84,30], rightThigh:[7,34,65], leftThigh:[8,66,65],
    shoulders:[9,78,20], rightForearm:[10,10,42], leftForearm:[11,90,42],
    rightCalf:[12,30,80], leftCalf:[13,70,80]
  };
  readonly pins = sites.map(site => ({site, ...landmarks[site.key]}));
  readonly legend = [...this.pins].sort((a,b) => this.markers[a.site.key][0] - this.markers[b.site.key][0]);
  readonly focus = computed(() => {
    const site = this.area();
    if (!site) return null;
    const point = landmarks[site.key];
    const [,mx,my] = this.markers[site.key];
    // Center wide areas on the torso, even for an off-center pin.
    const x = point.width >= 30 ? 50 : point.x;
    const scale = Math.min(4.2, 1.12 / (point.width / 100));
    return {
      compactTransform: `scale(${site.key === 'shoulders' ? 2.25 : point.width >= 30 ? 3.4 : 3.8}) translate(${50 - (point.width >= 30 ? 50 : mx)}%, ${50 - my}%)`,
      region: 'images/body-map.svg#' + site.key,
      contour: point.contour,
      mirrored: site.key.startsWith('left'),
      both: point.both,
      hips: site.key === 'hips',
      transform: `scale(${scale}) translate(${50-x}%, ${50-point.y}%)`,
    };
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
  readonly inspected=signal("");
  readonly reading=computed(()=>this.chart().find(p=>p.date===this.inspected()));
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
  validReading(key: Key) {
    return parseLength(this.draft[key] ?? '', this.unit()) !== null;
  }

  comparison(key: Key) {
    const unit = this.unit();
    const input = parseLength(this.draft[key] ?? '', unit);
    const saved = this.original?.cm[key];
    const preview = input !== null && (saved == null || display(saved, unit) !== display(input, unit));
    // Logs run newest first. Historical edits must never include a later day.
    const readings: {date: string; value: number}[] = [];
    if (preview) readings.push({date: this.date, value: input});
    for (const log of this.logs()) {
      if (log.date > this.date || (preview && log.date === this.date)) continue;
      const value = log.cm[key];
      if (value != null) readings.push({date: log.date, value});
      if (readings.length === 2) break;
    }
    const [latest, before] = readings;
    const delta = before ? Math.round((display(latest.value, unit) - display(before.value, unit)) * 10) / 10 : null;
    return {latest, before, preview, delta};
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
