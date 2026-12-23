import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthService, rolesLocales } from './auth.service';
import { SeguridadService } from './juridico/seguridad';

const tokens = (n: number) => ({ tokenAcceso: 'acc' + n, tipo: 'Bearer', expiraEn: 1800, refreshToken: 'ref' + n, refreshExpiraEn: 1920 });
const me = { valido: true, idUsuario: 4, cuenta: 'operativo.demo', nombre: 'Abogada Demo', idOoad: 17, roles: ['OPERATIVO'], ambitoNacional: false, expiraEl: '2030-01-01T00:00:00Z' };
const URL = '/msedj-login/api/v1/auth';

describe('AuthService (msedj-login)', () => {
  let auth: AuthService, http: HttpTestingController, seg: SeguridadService;
  beforeEach(() => {
    localStorage.clear(); sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    auth = TestBed.inject(AuthService); http = TestBed.inject(HttpTestingController); seg = TestBed.inject(SeguridadService);
  });
  const cerrar = async () => { const s = auth.logout(); http.expectOne(URL + '/logout').flush(null, { status: 204, statusText: 'No Content' }); await s; };
  const entrar = async (usuario = 'metro\\operativo.demo') => {
    const r = auth.login(usuario, 'x');
    http.expectOne(URL + '/login').flush(tokens(1));
    await Promise.resolve(); await Promise.resolve();
    http.expectOne(URL + '/me').flush(me);
    return r;
  };

  it('traduce los roles del servicio', () => {
    expect(rolesLocales(['ADMIN', 'operativo'])).toEqual(['admin', 'operativo']);
    expect(rolesLocales(['INVITADO'])).toEqual([]);
  });

  it('inicia sesión: envía usuario y contraseña, consulta /me y conserva el usuario local', async () => {
    const r = auth.login('  metro\\operativo.demo ', 'secreto');
    const req = http.expectOne(URL + '/login');
    expect(req.request.body).toEqual({ usuario: 'metro\\operativo.demo', contrasena: 'secreto' });
    req.flush(tokens(1));
    await Promise.resolve(); await Promise.resolve();
    const m = http.expectOne(URL + '/me');
    expect(m.request.headers.get('Authorization')).toBe('Bearer acc1');
    m.flush(me);
    expect(await r).toBeNull();
    expect(auth.isLoggedIn()).toBe(true);
    expect(seg.sesion()?.id).toBe('operativo.demo');
    expect(seg.sesion()?.matters).toEqual(['Laboral']);
    expect(auth.tokenAcceso()).toBe('acc1');
    await cerrar();
  });

  it('un 401 muestra el mensaje genérico y no deja sesión', async () => {
    const r = auth.login('x', 'mala');
    http.expectOne(URL + '/login').flush({ businessMessage: 'Usuario o contraseña incorrectos' }, { status: 401, statusText: 'Unauthorized' });
    expect(await r).toBe('Usuario o contraseña incorrectos.');
    expect(auth.isLoggedIn()).toBe(false);
  });

  it('sin conexión informa que el servicio no está disponible', async () => {
    const r = auth.login('x', 'y');
    http.expectOne(URL + '/login').error(new ProgressEvent('error'));
    expect(await r).toMatch(/no está disponible/);
  });

  it('rechaza a quien no tiene un rol conocido y cierra su sesión en el servidor', async () => {
    const r = auth.login('x', 'y');
    http.expectOne(URL + '/login').flush(tokens(1));
    await Promise.resolve(); await Promise.resolve();
    http.expectOne(URL + '/me').flush({ ...me, roles: ['INVITADO'] });
    await Promise.resolve(); await Promise.resolve();
    http.expectOne(URL + '/logout').flush(null, { status: 204, statusText: 'No Content' });
    expect(await r).toMatch(/rol/);
    expect(auth.isLoggedIn()).toBe(false);
  });

  it('renueva con una sola petición aunque se pida dos veces y usa el último par', async () => {
    await entrar();
    const a = auth.renovar(), b = auth.renovar();
    const req = http.expectOne(URL + '/refresh');
    expect(req.request.body).toEqual({ refreshToken: 'ref1' });
    req.flush(tokens(2));
    expect(await a).toBe(true); expect(await b).toBe(true);
    expect(auth.tokenAcceso()).toBe('acc2');
    await cerrar();
  });

  it('si el refresh responde 401 la sesión se cierra', async () => {
    await entrar();
    const r = auth.renovar();
    http.expectOne(URL + '/refresh').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(await r).toBe(false);
    expect(auth.isLoggedIn()).toBe(false);
    expect(seg.sesion()).toBeNull();
  });

  it('cierra sesión enviando el refresh token y limpia el estado', async () => {
    await entrar();
    const salida = auth.logout();
    const req = http.expectOne(URL + '/logout');
    expect(req.request.headers.get('Authorization')).toBe('Bearer acc1');
    expect(req.request.body).toEqual({ refreshToken: 'ref1' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await salida;
    expect(auth.isLoggedIn()).toBe(false);
    expect(sessionStorage.getItem('jur.tokens.v1')).toBeNull();
    http.verify();
  });
});
