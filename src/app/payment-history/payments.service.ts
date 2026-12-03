import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SupabaseRestService } from '../supabase/supabase-rest.service';

export type PaymentStatus = 'completed' | 'refunded';

export interface PaymentRecord {
  id: string;
  date: string;
  cashier: string;
  table: string;
  amount: number;
  method: string;
  status: PaymentStatus;
}

interface PaymentRow {
  id: string;
  folio_transaccion: string;
  pedido_id: string;
  mesa_id: string | null;
  cajero_id: string | null;
  servicio_etiqueta: string | null;
  importe: number;
  metodo_pago: 'efectivo' | 'tarjeta' | 'pago_movil' | 'billetera_digital';
  estado: 'completado' | 'reembolsado' | 'pendiente';
  fecha_hora: string;
}

interface LabelRow {
  id: string;
  nombre: string;
}

interface TableLabelRow {
  id: string;
  numero_mesa: string;
}

interface RegisterPaymentResult extends PaymentRow {
  cajero_nombre?: string;
  mesa_numero?: string;
}

@Injectable({ providedIn: 'root' })
export class PaymentsService {
  private readonly rest = inject(SupabaseRestService);
  private readonly paymentState = signal<PaymentRecord[]>([]);

  async load(): Promise<void> {
    const [payments, staff, tables] = await Promise.all([
      firstValueFrom(this.rest.select<PaymentRow>('pagos')),
      firstValueFrom(this.rest.select<LabelRow>('personal', {}, 'id,nombre')),
      firstValueFrom(this.rest.select<TableLabelRow>('mesas', {}, 'id,numero_mesa')),
    ]);
    const staffById = new Map(staff.map((person) => [person.id, person.nombre]));
    const tableById = new Map(tables.map((table) => [table.id, table.numero_mesa]));
    this.paymentState.set(
      payments
        .filter((payment) => payment.estado !== 'pendiente')
        .map((payment) => this.fromRow(payment, staffById, tableById)),
    );
  }

  list(): PaymentRecord[] {
    return [...this.paymentState()].sort(
      (first, second) => new Date(second.date).getTime() - new Date(first.date).getTime(),
    );
  }

  async register(
    pedidoId: string,
    cashierId: string,
    cashierName: string,
    tableName: string,
    subtotal: number,
    tax: number,
    tip: number,
    amount: number,
    method: string,
  ): Promise<PaymentRecord> {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new RangeError('El importe del pago debe ser mayor que cero.');
    }
    const dbMethod: Record<string, PaymentRow['metodo_pago']> = {
      Efectivo: 'efectivo',
      Tarjeta: 'tarjeta',
      'Pago móvil': 'pago_movil',
      'Billetera digital': 'billetera_digital',
    };
    const mappedMethod = dbMethod[method];
    if (!mappedMethod) {
      throw new RangeError(`Método de pago no soportado: "${method}".`);
    }

    const result = await firstValueFrom(
      this.rest.rpc<RegisterPaymentResult[]>('register_order_payment', {
        p_pedido_id: pedidoId,
        p_cajero_id: cashierId,
        p_subtotal: subtotal,
        p_impuesto: tax,
        p_propina: tip,
        p_importe: amount,
        p_metodo_pago: mappedMethod,
      }),
    );
    const row = result[0];
    if (!row) {
      throw new Error('Supabase no devolvió el pago registrado.');
    }

    const payment = this.fromRow(
      { ...row, servicio_etiqueta: tableName },
      new Map(row.cajero_id ? [[row.cajero_id, cashierName]] : []),
      new Map(
        row.mesa_id
          ? [[row.mesa_id, tableName.replace(/^Mesa\s+/i, '')]]
          : [],
      ),
    );
    this.paymentState.update((payments) => [payment, ...payments]);
    return payment;
  }

  private fromRow(
    row: PaymentRow,
    staffById: ReadonlyMap<string, string>,
    tableById: ReadonlyMap<string, string>,
  ): PaymentRecord {
    const methods: Record<PaymentRow['metodo_pago'], string> = {
      efectivo: 'Efectivo',
      tarjeta: 'Tarjeta',
      pago_movil: 'Pago móvil',
      billetera_digital: 'Billetera digital',
    };
    const tableNumber = row.mesa_id ? tableById.get(row.mesa_id) : undefined;
    return {
      id: row.folio_transaccion.replace(/^#/, ''),
      date: row.fecha_hora,
      cashier: row.cajero_id ? staffById.get(row.cajero_id) ?? 'Personal' : 'Sin asignar',
      table: row.servicio_etiqueta ?? (tableNumber ? `Mesa ${tableNumber}` : 'A domicilio'),
      amount: Number(row.importe),
      method: methods[row.metodo_pago],
      status: row.estado === 'reembolsado' ? 'refunded' : 'completed',
    };
  }
}
