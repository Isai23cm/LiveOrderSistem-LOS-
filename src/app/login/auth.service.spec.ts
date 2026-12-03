import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SUPABASE_CONFIG } from '../supabase/supabase-rest.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let auth: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.removeItem('bistroos-session');
    sessionStorage.removeItem('bistroos-role');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: SUPABASE_CONFIG,
          useValue: { url: 'https://example.supabase.co', anonKey: 'public-test-key' },
        },
      ],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('authenticates with Supabase Auth and requires an active staff profile', async () => {
    const login = auth.login('admin@example.com', 'correct-password');
    const authRequest = http.expectOne(
      'https://example.supabase.co/auth/v1/token?grant_type=password',
    );
    expect(authRequest.request.headers.get('apikey')).toBe('public-test-key');
    authRequest.flush({
      access_token: 'access-token',
      refresh_token: 'refresh-token',
      expires_in: 3600,
      user: { id: 'auth-user-id', email: 'admin@example.com' },
    });
    await Promise.resolve();

    const profileRequest = http.expectOne(
      (request) =>
        request.url === 'https://example.supabase.co/rest/v1/personal' &&
        request.params.get('auth_user_id') === 'eq.auth-user-id' &&
        request.params.get('activo') === 'eq.true',
    );
    expect(profileRequest.request.headers.get('Authorization')).toBe('Bearer access-token');
    profileRequest.flush([
      { id: 'personal-id', nombre: 'Administradora', rol: 'administrador' },
    ]);
    await login;

    expect(auth.currentUser).toMatchObject({
      id: 'auth-user-id',
      personalId: 'personal-id',
      email: 'admin@example.com',
      name: 'Administradora',
      role: 'administrador',
    });
    expect(localStorage.getItem('bistroos-session')).toContain('refresh-token');
    expect(localStorage.getItem('bistroos-session')).not.toContain('correct-password');
  });

  it('does not keep an Auth token when there is no linked personal record', async () => {
    const login = auth.login('staff@example.com', 'correct-password');
    http.expectOne('https://example.supabase.co/auth/v1/token?grant_type=password').flush({
      access_token: 'temporary-token',
      refresh_token: 'refresh-token',
      expires_in: 3600,
      user: { id: 'auth-user-id', email: 'staff@example.com' },
    });
    await Promise.resolve();
    http.expectOne(
      (request) => request.url === 'https://example.supabase.co/rest/v1/personal',
    ).flush([]);

    await expect(login).rejects.toThrow(/perfil activo vinculado/);
    expect(auth.isAuthenticated).toBe(false);
    expect(localStorage.getItem('bistroos-session')).toBeNull();
  });

  it('stores the client menu role only for the current browser session', () => {
    auth.startClientSession();

    expect(auth.currentRole).toBe('cliente');
    expect(localStorage.getItem('bistroos-session')).toBeNull();
    expect(sessionStorage.getItem('bistroos-role')).toBe('cliente');
  });
});
