import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { ClinicalOpsStore } from '../../core/services/clinical-ops.store';
import { DirectoryService } from '../../core/services/directory.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { EmergencyCase, ErStatus, TriageLevel } from '../../core/models/clinical-ops.model';

type Filter = 'All' | TriageLevel;

// Emergency (ER / Triage): fast intake, priority queue, bay management.
@Component({
  selector: 'app-er',
  standalone: false,
  templateUrl: './er.html',
  styleUrl: './er.css'
})
export class ErBoard implements OnInit, OnDestroy {

  readonly store = inject(ClinicalOpsStore);
  private directory = inject(DirectoryService);
  private auth = inject(AuthService);
  private toast = inject(ToastService);
  private router = inject(Router);

  readonly filter = signal<Filter>('All');
  readonly filters: { key: Filter; label: string }[] = [
    { key: 'All', label: 'All' },
    { key: 'Red', label: 'Red - Critical' },
    { key: 'Yellow', label: 'Yellow - Urgent' },
    { key: 'Green', label: 'Green - Standard' }
  ];

  readonly queue = computed(() => {
    const f = this.filter();
    return this.store.activeErCases().filter(c => f === 'All' || c.triageLevel === f);
  });

  readonly tierCount = computed(() => {
    const list = this.store.activeErCases();
    return { All: list.length, Red: list.filter(c => c.triageLevel === 'Red').length, Yellow: list.filter(c => c.triageLevel === 'Yellow').length, Green: list.filter(c => c.triageLevel === 'Green').length } as Record<Filter, number>;
  });

  readonly waitingCount = computed(() => this.store.activeErCases().filter(c => c.status === 'Waiting').length);

  readonly erActivity = computed(() => this.store.activity().filter(a => a.module === 'ER').slice(0, 8));

  // Ticks once a minute so "waiting 12 min" stays current.
  readonly now = signal(Date.now());
  private timer?: ReturnType<typeof setInterval>;

  doctors: string[] = [];
  readonly canPrescribe = ['Doctor', 'Admin', 'SuperAdmin'].includes(this.auth.getRole());

  // Intake drawer
  intakeOpen = false;
  intake = this.blankIntake();
  intakeError = '';

  ngOnInit(): void {
    this.timer = setInterval(() => this.now.set(Date.now()), 60000);
    this.directory.load().subscribe(dir => {
      this.doctors = dir.doctors.filter(d => (d.status ?? 'Active') === 'Active').map(d => dir.doctorName(d.doctorID));
    });
  }

  ngOnDestroy(): void { clearInterval(this.timer); }

  private blankIntake() {
    return { patientName: '', triageLevel: '' as TriageLevel | '', chiefComplaint: '', age: '', gender: '', phone: '', assignedDoctor: '', bp: '', hr: '', spo2: '', temp: '' };
  }

  openIntake(): void { this.intake = this.blankIntake(); this.intakeError = ''; this.intakeOpen = true; }
  closeIntake(): void { this.intakeOpen = false; }

  submitIntake(): void {
    const i = this.intake;
    if (!i.patientName.trim() || !i.triageLevel || !i.chiefComplaint.trim()) {
      this.intakeError = 'Name, triage level and chief complaint are required.';
      return;
    }
    const c = this.store.addErCase({
      patientName: i.patientName.trim(), triageLevel: i.triageLevel as TriageLevel, chiefComplaint: i.chiefComplaint.trim(),
      age: i.age.trim(), gender: i.gender, phone: i.phone.trim(), assignedDoctor: i.assignedDoctor.trim(),
      vitals: { bp: i.bp.trim(), hr: i.hr.trim(), spo2: i.spo2.trim(), temp: i.temp.trim() }
    });
    this.intakeOpen = false;
    this.toast[c.triageLevel === 'Red' ? 'warning' : 'success'](`${c.erNumber} ${c.patientName} added — triage ${c.triageLevel}.`);
  }

  // ---------------- Case actions ----------------
  waited(c: EmergencyCase): string {
    const mins = Math.max(0, Math.round((this.now() - new Date(c.arrivalTime).getTime()) / 60000));
    return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`;
  }

  bayLabel(id: string | null): string {
    return id ? this.store.bays().find(b => b.id === id)?.label ?? '' : '';
  }

  caseFor(bayCaseId: string | null): EmergencyCase | undefined {
    return bayCaseId ? this.store.erCase(bayCaseId) : undefined;
  }

  assign(c: EmergencyCase, bayId: string): void {
    if (!bayId) return;
    this.run(() => {
      this.store.assignBay(c.id, bayId);
      this.toast.success(`${c.patientName} moved to ${this.bayLabel(bayId)}.`);
    });
  }

  start(c: EmergencyCase): void {
    this.run(() => {
      const bay = this.store.startTreatment(c.id);
      this.toast.success(`${c.patientName} in treatment${bay ? ' · ' + bay : ''}.`);
    });
  }

  close(c: EmergencyCase, status: ErStatus): void {
    this.run(() => {
      const freed = this.store.setErStatus(c.id, status);
      this.toast.success(`${c.erNumber} ${status === 'Discharged' ? 'discharged' : 'stabilized / admitted'}${freed ? ` — ${freed} is free` : ''}.`);
    });
  }

  createRx(c: EmergencyCase): void {
    this.router.navigate(['/rx'], { queryParams: { erCase: c.id } });
  }

  resetSample(): void {
    if (!confirm('Reset Rx, ER and Pharmacy to the sample data? Anything entered in these three modules will be cleared.')) return;
    this.store.resetSampleData();
    this.toast.info('Sample data restored.');
  }

  private run(fn: () => void): void {
    try { fn(); } catch (e: any) { this.toast.error(e?.message ?? 'Something went wrong.'); }
  }

  trackById = (_: number, x: { id: string }) => x.id;
}
