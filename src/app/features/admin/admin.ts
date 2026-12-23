import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AdminService } from '../../core/juridico/admin';
import { JuridicoStore } from '../../core/juridico/store';
import { ConfigModelo, Etapa, Modelo, TipoVariable, Variable } from '../../core/juridico/tipos';
import { uid } from '../../core/juridico/util';
import { descargarTexto } from '../../shared/descargas';
import { crearTabla } from '../../shared/tabla';
import { errorFechaCampo, errorTexto } from '../../shared/validacion';

type Tab = 'general' | 'variables' | 'documentos' | 'consultas' | 'vinculados' | 'flujos' | 'diagrama';
const TABS: [Tab, string][] = [['general', 'General'], ['variables', 'Variables'], ['documentos', 'Documentos'], ['consultas', 'Consultas'], ['vinculados', 'Vinculados'], ['flujos', 'Flujos y conexiones procesales'], ['diagrama', 'Diagrama']];
const TIPOS: TipoVariable[] = ['texto', 'texto_largo', 'fecha', 'numero', 'check', 'catalogo', 'documento'];
const OPS = ['=', '!=', '>', '<', 'vacío', 'no vacío'];
type ListaCampo = 'consults' | 'links';
type ColCampo = 'vars' | 'docs' | 'consults' | 'links' | 'internalRoutes' | 'crossRoutes';

