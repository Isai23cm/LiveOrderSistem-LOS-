import { EnvironmentInjector, inject, Injectable } from '@angular/core';
import {
  CocinaItem,
  EstadoCocina,
  EstadoMesaVisual,
  PedidoActivoResumen,
  ReservacionResumen,
  ZonaMesaVivo,
} from '../firebase/firestore.models';
import { Pedido } from '../orders/orders.models';
import { Mesa, Reservacion, ZonaMesa } from './mesas.models';

export interface MesaSyncOpciones {
  meseroNombre?: string | null;
  reservacion?: Reservacion;
  pedido?: Pedido;
}

/**
 * Sincroniza de forma diferida (lazy) el estado en vivo de mesas y comandas
 * hacia Cloud Firestore (`mesas_estado_vivo` y `cocina_ordenes`) sin inflar
 * el bundle inicial ni bloquear el flujo SQL principal en Supabase.
 */
@Injectable({ providedIn: 'root' })
export class MesasFirebaseSyncService {
  private readonly injector = inject(EnvironmentInjector);

  async syncPedidoEnFirestore(
    mesa: Mesa,
    pedido: Pedido,
    meseroNombre: string | null,
  ): Promise<boolean> {
    try {
      const [{ FirebaseService }, firestoreMod] = await Promise.all([
        import('../firebase/firebase.service'),
        import('firebase/firestore'),
      ]);
      const db = this.injector.get(FirebaseService).firestore;
      const mesaEtiqueta = `Mesa ${mesa.numero.toString().padStart(2, '0')}`;
      const cocinaItems: CocinaItem[] = pedido.items.map((item) => {
        const notaPartes = [
          item.sin.length ? `Sin: ${item.sin.join(', ')}` : '',
          item.nota.trim(),
        ].filter(Boolean);
        return {
          menuItemId: item.id || item.nombre.toLowerCase().replace(/\s+/g, '-'),
          nombre: item.nombre,
          cantidad: item.cantidad,
          extras: item.extras,
          nota: notaPartes.join(' · '),
        };
      });

      const estadoCocina: EstadoCocina =
        pedido.despachado || pedido.estado === 'pagado' ? 'despachado' : pedido.estado;

      await firestoreMod.setDoc(
        firestoreMod.doc(db, 'cocina_ordenes', pedido.id),
        {
          folio: pedido.folio,
          pedidoSqlId: pedido.id,
          mesaNumero: mesa.numero,
          mesaEtiqueta,
          estadoCocina,
          creadoEn: firestoreMod.serverTimestamp(),
          iniciadoEn: null,
          listoEn: null,
          despachadoEn: null,
          atrasado: pedido.minutosTranscurridos >= 10,
          items: cocinaItems,
        },
        { merge: true },
      );

      await this.syncMesaEstado(mesa, { meseroNombre, pedido });
      return true;
    } catch {
      return false;
    }
  }

  async syncMesaEstado(mesa: Mesa, opciones: MesaSyncOpciones = {}): Promise<boolean> {
    try {
      const [{ FirebaseService }, firestoreMod] = await Promise.all([
        import('../firebase/firebase.service'),
        import('firebase/firestore'),
      ]);
      const db = this.injector.get(FirebaseService).firestore;
      const docId = `mesa-${mesa.numero.toString().padStart(2, '0')}`;
      const estadoVisual: EstadoMesaVisual = mesa.estado;

      const reservacionResumen: ReservacionResumen | null = opciones.reservacion
        ? {
            reservacionId: opciones.reservacion.id,
            cliente: opciones.reservacion.cliente,
            personas: opciones.reservacion.personas,
            hora: opciones.reservacion.fechaHora,
            ...(opciones.reservacion.notas ? { notas: opciones.reservacion.notas } : {}),
          }
        : null;

      const pedidoActivoResumen: PedidoActivoResumen | null = opciones.pedido
        ? {
            pedidoSqlId: opciones.pedido.id,
            folio: opciones.pedido.folio,
            total: this.roundCurrency(
              opciones.pedido.items.reduce(
                (sum, item) => sum + item.cantidad * item.precio,
                0,
              ),
            ),
            estado: opciones.pedido.estado,
            cantidadItems: opciones.pedido.items.reduce((sum, item) => sum + item.cantidad, 0),
          }
        : null;

      await firestoreMod.setDoc(
        firestoreMod.doc(db, 'mesas_estado_vivo', docId),
        {
          mesaSqlId: mesa.id,
          numeroMesa: mesa.numero,
          zona: this.mapZona(mesa.zona),
          capacidad: mesa.capacidad,
          estadoVisual,
          ocupadaDesde:
            estadoVisual === 'ocupada'
              ? mesa.ocupadaDesde ?? firestoreMod.serverTimestamp()
              : null,
          meseroNombre: opciones.meseroNombre ?? null,
          reservacionResumen,
          pedidoActivoResumen,
          actualizadoEn: firestoreMod.serverTimestamp(),
        },
        { merge: true },
      );
      return true;
    } catch {
      return false;
    }
  }

  private mapZona(zona: ZonaMesa): ZonaMesaVivo {
    const zonas: Record<ZonaMesa, ZonaMesaVivo> = {
      salon: 'Salón principal',
      terraza: 'Terraza',
      barra: 'Barra',
    };
    return zonas[zona];
  }

  private roundCurrency(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }
}
