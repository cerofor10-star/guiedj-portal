import { Caso, Etapa, EventoFlujo } from './tipos';
import { JuridicoStore } from './store';
import { dateShort } from './util';

/** Nodo de etapa del Mapa Procesal Vivo. */
export interface NodoEtapa {
  c: Caso; st: Etapa; activa: boolean; estado: string; captura: string; vence: string | null; docs: string[];
}
export interface Decision { etiqueta: string; pregunta: string; actividad: string; resultado: string; destino: string; retorno: string; alterna: string; }
export type Alterno =
  | { tipo: 'hijo'; pregunta: string; hijo: DiagModelo; retorno: string }
  | { tipo: 'local'; etiqueta: string; pregunta: string; info: Decision };
export interface FilaEtapa { nodo: NodoEtapa; alternos: Alterno[]; }
export interface DiagModelo { c: Caso; nombre: string; folio: string; vinculado: boolean; filas: FilaEtapa[]; sueltos: DiagModelo[]; aviso?: string; }

/** Reconstruye, desde el historial del expediente, solo lo realmente recorrido (v5.27). */
export class Flujo {
  constructor(private readonly store: JuridicoStore) {}

  private nombreModelo(c: Caso): string { return this.store.db.models.find(m => m.id === c.modelId)?.name || c.materia; }

  visited(c: Caso): Set<string> {
    const stages = c.model.stages || [], v = new Set(c.completed || []);
    if (c.index < stages.length) v.add(stages[c.index].id); else stages.forEach(s => v.add(s.id));
    for (const e of c.flowEvents || []) if (e.stageId && stages.some(s => s.id === e.stageId)) v.add(e.stageId);
    for (const h of c.history || []) {
      if (h.stageId && /Etapa concluida|Captura guardada|Decisión Sí|Decisión No|Actividad alterna concluida|Reapertura formal|Edición histórica|Eliminación física/.test(h.message || '')) v.add(h.stageId);
    }
    return v;
  }

  timeline(c: Caso): EventoFlujo[] {
    const stages = c.model.stages || [], visited = this.visited(c);
    const events = (c.flowEvents || []).filter(e => ['enter', 'branch', 'reopen'].includes(e.type));
    if (!events.some(e => e.type === 'enter')) {
      stages.forEach((st, i) => { if (visited.has(st.id)) events.push({ id: '', type: 'enter', stageId: st.id, iso: '2000-01-01T00:00:' + String(i).padStart(2, '0') + 'Z', detail: '', legacy: true }); });
    } else {
      for (const st of stages) if (visited.has(st.id) && !events.some(e => e.stageId === st.id && e.type === 'enter')) events.push({ id: '', type: 'enter', stageId: st.id, iso: '2000-01-01T00:00:00Z', detail: '', legacy: true });
    }
    for (const h of c.history || []) {
      if (!/Decisión Sí|Decisión No|Actividad alterna concluida|Reapertura formal|Bifurcación interna:/.test(h.message || '')) continue;
      if (events.some(e => e.type === 'branch' && e.iso === h.iso)) continue;
      const m = (h.message || '').match(/^Bifurcación interna:\s*(.*?)\s*→/);
      const origin = m ? stages.find(st => st.name.trim() === m[1].trim()) : null;
      events.push({ id: '', type: 'branch', stageId: origin?.id || h.stageId, iso: h.iso || '', detail: h.message, legacy: true });
    }
    return events.filter(e => stages.some(s => s.id === e.stageId)).sort((a, b) => (a.iso || '').localeCompare(b.iso || ''));
  }

  decision(c: Caso, e: EventoFlujo): Decision {
    const st = c.model.stages.find(s => s.id === e.stageId), detail = e.detail || '', raw = detail.replace(/^Decisión\s+(Sí|No):\s*/i, '');
    const b = (st?.branches || []).find(x => raw.includes(x.question)) || (st?.branches || [])[0];
    const cfg = (st?.internalRoutes || []).concat(st?.crossRoutes || []).find(r => r.question && raw.includes(r.question));
    const interna = /Bifurcación interna:|Ruta interna ejecutada/i.test(detail);
    const yes = /^(Sí\b|Decisión Sí:)/i.test(detail), no = /^(No\b|Decisión No:)/i.test(detail);
    const destino = cfg?.returnId ? c.model.stages.find(x => x.id === cfg.returnId)?.name
      : st && b ? c.model.stages.find(x => x.id === (yes ? b.returnId : b.noId))?.name : '';
    const finished = (c.history || []).some(h => /Actividad alterna concluida/.test(h.message || '') && (!e.iso || !h.iso || h.iso >= e.iso));
    return {
      etiqueta: interna ? '↗ Ruta interna ejecutada' : yes ? 'SÍ · Ruta alterna ejecutada' : no ? 'NO · Ruta ejecutada' : 'Bifurcación ejecutada',
      pregunta: cfg?.question || b?.question || raw || 'Decisión ejecutada', actividad: yes ? b?.yes || '' : '',
      resultado: yes ? 'Se tomó la respuesta Sí' : no ? 'Se tomó la respuesta No' : detail,
      destino: destino ? (yes ? 'Retorno a: ' : 'Continuación en: ') + destino : '',
      retorno: '', alterna: yes ? (finished ? '✓ Actividad alterna concluida' : '◉ Actividad alterna en proceso') : '',
    };
  }

