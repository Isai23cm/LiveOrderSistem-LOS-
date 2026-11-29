import { Injectable, Signal, signal } from '@angular/core';

export type MenuCategory = 'Hamburguesas' | 'Pizzas' | 'Acompañamientos' | 'Bebidas' | 'Postres';

export interface MenuItem {
  id: number;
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

@Injectable({ providedIn: 'root' })
export class MenuCatalogService {
  private readonly state = signal<MenuItem[]>([
    {
      id: 1,
      name: 'Hamburguesa doble con queso',
      description: 'Doble carne a la parrilla con queso cheddar, lechuga y salsa de la casa.',
      price: 12.99,
      category: 'Hamburguesas',
      image:
        'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85',
      available: true,
    },
    {
      id: 2,
      name: 'Hamburguesa Smash clásica',
      description: 'Carne smash con queso americano, pepinillos y cebolla en pan brioche.',
      price: 10.5,
      category: 'Hamburguesas',
      image:
        'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=900&q=85',
      available: true,
    },
    {
      id: 3,
      name: 'Hamburguesa BBQ con tocino',
      description: 'Carne a la parrilla, tocino crujiente, queso y salsa BBQ ahumada.',
      price: 13.75,
      category: 'Hamburguesas',
      image:
        'https://images.unsplash.com/photo-1572802419224-296b0aeee0d9?auto=format&fit=crop&w=900&q=85',
      available: true,
    },
    {
      id: 4,
      name: 'Hamburguesa de champiñones y queso suizo',
      description: 'Champiñones salteados, queso suizo y cebolla caramelizada.',
      price: 12.25,
      category: 'Hamburguesas',
      image:
        'https://images.unsplash.com/photo-1603064752734-4c48eff53d05?auto=format&fit=crop&w=900&q=85',
      available: false,
    },
    {
      id: 5,
      name: 'Pizza margarita',
      description: 'Salsa de tomate, mozzarella fresca, albahaca y aceite de oliva.',
      price: 14,
      category: 'Pizzas',
      image:
        'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=900&q=85',
      available: true,
    },
    {
      id: 6,
      name: 'Papas trufadas con parmesano',
      description: 'Papas crujientes con aceite de trufa, parmesano y perejil.',
      price: 7.5,
      category: 'Acompañamientos',
      image:
        'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=900&q=85',
      available: true,
    },
    {
      id: 7,
      name: 'Latte de vainilla helado',
      description: 'Espresso con leche fría y un toque de vainilla.',
      price: 5.25,
      category: 'Bebidas',
      image:
        'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=900&q=85',
      available: true,
    },
    {
      id: 8,
      name: 'Pastel de chocolate',
      description: 'Pastel húmedo de chocolate con ganache y cacao.',
      price: 8,
      category: 'Postres',
      image:
        'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=900&q=85',
      available: false,
    },
  ]);
  readonly items: Signal<MenuItem[]> = this.state.asReadonly();
  private nextId = 9;

  toggleAvailability(itemId: number): void {
    const item = this.findItem(itemId);
    this.state.update((items) =>
      items.map((current) =>
        current.id === item.id ? { ...current, available: !current.available } : current,
      ),
    );
  }

  save(draft: MenuItemDraft, itemId: number | null): void {
    if (itemId === null) {
      this.state.update((items) => [
        { ...draft, id: this.nextId++, available: true },
        ...items,
      ]);
      return;
    }

    this.findItem(itemId);
    this.state.update((items) =>
      items.map((item) => (item.id === itemId ? { ...item, ...draft } : item)),
    );
  }

  delete(itemId: number): void {
    this.findItem(itemId);
    this.state.update((items) => items.filter((item) => item.id !== itemId));
  }

  private findItem(itemId: number): MenuItem {
    const item = this.state().find((candidate) => candidate.id === itemId);
    if (!item) {
      throw new Error(`No se encontró el platillo "${itemId}".`);
    }
    return item;
  }
}
