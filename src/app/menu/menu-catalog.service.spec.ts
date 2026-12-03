import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SUPABASE_CONFIG } from '../supabase/supabase-rest.service';
import { MenuCatalogService } from './menu-catalog.service';

describe('MenuCatalogService', () => {
  let service: MenuCatalogService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: SUPABASE_CONFIG,
          useValue: { url: 'https://example.supabase.co', anonKey: 'public-test-key' },
        },
      ],
    });
    service = TestBed.inject(MenuCatalogService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads catalog rows and persists availability changes', async () => {
    const loading = service.load();
    http.expectOne((request) => request.url.endsWith('/rest/v1/menu_items')).flush([
      {
        id: 'item-id',
        nombre: 'Pizza margarita',
        descripcion: 'Tomate y mozzarella.',
        precio: '14.00',
        categoria: 'Pizzas',
        imagen_url: '',
        disponible: true,
      },
    ]);
    await loading;
    expect(service.items()[0]).toMatchObject({
      id: 'item-id',
      name: 'Pizza margarita',
      price: 14,
      available: true,
    });

    const toggling = service.toggleAvailability('item-id');
    const request = http.expectOne(
      (candidate) =>
        candidate.url.endsWith('/rest/v1/menu_items') &&
        candidate.params.get('id') === 'eq.item-id',
    );
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body.disponible).toBe(false);
    request.flush([
      {
        id: 'item-id',
        nombre: 'Pizza margarita',
        descripcion: 'Tomate y mozzarella.',
        precio: 14,
        categoria: 'Pizzas',
        imagen_url: '',
        disponible: false,
      },
    ]);
    await toggling;
    expect(service.items()[0].available).toBe(false);
  });
});