  private nodo(c: Caso, st: Etapa): NodoEtapa {
    const d = c.stageDates?.[st.id] || {}, buckets = c.documents?.[st.id] || {};
    const finished = (c.completed || []).includes(st.id) || c.index >= c.model.stages.length, activa = c.index < c.model.stages.length && c.model.stages[c.index].id === st.id;
    return {
      c, st, activa, estado: activa ? '◉ Actual' : finished ? '✓ Concluida' : '↺ Recorrida', captura: dateShort(d.captured), vence: d.deadline ? dateShort(d.deadline) : null,
      docs: Object.values(buckets).flatMap(x => (Array.isArray(x) ? x : [])).filter(x => x?.name).map(x => x.name),
    };
  }

  pregunta(c: Caso, child: Caso): string {
    const events = this.timeline(c).filter(e => e.stageId === child.parentStageId && ['branch', 'link'].includes(e.type));
    const route = c.model.stages.find(x => x.id === child.parentStageId)?.crossRoutes?.find(x => x.id === child.crossRouteId);
    const found = events.find(e => /Sí|Invocación|enlace|vinculad/i.test(e.detail || ''));
    return route?.question || found?.detail?.replace(/^(Sí · |Invocación de )/, '') || '¿Invocar el procedimiento vinculado?';
  }

  diagrama(c: Caso, family: Caso[], depth: number, seen: Set<string>): DiagModelo {
    const base = { c, nombre: this.nombreModelo(c), folio: c.folio || c.globalCaseNumber || '', vinculado: depth > 0, filas: [] as FilaEtapa[], sueltos: [] as DiagModelo[] };
    if (seen.has(c.id)) return { ...base, aviso: 'Referencia circular detectada: ' + base.nombre };
    seen.add(c.id);
    const stages = c.model.stages || [], timeline = this.timeline(c), entered: string[] = [], porEtapa = new Map<string, EventoFlujo[]>();
    for (const e of timeline) {
      if (e.type === 'enter' && !entered.includes(e.stageId!)) entered.push(e.stageId!);
      if (e.type === 'branch' && !/Actividad alterna concluida/i.test(e.detail || '')) {
        const arr = porEtapa.get(e.stageId!) || [];
        if (!arr.some(x => x.iso === e.iso && x.detail === e.detail)) arr.push(e);
        porEtapa.set(e.stageId!, arr);
      }
    }
    for (const h of c.history || []) {
      if (!/Decisión (Sí|No):|Bifurcación interna:/.test(h.message || '')) continue;
      const m = (h.message || '').match(/^Bifurcación interna:\s*(.*?)\s*→/), origin = m ? stages.find(st => st.name.trim() === m[1].trim()) : null;
      const oid = origin?.id || h.stageId, arr = porEtapa.get(oid) || [];
      if (!arr.some(x => x.detail === h.message || x.iso === h.iso)) arr.push({ id: '', type: 'branch', stageId: oid, detail: h.message, iso: h.iso });
      porEtapa.set(oid, arr);
    }
    const visited = this.visited(c);
    for (const st of stages) if (visited.has(st.id) && !entered.includes(st.id)) entered.push(st.id);
    const children = family.filter(x => x.parentCaseId === c.id);
    if (!entered.length) { const st = stages[c.index] || stages[0]; if (st) entered.push(st.id); }
    for (const id of entered) {
      const st = stages.find(x => x.id === id);
      if (!st) continue;
      const eventos = porEtapa.get(st.id) || [], invocados = children.filter(x => x.parentStageId === st.id);
      const otros = eventos.filter(e => !invocados.some(ch => (e.detail || '').includes(this.nombreModelo(ch))) && !/Invocación de/.test(e.detail || ''));
      const alternos: Alterno[] = [
        ...invocados.map(ch => ({
          tipo: 'hijo' as const, pregunta: this.pregunta(c, ch), hijo: this.diagrama(ch, family, depth + 1, new Set(seen)),
          retorno: (ch.crossResolved || ch.index >= ch.model.stages.length ? 'Retorno ejecutado' : 'Retorno previsto') + ' a ' + base.nombre + (ch.parentStageName ? ' · desde ' + ch.parentStageName : ''),
        })),
        ...otros.map(e => { const info = this.decision(c, e); return { tipo: 'local' as const, etiqueta: /^(No\b|Decisión No:)/i.test(e.detail || '') ? 'NO →' : 'SÍ →', pregunta: info.pregunta, info }; }),
      ];
      base.filas.push({ nodo: this.nodo(c, st), alternos });
    }
    base.sueltos = children.filter(ch => !entered.includes(ch.parentStageId!)).map(ch => this.diagrama(ch, family, depth + 1, new Set(seen)));
    return base;
  }
}
