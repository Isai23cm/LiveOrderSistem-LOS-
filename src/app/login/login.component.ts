import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css'],
})
export class LoginComponent {
  email = '';
  password = '';
  passwordVisible = false;
  errorMessage = '';
  submitting = false;
  recoveryMessage = '';

  constructor(
    private readonly auth: AuthService,
    private readonly router: Router,
    pageTitle: Title,
  ) {
    pageTitle.setTitle('Iniciar sesión | BistroOS');
  }

  async submit(): Promise<void> {
    this.errorMessage = '';
    this.submitting = true;

    try {
      await this.auth.login(this.email, this.password);
      await this.router.navigateByUrl('/mesas');
    } catch (error) {
      this.errorMessage = this.auth.errorMessage(error);
    } finally {
      this.submitting = false;
    }
  }

  async recoverPassword(): Promise<void> {
    this.errorMessage = '';
    this.recoveryMessage = '';
    try {
      await this.auth.recoverPassword(this.email);
      this.recoveryMessage = 'Si el correo está registrado, recibirás instrucciones para restablecer la contraseña.';
    } catch (error) {
      this.errorMessage = this.auth.errorMessage(error);
    }
  }
}