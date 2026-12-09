# Graph Report - SIPEOFI  (2026-12-08)

## Corpus Check
- 337 files · ~1,090,072 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: (none) 3, .example 2, .bat 2)

## Summary
- 3576 nodes · 10236 edges · 137 communities (131 shown, 6 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 739 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `47daeb6b`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- ConciliacionBancaria.jsx
- lazyPages.js
- telegramBot.test.js
- frontend/package.json
- server.js
- operaciones.js
- telegramExecutiveSuite.test.js
- inteligencia.js
- telegramCompetencia.test.js
- ref_node_assert
- DesignerView.jsx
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
- config.js
- ReportPreviewModal
- ticketTelegramAgyService.js
- getDb
- businessGrowthAgyService.js
- autoSyncScheduler.js
- sync-dgehm-direct.js
- scripts
- telegramProductivityService.js
- handleSmartNaturalLanguageQuery
- stationDiscrepancyAuditService.js
- conciliacion.js
- m5Carryovers.test.js
- scripts
- telegramAuditorService.js
- telegramMediaInsightsService.js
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
- db.js
- fix_inverted_legacy_movimientos.js
- controlPagosCapturas.test.js
- FinanzasPrestamos.jsx
- e2eHarness.helper.js
- consultasCompetenciaRoutes.js
- migrate-bancos.js
- requirePermission
- operationalRobustness.test.js
- rrhh.test.js
- bancosM1B.test.js
- dateSv.js
- tareasAttachments.test.js
- sync_portal_pedidos.sh
- mibotNotifierService.js
- Modal
- securityAndAuditFixes.test.js
- telegramDataService.js
- telegramGeminiService.js
- sync_dgehm_precios.sh
- fuelMarginCosts.js
- consultaPedidos.test.js
- themeUtils.js
- andelsaTelegramBot.test.js
- mibotNotifier.test.js
- operationalIntelligenceV2.test.js
- conversationalAiService.js
- tasks.js
- telegramSentinelService.js
- telegramPerformance.test.js
- ref_path
- architectureAndContracts.test.js
- bancosIntegrityService.js
- consultas.js
- Cheques.jsx
- onedrive.js
- birthdayNotifier.js
- mibotNluAndSchedule.test.js
- FinanzasCrecimiento.jsx
- generateWithGeminiFallback
- energyLatamService.js
- systemHardeningAudit.test.js
- WorkspaceTabViewport.jsx
- telegram.js
- tutorials/index.js
- errorDiagnostics.js
- dgehmService.js
- deploy.js
- getExternalDb
- paymentNotifier.js
- DashboardLayout.jsx
- ConsultaPedidos.jsx
- App.jsx
- CentroTutoriales.jsx
- AGENTS.md
- bancosBloquesABC.test.js
- transferenciasInternas.test.js
- handleAiQuery
- WorkspaceTabsBar.jsx
- getDb
- consultasCierresRoutes.js
- telegramTextAndDates.js
- finanzas.js
- middleware/auth.js
- operationalAuditService.js
- read_and_send_dgehm.js
- telegramVisionAndPdf.test.js
- FinanzasInversiones.jsx
- consultaPedidos.js
- processMorningAgendaDigest
- createMibotProgramacion
- fuelIntelligence.js
- agregar_nuevo_modulo.md
- useWorkspaceTabShortcuts.js
- scripts
- ticketDiagnostics.js
- devDependencies

## God Nodes (most connected - your core abstractions)
1. `useToast()` - 143 edges
2. `react` - 114 edges
3. `handleSmartNaturalLanguageQuery()` - 112 edges
4. `handleIncomingMessage()` - 99 edges
5. `lucide-react` - 96 edges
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
- `3. Registrar las Rutas en `App.jsx`` --references--> `PermissionRoute()`  [INFERRED]
  .agents/workflows/agregar_nuevo_modulo.md → frontend/src/App.jsx
- `Vista Previa de Reportes e Impresiones (`ReportPreviewModal`)` --references--> `ReportPreviewModal()`  [INFERRED]
  AGENTS.md → frontend/src/components/ReportPreviewModal.jsx
- `🔒 Seguridad y Control de Acceso` --references--> `withTransaction()`  [INFERRED]
  README.md → backend/db.js

## Import Cycles
- None detected.

## Communities (137 total, 6 thin omitted)

### Community 0 - "ConciliacionBancaria.jsx"
Cohesion: 0.15
Nodes (25): Responsive / Mobile, useViewport(), ConciliacionBancaria(), detectCounterpartAccountFromText(), formatCruceTipoLabel(), formatMoney(), formatSignedMoney(), formatSvDateTime() (+17 more)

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
Cohesion: 0.09
Nodes (21): axios, eslint, name, private, type, version, applySnap(), DesignCanvas() (+13 more)

### Community 4 - "server.js"
Cohesion: 0.03
Nodes (62): aiLimiter, aiRoutes, allowedOrigins, apiLimiter, app, { authenticateToken, requireRole, isAdminUser, JWT_SECRET, isUserRevoked, resolveLiveUserAuthState }, authRoutes, { autoLogMiddleware } (+54 more)

### Community 5 - "operaciones.js"
Cohesion: 0.05
Nodes (47): addDaysYMD(), authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, buildCompactPresetValue(), buildEstacionFilterClause(), calculateHasMore(), compactBankCode(), crypto (+39 more)

### Community 6 - "telegramExecutiveSuite.test.js"
Cohesion: 0.07
Nodes (48): buildApprovalCardMarkup(), buildApprovalCardMessage(), canUserApproveFinancialOp(), createAndNotifyApprovalRequest(), dbModule, ensureApprovalsSchema(), ensuredApprovalPools, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
} (+40 more)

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
Nodes (24): pendingAlertJustifications, userConversationContext, assert, { describe, it }, assert, { describe, it }, assert, { describe, it } (+16 more)

