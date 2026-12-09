import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { ClinicalOpsStore, newId } from '../../core/services/clinical-ops.store';
import { DirectoryService, Directory, localDate } from '../../core/services/directory.service';
import { AppointmentService } from '../../core/services/appointment.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { PrescriptionRecord, RxMedication } from '../../core/models/clinical-ops.model';
import { AppointmentModel } from '../../core/models/appointment.model';
import { RX_SLIP_CSS } from '../../shared/ui/rx-slip';

interface PatientOption { key: string; label: string; group: 'today' | 'all'; patientId: number; appointmentId?: number; }

const FREQUENCIES = ['1-0-0 morning', '0-0-1 at night', '1-0-1 after meals', '1-1-1 after meals', '1-1-1-1', 'When needed (SOS)', 'Once a week'];
const DURATIONS = ['1 day', '3 days', '5 days', '7 days', '10 days', '14 days', '1 month', 'Ongoing'];

// Digital Prescription (Rx): compose, issue (→ Pharmacy order), print A4.
@Component({
  selector: 'app-rx',
  standalone: false,
  templateUrl: './rx.html',
  styleUrl: './rx.css'
})
export class RxWorkspace implements OnInit, OnDestroy {

  readonly store = inject(ClinicalOpsStore);
  private directory = inject(DirectoryService);
  private appointments = inject(AppointmentService);
  private auth = inject(AuthService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly frequencies = FREQUENCIES;
  readonly durations = DURATIONS;

  // Composer state
  draft = signal<PrescriptionRecord>(this.blank());
  patientKey = '';
  patientOptions: PatientOption[] = [];
  private dir?: Directory;
  private todays: AppointmentModel[] = [];
  error = '';

  // Doctor identity for new prescriptions
  private doctorName = 'Dr. ' + (localStorage.getItem('fullName') || 'Physician');
  private doctorSpecialty = 'General Medicine';
  private doctorCredentials = '';

  // History & preview
  historyFilter = signal<'All' | 'Draft' | 'Issued' | 'Dispensed'>('All');
  readonly history = computed(() => {
    const f = this.historyFilter();
    return this.store.prescriptions().filter(p => f === 'All' || p.status === f);
  });
  preview = signal<PrescriptionRecord | null>(null);
  editingClinic = false;
  clinicForm = { ...this.store.clinic() };

  get catalog() { return this.store.inventory(); }

  ngOnInit(): void {
    this.directory.load().subscribe(dir => {
      this.dir = dir;
      const me = dir.doctors.find(d => d.userID === this.auth.getUserId());
      if (me) {
        this.doctorSpecialty = me.specialization || this.doctorSpecialty;
        this.doctorCredentials = [me.qualification, me.licenseNumber].filter(Boolean).join(' · ');
      }
      if (!this.draft().patientName) this.draft.update(d => ({ ...d, doctorName: this.doctorName, doctorSpecialty: this.doctorSpecialty, doctorCredentials: this.doctorCredentials }));
      this.buildPatientOptions();
    });

    this.appointments.getAllAppointments().subscribe({
      next: list => {
        const today = localDate();
        this.todays = list.filter(a => a.appointmentDate === today && a.status !== 'Cancelled')
          .sort((a, b) => a.appointmentTime.localeCompare(b.appointmentTime));
        this.buildPatientOptions();
      },
      error: () => { /* patient list still works without appointments */ }
    });

    // "Create Rx" from an ER case pre-fills the patient and vitals.
    const erCaseId = this.route.snapshot.queryParamMap.get('erCase');
    if (erCaseId) this.prefillFromEr(erCaseId);
  }

  ngOnDestroy(): void {
    document.body.classList.remove('sc-printing-rx');
  }

  // ---------------- Composer ----------------
  private blank(): PrescriptionRecord {
    return {
      id: newId(), rxNumber: 'DRAFT', patientId: null, patientName: '', patientAge: '', patientGender: '',
      doctorName: this.doctorName ?? '', doctorSpecialty: this.doctorSpecialty ?? '', doctorCredentials: this.doctorCredentials ?? '',
      clinicName: this.store?.clinic().name ?? 'SmartCare Clinic', createdAt: '', diagnosis: '', clinicalNotes: '',
      vitals: {}, medications: [this.blankMed()], status: 'Draft', source: null
    };
  }

  private blankMed(): RxMedication {
    return { id: newId(), medicineId: null, medicineName: '', dosage: '', frequency: '', duration: '', instructions: '', quantity: 1 };
  }

  private buildPatientOptions(): void {
    if (!this.dir) return;
    const dir = this.dir;
    const today: PatientOption[] = this.todays.map(a => ({
      key: `a-${a.appointmentID}`, group: 'today', patientId: a.patientID, appointmentId: a.appointmentID,
      label: `${a.appointmentTime.substring(0, 5)} · ${dir.patientName(a.patientID)}`
    }));
    const all: PatientOption[] = dir.patients
      .map(p => ({ key: `p-${p.patientID}`, group: 'all' as const, patientId: p.patientID, label: dir.patientName(p.patientID) }))
      .sort((a, b) => a.label.localeCompare(b.label));
    this.patientOptions = [...today, ...all];
  }

  get todayOptions(): PatientOption[] { return this.patientOptions.filter(o => o.group === 'today'); }
  get allOptions(): PatientOption[] { return this.patientOptions.filter(o => o.group === 'all'); }

  pickPatient(key: string): void {
    this.patientKey = key;
    const opt = this.patientOptions.find(o => o.key === key);
    if (!opt || !this.dir) return;
    const user = this.dir.patientUser(opt.patientId);
    this.draft.update(d => ({
      ...d,
      patientId: opt.patientId,
      patientName: this.dir!.patientName(opt.patientId),
      patientGender: user?.gender ?? '',
      patientAge: user?.dateOfBirth ? this.ageFrom(user.dateOfBirth) : '',
      source: opt.appointmentId ? { kind: 'appointment', appointmentId: opt.appointmentId } : null
    }));
  }

  private prefillFromEr(caseId: string): void {
    const c = this.store.erCase(caseId);
    if (!c) { this.toast.warning('That ER case could not be found.'); return; }
    this.draft.update(d => ({
      ...d,
      patientName: c.patientName, patientAge: c.age, patientGender: c.gender,
      diagnosis: d.diagnosis || c.chiefComplaint,
      vitals: { bp: c.vitals.bp, pulse: c.vitals.hr, temp: c.vitals.temp, spo2: c.vitals.spo2 },
      source: { kind: 'er', caseId: c.id, erNumber: c.erNumber }
    }));
    this.toast.info(`Prescribing for ${c.erNumber} · ${c.patientName}`);
  }

  private ageFrom(dob: string): string {
    const b = new Date(dob), n = new Date();
    let a = n.getFullYear() - b.getFullYear();
    if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--;
    return a >= 0 ? String(a) : '';
  }

  // Field setters keep the signal immutable so every view updates.
  set(field: keyof PrescriptionRecord, value: any): void {
    this.draft.update(d => ({ ...d, [field]: value }));
  }

  setVital(field: 'bp' | 'pulse' | 'temp' | 'spo2', value: string): void {
    this.draft.update(d => ({ ...d, vitals: { ...d.vitals, [field]: value } }));
  }

  setMed(i: number, field: keyof RxMedication, value: any): void {
    this.draft.update(d => {
      const meds = d.medications.map((m, idx) => idx === i ? { ...m, [field]: value } : m);
      if (field === 'medicineName') {
        // Typing an exact catalog name links the row to stock; anything else is custom.
        const hit = this.catalog.find(c => c.name.toLowerCase() === String(value).trim().toLowerCase());
        meds[i] = { ...meds[i], medicineId: hit?.id ?? null, dosage: meds[i].dosage || (hit ? (hit.name.match(/\d+\s?(mg|mcg|ml)/i)?.[0] ?? '') : '') };
      }
      return { ...d, medications: meds };
    });
  }

  stockHint(m: RxMedication): { text: string; cls: string } | null {
    if (!m.medicineName.trim()) return null;
    const med = m.medicineId ? this.catalog.find(c => c.id === m.medicineId) : undefined;
    if (!med) return { text: 'Custom — not stocked', cls: 'muted' };
    if (med.stockQty < m.quantity) return { text: `Only ${med.stockQty} in stock`, cls: 'bad' };
    if (med.stockQty - m.quantity <= med.reorderLevel) return { text: `${med.stockQty} in stock · low`, cls: 'warn' };
    return { text: `${med.stockQty} in stock`, cls: 'ok' };
  }

  addMed(): void { this.draft.update(d => ({ ...d, medications: [...d.medications, this.blankMed()] })); }
  removeMed(i: number): void { this.draft.update(d => ({ ...d, medications: d.medications.filter((_, idx) => idx !== i) })); }

  saveDraft(): void {
    if (!this.draft().patientName.trim()) { this.error = 'Add the patient’s name before saving a draft.'; return; }
    this.error = '';
    this.store.saveDraft(this.withDoctor(this.draft()));
    this.toast.success('Draft saved.');
  }

  issue(): void {
    const rx = this.withDoctor(this.draft());
    const problem = this.store.validate(rx);
    if (problem) { this.error = problem; this.toast.warning(problem); return; }
    this.error = '';
    try {
      const { rx: issued, order } = this.store.issueRx(rx);
      this.toast.success(`${issued.rxNumber} issued${order ? ' and sent to Pharmacy' : ''}.`);
      this.preview.set(issued);
      this.resetComposer();
    } catch (e: any) {
      this.error = e?.message ?? 'Could not issue the prescription.';
      this.toast.error(this.error);
    }
  }

  private withDoctor(rx: PrescriptionRecord): PrescriptionRecord {
    return {
      ...rx,
      doctorName: rx.doctorName || this.doctorName,
      doctorSpecialty: rx.doctorSpecialty || this.doctorSpecialty,
      doctorCredentials: rx.doctorCredentials || this.doctorCredentials,
      clinicName: this.store.clinic().name
    };
  }

  resetComposer(): void {
    this.draft.set({ ...this.blank(), doctorName: this.doctorName, doctorSpecialty: this.doctorSpecialty, doctorCredentials: this.doctorCredentials });
    this.patientKey = '';
    this.error = '';
    if (this.route.snapshot.queryParamMap.get('erCase')) {
      this.router.navigate([], { queryParams: {}, replaceUrl: true });
    }
  }

  openDraft(rx: PrescriptionRecord): void {
    this.draft.set({ ...rx, medications: rx.medications.length ? rx.medications.map(m => ({ ...m })) : [this.blankMed()] });
    this.patientKey = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.querySelector('.content-area')?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  deleteDraft(rx: PrescriptionRecord): void {
    this.store.deleteDraft(rx.id);
    this.toast.info('Draft deleted.');
  }

  previewCurrent(): void {
    this.preview.set(this.withDoctor({ ...this.draft(), medications: this.draft().medications.filter(m => m.medicineName.trim()) }));
  }

  // ---------------- Print / export ----------------
  print(): void {
    document.body.classList.add('sc-printing-rx');
    const done = () => { document.body.classList.remove('sc-printing-rx'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 30);
  }

  downloadHtml(): void {
    const rx = this.preview();
    const slip = document.querySelector('.rx-preview .rx-slip');
    if (!rx || !slip) return;
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${rx.rxNumber} — ${rx.patientName}</title>` +
      `<style>@page{size:A4;margin:14mm}body{margin:0;background:#fff}${RX_SLIP_CSS}</style></head><body>${slip.outerHTML}</body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${rx.rxNumber === 'DRAFT' ? 'prescription-draft' : rx.rxNumber}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  closePreview(): void { this.preview.set(null); }

  saveClinic(): void {
    this.store.updateClinic(this.clinicForm);
    this.editingClinic = false;
    this.toast.success('Clinic details updated for printed slips.');
  }

  trackById = (_: number, x: { id: string }) => x.id;
}
