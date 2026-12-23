/** Descarga un texto como archivo desde el navegador. */
export function descargarTexto(contenido: string, nombre: string, tipo: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