### Community 10 - "DesignerView.jsx"
Cohesion: 0.16
Nodes (15): PropertyPanel(), DesignerView(), ZOOM_LEVELS, FormatManager(), ICON_MAP, Toolbox(), CalibrationDialog(), Preview() (+7 more)

### Community 11 - "ticketService.js"
Cohesion: 0.07
Nodes (66): acknowledgeResolution(), addTicketMessage(), AGY_MODEL_ALIASES, approveAndGeneratePlan(), autoTriageTicketsForAi(), AVAILABLE_AGY_MODELS, buildAgyPlanApprovalKeyboard(), buildAiPromptPackage() (+58 more)

### Community 12 - "useToast"
Cohesion: 0.09
Nodes (49): ESTRATEGIA_TABS, EstrategiaNav(), AGY_STATUS_META, DEFAULT_MODELS, TicketAgyFlowModal(), AGENT_PLATFORMS, AI_EXECUTION_MODES, formatDateTimeLocal() (+41 more)

### Community 13 - "tier5_adversarial.e2e.js"
Cohesion: 0.04
Nodes (56): makeLargeString(), makeSizedValidPdfDataUrl(), makeSizedValidWebpDataUrl(), VALID_JPEG_BUFFER, VALID_PDF_BUFFER, VALID_PNG_BUFFER, VALID_WEBP_BUFFER, withMockBrowserDomForCompressor() (+48 more)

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
Cohesion: 0.16
Nodes (28): fetchCachedExternalConfig(), getAccountingDb(), withRetry(), calcularEstadoPagoDte(), { getAccountingDb, withRetry }, getDetalleDtesCliente(), drawReciboSection(), exportBancario() (+20 more)

### Community 19 - "backend/package.json"
Cohesion: 0.10
Nodes (23): author, description, axios, eslint, keywords, license, main, name (+15 more)

### Community 20 - "recordatoriosPagosService.js"
Cohesion: 0.10
Nodes (38): getActiveMibotCountsByVencimientos(), BANK_RECONCILIABLE_METHODS, buildLegacyFormaPagoSummary(), computePaymentBalance(), crypto, DEFAULT_CASH_SOURCES, deleteReceiptFile(), enrichRecordatoriosList() (+30 more)

### Community 21 - "5. Resumen de Módulos y Tablas Principales"
Cohesion: 0.06
Nodes (30): 1. Información General de Conexión, 2. Arquitectura Multi-Tenant (Regla Crítica), 3.1. `account_types` (Tipos de Cuenta - Global), 3.2. `entry_types` (Tipos de Partida Contable - Global), 3.3. `chart_of_accounts` (Catálogo de Cuentas Contables), 3.4. `accounting_entries` (Cabecera de Partidas Contables), 3.5. `accounting_entry_lines` (Líneas de Partida Contable), 3.6. `accounting_entry_correlativos` (Control de Correlativos) (+22 more)

### Community 22 - "bankStatementParserService.js"
Cohesion: 0.06
Nodes (62): ALLOWED_STATEMENT_MIMES, analyzeRegexAstForRedos(), applyClassificationRules(), BANK_PROFILES, CONCEPTOS_SUGERIDOS, createBadRequestError(), crypto, detectDateOrderMDY() (+54 more)

### Community 23 - "bancos.js"
Cohesion: 0.04
Nodes (65): withTransaction(), { authenticateToken, requirePermission }, bancosViewPerms, chequerasManagePerms, chequerasViewPerms, cleanupPendingIdempotency(), crypto, cuentasManagePerms (+57 more)

### Community 24 - "backup-db.js"
Cohesion: 0.19
Nodes (13): BACKUP_DIR, dotenv, executeBackup(), fallbackNodeDump(), fs, getTimestamp(), mysql, path (+5 more)

### Community 25 - "ref_fs"
Cohesion: 0.11
Nodes (12): fs, path, puppeteer, __dirname, parts, pkg, pkgPath, APP_BUILD_ID (+4 more)

### Community 26 - "generate-icons.cjs"
Cohesion: 0.16
Nodes (11): BG, chunk(), crc32(), CRC_TABLE, fs, OUT_DIR, path, S_ROWS (+3 more)

### Community 27 - "bancosP0Remediation.test.js"
Cohesion: 0.06
Nodes (24): assert, CHECK_PDF_SERVICE_PATH, { describe, it, beforeEach, afterEach }, FRONTEND_PAGES_DIR, FRONTEND_UTILS_DIR, fs, path, assert (+16 more)

