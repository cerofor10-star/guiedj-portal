import { Catalogo, DocumentoEtapa, Variable } from '../core/juridico/tipos';
import { dateError } from '../core/juridico/util';

/** Reglas de validación de campos, compartidas por todas las pantallas. */
export const LIMITES = { texto: 250, textoLargo: 4000, folio: 40, nombre: 120, archivoMB: 20, numeroMax: 1e12 };

export const esVacio = (x: unknown): boolean => x === undefined || x === null || x === '';

/** Número de caso global: letras, dígitos y . - / _ (sin espacios al inicio o fin). */
export function errorFolio(v: string): string {
  v = v.trim();
  if (!v) return 'Captura el número de caso global.';
  if (v.length > LIMITES.folio) return 'Máximo ' + LIMITES.folio + ' caracteres.';
  if (!/^[A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ][A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ./_-]*$/.test(v)) return 'Solo letras, números y los símbolos . - / _ (ej. LAB-2026-001).';
  return '';
}

export function errorTexto(v: string, nombre: string, obligatorio = true, max: number = LIMITES.nombre): string {
  v = v.trim();
  if (!v) return obligatorio ? nombre + ' es obligatorio.' : '';
  if (v.length > max) return nombre + ': máximo ' + max + ' caracteres.';
  if (/[<>]/.test(v)) return nombre + ' no admite los caracteres < ni >.';
  return '';
}

export function errorFechaCampo(v: string, nombre: string, obligatorio: boolean, permitirFutura = true): string {
  if (!v) return obligatorio ? nombre + ' es obligatoria.' : '';
  return dateError({ name: nombre, dateConfig: { future: permitirFutura, alertDays: 0 } }, v);
}

/** Valida el valor de una variable del expediente. `requerido` exige que no esté vacía. */
export function errorVariable(v: Variable, valor: string | boolean | undefined, requerido: boolean, cat?: Catalogo): string {
  const vacio = esVacio(valor);
  if (vacio) return requerido && v.required && v.type !== 'check' ? 'Campo obligatorio.' : '';
  const s = String(valor);
  switch (v.type) {
    case 'texto': if (s.length > LIMITES.texto) return 'Máximo ' + LIMITES.texto + ' caracteres.'; break;
    case 'texto_largo': if (s.length > LIMITES.textoLargo) return 'Máximo ' + LIMITES.textoLargo + ' caracteres.'; break;
    case 'numero': {
      if (!Number.isFinite(Number(s))) return 'Captura un número válido.';
      if (Math.abs(Number(s)) > LIMITES.numeroMax) return 'El número es demasiado grande.';
      break;
    }
    case 'fecha': { const e = dateError(v, s); if (e) return e; break; }
    case 'catalogo': {
      const key = v.catalogKey || cat?.keyField;
      if (cat && !cat.rows.some(r => String(r[key!]) === s)) return 'Selecciona una opción del catálogo.';
      break;
    }
  }
  if (/[<>]/.test(s) && (v.type === 'texto' || v.type === 'texto_largo')) return 'No se admiten los caracteres < ni >.';
  for (const r of v.rules || []) {
    if (r.kind === 'fecha_max_hoy' && v.type === 'fecha' && s > new Date().toISOString().slice(0, 10)) return r.message || 'Fecha posterior a hoy';
    if (r.kind === 'numero_min' && Number(s) < Number(r.ref)) return r.message || 'Número inferior al mínimo (' + r.ref + ')';
    if (r.kind === 'numero_max' && Number(s) > Number(r.ref)) return r.message || 'Número superior al máximo (' + r.ref + ')';
  }
  return '';
}

/** Extensiones permitidas según el texto de formato del modelo (ej. «PDF, DOCX»). Vacío = cualquiera. */
export function extensionesPermitidas(formato?: string): string[] {
  const f = (formato || '').toLowerCase();
  if (!f || f.includes('formato definido')) return [];
  return f.split(/[,/; y]+/).map(x => x.replace(/^\./, '').trim()).filter(x => /^[a-z0-9]{2,5}$/.test(x));
}

export function errorArchivo(f: { name: string; size: number }, d?: Pick<DocumentoEtapa, 'format'>): string {
  if (!f.size) return f.name + ': el archivo está vacío.';
  if (f.size > LIMITES.archivoMB * 1024 * 1024) return f.name + ': excede ' + LIMITES.archivoMB + ' MB.';
  const ext = f.name.includes('.') ? f.name.split('.').pop()!.toLowerCase() : '', ok = extensionesPermitidas(d?.format);
  if (ok.length && !ok.includes(ext)) return f.name + ': formato no permitido (' + ok.join(', ').toUpperCase() + ').';
  return '';
}
