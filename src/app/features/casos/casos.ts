import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { SeguridadService } from '../../core/juridico/seguridad';
import { JuridicoStore } from '../../core/juridico/store';
import { Caso } from '../../core/juridico/tipos';
import { Columnas, crearTabla } from '../../shared/tabla';

type Col = 'folio' | 'materia' | 'etapa' | 'responsable' | 'estado';

const estado = (c: Caso): string => (c.index >= c.model.stages.length ? 'Concluido' : 'En trámite');
const etapa = (c: Caso): string => c.alternate?.name || c.model.stages[c.index]?.name || 'Finalizado';
const COLUMNAS: Columnas<Caso, Col> = {
  folio: c => c.folio, materia: c => c.materia, etapa, responsable: c => c.responsable, estado,
};

@Component({
  selector: 'app-casos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="kicker">Ecosistema Digital Jurídico</span>
    <div class="row between">
      <h1>Mis casos asignados</h1>
      @if (puedeCrear()) { <button class="btn" type="button" (click)="router.navigate(['/casos/nuevo'])">+ Nuevo expediente</button> }
    </div>
    <p class="note">Listado operativo de expedientes. No es un tablero de indicadores.</p>
    <div class="row filtros">
      <label class="campo">Buscar expediente
        <input class="form-in" type="search" placeholder="Folio, materia o responsable" (input)="q.set($any($event.target).value)"></label>
      <label class="campo">Estado
        <select (change)="f.set($any($event.target).value)">
          <option value="">Todos</option><option>En trámite</option><option>Concluido</option>
        </select></label>
    </div>
    <div class="tbl-wrap">
      <table>
        <thead><tr>
          @for (h of cols; track h[0]) {
            <th [attr.aria-sort]="tabla.orden()[0] !== h[0] ? null : tabla.orden()[1] > 0 ? 'ascending' : 'descending'">
              <button type="button" (click)="tabla.ordenar(h[0])">{{ h[1] }}</button>
            </th>
          }
          <th>Acción</th>
        </tr></thead>
        <tbody>
          @for (c of tabla.visibles(); track c.id) {
            <tr>
              <td><strong>{{ c.folio }}</strong></td>
              <td>{{ c.materia }}<div class="muted tiny">{{ c.participacion }}</div></td>
              <td>{{ etapa(c) }}</td>
              <td>{{ c.responsable }}</td>
              <td><span class="pill"><i [style.background]="estado(c) === 'Concluido' ? 'var(--pS)' : 'var(--sCum)'"></i>{{ estado(c) }}</span></td>
              <td class="acciones">
                <button class="btn ghost" type="button" (click)="router.navigate(['/casos', c.id])">Abrir</button>
                <button class="btn ghost" type="button" (click)="router.navigate(['/casos', c.id, 'global'])">Consulta global</button>
                <button class="btn ghost" type="button" (click)="router.navigate(['/casos', c.id, 'mapa'])">◈ Mapa</button>
              </td>
            </tr>
          } @empty {
            <tr><td colspan="6" class="empty">No se encontraron expedientes.</td></tr>
          }
        </tbody>
      </table>
    </div>
    <div class="pager">
      <span>{{ tabla.total() }} expedientes</span>
      <button type="button" aria-label="Página anterior" [disabled]="tabla.pag() === 0" (click)="tabla.pag.set(tabla.pag() - 1)">‹</button>
      <span>Página {{ tabla.pag() + 1 }} de {{ tabla.paginas() }}</span>
      <button type="button" aria-label="Página siguiente" [disabled]="tabla.pag() >= tabla.paginas() - 1" (click)="tabla.pag.set(tabla.pag() + 1)">›</button>
    </div>
  `,
  styles: `
    h1 { margin: 4px 0 12px; font-size: 1.375rem; }
    .filtros { margin-bottom: 14px; align-items: flex-end; }
    .filtros .campo { min-width: 220px; }
    td { white-space: nowrap; }
    .acciones { display: flex; gap: 6px; }
  `,
})
export class Casos {
  protected readonly router = inject(Router);
  private readonly seg = inject(SeguridadService);
  private readonly store = inject(JuridicoStore);
  protected readonly q = signal('');
  protected readonly f = signal('');
  protected readonly etapa = etapa;
  protected readonly estado = estado;
  protected readonly puedeCrear = computed(() => this.seg.secCan('crear'));
  protected readonly cols: [Col, string][] = [['folio', 'Expediente'], ['materia', 'Materia / participación'], ['etapa', 'Etapa actual'],
    ['responsable', 'Responsable'], ['estado', 'Estado']];

  private readonly filtrados = computed(() => {
    this.store.rev();
    const q = this.q().toLowerCase(), f = this.f();
    return this.store.db.cases.filter(c => this.seg.agScope(c) && !c.parentCaseId && (!f || estado(c) === f)
      && [c.folio, c.materia, c.responsable].join(' ').toLowerCase().includes(q));
  });
  protected readonly tabla = crearTabla(this.filtrados, COLUMNAS, 'folio');
}
