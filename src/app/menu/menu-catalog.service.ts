import { Injectable, Signal, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SupabaseRestService } from '../supabase/supabase-rest.service';

export type MenuCategory = 'Hamburguesas' | 'Pizzas' | 'Acompañamientos' | 'Bebidas' | 'Postres';

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: MenuCategory;
  image: string;
  available: boolean;
}

export interface MenuItemDraft {
  name: string;
  description: string;
  price: number;
  category: MenuCategory;
  image: string;
}

interface MenuItemRow {
  id: string;
  nombre: string;
  descripcion: string;
  precio: number;
  categoria: MenuCategory;
  imagen_url: string;
  disponible: boolean;
}

@Injectable({ providedIn: 'root' })
export class MenuCatalogService {
  private readonly rest = inject(SupabaseRestService);
  private readonly state = signal<MenuItem[]>([]);
  readonly items: Signal<MenuItem[]> = this.state.asReadonly();

  async load(): Promise<void> {
    const rows = await firstValueFrom(this.rest.select<MenuItemRow>('menu_items'));
    this.state.set(rows.map((row) => this.fromRow(row)));
  }

  async toggleAvailability(itemId: string): Promise<void> {
    const item = this.findItem(itemId);
    const rows = await firstValueFrom(
      this.rest.update<MenuItemRow>(
        'menu_items',
        { id: itemId },
        { disponible: !item.available },
      ),
    );
    this.replaceFromResponse(itemId, rows);
  }

  async save(draft: MenuItemDraft, itemId: string | null): Promise<void> {
    const values = {
      nombre: draft.name,
      descripcion: draft.description,
      precio: draft.price,
      categoria: draft.category,
      imagen_url: draft.image,
    };
    const rows = itemId === null
      ? await firstValueFrom(
          this.rest.insert<MenuItemRow, typeof values>('menu_items', values),
        )
      : await firstValueFrom(
          this.rest.update<MenuItemRow>('menu_items', { id: itemId }, values),
        );
    if (itemId === null) {
      const created = rows[0];
      if (!created) {
        throw new Error('Supabase no devolvió el platillo creado.');
      }
      this.state.update((items) => [this.fromRow(created), ...items]);
    } else {
      this.replaceFromResponse(itemId, rows);
    }
  }

  async delete(itemId: string): Promise<void> {
    await firstValueFrom(this.rest.delete('menu_items', { id: itemId }));
    this.state.update((items) => items.filter((item) => item.id !== itemId));
  }

  private replaceFromResponse(itemId: string, rows: MenuItemRow[]): void {
    const updated = rows[0];
    if (!updated) {
      throw new Error(`No se encontró el platillo "${itemId}" en Supabase.`);
    }
    this.state.update((items) =>
      items.map((item) => (item.id === itemId ? this.fromRow(updated) : item)),
    );
  }

  private findItem(itemId: string): MenuItem {
    const item = this.state().find((candidate) => candidate.id === itemId);
    if (!item) {
      throw new Error(`No se encontró el platillo "${itemId}".`);
    }
    return item;
  }

  private fromRow(row: MenuItemRow): MenuItem {
    return {
      id: row.id,
      name: row.nombre,
      description: row.descripcion,
      price: Number(row.precio),
      category: row.categoria,
      image: row.imagen_url,
      available: row.disponible,
    };
  }
}
