import { Component, ElementRef, HostListener, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs/operators';

import { ROUTE_LABELS, ShellService } from '../shell.service';
import { ToastRecord, ToastService } from '../../core/services/toast.service';
import {
  FormBuilder,
  FormGroup,
  Validators
} from '@angular/forms';

import { AuthService } from '../../core/services/auth.service';
import { ClinicalOpsStore } from '../../core/services/clinical-ops.store';
import { ChangePasswordModel } from '../../core/models/change-password.model';

@Component({
  selector: 'app-navbar',
  standalone: false,
  templateUrl: './navbar.html',
  styleUrl: './navbar.css'
})
export class Navbar {

  // Live Rx / ER / Pharmacy counters (browser-local store).
  readonly ops = inject(ClinicalOpsStore);
  readonly showOps = ['Admin', 'SuperAdmin', 'Doctor', 'Receptionist'].includes(localStorage.getItem('role') || '');

  fullName = localStorage.getItem('fullName') || 'User';

  role = localStorage.getItem('role') || 'User';

  showMenu = false;

  // Change Password modal state
  showChangePasswordModal = false;
  changePasswordForm: FormGroup;
  changePasswordSaving = false;
  changePasswordError = '';
  changePasswordSuccess = '';

  // Breadcrumbs derived from the current URL (e.g. Home / Patients / Details).
  breadcrumbs: { label: string; link: string | null }[] = [];

  today = new Date();

  // Notification bell
  showBell = false;
  get history$() { return this.toastService.history$; }

  unreadCount(list: ToastRecord[]): number {
    return list.filter(n => !n.read).length;
  }

  toggleBell(): void {
    this.showBell = !this.showBell;
    this.showMenu = false;
    if (this.showBell) this.toastService.markAllRead();
  }

  clearAlerts(): void {
    this.toastService.clearHistory();
  }

  get initials(): string {
    return this.fullName.split(' ').filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase() || 'U';
  }

  get greeting(): string {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  }

  constructor(
    private router: Router,
    private authService: AuthService,
    private fb: FormBuilder,
    private elementRef: ElementRef,
    public shell: ShellService,
    private toastService: ToastService
  ) {

    this.changePasswordForm = this.fb.group({

      currentPassword: ['', Validators.required],
      newPassword: ['', [Validators.required, Validators.minLength(6)]],
      confirmPassword: ['', Validators.required]

    });

    this.buildBreadcrumbs(this.router.url);

    this.router.events
      .pipe(filter(e => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(e => this.buildBreadcrumbs((e as NavigationEnd).urlAfterRedirects));

  }

  private buildBreadcrumbs(url: string): void {
    const segments = url.split('?')[0].split('#')[0].split('/').filter(Boolean);
    const crumbs: { label: string; link: string | null }[] = [];
    // Segments that only exist with an id after them (no list page to link to).
    const noIndex = new Set(['consultation', 'prescriptions']);
    let path = '';

    segments.forEach(seg => {
      path += '/' + seg;
      const label = ROUTE_LABELS[seg] ?? (/^\d+$/.test(seg) ? 'Details' : seg.replace(/-/g, ' '));
      crumbs.push({ label, link: noIndex.has(seg) ? null : path });
    });

    this.breadcrumbs = crumbs;
  }

  toggleMenu(): void {

    this.showMenu = !this.showMenu;
    this.showBell = false;

  }
  // BUG FIX: the dropdown previously only closed by re-clicking the
  // profile button — clicking anywhere else on the page left it open.
  // This listens on the whole document and closes the menu whenever the
  // click target is outside this component's own host element, which
  // covers every screen size and every page since app-navbar is always
  // present in the shared layout.
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {

    if (!this.elementRef.nativeElement.contains(event.target)) {
      this.showBell = false;
    }

    if (!this.showMenu) return;

    const clickedInsideNavbar = this.elementRef.nativeElement.contains(event.target);

    if (!clickedInsideNavbar) {
      this.showMenu = false;
    }

  }



  // BUG FIX: this button previously only did `showMenu = false` — it never
  // navigated anywhere, so "My Profile" appeared to do nothing.
  goToProfile(): void {

    this.showMenu = false;

    this.router.navigate(['/profile']);

  }


  // BUG FIX: same issue — this button had no click behavior beyond closing
  // the dropdown. It now opens a working Change Password form that calls
  // the existing POST /api/Auth/ChangePassword endpoint.
  openChangePassword(): void {

    this.showMenu = false;

    this.changePasswordForm.reset();
    this.changePasswordError = '';
    this.changePasswordSuccess = '';

    this.showChangePasswordModal = true;

  }


  closeChangePasswordModal(): void {

    this.showChangePasswordModal = false;

  }


  submitChangePassword(): void {

    if (this.changePasswordForm.invalid) {
      this.changePasswordForm.markAllAsTouched();
      return;
    }

    const formValue = this.changePasswordForm.value;

    if (formValue.newPassword !== formValue.confirmPassword) {

      this.changePasswordError = 'New password and confirmation do not match.';

      return;

    }

    const userId = this.authService.getUserId();

    if (!userId) {

      this.changePasswordError = 'Unable to determine your account — please log in again.';

      return;

    }

    this.changePasswordSaving = true;
    this.changePasswordError = '';

    const payload: ChangePasswordModel = {

      userID: userId,
      currentPassword: formValue.currentPassword,
      newPassword: formValue.newPassword,
      confirmPassword: formValue.confirmPassword

    };

    this.authService.changePassword(payload).subscribe({

      next: () => {

        this.changePasswordSaving = false;
        this.changePasswordSuccess = 'Password changed successfully.';
        this.changePasswordForm.reset();

      },

      error: (error) => {

        console.error('Change Password Error:', error);

        this.changePasswordSaving = false;

        this.changePasswordError =
          error?.error?.Message || 'Current password is incorrect or passwords do not match.';

      }

    });

  }


  logout(): void {

    this.authService.logout();

  }

}
