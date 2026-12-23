import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { Flujo } from '../../core/juridico/flujo';
import { ProcesosService } from '../../core/juridico/procesos';
import { SeguridadService } from '../../core/juridico/seguridad';
import { JuridicoStore } from '../../core/juridico/store';

@Component({
  selector: 'app-caso-mapa',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet],
  template: `
    <div class="row barra">
      <button class="btn ghost" type="button" (click)="router.navigate(['/casos'])">← Tablero</button>
      <button class="btn ghost" type="button" (click)="router.navigate(['/casos', id(), 'global'])">Consulta global</button>
      <button class="btn" type="button" (click)="tick.set(tick() + 1)">↻ Actualizar mapa</button>
    </div>
    @if (vm(); as v) {
      <div class="flow-shell">
        <div class="flow-top">
          <div>
            <div class="flow-overline">ECOSISTEMA DIGITAL JURÍDICO · IMSS</div>
            <h1>◈ Mapa Procesal Vivo</h1>
            <p class="sub">{{ v.subtitulo }}</p>
          </div>
          <div class="flow-legend"><span>● Concluida</span><span>◉ Actual</span><span>◆ Decisión tomada</span><span>⬡ Modelo vinculado</span></div>
        </div>
        <div class="canvas">
          <div class="fd-legend"><span>│ Flujo principal</span><span>◇ Decisión ejecutada</span><span>↗ Modelo vinculado a la derecha</span><span>↩ Retorno al modelo de origen</span></div>
          <ng-container *ngTemplateOutlet="modelo; context: { $implicit: v.diagrama }" />
        </div>
        <p class="flow-note">Se visualizan únicamente las etapas recorridas y las decisiones o vinculaciones efectivamente ejecutadas. Los documentos son referencias locales: este prototipo no conserva el contenido de los archivos.</p>
      </div>
    } @else {
      <div class="card"><p>Expediente no disponible o fuera de tu alcance.</p></div>
    }

    <ng-template #modelo let-m>
      <section class="fd-model" [class.fd-child]="m.vinculado">
        <header class="fd-head">
          <span class="kind">{{ m.vinculado ? 'PROCEDIMIENTO VINCULADO' : 'PROCEDIMIENTO PRINCIPAL' }}</span>
          <strong>{{ m.nombre }}</strong><small>{{ m.folio }}</small>
        </header>
        @if (m.aviso) { <div class="warn">{{ m.aviso }}</div> }
        @for (f of m.filas; track f.nodo.st.id; let i = $index) {
          @if (i) { <div class="down">↓</div> }
          <div class="fila">
            <div class="primary">
              <article class="nodo" [class.activo]="f.nodo.activa">
                <div class="top"><h4>{{ f.nodo.st.name }}</h4><span class="estado">{{ f.nodo.estado }}</span></div>
                <div class="fechas"><span>◷ Captura: {{ f.nodo.captura }}</span>@if (f.nodo.vence) { <span>⌛ Vence: {{ f.nodo.vence }}</span> }</div>
                <div class="docs"><b>▤ Documentos cargados ({{ f.nodo.docs.length }})</b>
                  @for (d of f.nodo.docs; track $index) { <div class="doc">▧ {{ d }}</div> } @empty { <div class="vacio">Sin documentos cargados</div> }
                </div>
                <button class="abrir" type="button" (click)="abrir(f.nodo.c.id, f.nodo.st.id)">Ver etapa y capturas</button>
              </article>
            </div>
            @if (f.alternos.length) {
              <div class="alternos">
                @for (a of f.alternos; track $index) {
                  @if (a.tipo === 'hijo') {
                    <div class="linked"><span class="linea">SÍ →</span>
                      <div class="decision"><span class="rombo">◇</span><span>{{ a.pregunta }}</span></div>
                      <div class="path">↗ Se invocó otro modelo procesal</div>
                      <ng-container *ngTemplateOutlet="modelo; context: { $implicit: a.hijo }" />
                      <div class="retorno"><span>↩</span> {{ a.retorno }}</div>
                    </div>
                  } @else {
                    <div class="linked"><span class="linea">{{ a.etiqueta }}</span>
                      <div class="decision"><span class="rombo">◇</span><span>{{ a.pregunta }}</span></div>
                      <div class="side">
                        <div class="pill-l">◆ {{ a.info.etiqueta }}</div>
                        @if (a.info.actividad) { <div class="act">↳ {{ a.info.actividad }}</div> }
                        <div class="res">{{ a.info.resultado }}</div>
                        @if (a.info.destino) { <div class="ret">↩ {{ a.info.destino }}</div> }
                        @if (a.info.alterna) { <div class="ret">{{ a.info.alterna }}</div> }
                      </div>
                    </div>
                  }
                }
              </div>
            }
          </div>
        }
        @for (s of m.sueltos; track s.c.id) {
          <div class="suelto"><div class="path">Enlace desde etapa de origen no localizada</div>
            <ng-container *ngTemplateOutlet="modelo; context: { $implicit: s }" /></div>
        }
      </section>
    </ng-template>
  `,
  styles: `
    .barra { margin-bottom: 14px; }
    .flow-shell { background: linear-gradient(145deg, #102a2b, #0c1926 70%); border-radius: 20px; padding: 24px; color: #e6f4f0; box-shadow: 0 18px 55px #0a282a24; }
    .flow-top { display: flex; justify-content: space-between; align-items: center; gap: 20px; flex-wrap: wrap; border-bottom: 1px solid #31534e; padding-bottom: 18px; }
    .flow-overline { font-size: 11px; letter-spacing: 2px; color: #73d4b5; font-weight: 700; }
    h1 { color: #fff; margin: 7px 0; font-size: 1.375rem; }
    .sub { color: #b9d4d0; margin: 0; }
    .flow-legend { display: flex; gap: 14px; flex-wrap: wrap; color: #b9d4d0; font-size: 12px; }
    .canvas { overflow-x: auto; padding: 22px 6px; min-height: 220px; }
    .fd-legend { display: flex; flex-wrap: wrap; gap: 12px; font-size: 11px; color: #c3e9df; margin: 0 0 16px; }
    .fd-legend span { padding: 6px 10px; border: 1px solid #3b7770; border-radius: 14px; }
    .fd-model { border: 1px solid #3e9a84; border-radius: 15px; padding: 15px; background: rgba(10, 52, 61, 0.4); min-width: 330px; width: max-content; }
    .fd-child { border: 2px solid #63b5dc; background: #113744; }
    .fd-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 10px 13px; margin-bottom: 14px; background: #174d50; border-radius: 10px; color: #fff; }
    .fd-child > .fd-head { background: #1d516e; }
    .kind { font-size: 10px; letter-spacing: 0.5px; color: #a5ffdb; font-weight: 700; }
    .fila { display: grid; grid-template-columns: 330px max-content; column-gap: 80px; align-items: start; min-height: 110px; }
    .down { width: 330px; text-align: center; color: #76e6c6; font-size: 25px; height: 39px; }
    .nodo { border: 1px solid #426c73; border-radius: 14px; padding: 15px 18px; background: linear-gradient(135deg, #1e3b44, #18303e); box-shadow: 0 6px 18px #0002; }
    .nodo.activo { border: 2px solid #6be0b5; background: #1a403c; }
    .nodo h4 { font-size: 16px; color: #f6fffd; margin: 0; }
    .top { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
    .estado { font-size: 11px; border-radius: 30px; padding: 4px 9px; background: #29514e; color: #b7f5df; white-space: nowrap; }
    .fechas { display: flex; gap: 12px; flex-wrap: wrap; margin: 12px 0; color: #c3dbdb; font-size: 12px; }
    .docs { border-top: 1px solid #355a5f; padding-top: 10px; font-size: 12px; }
    .doc { padding: 4px 0; color: #e3f2f3; word-break: break-word; }
    .vacio { opacity: 0.65; margin-top: 6px; }
    .abrir { background: #2d6257; color: #fff; border: 1px solid #5aa48d; border-radius: 8px; padding: 6px 11px; font-size: 12px; margin-top: 10px; }
    .alternos { display: flex; align-items: flex-start; gap: 24px; }
    .linked { position: relative; min-width: 345px; padding: 10px 12px; border: 1px solid #5ca9a4; border-radius: 12px; background: #123b45; }
    .linea { position: absolute; top: -21px; right: 10px; color: #a8ffdf; font-weight: 700; font-size: 11px; }
    .decision { display: flex; align-items: center; gap: 10px; max-width: 450px; border: 1px solid #e6bc6b; border-radius: 10px; background: #514327; color: #fff5d7; padding: 10px 12px; font-size: 12px; font-weight: 650; margin-bottom: 10px; }
    .rombo { font-size: 23px; color: #ffda86; }
    .path { font-size: 11px; color: #a9e9e0; font-weight: 700; padding: 5px 0 11px; }
    .side { background: #123f4c; border: 1px solid #5ac5d2; border-radius: 15px; padding: 15px; }
    .pill-l { font-size: 11px; color: #a6f5de; font-weight: 700; }
    .act { margin-top: 9px; padding: 9px; background: #214e54; border-radius: 8px; font-size: 12px; color: #fff; }
    .res { border-top: 1px solid #326f75; margin-top: 10px; padding-top: 10px; color: #d7f7f4; font-size: 12px; }
    .ret { margin-top: 10px; color: #c8e8e1; font-size: 11px; }
    .retorno { border: 1px dashed #70d7bf; border-radius: 10px; padding: 11px 12px; color: #c2f9eb; font-size: 12px; margin-top: 12px; }
    .suelto { margin: 14px 0 0 410px; border-left: 2px dashed #f1b25d; padding-left: 15px; }
    .warn { color: #ffbca9; }
    .flow-note { color: #bed2d0; font-size: 12px; margin: 14px 4px 0; }
  `,
})
export class CasoMapa {
  protected readonly router = inject(Router);
  private readonly store = inject(JuridicoStore);
  private readonly seg = inject(SeguridadService);
  private readonly motor = inject(ProcesosService);
  protected readonly id = toSignal(inject(ActivatedRoute).paramMap.pipe(map(p => p.get('id') ?? '')), { initialValue: '' });
  protected readonly tick = signal(0);
  private readonly flujo = new Flujo(this.store);

  protected readonly vm = computed(() => {
    this.store.rev(); this.tick();
    const c = this.store.db.cases.find(x => x.id === this.id());
    if (!c || !this.seg.agScope(c)) return null;
    const root = this.motor.caseRoot(c), family = this.motor.caseFamily(c);
    return {
      subtitulo: 'Caso global ' + (root.globalCaseNumber || root.folio) + ' · ' + family.length + ' procedimiento(s) · Diagrama jerárquico',
      diagrama: this.flujo.diagrama(root, family, 0, new Set<string>()),
    };
  });

  protected abrir(caseId: string, stageId: string): void {
    this.router.navigate(['/casos', caseId], { queryParams: { etapa: stageId } });
  }
}
