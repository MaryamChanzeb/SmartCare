import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges
} from '@angular/core';

import { TimeSlot, Visit } from '../../core/models/workflow.model';

// ---------------------------------------------------------------------------
// Page header — title, subtitle, icon and an actions slot (<ng-content>).
// ---------------------------------------------------------------------------
@Component({
  selector: 'sc-page-header',
  standalone: false,
  template: `
    <header class="sc-page-header sc-animate-in">
      <div class="sc-page-header__title">
        <span class="sc-page-header__icon" *ngIf="icon"><i class="bi" [ngClass]="icon"></i></span>
        <div>
          <h1>{{ title }}</h1>
          <p *ngIf="subtitle">{{ subtitle }}</p>
        </div>
      </div>
      <div class="sc-page-header__actions"><ng-content></ng-content></div>
    </header>
  `,
  styles: [`
    .sc-page-header { display:flex; align-items:flex-end; justify-content:space-between; gap:1rem; flex-wrap:wrap; margin-bottom:1.5rem; }
    .sc-page-header__title { display:flex; align-items:center; gap:.9rem; min-width:0; }
    .sc-page-header__icon { width:46px; height:46px; border-radius:14px; display:grid; place-items:center; font-size:1.25rem;
      color:var(--sc-primary-600); background:linear-gradient(135deg,var(--sc-primary-50),#e0f2fe); border:1px solid var(--sc-primary-100); flex-shrink:0; }
    h1 { font-size:1.5rem; margin:0; line-height:1.2; }
    p { margin:.2rem 0 0; color:var(--sc-muted); font-size:.9rem; }
    .sc-page-header__actions { display:flex; gap:.5rem; flex-wrap:wrap; }
    .sc-page-header__actions:empty { display:none; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PageHeader {
  @Input() title = '';
  @Input() subtitle = '';
  @Input() icon = '';
}

// ---------------------------------------------------------------------------
// Stat card with a count-up animation whenever the value changes.
// ---------------------------------------------------------------------------
@Component({
  selector: 'sc-stat-card',
  standalone: false,
  template: `
    <div class="sc-stat" [ngClass]="'tone-' + tone" [class.is-link]="clickable">
      <div class="sc-stat__top">
        <span class="sc-stat__label">{{ label }}</span>
        <span class="sc-stat__icon"><i class="bi" [ngClass]="icon"></i></span>
      </div>
      <div class="sc-stat__value" *ngIf="!loading; else sk">
        {{ prefix }}{{ display | number: (decimals ? '1.0-2' : '1.0-0') }}{{ suffix }}
      </div>
      <ng-template #sk><div class="sc-skeleton" style="height:30px;width:60%;margin:.35rem 0"></div></ng-template>
      <div class="sc-stat__hint" *ngIf="hint">{{ hint }}</div>
    </div>
  `,
  styles: [`
    .sc-stat { position:relative; overflow:hidden; background:#fff; border:1px solid var(--sc-line); border-radius:var(--sc-radius-lg);
      padding:1.1rem 1.2rem; box-shadow:var(--sc-shadow-sm); height:100%;
      transition:transform .25s var(--sc-ease), box-shadow .25s var(--sc-ease), border-color .25s; }
    .sc-stat::after { content:''; position:absolute; right:-40px; top:-40px; width:120px; height:120px; border-radius:50%;
      background:var(--tone-bg); opacity:.6; transition:transform .4s var(--sc-ease); }
    .sc-stat:hover { transform:translateY(-3px); box-shadow:var(--sc-shadow); border-color:var(--tone-border); }
    .sc-stat:hover::after { transform:scale(1.25); }
    .is-link { cursor:pointer; }
    .sc-stat__top { display:flex; justify-content:space-between; align-items:center; position:relative; z-index:1; }
    .sc-stat__label { font-size:.78rem; font-weight:600; color:var(--sc-muted); }
    .sc-stat__icon { width:36px; height:36px; border-radius:11px; display:grid; place-items:center; background:var(--tone-bg); color:var(--tone); font-size:1.05rem; }
    .sc-stat__value { font-family:var(--sc-font-display); font-size:1.7rem; font-weight:800; color:var(--sc-ink); margin-top:.4rem; position:relative; z-index:1; letter-spacing:-.02em; }
    .sc-stat__hint { font-size:.76rem; color:var(--sc-faint); margin-top:.15rem; position:relative; z-index:1; }
    .tone-teal { --tone:var(--sc-primary-600); --tone-bg:var(--sc-primary-50); --tone-border:#99e2d8; }
    .tone-sky { --tone:#0284c7; --tone-bg:var(--sc-accent-50); --tone-border:#bae6fd; }
    .tone-violet { --tone:var(--sc-violet); --tone-bg:var(--sc-violet-50); --tone-border:#ddd6fe; }
    .tone-amber { --tone:var(--sc-warning); --tone-bg:var(--sc-warning-50); --tone-border:#fde68a; }
    .tone-rose { --tone:var(--sc-danger); --tone-bg:var(--sc-danger-50); --tone-border:#fecdd3; }
    .tone-emerald { --tone:var(--sc-success); --tone-bg:var(--sc-success-50); --tone-border:#a7f3d0; }
    .tone-slate { --tone:var(--sc-ink-2); --tone-bg:#f1f5f9; --tone-border:#cbd5e1; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class StatCard implements OnChanges, OnDestroy {
  @Input() label = '';
  @Input() value: number | null | undefined = 0;
  @Input() icon = 'bi-activity';
  @Input() tone: 'teal' | 'sky' | 'violet' | 'amber' | 'rose' | 'emerald' | 'slate' = 'teal';
  @Input() prefix = '';
  @Input() suffix = '';
  @Input() hint = '';
  @Input() loading = false;
  @Input() decimals = false;
  @Input() clickable = false;

  display = 0;
  private frame = 0;

  constructor(private cdr: ChangeDetectorRef) { }

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['value']) return;
    const target = Number(this.value) || 0;
    const start = this.display;
    const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    cancelAnimationFrame(this.frame);

    if (reduce || start === target) {
      this.display = target;
      this.cdr.markForCheck();
      return;
    }

    const duration = 900;
    const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      this.display = start + (target - start) * eased;
      if (!this.decimals) this.display = Math.round(this.display);
      this.cdr.markForCheck();
      if (p < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.frame);
  }
}

// ---------------------------------------------------------------------------
// Skeleton rows for tables/lists while data loads.
// ---------------------------------------------------------------------------
@Component({
  selector: 'sc-skeleton',
  standalone: false,
  template: `
    <div class="sc-skel" aria-busy="true" aria-label="Loading">
      <div class="sc-skel__row" *ngFor="let r of rowsArr">
        <div class="sc-skeleton" style="width:36px;height:36px;border-radius:10px"></div>
        <div class="sc-skel__lines">
          <div class="sc-skeleton" [style.width.%]="55 + (r * 7) % 30" style="height:12px"></div>
          <div class="sc-skeleton" [style.width.%]="30 + (r * 11) % 25" style="height:10px"></div>
        </div>
        <div class="sc-skeleton" style="width:70px;height:22px;border-radius:999px"></div>
      </div>
    </div>
  `,
  styles: [`
    .sc-skel { display:flex; flex-direction:column; gap:.9rem; padding:.5rem 0; }
    .sc-skel__row { display:flex; align-items:center; gap:.9rem; }
    .sc-skel__lines { flex:1; display:flex; flex-direction:column; gap:.4rem; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Skeleton {
  rowsArr: number[] = [0, 1, 2, 3, 4];
  @Input() set rows(n: number) { this.rowsArr = Array.from({ length: n || 5 }, (_, i) => i); }
}

// ---------------------------------------------------------------------------
// Empty state with an icon, message and optional action slot.
// ---------------------------------------------------------------------------
@Component({
  selector: 'sc-empty-state',
  standalone: false,
  template: `
    <div class="sc-empty sc-animate-in">
      <div class="sc-empty__icon"><i class="bi" [ngClass]="icon"></i></div>
      <h3>{{ title }}</h3>
      <p *ngIf="message">{{ message }}</p>
      <ng-content></ng-content>
    </div>
  `,
  styles: [`
    .sc-empty { text-align:center; padding:2.5rem 1rem; color:var(--sc-muted); }
    .sc-empty__icon { width:64px; height:64px; margin:0 auto 1rem; border-radius:20px; display:grid; place-items:center; font-size:1.6rem;
      color:var(--sc-primary-600); background:linear-gradient(135deg,var(--sc-primary-50),var(--sc-accent-50)); border:1px dashed #99e2d8; }
    h3 { font-size:1rem; margin:0 0 .3rem; }
    p { font-size:.875rem; margin:0 auto .9rem; max-width:360px; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EmptyState {
  @Input() icon = 'bi-inbox';
  @Input() title = 'Nothing here yet';
  @Input() message = '';
}

// ---------------------------------------------------------------------------
// Coloured status pill for appointment / bill / payment statuses.
// ---------------------------------------------------------------------------
@Component({
  selector: 'sc-status',
  standalone: false,
  template: `<span class="sc-pill" [ngClass]="'is-' + key">{{ label }}</span>`,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class StatusPill {
  key = '';
  label = '';

  private static labels: Record<string, string> = {
    scheduled: 'Booked',
    checkedin: 'Checked-In',
    partiallypaid: 'Partially Paid'
  };

  @Input() set status(value: string | null | undefined) {
    const raw = (value || 'Unknown').toString();
    this.key = raw.toLowerCase().replace(/[^a-z]/g, '');
    this.label = StatusPill.labels[this.key] ?? raw;
  }
}

// ---------------------------------------------------------------------------
// Time-slot picker (available / booked / past) for appointment booking.
// ---------------------------------------------------------------------------
@Component({
  selector: 'sc-slot-picker',
  standalone: false,
  template: `
    <div class="sc-slots">
      <div class="sc-slots__state" *ngIf="loading">
        <span class="spinner-border spinner-border-sm text-primary"></span> Checking the doctor's availability…
      </div>
      <div class="sc-slots__state" *ngIf="!loading && !slots.length">
        <i class="bi bi-calendar-x"></i> {{ emptyText }}
      </div>
      <div class="sc-slots__grid" *ngIf="!loading && slots.length">
        <button type="button" *ngFor="let s of slots"
                class="sc-slot" [class.is-selected]="isSelected(s)" [class.is-off]="!s.available"
                [disabled]="!s.available" (click)="pick(s)"
                [attr.title]="s.available ? 'Available' : s.reason">
          {{ s.time.substring(0, 5) }}
        </button>
      </div>
      <div class="sc-slots__legend" *ngIf="!loading && slots.length">
        <span><i class="dot dot-free"></i>{{ freeCount }} available</span>
        <span><i class="dot dot-off"></i>Booked / past</span>
      </div>
    </div>
  `,
  styles: [`
    .sc-slots__grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(78px,1fr)); gap:.5rem; }
    .sc-slot { border:1px solid var(--sc-line); background:#fff; border-radius:10px; padding:.5rem 0; font-weight:600; font-size:.85rem;
      color:var(--sc-ink-2); transition:all .18s var(--sc-ease); }
    .sc-slot:hover:not(:disabled) { border-color:var(--sc-primary); color:var(--sc-primary-600); transform:translateY(-1px); box-shadow:var(--sc-shadow-xs); }
    .sc-slot.is-selected { background:var(--sc-primary); border-color:var(--sc-primary); color:#fff; box-shadow:0 6px 16px -8px rgba(13,148,136,.8); }
    .sc-slot.is-off { background:#f8fafc; color:var(--sc-faint); text-decoration:line-through; cursor:not-allowed; }
    .sc-slots__state { color:var(--sc-muted); font-size:.875rem; padding:.75rem; background:#f8fafc; border-radius:10px; border:1px dashed var(--sc-line); }
    .sc-slots__legend { display:flex; gap:1rem; margin-top:.6rem; font-size:.75rem; color:var(--sc-muted); }
    .dot { display:inline-block; width:8px; height:8px; border-radius:50%; margin-right:.35rem; }
    .dot-free { background:var(--sc-primary); } .dot-off { background:#cbd5e1; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SlotPicker {
  @Input() slots: TimeSlot[] = [];
  @Input() loading = false;
  @Input() selected: string | null = null;
  @Input() emptyText = 'Pick a doctor and a date to see open slots.';
  @Output() selectedChange = new EventEmitter<string>();

  get freeCount(): number { return this.slots.filter(s => s.available).length; }

  isSelected(s: TimeSlot): boolean {
    return !!this.selected && s.time.substring(0, 5) === this.selected.substring(0, 5);
  }

  pick(s: TimeSlot): void {
    if (s.available) this.selectedChange.emit(s.time);
  }
}

// ---------------------------------------------------------------------------
// Visit-by-visit medical history (Visit 1, Visit 2 … Current visit).
// ---------------------------------------------------------------------------
@Component({
  selector: 'sc-visit-timeline',
  standalone: false,
  template: `
    <sc-empty-state *ngIf="!visits.length" icon="bi-journal-medical" title="No previous visits"
      message="This is the patient's first recorded visit."></sc-empty-state>

    <ol class="sc-timeline" *ngIf="visits.length">
      <li *ngFor="let v of ordered; let first = first" class="sc-timeline__item" [class.is-open]="open[v.record.recordID] ?? first">
        <span class="sc-timeline__dot"></span>
        <div class="sc-timeline__card">
          <button type="button" class="sc-timeline__head" (click)="toggle(v, first)">
            <span class="sc-timeline__visit">Visit {{ v.visitNumber }}</span>
            <span class="sc-timeline__date">{{ v.record.visitDate | date: 'mediumDate' }}</span>
            <span class="sc-timeline__dx">{{ v.record.diagnosis || 'No diagnosis recorded' }}</span>
            <i class="bi bi-chevron-down"></i>
          </button>
          <div class="sc-timeline__body">
            <div class="row g-3">
              <div class="col-sm-6" *ngIf="v.record.symptoms"><div class="k">Symptoms</div><div>{{ v.record.symptoms }}</div></div>
              <div class="col-sm-6" *ngIf="v.record.treatment"><div class="k">Treatment</div><div>{{ v.record.treatment }}</div></div>
              <div class="col-12" *ngIf="v.record.notes"><div class="k">Notes</div><div class="pre">{{ v.record.notes }}</div></div>
              <div class="col-sm-6" *ngIf="v.doctorName"><div class="k">Doctor</div><div>{{ v.doctorName }}</div></div>
              <div class="col-sm-6" *ngIf="v.record.followUpDate"><div class="k">Follow-up</div><div>{{ v.record.followUpDate | date: 'mediumDate' }}</div></div>
            </div>
            <div class="sc-rx" *ngIf="v.prescriptions.length">
              <div class="k mb-2"><i class="bi bi-capsule"></i> Prescription</div>
              <div class="sc-rx__item" *ngFor="let p of v.prescriptions">
                <strong>{{ p.medicineName }}</strong>
                <span>{{ p.dosage }}</span><span>{{ p.frequency }}</span><span>{{ p.duration }}</span>
                <em *ngIf="p.instructions">{{ p.instructions }}</em>
              </div>
            </div>
            <div class="mt-3 sc-no-print" *ngIf="printable && v.prescriptions.length">
              <button type="button" class="btn btn-sm btn-outline-primary" (click)="print.emit(v)">
                <i class="bi bi-printer"></i> Print / download prescription
              </button>
            </div>
          </div>
        </div>
      </li>
    </ol>
  `,
  styles: [`
    .sc-timeline { list-style:none; margin:0; padding:0 0 0 1.25rem; position:relative; }
    .sc-timeline::before { content:''; position:absolute; left:6px; top:8px; bottom:8px; width:2px; background:linear-gradient(var(--sc-primary-100),var(--sc-line)); }
    .sc-timeline__item { position:relative; margin-bottom:.75rem; }
    .sc-timeline__dot { position:absolute; left:-1.25rem; top:1rem; width:14px; height:14px; border-radius:50%; background:#fff; border:3px solid var(--sc-primary); }
    .sc-timeline__card { border:1px solid var(--sc-line); border-radius:var(--sc-radius); background:#fff; overflow:hidden; transition:box-shadow .2s; }
    .is-open .sc-timeline__card { box-shadow:var(--sc-shadow-sm); border-color:#bfe9e3; }
    .sc-timeline__head { width:100%; display:flex; align-items:center; gap:.75rem; padding:.75rem 1rem; background:none; border:0; text-align:left; }
    .sc-timeline__visit { font-weight:700; color:var(--sc-primary-600); font-size:.8rem; background:var(--sc-primary-50); padding:.15rem .55rem; border-radius:999px; white-space:nowrap; }
    .sc-timeline__date { font-size:.8rem; color:var(--sc-muted); white-space:nowrap; }
    .sc-timeline__dx { flex:1; font-weight:600; color:var(--sc-ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .bi-chevron-down { transition:transform .25s var(--sc-ease); color:var(--sc-faint); }
    .is-open .bi-chevron-down { transform:rotate(180deg); }
    .sc-timeline__body { display:none; padding:0 1rem 1rem; font-size:.875rem; }
    .is-open .sc-timeline__body { display:block; animation:sc-fade-in .25s; }
    .k { font-size:.7rem; font-weight:700; text-transform:uppercase; letter-spacing:.06em; color:var(--sc-faint); margin-bottom:.15rem; }
    .pre { white-space:pre-line; }
    .sc-rx { margin-top:1rem; padding:.85rem; border-radius:10px; background:#f8fafc; border:1px solid var(--sc-line-soft); }
    .sc-rx__item { display:flex; flex-wrap:wrap; gap:.25rem .9rem; padding:.4rem 0; border-bottom:1px dashed var(--sc-line); }
    .sc-rx__item:last-child { border-bottom:0; }
    .sc-rx__item span { color:var(--sc-muted); }
    .sc-rx__item em { flex-basis:100%; color:var(--sc-muted); font-size:.8rem; }
  `]
})
export class VisitTimeline {
  @Input() visits: Visit[] = [];
  @Input() newestFirst = true;
  @Input() printable = false;
  @Output() print = new EventEmitter<Visit>();

  open: Record<number, boolean> = {};

  get ordered(): Visit[] {
    return this.newestFirst ? [...this.visits].reverse() : this.visits;
  }

  toggle(v: Visit, first: boolean): void {
    const current = this.open[v.record.recordID] ?? first;
    this.open[v.record.recordID] = !current;
  }
}
