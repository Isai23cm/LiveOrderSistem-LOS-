import { Component } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, interval, map, startWith } from 'rxjs';
import { AuthService } from './login/auth.service';
import {
  MenuCatalogService,
  MenuItem,
  MenuItemDraft,
} from './menu/menu-catalog.service';
import { EstadoPedido, ItemPedido, Pedido } from './orders/orders.models';
import { OrdersStore } from './orders/orders.store';

type AppTheme = 'light' | 'dark';
type PaymentMethodId = 'cash' | 'card' | 'nfc' | 'wallet';
type KitchenStatus = 'pending' | 'preparing' | 'ready';
type KitchenFilter = 'all' | 'delayed' | 'dine-in' | 'delivery';

interface KitchenOrder {
  id: string;
  number: number;
  status: KitchenStatus;
  service: 'En mesa' | 'A domicilio';
  table: string;
  elapsedMinutes: number;
  items: {
    quantity: number;
    name: string;
    additions: string[];
    exclusions: string[];
    note: string;
  }[];
}

@Component({
  imports: [AsyncPipe, FormsModule, RouterLink, RouterOutlet],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {
  private selectedScreen: 'menu' | 'checkout' | 'kds' = 'menu';
  protected theme: AppTheme =
    localStorage.getItem('bistroos-theme') === 'dark' ? 'dark' : 'light';
  protected readonly clockDisplay$ = interval(1000).pipe(
    startWith(0),
    map(() =>
      new Date().toLocaleTimeString('es-MX', {
        hour: '2-digit',
        hour12: false,
        minute: '2-digit',
        second: '2-digit',
      }),
    ),
  );

  protected readonly categories = [
    'Todos',
    'Hamburguesas',
    'Pizzas',
    'Acompañamientos',
    'Bebidas',
    'Postres',
  ] as const;

  protected readonly navigation = [
    { label: 'Cocina', icon: 'dashboard' },
    { label: 'Pedidos', icon: 'orders' },
    { label: 'Historial de pagos', icon: 'history' },
    { label: 'Mesas', icon: 'tables' },
    { label: 'Personal', icon: 'staff' },
    { label: 'Menú', icon: 'menu' },
  ];

  protected readonly kitchenColumns: {
    status: KitchenStatus;
    label: string;
  }[] = [
    { status: 'pending', label: 'Pendientes' },
    { status: 'preparing', label: 'En preparación' },
    { status: 'ready', label: 'Listos' },
  ];

  protected readonly kitchenFilterOptions: {
    id: KitchenFilter;
    label: string;
  }[] = [
    { id: 'all', label: 'Todos los pedidos' },
    { id: 'delayed', label: 'Solo atrasados' },
    { id: 'dine-in', label: 'En mesa' },
    { id: 'delivery', label: 'A domicilio' },
  ];

  protected get kitchenOrders(): KitchenOrder[] {
    return this.ordersStore.pedidosEnCocina().map((pedido) => ({
      id: pedido.id,
      number: pedido.numero,
      status: this.kitchenStatus(pedido.estado),
      service: 'En mesa',
      table: pedido.mesaNombre.replace(/^Mesa\s+/i, ''),
      elapsedMinutes: pedido.minutosTranscurridos,
      items: pedido.items.map((item) => ({
        quantity: item.cantidad,
        name: item.nombre,
        additions: item.extras,
        exclusions: item.sin,
        note: item.nota,
      })),
    }));
  }

  protected kitchenSearchQuery = '';
  protected kitchenFilter: KitchenFilter = 'all';
  protected showKitchenFilters = false;
  protected get selectedCheckoutOrder(): Pedido | null {
    return this.ordersStore.pedidoSeleccionadoParaCobro();
  }

  protected get activeCheckoutOrders(): Pedido[] {
    return this.ordersStore.pedidosActivos();
  }

  protected get checkoutItems(): ItemPedido[] {
    return this.selectedCheckoutOrder?.items ?? [];
  }

  protected readonly paymentMethods: {
    id: PaymentMethodId;
    label: string;
    detail: string;
    icon: PaymentMethodId;
  }[] = [
    { id: 'cash', label: 'Efectivo', detail: 'Pago en persona', icon: 'cash' },
    { id: 'card', label: 'Tarjeta de crédito / débito', detail: 'Inserta, desliza o acerca', icon: 'card' },
    { id: 'nfc', label: 'Pago móvil', detail: 'Apple Pay, Google Pay', icon: 'nfc' },
    { id: 'wallet', label: 'Billetera digital', detail: 'Billetera en línea', icon: 'wallet' },
  ];

  protected readonly tipOptions: Array<number | 'Custom'> = [10, 15, 18, 20, 'Custom'];

  protected get items(): MenuItem[] {
    return this.menuCatalog.items();
  }

  protected activeCategory = 'Hamburguesas';
  protected searchQuery = '';
  protected isModalOpen = false;
  protected editingItemId: number | null = null;
  protected draft: MenuItemDraft = this.createEmptyDraft();
  protected selectedPaymentMethod: PaymentMethodId = 'card';
  protected selectedTip: number | 'Custom' = 15;
  protected customTipPercent = 15;
  protected paymentAmount = '56.33';
  protected keypadInputStarted = false;
  protected paymentAmountEdited = false;
  protected paymentComplete = false;
  protected completedPaymentAmount = 0;
  protected receiptPrinted = false;

  protected get orderSubtotal(): number {
    return this.roundCurrency(
      this.checkoutItems.reduce((total, item) => total + item.cantidad * item.precio, 0),
    );
  }

  protected get orderTax(): number {
    return this.roundCurrency(this.orderSubtotal * 0.16);
  }

  protected get tipAmount(): number {
    const percentage =
      this.selectedTip === 'Custom' ? this.customTipPercent : this.selectedTip;

    return this.roundCurrency((this.orderSubtotal * percentage) / 100);
  }

  protected get totalDue(): number {
    return this.roundCurrency(this.orderSubtotal + this.orderTax + this.tipAmount);
  }

  protected get amountValue(): number {
    return Number(this.paymentAmountEdited ? this.paymentAmount : this.totalDue.toFixed(2)) || 0;
  }

  protected get activeKitchenOrderCount(): number {
    return this.kitchenOrders.length;
  }

  protected get checkoutOrderLabel(): string {
    const pedido = this.selectedCheckoutOrder;
    if (pedido) {
      return `${pedido.folio} · ${pedido.mesaNombre}`;
    }

    return this.activeCheckoutOrders.length ? 'Selecciona un pedido activo' : 'Sin pedidos activos';
  }

  protected get checkoutStatusLabel(): string {
    const pedido = this.selectedCheckoutOrder;
    if (!pedido) {
      return 'Sin pedido activo';
    }

    return pedido.despachado ? 'Despachado' : this.pedidoEstadoVisible(pedido.estado);
  }

  protected get selectedPaymentMethodLabel(): string {
    return (
      this.paymentMethods.find((method) => method.id === this.selectedPaymentMethod)?.label ??
      this.selectedPaymentMethod
    );
  }

  constructor(
    private readonly pageTitle: Title,
    private readonly router: Router,
    private readonly auth: AuthService,
    private readonly ordersStore: OrdersStore,
    private readonly menuCatalog: MenuCatalogService,
  ) {
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => this.updatePageTitle(event.urlAfterRedirects));
  }

  protected get activeScreen(): 'menu' | 'checkout' | 'kds' {
    if (this.router.url === '/cocina') {
      return 'kds';
    }
    if (this.router.url === '/pedidos') {
      return 'checkout';
    }
    if (this.router.url === '/menu') {
      return 'menu';
    }
    return this.selectedScreen;
  }

  protected set activeScreen(screen: 'menu' | 'checkout' | 'kds') {
    this.selectedScreen = screen;
  }

  protected get isMesasRoute(): boolean {
    return this.router.url === '/mesas';
  }

  protected get isPersonalRoute(): boolean {
    return this.router.url === '/personal';
  }

  protected get isPaymentHistoryRoute(): boolean {
    return this.router.url === '/historial-pagos' || this.router.url === '/payment-history';
  }

  protected get isLoginRoute(): boolean {
    return this.router.url === '/login';
  }

  protected get isWelcomeRoute(): boolean {
    return this.router.url === '/';
  }

  protected get isMenuRoute(): boolean {
    return this.router.url === '/menu';
  }

  protected get isCustomerMenu(): boolean {
    return this.isMenuRoute && this.auth.currentRole === 'cliente';
  }

  protected get canManageMenu(): boolean {
    return this.auth.isAuthenticated;
  }

  protected get currentUserName(): string {
    return this.auth.currentUser?.name ?? 'Administrador';
  }

  protected get currentUserInitials(): string {
    return this.currentUserName
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }

  protected get filteredItems(): MenuItem[] {
    const query = this.searchQuery.trim().toLowerCase();

    return this.items.filter((item) => {
      const matchesCategory =
        this.activeCategory === 'Todos' || item.category === this.activeCategory;
      const matchesQuery =
        !query ||
        item.name.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query) ||
        item.description.toLowerCase().includes(query);

      return matchesCategory && matchesQuery;
    });
  }

  protected get availableCount(): number {
    return this.items.filter((item) => item.available).length;
  }

  protected get burgerCount(): number {
    return this.items.filter((item) => item.category === 'Hamburguesas').length;
  }

  protected ordersFor(status: KitchenStatus): KitchenOrder[] {
    const query = this.kitchenSearchQuery.trim().toLowerCase();

    return this.kitchenOrders.filter((order) => {
      const matchesStatus = order.status === status;
      const matchesType =
        this.kitchenFilter === 'all' ||
        (this.kitchenFilter === 'delayed' && order.elapsedMinutes >= 10) ||
        (this.kitchenFilter === 'dine-in' && order.service === 'En mesa') ||
        (this.kitchenFilter === 'delivery' && order.service === 'A domicilio');
      const matchesSearch =
        !query ||
        String(order.number).includes(query.replace('#', '')) ||
        order.items.some((item) => item.name.toLowerCase().includes(query));

      return matchesStatus && matchesType && matchesSearch;
    });
  }

  protected kitchenCount(status: KitchenStatus): number {
    return this.kitchenOrders.filter((order) => order.status === status).length;
  }

  protected seleccionarPedidoParaCobrar(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement) || !event.target.value) {
      return;
    }

    this.ordersStore.seleccionarParaCobrar(event.target.value);
    this.paymentAmountEdited = false;
    this.keypadInputStarted = false;
    this.paymentComplete = false;
    this.paymentAmount = this.totalDue.toFixed(2);
  }

  protected estadoPedidoVisible(estado: EstadoPedido): string {
    return this.pedidoEstadoVisible(estado);
  }

  protected setKitchenFilter(filter: KitchenFilter): void {
    this.kitchenFilter = filter;
    this.showKitchenFilters = false;
  }

  protected advanceKitchenOrder(order: KitchenOrder): void {
    this.ordersStore.avanzarEstado(order.id);
  }

  protected setCategory(category: string): void {
    this.activeCategory = category;
  }

  protected selectNavigation(label: string): void {
    let destination: string;
    if (label === 'Historial de pagos') {
      this.pageTitle.setTitle('Historial de pagos | BistroOS');
      destination = '/historial-pagos';
    } else if (label === 'Personal') {
      this.pageTitle.setTitle('Personal | BistroOS');
      destination = '/personal';
    } else if (label === 'Mesas') {
      this.pageTitle.setTitle('Mapa de mesas | BistroOS');
      destination = '/mesas';
    } else if (label === 'Cocina') {
      this.activeScreen = 'kds';
      this.pageTitle.setTitle('Cocina | BistroOS');
      destination = '/cocina';
    } else if (label === 'Pedidos') {
      this.activeScreen = 'checkout';
      this.pageTitle.setTitle('Cobro y liquidación | BistroOS');
      destination = '/pedidos';
    } else if (label === 'Menú') {
      this.activeScreen = 'menu';
      this.pageTitle.setTitle('Gestión del menú | BistroOS');
      destination = '/menu';
    } else {
      return;
    }

    void this.router.navigateByUrl(destination);
  }

  protected logout(): void {
    this.auth.logout();
    this.activeScreen = 'menu';
    void this.router.navigateByUrl('/');
  }

  protected toggleTheme(): void {
    this.theme = this.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('bistroos-theme', this.theme);
  }

  protected selectTip(option: number | 'Custom'): void {
    this.selectedTip = option;
    this.paymentComplete = false;

    if (!this.paymentAmountEdited) {
      this.paymentAmount = this.totalDue.toFixed(2);
    }
  }

  protected setPaymentMethod(method: PaymentMethodId): void {
    this.selectedPaymentMethod = method;
    this.paymentComplete = false;
  }

  protected setCustomTipPercent(value: number | null): void {
    this.customTipPercent = Math.max(0, value ?? 0);
    this.paymentComplete = false;

    if (!this.paymentAmountEdited) {
      this.paymentAmount = this.totalDue.toFixed(2);
    }
  }

  protected setPaymentAmount(value: number | null): void {
    this.paymentAmount = value === null ? '' : String(value);
    this.keypadInputStarted = true;
    this.paymentAmountEdited = true;
    this.paymentComplete = false;
  }

  protected pressKeypad(key: string): void {
    this.paymentComplete = false;

    if (!this.keypadInputStarted) {
      this.paymentAmount = key === '.' ? '0.' : key;
      this.keypadInputStarted = true;
      this.paymentAmountEdited = true;
      return;
    }

    if (key === '.') {
      if (!this.paymentAmount.includes('.')) {
        this.paymentAmount = `${this.paymentAmount || '0'}.`;
      }
      return;
    }

    if (this.paymentAmount.includes('.')) {
      const decimalPlaces = this.paymentAmount.split('.')[1]?.length ?? 0;

      if (decimalPlaces >= 2) {
        return;
      }
    }

    this.paymentAmount = `${this.paymentAmount}${key}`;
    this.paymentAmountEdited = true;
  }

  protected deleteLastAmountDigit(): void {
    this.paymentAmount = this.paymentAmount.slice(0, -1) || '0';
    this.keypadInputStarted = true;
    this.paymentAmountEdited = true;
    this.paymentComplete = false;
  }

  protected formatCurrency(amount: number): string {
    return new Intl.NumberFormat('es-MX', {
      currency: 'USD',
      currencyDisplay: 'narrowSymbol',
      maximumFractionDigits: 2,
      minimumFractionDigits: 2,
      style: 'currency',
    }).format(amount);
  }

  protected printReceipt(): void {
    this.receiptPrinted = true;
    window.print();
  }

  protected processPayment(): void {
    const pedido = this.selectedCheckoutOrder;
    if (!pedido || !Number.isFinite(this.amountValue) || this.amountValue <= 0) {
      return;
    }

    const amount = this.amountValue;
    this.ordersStore.registrarPago(
      pedido.id,
      amount,
      this.selectedPaymentMethodLabel,
      this.currentUserName,
    );
    this.completedPaymentAmount = amount;
    this.paymentComplete = true;
  }

  protected useTotalDue(): void {
    this.paymentAmount = this.totalDue.toFixed(2);
    this.paymentAmountEdited = false;
    this.keypadInputStarted = false;
    this.paymentComplete = false;
  }

  protected toggleAvailability(item: MenuItem): void {
    if (!this.canManageMenu) {
      return;
    }

    this.menuCatalog.toggleAvailability(item.id);
  }

  protected openNewItem(): void {
    if (!this.canManageMenu) {
      return;
    }

    this.editingItemId = null;
    this.draft = this.createEmptyDraft();
    this.isModalOpen = true;
  }

  protected editItem(item: MenuItem): void {
    if (!this.canManageMenu) {
      return;
    }

    this.editingItemId = item.id;
    this.draft = {
      name: item.name,
      description: item.description,
      price: item.price,
      category: item.category,
      image: item.image,
    };
    this.isModalOpen = true;
  }

  protected closeModal(): void {
    this.isModalOpen = false;
  }

  protected saveItem(): void {
    if (!this.canManageMenu) {
      return;
    }

    const name = this.draft.name.trim();
    const description = this.draft.description.trim();

    if (
      !name ||
      !description ||
      !Number.isFinite(this.draft.price) ||
      this.draft.price <= 0
    ) {
      return;
    }

    this.menuCatalog.save({ ...this.draft, name, description }, this.editingItemId);

    this.activeCategory = 'Todos';
    this.closeModal();
  }

  protected deleteItem(item: MenuItem): void {
    if (!this.canManageMenu) {
      return;
    }

    if (window.confirm(`¿Eliminar "${item.name}" del menú?`)) {
      this.menuCatalog.delete(item.id);
    }
  }

  private createEmptyDraft(): MenuItemDraft {
    return {
      name: '',
      description: '',
      price: 0,
      category: 'Hamburguesas',
      image:
        'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85',
    };
  }

  private updatePageTitle(url: string): void {
    const titles: Record<string, string> = {
      '/': 'Bienvenido | BistroOS',
      '/menu': this.auth.isAuthenticated ? 'Gestión del menú | BistroOS' : 'Menú | BistroOS',
      '/login': 'Iniciar sesión | BistroOS',
      '/cocina': 'Cocina | BistroOS',
      '/pedidos': 'Cobro y liquidación | BistroOS',
      '/mesas': 'Mapa de mesas | BistroOS',
      '/personal': 'Personal | BistroOS',
      '/historial-pagos': 'Historial de pagos | BistroOS',
    };
    const title = titles[url];
    if (title) {
      this.pageTitle.setTitle(title);
    }
  }

  private roundCurrency(amount: number): number {
    return Math.round((amount + Number.EPSILON) * 100) / 100;
  }

  private kitchenStatus(estado: EstadoPedido): KitchenStatus {
    const estados: Record<Exclude<EstadoPedido, 'pagado'>, KitchenStatus> = {
      pendiente: 'pending',
      en_preparacion: 'preparing',
      listo: 'ready',
    };
    return estado === 'pagado' ? 'ready' : estados[estado];
  }

  private pedidoEstadoVisible(estado: EstadoPedido): string {
    const nombres: Record<EstadoPedido, string> = {
      pendiente: 'Pendiente',
      en_preparacion: 'En preparación',
      listo: 'Listo',
      pagado: 'Pagado',
    };
    return nombres[estado];
  }
}