@Component({
  selector: 'app-admin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet],
  template: `
    <span class="kicker">Ecosistema Digital Jurídico</span>
    <h1>Administrar modelos procesales</h1>
    @if (msg()) { <div class="aviso" role="status">{{ msg() }}</div> }

    <div class="card">
      <div class="row between"><h2>Catálogo de modelos</h2>
        <span class="row"><button class="btn" type="button" (click)="abrirForm('nuevo')">+ Nuevo modelo</button>
          <button class="btn ghost" type="button" (click)="abrirForm('dup')">Duplicar activo</button></span></div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>Activo</th>@for (h of cols; track h[0]) { <th [attr.aria-sort]="tabla.orden()[0] !== h[0] ? null : tabla.orden()[1] > 0 ? 'ascending' : 'descending'"><button type="button" (click)="tabla.ordenar(h[0])">{{ h[1] }}</button></th> }<th>Acciones</th></tr></thead>
        <tbody>
          @for (m of tabla.visibles(); track m.id) {
            <tr><td><input type="radio" name="activo" [checked]="m.id === admin.activo()" [attr.aria-label]="'Activar ' + m.name" (change)="activar(m.id)"></td>
              <td>{{ m.name }}</td><td>{{ m.materia }}</td><td>{{ m.participacion }}</td><td>v{{ m.version }}</td><td>{{ vig(m) }}</td>
              <td class="acc"><button class="btn ghost" type="button" (click)="activar(m.id); abrirForm('edit')">Editar</button>
                <button class="btn ghost" type="button" (click)="activar(m.id); abrirForm('vig')">Vigencia</button>
                <button class="btn ghost danger" type="button" (click)="eliminar(m.id)">Eliminar</button></td></tr>
          }
        </tbody>
      </table></div>
      <div class="pager"><span>{{ tabla.total() }} modelos</span>
        <button type="button" aria-label="Página anterior" [disabled]="tabla.pag() === 0" (click)="tabla.pag.set(tabla.pag() - 1)">‹</button>
        <span>Página {{ tabla.pag() + 1 }} de {{ tabla.paginas() }}</span>
        <button type="button" aria-label="Página siguiente" [disabled]="tabla.pag() >= tabla.paginas() - 1" (click)="tabla.pag.set(tabla.pag() + 1)">›</button></div>

      @if (form(); as modo) {
        <div class="grid2 sep">
          @if (modo !== 'vig') {
            <label class="campo">Nombre<input class="form-in" [class.invalido]="!!ef()['name']" maxlength="120" [value]="mf().name" (input)="setM('name', $event)">@if (ef()['name']; as e) { <span class="err-campo">{{ e }}</span> }</label>
            <label class="campo">Materia<input class="form-in" [class.invalido]="!!ef()['materia']" maxlength="60" [value]="mf().materia" (input)="setM('materia', $event)">@if (ef()['materia']; as e) { <span class="err-campo">{{ e }}</span> }</label>
            <label class="campo">Participación del IMSS<input class="form-in" [class.invalido]="!!ef()['participacion']" maxlength="60" [value]="mf().participacion" (input)="setM('participacion', $event)">@if (ef()['participacion']; as e) { <span class="err-campo">{{ e }}</span> }</label>
          } @else {
            <label class="campo">Vigente desde<input class="form-in" type="date" [class.invalido]="!!ef()['inicio']" [value]="mf().inicio" (input)="setM('inicio', $event)">@if (ef()['inicio']; as e) { <span class="err-campo">{{ e }}</span> }</label>
            <label class="campo">Vigente hasta (opcional)<input class="form-in" type="date" [class.invalido]="!!ef()['fin']" [value]="mf().fin" (input)="setM('fin', $event)">@if (ef()['fin']; as e) { <span class="err-campo">{{ e }}</span> }</label>
          }
        </div>
        <div class="row"><button class="btn" type="button" (click)="guardarForm()">Guardar</button><button class="btn ghost" type="button" (click)="form.set(null)">Cancelar</button></div>
      }
    </div>

    <div class="card sep">
      <h2>Publicación</h2>
      <div class="row">
        <button class="btn" type="button" (click)="r(admin.publicarDelEditor())">Publicar cambios del modelador</button>
        <button class="btn ghost" type="button" (click)="recargar()">Recargar modelador</button>
        <button class="btn ghost" type="button" (click)="exportar()">Exportar JSON</button>
      </div>
      <label class="campo sep">Modelo activo
        <select class="form-in" (change)="activar($any($event.target).value)">@for (m of modelos(); track m.id) { <option [value]="m.id" [selected]="m.id === admin.activo()">{{ m.name }}</option> }</select></label>
    </div>

    <div class="card sep">
      <h2>Catálogos institucionales</h2>
      @for (c of catalogos(); track c.id) { <p class="tiny"><b>{{ c.name }}</b> · {{ c.rows.length }} registros · campos: {{ c.fields.join(', ') }}</p> }
    </div>

    <div class="card sep">
      <h2>Modelador · {{ nombreActivo() }}</h2>
      @if (sinPublicar()) {
        <div class="pendiente" role="status">
          <span><b>Hay cambios sin publicar.</b> No aparecerán en los expedientes hasta que los publiques. Las etapas que ya tienen captura conservan su versión anterior.</span>
          <button class="btn" type="button" (click)="r(admin.publicarDelEditor())">Publicar ahora</button>
        </div>
      }
      <nav class="tabs" role="tablist">@for (t of tabs; track t[0]) { <button type="button" role="tab" [class.on]="tab() === t[0]" [attr.aria-selected]="tab() === t[0]" (click)="tab.set(t[0])">{{ t[1] }}</button> }</nav>
      <div class="layout">
        <aside>
          <h3>Etapas</h3>
          @for (s of draft().stages; track s.id; let i = $index) {
            <div class="step" [class.on]="i === sel()"><button type="button" class="lnk" (click)="sel.set(i)">{{ i + 1 }}. {{ s.name }}</button>
              <span class="tiny"><button type="button" class="lnk" aria-label="Subir" [disabled]="i === 0" (click)="mover(i, -1)">↑</button>
                <button type="button" class="lnk" aria-label="Bajar" [disabled]="i === draft().stages.length - 1" (click)="mover(i, 1)">↓</button>
                <button type="button" class="lnk" aria-label="Quitar" (click)="quitarEtapa(i)">✕</button></span></div>
          } @empty { <p class="muted">Sin etapas.</p> }
          <label class="campo">Nueva etapa<input class="form-in" [class.invalido]="!!ee()['stage']" maxlength="80" [value]="nuevaEtapa()" (input)="nuevaEtapa.set($any($event.target).value)" (keydown.enter)="agregarEtapa()">
            @if (ee()['stage']; as e) { <span class="err-campo">{{ e }}</span> }</label>
          <button class="btn" type="button" (click)="agregarEtapa()">Agregar etapa</button>
        </aside>
        <section>
          @if (etapa(); as s) {
            @switch (tab()) {
              @case ('general') {
                <label class="campo">Nombre de la etapa<input class="form-in" [class.invalido]="!!ee()['name']" maxlength="80" [value]="s.name" (change)="renombrarEtapa($any($event.target).value)">@if (ee()['name']; as e) { <span class="err-campo">{{ e }}</span> }</label>
                <div class="grid2">
                  <label class="campo">Vigente desde<input class="form-in" type="date" [value]="s.vigencia?.inicio ?? ''" (change)="vigEtapa('inicio', $event)"></label>
                  <label class="campo">Vigente hasta<input class="form-in" type="date" [class.invalido]="!!ee()['vig']" [value]="s.vigencia?.fin ?? ''" (change)="vigEtapa('fin', $event)">@if (ee()['vig']; as e) { <span class="err-campo">{{ e }}</span> }</label>
                </div>
                <fieldset><legend>Permisos con la etapa concluida</legend>
                  <label class="chk"><input type="checkbox" [checked]="!!s.permissions?.allowEdit" (change)="perm('allowEdit', $event)"> Permitir editar</label>
                  <label class="chk"><input type="checkbox" [checked]="!!s.permissions?.allowDelete" (change)="perm('allowDelete', $event)"> Permitir eliminar captura</label>
                  <label class="chk"><input type="checkbox" [checked]="!!s.permissions?.allowReopen" (change)="perm('allowReopen', $event)"> Permitir reabrir</label></fieldset>
              }
              @case ('variables') {
                @for (v of s.vars; track v.id; let i = $index) {
                  <div class="item"><span><b>{{ v.name }}</b> · {{ v.type }}{{ v.required ? ' · obligatoria' : '' }}{{ v.dateConfig?.enabled ? ' · plazo ' + v.dateConfig?.days + ' d' : '' }}{{ v.dateConfig?.min ? ' · desde ' + v.dateConfig?.min : '' }}{{ v.dateConfig?.max ? ' · hasta ' + v.dateConfig?.max : '' }}</span>
                    <button class="btn ghost danger" type="button" (click)="quitar('vars', i)">Quitar</button></div>
                } @empty { <p class="muted">Sin variables.</p> }
                <h3>Nueva variable</h3>
                <div class="grid2">
                  <label class="campo">Nombre<input class="form-in" [class.invalido]="!!ee()['vname']" maxlength="80" [value]="vf().name" (input)="setV('name', $event)">@if (ee()['vname']; as e) { <span class="err-campo">{{ e }}</span> }</label>
                  <label class="campo">Tipo<select class="form-in" (change)="setV('type', $event)">@for (t of tiposVar; track t) { <option [selected]="t === vf().type">{{ t }}</option> }</select></label>
                  @if (vf().type === 'catalogo') {
                    <label class="campo">Catálogo<select class="form-in" (change)="setV('catalogId', $event)">@for (c of catalogos(); track c.id) { <option [value]="c.id" [selected]="c.id === vf().catalogId">{{ c.name }}</option> }</select></label>
                  }
                  @if (vf().type === 'fecha') {
                    <label class="campo">Fecha mínima (opcional)<input class="form-in" type="date" [attr.max]="vf().fmax || null" [value]="vf().fmin" (input)="setV('fmin', $event)"></label>
                    <label class="campo">Fecha máxima (opcional)<input class="form-in" type="date" [class.invalido]="!!ee()['frango']" [attr.min]="vf().fmin || null" [value]="vf().fmax" (input)="setV('fmax', $event)">@if (ee()['frango']; as e) { <span class="err-campo">{{ e }}</span> }</label>
                    <label class="campo">No anterior a otra variable<select class="form-in" (change)="setV('minVar', $event)"><option value="">Sin regla</option>@for (o of s.vars; track o.id) { @if (o.type === 'fecha') { <option [value]="o.id" [selected]="o.id === vf().minVar">{{ o.name }}</option> } }</select></label>
                    <label class="chk"><input type="checkbox" [checked]="vf().future" (change)="flag('future')"> Permitir fechas futuras</label>
                    <label class="chk"><input type="checkbox" [checked]="vf().expiry" (change)="flag('expiry')"> Habilitar vencimiento</label>
                    @if (vf().expiry) {
                      <label class="campo">Días del plazo<input class="form-in" type="number" min="1" max="10000" [class.invalido]="!!ee()['dias']" [value]="vf().days" (input)="setV('days', $event)">@if (ee()['dias']; as e) { <span class="err-campo">{{ e }}</span> }</label>
                      <label class="campo">Tipo de días<select class="form-in" (change)="setV('dayType', $event)"><option value="natural" [selected]="vf().dayType === 'natural'">Naturales</option><option value="business" [selected]="vf().dayType === 'business'">Hábiles</option></select></label>
                      @if (vf().dayType === 'business') {
                        <label class="campo">Calendario<select class="form-in" [class.invalido]="!!ee()['cal']" (change)="setV('calendar', $event)"><option value="">Selecciona…</option>@for (k of calendarios(); track k.id) { <option [value]="k.id" [selected]="k.id === vf().calendar">{{ k.name }}</option> }</select>@if (ee()['cal']; as e) { <span class="err-campo">{{ e }}</span> }</label>
                      }
                      <label class="campo">Inicio del cómputo<select class="form-in" (change)="setV('include', $event)"><option value="next" [selected]="vf().include === 'next'">Día siguiente</option><option value="same" [selected]="vf().include === 'same'">Mismo día</option></select></label>
                      <label class="campo">Alertar días antes<input class="form-in" type="number" min="0" max="10000" [class.invalido]="!!ee()['alerta']" [value]="vf().alert" (input)="setV('alert', $event)">@if (ee()['alerta']; as e) { <span class="err-campo">{{ e }}</span> }</label>
                      <label class="campo">Si está vencido<select class="form-in" (change)="setV('block', $event)"><option value="alert" [selected]="vf().block === 'alert'">Solo alertar</option><option value="block" [selected]="vf().block === 'block'">Bloquear el avance</option></select></label>
                      <label class="campo">Se cumple al capturar<select class="form-in" (change)="setV('target', $event)"><option value="">Sin variable de cumplimiento</option>@for (o of s.vars; track o.id) { <option [value]="o.id" [selected]="o.id === vf().target">{{ o.name }}</option> }</select></label>
                    }
                  }
                  @if (vf().type === 'numero') {
                    <label class="campo">Mínimo (opcional)<input class="form-in" type="number" [value]="vf().min" (input)="setV('min', $event)"></label>
                    <label class="campo">Máximo (opcional)<input class="form-in" type="number" [class.invalido]="!!ee()['rango']" [value]="vf().max" (input)="setV('max', $event)">@if (ee()['rango']; as e) { <span class="err-campo">{{ e }}</span> }</label>
                  }
                </div>
                <label class="chk"><input type="checkbox" [checked]="vf().required" (change)="vf.update(x => ({ ...x, required: !x.required }))"> Obligatoria para avanzar</label>
                <button class="btn" type="button" (click)="agregarVar()">Agregar variable</button>
              }
              @case ('documentos') {
                @for (d of s.docs; track d.id; let i = $index) {
                  <div class="item"><span><b>{{ d.name }}</b> · {{ d.required ? 'obligatorio' : 'opcional' }}{{ d.format ? ' · ' + d.format : '' }}</span><button class="btn ghost danger" type="button" (click)="quitar('docs', i)">Quitar</button></div>
                } @empty { <p class="muted">Sin documentos.</p> }
                <div class="grid2">
                  <label class="campo">Nombre del documento<input class="form-in" [class.invalido]="!!ee()['dname']" maxlength="80" [value]="df().name" (input)="df.update(x => ({ ...x, name: $any($event.target).value }))">@if (ee()['dname']; as e) { <span class="err-campo">{{ e }}</span> }</label>
                  <label class="campo">Formatos (ej. PDF, DOCX)<input class="form-in" [class.invalido]="!!ee()['fmt']" maxlength="40" [value]="df().format" (input)="df.update(x => ({ ...x, format: $any($event.target).value }))">@if (ee()['fmt']; as e) { <span class="err-campo">{{ e }}</span> }</label>
                </div>
                <label class="chk"><input type="checkbox" [checked]="df().required" (change)="df.update(x => ({ ...x, required: !x.required }))"> Obligatorio</label>
                <button class="btn" type="button" (click)="agregarDoc()">Agregar documento</button>
              }
              @case ('consultas') {
                @for (x of s.consults; track $index; let i = $index) { <div class="item"><span>{{ x }}</span><button class="btn ghost danger" type="button" (click)="quitar('consults', i)">Quitar</button></div> } @empty { <p class="muted">Sin consultas.</p> }
                <ng-container *ngTemplateOutlet="entrada; context: { campo: 'consults', t: 'Consulta' }" />
              }
              @case ('vinculados') {
                @for (x of s.links; track $index; let i = $index) { <div class="item"><span>{{ x }}</span><button class="btn ghost danger" type="button" (click)="quitar('links', i)">Quitar</button></div> } @empty { <p class="muted">Sin modelos vinculados.</p> }
                <ng-container *ngTemplateOutlet="entrada; context: { campo: 'links', t: 'Modelo vinculado' }" />
              }
              @case ('flujos') {
                <h3>Rutas configuradas</h3>
                @for (x of s.internalRoutes; track x.id; let i = $index) {
                  <div class="item"><span>Interna · {{ x.question || x.varId + ' ' + x.op + ' ' + (x.value ?? '') }} → {{ nombreEtapa(x.targetId) }} / no → {{ nombreEtapa(x.noId) }}</span><button class="btn ghost danger" type="button" (click)="quitar('internalRoutes', i)">Quitar</button></div>
                }
                @for (x of s.crossRoutes; track x.id; let i = $index) {
                  <div class="item"><span>Procesal · {{ x.question || x.varId }} → {{ nombreModelo(x.targetModelId) }} (retorno: {{ nombreEtapa(x.returnId) }})</span><button class="btn ghost danger" type="button" (click)="quitar('crossRoutes', i)">Quitar</button></div>
                }
                @if (!s.internalRoutes.length && !s.crossRoutes.length) { <p class="muted">Sin flujos.</p> }
                <h3>Nuevo flujo</h3>
                <div class="grid2">
                  <label class="campo">Tipo<select class="form-in" (change)="setF('kind', $event)"><option value="internal" [selected]="ff().kind === 'internal'">Interno (a otra etapa)</option><option value="cross" [selected]="ff().kind === 'cross'">Conexión a otro modelo</option></select></label>
                  <label class="campo">Evaluar por<select class="form-in" (change)="setF('eval', $event)"><option value="pregunta" [selected]="ff().eval === 'pregunta'">Pregunta al usuario</option><option value="variable" [selected]="ff().eval === 'variable'">Valor de variable</option></select></label>
                  @if (ff().eval === 'pregunta') {
                    <label class="campo">Pregunta<input class="form-in" [class.invalido]="!!ee()['fq']" maxlength="200" [value]="ff().question" (input)="setF('question', $event)">@if (ee()['fq']; as e) { <span class="err-campo">{{ e }}</span> }</label>
                  } @else {
                    <label class="campo">Variable<select class="form-in" [class.invalido]="!!ee()['fvar']" (change)="setF('varId', $event)"><option value="">Selecciona…</option>@for (v of s.vars; track v.id) { <option [value]="v.id" [selected]="v.id === ff().varId">{{ v.name }}</option> }</select>@if (ee()['fvar']; as e) { <span class="err-campo">{{ e }}</span> }</label>
                    <label class="campo">Operador<select class="form-in" (change)="setF('op', $event)">@for (o of ops; track o) { <option [selected]="o === ff().op">{{ o }}</option> }</select></label>
                    <label class="campo">Valor<input class="form-in" maxlength="80" [value]="ff().value" (input)="setF('value', $event)"></label>
                  }
                  @if (ff().kind === 'cross') {
                    <label class="campo">Modelo destino<select class="form-in" [class.invalido]="!!ee()['fmodel']" (change)="setF('model', $event)"><option value="">Selecciona…</option>@for (m of modelos(); track m.id) { @if (m.id !== admin.activo()) { <option [value]="m.id" [selected]="m.id === ff().model">{{ m.name }}</option> } }</select>@if (ee()['fmodel']; as e) { <span class="err-campo">{{ e }}</span> }</label>
                  }
                  <label class="campo">Si la respuesta es sí → etapa<select class="form-in" [class.invalido]="!!ee()['fyes']" (change)="setF('yes', $event)"><option value="">Selecciona…</option>@for (e of draft().stages; track e.id) { <option [value]="e.id" [selected]="e.id === ff().yes">{{ e.name }}</option> }</select>@if (ee()['fyes']; as e) { <span class="err-campo">{{ e }}</span> }</label>
                  <label class="campo">Si es no → etapa<select class="form-in" (change)="setF('no', $event)"><option value="">Continuar normal</option>@for (e of draft().stages; track e.id) { <option [value]="e.id" [selected]="e.id === ff().no">{{ e.name }}</option> }</select></label>
                  <label class="campo">Etapa de retorno<select class="form-in" (change)="setF('ret', $event)"><option value="">Siguiente etapa</option>@for (e of draft().stages; track e.id) { <option [value]="e.id" [selected]="e.id === ff().ret">{{ e.name }}</option> }</select></label>
                </div>
                <button class="btn" type="button" (click)="agregarFlujo()">Agregar flujo</button>
              }
              @case ('diagrama') {
                <ol class="diag">@for (e of draft().stages; track e.id) { <li [class.on]="e.id === s.id"><b>{{ e.name }}</b><span class="tiny">{{ e.vars.length }} variables · {{ e.docs.length }} documentos
                  @for (x of e.internalRoutes; track x.id) { · ↪ {{ nombreEtapa(x.targetId) }} }
                  @for (x of e.crossRoutes; track x.id) { · ⬡ {{ nombreModelo(x.targetModelId) }} }</span></li> }</ol>
              }
            }
          } @else { <p class="muted">Agrega o selecciona una etapa para configurarla.</p> }
        </section>
      </div>
    </div>

    <ng-template #entrada let-campo="campo" let-t="t">
      <label class="campo">{{ t }}<input class="form-in" [class.invalido]="!!ee()['lst']" maxlength="120" [value]="txt()" (input)="txt.set($any($event.target).value)" (keydown.enter)="agregarTxt(campo)">@if (ee()['lst']; as e) { <span class="err-campo">{{ e }}</span> }</label>
      <button class="btn" type="button" (click)="agregarTxt(campo)">Agregar</button>
    </ng-template>
  `,
  styles: `
    .pendiente { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin: 10px 0; padding: 10px 14px; background: #fdf3df; border: 1px solid #e6bc6b; border-radius: 10px; font-size: 13px; position: sticky; top: 8px; z-index: 2; }
    h1 { margin: 4px 0 12px; font-size: 1.375rem; } .sep { margin-top: 16px; } .acc { white-space: nowrap; }
    .item { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 8px 0; border-bottom: 1px solid #e6ebf0; }
    .lnk { background: none; border: 0; cursor: pointer; color: inherit; font: inherit; text-align: left; }
    .step { display: flex; justify-content: space-between; padding: 6px 8px; border-radius: 6px; } .step.on { background: #dff1ea; font-weight: 700; }
    fieldset { border: 0; padding: 0; margin: 12px 0; } .chk { margin-right: 14px; display: inline-block; margin-bottom: 8px; }
    .diag li { padding: 8px 0; display: flex; flex-direction: column; } .diag li.on b { color: #1f6f5c; }
    .layout { display: grid; grid-template-columns: 260px 1fr; gap: 20px; margin-top: 12px; } aside { border-right: 1px solid #e6ebf0; padding-right: 14px; }
  `,
})
export class Admin {
  protected readonly admin = inject(AdminService);
  private readonly store = inject(JuridicoStore);
  protected readonly tabs = TABS; protected readonly tiposVar = TIPOS; protected readonly ops = OPS;
  protected readonly cols: ['name' | 'materia' | 'participacion' | 'version' | 'vigencia', string][] = [['name', 'Modelo'], ['materia', 'Materia'], ['participacion', 'Participación IMSS'], ['version', 'Versión'], ['vigencia', 'Vigencia']];
  protected readonly msg = signal('');
  protected readonly tab = signal<Tab>('general');
  protected readonly sel = signal(0);
  protected readonly form = signal<'nuevo' | 'dup' | 'edit' | 'vig' | null>(null);
  protected readonly mf = signal({ name: '', materia: '', participacion: '', inicio: '', fin: '' });
  protected readonly ef = signal<Record<string, string>>({});
  protected readonly ee = signal<Record<string, string>>({});
  protected readonly nuevaEtapa = signal('');
  protected readonly txt = signal('');
  protected readonly vf = signal({ name: '', type: 'texto' as TipoVariable, required: false, catalogId: 'autoridades', days: '0', alert: '3', min: '', max: '', fmin: '', fmax: '', minVar: '', future: false, expiry: false, dayType: 'natural', calendar: '', include: 'next', block: 'alert', target: '' });
  protected readonly df = signal({ name: '', format: '', required: false });
  protected readonly ff = signal({ kind: 'internal', eval: 'pregunta', question: '', varId: '', op: '=', value: '', model: '', yes: '', no: '', ret: '' });
  private readonly version = signal(0);

