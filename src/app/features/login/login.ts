import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { SeguridadService } from '../../core/juridico/seguridad';
import { SpinnerService } from '../../core/spinner.service';

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <form class="carga-box" (ngSubmit)="entrar()" novalidate>
      <img src="img/imss.png" alt="IMSS" style="height:64px">
      <span class="kicker">{{ demo ? 'Acceso de demostración' : 'Acceso al sistema' }}</span>
      <h1>Ecosistema Digital Jurídico · IMSS</h1>
      @if (demo) { <p class="note">Elige un perfil para probar la experiencia. Este acceso no constituye autenticación segura.</p> }
      <div class="campos">
        @if (demo) {
          <label class="campo">Usuario de prueba
            <select name="u" [(ngModel)]="usuario">
              @for (u of usuarios; track u.id) { <option [value]="u.id">{{ u.name }} · {{ u.ooad }}</option> }
            </select></label>
        } @else {
          <label class="campo">Usuario
            <input class="form-in" name="u" type="text" maxlength="100" autocomplete="username" autocapitalize="off" spellcheck="false"
              placeholder="Matrícula, cuenta o dominio\\cuenta" [class.invalido]="!!errores().usuario" [(ngModel)]="usuario" (ngModelChange)="limpiar('usuario')">
            @if (errores().usuario; as e) { <span class="err-campo">{{ e }}</span> }</label>
        }
        <label class="campo">Contraseña
          <input class="form-in" name="p" type="password" maxlength="128" autocomplete="current-password"
            [class.invalido]="!!errores().pass" [(ngModel)]="pass" (ngModelChange)="limpiar('pass')">
          @if (errores().pass; as e) { <span class="err-campo">{{ e }}</span> }</label>
      </div>
      <button class="btn" type="submit" [disabled]="spinner.visible()">Entrar</button>
      @if (error()) { <p class="err" role="alert">{{ error() }}</p> }
    </form>
  `,
  styles: `
    h1 { margin: 2px 0 8px; font-size: 1.375rem; letter-spacing: -0.015em; }
    .campos { display: flex; flex-direction: column; gap: 12px; text-align: left; margin-top: 16px; }
    .btn { margin-top: 18px; width: 100%; }
    .err { color: var(--pA); font-size: 12.5px; margin: 12px 0 0; }
  `,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly spinner = inject(SpinnerService);
  protected readonly demo = this.auth.modo === 'demo';
  protected readonly usuarios = inject(SeguridadService).usuariosActivos();
  protected usuario = this.demo ? this.usuarios[0]?.id ?? '' : '';
  protected pass = '';
  protected readonly error = signal('');
  protected readonly errores = signal<{ usuario?: string; pass?: string }>({});

  protected limpiar(k: 'usuario' | 'pass'): void { this.error.set(''); if (this.errores()[k]) this.errores.update(e => ({ ...e, [k]: '' })); }

  protected async entrar(): Promise<void> {
    if (this.spinner.visible()) return;
    this.error.set('');
    const e: { usuario?: string; pass?: string } = {};
    if (!this.usuario.trim()) e.usuario = 'Captura el usuario.';
    else if (this.usuario.length > 100) e.usuario = 'Máximo 100 caracteres.';
    if (!this.pass) e.pass = 'Captura la contraseña.';
    else if (this.pass.length > 128) e.pass = 'Máximo 128 caracteres.';
    this.errores.set(e);
    if (e.usuario || e.pass) return;
    const fallo = await this.spinner.durante(() => this.auth.login(this.usuario, this.pass), 500);
    if (fallo) { this.error.set(fallo); this.pass = ''; return; }
    await this.spinner.durante(() => this.router.navigate(['/casos']));
  }
}
