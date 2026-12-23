import { Injectable, inject, signal } from '@angular/core';
import { ProcesosService } from './procesos';
import { SeguridadService } from './seguridad';
import { JuridicoStore, editorKey } from './store';
import { Caso, ConfigModelo, Etapa, Modelo, Vigencia } from './tipos';
import { uid, vigToday } from './util';

export interface PlanMigracion {
  merged: Etapa[]; targetIndex: number; blocked: boolean; locked: string[]; changes: number; reason: string;
}

/** Catálogo de modelos procesales: alta, vigencia, publicación y migración progresiva de expedientes. */
@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly store = inject(JuridicoStore);
  private readonly seg = inject(SeguridadService);
  private readonly motor = inject(ProcesosService);
  readonly activo = signal<string>(this.store.db.models[0]?.id ?? '');

  private get db() { return this.store.db; }
  private esAdmin(): boolean { return this.seg.rol() === 'admin'; }

  modelo(id = this.activo()): Modelo { return this.db.models.find(m => m.id === id) ?? this.db.models[0]; }

  borrador(id = this.activo()): ConfigModelo {
    let d: ConfigModelo | null = null;
    try { d = JSON.parse(localStorage.getItem(editorKey(id)) ?? 'null'); } catch { /* sin borrador */ }
    if (!d) { d = structuredClone(this.modelo(id).published ?? { stages: [], audit: [] }); localStorage.setItem(editorKey(id), JSON.stringify(d)); }
    return d;
  }

  guardarBorrador(id: string, d: ConfigModelo): void {
    this.store.auditDraft(editorKey(id), d);
    localStorage.setItem(editorKey(id), JSON.stringify(d));
    this.store.rev.update(n => n + 1);
  }

  // ---------- Catálogo de modelos ----------
  crear(name: string, materia: string, participacion: string): string | null {
    if (!this.esAdmin()) return 'Acceso denegado';
    if (!name.trim() || !materia.trim() || !participacion.trim()) return 'Captura nombre, materia y participación del IMSS.';
    const id = 'modelo-' + uid();
    this.db.models.push({ id, name: name.trim(), materia: materia.trim(), participacion: participacion.trim(), published: null as unknown as ConfigModelo, version: 0, vigencia: { inicio: vigToday(), fin: null } });
    localStorage.setItem(editorKey(id), JSON.stringify({ stages: [], audit: [] }));
    this.activo.set(id);
    this.store.persist();
    return null;
  }

  duplicar(name: string, materia: string, participacion: string): string | null {
    if (!this.esAdmin()) return 'Acceso denegado';
    if (!name.trim() || !materia.trim() || !participacion.trim()) return 'Captura nombre, materia y participación del IMSS.';
    const origen = this.modelo(), id = 'modelo-' + uid();
    const data = this.motor.modeloValido(this.borrador(origen.id)) ? this.borrador(origen.id) : origen.published;
    this.db.models.push({ id, name: name.trim(), materia: materia.trim(), participacion: participacion.trim(), published: null as unknown as ConfigModelo, version: 0 });
    localStorage.setItem(editorKey(id), JSON.stringify(structuredClone(data)));
    this.activo.set(id);
    this.store.persist();
    return null;
  }

  renombrar(id: string, name: string, materia: string, participacion: string): string | null {
    if (!this.esAdmin()) return 'Acceso denegado';
    if (!name.trim() || !materia.trim() || !participacion.trim()) return 'Captura nombre, materia y participación del IMSS.';
    Object.assign(this.modelo(id), { name: name.trim(), materia: materia.trim(), participacion: participacion.trim() });
    this.store.persist();
    return null;
  }

  setVigencia(id: string, inicio: string, fin: string): string | null {
    if (!this.esAdmin()) return 'Acceso denegado';
    const m = this.modelo(id);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || isNaN(Date.parse(inicio))) return 'Fecha inicial inválida';
    if (fin && (!/^\d{4}-\d{2}-\d{2}$/.test(fin) || isNaN(Date.parse(fin)) || fin < inicio)) return 'Fecha final inválida';
    const antes: Vigencia = m.vigencia ?? { inicio: null, fin: null };
    m.vigencia = { inicio, fin: fin || null };
    (m.vigenciaAuditoria ??= []).push({ fecha: new Date().toISOString(), antes, despues: m.vigencia });
    this.store.persist();
    return null;
  }

  eliminar(id: string): string | null {
    if (!this.esAdmin()) return 'Acceso denegado';
    const m = this.modelo(id);
    if (this.db.models.length <= 1) return 'No puedes eliminar el único modelo del catálogo.';
    const ligados = this.db.cases.filter(c => c.modelId === m.id);
    if (ligados.length) return 'No se puede eliminar «' + m.name + '» porque tiene ' + ligados.length + ' expediente(s) asociados.';
    if (!confirm('¿Eliminar el modelo «' + m.name + '»? Esta acción borrará su borrador y su publicación.')) return '';
    if (prompt('Para confirmar, escribe ELIMINAR:') !== 'ELIMINAR') return 'Eliminación cancelada.';
    (this.db.deletedModels ??= []).push({ model: m, draft: localStorage.getItem(editorKey(m.id)), at: new Date().toISOString() });
    this.db.models = this.db.models.filter(x => x.id !== id);
    localStorage.removeItem(editorKey(id));
    this.activo.set(this.db.models[0].id);
    this.store.persist();
    return null;
  }

  // ---------- Importación y publicación ----------
  publicarDelEditor(): string | null {
    if (!this.esAdmin()) return 'Acceso denegado';
    const draft = this.borrador();
    if (!this.motor.modeloValido(draft)) return 'No se encontró una configuración válida. Guarda primero al menos una etapa.';
    return this.publicar(this.modelo(), draft);
  }

  restablecer(): string | null {
    if (!this.esAdmin()) return 'Acceso denegado';
    if (!confirm('Esto reemplazará TODOS los modelos, expedientes y vinculaciones guardados en este navegador. ¿Continuar?')) return '';
    if (!confirm('Confirmación final: se eliminarán los casos actuales y sus historiales. Esta acción no se puede deshacer.')) return '';
    this.store.restablecer();
    this.activo.set(this.db.models[0].id);
    return null;
  }

  // ---------- Migración progresiva por etapa (v5.16) ----------
  stageHasActivity(c: Caso, id: string): boolean {
    if ((c.completed || []).includes(id)) return true;
    if (Object.values(c.values?.[id] || {}).some(v => v !== '' && v !== null && v !== undefined && v !== false)) return true;
    if (Object.values(c.documents?.[id] || {}).some(a => Array.isArray(a) && a.length)) return true;
    if (c.stageDates?.[id]?.captured) return true;
    if ((c.history || []).some(h => h.stageId === id && /captura guardada|etapa concluida|decisión|actividad alterna/i.test(h.message || ''))) return true;
    if (this.db.cases.some(x => x.parentCaseId === c.id && x.parentStageId === id)) return true;
    return !!c.alternate && c.model.stages[c.index]?.id === id;
  }

  stageMigrationPlan(c: Caso, next: ConfigModelo): PlanMigracion {
    const old = c.model.stages || [], incoming = next.stages || [];
    const oldById = new Map(old.map(x => [x.id, x])), nextById = new Map(incoming.map(x => [x.id, x]));
    const activeId = old[c.index]?.id ?? null;
    const locked = old.filter(x => this.stageHasActivity(c, x.id)).map(x => x.id);
    const protectedMissing = locked.filter(id => !nextById.has(id));
    const merged = incoming.map(st => (locked.includes(st.id) ? structuredClone(oldById.get(st.id)!) : structuredClone(st)));
    const incomingIds = new Set(merged.map(x => x.id));
    for (const id of protectedMissing) {
      const oldPos = old.findIndex(x => x.id === id);
      const nextOld = old.slice(oldPos + 1).find(x => incomingIds.has(x.id));
      const pos = nextOld ? merged.findIndex(x => x.id === nextOld.id) : merged.length;
      merged.splice(pos, 0, structuredClone(oldById.get(id)!));
      incomingIds.add(id);
    }
    const targetIndex = activeId ? merged.findIndex(x => x.id === activeId) : merged.length;
    const blocked = activeId !== null && targetIndex < 0;
    const insertedBefore = activeId ? merged.slice(0, Math.max(0, targetIndex)).some(x => !oldById.has(x.id)) : false;
    const protectedReordered = locked.some((id, i) => i > 0 && merged.findIndex(x => x.id === locked[i - 1]) > merged.findIndex(x => x.id === id));
    const changes = incoming.filter(x => !locked.includes(x.id)).length;
    return {
      merged, targetIndex, blocked: blocked || insertedBefore || protectedReordered, locked, changes,
      reason: insertedBefore ? 'Hay etapas nuevas antes de la etapa activa' : protectedReordered ? 'Se alteró el orden de etapas protegidas' : 'La etapa activa fue eliminada',
    };
  }

  /** Publica una nueva versión y actualiza solo las etapas sin actividad de los expedientes en trámite. */
  publicar(m: Modelo, draft: ConfigModelo): string | null {
    if (!this.motor.modeloValido(draft)) return 'La configuración no es válida.';
    const affected = this.db.cases.filter(c => c.modelId === m.id && c.index < c.model.stages.length);
    const plans = affected.map(c => ({ c, plan: this.stageMigrationPlan(c, draft) }));
    const applicable = plans.filter(x => !x.plan.blocked), review = plans.filter(x => x.plan.blocked);
    const concluidos = this.db.cases.filter(c => c.modelId === m.id && c.index >= c.model.stages.length).length;
    const message = 'Análisis de impacto · ' + m.name + '\n\nExpedientes activos: ' + affected.length + '\nActualizables: ' + applicable.length
      + '\nRequieren revisión (sin actualización): ' + review.length + '\nExpedientes concluidos (sin cambios): ' + concluidos
      + '\n\nLas etapas con actuaciones o capturas se conservarán en su versión anterior. ¿Publicar y aplicar a etapas pendientes compatibles?';
    if (!confirm(message)) return '';
    const previousVersion = m.version || 0, nextVersion = previousVersion + 1, now = new Date().toISOString();
    m.published = structuredClone(draft); m.version = nextVersion; m.publicadoEn = now;
    (m.historialPublicaciones ??= []).push({ version: nextVersion, fecha: now, modelo: structuredClone(draft), vigencia: structuredClone(m.vigencia ?? { inicio: null, fin: null }) });
    for (const { c, plan } of applicable) {
      c.stageConfigVersions ??= {};
      for (const st of c.model.stages) if (!c.stageConfigVersions[st.id]) c.stageConfigVersions[st.id] = c.modelVersion || previousVersion || 1;
      for (const st of plan.merged) if (!plan.locked.includes(st.id)) c.stageConfigVersions[st.id] = nextVersion;
      c.model.stages = plan.merged; c.index = plan.targetIndex; c.modelVersion = nextVersion;
      (c.migrationHistory ??= []).push({ at: now, from: previousVersion, to: nextVersion });
      this.store.log(c, 'Actualización progresiva del modelo v' + previousVersion + ' → v' + nextVersion + '; etapas ejecutadas conservadas: ' + plan.locked.length);
    }
    for (const { c, plan } of review) {
      (c.migrationHistory ??= []).push({ at: now, from: previousVersion, to: nextVersion, status: 'pendiente_revision' });
      this.store.log(c, 'Nueva versión v' + nextVersion + ' pendiente de revisión: ' + plan.reason);
    }
    this.db.published = structuredClone(draft);
    this.store.persist();
    alert('Versión ' + nextVersion + ' publicada. ' + applicable.length + ' expediente(s) actualizado(s), ' + review.length + ' pendiente(s) de revisión. Las etapas ejecutadas se conservaron.');
    return null;
  }
}
