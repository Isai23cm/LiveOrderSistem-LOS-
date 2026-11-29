import { Injectable } from '@angular/core';

export interface AuthUser {
  email: string;
  name: string;
}

const SESSION_KEY = 'bistroos-session';
const ROLE_KEY = 'bistroos-role';
const DEMO_EMAIL = 'admin@bistroos.com';
const DEMO_PASSWORD = 'bistro123';

export type UserRole = 'cliente' | 'administrador';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private user: AuthUser | null = this.readSession();

  get currentUser(): AuthUser | null {
    return this.user;
  }

  get isAuthenticated(): boolean {
    return this.user !== null;
  }

  get currentRole(): UserRole | null {
    if (this.isAuthenticated) {
      return 'administrador';
    }

    return sessionStorage.getItem(ROLE_KEY) === 'cliente' ? 'cliente' : null;
  }

  startClientSession(): void {
    sessionStorage.setItem(ROLE_KEY, 'cliente');
  }

  login(email: string, password: string): boolean {
    if (email.trim().toLowerCase() !== DEMO_EMAIL || password !== DEMO_PASSWORD) {
      return false;
    }

    this.user = { email: DEMO_EMAIL, name: 'Administrador' };
    localStorage.setItem(SESSION_KEY, JSON.stringify(this.user));
    sessionStorage.removeItem(ROLE_KEY);
    return true;
  }

  logout(): void {
    this.user = null;
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(ROLE_KEY);
  }

  private readSession(): AuthUser | null {
    const storedSession = localStorage.getItem(SESSION_KEY);

    if (!storedSession) {
      return null;
    }

    try {
      const session: unknown = JSON.parse(storedSession);

      if (
        typeof session === 'object' &&
        session !== null &&
        'email' in session &&
        typeof session.email === 'string' &&
        session.email.toLowerCase() === DEMO_EMAIL &&
        'name' in session &&
        typeof session.name === 'string' &&
        session.name.trim()
      ) {
        return { email: DEMO_EMAIL, name: session.name };
      }
    } catch {
      localStorage.removeItem(SESSION_KEY);
    }

    localStorage.removeItem(SESSION_KEY);
    return null;
  }
}
