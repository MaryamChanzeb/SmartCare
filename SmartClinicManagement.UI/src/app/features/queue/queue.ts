import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';

import { WorkflowService, apiErrorMessage } from '../../core/services/workflow.service';
import { ToastService } from '../../core/services/toast.service';
import { DoctorQueue, QueueItem } from '../../core/models/workflow.model';

// Doctor's live queue (proposal module 5: "doctor dashboard showing only
// assigned/checked-in patients"). Polls so check-ins at the front desk
// appear without a manual refresh.
@Component({
  selector: 'app-doctor-queue',
  standalone: false,
  templateUrl: './queue.html',
  styleUrl: './queue.css'
})
export class DoctorQueuePage implements OnInit, OnDestroy {

  private workflow = inject(WorkflowService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  queue?: DoctorQueue;
  loading = true;
  error = '';
  lastUpdated?: Date;

  private known = new Set<number>();
  private first = true;
  private timer?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.refresh();
    this.timer = setInterval(() => this.refresh(), 20000);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  refresh(): void {
    this.workflow.getMyQueue().subscribe({
      next: q => {
        // Announce patients who arrived since the last poll.
        if (!this.first) {
          q.checkedIn.filter(i => !this.known.has(i.appointmentID))
            .forEach(i => this.toast.info(`${i.patientName} has checked in and is waiting.`));
        }
        this.known = new Set(q.checkedIn.map(i => i.appointmentID));
        this.first = false;

        this.queue = q;
        this.loading = false;
        this.error = '';
        this.lastUpdated = new Date();
        this.cdr.detectChanges();
      },
      error: err => {
        this.loading = false;
        this.error = apiErrorMessage(err, 'Unable to load your queue.');
        this.cdr.detectChanges();
      }
    });
  }

  start(item: QueueItem): void {
    this.router.navigate(['/consultation', item.appointmentID]);
  }

  age(dob?: string): string {
    if (!dob) return '';
    const b = new Date(dob);
    const now = new Date();
    let a = now.getFullYear() - b.getFullYear();
    if (now < new Date(now.getFullYear(), b.getMonth(), b.getDate())) a--;
    return `${a} yrs`;
  }

  waitedMinutes(item: QueueItem): number {
    const [h, m] = item.appointmentTime.split(':').map(Number);
    const t = new Date();
    t.setHours(h, m, 0, 0);
    return Math.max(0, Math.round((Date.now() - t.getTime()) / 60000));
  }

  initials(name: string): string {
    return name.split(' ').filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();
  }
}
