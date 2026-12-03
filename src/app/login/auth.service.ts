import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { inject, Injectable, OnDestroy, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SUPABASE_CONFIG, SupabaseRestService } from '../supabase/supabase-rest.service';

export type UserRole = 'mesero' | 'cajero' | 'cocinero' | 'administrador';

export interface AuthUser {
  id: string;
  personalId: string;
  email: string;
  name: string;
  role: UserRole;
}

interface AuthApiResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: { id: string; email?: string };
}

interface PersonalProfile {
  id: string;
  nombre: string;
  rol: UserRole;
}

interface StoredSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: AuthUser;
}

const SESSION_KEY = 'bistroos-session';
const ROLE_KEY = 'bistroos-role';

@Injectable({ providedIn: 'root' })
export class AuthService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly config = inject(SUPABASE_CONFIG);
  private readonly rest = inject(SupabaseRestService);
  private readonly sessionErrorState = signal('');
  readonly sessionError = this.sessionErrorState.asReadonly();
  private user: AuthUser | null = null;
  private storedSession: StoredSession | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnDestroy(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
  }

  get currentUser(): AuthUser | null {
    return this.user;
  }

  get isAuthenticated(): boolean {
    return this.user !== null;
  }

  get currentRole(): UserRole | 'cliente' | null {
    if (this.user) {
      return this.user.role;
    }

    return sessionStorage.getItem(ROLE_KEY) === 'cliente' ? 'cliente' : null;
  }

  async initialize(): Promise<void> {
    const stored = this.readSession();
    if (!stored) {
      return;
    }

    try {
      let session = stored;
      if (session.expiresAt <= Date.now() + 30_000) {
        session = await this.refreshSession(session.refreshToken);
      }

      this.rest.setAccessToken(session.accessToken);
      const current = await firstValueFrom(
        this.http.get<{ id: string; email?: string }>(`${this.baseUrl()}/auth/v1/user`, {
          headers: this.authHeaders(session.accessToken),
        }),
      );
      if (current.id !== session.user.id) {
        throw new Error('La sesión de Supabase no corresponde al usuario guardado.');
      }
      const profile = await this.loadProfile(current.id);
      this.storeSession(session, current, profile);
    } catch (error) {
      this.clearSession();
      this.sessionErrorState.set(
        `No se pudo restaurar la sesión de Supabase: ${this.errorMessage(error)}`,
      );
    }
  }

  startClientSession(): void {
    sessionStorage.setItem(ROLE_KEY, 'cliente');
  }

  async login(email: string, password: string): Promise<void> {
    this.clearSession();
    this.sessionErrorState.set('');
    const response = await firstValueFrom(
      this.http.post<AuthApiResponse>(
        `${this.baseUrl()}/auth/v1/token?grant_type=password`,
        { email: email.trim().toLowerCase(), password },
        { headers: this.authHeaders() },
      ),
    );

    this.rest.setAccessToken(response.access_token);
    try {
      const profile = await this.loadProfile(response.user.id);
      this.storeSession(
        {
          accessToken: response.access_token,
          refreshToken: response.refresh_token,
          expiresAt: Date.now() + response.expires_in * 1000,
          user: {
            id: response.user.id,
            personalId: profile.id,
            email: response.user.email ?? email.trim().toLowerCase(),
            name: profile.nombre,
            role: profile.rol,
          },
        },
        response.user,
        profile,
      );
    } catch (error) {
      this.rest.setAccessToken(null);
      throw error;
    }
  }

  async recoverPassword(email: string): Promise<void> {
    if (!email.trim()) {
      throw new Error('Escribe tu correo para solicitar la recuperación de contraseña.');
    }
    await firstValueFrom(
      this.http.post(
        `${this.baseUrl()}/auth/v1/recover`,
        { email: email.trim().toLowerCase() },
        { headers: this.authHeaders() },
      ),
    );
  }

  async logout(): Promise<void> {
    const token = this.storedSession?.accessToken;
    try {
      if (token) {
        await firstValueFrom(
          this.http.post(`${this.baseUrl()}/auth/v1/logout`, {}, {
            headers: this.authHeaders(token),
          }),
        );
      }
    } finally {
      this.clearSession();
      this.sessionErrorState.set('');
    }
  }

  errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'No se pudo conectar con Supabase. Verifica la conexión y la URL del proyecto.';
      }
      if (error.status === 400 || error.status === 401) {
        const apiMessage =
          typeof error.error === 'object' &&
          error.error !== null &&
          'message' in error.error &&
          typeof error.error.message === 'string'
            ? error.error.message.toLowerCase()
            : '';
        if (apiMessage.includes('credential') || apiMessage.includes('password')) {
          return 'Correo o contraseña incorrectos.';
        }
      }
      const message =
        typeof error.error === 'object' &&
        error.error !== null &&
        'message' in error.error &&
        typeof error.error.message === 'string'
          ? error.error.message
          : error.message;
      return `Supabase respondió con error (${error.status}): ${message}`;
    }
    return error instanceof Error ? error.message : 'Ocurrió un error inesperado.';
  }

  private async refreshSession(refreshToken: string): Promise<StoredSession> {
    const response = await firstValueFrom(
      this.http.post<AuthApiResponse>(
        `${this.baseUrl()}/auth/v1/token?grant_type=refresh_token`,
        { refresh_token: refreshToken },
        { headers: this.authHeaders() },
      ),
    );
    return {
      accessToken: response.access_token,
      refreshToken: response.refresh_token,
      expiresAt: Date.now() + response.expires_in * 1000,
      user: this.storedSession?.user ?? {
        id: response.user.id,
        personalId: '',
        email: response.user.email ?? '',
        name: '',
        role: 'mesero',
      },
    };
  }

  private async loadProfile(authUserId: string): Promise<PersonalProfile> {
    const profiles = await firstValueFrom(
      this.rest.select<PersonalProfile>(
        'personal',
        { auth_user_id: authUserId, activo: true },
        'id,nombre,rol',
      ),
    );
    const profile = profiles[0];
    if (!profile) {
      throw new Error(
        'La cuenta inició sesión, pero no tiene un perfil activo vinculado en la tabla personal.',
      );
    }
    return profile;
  }

  private storeSession(
    session: StoredSession,
    authUser: { id: string; email?: string },
    profile: PersonalProfile,
  ): void {
    const saved: StoredSession = {
      ...session,
      user: {
        id: authUser.id,
        personalId: profile.id,
        email: authUser.email ?? session.user.email,
        name: profile.nombre,
        role: profile.rol,
      },
    };
    this.storedSession = saved;
    this.user = saved.user;
    this.rest.setAccessToken(saved.accessToken);
    localStorage.setItem(SESSION_KEY, JSON.stringify(saved));
    sessionStorage.removeItem(ROLE_KEY);
    this.scheduleRefresh();
  }

  private readSession(): StoredSession | null {
    const value = localStorage.getItem(SESSION_KEY);
    if (!value) {
      return null;
    }

    try {
      const session: unknown = JSON.parse(value);
      if (
        typeof session === 'object' &&
        session !== null &&
        'accessToken' in session &&
        typeof session.accessToken === 'string' &&
        'refreshToken' in session &&
        typeof session.refreshToken === 'string' &&
        'expiresAt' in session &&
        typeof session.expiresAt === 'number' &&
        'user' in session &&
        typeof session.user === 'object' &&
        session.user !== null &&
        'id' in session.user &&
        typeof session.user.id === 'string' &&
        'email' in session.user &&
        typeof session.user.email === 'string' &&
        'name' in session.user &&
        typeof session.user.name === 'string' &&
        'personalId' in session.user &&
        typeof session.user.personalId === 'string' &&
        'role' in session.user &&
        this.isUserRole(session.user.role)
      ) {
        this.storedSession = session as StoredSession;
        return this.storedSession;
      }
    } catch {
      this.clearSession();
      return null;
    }

    this.clearSession();
    return null;
  }

  private clearSession(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    this.user = null;
    this.storedSession = null;
    this.rest.setAccessToken(null);
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(ROLE_KEY);
  }

  private isUserRole(value: unknown): value is UserRole {
    return (
      value === 'mesero' ||
      value === 'cajero' ||
      value === 'cocinero' ||
      value === 'administrador'
    );
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    const session = this.storedSession;
    if (!session) {
      return;
    }
    const delay = Math.max(session.expiresAt - Date.now() - 60_000, 1_000);
    this.refreshTimer = setTimeout(() => {
      void this.refreshAndStore().catch((error: unknown) => {
        this.clearSession();
        this.sessionErrorState.set(
          `La sesión de Supabase expiró: ${this.errorMessage(error)}`,
        );
      });
    }, delay);
  }

  private async refreshAndStore(): Promise<void> {
    const session = this.storedSession;
    if (!session) {
      return;
    }
    const refreshed = await this.refreshSession(session.refreshToken);
    this.storedSession = refreshed;
    this.rest.setAccessToken(refreshed.accessToken);
    localStorage.setItem(SESSION_KEY, JSON.stringify(refreshed));
    this.scheduleRefresh();
  }

  private baseUrl(): string {
    const url = this.config.url.trim().replace(/\/+$/, '');
    if (!url || !this.config.anonKey.trim()) {
      throw new Error('Configura Supabase en src/environments/environment.ts.');
    }
    return url;
  }

  private authHeaders(accessToken = this.config.anonKey.trim()): HttpHeaders {
    return new HttpHeaders({
      apikey: this.config.anonKey.trim(),
      Authorization: `Bearer ${accessToken}`,
    });
  }
}
