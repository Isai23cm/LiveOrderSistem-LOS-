import { computed, inject, Injectable, Signal, signal } from '@angular/core';
import { PaymentRecord, PaymentsService } from '../payment-history/payments.service';
import { Mesa } from '../mesas/mesas.models';
import { MesasService } from '../mesas/mesas.service';
import { EstadoPedido, ItemPedido, Pedido } from './orders.models';

@Injectable({ providedIn: 'root' })
export class OrdersStore {
  private readonly mesasService = inject(MesasService);
  private readonly paymentsService = inject(PaymentsService);
  private nextNumber = 1056;
  private nextItemId = 1;
  private readonly state = signal<Pedido[]>(this.createInitialOrders());
  private readonly selectedOrderId = signal<string | null>(null);
  readonly pedidos: Signal<Pedido[]> = this.state.asReadonly();
  readonly pedidosActivos = computed(() => this.state().filter((pedido) => pedido.estado !== 'pagado'));
  readonly pedidosEnCocina = computed(() =>
    this.pedidosActivos().filter((pedido) => !pedido.despachado),
  );
  readonly pedidoSeleccionadoParaCobro = computed(() => {
    const activos = this.pedidosActivos();
    const seleccionado = this.selectedOrderId();
    return seleccionado
      ? activos.find((pedido) => pedido.id === seleccionado) ?? null
      : activos[0] ?? null;
  });
  seleccionarParaCobrar(pedidoId: string): void {
    if (!this.pedidosActivos().some((pedido) => pedido.id === pedidoId)) {
      throw new Error(`No se encontró el pedido activo "${pedidoId}".`);
    }
    this.selectedOrderId.set(pedidoId);
  }

  agregarItems(mesa: Mesa, nuevosItems: ItemPedido[]): Pedido {
    if (!nuevosItems.length) {
      throw new RangeError('Agrega al menos un platillo antes de enviar el pedido.');
    }
    this.validateItems(nuevosItems);

    const existente = this.pedidosActivos().find((pedido) => pedido.mesaId === mesa.id);
    let actualizado: Pedido;

    if (existente) {
      actualizado = {
        ...existente,
        estado: 'pendiente',
        despachado: false,
        minutosTranscurridos: 0,
        items: [...existente.items, ...nuevosItems.map((item) => this.cloneItem(item))],
      };
      this.state.update((pedidos) =>
        pedidos.map((pedido) => (pedido.id === existente.id ? actualizado : pedido)),
      );
    } else {
      const numero = this.nextNumber;
      this.nextNumber += 1;
      actualizado = {
        id: `pedido-${numero}`,
        numero,
        folio: `#${numero}`,
        mesaId: mesa.id,
        mesaNombre: `Mesa ${mesa.numero.toString().padStart(2, '0')}`,
        estado: 'pendiente',
        items: nuevosItems.map((item) => this.cloneItem(item)),
        minutosTranscurridos: 0,
        despachado: false,
        creadoEn: new Date().toISOString(),
      };
      this.state.update((pedidos) => [...pedidos, actualizado]);
    }

    this.mesasService.vincularPedido(mesa.id, actualizado.id);
    return this.clonePedido(actualizado);
  }

  avanzarEstado(pedidoId: string): void {
    const pedido = this.buscarActivo(pedidoId);

    if (pedido.estado === 'listo') {
      this.state.update((pedidos) =>
        pedidos.map((item) =>
          item.id === pedidoId ? { ...item, despachado: true } : item,
        ),
      );
      return;
    }

    const siguienteEstado = pedido.estado === 'pendiente' ? 'en_preparacion' : 'listo';
    this.state.update((pedidos) =>
      pedidos.map((item) =>
        item.id === pedidoId
          ? { ...item, estado: siguienteEstado, minutosTranscurridos: 0 }
          : item,
      ),
    );
  }

  registrarPago(
    pedidoId: string,
    amount: number,
    method: string,
    cashier: string,
  ): PaymentRecord {
    const pedido = this.buscarActivo(pedidoId);
    const payment = this.paymentsService.register(amount, method, cashier, pedido.mesaNombre);

    this.state.update((pedidos) =>
      pedidos.map((item) =>
        item.id === pedidoId ? { ...item, estado: 'pagado', despachado: true } : item,
      ),
    );
    this.mesasService.liberarMesa(pedido.mesaId);
    return payment;
  }

  pedidoParaMesa(mesaId: string): Pedido | undefined {
    const pedido = this.pedidosActivos().find((item) => item.mesaId === mesaId);
    return pedido ? this.clonePedido(pedido) : undefined;
  }

  private buscarActivo(pedidoId: string): Pedido {
    const pedido = this.pedidosActivos().find((item) => item.id === pedidoId);
    if (!pedido) {
      throw new Error(`No se encontró el pedido activo "${pedidoId}".`);
    }
    return pedido;
  }

