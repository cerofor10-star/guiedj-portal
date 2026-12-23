import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { ProcesosService } from '../../core/juridico/procesos';
import { SeguridadService } from '../../core/juridico/seguridad';
import { JuridicoStore } from '../../core/juridico/store';
import { Caso, EntradaHistorial } from '../../core/juridico/tipos';
import { dateShort } from '../../core/juridico/util';

@Component({
  selector: 'app-consulta-global',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button class="btn ghost" type="button" (click)="router.navigate(['/casos'])">← Volver al listado</button>
    @if (vm(); as v) {
      <div class="card global">
        <h1>Caso global {{ v.titulo }}</h1>
        <p class="muted">{{ v.resumen }}</p>
        <h3>Modelos procesales utilizados</h3>
        <div class="tbl-wrap">
          <table>
            <thead><tr><th>#</th><th>Modelo</th><th>Origen</th><th>Etapa actual</th><th>Captura de etapa</th><th>Vencimiento</th><th>Estado</th><th>Acción</th></tr></thead>
            <tbody>
              @for (f of v.modelos; track f.c.id; let i = $index) {
                <tr>
                  <td>{{ i + 1 }}</td><td>{{ f.nombre }}</td><td>{{ f.c.parentStageName || 'Modelo principal' }}</td><td>{{ f.etapa }}</td>
                  <td>{{ f.captura }}</td><td>{{ f.vence }}</td><td>{{ f.estado }}</td>
                  <td><button class="btn ghost" type="button" (click)="router.navigate(['/casos', f.c.id])">Abrir</button></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <h3 class="linea">Línea de tiempo cronológica de etapas y actuaciones</h3>
        <p class="muted tiny">Se muestran los movimientos registrados en todos los modelos que pertenecen al mismo número de caso global, ordenados del más antiguo al más reciente.</p>
        @for (h of v.eventos; track $index) {
          <div class="file evento">
            <div class="tiny muted">{{ h.at }} · {{ h.model }}</div>
            <b>{{ h.stageName || 'Evento del procedimiento' }}</b>
            <div class="tiny muted">Captura de etapa: {{ h.captura }} · Vencimiento: {{ h.vence }}</div>
            <div>{{ h.message }}</div>
            <button class="btn ghost" type="button" (click)="router.navigate(['/casos', h.caseId])">Ver procedimiento</button>
          </div>
        } @empty { <p>Sin movimientos registrados.</p> }
      </div>
    }
  `,
  styles: `
    h1 { margin: 0 0 6px; font-size: 1.375rem; }
    .global { margin-top: 14px; }
    .linea { margin-top: 22px; }
    .evento { border-left: 3px solid var(--imss); border-style: solid; border-width: 1px 1px 1px 3px; border-color: var(--line) var(--line) var(--line) var(--imss); }
    .evento .btn { margin-top: 8px; }
  `,
})
export class ConsultaGlobal {
  protected readonly router = inject(Router);
  private readonly seg = inject(SeguridadService);
  private readonly store = inject(JuridicoStore);
  private readonly motor = inject(ProcesosService);
  private readonly id = toSignal(inject(ActivatedRoute).paramMap.pipe(map(p => p.get('id') ?? '')), { initialValue: '' });

  protected readonly vm = computed(() => {
    this.store.rev();
    const c = this.store.db.cases.find(x => x.id === this.id());
    if (!c || !this.seg.agScope(c)) return null;
    const family = this.motor.caseFamily(c), root = this.motor.caseRoot(c);
    const nombre = (x: Caso) => this.store.db.models.find(m => m.id === x.modelId)?.name || x.materia;
    const fechas = (x: Caso, stageId: string | undefined) => x.stageDates?.[stageId ?? ''] || {};
    const eventos = family.flatMap(item => (item.history || []).map(h => ({ ...h, model: nombre(item), caseId: item.id, item })))
      .sort((a: EntradaHistorial, b: EntradaHistorial) => Date.parse(a.iso || a.at) - Date.parse(b.iso || b.at))
      .map(h => ({ ...h, captura: dateShort(fechas(h.item, h.stageId).captured), vence: dateShort(fechas(h.item, h.stageId).deadline) }));
    return {
      titulo: root.globalCaseNumber || root.folio,
      resumen: family.length + ' modelo(s) o ejecución(es) procesales vinculados · ' + eventos.length + ' movimientos registrados',
      modelos: family.map(x => {
        const st = x.model.stages[x.index]?.id || x.model.stages.at(-1)?.id, d = fechas(x, st);
        return { c: x, nombre: nombre(x), etapa: x.model.stages[x.index]?.name || 'Concluido', captura: dateShort(d.captured), vence: dateShort(d.deadline), estado: this.motor.concluido(x) ? 'Concluido' : 'En trámite' };
      }),
      eventos,
    };
  });
}
