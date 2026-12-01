import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormArray, FormBuilder, FormGroup, Validators } from '@angular/forms';

import { WorkflowService, apiErrorMessage } from '../../core/services/workflow.service';
import { ToastService } from '../../core/services/toast.service';
import { DirectoryService, localDate } from '../../core/services/directory.service';
import { ConsultationContext, ConsultationResult } from '../../core/models/workflow.model';

// Doctor consultation (proposal modules 5–7): review previous visits, record
// symptoms / diagnosis / follow-up, prescribe, and complete the visit. The
// API creates the record, prescriptions, completed appointment and the
// generated bill in one transaction.
@Component({
  selector: 'app-consultation',
  standalone: false,
  templateUrl: './consultation.html',
  styleUrl: './consultation.css'
})
export class Consultation implements OnInit {

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private fb = inject(FormBuilder);
  private workflow = inject(WorkflowService);
  private directory = inject(DirectoryService);
  private toast = inject(ToastService);
  private cdr = inject(ChangeDetectorRef);

  appointmentId = 0;
  ctx?: ConsultationContext;
  doctorName = '';
  loading = true;
  error = '';
  saving = false;
  result?: ConsultationResult;

  minFollowUp = localDate(new Date(Date.now() + 86400000));

  readonly frequencies = ['Once daily', 'Twice daily', '3 times daily', '4 times daily', 'At bedtime', 'As needed'];
  readonly durations = ['3 days', '5 days', '7 days', '10 days', '14 days', '1 month', 'Ongoing'];

  form: FormGroup = this.fb.group({
    symptoms: [''],
    diagnosis: ['', [Validators.required, Validators.maxLength(2000)]],
    treatment: [''],
    notes: [''],
    followUpDate: [''],
    serviceCharges: [0, [Validators.min(0)]],
    serviceDescription: [''],
    prescriptions: this.fb.array([])
  });

  get prescriptions(): FormArray { return this.form.get('prescriptions') as FormArray; }
  get rxGroups(): FormGroup[] { return this.prescriptions.controls as FormGroup[]; }

  ngOnInit(): void {
    this.appointmentId = Number(this.route.snapshot.paramMap.get('appointmentId'));
    this.addMedicine();

    this.workflow.getConsultationContext(this.appointmentId).subscribe({
      next: ctx => {
        this.ctx = ctx;
        this.loading = false;
        this.directory.load().subscribe(d => {
          this.doctorName = d.doctorName(ctx.appointment.doctorID);
          this.cdr.detectChanges();
        });
        this.cdr.detectChanges();
      },
      error: err => {
        this.loading = false;
        this.error = apiErrorMessage(err, 'Unable to open this consultation.');
        this.cdr.detectChanges();
      }
    });
  }

  get canConsult(): boolean {
    return this.ctx?.appointment.status === 'CheckedIn' && !this.result;
  }

  get age(): string {
    if (!this.ctx?.dateOfBirth) return '';
    const b = new Date(this.ctx.dateOfBirth);
    const now = new Date();
    let a = now.getFullYear() - b.getFullYear();
    if (now < new Date(now.getFullYear(), b.getMonth(), b.getDate())) a--;
    return `${a} yrs`;
  }

  get billTotal(): number {
    return (this.ctx?.consultationFee ?? 0) + Math.max(0, Number(this.form.value.serviceCharges) || 0);
  }

  addMedicine(): void {
    this.prescriptions.push(this.fb.group({
      medicineName: ['', Validators.maxLength(100)],
      dosage: [''],
      frequency: [''],
      duration: [''],
      instructions: ['']
    }));
  }

  removeMedicine(i: number): void {
    this.prescriptions.removeAt(i);
  }

  setFollowUp(days: number): void {
    this.form.patchValue({ followUpDate: localDate(new Date(Date.now() + days * 86400000)) });
  }

  // Re-uses the last visit's diagnosis as a starting point.
  copyLastDiagnosis(): void {
    const last = this.ctx?.visits[this.ctx.visits.length - 1];
    if (last?.record.diagnosis) this.form.patchValue({ diagnosis: last.record.diagnosis });
  }

  submit(): void {
    if (this.form.invalid || !this.ctx) {
      this.form.markAllAsTouched();
      this.toast.warning('Please enter a diagnosis before completing the consultation.');
      return;
    }

    const v = this.form.value;
    this.saving = true;

    this.workflow.completeConsultation({
      appointmentID: this.appointmentId,
      symptoms: v.symptoms || undefined,
      diagnosis: v.diagnosis,
      treatment: v.treatment || undefined,
      notes: v.notes || undefined,
      followUpDate: v.followUpDate || null,
      serviceCharges: Number(v.serviceCharges) || 0,
      serviceDescription: v.serviceDescription || undefined,
      prescriptions: (v.prescriptions as any[]).filter(p => p.medicineName?.trim())
    }).subscribe({
      next: res => {
        this.saving = false;
        this.result = res;
        if (this.ctx) this.ctx.appointment.status = 'Completed';
        this.toast.success(res.message);
        this.cdr.detectChanges();
      },
      error: err => {
        this.saving = false;
        this.toast.error(apiErrorMessage(err, 'The consultation could not be saved.'));
        this.cdr.detectChanges();
      }
    });
  }

  backToQueue(): void {
    this.router.navigate(['/queue']);
  }

  invalid(name: string): boolean {
    const c = this.form.get(name);
    return !!c && c.invalid && (c.touched || c.dirty);
  }
}
