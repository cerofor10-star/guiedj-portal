import { Injectable, inject } from '@angular/core';
import { SeguridadService } from './seguridad';
import { JuridicoStore } from './store';
import { Caso, ConfigModelo, Etapa, FechasEtapa, Modelo, Ruta, Variable } from './tipos';
import { dateError, dueDate, localToday, uid, vigActive } from './util';

export type Valores = Record<string, string | boolean>;
export type Archivos = Record<string, { name: string; size: number; type: string }[]>;
export interface FechasCaptura { captured: string; deadline: string; }

export interface FilaVencimiento {
  c: Caso; s: Etapa; v: Variable; due: string; left: number; done: boolean;
  status: 'Atendido' | 'Vencido' | 'Vence hoy' | 'Próximo a vencer' | 'Vigente';
}

const NO_AUTORIZADO = 'Operación no autorizada';

/** Motor procesal: crea expedientes, captura etapas, evalúa decisiones y enlaza procedimientos (v5.35). */
@Injectable({ providedIn: 'root' })
export class ProcesosService {
  private readonly store = inject(JuridicoStore);
  private readonly seg = inject(SeguridadService);

  private get db() { return this.store.db; }

  // ---------- Modelos ----------
  modeloValido(m: ConfigModelo | null | undefined): boolean {
    return !!m && Array.isArray(m.stages) && m.stages.length > 0 && m.stages.every(s => typeof s.id === 'string' && typeof s.name === 'string'
      && Array.isArray(s.vars) && Array.isArray(s.docs) && Array.isArray(s.branches) && s.vars.every(v => typeof v.id === 'string' && typeof v.name === 'string'));
  }

  modelosPublicados(): Modelo[] {
    return this.db.models.filter(m => m.published && this.modeloValido(m.published) && vigActive(m));
  }

  /** Copia de trabajo del modelo con solo los elementos vigentes hoy. */
  operativeSnapshot(m: Modelo): ConfigModelo {
    const day = new Date().toLocaleDateString('sv-SE'), d = structuredClone(m.published);
    d.stages = d.stages.filter(s => vigActive(s, day)).map(s => {
      s.vars = s.vars.filter(v => vigActive(v, day));
      s.docs = s.docs.filter(x => vigActive(x, day));
      s.branches = s.branches.filter(x => vigActive(x, day)).map(b => ({ ...b }));
      s.vars.forEach(v => v.rules = (v.rules || []).filter(r => vigActive(r, day)));
      const meta = s.vigenciasServicios || {};
      s.consults = (s.consults || []).filter(c => vigActive({ vigencia: meta['consult:' + c] }, day));
      s.links = (s.links || []).filter(c => vigActive({ vigencia: meta['link:' + c] }, day));
      return s;
    });
    const ids = new Set(d.stages.map(s => s.id));
    d.stages.forEach(s => s.branches = s.branches.filter(b => ids.has(b.noId) && ids.has(b.returnId) && s.vars.some(v => v.id === b.varId)));
    return d;
  }

  // ---------- Expedientes ----------
  caseRoot(c: Caso): Caso { return this.seg.agRoot(c); }

  caseFamily(c: Caso): Caso[] {
    const root = this.caseRoot(c);
    return this.db.cases.filter(x => this.seg.agScope(x) && this.caseRoot(x).id === root.id);
  }

  concluido(c: Caso): boolean { return c.index >= c.model.stages.length; }

  /** Crea el expediente; devuelve el caso o un mensaje de error. */
  crearCaso(folio: string, materia: string, modeloId: string): Caso | string {
    if (!this.seg.secCan('crear') || !this.seg.secMatter(materia)) return 'Acceso denegado';
    folio = folio.trim();
    const chosen = this.modelosPublicados().find(m => m.id === modeloId);
    if (!folio) return 'Captura el número de caso global.';
    if (this.db.cases.some(c => c.folio.toLowerCase() === folio.toLowerCase())) return 'Ya existe ese expediente.';
    if (!chosen || chosen.materia !== materia) return 'Selecciona una materia y un modelo válido.';
    const snapshot = this.operativeSnapshot(chosen);
    if (!snapshot.stages.length) return 'El modelo no tiene etapas vigentes.';
    const s = this.seg.sesion()!;
    const c: Caso = {
      id: uid(), folio, materia: chosen.materia, participacion: chosen.participacion, responsable: s.id, ooad: s.ooad,
      model: snapshot, modelVersion: chosen.version, modelId: chosen.id, globalCaseNumber: folio, index: 0,
      values: {}, documents: {}, completed: [], alternate: null, history: [], stageDates: {},
    };
    this.db.cases.push(c);
    this.store.flowRecord(c, 'enter', c.model.stages[0].id, 'Inicio del procedimiento');
    this.store.log(c, 'Expediente creado');
    this.store.persist();
    return c;
  }

