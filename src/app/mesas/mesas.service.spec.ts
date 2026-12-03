import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SUPABASE_CONFIG } from '../supabase/supabase-rest.service';
import { MesasService } from './mesas.service';

describe('MesasService', () => {
  let service: MesasService;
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
    service = TestBed.inject(MesasService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads tables and reservations from the SQL schema', async () => {
    const loading = service.load();
    http.expectOne((request) => request.url.endsWith('/rest/v1/mesas')).flush([
      {
        id: 'table-id',
        numero_mesa: '01',
        zona: 'Salón principal',
        capacidad: 4,
        estado: 'reservada',
        mesero_asignado_id: null,
        ocupada_desde: null,
      },
    ]);
    http.expectOne((request) => request.url.endsWith('/rest/v1/reservaciones')).flush([
      {
        id: 'reservation-id',
        mesa_id: 'table-id',
        nombre_cliente: 'Mariana López',
        telefono: '55 1234 5678',
        personas: 2,
        fecha_hora: '2026-12-03T02:30:00.000Z',
        notas: null,
        estado: 'reservada',
      },
    ]);
    await loading;

    expect(service.mesas()).toMatchObject([
      { id: 'table-id', numero: 1, estado: 'reservada', zona: 'salon' },
    ]);
    expect(service.obtenerReservacion('table-id')()?.cliente).toBe('Mariana López');
  });

  it('uses database functions to reserve a table and confirm arrival', async () => {
    const loading = service.load();
    http.expectOne((request) => request.url.endsWith('/rest/v1/mesas')).flush([
      {
        id: 'table-id',
        numero_mesa: '01',
        zona: 'Salón principal',
        capacidad: 4,
        estado: 'disponible',
        mesero_asignado_id: null,
        ocupada_desde: null,
      },
    ]);
    http.expectOne((request) => request.url.endsWith('/rest/v1/reservaciones')).flush([]);
    await loading;

    const saving = service.guardarReservacion({
      id: '',
      mesaId: 'table-id',
      cliente: 'Mariana López',
      telefono: '55 1234 5678',
      personas: 2,
      fechaHora: '2026-12-03T19:00',
      notas: '',
    });
    const reserve = http.expectOne('https://example.supabase.co/rest/v1/rpc/reserve_table');
    expect(reserve.request.body.p_mesa_id).toBe('table-id');
    reserve.flush([
      {
        id: 'reservation-id',
        mesa_id: 'table-id',
        nombre_cliente: 'Mariana López',
        telefono: '55 1234 5678',
        personas: 2,
        fecha_hora: '2026-12-04T02:00:00.000Z',
        notas: null,
        estado: 'reservada',
      },
    ]);
    await saving;
    expect(service.mesas()[0].estado).toBe('reservada');

    const confirming = service.confirmarLlegada('table-id');
    const confirm = http.expectOne(
      'https://example.supabase.co/rest/v1/rpc/confirm_reservation_arrival',
    );
    expect(confirm.request.body.p_reservacion_id).toBe('reservation-id');
    confirm.flush(null);
    await confirming;
    expect(service.mesas()[0].estado).toBe('ocupada');
    expect(service.obtenerReservacion('table-id')()).toBeUndefined();
  });
});
