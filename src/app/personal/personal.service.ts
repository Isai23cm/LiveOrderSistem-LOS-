import { Injectable, Signal, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SupabaseRestService } from '../supabase/supabase-rest.service';
import { DatosMesero, Mesero } from './personal.models';

interface PersonalRow {
  id: string;
  nombre: string;
  rol: string;
  avatar_url: string | null;
  activo: boolean;
}

@Injectable({ providedIn: 'root' })
export class PersonalService {
  private readonly rest = inject(SupabaseRestService);
  private readonly estadoMeseros = signal<Mesero[]>([]);
  readonly meseros: Signal<Mesero[]> = this.estadoMeseros.asReadonly();

  async load(): Promise<void> {
    const rows = await firstValueFrom(
      this.rest.select<PersonalRow>('personal', { rol: 'mesero' }),
    );
    this.estadoMeseros.set(rows.map((row) => this.fromRow(row)));
  }

  async agregar(datos: DatosMesero): Promise<void> {
    const nombre = this.normalizarDatos(datos).nombre;
    const rows = await firstValueFrom(
      this.rest.insert<PersonalRow, Omit<PersonalRow, 'id'>>('personal', {
        nombre,
        rol: 'mesero',
        avatar_url: datos.avatarUrl.trim() || null,
        activo: true,
      }),
    );
    const row = rows[0];
    if (!row) {
      throw new Error('Supabase no devolvió el mesero creado.');
    }
    this.estadoMeseros.update((meseros) => [...meseros, this.fromRow(row)]);
  }

  async editar(id: string, datos: DatosMesero): Promise<void> {
    const normalized = this.normalizarDatos(datos);
    const rows = await firstValueFrom(
      this.rest.update<PersonalRow>(
        'personal',
        { id },
        { nombre: normalized.nombre, avatar_url: normalized.avatarUrl || null },
      ),
    );
    this.replaceFromResponse(id, rows);
  }

  async activar(id: string): Promise<void> {
    await this.setActivo(id, true);
  }

  async desactivar(id: string): Promise<void> {
    await this.setActivo(id, false);
  }

  private async setActivo(id: string, activo: boolean): Promise<void> {
    const rows = await firstValueFrom(
      this.rest.update<PersonalRow>('personal', { id }, { activo }),
    );
    this.replaceFromResponse(id, rows);
  }

  private normalizarDatos(datos: DatosMesero): DatosMesero {
    const nombre = datos.nombre.trim();
    if (!nombre) {
      throw new Error('El nombre del mesero es obligatorio.');
    }
    return { nombre, avatarUrl: datos.avatarUrl.trim() };
  }

  private replaceFromResponse(id: string, rows: PersonalRow[]): void {
    const row = rows[0];
    if (!row) {
      throw new Error(`No se encontró el mesero "${id}" en Supabase.`);
    }
    const updated = this.fromRow(row);
    this.estadoMeseros.update((meseros) =>
      meseros.map((mesero) => (mesero.id === id ? updated : mesero)),
    );
  }

  private fromRow(row: PersonalRow): Mesero {
    return {
      id: row.id,
      nombre: row.nombre,
      activo: row.activo,
      avatarUrl: row.avatar_url ?? '',
    };
  }
}
