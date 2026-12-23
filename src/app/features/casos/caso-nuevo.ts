import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ProcesosService } from '../../core/juridico/procesos';
import { SeguridadService } from '../../core/juridico/seguridad';
import { SpinnerService } from '../../core/spinner.service';
import { errorFolio } from '../../shared/validacion';

@Component({
  selector: 'app-caso-nuevo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button class="btn ghost" type="button" (click)="volver()">← Volver</button>
    <div class="card nuevo">
      <h1>Nuevo caso jurídico</h1>
      <p class="muted">Selecciona una materia del catálogo y después el modelo procesal publicado.</p>
      <div class="grid2">
        <label class="campo">Número de caso global
          <input class="form-in" [class.invalido]="!!errores()['folio']" maxlength="40" placeholder="Ej. LAB-2026-001" [value]="folio()" (input)="folio.set($any($event.target).value); limpiar('folio')">
          @if (errores()['folio']; as e) { <span class="err-campo">{{ e }}</span> }</label>
        <label class="campo">Materia jurídica
          <select [class.invalido]="!!errores()['materia']" [value]="materia()" (change)="materia.set($any($event.target).value); modelo.set(''); limpiar('materia')">
            <option value="">Seleccionar materia…</option>
            @for (m of materias(); track m) { <option [value]="m">{{ m }}</option> }
          </select>@if (errores()['materia']; as e) { <span class="err-campo">{{ e }}</span> }</label>
        <label class="campo">Modelo procesal
          <select [class.invalido]="!!errores()['modelo']" [value]="modelo()" (change)="modelo.set($any($event.target).value); limpiar('modelo')">
            <option value="">{{ materia() ? 'Seleccionar modelo…' : 'Primero selecciona la materia' }}</option>
            @for (m of modelos(); track m.id) { <option [value]="m.id" [selected]="m.id === modelo()">{{ m.name }} · v{{ m.version }}</option> }
          </select>@if (errores()['modelo']; as e) { <span class="err-campo">{{ e }}</span> }</label>
      </div>
      @if (error()) { <p class="err" role="alert">{{ error() }}</p> }
      <div class="row acciones">
        <button class="btn" type="button" (click)="crear()">Crear caso</button>
        <button class="btn ghost" type="button" (click)="volver()">Cancelar</button>
      </div>
    </div>
  `,
  styles: `
    h1 { margin: 0 0 6px; font-size: 1.375rem; }
    .nuevo { margin-top: 14px; }
    .acciones { margin-top: 16px; }
    .err { color: var(--pA); font-size: 12.5px; }
  `,
})
export class CasoNuevo {
  private readonly router = inject(Router);
  private readonly seg = inject(SeguridadService);
  private readonly motor = inject(ProcesosService);
  private readonly spinner = inject(SpinnerService);
  protected readonly folio = signal('');
  protected readonly materia = signal('');
  protected readonly modelo = signal('');
  protected readonly error = signal('');
  protected readonly errores = signal<Record<string, string>>({});

  private readonly disponibles = computed(() => this.motor.modelosPublicados().filter(m => this.seg.secMatter(m.materia)));
  protected readonly materias = computed(() => [...new Set(this.disponibles().map(m => m.materia).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')));
  protected readonly modelos = computed(() => this.disponibles().filter(m => m.materia === this.materia()));

  protected limpiar(k: string): void { if (this.errores()[k]) this.errores.update(e => ({ ...e, [k]: '' })); }

  protected volver(): void { this.router.navigate(['/casos']); }

  protected async crear(): Promise<void> {
    this.error.set('');
    const e: Record<string, string> = {};
    const ef = errorFolio(this.folio()); if (ef) e['folio'] = ef;
    if (!this.materia()) e['materia'] = 'Selecciona la materia.';
    if (!this.modelo()) e['modelo'] = 'Selecciona el modelo procesal.';
    this.errores.set(e);
    if (Object.keys(e).length) return;
    const r = this.motor.crearCaso(this.folio(), this.materia(), this.modelo());
    if (typeof r === 'string') { this.error.set(r); return; }
    await this.spinner.durante(() => this.router.navigate(['/casos', r.id]), 500);
  }
}
