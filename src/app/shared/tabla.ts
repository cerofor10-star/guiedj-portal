import { computed, linkedSignal, signal, type Signal } from '@angular/core';

export type Direccion = 1 | -1;

/** Valor por el que se ordena cada columna, calculado sobre el objeto completo. */
export type Columnas<T, K extends string> = Record<K, (fila: T) => string | number>;

/**
 * Orden y paginación de una tabla. Primero ordena TODAS las filas y después
 * corta la página, así el orden vale para el conjunto y no solo para lo visible.
 */
export function crearTabla<T, K extends string>(
  filas: Signal<T[]>,
  columnas: Columnas<T, K>,
  inicial: NoInfer<K>,
  porPagina = 10,
) {
  const orden = signal<[K, Direccion]>([inicial, 1]);

  const ordenadas = computed(() => {
    const [col, dir] = orden();
    const valor = columnas[col];
    return [...filas()].sort((a, b) => String(valor(a)).localeCompare(String(valor(b)), 'es', { numeric: true }) * dir);
  });

  const paginas = computed(() => Math.max(1, Math.ceil(ordenadas().length / porPagina)));
  // Vuelve a la primera página cuando cambian las filas (búsqueda) o el orden.
  const pag = linkedSignal({ source: ordenadas, computation: () => 0 });
  const visibles = computed(() => ordenadas().slice(pag() * porPagina, (pag() + 1) * porPagina));

  return {
    orden: orden.asReadonly(),
    pag,
    paginas,
    visibles,
    total: computed(() => ordenadas().length),
    ordenar(col: K): void {
      orden.update(([c, d]) => [col, c === col && d === 1 ? -1 : 1]);
    },
  };
}
