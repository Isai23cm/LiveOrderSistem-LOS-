import { computed, Injectable, Signal, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { PersonalService } from '../personal/personal.service';
import { SupabaseRestService } from '../supabase/supabase-rest.service';
import { EstadoMesa, Mesa, Reservacion, ZonaMesa } from './mesas.models';

interface MesaRow {
  id: string;
  numero_mesa: string;
  zona: 'Salón principal' | 'Terraza' | 'Barra';
  capacidad: number;
  estado: EstadoMesa;
  mesero_asignado_id: string | null;
  ocupada_desde: string | null;
}

interface ReservacionRow {
  id: string;
  mesa_id: string;
  nombre_cliente: string;
  telefono: string;
  personas: number;
  fecha_hora: string;
  notas: string | null;
  estado: 'reservada' | 'confirmada' | 'cancelada' | 'completada';
}

@Injectable({ providedIn: 'root' })
export class MesasService {
  private readonly rest = inject(SupabaseRestService);
  private readonly personalService = inject(PersonalService);
  private readonly estadoMesas = signal<Mesa[]>([]);
  private readonly estadoReservaciones = signal<Reservacion[]>([]);
  readonly mesas: Signal<Mesa[]> = this.estadoMesas.asReadonly();
  readonly reservaciones: Signal<Reservacion[]> = this.estadoReservaciones.asReadonly();

  async load(): Promise<void> {
    const [mesas, reservaciones] = await Promise.all([
      firstValueFrom(this.rest.select<MesaRow>('mesas')),
      firstValueFrom(this.rest.select<ReservacionRow>('reservaciones')),
    ]);
    this.estadoMesas.set(mesas.map((row) => this.fromMesaRow(row)));
    this.estadoReservaciones.set(
      reservaciones
        .filter((row) => row.estado === 'reservada' || row.estado === 'confirmada')
        .map((row) => this.fromReservacionRow(row)),
    );
    const reservationsByTable = new Map(
      this.estadoReservaciones().map((reservation) => [reservation.mesaId, reservation]),
    );
    this.estadoMesas.update((mesas) =>
      mesas.map((mesa) => {
        const reservation = reservationsByTable.get(mesa.id);
        return reservation
          ? { ...mesa, horaReservacion: reservation.fechaHora.split('T')[1] }
          : mesa;
      }),
    );
  }

  obtenerReservacion(mesaId: string): Signal<Reservacion | undefined> {
    return computed(() => {
      const reservation = this.estadoReservaciones().find((item) => item.mesaId === mesaId);
      return reservation ? { ...reservation } : undefined;
    });
  }

  async guardarReservacion(reservacion: Reservacion): Promise<void> {
    const mesa = this.buscarMesa(reservacion.mesaId);
    const rows = await firstValueFrom(
      this.rest.rpc<ReservacionRow[]>('reserve_table', {
        p_mesa_id: mesa.id,
        p_nombre_cliente: reservacion.cliente.trim(),
        p_telefono: reservacion.telefono.trim(),
        p_personas: reservacion.personas,
        p_fecha_hora: new Date(reservacion.fechaHora).toISOString(),
        p_notas: reservacion.notas.trim() || null,
      }),
    );
    const saved = rows[0];
    if (!saved) {
      throw new Error('Supabase no devolvió la reservación guardada.');
    }

    const savedReservation = this.fromReservacionRow(saved);
    this.patchMesa(mesa.id, {
      estado: 'reservada',
      ocupadaDesde: undefined,
      minutosOcupada: undefined,
      horaReservacion: savedReservation.fechaHora.split('T')[1],
    });
    this.upsertReservacion(savedReservation);
  }

  async confirmarLlegada(mesaId: string): Promise<void> {
    const mesa = this.buscarMesa(mesaId);
    const reservacion = this.estadoReservaciones().find((item) => item.mesaId === mesaId);
    if (mesa.estado !== 'reservada' || !reservacion) {
      throw new Error(`La mesa "${mesaId}" no tiene una reservación pendiente.`);
    }

    await firstValueFrom(
      this.rest.rpc<void>('confirm_reservation_arrival', {
        p_reservacion_id: reservacion.id,
      }),
    );
    this.patchMesa(mesaId, {
      estado: 'ocupada',
      ocupadaDesde: new Date().toISOString(),
      minutosOcupada: 0,
      horaReservacion: undefined,
    });
    this.eliminarReservacion(mesaId);
  }

  async asignarMesero(mesaId: string, meseroId: string): Promise<void> {
    const mesero = this.personalService
      .meseros()
      .find((item) => item.id === meseroId && item.activo);
    if (!mesero) {
      throw new Error(`No se encontró un mesero activo con identificador "${meseroId}".`);
    }
    await this.updateMesa(mesaId, { mesero_asignado_id: meseroId });
  }

  async cambiarEstadoMesa(mesaId: string): Promise<void> {
    const mesa = this.buscarMesa(mesaId);
    if (mesa.estado !== 'disponible') {
      throw new Error('Solo se puede ocupar una mesa disponible.');
    }
    await this.updateMesa(mesaId, {
      estado: 'ocupada',
      ocupada_desde: new Date().toISOString(),
    });
  }

  async liberarMesa(mesaId: string): Promise<void> {
    await firstValueFrom(
      this.rest.rpc<void>('release_table', {
        p_mesa_id: mesaId,
      }),
    );
    this.patchMesa(mesaId, {
      estado: 'disponible',
      ocupadaDesde: undefined,
      minutosOcupada: undefined,
      meseroId: undefined,
      horaReservacion: undefined,
      pedidoId: undefined,
    });
    this.eliminarReservacion(mesaId);
  }

  pedidoVinculado(mesaId: string, pedidoId: string): void {
    this.patchMesa(mesaId, {
      estado: 'ocupada',
      pedidoId,
      ocupadaDesde: this.buscarMesa(mesaId).ocupadaDesde ?? new Date().toISOString(),
    });
    this.eliminarReservacion(mesaId);
  }

  pedidoPagado(mesaId: string): void {
    this.patchMesa(mesaId, {
      estado: 'disponible',
      pedidoId: undefined,
      meseroId: undefined,
      ocupadaDesde: undefined,
      minutosOcupada: undefined,
      horaReservacion: undefined,
    });
    this.eliminarReservacion(mesaId);
  }

  private async updateMesa(mesaId: string, changes: Partial<MesaRow>): Promise<Mesa> {
    this.buscarMesa(mesaId);
    const rows = await firstValueFrom(
      this.rest.update<MesaRow>('mesas', { id: mesaId }, changes),
    );
    const row = rows[0];
    if (!row) {
      throw new Error(`No se encontró la mesa "${mesaId}" en Supabase.`);
    }
    const updated = this.fromMesaRow(row);
    this.patchMesa(mesaId, updated);
    return updated;
  }

  private buscarMesa(mesaId: string): Mesa {
    const mesa = this.estadoMesas().find((item) => item.id === mesaId);
    if (!mesa) {
      throw new Error(`No se encontró la mesa "${mesaId}".`);
    }
    return mesa;
  }

  private patchMesa(mesaId: string, changes: Partial<Mesa>): void {
    this.estadoMesas.update((mesas) =>
      mesas.map((mesa) => (mesa.id === mesaId ? { ...mesa, ...changes } : mesa)),
    );
  }

  private upsertReservacion(reservacion: Reservacion): void {
    this.estadoReservaciones.update((reservaciones) => [
      ...reservaciones.filter((item) => item.mesaId !== reservacion.mesaId),
      reservacion,
    ]);
  }

  private eliminarReservacion(mesaId: string): void {
    this.estadoReservaciones.update((reservaciones) =>
      reservaciones.filter((item) => item.mesaId !== mesaId),
    );
  }

  private fromReservacionRow(row: ReservacionRow): Reservacion {
    return {
      id: row.id,
      mesaId: row.mesa_id,
      cliente: row.nombre_cliente,
      telefono: row.telefono,
      personas: row.personas,
      fechaHora: this.toLocalDateTime(row.fecha_hora),
      notas: row.notas ?? '',
    };
  }

  private fromMesaRow(row: MesaRow): Mesa {
    const numero = Number.parseInt(row.numero_mesa, 10);
    const posiciones = this.positionsForTable(numero);
    const minutes = row.ocupada_desde
      ? Math.max(0, Math.floor((Date.now() - new Date(row.ocupada_desde).getTime()) / 60_000))
      : undefined;
    const zona: Record<MesaRow['zona'], ZonaMesa> = {
      'Salón principal': 'salon',
      Terraza: 'terraza',
      Barra: 'barra',
    };
    return {
      id: row.id,
      numero,
      zona: zona[row.zona],
      capacidad: row.capacidad,
      estado: row.estado,
      x: posiciones.x,
      y: posiciones.y,
      forma: numero % 2 === 0 ? 'cuadrada' : 'redonda',
      ...(minutes === undefined ? {} : { minutosOcupada: minutes }),
      ...(row.mesero_asignado_id ? { meseroId: row.mesero_asignado_id } : {}),
      ...(row.ocupada_desde ? { ocupadaDesde: row.ocupada_desde } : {}),
    };
  }

  private positionsForTable(numero: number): { x: number; y: number } {
    const salon = [
      [10, 25], [28, 25], [46, 25], [64, 25],
      [10, 49], [28, 49], [46, 49], [64, 49],
      [10, 73], [28, 73], [46, 73], [64, 73],
    ];
    const terraza = [
      [76, 20], [91, 20], [76, 39], [91, 39],
      [76, 58], [91, 58], [76, 76], [91, 76],
    ];
    const barra = [
      [20, 91], [28, 91], [36, 91], [44, 91],
      [52, 91], [60, 91], [68, 91], [76, 91],
    ];
    const position = [...salon, ...terraza, ...barra][numero - 1] ?? [50, 50];
    return { x: position[0], y: position[1] };
  }

  private toLocalDateTime(value: string): string {
    const date = new Date(value);
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
  }
}
