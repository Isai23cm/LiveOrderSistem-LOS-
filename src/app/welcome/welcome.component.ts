import { Component, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { AuthService } from '../login/auth.service';

@Component({
  selector: 'app-welcome',
  standalone: true,
  templateUrl: './welcome.component.html',
  styleUrl: './welcome.component.css',
})
export class WelcomeComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  constructor() {
    inject(Title).setTitle('Bienvenido | BistroOS');
  }

  entrarComoCliente(): void {
    this.auth.startClientSession();
    void this.router.navigateByUrl('/menu');
  }

  entrarComoPersonal(): void {
    void this.router.navigateByUrl('/login');
  }
}
