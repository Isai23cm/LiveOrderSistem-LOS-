import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SUPABASE_CONFIG } from '../supabase/supabase-rest.service';
import { PersonalService } from './personal.service';

describe('PersonalService', () => {
  let service: PersonalService;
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
    service = TestBed.inject(PersonalService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('creates, edits, and deactivates staff through Supabase REST', async () => {
    const add = service.agregar({ nombre: '  Elena Soto  ', avatarUrl: '' });
    const insert = http.expectOne(
      (request) =>
        request.url === 'https://example.supabase.co/rest/v1/personal' &&
        request.method === 'POST',
    );
    expect(insert.request.body).toMatchObject({
      nombre: 'Elena Soto',
      rol: 'mesero',
      activo: true,
    });
    insert.flush([
      {
        id: 'personal-id',
        nombre: 'Elena Soto',
        rol: 'mesero',
        avatar_url: null,
        activo: true,
      },
    ]);
    await add;
    expect(service.meseros()[0].id).toBe('personal-id');

    const edit = service.editar('personal-id', { nombre: 'Elena Díaz', avatarUrl: '' });
    const patch = http.expectOne(
      (request) =>
        request.url === 'https://example.supabase.co/rest/v1/personal' &&
        request.params.get('id') === 'eq.personal-id',
    );
    patch.flush([
      {
        id: 'personal-id',
        nombre: 'Elena Díaz',
        rol: 'mesero',
        avatar_url: null,
        activo: true,
      },
    ]);
    await edit;
    expect(service.meseros()[0].nombre).toBe('Elena Díaz');

    const deactivate = service.desactivar('personal-id');
    const deactivateRequest = http.expectOne(
      (request) =>
        request.url === 'https://example.supabase.co/rest/v1/personal' &&
        request.params.get('id') === 'eq.personal-id',
    );
    deactivateRequest.flush([
      {
        id: 'personal-id',
        nombre: 'Elena Díaz',
        rol: 'mesero',
        avatar_url: null,
        activo: false,
      },
    ]);
    await deactivate;
    expect(service.meseros()[0].activo).toBe(false);

    const activate = service.activar('personal-id');
    const activateRequest = http.expectOne(
      (request) =>
        request.url === 'https://example.supabase.co/rest/v1/personal' &&
        request.params.get('id') === 'eq.personal-id',
    );
    expect(activateRequest.request.body).toEqual({ activo: true });
    activateRequest.flush([
      {
        id: 'personal-id',
        nombre: 'Elena Díaz',
        rol: 'mesero',
        avatar_url: null,
        activo: true,
      },
    ]);
    await activate;
    expect(service.meseros()[0].activo).toBe(true);
  });
});
