// Tipos del dominio jurídico (portados del prototipo v5.35).
export interface Vigencia { inicio: string | null; fin: string | null; }

export type TipoVariable = 'texto' | 'texto_largo' | 'fecha' | 'numero' | 'check' | 'catalogo' | 'documento';

export interface Regla { kind: string; ref?: string | number; message?: string; vigencia?: Vigencia; }

export interface ConfigFecha {
  enabled?: boolean; future?: boolean; days?: number; include?: boolean; business?: boolean;
  min?: string; max?: string; calendar?: string; alertDays: number; block?: boolean; target?: string;
}

export interface Variable {
  id: string; name: string; type: TipoVariable; required?: boolean; rules?: Regla[];
  options?: string[]; items?: string[]; values?: string[]; multiple?: boolean; vigencia?: Vigencia; dateConfig?: ConfigFecha;
  catalogId?: string; catalogKey?: string; catalogLabel?: string;
  extractEnabled?: boolean; extractSource?: string;
}

export interface DocumentoEtapa { id: string; name: string; required?: boolean; format?: string; vigencia?: Vigencia; }

/** Bifurcación simple de una etapa (pregunta sobre una variable). */
export interface Rama {
  id?: string; question: string; varId: string; op: string; value?: string;
  yes: string; noId: string; returnId: string; vigencia?: Vigencia;
}

/** Ruta interna (a otra etapa) o conexión externa (a otro modelo). */
export interface Ruta {
  id: string; question?: string; evalType?: 'pregunta' | 'variable'; varId?: string; op?: string; value?: string;
  targetId?: string; targetModelId?: string; noId?: string; returnId?: string;
  returnModelId?: string; returnStageId?: string; outcome?: string; vigencia?: Vigencia;
}

export interface Etapa {
  id: string; name: string; owner?: string; vars: Variable[]; docs: DocumentoEtapa[];
  consults: string[]; links: string[]; branches: Rama[]; internalRoutes: Ruta[]; crossRoutes: Ruta[];
  vigencia?: Vigencia; vigenciasServicios?: Record<string, Vigencia>;
  permissions?: { allowEdit?: boolean; allowDelete?: boolean; allowReopen?: boolean };
}

export interface ConfigModelo { stages: Etapa[]; audit: unknown[]; }

export interface Modelo {
  id: string; name: string; materia: string; participacion: string; published: ConfigModelo;
  version: number; vigencia?: Vigencia; publicadoEn?: string;
  historialPublicaciones?: { version: number; fecha: string; modelo: ConfigModelo; vigencia?: Vigencia }[];
  vigenciaAuditoria?: unknown[];
}

export interface ArchivoRef { name: string; size: number; type: string; }
export interface EntradaHistorial { at: string; iso: string; stageId: string; stageName: string; message: string; }
export interface EventoFlujo { id: string; iso: string; type: string; stageId?: string; detail: string; legacy?: boolean; }
export interface FechasEtapa { captured?: string; deadline?: string | null; }

export interface Caso {
  id: string; folio: string; materia: string; participacion: string; responsable: string; ooad: string;
  model: ConfigModelo; modelVersion: number; modelId: string; globalCaseNumber: string; index: number;
  values: Record<string, Record<string, string | boolean>>;
  documents: Record<string, Record<string, ArchivoRef[]>>;
  completed: string[]; alternate: { name: string; returnId: string; note: string } | null;
  history: EntradaHistorial[]; stageDates: Record<string, FechasEtapa>;
  flowEvents?: EventoFlujo[]; stageAudit?: { at: string; stageId: string; kind: string; detail: string; actor: string }[];
  aiNotes?: Record<string, { id: string; at: string; question: string; answer: null; status: string }[]>;
  decisionAnswers?: Record<string, Record<string, 'si' | 'no'>>;
  routeReturn?: { targetId?: string; returnId: string; question: string } | null;
  deadlineOverrides?: Record<string, { reason: string; user: string; at: string }>;
  impactReviews?: { at: string; stageId: string; status: string; reason: string }[];
  deletedValues?: { stageId: string; varId: string; value: unknown; reason: string; user: string; at: string }[];
  stageConfigVersions?: Record<string, number>;
  migrationHistory?: { at: string; from: number; to: number; status?: string }[];
  extractionAudit?: { at: string; stageId: string; varId: string; source: string; evidence: string; value: unknown; actor: string; status: string }[];
  collaborators?: string[];
  parentCaseId?: string; parentStageId?: string; parentStageName?: string; linkType?: string;
  crossRouteId?: string; crossResolved?: boolean; crossOutcome?: string; crossResolvedAt?: string;
}

export interface EventoAgenda {
  id: string; caseId: string; title: string; type: string; owner: string; date: string; endDate: string;
  time: string; endTime: string; court: string; location: string; mode: string; priority: string;
  reminder: number; description: string; status: string; evidence: string; collaborators: string[];
  completedDate?: string; deleted?: boolean; deletedAt?: string; deletedBy?: string; deleteReason?: string;
}

export interface Usuario { id: string; name: string; ooad: string; roles: string[]; matters: string[]; active: boolean; }
export interface Concesion {
  id: string; user: string; permission: string; reason: string; start: string; end: string; matter: string;
  caseId: string; by: string; revoked?: boolean; revokedBy?: string; revokedAt?: string; deny?: boolean;
}
export interface Seguridad {
  roles: Record<string, string[]>; users: Usuario[]; grants: Concesion[];
  audit: { id: string; action: string; data: unknown; user?: string; at: string }[];
}

export interface Catalogo {
  id: string; name: string; fields: string[]; keyField: string; labelField: string;
  rows: Record<string, string | boolean>[];
}
export interface Calendario { id: string; name: string; days: string[]; }

export interface DB {
  published: ConfigModelo; draft: ConfigModelo | null; models: Modelo[]; catalogs: Catalogo[];
  cases: Caso[]; agenda: EventoAgenda[]; security: Seguridad; deadlineCalendars: Calendario[];
  auditRegistry: Record<string, RegistroAuditoria>; deletedModels?: unknown[];
}

export interface RegistroAuditoria {
  usuarioInsercion: string; fechaInsercion: string; fechaCambio: string | null; fechaBaja: string | null;
  version: number; value: string; usuarioCambio?: string; usuarioBaja?: string | null;
  history: { at: string; user: string; action: string; before?: string; after?: string }[];
}
