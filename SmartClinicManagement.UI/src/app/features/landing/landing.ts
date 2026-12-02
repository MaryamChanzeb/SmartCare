import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  inject
} from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from '../../core/services/auth.service';
import { AppointmentModel } from '../../core/models/appointment.model';
import { localDate } from '../../core/services/directory.service';

@Component({
  selector: 'app-landing',
  standalone: false,
  templateUrl: './landing.html',
  styleUrl: './landing.css'
})
export class Landing implements OnInit, AfterViewInit, OnDestroy {

  private auth = inject(AuthService);
  private router = inject(Router);
  private host = inject(ElementRef<HTMLElement>);
  private cdr = inject(ChangeDetectorRef);

  isLoggedIn = false;
  role = '';
  scrolled = false;
  mobileNav = false;

  tiltX = 0;
  tiltY = 0;

  // Big-label feature tiles under the hero.
  features = [
    { icon: 'bi-calendar2-check', label: 'Appointment Management', target: 'journey' },
    { icon: 'bi-people', label: 'Patient Records', target: 'roles' },
    { icon: 'bi-receipt-cutoff', label: 'Billing & Payments', target: 'journey' },
    { icon: 'bi-bar-chart-line', label: 'Reports & Analytics', target: 'preview' },
    { icon: 'bi-shield-check', label: 'Secure & Compliant', target: 'roles' }
  ];

  checklist = [
    'Simplify daily operations',
    'Improve patient experience',
    'Save time and reduce costs',
    'Make data-driven decisions'
  ];

  // Patient journey — one short line per stage.
  steps = [
    { title: 'Registration', icon: 'bi-person-plus', text: 'One record per patient' },
    { title: 'Appointment', icon: 'bi-calendar2-check', text: 'Live, conflict-free slots' },
    { title: 'Check-In', icon: 'bi-person-check', text: 'Straight into the doctor’s queue' },
    { title: 'Consultation', icon: 'bi-clipboard2-pulse', text: 'Full visit history at hand' },
    { title: 'Prescription', icon: 'bi-capsule', text: 'Linked to the visit' },
    { title: 'Billing', icon: 'bi-receipt', text: 'Generated automatically' },
    { title: 'Payment', icon: 'bi-wallet2', text: 'Full or partial' }
  ];
  activeStep = 0;
  autoplay = true;
  private stepTimer?: ReturnType<typeof setInterval>;

  // Role tabs — big labels only.
  roles = [
    { role: 'Receptionist', icon: 'bi-person-workspace', items: [
      { icon: 'bi-person-plus', label: 'Patient intake' }, { icon: 'bi-grid-3x3-gap', label: 'Slot booking' },
      { icon: 'bi-door-open', label: 'Check-in desk' }, { icon: 'bi-cash-stack', label: 'Bills & payments' }] },
    { role: 'Doctor', icon: 'bi-heart-pulse', items: [
      { icon: 'bi-person-lines-fill', label: 'Live queue' }, { icon: 'bi-clock-history', label: 'Visit history' },
      { icon: 'bi-journal-plus', label: 'One-step consultation' }, { icon: 'bi-calendar-event', label: 'Follow-ups' }] },
    { role: 'Patient', icon: 'bi-person-heart', items: [
      { icon: 'bi-calendar-plus', label: 'Book online' }, { icon: 'bi-clipboard2-pulse', label: 'Health record' },
      { icon: 'bi-printer', label: 'Print prescriptions' }, { icon: 'bi-receipt', label: 'View bills' }] },
    { role: 'Admin', icon: 'bi-shield-lock', items: [
      { icon: 'bi-people', label: 'Users & roles' }, { icon: 'bi-graph-up-arrow', label: 'Reports' },
      { icon: 'bi-building', label: 'Departments' }, { icon: 'bi-lock', label: 'Role-based access' }] }
  ];
  activeRole = 0;

