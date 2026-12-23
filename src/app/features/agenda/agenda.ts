import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AgendaService, EventoVista, FormAgenda } from '../../core/juridico/agenda';
import { SeguridadService } from '../../core/juridico/seguridad';
import { JuridicoStore } from '../../core/juridico/store';
import { localToday } from '../../core/juridico/util';
import { descargarTexto } from '../../shared/descargas';
import { crearTabla } from '../../shared/tabla';
import { errorTexto } from '../../shared/validacion';

const TIPOS = ['Audiencia', 'Cita', 'Término procesal', 'Diligencia', 'Reunión', 'Tarea', 'Seguimiento', 'Vencimiento'];
const ESTADOS = ['Programada', 'En proceso', 'Cumplida', 'Cancelada'];
const MODOS = ['Presencial', 'Virtual', 'Mixta'];
const PRIORIDADES = ['Baja', 'Media', 'Alta', 'Crítica'];
const vacio = (caseId = '', owner = ''): FormAgenda => ({ caseId, title: '', type: 'Audiencia', owner, date: '', endDate: '', time: '', endTime: '', court: '', location: '', mode: 'Presencial', priority: 'Media', reminder: 3, description: '', status: 'Programada', evidence: '', collaborators: [] });

@Component({
  selector: 'app-agenda',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="kicker">Ecosistema Digital Jurídico</span>
    <h1>Agenda Jurídica OOAD</h1>
    <p class="muted">{{ alcance() }}</p>
    <div class="stats">
      @for (s of stats(); track s[0]) { <div class="card stat"><b>{{ s[1] }}</b><span>{{ s[0] }}</span></div> }
    </div>

    <div class="card">
      <div class="row filtros">
        <label class="campo">Buscar<input class="form-in" type="search" placeholder="Actividad, caso, abogado, autoridad…" (input)="q.set($any($event.target).value)"></label>
        <label class="campo">Tipo<select class="form-in" (change)="tipo.set($any($event.target).value)"><option value="">Todos</option>@for (t of tipos; track t) { <option>{{ t }}</option> }</select></label>
        <label class="campo">Vista<select class="form-in" (change)="vista.set($any($event.target).value)">
          <option value="mes">Mes</option><option value="semana">Semana</option><option value="dia">Día</option><option value="lista">Lista</option></select></label>
        <label class="campo">Fecha de referencia<input class="form-in" type="date" [value]="ref()" (input)="ref.set($any($event.target).value || hoy)"></label>
      </div>
      <div class="row">
        <button class="btn ghost" type="button" (click)="mover(-1)">‹ Anterior</button>
        <strong class="titulo">{{ titulo() }}</strong>
        <button class="btn ghost" type="button" (click)="mover(1)">Siguiente ›</button>
        <button class="btn ghost" type="button" (click)="ref.set(hoy)">Hoy</button>
        <span class="grow"></span>
        <button class="btn ghost" type="button" (click)="csv()">Exportar CSV</button>
        <button class="btn ghost" type="button" (click)="imprimir()">Imprimir</button>
        @if (puedeCrear()) { <button class="btn" type="button" (click)="nuevo()">+ Nueva actividad</button> }
      </div>
    </div>

    @if (vista() === 'mes') {
      <div class="cal">
        @for (d of dias; track d) { <div class="dh">{{ d }}</div> }
        @for (c of celdas(); track c.fecha) {
          <div class="celda" [class.fuera]="!c.dentro" [class.hoy]="c.fecha === hoy">
            <span class="n">{{ c.n }}</span>
            @for (e of c.eventos.slice(0, 3); track e.id) { <button type="button" class="ev" [class.auto]="e.auto" (click)="abrir(e)" [title]="e.title">{{ e.time || '' }} {{ e.title }}</button> }
            @if (c.eventos.length > 3) { <span class="tiny">+{{ c.eventos.length - 3 }} más</span> }
          </div>
        }
      </div>
    }

    <div class="card sep">
      <h2>Actividades</h2>
      <div class="tbl-wrap"><table>
        <thead><tr>@for (h of cols; track h[0]) { <th [attr.aria-sort]="tabla.orden()[0] !== h[0] ? null : tabla.orden()[1] > 0 ? 'ascending' : 'descending'"><button type="button" (click)="tabla.ordenar(h[0])">{{ h[1] }}</button></th> }<th>Acciones</th></tr></thead>
        <tbody>
          @for (e of tabla.visibles(); track e.id) {
            <tr><td class="num">{{ e.date }}{{ e.time ? ' ' + e.time : '' }}</td><td>{{ e.type }}</td><td>{{ e.title }}</td><td>{{ folio(e) }}</td><td>{{ e.owner }}</td>
              <td><span class="pill">{{ agenda.estado(e) }}</span></td>
              <td class="acc">@if (!e.auto) { <button class="btn ghost" type="button" (click)="abrir(e)">{{ puedeCrear() ? 'Editar' : 'Ver' }}</button> }
                @if (!e.auto && puedeBaja()) { <button class="btn ghost danger" type="button" (click)="baja(e)">Baja</button> }
                @if (e.auto) { <button class="btn ghost" type="button" (click)="ir(e)">Ver caso</button> }</td></tr>
          } @empty { <tr><td colspan="7" class="empty">No hay actividades para los filtros elegidos.</td></tr> }
        </tbody>
      </table></div>
      <div class="pager">
        <span>{{ tabla.total() }} actividades</span>
        <button type="button" aria-label="Página anterior" [disabled]="tabla.pag() === 0" (click)="tabla.pag.set(tabla.pag() - 1)">‹</button>
        <span>Página {{ tabla.pag() + 1 }} de {{ tabla.paginas() }}</span>
        <button type="button" aria-label="Página siguiente" [disabled]="tabla.pag() >= tabla.paginas() - 1" (click)="tabla.pag.set(tabla.pag() + 1)">›</button>
      </div>
    </div>

    @if (editando() !== null) {
      <div class="card sep" id="form-agenda">
        <h2>{{ editando() ? 'Editar actividad' : 'Nueva actividad' }}</h2>
        @if (resumen()) { <div class="resumen-err">{{ resumen() }}</div> }
        <div class="grid2">
          <label class="campo">Caso<select class="form-in" [class.invalido]="!!err()['caseId']" [disabled]="soloLectura()" (change)="set('caseId', $event)">
            <option value="">Selecciona…</option>@for (c of casos(); track c.id) { <option [value]="c.id" [selected]="c.id === f().caseId">{{ c.folio }} · {{ c.materia }}</option> }</select>
            @if (err()['caseId']; as m) { <span class="err-campo">{{ m }}</span> }</label>
          <label class="campo">Actividad<input class="form-in" [class.invalido]="!!err()['title']" maxlength="120" [disabled]="soloLectura()" [value]="f().title" (input)="set('title', $event)">
            @if (err()['title']; as m) { <span class="err-campo">{{ m }}</span> }</label>
          <label class="campo">Tipo<select class="form-in" [disabled]="soloLectura()" (change)="set('type', $event)">@for (t of tipos; track t) { <option [selected]="t === f().type">{{ t }}</option> }</select></label>
          <label class="campo">Responsable<select class="form-in" [class.invalido]="!!err()['owner']" [disabled]="soloLectura() || operativo()" (change)="set('owner', $event)">
            <option value="">Selecciona…</option>@for (u of abogados(); track u.id) { <option [value]="u.id" [selected]="u.id === f().owner">{{ u.id }} · {{ u.name }}</option> }</select>
            @if (err()['owner']; as m) { <span class="err-campo">{{ m }}</span> }</label>
          <label class="campo">Fecha de inicio<input class="form-in" type="date" [class.invalido]="!!err()['date']" [disabled]="soloLectura()" [value]="f().date" (input)="set('date', $event)">
            @if (err()['date']; as m) { <span class="err-campo">{{ m }}</span> }</label>
          <label class="campo">Fecha de término<input class="form-in" type="date" [class.invalido]="!!err()['endDate']" [disabled]="soloLectura()" [value]="f().endDate" (input)="set('endDate', $event)">
            @if (err()['endDate']; as m) { <span class="err-campo">{{ m }}</span> }</label>
          <label class="campo">Hora de inicio<input class="form-in" type="time" [disabled]="soloLectura()" [value]="f().time" (input)="set('time', $event)"></label>
          <label class="campo">Hora de término<input class="form-in" type="time" [class.invalido]="!!err()['endTime']" [disabled]="soloLectura()" [value]="f().endTime" (input)="set('endTime', $event)">
            @if (err()['endTime']; as m) { <span class="err-campo">{{ m }}</span> }</label>
          <label class="campo">Autoridad / juzgado<input class="form-in" [class.invalido]="!!err()['court']" maxlength="120" [disabled]="soloLectura()" [value]="f().court" (input)="set('court', $event)">
            @if (err()['court']; as m) { <span class="err-campo">{{ m }}</span> }</label>
          <label class="campo">Lugar / enlace<input class="form-in" maxlength="200" [disabled]="soloLectura()" [value]="f().location" (input)="set('location', $event)"></label>
          <label class="campo">Modalidad<select class="form-in" [disabled]="soloLectura()" (change)="set('mode', $event)">@for (t of modos; track t) { <option [selected]="t === f().mode">{{ t }}</option> }</select></label>
          <label class="campo">Prioridad<select class="form-in" [disabled]="soloLectura()" (change)="set('priority', $event)">@for (t of prioridades; track t) { <option [selected]="t === f().priority">{{ t }}</option> }</select></label>
          <label class="campo">Recordatorio (días antes)<input class="form-in" type="number" min="0" max="365" [class.invalido]="!!err()['reminder']" [disabled]="soloLectura()" [value]="f().reminder" (input)="set('reminder', $event)">
            @if (err()['reminder']; as m) { <span class="err-campo">{{ m }}</span> }</label>
          <label class="campo">Estado<select class="form-in" [disabled]="soloLectura()" (change)="set('status', $event)">@for (t of estados; track t) { <option [selected]="t === f().status">{{ t }}</option> }</select></label>
          <label class="campo">Evidencia / referencia<input class="form-in" maxlength="200" [disabled]="soloLectura()" [value]="f().evidence" (input)="set('evidence', $event)"></label>
          <label class="campo">Si hay choque de horario
            <select class="form-in" (change)="conflicto.set($any($event.target).value)"><option value="alert">Avisar y pedir confirmación</option><option value="block">Bloquear el guardado</option></select></label>
        </div>
        <label class="campo">Descripción<textarea class="form-in" rows="3" maxlength="1000" [class.invalido]="!!err()['description']" [disabled]="soloLectura()" [value]="f().description" (input)="set('description', $event)"></textarea>
          @if (err()['description']; as m) { <span class="err-campo">{{ m }}</span> }</label>
        <fieldset class="campo"><legend>Abogados colaboradores</legend>
          @for (u of abogados(); track u.id) { @if (u.id !== f().owner) { <label class="chk"><input type="checkbox" [disabled]="soloLectura()" [checked]="f().collaborators.includes(u.id)" (change)="colab(u.id)"> {{ u.name }}</label> } }
        </fieldset>
        <div class="row">
          @if (!soloLectura()) { <button class="btn" type="button" (click)="guardar()">Guardar actividad</button> }
          <button class="btn ghost" type="button" (click)="editando.set(null)">Cancelar</button>
        </div>
      </div>
    }
  `,
  styles: `
    h1 { margin: 4px 0 8px; font-size: 1.375rem; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin: 12px 0; }
    .stat { display: flex; flex-direction: column; } .stat b { font-size: 1.5rem; }
    .filtros { align-items: end; gap: 12px; flex-wrap: wrap; } .grow { flex: 1; } .titulo { min-width: 160px; text-align: center; text-transform: capitalize; }
    .sep { margin-top: 16px; } .acc { white-space: nowrap; }
    .cal { display: grid; grid-template-columns: repeat(7, 1fr); gap: 1px; background: #d9e0e8; border: 1px solid #d9e0e8; border-radius: 10px; overflow: hidden; margin-top: 16px; }
    .dh { background: #eef2f6; padding: 8px; font-weight: 700; font-size: 12px; text-align: center; }
    .celda { background: #fff; min-height: 96px; padding: 4px; display: flex; flex-direction: column; gap: 2px; }
    .celda.fuera { background: #f6f8fa; color: #98a2b0; } .celda.hoy { outline: 2px solid #1f6f5c; outline-offset: -2px; }
    .n { font-size: 12px; font-weight: 700; }
    .ev { text-align: left; font-size: 11px; border: 0; border-radius: 4px; padding: 2px 5px; background: #dff1ea; color: #12493b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
    .ev.auto { background: #fdebd2; color: #7a4a05; }
    fieldset { border: 0; padding: 0; margin: 12px 0; } .chk { margin-right: 14px; }
  `,
})
export class Agenda {
  protected readonly agenda = inject(AgendaService);
  private readonly seg = inject(SeguridadService);
  private readonly store = inject(JuridicoStore);
  private readonly router = inject(Router);
  protected readonly hoy = localToday();
  protected readonly tipos = TIPOS; protected readonly estados = ESTADOS; protected readonly modos = MODOS; protected readonly prioridades = PRIORIDADES;
  protected readonly dias = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  protected readonly q = signal(''); protected readonly tipo = signal(''); protected readonly vista = signal('mes'); protected readonly ref = signal(this.hoy);
  protected readonly editando = signal<string | null>(null);
  protected readonly f = signal<FormAgenda>(vacio());
  protected readonly err = signal<Record<string, string>>({});
  protected readonly resumen = signal('');
  protected readonly conflicto = signal<'alert' | 'block'>('alert');
  protected readonly cols: ['fecha'|'tipo'|'titulo'|'caso'|'resp'|'estado', string][] = [['fecha', 'Fecha'], ['tipo', 'Tipo'], ['titulo', 'Actividad'], ['caso', 'Caso'], ['resp', 'Responsable'], ['estado', 'Estado']];

  protected readonly operativo = computed(() => this.seg.rol() === 'operativo');
  protected readonly puedeCrear = computed(() => this.seg.secCan('agenda'));
  protected readonly puedeBaja = computed(() => this.seg.secCan('asignar') && !this.operativo());
  protected readonly casos = computed(() => { this.store.rev(); return this.agenda.casosAutorizados(); });
  protected readonly abogados = computed(() => { const c = this.store.db.cases.find(x => x.id === this.f().caseId); return this.seg.secLawyers(c ?? undefined); });
  protected readonly soloLectura = computed(() => !this.puedeCrear());
  protected readonly alcance = computed(() => {
    const s = this.seg.sesion();
    return this.seg.agCentral() ? 'Alcance: todas las OOAD autorizadas para tu rol.' : 'Alcance: ' + s?.ooad + (this.operativo() ? ' · solo tus actividades y colaboraciones.' : ' · todos los abogados de la OOAD.');
  });

  private readonly lista = computed(() => { this.store.rev(); this.rev(); return this.agenda.filtrados(this.q(), this.tipo()); });
  private readonly rev = signal(0);
  private readonly rango = computed<[string, string]>(() => {
    const d = new Date(this.ref() + 'T12:00:00'), v = this.vista();
    if (v === 'dia') return [this.ref(), this.ref()];
    if (v === 'semana') { const ini = new Date(d); ini.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const fin = new Date(ini); fin.setDate(ini.getDate() + 6); return [this.iso(ini), this.iso(fin)]; }
    if (v === 'mes') return [this.iso(new Date(d.getFullYear(), d.getMonth(), 1)), this.iso(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
    return ['0000-01-01', '9999-12-31'];
  });
  private readonly enRango = computed(() => this.lista().filter(e => (e.endDate || e.date) >= this.rango()[0] && e.date <= this.rango()[1]));
  protected readonly tabla = crearTabla(this.enRango, {
    fecha: e => e.date + (e.time ?? ''), tipo: e => e.type, titulo: e => e.title, caso: e => this.folio(e), resp: e => e.owner, estado: e => this.agenda.estado(e),
  }, 'fecha');

  protected readonly stats = computed<[string, number][]>(() => {
    const l = this.lista(), n = (f: (e: EventoVista) => boolean) => l.filter(f).length;
    return [['Actividades', l.length], ['Próximas a vencer', n(e => this.agenda.estado(e) === 'Próxima a vencer')], ['Vencidas', n(e => /Vencid/.test(this.agenda.estado(e)))], ['Cumplidas', n(e => /Cumplida/.test(this.agenda.estado(e)))]];
  });
  protected readonly titulo = computed(() => {
    const d = new Date(this.ref() + 'T12:00:00');
    return this.vista() === 'mes' ? d.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' }) : this.vista() === 'lista' ? 'Todas las actividades' : this.rango()[0] + (this.rango()[0] === this.rango()[1] ? '' : ' al ' + this.rango()[1]);
  });
  protected readonly celdas = computed(() => {
    const d = new Date(this.ref() + 'T12:00:00'), primero = new Date(d.getFullYear(), d.getMonth(), 1);
    const ini = new Date(primero); ini.setDate(1 - ((primero.getDay() + 6) % 7));
    const l = this.lista();
    return Array.from({ length: 42 }, (_, i) => {
      const x = new Date(ini); x.setDate(ini.getDate() + i);
      const fecha = this.iso(x);
      return { fecha, n: x.getDate(), dentro: x.getMonth() === d.getMonth(), eventos: l.filter(e => e.date <= fecha && (e.endDate || e.date) >= fecha) };
    });
  });

  constructor() {
    const caso = inject(ActivatedRoute).snapshot.queryParamMap.get('caso');
    if (caso && this.casos().some(c => c.id === caso) && this.puedeCrear()) { this.vista.set('mes'); this.nuevo(caso); }
  }

  private iso(d: Date): string { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  protected folio(e: EventoVista): string { return this.agenda.caso(e)?.folio ?? ''; }

  protected mover(n: number): void {
    const d = new Date(this.ref() + 'T12:00:00'), v = this.vista();
    if (v === 'mes') d.setMonth(d.getMonth() + n); else d.setDate(d.getDate() + n * (v === 'semana' ? 7 : 1));
    this.ref.set(this.iso(d));
  }

  protected nuevo(caseId = ''): void {
    this.f.set(vacio(caseId, this.operativo() ? this.seg.sesion()!.id : ''));
    this.err.set({}); this.resumen.set(''); this.editando.set('');
    setTimeout(() => document.getElementById('form-agenda')?.scrollIntoView({ block: 'start' }));
  }

  protected abrir(e: EventoVista): void {
    if (e.auto) { this.ir(e); return; }
    const { id, auto, deleted, deletedAt, deletedBy, deleteReason, completedDate, ...resto } = e as EventoVista & { deleted?: boolean };
    void auto; void deleted; void deletedAt; void deletedBy; void deleteReason; void completedDate;
    this.f.set({ ...vacio(), ...(resto as Partial<FormAgenda>), collaborators: [...(e.collaborators ?? [])] });
    this.err.set({}); this.resumen.set(''); this.editando.set(id);
    setTimeout(() => document.getElementById('form-agenda')?.scrollIntoView({ block: 'start' }));
  }

  protected ir(e: EventoVista): void { this.router.navigate(['/casos', e.caseId]); }

  protected set(k: keyof FormAgenda, ev: Event): void {
    const v = (ev.target as HTMLInputElement).value;
    this.f.update(f => ({ ...f, [k]: k === 'reminder' ? (v === '' ? NaN : Number(v)) : v }));
    if (this.err()[k]) this.err.update(e => ({ ...e, [k]: '' }));
  }

  protected colab(id: string): void { this.f.update(f => ({ ...f, collaborators: f.collaborators.includes(id) ? f.collaborators.filter(x => x !== id) : [...f.collaborators, id] })); }

  private validar(): boolean {
    const f = this.f(), e: Record<string, string> = {};
    if (!f.caseId) e['caseId'] = 'Selecciona un caso.';
    const t = errorTexto(f.title, 'La actividad', true, 120); if (t) e['title'] = t;
    if (!f.owner) e['owner'] = 'Selecciona al responsable.';
    if (!f.date) e['date'] = 'Captura la fecha de inicio.';
    else if (Number.isNaN(Date.parse(f.date))) e['date'] = 'Fecha inválida.';
    if (f.endDate && f.date && f.endDate < f.date) e['endDate'] = 'No puede ser anterior a la fecha de inicio.';
    if (f.time && f.endTime && (f.endDate || f.date) === f.date && f.endTime <= f.time) e['endTime'] = 'Debe ser posterior a la hora de inicio.';
    if (f.endTime && !f.time) e['endTime'] = 'Captura primero la hora de inicio.';
    if (!Number.isInteger(f.reminder) || f.reminder < 0 || f.reminder > 365) e['reminder'] = 'Entero de 0 a 365 días.';
    if (f.type === 'Cita' || f.type === 'Audiencia') { const c = errorTexto(f.court, 'La autoridad', f.type === 'Cita', 120); if (c) e['court'] = c; }
    if (f.type === 'Cita' && (!f.time || !f.endTime)) e['endTime'] ??= 'Una cita requiere hora de inicio y de término.';
    const d = errorTexto(f.description, 'La descripción', false, 1000); if (d) e['description'] = d;
    this.err.set(e);
    this.resumen.set(Object.keys(e).length ? 'Corrige los ' + Object.values(e).filter(Boolean).length + ' campo(s) marcados antes de guardar.' : '');
    return !Object.values(e).some(Boolean);
  }

  protected guardar(): void {
    if (!this.validar()) return;
    const r = this.agenda.guardar(this.editando() ?? '', this.f(), this.conflicto());
    if (r === null) { this.editando.set(null); this.rev.update(n => n + 1); return; }
    if (r) this.resumen.set(r);
  }

  protected baja(e: EventoVista): void {
    const m = prompt('Motivo de la baja lógica (obligatorio):') ?? '';
    if (!m.trim()) { if (m !== '') alert('El motivo es obligatorio.'); return; }
    const r = this.agenda.baja(e.id, m);
    if (r) alert(r); else this.rev.update(n => n + 1);
  }

  protected csv(): void { descargarTexto(this.agenda.csv(this.q(), this.tipo()), 'agenda_juridica.csv', 'text/csv;charset=utf-8'); }
  protected imprimir(): void { window.print(); }
}
