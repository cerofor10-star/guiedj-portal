import { Injectable, signal } from '@angular/core';

/** Overlay de carga con el GIF del IMSS (como SpinnerService de guipam-portal). */
@Injectable({ providedIn: 'root' })
export class SpinnerService {
  private activos = 0;
  private readonly _visible = signal(false);
  readonly visible = this._visible.asReadonly();

  show(): void {
    this.activos += 1;
    this._visible.set(true);
  }

  /** Solo se oculta cuando se llamó hide() tantas veces como show(). */
  hide(): void {
    if (this.activos === 0) return;
    this.activos -= 1;
    if (this.activos === 0) this._visible.set(false);
  }

  /** Mantiene el spinner visible un mínimo de tiempo mientras no haya backend. */
  async durante<T>(tarea: () => Promise<T>, minimoMs = 900): Promise<T> {
    this.show();
    try {
      const [resultado] = await Promise.all([tarea(), new Promise(r => setTimeout(r, minimoMs))]);
      return resultado;
    } finally {
      this.hide();
    }
  }
}
