import { Timestamp } from 'firebase/firestore';

export type FirestoreFecha = Timestamp | string | null;

export type EstadoCocina = 'pendiente' | 'en_preparacion' | 'listo' | 'despachado';

export type EstadoMesaVisual = 'disponible' | 'ocupada' | 'reservada';

export type ZonaMesaVivo = 'Salón principal' | 'Terraza' | 'Barra';

export interface MenuItem {
  id: string;
  nombre: string;
  categoria: string;
  precio: number;
  descripcion: string;
  imagenUrl: string;
  disponible: boolean;
  extrasDisponibles: string[];
  ordenVisual: number;
  actualizadoEn: FirestoreFecha;
}

export type MenuItemInput = Omit<MenuItem, 'id' | 'actualizadoEn'>;

export interface CocinaItem {
  menuItemId: string;
  nombre: string;
  cantidad: number;
  extras: string[];
  nota: string;
}

export interface CocinaOrden {
  id: string;
  folio: string;
  pedidoSqlId: string;
  mesaNumero: number;
  mesaEtiqueta: string;
  estadoCocina: EstadoCocina;
  creadoEn: FirestoreFecha;
  iniciadoEn: FirestoreFecha;
  listoEn: FirestoreFecha;
  despachadoEn: FirestoreFecha;
  atrasado: boolean;
  items: CocinaItem[];
}

export interface ReservacionResumen {
  reservacionId?: string;
  cliente: string;
  personas: number;
  hora: string;
  notas?: string;
}

export interface PedidoActivoResumen {
  pedidoSqlId: string;
  folio: string;
  total: number;
  estado: string;
  cantidadItems: number;
}

export interface MesaEstadoVivo {
  id: string;
  mesaSqlId: string;
  numeroMesa: number;
  zona: ZonaMesaVivo;
  capacidad: number;
  estadoVisual: EstadoMesaVisual;
  ocupadaDesde: FirestoreFecha;
  meseroNombre: string | null;
  reservacionResumen: ReservacionResumen | null;
  pedidoActivoResumen: PedidoActivoResumen | null;
  actualizadoEn: FirestoreFecha;
}
