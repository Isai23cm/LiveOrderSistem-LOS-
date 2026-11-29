import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { App } from './app';
import { MesasService } from './mesas/mesas.service';

async function createAppFixture(): Promise<ComponentFixture<App>> {
  const fixture = TestBed.createComponent(App);
  await TestBed.inject(Router).navigateByUrl('/');
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('App', () => {
  beforeEach(async () => {
    localStorage.removeItem('bistroos-theme');
    localStorage.removeItem('bistroos-payments');
    sessionStorage.removeItem('bistroos-role');
    localStorage.setItem(
      'bistroos-session',
      JSON.stringify({ email: 'admin@bistroos.com', name: 'Administrador' }),
    );
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes)],
    })
      .compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render title', async () => {
    const fixture = await createAppFixture();
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Menú"]')?.click();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Gestión del menú');
  });

  it('should show only the six active sections in the sidebar', async () => {
    const fixture = await createAppFixture();

    const labels = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        '.primary-nav .nav-link',
      ),
    ).map((button) => button.getAttribute('aria-label'));

    expect(labels).toEqual([
      'Cocina',
      'Pedidos',
      'Historial de pagos',
      'Mesas',
      'Personal',
      'Menú',
    ]);
  });

  it('should log out and return to the login screen', async () => {
    const fixture = await createAppFixture();

    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('.topbar-logout')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(localStorage.getItem('bistroos-session')).toBeNull();
    expect(host.querySelector('.welcome-page')).toBeTruthy();
  });

  it('should navigate to the restaurant table map', async () => {
    const fixture = await createAppFixture();

    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Mesas"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(TestBed.inject(Router).url).toBe('/mesas');
    expect(host.querySelector('.mesas-screen h1')?.textContent).toContain('Mapa de mesas');
    expect(host.querySelectorAll('.table-pin').length).toBe(28);
    expect(host.textContent).toContain('14/28');
  });

  it('should navigate to the staff management screen', async () => {
    const fixture = await createAppFixture();

    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Personal"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host.querySelector('.personal-screen h1')?.textContent).toContain('Personal');
    expect(host.querySelectorAll('.staff-table tbody tr').length).toBe(5);
  });

  it('should save a reservation without requiring a client record', async () => {
    const fixture = await createAppFixture();

    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Mesas"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('.heading-actions .primary-button')?.click();
    fixture.detectChanges();

    const nombre = host.querySelector<HTMLInputElement>('#cliente-reservacion');
    expect(nombre).toBeTruthy();
    if (!nombre) {
      return;
    }

    nombre.value = 'Cliente de prueba';
    nombre.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    const telefono = host.querySelector<HTMLInputElement>('.field-row input[type="tel"]');
    expect(telefono).toBeTruthy();
    if (!telefono) {
      return;
    }

    telefono.value = '55 9876 5432';
    telefono.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    host.querySelector<HTMLButtonElement>('.save-reservation')?.click();
    fixture.detectChanges();

    const reservacion = TestBed.inject(MesasService).obtenerReservacion('mesa-16')();
    expect(reservacion?.cliente).toBe('Cliente de prueba');
    expect(reservacion?.telefono).toBe('55 9876 5432');
  });

  it('finds a reservation and confirms the guest arrival from the map', async () => {
    const fixture = await createAppFixture();

    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Mesas"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const search = host.querySelector<HTMLInputElement>(
      '[aria-label="Buscar reservación por nombre o teléfono"]',
    );
    expect(search).toBeTruthy();
    if (!search) {
      return;
    }

    search.value = '1234';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    expect(host.querySelector('.table-pin.search-match')?.getAttribute('aria-label')).toBe(
      'Mesa 15, Reservada',
    );

    search.value = 'Mariana López';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    expect(host.querySelector('.detail-panel')?.textContent).toContain('Mariana López');
    expect(host.querySelector('.reservation-current')?.textContent).toContain('55 1234 5678');
    expect(host.querySelector('.table-pin.search-match')?.getAttribute('aria-label')).toBe(
      'Mesa 15, Reservada',
    );

    host
      .querySelector<HTMLButtonElement>('[aria-label="Limpiar búsqueda de reservación"]')
      ?.click();
    fixture.detectChanges();
    expect(search.value).toBe('');

    host.querySelector<HTMLButtonElement>('.checkin-button')?.click();
    fixture.detectChanges();

    expect(host.querySelector('.table-pin[aria-label="Mesa 15, Ocupada"]')).toBeTruthy();
    expect(host.querySelector('.table-summary')?.textContent).toContain('0 min ocupada');
  });

  it('should toggle and persist the color theme', async () => {
    const fixture = await createAppFixture();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.app-shell')?.getAttribute('data-theme')).toBe('light');

    host.querySelector<HTMLButtonElement>('.theme-toggle')?.click();
    fixture.detectChanges();

    expect(host.querySelector('.app-shell')?.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('bistroos-theme')).toBe('dark');
    expect(host.querySelector('.theme-toggle')?.getAttribute('aria-label')).toBe(
      'Activar modo claro',
    );

    fixture.destroy();
    const restoredFixture = await createAppFixture();

    expect(
      (restoredFixture.nativeElement as HTMLElement)
        .querySelector('.app-shell')
        ?.getAttribute('data-theme'),
    ).toBe('dark');
  });

  it('should filter menu items by category', async () => {
    const fixture = await createAppFixture();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[aria-label="Menú"]')
      ?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const categoryTab = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.category-tab'),
    ).find((button) => button.textContent?.trim() === 'Pizzas');

    categoryTab?.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.product-card').length).toBe(1);
    expect(fixture.nativeElement.querySelector('.product-card h3')?.textContent).toContain(
      'Pizza margarita',
    );
  });

  it('should toggle an item availability switch', async () => {
    const fixture = await createAppFixture();

    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Menú"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    const availabilitySwitch = host.querySelector<HTMLButtonElement>('[role="switch"]');
    expect(availabilitySwitch?.getAttribute('aria-checked')).toBe('true');

    availabilitySwitch?.click();
    fixture.detectChanges();

    expect(availabilitySwitch?.getAttribute('aria-checked')).toBe('false');
  });

  it('should open the add item dialog', async () => {
    const fixture = await createAppFixture();

    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Menú"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('.page-heading .primary-button')?.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#modal-title')?.textContent).toContain(
      'Agregar platillo nuevo',
    );
  });

  it('should open checkout from Orders and calculate the selected tip', async () => {
    const fixture = await createAppFixture();

    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Pedidos"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host.querySelector('h1')?.textContent).toContain('Pago y liquidación');
    expect(host.textContent).toContain('$56.33');

    const tenPercent = Array.from(host.querySelectorAll<HTMLButtonElement>('.tip-option')).find(
      (button) => button.textContent?.trim() === '10%',
    );
    tenPercent?.click();
    fixture.detectChanges();

    expect(host.textContent).toContain('$54.18');
  });

  it('should complete a payment entered with the keypad', async () => {
    const fixture = await createAppFixture();

    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Pedidos"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('[aria-label="2"]')?.click();
    fixture.detectChanges();

    const payButton = Array.from(host.querySelectorAll<HTMLButtonElement>('.pay-button')).find(
      (button) => button.textContent?.includes('$2.00'),
    );
    payButton?.click();
    fixture.detectChanges();

    expect(host.querySelector('[role="status"]')?.textContent).toContain('Pago registrado');
    expect(JSON.parse(localStorage.getItem('bistroos-payments') ?? '[]')).toHaveLength(8);
  });

  it('should open the payment history and filter transactions by status', async () => {
    const fixture = await createAppFixture();

    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Historial de pagos"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host.querySelector('#payment-history-title')?.textContent).toContain('Historial de pagos');
    expect(host.querySelectorAll('tbody tr').length).toBe(5);

    const statusFilter = host.querySelector<HTMLSelectElement>('#payment-status');
    expect(statusFilter).toBeTruthy();
    if (!statusFilter) {
      return;
    }

    statusFilter.value = 'refunded';
    statusFilter.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();

    expect(host.querySelectorAll('tbody tr').length).toBe(1);
    expect(host.querySelector('tbody')?.textContent).toContain('Reembolsado');
  });

  it('should show all three live kitchen columns from Dashboard', async () => {
    const fixture = await createAppFixture();

    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Cocina"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host.querySelector('h1')?.textContent).toContain('Pantalla de cocina');
    expect(host.querySelectorAll('.kds-column').length).toBe(3);
    expect(
      Array.from(host.querySelectorAll('.column-counter')).map((counter) =>
        counter.textContent?.trim(),
      ),
    ).toEqual(['3', '6', '3']);
    expect(host.querySelectorAll('.kds-ticket').length).toBe(12);
    expect(host.querySelector('.modifier-exclusion')?.textContent).toContain('Sin cebolla');
  });

  it('should move kitchen tickets through pending, preparing, ready, and bumped', async () => {
    const fixture = await createAppFixture();

    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Cocina"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    host.querySelector<HTMLButtonElement>('[aria-label="Iniciar preparación pedido #204"]')?.click();
    fixture.detectChanges();
    expect(host.querySelectorAll('.pending-column .kds-ticket').length).toBe(2);
    expect(host.querySelectorAll('.preparing-column .kds-ticket').length).toBe(7);

    host.querySelector<HTMLButtonElement>('[aria-label="Marcar como listo pedido #204"]')?.click();
    fixture.detectChanges();
    expect(host.querySelectorAll('.preparing-column .kds-ticket').length).toBe(6);
    expect(host.querySelectorAll('.ready-column .kds-ticket').length).toBe(4);

    host.querySelector<HTMLButtonElement>('[aria-label="Despachar pedido #204"]')?.click();
    fixture.detectChanges();
    expect(host.querySelectorAll('.ready-column .kds-ticket').length).toBe(3);
    expect(host.querySelector('.kds-board-summary')?.textContent).toContain('11');
  });

  it('should filter the kitchen board to delayed tickets', async () => {
    const fixture = await createAppFixture();

    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[aria-label="Cocina"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('[aria-label="Filtrar pedidos de cocina"]')?.click();
    fixture.detectChanges();
    Array.from(host.querySelectorAll<HTMLButtonElement>('.kds-filter-menu button'))
      .find((button) => button.textContent?.trim() === 'Solo atrasados')
      ?.click();
    fixture.detectChanges();

    expect(host.querySelectorAll('.kds-ticket').length).toBe(3);
    expect(host.querySelectorAll('.delay-alert').length).toBe(3);
  });

  it('connects taking an order, kitchen updates, and payment for the selected table', async () => {
    const fixture = await createAppFixture();
    const host = fixture.nativeElement as HTMLElement;

    host.querySelector<HTMLButtonElement>('[aria-label="Mesas"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('[aria-label="Mesa 16, Disponible"]')?.click();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('.no-order .primary-button')?.click();
    fixture.detectChanges();

    const quantity = host.querySelector<HTMLInputElement>(
      '.order-menu-item:not(.item-unavailable) input[type="number"]',
    );
    expect(quantity).toBeTruthy();
    if (!quantity) {
      return;
    }
    quantity.value = '2';
    quantity.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('.order-modal-actions .primary-button')?.click();
    fixture.detectChanges();

    expect(host.querySelector('.order-card')?.textContent).toContain('#1056');
    expect(host.querySelector('.table-pin[aria-label="Mesa 16, Ocupada"]')).toBeTruthy();

    host.querySelector<HTMLButtonElement>('[aria-label="Cocina"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector('.pending-column')?.textContent).toContain('#1056');

    host.querySelector<HTMLButtonElement>('[aria-label="Iniciar preparación pedido #1056"]')?.click();
    fixture.detectChanges();
    expect(host.querySelector('.preparing-column')?.textContent).toContain('#1056');
    host.querySelector<HTMLButtonElement>('[aria-label="Marcar como listo pedido #1056"]')?.click();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('[aria-label="Despachar pedido #1056"]')?.click();
    fixture.detectChanges();

    host.querySelector<HTMLButtonElement>('[aria-label="Mesas"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('[aria-label="Mesa 16, Ocupada"]')?.click();
    fixture.detectChanges();
    expect(host.querySelector('.order-top')?.textContent).toContain('Despachado');

    host.querySelector<HTMLButtonElement>('.order-actions .primary-button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/pedidos');
    expect(host.querySelector('.order-reference strong')?.textContent).toContain('#1056');
    expect(host.querySelector('.order-status')?.textContent).toContain('Despachado');
    expect(host.querySelector('.order-totals')?.textContent).toContain('$25.98');

    host.querySelector<HTMLButtonElement>('.pay-button')?.click();
    fixture.detectChanges();
    expect(host.querySelector('.payment-success')?.textContent).toContain('Pago registrado');

    host.querySelector<HTMLButtonElement>('[aria-label="Mesas"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector('[aria-label="Mesa 16, Disponible"]')).toBeTruthy();
  });

  it('lets a client open the menu without exposing management controls', async () => {
    localStorage.removeItem('bistroos-session');
    const fixture = await createAppFixture();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.welcome-page h1')?.textContent).toContain('¿Eres cliente?');
    host.querySelector<HTMLButtonElement>('.welcome-primary')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(TestBed.inject(Router).url).toBe('/menu');
    expect(sessionStorage.getItem('bistroos-role')).toBe('cliente');
    expect(host.querySelector('.sidebar')).toBeNull();
    expect(host.querySelector('.staff-access')?.textContent).toContain('Acceso personal');
    expect(host.querySelector('.page-heading h1')?.textContent).toContain('Nuestro menú');
    expect(host.querySelectorAll('.product-card').length).toBeGreaterThan(0);
    expect(host.querySelector('.product-description')?.textContent?.trim()).toBeTruthy();
    expect(host.querySelector('[aria-label="Agregar platillo"]')).toBeNull();
    expect(host.querySelector('[role="switch"]')).toBeNull();
    expect(host.querySelector('[aria-label^="Editar "]')).toBeNull();
    expect(host.querySelector('[aria-label^="Eliminar "]')).toBeNull();
  });

  it('sends staff to sign in from the welcome screen', async () => {
    localStorage.removeItem('bistroos-session');
    const fixture = await createAppFixture();
    const host = fixture.nativeElement as HTMLElement;

    host
      .querySelector<HTMLButtonElement>('.welcome-secondary')
      ?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(TestBed.inject(Router).url).toBe('/login');
    expect(host.querySelector('app-login form')).toBeTruthy();
  });

  it('redirects a client away from protected administrative routes', async () => {
    localStorage.removeItem('bistroos-session');
    sessionStorage.setItem('bistroos-role', 'cliente');
    const fixture = await createAppFixture();
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/mesas');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(router.url).toBe('/');
    expect((fixture.nativeElement as HTMLElement).querySelector('.welcome-page')).toBeTruthy();
    expect((fixture.nativeElement as HTMLElement).querySelector('.mesas-screen')).toBeNull();
  });
});
