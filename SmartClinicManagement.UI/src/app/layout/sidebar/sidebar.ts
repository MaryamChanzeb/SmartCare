import { Component, inject } from '@angular/core';

import { AuthService } from '../../core/services/auth.service';
import { ShellService } from '../shell.service';

interface NavItem {
  label: string;
  icon: string;
  link: string;
  query?: Record<string, string>;
  exact?: boolean;
  badge?: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

@Component({
  selector: 'app-sidebar',
  standalone: false,
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css'
})
export class Sidebar {

  readonly shell = inject(ShellService);

  role: string;
  fullName = localStorage.getItem('fullName') || 'User';

  // Built once. A getter returned new objects on every change detection,
  // so *ngFor recreated every routerLink each pass (NG0103 loop).
  groups: NavGroup[] = [];

  constructor(private authService: AuthService) {

    this.role = this.authService.getRole();

    this.groups = this.buildGroups();

  }

  get isAdmin(): boolean {
    return this.role === 'Admin' || this.role === 'SuperAdmin';
  }

  get isDoctor(): boolean {
    return this.role === 'Doctor';
  }

  get isReceptionist(): boolean {
    return this.role === 'Receptionist';
  }

  get isPatient(): boolean {
    return this.role === 'Patient';
  }

  get initials(): string {
    return this.fullName.split(' ').filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase() || 'U';
  }

  // Navigation per role. Every link that existed before is kept; the new
  // workflow pages (check-in desk, queue, health record, reports) are added.
  private buildGroups(): NavGroup[] {
    const home: NavGroup = {
      title: 'Overview',
      items: [{ label: 'Dashboard', icon: 'bi-grid-1x2-fill', link: '/dashboard' }]
    };

    if (this.isAdmin) {
      return [
        { ...home, items: [...home.items, { label: 'Reports', icon: 'bi-bar-chart-line-fill', link: '/reports' }] },
        {
          title: 'Clinic',
          items: [
            { label: 'Appointments', icon: 'bi-calendar-check-fill', link: '/appointments' },
            { label: 'Doctor Schedule', icon: 'bi-calendar3', link: '/doctor-schedule' },
            { label: 'Patients', icon: 'bi-people-fill', link: '/patients' },
            { label: 'Doctors', icon: 'bi-heart-pulse-fill', link: '/doctors' }
          ]
        },
        {
          title: 'Clinical Ops',
          items: [
            { label: 'Prescription (Rx)', icon: 'bi-file-earmark-medical', link: '/rx' },
            { label: 'Emergency (ER)', icon: 'bi-heart-pulse', link: '/er' },
            { label: 'Pharmacy', icon: 'bi-capsule-pill', link: '/pharmacy' }
          ]
        },
        {
          title: 'Finance',
          items: [
            { label: 'Billing', icon: 'bi-receipt', link: '/billing' },
            { label: 'Payments', icon: 'bi-cash-coin', link: '/payments' }
          ]
        },
        {
          title: 'Administration',
          items: [
            { label: 'Users', icon: 'bi-person-badge-fill', link: '/users' },
            { label: 'Departments', icon: 'bi-building', link: '/departments' },
            { label: 'Roles', icon: 'bi-shield-lock-fill', link: '/roles' }
          ]
        }
      ];
    }

    if (this.isDoctor) {
      return [
        home,
        {
          title: 'Practice',
          items: [
            { label: 'Patient Queue', icon: 'bi-person-lines-fill', link: '/queue', badge: 'Live' },
            { label: 'My Appointments', icon: 'bi-calendar-check-fill', link: '/appointments' },
            { label: 'My Patients', icon: 'bi-people-fill', link: '/patients' },
            { label: 'Medical Records', icon: 'bi-journal-medical', link: '/medical-records' }
          ]
        },
        {
          title: 'Clinical Ops',
          items: [
            { label: 'Prescription (Rx)', icon: 'bi-file-earmark-medical', link: '/rx' },
            { label: 'Emergency (ER)', icon: 'bi-heart-pulse', link: '/er' },
            { label: 'Pharmacy', icon: 'bi-capsule-pill', link: '/pharmacy' }
          ]
        },
        {
          title: 'Account',
          items: [
            { label: 'Billing', icon: 'bi-receipt', link: '/billing' },
            { label: 'My Profile', icon: 'bi-person-circle', link: '/profile' }
          ]
        }
      ];
    }

    if (this.isReceptionist) {
      return [
        home,
        {
          title: 'Front Desk',
          items: [
            { label: 'Check-In Desk', icon: 'bi-person-check-fill', link: '/check-in', badge: 'Today' },
            { label: 'Appointments', icon: 'bi-calendar-check-fill', link: '/appointments' },
            { label: 'Register Patient', icon: 'bi-person-plus-fill', link: '/patient-registration' },
            { label: 'Patients', icon: 'bi-people-fill', link: '/patients' },
            { label: 'Doctor Schedule', icon: 'bi-calendar3', link: '/doctor-schedule' }
          ]
        },
        {
          title: 'Clinical Ops',
          items: [
            { label: 'Emergency (ER)', icon: 'bi-heart-pulse', link: '/er' },
            { label: 'Pharmacy', icon: 'bi-capsule-pill', link: '/pharmacy' }
          ]
        },
        {
          title: 'Billing',
          items: [
            { label: 'Billing', icon: 'bi-receipt', link: '/billing' },
            { label: 'Payments', icon: 'bi-cash-coin', link: '/payments' },
            { label: 'Patient Records', icon: 'bi-journal-medical', link: '/medical-records' }
          ]
        }
      ];
    }

    if (this.isPatient) {
      return [
        home,
        {
          title: 'My Care',
          items: [
            { label: 'Book Appointment', icon: 'bi-plus-circle-fill', link: '/appointments', query: { action: 'book' } },
            { label: 'My Appointments', icon: 'bi-calendar-check-fill', link: '/appointments', exact: true },
            { label: 'Find Doctors', icon: 'bi-search-heart', link: '/find-doctors' },
            { label: 'My Health Record', icon: 'bi-clipboard2-pulse-fill', link: '/my-health' },
            { label: 'Medical Records', icon: 'bi-journal-medical', link: '/medical-records' },
            { label: 'Bills', icon: 'bi-receipt', link: '/billing' }
          ]
        },
        {
          title: 'Account',
          items: [{ label: 'My Profile', icon: 'bi-person-circle', link: '/profile' }]
        }
      ];
    }

    return [home, { title: 'Account', items: [{ label: 'My Profile', icon: 'bi-person-circle', link: '/profile' }] }];
  }

}