  protected readonly modelos = computed(() => { this.store.rev(); this.version(); return this.store.db.models; });
  protected readonly calendarios = computed(() => { this.store.rev(); return this.store.db.deadlineCalendars; });
  protected readonly catalogos = computed(() => { this.store.rev(); return this.store.db.catalogs; });
  protected readonly tabla = crearTabla(this.modelos, { name: m => m.name, materia: m => m.materia, participacion: m => m.participacion, version: m => m.version, vigencia: m => this.vig(m) }, 'name', 6);
  protected readonly nombreActivo = computed(() => { this.version(); return this.admin.modelo().name; });
  protected readonly draft = computed<ConfigModelo>(() => { this.version(); this.store.rev(); return this.admin.borrador(); });
  protected readonly sinPublicar = computed(() => JSON.stringify(this.draft().stages) !== JSON.stringify(this.admin.modelo().published?.stages ?? []));
  protected readonly etapa = computed<Etapa | null>(() => this.draft().stages[Math.min(this.sel(), this.draft().stages.length - 1)] ?? null);

  protected vig(m: Modelo): string { return m.vigencia ? (m.vigencia.inicio ?? '—') + ' → ' + (m.vigencia.fin ?? 'sin fin') : 'sin definir'; }
  protected r(res: string | null): void { this.msg.set(res === null ? 'Operación realizada.' : res); this.version.update(n => n + 1); }
  protected activar(id: string): void { this.admin.activo.set(id); this.sel.set(0); this.version.update(n => n + 1); }
  protected recargar(): void { this.version.update(n => n + 1); this.msg.set('Modelador recargado.'); }
  protected eliminar(id: string): void { this.admin.activo.set(id); this.r(this.admin.eliminar(id)); }
  protected exportar(): void { descargarTexto(JSON.stringify(this.draft(), null, 2), 'modelo_' + this.admin.activo() + '.json', 'application/json'); }