  // Sample appointments for the live preview widgets (clearly labelled
  // "Preview" in the page; nothing here comes from a real clinic).
  previewAppointments: AppointmentModel[] = this.buildPreview();

  private observer?: IntersectionObserver;

  ngOnInit(): void {
    this.isLoggedIn = this.auth.isLoggedIn();
    this.role = this.isLoggedIn ? this.auth.getRole() : '';
    this.startAutoplay();
  }

  ngAfterViewInit(): void {
    const els = (this.host.nativeElement as HTMLElement).querySelectorAll('[data-reveal]');
    if (!('IntersectionObserver' in window)) {
      els.forEach(e => e.classList.add('is-visible'));
      return;
    }
    this.observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          this.observer?.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    els.forEach(e => this.observer!.observe(e));
  }

  ngOnDestroy(): void {
    clearInterval(this.stepTimer);
    this.observer?.disconnect();
  }

  @HostListener('window:scroll')
  onScroll(): void {
    this.scrolled = window.scrollY > 12;

    // Safety net: reveal anything left once the bottom is reached.
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 80) {
      (this.host.nativeElement as HTMLElement)
        .querySelectorAll('[data-reveal]:not(.is-visible)')
        .forEach(e => e.classList.add('is-visible'));
    }
  }

  onHeroMove(event: MouseEvent, el: HTMLElement): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = el.getBoundingClientRect();
    this.tiltX = +(((event.clientY - r.top) / r.height - 0.5) * -6).toFixed(2);
    this.tiltY = +(((event.clientX - r.left) / r.width - 0.5) * 8).toFixed(2);
  }

  resetTilt(): void {
    this.tiltX = 0;
    this.tiltY = 0;
  }

  selectStep(i: number): void {
    this.activeStep = i;
    this.autoplay = false;
    clearInterval(this.stepTimer);
  }

  toggleAutoplay(): void {
    this.autoplay = !this.autoplay;
    if (this.autoplay) this.startAutoplay();
    else clearInterval(this.stepTimer);
  }

  private startAutoplay(): void {
    clearInterval(this.stepTimer);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { this.autoplay = false; return; }
    this.stepTimer = setInterval(() => {
      this.activeStep = (this.activeStep + 1) % this.steps.length;
      this.cdr.markForCheck();
    }, 3200);
  }

  get progressPct(): number {
    return (this.activeStep / (this.steps.length - 1)) * 100;
  }

  scrollTo(id: string): void {
    this.mobileNav = false;
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  primaryCta(): void {
    this.router.navigate([this.isLoggedIn ? '/dashboard' : '/register']);
  }

  private buildPreview(): AppointmentModel[] {
    const perDay = [[3, 1], [5, 2], [4, 3], [6, 2], [8, 3], [5, 4], [3, 1]]; // [general, follow-up] per weekday
    const lastWeek = [3, 4, 4, 5, 6, 4, 3];
    const monday = new Date();
    monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const list: AppointmentModel[] = [];
    let id = 1;
    const add = (d: Date, type: string) => list.push({
      appointmentID: id++, doctorID: 1, patientID: 1, appointmentDate: localDate(d),
      appointmentTime: '10:00:00', appointmentType: type, status: 'Completed'
    });
    perDay.forEach(([g, f], i) => {
      const d = new Date(monday); d.setDate(monday.getDate() + i);
      for (let k = 0; k < g; k++) add(d, 'Consultation');
      for (let k = 0; k < f; k++) add(d, 'Follow-up');
      if (i % 3 === 0) add(d, 'Emergency');
      if (i % 4 === 1) add(d, 'Vaccination');
    });
    lastWeek.forEach((n, i) => {
      const d = new Date(monday); d.setDate(monday.getDate() - 7 + i);
      for (let k = 0; k < n; k++) add(d, k % 3 === 2 ? 'Follow-up' : 'Consultation');
    });
    return list;
  }
}