### Community 28 - "config.js"
Cohesion: 0.16
Nodes (12): { authenticateToken, requireRole }, dbModule, express, getDb(), invalidateConfigCache(), nodemailer, parseValidPort(), router (+4 more)

### Community 29 - "ReportPreviewModal"
Cohesion: 0.08
Nodes (52): CalendarGrid(), DAYS, getStatusColor(), MONTHS, ReportPreviewModal(), AsistenteIA(), buildStructuredFallbackByIntent(), detectClientIntent() (+44 more)

### Community 30 - "ticketTelegramAgyService.js"
Cohesion: 0.15
Nodes (33): buildAgyReviewBranchName(), buildBranchReviewKeyboard(), buildCurrentKeyboardForTicket(), buildModelPickerKeyboard(), buildPlanApprovalKeyboard(), buildRetryExecutionKeyboard(), buildTicketActionKeyboard(), discardAgyReviewBranchOnServer() (+25 more)

### Community 31 - "getDb"
Cohesion: 0.18
Nodes (22): getDb(), dbModule, runInitialServiceSeeds(), { seedInitialPortalOrders }, { seedSolarEnergyData }, seedInitialPortalOrders(), calcularRegistroDiarioAnalitico(), getCachedSolar() (+14 more)

### Community 32 - "businessGrowthAgyService.js"
Cohesion: 0.13
Nodes (34): applyFlexibleTextEdit(), autoBuildKnowledgeFromEcosystem(), buildEnterpriseGrowthSnapshot(), calculatePMT(), detectLocalAgyBinary(), emitCrecimientoAgySocket(), ensureCrecimientoSchema(), { execFileSync, spawn } (+26 more)

### Community 33 - "autoSyncScheduler.js"
Cohesion: 0.16
Nodes (13): AUTO_SYNC_FORMATTED_HOURS, AUTO_SYNC_HOURS, cron, energyLatamService, executeAutoSyncCycle(), getAutoSyncStatus(), initAutoSyncScheduler(), lastSyncMetadata (+5 more)

### Community 34 - "sync-dgehm-direct.js"
Cohesion: 0.15
Nodes (20): axios, cleanNum(), dotenv, ensureLogDir(), fetchAllFuelPricesWithFallback(), fetchMirrorGasolinaSv(), fetchPrimaryDgehm(), formatIsoToDgehmDate() (+12 more)

### Community 35 - "scripts"
Cohesion: 0.20
Nodes (9): name, private, scripts, build, build:all, deploy, lint, test (+1 more)

### Community 36 - "telegramProductivityService.js"
Cohesion: 0.07
Nodes (79): getElSalvadorNowSql(), getRealtimeIo(), buildActorUserFromTelegram(), buildCandidateSearchTokens(), buildEventConfirmationMarkup(), buildEventConfirmationMessage(), buildEventTimePickerMarkup(), buildEventWizardMarkup() (+71 more)

### Community 37 - "handleSmartNaturalLanguageQuery"
Cohesion: 0.09
Nodes (81): formatStationDiscrepancyAuditMessage(), getStationAuditInlineMarkup(), formatFeedbackListMessage(), handleCallbackQuery(), handleSmartNaturalLanguageQuery(), noReplyKeyboardFn(), filterBankOrChequeraAccounts(), analyzeNegativeFeedbackBatch() (+73 more)

### Community 38 - "stationDiscrepancyAuditService.js"
Cohesion: 0.10
Nodes (30): branchToEmpId, auditStationCloseoutsAndRemesas(), buildAlertEntriesFromAudit(), buildMonthLikePatterns(), cron, dbModule, ensuredAuditPools, ensureDiscrepancyAlertSchema() (+22 more)

### Community 39 - "conciliacion.js"
Cohesion: 0.08
Nodes (31): { authenticateToken, requirePermission }, cleanupPendingIdempotency(), conciliacionManagePerms, conciliacionReglasManagePerms, conciliacionReglasViewPerms, conciliacionViewPerms, { ensureRecordatoriosPagosTables }, express (+23 more)

### Community 40 - "m5Carryovers.test.js"
Cohesion: 0.04
Nodes (39): aiRouter, assert, axios, { describe, it, beforeEach, afterEach }, jwt, { JWT_SECRET }, assert, dbModule (+31 more)

### Community 41 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, backup:db, dev, lint, migrate:bancos, start, sync:dgehm, test

### Community 42 - "telegramAuditorService.js"
Cohesion: 0.14
Nodes (27): activeUsers, checkDatabasesHealth(), checkFeedbackMetrics(), clearErrors(), errorBuffer, formatDiagnosticsMessage(), getActiveUsersCount(), { getDb, getExternalDb } (+19 more)

