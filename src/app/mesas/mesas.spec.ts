import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MenuCatalogService, MenuItem } from '../menu/menu-catalog.service';
import { Pedido } from '../orders/orders.models';
import { OrdersStore } from '../orders/orders.store';
import { PersonalService } from '../personal/personal.service';
import { MesasFirebaseSyncService } from './mesas-firebase-sync.service';
import { Mesa } from './mesas.models';
import { MesasService } from './mesas.service';
import { Mesas } from './mesas';

describe('Mesas component order flow', () => {
  let fixture: ComponentFixture<Mesas>;
  let ordersStoreSpy: {
    load: ReturnType<typeof vi.fn>;
    pedidoParaMesa: ReturnType<typeof vi.fn>;
    agregarItems: ReturnType<typeof vi.fn>;
    seleccionarParaCobrar: ReturnType<typeof vi.fn>;
  };
  let mesasServiceSpy: {
    mesas: ReturnType<typeof signal<Mesa[]>>;
    reservaciones: ReturnType<typeof signal<[]>>;
    load: ReturnType<typeof vi.fn>;
    obtenerReservacion: ReturnType<typeof vi.fn>;
    asignarMesero: ReturnType<typeof vi.fn>;
    guardarReservacion: ReturnType<typeof vi.fn>;
    confirmarLlegada: ReturnType<typeof vi.fn>;
    cambiarEstadoMesa: ReturnType<typeof vi.fn>;
    liberarMesa: ReturnType<typeof vi.fn>;
  };
  let firestoreSyncSpy: {
    syncPedidoEnFirestore: ReturnType<typeof vi.fn>;
    syncMesaEstado: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    const mesasSignal = signal<Mesa[]>([
      {
        id: 'mesa-1',
        numero: 1,
        zona: 'salon',
        capacidad: 4,
        estado: 'disponible',
        x: 10,
        y: 25,
        forma: 'redonda',
      },
    ]);
    const activePedidoSignal = signal<Pedido | undefined>(undefined);
    const catalogSignal = signal<MenuItem[]>([
      {
        id: 'dish-1',
        name: 'Hamburguesa Doble',
        description: 'Carne doble con queso cheddar.',
        price: 145,
        category: 'Hamburguesas',
        image: '',
        available: true,
      },
      {
        id: 'dish-2',
        name: 'Limonada Mineral',
        description: 'Limón fresco y hierbabuena.',
        price: 55,
        category: 'Bebidas',
        image: '',
        available: true,
      },
    ]);

    mesasServiceSpy = {
      mesas: mesasSignal,
      reservaciones: signal([]),
      load: vi.fn().mockResolvedValue(undefined),
      obtenerReservacion: vi.fn().mockReturnValue(signal(undefined)),
      asignarMesero: vi.fn().mockResolvedValue(undefined),
      guardarReservacion: vi.fn().mockResolvedValue(undefined),
      confirmarLlegada: vi.fn().mockResolvedValue(undefined),
      cambiarEstadoMesa: vi.fn().mockResolvedValue(undefined),
      liberarMesa: vi.fn().mockResolvedValue(undefined),
    };

    ordersStoreSpy = {
      load: vi.fn().mockResolvedValue(undefined),
      pedidoParaMesa: vi.fn().mockImplementation(() => activePedidoSignal()),
      agregarItems: vi.fn().mockImplementation(async (_mesa, items) => {
        const created: Pedido = {
          id: 'pedido-sql-1',
          numero: 101,
          folio: '#ORD-101',
          mesaId: 'mesa-1',
          mesaNombre: 'Mesa 01',
          estado: 'pendiente',
          items,
          minutosTranscurridos: 0,
          despachado: false,
          creadoEn: new Date().toISOString(),
        };
        activePedidoSignal.set(created);
        return created;
      }),
      seleccionarParaCobrar: vi.fn(),
    };

    firestoreSyncSpy = {
      syncPedidoEnFirestore: vi.fn().mockResolvedValue(true),
      syncMesaEstado: vi.fn().mockResolvedValue(true),
    };

    await TestBed.configureTestingModule({
      imports: [Mesas],
      providers: [
        provideRouter([]),
        { provide: MesasService, useValue: mesasServiceSpy },
        { provide: OrdersStore, useValue: ordersStoreSpy },
        { provide: MesasFirebaseSyncService, useValue: firestoreSyncSpy },
        {
          provide: MenuCatalogService,
          useValue: {
            items: catalogSignal.asReadonly(),
            load: vi.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: PersonalService,
          useValue: {
            meseros: signal([{ id: 'waiter-1', nombre: 'Carlos Ruiz', activo: true }]),
            load: vi.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Mesas);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('opens the table order modal, assigns waiter, and submits order to Supabase and Firestore', async () => {
    const host = fixture.nativeElement as HTMLElement;

    // Select table 01 on the map
    host.querySelector<HTMLButtonElement>('.table-pin')?.click();
    fixture.detectChanges();

    // Open "Tomar pedido" modal
    host.querySelector<HTMLButtonElement>('.no-order .primary-button')?.click();
    fixture.detectChanges();
    expect(host.querySelector('.order-modal')).toBeTruthy();

    // Select waiter inside modal
    const waiterSelect = host.querySelector<HTMLSelectElement>('select[aria-label="Mesero del pedido"]');
    expect(waiterSelect).toBeTruthy();
    if (waiterSelect) {
      waiterSelect.value = 'waiter-1';
      waiterSelect.dispatchEvent(new Event('change'));
    }

    // Click "+ Agregar" on "Hamburguesa Doble"
    host.querySelector<HTMLButtonElement>('button[aria-label="Sumar Hamburguesa Doble"]')?.click();
    fixture.detectChanges();

    // Toggle quick modifier chip "+ Queso extra"
    const quesoChip = Array.from(host.querySelectorAll<HTMLButtonElement>('.quick-chip')).find(
      (chip) => chip.textContent?.includes('Queso extra'),
    );
    quesoChip?.click();
    fixture.detectChanges();

    expect(host.querySelector('.order-summary-line strong')?.textContent).toContain(
      '1× Hamburguesa Doble',
    );
    expect(host.querySelector('.order-summary-line small')?.textContent).toContain('Queso extra');

    // Submit order
    const submitBtn = Array.from(
      host.querySelectorAll<HTMLButtonElement>('.order-modal-action-buttons button'),
    ).find((btn) => btn.textContent?.includes('Enviar a cocina'));
    submitBtn?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(mesasServiceSpy.asignarMesero).toHaveBeenCalledWith('mesa-1', 'waiter-1');
    expect(ordersStoreSpy.agregarItems).toHaveBeenCalledTimes(1);
    expect(firestoreSyncSpy.syncPedidoEnFirestore).toHaveBeenCalledTimes(1);
    expect(host.querySelector('.order-modal')).toBeFalsy();
    expect(host.querySelector('.order-items-breakdown')?.textContent).toContain('Hamburguesa Doble');
  });
});