  protected abrirForm(m: 'nuevo' | 'dup' | 'edit' | 'vig'): void {
    const a = this.admin.modelo();
    this.mf.set({ name: m === 'edit' ? a.name : '', materia: m === 'edit' ? a.materia : '', participacion: m === 'edit' ? a.participacion : 'Demandado', inicio: a.vigencia?.inicio ?? '', fin: a.vigencia?.fin ?? '' });
    this.ef.set({}); this.form.set(m);
  }
  protected setM(k: 'name' | 'materia' | 'participacion' | 'inicio' | 'fin', ev: Event): void { this.mf.update(x => ({ ...x, [k]: (ev.target as HTMLInputElement).value })); }

  protected guardarForm(): void {
    const f = this.mf(), modo = this.form(), e: Record<string, string> = {};
    if (modo === 'vig') {
      const a = errorFechaCampo(f.inicio, 'La fecha inicial', true); if (a) e['inicio'] = a;
      if (f.fin && f.inicio && f.fin < f.inicio) e['fin'] = 'No puede ser anterior al inicio.';
    } else {
      for (const [k, n] of [['name', 'El nombre'], ['materia', 'La materia'], ['participacion', 'La participación']] as const) { const m = errorTexto(f[k], n, true, 120); if (m) e[k] = m; }
      if (!e['name'] && modo !== 'edit' && this.store.db.models.some(m => m.name.toLowerCase() === f.name.trim().toLowerCase())) e['name'] = 'Ya existe un modelo con ese nombre.';
    }
    this.ef.set(e);
    if (Object.keys(e).length) return;
    const res = modo === 'nuevo' ? this.admin.crear(f.name, f.materia, f.participacion) : modo === 'dup' ? this.admin.duplicar(f.name, f.materia, f.participacion)
      : modo === 'edit' ? this.admin.renombrar(this.admin.activo(), f.name, f.materia, f.participacion) : this.admin.setVigencia(this.admin.activo(), f.inicio, f.fin);
    this.r(res);
    if (!res) this.form.set(null);
  }

