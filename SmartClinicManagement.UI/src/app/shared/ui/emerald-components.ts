import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  Input,
  OnChanges,
  OnDestroy,
  Pipe,
  PipeTransform,
  SimpleChanges,
  ViewChild
} from '@angular/core';
import { BaseChartDirective } from 'ng2-charts';
import { ChartData, ChartOptions } from 'chart.js';

import { AppointmentModel } from '../../core/models/appointment.model';
import { localDate } from '../../core/services/directory.service';

// ---------------------------------------------------------------------------
// Money in Pakistani Rupees: "Rs. 185,400" (decimals only when needed).
// ---------------------------------------------------------------------------
@Pipe({ name: 'money', standalone: false })
export class MoneyPipe implements PipeTransform {
  transform(value: number | string | null | undefined, decimals: 'auto' | 'always' = 'auto'): string {
    const n = Number(value ?? 0);
    if (!isFinite(n)) return 'Rs. 0';
    const hasFraction = Math.round(n * 100) % 100 !== 0;
    const digits = decimals === 'always' || hasFraction ? 2 : 0;
    return 'Rs. ' + n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
}

// ---------------------------------------------------------------------------
// Brand mark: teal medical cross + "SmartCare / Clinic Operation".
// ---------------------------------------------------------------------------
@Component({
  selector: 'sc-logo',
  standalone: false,
  template: `
    <span class="logo" [class.inverse]="inverse" [class.compact]="compact">
      <svg class="logo__mark" viewBox="0 0 40 40" aria-hidden="true">
        <defs>
          <linearGradient id="scCross" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#22C55E"/>
            <stop offset="1" stop-color="#0D9488"/>
          </linearGradient>
        </defs>
        <path d="M15 4h10a2 2 0 0 1 2 2v7h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-7v7a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2v-7H6a2 2 0 0 1-2-2V15a2 2 0 0 1 2-2h7V6a2 2 0 0 1 2-2z"
              fill="none" stroke="url(#scCross)" stroke-width="3.2" stroke-linejoin="round"/>
        <path d="M13 21h4l2-4 3 7 2-3h3" fill="none" stroke="url(#scCross)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <span class="logo__text" *ngIf="!compact">
        <strong>SmartCare</strong>
        <small>Clinic Operation</small>
      </span>
    </span>
  `,
  styles: [`
    .logo { display:inline-flex; align-items:center; gap:.6rem; text-decoration:none; }
    .logo__mark { width:38px; height:38px; flex-shrink:0; filter: drop-shadow(0 4px 10px rgba(13,148,136,.25)); }
    .compact .logo__mark { width:34px; height:34px; }
    .logo__text { display:flex; flex-direction:column; line-height:1.05; }
    .logo__text strong { font-family:var(--sc-font-display); font-weight:800; font-size:1.25rem; color:var(--sc-ink); letter-spacing:-.02em; }
    .logo__text small { font-size:.72rem; font-weight:600; color:var(--sc-primary-600); }
    .inverse .logo__text strong { color:#fff; }
    .inverse .logo__text small { color:#99f6e4; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Logo {
  @Input() inverse = false;
  @Input() compact = false;
}

// ---------------------------------------------------------------------------
// KPI card (mockup style): icon tile, label, animated value, trend chip.
// ---------------------------------------------------------------------------
@Component({
  selector: 'sc-kpi',
  standalone: false,
  template: `
    <div class="kpi sc-lift" [ngClass]="'tone-' + tone">
      <span class="kpi__icon"><i class="bi" [ngClass]="icon"></i></span>
      <span class="kpi__label">{{ label }}</span>
      <div class="kpi__row">
        <span class="kpi__value" *ngIf="!loading; else sk">{{ money ? (display | money) : (display | number: '1.0-0') }}</span>
        <ng-template #sk><span class="sc-skeleton" style="display:inline-block;width:90px;height:26px"></span></ng-template>
        <span class="sc-chip" *ngIf="trend !== null && trend !== undefined && !loading" [ngClass]="trend >= 0 ? 'up' : 'down'"
              [attr.title]="trendHint">
          <i class="bi" [ngClass]="trend >= 0 ? 'bi-arrow-up' : 'bi-arrow-down'"></i>{{ trend >= 0 ? '+' : '' }}{{ trend }}%
        </span>
      </div>
      <span class="kpi__hint" *ngIf="hint">{{ hint }}</span>
    </div>
  `,
  styles: [`
    .kpi { display:flex; flex-direction:column; gap:.35rem; height:100%; background:#fff; border:1px solid var(--sc-line);
      border-radius:18px; padding:1.1rem 1.2rem; box-shadow:var(--sc-shadow-sm); }
    .kpi__icon { width:40px; height:40px; border-radius:12px; display:grid; place-items:center; font-size:1.15rem;
      background:var(--tone-bg); color:var(--tone); margin-bottom:.35rem; transition:transform .3s var(--sc-ease); }
    .kpi:hover .kpi__icon { transform: scale(1.08) rotate(-4deg); }
    .kpi__label { font-size:.82rem; font-weight:600; color:var(--sc-muted); }
    .kpi__row { display:flex; align-items:center; gap:.6rem; flex-wrap:wrap; }
    .kpi__value { font-family:var(--sc-font-display); font-size:1.65rem; font-weight:800; color:var(--sc-ink); letter-spacing:-.02em; line-height:1.1; }
    .kpi__hint { font-size:.72rem; color:var(--sc-faint); }
    .tone-teal { --tone:var(--sc-primary-600); --tone-bg:#ccfbf1; }
    .tone-navy { --tone:#0369a1; --tone-bg:#e0f2fe; }
    .tone-green { --tone:#15803d; --tone-bg:#dcfce7; }
    .tone-amber { --tone:#b45309; --tone-bg:#fef3c7; }
    .tone-violet { --tone:#6d28d9; --tone-bg:#ede9fe; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Kpi implements OnChanges, OnDestroy {
  @Input() label = '';
  @Input() value: number | null | undefined = 0;
  @Input() icon = 'bi-activity';
  @Input() tone: 'teal' | 'navy' | 'green' | 'amber' | 'violet' = 'teal';
  @Input() trend: number | null | undefined = null;
  @Input() trendHint = '';
  @Input() hint = '';
  @Input() money = false;
  @Input() loading = false;

  display = 0;
  private frame = 0;

  constructor(private cdr: ChangeDetectorRef) { }

  ngOnChanges(c: SimpleChanges): void {
    if (!c['value']) return;
    const target = Number(this.value) || 0;
    const start = this.display;
    cancelAnimationFrame(this.frame);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || start === target) {
      this.display = target; this.cdr.markForCheck(); return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / 1000);
      this.display = Math.round(start + (target - start) * (1 - Math.pow(1 - p, 3)));
      this.cdr.markForCheck();
      if (p < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  ngOnDestroy(): void { cancelAnimationFrame(this.frame); }
}

// Week-over-week (or period) change, rounded; null when there is no base.
export function percentChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}

// ---------------------------------------------------------------------------
// Appointments Trend — area chart of appointments per day (Mon–Sun).
// ---------------------------------------------------------------------------
@Component({
  selector: 'sc-appointments-trend',
  standalone: false,
  template: `
    <div class="sc-panel">
      <div class="sc-panel__head">
        <h2>{{ title }}</h2>
        <div class="seg">
          <button type="button" [class.on]="week === 0" (click)="setWeek(0)">This week</button>
          <button type="button" [class.on]="week === -1" (click)="setWeek(-1)">Last week</button>
        </div>
      </div>
      <div class="summary">
        <strong>{{ total }}</strong> appointments
        <span class="sc-chip" *ngIf="change !== null" [ngClass]="change >= 0 ? 'up' : 'down'">
          <i class="bi" [ngClass]="change >= 0 ? 'bi-arrow-up' : 'bi-arrow-down'"></i>{{ change >= 0 ? '+' : '' }}{{ change }}% vs previous week
        </span>
      </div>
      <div class="box">
        <canvas baseChart type="line" [data]="data" [options]="options"
                aria-label="Area chart of appointments per day of the week"></canvas>
        <div class="empty" *ngIf="!total">
          <i class="bi bi-calendar2-x"></i>
          <span>No appointments {{ week === 0 ? 'this' : 'last' }} week</span>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .seg { display:inline-flex; padding:.2rem; background:#f1f5f9; border-radius:10px; gap:.15rem; }
    .seg button { border:0; background:none; padding:.3rem .7rem; border-radius:8px; font-size:.75rem; font-weight:600; color:var(--sc-muted); transition:all .2s; }
    .seg button.on { background:#fff; color:var(--sc-primary-700); box-shadow:var(--sc-shadow-xs); }
    .summary { display:flex; align-items:center; gap:.6rem; font-size:.85rem; color:var(--sc-muted); margin:-.25rem 0 .5rem; }
    .summary strong { font-family:var(--sc-font-display); font-size:1.35rem; color:var(--sc-ink); }
    .box { position:relative; height:220px; }
    .empty { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:.4rem;
      color:var(--sc-muted); font-size:.85rem; font-weight:600; background:rgba(255,255,255,.6); border-radius:12px; animation:sc-fade-in .3s; }
    .empty i { font-size:1.6rem; color:var(--sc-primary); }
  `]
})
export class AppointmentsTrend implements OnChanges {
  @Input() appointments: AppointmentModel[] = [];
  @Input() title = 'Appointments Trend';

  week = 0;
  total = 0;
  change: number | null = null;
  data: ChartData<'line'> = { labels: [], datasets: [] };

  readonly options: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    animation: { duration: 900, easing: 'easeOutQuart' },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#0b1f3a', padding: 10, cornerRadius: 10, displayColors: false,
        titleFont: { family: 'Inter', weight: 600 }, bodyFont: { family: 'Inter' },
        callbacks: { label: c => ` ${c.parsed.y} appointment${c.parsed.y === 1 ? '' : 's'}` }
      }
    },
    elements: {
      line: { borderWidth: 2.5, cubicInterpolationMode: 'monotone' },
      point: { radius: 0, hoverRadius: 6, hitRadius: 14, hoverBorderWidth: 3, hoverBackgroundColor: '#fff' }
    },
    scales: {
      x: { grid: { display: false }, border: { color: '#dfeceb' }, ticks: { color: '#64748b', font: { family: 'Inter', size: 11 } } },
      y: { beginAtZero: true, grid: { color: '#edf5f4' }, border: { display: false },
           ticks: { color: '#64748b', precision: 0, font: { family: 'Inter', size: 11 } } }
    }
  };

  ngOnChanges(): void { this.build(); }

  setWeek(w: number): void { this.week = w; this.build(); }

  private monday(offsetWeeks: number): Date {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    const dow = (d.getDay() + 6) % 7; // Monday = 0
    d.setDate(d.getDate() - dow + offsetWeeks * 7);
    return d;
  }

  private countWeek(offset: number): number[] {
    const start = this.monday(offset);
    const counts = [0, 0, 0, 0, 0, 0, 0];
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start); d.setDate(start.getDate() + i); return localDate(d);
    });
    for (const a of this.appointments) {
      if (a.status === 'Cancelled') continue;
      const i = days.indexOf(a.appointmentDate);
      if (i >= 0) counts[i]++;
    }
    return counts;
  }

  private build(): void {
    const counts = this.countWeek(this.week);
    const prev = this.countWeek(this.week - 1);
    this.total = counts.reduce((a, b) => a + b, 0);
    this.change = percentChange(this.total, prev.reduce((a, b) => a + b, 0));

    this.data = {
      labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      datasets: [{
        label: 'Appointments',
        data: counts,
        borderColor: '#0D9488',
        pointHoverBorderColor: '#0D9488',
        fill: true,
        backgroundColor: (ctx: any) => {
          const { chart } = ctx;
          const area = chart.chartArea;
          if (!area) return 'rgba(13,148,136,.15)';
          const g = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
          g.addColorStop(0, 'rgba(13,148,136,.28)');
          g.addColorStop(1, 'rgba(13,148,136,0)');
          return g;
        }
      }]
    };
  }
}

// ---------------------------------------------------------------------------
// Patient Visits — doughnut by visit type; the centre label follows hover.
// Palette validated (lightness, chroma, CVD); amber/violet are below 3:1 on
// white, so the legend always shows names + percentages beside the colours.
// ---------------------------------------------------------------------------
@Component({
  selector: 'sc-visit-mix',
  standalone: false,
  template: `
    <div class="sc-panel">
      <div class="sc-panel__head"><h2>{{ title }}</h2></div>
      <div class="mix" *ngIf="total; else empty">
        <div class="ring">
          <canvas baseChart type="doughnut" [data]="data" [options]="options"
                  aria-label="Doughnut chart of patient visits by type"></canvas>
          <div class="centre">
            <strong>{{ active === null ? total : segments[active].count }}</strong>
            <span>{{ active === null ? 'Total' : segments[active].label }}</span>
          </div>
        </div>
        <ul class="legend">
          <li *ngFor="let s of segments; let i = index" [class.dim]="active !== null && active !== i"
              (mouseenter)="highlight(i)" (mouseleave)="highlight(null)">
            <i [style.background]="s.color"></i>
            <span class="name">{{ s.label }}</span>
            <strong>{{ s.pct }}%</strong>
          </li>
        </ul>
      </div>
      <ng-template #empty><p class="text-muted small mb-0">No visits recorded yet.</p></ng-template>
    </div>
  `,
  styles: [`
    .mix { display:flex; align-items:center; gap:1.25rem; flex-wrap:wrap; }
    .ring { position:relative; width:170px; height:170px; flex-shrink:0; }
    .centre { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; pointer-events:none; }
    .centre strong { font-family:var(--sc-font-display); font-size:1.6rem; font-weight:800; color:var(--sc-ink); line-height:1; transition:all .2s; }
    .centre span { font-size:.75rem; color:var(--sc-muted); margin-top:.2rem; }
    .legend { list-style:none; padding:0; margin:0; flex:1; min-width:150px; display:flex; flex-direction:column; gap:.55rem; }
    .legend li { display:flex; align-items:center; gap:.55rem; font-size:.85rem; padding:.3rem .45rem; border-radius:8px; cursor:default; transition:background .2s, opacity .2s; }
    .legend li:hover { background:#f0f9f8; }
    .legend li.dim { opacity:.45; }
    .legend i { width:10px; height:10px; border-radius:50%; flex-shrink:0; }
    .legend .name { flex:1; color:var(--sc-ink-2); }
    .legend strong { color:var(--sc-ink); }
  `]
})
export class VisitMix implements OnChanges {
  @Input() appointments: AppointmentModel[] = [];
  @Input() title = 'Patient Visits';

