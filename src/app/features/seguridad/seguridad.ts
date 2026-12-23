import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { PERMISOS, SeguridadService } from '../../core/juridico/seguridad';
import { JuridicoStore } from '../../core/juridico/store';
import { Concesion, Usuario } from '../../core/juridico/tipos';
import { localToday } from '../../core/juridico/util';
import { crearTabla } from '../../shared/tabla';
import { errorTexto } from '../../shared/validacion';

const vacioAlta = { id: '', name: '', ooad: '', roles: [] as string[], matters: '' };
const vacioDel = { user: '', start: '', end: '', matter: '', caseId: '', reason: '' };

@Component({
  selector: 'app-seguridad',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="kicker">Ecosistema Digital Jurídico</span>
    <h1>Seguridad y delegaciones</h1>
    <p class="muted">Permisos efectivos de tu sesión: {{ permisos() }}</p>

    <div class="card">
      <h2>Usuarios y alcances</h2>
      <div class="tbl-wrap"><table>
        <thead><tr>@for (h of cols; track h[0]) { <th [attr.aria-sort]="tabla.orden()[0] !== h[0] ? null : tabla.orden()[1] > 0 ? 'ascending' : 'descending'"><button type="button" (click)="tabla.ordenar(h[0])">{{ h[1] }}</button></th> }</tr></thead>
        <tbody>
          @for (u of tabla.visibles(); track u.id) {
            <tr><td>{{ u.id }}</td><td>{{ u.name }}</td><td>{{ u.ooad }}</td><td>{{ u.roles.join(', ') }}</td><td>{{ u.matters.join(', ') }}</td><td>{{ u.active ? 'Activo' : 'Inactivo' }}</td></tr>
          }
        </tbody>
      </table></div>
      <div class="pager">
        <span>{{ tabla.total() }} usuarios</span>
        <button type="button" aria-label="Página anterior" [disabled]="tabla.pag() === 0" (click)="tabla.pag.set(tabla.pag() - 1)">‹</button>
        <span>Página {{ tabla.pag() + 1 }} de {{ tabla.paginas() }}</span>
        <button type="button" aria-label="Página siguiente" [disabled]="tabla.pag() >= tabla.paginas() - 1" (click)="tabla.pag.set(tabla.pag() + 1)">›</button>
      </div>
    </div>

    @if (puedeAdmin()) {
      <div class="card sep">
        <h2>Alta de usuario</h2>
        <div class="grid2">
          <label class="campo">ID institucional<input class="form-in" [class.invalido]="!!ea()['id']" maxlength="40" [value]="alta().id" (input)="setA('id', $event)">
            @if (ea()['id']; as e) { <span class="err-campo">{{ e }}</span> }</label>
          <label class="campo">Nombre<input class="form-in" [class.invalido]="!!ea()['name']" maxlength="120" [value]="alta().name" (input)="setA('name', $event)">
            @if (ea()['name']; as e) { <span class="err-campo">{{ e }}</span> }</label>
          <label class="campo">OOAD<input class="form-in" [class.invalido]="!!ea()['ooad']" maxlength="80" [value]="alta().ooad" (input)="setA('ooad', $event)">
            @if (ea()['ooad']; as e) { <span class="err-campo">{{ e }}</span> }</label>
          <label class="campo">Materias (separadas por coma, * = todas)<input class="form-in" [class.invalido]="!!ea()['matters']" placeholder="Laboral, Fiscal" [value]="alta().matters" (input)="setA('matters', $event)">
            @if (ea()['matters']; as e) { <span class="err-campo">{{ e }}</span> }</label>
        </div>
        <fieldset class="campo"><legend>Roles</legend>
          @for (r of roles(); track r) { <label class="chk"><input type="checkbox" [checked]="alta().roles.includes(r)" (change)="rol(r)"> {{ r }}</label> }
          @if (ea()['roles']; as e) { <span class="err-campo">{{ e }}</span> }
        </fieldset>
        <button class="btn" type="button" (click)="guardarAlta()">Crear usuario</button>
        @if (okA()) { <span class="ok">{{ okA() }}</span> }
      </div>
    }

    @if (puedeDelegar()) {
      <div class="card sep">
        <h2>Delegación de reversión</h2>
        <div class="grid2">
          <label class="campo">Supervisor
            <select class="form-in" [class.invalido]="!!ed()['user']" (change)="setD('user', $event)">
              <option value="">Selecciona…</option>
              @for (u of supervisores(); track u.id) { <option [value]="u.id" [selected]="u.id === del().user">{{ u.id }} · {{ u.name }}</option> }
            </select>@if (ed()['user']; as e) { <span class="err-campo">{{ e }}</span> }</label>
          <label class="campo">Materia (opcional)
            <select class="form-in" (change)="setD('matter', $event)"><option value="">Todas</option>@for (m of materias(); track m) { <option [selected]="m === del().matter">{{ m }}</option> }</select></label>
          <label class="campo">Inicio<input class="form-in" type="date" [class.invalido]="!!ed()['start']" [value]="del().start" (input)="setD('start', $event)">
            @if (ed()['start']; as e) { <span class="err-campo">{{ e }}</span> }</label>
          <label class="campo">Fin (opcional)<input class="form-in" type="date" [class.invalido]="!!ed()['end']" [value]="del().end" (input)="setD('end', $event)">
            @if (ed()['end']; as e) { <span class="err-campo">{{ e }}</span> }</label>
          <label class="campo">Caso (opcional)
            <select class="form-in" (change)="setD('caseId', $event)"><option value="">Todos</option>@for (c of casos(); track c.id) { <option [value]="c.id" [selected]="c.id === del().caseId">{{ c.folio }}</option> }</select></label>
          <label class="campo">Justificación<input class="form-in" [class.invalido]="!!ed()['reason']" maxlength="250" [value]="del().reason" (input)="setD('reason', $event)">
            @if (ed()['reason']; as e) { <span class="err-campo">{{ e }}</span> }</label>
        </div>
        <button class="btn" type="button" (click)="guardarDel()">Otorgar delegación</button>
        @if (okD()) { <span class="ok">{{ okD() }}</span> }
      </div>
    }

    <div class="card sep">
      <h2>Autorizaciones</h2>
      @for (g of grants(); track g.id) {
        <div class="item">
          <span><b>{{ g.permission }}</b> → {{ g.user }} · {{ g.start }} a {{ g.end || 'sin fin' }} · {{ g.matter || 'todas las materias' }} · {{ g.reason }}
            @if (g.revoked) { <span class="pill">Revocada</span> }</span>
          @if (puedeDelegar() && !g.revoked) { <button class="btn ghost" type="button" (click)="revocar(g)">Revocar</button> }
        </div>
      } @empty { <p class="muted">Sin delegaciones registradas.</p> }
    </div>

    <div class="card sep">
      <h2>Auditoría de seguridad</h2>
      <pre class="aud">{{ auditoria() }}</pre>
    </div>
  `,
  styles: `
    h1 { margin: 4px 0 8px; font-size: 1.375rem; }
    .sep { margin-top: 16px; }
    .item { display: flex; justify-content: space-between; gap: 12px; align-items: center; padding: 8px 0; border-bottom: 1px solid #e6ebf0; }
    .aud { max-height: 260px; overflow: auto; background: #f6f8fa; padding: 12px; border-radius: 8px; font-size: 12px; white-space: pre-wrap; }
    .chk { margin-right: 14px; } .ok { color: #1c7c4f; margin-left: 12px; }
    fieldset { border: 0; padding: 0; margin: 12px 0; }
  `,
})
export class Seguridad {
  private readonly store = inject(JuridicoStore);
  private readonly seg = inject(SeguridadService);
  protected readonly cols: [keyof Usuario, string][] = [['id', 'ID'], ['name', 'Nombre'], ['ooad', 'OOAD'], ['roles', 'Roles'], ['matters', 'Materias'], ['active', 'Estado']];
  protected readonly usuarios = computed(() => { this.store.rev(); this.tick(); return this.store.db.security.users; });
  protected readonly tabla = crearTabla(this.usuarios, {
    id: u => u.id, name: u => u.name, ooad: u => u.ooad, roles: u => u.roles.join(), matters: u => u.matters.join(), active: u => String(u.active),
  }, 'id', 8);
  private readonly tick = signal(0);
  protected readonly alta = signal({ ...vacioAlta });
  protected readonly del = signal({ ...vacioDel });
  protected readonly ea = signal<Record<string, string>>({});
  protected readonly ed = signal<Record<string, string>>({});
  protected readonly okA = signal('');
  protected readonly okD = signal('');
  protected readonly puedeAdmin = computed(() => this.seg.secCan('administrar'));
  protected readonly puedeDelegar = computed(() => this.seg.secCan('delegar'));
  protected readonly roles = computed(() => Object.keys(this.store.db.security.roles));
  protected readonly supervisores = computed(() => { this.tick(); return this.store.db.security.users.filter(u => u.active && u.roles.includes('supervisor')); });
  protected readonly materias = computed(() => this.seg.materiasConocidas());
  protected readonly casos = computed(() => this.store.db.cases.filter(c => this.seg.agScope(c)));
  protected readonly permisos = computed(() => PERMISOS.filter(p => this.seg.secCan(p)).join(', ') || 'ninguno');
  protected readonly grants = computed<Concesion[]>(() => { this.store.rev(); this.tick(); return [...this.store.db.security.grants].reverse(); });
  protected readonly auditoria = computed(() => {
    this.store.rev(); this.tick();
    return this.store.db.security.audit.slice(-40).reverse().map(a => a.at.slice(0, 16).replace('T', ' ') + ' · ' + (a.user ?? '—') + ' · ' + a.action + ' · ' + JSON.stringify(a.data)).join('\n') || 'Sin eventos.';
  });

  protected setA(k: 'id' | 'name' | 'ooad' | 'matters', ev: Event): void { this.alta.update(v => ({ ...v, [k]: (ev.target as HTMLInputElement).value })); this.okA.set(''); }
  protected rol(r: string): void { this.alta.update(v => ({ ...v, roles: v.roles.includes(r) ? v.roles.filter(x => x !== r) : [...v.roles, r] })); }
  protected setD(k: keyof typeof vacioDel, ev: Event): void { this.del.update(v => ({ ...v, [k]: (ev.target as HTMLInputElement).value })); this.okD.set(''); }

  protected guardarAlta(): void {
    const a = this.alta(), e: Record<string, string> = {};
    if (!/^[A-Za-z0-9._-]{3,40}$/.test(a.id.trim())) e['id'] = 'De 3 a 40 caracteres: letras, números, punto, guion o guion bajo.';
    else if (this.store.db.security.users.some(u => u.id === a.id.trim())) e['id'] = 'Ya existe un usuario con ese ID.';
    for (const [k, n] of [['name', 'El nombre'], ['ooad', 'El OOAD']] as const) { const m = errorTexto(a[k], n, true, 120); if (m) e[k] = m; }
    const matters = a.matters.split(',').map(x => x.trim()).filter(Boolean);
    if (!matters.length) e['matters'] = 'Indica al menos una materia o *.';
    else { const mala = matters.find(m => m !== '*' && !this.seg.materiasConocidas().includes(m)); if (mala) e['matters'] = 'Materia desconocida: «' + mala + '». Opciones: ' + this.seg.materiasConocidas().join(', ') + '.'; }
    if (!a.roles.length) e['roles'] = 'Selecciona al menos un rol.';
    this.ea.set(e);
    if (Object.keys(e).length) return;
    const r = this.seg.altaUsuario(a.id.trim(), a.name.trim(), a.ooad.trim(), a.roles, matters);
    if (r) { this.ea.set({ id: r }); return; }
    this.alta.set({ ...vacioAlta }); this.okA.set('Usuario creado.'); this.tick.update(n => n + 1);
  }

  protected guardarDel(): void {
    const d = this.del(), e: Record<string, string> = {}, hoy = localToday();
    if (!d.user) e['user'] = 'Selecciona al supervisor.';
    else if (d.user === this.seg.sesion()?.id) e['user'] = 'No puedes delegarte a ti mismo.';
    const ini = d.start || hoy;
    if (d.end && d.end < ini) e['end'] = 'El fin no puede ser anterior al inicio.';
    const m = errorTexto(d.reason, 'La justificación', true, 250); if (m) e['reason'] = m;
    this.ed.set(e);
    if (Object.keys(e).length) return;
    const r = this.seg.otorgar(d.user, d.reason.trim(), ini, d.end, d.matter, d.caseId);
    if (r) { this.ed.set({ reason: r }); return; }
    this.del.set({ ...vacioDel }); this.okD.set('Delegación otorgada.'); this.tick.update(n => n + 1);
  }

  protected revocar(g: Concesion): void {
    const motivo = prompt('Motivo de la revocación (obligatorio):') ?? '';
    if (!motivo.trim()) { if (motivo !== '') alert('El motivo es obligatorio.'); return; }
    this.seg.revocar(g.id, motivo);
    this.tick.update(n => n + 1);
  }
}