  // ---------- Modelador ----------
  private mut(fn: (d: ConfigModelo) => void): void {
    const d = structuredClone(this.draft());
    fn(d);
    this.admin.guardarBorrador(this.admin.activo(), d);
    this.version.update(n => n + 1);
  }
  private st(d: ConfigModelo): Etapa { return d.stages[this.sel()]; }
  protected nombreEtapa(id?: string): string { return this.draft().stages.find(x => x.id === id)?.name ?? 'siguiente'; }
  protected nombreModelo(id?: string): string { return this.store.db.models.find(x => x.id === id)?.name ?? '—'; }

  protected agregarEtapa(): void {
    const n = this.nuevaEtapa().trim(), m = errorTexto(n, 'El nombre de la etapa', true, 80);
    const dup = this.draft().stages.some(s => s.name.toLowerCase() === n.toLowerCase());
    this.ee.set({ stage: m || (dup ? 'Ya existe una etapa con ese nombre.' : '') });
    if (m || dup) return;
    this.mut(d => d.stages.push({ id: 'e' + uid(), name: n, vars: [], docs: [], consults: [], links: [], branches: [], internalRoutes: [], crossRoutes: [] }));
    this.nuevaEtapa.set(''); this.sel.set(this.draft().stages.length - 1);
  }
  protected quitarEtapa(i: number): void { if (confirm('¿Quitar la etapa «' + this.draft().stages[i].name + '»?')) { this.mut(d => { d.stages.splice(i, 1); }); this.sel.set(0); } }
  protected mover(i: number, n: number): void { this.mut(d => { const [x] = d.stages.splice(i, 1); d.stages.splice(i + n, 0, x); }); this.sel.set(i + n); }
  protected renombrarEtapa(v: string): void {
    const m = errorTexto(v, 'El nombre', true, 80); this.ee.set({ name: m });
    if (!m) this.mut(d => { this.st(d).name = v.trim(); });
  }
  protected vigEtapa(k: 'inicio' | 'fin', ev: Event): void {
    const v = (ev.target as HTMLInputElement).value || null;
    const s = this.etapa()!, ini = k === 'inicio' ? v : s.vigencia?.inicio ?? null, fin = k === 'fin' ? v : s.vigencia?.fin ?? null;
    if (ini && fin && fin < ini) { this.ee.set({ vig: 'El fin no puede ser anterior al inicio.' }); return; }
    this.ee.set({}); this.mut(d => { this.st(d).vigencia = { inicio: ini, fin }; });
  }
  protected perm(k: 'allowEdit' | 'allowDelete' | 'allowReopen', ev: Event): void { const c = (ev.target as HTMLInputElement).checked; this.mut(d => { this.st(d).permissions = { ...this.st(d).permissions, [k]: c }; }); }
  protected quitar(campo: ColCampo, i: number): void { this.mut(d => { (this.st(d)[campo] as unknown[]).splice(i, 1); }); }

