import { Injectable, computed, inject, signal } from '@angular/core';
import { JuridicoStore } from './store';
import { Caso, Concesion, Usuario } from './tipos';
import { localToday, uid } from './util';

export type Rol = 'admin' | 'central' | 'supervisor' | 'operativo';
export const PERMISOS = ['consultar', 'crear', 'capturar', 'agenda', 'asignar', 'delegar', 'administrar', 'revertir'];
const SESION = 'jur.sesion.v535';
const SESION_EXT = 'jur.sesion.externa';

/** Sesión de demostración y reglas de acceso (secCan, secMatter, agScope del prototipo). */
@Injectable({ providedIn: 'root' })
export class SeguridadService {
  private readonly store = inject(JuridicoStore);
  readonly sesion = signal<Usuario | null>(this.leer());
  readonly isLoggedIn = computed(() => this.sesion() !== null);
  readonly rol = computed<Rol>(() => {
    const s = this.sesion();
    return (['admin', 'central', 'supervisor', 'operativo'] as Rol[]).find(r => s?.roles.includes(r)) ?? 'operativo';
  });

  constructor() { this.store.actor = () => this.sesion()?.id ?? 'Sistema / migración'; }

  private leer(): Usuario | null {
    try {
      const ext = sessionStorage.getItem(SESION_EXT);
      if (ext) return JSON.parse(ext) as Usuario;
      const id = sessionStorage.getItem(SESION);
      return this.store.db.security.users.find(u => u.id === id && u.active) ?? null;
    } catch { return null; }
  }

  usuariosActivos(): Usuario[] { return this.store.db.security.users.filter(u => u.active); }

  entrar(id: string): boolean {
    const u = this.store.db.security.users.find(x => x.id === id && x.active);
    if (!u) return false;
    sessionStorage.removeItem(SESION_EXT);
    sessionStorage.setItem(SESION, u.id);
    this.sesion.set(u);
    return true;
  }

  /** Sesión de un usuario autenticado por el microservicio de login (sus roles vienen del token). */
  entrarExterno(u: Usuario): void {
    sessionStorage.removeItem(SESION);
    sessionStorage.setItem(SESION_EXT, JSON.stringify(u));
    this.sesion.set(u);
  }

  salir(): void { sessionStorage.removeItem(SESION); sessionStorage.removeItem(SESION_EXT); this.sesion.set(null); }

  // ---- Permisos ----
  secMatter(m: string): boolean {
    const s = this.sesion();
    return !!s && (s.matters.includes('*') || s.matters.includes(m));
  }

  secCan(p: string, c?: Pick<Caso, 'materia' | 'id'>): boolean {
    const s = this.sesion();
    if (!s?.active) return false;
    const hoy = localToday();
    const g = this.store.db.security.grants.filter(x => x.user === s.id && x.permission === p && !x.revoked && x.start <= hoy
      && (!x.end || x.end >= hoy) && (!x.matter || x.matter === c?.materia) && (!x.caseId || x.caseId === c?.id));
    if (g.some(x => x.deny)) return false;
    return s.roles.some(r => (this.store.db.security.roles[r] || []).includes(p)) || g.some(x => !x.deny);
  }

  secAudit(action: string, data: unknown): void {
    this.store.db.security.audit.push({ id: uid(), action, data, user: this.sesion()?.id, at: new Date().toISOString() });
    this.store.persist();
  }

  // ---- Alcance sobre expedientes ----
  agCentral(): boolean { return this.rol() === 'central' || this.rol() === 'admin'; }

  agRoot(c: Caso): Caso {
    return c.parentCaseId ? this.agRoot(this.store.db.cases.find(x => x.id === c.parentCaseId) ?? { ...c, parentCaseId: undefined }) : c;
  }

  agScope(c: Caso | undefined | null): boolean {
    const s = this.sesion();
    if (!c || !s || !this.secCan('consultar')) return false;
    const r = this.agRoot(c);
    return (this.agCentral() || r.ooad === s.ooad) && this.secMatter(c.materia)
      && (this.rol() !== 'operativo' || r.responsable === s.id || (r.collaborators || []).includes(s.id));
  }

  /** Abogados operativos del OOAD del expediente (o de la sesión) que pueden llevar la materia. */
  secLawyers(c?: Caso): Usuario[] {
    const s = this.sesion();
    const ooad = c ? this.agRoot(c).ooad : s?.ooad;
    return this.store.db.security.users.filter(u => u.active && u.ooad === ooad && u.roles.includes('operativo')
      && (!c || u.matters.includes('*') || u.matters.includes(c.materia)));
  }

  materiasConocidas(): string[] {
    return [...new Set([...this.store.db.models.map(m => m.materia), 'Laboral', 'Fiscal', 'Civil', 'Mercantil', 'Penal', 'Administrativo', 'Contencioso administrativo', 'Amparo'])];
  }

  // ---- Administración de usuarios y delegaciones ----
  altaUsuario(id: string, name: string, ooad: string, roles: string[], matters: string[]): string | null {
    if (!this.secCan('administrar')) return 'Acceso denegado';
    const db = this.store.db.security;
    if (!id || !name || !ooad || roles.some(r => !db.roles[r]) || matters.some(m => m !== '*' && !this.materiasConocidas().includes(m)) || db.users.some(u => u.id === id))
      return 'Revisa los datos o el usuario duplicado';
    db.users.push({ id, name, ooad, roles, matters, active: true });
    this.secAudit('Alta usuario', { id });
    return null;
  }

  otorgar(user: string, reason: string, start: string, end: string, matter: string, caseId: string): string | null {
    if (!this.secCan('delegar')) return 'Acceso denegado';
    const s = this.sesion()!;
    start ||= localToday();
    if (!user || user === s.id || !reason || (end && end < start) || (matter && !this.materiasConocidas().includes(matter))) return 'Autorización inválida';
    const g: Concesion = { id: uid(), user, permission: 'revertir', reason, start, end, matter, caseId, by: s.id };
    this.store.db.security.grants.push(g);
    this.secAudit('Delegación', g);
    return null;
  }

  revocar(id: string, reason: string): void {
    if (!this.secCan('delegar')) return;
    const g = this.store.db.security.grants.find(x => x.id === id);
    if (!g || !reason.trim()) return;
    g.revoked = true; g.revokedBy = this.sesion()!.id; g.revokedAt = new Date().toISOString();
    this.secAudit('Revocación', { id, reason });
  }

  reasignar(c: Caso, id: string): string | null {
    const raiz = this.agRoot(c);
    if (!this.secLawyers(raiz).some(u => u.id === id)) return 'Abogado no autorizado';
    const old = raiz.responsable;
    raiz.responsable = id;
    this.secAudit('Reasignación', { caseId: raiz.id, old, id });
    return null;
  }
}
