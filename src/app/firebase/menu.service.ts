import { inject, Injectable } from '@angular/core';
import {
  collection,
  deleteDoc,
  doc,
  orderBy,
  query,
  QueryConstraint,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Observable } from 'rxjs';
import { FirebaseService } from './firebase.service';
import { firestoreErrorMessage, observeQuery, requireNonEmptyId } from './firestore.helpers';
import { MenuItem, MenuItemInput } from './firestore.models';

const MENU_COLLECTION = 'menu_items';

/**
 * Servicio en tiempo real para el catálogo `/menu_items`.
 * Clientes leen el menú; personal autenticado administra platillos y disponibilidad.
 */
@Injectable({ providedIn: 'root' })
export class MenuService {
  private readonly firebase = inject(FirebaseService);

  getMenuEnVivo(soloDisponibles = false): Observable<MenuItem[]> {
    const colRef = collection(this.firebase.firestore, MENU_COLLECTION);
    const constraints: QueryConstraint[] = soloDisponibles
      ? [where('disponible', '==', true), orderBy('ordenVisual', 'asc')]
      : [orderBy('ordenVisual', 'asc')];

    return observeQuery<MenuItem>(
      query(colRef, ...constraints),
      (snapshot) => {
        const data = snapshot.data() as Omit<MenuItem, 'id'>;
        return {
          ...data,
          id: snapshot.id,
        };
      },
      'escuchar el menú en vivo',
    );
  }

  async crearPlatillo(platillo: MenuItemInput): Promise<string> {
    try {
      const colRef = collection(this.firebase.firestore, MENU_COLLECTION);
      const docRef = doc(colRef);
      await setDoc(docRef, {
        ...platillo,
        id: docRef.id,
        actualizadoEn: serverTimestamp(),
      });
      return docRef.id;
    } catch (error) {
      throw new Error(firestoreErrorMessage(error, 'crear el platillo'));
    }
  }

  async actualizarPlatillo(itemId: string, cambios: Partial<MenuItemInput>): Promise<void> {
    const id = requireNonEmptyId(itemId, 'platillo');
    try {
      const docRef = doc(this.firebase.firestore, MENU_COLLECTION, id);
      await updateDoc(docRef, {
        ...cambios,
        actualizadoEn: serverTimestamp(),
      });
    } catch (error) {
      throw new Error(firestoreErrorMessage(error, 'actualizar el platillo'));
    }
  }

  async cambiarDisponibilidad(itemId: string, disponible: boolean): Promise<void> {
    const id = requireNonEmptyId(itemId, 'platillo');
    try {
      const docRef = doc(this.firebase.firestore, MENU_COLLECTION, id);
      await updateDoc(docRef, {
        disponible,
        actualizadoEn: serverTimestamp(),
      });
    } catch (error) {
      throw new Error(firestoreErrorMessage(error, 'cambiar disponibilidad del platillo'));
    }
  }

  async eliminarPlatillo(itemId: string): Promise<void> {
    const id = requireNonEmptyId(itemId, 'platillo');
    try {
      const docRef = doc(this.firebase.firestore, MENU_COLLECTION, id);
      await deleteDoc(docRef);
    } catch (error) {
      throw new Error(firestoreErrorMessage(error, 'eliminar el platillo'));
    }
  }
}