### Community 43 - "telegramMediaInsightsService.js"
Cohesion: 0.11
Nodes (23): BITMAP_FONT_5X7, buildAndSendExecutiveAudio(), buildExecutiveAudioScript(), CHART_PALETTE, crc32(), encodeRgbaToPng(), ensureWavBuffer(), {
    escapeHtml,
    moneyFmt,
    numFmt,
    toDisplayDate,
    getDateStr,
    normalizeText
} (+15 more)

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
Cohesion: 0.05
Nodes (29): AI_SCHEMA_PERMS, authenticateAiRequest(), { authenticateToken, requirePermission, isAdminUser }, cachedGraphifyStats, conversationalAiService, crypto, dbModule, DEFAULT_AI_SUGGESTIONS (+21 more)

### Community 55 - "Estándares del Backend - SIPE Admin"
Cohesion: 0.29
Nodes (6): 1. Estructura de Archivos, 2. Creación de Nuevos Módulos, 3. Manejo de Errores, 4. WebSockets, 5. Base de Datos Externa, Estándares del Backend - SIPE Admin

### Community 56 - "telegramBotService.js"
Cohesion: 0.05
Nodes (94): handleWebhooksTrigger(), formatMibotAttachmentCaption(), attemptSelfHealingCorrection(), {
    auditStationCloseoutsAndRemesas,
    formatStationDiscrepancyAuditMessage,
    getStationAuditInlineMarkup
}, axios, broadcastCustomAlert(), broadcastDiscrepancyAlerts(), {
    buildAndSendExecutiveAudio,
    buildAndSendTopicChart
} (+86 more)

### Community 57 - "Reglas de Git, Commits y Sincronización Remota"
Cohesion: 0.40
Nodes (4): 1. Verificación y Sincronización Previa a cualquier Push, 2. Commits Atómicos, 3. Mensajes de Commit Estrictamente en Español, Reglas de Git, Commits y Sincronización Remota

### Community 58 - "devDependencies"
Cohesion: 0.17
Nodes (12): devDependencies, eslint, eslint-plugin-react, eslint-plugin-react-hooks, eslint-plugin-react-refresh, @iconify-json/flat-color-icons, @iconify-json/fluent-color, @iconify-json/fluent-emoji-flat (+4 more)

### Community 60 - "db.js"
Cohesion: 0.12
Nodes (16): closeAllPools(), closeExternalPools(), configCache, dbConfig, dotenv, externalPools, { generateAgentToken }, invalidateConfigCache() (+8 more)

### Community 61 - "fix_inverted_legacy_movimientos.js"
Cohesion: 0.12
Nodes (25): buildBackupTableName(), buildDbConfigFromEnv(), buildRollbackSql(), buildSqlFilters(), classifyMovementForSignFix(), DEFAULT_INFLOW_CODES, DEFAULT_OUTFLOW_CODES, main() (+17 more)

### Community 62 - "controlPagosCapturas.test.js"
Cohesion: 0.12
Nodes (13): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+5 more)

### Community 63 - "FinanzasPrestamos.jsx"
Cohesion: 0.27
Nodes (17): FinanzasAsesor(), FinanzasCalculadora(), FinanzasPrestamos(), formatLocalYMD(), addPeriodToDate(), calculateDisbursementCommission(), calculatePeriodInsurance(), calculatePeriodSavings() (+9 more)

### Community 64 - "e2eHarness.helper.js"
Cohesion: 0.13
Nodes (21): BACKEND_ROOT, createE2eHarness(), {
    createSocketIoSpy,
    createTelegramAxiosSpy,
    createGeminiSdkSpy
}, { createUnifiedMockDb }, dbModule, express, fs, http (+13 more)

### Community 65 - "consultasCompetenciaRoutes.js"
Cohesion: 0.09
Nodes (16): { authenticateToken, requirePermission }, crypto, dbModule, express, getDb(), { getElSalvadorTodayYMD }, {
    preciosEstacionViewPerms,
    preciosCompetenciaViewPerms
}, registerConsultasCompetenciaRoutes() (+8 more)

### Community 66 - "migrate-bancos.js"
Cohesion: 0.17
Nodes (19): { computeMovementFingerprint, round2 }, ensureMainSchema(), { getElSalvadorTodayYMD }, { initDB, getDb, getExternalDb, withTransaction, closeAllPools }, insertInBatches(), isValidCalendarDate(), migrateBanks(), normalizeRrsVoucherFlags() (+11 more)

### Community 67 - "requirePermission"
Cohesion: 0.08
Nodes (28): invalidateRoleAuthCache(), isAdminUser(), requirePermission(), requireRole(), { authenticateToken, requirePermission, requireRole, isAdminUser, JWT_SECRET, revokeUser, restoreUser, invalidateUserAuthCache, invalidateRoleAuthCache }, bcrypt, dbModule, express (+20 more)

### Community 68 - "operationalRobustness.test.js"
Cohesion: 0.10
Nodes (26): pendingFeedbackUsers, assert, { closeExternalPools, closeAllPools }, { describe, it, afterEach }, fs, { getDateStr }, jwt, { JWT_SECRET } (+18 more)

### Community 69 - "rrhh.test.js"
Cohesion: 0.20
Nodes (10): assert, { getDb, getAccountingDb }, { numberToWords }, rhPlanillaService, { test, describe, after }, CENTENAS, DECENAS, numberToWords() (+2 more)

