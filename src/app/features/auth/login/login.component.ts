import { emailAuthError } from '../email-auth-error';
import { AuthProvidersComponent } from '../auth-providers.component';
import { FitAction } from '../../../shared/glisse/controls';
import { Component } from '@angular/core';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule, AbstractControl, ValidationErrors } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { CommonModule } from '@angular/common';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzMessageService } from 'ng-zorro-antd/message';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    FitAction,
    AuthProvidersComponent,
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    NzFormModule,
    NzInputModule,
    NzButtonModule,
    NzIconModule,
  ],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss']
})
export class LoginComponent {
  form: FormGroup;
  loading = false;
  emailErrorMessage = '';
  providerBusy = false;
  passwordVisible = false;
  showEmailForm = false;

  constructor(
    private route: ActivatedRoute,
    private fb: FormBuilder,
    private auth: AuthService,
    private router: Router,
    private message: NzMessageService,
  ) {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.showEmailForm = params.get('method') === 'email';
      if (!this.showEmailForm) this.passwordVisible = false;
    });
    this.form = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required]],
      remember: [false],
    });
  }

  toggleEmail(): void {
    // Keep the desktop disclosure inline. On mobile, system Back dismisses the form.
    if (!window.matchMedia('(max-width: 900px)').matches && !this.route.snapshot.queryParamMap.has('method')) {
      this.showEmailForm = !this.showEmailForm;
      return;
    }
    if (this.showEmailForm && history.state?.fitTrackEmailEntry) {
      history.back();
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { method: this.showEmailForm ? null : 'email' },
      queryParamsHandling: 'merge',
      replaceUrl: this.showEmailForm,
      state: { fitTrackEmailEntry: !this.showEmailForm },
    });
  }

  submit() {
    if (this.providerBusy || this.loading) return;
    this.emailErrorMessage = '';
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      for (const control of Object.values(this.form.controls)) {
        control.markAsDirty();
        control.updateValueAndValidity({ onlySelf: true });
      }
      const field = Object.keys(this.form.controls).find(key => this.form.get(key)?.invalid) ?? 'confirmPassword';
      document.getElementById('login-' + field)?.focus();
      return;
    }
    this.loading = true;
    const { email, password, remember } = this.form.value;
    this.auth.login(email, password, !!remember).subscribe({
      next: () => {
        this.router.navigate(['/dashboard']);
      },
      error: (err) => {
        this.emailErrorMessage = emailAuthError(err);
        this.loading = false;
      }
    });
  }

  togglePasswordVisibility() {
    this.passwordVisible = !this.passwordVisible;
  }

  forgotPassword() {
    const emailControl = this.form.get('email');
    if (!emailControl?.value || emailControl.invalid) {
      this.message.warning('Please enter a valid email address to reset your password.');
      emailControl?.markAsDirty();
      document.getElementById('login-email')?.focus();
      return;
    }

    this.loading = true;
    this.auth.resetPassword(emailControl.value).subscribe({
      next: () => {
        this.message.success('Password reset email sent! Check your inbox.');
        this.loading = false;
      },
      error: (err) => {
        this.message.error('Failed to send reset email. Please try again.');
        console.warn('[auth] reset failed', err);
        this.loading = false;
      }
    });
  }

}
