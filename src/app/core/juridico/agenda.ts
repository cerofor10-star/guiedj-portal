import { Injectable, inject } from '@angular/core';
import { ProcesosService } from './procesos';
import { SeguridadService } from './seguridad';
import { JuridicoStore } from './store';
import { Caso, EventoAgenda } from './tipos';
import { localToday, uid } from './util';

export interface EventoVista extends Partial<EventoAgenda> {
  id: string; caseId: string; title: string; type: string; date: string; owner: string; status: string; auto?: boolean; reminder?: number;
}

export type FormAgenda = Omit<EventoAgenda, 'id' | 'completedDate' | 'deleted' | 'deletedAt' | 'deletedBy' | 'deleteReason'>;

/** Agenda Jurídica OOAD: actividades, citas y vencimientos automáticos. */
@Injectable({ providedIn: 'root' })
export class AgendaService {
  private readonly store = inject(JuridicoStore);
  private readonly seg = inject(SeguridadService);
  private readonly motor = inject(ProcesosService);

  private get db() { return this.store.db; }

  casosAutorizados(): Caso[] { return this.db.cases.filter(c => this.seg.agScope(c)); }

  eventos(): EventoVista[] {
    const user = this.seg.sesion()?.id, operativo = this.seg.rol() === 'operativo';
    const autos = this.casosAutorizados().flatMap(c => this.motor.deadlineRows(c).map(x => ({
      id: 'due:' + c.id + ':' + x.s.id + ':' + x.v.id, caseId: c.id, title: x.v.name + ' · ' + x.s.name, type: 'Vencimiento', date: x.due,
      owner: this.seg.agRoot(c).responsable, status: x.status, auto: true, reminder: x.v.dateConfig!.alertDays,
    } as EventoVista)));
    const propios = (this.db.agenda || []).filter(e => !e.deleted && this.db.cases.some(c => c.id === e.caseId && this.seg.agScope(c))
      && (!operativo || e.owner === user || (e.collaborators || []).includes(user!)));
    return [...autos, ...propios];
  }

  estado(e: EventoVista): string {
    if (e.auto) return e.status;
    if (['Cancelada', 'Cumplida'].includes(e.status)) return e.status === 'Cumplida' ? ((e.completedDate ?? '') > (e.endDate || e.date) ? 'Cumplida fuera de tiempo' : 'Cumplida en tiempo') : e.status;
    const n = Math.round((Date.parse(e.date) - Date.parse(localToday())) / 86400000);
    return (e.endDate || e.date) < localToday() ? 'Vencida' : n >= 0 && n <= Number(e.reminder) ? 'Próxima a vencer' : e.status || 'Programada';
  }

  caso(e: EventoVista): Caso | undefined { return this.db.cases.find(c => c.id === e.caseId); }

  filtrados(q: string, tipo: string): EventoVista[] {
    q = q.toLowerCase();
    return this.eventos().filter(e => (!tipo || e.type === tipo)
      && [e.title, e.owner, this.caso(e)?.folio, this.caso(e) ? this.seg.agRoot(this.caso(e)!).ooad : '', e.court, this.estado(e)].join(' ').toLowerCase().includes(q))
      .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  }

  /** Valida y guarda; devuelve el motivo del rechazo o null. `confirmarConflicto` decide si se guarda con choque de horario. */
  guardar(id: string, f: FormAgenda, conflicto: 'alert' | 'block'): string | null {
    if (!this.seg.secCan('agenda')) return 'Acceso de consulta';
    const c = this.db.cases.find(x => x.id === f.caseId);
    if (!c || !this.seg.agScope(c)) return 'Selecciona un caso autorizado';
    const s = this.seg.sesion()!;
    const e: EventoAgenda = { ...f, id: id || uid(), title: f.title.trim(), endDate: f.endDate || f.date, owner: this.seg.rol() === 'operativo' ? s.id : f.owner.trim() };
    const abogados = this.seg.secLawyers(c);
    if (!abogados.some(u => u.id === e.owner) || e.collaborators.some(x => !abogados.some(u => u.id === x))) return 'Abogado fuera del ámbito autorizado';
    if (!e.title) return 'Captura el nombre de la actividad.';
    if (!e.date) return 'Captura la fecha de inicio.';
    if (e.endDate < e.date) return 'La fecha de término no puede ser anterior a la de inicio.';
    if (!Number.isInteger(e.reminder) || e.reminder < 0) return 'El recordatorio debe ser un número entero de días, cero o mayor.';
    if (e.date === e.endDate && e.time && e.endTime && e.endTime <= e.time) return 'La hora de término debe ser posterior a la de inicio.';
    if (e.type === 'Cita' && (!e.court || !e.time || !e.endTime)) return 'Indica autoridad y horario de la cita';
    const choque = (this.db.agenda || []).some(x => x.id !== e.id && !x.deleted && !['Cancelada', 'Cumplida'].includes(x.status) && x.owner === e.owner
      && x.date === e.date && x.time && x.endTime && e.time && e.endTime && x.time < e.endTime && e.time < x.endTime);
    if (choque && (conflicto === 'block' || !confirm('Conflicto de horario. ¿Guardar de todos modos?'))) return choque && conflicto === 'block' ? 'Conflicto de horario con otra actividad del responsable.' : '';
    this.db.agenda ??= [];
    const old = this.db.agenda.find(x => x.id === e.id);
    if (e.status === 'Cumplida') e.completedDate = old?.completedDate || localToday();
    if (old) Object.assign(old, e); else this.db.agenda.push(e);
    return this.store.persist() ? null : 'No fue posible guardar.';
  }

  baja(id: string, motivo: string): string | null {
    if (!this.seg.secCan('asignar')) return 'Acceso denegado';
    const e = (this.db.agenda || []).find(x => x.id === id);
    if (!e || this.seg.rol() === 'operativo' || !this.eventos().some(x => x.id === e.id)) return 'No se puede dar de baja esta actividad.';
    if (!motivo.trim()) return 'Captura el motivo de la baja lógica.';
    Object.assign(e, { deleted: true, deletedAt: new Date().toISOString(), deletedBy: this.seg.sesion()!.id, deleteReason: motivo });
    this.store.persist();
    return null;
  }

  csv(q: string, tipo: string): string {
    const filas = [['Fecha', 'Tipo', 'Actividad', 'Caso', 'Responsable', 'Estado'],
      ...this.filtrados(q, tipo).map(e => [e.date, e.type, e.title, this.caso(e)?.folio ?? '', e.owner, this.estado(e)])];
    return '﻿' + filas.map(r => r.map(x => '"' + String(x).replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"').join(',')).join('\r\n');
  }
}