  stagePermissions(s: Etapa) { return { allowEdit: false, allowDelete: false, allowReopen: false, ...(s.permissions || {}) }; }

  stageCanEdit(c: Caso, s: Etapa, viewStage: number): boolean {
    return this.seg.secCan('capturar') && this.seg.agScope(c)
      && ((viewStage === c.index && c.index < c.model.stages.length && !c.alternate) || (viewStage < c.index && this.stagePermissions(s).allowEdit));
  }

  private stageAudit(c: Caso, s: Etapa, kind: string, detail: string): void {
    (c.stageAudit ??= []).unshift({ at: new Date().toISOString(), stageId: s.id, kind, detail, actor: this.seg.rol() });
    this.store.log(c, kind + ' · ' + s.name + ' · ' + detail);
  }

  private autorizado(c: Caso): boolean { return this.seg.secCan('capturar') && this.seg.agScope(c); }

  // ---------- Fechas y vencimientos ----------
  deadlineRows(c: Caso): FilaVencimiento[] {
    const hoy = localToday();
    return c.model.stages.flatMap(s => s.vars.filter(v => v.type === 'fecha' && v.dateConfig?.enabled).map(v => {
      const r = v.dateConfig!, value = c.values[s.id]?.[v.id] as string, due = dueDate(value, r, this.db.deadlineCalendars);
      if (!due) return null;
      const target = r.target;
      const done = !!target && ((c.completed || []).includes(target)
        || Object.values(c.values).some(vals => vals[target] !== undefined && vals[target] !== null && vals[target] !== '' && vals[target] !== false));
      const left = Math.round((Date.parse(due) - Date.parse(hoy)) / 86400000);
      const status = done ? 'Atendido' : left < 0 ? 'Vencido' : left === 0 ? 'Vence hoy' : left <= r.alertDays ? 'Próximo a vencer' : 'Vigente';
      return { c, s, v, due, left, done, status } as FilaVencimiento;
    }).filter((x): x is FilaVencimiento => !!x));
  }

  validateDates(s: Etapa, vals: Valores): string {
    for (const v of s.vars.filter(x => x.type === 'fecha')) {
      const err = dateError(v, vals[v.id] as string);
      if (err) return err;
    }
    return '';
  }

  /** Bloquea o pide confirmación cuando hay plazos vencidos. Devuelve false si se cancela. */
  private deadlineGate(c: Caso, s: Etapa): boolean {
    for (const x of this.deadlineRows(c).filter(y => y.s.id === s.id && !y.done && y.left < 0)) {
      if (!x.v.dateConfig!.block) { if (!confirm(x.v.name + ' vencido. ¿Continuar?')) return false; continue; }
      const key = s.id + '/' + x.v.id + '/' + x.due;
      if (c.deadlineOverrides?.[key]) continue;
      if (this.seg.rol() !== 'admin' && this.seg.rol() !== 'supervisor') { alert('Plazo vencido: ' + x.v.name + '. Requiere autorización de supervisor.'); return false; }
      const reason = prompt('Justificación de autorización para ' + x.v.name);
      if (!reason?.trim()) return false;
      (c.deadlineOverrides ??= {})[key] = { reason, user: this.store.actor(), at: new Date().toISOString() };
      this.stageAudit(c, s, 'Autorización de vencimiento', reason);
      this.store.persist();
    }
    return true;
  }

  saveStageDates(c: Caso, f: FechasCaptura): string {
    const s = c.model.stages[c.index];
    if (f.deadline && f.captured && f.deadline < f.captured) return 'La fecha de vencimiento no puede ser anterior a la fecha de captura.';
    c.stageDates ??= {};
    const prev: FechasEtapa = c.stageDates[s.id] || {};
    c.stageDates[s.id] = { ...prev, captured: f.captured, deadline: f.deadline };
    this.store.persist();
    return '';
  }

  // ---------- Captura ----------
  private capturar(c: Caso, s: Etapa, vals: Valores, files: Archivos): void {
    const cur = { ...(c.values[s.id] || {}) };
    for (const v of s.vars) if (v.type !== 'documento' && v.id in vals) cur[v.id] = vals[v.id];
    c.values[s.id] = cur;
    for (const [id, list] of Object.entries(files)) {
      if (!list.length) continue;
      c.documents[s.id] ??= {};
      (c.documents[s.id][id] ??= []).push(...list.map(f => ({ name: f.name, size: f.size, type: f.type })));
    }
  }

