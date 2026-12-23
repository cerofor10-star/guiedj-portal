import { Injectable, signal } from '@angular/core';
import { CATALOG_DEFINITIONS } from './catalogos';
import { buildLegalModels } from './modelos-demo';
import { Caso, DB, RegistroAuditoria, Seguridad } from './tipos';
import { uid } from './util';

export const KEY = 'imss_juridico_laboratorio_v535';
export const editorKey = (id: string): string => 'juridico_modelador_v535_' + id;

export const ROLES_DEFAULT: Record<string, string[]> = {
  operativo: ['consultar', 'crear', 'capturar', 'agenda'],
  supervisor: ['consultar', 'crear', 'capturar', 'agenda', 'asignar'],
  central: ['consultar', 'delegar', 'revertir'],
  admin: ['consultar', 'administrar'],
};

export function seguridadInicial(): Seguridad {
  return {
    roles: structuredClone(ROLES_DEFAULT),
    users: [
      { id: 'admin.demo', name: 'Administrador de seguridad', ooad: 'NACIONAL', roles: ['admin'], matters: ['*'], active: true },
      { id: 'central.demo', name: 'Supervisor Central', ooad: 'NACIONAL', roles: ['central'], matters: ['*'], active: true },
      { id: 'supervisor.demo', name: 'Supervisor Morelos', ooad: 'MORELOS', roles: ['supervisor'], matters: ['*'], active: true },
      { id: 'operativo.demo', name: 'Abogado laboral Morelos', ooad: 'MORELOS', roles: ['operativo'], matters: ['Laboral'], active: true },
      { id: 'fiscal.demo', name: 'Abogado fiscal Morelos', ooad: 'MORELOS', roles: ['operativo'], matters: ['Fiscal'], active: true },
    ],
    grants: [],
    audit: [],
  };
}

/** Base de datos local del prototipo (localStorage) con registro de auditoría por registro. */
@Injectable({ providedIn: 'root' })
export class JuridicoStore {
  /** Quién realiza el cambio, para la bitácora de auditoría. */
  actor: () => string = () => 'Sistema / migración';
  /** Cambia cada vez que se guarda; las pantallas lo leen para refrescarse. */
  readonly rev = signal(0);
  db: DB = this.cargar();

  constructor() { this.persist(); }

  private cargar(): DB {
    try {
      const x = JSON.parse(localStorage.getItem(KEY) ?? 'null') as DB | null;
      if (x && Array.isArray(x.cases) && Array.isArray(x.models) && x.models.length && x.security) return x;
    } catch { /* se crea una base limpia */ }
    return this.base();
  }

  /** Configuración limpia: tres modelos publicados, catálogos y ningún expediente. */
  base(): DB {
    const models = buildLegalModels();
    for (const m of models) localStorage.setItem(editorKey(m.id), JSON.stringify(m.published));
    return {
      published: structuredClone(models[0].published), draft: null, models, catalogs: structuredClone(CATALOG_DEFINITIONS),
      cases: [], agenda: [], security: seguridadInicial(), auditRegistry: {},
      deadlineCalendars: [{ id: 'general', name: 'General (solo fines de semana; configurar inhábiles)', days: [] }],
    };
  }

  /** Restablece modelos jurídicos y borra los casos (conserva usuarios y auditoría de seguridad). */
  restablecer(): void {
    Object.keys(localStorage).filter(k => k.startsWith('juridico_modelador_v535_')).forEach(k => localStorage.removeItem(k));
    const limpia = this.base();
    Object.assign(this.db, { published: limpia.published, models: limpia.models, catalogs: limpia.catalogs, cases: [], agenda: [] });
    this.persist();
  }

  persist(): boolean {
    this.db.auditRegistry ??= {};
    this.auditRecords(this.db, 'main', this.db.auditRegistry);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.db));
    } catch {
      alert('No fue posible guardar localmente. Exporta o libera espacio del navegador.');
      return false;
    }
    this.rev.update(n => n + 1);
    return true;
  }

  // ---- Bitácora por registro (alta, cambio, baja lógica) ----
  private auditRecords(root: unknown, scope: string, registry: Record<string, RegistroAuditoria>): void {
    const seen = new Set<string>(), now = new Date().toISOString(), actor = this.actor();
    const omitidas = ['auditRegistry', 'audit', 'history', 'stageAudit', 'extractionAudit', 'deadlineOverrides'];
    const walk = (x: unknown, path: string): void => {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach((v, i) => walk(v, path + '/' + ((v as { id?: string })?.id || i))); return; }
      const own: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
        if (omitidas.includes(k)) continue;
        if (v === null || typeof v !== 'object') own[k] = v;
        else if (!Array.isArray(v) && !(v as { id?: string }).id && Object.values(v).every(z => z === null || typeof z !== 'object')) own[k] = v;
        else walk(v, path + '/' + k);
      }
      if (!Object.keys(own).length) return;
      const key = scope + path, value = JSON.stringify(own);
      seen.add(key);
      const r = registry[key];
      if (!r) {
        registry[key] = { usuarioInsercion: actor, fechaInsercion: now, fechaCambio: null, fechaBaja: null, version: 1, value, history: [{ at: now, user: actor, action: 'Alta', after: value }] };
      } else if (r.value !== value || r.fechaBaja) {
        r.history.push({ at: now, user: actor, action: 'Cambio / reactivación', before: r.value, after: value });
        Object.assign(r, { value, usuarioCambio: actor, fechaCambio: now, fechaBaja: null, usuarioBaja: null, version: r.version + 1 });
      }
    };
    walk(root, '');
    for (const [k, r] of Object.entries(registry)) {
      if (k.startsWith(scope + '/') && !seen.has(k) && !r.fechaBaja) {
        r.fechaBaja = now; r.usuarioBaja = actor; r.version++;
        r.history.push({ at: now, user: actor, action: 'Baja lógica', before: r.value });
      }
    }
  }

  /** Registra en la bitácora los cambios de un borrador del modelador. */
  auditDraft(key: string, data: unknown): void {
    this.db.auditRegistry ??= {};
    this.auditRecords(data, 'draft:' + key, this.db.auditRegistry);
    this.persist();
  }

  // ---- Utilidades de expediente ----
  log(c: Caso, message: string): void {
    const now = new Date(), i = Math.min(c.index, c.model.stages.length - 1), st = c.model.stages[i];
    c.history.unshift({ at: now.toLocaleString('es-MX'), iso: now.toISOString(), stageId: st?.id ?? '', stageName: st?.name ?? '', message });
  }

  flowRecord(c: Caso, type: string, stageId: string | undefined, detail?: string): void {
    (c.flowEvents ??= []).push({ id: uid(), iso: new Date().toISOString(), type, stageId, detail: detail || '' });
  }
}
