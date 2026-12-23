import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AUTH_CONFIG } from './auth-config';
import { SeguridadService } from './juridico/seguridad';
import { Usuario } from './juridico/tipos';

export interface Perfil { nombre: string; rol?: string; matricula?: string; cuenta?: string; dominio?: string; }

/** Contraseña única de las cuentas de demostración (solo en el build `demo`). */
export const CLAVE_DEMO = 'IMSS2026';

/** Respuesta de login y refresh del microservicio (planas, vigencias en segundos). */
interface RespuestaToken { tokenAcceso: string; tipo: string; expiraEn: number; refreshToken: string; refreshExpiraEn: number; }
/** Respuesta de /me y /validar. */
interface RespuestaMe { valido: boolean; idUsuario: number; cuenta: string; nombre: string; idOoad: number; roles: string[]; ambitoNacional: boolean; expiraEl: string; }
interface Tokens { acceso: string; refresh: string; accesoVenceEn: number; refreshVenceEn: number; }

const CLAVE_TOKENS = 'jur.tokens.v1';
/** El refresh vence 2 min después del acceso: se renueva 5 min antes de que caduque el acceso. */
const ANTICIPO_RENOVACION_S = 300;

/** Traduce los roles del servicio (cve_rol) a los roles de la aplicación. */
export function rolesLocales(roles: string[]): string[] {
  const salida = new Set<string>();
  for (const r of roles.map(x => x.toUpperCase())) {
    if (r.includes('ADMIN')) salida.add('admin');
    else if (r.includes('CENTRAL')) salida.add('central');
    else if (r.includes('SUPERVIS')) salida.add('supervisor');
    else if (r.includes('OPERATIV')) salida.add('operativo');
  }
  return [...salida];
}

/** Sesión del sistema: contra msedj-login (modo `api`) o de demostración (modo `demo`). */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly seg = inject(SeguridadService);
  private readonly http = inject(HttpClient);
  readonly modo = AUTH_CONFIG.modo;
  private readonly url = AUTH_CONFIG.url;
  private readonly tokens = signal<Tokens | null>(this.leerTokens());
  private temporizador: ReturnType<typeof setTimeout> | undefined;
  private renovacion: Promise<boolean> | null = null;

  readonly isLoggedIn = computed(() => this.seg.isLoggedIn() && (this.modo === 'demo' || this.tokens() !== null));
  /** Forma que consume la barra IMSS. */
  readonly perfil = computed<Perfil | null>(() => {
    const s = this.seg.sesion();
    return s && this.isLoggedIn() ? { nombre: s.name, rol: s.ooad, matricula: s.id } : null;
  });

  constructor() {
    if (this.modo === 'api' && this.tokens()) this.programarRenovacion();
  }

  /** Token de acceso vigente, para el encabezado Authorization de futuras llamadas a la API. */
  tokenAcceso(): string | null { return this.tokens()?.acceso ?? null; }

  /** Devuelve null si entró, o el mensaje de error para mostrar. */
  async login(usuario: string, contrasena: string): Promise<string | null> {
    if (this.modo === 'demo') return contrasena === CLAVE_DEMO && this.seg.entrar(usuario) ? null : 'Credenciales incorrectas.';
    usuario = usuario.trim();
    if (!usuario) return 'Captura el usuario.';
    if (!contrasena) return 'Captura la contraseña.';
    try {
      const t = await firstValueFrom(this.http.post<RespuestaToken>(this.url + '/login', { usuario, contrasena }));
      this.guardarTokens(t);
      const me = await firstValueFrom(this.http.get<RespuestaMe>(this.url + '/me', { headers: this.cabecera() }));
      const u = this.usuarioDe(me);
      if (!u) { await this.logout(); return 'Tu usuario no tiene un rol asignado en el sistema jurídico.'; }
      this.seg.entrarExterno(u);
      this.programarRenovacion();
      return null;
    } catch (e) {
      this.limpiar();
      return this.mensaje(e);
    }
  }

  async logout(): Promise<void> {
    const t = this.tokens();
    if (this.modo === 'api' && t) {
      try { await firstValueFrom(this.http.post(this.url + '/logout', { refreshToken: t.refresh }, { headers: this.cabecera() })); } catch { /* ya vencida: se cierra igual */ }
    }
    this.limpiar();
    this.seg.salir();
  }

  /** Renueva el par de tokens. Una sola petición a la vez: un segundo refresh con el mismo token revocaría la sesión. */
  renovar(): Promise<boolean> {
    return this.renovacion ??= this.pedirRenovacion().finally(() => { this.renovacion = null; });
  }

  private async pedirRenovacion(): Promise<boolean> {
    const t = this.tokens();
    if (!t) return false;
    try {
      this.guardarTokens(await firstValueFrom(this.http.post<RespuestaToken>(this.url + '/refresh', { refreshToken: t.refresh })));
      this.programarRenovacion();
      return true;
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 401) { this.limpiar(); this.seg.salir(); } else this.programarRenovacion(60);
      return false;
    }
  }

  private programarRenovacion(minimoS = 0): void {
    clearTimeout(this.temporizador);
    const t = this.tokens();
    if (!t) return;
    const restanteS = (t.accesoVenceEn - Date.now()) / 1000;
    const esperaS = Math.max(minimoS, restanteS - ANTICIPO_RENOVACION_S, 0);
    this.temporizador = setTimeout(() => void this.renovar(), esperaS * 1000);
  }

  private usuarioDe(me: RespuestaMe): Usuario | null {
    const roles = rolesLocales(me.roles ?? []);
    if (!roles.length) return null;
    const cuenta = String(me.cuenta ?? '').split('\\').pop()!.trim().toLowerCase();
    const local = this.seg.usuariosActivos().find(u => u.id === cuenta);
    return {
      id: local?.id ?? cuenta, name: me.nombre, active: true, roles,
      ooad: local?.ooad ?? (me.ambitoNacional ? 'NACIONAL' : 'OOAD ' + me.idOoad),
      matters: local?.matters ?? ['*'],
    };
  }

  private cabecera(): HttpHeaders { return new HttpHeaders({ Authorization: 'Bearer ' + (this.tokens()?.acceso ?? '') }); }

  private guardarTokens(r: RespuestaToken): void {
    const ahora = Date.now();
    const t: Tokens = { acceso: r.tokenAcceso, refresh: r.refreshToken, accesoVenceEn: ahora + r.expiraEn * 1000, refreshVenceEn: ahora + r.refreshExpiraEn * 1000 };
    sessionStorage.setItem(CLAVE_TOKENS, JSON.stringify(t));
    this.tokens.set(t);
  }

  private leerTokens(): Tokens | null {
    try {
      const t = JSON.parse(sessionStorage.getItem(CLAVE_TOKENS) ?? 'null') as Tokens | null;
      return t && t.refreshVenceEn > Date.now() ? t : null;
    } catch { return null; }
  }

  private limpiar(): void {
    clearTimeout(this.temporizador);
    sessionStorage.removeItem(CLAVE_TOKENS);
    this.tokens.set(null);
  }

  private mensaje(e: unknown): string {
    if (!(e instanceof HttpErrorResponse)) return 'No fue posible iniciar sesión.';
    if (e.status === 401) return 'Usuario o contraseña incorrectos.';
    if (e.status === 400) return 'Revisa los datos capturados: usuario hasta 100 y contraseña hasta 128 caracteres.';
    if (e.status === 0 || e.status >= 502) return 'El servicio de autenticación no está disponible. Intenta de nuevo en unos minutos.';
    return 'No fue posible iniciar sesión (' + e.status + ').';
  }
}
