import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MenuCatalogService, MenuItem } from '../menu/menu-catalog.service';
import { EstadoPedido, ItemPedido, Pedido } from '../orders/orders.models';
import { OrdersStore } from '../orders/orders.store';
import { PersonalService } from '../personal/personal.service';
import { supabaseErrorMessage } from '../supabase/supabase-rest.service';
import { MesasFirebaseSyncService } from './mesas-firebase-sync.service';
import { EstadoMesa, Mesa, Reservacion, ZonaMesa } from './mesas.models';
import { MesasService } from './mesas.service';

type FiltroZona = 'todas' | ZonaMesa;

const FALLBACK_DISH_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'%3E%3Crect width='120' height='120' fill='%23f4ede7'/%3E%3Ccircle cx='60' cy='60' r='26' fill='%23fff' stroke='%23e5b7a7' stroke-width='3'/%3E%3Cpath d='M52 48v24m8-24v24m8-24v24' stroke='%23fb7958' stroke-width='3' stroke-linecap='round'/%3E%3C/svg%3E";

@Component({
  selector: 'app-mesas',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './mesas.html',
})
export class Mesas {
  private readonly mesasService = inject(MesasService);
  private readonly personalService = inject(PersonalService);
  private readonly menuCatalog = inject(MenuCatalogService);
  private readonly ordersStore = inject(OrdersStore);
  private readonly firestoreSync = inject(MesasFirebaseSyncService);
  private readonly router = inject(Router);

