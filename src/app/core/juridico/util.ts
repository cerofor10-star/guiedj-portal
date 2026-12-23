import { Calendario, ConfigFecha, Variable, Vigencia } from './tipos';

export const uid = (): string => Math.random().toString(36).slice(2, 10);
export const localToday = (): string => new Date().toLocaleDateString('sv-SE');

export function vigToday(): string {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

/** Vigente hoy (o en `day`); sin vigencia se considera vigente (legado). */
export function vigActive(x: { vigencia?: Vigencia } | null | undefined, day = vigToday()): boolean {
  const a = x?.vigencia;
  if (!a) return true;
  return (!a.inicio || a.inicio <= day) && (!a.fin || day <= a.fin);
}

export function vigLabel(x: { vigencia?: Vigencia }): string {
  const a = x.vigencia;
  return (a?.inicio || 'Legado') + ' — ' + (a?.fin || 'Indefinida');
}

export function vigState(x: { vigencia?: Vigencia }): string {
  const a = x.vigencia;
  if (!a) return 'Vigente (legado)';
  const d = vigToday();
  return a.inicio && a.inicio > d ? 'Programado' : a.fin && a.fin < d ? 'Vencido' : 'Vigente';
}

export function dateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = String(iso).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split('-').reverse().join('/') : String(iso);
}

export function dateError(v: Pick<Variable, 'name'> & { dateConfig?: Partial<ConfigFecha> }, value: string): string {
  if (!value) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) return 'Fecha inválida: ' + v.name;
  if (!v.dateConfig?.future && value > localToday()) return 'No se permiten fechas futuras: ' + v.name;
  if (v.dateConfig?.min && value < v.dateConfig.min) return v.name + ': no puede ser anterior al ' + v.dateConfig.min;
  if (v.dateConfig?.max && value > v.dateConfig.max) return v.name + ': no puede ser posterior al ' + v.dateConfig.max;
  return '';
}

/** Fecha de vencimiento: suma `days` (naturales o hábiles según el calendario). */
export function dueDate(value: string, r: ConfigFecha | undefined, calendars: Calendario[]): string {
  if (!value || !r?.enabled || !Number.isInteger(r.days) || (r.days as number) < 1 || (r.days as number) > 10000) return '';
  const d = new Date(value + 'T12:00:00Z');
  let n = r.days as number;
  if (!Number.isFinite(+d)) return '';
  if (r.include) d.setUTCDate(d.getUTCDate() - 1);
  const holidays = calendars.find(x => x.id === r.calendar)?.days || [];
  while (n) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (!r.business || (![0, 6].includes(d.getUTCDay()) && !holidays.includes(d.toISOString().slice(0, 10)))) n--;
  }
  return d.toISOString().slice(0, 10);
}
