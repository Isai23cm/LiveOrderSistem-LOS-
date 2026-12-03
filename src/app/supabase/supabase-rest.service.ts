import {
  HttpClient,
  HttpErrorResponse,
  HttpHeaders,
  HttpParams,
} from '@angular/common/http';
import { inject, Injectable, InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export type SupabaseFilters = Readonly<Record<string, string | number | boolean | null>>;

export function supabaseErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) {
      return 'No se pudo conectar con Supabase. Verifica la conexión y la URL del proyecto.';
    }
    if (typeof error.error === 'object' && error.error !== null) {
      const message =
        'message' in error.error && typeof error.error.message === 'string'
          ? error.error.message
          : error.message;
      if (error.status === 404 && message.includes('public.menu_items')) {
        return "Supabase sí responde, pero falta crear public.menu_items. Ejecuta supabase/migrations/20261202000000_catalog_and_auth.sql en el SQL Editor de Supabase. Si la tabla ya existe, recarga el schema cache con NOTIFY pgrst, 'reload schema'.";
      }
      const details =
        'details' in error.error && typeof error.error.details === 'string'
          ? ` ${error.error.details}`
          : '';
      return `Supabase respondió con error (${error.status}): ${message}${details}`;
    }
  }
  return error instanceof Error ? error.message : 'Error al comunicarse con Supabase.';
}

export const SUPABASE_CONFIG = new InjectionToken<SupabaseConfig>('SUPABASE_CONFIG', {
  providedIn: 'root',
  factory: () => environment.supabase,
});

@Injectable({ providedIn: 'root' })
export class SupabaseRestService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(SUPABASE_CONFIG);
  private accessToken: string | null = null;

  setAccessToken(accessToken: string | null): void {
    this.accessToken = accessToken;
  }

  select<T>(table: string, filters: SupabaseFilters = {}, columns = '*'): Observable<T[]> {
    const params = this.filterParams(filters).set('select', columns);
    return this.http.get<T[]>(this.tableUrl(table), {
      headers: this.headers(),
      params,
    });
  }

  insert<TResponse, TBody = TResponse>(
    table: string,
    values: TBody | readonly TBody[],
  ): Observable<TResponse[]> {
    return this.http.post<TResponse[]>(this.tableUrl(table), values, {
      headers: this.headers().set('Prefer', 'return=representation'),
    });
  }

  rpc<T>(functionName: string, args: Readonly<Record<string, unknown>>): Observable<T> {
    this.validateIdentifier(functionName, 'función');
    return this.http.post<T>(
      `${this.baseUrl()}/rest/v1/rpc/${encodeURIComponent(functionName)}`,
      args,
      { headers: this.headers() },
    );
  }

  update<T>(table: string, filters: SupabaseFilters, values: Partial<T>): Observable<T[]> {
    this.requireFilters(filters, 'actualizar');
    return this.http.patch<T[]>(this.tableUrl(table), values, {
      headers: this.headers().set('Prefer', 'return=representation'),
      params: this.filterParams(filters),
    });
  }

  delete(table: string, filters: SupabaseFilters): Observable<void> {
    this.requireFilters(filters, 'eliminar');
    return this.http.delete<void>(this.tableUrl(table), {
      headers: this.headers().set('Prefer', 'return=minimal'),
      params: this.filterParams(filters),
    });
  }

  private tableUrl(table: string): string {
    this.validateIdentifier(table, 'tabla');
    return `${this.baseUrl()}/rest/v1/${encodeURIComponent(table)}`;
  }

  private baseUrl(): string {
    const url = this.config.url.trim().replace(/\/+$/, '');
    if (!url || !this.config.anonKey.trim()) {
      throw new Error(
        'Configura la URL del proyecto y la clave anon/public de Supabase en src/environments/environment.ts.',
      );
    }
    return url;
  }

  private headers(): HttpHeaders {
    const token = this.accessToken ?? this.config.anonKey.trim();
    return new HttpHeaders({
      apikey: this.config.anonKey.trim(),
      Authorization: `Bearer ${token}`,
    });
  }

  private filterParams(filters: SupabaseFilters): HttpParams {
    let params = new HttpParams();
    for (const [column, value] of Object.entries(filters)) {
      this.validateIdentifier(column, 'columna');
      params = params.set(column, value === null ? 'is.null' : `eq.${value}`);
    }
    return params;
  }

  private requireFilters(filters: SupabaseFilters, operation: string): void {
    if (Object.keys(filters).length === 0) {
      throw new Error(`Se requiere al menos un filtro para ${operation} registros en Supabase.`);
    }
  }

  private validateIdentifier(value: string, kind: string): void {
    if (!/^[a-z_][a-z0-9_]*$/i.test(value)) {
      throw new RangeError(`Nombre de ${kind} inválido para Supabase: "${value}".`);
    }
  }
}
