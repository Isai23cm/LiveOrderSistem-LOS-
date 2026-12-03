export type EstadoPedido = 'pendiente' | 'en_preparacion' | 'listo' | 'pagado';

export interface ItemPedido {
  id: string;
  nombre: string;
  cantidad: number;
  precio: number;
  extras: string[];
  sin: string[];
  nota: string;
}

export interface Pedido {
  id: string;
  numero: number;
  folio: string;
  mesaId: string;
  mesaNombre: string;
  estado: EstadoPedido;
  items: ItemPedido[];
  minutosTranscurridos: number;
  despachado: boolean;
  creadoEn: string;
}
