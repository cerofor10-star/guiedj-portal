import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { Archivos, FechasCaptura, ProcesosService, Valores } from '../../core/juridico/procesos';
import { SeguridadService } from '../../core/juridico/seguridad';
import { JuridicoStore } from '../../core/juridico/store';
import { Caso, Ruta, Variable } from '../../core/juridico/tipos';
import { dateError, dueDate, localToday } from '../../core/juridico/util';
import { errorArchivo, errorVariable, esVacio } from '../../shared/validacion';
import { SpinnerService } from '../../core/spinner.service';

@Component({
  selector: 'app-caso-detalle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (vm(); as v) {
      <div class="row barra">
        <button class="btn ghost" type="button" (click)="router.navigate(['/casos'])">← Volver a mis casos</button>
        @if (v.puedeAsignar) { <button class="btn ghost" type="button" (click)="asignar()">Asignar responsable / OOAD</button> }
        <button class="btn ghost" type="button" (click)="router.navigate(['/casos', v.c.id, 'global'])">Consultar cronología global</button>
        @if (v.puedeAgendar) { <button class="btn ghost" type="button" (click)="router.navigate(['/agenda'], { queryParams: { caso: v.c.id } })">Agendar actividad del caso</button> }
        <button class="btn" type="button" (click)="router.navigate(['/casos', v.c.id, 'mapa'])">◈ Mapa Procesal Vivo</button>
      </div>

      <div class="card">
        <div class="row between">
          <div>
            <div class="muted tiny">Expediente de demostración</div>
            <h1>{{ v.c.folio }}</h1>
            <div class="muted">{{ v.c.materia }} · {{ v.c.participacion }} · {{ v.c.responsable }}@if (v.pendienteRevision) { · Actualización pendiente de revisión }</div>
          </div>
          <span class="pill">{{ v.activo ? 'En trámite' : 'Concluido' }}</span>
        </div>
      </div>

      <div class="layout">
        <aside class="card">
          <h3>Etapas del procedimiento</h3>
          <p class="muted tiny">Puedes consultar etapas concluidas y pendientes; solo la activa admite captura.</p>
          @for (p of v.pasos; track p.id; let i = $index) {
            <button type="button" class="step" [class.active]="i === v.i" [class.done]="p.estado === 'done'" [class.pending]="p.estado === 'pending'" (click)="irA(i)">
              <b>{{ i + 1 }}. {{ p.name }}</b>
              <div class="tiny muted">{{ p.estado === 'done' ? '✓ Concluida' : p.estado === 'active' ? '● Activa' : '○ Pendiente' }}</div>
            </button>
          }
          @if (v.c.alternate) { <div class="branch"><b>Actividad alterna activa</b><div>{{ v.c.alternate.name }}</div></div> }
        </aside>

        <main>
          <div class="card">
            <h3>{{ v.s.name }}</h3>
            <p class="muted">Responsable: {{ v.s.owner || 'Operativo jurídico' }} · Configuración v{{ v.version }}</p>

            <div class="aviso ok">
              <div class="tiny muted">CASO GLOBAL</div>
              <h3 class="sin-margen">{{ v.c.globalCaseNumber || v.c.folio }}</h3>
              <div class="muted tiny">Modelo actual: <b>{{ v.modelo }}</b> · Etapa: {{ v.s.name }}</div>
              @if (v.padre) { <div class="sep"><button class="btn ghost" type="button" (click)="router.navigate(['/casos', v.padre.id])">← Ver procedimiento que invocó este modelo</button></div> }

              @if (v.configuradas.length) {
                <h3 class="sep">Decisiones y conexiones de esta etapa</h3>
                @for (r of v.configuradas; track r.r.id) {
                  <div class="file">
                    <b>◇ {{ r.r.question || 'Decisión' }}</b>
                    <div class="tiny muted">{{ r.r.targetId ? 'Dentro del modelo' : 'Entre modelos' }} · {{ r.pregunta ? 'Pregunta Sí / No' : 'Variable capturada' }}</div>
                    @if (r.pregunta) {
                      <div class="row sep">
                        <label><input type="radio" [name]="'ans_' + r.r.id" [checked]="r.resp === 'si'" [disabled]="!v.editable" (change)="responder(r.r, 'si')"> Sí</label>
                        <label><input type="radio" [name]="'ans_' + r.r.id" [checked]="r.resp === 'no'" [disabled]="!v.editable" (change)="responder(r.r, 'no')"> No</label>
                      </div>
                    } @else {
                      <div class="tiny">Resultado: {{ r.resultado === null ? 'Pendiente' : r.resultado ? 'SÍ' : 'NO' }}</div>
                    }
                    <div class="tiny">SÍ → {{ r.si }} · NO → {{ r.no }}</div>
                    <button class="btn" type="button" [disabled]="!v.editable || v.hijosPendientes.length > 0" (click)="ejecutar(r.r)">Ejecutar decisión</button>
                  </div>
                }
              }

              @if (v.heredadas.length) {
                <div class="aviso sep">
                  <b>Conexiones heredadas sin decisión completa</b>
                  <p class="tiny">Estas conexiones no tienen pregunta Sí/No ni condición válida. No bloquean el avance. Puedes continuar normalmente o invocar voluntariamente un modelo vinculado.</p>
                  @for (r of v.heredadas; track r.r.id) {
                    <div class="file">
                      <div class="tiny">{{ r.texto }}</div>
                      @if (r.puedeInvocar) {
                        <button class="btn ghost" type="button" [disabled]="!v.editable || v.hijosPendientes.length > 0" (click)="invocar(r.r)">Invocar modelo vinculado</button>
                      }
                    </div>
                  }
                </div>
              }

              @if (v.hijosPendientes.length) {
                <div class="aviso sep"><b>Procedimiento pendiente de retorno</b>
                  @for (h of v.hijosPendientes; track h.id) { <button class="btn ghost" type="button" (click)="router.navigate(['/casos', h.id])">Abrir {{ nombreModelo(h) }} →</button> }
                </div>
              }

              @if (v.retornos.length) {
                <div class="sep">
                  <label class="campo">Regresar al modelo y etapa configurados
                    <select (change)="retorno.set($any($event.target).value)">
                      @for (o of v.retornos; track o.id) { <option [value]="o.id">{{ o.texto }}</option> }
                    </select></label>
                  <button class="btn sep" type="button" (click)="regresar(v.retornos[0].id)">← Regresar al modelo principal</button>
                </div>
              }
            </div>

            <div class="row fechas">
              <label class="campo">Fecha de captura de la etapa
                <input class="form-in" type="date" [value]="fechas().captured" [disabled]="!v.editable" (input)="setFecha('captured', $event)" (change)="guardarFechas()" [class.invalido]="!!errores()['captured']">
                @if (errores()['captured']; as e) { <span class="err-campo">{{ e }}</span> }</label>
              <label class="campo">Fecha de vencimiento (opcional)
                <input class="form-in" type="date" [value]="fechas().deadline" [disabled]="!v.editable" (input)="setFecha('deadline', $event)" (change)="guardarFechas()" [class.invalido]="!!errores()['deadline']">
                @if (errores()['deadline']; as e) { <span class="err-campo">{{ e }}</span> }</label>
            </div>

            <h3>Variables de la etapa</h3>
            @for (x of v.vars; track x.id) {
              @if (x.type === 'documento') {
                <label class="campo">{{ x.name }} {{ x.required ? '*' : '' }}</label>
                <div class="file">
                  @for (a of v.docsCargados[x.id] || []; track $index) { <div class="tiny">✓ {{ a.name }} · {{ a.size }} bytes (referencia local)</div> }
                  @if (v.editable) { <input type="file" [attr.aria-label]="'Adjuntar ' + x.name" [multiple]="!!x.multiple" (change)="adjuntar(x.id, $event)"> }
                  @if (errores()[x.id]; as e) { <p class="err-campo" role="alert">{{ e }}</p> }
                </div>
              } @else if (x.type === 'check') {
                <label class="campo">{{ x.name }} {{ x.required ? '*' : '' }}</label>
                <label><input type="checkbox" [checked]="valores()[x.id] === true" [disabled]="!v.editable" (change)="set(x.id, $event)"> Sí</label>
              } @else if (x.type === 'catalogo') {
                <label class="campo">{{ x.name }} {{ x.required ? '*' : '' }}
                  <select [class.invalido]="!!errores()[x.id]" [disabled]="!v.editable" (change)="set(x.id, $event)">
                    <option value="">Seleccionar...</option>
                    @for (o of opciones(x); track o.key) { <option [value]="o.key" [selected]="'' + valores()[x.id] === o.key">{{ o.label }}</option> }
                  </select></label>
                @if (valores()[x.id]) { <small class="muted">Clave: {{ valores()[x.id] }}</small> }
              } @else if (x.type === 'texto_largo') {
                <label class="campo">{{ x.name }} {{ x.required ? '*' : '' }}
                  <textarea rows="3" [attr.maxlength]="4000" [class.invalido]="!!errores()[x.id]" [value]="'' + (valores()[x.id] ?? '')" [disabled]="!v.editable" (input)="set(x.id, $event)"></textarea></label>
              } @else {
                <label class="campo">{{ x.name }} {{ x.required ? '*' : '' }}
                  <input class="form-in" [class.invalido]="!!errores()[x.id]" [attr.maxlength]="x.type === 'texto' ? 250 : null" [attr.step]="x.type === 'numero' ? 'any' : null" [attr.aria-invalid]="!!errores()[x.id]" [type]="x.type === 'fecha' ? 'date' : x.type === 'numero' ? 'number' : 'text'" [attr.min]="x.type === 'fecha' ? x.dateConfig?.min || null : null" [attr.max]="x.type === 'fecha' ? (!x.dateConfig?.future && (!x.dateConfig?.max || x.dateConfig.max > hoy) ? hoy : x.dateConfig?.max || null) : null"
                         [value]="'' + (valores()[x.id] ?? '')" [disabled]="!v.editable" (input)="set(x.id, $event)"></label>
                @if (x.type === 'fecha') { <div class="tiny muted">{{ infoFecha(x) }}</div> }
              }
              @if (errores()[x.id]; as e) { <p class="err-campo" role="alert">{{ e }}</p> }
            } @empty { <p class="muted">Esta etapa no tiene variables configuradas.</p> }
            @if (v.vencimientos.length) {
              <div class="file"><b>Vencimientos registrados</b>
                @for (d of v.vencimientos; track $index) { <div>{{ d.v.name }} · {{ d.due }} · {{ d.status }}</div> }
              </div>
            }

            @if (v.docVars.length) {
              <div class="card sep fondo">
                <h3>Lectura documental y precarga asistida</h3>
                <p class="muted tiny">Primero adjunta los documentos. Puedes extraer texto localmente de archivos .txt o .csv; los PDF, imágenes y Word requieren un motor OCR/IA conectado. No se simulan extracciones.</p>
                @if (v.editable) {
                  <label class="campo">Documento de origen
                    <select (change)="docOrigen.set($any($event.target).value)">@for (d of v.docVars; track d.id) { <option [value]="d.id">{{ d.name }}</option> }</select></label>
                  <button class="btn ghost sep" type="button" (click)="analizar()">Analizar archivo seleccionado</button>
                }
                <div class="tiny muted sep">{{ estadoExtraccion() || (v.extraibles ? v.extraibles + ' variable(s) habilitada(s) para recibir propuestas.' : 'No hay variables habilitadas para precarga. Configúralas en el modelador.') }}</div>
                @if (propuestas().length) {
                  <h4>Propuestas pendientes de revisión</h4>
                  @for (p of propuestas(); track p.id; let i = $index) {
                    <div class="file"><label><input type="checkbox" [checked]="aceptadas().has(i)" (change)="alternarPropuesta(i)"> Aceptar propuesta para <b>{{ p.nombre }}</b></label>
                      <div>{{ p.texto }}</div><div class="tiny muted">Fuente: {{ p.source }} · Evidencia: {{ p.evidence }}</div></div>
                  }
                  <button class="btn" type="button" (click)="aplicarPropuestas()">Aplicar únicamente propuestas seleccionadas</button>
                }
              </div>
            }

            <h3>Documentos</h3>
            @for (d of v.s.docs; track d.id) {
              <div class="file">
                <b>{{ d.name }}</b> {{ d.required ? '*' : '' }}
                <div class="muted tiny">{{ d.format || 'Formato definido en el modelo' }}</div>
                @for (a of v.docsCargados[d.id] || []; track $index) { <div class="tiny">✓ {{ a.name }} ({{ a.size }} bytes, referencia local)</div> }
                @if (v.editable) { <input type="file" [attr.aria-label]="'Adjuntar ' + d.name" (change)="adjuntar(d.id, $event, d)"> }
                @if (errores()[d.id]; as e) { <p class="err-campo" role="alert">{{ e }}</p> }
              </div>
            } @empty { <p class="muted">Sin documentos obligatorios configurados.</p> }

            @if (v.s.branches.length) {
              <h3>Decisiones del procedimiento</h3>
              @for (b of v.ramas; track $index) {
                <div class="branch"><b>{{ b.question }}</b>
                  <div class="tiny">Sí → {{ b.yes }} → {{ b.destinoSi }}</div>
                  <div class="tiny">No → {{ b.destinoNo }}</div>
                </div>
              }
            }
            @if (v.c.alternate && v.i === v.c.index) {
              <div class="branch"><b>Actividad alterna: {{ v.c.alternate.name }}</b>
                <p>Registra su atención antes de continuar.</p>
                <label class="campo">Observaciones de atención
                  <textarea rows="3" [value]="altNote()" (input)="altNote.set($any($event.target).value)"></textarea></label>
                <button class="btn sep" type="button" (click)="concluirAlterna()">Concluir actividad alterna</button>
              </div>
            }
            @if (v.historico) {
              <div class="card sep">
                <h3>Acciones sobre etapa concluida</h3>
                <p class="muted tiny">Las modificaciones conservan el estado concluido y requieren justificación. El borrado solo aplica a valores locales de variables, no a documentos sujetos a conservación.</p>
                <div class="row">
                  @if (v.permisos.allowDelete) { <button class="btn danger" type="button" (click)="eliminarValor()">Eliminar valor capturado</button> }
                  @if (v.permisos.allowReopen) { <button class="btn ghost" type="button" (click)="reabrir()">Reabrir etapa formalmente</button> }
                </div>
              </div>
            }

            <div class="card sep fondo">
              <h3>Procedimientos relacionados con esta etapa</h3>
              <p class="muted tiny">La invocación se realiza desde la sección de decisiones al inicio de la etapa. Todos los procedimientos comparten el mismo número de caso global.</p>
              @if (v.padre) { <div class="aviso ok">Procedimiento vinculado al expediente <b>{{ v.padre.folio }}</b> · Etapa de origen: {{ v.c.parentStageName }}</div> }
              @for (h of v.hijos; track h.id) {
                <div class="file"><b>Caso global {{ h.globalCaseNumber || h.folio }}</b> · {{ h.materia }} · {{ h.parentStageName || 'Etapa de origen' }}
                  <div class="tiny muted">{{ h.linkType || 'Procedimiento vinculado' }} · Modelo v{{ h.modelVersion || 1 }}</div>
                  <button class="btn ghost" type="button" (click)="router.navigate(['/casos', h.id])">Abrir procedimiento</button>
                </div>
              } @empty { <p class="muted tiny">Sin procedimientos vinculados iniciados desde este expediente.</p> }
            </div>

            <div class="card sep fondo">
              <h3>Asistente de IA jurídica · Etapa</h3>
              <p class="muted tiny">Prototipo local: registra consultas y observaciones. No realiza análisis automatizado ni envía documentos a un servicio externo.</p>
              <label class="campo">Consulta o instrucción jurídica
                <textarea rows="3" placeholder="Ej. Resume la resolución y señala posibles medios de impugnación" [value]="aiPrompt()" (input)="aiPrompt.set($any($event.target).value)"></textarea></label>
              <div class="row sep">
                <button class="btn ghost" type="button" (click)="guardarIA()">Guardar consulta y observaciones</button>
                <button class="btn ghost" type="button" (click)="contextoIA()">Preparar contexto de la etapa</button>
              </div>
              @if (aiContext()) { <pre class="aviso ok contexto">{{ aiContext() }}</pre> }
              @for (n of v.notasIA; track n.id) {
                <div class="file"><div class="tiny muted">{{ n.at }} · {{ n.status }}</div><div>{{ n.question }}</div></div>
              } @empty { <p class="muted tiny">Sin consultas registradas en esta etapa.</p> }
            </div>

            @if (resumenErr()) { <div class="resumen-err" role="alert">{{ resumenErr() }}</div> }
            <div class="row sep">
              <button class="btn" type="button" [disabled]="!v.editable" (click)="guardar()">{{ v.historico ? 'Guardar corrección histórica' : 'Guardar captura' }}</button>
              <button class="btn ghost" type="button" [disabled]="!v.activo || v.historico || !v.editable" (click)="avanzar()">{{ v.i === v.pasos.length - 1 ? 'Concluir expediente' : 'Concluir etapa y continuar' }}</button>
            </div>
          </div>

          <div class="card sep">
            <h3>Historial del expediente</h3>
            @for (h of v.c.history; track $index) { <div class="file"><span class="tiny muted">{{ h.at }}</span><div>{{ h.message }}</div></div> }
            @empty { <p class="muted">Sin movimientos.</p> }
          </div>
        </main>
      </div>
    } @else {
      <div class="card"><p>Expediente no disponible o fuera de tu alcance.</p>
        <button class="btn" type="button" (click)="router.navigate(['/casos'])">Volver a mis casos</button></div>
    }
  `,
  styles: `
    h1 { margin: 2px 0; font-size: 1.375rem; }
    h3 { margin: 6px 0 10px; font-size: 15px; }
    .barra { margin-bottom: 14px; }
    .sep { margin-top: 12px; }
    .sin-margen { margin: 3px 0; }
    .fechas { margin: 12px 0; align-items: flex-end; }
    .fechas .campo { min-width: 220px; }
    .fondo { background: var(--surface-2); box-shadow: none; }
    .contexto { white-space: pre-wrap; font: inherit; }
    main { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
    .campo { margin-top: 10px; }
  `,
})
export class CasoDetalle {
  protected readonly router = inject(Router);
  private readonly store = inject(JuridicoStore);
  private readonly seg = inject(SeguridadService);
  private readonly motor = inject(ProcesosService);
  private readonly spinner = inject(SpinnerService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly id = toSignal(inject(ActivatedRoute).paramMap.pipe(map(p => p.get('id') ?? '')), { initialValue: '' });

  protected readonly hoy = localToday();
  private readonly tick = signal(0);
  protected readonly viewStage = linkedSignal<string, number>({
    source: this.id,
    computation: () => { const c = this.find(); return c ? Math.min(c.index, c.model.stages.length - 1) : 0; },
  });

  protected readonly valores = signal<Valores>({});
  protected readonly fechas = signal<FechasCaptura>({ captured: '', deadline: '' });
  protected readonly altNote = signal('');
  protected readonly aiPrompt = signal('');
  protected readonly aiContext = signal('');
  protected readonly retorno = signal('');
  protected readonly errores = signal<Record<string, string>>({});
  protected readonly resumenErr = signal('');
  protected readonly docOrigen = signal('');
  protected readonly estadoExtraccion = signal('');
  protected readonly propuestas = signal<{ id: string; value: string | boolean; source: string; evidence: string; nombre: string; texto: string }[]>([]);
  protected readonly aceptadas = signal<Set<number>>(new Set());
  private archivos: Archivos = {};
  private reales: Record<string, File[]> = {};

  constructor() {
    effect(() => { this.id(); this.viewStage(); this.tick(); untracked(() => this.cargar()); });
  }

  private find(): Caso | undefined {
    const c = this.store.db.cases.find(x => x.id === this.id());
    return c && this.seg.agScope(c) ? c : undefined;
  }

  /** Carga en el formulario los valores guardados de la etapa que se consulta. */
  private cargar(): void {
    const c = this.find(), s = c?.model.stages[this.viewStage()];
    if (!c || !s) return;
    const guardados = c.values[s.id] || {}, vals: Valores = {};
    for (const v of s.vars) if (v.type !== 'documento') vals[v.id] = guardados[v.id] ?? (v.type === 'check' ? false : '');
    this.valores.set(vals);
    const d = c.stageDates?.[s.id] || {};
    this.fechas.set({ captured: d.captured || '', deadline: d.deadline || '' });
    this.archivos = {};
    this.reales = {};
    this.errores.set({});
    this.resumenErr.set('');
    this.propuestas.set([]);
    this.aceptadas.set(new Set());
    this.estadoExtraccion.set('');
    this.altNote.set(c.alternate?.note || '');
    this.aiContext.set('');
    this.retorno.set('');
    this.host.nativeElement.querySelectorAll<HTMLInputElement>('input[type=file]').forEach(i => (i.value = ''));
  }

  protected readonly vm = computed(() => {
    this.store.rev(); this.tick();
    const c = this.find();
    if (!c) return null;
    const stages = c.model.stages, i = this.viewStage(), s = stages[i];
    if (!s) return null;
    const db = this.store.db, activo = c.index < stages.length, historico = i < c.index;
    const padre = c.parentCaseId ? db.cases.find(x => x.id === c.parentCaseId) : undefined;
    const rutas = this.motor.rutasVigentes(s);
    const nombreMod = (id?: string) => db.models.find(m => m.id === id)?.name;
    const editable = this.motor.stageCanEdit(c, s, i);
    const configuradas = rutas.filter(r => this.motor.routeConfigured(r, c, s)).map(r => {
      const resultado = this.motor.routeResult(r, c, s);
      return {
        r, resultado, pregunta: r.evalType === 'pregunta', resp: c.decisionAnswers?.[s.id]?.[r.id],
        si: (r.targetId ? stages.find(x => x.id === r.targetId)?.name : nombreMod(r.targetModelId)) || 'No disponible',
        no: stages.find(x => x.id === r.noId)?.name || 'No disponible',
      };
    });
    const heredadas = rutas.filter(r => !this.motor.routeConfigured(r, c, s)).map(r => ({
      r, texto: r.targetModelId ? 'Vinculación opcional con ' + (nombreMod(r.targetModelId) || 'modelo no disponible') : 'Conexión interna opcional sin condición',
      puedeInvocar: !!r.targetModelId && db.models.some(m => m.id === r.targetModelId && m.published),
    }));
    const retornos = c.crossRouteId && !c.crossResolved && !activo && padre ? this.motor.rutasRetorno(c).map(r => {
      const otro = r.returnModelId && r.returnModelId !== padre.modelId ? db.models.find(m => m.id === r.returnModelId)?.published.stages : padre.model.stages;
      return { id: r.id, texto: (nombreMod(r.returnModelId || padre.modelId) || padre.materia) + ' → ' + (otro?.find(x => x.id === r.returnStageId)?.name || 'Etapa') };
    }) : [];
    return {
      c, s, i, activo, historico, editable, padre, configuradas, heredadas, retornos,
      puedeAsignar: this.seg.secCan('asignar') && this.seg.agScope(c), puedeAgendar: this.seg.secCan('agenda'),
      docVars: s.vars.filter(x => x.type === 'documento'), extraibles: s.vars.filter(x => x.type !== 'documento' && x.extractEnabled).length,
      pendienteRevision: c.migrationHistory?.at(-1)?.status === 'pendiente_revision',
      pasos: stages.map((x, k) => ({ id: x.id, name: x.name, estado: k < c.index ? 'done' : k === c.index ? 'active' : 'pending' })),
      version: c.stageConfigVersions?.[s.id] || c.modelVersion || 1,
      modelo: nombreMod(c.modelId) || c.materia,
      permisos: this.motor.stagePermissions(s),
      vars: [...s.vars].sort((a, b) => Number(b.type === 'documento') - Number(a.type === 'documento')),
      docsCargados: c.documents[s.id] || {},
      vencimientos: this.motor.deadlineRows(c).filter(x => x.s.id === s.id),
      ramas: s.branches.map(b => ({ ...b, destinoSi: stages.find(x => x.id === b.returnId)?.name || 'Destino no disponible', destinoNo: stages.find(x => x.id === b.noId)?.name || 'Destino no disponible' })),
      hijos: db.cases.filter(x => x.parentCaseId === c.id),
      hijosPendientes: db.cases.filter(x => x.parentCaseId === c.id && x.parentStageId === s.id && x.crossRouteId && !x.crossResolved),
      notasIA: c.aiNotes?.[s.id] || [],
    };
  });

  protected nombreModelo(x: Caso): string { return this.store.db.models.find(m => m.id === x.modelId)?.name || x.materia; }

  protected opciones(v: Variable): { key: string; label: string }[] {
    const cat = this.store.db.catalogs.find(c => c.id === v.catalogId) || this.store.db.catalogs.find(c => c.id === 'autoridades');
    if (!cat) return [];
    const key = v.catalogKey || cat.keyField, label = v.catalogLabel || cat.labelField, actual = String(this.valores()[v.id] ?? '');
    return cat.rows.filter(r => r['activo'] !== false || String(r[key]) === actual).map(r => ({ key: String(r[key]), label: String(r[label]) }));
  }

  protected infoFecha(v: Variable): string {
    const value = String(this.valores()[v.id] ?? '');
    return dateError(v, value) || (dueDate(value, v.dateConfig, this.store.db.deadlineCalendars) ? 'Vencimiento: ' + dueDate(value, v.dateConfig, this.store.db.deadlineCalendars) : '');
  }

  // ---------- Formulario ----------
  protected set(id: string, ev: Event): void {
    const t = ev.target as HTMLInputElement;
    this.valores.update(v => ({ ...v, [id]: t.type === 'checkbox' ? t.checked : t.value }));
    // Valida en vivo el formato; la obligatoriedad se exige al concluir la etapa.
    const v = this.find()?.model.stages[this.viewStage()].vars.find(x => x.id === id);
    if (v) { const e = errorVariable(v, this.valores()[id], !!this.errores()[id], this.catalogoDe(v)); this.errores.update(m => ({ ...m, [id]: e })); }
  }

  private catalogoDe(v: Variable) { return v.type === 'catalogo' ? this.motor.catalogoDe(v).c : undefined; }

  /** Valida todo el formulario de la etapa; con `requerido` exige también los campos obligatorios. */
  private validar(requerido: boolean): boolean {
    const c = this.find(), s = c?.model.stages[this.viewStage()];
    if (!c || !s) return false;
    const errs: Record<string, string> = {}, ya = this.errores();
    for (const v of s.vars) {
      if (v.type === 'documento') {
        if (requerido && v.required && !(c.documents[s.id]?.[v.id] || []).length && !(this.archivos[v.id] || []).length) errs[v.id] = 'Documento obligatorio.';
        else if (ya[v.id] && !/obligatorio/i.test(ya[v.id])) errs[v.id] = ya[v.id];
        continue;
      }
      const e = errorVariable(v, this.valores()[v.id], requerido, this.catalogoDe(v));
      if (e) errs[v.id] = e;
      for (const r of v.rules || []) {
        if (e || r.kind !== 'fecha_min_variable') continue;
        const ref = s.vars.find(o => o.id === r.ref || o.name === r.ref), x = this.valores()[v.id], base = ref && this.valores()[ref.id];
        if (ref && x && base && String(x) < String(base)) errs[v.id] = r.message || 'No puede ser anterior a ' + ref.name + '.';
      }
    }
    for (const d of s.docs) {
      if (requerido && d.required && !(c.documents[s.id]?.[d.id] || []).length && !(this.archivos[d.id] || []).length) errs[d.id] = 'Documento obligatorio.';
      else if (ya[d.id] && !/obligatorio/i.test(ya[d.id])) errs[d.id] = ya[d.id];
    }
    const f = this.fechas();
    if (f.captured && !esVacio(f.captured)) { const e = dateError({ name: 'La fecha de captura', dateConfig: { future: false, alertDays: 0 } }, f.captured); if (e) errs['captured'] = e; }
    if (f.deadline) { const e = dateError({ name: 'La fecha de vencimiento', dateConfig: { future: true, alertDays: 0 } }, f.deadline); if (e) errs['deadline'] = e; else if (f.captured && f.deadline < f.captured) errs['deadline'] = 'No puede ser anterior a la fecha de captura.'; }
    this.errores.set(errs);
    const n = Object.keys(errs).length;
    this.resumenErr.set(n ? 'Corrige ' + n + ' campo(s) marcado(s) en rojo antes de continuar.' : '');
    if (n) queueMicrotask(() => (this.host.nativeElement.querySelector('.invalido') as HTMLElement | null)?.focus());
    return !n;
  }

  protected setFecha(k: keyof FechasCaptura, ev: Event): void {
    this.fechas.update(f => ({ ...f, [k]: (ev.target as HTMLInputElement).value }));
  }

  protected guardarFechas(): void {
    const c = this.find();
    if (!c || this.viewStage() !== c.index || !this.seg.secCan('capturar')) return;
    const err = this.motor.saveStageDates(c, this.fechas());
    if (err) alert(err);
  }

  protected adjuntar(id: string, ev: Event, doc?: { format?: string }): void {
    const input = ev.target as HTMLInputElement, todos = Array.from(input.files || []), malos: string[] = [], buenos: File[] = [];
    for (const f of todos) { const e = errorArchivo(f, doc); if (e) malos.push(e); else buenos.push(f); }
    if (malos.length) input.value = '';
    this.reales[id] = buenos;
    this.archivos[id] = buenos.map(f => ({ name: f.name, size: f.size, type: f.type }));
    this.errores.update(m => ({ ...m, [id]: malos.join(' ') }));
  }

  // ---------- Lectura documental local ----------
  protected async analizar(): Promise<void> {
    const c = this.find(), s = c?.model.stages[this.viewStage()];
    if (!c || !s) return;
    const docId = this.docOrigen() || s.vars.find(x => x.type === 'documento')?.id || '', file = this.reales[docId]?.[0];
    this.propuestas.set([]); this.aceptadas.set(new Set());
    if (!file) { this.estadoExtraccion.set('Selecciona un archivo en la variable Documento correspondiente antes de analizar.'); return; }
    if (!/\.(txt|csv)$/i.test(file.name)) { this.estadoExtraccion.set('El archivo ' + file.name + ' requiere OCR/IA o un extractor de formato conectado. No se han generado propuestas.'); return; }
    if (file.size > 2 * 1024 * 1024) { this.estadoExtraccion.set('El archivo excede el límite local de lectura de 2 MB.'); return; }
    let txt: string;
    try { txt = await file.text(); } catch { this.estadoExtraccion.set('No fue posible leer el archivo.'); return; }
    const props = this.motor.proponerDesdeTexto(s, docId, file.name, txt).map(p => {
      const v = s.vars.find(x => x.id === p.id)!, { c: cat, key, label } = this.motor.catalogoDe(v);
      return { ...p, nombre: v.name, texto: v.type === 'catalogo' ? String(cat?.rows.find(r => String(r[key]) === p.value)?.[label] ?? p.value) : String(p.value) };
    });
    this.propuestas.set(props);
    this.estadoExtraccion.set('Lectura local completada: ' + props.length + ' coincidencia(s) textuales exactas. No se ejecutó IA ni OCR.');
  }

  protected alternarPropuesta(i: number): void {
    this.aceptadas.update(a => { const n = new Set(a); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  }

  protected aplicarPropuestas(): void {
    const c = this.find(), s = c?.model.stages[this.viewStage()];
    if (!c || !s || !this.seg.secCan('capturar')) return;
    let n = 0;
    for (const i of this.aceptadas()) {
      const p = this.propuestas()[i], v = s.vars.find(x => x.id === p?.id);
      if (!v || (v.type === 'fecha' && dateError(v, String(p.value)))) continue;
      this.valores.update(m => ({ ...m, [v.id]: p.value }));
      this.motor.registrarExtraccion(c, s, p);
      n++;
    }
    this.estadoExtraccion.set(n + ' propuesta(s) aplicadas a la pantalla de captura. Guarda la etapa para confirmar los valores.');
  }

  protected irA(i: number): void { this.viewStage.set(i); }

  // ---------- Acciones ----------
  /** null = hecho; '' = cancelado sin aviso; texto = motivo del rechazo. */
  private resolver(err: string | null): boolean {
    if (err === null) return true;
    if (err) alert(err);
    return false;
  }

  private refrescar(irActiva = false): void {
    const c = this.find();
    if (c && irActiva) this.viewStage.set(Math.min(c.index, c.model.stages.length - 1));
    this.tick.update(n => n + 1);
  }

  protected guardar(): void {
    const c = this.find();
    if (!c) return;
    const i = this.viewStage();
    const historica = i < c.index;
    if (!this.validar(false)) return;
    const err = historica ? this.motor.saveHistoricalStage(c, i, this.valores(), this.fechas().deadline) : this.motor.guardarCaptura(c, this.valores(), this.archivos, this.fechas());
    if (!this.resolver(err)) return;
    if (!historica) alert('Captura guardada. Los archivos se registran por nombre y tamaño; sus contenidos no se almacenan en este prototipo.');
    this.refrescar();
  }

  protected avanzar(): void {
    const c = this.find();
    if (!c || !this.validar(true) || !this.resolver(this.motor.avanzar(c, this.valores(), this.archivos, this.fechas()))) return;
    this.refrescar(true);
  }

  protected responder(r: Ruta, v: 'si' | 'no'): void {
    const c = this.find();
    if (!c) return;
    this.motor.chooseRouteAnswer(c, r.id, v);
    this.refrescar();
  }

  protected ejecutar(r: Ruta): void {
    const c = this.find();
    if (!c || !this.validar(false) || !this.resolver(this.motor.processConditionalRoute(c, r.id, this.valores(), this.archivos, this.fechas()))) return;
    const hijo = r.targetModelId ? this.store.db.cases.find(x => x.parentCaseId === c.id && x.crossRouteId === r.id && !x.crossResolved) : undefined;
    if (hijo) { this.router.navigate(['/casos', hijo.id]); return; }
    this.refrescar(true);
  }

  protected invocar(r: Ruta): void {
    const c = this.find();
    if (!c) return;
    if (this.viewStage() !== c.index) { alert('Selecciona la etapa activa.'); return; }
    const x = this.motor.launchCrossProcedure(c, r.targetModelId!, r.id, this.valores(), this.archivos);
    if (typeof x === 'string') { alert(x); return; }
    this.router.navigate(['/casos', x.id]);
  }

  protected async regresar(primero: string): Promise<void> {
    const c = this.find();
    if (!c) return;
    const r = this.motor.resolveCrossProcedure(c, this.retorno() || primero);
    if (typeof r === 'string') { alert(r); return; }
    if (r) await this.spinner.durante(() => this.router.navigate(['/casos', r.id]), 500);
  }

  protected concluirAlterna(): void {
    const c = this.find();
    if (!c || !this.resolver(this.motor.completeAlternate(c, this.altNote()))) return;
    this.refrescar(true);
  }

  protected eliminarValor(): void {
    const c = this.find();
    if (c && this.resolver(this.motor.deleteHistoricalCapture(c, this.viewStage()))) this.refrescar();
  }

  protected reabrir(): void {
    const c = this.find();
    if (c && this.resolver(this.motor.reopenHistoricalStage(c, this.viewStage()))) this.refrescar(true);
  }

  protected guardarIA(): void {
    const c = this.find();
    if (!c || !this.resolver(this.motor.saveAIQuery(c, c.model.stages[this.viewStage()].id, this.aiPrompt()))) return;
    this.aiPrompt.set('');
    this.refrescar();
  }

  protected contextoIA(): void {
    const c = this.find();
    if (c) this.aiContext.set(this.motor.contextoIA(c, c.model.stages[this.viewStage()]));
  }

  protected asignar(): void {
    const c = this.find();
    if (!c || !this.seg.secCan('asignar')) return;
    const raiz = this.seg.agRoot(c), usuarios = this.seg.secLawyers(raiz);
    const id = prompt('Selecciona matrícula / usuario autorizado:\n' + usuarios.map(u => u.id + ' · ' + u.name).join('\n'), raiz.responsable);
    if (id === null) return;
    if (this.resolver(this.seg.reasignar(c, id))) this.refrescar();
  }
}