### Community 70 - "bancosM1B.test.js"
Cohesion: 0.11
Nodes (18): apiCall(), assert, { computeAccountReconciliationSummary }, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware } (+10 more)

### Community 71 - "dateSv.js"
Cohesion: 0.25
Nodes (16): toDBDate(), getRiesgoCreditoFlotas(), compilarAnalisisHoras(), generarFallbackAnaliticoHoras(), { getAccountingDb, withRetry }, getFranjaCategoria(), getFranjaLabel(), getHorasPicoRango() (+8 more)

### Community 72 - "tareasAttachments.test.js"
Cohesion: 0.10
Nodes (18): assert, axios, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http (+10 more)

### Community 74 - "mibotNotifierService.js"
Cohesion: 0.10
Nodes (19): cron, crypto, dbModule, digestTableInitPromises, { escapeHtml }, FRECUENCIA_LABELS, fs, getElSalvadorNowParts() (+11 more)

### Community 75 - "Modal"
Cohesion: 0.10
Nodes (54): 4. Modales de Creación y Edición de Registros, Reglas para Formularios:, ConfirmContext, useConfirm(), ControlPagosModal(), formatDateShort(), getMethodCategory(), getMethodLabel() (+46 more)

### Community 76 - "securityAndAuditFixes.test.js"
Cohesion: 0.10
Nodes (17): TAX_DEFAULTS, GEMINI_FALLBACK_MODELS, assert, { calcularEstadoPagoDte }, { computePaymentBalance }, dbModule, { describe, it }, fs (+9 more)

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
Nodes (25): resolveAiClient(), analyzePaymentReceiptWithAI(), analyzeTelegramImageReceipt(), askGeminiAssistant(), dbModule, ensuredTelegramSchemaPools, ensureTelegramConfigSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
} (+17 more)

### Community 79 - "sync_dgehm_precios.sh"
Cohesion: 0.40
Nodes (4): PATH, sync_dgehm_precios.sh script, SIPE_ADMIN_URL, SYNC_API_KEY

### Community 80 - "fuelMarginCosts.js"
Cohesion: 0.42
Nodes (8): buildBreakdownFromBase(), buildBreakdownFromTotal(), buildLatestPortalCostsMap(), classifyFuelProduct(), extractInvoiceFuelCosts(), parseNumericString(), resolveFuelCostBreakdown(), round5()

### Community 81 - "consultaPedidos.test.js"
Cohesion: 0.21
Nodes (14): buildOrdersSummary(), formatDateToDDMMYYYY(), formatOrderDateYMD(), validateReceivePayload(), assert, consultaPedidosRouter, { describe, it }, EMPTY_COLUMN_FILTERS (+6 more)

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

### Community 84 - "mibotNotifier.test.js"
Cohesion: 0.17
Nodes (13): addMinutesToSvSql(), buildMibotInlineKeyboard(), computeNextScheduleSql(), dbDatetimeToSvSql(), formatDisplayDateTimeSv(), getActiveMibotSummaryByTaskIds(), handleMibotCallbackQuery(), normalizeScheduleDatetime() (+5 more)

### Community 85 - "operationalIntelligenceV2.test.js"
Cohesion: 0.12
Nodes (20): OFFICIAL_ESTACIONES, { branchToEmpId, OFFICIAL_ESTACIONES }, dbModule, getAccountingDb(), getDb(), getElasticidadPreciosCompetencia(), { getElSalvadorTodayYMD, addDaysYMD }, getRentabilidadPorEstacion() (+12 more)

### Community 86 - "conversationalAiService.js"
Cohesion: 0.16
Nodes (18): appendToHistory(), askConversationalAgent(), cleanExpiredSessions(), clearConversation(), consultasModule, conversationHistory, dbModule, getActiveConversationsCount() (+10 more)

### Community 87 - "tasks.js"
Cohesion: 0.10
Nodes (23): { authenticateToken, requirePermission, isAdminUser }, canAccessTask(), canModifyAttachment(), createAndEmitNotification(), dbModule, {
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
}, ensureTaskAttachmentsTable(), express (+15 more)

### Community 88 - "telegramSentinelService.js"
Cohesion: 0.11
Nodes (30): { auditStationCloseoutsAndRemesas }, BANK_IN_APP_PERMS, BANK_SENTINEL_CATEGORY_LABELS, buildWindowDayMap(), cron, dbModule, dispatchBankInAppNotifications(), ensuredSentinelPools (+22 more)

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

### Community 91 - "architectureAndContracts.test.js"
Cohesion: 0.25
Nodes (7): assert, BACKEND_ROOT, collectJsFiles(), { describe, it }, dfs(), fs, path

### Community 92 - "bancosIntegrityService.js"
Cohesion: 0.06
Nodes (58): createUnifiedMockDb(), {
    parseStrictDBDate,
    computeMovementFingerprint
}, AGING_BUCKETS_META, classifyCheckAging(), computeAccountLedgerKardex(), computeAccountReconciliationSummary(), computeAccountsReconciliationSummaryBatch(), computeMovementFingerprint() (+50 more)

