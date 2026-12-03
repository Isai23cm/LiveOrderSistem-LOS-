import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MenuCatalogService } from './menu/menu-catalog.service';
import { AuthService } from './login/auth.service';
import { OrdersStore } from './orders/orders.store';
import { App } from './app';

@Component({ standalone: true, template: '' })
class TestRoute {}

describe('App', () => {
  let fixture: ComponentFixture<App>;

  beforeEach(async () => {
    localStorage.removeItem('bistroos-theme');
    const menuItems = signal([
      {
        id: 'pizza-id',
        name: 'Pizza margarita',
        description: 'Tomate, mozzarella y albahaca.',
        price: 14,
        category: 'Pizzas' as const,
        image: '',
        available: true,
      },
    ]);
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([{ path: 'menu', component: TestRoute }]),
        {
          provide: AuthService,
          useValue: {
            currentUser: { id: 'auth-id', personalId: 'staff-id', name: 'Admin', role: 'administrador' },
            get isAuthenticated() {
              return true;
            },
            get currentRole() {
              return 'administrador';
            },
            sessionError: () => '',
            logout: vi.fn(),
          },
        },
        {
          provide: MenuCatalogService,
          useValue: {
            items: menuItems.asReadonly(),
            load: vi.fn().mockResolvedValue(undefined),
            toggleAvailability: vi.fn().mockResolvedValue(undefined),
            save: vi.fn().mockResolvedValue(undefined),
            delete: vi.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: OrdersStore,
          useValue: {
            pedidosEnCocina: () => [],
            pedidoSeleccionadoParaCobro: () => null,
            pedidosActivos: () => [],
            avanzarEstado: vi.fn().mockResolvedValue(undefined),
            registrarPago: vi.fn().mockResolvedValue(undefined),
            seleccionarParaCobrar: vi.fn(),
          },
        },
      ],
    }).compileComponents();
    await TestBed.inject(Router).navigateByUrl('/menu');
    fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('creates the application and loads the database-backed menu service', () => {
    expect(fixture.componentInstance).toBeTruthy();
    expect(TestBed.inject(MenuCatalogService).load).toHaveBeenCalled();
  });

  it('shows menu items and supports opening the catalog editor', async () => {
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Menú"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    Array.from(host.querySelectorAll<HTMLButtonElement>('.category-tab'))
      .find((button) => button.textContent?.trim().startsWith('Todos'))
      ?.click();
    fixture.detectChanges();
    expect(host.querySelector('.product-card h3')?.textContent).toContain('Pizza margarita');
    host.querySelector<HTMLButtonElement>('.page-heading .primary-button')?.click();
    fixture.detectChanges();
    expect(host.querySelector('[role="dialog"]')).toBeTruthy();
  });

  it('persists the selected theme in browser storage', () => {
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('.theme-toggle')?.click();
    fixture.detectChanges();

    expect(localStorage.getItem('bistroos-theme')).toBe('dark');
    expect(host.querySelector('.app-shell')?.getAttribute('data-theme')).toBe('dark');
  });
});
