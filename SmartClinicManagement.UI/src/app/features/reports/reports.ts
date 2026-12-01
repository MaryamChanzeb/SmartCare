import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { ChartData } from 'chart.js';

import { WorkflowService, apiErrorMessage } from '../../core/services/workflow.service';
import { localDate } from '../../core/services/directory.service';
import { ClinicReport } from '../../core/models/workflow.model';
import {
  PRIMARY,
  PRIMARY_FILL,
  SERIES,
  barDataset,
  barOptions,
  lineOptions
} from '../../shared/ui/chart-theme';

type Preset = 7 | 30 | 90 | 365;

// Admin reports (proposal module 9): patients seen, revenue, doctor load.
@Component({
  selector: 'app-reports',
  standalone: false,
  templateUrl: './reports.html',
  styleUrl: './reports.css'
})
export class Reports implements OnInit {

  private workflow = inject(WorkflowService);
  private cdr = inject(ChangeDetectorRef);

  presets: { days: Preset; label: string }[] = [
    { days: 7, label: '7 days' },
    { days: 30, label: '30 days' },
    { days: 90, label: '90 days' },
    { days: 365, label: '12 months' }
  ];

  preset: Preset | null = 30;
  from = localDate(new Date(Date.now() - 29 * 86400000));
  to = localDate();

  report?: ClinicReport;
  loading = true;
  error = '';
  showLoadTable = false;

  readonly seenOptions = barOptions();
  readonly revenueOptions = lineOptions(true);
  readonly loadOptions = barOptions({ horizontal: true, stacked: true, legend: true });

  seenData: ChartData<'bar'> = { labels: [], datasets: [] };
  revenueData: ChartData<'line'> = { labels: [], datasets: [] };
  loadData: ChartData<'bar'> = { labels: [], datasets: [] };

  ngOnInit(): void {
    this.load();
  }

  pick(days: Preset): void {
    this.preset = days;
    this.from = localDate(new Date(Date.now() - (days - 1) * 86400000));
    this.to = localDate();
    this.load();
  }

  customRange(): void {
    this.preset = null;
    if (this.from && this.to) this.load();
  }

  load(): void {
    this.loading = true;
    this.error = '';

    this.workflow.getReport(this.from, this.to).subscribe({
      next: r => {
        this.report = r;
        this.buildCharts(r);
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: err => {
        this.loading = false;
        this.error = apiErrorMessage(err, 'Unable to load the report.');
        this.cdr.detectChanges();
      }
    });
  }

  private buildCharts(r: ClinicReport): void {
    this.seenData = {
      labels: r.patientsSeenByDay.map(p => p.label),
      datasets: [barDataset('Patients seen', r.patientsSeenByDay.map(p => p.count), PRIMARY)]
    };

    this.revenueData = {
      labels: r.revenueByDay.map(p => p.label),
      datasets: [{
        label: 'Revenue',
        data: r.revenueByDay.map(p => p.revenue),
        borderColor: PRIMARY,
        backgroundColor: PRIMARY_FILL,
        fill: true,
        pointHoverBorderColor: PRIMARY
      }]
    };

    const doctors = r.doctorLoad.filter(d => d.totalAppointments > 0);
    this.loadData = {
      labels: doctors.map(d => d.doctorName),
      datasets: [
        barDataset('Completed', doctors.map(d => d.completed), SERIES[0], true),
        barDataset('Upcoming', doctors.map(d => d.upcoming), SERIES[1], true),
        barDataset('Cancelled', doctors.map(d => d.cancelled), SERIES[2], true)
      ]
    };
  }

  get hasSeen(): boolean {
    return !!this.report?.patientsSeenByDay.some(p => p.count > 0);
  }

  get hasRevenue(): boolean {
    return !!this.report?.revenueByDay.some(p => p.revenue > 0);
  }

  get activeDoctors(): number {
    return this.report?.doctorLoad.filter(d => d.totalAppointments > 0).length ?? 0;
  }

  get loadChartHeight(): number {
    return Math.max(180, this.activeDoctors * 44 + 60);
  }

  get statusTotal(): number {
    return this.report?.appointmentStatus.reduce((n, s) => n + s.count, 0) ?? 0;
  }

  pct(n: number, total: number): number {
    return total ? Math.round((n / total) * 100) : 0;
  }

  statusLabel(s: string): string {
    return s === 'PartiallyPaid' ? 'Partially Paid' : s;
  }

  exportCsv(): void {
    if (!this.report) return;
    const rows = [
      ['Doctor', 'Specialization', 'Appointments', 'Completed', 'Upcoming', 'Cancelled', 'Revenue'],
      ...this.report.doctorLoad.map(d => [d.doctorName, d.specialization ?? '', d.totalAppointments, d.completed, d.upcoming, d.cancelled, d.revenue])
    ];
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `doctor-load_${this.from}_${this.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