### Community 93 - "consultas.js"
Cohesion: 0.09
Nodes (46): { authenticateToken, requirePermission }, { buildLatestPortalCostsMap, resolveFuelCostBreakdown }, dbModule, diffCalendarDaysYmd(), express, generarAnalisisDescuadre(), getAccountingDb(), getConsolidadoVentasData() (+38 more)

### Community 94 - "Cheques.jsx"
Cohesion: 0.06
Nodes (74): Regla obligatoria para NUEVAS pantallas (no opcional), ColorIcon(), hasRoutePermission(), CheckPdfService, DesignerService, Cheques(), formatSvDateTime(), getPeriodoDates() (+66 more)

### Community 95 - "onedrive.js"
Cohesion: 0.22
Nodes (12): { authenticateToken, requirePermission }, express, findLatestFile(), navigateIntoFolder(), parseDateFromFileName(), parseRelativeDate(), router, scrapeItems() (+4 more)

### Community 96 - "birthdayNotifier.js"
Cohesion: 0.21
Nodes (13): buildBirthdayEmailHtml(), cron, dbModule, formatSpanishDate(), getAccountingDb(), getDb(), getTodaysBirthdays(), initBirthdayScheduler() (+5 more)

### Community 97 - "mibotNluAndSchedule.test.js"
Cohesion: 0.17
Nodes (15): canActorModifyProgramacion(), cancelMibotProgramacion(), ensureMibotSchema(), getEligibleMibotRecipients(), getLatestEditableMibotProgramacionForUser(), getMibotProgramacionById(), hydrateProgramacionRow(), listMibotProgramaciones() (+7 more)

### Community 98 - "FinanzasCrecimiento.jsx"
Cohesion: 0.06
Nodes (36): CommandPalette(), TICKET_KEYWORDS, PRIORITIES, QuickTicketModal(), TYPES, COLORS, drawShape(), ScreenshotAnnotatorModal() (+28 more)

### Community 99 - "generateWithGeminiFallback"
Cohesion: 0.19
Nodes (17): ALLOWED_LOCAL_INTENTS, ALLOWED_STATION_IDS, checkLocalLlmHealth(), classifyNaturalIntentWithLocalLlm(), convertGeminiContentsToOllamaMessages(), generateWithLocalLlm(), { getElSalvadorNowParts }, getLocalLlmConfig() (+9 more)

### Community 100 - "energyLatamService.js"
Cohesion: 0.20
Nodes (16): checkPortalStatus(), cleanupStaleBrowserLocks(), fs, { getDb, withRetry }, getPortalCredentials(), isTransientPuppeteerError(), launchBrowser(), normalizeEstacion() (+8 more)

### Community 101 - "systemHardeningAudit.test.js"
Cohesion: 0.11
Nodes (13): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, http, { isSafeAgyTargetPath }, jwt (+5 more)

### Community 102 - "WorkspaceTabViewport.jsx"
Cohesion: 0.27
Nodes (7): LoadingFallback(), SplitPaneFrame(), SplitScreenPicker(), WorkspaceTabViewport(), getRouteElement(), TabActivityContext, TabActivityProvider()

### Community 103 - "telegram.js"
Cohesion: 0.08
Nodes (17): {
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
}, { getDb, getExternalDb } (+9 more)

### Community 104 - "tutorials/index.js"
Cohesion: 0.27
Nodes (6): BANCOS_TUTORIALS, FLUJOS_MAESTROS_TUTORIALS, ALL_TUTORIALS, DIFFICULTY_STYLES, TUTORIAL_CATEGORIES, OPERACIONES_TUTORIALS

### Community 105 - "errorDiagnostics.js"
Cohesion: 0.13
Nodes (10): ErrorBoundary, clearErrorLogs(), copyDiagnosticToClipboard(), errorLogBuffer, generateDiagnosticReport(), getRecentErrorLogs(), recordApiError(), recordDiagnosticLog() (+2 more)

### Community 106 - "dgehmService.js"
Cohesion: 0.31
Nodes (6): cleanNum(), fetchDgehmPrices(), fs, normalizeName(), path, syncDgehmWithDatabase()

### Community 107 - "deploy.js"
Cohesion: 0.25
Nodes (6): { execSync }, path, parts, pkg, pkgPath, { readFileSync }

### Community 108 - "getExternalDb"
Cohesion: 0.18
Nodes (11): getExternalDb(), initDB(), { getExternalDb }, up(), { getDb, getExternalDb }, up(), { getDb, getExternalDb }, up() (+3 more)

### Community 109 - "paymentNotifier.js"
Cohesion: 0.21
Nodes (14): buildPaymentEmailHtml(), cron, formatCurrency(), formatSpanishDate(), { getDb, getExternalDb }, getDuePayments(), initPaymentScheduler(), nodemailer (+6 more)

### Community 110 - "DashboardLayout.jsx"
Cohesion: 0.11
Nodes (23): createColorIcon(), ICON_ALIASES, bundledCollections, allNavCategories, bancosMenu, bancosReportes, catalogItems, configuracionMenu (+15 more)

