import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Barra institucional gob.mx (como en el portal IMSS). */
@Component({
  selector: 'app-gob-barra',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="gob-navbar" aria-label="Gobierno de México">
      <div class="gob-in">
        <a class="gob-logo" href="https://www.gob.mx/" target="_blank" rel="noopener">
          <img src="img/gobmx-logo-blanco.svg" alt="Gobierno de México">
        </a>
        <ul class="gob-links">
          <li class="hm"><a href="https://www.gob.mx/tramites" target="_blank" rel="noopener">Trámites</a></li>
          <li class="hm"><a href="https://www.gob.mx/gobierno" target="_blank" rel="noopener">Gobierno</a></li>
          <li><a href="https://www.gob.mx/busqueda" target="_blank" rel="noopener" aria-label="Búsqueda">⌕</a></li>
        </ul>
      </div>
    </nav>
  `,
})
export class GobBarraComponent {}

/** Pie institucional gob.mx (como en el portal IMSS). */
@Component({
  selector: 'app-pie',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <footer class="main-footer">
      <div class="footer-grid">
        <div class="logo-footer"><img src="img/gobmx-logo-blanco.svg" alt="Gobierno de México"></div>
        <div>
          <h5>Enlaces</h5>
          <ul>
            <li><a href="https://data.buengobierno.gob.mx/databuengobierno" target="_blank" rel="noopener">Datos abiertos de la SABG</a></li>
            <li><a href="https://consultapublicamx.plataformadetransparencia.org.mx/vut-web/faces/view/consultaPublica.xhtml#inicio" target="_blank" rel="noopener">Plataforma Nacional de Transparencia</a></li>
            <li><a href="https://transparencia.gob.mx" target="_blank" rel="noopener">Transparencia para el pueblo</a></li>
            <li><a href="https://alertadores.buengobierno.gob.mx/" target="_blank" rel="noopener">Alerta</a></li>
          </ul>
        </div>
        <div>
          <h5>¿Qué es gob.mx?</h5>
          <p>Es el portal único de trámites, información y participación ciudadana.
            <a href="https://www.gob.mx/que-es-gobmx" target="_blank" rel="noopener">Leer más</a></p>
          <ul>
            <li><a href="https://datos.gob.mx" target="_blank" rel="noopener">Portal de datos abiertos</a></li>
            <li><a href="https://www.gob.mx/accesibilidad" target="_blank" rel="noopener">Declaración de accesibilidad</a></li>
            <li><a href="https://www.gob.mx/terminos" target="_blank" rel="noopener">Términos y Condiciones</a></li>
          </ul>
        </div>
        <div>
          <h5><a href="https://sidec.buengobierno.gob.mx/#!/" target="_blank" rel="noopener">Denuncia contra servidores públicos</a></h5>
        </div>
      </div>
      <div class="footer-bottom">
        © {{ anio }} Instituto Mexicano del Seguro Social · Ecosistema Digital Jurídico · Uso interno
      </div>
    </footer>
  `,
})
export class PieComponent {
  protected readonly anio = new Date().getFullYear();
}
