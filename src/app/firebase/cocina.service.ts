import { inject, Injectable } from '@angular/core';
import {
  collection,
  doc,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { map, Observable } from 'rxjs';
import { FirebaseService } from './firebase.service';
import { firestoreErrorMessage, observeQuery, requireNonEmptyId } from './firestore.helpers';
import { CocinaOrden, EstadoCocina } from './firestore.models';

const COCINA_COLLECTION = 'cocina_ordenes';

/**
 * Servicio en tiempo real para el tablero de cocina `/cocina_ordenes`.
 */
@Injectable({ providedIn: 'root' })
export class CocinaService {
  private readonly firebase = inject(FirebaseService);

  getOrdenesCocinaEnVivo(incluirDespachadas = false): Observable<CocinaOrden[]> {
    const colRef = collection(this.firebase.firestore, COCINA_COLLECTION);
    const ordenesQuery = query(colRef, orderBy('creadoEn', 'asc'));

    return observeQuery<CocinaOrden>(
      ordenesQuery,
      (snapshot) => {
        const data = snapshot.data() as Omit<CocinaOrden, 'id'>;
        return {
          ...data,
          id: snapshot.id,
        };
      },
      'escuchar las órdenes de cocina en vivo',
    ).pipe(
      map((ordenes) =>
        incluirDespachadas
          ? ordenes
          : ordenes.filter((orden) => orden.estadoCocina !== 'despachado'),
      ),
    );
  }

  async iniciarPreparacion(ordenCocinaId: string): Promise<void> {
    await this.actualizarEstado(ordenCocinaId, 'en_preparacion', 'iniciadoEn', 'iniciar preparación');
  }

  async marcarComoListo(ordenCocinaId: string): Promise<void> {
    await this.actualizarEstado(ordenCocinaId, 'listo', 'listoEn', 'marcar orden como lista');
  }

  async despacharOrden(ordenCocinaId: string): Promise<void> {
    await this.actualizarEstado(ordenCocinaId, 'despachado', 'despachadoEn', 'despachar orden');
  }

  private async actualizarEstado(
    ordenCocinaId: string,
    estadoCocina: EstadoCocina,
    campoFecha: 'iniciadoEn' | 'listoEn' | 'despachadoEn',
    context: string,
  ): Promise<void> {
    const id = requireNonEmptyId(ordenCocinaId, 'orden de cocina');
    try {
      const docRef = doc(this.firebase.firestore, COCINA_COLLECTION, id);
      await updateDoc(docRef, {
        estadoCocina,
        [campoFecha]: serverTimestamp(),
      });
    } catch (error) {
      throw new Error(firestoreErrorMessage(error, context));
    }
  }
}
