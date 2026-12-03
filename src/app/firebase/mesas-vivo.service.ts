import { inject, Injectable } from '@angular/core';
import {
  collection,
  doc,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { Observable } from 'rxjs';
import { FirebaseService } from './firebase.service';
import { firestoreErrorMessage, observeQuery, requireNonEmptyId } from './firestore.helpers';
import {
  EstadoMesaVisual,
  FirestoreFecha,
  MesaEstadoVivo,
  PedidoActivoResumen,
  ReservacionResumen,
} from './firestore.models';

const MESAS_VIVO_COLLECTION = 'mesas_estado_vivo';

export interface ActualizarEstadoMesaOpciones {
  ocupadaDesde?: FirestoreFecha;
  meseroNombre?: string | null;
  reservacionResumen?: ReservacionResumen | null;
  pedidoActivoResumen?: PedidoActivoResumen | null;
}

/**
 * Servicio en tiempo real para la sincronización visual de `/mesas_estado_vivo`.
 */
@Injectable({ providedIn: 'root' })
export class MesasVivoService {
  private readonly firebase = inject(FirebaseService);

  getMesasEnVivo(): Observable<MesaEstadoVivo[]> {
    const colRef = collection(this.firebase.firestore, MESAS_VIVO_COLLECTION);
    const mesasQuery = query(colRef, orderBy('numeroMesa', 'asc'));

    return observeQuery<MesaEstadoVivo>(
      mesasQuery,
      (snapshot) => {
        const data = snapshot.data() as Omit<MesaEstadoVivo, 'id'>;
        return {
          ...data,
          id: snapshot.id,
        };
      },
      'escuchar las mesas en vivo',
    );
  }

  async actualizarEstadoMesa(
    mesaId: string,
    estadoVisual: EstadoMesaVisual,
    opciones: ActualizarEstadoMesaOpciones = {},
  ): Promise<void> {
    const id = requireNonEmptyId(mesaId, 'mesa');
    const payload: Record<string, unknown> = {
      estadoVisual,
      actualizadoEn: serverTimestamp(),
    };

    if (estadoVisual === 'disponible') {
      payload['ocupadaDesde'] = null;
      payload['meseroNombre'] = opciones.meseroNombre ?? null;
      payload['reservacionResumen'] = null;
      payload['pedidoActivoResumen'] = null;
    } else if (estadoVisual === 'ocupada') {
      payload['ocupadaDesde'] = opciones.ocupadaDesde ?? serverTimestamp();
      if (opciones.meseroNombre !== undefined) {
        payload['meseroNombre'] = opciones.meseroNombre;
      }
      if (opciones.reservacionResumen !== undefined) {
        payload['reservacionResumen'] = opciones.reservacionResumen;
      }
      if (opciones.pedidoActivoResumen !== undefined) {
        payload['pedidoActivoResumen'] = opciones.pedidoActivoResumen;
      }
    } else {
      payload['ocupadaDesde'] = null;
      payload['reservacionResumen'] = opciones.reservacionResumen ?? null;
      if (opciones.meseroNombre !== undefined) {
        payload['meseroNombre'] = opciones.meseroNombre;
      }
    }

    try {
      const docRef = doc(this.firebase.firestore, MESAS_VIVO_COLLECTION, id);
      await updateDoc(docRef, payload);
    } catch (error) {
      throw new Error(firestoreErrorMessage(error, 'actualizar el estado de la mesa'));
    }
  }

  async asignarMeseroVisible(mesaId: string, meseroNombre: string | null): Promise<void> {
    const id = requireNonEmptyId(mesaId, 'mesa');
    try {
      const docRef = doc(this.firebase.firestore, MESAS_VIVO_COLLECTION, id);
      await updateDoc(docRef, {
        meseroNombre: meseroNombre?.trim() || null,
        actualizadoEn: serverTimestamp(),
      });
    } catch (error) {
      throw new Error(firestoreErrorMessage(error, 'asignar mesero visible a la mesa'));
    }
  }

  async actualizarPedidoActivoResumen(
    mesaId: string,
    pedidoActivoResumen: PedidoActivoResumen | null,
  ): Promise<void> {
    const id = requireNonEmptyId(mesaId, 'mesa');
    try {
      const docRef = doc(this.firebase.firestore, MESAS_VIVO_COLLECTION, id);
      await updateDoc(docRef, {
        pedidoActivoResumen,
        actualizadoEn: serverTimestamp(),
      });
    } catch (error) {
      throw new Error(firestoreErrorMessage(error, 'actualizar resumen del pedido activo'));
    }
  }
}
