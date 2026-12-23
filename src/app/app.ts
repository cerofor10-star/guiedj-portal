import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { SeguridadService } from './core/juridico/seguridad';
import { GobBarraComponent, PieComponent } from './shared/institucional';
import { ImssBarraComponent } from './shared/imss-barra.component';
import { SpinnerService } from './core/spinner.service';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, GobBarraComponent, ImssBarraComponent, PieComponent],
  template: `
    <app-gob-barra />
    <app-imss-barra />
    @if (seg.isLoggedIn()) {
      <nav class="tabs" aria-label="Secciones">
        <a routerLink="/casos" routerLinkActive="on">Expedientes</a>
        <a routerLink="/agenda" routerLinkActive="on">Agenda Jurídica</a>
        <a routerLink="/vencimientos" routerLinkActive="on">Vencimientos y auditoría</a>
        @if (seg.secCan('administrar') || seg.secCan('delegar')) { <a routerLink="/seguridad" routerLinkActive="on">Seguridad</a> }
        @if (seg.rol() === 'admin') { <a routerLink="/admin" routerLinkActive="on">Administrar modelo</a> }
      </nav>
    }
    <main class="contenedor"><router-outlet /></main>
    <app-pie />
    @if (spinner.visible()) {
      <div class="app-loading-overlay" role="status">
        <img src="img/spinner-imss.gif" alt="" class="app-loading-gif">
        <p class="loading-text">Cargando...</p>
      </div>
    }
  `,
  styles: `:host { display: flex; flex-direction: column; min-height: 100vh; } main { flex: 1; width: 100%; }`,
})
export class App {
  protected readonly spinner = inject(SpinnerService);
  protected readonly seg = inject(SeguridadService);
}
