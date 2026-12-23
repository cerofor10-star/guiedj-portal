import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProcesosService, Valores, Archivos } from './procesos';
import { SeguridadService } from './seguridad';
import { JuridicoStore } from './store';
import { Caso } from './tipos';
import { localToday } from './util';

function relleno(p: ProcesosService, c: Caso): { vals: Valores; files: Archivos } {
  const s = c.model.stages[c.index], vals: Valores = {}, files: Archivos = {};
  for (const v of s.vars) vals[v.id] = v.type === 'fecha' ? localToday() : v.type === 'check' ? false : 'dato';
  for (const d of s.docs) if (d.required) files[d.id] = [{ name: d.id + '.pdf', size: 10, type: 'application/pdf' }];
  return { vals, files };
}

describe('Motor procesal', () => {
  let p: ProcesosService, seg: SeguridadService, store: JuridicoStore;
  const fechas = { captured: '', deadline: '' };

  beforeEach(() => {
    localStorage.clear(); sessionStorage.clear();
    vi.stubGlobal('alert', vi.fn()); vi.stubGlobal('confirm', vi.fn(() => true));
    TestBed.resetTestingModule();
    p = TestBed.inject(ProcesosService); seg = TestBed.inject(SeguridadService); store = TestBed.inject(JuridicoStore);
  });

  const avanzarTodo = (c: Caso) => {
    while (!p.concluido(c)) {
      const { vals, files } = relleno(p, c);
      expect(p.avanzar(c, vals, files, fechas)).toBeNull();
    }
  };

  it('el operativo solo ve sus materias y crea expedientes con el modelo laboral', () => {
    seg.entrar('operativo.demo');
    expect(p.crearCaso('X-1', 'Fiscal', 'modelo-laboral')).toBe('Acceso denegado');
    const c = p.crearCaso('LAB-1', 'Laboral', 'modelo-laboral') as Caso;
    expect(c.responsable).toBe('operativo.demo');
    expect(c.model.stages).toHaveLength(9);
    expect(p.crearCaso('lab-1', 'Laboral', 'modelo-laboral')).toBe('Ya existe ese expediente.');
    seg.entrar('fiscal.demo');
    expect(seg.agScope(c)).toBe(false);
    seg.entrar('supervisor.demo');
    expect(seg.agScope(c)).toBe(true);
    seg.entrar('operativo.demo');
    const hijo = p.startLinkedProcedure(c, 0, 'modelo-amparo-directo') as Caso;
    expect(seg.agScope(hijo)).toBe(false);
    seg.entrar('central.demo');
    expect(seg.secCan('crear')).toBe(false);
  });

  it('rechaza avanzar sin variables ni documentos obligatorios', () => {
    seg.entrar('operativo.demo');
    const c = p.crearCaso('LAB-2', 'Laboral', 'modelo-laboral') as Caso;
    expect(p.avanzar(c, {}, {}, fechas)).toMatch(/obligatori/);
    expect(c.index).toBe(0);
  });

  it('recorre las nueve etapas y concluye', () => {
    seg.entrar('operativo.demo');
    const c = p.crearCaso('LAB-3', 'Laboral', 'modelo-laboral') as Caso;
    avanzarTodo(c);
    expect(c.index).toBe(9);
    expect(c.completed).toHaveLength(9);
    expect(c.history[0].message).toContain('Etapa concluida');
  });

  it('invoca Amparo desde la etapa 7, lo concluye y regresa a Cumplimiento', () => {
    // El abogado laboral no tiene la materia Amparo (agScope la excluye), por eso se usa el supervisor.
    seg.entrar('supervisor.demo');
    const c = p.crearCaso('LAB-4', 'Laboral', 'modelo-laboral') as Caso;
    while (c.index < 6) { const { vals, files } = relleno(p, c); expect(p.avanzar(c, vals, files, fechas)).toBeNull(); }
    const { vals, files } = relleno(p, c);
    const hijo = p.launchCrossProcedure(c, 'modelo-amparo-directo', 'link-lab-amp', vals, files) as Caso;
    expect(hijo.parentCaseId).toBe(c.id);
    expect(p.avanzar(c, vals, files, fechas)).toMatch(/procedimiento vinculado/);
    avanzarTodo(hijo);
    const destino = p.resolveCrossProcedure(hijo, 'link-lab-amp') as Caso;
    expect(destino.id).toBe(c.id);
    expect(c.model.stages[c.index].id).toBe('lab-08');
    expect(hijo.crossResolved).toBe(true);
    expect(p.caseFamily(c)).toHaveLength(2);
  });

  it('los permisos y la auditoría de seguridad funcionan', () => {
    seg.entrar('admin.demo');
    expect(seg.altaUsuario('nuevo.demo', 'Nuevo', 'MORELOS', ['operativo'], ['Laboral'])).toBeNull();
    expect(seg.altaUsuario('nuevo.demo', 'Nuevo', 'MORELOS', ['operativo'], ['Laboral'])).toMatch(/duplicado/);
    seg.entrar('central.demo');
    expect(seg.otorgar('supervisor.demo', 'Prueba', '', '', '', '')).toBeNull();
    expect(store.db.security.grants).toHaveLength(1);
    expect(seg.secCan('revertir')).toBe(true);
    expect(store.db.security.audit.map(a => a.action)).toEqual(['Alta usuario', 'Delegación']);
  });

  it('persiste y recupera la base local', () => {
    seg.entrar('operativo.demo');
    p.crearCaso('LAB-5', 'Laboral', 'modelo-laboral');
    expect(JSON.parse(localStorage.getItem('imss_juridico_laboratorio_v535')!).cases).toHaveLength(1);
    expect(Object.keys(store.db.auditRegistry).length).toBeGreaterThan(0);
  });
});
