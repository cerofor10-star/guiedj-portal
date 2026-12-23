import { ChangeDetectionStrategy, Component, ElementRef, HostListener, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { SpinnerService } from '../core/spinner.service';

/**
 * Barra del sistema con logo IMSS y datos del usuario (copiada de menu.component de guipam-portal).
 * Sin sesión (pantalla de login) solo muestra el logo y el título.
 */
@Component({
  selector: 'app-imss-barra',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="imss-navbar" aria-label="Sistema">
      <div class="imss-in">
        <div class="imss-izq">
          <img src="img/IMSS.svg" alt="IMSS" height="38" width="31">
          <div class="vr" aria-hidden="true"></div>
          <span class="navbar-title">Ecosistema Digital Jurídico</span>
        </div>

        @if (auth.perfil(); as p) {
          <div class="user-dd">
            <button class="user-btn" type="button" [attr.aria-expanded]="abierto()" aria-haspopup="true" (click)="abierto.set(!abierto())">
              <span class="user-txt hm">
                <span class="text-muted-nombre">{{ p.nombre }}@if (p.rol) {<span class="text-muted-separador"> | {{ p.rol }}</span>}</span>
              </span>
              <img src="img/profile.svg" alt="Perfil" width="46" height="48">
            </button>

            @if (abierto()) {
              <div class="dropdown-card" role="menu">
                <div class="dropdown-header-custom">
                  <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                    <rect width="32" height="32" rx="16" fill="#DDF3E9" />
                    <path d="M28.436 32C28.0626 32 27.7159 31.7686 27.5915 31.4086L26.9159 29.4029C26.1514 27.1486 24.7023 25.2286 22.7199 23.84C20.7464 22.4514 18.4173 21.7143 15.9905 21.7143C11.0122 21.7143 6.62075 24.8 5.07394 29.4029L4.39833 31.4086C4.24721 31.8629 3.74938 32.1029 3.27823 31.9571C2.81597 31.8114 2.55817 31.3229 2.70929 30.8771L3.38491 28.8714C5.18062 23.5657 10.2477 20 15.9993 20C18.8085 20 21.5021 20.8486 23.7778 22.4514C26.0536 24.0457 27.7248 26.2657 28.6138 28.8629L29.2894 30.8771C29.4405 31.3229 29.1827 31.8114 28.7205 31.9571C28.6316 31.9829 28.5338 32 28.4449 32H28.436Z" fill="#0AA16E" />
                    <path d="M15.9996 18.1628C12.5685 18.1628 9.77734 15.4506 9.77734 12.1087C9.77734 8.7669 12.5685 6.05469 15.9996 6.05469C19.4307 6.05469 22.2218 8.7669 22.2218 12.1087C22.2218 15.4506 19.4307 18.1628 15.9996 18.1628ZM15.9996 7.6691C13.5462 7.6691 11.5551 9.6629 11.5551 12.1087C11.5551 14.5546 13.5462 16.5484 15.9996 16.5484C18.4529 16.5484 20.444 14.5546 20.444 12.1087C20.444 9.6629 18.4529 7.6691 15.9996 7.6691Z" fill="#0AA16E" />
                  </svg>
                  <div class="info-container">
                    <div class="nombre-perfil" [title]="p.nombre">{{ p.nombre }}</div>
                    @if (p.cuenta) {
                      <div><span class="matricula">Cuenta </span><span class="valor-matricula">@if (p.dominio) {{{ p.dominio }}\\}{{ p.cuenta }}</span></div>
                    }
                    @if (p.matricula) { <div><span class="matricula">Matrícula </span><span class="valor-matricula">{{ p.matricula }}</span></div> }
                    @if (p.rol) { <div class="valor-matricula">{{ p.rol }}</div> }
                  </div>
                  <button class="btn-close-custom" type="button" aria-label="Cerrar" (click)="abierto.set(false)">
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                      <path d="M14.9998 5.0018C14.8436 4.84558 14.6317 4.75781 14.4107 4.75781C14.1897 4.75781 13.9778 4.84558 13.8215 5.0018L9.99985 8.82347L6.17818 5.0018C6.02191 4.84558 5.80998 4.75781 5.58901 4.75781C5.36804 4.75781 5.15612 4.84558 4.99985 5.0018C4.84362 5.15807 4.75586 5.37 4.75586 5.59097C4.75586 5.81194 4.84362 6.02386 4.99985 6.18013L8.82152 10.0018L4.99985 13.8235C4.84362 13.9797 4.75586 14.1917 4.75586 14.4126C4.75586 14.6336 4.84362 14.8455 4.99985 15.0018C5.15612 15.158 5.36804 15.2458 5.58901 15.2458C5.80998 15.2458 6.02191 15.158 6.17818 15.0018L9.99985 11.1801L13.8215 15.0018C13.9778 15.158 14.1897 15.2458 14.4107 15.2458C14.6317 15.2458 14.8436 15.158 14.9998 15.0018C15.1561 14.8455 15.2438 14.6336 15.2438 14.4126C15.2438 14.1917 15.1561 13.9797 14.9998 13.8235L11.1782 10.0018L14.9998 6.18013C15.1561 6.02386 15.2438 5.81194 15.2438 5.59097C15.2438 5.37 15.1561 5.15807 14.9998 5.0018Z" fill="white" />
                    </svg>
                  </button>
                </div>
                <button class="btn-logout" type="button" role="menuitem" (click)="salir()">
                  <img src="img/fi-rr-sign-out.svg" alt="">
                  Cerrar sesión
                </button>
              </div>
            }
          </div>
        }
      </div>
    </nav>
  `,
})
export class ImssBarraComponent {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly spinner = inject(SpinnerService);
  private readonly el = inject(ElementRef<HTMLElement>);
  protected readonly abierto = signal(false);

  @HostListener('document:click', ['$event'])
  protected fuera(e: MouseEvent): void {
    if (this.abierto() && !this.el.nativeElement.contains(e.target as Node)) this.abierto.set(false);
  }

  @HostListener('document:keydown.escape')
  protected esc(): void { this.abierto.set(false); }

  protected async salir(): Promise<void> {
    this.abierto.set(false);
    await this.spinner.durante(async () => {
      await this.auth.logout();
      await this.router.navigate(['/login']);
    });
  }
}
