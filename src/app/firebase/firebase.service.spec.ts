import { TestBed } from '@angular/core/testing';
import { FirebaseError } from 'firebase/app';
import { CocinaService } from './cocina.service';
import { FIREBASE_CONFIG, FirebaseService } from './firebase.service';
import { firestoreErrorMessage } from './firestore.helpers';
import { MenuService } from './menu.service';
import { MesasVivoService } from './mesas-vivo.service';

describe('Firebase services', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: FIREBASE_CONFIG,
          useValue: {
            apiKey: 'test-api-key',
            authDomain: 'test.firebaseapp.com',
            projectId: 'test-project',
            appId: '1:123:web:abc',
          },
        },
      ],
    });
  });

  it('fails clearly when Firebase configuration is missing', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: FIREBASE_CONFIG,
          useValue: { apiKey: '', projectId: '' },
        },
      ],
    });

    const service = TestBed.inject(FirebaseService);
    expect(() => service.app).toThrowError(/Configura las credenciales de Firebase/);
  });

  it('provides MenuService, CocinaService, and MesasVivoService and validates IDs', async () => {
    const menu = TestBed.inject(MenuService);
    const cocina = TestBed.inject(CocinaService);
    const mesas = TestBed.inject(MesasVivoService);

    expect(menu).toBeTruthy();
    expect(cocina).toBeTruthy();
    expect(mesas).toBeTruthy();

    await expect(menu.eliminarPlatillo('   ')).rejects.toThrow(/obligatorio/);
    await expect(cocina.iniciarPreparacion('')).rejects.toThrow(/obligatorio/);
    await expect(mesas.asignarMeseroVisible('', 'Ana')).rejects.toThrow(/obligatorio/);
  });

  it('formats Firestore permission-denied errors cleanly in Spanish', () => {
    const error = new FirebaseError('permission-denied', 'Missing or insufficient permissions.');
    expect(firestoreErrorMessage(error, 'leer menú')).toContain('Sin permisos en Firestore');
  });
});
