# Graph Report - SIPEOFI  (2026-12-09)

## Corpus Check
- 338 files · ~1,092,408 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: (none) 3, .example 2, .bat 2)

## Summary
- 3578 nodes · 10243 edges · 135 communities (128 shown, 7 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 739 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b3e07712`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- ConciliacionBancaria.jsx
- lazyPages.js
- telegramBot.test.js
- frontend/package.json
- server.js
- operaciones.js
- telegramMediaInsightsService.js
- inteligencia.js
- telegramCompetencia.test.js
- ref_node_assert
- ImpresionCheques.jsx
- ticketService.js
- useToast
- tier5_adversarial.e2e.js
- webhook-server.js
- dependencies
- githubChanges.js
- nasBackupService.js
- rhPlanillaService.js
- backend/package.json
- recordatoriosPagosService.js
- 5. Resumen de Módulos y Tablas Principales
- bankStatementParserService.js
- bancos.js
- backup-db.js
- ref_fs
- generate-icons.cjs
- bancosP0Remediation.test.js
- middleware/auth.js
- ReportPreviewModal
- ticketTelegramAgyService.js
- solarEnergyService.js
- businessGrowthAgyService.js
- autoSyncScheduler.js
- sync-dgehm-direct.js
- scripts
- telegramProductivityService.js
- escapeHtml
- stationDiscrepancyAuditService.js
- conciliacion.js
- m5Carryovers.test.js
- scripts
- telegramAuditorService.js
- cheques.js
- dependencies
- sysSaasService.js
- PLAN ESTRATÉGICO DE INTEGRACIÓN: INTELIGENCIA ARTIFICIAL, CONTABILIDAD AUTOMÁTICA Y CONTROL FINANCIERO
- vercel.json
- deploy.sh
- 1. Formato Compacto y Ergonómico (Estándar Impresión de Cheques)
- sw.js
- ai.js
- Estándares del Backend - SIPE Admin
- telegramBotService.js
- Reglas de Git, Commits y Sincronización Remota
- devDependencies
- telegramTransportService.js
- fix_inverted_legacy_movimientos.js
- controlPagosCapturas.test.js
- supportTickets.test.js
- e2eHarness.helper.js
- bancosM1C.test.js
- migrate-bancos.js
- auth.test.js
- db.js
- rrhh.test.js
- bancosM1B.test.js
- salesHourlyService.js
- tareasAttachments.test.js
- sync_portal_pedidos.sh
- mibotNotifierService.js
- Modal
- securityAndAuditFixes.test.js
- telegramDataService.js
- telegramGeminiService.js
- sync_dgehm_precios.sh
- fuelMarginCosts.js
- consultaPedidos.js
- themeUtils.js
- andelsaTelegramBot.test.js
- query
- operationalIntelligenceV2.test.js
- conversationalAiService.js
- tasks.js
- telegramSentinelService.js
- telegramPerformance.test.js
- ref_path
- SupportTickets.jsx
- bancosIntegrityService.js
- consultas.js
- Cheques.jsx
- onedrive.js
- date.js
- mibotNluAndSchedule.test.js
- TicketContext.jsx
- generateWithGeminiFallback
- energyLatamService.js
- systemHardeningAudit.test.js
- WorkspaceTabViewport.jsx
- telegram.js
- tutorials/index.js
- errorDiagnostics.js
- dgehmService.js
- deploy.js
- getDb
- config.js
- DashboardLayout.jsx
- ConsultaPedidos.jsx
- App.jsx
- CentroTutoriales.jsx
- AGENTS.md
- bancosBloquesABC.test.js
- telegramProductivityAndPagos.test.js
- handleAiQuery
- WorkspaceTabsBar.jsx
- getDb
- isAdminUser
- telegramAdvancedCapabilities.test.js
- finanzas.js
- sendSafeError
- operationalAuditService.js
- read_and_send_dgehm.js
- operacionesPedidos.test.js
- ControlNAS.jsx
- cashflowForecast.js
- telegramVoice.test.js
- vite.config.js
- fetchProgramadosEstacion
- FinanzasCrecimiento.jsx
- analisisDescuadre.test.js
- scripts

## God Nodes (most connected - your core abstractions)
1. `useToast()` - 143 edges
2. `react` - 115 edges
3. `handleSmartNaturalLanguageQuery()` - 112 edges
4. `handleIncomingMessage()` - 99 edges
5. `lucide-react` - 97 edges
6. `Modal()` - 84 edges
7. `escapeHtml()` - 82 edges
8. `ReportPreviewModal()` - 68 edges
9. `api` - 67 edges
10. `moneyFmt()` - 65 edges

## Surprising Connections (you probably didn't know these)
- `🚀 Arquitectura y Entorno de Producción` --references--> `withTransaction()`  [INFERRED]
  README.md → backend/db.js
- `4. Nuevas Funciones y Endpoints en Backend (API Gateway para Agentes IA)` --references--> `getUserEffectivePermissions()`  [INFERRED]
  AGENTS.md → backend/services/telegramBotService.js
- `Vista Previa de Reportes e Impresiones (`ReportPreviewModal`)` --references--> `ReportPreviewModal()`  [INFERRED]
  AGENTS.md → frontend/src/components/ReportPreviewModal.jsx
- `🔒 Seguridad y Control de Acceso` --references--> `withTransaction()`  [INFERRED]
  README.md → backend/db.js
- `Bitácora (Audit Log)` --references--> `authenticateToken()`  [INFERRED]
  AGENTS.md → backend/middleware/auth.js

## Import Cycles
- None detected.

## Communities (135 total, 7 thin omitted)

### Community 0 - "ConciliacionBancaria.jsx"
Cohesion: 0.15
Nodes (24): ConciliacionBancaria(), detectCounterpartAccountFromText(), formatCruceTipoLabel(), formatMoney(), formatSignedMoney(), formatSvDateTime(), getAgingBadgeMeta(), getRowDirection() (+16 more)

### Community 1 - "lazyPages.js"
Cohesion: 0.06
Nodes (58): ADMIN_ROLE_NAMES, ROUTE_BY_FULL_PATH, AsistenteIA, BackupDBCheck, Bitacora, Carriers, CentroTutoriales, CheckDesigner (+50 more)

### Community 2 - "telegramBot.test.js"
Cohesion: 0.08
Nodes (4): getFeedbackInlineMarkup(), assert, { describe, it }, {
    formatVentasMessage,
    formatBancosMessage,
    formatChequeraMessage,
    formatAlertasMessage,
    formatProfileMessage,
    parseUserDate,
    parseSpanishDateText,
    parseSpanishPeriodOrDate,
    moneyFmt,
    numFmt,
    normalizeText,
    parseNaturalLanguageQuery,
    formatSpecificStationMessage,
    formatProductTotalMessage,
    formatRankingMessage,
    formatSpecificBankMessage,
    formatTiendasMessage,
    formatVentasMensualMessage,
    formatVentasRangoMessage,
    formatHorasPicoMessage,
    formatSolarEnergyMessage,
    formatIntelligentGuidanceMessage,
    getFeedbackInlineMarkup,
    pendingFeedbackUsers,
    getFeedbackStats
}

### Community 3 - "frontend/package.json"
Cohesion: 0.11
Nodes (18): axios, eslint, name, private, type, version, eslint-plugin-react, eslint-plugin-react-hooks (+10 more)

### Community 4 - "server.js"
Cohesion: 0.03
Nodes (59): aiLimiter, aiRoutes, allowedOrigins, apiLimiter, app, { authenticateToken, requireRole, isAdminUser, JWT_SECRET, isUserRevoked, resolveLiveUserAuthState }, authRoutes, { autoLogMiddleware } (+51 more)

### Community 5 - "operaciones.js"
Cohesion: 0.07
Nodes (27): authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, crypto, energiaSolarViewPerms, energyLatamService, express, fetchTankReadings(), formatSqlDateTimeSV() (+19 more)

### Community 6 - "telegramMediaInsightsService.js"
Cohesion: 0.05
Nodes (53): pruneBotMemoryMaps(), pruneTimedMap(), startBotMemorySweeper(), BITMAP_FONT_5X7, buildAndSendExecutiveAudio(), buildAndSendTopicChart(), buildChartSvgHtml(), buildExecutiveAudioScript() (+45 more)

### Community 7 - "inteligencia.js"
Cohesion: 0.11
Nodes (23): {
    auditStationCloseoutsAndRemesas,
    runStationDiscrepancyAlertCheck
}, { authenticateToken, requirePermission }, express, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getFlashEjecutivo, enviarFlashPorEmail }, { getFlujoCajaProyectado }, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia } (+15 more)

### Community 8 - "telegramCompetencia.test.js"
Cohesion: 0.10
Nodes (7): aiRouter, assert, axios, dbModule, { describe, it, beforeEach, afterEach }, {
    getMainReplyKeyboard,
    getHideReplyKeyboard,
    getMainInlineMenuMarkup,
    getCollapsedInlineMenuMarkup,
    parseNaturalLanguageQuery,
    getPreciosCompetenciaData,
    formatPreciosCompetenciaMessage,
    getCompetenciaInlineMarkup,
    calcPriceDiff,
    extractCompetitorBrand,
    handleSmartNaturalLanguageQuery,
    handleCallbackQuery,
    buildAndSendTopicPdf,
    clearQueryCache,
    clearUserConversationContext,
    getUserConversationContext
}, SAMPLE_COMPETENCIA_ROWS

### Community 9 - "ref_node_assert"
Cohesion: 0.05
Nodes (23): assert, BACKEND_ROOT, collectJsFiles(), { describe, it }, dfs(), fs, path, assert (+15 more)

### Community 10 - "ImpresionCheques.jsx"
Cohesion: 0.09
Nodes (30): applySnap(), DesignCanvas(), PropertyPanel(), DesignerView(), ZOOM_LEVELS, ICON_MAP, Toolbox(), CalibrationDialog() (+22 more)

### Community 11 - "ticketService.js"
Cohesion: 0.09
Nodes (60): acknowledgeResolution(), addTicketMessage(), AGY_MODEL_ALIASES, approveAndGeneratePlan(), autoTriageTicketsForAi(), AVAILABLE_AGY_MODELS, buildAgyPlanApprovalKeyboard(), buildAiPromptPackage() (+52 more)

### Community 12 - "useToast"
Cohesion: 0.10
Nodes (42): ESTRATEGIA_TABS, EstrategiaNav(), AGY_STATUS_META, DEFAULT_MODELS, AGENT_PLATFORMS, AI_EXECUTION_MODES, TicketAiBundleModal(), ToastContext (+34 more)

### Community 13 - "tier5_adversarial.e2e.js"
Cohesion: 0.03
Nodes (63): UPLOADS_DIR, makeLargeString(), makeSizedValidPdfDataUrl(), makeSizedValidWebpDataUrl(), VALID_JPEG_BUFFER, VALID_PDF_BUFFER, VALID_PNG_BUFFER, VALID_WEBP_BUFFER (+55 more)

### Community 14 - "webhook-server.js"
Cohesion: 0.14
Nodes (13): crypto, { execFile }, fs, http, ipHits, isDuplicateDelivery(), isRateLimited(), path (+5 more)

### Community 15 - "dependencies"
Cohesion: 0.10
Nodes (20): dependencies, axios, axios-cookiejar-support, bcryptjs, cors, dotenv, express, express-rate-limit (+12 more)

### Community 16 - "githubChanges.js"
Cohesion: 0.14
Nodes (17): { authenticateToken, requirePermission }, commitCache, computeCommitKpis(), { execFile }, express, fetchCommitDetail(), fetchGithubCommits(), fetchLocalGitCommits() (+9 more)

### Community 17 - "nasBackupService.js"
Cohesion: 0.05
Nodes (94): activeBackupJobs, ALLOWED_LOCAL_MOUNT_ROOTS, ALLOWED_MODES, ALLOWED_TYPES, authenticateNasAgentToken(), axios, buildHttpsAgent(), buildSynologyPullScript() (+86 more)

### Community 18 - "rhPlanillaService.js"
Cohesion: 0.19
Nodes (25): fetchCachedExternalConfig(), getAccountingDb(), withRetry(), drawReciboSection(), exportBancario(), formatCurrency(), formatFechaHora(), generatePlanillaReportePDF() (+17 more)

### Community 19 - "backend/package.json"
Cohesion: 0.09
Nodes (21): author, description, devDependencies, eslint, nodemon, axios, eslint, keywords (+13 more)

### Community 20 - "recordatoriosPagosService.js"
Cohesion: 0.10
Nodes (39): normalizeIncomingReceipts(), BANK_RECONCILIABLE_METHODS, buildLegacyFormaPagoSummary(), computePaymentBalance(), crypto, DEFAULT_CASH_SOURCES, deleteReceiptFile(), enrichRecordatoriosList() (+31 more)

### Community 21 - "5. Resumen de Módulos y Tablas Principales"
Cohesion: 0.06
Nodes (30): 1. Información General de Conexión, 2. Arquitectura Multi-Tenant (Regla Crítica), 3.1. `account_types` (Tipos de Cuenta - Global), 3.2. `entry_types` (Tipos de Partida Contable - Global), 3.3. `chart_of_accounts` (Catálogo de Cuentas Contables), 3.4. `accounting_entries` (Cabecera de Partidas Contables), 3.5. `accounting_entry_lines` (Líneas de Partida Contable), 3.6. `accounting_entry_correlativos` (Control de Correlativos) (+22 more)

### Community 22 - "bankStatementParserService.js"
Cohesion: 0.08
Nodes (53): ALLOWED_STATEMENT_MIMES, analyzeRegexAstForRedos(), applyClassificationRules(), BANK_PROFILES, CONCEPTOS_SUGERIDOS, createBadRequestError(), crypto, detectDateOrderMDY() (+45 more)

### Community 23 - "bancos.js"
Cohesion: 0.06
Nodes (41): { authenticateToken, requirePermission }, bancosViewPerms, chequerasManagePerms, chequerasViewPerms, cleanupPendingIdempotency(), crypto, cuentasManagePerms, deleteMovementReceiptFileIfUnreferenced() (+33 more)

### Community 24 - "backup-db.js"
Cohesion: 0.19
Nodes (13): BACKUP_DIR, dotenv, executeBackup(), fallbackNodeDump(), fs, getTimestamp(), mysql, path (+5 more)

### Community 25 - "ref_fs"
Cohesion: 0.18
Nodes (7): fs, path, puppeteer, __dirname, parts, pkg, pkgPath

### Community 26 - "generate-icons.cjs"
Cohesion: 0.16
Nodes (11): BG, chunk(), crc32(), CRC_TABLE, fs, OUT_DIR, path, S_ROWS (+3 more)

### Community 27 - "bancosP0Remediation.test.js"
Cohesion: 0.13
Nodes (11): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+3 more)

### Community 28 - "middleware/auth.js"
Cohesion: 0.08
Nodes (38): getDbIfReady(), authenticateToken(), deletedUsers, fetchLiveUserAuthState(), isUserRevoked(), jwt, requirePermission(), resolveLiveUserAuthState() (+30 more)

### Community 29 - "ReportPreviewModal"
Cohesion: 0.10
Nodes (53): ReportPreviewModal(), AsistenteIA(), buildStructuredFallbackByIntent(), detectClientIntent(), normalizeAiQueryResponse(), QUICK_CHIPS, renderSafeRichText(), ConfiguracionAgentesIA() (+45 more)

### Community 30 - "ticketTelegramAgyService.js"
Cohesion: 0.15
Nodes (33): buildAgyReviewBranchName(), buildBranchReviewKeyboard(), buildCurrentKeyboardForTicket(), buildModelPickerKeyboard(), buildPlanApprovalKeyboard(), buildRetryExecutionKeyboard(), buildTicketActionKeyboard(), discardAgyReviewBranchOnServer() (+25 more)

### Community 31 - "solarEnergyService.js"
Cohesion: 0.17
Nodes (22): buildEnterpriseGrowthSnapshot(), dbModule, runInitialServiceSeeds(), { seedInitialPortalOrders }, { seedSolarEnergyData }, seedInitialPortalOrders(), calcularRegistroDiarioAnalitico(), getCachedSolar() (+14 more)

### Community 32 - "businessGrowthAgyService.js"
Cohesion: 0.12
Nodes (33): applyFlexibleTextEdit(), autoBuildKnowledgeFromEcosystem(), calculatePMT(), detectLocalAgyBinary(), emitCrecimientoAgySocket(), ensureCrecimientoSchema(), { execFileSync, spawn }, executeAgyServerPlan() (+25 more)

### Community 33 - "autoSyncScheduler.js"
Cohesion: 0.15
Nodes (14): getDb(), registerConsultasCompetenciaRoutes(), AUTO_SYNC_FORMATTED_HOURS, AUTO_SYNC_HOURS, cron, energyLatamService, executeAutoSyncCycle(), getAutoSyncStatus() (+6 more)

### Community 34 - "sync-dgehm-direct.js"
Cohesion: 0.16
Nodes (20): axios, cleanNum(), dotenv, ensureLogDir(), fetchAllFuelPricesWithFallback(), fetchMirrorGasolinaSv(), fetchPrimaryDgehm(), formatIsoToDgehmDate() (+12 more)

### Community 35 - "scripts"
Cohesion: 0.20
Nodes (9): name, private, scripts, build, build:all, deploy, lint, test (+1 more)

### Community 36 - "telegramProductivityService.js"
Cohesion: 0.10
Nodes (54): getRealtimeIo(), buildActorUserFromTelegram(), buildEventConfirmationMarkup(), buildEventConfirmationMessage(), buildEventTimePickerMarkup(), buildEventWizardMarkup(), buildTaskWizardConfirmMarkup(), buildTaskWizardStep1Markup() (+46 more)

### Community 37 - "escapeHtml"
Cohesion: 0.07
Nodes (85): buildAlertEntriesFromAudit(), filterBankOrChequeraAccounts(), analyzeNegativeFeedbackBatch(), { askConversationalAgent }, classifyNegativeFeedback(), detectIntentInfo(), {
    formatVentasMessage,
    formatBancosMessage,
    formatChequeraMessage,
    formatAlertasMessage,
    formatSpecificStationMessage,
    formatProductTotalMessage,
    formatRankingMessage,
    formatSpecificBankMessage,
    formatTiendasMessage,
    formatVentasTiendaLineaMessage,
    formatPeakDayVentasMessage,
    formatPagosProgramadosMessage,
    formatVentasMensualMessage,
    formatVentasRangoMessage,
    formatHorasPicoMessage,
    formatSolarEnergyMessage,
    formatTanquesAutonomiaMessage,
    formatPedidosPumaMessage,
    formatRentabilidadEbitdaMessage,
    formatTransitoValesMessage
}, generateImprovedResponseForFeedback() (+77 more)

### Community 38 - "stationDiscrepancyAuditService.js"
Cohesion: 0.10
Nodes (29): branchToEmpId, auditStationCloseoutsAndRemesas(), buildMonthLikePatterns(), cron, dbModule, ensuredAuditPools, ensureDiscrepancyAlertSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr,
    shiftDate
} (+21 more)

### Community 39 - "conciliacion.js"
Cohesion: 0.08
Nodes (30): { authenticateToken, requirePermission }, cleanupPendingIdempotency(), conciliacionManagePerms, conciliacionReglasManagePerms, conciliacionReglasViewPerms, conciliacionViewPerms, { ensureRecordatoriosPagosTables }, express (+22 more)

### Community 40 - "m5Carryovers.test.js"
Cohesion: 0.04
Nodes (39): aiRouter, assert, axios, { describe, it, beforeEach, afterEach }, jwt, { JWT_SECRET }, assert, dbModule (+31 more)

### Community 41 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, backup:db, dev, lint, migrate:bancos, start, sync:dgehm, test

### Community 42 - "telegramAuditorService.js"
Cohesion: 0.14
Nodes (27): activeUsers, checkDatabasesHealth(), checkFeedbackMetrics(), clearErrors(), errorBuffer, formatDiagnosticsMessage(), getActiveUsersCount(), { getDb, getExternalDb } (+19 more)

### Community 43 - "cheques.js"
Cohesion: 0.08
Nodes (25): withTransaction(), { authenticateToken, requirePermission }, { CHEQUE_APPROVAL_THRESHOLD_USD, createAndNotifyApprovalRequest }, chequeManagePerms, chequePrintPerms, chequeViewPerms, contadoPerms, crypto (+17 more)

### Community 44 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, axios, html2canvas, @iconify/react, jspdf, jspdf-autotable, konva, lucide-react (+7 more)

### Community 45 - "sysSaasService.js"
Cohesion: 0.19
Nodes (21): clearSaasCache(), { getAccountingDb, getExternalDb, withRetry }, getAndelsaCostos(), getAndelsaCuentasPorCobrar(), getAndelsaFinanzasResumen(), getAndelsaInventarios(), getAndelsaVentasPorCliente(), getAndelsaVentasPorProducto() (+13 more)

### Community 46 - "PLAN ESTRATÉGICO DE INTEGRACIÓN: INTELIGENCIA ARTIFICIAL, CONTABILIDAD AUTOMÁTICA Y CONTROL FINANCIERO"
Cohesion: 0.17
Nodes (11): 1. Declaración de Principios y Reglas de Oro, 2. Diagrama de Arquitectura del Ecosistema, 3. Especificación Detallada de los Cuatro Pilares, 4. Diseño del Esquema de Base de Datos: `db_sipe_intelligence`, 5. Plan de Trabajo Paso a Paso (Cronograma por Sprints), 6. Procedimiento Estándar de Ejecución y Despliegue, Pilar 1: Motor de Contabilidad Automática (Normativa El Salvador), Pilar 2: Circuito de Quedans, Cuentas por Pagar (CXP) y Cobrar (CXC) (+3 more)

### Community 47 - "vercel.json"
Cohesion: 0.40
Nodes (4): builds, headers, rewrites, version

### Community 48 - "deploy.sh"
Cohesion: 0.50
Nodes (4): HOME, rollback_deploy(), deploy.sh script, PATH

### Community 49 - "1. Formato Compacto y Ergonómico (Estándar Impresión de Cheques)"
Cohesion: 0.20
Nodes (9): 1. Formato Compacto y Ergonómico (Estándar Impresión de Cheques), 2. Vista Previa de Reportes e Impresiones (`ReportPreviewModal`), 3. Exportación a Excel y PDF Rápido, A. Jerarquía y Espaciados, B. Controles de Formulario e Inputs, C. Selectores de Cuentas Bancarias, D. Tablas de Datos Compactas y Densas, Ejemplo de Integración (+1 more)

### Community 54 - "ai.js"
Cohesion: 0.06
Nodes (27): AI_SCHEMA_PERMS, authenticateAiRequest(), { authenticateToken, requirePermission, isAdminUser }, cachedGraphifyStats, conversationalAiService, crypto, dbModule, DEFAULT_AI_SUGGESTIONS (+19 more)

### Community 55 - "Estándares del Backend - SIPE Admin"
Cohesion: 0.29
Nodes (6): 1. Estructura de Archivos, 2. Creación de Nuevos Módulos, 3. Manejo de Errores, 4. WebSockets, 5. Base de Datos Externa, Estándares del Backend - SIPE Admin

### Community 56 - "telegramBotService.js"
Cohesion: 0.05
Nodes (90): formatStationDiscrepancyAuditMessage(), getStationAuditInlineMarkup(), attemptSelfHealingCorrection(), {
    auditStationCloseoutsAndRemesas,
    formatStationDiscrepancyAuditMessage,
    getStationAuditInlineMarkup
}, axios, {
    buildAndSendExecutiveAudio,
    buildAndSendTopicChart
}, clearedLegacyKeyboardChats, createFeedbackEntry() (+82 more)

### Community 57 - "Reglas de Git, Commits y Sincronización Remota"
Cohesion: 0.40
Nodes (4): 1. Verificación y Sincronización Previa a cualquier Push, 2. Commits Atómicos, 3. Mensajes de Commit Estrictamente en Español, Reglas de Git, Commits y Sincronización Remota

### Community 58 - "devDependencies"
Cohesion: 0.17
Nodes (12): devDependencies, eslint, eslint-plugin-react, eslint-plugin-react-hooks, eslint-plugin-react-refresh, @iconify-json/flat-color-icons, @iconify-json/fluent-color, @iconify-json/fluent-emoji-flat (+4 more)

### Community 60 - "telegramTransportService.js"
Cohesion: 0.15
Nodes (27): initTelegramBot(), answerCallbackQuery(), axios, dbModule, deleteTelegramWebhook(), detectDocumentMimeType(), detectImageMimeType(), editMessageReplyMarkup() (+19 more)

### Community 61 - "fix_inverted_legacy_movimientos.js"
Cohesion: 0.12
Nodes (24): buildBackupTableName(), buildDbConfigFromEnv(), buildRollbackSql(), buildSqlFilters(), classifyMovementForSignFix(), DEFAULT_INFLOW_CODES, DEFAULT_OUTFLOW_CODES, main() (+16 more)

### Community 62 - "controlPagosCapturas.test.js"
Cohesion: 0.12
Nodes (13): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+5 more)

### Community 63 - "supportTickets.test.js"
Cohesion: 0.08
Nodes (14): { authenticateToken, isAdminUser }, canManageTickets(), express, getActorName(), isTicketOwner(), router, { sendSafeError }, ticketService (+6 more)

### Community 64 - "e2eHarness.helper.js"
Cohesion: 0.10
Nodes (24): BACKEND_ROOT, createE2eHarness(), {
    createSocketIoSpy,
    createTelegramAxiosSpy,
    createGeminiSdkSpy
}, { createUnifiedMockDb }, dbModule, express, fs, http (+16 more)

### Community 65 - "bancosM1C.test.js"
Cohesion: 0.09
Nodes (20): notifyReaperturaEvent(), assert, CREATED_TEST_FILES, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware } (+12 more)

### Community 66 - "migrate-bancos.js"
Cohesion: 0.17
Nodes (19): { computeMovementFingerprint, round2 }, ensureMainSchema(), { getElSalvadorTodayYMD }, { initDB, getDb, getExternalDb, withTransaction, closeAllPools }, insertInBatches(), isValidCalendarDate(), migrateBanks(), normalizeRrsVoucherFlags() (+11 more)

### Community 67 - "auth.test.js"
Cohesion: 0.06
Nodes (32): invalidateRoleAuthCache(), invalidateUserAuthCache(), restoreUser(), { authenticateToken, requirePermission, requireRole, isAdminUser, JWT_SECRET, revokeUser, restoreUser, invalidateUserAuthCache, invalidateRoleAuthCache }, bcrypt, dbModule, express, findLoginUser() (+24 more)

### Community 68 - "db.js"
Cohesion: 0.07
Nodes (28): closeAllPools(), closeExternalPools(), configCache, dbConfig, dotenv, externalPools, { generateAgentToken }, invalidateConfigCache() (+20 more)

### Community 69 - "rrhh.test.js"
Cohesion: 0.20
Nodes (10): assert, { getDb, getAccountingDb }, { numberToWords }, rhPlanillaService, { test, describe, after }, CENTENAS, DECENAS, numberToWords() (+2 more)

### Community 70 - "bancosM1B.test.js"
Cohesion: 0.11
Nodes (18): apiCall(), assert, { computeAccountReconciliationSummary }, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware } (+10 more)

### Community 71 - "salesHourlyService.js"
Cohesion: 0.34
Nodes (12): compilarAnalisisHoras(), generarFallbackAnaliticoHoras(), { getAccountingDb, withRetry }, getFranjaCategoria(), getFranjaLabel(), getHorasPicoRango(), getHorasPicoVentas(), getVolumenDiarioEstimado() (+4 more)

### Community 72 - "tareasAttachments.test.js"
Cohesion: 0.10
Nodes (18): assert, axios, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http (+10 more)

### Community 74 - "mibotNotifierService.js"
Cohesion: 0.08
Nodes (57): addMinutesToSvSql(), buildMibotInlineKeyboard(), canActorModifyProgramacion(), cancelMibotProgramacion(), checkLinkedPaymentStatus(), computeNextScheduleSql(), createMibotProgramacion(), cron (+49 more)

### Community 75 - "Modal"
Cohesion: 0.10
Nodes (51): Regla obligatoria para NUEVAS pantallas (no opcional), 4. Modales de Creación y Edición de Registros, Reglas para Formularios:, ConfirmContext, useConfirm(), ControlPagosModal(), formatDateShort(), getMethodCategory() (+43 more)

### Community 76 - "securityAndAuditFixes.test.js"
Cohesion: 0.09
Nodes (34): calcularEstadoPagoDte(), { getAccountingDb, withRetry }, getDetalleDtesCliente(), getRiesgoCreditoFlotas(), { branchToEmpId, OFFICIAL_ESTACIONES }, dbModule, getAccountingDb(), getDb() (+26 more)

### Community 77 - "telegramDataService.js"
Cohesion: 0.14
Nodes (37): buildLiveProjectContext(), buildWeeklyExecutiveDossierPayload(), {
    BANK_NAME_MAP,
    escapeHtml,
    getDateStr,
    normalizeText,
    SPANISH_MONTH_NAMES,
    KNOWN_STATIONS,
    findStationById,
    findFuelByKey
}, buildLocalAccountBalances(), calcPriceDiff(), { computeAccountsReconciliationSummaryBatch, round2 }, dbModule, extractCompetitorBrand() (+29 more)

### Community 78 - "telegramGeminiService.js"
Cohesion: 0.15
Nodes (26): resolveAiClient(), getGeminiApiKey(), analyzePaymentReceiptWithAI(), analyzeTelegramImageReceipt(), askGeminiAssistant(), dbModule, ensuredTelegramSchemaPools, ensureTelegramConfigSchema() (+18 more)

### Community 79 - "sync_dgehm_precios.sh"
Cohesion: 0.40
Nodes (4): PATH, sync_dgehm_precios.sh script, SIPE_ADMIN_URL, SYNC_API_KEY

### Community 80 - "fuelMarginCosts.js"
Cohesion: 0.42
Nodes (8): buildBreakdownFromBase(), buildBreakdownFromTotal(), buildLatestPortalCostsMap(), classifyFuelProduct(), extractInvoiceFuelCosts(), parseNumericString(), resolveFuelCostBreakdown(), round5()

### Community 81 - "consultaPedidos.js"
Cohesion: 0.13
Nodes (23): { authenticateToken, requirePermission }, buildOrdersSummary(), consultaPedidosPerms, express, formatDateToDDMMYYYY(), formatOrderDateYMD(), { getExternalDb }, loadStationsList() (+15 more)

### Community 82 - "themeUtils.js"
Cohesion: 0.26
Nodes (16): ThemeModal(), ThemeContext, ThemeProvider(), useTheme(), ConfiguracionTema(), ACCENT_PRESETS, adjustBrightness(), applyCustomThemeCSS() (+8 more)

### Community 83 - "andelsaTelegramBot.test.js"
Cohesion: 0.12
Nodes (5): assert, { describe, it }, {
    formatSolarEnergyMessage,
    getSolarInlineMarkup,
    formatAndelsaInventarioMessage,
    formatAndelsaCostosMessage,
    formatAndelsaVentasClienteMessage,
    formatAndelsaVentasProductoMessage,
    formatAndelsaCxcMessage,
    formatAndelsaFinanzasResumenMessage,
    getAndelsaInlineMarkup,
    parseNaturalLanguageQuery
}, solarEnergyService, sysSaasService

### Community 85 - "operationalIntelligenceV2.test.js"
Cohesion: 0.13
Nodes (20): formatYMD(), { branchToEmpId, formatYMD }, calcularSimuladorDGEHM(), dbModule, getAccountingDb(), getAuditoriaMermas(), getDb(), { getElSalvadorTodayYMD, addDaysYMD } (+12 more)

### Community 86 - "conversationalAiService.js"
Cohesion: 0.17
Nodes (17): appendToHistory(), askConversationalAgent(), cleanExpiredSessions(), clearConversation(), consultasModule, conversationHistory, dbModule, getActiveConversationsCount() (+9 more)

### Community 87 - "tasks.js"
Cohesion: 0.09
Nodes (25): { authenticateToken, requirePermission, isAdminUser }, canAccessTask(), canModifyAttachment(), createAndEmitNotification(), dbModule, {
    ensureMibotSchema,
    createMibotProgramacion,
    getActiveMibotSummaryByTaskIds,
    listMibotProgramaciones,
    setRealtimeIo,
    normalizeIncomingTaskAttachments,
    saveTaskAttachmentBuffer,
    unlinkTaskAttachmentFile,
    deleteTaskAttachmentFileIfUnreferenced,
    formatSignedTaskAttachmentRow
}, ensureTaskAttachmentsTable(), express (+17 more)

### Community 88 - "telegramSentinelService.js"
Cohesion: 0.11
Nodes (32): { auditStationCloseoutsAndRemesas }, BANK_IN_APP_PERMS, BANK_SENTINEL_CATEGORY_LABELS, buildWindowDayMap(), countBusinessDaysBetween(), countCalendarDaysBetween(), cron, dbModule (+24 more)

### Community 89 - "telegramPerformance.test.js"
Cohesion: 0.10
Nodes (10): clearSolarCache(), solarMemoryCache, saasMemoryCache, assert, axios, { describe, it, beforeEach, afterEach }, router, {
    saasMemoryCache,
    getCachedSaas,
    setCachedSaas,
    clearSaasCache
} (+2 more)

### Community 90 - "ref_path"
Cohesion: 0.10
Nodes (11): dbConfig, dotenv, mysql, path, mysql, path, mysql, path (+3 more)

### Community 91 - "SupportTickets.jsx"
Cohesion: 0.15
Nodes (13): CommandPalette(), TICKET_KEYWORDS, TicketFiltersBar(), TicketSummaryCards(), useTickets(), formatDateTime(), PRIORITY_STYLES, STATUS_CONFIG (+5 more)

### Community 92 - "bancosIntegrityService.js"
Cohesion: 0.09
Nodes (38): createUnifiedMockDb(), {
    parseStrictDBDate,
    computeMovementFingerprint
}, diffCalendarDaysYmd(), AGING_BUCKETS_META, classifyCheckAging(), computeAccountLedgerKardex(), computeAccountReconciliationSummary(), computeAccountsReconciliationSummaryBatch() (+30 more)

### Community 93 - "consultas.js"
Cohesion: 0.07
Nodes (57): { authenticateToken, requirePermission }, { buildLatestPortalCostsMap, resolveFuelCostBreakdown }, dbModule, express, getAccountingDb(), getConsolidadoVentasData(), getCortesTiendaData(), getDb() (+49 more)

### Community 94 - "Cheques.jsx"
Cohesion: 0.08
Nodes (66): hasRoutePermission(), Cheques(), formatSvDateTime(), getPeriodoDates(), getSvTodayYMD(), makeIdempotencyKey(), PERIOD_PRESETS, shiftYMD() (+58 more)

### Community 95 - "onedrive.js"
Cohesion: 0.22
Nodes (12): { authenticateToken, requirePermission }, express, findLatestFile(), navigateIntoFolder(), parseDateFromFileName(), parseRelativeDate(), router, scrapeItems() (+4 more)

### Community 96 - "date.js"
Cohesion: 0.30
Nodes (15): CalendarGrid(), DAYS, getStatusColor(), MONTHS, ConsultasCumpleanos(), Dashboard(), addMonthsPreservingDay(), dateFromParts() (+7 more)

### Community 97 - "mibotNluAndSchedule.test.js"
Cohesion: 0.12
Nodes (18): buildCandidateSearchTokens(), cleanExtractedTitle(), extractDateAndTimeFromSpanish(), inferPriority(), inferTaskCategory(), lastScheduledEventByUser, matchSingleCandidateSegment(), parseMultiUserTaskInput() (+10 more)

### Community 98 - "TicketContext.jsx"
Cohesion: 0.12
Nodes (25): PRIORITIES, QuickTicketModal(), TYPES, COLORS, drawShape(), ScreenshotAnnotatorModal(), TOOLS, TicketAgyFlowModal() (+17 more)

### Community 99 - "generateWithGeminiFallback"
Cohesion: 0.19
Nodes (17): ALLOWED_LOCAL_INTENTS, ALLOWED_STATION_IDS, checkLocalLlmHealth(), classifyNaturalIntentWithLocalLlm(), convertGeminiContentsToOllamaMessages(), generateWithLocalLlm(), { getElSalvadorNowParts }, getLocalLlmConfig() (+9 more)

### Community 100 - "energyLatamService.js"
Cohesion: 0.19
Nodes (17): checkPortalStatus(), cleanupStaleBrowserLocks(), fs, { getDb, withRetry }, getPortalCredentials(), isTransientPuppeteerError(), launchBrowser(), normalizeEstacion() (+9 more)

### Community 101 - "systemHardeningAudit.test.js"
Cohesion: 0.11
Nodes (13): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, http, { isSafeAgyTargetPath }, jwt (+5 more)

### Community 102 - "WorkspaceTabViewport.jsx"
Cohesion: 0.27
Nodes (7): LoadingFallback(), SplitPaneFrame(), SplitScreenPicker(), WorkspaceTabViewport(), getRouteElement(), TabActivityContext, TabActivityProvider()

### Community 103 - "telegram.js"
Cohesion: 0.08
Nodes (18): {
    analyzeNegativeFeedbackBatch,
    generateImprovedResponseForFeedback
}, authenticateN8nOrAdmin(), { authenticateToken, requirePermission }, crypto, {
    ensureMibotSchema,
    getEligibleMibotRecipients,
    getEligibleSipeOnlyUsers,
    listMibotProgramaciones,
    createMibotProgramacion,
    dispatchMibotProgramacion,
    getMibotProgramacionById,
    normalizeScheduleDatetime,
    getElSalvadorNowSql,
    MIBOT_ESTADOS,
    setRealtimeIo
}, express, {
    getBotStatus,
    testTelegramConnection,
    restartTelegramBot,
    initTelegramBot,
    stopTelegramBot,
    sendTelegramMessage,
    broadcastDiscrepancyAlerts,
    broadcastCustomAlert,
    getFeedbackStats,
    getFeedbackList,
    handleIncomingMessage,
    handleCallbackQuery,
    setTelegramWebhook,
    deleteTelegramWebhook,
    getTelegramWebhookInfo,
    getGeminiApiKey,
    sanitizeGeminiApiKey,
    ensureTelegramConfigSchema,
    setRuntimeGeminiApiKey,
    escapeHtml,
    resolveTelegramUser,
    getUserEffectivePermissions
}, { getDb, getExternalDb } (+10 more)

### Community 104 - "tutorials/index.js"
Cohesion: 0.27
Nodes (6): BANCOS_TUTORIALS, FLUJOS_MAESTROS_TUTORIALS, ALL_TUTORIALS, DIFFICULTY_STYLES, TUTORIAL_CATEGORIES, OPERACIONES_TUTORIALS

### Community 105 - "errorDiagnostics.js"
Cohesion: 0.14
Nodes (9): ErrorBoundary, clearErrorLogs(), copyDiagnosticToClipboard(), errorLogBuffer, generateDiagnosticReport(), getRecentErrorLogs(), recordApiError(), recordDiagnosticLog() (+1 more)

### Community 106 - "dgehmService.js"
Cohesion: 0.21
Nodes (11): getPuppeteer(), cleanNum(), fetchDgehmPrices(), fs, getPuppeteer(), normalizeName(), path, syncDgehmWithDatabase() (+3 more)

### Community 107 - "deploy.js"
Cohesion: 0.25
Nodes (6): { execSync }, path, parts, pkg, pkgPath, { readFileSync }

### Community 108 - "getDb"
Cohesion: 0.21
Nodes (12): getDb(), getExternalDb(), initDB(), { getExternalDb }, up(), { getDb, getExternalDb }, up(), { getDb, getExternalDb } (+4 more)

### Community 109 - "config.js"
Cohesion: 0.07
Nodes (40): { authenticateToken, requireRole }, dbModule, express, getDb(), invalidateConfigCache(), nodemailer, parseValidPort(), router (+32 more)

### Community 110 - "DashboardLayout.jsx"
Cohesion: 0.09
Nodes (32): Responsive / Mobile, ColorIcon(), createColorIcon(), ICON_ALIASES, SidebarCollapsedFlyout(), bundledCollections, allNavCategories, bancosMenu (+24 more)

### Community 111 - "ConsultaPedidos.jsx"
Cohesion: 0.25
Nodes (14): calculateOrderCost(), ConsultaPedidoDetailModal(), formatCurrency(), formatNumber(), OrderStatusBadge(), ConsultaPedidoReceiveModal(), formatCurrency(), formatNumber() (+6 more)

### Community 112 - "App.jsx"
Cohesion: 0.12
Nodes (24): Frontend Conventions, 1. Definir el Módulo en `navigation.js`, 2. ¡CRÍTICO! Registrar en `allNavCategories`, 3. Registrar las Rutas en `App.jsx`, App(), DashboardLayout, Login, PermissionRoute() (+16 more)

### Community 113 - "CentroTutoriales.jsx"
Cohesion: 0.46
Nodes (7): getCategoryMeta(), CentroTutoriales(), getProgressStorageKey(), getTutorialGallery(), loadImageAsJpegDataUrl(), loadSavedProgress(), QUICK_SCENARIOS

### Community 114 - "AGENTS.md"
Cohesion: 0.08
Nodes (23): 1. Arquitectura de Dos Servidores y Cero Afectación a Producción, 2. Integración con Graphify (`Graphify-Labs/graphify`), 3. Grupo de Subagentes Especializados, 4. Nuevas Funciones y Endpoints en Backend (API Gateway para Agentes IA), 5. Nuevas Pantallas Proyectadas en Frontend (SIPE Admin), 6. Catálogo de Actividades Automatizadas en n8n y Servidor de Automatizaciones, Bitácora (Audit Log), Commands (+15 more)

### Community 115 - "bancosBloquesABC.test.js"
Cohesion: 0.08
Nodes (19): assert, {
    computeAccountsReconciliationSummaryBatch
}, dbModule, { describe, it, before, after, beforeEach }, express, fs, { getAuditoriaDineroEnTransito }, http (+11 more)

### Community 116 - "telegramProductivityAndPagos.test.js"
Cohesion: 0.14
Nodes (8): pendingTaskWizards, assert, { describe, it }, {
    escapeHtml,
    resolveTelegramUser
}, { formatPagosProgramadosMessage }, { parseNaturalLanguageQuery }, {
    pendingTaskWizards,
    pendingEventWizards,
    parseMultiUserTaskInput,
    createMultiUserTasksFromTelegram,
    startTaskAssignmentWizard,
    getEventosProgramadosData,
    parseScheduleEventInput,
    parseControlPagosQuery,
    getControlPagosDetailedData,
    formatControlPagosMessage,
    getCumpleanosData,
    formatCumpleanosMessage,
    handleActiveProductivityWizardMessage,
    handleProductivityCallbackQuery
}, {
    processMorningAgendaDigest
}

### Community 117 - "handleAiQuery"
Cohesion: 0.29
Nodes (8): buildFallbackConsolidadoVentas(), getConsolidadoVentasSafe(), getIsoDate(), getPreciosCompetenciaSafe(), handleAiQuery(), handleSolarAndelsaDashboard(), stripHtmlToText(), userHasAnyPerm()

### Community 118 - "WorkspaceTabsBar.jsx"
Cohesion: 0.80
Nodes (3): TabBarOptionsMenu(), TabContextMenu(), WorkspaceTabsBar()

### Community 119 - "getDb"
Cohesion: 0.67
Nodes (3): getDb(), getGraphifyStatsSafe(), handleAgentsControlCenter()

### Community 120 - "isAdminUser"
Cohesion: 0.15
Nodes (12): isAdminUser(), requireRole(), requireSchemaContextPerm(), isRoleRowAdmin(), canApproveReapertura(), canCloseConciliacion(), canEditMontoConciliacion(), userHasAnyPerm() (+4 more)

### Community 121 - "telegramAdvancedCapabilities.test.js"
Cohesion: 0.10
Nodes (18): handleWebhooksTrigger(), broadcastCustomAlert(), broadcastDiscrepancyAlerts(), clearUserConversationContext(), fetchAuthorizedAlertUsers(), formatDiscrepancyAlertMessage(), formatFeedbackListMessage(), getDiscrepancyInlineMarkup() (+10 more)

### Community 122 - "finanzas.js"
Cohesion: 0.12
Nodes (11): { authenticateToken, requirePermission }, express, finanzasCatalogosPerms, { generateWithGeminiFallback }, { getDb, withTransaction }, mantenimientoViewPerms, prestamosViewPerms, proyectosViewPerms (+3 more)

### Community 123 - "sendSafeError"
Cohesion: 0.04
Nodes (54): handleSchemaContext(), { authenticateToken, requirePermission }, bitacoraPerms, express, { getDb }, router, { sendSafeError }, { authenticateToken, requirePermission } (+46 more)

### Community 124 - "operationalAuditService.js"
Cohesion: 0.17
Nodes (17): { branchToEmpId, formatYMD, normalizeSaasBranchId }, { buildMonthLikePatterns, parseBankDateDmyToIso }, dbModule, getAccountingDb(), getAuditoriaDineroEnTransito(), getDb(), { getElSalvadorTodayYMD, addDaysYMD }, getExternalDb() (+9 more)

### Community 125 - "read_and_send_dgehm.js"
Cohesion: 0.27
Nodes (14): cleanNum(), formatIsoToDgehmDate(), httpRequest(), https, loadMysql2(), main(), matchStations(), normExact() (+6 more)

### Community 126 - "operacionesPedidos.test.js"
Cohesion: 0.17
Nodes (11): buildCompactPresetValue(), buildEstacionFilterClause(), calculateHasMore(), compactBankCode(), inferBankNameFromText(), inferUbicacionTags(), parsePedidosPagination(), assert (+3 more)

### Community 127 - "ControlNAS.jsx"
Cohesion: 0.27
Nodes (10): ControlNAS(), EMPTY_FORM, formatBytes(), formatDateTime(), formatDuration(), FREQUENCY_OPTIONS, getStatusBadgeMeta(), isPrivateIpClient() (+2 more)

### Community 128 - "cashflowForecast.js"
Cohesion: 0.39
Nodes (7): { computeAccountsReconciliationSummaryBatch, round2 }, dbModule, getAccountingDb(), getDb(), getExternalDb(), getFlujoCajaProyectado(), withRetry()

### Community 129 - "telegramVoice.test.js"
Cohesion: 0.25
Nodes (3): assert, { describe, it }, {
    sanitizeAudioMimeType,
    sanitizeGeminiApiKey,
    getGeminiApiKey,
    transcribeTelegramVoice
}

### Community 130 - "vite.config.js"
Cohesion: 0.25
Nodes (5): APP_BUILD_ID, __dirname, pkg, vite, @vitejs/plugin-react

### Community 131 - "fetchProgramadosEstacion"
Cohesion: 0.48
Nodes (7): addDaysYMD(), fetchProgramadosEstacion(), fetchPromedios(), formatDateYMD(), getCleanStationName(), getElSalvadorTodayYMD(), reconcileScheduledOrdersWithRefills()

### Community 132 - "FinanzasCrecimiento.jsx"
Cohesion: 0.38
Nodes (6): AGY_STATE_BADGES, FinanzasCrecimiento(), formatUSD(), ORIGEN_LABELS, QUICK_PROMPTS, SafeMarkdownView()

### Community 133 - "analisisDescuadre.test.js"
Cohesion: 0.40
Nodes (5): generarAnalisisDescuadre(), mapCierreRowConExplicacion(), assert, consultasRouter, { describe, it }

### Community 138 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, bump, dev, lint, preview

## Knowledge Gaps
- **22 isolated node(s):** `axios`, `axios-cookiejar-support`, `tough-cookie`, `eslint`, `nodemon` (+17 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1601 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `useToast` to `ConciliacionBancaria.jsx`, `lazyPages.js`, `frontend/package.json`, `FinanzasCrecimiento.jsx`, `ImpresionCheques.jsx`, `ReportPreviewModal`, `Modal`, `themeUtils.js`, `SupportTickets.jsx`, `Cheques.jsx`, `date.js`, `TicketContext.jsx`, `WorkspaceTabViewport.jsx`, `errorDiagnostics.js`, `DashboardLayout.jsx`, `ConsultaPedidos.jsx`, `App.jsx`, `CentroTutoriales.jsx`, `WorkspaceTabsBar.jsx`, `ControlNAS.jsx`?**
  _High betweenness centrality (0.035) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `useToast()` (e.g. with `Frontend Conventions` and `Regla obligatoria para NUEVAS pantallas (no opcional)`) actually correct?**
  _`useToast()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `axios`, `axios-cookiejar-support`, `tough-cookie` to the rest of the system?**
  _22 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `ConciliacionBancaria.jsx` be split into smaller, more focused modules?**
  _Cohesion score 0.14814814814814814 - nodes in this community are weakly interconnected._
- **Why does `express` connect `sendSafeError` to `server.js`, `operaciones.js`, `inteligencia.js`, `githubChanges.js`, `backend/package.json`, `bankStatementParserService.js`, `bancos.js`, `bancosP0Remediation.test.js`, `middleware/auth.js`, `conciliacion.js`, `m5Carryovers.test.js`, `cheques.js`, `ai.js`, `controlPagosCapturas.test.js`, `supportTickets.test.js`, `e2eHarness.helper.js`, `bancosM1C.test.js`, `auth.test.js`, `bancosM1B.test.js`, `tareasAttachments.test.js`, `consultaPedidos.js`, `tasks.js`, `bancosIntegrityService.js`, `consultas.js`, `onedrive.js`, `systemHardeningAudit.test.js`, `telegram.js`, `config.js`, `bancosBloquesABC.test.js`, `finanzas.js`?**
  _High betweenness centrality (0.023) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `handleSmartNaturalLanguageQuery()` (e.g. with `telegramBotService.js` and `noReplyKeyboardFn()`) actually correct?**
  _`handleSmartNaturalLanguageQuery()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `lazyPages.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0633879781420765 - nodes in this community are weakly interconnected._