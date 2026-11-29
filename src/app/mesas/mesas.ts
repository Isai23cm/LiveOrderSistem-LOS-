import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MenuCatalogService, MenuItem } from '../menu/menu-catalog.service';
import { EstadoPedido, ItemPedido, Pedido } from '../orders/orders.models';
import { OrdersStore } from '../orders/orders.store';
import { PersonalService } from '../personal/personal.service';
import { EstadoMesa, Mesa, Reservacion, ZonaMesa } from './mesas.models';
import { MesasService } from './mesas.service';

type FiltroZona = 'todas' | ZonaMesa;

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
  protected readonly itemsBorrador = signal<Record<number, {
    cantidad: number;
    extras: string;
    sin: string;
    nota: string;
  }>>({});
  protected readonly meseroIdSeleccionado = signal('');
  protected readonly mensajeGuardado = signal('');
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

  protected guardarReservacion(): void {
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
    this.mesasService.guardarReservacion(reservacion);
    this.mensajeGuardado.set('Reservación guardada correctamente.');
  }

  protected asignarMesero(): void {
    const mesa = this.mesaSeleccionada();
    const meseroId = this.meseroIdSeleccionado();
    if (!mesa || !meseroId || !this.meseros().some((mesero) => mesero.id === meseroId)) {
      return;
    }

    this.mesasService.asignarMesero(mesa.id, meseroId);
    this.mensajeGuardado.set('Mesero asignado correctamente.');
  }

  protected meseroAsignadoInactivo(mesa: Mesa): boolean {
    return Boolean(mesa.meseroId && !this.meseros().some((mesero) => mesero.id === mesa.meseroId));
  }

  protected seleccionarMesero(event: Event): void {
    if (event.target instanceof HTMLSelectElement) {
      this.meseroIdSeleccionado.set(event.target.value);
    }
  }

  protected cambiarEstado(): void {
    const mesa = this.mesaSeleccionada();
    if (mesa) {
      this.mesasService.cambiarEstadoMesa(mesa.id);
    }
  }

  protected confirmarLlegada(): void {
    const mesa = this.mesaSeleccionada();
    if (!mesa) {
      return;
    }

    this.mesasService.confirmarLlegada(mesa.id);
    this.mensajeGuardado.set('Llegada confirmada. La mesa está ocupada y lista para vincular un pedido.');
  }

  protected liberarMesa(): void {
    const mesa = this.mesaSeleccionada();
    if (mesa) {
      this.mesasService.liberarMesa(mesa.id);
      this.seleccionarMesa({
        ...mesa,
        estado: 'disponible',
        pedidoId: undefined,
        meseroId: undefined,
        horaReservacion: undefined,
        minutosOcupada: undefined,
      });
      this.mensajeGuardado.set('La mesa quedó disponible.');
    }
  }

  protected abrirPedido(): void {
    const mesa = this.mesaSeleccionada();
    if (!mesa) {
      return;
    }

    this.itemsBorrador.set({});
    this.pedidoModalAbierto.set(true);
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
    itemId: number,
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

  protected enviarACocina(): void {
    const mesa = this.mesaSeleccionada();
    if (!mesa) {
      return;
    }

    const items: ItemPedido[] = this.catalogItems()
      .filter((item) => item.available)
      .flatMap((item) => {
        const draft = this.datosBorrador(item);
        if (draft.cantidad < 1) {
          return [];
        }

        return [{
          id: '',
          nombre: item.name,
          cantidad: draft.cantidad,
          precio: item.price,
          extras: this.modificadores(draft.extras),
          sin: this.modificadores(draft.sin),
          nota: draft.nota.trim(),
        }];
      });

    if (!items.length) {
      this.mensajeGuardado.set('Selecciona al menos un platillo disponible.');
      return;
    }

    this.ordersStore.agregarItems(mesa, items);
    this.pedidoModalAbierto.set(false);
    this.mensajeGuardado.set('Pedido enviado a cocina.');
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

  protected estadoSiguiente(estado: EstadoMesa): string {
    const nombres: Record<EstadoMesa, string> = {
      disponible: 'ocupada',
      ocupada: 'reservada',
      reservada: 'disponible',
    };
    return nombres[estado];
  }

  private fechaSugerida(): string {
    const fecha = new Date();
    fecha.setMinutes(fecha.getMinutes() - fecha.getTimezoneOffset());
    return fecha.toISOString().slice(0, 16);
  }
}