  private validateItems(items: ItemPedido[]): void {
    for (const item of items) {
      if (
        !item.nombre.trim() ||
        !Number.isInteger(item.cantidad) ||
        item.cantidad < 1 ||
        !Number.isFinite(item.precio) ||
        item.precio < 0
      ) {
        throw new RangeError('El pedido contiene un platillo con datos inválidos.');
      }
    }
  }

  private cloneItem(item: ItemPedido): ItemPedido {
    return {
      ...item,
      id: item.id || `item-${this.nextItemId++}`,
      extras: [...item.extras],
      sin: [...item.sin],
    };
  }

  private clonePedido(pedido: Pedido): Pedido {
    return { ...pedido, items: pedido.items.map((item) => this.cloneItem(item)) };
  }

  private createInitialOrders(): Pedido[] {
    const order = (
      numero: number,
      mesa: number,
      estado: EstadoPedido,
      minutosTranscurridos: number,
      items: Omit<ItemPedido, 'id'>[],
    ): Pedido => ({
      id: `pedido-${numero}`,
      numero,
      folio: `#${numero}`,
      mesaId: `mesa-${String(mesa).padStart(2, '0')}`,
      mesaNombre: `Mesa ${String(mesa).padStart(2, '0')}`,
      estado,
      items: items.map((item) => ({
        ...item,
        id: `item-${this.nextItemId++}`,
      })),
      minutosTranscurridos,
      despachado: false,
      creadoEn: new Date().toISOString(),
    });
    const item = (
      nombre: string,
      cantidad: number,
      precio: number,
      options: Partial<Pick<ItemPedido, 'extras' | 'sin' | 'nota'>> = {},
    ): Omit<ItemPedido, 'id'> => ({
      nombre,
      cantidad,
      precio,
      extras: options.extras ?? [],
      sin: options.sin ?? [],
      nota: options.nota ?? '',
    });

    return [
      order(1048, 6, 'en_preparacion', 12, [
        item('Hamburguesa clásica', 1, 14.5, { extras: ['Queso cheddar'], sin: ['cebolla'], nota: 'Término medio rojo' }),
        item('Papas trufadas', 1, 16),
        item('Té helado artesanal', 1, 4.5),
        item('Pastel de chocolate', 1, 8),
      ]),
      order(1039, 3, 'listo', 8, [
        item('Pizza margarita', 1, 14),
        item('Ensalada de la casa', 1, 8),
        item('Agua mineral', 1, 2.5),
      ]),
      order(1042, 11, 'en_preparacion', 5, [
        item('Pasta al pesto', 1, 13),
        item('Pan de ajo', 1, 5),
        item('Café americano', 2, 3),
      ]),
      order(204, 4, 'pendiente', 12, [
        item('Hamburguesa clásica', 1, 14.5, {
          extras: ['Queso cheddar'],
          sin: ['cebolla'],
          nota: 'Término medio rojo',
        }),
        item('Papas trufadas', 1, 16),
      ]),
      order(205, 13, 'pendiente', 6, [
        item('Hamburguesa doble con queso', 2, 12.99, { extras: ['Pepinillos extra'] }),
        item('Té helado artesanal', 1, 4.5),
      ]),
      order(206, 2, 'pendiente', 3, [
        item('Pizza margarita', 1, 14, { nota: 'Bien cocida' }),
      ]),
      order(207, 8, 'en_preparacion', 9, [
        item('Hamburguesa BBQ con tocino', 1, 13.75, {
          extras: ['Salsa BBQ extra'],
          sin: ['pepinillos'],
          nota: 'Bien cocida',
        }),
      ]),
      order(208, 14, 'en_preparacion', 7, [
        item('Hamburguesa de champiñones y queso suizo', 1, 12.25, {
          extras: ['Queso suizo'],
        }),
        item('Papas trufadas', 1, 7.5, { sin: ['parmesano'] }),
      ]),
      order(209, 1, 'en_preparacion', 5, [
        item('Hamburguesa clásica', 2, 14.5, { nota: 'Término medio' }),
      ]),
      order(210, 12, 'en_preparacion', 14, [
        item('Hamburguesa doble con queso', 1, 12.99, {
          sin: ['cebolla'],
          nota: 'Sin centro rosado',
        }),
      ]),
      order(211, 5, 'listo', 2, [
        item('Hamburguesa clásica', 1, 14.5, { extras: ['Queso cheddar'] }),
        item('Pastel de chocolate', 1, 8),
      ]),
      order(212, 10, 'listo', 4, [
        item('Pizza margarita', 2, 14, { nota: 'Cortar antes de empacar' }),
      ]),
    ];
  }
}
