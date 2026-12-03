import { Component, signal } from '@angular/core';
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
import { supabaseErrorMessage } from './supabase/supabase-rest.service';

type AppTheme = 'light' | 'dark';
type PaymentMethodId = 'cash' | 'card' | 'nfc' | 'wallet';
type KitchenStatus = 'pending' | 'preparing' | 'ready';
type KitchenFilter = 'all' | 'delayed' | 'dine-in' | 'delivery';
type MenuSortMode = 'recent' | 'price-asc' | 'price-desc' | 'name-asc';

const FALLBACK_DISH_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 260'%3E%3Crect width='400' height='260' fill='%23f4ede7'/%3E%3Ccircle cx='200' cy='130' r='58' fill='%23fff' stroke='%23e5b7a7' stroke-width='4'/%3E%3Cpath d='M180 108v44m14-44v44m14-44v44' stroke='%23fb7958' stroke-width='4' stroke-linecap='round'/%3E%3C/svg%3E";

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
  protected readonly backendError = signal('');
  protected paymentInProgress = false;

  protected get items(): MenuItem[] {
    return this.menuCatalog.items();
  }

  protected activeCategory = 'Todos';
  protected searchQuery = '';
  protected menuSort: MenuSortMode = 'recent';
  protected showSortMenu = false;
  protected onlyAvailable = false;
  protected readonly sortOptions: { id: MenuSortMode; label: string }[] = [
    { id: 'recent', label: 'Recomendados' },
    { id: 'price-asc', label: 'Precio: menor a mayor' },
    { id: 'price-desc', label: 'Precio: mayor a menor' },
    { id: 'name-asc', label: 'Nombre A–Z' },
  ];
  protected isModalOpen = false;
  protected editingItemId: string | null = null;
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
      .subscribe((event) => {
        const path = event.urlAfterRedirects.split('?')[0];
        this.updatePageTitle(path);
        if (this.auth.isAuthenticated && ['/cocina', '/pedidos'].includes(path)) {
          void this.ordersStore.load().catch((error: unknown) => this.showBackendError(error));
        }
      });
    void this.menuCatalog.load().catch((error: unknown) => this.showBackendError(error));
  }

  private get currentPath(): string {
    return this.router.url.split('?')[0];
  }

  protected get activeScreen(): 'menu' | 'checkout' | 'kds' {
    if (this.currentPath === '/cocina') {
      return 'kds';
    }
    if (this.currentPath === '/pedidos') {
      return 'checkout';
    }
    if (this.currentPath === '/menu') {
      return 'menu';
    }
    return this.selectedScreen;
  }

  protected set activeScreen(screen: 'menu' | 'checkout' | 'kds') {
    this.selectedScreen = screen;
  }

  protected get isMesasRoute(): boolean {
    return this.currentPath === '/mesas';
  }

  protected get isPersonalRoute(): boolean {
    return this.currentPath === '/personal';
  }

  protected get isPaymentHistoryRoute(): boolean {
    return this.currentPath === '/historial-pagos' || this.currentPath === '/payment-history';
  }

  protected get isLoginRoute(): boolean {
    return this.currentPath === '/login';
  }

  protected get isWelcomeRoute(): boolean {
    return this.currentPath === '/';
  }

  protected get isMenuRoute(): boolean {
    return this.currentPath === '/menu';
  }

  protected get isCustomerMenu(): boolean {
    return this.isMenuRoute && !this.auth.isAuthenticated;
  }

  protected get canManageMenu(): boolean {
    return this.auth.currentRole === 'administrador';
  }

  protected get currentUserName(): string {
    return this.auth.currentUser?.name ?? 'Administrador';
  }

  protected get authSessionError(): string {
    return this.auth.sessionError();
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

    const filtered = this.items.filter((item) => {
      const matchesCategory =
        this.activeCategory === 'Todos' || item.category === this.activeCategory;
      const matchesAvailability = !this.onlyAvailable || item.available;
      const matchesQuery =
        !query ||
        item.name.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query) ||
        item.description.toLowerCase().includes(query);

      return matchesCategory && matchesAvailability && matchesQuery;
    });

    if (this.menuSort === 'price-asc') {
      return [...filtered].sort((a, b) => a.price - b.price);
    }
    if (this.menuSort === 'price-desc') {
      return [...filtered].sort((a, b) => b.price - a.price);
    }
    if (this.menuSort === 'name-asc') {
      return [...filtered].sort((a, b) => a.name.localeCompare(b.name, 'es'));
    }
    return filtered;
  }

  protected get currentSortLabel(): string {
    return this.sortOptions.find((opt) => opt.id === this.menuSort)?.label ?? 'Recomendados';
  }

  protected get availableCount(): number {
    return this.items.filter((item) => item.available).length;
  }

  protected get burgerCount(): number {
    return this.categoryCount('Hamburguesas');
  }

  protected categoryCount(category: string): number {
    if (category === 'Todos') {
      return this.items.length;
    }
    return this.items.filter((item) => item.category === category).length;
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

  protected async advanceKitchenOrder(order: KitchenOrder): Promise<void> {
    try {
      await this.ordersStore.avanzarEstado(order.id);
      this.backendError.set('');
    } catch (error) {
      this.showBackendError(error);
    }
  }

  protected setCategory(category: string): void {
    this.activeCategory = category;
  }

  protected toggleSortMenu(): void {
    this.showSortMenu = !this.showSortMenu;
  }

  protected setMenuSort(sort: MenuSortMode): void {
    this.menuSort = sort;
    this.showSortMenu = false;
  }

  protected toggleOnlyAvailable(): void {
    this.onlyAvailable = !this.onlyAvailable;
  }

  protected clearMenuFilters(): void {
    this.activeCategory = 'Todos';
    this.searchQuery = '';
    this.onlyAvailable = false;
    this.menuSort = 'recent';
    this.showSortMenu = false;
  }

  protected onMenuImageError(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLImageElement && target.src !== FALLBACK_DISH_IMAGE) {
      target.src = FALLBACK_DISH_IMAGE;
    }
  }

  protected dishImageSrc(url: string): string {
    return url.trim() || FALLBACK_DISH_IMAGE;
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

  protected async logout(): Promise<void> {
    try {
      await this.auth.logout();
    } catch (error) {
      this.showBackendError(error);
    }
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

  protected async processPayment(): Promise<void> {
    const pedido = this.selectedCheckoutOrder;
    if (
      !pedido ||
      !Number.isFinite(this.amountValue) ||
      this.amountValue <= 0 ||
      this.paymentInProgress
    ) {
      return;
    }

    const amount = this.amountValue;
    this.paymentInProgress = true;
    try {
      await this.ordersStore.registrarPago(
        pedido.id,
        amount,
        this.selectedPaymentMethodLabel,
        this.currentUserName,
      );
      this.backendError.set('');
      this.completedPaymentAmount = amount;
      this.paymentComplete = true;
    } catch (error) {
      this.showBackendError(error);
    } finally {
      this.paymentInProgress = false;
    }
  }

  protected useTotalDue(): void {
    this.paymentAmount = this.totalDue.toFixed(2);
    this.paymentAmountEdited = false;
    this.keypadInputStarted = false;
    this.paymentComplete = false;
  }

  protected async toggleAvailability(item: MenuItem): Promise<void> {
    if (!this.canManageMenu) {
      return;
    }

    try {
      await this.menuCatalog.toggleAvailability(item.id);
      this.backendError.set('');
    } catch (error) {
      this.showBackendError(error);
    }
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

  protected async saveItem(): Promise<void> {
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

    try {
      await this.menuCatalog.save({ ...this.draft, name, description }, this.editingItemId);
      this.backendError.set('');
    } catch (error) {
      this.showBackendError(error);
      return;
    }

    this.activeCategory = 'Todos';
    this.closeModal();
  }

  protected async deleteItem(item: MenuItem): Promise<void> {
    if (!this.canManageMenu) {
      return;
    }

    if (window.confirm(`¿Eliminar "${item.name}" del menú?`)) {
      try {
        await this.menuCatalog.delete(item.id);
        this.backendError.set('');
      } catch (error) {
        this.showBackendError(error);
      }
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

  private showBackendError(error: unknown): void {
    this.backendError.set(supabaseErrorMessage(error));
  }
}
