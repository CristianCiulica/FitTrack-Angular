import { emailAuthError } from '../email-auth-error';
import { AuthProvidersComponent } from '../auth-providers.component';
import { FitAction } from '../../../shared/glisse/controls';
import { Component } from '@angular/core';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule, AbstractControl, ValidationErrors } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { LoadingService } from '../../../core/services/loading.service';
import { CommonModule } from '@angular/common';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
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
    NzCheckboxModule,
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
    private fb: FormBuilder,
    private auth: AuthService,
    private router: Router,
    private message: NzMessageService,
    private loadingService: LoadingService,
  ) {
    this.form = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required]],
      remember: [false],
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
        this.loadingService.showAfterNextNavigation(1000);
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