### Community 111 - "ConsultaPedidos.jsx"
Cohesion: 0.25
Nodes (14): calculateOrderCost(), ConsultaPedidoDetailModal(), formatCurrency(), formatNumber(), OrderStatusBadge(), ConsultaPedidoReceiveModal(), formatCurrency(), formatNumber() (+6 more)

### Community 112 - "App.jsx"
Cohesion: 0.15
Nodes (21): Frontend Conventions, App(), DashboardLayout, Login, PermissionRoute(), ProtectedRoute(), ConfirmProvider(), formatTimeAgo() (+13 more)

### Community 113 - "CentroTutoriales.jsx"
Cohesion: 0.46
Nodes (7): getCategoryMeta(), CentroTutoriales(), getProgressStorageKey(), getTutorialGallery(), loadImageAsJpegDataUrl(), loadSavedProgress(), QUICK_SCENARIOS

### Community 114 - "AGENTS.md"
Cohesion: 0.07
Nodes (26): 1. Arquitectura de Dos Servidores y Cero Afectación a Producción, 2. Integración con Graphify (`Graphify-Labs/graphify`), 3. Grupo de Subagentes Especializados, 4. Nuevas Funciones y Endpoints en Backend (API Gateway para Agentes IA), 5. Nuevas Pantallas Proyectadas en Frontend (SIPE Admin), 6. Catálogo de Actividades Automatizadas en n8n y Servidor de Automatizaciones, Bitácora (Audit Log), Commands (+18 more)

### Community 115 - "bancosBloquesABC.test.js"
Cohesion: 0.13
Nodes (12): assert, {
    computeAccountsReconciliationSummaryBatch
}, dbModule, { describe, it, before, after, beforeEach }, express, fs, { getAuditoriaDineroEnTransito }, http (+4 more)

### Community 116 - "transferenciasInternas.test.js"
Cohesion: 0.17
Nodes (10): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, http, jwt, { JWT_SECRET, invalidateUserAuthCache, restoreUser } (+2 more)

### Community 117 - "handleAiQuery"
Cohesion: 0.29
Nodes (8): buildFallbackConsolidadoVentas(), getConsolidadoVentasSafe(), getIsoDate(), getPreciosCompetenciaSafe(), handleAiQuery(), handleSolarAndelsaDashboard(), stripHtmlToText(), userHasAnyPerm()

### Community 118 - "WorkspaceTabsBar.jsx"
Cohesion: 0.80
Nodes (3): TabBarOptionsMenu(), TabContextMenu(), WorkspaceTabsBar()

### Community 119 - "getDb"
Cohesion: 0.67
Nodes (3): getDb(), getGraphifyStatsSafe(), handleAgentsControlCenter()

### Community 120 - "consultasCierresRoutes.js"
Cohesion: 0.20
Nodes (13): { authenticateToken, requirePermission }, {
    cierreViewPerms,
    getCleanStationName,
    getCleanTiendaName,
    saasBranchMap,
    branchToEmpId,
    normalizeSaasBranchId,
    OFFICIAL_ESTACIONES,
    isGenericDescription,
    formatYMD,
    computeSaasStoreShiftMetrics
}, dbModule, { generateWithGeminiFallback }, getAccountingDb(), getExternalDb(), registerConsultasCierresRoutes(), { sendSafeError } (+5 more)

### Community 121 - "telegramTextAndDates.js"
Cohesion: 0.17
Nodes (14): BANK_NAME_MAP, EL_SALVADOR_DATE_FMT, escapeRegex(), formatYMD(), KNOWN_ACCOUNT_HOLDERS, KNOWN_BANKS, KNOWN_FUELS, KNOWN_STATIONS (+6 more)

### Community 122 - "finanzas.js"
Cohesion: 0.12
Nodes (11): { authenticateToken, requirePermission }, express, finanzasCatalogosPerms, { generateWithGeminiFallback }, { getDb, withTransaction }, mantenimientoViewPerms, prestamosViewPerms, proyectosViewPerms (+3 more)

### Community 123 - "middleware/auth.js"
Cohesion: 0.03
Nodes (74): getDbIfReady(), authenticateToken(), deletedUsers, fetchLiveUserAuthState(), isUserRevoked(), jwt, resolveLiveUserAuthState(), revokedUsers (+66 more)

### Community 124 - "operationalAuditService.js"
Cohesion: 0.16
Nodes (18): { branchToEmpId, formatYMD, normalizeSaasBranchId }, { buildMonthLikePatterns, parseBankDateDmyToIso }, dbModule, getAccountingDb(), getAuditoriaDineroEnTransito(), getDb(), { getElSalvadorTodayYMD, addDaysYMD }, getExternalDb() (+10 more)

### Community 125 - "read_and_send_dgehm.js"
Cohesion: 0.30
Nodes (14): cleanNum(), formatIsoToDgehmDate(), httpRequest(), https, loadMysql2(), main(), matchStations(), normExact() (+6 more)

### Community 126 - "telegramVisionAndPdf.test.js"
Cohesion: 0.15
Nodes (6): {
    analyzeTelegramImageReceipt,
    verifyReceiptInBankMovements,
    formatReceiptAnalysisMessage,
    generateExecutiveReportPdf,
    sendTelegramDocument,
    handleIncomingMessage,
    handleCallbackQuery
}, assert, axios, consultasModule, dbModule, { describe, it, beforeEach, afterEach }

