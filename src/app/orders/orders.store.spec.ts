import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SUPABASE_CONFIG } from '../supabase/supabase-rest.service';
import { MesasService } from '../mesas/mesas.service';
import { OrdersStore } from './orders.store';

describe('OrdersStore', () => {
  let store: OrdersStore;
  let mesas: MesasService;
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
    store = TestBed.inject(OrdersStore);
    mesas = TestBed.inject(MesasService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('creates an order with items through one transactional REST function', async () => {
    const loadingTables = mesas.load();
    http.expectOne((request) => request.url.endsWith('/rest/v1/mesas')).flush([
      {
        id: 'table-id',
        numero_mesa: '16',
        zona: 'Salón principal',
        capacidad: 4,
        estado: 'disponible',
        mesero_asignado_id: null,
        ocupada_desde: null,
      },
    ]);
    http.expectOne((request) => request.url.endsWith('/rest/v1/reservaciones')).flush([]);
    await loadingTables;

    const mesa = mesas.mesas()[0];
    const creating = store.agregarItems(mesa, [
      {
        id: '',
        nombre: 'Pizza margarita',
        cantidad: 2,
        precio: 14,
        extras: ['Queso extra'],
        sin: [],
        nota: 'Bien cocida',
      },
    ]);
    const createRequest = http.expectOne(
      'https://example.supabase.co/rest/v1/rpc/create_order_with_items',
    );
    expect(createRequest.request.body.p_mesa_id).toBe('table-id');
    expect(createRequest.request.body.p_items[0].extras_notas).toContain('Queso extra');
    createRequest.flush([
      {
        id: 'order-id',
        folio: '#ORD-1001-ABC',
        mesa_id: 'table-id',
        mesero_id: null,
        estado_pedido: 'abierto',
        despachado: false,
        created_at: '2026-12-03T02:00:00.000Z',
      },
    ]);
    await Promise.resolve();
    http.expectOne(
      (request) =>
        request.url.endsWith('/rest/v1/pedido_items') &&
        request.params.get('pedido_id') === 'eq.order-id',
    ).flush([
      {
        id: 'order-item-id',
        pedido_id: 'order-id',
        nombre_platillo: 'Pizza margarita',
        cantidad: 2,
        precio_unitario: 14,
        extras_notas: JSON.stringify({
          extras: ['Queso extra'],
          sin: [],
          nota: 'Bien cocida',
        }),
      },
    ]);

    const pedido = await creating;
    expect(pedido).toMatchObject({
      id: 'order-id',
      estado: 'pendiente',
      mesaNombre: 'Mesa 16',
      items: [{ cantidad: 2, extras: ['Queso extra'], nota: 'Bien cocida' }],
    });
    expect(store.pedidoParaMesa('table-id')?.id).toBe('order-id');
    expect(mesas.mesas()[0]).toMatchObject({ estado: 'ocupada', pedidoId: 'order-id' });
  });
});
