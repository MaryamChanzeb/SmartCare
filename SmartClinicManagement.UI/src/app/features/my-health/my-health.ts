import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { WorkflowService, apiErrorMessage } from '../../core/services/workflow.service';
import { PatientService } from '../../core/services/patient.service';
import { AppointmentService } from '../../core/services/appointment.service';
import { localDate } from '../../core/services/directory.service';
import { Visit } from '../../core/models/workflow.model';
import { PatientModel } from '../../core/models/patient.model';
import { AppointmentModel } from '../../core/models/appointment.model';

// Patient's own health record (proposal modules 6–7): every visit with its
// diagnosis and prescription, upcoming follow-up, and printable /
// downloadable prescriptions (browser "Save as PDF").
@Component({
  selector: 'app-my-health',
  standalone: false,
  templateUrl: './my-health.html',
  styleUrl: './my-health.css'
})
export class MyHealth implements OnInit {

  private workflow = inject(WorkflowService);
  private patients = inject(PatientService);
  private appointments = inject(AppointmentService);
  private cdr = inject(ChangeDetectorRef);

  visits: Visit[] = [];
  me?: PatientModel;
  upcoming: AppointmentModel[] = [];
  loading = true;
  error = '';

  fullName = localStorage.getItem('fullName') || '';
  printVisit?: Visit;
  today = new Date();

  ngOnInit(): void {
    forkJoin({
      visits: this.workflow.getMyVisits(),
      me: this.patients.getMyProfile().pipe(catchError(() => of(undefined))),
      appts: this.appointments.getAllAppointments().pipe(catchError(() => of([] as AppointmentModel[])))
    }).subscribe({
      next: ({ visits, me, appts }) => {
        this.visits = visits;
        this.me = me;
        const today = localDate();
        this.upcoming = appts
          .filter(a => a.appointmentDate >= today && ['Scheduled', 'Confirmed', 'CheckedIn'].includes(a.status))
          .sort((a, b) => (a.appointmentDate + a.appointmentTime).localeCompare(b.appointmentDate + b.appointmentTime));
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: err => {
        this.loading = false;
        this.error = apiErrorMessage(err, 'Unable to load your health record.');
        this.cdr.detectChanges();
      }
    });
  }

  get prescriptionCount(): number {
    return this.visits.reduce((n, v) => n + v.prescriptions.length, 0);
  }

  get nextFollowUp(): string | null {
    const today = localDate();
    const dates = this.visits
      .map(v => v.record.followUpDate)
      .filter((d): d is string => !!d && d >= today)
      .sort();
    return dates[0] ?? null;
  }

  get lastVisit(): Visit | undefined {
    return this.visits[this.visits.length - 1];
  }

  // Renders the print sheet for one visit, then opens the print dialog
  // (where "Save as PDF" downloads it).
  print(v: Visit): void {
    this.printVisit = v;
    this.cdr.detectChanges();
    setTimeout(() => window.print(), 50);
  }
}
