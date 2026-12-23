import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { defer, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProcesosService } from '../../core/juridico/procesos';
import { SeguridadService } from '../../core/juridico/seguridad';
import { Caso } from '../../core/juridico/tipos';
import { Login } from '../login/login';
import { CasoDetalle } from './caso-detalle';
import { CasoNuevo } from './caso-nuevo';
import { Casos } from './casos';
import { ConsultaGlobal } from './consulta-global';

const ruta = { id: '' };
function montar<T>(tipo: new () => T, id = '') {
  ruta.id = id;
  const f = TestBed.createComponent(tipo);
  f.detectChanges();
  return f;
}
const texto = (f: { nativeElement: HTMLElement }) => f.nativeElement.textContent ?? '';

describe('Pantallas del expediente', () => {
  let seg: SeguridadService, motor: ProcesosService;
  beforeEach(() => {
    localStorage.clear(); sessionStorage.clear();
    vi.stubGlobal('alert', vi.fn()); vi.stubGlobal('confirm', vi.fn(() => true));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: ActivatedRoute, useValue: { paramMap: defer(() => of({ get: () => ruta.id })) } }] });
    seg = TestBed.inject(SeguridadService); motor = TestBed.inject(ProcesosService);
  });

  it('el login pide usuario y contraseña y valida los campos vacíos', () => {
    const f = montar(Login);
    expect(f.nativeElement.querySelector('input[name=u]')).toBeTruthy();
    expect(f.nativeElement.querySelector('select')).toBeNull();
    (f.nativeElement.querySelector('button[type=submit]') as HTMLButtonElement).click(); f.detectChanges();
    return f.whenStable().then(() => { f.detectChanges(); expect(texto(f)).toContain('Captura el usuario.'); expect(texto(f)).toContain('Captura la contraseña.'); });
  });

  it('la lista muestra solo los expedientes del alcance del usuario', () => {
    seg.entrar('operativo.demo');
    motor.crearCaso('LAB-1', 'Laboral', 'modelo-laboral');
    expect(texto(montar(Casos))).toContain('LAB-1');
    seg.entrar('fiscal.demo');
    const f = montar(Casos);
    expect(texto(f)).toContain('No se encontraron expedientes.');
  });

  it('nuevo caso filtra modelos por materia', () => {
    seg.entrar('operativo.demo');
    const f = montar(CasoNuevo);
    const selects = f.nativeElement.querySelectorAll('select') as NodeListOf<HTMLSelectElement>;
    expect([...selects[0].options].map(o => o.text)).toEqual(['Seleccionar materia…', 'Laboral']);
    selects[0].value = 'Laboral'; selects[0].dispatchEvent(new Event('change')); f.detectChanges();
    expect(texto(f)).toContain('Juicio Laboral — IMSS demandado · v1');
  });

  it('el detalle muestra etapas, variables, documentos y permite capturar y avanzar', () => {
    seg.entrar('operativo.demo');
    const c = motor.crearCaso('LAB-9', 'Laboral', 'modelo-laboral') as Caso;
    const f = montar(CasoDetalle, c.id);
    const t = texto(f);
    for (const x of ['LAB-9', 'Recepción y registro de demanda', 'Número de expediente judicial', 'Demanda y anexos', 'Historial del expediente', 'Concluir etapa y continuar'])
      expect(t).toContain(x);
    expect(f.nativeElement.querySelectorAll('.step').length).toBe(9);
    // Guardar sin datos y avanzar sin datos obligatorios se rechaza con aviso.
    const botones = [...f.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    botones.find(b => b.textContent?.includes('Concluir etapa'))!.click();
    f.detectChanges();
    expect(f.nativeElement.querySelector('.resumen-err')?.textContent).toMatch(/Corrige/);
    expect(f.nativeElement.querySelector('.err-campo')?.textContent).toMatch(/obligatorio/i);
    // Captura un campo de texto y guarda.
    const campo = f.nativeElement.querySelector('input[type=text]') as HTMLInputElement;
    campo.value = 'EXP-123'; campo.dispatchEvent(new Event('input'));
    botones.find(b => b.textContent?.includes('Guardar captura'))!.click(); f.detectChanges();
    expect(c.values['lab-01']['l01']).toBe('EXP-123');
    expect(texto(f)).toContain('Captura guardada en Recepción y registro de demanda');
  });

  it('un usuario fuera de alcance no ve el expediente', () => {
    seg.entrar('operativo.demo');
    const c = motor.crearCaso('LAB-8', 'Laboral', 'modelo-laboral') as Caso;
    seg.entrar('fiscal.demo');
    expect(texto(montar(CasoDetalle, c.id))).toContain('fuera de tu alcance');
  });

  it('la consulta global muestra el modelo y la línea de tiempo', () => {
    seg.entrar('operativo.demo');
    const c = motor.crearCaso('LAB-7', 'Laboral', 'modelo-laboral') as Caso;
    const t = texto(montar(ConsultaGlobal, c.id));
    expect(t).toContain('Caso global LAB-7');
    expect(t).toContain('Juicio Laboral — IMSS demandado');
    expect(t).toContain('Expediente creado');
  });
});
