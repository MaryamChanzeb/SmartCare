import { Injectable, signal } from '@angular/core';

// Shared state for the app shell (mobile sidebar drawer, collapsed rail).
@Injectable({ providedIn: 'root' })
export class ShellService {
  readonly sidebarOpen = signal(false);
  readonly collapsed = signal(localStorage.getItem('sc.sidebarCollapsed') === '1');

  toggleSidebar(): void { this.sidebarOpen.update(v => !v); }
  closeSidebar(): void { this.sidebarOpen.set(false); }

  toggleCollapsed(): void {
    this.collapsed.update(v => !v);
    localStorage.setItem('sc.sidebarCollapsed', this.collapsed() ? '1' : '0');
  }
}

// Human labels for URL segments, used by the breadcrumbs.
export const ROUTE_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  profile: 'My Profile',
  users: 'Users',
  departments: 'Departments',
  roles: 'Roles & Permissions',
  doctors: 'Doctors',
  'doctor-schedule': 'Doctor Schedule',
  'find-doctors': 'Find Doctors',
  patients: 'Patients',
  'patient-registration': 'Register Patient',
  appointments: 'Appointments',
  'check-in': 'Check-In Desk',
  queue: 'Patient Queue',
  consultation: 'Consultation',
  'medical-records': 'Medical Records',
  'my-health': 'My Health Record',
  prescriptions: 'Prescriptions',
  billing: 'Billing',
  payments: 'Payments',
  reports: 'Reports',
  rx: 'Prescription (Rx)',
  er: 'Emergency (ER)',
  pharmacy: 'Pharmacy'
};