  protected readonly mesas = this.mesasService.mesas;
  protected readonly catalogItems = this.menuCatalog.items;
  protected readonly meseros = computed(() =>
    this.personalService.meseros().filter((mesero) => mesero.activo),
  );
  protected readonly filtroZona = signal<FiltroZona>('todas');
  private readonly mesaSeleccionadaId = signal<string | null>(null);
  protected readonly mesaSeleccionada = computed(
    () => this.mesas().find((mesa) => mesa.id === this.mesaSeleccionadaId()) ?? null,
  );
  protected readonly pedidoSeleccionado = computed(() => {
    const mesa = this.mesaSeleccionada();
    return mesa ? this.ordersStore.pedidoParaMesa(mesa.id) ?? null : null;
  });
  protected readonly pedidoModalAbierto = signal(false);
  protected readonly pedidoBusqueda = signal('');
  protected readonly pedidoCategoria = signal('Todos');
  protected readonly enviandoPedido = signal(false);
  protected readonly categoriasPedido = [
    'Todos',
    'Hamburguesas',
    'Pizzas',
    'Acompañamientos',
    'Bebidas',
    'Postres',
  ] as const;
  protected readonly quickExtras = ['Queso extra', 'Tocino', 'Aguacate', 'Aderezo aparte'];
  protected readonly quickExclusions = ['Cebolla', 'Tomate', 'Pepinillos', 'Picante'];
  protected readonly itemsBorrador = signal<Record<string, {
    cantidad: number;
    extras: string;
    sin: string;
    nota: string;
  }>>({});
  protected readonly catalogFiltrado = computed(() => {
    const consulta = this.pedidoBusqueda().trim().toLocaleLowerCase('es-MX');
    const categoria = this.pedidoCategoria();
    return this.catalogItems()
      .filter((item) => {
        const matchCat = categoria === 'Todos' || item.category === categoria;
        const matchQuery =
          !consulta ||
          item.name.toLocaleLowerCase('es-MX').includes(consulta) ||
          item.description.toLocaleLowerCase('es-MX').includes(consulta);
        return matchCat && matchQuery;
      })
      .sort((a, b) => Number(b.available) - Number(a.available));
  });
  protected readonly itemsSeleccionados = computed(() => {
    const drafts = this.itemsBorrador();
    return this.catalogItems().flatMap((item) => {
      const draft = drafts[item.id];
      if (!item.available || !draft || draft.cantidad < 1) {
        return [];
      }
      return [
        {
          item,
          cantidad: draft.cantidad,
          extras: this.modificadores(draft.extras),
          sin: this.modificadores(draft.sin),
          nota: draft.nota.trim(),
          subtotal: item.price * draft.cantidad,
        },
      ];
    });
  });
  protected readonly cantidadBorrador = computed(() =>
    this.itemsSeleccionados().reduce((sum, entry) => sum + entry.cantidad, 0),
  );
  protected readonly totalBorrador = computed(() =>
    this.itemsSeleccionados().reduce((sum, entry) => sum + entry.subtotal, 0),
  );
  protected readonly meseroIdSeleccionado = signal('');
  protected readonly mensajeGuardado = signal('');
  protected readonly error = signal('');
  protected readonly busquedaReservacion = signal('');
  protected readonly reservacionSeleccionada = computed(() => {
    const mesa = this.mesaSeleccionada();
    return mesa ? (this.mesasService.obtenerReservacion(mesa.id)() ?? null) : null;
  });
  protected readonly mesasCoincidentes = computed(() => {
    const consulta = this.busquedaReservacion().trim().toLocaleLowerCase('es-MX');
    const telefono = consulta.replace(/\D/g, '');

    if (!consulta) {
      return [];
    }

    return this.mesas().filter((mesa) => {
      if (mesa.estado !== 'reservada') {
        return false;
      }

      const reservacion = this.mesasService.obtenerReservacion(mesa.id)();
      if (!reservacion) {
        return false;
      }

      return (
        reservacion.cliente.toLocaleLowerCase('es-MX').includes(consulta) ||
        (telefono.length > 0 && reservacion.telefono.replace(/\D/g, '').includes(telefono))
      );
    });
  });
  protected readonly mesasFiltradas = computed(() =>
    this.mesas().filter((mesa) => this.filtroZona() === 'todas' || mesa.zona === this.filtroZona()),
  );
  protected readonly mesasActivas = computed(
    () => this.mesas().filter((mesa) => mesa.estado === 'ocupada').length,
  );
  protected readonly mesasOcupadas = this.mesasActivas;
  protected readonly opcionesZona: { id: FiltroZona; etiqueta: string }[] = [
    { id: 'todas', etiqueta: 'Todas' },
    { id: 'salon', etiqueta: 'Salón principal' },
    { id: 'terraza', etiqueta: 'Terraza' },
    { id: 'barra', etiqueta: 'Barra' },
  ];
  protected readonly reservacionForm = new FormGroup({
    cliente: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    telefono: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    personas: new FormControl(2, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1)],
    }),
    fechaHora: new FormControl(this.fechaSugerida(), {
      nonNullable: true,
      validators: [Validators.required],
    }),
    notas: new FormControl('', { nonNullable: true }),
  });

  constructor() {
    void this.cargarDatos();
  }

  protected seleccionarZona(zona: FiltroZona): void {
    this.filtroZona.set(zona);
  }

  protected actualizarBusquedaReservacion(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }

    const consulta = event.target.value;
    this.busquedaReservacion.set(consulta);
    const texto = consulta.trim().toLocaleLowerCase('es-MX');
    const telefono = texto.replace(/\D/g, '');
    const coincidenciaExacta = this.mesas().find((mesa) => {
      if (mesa.estado !== 'reservada') {
        return false;
      }

      const reservacion = this.mesasService.obtenerReservacion(mesa.id)();
      return (
        reservacion !== undefined &&
        (reservacion.cliente.toLocaleLowerCase('es-MX') === texto ||
          (telefono.length > 0 && reservacion.telefono.replace(/\D/g, '') === telefono))
      );
    });

    if (coincidenciaExacta) {
      this.filtroZona.set('todas');
      this.seleccionarMesa(coincidenciaExacta);
    }
  }

  protected limpiarBusquedaReservacion(): void {
    this.busquedaReservacion.set('');
  }

  protected mesaCoincideBusqueda(mesa: Mesa): boolean {
    const consulta = this.busquedaReservacion().trim();
    return !consulta || this.mesasCoincidentes().some((coincidencia) => coincidencia.id === mesa.id);
  }

  protected nuevaReservacion(): void {
    const mesaDisponible = this.mesas().find((mesa) => mesa.estado === 'disponible');
    if (!mesaDisponible) {
      this.mensajeGuardado.set('No hay mesas disponibles para reservar.');
      return;
    }

    this.filtroZona.set('todas');
    this.seleccionarMesa(mesaDisponible);
  }

  protected seleccionarMesa(mesa: Mesa): void {
    this.mesaSeleccionadaId.set(mesa.id);
    this.meseroIdSeleccionado.set(mesa.meseroId ?? '');
    const reservacion = this.mesasService.obtenerReservacion(mesa.id)();
    this.reservacionForm.reset(
      reservacion
        ? {
            cliente: reservacion.cliente,
            telefono: reservacion.telefono,
            personas: reservacion.personas,
            fechaHora: reservacion.fechaHora,
            notas: reservacion.notas,
          }
        : {
            cliente: '',
            telefono: '',
            personas: mesa.capacidad,
            fechaHora: this.fechaSugerida(),
            notas: '',
          },
    );
    this.mensajeGuardado.set('');
  }

  protected async guardarReservacion(): Promise<void> {
    const mesa = this.mesaSeleccionada();
    if (!mesa || this.reservacionForm.invalid) {
      this.reservacionForm.markAllAsTouched();
      return;
    }

    const datos = this.reservacionForm.getRawValue();
    const reservacion: Reservacion = {
      id: '',
      mesaId: mesa.id,
      cliente: datos.cliente.trim(),
      telefono: datos.telefono.trim(),
      personas: datos.personas,
      fechaHora: datos.fechaHora,
      notas: datos.notas.trim(),
    };
    try {
      await this.mesasService.guardarReservacion(reservacion);
      const mesaActualizada = this.mesas().find((item) => item.id === mesa.id) ?? mesa;
      void this.firestoreSync.syncMesaEstado(mesaActualizada, {
        meseroNombre: this.nombreMeseroMesa(mesaActualizada),
        reservacion: this.mesasService.obtenerReservacion(mesa.id)(),
        pedido: this.pedidoPara(mesaActualizada),
      });
      this.error.set('');
      this.mensajeGuardado.set('Reservación guardada correctamente.');
    } catch (error) {
      this.mostrarError(error);
    }
  }

  protected async asignarMesero(): Promise<void> {
    const mesa = this.mesaSeleccionada();
    const meseroId = this.meseroIdSeleccionado();
    if (!mesa || !meseroId || !this.meseros().some((mesero) => mesero.id === meseroId)) {
      return;
    }

    try {
      await this.mesasService.asignarMesero(mesa.id, meseroId);
      const mesaActualizada = this.mesas().find((item) => item.id === mesa.id) ?? mesa;
      void this.firestoreSync.syncMesaEstado(mesaActualizada, {
        meseroNombre: this.nombreMeseroMesa(mesaActualizada),
        reservacion: this.mesasService.obtenerReservacion(mesa.id)(),
        pedido: this.pedidoPara(mesaActualizada),
      });
      this.error.set('');
      this.mensajeGuardado.set('Mesero asignado correctamente.');
    } catch (error) {
      this.mostrarError(error);
    }
  }

  protected meseroAsignadoInactivo(mesa: Mesa): boolean {
    return Boolean(mesa.meseroId && !this.meseros().some((mesero) => mesero.id === mesa.meseroId));
  }

  protected seleccionarMesero(event: Event): void {
    if (event.target instanceof HTMLSelectElement) {
      this.meseroIdSeleccionado.set(event.target.value);
    }
  }

  protected async cambiarEstado(): Promise<void> {
    const mesa = this.mesaSeleccionada();
    if (mesa) {
      try {
        await this.mesasService.cambiarEstadoMesa(mesa.id);
        const mesaActualizada = this.mesas().find((item) => item.id === mesa.id) ?? mesa;
        void this.firestoreSync.syncMesaEstado(mesaActualizada, {
          meseroNombre: this.nombreMeseroMesa(mesaActualizada),
          pedido: this.pedidoPara(mesaActualizada),
        });
        this.error.set('');
      } catch (error) {
        this.mostrarError(error);
      }
    }
  }

  protected async confirmarLlegada(): Promise<void> {
    const mesa = this.mesaSeleccionada();
    if (!mesa) {
      return;
    }

    try {
      await this.mesasService.confirmarLlegada(mesa.id);
      const mesaActualizada = this.mesas().find((item) => item.id === mesa.id) ?? mesa;
      void this.firestoreSync.syncMesaEstado(mesaActualizada, {
        meseroNombre: this.nombreMeseroMesa(mesaActualizada),
        pedido: this.pedidoPara(mesaActualizada),
      });
      this.error.set('');
      this.mensajeGuardado.set('Llegada confirmada. La mesa está ocupada y lista para vincular un pedido.');
    } catch (error) {
      this.mostrarError(error);
    }
  }

  protected async liberarMesa(): Promise<void> {
    const mesa = this.mesaSeleccionada();
    if (mesa) {
      try {
        await this.mesasService.liberarMesa(mesa.id);
        const mesaActualizada = this.mesas().find((item) => item.id === mesa.id) ?? mesa;
        void this.firestoreSync.syncMesaEstado(mesaActualizada);
        this.error.set('');
        this.mensajeGuardado.set('La mesa quedó disponible.');
      } catch (error) {
        this.mostrarError(error);
      }
    }
  }

  protected abrirPedido(): void {
    const mesa = this.mesaSeleccionada();
    if (!mesa) {
      return;
    }

    this.itemsBorrador.set({});
    this.pedidoBusqueda.set('');
    this.pedidoCategoria.set('Todos');
    this.meseroIdSeleccionado.set(mesa.meseroId ?? '');
    this.pedidoModalAbierto.set(true);
  }

  protected actualizarBusquedaPedido(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.pedidoBusqueda.set(event.target.value);
    }
  }

  protected limpiarFiltrosPedido(): void {
    this.pedidoBusqueda.set('');
    this.pedidoCategoria.set('Todos');
  }

  protected cambiarCantidadBorrador(itemId: string, delta: number): void {
    const actual = this.itemsBorrador()[itemId] ?? {
      cantidad: 0,
      extras: '',
      sin: '',
      nota: '',
    };
    const siguiente = Math.max(0, actual.cantidad + delta);
    this.itemsBorrador.update((items) => ({
      ...items,
      [itemId]: { ...actual, cantidad: siguiente },
    }));
  }

  protected limpiarItemBorrador(itemId: string): void {
    this.itemsBorrador.update((items) => {
      const next = { ...items };
      delete next[itemId];
      return next;
    });
  }

  protected categoriaPedidoCount(categoria: string): number {
    if (categoria === 'Todos') {
      return this.catalogItems().length;
    }
    return this.catalogItems().filter((item) => item.category === categoria).length;
  }

  protected tieneModificadorRapido(
    item: MenuItem,
    campo: 'extras' | 'sin',
    valor: string,
  ): boolean {
    const lista = this.modificadores(this.datosBorrador(item)[campo]).map((v) =>
      v.toLocaleLowerCase('es-MX'),
    );
    return lista.includes(valor.toLocaleLowerCase('es-MX'));
  }

  protected toggleModificadorRapido(
    itemId: string,
    campo: 'extras' | 'sin',
    valor: string,
  ): void {
    const actual = this.itemsBorrador()[itemId] ?? {
      cantidad: 1,
      extras: '',
      sin: '',
      nota: '',
    };
    const lista = this.modificadores(actual[campo]);
    const existe = lista.some((v) => v.toLocaleLowerCase('es-MX') === valor.toLocaleLowerCase('es-MX'));
    const nuevaLista = existe
      ? lista.filter((v) => v.toLocaleLowerCase('es-MX') !== valor.toLocaleLowerCase('es-MX'))
      : [...lista, valor];

    this.itemsBorrador.update((items) => ({
      ...items,
      [itemId]: { ...actual, [campo]: nuevaLista.join(', ') },
    }));
  }

  protected nombreMeseroMesa(mesa: Mesa): string | null {
    if (!mesa.meseroId) {
      return null;
    }
    return this.personalService.meseros().find((m) => m.id === mesa.meseroId)?.nombre ?? null;
  }

  protected dishImageSrc(url: string): string {
    return url.trim() || FALLBACK_DISH_IMAGE;
  }

  protected onMenuImageError(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLImageElement && target.src !== FALLBACK_DISH_IMAGE) {
      target.src = FALLBACK_DISH_IMAGE;
    }
  }

  protected pedidoPara(mesa: Mesa): Pedido | undefined {
    return this.ordersStore.pedidoParaMesa(mesa.id);
  }

  protected datosBorrador(item: MenuItem): {
    cantidad: number;
    extras: string;
    sin: string;
    nota: string;
  } {
    return this.itemsBorrador()[item.id] ?? { cantidad: 0, extras: '', sin: '', nota: '' };
  }

  protected actualizarBorrador(
    itemId: string,
    campo: 'cantidad' | 'extras' | 'sin' | 'nota',
    event: Event,
  ): void {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
      return;
    }

    const actual = this.itemsBorrador()[itemId] ?? {
      cantidad: 0,
      extras: '',
      sin: '',
      nota: '',
    };
    const cantidad = Number(target.value);
    const value =
      campo === 'cantidad'
        ? Number.isFinite(cantidad)
          ? Math.max(0, Math.floor(cantidad))
          : 0
        : target.value;
    this.itemsBorrador.update((items) => ({
      ...items,
      [itemId]: { ...actual, [campo]: value },
    }));
  }

  protected async enviarACocina(): Promise<void> {
    const mesa = this.mesaSeleccionada();
    if (!mesa || this.enviandoPedido()) {
      return;
    }

    const items: ItemPedido[] = this.itemsSeleccionados().map((entry) => ({
      id: '',
      nombre: entry.item.name,
      cantidad: entry.cantidad,
      precio: entry.item.price,
      extras: entry.extras,
      sin: entry.sin,
      nota: entry.nota,
    }));

    if (!items.length) {
      this.mensajeGuardado.set('Selecciona al menos un platillo disponible.');
      return;
    }

    this.enviandoPedido.set(true);
    try {
      const meseroId = this.meseroIdSeleccionado();
      if (
        meseroId &&
        meseroId !== mesa.meseroId &&
        this.meseros().some((mesero) => mesero.id === meseroId)
      ) {
        await this.mesasService.asignarMesero(mesa.id, meseroId);
      }

      const mesaParaPedido = this.mesas().find((item) => item.id === mesa.id) ?? mesa;
      const pedido = await this.ordersStore.agregarItems(mesaParaPedido, items);
      const mesaActualizada = this.mesas().find((item) => item.id === mesa.id) ?? mesaParaPedido;
      const meseroNombre = this.nombreMeseroMesa(mesaActualizada);
      const synced = await this.firestoreSync.syncPedidoEnFirestore(
        mesaActualizada,
        pedido,
        meseroNombre,
      );

      this.pedidoModalAbierto.set(false);
      this.error.set('');
      this.mensajeGuardado.set(
        synced
          ? `Pedido ${pedido.folio} enviado a cocina y sincronizado en vivo.`
          : `Pedido ${pedido.folio} guardado en Supabase y enviado a cocina.`,
      );
    } catch (error) {
      this.mostrarError(error);
    } finally {
      this.enviandoPedido.set(false);
    }
  }

  protected cerrarPedidoModal(): void {
    this.pedidoModalAbierto.set(false);
  }

  protected irACobrar(): void {
    const pedido = this.pedidoSeleccionado();
    if (!pedido) {
      return;
    }

    this.ordersStore.seleccionarParaCobrar(pedido.id);
    void this.router.navigateByUrl('/pedidos');
  }

  protected totalPedido(pedido: Pedido): number {
    return pedido.items.reduce((total, item) => total + item.cantidad * item.precio, 0);
  }

  protected formatoMoneda(amount: number): string {
    return new Intl.NumberFormat('es-MX', {
      currency: 'MXN',
      currencyDisplay: 'narrowSymbol',
      maximumFractionDigits: 2,
      minimumFractionDigits: 2,
      style: 'currency',
    }).format(amount);
  }

  protected resumenPedido(pedido: Pedido): string {
    return pedido.items.map((item) => `${item.cantidad} ${item.nombre}`).join(' · ');
  }

  private modificadores(value: string): string[] {
    return value.split(',').map((item) => item.trim()).filter(Boolean);
  }

  protected nombreZona(zona: ZonaMesa): string {
    const nombres: Record<ZonaMesa, string> = {
      salon: 'Salón principal',
      terraza: 'Terraza',
      barra: 'Barra',
    };
    return nombres[zona];
  }

  protected estadoPedidoVisible(estado: EstadoPedido): string {
    const nombres: Record<EstadoPedido, string> = {
      pendiente: 'Pendiente',
      en_preparacion: 'En preparación',
      listo: 'Listo',
      pagado: 'Pagado',
    };
    return nombres[estado];
  }

  protected textoEstado(estado: EstadoMesa): string {
    const nombres: Record<EstadoMesa, string> = {
      disponible: 'Disponible',
      ocupada: 'Ocupada',
      reservada: 'Reservada',
    };
    return nombres[estado];
  }

  protected horaVisible(hora?: string): string {
    if (!hora) {
      return '';
    }
    const [horaTexto = '0', minutos = '00'] = hora.split(':');
    const horaNumero = Number(horaTexto);
    return `${horaNumero % 12 || 12}:${minutos} ${horaNumero >= 12 ? 'PM' : 'AM'}`;
  }

  private fechaSugerida(): string {
    const fecha = new Date();
    fecha.setMinutes(fecha.getMinutes() - fecha.getTimezoneOffset());
    return fecha.toISOString().slice(0, 16);
  }

  private async cargarDatos(): Promise<void> {
    try {
      await Promise.all([
        this.personalService.load(),
        this.menuCatalog.load(),
        this.mesasService.load(),
        this.ordersStore.load(),
      ]);
    } catch (error) {
      this.mostrarError(error);
    }
  }

  private mostrarError(error: unknown): void {
    this.error.set(supabaseErrorMessage(error));
    this.mensajeGuardado.set('');
  }
}
