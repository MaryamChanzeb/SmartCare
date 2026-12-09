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
import { buildClinicMap } from './clinic-map';

// ---- Sandbox clinic used by the hero preview, role switcher and Live Demo.
// Everything here is sample data held in the browser; nothing is sent to
// the API, and the UI labels it as a demo.
type DemoStatus = 'Booked' | 'Confirmed' | 'Checked-In' | 'Completed';
type DemoRole = 'doctor' | 'receptionist' | 'patient';

interface DemoDoctor { id: number; name: string; spec: string; available: boolean; }
interface DemoVisit { id: number; time: string; patient: string; doctorId: number; type: string; status: DemoStatus; mine?: boolean; }

const FLOW: DemoStatus[] = ['Booked', 'Confirmed', 'Checked-In', 'Completed'];
const SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30'];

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
  scrolled = false;
  mobileNav = false;

  // ---------------- Content ----------------
  features = [
    { key: 'schedule', icon: 'bi-calendar2-check', title: 'Patient Scheduling', text: 'Live slots, no double bookings.', tone: 'teal' },
    { key: 'records', icon: 'bi-journal-medical', title: 'EHR & Records', text: 'Every visit and prescription, in order.', tone: 'sky' },
    { key: 'notify', icon: 'bi-bell', title: 'Automated Notifications', text: 'Emails on booking, changes and bills.', tone: 'violet' },
    { key: 'billing', icon: 'bi-receipt', title: 'Billing & Payments', text: 'Bills from the visit; full or partial pay.', tone: 'amber' }
  ];

  steps = [
    { title: 'Register', icon: 'bi-person-plus', role: 'Receptionist', text: 'Patient details are captured once and reused at every visit.',
      metric: { value: '1', label: 'profile per patient' }, rows: [['Patient', 'Zainab A.'], ['Phone', '0300-•••-4417'], ['Status', 'Registered']] },
    { title: 'Book', icon: 'bi-calendar2-check', role: 'Patient or Receptionist', text: 'Live slots per doctor. Overlapping bookings are rejected.',
      metric: { value: '0', label: 'double bookings' }, rows: [['Doctor', 'Dr. Ayesha Khan'], ['Slot', '09:30'], ['Status', 'Booked']] },
    { title: 'Check-In', icon: 'bi-person-check', role: 'Receptionist', text: 'Arrival marks the visit Checked-In and drops the patient into the doctor\'s queue.',
      metric: { value: 'Live', label: 'queue update' }, rows: [['Arrived', '09:24'], ['Queue position', '#2'], ['Status', 'Checked-In']] },
    { title: 'Consult', icon: 'bi-clipboard2-pulse', role: 'Doctor', text: 'The doctor sees the full visit history; notes become the medical record.',
      metric: { value: 'Full', label: 'visit history' }, rows: [['Vitals', 'BP 120/80 · SpO₂ 98%'], ['Diagnosis', 'Viral pharyngitis'], ['Record', 'Saved']] },
    { title: 'Prescribe', icon: 'bi-capsule', role: 'Doctor', text: 'Digital Rx with dosage and duration, printable on A4 and sent to the pharmacy.',
      metric: { value: 'A4', label: 'print-ready slip' }, rows: [['Medicine', 'Panadol 500mg'], ['Dosage', '1-0-1 · 5 days'], ['Pharmacy', 'Order ready']] },
    { title: 'Bill', icon: 'bi-receipt', role: 'Receptionist', text: 'The bill is generated from the visit itself, nothing re-typed.',
      metric: { value: 'Rs. 2,500', label: 'consultation bill' }, rows: [['Invoice', 'INV-1042'], ['Items', 'Consultation'], ['Status', 'Pending']] },
    { title: 'Pay', icon: 'bi-wallet2', role: 'Patient or Receptionist', text: 'Full or partial payments; overpayment is rejected.',
      metric: { value: 'Paid', label: 'bill closed' }, rows: [['Paid', 'Rs. 1,500 + Rs. 1,000'], ['Balance', 'Rs. 0'], ['Status', 'Paid']] }
  ];
  activeStep = 0;
  private stepTimer?: ReturnType<typeof setInterval>;
  // Stepper autoplay; clicking a step pauses it so it can be inspected.
  playing = false;

  // ---------------- Hero showcase ----------------
  readonly clinicMap = buildClinicMap();
  heroView: 'map' | 'queue' = 'map';
  activeSpot: string | null = 'emergency';
  focusDoctorId: number | null = null;   // hero queue filter

  // Feature card whose preview is open (hover also opens it on desktop).
  openFeature: string | null = null;

  roleTabs: { key: DemoRole; label: string; icon: string }[] = [
    { key: 'doctor', label: 'Doctor', icon: 'bi-heart-pulse' },
    { key: 'receptionist', label: 'Receptionist', icon: 'bi-person-workspace' },
    { key: 'patient', label: 'Patient', icon: 'bi-person-heart' }
  ];
  role: DemoRole = 'receptionist';

  // ---------------- Sandbox state ----------------
  doctors: DemoDoctor[] = [
    { id: 1, name: 'Dr. Ayesha Khan', spec: 'Cardiology', available: true },
    { id: 2, name: 'Dr. Bilal Ahmed', spec: 'Pediatrics', available: true },
    { id: 3, name: 'Dr. Sara Malik', spec: 'Dermatology', available: false }
  ];

  visits: DemoVisit[] = [
    { id: 1, time: '09:00', patient: 'Hamza R.', doctorId: 1, type: 'Consultation', status: 'Checked-In' },
    { id: 2, time: '09:30', patient: 'Zainab A.', doctorId: 2, type: 'Follow-up', status: 'Confirmed' },
    { id: 3, time: '10:00', patient: 'Usman T.', doctorId: 1, type: 'Consultation', status: 'Booked' },
    { id: 4, time: '10:30', patient: 'Mariam S.', doctorId: 2, type: 'Check-up', status: 'Completed' }
  ];
  private nextId = 5;

  bookDoctorId = 1;
  bookedMessage = '';

  demoOpen = false;
  private lastFocus: HTMLElement | null = null;
  private observer?: IntersectionObserver;

  ngOnInit(): void {
    this.isLoggedIn = this.auth.isLoggedIn();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // Zoneless app: timers must request a render themselves.
      this.playing = true;
      this.stepTimer = setInterval(() => {
        if (!this.playing) return;
        this.activeStep = (this.activeStep + 1) % this.steps.length;
        this.cdr.markForCheck();
      }, 2600);
    }
  }

  ngAfterViewInit(): void {
    const els = (this.host.nativeElement as HTMLElement).querySelectorAll('[data-reveal]');
    if (!('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('is-visible')); return; }
    this.observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('is-visible'); this.observer?.unobserve(entry.target); }
    }), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    els.forEach(e => this.observer!.observe(e));
  }

  ngOnDestroy(): void {
    clearInterval(this.stepTimer);
    this.observer?.disconnect();
    document.body.style.overflow = '';
  }

  @HostListener('window:scroll')
  onScroll(): void {
    this.scrolled = window.scrollY > 10;
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 80) {
      (this.host.nativeElement as HTMLElement).querySelectorAll('[data-reveal]:not(.is-visible)')
        .forEach(e => e.classList.add('is-visible'));
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.demoOpen) this.closeDemo();
  }

  // ---------------- Navigation ----------------
  scrollTo(id: string): void {
    this.mobileNav = false;
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  explorePortal(): void {
    this.router.navigate([this.isLoggedIn ? '/dashboard' : '/login']);
  }

  openDemo(role: DemoRole = this.role): void {
    this.mobileNav = false;
    this.role = role;
    this.bookedMessage = '';
    this.lastFocus = document.activeElement as HTMLElement;
    this.demoOpen = true;
    document.body.style.overflow = 'hidden';
    setTimeout(() => (document.querySelector('.demo-modal [data-autofocus]') as HTMLElement | null)?.focus(), 50);
  }

  closeDemo(): void {
    this.demoOpen = false;
    document.body.style.overflow = '';
    this.lastFocus?.focus();
  }

  // ---------------- Sandbox behaviour ----------------
  doctor(id: number): DemoDoctor | undefined { return this.doctors.find(d => d.id === id); }

  get todaySorted(): DemoVisit[] { return [...this.visits].sort((a, b) => a.time.localeCompare(b.time)); }
  get waiting(): DemoVisit[] { return this.todaySorted.filter(v => v.status === 'Checked-In'); }
  get seenCount(): number { return this.visits.filter(v => v.status === 'Completed').length; }
  get activeDoctors(): number { return this.doctors.filter(d => d.available).length; }

  statusClass(s: DemoStatus): string {
    return { 'Booked': 'is-booked', 'Confirmed': 'is-confirmed', 'Checked-In': 'is-checkedin', 'Completed': 'is-completed' }[s];
  }

  // Click a status chip to move the visit one step along the workflow.
  advance(v: DemoVisit): void {
    const i = FLOW.indexOf(v.status);
    if (i < FLOW.length - 1) v.status = FLOW[i + 1];
  }

  nextLabel(v: DemoVisit): string | null {
    switch (v.status) {
      case 'Booked': return 'Confirm';
      case 'Confirmed': return 'Check in';
      case 'Checked-In': return 'Start consult';
      default: return null;
    }
  }

  toggleDoctor(d: DemoDoctor): void {
    d.available = !d.available;
    if (!d.available && this.bookDoctorId === d.id) {
      this.bookDoctorId = this.doctors.find(x => x.available)?.id ?? d.id;
    }
  }

  get bookableDoctors(): DemoDoctor[] { return this.doctors.filter(d => d.available); }

  isTaken(slot: string): boolean {
    return this.visits.some(v => v.doctorId === this.bookDoctorId && v.time === slot);
  }

  readonly slots = SLOTS;

  book(slot: string): void {
    const doc = this.doctor(this.bookDoctorId);
    if (!doc || !doc.available || this.isTaken(slot)) return;
    this.visits.push({ id: this.nextId++, time: slot, patient: 'You (demo)', doctorId: doc.id, type: 'Consultation', status: 'Booked', mine: true });
    this.bookedMessage = `Booked ${slot} with ${doc.name}. Switch to Receptionist to confirm it.`;
  }

  get myVisits(): DemoVisit[] { return this.todaySorted.filter(v => v.mine); }

  resetDemo(): void {
    this.visits = this.visits.filter(v => !v.mine);
    this.visits.forEach((v, i) => v.status = (['Checked-In', 'Confirmed', 'Booked', 'Completed'] as DemoStatus[])[i % 4]);
    this.doctors.forEach((d, i) => d.available = i < 2);
    this.bookedMessage = '';
  }

  // ---------------- Hero / section interactions ----------------
  get heroQueue(): DemoVisit[] {
    return this.todaySorted.filter(v => this.focusDoctorId === null || v.doctorId === this.focusDoctorId).slice(0, 4);
  }

  focusDoctor(d: DemoDoctor): void {
    this.focusDoctorId = this.focusDoctorId === d.id ? null : d.id;
  }

  // Hero chips cycle Booked → Confirmed → Checked-In → Completed → Booked.
  cycle(v: DemoVisit): void {
    if (v.status === 'Completed') v.status = 'Booked';
    else this.advance(v);
  }

  toggleSpot(id: string): void { this.activeSpot = this.activeSpot === id ? null : id; }

  toggleFeature(key: string): void { this.openFeature = this.openFeature === key ? null : key; }

  selectStep(i: number): void { this.activeStep = i; this.playing = false; }

  togglePlay(): void {
    this.playing = !this.playing;
    if (this.playing && !this.stepTimer) {
      this.stepTimer = setInterval(() => {
        if (!this.playing) return;
        this.activeStep = (this.activeStep + 1) % this.steps.length;
        this.cdr.markForCheck();
      }, 2600);
    }
  }

  get spot() { return this.clinicMap.spots.find(s => s.id === this.activeSpot) ?? null; }

  trackById = (_: number, v: { id: number }) => v.id;
  trackByKey = (_: number, g: { id: string }) => g.id;
}
