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

interface JourneyStep {
  key: string;
  title: string;
  icon: string;
  role: string;
  text: string;
  detail: string[];
}

interface RoleShowcase {
  role: string;
  icon: string;
  headline: string;
  points: { icon: string; title: string; text: string }[];
}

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

  // Hero preview tilt
  tiltX = 0;
  tiltY = 0;

  // ---- Patient journey (the proposal's single connected workflow) ----
  steps: JourneyStep[] = [
    { key: 'register', title: 'Registration', icon: 'bi-person-plus', role: 'Receptionist',
      text: 'One unique patient record is created at the front desk.',
      detail: ['Demographics, contact & medical info', 'Primary doctor assigned', 'Account created with a welcome email'] },
    { key: 'book', title: 'Appointment', icon: 'bi-calendar2-check', role: 'Receptionist · Patient',
      text: 'Pick a doctor, a date and a free time slot.',
      detail: ['Live availability by slot', 'Double-booking and overlaps blocked', 'Confirmation email to the patient'] },
    { key: 'checkin', title: 'Check-In', icon: 'bi-person-check', role: 'Receptionist',
      text: 'Arrival is marked in one click and the doctor\'s queue updates.',
      detail: ['Today\'s list grouped by status', 'Only confirmed visits can check in', 'Queue refreshes automatically'] },
    { key: 'consult', title: 'Consultation', icon: 'bi-clipboard2-pulse', role: 'Doctor',
      text: 'The doctor sees every previous visit before deciding.',
      detail: ['Visit 1, Visit 2 … current visit', 'Symptoms, diagnosis & follow-up date', 'Allergies and history up front'] },
    { key: 'rx', title: 'Prescription', icon: 'bi-capsule', role: 'Doctor',
      text: 'Medicines, dosage and duration — linked to this exact visit.',
      detail: ['Multiple medicines per visit', 'Patient can print or download', 'Stored in the medical history'] },
    { key: 'bill', title: 'Billing', icon: 'bi-receipt', role: 'Receptionist',
      text: 'The bill is generated from the consultation fee and services.',
      detail: ['Generated → Pending → Paid', 'Discounts and tax', 'No re-typing of visit details'] },
    { key: 'pay', title: 'Payment', icon: 'bi-wallet2', role: 'Receptionist · Patient',
      text: 'Full or partial payments, with the balance always visible.',
      detail: ['Partially Paid → Paid', 'Overpayment prevented', 'Patients see their own bills'] }
  ];

  activeStep = 0;
  autoplay = true;
  private stepTimer?: ReturnType<typeof setInterval>;

  // ---- Role showcase ----
  roles: RoleShowcase[] = [
    {
      role: 'Receptionist', icon: 'bi-person-workspace',
      headline: 'A front desk that runs on one screen',
      points: [
        { icon: 'bi-person-plus', title: 'Patient intake', text: 'Register patients and assign their doctor in a single form.' },
        { icon: 'bi-grid-3x3-gap', title: 'Slot booking', text: 'See open slots per doctor and book without conflicts.' },
        { icon: 'bi-door-open', title: 'Check-in desk', text: 'Today\'s appointments by status, with one-click check-in.' },
        { icon: 'bi-cash-stack', title: 'Bills & payments', text: 'Issue generated bills and record full or partial payments.' }
      ]
    },
    {
      role: 'Doctor', icon: 'bi-heart-pulse',
      headline: 'Only the patients who are actually waiting',
      points: [
        { icon: 'bi-person-lines-fill', title: 'Live queue', text: 'Checked-in patients appear the moment they arrive.' },
        { icon: 'bi-clock-history', title: 'Full history', text: 'Every earlier visit, diagnosis and prescription in context.' },
        { icon: 'bi-journal-plus', title: 'One-step consultation', text: 'Record, prescribe and complete the visit together.' },
        { icon: 'bi-calendar-event', title: 'Follow-ups', text: 'Set the next visit date as part of the record.' }
      ]
    },
    {
      role: 'Patient', icon: 'bi-person-heart',
      headline: 'Your appointments, records and bills — in one place',
      points: [
        { icon: 'bi-calendar-plus', title: 'Book online', text: 'Choose a doctor and an available time slot.' },
        { icon: 'bi-clipboard2-pulse', title: 'Health record', text: 'Browse each visit with its diagnosis and medicines.' },
        { icon: 'bi-printer', title: 'Prescriptions', text: 'Print or save any prescription as a PDF.' },
        { icon: 'bi-receipt', title: 'Bills', text: 'See what was charged, what you paid and what\'s left.' }
      ]
    },
    {
      role: 'Admin', icon: 'bi-shield-lock',
      headline: 'Clinic-wide visibility and control',
      points: [
        { icon: 'bi-people', title: 'Users & roles', text: 'Manage staff, roles and permissions centrally.' },
        { icon: 'bi-graph-up-arrow', title: 'Reports', text: 'Patients seen, revenue and doctor load over any period.' },
        { icon: 'bi-building', title: 'Configuration', text: 'Departments, doctors and clinic set-up.' },
        { icon: 'bi-lock', title: 'Role-based access', text: 'Every role sees only the data it should.' }
      ]
    }
  ];

  activeRole = 0;

  // ---- Live preview (decorative demo data, clearly labelled in the UI) ----
  previewQueue = [
    { name: 'Ayesha K.', time: '09:30', status: 'CheckedIn', visits: 3 },
    { name: 'Hamza R.', time: '10:00', status: 'Confirmed', visits: 1 },
    { name: 'Sara M.', time: '10:30', status: 'Scheduled', visits: 0 }
  ];
  private previewTimer?: ReturnType<typeof setInterval>;
  private observer?: IntersectionObserver;

  faqs = [
    { q: 'Who can use SmartCare?', a: 'Four roles: Admin, Receptionist, Doctor and Patient. Each signs in to a dashboard built for their part of the visit.', open: true },
    { q: 'How are double bookings prevented?', a: 'The server checks every booking and reschedule against the doctor\'s and the patient\'s other appointments, so overlapping slots are rejected — not just exact duplicates.', open: false },
    { q: 'Can a bill be paid in instalments?', a: 'Yes. Each payment is recorded against the bill, which moves to Partially Paid until the balance reaches zero and then to Paid.', open: false },
    { q: 'Can patients see other patients\' data?', a: 'No. Access is enforced on the server: patients only receive their own appointments, records, prescriptions and bills, and doctors only their own patients.', open: false }
  ];

  ngOnInit(): void {
    this.isLoggedIn = this.auth.isLoggedIn();
    this.role = this.isLoggedIn ? this.auth.getRole() : '';
    this.startAutoplay();
    this.startPreview();
  }

  ngAfterViewInit(): void {
    // Scroll-reveal for sections.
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
    clearInterval(this.previewTimer);
    this.observer?.disconnect();
  }

  @HostListener('window:scroll')
  onScroll(): void {
    this.scrolled = window.scrollY > 12;

    // Safety net: at the bottom of the page, reveal anything the observer
    // has not caught yet so no section can stay hidden.
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 80) {
      (this.host.nativeElement as HTMLElement)
        .querySelectorAll("[data-reveal]:not(.is-visible)")
        .forEach(e => e.classList.add("is-visible"));
    }
  }

  // Subtle 3D tilt on the hero preview, following the pointer.
  onHeroMove(event: MouseEvent, el: HTMLElement): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = el.getBoundingClientRect();
    const x = (event.clientX - r.left) / r.width - 0.5;
    const y = (event.clientY - r.top) / r.height - 0.5;
    this.tiltX = +(y * -6).toFixed(2);
    this.tiltY = +(x * 8).toFixed(2);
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
    }, 3800);
  }

  // Rotates the demo queue so the preview feels alive.
  private startPreview(): void {
    const flow = ['Scheduled', 'Confirmed', 'CheckedIn', 'Completed'];
    this.previewTimer = setInterval(() => {
      this.previewQueue = this.previewQueue.map(p => {
        const i = flow.indexOf(p.status);
        return { ...p, status: flow[(i + 1) % flow.length] };
      });
      this.cdr.markForCheck();
    }, 2600);
  }

  get progressPct(): number {
    return (this.activeStep / (this.steps.length - 1)) * 100;
  }

  toggleFaq(i: number): void {
    this.faqs[i].open = !this.faqs[i].open;
  }

  scrollTo(id: string): void {
    this.mobileNav = false;
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  primaryCta(): void {
    this.router.navigate([this.isLoggedIn ? '/dashboard' : '/login']);
  }
}