  private sellarCaptura(c: Caso, s: Etapa): void {
    c.stageDates ??= {};
    c.stageDates[s.id] ??= {};
    c.stageDates[s.id].captured ||= new Date().toISOString().slice(0, 10);
  }

  /** Valida la captura; devuelve el motivo del rechazo o ''. */
  checkRequired(c: Caso, s: Etapa, vals: Record<string, string | boolean>): string {
    for (const v of s.vars) {
      const x = vals[v.id];
      if (v.required && v.type === 'documento' && !(c.documents[s.id]?.[v.id] || []).length) return 'Falta documento obligatorio: ' + v.name;
      if (v.required && v.type !== 'documento' && (x === undefined || x === null || x === '')) return 'Falta la variable obligatoria: ' + v.name;
      for (const r of v.rules || []) {
        if (r.kind === 'fecha_min_variable' && x) {
          const ref = s.vars.find(o => o.id === r.ref || o.name === r.ref), base = ref && vals[ref.id];
          if (ref && base && String(x) < String(base)) return r.message || v.name + ': no puede ser anterior a ' + ref.name;
        }
        if (r.kind === 'fecha_max_hoy' && x && (x as string) > new Date().toISOString().slice(0, 10)) return r.message || 'Fecha posterior a hoy';
        if (r.kind === 'numero_min' && x !== '' && Number(x) < Number(r.ref)) return r.message || 'Número inferior al mínimo';
        if (r.kind === 'numero_max' && x !== '' && Number(x) > Number(r.ref)) return r.message || 'Número superior al máximo';
      }
    }
    for (const d of s.docs) if (d.required && !(c.documents[s.id]?.[d.id] || []).length) return 'Falta documento obligatorio: ' + d.name;
    return '';
  }

  guardarCaptura(c: Caso, vals: Valores, files: Archivos, f: FechasCaptura): string | null {
    if (!this.autorizado(c)) return NO_AUTORIZADO;
    const s = c.model.stages[c.index];
    const err = this.validateDates(s, vals) || this.saveStageDates(c, f);
    if (err) return err;
    this.sellarCaptura(c, s);
    this.capturar(c, s, vals, files);
    this.store.log(c, 'Captura guardada en ' + s.name);
    this.store.persist();
    return null;
  }

  /** Guarda sin avisar (paso previo a avanzar o decidir). */
  private guardarSilencioso(c: Caso, s: Etapa, vals: Valores, files: Archivos): void {
    this.capturar(c, s, vals, files);
    this.store.persist();
  }

  // ---------- Decisiones ----------
  evalBranch(b: { varId?: string; op?: string; value?: string }, vals: Valores): boolean {
    const x = vals[b.varId ?? ''];
    switch (b.op) {
      case 'marcado': return x === true;
      case 'igual': return String(x).toLowerCase() === String(b.value).toLowerCase();
      case 'distinto': return String(x) !== String(b.value);
      case 'mayor': return Number(x) > Number(b.value);
      case 'menor': return Number(x) < Number(b.value);
      default: return false;
    }
  }

  routeConfigured(r: Ruta, c: Caso, s: Etapa): boolean {
    if (!r || !r.question?.trim() || !['pregunta', 'variable'].includes(r.evalType ?? '') || !r.noId || !c.model.stages.some(x => x.id === r.noId)) return false;
    if (r.targetId) { if (!c.model.stages.some(x => x.id === r.targetId)) return false; }
    else if (r.targetModelId) { if (!this.db.models.some(x => x.id === r.targetModelId && x.published)) return false; }
    else return false;
    if (r.evalType === 'variable' && (!r.varId || !s.vars.some(v => v.id === r.varId) || !r.op)) return false;
    return true;
  }

  routeResult(r: Ruta, c: Caso, stage: Etapa): boolean | null {
    if (r.evalType === 'pregunta') {
      const ans = c.decisionAnswers?.[stage.id]?.[r.id];
      return ans === 'si' ? true : ans === 'no' ? false : null;
    }
    const values = c.values?.[stage.id] || {};
    if (r.evalType === 'variable' || r.varId) return values[r.varId ?? ''] === undefined || values[r.varId ?? ''] === '' ? null : this.evalBranch(r, values);
    return null;
  }

  rutasVigentes(s: Etapa): Ruta[] { return [...(s.internalRoutes || []), ...(s.crossRoutes || [])].filter(r => vigActive(r)); }

