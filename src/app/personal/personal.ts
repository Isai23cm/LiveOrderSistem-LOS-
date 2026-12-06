import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatosMesero, Mesero } from './personal.models';
import { PersonalService } from './personal.service';
import { supabaseErrorMessage } from '../supabase/supabase-rest.service';

@Component({
  selector: 'app-personal',
  imports: [ReactiveFormsModule],
  templateUrl: './personal.html',
  styleUrl: './personal.css',
})
export class Personal {
  private readonly personalService = inject(PersonalService);

  protected readonly meseros = this.personalService.meseros;
  protected readonly meserosActivos = computed(
    () => this.meseros().filter((mesero) => mesero.activo).length,
  );
  protected readonly editandoId = signal<string | null>(null);
  protected readonly mensaje = signal('');
  protected readonly error = signal('');
  protected readonly formulario = new FormGroup({
    nombre: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    avatarUrl: new FormControl('', { nonNullable: true }),
  });

  constructor() {
    void this.personalService.load().catch((error: unknown) => this.mostrarError(error));
  }

  protected async guardar(): Promise<void> {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    const datos: DatosMesero = this.formulario.getRawValue();
    const id = this.editandoId();

    try {
      if (id) {
        await this.personalService.editar(id, datos);
        this.mensaje.set('Datos del mesero actualizados.');
      } else {
        await this.personalService.agregar(datos);
        this.mensaje.set('Mesero agregado al equipo.');
      }
      this.error.set('');
      this.cancelarEdicion();
    } catch (error) {
      this.mostrarError(error);
    }
  }

  protected editar(mesero: Mesero): void {
    this.editandoId.set(mesero.id);
    this.formulario.setValue({ nombre: mesero.nombre, avatarUrl: mesero.avatarUrl });
    this.mensaje.set('');
  }

  protected async activar(mesero: Mesero): Promise<void> {
    await this.cambiarEstado(mesero, true);
  }

  protected async desactivar(mesero: Mesero): Promise<void> {
    await this.cambiarEstado(mesero, false);
  }

  private async cambiarEstado(mesero: Mesero, activo: boolean): Promise<void> {
    try {
      if (activo) {
        await this.personalService.activar(mesero.id);
      } else {
        await this.personalService.desactivar(mesero.id);
      }
      this.error.set('');
      this.mensaje.set(
        activo ? `${mesero.nombre} fue activado.` : `${mesero.nombre} fue desactivado.`,
      );
      if (!activo && this.editandoId() === mesero.id) {
        this.cancelarEdicion();
      }
    } catch (error) {
      this.mostrarError(error);
    }
  }

  protected cancelarEdicion(): void {
    this.editandoId.set(null);
    this.formulario.reset({ nombre: '', avatarUrl: '' });
  }

  protected iniciales(nombre: string): string {
    return nombre
      .split(' ')
      .map((parte) => parte[0] ?? '')
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }

  private mostrarError(error: unknown): void {
    this.error.set(supabaseErrorMessage(error));
    this.mensaje.set('');
  }
}
