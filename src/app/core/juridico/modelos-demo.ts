import { ConfigModelo, DocumentoEtapa, Etapa, Modelo, TipoVariable, Variable } from './tipos';
import { vigToday } from './util';

/** Tres modelos jurídicos publicados de demostración: Laboral, Amparo Directo y Recurso de Reclamación. */
export function buildLegalModels(): Modelo[] {
 const now=vigToday(),vig=()=>({inicio:now,fin:null});
 const v=(id: string,name: string,type: TipoVariable='texto',required=false,options: string[]=[]): Variable=>({id,name,type,required,rules:[],options,items:options,values:options,vigencia:vig()});
 const d=(id: string,name: string,required=false): DocumentoEtapa=>v(id,name,'documento',required);
 const st=(id: string,name: string,vars: Variable[]=[],docs: DocumentoEtapa[]=[]): Etapa=>({id,name,owner:'Operativo jurídico',vars,docs,consults:[],links:[],branches:[],internalRoutes:[],crossRoutes:[],vigencia:vig()});
 const lab: ConfigModelo={stages:[
 st('lab-01','Recepción y registro de demanda',[v('l01','Número de expediente judicial','texto',true),v('l02','Fecha de emplazamiento','fecha',true),v('l03','Autoridad jurisdiccional','texto',true),v('l04','Parte actora','texto',true),v('l05','Prestaciones reclamadas','texto_largo',true)],[d('ld01','Demanda y anexos',true),d('ld02','Constancia de emplazamiento',true)]),
 st('lab-02','Análisis jurídico y estrategia de defensa',[v('l06','Área responsable','texto',true),v('l07','Excepciones y defensas','texto_largo'),v('l08','Fecha límite de contestación','fecha')],[d('ld03','Informe y antecedentes laborales')]),
 st('lab-03','Contestación de demanda',[v('l09','Fecha de presentación de contestación','fecha',true),v('l10','Reconocimiento o negativa de hechos','texto_largo',true),v('l11','Reconvención, en su caso','texto_largo')],[d('ld04','Escrito de contestación',true),d('ld05','Acuse de presentación',true)]),
 st('lab-04','Audiencia preliminar y depuración',[v('l12','Fecha de audiencia preliminar','fecha'),v('l13','Acuerdos procesales','texto_largo'),v('l14','Conciliación o convenio','check')],[d('ld06','Acta de audiencia preliminar')]),
 st('lab-05','Admisión, preparación y desahogo de pruebas',[v('l15','Fecha de audiencia de juicio','fecha'),v('l16','Pruebas admitidas','texto_largo'),v('l17','Incidentes procesales','texto_largo')],[d('ld07','Acuerdos de admisión'),d('ld08','Actas y pruebas documentales')]),
 st('lab-06','Alegatos y sentencia',[v('l18','Fecha de sentencia','fecha'),v('l19','Sentido de sentencia','texto_largo',true),v('l20','Fecha de notificación','fecha')],[d('ld09','Sentencia',true),d('ld10','Constancia de notificación')]),
 st('lab-07','Evaluación de impugnación y amparo directo',[v('l21','Determinación de impugnar','check'),v('l22','Motivación jurídica','texto_largo'),v('l23','Fecha límite para impugnar','fecha')],[d('ld11','Dictamen de procedencia')]),
 st('lab-08','Cumplimiento o ejecución de resolución',[v('l24','Fecha de requerimiento','fecha'),v('l25','Actuaciones de cumplimiento','texto_largo'),v('l26','Estado de ejecución','texto_largo')],[d('ld12','Evidencias de cumplimiento')]),
 st('lab-09','Cierre y archivo',[v('l27','Fecha de cierre','fecha'),v('l28','Resultado final','texto_largo',true)],[d('ld13','Acuerdo o constancia de conclusión')])
 ],audit:[]};
 const amp: ConfigModelo={stages:[
 st('amp-01','Análisis de procedencia del amparo directo',[v('a01','Resolución definitiva impugnada','texto_largo',true),v('a02','Fecha de notificación','fecha',true),v('a03','Autoridad responsable','texto',true),v('a04','Conceptos de violación','texto_largo')],[d('ad01','Sentencia o laudo reclamado',true)]),
 st('amp-02','Presentación de demanda ante autoridad responsable',[v('a05','Fecha de presentación','fecha',true),v('a06','Quejoso y tercero interesado','texto_largo',true),v('a07','Solicitud de suspensión','check')],[d('ad02','Demanda de amparo directo',true),d('ad03','Acuse de presentación',true)]),
 st('amp-03','Trámite de autoridad responsable y remisión',[v('a08','Fecha de emplazamiento a terceros','fecha'),v('a09','Fecha de remisión','fecha'),v('a10','Informe justificado','texto_largo')],[d('ad04','Constancias de remisión'),d('ad05','Informe justificado')]),
 st('amp-04','Radicación, admisión o prevención en Tribunal Colegiado',[v('a11','Número de amparo','texto',true),v('a12','Fecha de acuerdo','fecha'),v('a13','Determinación inicial','texto_largo')],[d('ad06','Acuerdo de trámite')]),
 st('amp-05','Sustanciación y alegatos',[v('a14','Fecha de alegatos','fecha'),v('a15','Amparo adhesivo, si aplica','check'),v('a16','Incidentes o acuerdos relevantes','texto_largo')],[d('ad07','Escrito de alegatos'),d('ad08','Amparo adhesivo')]),
 st('amp-06','Proyecto y sentencia del Tribunal Colegiado',[v('a17','Fecha de sentencia','fecha'),v('a18','Sentido de resolución','texto_largo',true),v('a19','Efectos de la concesión','texto_largo')],[d('ad09','Sentencia de amparo',true)]),
 st('amp-07','Notificación y evaluación de medios procedentes',[v('a20','Fecha de notificación','fecha'),v('a21','Medio de impugnación procedente','texto_largo'),v('a22','Fecha límite','fecha')],[d('ad10','Constancia de notificación')]),
 st('amp-08','Cumplimiento y seguimiento',[v('a23','Autoridad obligada','texto'),v('a24','Fecha de cumplimiento','fecha'),v('a25','Actuaciones de cumplimiento','texto_largo')],[d('ad11','Constancias de cumplimiento')]),
 st('amp-09','Conclusión y archivo',[v('a26','Fecha de archivo','fecha'),v('a27','Resultado final','texto_largo',true)],[d('ad12','Acuerdo de archivo')])
 ],audit:[]};
 const rec: ConfigModelo={stages:[
 st('rec-01','Identificación del acuerdo recurrible',[v('r01','Acuerdo o resolución de trámite','texto_largo',true),v('r02','Órgano que lo emitió','texto',true),v('r03','Fecha de notificación','fecha',true),v('r04','Fundamento de procedencia','texto_largo',true)],[d('rd01','Acuerdo recurrido',true)]),
 st('rec-02','Análisis de procedencia y plazo',[v('r05','Fecha límite de interposición','fecha'),v('r06','Legitimación','texto_largo'),v('r07','Agravios','texto_largo',true)],[d('rd02','Constancia de notificación')]),
 st('rec-03','Interposición del recurso',[v('r08','Fecha de presentación','fecha',true),v('r09','Autoridad receptora','texto',true)],[d('rd03','Escrito de reclamación',true),d('rd04','Acuse de presentación',true)]),
 st('rec-04','Admisión y trámite',[v('r10','Fecha de acuerdo de admisión','fecha'),v('r11','Determinación de admisibilidad','texto_largo'),v('r12','Observaciones del trámite','texto_largo')],[d('rd05','Acuerdo de admisión o desechamiento')]),
 st('rec-05','Estudio y resolución del recurso',[v('r13','Fecha de resolución','fecha'),v('r14','Sentido de la resolución','texto_largo',true),v('r15','Efectos de la resolución','texto_largo')],[d('rd06','Resolución del recurso',true)]),
 st('rec-06','Notificación y ejecución de efectos',[v('r16','Fecha de notificación','fecha'),v('r17','Medidas de cumplimiento','texto_largo')],[d('rd07','Constancia de notificación')]),
 st('rec-07','Conclusión y retorno al procedimiento de origen',[v('r18','Fecha de conclusión','fecha'),v('r19','Observaciones finales','texto_largo',true)],[d('rd08','Constancia de conclusión')])
 ],audit:[]};
 const route=(from: Etapa,to: Etapa,id: string)=>from.internalRoutes.push({id,targetId:to.id,vigencia:vig()});
 // Bifurcaciones internas opcionales; el avance secuencial se conserva.
 route(lab.stages[3],lab.stages[8],'lab-convenio-cierre');
 route(lab.stages[6],lab.stages[7],'lab-sin-impugnacion');
 route(lab.stages[7],lab.stages[8],'lab-ejecucion-cierre');
 route(amp.stages[3],amp.stages[2],'amp-prevencion-retorno');
 route(amp.stages[6],amp.stages[7],'amp-notificacion-cumplimiento');
 route(rec.stages[3],rec.stages[6],'rec-inadmisibilidad-cierre');
 route(rec.stages[5],rec.stages[6],'rec-notificacion-cierre');
 // Reclamación configurada conforme a la Ley de Amparo como ejemplo de prueba;
 // la procedencia de cada invocación requiere validación jurídica.
 lab.stages[6].crossRoutes.push({id:'link-lab-amp',targetModelId:'modelo-amparo-directo',returnModelId:'modelo-laboral',returnStageId:'lab-08',outcome:'Procedimiento concluido',vigencia:vig()});
 amp.stages[3].crossRoutes.push({id:'link-amp-rec',targetModelId:'modelo-reclamacion-amparo',returnModelId:'modelo-amparo-directo',returnStageId:'amp-05',outcome:'Procedimiento concluido',vigencia:vig()});
 amp.stages[6].crossRoutes.push({id:'link-amp-rec-notificacion',targetModelId:'modelo-reclamacion-amparo',returnModelId:'modelo-amparo-directo',returnStageId:'amp-08',outcome:'Procedimiento concluido',vigencia:vig()});
 const make=(id: string,name: string,materia: string,participacion: string,model: ConfigModelo): Modelo=>({id,name,materia,participacion,published:structuredClone(model),version:1,vigencia:vig(),publicadoEn:new Date().toISOString(),historialPublicaciones:[{version:1,fecha:new Date().toISOString(),modelo:structuredClone(model),vigencia:vig()}]});
 return [make('modelo-laboral','Juicio Laboral — IMSS demandado','Laboral','IMSS demandado',lab),make('modelo-amparo-directo','Amparo Directo','Amparo','Quejoso o tercero interesado',amp),make('modelo-reclamacion-amparo','Recurso de Reclamación — Ley de Amparo','Amparo','Recurrente o recurrido',rec)];
}