  chooseRouteAnswer(c: Caso, id: string, value: 'si' | 'no'): void {
    const st = c.model.stages[c.index];
    ((c.decisionAnswers ??= {})[st.id] ??= {})[id] = value;
    const q = [...(st.internalRoutes || []), ...(st.crossRoutes || [])].find(r => r.id === id)?.question || id;
    this.store.log(c, 'Respuesta de decisión: ' + q + ' = ' + (value === 'si' ? 'Sí' : 'No'));
    this.store.persist();
  }

  processConditionalRoute(c: Caso, id: string, vals: Valores, files: Archivos, f: FechasCaptura): string | null {
    if (!this.autorizado(c)) return NO_AUTORIZADO;
    const s = c.model.stages[c.index], r = this.rutasVigentes(s).find(x => x.id === id);
    if (!r) return 'No se encontró la conexión.';
    if (!this.routeConfigured(r, c, s)) return 'Esta conexión heredada no tiene una decisión completa. Puedes avanzar normalmente.';
    const e = this.validateDates(s, vals);
    if (e) return e;
    this.guardarSilencioso(c, s, vals, files);
    if (!this.deadlineGate(c, s)) return '';
    const answer = this.routeResult(r, c, s);
    if (answer === null) return 'Responde Sí o No, o captura la variable.';
    if (!answer) {
      const dest = c.model.stages.findIndex(x => x.id === r.noId);
      if (dest < 0) return 'La etapa de continuación NO no existe.';
      const err = this.checkRequired(c, s, c.values[s.id] || {});
      if (err) return err;
      if (!confirm('Respuesta NO. ¿Continuar a «' + c.model.stages[dest].name + '»?')) return '';
      if (!c.completed.includes(s.id)) c.completed.push(s.id);
      this.store.flowRecord(c, 'branch', s.id, 'No · ' + r.question + ' → ' + c.model.stages[dest].name);
      c.index = dest;
      this.store.flowRecord(c, 'enter', c.model.stages[dest].id, 'Ruta NO');
      this.store.log(c, 'Decisión No: ' + r.question);
      this.store.persist();
      return null;
    }
    if (r.targetId) return this.applyInternalRoute(c, id, vals, files, f);
    if (r.targetModelId) { const x = this.launchCrossProcedure(c, r.targetModelId, id, vals, files); return typeof x === 'string' ? x : null; }
    return null;
  }

  applyInternalRoute(c: Caso, routeId: string, vals: Valores, files: Archivos, f: FechasCaptura): string | null {
    const s = c.model.stages[c.index], r = (s?.internalRoutes || []).find(x => x.id === routeId && vigActive(x));
    if (!r) return 'Ruta no disponible.';
    this.guardarSilencioso(c, s, vals, files);
    if (r.question && this.routeResult(r, c, s) !== true) return 'La condición de esta conexión no es SÍ.';
    const dest = c.model.stages.findIndex(x => x.id === r.targetId);
    if (dest < 0) return 'Etapa destino inexistente.';
    if (!confirm('¿Continuar a «' + c.model.stages[dest].name + '»?')) return '';
    const ef = this.saveStageDates(c, f);
    if (ef) return ef;
    this.guardarSilencioso(c, s, vals, files);
    const err = this.checkRequired(c, s, c.values[s.id]);
    if (err) return err;
    this.sellarCaptura(c, s);
    if (!c.completed.includes(s.id)) c.completed.push(s.id);
    this.store.flowRecord(c, 'branch', s.id, 'Sí · ' + (r.question || 'Conexión interna') + ' → ' + c.model.stages[dest].name);
    this.store.flowRecord(c, 'enter', c.model.stages[dest].id, 'Destino de bifurcación interna');
    c.routeReturn = r.returnId && r.returnId !== r.targetId ? { targetId: r.targetId, returnId: r.returnId, question: r.question || '' } : null;
    c.index = dest;
    this.store.log(c, 'Bifurcación interna: ' + s.name + ' → ' + c.model.stages[dest].name);
    this.store.persist();
    return null;
  }

