import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  SUPABASE_CONFIG,
  SupabaseRestService,
  supabaseErrorMessage,
} from './supabase-rest.service';

describe('SupabaseRestService', () => {
  let service: SupabaseRestService;
  let http: HttpTestingController;

  beforeEach(() => {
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
    service = TestBed.inject(SupabaseRestService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('selects rows with the PostgREST URL, filter, and Supabase headers', () => {
    service.select<{ id: string }>('personal', { activo: true }).subscribe();

    const request = http.expectOne(
      (candidate) =>
        candidate.url === 'https://example.supabase.co/rest/v1/personal' &&
        candidate.params.get('select') === '*' &&
        candidate.params.get('activo') === 'eq.true',
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('apikey')).toBe('public-test-key');
    expect(request.request.headers.get('Authorization')).toBe('Bearer public-test-key');
    request.flush([]);
  });

  it('returns inserted rows and requires filters for destructive writes', () => {
    service.insert('mesas', { numero_mesa: '01' }).subscribe();
    const request = http.expectOne('https://example.supabase.co/rest/v1/mesas');
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Prefer')).toBe('return=representation');
    request.flush([{ id: 'mesa-id' }]);

    expect(() => service.update('mesas', {}, { estado: 'ocupada' })).toThrow();
    expect(() => service.delete('mesas', {})).toThrow();
  });

  it('updates and deletes only the filtered records', () => {
    service.update('mesas', { id: 'mesa-id' }, { estado: 'ocupada' }).subscribe();
    const updateRequest = http.expectOne(
      (candidate) =>
        candidate.url === 'https://example.supabase.co/rest/v1/mesas' &&
        candidate.params.get('id') === 'eq.mesa-id',
    );
    expect(updateRequest.request.method).toBe('PATCH');
    updateRequest.flush([{ id: 'mesa-id', estado: 'ocupada' }]);

    service.delete('mesas', { id: 'mesa-id' }).subscribe();
    const deleteRequest = http.expectOne(
      (candidate) =>
        candidate.url === 'https://example.supabase.co/rest/v1/mesas' &&
        candidate.params.get('id') === 'eq.mesa-id',
    );
    expect(deleteRequest.request.method).toBe('DELETE');
    expect(deleteRequest.request.headers.get('Prefer')).toBe('return=minimal');
    deleteRequest.flush(null);
  });

  it('fails clearly when Supabase configuration is missing', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SUPABASE_CONFIG, useValue: { url: '', anonKey: '' } },
      ],
    });
    const unconfigured = TestBed.inject(SupabaseRestService);

    expect(() => unconfigured.select('personal')).toThrowError(/Configura la URL/);
  });

  it('explains how to resolve a missing menu table schema', () => {
    const error = new HttpErrorResponse({
      status: 404,
      statusText: 'Not Found',
      error: { message: "Could not find the table 'public.menu_items' in the schema cache" },
    });

    expect(supabaseErrorMessage(error)).toContain(
      'Ejecuta supabase/migrations/20261202000000_catalog_and_auth.sql',
    );
  });
});
