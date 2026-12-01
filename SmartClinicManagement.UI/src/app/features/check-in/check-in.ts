import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { forkJoin } from 'rxjs';

import { AppointmentService } from '../../core/services/appointment.service';
import { WorkflowService, apiErrorMessage } from '../../core/services/workflow.service';
import { Directory, DirectoryService, localDate } from '../../core/services/directory.service';
import { ToastService } from '../../core/services/toast.service';
import { AppointmentModel } from '../../core/models/appointment.model';

interface Column {
  status: string;
  title: string;
  hint: string;
  icon: string;
  tone: string;
}

// Receptionist check-in desk (proposal module 4): today's appointments
// grouped by status, with Confirm and Check-In actions. Checking a patient
// in puts them straight into the doctor's live queue.
@Component({
  selector: 'app-check-in',
  standalone: false,
  templateUrl: './check-in.html',
  styleUrl: './check-in.css'
})
export class CheckInDesk implements OnInit, OnDestroy {

  private appointmentsApi = inject(AppointmentService);
  private workflow = inject(WorkflowService);
  private directory = inject(DirectoryService);
  private toast = inject(ToastService);
  private cdr = inject(ChangeDetectorRef);

  columns: Column[] = [
    { status: 'Scheduled', title: 'Booked', hint: 'Confirm before arrival', icon: 'bi-calendar-event', tone: 'sky' },
    { status: 'Confirmed', title: 'Confirmed', hint: 'Check in on arrival', icon: 'bi-calendar-check', tone: 'violet' },
    { status: 'CheckedIn', title: 'Waiting for doctor', hint: 'In the doctor\'s queue', icon: 'bi-hourglass-split', tone: 'amber' },
    { status: 'Completed', title: 'Completed', hint: 'Seen today', icon: 'bi-check2-circle', tone: 'emerald' }
  ];

  today = localDate();
  todayLabel = new Date();
  appointments: AppointmentModel[] = [];
  dir?: Directory;

  loading = true;
  error = '';
  search = '';
  doctorFilter: number | 'all' = 'all';
  busy: Record<number, boolean> = {};
  lastUpdated?: Date;

  private timer?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.load(true);
    // Keep the desk current while it is open.
    this.timer = setInterval(() => this.load(false), 30000);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  load(showSpinner: boolean): void {
    if (showSpinner) this.loading = true;

    forkJoin({
      list: this.appointmentsApi.getAllAppointments(),
      dir: this.directory.load()
    }).subscribe({
      next: ({ list, dir }) => {
        this.dir = dir;
        this.appointments = list
          .filter(a => a.appointmentDate === this.today)
          .sort((a, b) => a.appointmentTime.localeCompare(b.appointmentTime));
        this.loading = false;
        this.error = '';
        this.lastUpdated = new Date();
        this.cdr.detectChanges();
      },
      error: err => {
        this.loading = false;
        this.error = apiErrorMessage(err, 'Unable to load today\'s appointments.');
        this.cdr.detectChanges();
      }
    });
  }

  get doctorsToday(): number[] {
    return [...new Set(this.appointments.map(a => a.doctorID))];
  }

  get filtered(): AppointmentModel[] {
    const q = this.search.trim().toLowerCase();
    return this.appointments.filter(a =>
      (this.doctorFilter === 'all' || a.doctorID === +this.doctorFilter) &&
      (!q || this.patientName(a).toLowerCase().includes(q) || this.doctorName(a).toLowerCase().includes(q)));
  }

  inColumn(status: string): AppointmentModel[] {
    return this.filtered.filter(a => a.status === status);
  }

  get cancelledCount(): number {
    return this.filtered.filter(a => a.status === 'Cancelled').length;
  }

  patientName(a: AppointmentModel): string { return this.dir?.patientName(a.patientID) ?? `Patient #${a.patientID}`; }
  doctorName(a: AppointmentModel): string { return this.dir?.doctorName(a.doctorID) ?? `Doctor #${a.doctorID}`; }
  doctorNameById(id: number): string { return this.dir?.doctorName(id) ?? `Doctor #${id}`; }

  initials(a: AppointmentModel): string {
    return this.patientName(a).split(' ').filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();
  }

  // A Booked/Confirmed appointment whose time has passed by 15+ minutes.
  isLate(a: AppointmentModel): boolean {
    if (!['Scheduled', 'Confirmed'].includes(a.status)) return false;
    const [h, m] = a.appointmentTime.split(':').map(Number);
    const due = new Date();
    due.setHours(h, m + 15, 0, 0);
    return new Date() > due;
  }

  confirm(a: AppointmentModel): void {
    this.run(a, this.workflow.confirm(a.appointmentID), 'Confirmed', 'Appointment confirmed.');
  }

  checkIn(a: AppointmentModel): void {
    this.run(a, this.workflow.checkIn(a.appointmentID), 'CheckedIn',
      `${this.patientName(a)} checked in — added to ${this.doctorName(a)}'s queue.`);
  }

  private run(a: AppointmentModel, call: ReturnType<WorkflowService['checkIn']>, next: string, ok: string): void {
    this.busy[a.appointmentID] = true;
    call.subscribe({
      next: () => {
        a.status = next;
        this.busy[a.appointmentID] = false;
        this.toast.success(ok);
        this.cdr.detectChanges();
      },
      error: err => {
        this.busy[a.appointmentID] = false;
        this.toast.error(apiErrorMessage(err));
        this.load(false);
      }
    });
  }

  trackById = (_: number, a: AppointmentModel) => a.appointmentID;
}