  /** Concluye la etapa activa y continúa según la bifurcación configurada. */
  avanzar(c: Caso, vals: Valores, files: Archivos, f: FechasCaptura): string | null {
    if (!this.autorizado(c)) return NO_AUTORIZADO;
    const s = c.model.stages[c.index];
    const e = this.validateDates(s, vals);
    if (e) return e;
    const ef = this.saveStageDates(c, f);
    if (ef) return ef;
    this.sellarCaptura(c, s);
    if (this.db.cases.some(x => x.parentCaseId === c.id && x.parentStageId === s.id && x.crossRouteId && !x.crossResolved)) return 'Primero debe concluir y registrar el resultado del procedimiento vinculado.';
    this.guardarSilencioso(c, s, vals, files);
    if (!this.deadlineGate(c, s)) return '';
    if (this.rutasVigentes(s).some(r => this.routeConfigured(r, c, s))) return 'Ejecuta primero una decisión configurada.';
    const cur = c.values[s.id], err = this.checkRequired(c, s, cur);
    if (err) return err;
    if (c.routeReturn?.targetId === s.id) {
      const target = c.model.stages.findIndex(x => x.id === c.routeReturn!.returnId);
      if (target < 0) return 'No existe la etapa de retorno.';
      if (!c.completed.includes(s.id)) c.completed.push(s.id);
      this.store.flowRecord(c, 'branch', s.id, 'Retorno de ruta alterna → ' + c.model.stages[target].name);
      c.routeReturn = null;
      c.index = target;
      this.store.flowRecord(c, 'enter', c.model.stages[target].id, 'Retorno al flujo principal');
      this.store.log(c, 'Retorno de bifurcación a ' + c.model.stages[target].name);
      this.store.persist();
      return null;
    }
    const b = s.branches[0];
    if (b) {
      const yes = this.evalBranch(b, cur), target = c.model.stages.findIndex(x => x.id === (yes ? b.returnId : b.noId));
      if (target < 0) return 'El destino de la decisión no existe en el modelo.';
      if (yes) {
        c.alternate = { name: b.yes, returnId: b.returnId, note: '' };
        this.store.flowRecord(c, 'branch', s.id, 'Sí · ' + b.question + ' → ' + b.yes);
        this.store.log(c, 'Decisión Sí: ' + b.question + ' → ' + b.yes);
        this.store.persist();
        return null;
      }
      if (target <= c.index) return 'El destino debe ser posterior a la etapa actual.';
      c.completed.push(s.id);
      c.index = target;
      this.store.flowRecord(c, 'branch', s.id, 'No · ' + b.question + ' → ' + c.model.stages[target].name);
      this.store.flowRecord(c, 'enter', c.model.stages[target].id, 'Bifurcación tomada');
      this.store.log(c, 'Decisión No: ' + b.question + ' → ' + c.model.stages[target].name);
    } else {
      c.completed.push(s.id);
      c.index++;
      if (c.model.stages[c.index]) this.store.flowRecord(c, 'enter', c.model.stages[c.index].id, 'Avance procesal');
      this.store.log(c, 'Etapa concluida: ' + s.name);
    }
    this.store.persist();
    return null;
  }

  completeAlternate(c: Caso, note: string): string | null {
    if (!c.alternate) return null;
    note = note.trim();
    if (!note) return 'Registra las observaciones de atención de la prevención.';
    const target = c.model.stages.findIndex(x => x.id === c.alternate!.returnId);
    if (target <= c.index) return 'Destino de retorno inválido.';
    c.alternate.note = note;
    this.store.log(c, 'Actividad alterna concluida: ' + c.alternate.name + ' · ' + note);
    c.completed.push(c.model.stages[c.index].id);
    c.index = target;
    this.store.flowRecord(c, 'branch', c.model.stages[c.completed.length - 1]?.id || c.model.stages[0].id, 'Actividad alterna concluida');
    this.store.flowRecord(c, 'enter', c.model.stages[target].id, 'Retorno de bifurcación');
    c.alternate = null;
    this.store.persist();
    return null;
  }

  // ---------- Procedimientos vinculados ----------
  startLinkedProcedure(parent: Caso, viewStage: number, modelId: string): Caso | string {
    if (viewStage !== parent.index) return 'Abre la etapa activa para iniciar un procedimiento vinculado.';
    const m = this.db.models.find(x => x.id === modelId);
    if (!m || !m.published || !vigActive(m)) return 'Selecciona un modelo publicado y vigente.';
    const snapshot = this.operativeSnapshot(m);
    if (!snapshot.stages.length) return 'El modelo no tiene etapas vigentes.';
    const folio = parent.globalCaseNumber || parent.folio, origin = parent.model.stages[viewStage];
    const child: Caso = {
      id: uid(), folio, materia: m.materia, participacion: m.participacion, responsable: parent.responsable, ooad: parent.ooad,
      model: snapshot, modelVersion: m.version, modelId: m.id, index: 0, values: {}, documents: {}, completed: [], alternate: null,
      history: [], stageDates: {}, globalCaseNumber: folio, parentCaseId: parent.id, parentStageId: origin.id, parentStageName: origin.name, linkType: m.name,
    };
    this.db.cases.push(child);
    this.store.log(parent, 'Procedimiento vinculado creado: ' + child.folio + ' (' + m.name + ')');
    this.store.log(child, 'Vinculado a ' + parent.folio + ' · ' + origin.name);
    this.store.persist();
    return child;
  }

