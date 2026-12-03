import {
  DocumentData,
  onSnapshot,
  Query,
  QueryDocumentSnapshot,
} from 'firebase/firestore';
import { Observable } from 'rxjs';
import { firestoreErrorMessage } from './firestore-errors';

export { firestoreErrorMessage };

export function requireNonEmptyId(id: string, entity: string): string {
  const trimmed = id.trim();
  if (!trimmed) {
    throw new Error(`El identificador de ${entity} es obligatorio.`);
  }
  return trimmed;
}

export function observeQuery<T>(
  firestoreQuery: Query<DocumentData>,
  mapDoc: (snapshot: QueryDocumentSnapshot<DocumentData>) => T,
  context: string,
): Observable<T[]> {
  return new Observable<T[]>((subscriber) => {
    const unsubscribe = onSnapshot(
      firestoreQuery,
      (querySnapshot) => {
        subscriber.next(querySnapshot.docs.map(mapDoc));
      },
      (error) => {
        subscriber.error(new Error(firestoreErrorMessage(error, context)));
      },
    );

    return () => unsubscribe();
  });
}
