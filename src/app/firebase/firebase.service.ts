import { inject, Injectable, InjectionToken } from '@angular/core';
import { FirebaseApp, FirebaseOptions, getApps, initializeApp } from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';
import { environment } from '../../environments/environment';

export const FIREBASE_CONFIG = new InjectionToken<FirebaseOptions>('FIREBASE_CONFIG', {
  providedIn: 'root',
  factory: () => environment.firebase,
});

/**
 * Servicio centralizado para inicializar y exponer la conexión a Firebase
 * (App, Auth y Firestore) usando la configuración de `environment.firebase`.
 */
@Injectable({ providedIn: 'root' })
export class FirebaseService {
  private readonly config = inject(FIREBASE_CONFIG);
  private appInstance: FirebaseApp | null = null;
  private authInstance: Auth | null = null;
  private firestoreInstance: Firestore | null = null;

  get app(): FirebaseApp {
    if (!this.appInstance) {
      if (!this.config.apiKey?.trim() || !this.config.projectId?.trim()) {
        throw new Error(
          'Configura las credenciales de Firebase en src/environments/environment.ts.',
        );
      }
      const existing = getApps()[0];
      this.appInstance = existing ?? initializeApp(this.config);
    }
    return this.appInstance;
  }

  get auth(): Auth {
    if (!this.authInstance) {
      this.authInstance = getAuth(this.app);
    }
    return this.authInstance;
  }

  get firestore(): Firestore {
    if (!this.firestoreInstance) {
      this.firestoreInstance = getFirestore(this.app);
    }
    return this.firestoreInstance;
  }
}