  launchCrossProcedure(parent: Caso, targetId: string, routeId: string | undefined, vals: Valores, files: Archivos): Caso | string {
    if (!this.autorizado(parent)) return NO_AUTORIZADO;
    const origin = parent.model.stages[parent.index];
    this.guardarSilencioso(parent, origin, vals, files);
    const routes = (origin.crossRoutes || []).filter(r => r.targetModelId === targetId && (!routeId || r.id === routeId) && vigActive(r)
      && (!this.routeConfigured(r, parent, origin) || this.routeResult(r, parent, origin) === true));
    const m = this.db.models.find(x => x.id === targetId);
    if (!routes.length || !m?.published || !vigActive(m)) return 'La condición de la conexión no se cumple o el modelo no está vigente.';
    if (this.db.cases.some(x => x.parentCaseId === parent.id && x.parentStageId === origin.id && x.crossRouteId && !x.crossResolved)) return 'Ya hay un procedimiento externo pendiente.';
    const snapshot = this.operativeSnapshot(m);
    if (!snapshot.stages.length) return 'El modelo destino no tiene etapas vigentes.';
    const folio = parent.globalCaseNumber || parent.folio;
    const child: Caso = {
      id: uid(), folio, materia: m.materia, participacion: m.participacion, responsable: parent.responsable, ooad: parent.ooad,
      model: snapshot, modelVersion: m.version, modelId: m.id, index: 0, values: {}, documents: {}, completed: [], alternate: null,
      history: [], stageDates: {}, globalCaseNumber: folio, parentCaseId: parent.id, parentStageId: origin.id, parentStageName: origin.name,
      linkType: m.name, crossRouteId: routes[0].id, crossResolved: false,
    };
    this.db.cases.push(child);
    this.store.flowRecord(parent, 'branch', origin.id, 'Sí · ' + (routes[0].question || 'Invocar ' + m.name) + ' → ' + m.name);
    this.store.flowRecord(parent, 'link', origin.id, 'Invocación de ' + m.name);
    this.store.flowRecord(child, 'enter', child.model.stages[0].id, 'Inicio de modelo vinculado');
    this.store.log(parent, 'Invocación de modelo ' + m.name + ' · caso global ' + folio);
    this.store.log(child, 'Procedimiento invocado desde ' + parent.folio + ' · ' + origin.name);
    this.store.persist();
    return child;
  }

  /** Rutas de retorno configuradas en la etapa de origen para el procedimiento vinculado concluido. */
  rutasRetorno(child: Caso): Ruta[] {
    const parent = this.db.cases.find(x => x.id === child.parentCaseId);
    const origin = parent?.model.stages.find(x => x.id === child.parentStageId);
    return (origin?.crossRoutes || []).filter(r => r.targetModelId === child.modelId);
  }

  resolveCrossProcedure(child: Caso, routeId: string): Caso | string | null {
    if (!this.autorizado(child)) return NO_AUTORIZADO;
    if (!child.crossRouteId || child.crossResolved || child.index < child.model.stages.length) return 'Concluye primero todas las etapas del procedimiento vinculado.';
    const parent = this.db.cases.find(x => x.id === child.parentCaseId);
    if (!parent) return 'No se encuentra el procedimiento que invocó este modelo.';
    const route = this.rutasRetorno(child).find(r => r.id === routeId);
    if (!route) return 'No existe una ruta de retorno configurada.';
    const destination = this.caseFamily(parent).find(x => x.modelId === (route.returnModelId || parent.modelId)) || parent;
    const idx = destination.model.stages.findIndex(x => x.id === route.returnStageId);
    if (idx < 0) return 'La etapa de retorno no existe en la versión del modelo que conserva el expediente.';
    const nombre = this.db.models.find(m => m.id === destination.modelId)?.name || destination.materia;
    if (!confirm('¿Regresar al modelo «' + nombre + '», etapa «' + destination.model.stages[idx].name + '»?')) return null;
    child.crossResolved = true;
    child.crossOutcome = route.outcome || 'Procedimiento concluido';
    child.crossResolvedAt = new Date().toISOString();
    const origin = parent.model.stages.find(x => x.id === child.parentStageId);
    parent.completed = parent.completed || [];
    if (origin && !parent.completed.includes(origin.id)) parent.completed.push(origin.id);
    destination.index = idx;
    this.store.flowRecord(destination, 'enter', destination.model.stages[idx].id, 'Retorno de procedimiento vinculado');
    destination.alternate = null;
    this.store.log(child, 'Retorno al modelo ' + destination.materia + ' · ' + destination.model.stages[idx].name);
    this.store.log(destination, 'Retorno desde ' + child.materia + ' · ' + child.model.stages.at(-1)?.name + ' → ' + destination.model.stages[idx].name);
    this.store.persist();
    return destination;
  }

