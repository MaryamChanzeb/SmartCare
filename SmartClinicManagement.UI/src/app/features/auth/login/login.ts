import { ChangeDetectorRef, Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  Validators
} from '@angular/forms';
import { HttpClient } from '@angular/common/http';

import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { CurrentUserService } from '../../../core/services/current-user.service';
import { ToastService } from '../../../core/services/toast.service';

// Optional quick-fill accounts for local testing. Loaded from
// public/demo-accounts.json, which is git-ignored, so it never reaches
// GitHub or a Vercel build. Without that file the pills are not shown.
interface DemoAccount {
  label: string;
  email: string;
  password?: string;
}

const REMEMBER_KEY = 'sc.rememberedEmail';

@Component({
  selector: 'app-login',
  standalone: false,
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class Login implements OnInit {

  loginForm: FormGroup;

  submitting = false;

  showPassword = false;

  demoAccounts: DemoAccount[] = [];

  @ViewChild('passwordInput') passwordInput?: ElementRef<HTMLInputElement>;

  constructor(
    private fb: FormBuilder,
    private authService: AuthService,
    private currentUserService: CurrentUserService,
    private toastService: ToastService,
    private router: Router,
    private http: HttpClient,
    private cdr: ChangeDetectorRef
  ) {

    this.loginForm = this.fb.group({

      email: [
        '',
        [
          Validators.required,
          Validators.email
        ]
      ],

      password: [
        '',
        [
          Validators.required,
          Validators.minLength(6)
        ]
      ],

      rememberMe: [false]

    });

  }

  ngOnInit(): void {

    // "Remember me" remembers the email address on this device.
    const remembered = localStorage.getItem(REMEMBER_KEY);
    if (remembered) {
      this.loginForm.patchValue({ email: remembered, rememberMe: true });
    }

    this.http.get<DemoAccount[]>('demo-accounts.json').subscribe({
      next: list => {
        this.demoAccounts = Array.isArray(list)
          ? list.filter(a => a && a.label && a.email).slice(0, 4)
          : [];
        // Zoneless app: render the pills once the file has loaded.
        this.cdr.markForCheck();
      },
      error: () => { this.demoAccounts = []; }
    });

  }

  fillDemo(account: DemoAccount): void {

    this.loginForm.patchValue({ email: account.email, password: account.password ?? '' });
    this.loginForm.markAsPristine();

    if (!account.password) {
      setTimeout(() => this.passwordInput?.nativeElement.focus());
    }

  }

  invalid(name: string): boolean {
    const c = this.loginForm.get(name);
    return !!c && c.invalid && c.touched;
  }

  onSubmit() {

    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    this.submitting = true;

    const { email, rememberMe } = this.loginForm.value;

    this.authService.login(this.loginForm.value)
      .subscribe({

        next: (response) => {

          this.submitting = false;

          if (response.success) {

            localStorage.setItem('token', response.token);
            localStorage.setItem('fullName', response.fullName);
            localStorage.setItem('role', response.role);
            localStorage.setItem('userId', response.userID.toString());

            if (rememberMe) localStorage.setItem(REMEMBER_KEY, email);
            else localStorage.removeItem(REMEMBER_KEY);

            this.currentUserService.reset();

            this.toastService.success(response.message || 'Login successful.');

            this.router.navigate(['/dashboard']);

          } else {

            this.toastService.error(response.message || 'Invalid Email or Password.');

          }

        },

        error: (error) => {

          this.submitting = false;

          console.error(error);

          const message = error?.error?.message || 'Invalid Email or Password.';
          this.toastService.error(message);

        }

      });

  }

}
