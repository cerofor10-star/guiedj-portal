# Propuesta de microservicios · Ecosistema Digital Jurídico IMSS

Base: prototipo `ecosistema_digital_juridico_imss_v5_35_seguridad.html` (todo en un solo HTML con datos locales).
Frontend: Angular 22 (este proyecto), estilos de header/footer tomados de PXP y DOCE.
Convención de nombres: igual que `mspxp-login` / `mspxp-consulta` → `msjur-*`.

## 1. Diagrama lógico

```
 Angular 22 (SPA)  ──►  Gateway / BFF (nginx + msjur-bff)
                              │
   ┌──────────┬───────────┬───┴────────┬─────────────┬──────────────┐
 identidad  expedientes  modelos-    documentos    agenda       normateca
 (login,    (casos,      procesales  (archivos,    (citas,      (normas,
 roles,     partes,      (Mapa       versiones,    vencimientos catálogos)
 delegación)historial)   Procesal    precarga)     calendarios)
                         Vivo)
                              │            │
                         flujo-etapas   ia-juridica ── proveedor LLM
                         (motor de      (lectura doc., asistente)
                         transiciones)
   Transversales: auditoria · notificaciones · catalogos · reportes
   Infra: PostgreSQL por servicio · Object storage · Broker (RabbitMQ/Kafka) · Redis
```

## 2. Servicios (mapeados a las pantallas del prototipo)

| # | Servicio | Responsabilidad | Pantalla / función del prototipo | Datos propios |
|---|---|---|---|---|
| 1 | **msjur-identidad** | Login institucional (AD/OIDC), JWT, perfiles, catálogo de usuarios jurídicos, **delegación de reversión procesal**, **autorizaciones** | Acceso, Catálogo de usuarios, Alta de usuario, Delegación, Autorizaciones | usuarios, roles, delegaciones, autorizaciones |
| 2 | **msjur-expedientes** | Alta y consulta de casos, folio / número global, partes (IMSS demandado), historial del expediente, "Mis casos asignados" | Nuevo caso, Consulta integral, Mis casos, Historial | casos, partes, asignaciones |
| 3 | **msjur-modelos-procesales** | Catálogo de modelos (laboral, administrativo, genérico…), etapas, variables, documentos requeridos, decisiones, conexiones, **import/export de configuración**, bitácora de configuración | Mapa Procesal Vivo, Constructor de variables, Diagrama del modelo | modelos, etapas, variables, reglas |
| 4 | **msjur-flujo-etapas** | Motor que ejecuta un caso sobre un modelo: transiciones, vencimientos de etapa, procedimientos vinculados, reapertura de etapa concluida con permisos | Etapas del procedimiento, Línea de tiempo, Acciones sobre etapa concluida | instancias de etapa, transiciones |
| 5 | **msjur-documentos** | Carga, versionado, hash, visor, precarga documental asistida | Documentos, Lectura documental y precarga | metadatos (BD) + archivos (object storage) |
| 6 | **msjur-ia-juridica** | Asistente por etapa, extracción de variables desde documentos, prompts versionados; aísla al proveedor LLM | Asistente de IA jurídica, Precarga asistida | prompts, trazas de consultas |
| 7 | **msjur-agenda** | Citas, actividades, tablero de vencimientos, calendarios OOAD | Agenda Jurídica OOAD, Tablero de vencimientos | eventos, calendarios |
| 8 | **msjur-normateca** | Consulta de normas y catálogos institucionales habilitados por etapa | Normateca, Catálogos institucionales | normas, vigencias |
| 9 | **msjur-auditoria** | Bitácora inmutable (append-only) de seguridad y acciones; consume eventos de todos los servicios | Auditoría de seguridad | eventos de auditoría |
| 10 | **msjur-notificaciones** | Correo / avisos de vencimientos, asignaciones y autorizaciones | (nuevo, soporta Agenda y Autorizaciones) | plantillas, cola |
| 11 | **msjur-bff** | Agrega respuestas para el SPA (un caso = expediente + etapa + docs + agenda) | Todas | — (sin BD) |

Opcionales a futuro: `msjur-reportes` (dashboards / exportables) y `msjur-catalogos` (OOAD, delegaciones, materias) si los catálogos crecen; mientras tanto viven en `normateca` / `modelos`.

## 3. Comunicación

- **Síncrona (REST/JSON, OpenAPI):** SPA → gateway → BFF → servicios. Autenticación con JWT emitido por `identidad`; cada servicio valida firma y rol.
- **Asíncrona (eventos):** `CasoCreado`, `EtapaAvanzada`, `DocumentoCargado`, `VencimientoProximo`, `AutorizacionResuelta`, `DelegacionOtorgada`.
  - `auditoria` escucha todos.
  - `notificaciones` escucha vencimientos, autorizaciones y asignaciones.
  - `agenda` escucha `EtapaAvanzada` para crear vencimientos.
  - `ia-juridica` escucha `DocumentoCargado` para precarga.
- Regla: cada servicio es dueño de su BD; nadie lee tablas ajenas.

## 4. Seguridad (versión "v5.35 seguridad")

- Gateway único con TLS, rate limiting y CORS cerrado.
- RBAC en `identidad`; **autorización por caso** (asignación) validada en `expedientes` y reutilizada por `documentos` y `flujo-etapas`.
- Acciones sensibles (reabrir etapa, delegar, editar modelo) exigen autorización registrada → evento a `auditoria`.
- Documentos cifrados en reposo; URL firmadas de corta vida; el LLM solo recibe lo mínimo y sin datos personales innecesarios.
- Secretos en el gestor del clúster; no en el repositorio.

## 5. Despliegue

Mismo patrón que PXP: imagen por servicio, Dockerfile + nginx para el SPA, Kubernetes (ConfigMap/Secret), `proxy.conf.json` para desarrollo local. Un solo repositorio (monorepo) al inicio: `apps/portal` (Angular) y `services/msjur-*`.

## 6. Fases sugeridas

1. **MVP:** identidad, expedientes, modelos-procesales, flujo-etapas, bff (modelo laboral y administrativo del prototipo).
2. documentos + auditoria.
3. agenda + notificaciones.
4. normateca + ia-juridica.
5. reportes / catálogos separados si hacen falta.

## 7. Decisiones abiertas (por confirmar)

- Lenguaje/stack de los servicios (¿Node/NestJS, Java/Spring, .NET? — PXP/DOCE solo muestran el front y logs de `mspxp-*`).
- Proveedor de IA permitido institucionalmente (nube vs. modelo local tipo MedGemma, como en `mspua-medgemma-core`).
- Fuente de identidad (AD IMSS, dominio y matrícula, como en DOCE).
- Si `modelos-procesales` y `flujo-etapas` deben separarse desde el inicio o iniciar como un solo servicio.