  // ---------- Etapas concluidas ----------
  saveHistoricalStage(c: Caso, viewStage: number, vals: Valores, deadline: string): string | null {
    if (!this.autorizado(c)) return NO_AUTORIZADO;
    const s = c.model.stages[viewStage];
    const e = this.validateDates(s, vals);
    if (e) return e;
    if (viewStage >= c.index || !this.stagePermissions(s).allowEdit) return 'Esta etapa no permite edición histórica.';
    const old = structuredClone(c.values[s.id] || {}), nuevos: Valores = { ...old }, changes: string[] = [];
    for (const v of s.vars) {
      if (v.type === 'documento' || !(v.id in vals)) continue;
      if (JSON.stringify(vals[v.id]) !== JSON.stringify(old[v.id])) { nuevos[v.id] = vals[v.id]; changes.push(v.name + ': ' + JSON.stringify(old[v.id] ?? null) + ' → ' + JSON.stringify(vals[v.id])); }
    }
    const date = c.stageDates?.[s.id] || {};
    if (deadline !== String(date.deadline || '')) changes.push('Vencimiento: ' + (date.deadline || '—') + ' → ' + (deadline || '—'));
    if (!changes.length) return 'No hay cambios que guardar.';
    const reason = prompt('Motivo obligatorio de la modificación:');
    if (!reason?.trim()) return '';
    c.values[s.id] = nuevos;
    c.stageDates ??= {};
    (c.stageDates[s.id] ??= {}).deadline = deadline || null;
    this.stageAudit(c, s, 'Edición histórica', reason.trim() + ' · ' + changes.join('; '));
    (c.impactReviews ??= []).push({ at: new Date().toISOString(), stageId: s.id, status: 'pendiente_revision', reason: reason.trim() });
    this.store.persist();
    alert('Cambios guardados. Se registró una alerta para revisar el impacto en etapas posteriores.');
    return null;
  }

  deleteHistoricalCapture(c: Caso, viewStage: number): string | null {
    if (!this.autorizado(c)) return NO_AUTORIZADO;
    const s = c.model.stages[viewStage];
    if (viewStage >= c.index || !this.stagePermissions(s).allowDelete) return 'No está permitida la eliminación en esta etapa.';
    const candidates = s.vars.filter(v => c.values[s.id]?.[v.id] !== undefined);
    if (!candidates.length) return 'No hay valores capturados.';
    const key = prompt('Indica el número de la variable a eliminar:\n' + candidates.map((v, i) => (i + 1) + '. ' + v.name).join('\n'));
    if (!key) return '';
    const v = candidates[Number(key) - 1];
    if (!v) return 'Identificador de variable no válido.';
    const existing = c.values[s.id]?.[v.id];
    if (existing === undefined) return 'La variable no tiene captura.';
    const reason = prompt('Justificación de eliminación:');
    if (!reason?.trim()) return '';
    if (!confirm('Esta acción da de baja el valor de ' + v.name + '. Se conservará en auditoría. ¿Confirmar?')) return '';
    (c.deletedValues ??= []).push({ stageId: s.id, varId: v.id, value: existing, reason, user: this.store.actor(), at: new Date().toISOString() });
    delete c.values[s.id][v.id];
    this.stageAudit(c, s, 'Baja lógica de valor', reason.trim() + ' · Variable ' + v.name + ' (' + v.id + ')');
    (c.impactReviews ??= []).push({ at: new Date().toISOString(), stageId: s.id, status: 'pendiente_revision', reason: 'Eliminación de ' + v.name });
    this.store.persist();
    return null;
  }

