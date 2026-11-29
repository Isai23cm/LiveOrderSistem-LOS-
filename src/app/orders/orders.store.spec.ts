import '@angular/compiler';
import { Injector } from '@angular/core';
import { MesasService } from '../mesas/mesas.service';
import { PaymentsService } from '../payment-history/payments.service';
import { PersonalService } from '../personal/personal.service';
import { OrdersStore } from './orders.store';

describe('OrdersStore', () => {
  beforeEach(() => localStorage.removeItem('bistroos-payments'));

  it('shares order and table changes through kitchen dispatch and payment', () => {
    const injector = Injector.create({
      providers: [PersonalService, PaymentsService, MesasService, OrdersStore],
    });
    const store = injector.get(OrdersStore);
    const mesas = injector.get(MesasService);
    const mesa = mesas.mesas().find((item) => item.id === 'mesa-16');

    expect(mesa).toBeTruthy();
    if (!mesa) {
      return;
    }

    const pedido = store.agregarItems(mesa, [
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

    expect(pedido.folio).toBe('#1056');
    expect(store.pedidoParaMesa(mesa.id)).toMatchObject({
      estado: 'pendiente',
      mesaNombre: 'Mesa 16',
      items: [{ cantidad: 2, extras: ['Queso extra'], nota: 'Bien cocida' }],
    });
    expect(mesas.mesas().find((item) => item.id === mesa.id)).toMatchObject({
      estado: 'ocupada',
      minutosOcupada: 0,
      pedidoId: pedido.id,
    });

    store.avanzarEstado(pedido.id);
    store.avanzarEstado(pedido.id);
    expect(store.pedidoParaMesa(mesa.id)?.estado).toBe('listo');
    store.avanzarEstado(pedido.id);
    expect(store.pedidosEnCocina().some((item) => item.id === pedido.id)).toBe(false);
    expect(store.pedidoParaMesa(mesa.id)?.despachado).toBe(true);

    store.registrarPago(pedido.id, 32.48, 'Tarjeta', 'Administrador');
    expect(store.pedidosActivos().some((item) => item.id === pedido.id)).toBe(false);
    expect(mesas.mesas().find((item) => item.id === mesa.id)?.estado).toBe('disponible');
    expect(injector.get(PaymentsService).list()[0]).toMatchObject({
      table: 'Mesa 16',
      amount: 32.48,
      method: 'Tarjeta',
    });
    injector.destroy();
  });
});
