import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FilaVencimiento, ProcesosService } from '../../core/juridico/procesos';
import { SeguridadService } from '../../core/juridico/seguridad';
import { JuridicoStore } from '../../core/juridico/store';
import { dateError } from '../../core/juridico/util';
import { descargarTexto } from '../../shared/descargas';
import { Columnas, crearTabla } from '../../shared/tabla';
import { errorTexto } from '../../shared/validacion';

type Col = 'exp' | 'proc' | 'resp' | 'variable' | 'vence' | 'estado';
const COLUMNAS: Columnas<FilaVencimiento, Col> = {
  exp: x => x.c.folio, proc: x => x.c.materia + ' / ' + x.s.name, resp: x => x.c.responsable, variable: x => x.v.name, vence: x => x.due, estado: x => x.status,
};

@Component({
  selector: 'app-vencimientos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="kicker">Ecosistema Digital Jurídico</span>
    <h1>Tablero de vencimientos</h1>
    <label class="campo filtro">Filtrar
      <input class="form-in" type="search" placeholder="Expediente, procedimiento, etapa, responsable o estado" (input)="q.set($any($event.target).value)"></label>
    <div class="tbl-wrap">
      <table>
        <thead><tr>
          @for (h of cols; track h[0]) {
            <th [attr.aria-sort]="tabla.orden()[0] !== h[0] ? null : tabla.orden()[1] > 0 ? 'ascending' : 'descending'"><button type="button" (click)="tabla.ordenar(h[0])">{{ h[1] }}</button></th>
          }
        </tr></thead>
        <tbody>
          @for (x of tabla.visibles(); track x.c.id + x.s.id + x.v.id) {
            <tr><td>{{ x.c.folio }}</td><td>{{ x.c.materia }} / {{ x.s.name }}</td><td>{{ x.c.responsable }}</td><td>{{ x.v.name }}</td><td class="num">{{ x.due }}</td>
              <td><span class="pill"><i [style.background]="color(x)"></i>{{ x.status }}</span></td></tr>
          } @empty { <tr><td colspan="6" class="empty">No hay vencimientos. Se generan con las variables de fecha que tienen plazo configurado en el modelo.</td></tr> }
        </tbody>
      </table>
    </div>
    <div class="pager">
      <span>{{ tabla.total() }} vencimientos</span>
      <button type="button" aria-label="Página anterior" [disabled]="tabla.pag() === 0" (click)="tabla.pag.set(tabla.pag() - 1)">‹</button>
      <span>Página {{ tabla.pag() + 1 }} de {{ tabla.paginas() }}</span>
      <button type="button" aria-label="Página siguiente" [disabled]="tabla.pag() >= tabla.paginas() - 1" (click)="tabla.pag.set(tabla.pag() + 1)">›</button>
    </div>

    <div class="card sep">
      <h2>Calendarios</h2>
      @for (c of calendarios(); track c.id) { <p class="tiny"><b>{{ c.id }}</b> · {{ c.name }} · {{ c.days.length ? c.days.join(', ') : 'sin días inhábiles' }}</p> }
      <div class="row sep">
        @if (esAdmin()) { <button class="btn ghost" type="button" (click)="editando.set(!editando())">Configurar calendario</button> }
        @if (puedeAuditar()) { <button class="btn ghost" type="button" (click)="exportar()">Exportar bitácora de auditoría</button> }
      </div>
      @if (editando()) {
        <div class="grid2 sep">
          <label class="campo">Clave del calendario (nueva o existente)<input class="form-in" [class.invalido]="!!err()['id']" maxlength="30" [value]="f().id" (input)="set('id', $event)">
            @if (err()['id']; as e) { <span class="err-campo">{{ e }}</span> }</label>
          <label class="campo">Autoridad / nombre<input class="form-in" [class.invalido]="!!err()['name']" maxlength="120" [value]="f().name" (input)="set('name', $event)">
            @if (err()['name']; as e) { <span class="err-campo">{{ e }}</span> }</label>
          <label class="campo">Días inhábiles AAAA-MM-DD separados por comas<input class="form-in" [class.invalido]="!!err()['days']" placeholder="2026-12-25, 2027-01-01" [value]="f().days" (input)="set('days', $event)">
            @if (err()['days']; as e) { <span class="err-campo">{{ e }}</span> }</label>
        </div>
        <button class="btn sep" type="button" (click)="guardarCalendario()">Guardar calendario</button>
      }
    </div>
  `,
  styles: `
    h1 { margin: 4px 0 12px; font-size: 1.375rem; }
    .filtro { max-width: 460px; margin-bottom: 14px; }
    .sep { margin-top: 16px; }
    td { white-space: nowrap; }
  `,
})
export class Vencimientos {
  private readonly store = inject(JuridicoStore);
  private readonly seg = inject(SeguridadService);
  private readonly motor = inject(ProcesosService);
  protected readonly q = signal('');
  protected readonly editando = signal(false);
  protected readonly f = signal({ id: '', name: '', days: '' });
  protected readonly err = signal<Record<string, string>>({});
  protected readonly cols: [Col, string][] = [['exp', 'Expediente'], ['proc', 'Procedimiento / etapa'], ['resp', 'Responsable'], ['variable', 'Variable'], ['vence', 'Vencimiento'], ['estado', 'Estado']];
  protected readonly esAdmin = computed(() => this.seg.rol() === 'admin');
  protected readonly puedeAuditar = computed(() => this.seg.rol() === 'admin' || this.seg.rol() === 'supervisor');
  protected readonly calendarios = computed(() => { this.store.rev(); return this.store.db.deadlineCalendars; });

  private readonly filas = computed(() => {
    this.store.rev();
    const q = this.q().toLowerCase();
    return this.store.db.cases.filter(c => this.seg.agScope(c)).flatMap(c => this.motor.deadlineRows(c))
      .filter(x => [x.c.folio, x.c.materia, x.c.responsable, x.s.name, x.status].join(' ').toLowerCase().includes(q));
  });
  protected readonly tabla = crearTabla(this.filas, COLUMNAS, 'vence');

  protected color(x: FilaVencimiento): string {
    return x.done ? 'var(--sCum)' : x.left < 0 ? 'var(--sVen)' : x.left <= x.v.dateConfig!.alertDays ? 'var(--sPor)' : 'var(--sTie)';
  }

  protected set(k: 'id' | 'name' | 'days', ev: Event): void { this.f.update(v => ({ ...v, [k]: (ev.target as HTMLInputElement).value })); }

  protected guardarCalendario(): void {
    if (!this.esAdmin()) return;
    const f = this.f(), e: Record<string, string> = {};
    const id = f.id.trim();
    if (!/^[A-Za-z0-9._-]{1,30}$/.test(id)) e['id'] = 'Usa de 1 a 30 letras, números, punto, guion o guion bajo.';
    const nameErr = errorTexto(f.name, 'El nombre', true, 120); if (nameErr) e['name'] = nameErr;
    const days = f.days.split(',').map(x => x.trim()).filter(Boolean);
    const mala = days.find(x => dateError({ name: 'inhábil', dateConfig: { future: true, alertDays: 0 } }, x));
    if (mala) e['days'] = 'Fecha inválida: «' + mala + '». Usa el formato AAAA-MM-DD.';
    else if (new Set(days).size !== days.length) e['days'] = 'Hay fechas repetidas.';
    this.err.set(e);
    if (Object.keys(e).length) return;
    const cal = this.store.db.deadlineCalendars, old = cal.find(x => x.id === id);
    if (old) Object.assign(old, { name: f.name.trim(), days }); else cal.push({ id, name: f.name.trim(), days });
    this.store.persist();
    this.f.set({ id: '', name: '', days: '' });
    this.editando.set(false);
  }

  protected exportar(): void {
    if (!this.puedeAuditar()) return;
    descargarTexto(JSON.stringify(this.store.db.auditRegistry || {}, null, 2), 'auditoria_juridica.json', 'application/json');
  }
}