  reopenHistoricalStage(c: Caso, viewStage: number): string | null {
    if (!this.autorizado(c)) return NO_AUTORIZADO;
    const s = c.model.stages[viewStage];
    if (viewStage >= c.index || !this.stagePermissions(s).allowReopen) return 'Reapertura no autorizada.';
    if (this.db.cases.some(x => x.parentCaseId === c.id && !x.crossResolved)) return 'Hay procedimientos vinculados activos. Revisa antes de reabrir.';
    const reason = prompt('Justificación de reapertura:');
    if (!reason?.trim()) return '';
    if (!confirm('La reapertura moverá la etapa activa y requerirá revisión de las etapas posteriores. ¿Continuar?')) return '';
    c.index = viewStage;
    this.store.flowRecord(c, 'reopen', s.id, 'Reapertura formal');
    c.completed = (c.completed || []).filter(id => id !== s.id);
    this.stageAudit(c, s, 'Reapertura formal', reason.trim());
    (c.impactReviews ??= []).push({ at: new Date().toISOString(), stageId: s.id, status: 'pendiente_revision', reason: 'Reapertura' });
    this.store.persist();
    return null;
  }

  // ---------- Lectura documental local (solo .txt / .csv, coincidencias exactas) ----------
  catalogoDe(v: Variable) {
    const c = this.db.catalogs.find(x => x.id === v.catalogId) || this.db.catalogs.find(x => x.id === 'autoridades');
    return { c, key: v.catalogKey || c?.keyField || '', label: v.catalogLabel || c?.labelField || '' };
  }

  proponerDesdeTexto(s: Etapa, docId: string, fileName: string, txt: string): { id: string; value: string | boolean; source: string; evidence: string }[] {
    const lines = txt.split(/\r?\n/).map(x => x.trim()).filter(Boolean), out = [];
    for (const v of s.vars.filter(x => x.type !== 'documento' && x.extractEnabled && (!x.extractSource || x.extractSource === docId))) {
      const name = v.name.trim().toLocaleLowerCase('es');
      const line = lines.find(x => x.toLocaleLowerCase('es').startsWith(name + ':') || x.toLocaleLowerCase('es').startsWith(name + ' -'));
      if (!line) continue;
      const raw = line.slice(v.name.length).replace(/^\s*[:\-]\s*/, '').trim();
      if (!raw) continue;
      let value = raw;
      if (v.type === 'catalogo') {
        const { c: cat, key, label } = this.catalogoDe(v);
        const row = cat?.rows.find(r => String(r[label]).toLocaleLowerCase('es') === raw.toLocaleLowerCase('es') || String(r[key]) === raw);
        if (!row) continue;
        value = String(row[key]);
      }
      if (v.type === 'numero' && !/^[-+]?\d+(\.\d+)?$/.test(raw)) continue;
      if (v.type === 'fecha' && !/^\d{4}-\d{2}-\d{2}$/.test(raw)) continue;
      if (v.type === 'check' && !/^(sí|si|no|true|false)$/i.test(raw)) continue;
      out.push({ id: v.id, value: v.type === 'check' ? /^(sí|si|true)$/i.test(raw) : value, source: fileName, evidence: line });
    }
    return out;
  }

  registrarExtraccion(c: Caso, s: Etapa, p: { id: string; value: string | boolean; source: string; evidence: string }): void {
    (c.extractionAudit ??= []).push({ at: new Date().toISOString(), stageId: s.id, varId: p.id, source: p.source, evidence: p.evidence, value: p.value, actor: this.seg.rol(), status: 'propuesta_aceptada' });
    this.store.persist();
  }

  // ---------- Asistente de IA (solo registro local) ----------
  saveAIQuery(c: Caso, stageId: string, question: string): string | null {
    if (!this.autorizado(c)) return NO_AUTORIZADO;
    const q = question.trim(), st = c.model.stages.find(x => x.id === stageId);
    if (!q || !st) return 'Escribe una consulta o una observación.';
    ((c.aiNotes ??= {})[stageId] ??= []).unshift({ id: uid(), at: new Date().toLocaleString('es-MX'), question: q, answer: null, status: 'Pendiente de análisis externo' });
    this.store.log(c, 'Consulta de IA registrada en ' + st.name);
    this.store.persist();
    return null;
  }

  contextoIA(c: Caso, st: Etapa): string {
    const vals = c.values[st.id] || {};
    const parts = st.vars.map(v => v.name + ': ' + (v.type === 'documento'
      ? 'Documento adjunto: ' + (c.documents[st.id]?.[v.id] || []).map(f => f.name).join(', ') : String(vals[v.id] ?? 'Sin capturar')));
    const docs = (st.docs || []).map(d => d.name + ': ' + (c.documents[st.id]?.[d.id] || []).map(f => f.name).join(', '));
    return 'Expediente: ' + c.folio + '\nMateria: ' + c.materia + '\nEtapa: ' + st.name + '\n' + parts.concat(docs).join('\n')
      + '\n\nSolo se muestra información local; no se envía a ningún modelo de IA.';
  }
}
