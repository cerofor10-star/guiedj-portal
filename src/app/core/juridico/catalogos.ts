import { Catalogo } from './tipos';

/** Catálogos institucionales de ejemplo (sin conexión a base de datos). */
export const CATALOG_DEFINITIONS: Catalogo[] = [
  { id: 'autoridades', name: 'Autoridades y órganos jurisdiccionales', fields: ['clave', 'descripcion', 'tipo', 'activo'], keyField: 'clave', labelField: 'descripcion', rows: [
    { clave: 'AUT001', descripcion: 'Tribunal Colegiado de Circuito', tipo: 'Tribunal', activo: true },
    { clave: 'AUT002', descripcion: 'Juzgado de Distrito', tipo: 'Juzgado', activo: true },
    { clave: 'AUT003', descripcion: 'Tribunal Laboral', tipo: 'Tribunal', activo: true },
    { clave: 'AUT004', descripcion: 'Autoridad administrativa', tipo: 'Administrativa', activo: true }] },
  { id: 'areas', name: 'Áreas responsables', fields: ['clave', 'descripcion', 'activo'], keyField: 'clave', labelField: 'descripcion', rows: [
    { clave: 'AR001', descripcion: 'Área Jurídica', activo: true }, { clave: 'AR002', descripcion: 'Área Contenciosa', activo: true }, { clave: 'AR003', descripcion: 'Área Laboral', activo: true }] },
  { id: 'sentidos', name: 'Sentidos de resolución', fields: ['clave', 'descripcion', 'activo'], keyField: 'clave', labelField: 'descripcion', rows: [
    { clave: 'S01', descripcion: 'Favorable', activo: true }, { clave: 'S02', descripcion: 'Desfavorable', activo: true },
    { clave: 'S03', descripcion: 'Parcialmente favorable', activo: true }, { clave: 'S04', descripcion: 'Sobreseimiento', activo: true }] },
  { id: 'estados', name: 'Estados procesales', fields: ['clave', 'descripcion', 'activo'], keyField: 'clave', labelField: 'descripcion', rows: [
    { clave: 'EP01', descripcion: 'En trámite', activo: true }, { clave: 'EP02', descripcion: 'Suspendido', activo: true }, { clave: 'EP03', descripcion: 'Concluido', activo: true }] },
  { id: 'pruebas', name: 'Tipos de prueba', fields: ['clave', 'descripcion', 'activo'], keyField: 'clave', labelField: 'descripcion', rows: [
    { clave: 'PR01', descripcion: 'Documental', activo: true }, { clave: 'PR02', descripcion: 'Pericial', activo: true },
    { clave: 'PR03', descripcion: 'Testimonial', activo: true }, { clave: 'PR04', descripcion: 'Inspección', activo: true }] },
  { id: 'materias', name: 'Materias jurídicas', fields: ['clave', 'descripcion', 'activo'], keyField: 'clave', labelField: 'descripcion', rows: [
    { clave: 'M01', descripcion: 'Laboral', activo: true }, { clave: 'M02', descripcion: 'Civil', activo: true },
    { clave: 'M03', descripcion: 'Fiscal', activo: true }, { clave: 'M04', descripcion: 'Administrativa', activo: true }] },
  { id: 'medios', name: 'Medios de impugnación', fields: ['clave', 'descripcion', 'activo'], keyField: 'clave', labelField: 'descripcion', rows: [
    { clave: 'MI01', descripcion: 'Amparo directo', activo: true }, { clave: 'MI02', descripcion: 'Recurso de reclamación', activo: true }, { clave: 'MI03', descripcion: 'Revisión', activo: true }] },
  { id: 'resoluciones', name: 'Tipos de determinación inicial', fields: ['clave', 'descripcion', 'activo'], keyField: 'clave', labelField: 'descripcion', rows: [
    { clave: 'D01', descripcion: 'Admisión', activo: true }, { clave: 'D02', descripcion: 'Prevención', activo: true }, { clave: 'D03', descripcion: 'Desechamiento', activo: true }] },
];
