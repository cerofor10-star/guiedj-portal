import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminService } from '../core/juridico/admin';
import { AgendaService, FormAgenda } from '../core/juridico/agenda';
import { ProcesosService } from '../core/juridico/procesos';
import { SeguridadService } from '../core/juridico/seguridad';
import { Caso } from '../core/juridico/tipos';
import { dateError } from '../core/juridico/util';
import { errorFolio } from '../shared/validacion';
import { Admin } from './admin/admin';
import { Agenda } from './agenda/agenda';
import { CasoMapa } from './casos/caso-mapa';
import { Seguridad } from './seguridad/seguridad';
import { Vencimientos } from './vencimientos/vencimientos';

describe('Pantallas v5.35', () => {
  let seg: SeguridadService, caso: Caso;
  const montar = (tipo: unknown) => {
    const f = TestBed.createComponent(tipo as typeof Admin);
    f.detectChanges();
    return (f.nativeElement as HTMLElement).textContent ?? '';
  };
  beforeEach(() => {
    localStorage.clear(); sessionStorage.clear();
    vi.stubGlobal('alert', vi.fn()); vi.stubGlobal('confirm', vi.fn(() => true));
    const route = { paramMap: of({ get: () => caso?.id ?? '' }), snapshot: { queryParamMap: { get: () => null } } };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: ActivatedRoute, useValue: route }] });
    seg = TestBed.inject(SeguridadService);
    seg.entrar('operativo.demo');
    caso = TestBed.inject(ProcesosService).crearCaso('LAB-5', 'Laboral', 'modelo-laboral') as Caso;
  });

  it('valida el número de caso', () => {
    expect(errorFolio('')).not.toBe('');
    expect(errorFolio('LAB 1 #')).not.toBe('');
    expect(errorFolio('LAB-2026-001')).toBe('');
  });

  it('respeta fecha mínima y máxima', () => {
    const v = { name: 'Fecha fin', dateConfig: { future: true, min: '2030-01-10', max: '2030-01-20' } };
    expect(dateError(v, '2030-01-09')).toMatch(/anterior/);
    expect(dateError(v, '2030-01-21')).toMatch(/posterior/);
    expect(dateError(v, '2030-01-10')).toBe('');
    expect(dateError(v, '2030-01-20')).toBe('');
  });

  it('rechaza una fecha anterior a la variable de referencia', () => {
    const s = structuredClone(caso.model.stages[0]);
    s.docs = [];
    s.vars = [{ id: 'ini', name: 'Inicio', type: 'fecha' }, { id: 'fin', name: 'Fin', type: 'fecha', rules: [{ kind: 'fecha_min_variable', ref: 'ini' }] }];
    const motor = TestBed.inject(ProcesosService);
    expect(motor.checkRequired(caso, s, { ini: '2020-05-10', fin: '2020-05-09' })).toMatch(/anterior a Inicio/);
    expect(motor.checkRequired(caso, s, { ini: '2020-05-10', fin: '2020-05-10' })).toBe('');
  });

  it('dibuja el mapa procesal', () => {
    expect(montar(CasoMapa)).toContain('Caso global LAB-5');
  });

  it('muestra agenda y vencimientos', () => {
    expect(montar(Agenda)).toContain('Agenda Jurídica OOAD');
    expect(montar(Vencimientos)).toContain('Tablero de vencimientos');
  });

  it('la agenda guarda una actividad válida y rechaza fechas invertidas', () => {
    const ag = TestBed.inject(AgendaService);
    const f: FormAgenda = { caseId: caso.id, title: 'Audiencia', type: 'Audiencia', owner: 'operativo.demo', date: '2030-01-10', endDate: '2030-01-09', time: '', endTime: '', court: '', location: '', mode: 'Presencial', priority: 'Media', reminder: 3, description: '', status: 'Programada', evidence: '', collaborators: [] };
    expect(ag.guardar('', f, 'block')).toMatch(/anterior/);
    expect(ag.guardar('', { ...f, endDate: '2030-01-10' }, 'block')).toBeNull();
    expect(ag.eventos().filter(e => !e.auto).length).toBe(1);
  });

  it('solo central delega', () => {
    expect(seg.otorgar('supervisor.demo', 'motivo', '', '', '', '')).toBe('Acceso denegado');
    seg.entrar('central.demo');
    expect(seg.otorgar('supervisor.demo', 'motivo', '', '', '', '')).toBeNull();
    expect(montar(Seguridad)).toContain('Delegación de reversión');
  });

  it('el administrador publica sin tocar las etapas con actividad', () => {
    caso.values['lab-01'] = { l01: 'capturado' };
    const original = caso.model.stages[0].name;
    seg.entrar('admin.demo');
    const admin = TestBed.inject(AdminService);
    admin.activo.set('modelo-laboral');
    const d = admin.borrador();
    d.stages[0].name = 'Recepción renombrada';
    admin.guardarBorrador('modelo-laboral', d);
    expect(admin.publicarDelEditor()).toBeNull();
    expect(admin.modelo().published.stages[0].name).toBe('Recepción renombrada');
    expect(caso.model.stages[0].name).toBe(original);
    expect(montar(Admin)).toContain('Catálogo de modelos');
  });
});