  protected setV(k: 'name' | 'type' | 'catalogId' | 'days' | 'alert' | 'min' | 'max' | 'fmin' | 'fmax' | 'minVar' | 'dayType' | 'calendar' | 'include' | 'block' | 'target', ev: Event): void { this.ee.set({}); this.vf.update(x => ({ ...x, [k]: (ev.target as HTMLInputElement).value })); }
  protected flag(k: 'future' | 'expiry'): void { this.ee.set({}); this.vf.update(x => ({ ...x, [k]: !x[k], ...(k === 'expiry' && !x.expiry && x.days === '0' ? { days: '25', alert: '5' } : {}) })); }
  protected agregarVar(): void {
    const f = this.vf(), e: Record<string, string> = {}, s = this.etapa()!;
    const m = errorTexto(f.name, 'El nombre', true, 80); if (m) e['vname'] = m;
    else if (s.vars.some(v => v.name.toLowerCase() === f.name.trim().toLowerCase())) e['vname'] = 'Ya existe una variable con ese nombre en la etapa.';
    const dias = Number(f.days);
    if (f.type === 'fecha' && f.expiry) {
      if (!/^\d+$/.test(f.days) || dias < 1 || dias > 10000) e['dias'] = 'Entero de 1 a 10000.';
      if (!/^\d+$/.test(f.alert) || Number(f.alert) > 10000) e['alerta'] = 'Entero de 0 a 10000.';
      if (f.dayType === 'business' && !this.calendarios().some(k => k.id === f.calendar)) e['cal'] = 'Selecciona un calendario.';
    }
    if (f.type === 'numero' && f.min !== '' && f.max !== '' && Number(f.max) < Number(f.min)) e['rango'] = 'El máximo no puede ser menor al mínimo.';
    if (f.type === 'fecha' && f.fmin && f.fmax && f.fmax < f.fmin) e['frango'] = 'La fecha máxima no puede ser anterior a la mínima.';
    this.ee.set(e);
    if (Object.keys(e).length) return;
    const v: Variable = { id: 'v' + uid(), name: f.name.trim(), type: f.type, required: f.required };
    if (f.type === 'catalogo') v.catalogId = f.catalogId;
    if (f.type === 'fecha') {
      const business = f.dayType === 'business';
      v.dateConfig = { future: f.future, enabled: f.expiry, alertDays: f.expiry ? Number(f.alert) : 0, min: f.fmin || undefined, max: f.fmax || undefined,
        ...(f.expiry ? { days: dias, business, calendar: business ? f.calendar : '', include: f.include === 'same', block: f.block === 'block', target: f.target } : {}) };
      if (f.minVar && s.vars.some(o => o.id === f.minVar)) v.rules = [{ kind: 'fecha_min_variable', ref: f.minVar }];
    }
    if (f.type === 'numero') { v.rules = []; if (f.min !== '') v.rules.push({ kind: 'numero_min', ref: Number(f.min) }); if (f.max !== '') v.rules.push({ kind: 'numero_max', ref: Number(f.max) }); }
    this.mut(d => { this.st(d).vars.push(v); });
    this.vf.update(x => ({ ...x, name: '', required: false, fmin: '', fmax: '', minVar: '', target: '' }));
  }
  protected agregarDoc(): void {
    const f = this.df(), e: Record<string, string> = {}, s = this.etapa()!;
    const m = errorTexto(f.name, 'El nombre', true, 80); if (m) e['dname'] = m; else if (s.docs.some(d => d.name.toLowerCase() === f.name.trim().toLowerCase())) e['dname'] = 'Ya existe un documento con ese nombre.';
    if (f.format && !/^[A-Za-z0-9]{2,5}(\s*[,/]\s*[A-Za-z0-9]{2,5})*$/.test(f.format.trim())) e['fmt'] = 'Usa extensiones separadas por coma, ej. PDF, DOCX.';
    this.ee.set(e);
    if (Object.keys(e).length) return;
    this.mut(d => { this.st(d).docs.push({ id: 'd' + uid(), name: f.name.trim(), required: f.required, format: f.format.trim() }); });
    this.df.set({ name: '', format: '', required: false });
  }
  protected agregarTxt(campo: ListaCampo): void {
    const v = this.txt().trim(), m = errorTexto(v, 'El texto', true, 120);
    this.ee.set({ lst: m }); if (m) return;
    this.mut(d => { this.st(d)[campo].push(v); }); this.txt.set('');
  }
  protected setF(k: 'kind' | 'eval' | 'question' | 'varId' | 'op' | 'value' | 'model' | 'yes' | 'no' | 'ret', ev: Event): void { this.ff.update(x => ({ ...x, [k]: (ev.target as HTMLInputElement).value })); }
  protected agregarFlujo(): void {
    const f = this.ff(), e: Record<string, string> = {};
    if (f.eval === 'pregunta') { const m = errorTexto(f.question, 'La pregunta', true, 200); if (m) e['fq'] = m; } else if (!f.varId) e['fvar'] = 'Selecciona la variable.';
    if (f.kind === 'cross' && !f.model) e['fmodel'] = 'Selecciona el modelo destino.';
    if (f.kind === 'internal' && !f.yes) e['fyes'] = 'Selecciona la etapa destino.';
    this.ee.set(e);
    if (Object.keys(e).length) return;
    const base = { id: 'r' + uid(), evalType: f.eval as 'pregunta' | 'variable', question: f.question.trim(), varId: f.varId, op: f.op, value: f.value, noId: f.no, returnId: f.ret };
    this.mut(d => { if (f.kind === 'internal') this.st(d).internalRoutes.push({ ...base, targetId: f.yes }); else this.st(d).crossRoutes.push({ ...base, targetModelId: f.model, returnStageId: f.ret }); });
    this.ff.update(x => ({ ...x, question: '', value: '' }));
  }
}