  @ViewChild(BaseChartDirective) chartRef?: BaseChartDirective;

  static readonly COLORS = ['#0D9488', '#3B63C4', '#F59E0B', '#A78BFA'];
  segments: { label: string; count: number; pct: number; color: string }[] = [];
  total = 0;
  active: number | null = null;
  data: ChartData<'doughnut'> = { labels: [], datasets: [] };

  readonly options: ChartOptions<'doughnut'> = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '72%',
    animation: { animateRotate: true, duration: 900 },
    plugins: { legend: { display: false }, tooltip: { enabled: false } },
    onHover: (_e, els) => {
      const next = els.length ? els[0].index : null;
      if (next !== this.active) { this.active = next; this.cdr.markForCheck(); this.cdr.detectChanges(); }
    }
  };

  constructor(private cdr: ChangeDetectorRef) { }

  ngOnChanges(): void {
    const buckets: Record<string, number> = { General: 0, 'Follow-up': 0, Emergency: 0, Other: 0 };
    for (const a of this.appointments) {
      if (a.status === 'Cancelled') continue;
      const t = (a.appointmentType || 'Consultation').toLowerCase();
      if (t.includes('follow')) buckets['Follow-up']++;
      else if (t.includes('emerg') || t.includes('urgent')) buckets['Emergency']++;
      else if (t.includes('consult') || t.includes('general') || t.includes('check')) buckets['General']++;
      else buckets['Other']++;
    }
    const labels = Object.keys(buckets);
    this.total = labels.reduce((n, k) => n + buckets[k], 0);
    this.segments = labels.map((k, i) => ({
      label: k, count: buckets[k], color: VisitMix.COLORS[i],
      pct: this.total ? Math.round((buckets[k] / this.total) * 100) : 0
    }));
    this.data = {
      labels,
      datasets: [{
        data: labels.map(k => buckets[k]),
        backgroundColor: VisitMix.COLORS,
        hoverBackgroundColor: VisitMix.COLORS,
        borderColor: '#fff',
        borderWidth: 3,
        hoverOffset: 8,
        borderRadius: 4
      }]
    };
  }

  // Legend hover drives the same highlight as hovering the ring.
  highlight(i: number | null): void {
    this.active = i;
    const chart = this.chartRef?.chart;
    if (chart) {
      chart.setActiveElements(i === null ? [] : [{ datasetIndex: 0, index: i }]);
      chart.update();
    }
  }
}