### Community 127 - "FinanzasInversiones.jsx"
Cohesion: 0.55
Nodes (9): FinanzasInversiones(), calculateBCRatio(), calculateDiscountedPayback(), calculateIRR(), calculateNPV(), calculatePayback(), calculateROI(), calculateTCO() (+1 more)

### Community 128 - "consultaPedidos.js"
Cohesion: 0.22
Nodes (9): { authenticateToken, requirePermission }, consultaPedidosPerms, express, { getExternalDb }, loadStationsList(), OFFICIAL_STATIONS, resolveStationName(), router (+1 more)

### Community 129 - "processMorningAgendaDigest"
Cohesion: 0.29
Nodes (10): ensureMibotDigestTable(), formatDateOnlyDMY(), formatMibotPersonalMessage(), formatMoney(), formatUserPersonalMibotInbox(), getDb(), getExternalDb(), initMibotScheduler() (+2 more)

### Community 130 - "createMibotProgramacion"
Cohesion: 0.52
Nodes (7): checkLinkedPaymentStatus(), createMibotProgramacion(), dispatchMibotProgramacion(), emitMibotSystemNotifications(), loadTaskMediaForMibot(), parseAttachmentIdsJson(), resolveRecipientDisplayName()

### Community 131 - "fuelIntelligence.js"
Cohesion: 0.33
Nodes (11): formatYMD(), { branchToEmpId, formatYMD }, calcularSimuladorDGEHM(), dbModule, getAccountingDb(), getAuditoriaMermas(), getDb(), { getElSalvadorTodayYMD, addDaysYMD } (+3 more)

### Community 132 - "agregar_nuevo_modulo.md"
Cohesion: 0.50
Nodes (3): 1. Definir el Módulo en `navigation.js`, 2. ¡CRÍTICO! Registrar en `allNavCategories`, 3. Registrar las Rutas en `App.jsx`

### Community 133 - "useWorkspaceTabShortcuts.js"
Cohesion: 0.83
Nodes (3): hasBlockingDialogOpen(), isTypingTarget(), useWorkspaceTabShortcuts()

### Community 138 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, bump, dev, lint, preview

### Community 139 - "ticketDiagnostics.js"
Cohesion: 0.53
Nodes (5): initTicketDiagnosticsCollector(), pushBounded(), recordNetworkErrorForTicket(), safeStringify(), state

### Community 140 - "devDependencies"
Cohesion: 0.67
Nodes (3): devDependencies, eslint, nodemon

## Knowledge Gaps
- **22 isolated node(s):** `axios`, `axios-cookiejar-support`, `tough-cookie`, `eslint`, `nodemon` (+17 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1601 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `useToast` to `ConciliacionBancaria.jsx`, `lazyPages.js`, `frontend/package.json`, `useWorkspaceTabShortcuts.js`, `DesignerView.jsx`, `ReportPreviewModal`, `FinanzasPrestamos.jsx`, `Modal`, `themeUtils.js`, `Cheques.jsx`, `FinanzasCrecimiento.jsx`, `WorkspaceTabViewport.jsx`, `errorDiagnostics.js`, `DashboardLayout.jsx`, `ConsultaPedidos.jsx`, `App.jsx`, `CentroTutoriales.jsx`, `WorkspaceTabsBar.jsx`, `FinanzasInversiones.jsx`?**
  _High betweenness centrality (0.025) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `useToast()` (e.g. with `Frontend Conventions` and `Regla obligatoria para NUEVAS pantallas (no opcional)`) actually correct?**
  _`useToast()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `axios`, `axios-cookiejar-support`, `tough-cookie` to the rest of the system?**
  _22 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `ConciliacionBancaria.jsx` be split into smaller, more focused modules?**
  _Cohesion score 0.1455026455026455 - nodes in this community are weakly interconnected._
- **Why does `express` connect `middleware/auth.js` to `consultaPedidos.js`, `server.js`, `operaciones.js`, `inteligencia.js`, `githubChanges.js`, `backend/package.json`, `bankStatementParserService.js`, `bancos.js`, `bancosP0Remediation.test.js`, `config.js`, `conciliacion.js`, `m5Carryovers.test.js`, `ai.js`, `controlPagosCapturas.test.js`, `e2eHarness.helper.js`, `consultasCompetenciaRoutes.js`, `requirePermission`, `bancosM1B.test.js`, `tareasAttachments.test.js`, `tasks.js`, `bancosIntegrityService.js`, `consultas.js`, `onedrive.js`, `systemHardeningAudit.test.js`, `telegram.js`, `bancosBloquesABC.test.js`, `transferenciasInternas.test.js`, `finanzas.js`?**
  _High betweenness centrality (0.024) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `handleSmartNaturalLanguageQuery()` (e.g. with `telegramBotService.js` and `noReplyKeyboardFn()`) actually correct?**
  _`handleSmartNaturalLanguageQuery()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `lazyPages.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0633879781420765 - nodes in this community are weakly interconnected._