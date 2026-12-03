import { computed, inject, Injectable, Signal, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { PaymentRecord, PaymentsService } from '../payment-history/payments.service';
import { AuthService } from '../login/auth.service';
import { Mesa } from '../mesas/mesas.models';
import { MesasService } from '../mesas/mesas.service';
import { SupabaseRestService } from '../supabase/supabase-rest.service';
import { EstadoPedido, ItemPedido, Pedido } from './orders.models';

interface OrderRow {
  id: string;
  folio: string;
  mesa_id: string | null;
  mesero_id: string | null;
  estado_pedido: 'abierto' | 'en_preparacion' | 'listo_para_cobrar' | 'pagado' | 'cancelado';
  despachado: boolean;
  created_at: string;
}

interface OrderItemRow {
  id: string;
  pedido_id: string;
  nombre_platillo: string;
  cantidad: number;
  precio_unitario: number;
  extras_notas: string | null;
}

@Injectable({ providedIn: 'root' })
export class OrdersStore {
  private readonly rest = inject(SupabaseRestService);
  private readonly mesasService = inject(MesasService);
  private readonly paymentsService = inject(PaymentsService);
  private readonly auth = inject(AuthService);
  private readonly state = signal<Pedido[]>([]);
  private readonly selectedOrderId = signal<string | null>(null);
  readonly pedidos: Signal<Pedido[]> = this.state.asReadonly();
  readonly pedidosActivos = computed(() =>
    this.state().filter((pedido) => pedido.estado !== 'pagado'),
  );
  readonly pedidosEnCocina = computed(() =>
    this.pedidosActivos().filter((pedido) => !pedido.despachado),
  );
  readonly pedidoSeleccionadoParaCobro = computed(() => {
    const active = this.pedidosActivos();
    const selected = this.selectedOrderId();
    return selected
      ? active.find((pedido) => pedido.id === selected) ?? null
      : active[0] ?? null;
  });

  async load(): Promise<void> {
    const [orders, orderItems, tables] = await Promise.all([
      firstValueFrom(this.rest.select<OrderRow>('pedidos')),
      firstValueFrom(this.rest.select<OrderItemRow>('pedido_items')),
      firstValueFrom(this.rest.select<{ id: string; numero_mesa: string }>(
        'mesas',
        {},
        'id,numero_mesa',
      )),
    ]);
    const itemsByOrder = new Map<string, OrderItemRow[]>();
    for (const item of orderItems) {
      const current = itemsByOrder.get(item.pedido_id) ?? [];
      current.push(item);
      itemsByOrder.set(item.pedido_id, current);
    }
    const tableNames = new Map(tables.map((table) => [table.id, `Mesa ${table.numero_mesa}`]));
    this.state.set(
      orders
        .filter((order) => order.estado_pedido !== 'cancelado')
        .map((order) => this.fromRow(order, itemsByOrder.get(order.id) ?? [], tableNames)),
    );
  }

  seleccionarParaCobrar(pedidoId: string): void {
    if (!this.pedidosActivos().some((pedido) => pedido.id === pedidoId)) {
      throw new Error(`No se encontró el pedido activo "${pedidoId}".`);
    }
    this.selectedOrderId.set(pedidoId);
  }

  async agregarItems(mesa: Mesa, nuevosItems: ItemPedido[]): Promise<Pedido> {
    if (!nuevosItems.length) {
      throw new RangeError('Agrega al menos un platillo antes de enviar el pedido.');
    }
    this.validateItems(nuevosItems);

    const existing = this.pedidosActivos().find((pedido) => pedido.mesaId === mesa.id);
    const payload = nuevosItems.map((item) => ({
      nombre_platillo: item.nombre.trim(),
      cantidad: item.cantidad,
      precio_unitario: item.precio,
      extras_notas: JSON.stringify({
        extras: item.extras,
        sin: item.sin,
        nota: item.nota,
      }),
    }));
    const rows = existing
      ? await firstValueFrom(
          this.rest.rpc<OrderRow[]>('add_items_to_order', {
            p_pedido_id: existing.id,
            p_items: payload,
          }),
        )
      : await firstValueFrom(
          this.rest.rpc<OrderRow[]>('create_order_with_items', {
            p_mesa_id: mesa.id,
            p_mesero_id: mesa.meseroId ?? this.auth.currentUser?.personalId ?? null,
            p_items: payload,
          }),
        );
    const orderRow = rows[0];
    if (!orderRow) {
      throw new Error('Supabase no devolvió el pedido creado.');
    }
    const items = await firstValueFrom(
      this.rest.select<OrderItemRow>('pedido_items', { pedido_id: orderRow.id }),
    );
    const pedido = this.fromRow(orderRow, items, new Map([[mesa.id, `Mesa ${mesa.numero}`]]));
    this.state.update((orders) => [
      ...orders.filter((order) => order.id !== pedido.id),
      pedido,
    ]);
    this.mesasService.pedidoVinculado(mesa.id, pedido.id);
    return this.clonePedido(pedido);
  }

  async avanzarEstado(pedidoId: string): Promise<void> {
    const pedido = this.buscarActivo(pedidoId);
    let estado: EstadoPedido = pedido.estado;
    if (pedido.estado === 'pendiente') {
      estado = 'en_preparacion';
    } else if (pedido.estado === 'en_preparacion') {
      estado = 'listo';
    }
    const despachado = pedido.estado === 'listo' ? true : pedido.despachado;
    const estadoDb = estado === 'pendiente'
      ? 'abierto'
      : estado === 'en_preparacion'
        ? 'en_preparacion'
        : 'listo_para_cobrar';
    const rows = await firstValueFrom(
      this.rest.rpc<OrderRow[]>('set_order_state', {
        p_pedido_id: pedidoId,
        p_estado: estadoDb,
        p_despachado: despachado,
      }),
    );
    const row = rows[0];
    if (!row) {
      throw new Error(`Supabase no devolvió el pedido "${pedidoId}" actualizado.`);
    }
    const updated = { ...pedido, estado, despachado, minutosTranscurridos: 0 };
    this.state.update((orders) =>
      orders.map((item) => (item.id === pedidoId ? updated : item)),
    );
  }

  async registrarPago(
    pedidoId: string,
    amount: number,
    method: string,
    cashier: string,
  ): Promise<PaymentRecord> {
    const pedido = this.buscarActivo(pedidoId);
    const subtotal = Math.round(
      pedido.items.reduce((total, item) => total + item.cantidad * item.precio, 0) * 100,
    ) / 100;
    const tax = Math.round(subtotal * 0.16 * 100) / 100;
    const tip = Math.round((amount - subtotal - tax) * 100) / 100;
    if (tip < 0) {
      throw new RangeError('El pago no puede ser menor al subtotal más impuestos.');
    }
    const user = this.auth.currentUser;
    if (!user) {
      throw new Error('Inicia sesión con una cuenta de personal para registrar el pago.');
    }
    const payment = await this.paymentsService.register(
      pedido.id,
      user.personalId,
      cashier,
      pedido.mesaNombre,
      subtotal,
      tax,
      tip,
      amount,
      method,
    );
    this.state.update((orders) =>
      orders.map((item) =>
        item.id === pedidoId ? { ...item, estado: 'pagado', despachado: true } : item,
      ),
    );
    if (pedido.mesaId) {
      this.mesasService.pedidoPagado(pedido.mesaId);
    }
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

  private fromRow(
    row: OrderRow,
    itemRows: OrderItemRow[],
    tableNames: ReadonlyMap<string, string>,
  ): Pedido {
    const estados: Record<OrderRow['estado_pedido'], EstadoPedido | null> = {
      abierto: 'pendiente',
      en_preparacion: 'en_preparacion',
      listo_para_cobrar: 'listo',
      pagado: 'pagado',
      cancelado: null,
    };
    const estado = estados[row.estado_pedido];
    if (!estado) {
      throw new Error(`Estado de pedido no soportado: "${row.estado_pedido}".`);
    }
    const createdAt = row.created_at;
    const folio = row.folio;
    const number = Number(folio.match(/\d+/)?.[0] ?? 0);
    return {
      id: row.id,
      numero: number,
      folio,
      mesaId: row.mesa_id ?? '',
      mesaNombre: row.mesa_id ? tableNames.get(row.mesa_id) ?? 'Mesa' : 'A domicilio',
      estado,
      items: itemRows.map((item) => this.fromItemRow(item)),
      minutosTranscurridos: Math.max(
        0,
        Math.floor((Date.now() - new Date(createdAt).getTime()) / 60_000),
      ),
      despachado: row.despachado,
      creadoEn: createdAt,
    };
  }

  private fromItemRow(row: OrderItemRow): ItemPedido {
    let extras: string[] = [];
    let sin: string[] = [];
    let nota = row.extras_notas ?? '';
    if (row.extras_notas) {
      try {
        const parsed: unknown = JSON.parse(row.extras_notas);
        if (typeof parsed === 'object' && parsed !== null) {
          if ('extras' in parsed && Array.isArray(parsed.extras)) {
            extras = parsed.extras.filter((value): value is string => typeof value === 'string');
          }
          if ('sin' in parsed && Array.isArray(parsed.sin)) {
            sin = parsed.sin.filter((value): value is string => typeof value === 'string');
          }
          if ('nota' in parsed && typeof parsed.nota === 'string') {
            nota = parsed.nota;
          }
        }
      } catch {
        nota = row.extras_notas;
      }
    }
    return {
      id: row.id,
      nombre: row.nombre_platillo,
      cantidad: row.cantidad,
      precio: Number(row.precio_unitario),
      extras,
      sin,
      nota,
    };
  }

  private clonePedido(pedido: Pedido): Pedido {
    return {
      ...pedido,
      items: pedido.items.map((item) => ({
        ...item,
        extras: [...item.extras],
        sin: [...item.sin],
      })),
    };
  }
}
