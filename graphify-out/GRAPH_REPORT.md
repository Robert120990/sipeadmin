# Graph Report - SIPEOFI  (2026-12-12)

## Corpus Check
- 402 files · ~1,189,053 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: (none) 3, .example 2, .bat 2)

## Summary
- 4241 nodes · 12200 edges · 142 communities (134 shown, 8 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 870 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `71468233`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- telegramImprovementsAB.test.js
- lazyPages.js
- telegramBot.test.js
- frontend/package.json
- server.js
- operaciones.js
- telegramExecutiveSuite.test.js
- infraObservabilityAndMigrations.test.js
- telegramCompetencia.test.js
- ref_node_assert
- Cheques.jsx
- ticketService.js
- react
- tier1_features.e2e.js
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
- conceptos.js
- getDateStr
- ReportPreviewModal
- ticketTelegramAgyService.js
- consultasCxcRoutes.js
- businessGrowthAgyService.js
- autoSyncScheduler.js
- Modal
- scripts
- telegramFeedbackAndContextService.js
- handleSmartNaturalLanguageQuery
- stationDiscrepancyAuditService.js
- conciliacion.js
- jsonwebtoken
- scripts
- telegramAuditorService.js
- telegramTextAndDates.js
- dependencies
- tier5_adversarial.e2e.js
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
- ref_node_path
- fix_inverted_legacy_movimientos.js
- getDb
- migrate-bancos.js
- e2eHarness.helper.js
- conceptosPredictivos.test.js
- db.js
- middleware/auth.js
- operationalRobustness.test.js
- cheques.js
- bancosM1B.test.js
- paymentNotifier.js
- telegramAgentSentinelCD.test.js
- sync_portal_pedidos.sh
- consultasAnticiposRoutes.js
- ConciliacionBancaria.jsx
- securityAndAuditFixes.test.js
- controlPagosCapturas.test.js
- telegramGeminiService.js
- sync_dgehm_precios.sh
- conceptosPredictivosService.js
- consultaPedidos.js
- themeUtils.js
- andelsaTelegramBot.test.js
- sysSaasService.js
- cierreContable.js
- conversationalAiService.js
- tasks.js
- telegramSentinelService.js
- telegramPerformance.test.js
- ref_path
- useToast
- bancosIntegrityService.js
- consultas.js
- ConceptoAutocomplete.jsx
- sync-dgehm-direct.js
- ConsultaPedidos.jsx
- cierreContableService.js
- stationDiscrepancyAudit.test.js
- localLlmFallbackService.js
- energyLatamService.js
- config.js
- salesHourlyService.js
- bancosBloquesABC.test.js
- tutorials/index.js
- uploadSigner.js
- backend/utils/pedidoDurationUtils.js
- bancosP0Remediation.test.js
- src/utils/pedidoDurationUtils.js
- birthdayNotifier.js
- DashboardLayout.jsx
- telegramAdvancedCapabilities.test.js
- formatDateDMY
- admTicketsValidation.test.js
- AGENTS.md
- deploy.js
- systemHardeningAudit.test.js
- telegramProductivityService.js
- consultasCierresRoutes.js
- integracionMysqlCore.test.js
- authorization.test.js
- cierreContable.test.js
- finanzas.js
- sendSafeError
- operationalAuditService.js
- tickets.js
- gracefulShutdown
- onedrive.js
- bundledIcons.js
- getElSalvadorTodayYMD
- telegramAlerts.test.js
- ControlNAS.jsx
- operationalIntelligenceV2.test.js
- architectureAndContracts.test.js
- middleware/bitacora.js
- consultasVentasResumenService.js
- telegramVoice.test.js
- scripts
- agregar_nuevo_modulo.md
- getDb

## God Nodes (most connected - your core abstractions)
1. `useToast()` - 153 edges
2. `react` - 130 edges
3. `handleSmartNaturalLanguageQuery()` - 114 edges
4. `handleIncomingMessage()` - 111 edges
5. `lucide-react` - 107 edges
6. `Modal()` - 104 edges
7. `escapeHtml()` - 91 edges
8. `ReportPreviewModal()` - 80 edges
9. `api` - 73 edges
10. `moneyFmt()` - 72 edges

## Surprising Connections (you probably didn't know these)
- `4. Nuevas Funciones y Endpoints en Backend (API Gateway para Agentes IA)` --references--> `getUserEffectivePermissions()`  [INFERRED]
  AGENTS.md → backend/services/telegramBotService.js
- `3. Registrar las Rutas en `App.jsx`` --references--> `PermissionRoute()`  [INFERRED]
  .agents/workflows/agregar_nuevo_modulo.md → frontend/src/App.jsx
- `Vista Previa de Reportes e Impresiones (`ReportPreviewModal`)` --references--> `ReportPreviewModal()`  [INFERRED]
  AGENTS.md → frontend/src/components/ReportPreviewModal.jsx
- `Bitácora (Audit Log)` --references--> `authenticateToken()`  [INFERRED]
  AGENTS.md → backend/middleware/auth.js
- `🔒 Seguridad y Control de Acceso` --references--> `requirePermission()`  [INFERRED]
  README.md → backend/middleware/auth.js

## Import Cycles
- None detected.

## Communities (142 total, 8 thin omitted)

### Community 0 - "telegramImprovementsAB.test.js"
Cohesion: 0.09
Nodes (28): canUserApproveBankReapertura(), cLabel(), dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, getChequesVencidosData(), getDb(), getPendingReaperturasData(), { getRealtimeIo } (+20 more)

### Community 1 - "lazyPages.js"
Cohesion: 0.06
Nodes (61): ADMIN_ROLE_NAMES, DASHBOARD_ROUTES, ROUTE_BY_FULL_PATH, AsistenteIA, BackupDBCheck, Bitacora, Carriers, CentroTutoriales (+53 more)

### Community 2 - "telegramBot.test.js"
Cohesion: 0.08
Nodes (3): assert, { describe, it }, {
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
Nodes (65): aiLimiter, aiRoutes, allowedOrigins, apiLimiter, app, { authenticateToken, requireRole, requirePermission, isAdminUser, JWT_SECRET, isUserRevoked, resolveLiveUserAuthState }, authRoutes, { autoLogMiddleware } (+57 more)

### Community 5 - "operaciones.js"
Cohesion: 0.05
Nodes (48): withTransaction(), addDaysYMD(), authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, buildCompactPresetValue(), buildEstacionFilterClause(), calculateHasMore(), compactBankCode() (+40 more)

### Community 6 - "telegramExecutiveSuite.test.js"
Cohesion: 0.06
Nodes (47): getUserEffectivePermissions(), buildApprovalCardMarkup(), canUserApproveFinancialOp(), createAndNotifyApprovalRequest(), dbModule, ensureApprovalsSchema(), ensuredApprovalPools, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
} (+39 more)

### Community 7 - "infraObservabilityAndMigrations.test.js"
Cohesion: 0.08
Nodes (27): { logger }, ORDERED_MIGRATIONS, runMigrations(), { CONCEPTOS_SUGERIDOS }, assert, { CONCEPTOS_SUGERIDOS }, createMockRes(), { describe, it, beforeEach, afterEach } (+19 more)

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
Nodes (28): assert, { describe, it }, assert, { describe, it }, assert, { describe, it }, salesHourlyService, solarEnergyService (+20 more)

### Community 10 - "Cheques.jsx"
Cohesion: 0.16
Nodes (22): CalibrationDialog(), CheckPdfService, DesignerService, Cheques(), formatSvDateTime(), getPeriodoDates(), getSvTodayYMD(), makeIdempotencyKey() (+14 more)

### Community 11 - "ticketService.js"
Cohesion: 0.07
Nodes (66): acknowledgeResolution(), addTicketMessage(), AGY_MODEL_ALIASES, approveAndGeneratePlan(), autoTriageTicketsForAi(), AVAILABLE_AGY_MODELS, buildAgyPlanApprovalKeyboard(), buildAiPromptPackage() (+58 more)

### Community 12 - "react"
Cohesion: 0.04
Nodes (66): ErrorBoundary, LoadingFallback(), PRIORITIES, QuickTicketModal(), TYPES, COLORS, drawShape(), ScreenshotAnnotatorModal() (+58 more)

### Community 13 - "tier1_features.e2e.js"
Cohesion: 0.07
Nodes (31): makeLargeString(), makeSizedValidWebpDataUrl(), VALID_JPEG_BUFFER, VALID_PDF_BUFFER, VALID_PNG_BUFFER, VALID_WEBP_BUFFER, withMockBrowserDomForCompressor(), assert (+23 more)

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
Cohesion: 0.11
Nodes (40): getAccountingDb(), withRetry(), handleDesconciliarCruce(), emitBankUpdate(), isDateInClosedPeriod(), recordBankAudit(), anularPagoPlanilla(), drawReciboSection() (+32 more)

### Community 19 - "backend/package.json"
Cohesion: 0.09
Nodes (26): author, description, devDependencies, eslint, nodemon, axios, eslint, keywords (+18 more)

### Community 20 - "recordatoriosPagosService.js"
Cohesion: 0.09
Nodes (44): normalizeIncomingReceipts(), getActiveMibotCountsByVencimientos(), BANK_RECONCILIABLE_METHODS, buildLegacyFormaPagoSummary(), computePaymentBalance(), crypto, DEFAULT_CASH_SOURCES, detectNativeTablesState() (+36 more)

### Community 21 - "5. Resumen de Módulos y Tablas Principales"
Cohesion: 0.06
Nodes (30): 1. Información General de Conexión, 2. Arquitectura Multi-Tenant (Regla Crítica), 3.1. `account_types` (Tipos de Cuenta - Global), 3.2. `entry_types` (Tipos de Partida Contable - Global), 3.3. `chart_of_accounts` (Catálogo de Cuentas Contables), 3.4. `accounting_entries` (Cabecera de Partidas Contables), 3.5. `accounting_entry_lines` (Líneas de Partida Contable), 3.6. `accounting_entry_correlativos` (Control de Correlativos) (+22 more)

### Community 22 - "bankStatementParserService.js"
Cohesion: 0.05
Nodes (66): BASE_CONCEPTOS, buildSeedConceptos(), { CONCEPTOS_SUGERIDOS }, normalizeConceptDescription(), SEED_CONCEPTOS, ALLOWED_STATEMENT_MIMES, analyzeRegexAstForRedos(), applyClassificationRules() (+58 more)

### Community 23 - "bancos.js"
Cohesion: 0.06
Nodes (40): { authenticateToken, requirePermission }, bancosViewPerms, chequerasManagePerms, chequerasViewPerms, cleanupPendingIdempotency(), crypto, cuentasManagePerms, deleteMovementReceiptFileIfUnreferenced() (+32 more)

### Community 24 - "backup-db.js"
Cohesion: 0.17
Nodes (13): BACKUP_DIR, dotenv, executeBackup(), fallbackNodeDump(), fs, getTimestamp(), mysql, path (+5 more)

### Community 25 - "ref_fs"
Cohesion: 0.11
Nodes (12): fs, path, puppeteer, __dirname, parts, pkg, pkgPath, APP_BUILD_ID (+4 more)

### Community 26 - "generate-icons.cjs"
Cohesion: 0.12
Nodes (25): blendOver(), C_BLUE, C_CYAN, C_ICE, C_NAVY, C_SPARK, C_WHITE, chunk() (+17 more)

### Community 27 - "conceptos.js"
Cohesion: 0.11
Nodes (17): { authenticateToken, requirePermission }, conceptosManagePerms, conceptosUsePerms, conceptosViewPerms, createConceptoSchema, express, { getDb, withTransaction }, idParamSchema (+9 more)

### Community 28 - "getDateStr"
Cohesion: 0.08
Nodes (58): buildLiveProjectContext(), buildWeeklyExecutiveDossierPayload(), {
    BANK_NAME_MAP,
    escapeHtml,
    getDateStr,
    normalizeText,
    SPANISH_MONTH_NAMES,
    KNOWN_STATIONS,
    findStationById,
    findFuelByKey
}, buildLocalAccountBalances(), calcPriceDiff(), { computeAccountsReconciliationSummaryBatch, round2 }, dbModule, extractCompetitorBrand() (+50 more)

### Community 29 - "ReportPreviewModal"
Cohesion: 0.07
Nodes (73): CalendarGrid(), DAYS, getStatusColor(), MONTHS, ReportPreviewModal(), AsistenteIA(), buildStructuredFallbackByIntent(), detectClientIntent() (+65 more)

### Community 30 - "ticketTelegramAgyService.js"
Cohesion: 0.15
Nodes (33): buildAgyReviewBranchName(), buildBranchReviewKeyboard(), buildCurrentKeyboardForTicket(), buildModelPickerKeyboard(), buildPlanApprovalKeyboard(), buildRetryExecutionKeyboard(), buildTicketActionKeyboard(), discardAgyReviewBranchOnServer() (+25 more)

### Community 31 - "consultasCxcRoutes.js"
Cohesion: 0.07
Nodes (48): { authenticateToken, requirePermission }, { cxcViewPerms }, dbModule, express, getAccountingDb(), { getElSalvadorTodayYMD }, requireAccountingPool(), router (+40 more)

### Community 32 - "businessGrowthAgyService.js"
Cohesion: 0.12
Nodes (33): applyFlexibleTextEdit(), autoBuildKnowledgeFromEcosystem(), calculatePMT(), dbModule, detectLocalAgyBinary(), emitCrecimientoAgySocket(), ensureCrecimientoSchema(), { execFileSync, spawn } (+25 more)

### Community 33 - "autoSyncScheduler.js"
Cohesion: 0.15
Nodes (14): AUTO_SYNC_FORMATTED_HOURS, AUTO_SYNC_HOURS, cron, energyLatamService, executeAutoSyncCycle(), getAutoSyncStatus(), initAutoSyncScheduler(), lastSyncMetadata (+6 more)

### Community 34 - "Modal"
Cohesion: 0.08
Nodes (58): 4. Modales de Creación y Edición de Registros, Reglas para Formularios:, EMPTY_FORM, TIPO_BADGE_META, ConfirmContext, useConfirm(), ControlPagosModal(), formatDateShort() (+50 more)

### Community 35 - "scripts"
Cohesion: 0.20
Nodes (9): name, private, scripts, build, build:all, deploy, lint, test (+1 more)

### Community 36 - "telegramFeedbackAndContextService.js"
Cohesion: 0.07
Nodes (50): { auditStationCloseoutsAndRemesas }, broadcastCustomAlert(), broadcastDiscrepancyAlerts(), dbModule, {
    escapeHtml,
    moneyFmt,
    numFmt,
    toDisplayDate,
    getDateStr,
    parseUserDate,
    resolveStationId
}, fetchAuthorizedAlertUsers(), formatDiscrepancyAlertMessage(), { getConsolidadoVentas } (+42 more)

### Community 37 - "handleSmartNaturalLanguageQuery"
Cohesion: 0.09
Nodes (85): formatStationDiscrepancyAuditMessage(), getStationAuditInlineMarkup(), formatChequesVencidosMessage(), formatPendingReaperturasMessage(), getAccountingDb(), getExternalDb(), handleCallbackQuery(), handleIncomingMessage() (+77 more)

### Community 38 - "stationDiscrepancyAuditService.js"
Cohesion: 0.15
Nodes (22): auditStationCloseoutsAndRemesas(), buildAlertEntriesFromAudit(), buildMonthLikePatterns(), cron, dbModule, ensuredAuditPools, ensureDiscrepancyAlertSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr,
    shiftDate
} (+14 more)

### Community 39 - "conciliacion.js"
Cohesion: 0.04
Nodes (73): { authenticateToken, requirePermission }, { authenticateToken, requirePermission }, dbModule, { ensureRecordatoriosPagosTables }, express, { getElSalvadorTodayYMD }, {
    round2,
    parseStrictPositiveAmount,
    parseStrictDBDate,
    computeMovementFingerprint,
    isDateInClosedPeriod,
    recordBankAudit,
    emitBankUpdate
}, router (+65 more)

### Community 40 - "jsonwebtoken"
Cohesion: 0.04
Nodes (39): aiRouter, assert, axios, { describe, it, beforeEach, afterEach }, jwt, { JWT_SECRET }, assert, dbModule (+31 more)

### Community 41 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, backup:db, dev, lint, migrate:bancos, start, sync:dgehm, test

### Community 42 - "telegramAuditorService.js"
Cohesion: 0.14
Nodes (28): askConversationalAgent(), activeUsers, checkDatabasesHealth(), checkFeedbackMetrics(), clearErrors(), errorBuffer, formatDiagnosticsMessage(), getActiveUsersCount() (+20 more)

### Community 43 - "telegramTextAndDates.js"
Cohesion: 0.08
Nodes (45): analyzeNegativeFeedbackBatch(), classifyNegativeFeedback(), detectIntentInfo(), buildCandidateSearchTokens(), cleanExtractedTitle(), extractDateAndTimeFromSpanish(), {
    getElSalvadorNowSql,
    addMinutesToSvSql
}, inferPriority() (+37 more)

### Community 44 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, axios, html2canvas, @iconify/react, jspdf, jspdf-autotable, konva, lucide-react (+7 more)

### Community 45 - "tier5_adversarial.e2e.js"
Cohesion: 0.07
Nodes (19): UPLOADS_DIR, makeSizedValidPdfDataUrl(), assert, { createE2eHarness }, { describe, it, before, after, beforeEach }, FRONTEND_ROOT, fs, path (+11 more)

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

### Community 50 - "sw.js"
Cohesion: 0.67
Nodes (3): cacheFirstWithRevalidate(), getActiveCacheName(), HAS_STAMPED_BUILD

### Community 54 - "ai.js"
Cohesion: 0.05
Nodes (36): AI_SCHEMA_PERMS, authenticateAiRequest(), { authenticateToken, requirePermission, isAdminUser }, buildFallbackConsolidadoVentas(), cachedGraphifyStats, conversationalAiService, crypto, dbModule (+28 more)

### Community 55 - "Estándares del Backend - SIPE Admin"
Cohesion: 0.29
Nodes (6): 1. Estructura de Archivos, 2. Creación de Nuevos Módulos, 3. Manejo de Errores, 4. WebSockets, 5. Base de Datos Externa, Estándares del Backend - SIPE Admin

### Community 56 - "telegramBotService.js"
Cohesion: 0.03
Nodes (98): {
    analyzeNegativeFeedbackBatch,
    generateImprovedResponseForFeedback
}, { authenticateToken, requirePermission }, crypto, {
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
    isDuplicateTelegramUpdate,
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
}, { getDb, getExternalDb }, {
    getHealthDiagnostics,
    getErrors,
    clearErrors
} (+90 more)

### Community 57 - "Reglas de Git, Commits y Sincronización Remota"
Cohesion: 0.40
Nodes (4): 1. Verificación y Sincronización Previa a cualquier Push, 2. Commits Atómicos, 3. Mensajes de Commit Estrictamente en Español, Reglas de Git, Commits y Sincronización Remota

### Community 58 - "devDependencies"
Cohesion: 0.17
Nodes (12): devDependencies, eslint, eslint-plugin-react, eslint-plugin-react-hooks, eslint-plugin-react-refresh, @iconify-json/flat-color-icons, @iconify-json/fluent-color, @iconify-json/fluent-emoji-flat (+4 more)

### Community 60 - "ref_node_path"
Cohesion: 0.12
Nodes (11): assert, {
    computeAccountReconciliationSummary,
    computeAccountsReconciliationSummaryBatch
}, crypto, { describe, it, after }, { initDB, getDb, withTransaction, closeAllPools }, path, assert, { describe, it } (+3 more)

### Community 61 - "fix_inverted_legacy_movimientos.js"
Cohesion: 0.12
Nodes (24): buildBackupTableName(), buildDbConfigFromEnv(), buildRollbackSql(), buildSqlFilters(), classifyMovementForSignFix(), DEFAULT_INFLOW_CODES, DEFAULT_OUTFLOW_CODES, main() (+16 more)

### Community 62 - "getDb"
Cohesion: 0.18
Nodes (23): getDb(), buildEnterpriseGrowthSnapshot(), dbModule, runInitialServiceSeeds(), { seedInitialPortalOrders }, { seedSolarEnergyData }, seedInitialPortalOrders(), calcularRegistroDiarioAnalitico() (+15 more)

### Community 63 - "migrate-bancos.js"
Cohesion: 0.16
Nodes (20): { computeMovementFingerprint, round2 }, ensureMainSchema(), { getElSalvadorTodayYMD }, { initDB, getDb, getExternalDb, withTransaction, closeAllPools }, insertInBatches(), isValidCalendarDate(), migrateBanks(), { normalizeConceptText } (+12 more)

### Community 64 - "e2eHarness.helper.js"
Cohesion: 0.13
Nodes (19): BACKEND_ROOT, createE2eHarness(), {
    createSocketIoSpy,
    createTelegramAxiosSpy,
    createGeminiSdkSpy
}, { createUnifiedMockDb }, dbModule, express, fs, http (+11 more)

### Community 65 - "conceptosPredictivos.test.js"
Cohesion: 0.16
Nodes (19): validateAndNormalizeReglaPayload(), validateClassificationRulePattern(), matchClassificationRule(), createConcepto(), deactivateConcepto(), getNextCodigo(), listConceptos(), normalizeConceptText() (+11 more)

### Community 66 - "db.js"
Cohesion: 0.10
Nodes (23): closeAllPools(), closeExternalPools(), configCache, dbConfig, dotenv, externalPools, fetchCachedExternalConfig(), { generateAgentToken } (+15 more)

### Community 67 - "middleware/auth.js"
Cohesion: 0.07
Nodes (39): getDbIfReady(), authenticateToken(), deletedUsers, fetchLiveUserAuthState(), invalidateRoleAuthCache(), invalidateUserAuthCache(), isUserRevoked(), jwt (+31 more)

### Community 68 - "operationalRobustness.test.js"
Cohesion: 0.11
Nodes (15): deleteReceiptFile(), assert, { closeExternalPools, closeAllPools }, { describe, it, afterEach }, fs, { getDateStr }, jwt, { JWT_SECRET } (+7 more)

### Community 69 - "cheques.js"
Cohesion: 0.09
Nodes (16): { authenticateToken, requirePermission }, { CHEQUE_APPROVAL_THRESHOLD_USD, createAndNotifyApprovalRequest }, chequeManagePerms, chequePrintPerms, chequeViewPerms, contadoPerms, crypto, cuentaResumenPerms (+8 more)

### Community 70 - "bancosM1B.test.js"
Cohesion: 0.11
Nodes (18): apiCall(), assert, { computeAccountReconciliationSummary }, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware } (+10 more)

### Community 71 - "paymentNotifier.js"
Cohesion: 0.15
Nodes (21): initBirthdayScheduler(), buildPaymentEmailHtml(), cron, formatCurrency(), formatSpanishDate(), { getDb, getExternalDb }, getDuePayments(), initPaymentScheduler() (+13 more)

### Community 72 - "telegramAgentSentinelCD.test.js"
Cohesion: 0.12
Nodes (15): ALLOWED_LOCAL_INTENTS, {
    ALLOWED_LOCAL_INTENTS,
    mapLocalLlmIntentToCommandText
}, assert, {
    buildLiveProjectContext,
    clearLiveContextCache,
    appendToHistory,
    hydrateConversationHistory,
    getFormattedHistory,
    clearConversation,
    askConversationalAgent
}, dbModule, {
    evaluateSentinelAlerts,
    formatSentinelMessage,
    getSentinelInlineMarkup,
    runBankSentinelChecks
}, {
    formatFlashEjecutivoTelegramMessage,
    getFlashInlineMarkup,
    formatHelpMessage
}, fs (+7 more)

### Community 74 - "consultasAnticiposRoutes.js"
Cohesion: 0.13
Nodes (13): { anticiposViewPerms }, { authenticateToken, requirePermission }, dbModule, express, getAccountingDb(), {
    getAnticiposCatalogs,
    getAnticiposBalancesReport,
    getAnticiposCustomerMovements
}, { getElSalvadorTodayYMD }, requireAccountingPool() (+5 more)

### Community 75 - "ConciliacionBancaria.jsx"
Cohesion: 0.06
Nodes (85): Regla obligatoria para NUEVAS pantallas (no opcional), CatalogoConceptosModal(), CierreContableModal(), getCuentaId(), getDefaultMonthStart(), AssignMovementModal(), ConciliacionSecondaryTabs(), DocumentDetailModal() (+77 more)

### Community 76 - "securityAndAuditFixes.test.js"
Cohesion: 0.11
Nodes (16): GEMINI_FALLBACK_MODELS, assert, { calcularEstadoPagoDte }, { computePaymentBalance }, dbModule, { describe, it }, fs, { GEMINI_FALLBACK_MODELS, isGeminiApiKeyInvalidError } (+8 more)

### Community 77 - "controlPagosCapturas.test.js"
Cohesion: 0.12
Nodes (13): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+5 more)

### Community 78 - "telegramGeminiService.js"
Cohesion: 0.12
Nodes (31): resolveAiClient(), getGeminiApiKey(), analyzePaymentReceiptWithAI(), askGeminiAssistant(), clearGeminiModelCooldowns(), dbModule, ensuredTelegramSchemaPools, ensureTelegramConfigSchema() (+23 more)

### Community 79 - "sync_dgehm_precios.sh"
Cohesion: 0.40
Nodes (4): PATH, sync_dgehm_precios.sh script, SIPE_ADMIN_URL, SYNC_API_KEY

### Community 80 - "conceptosPredictivosService.js"
Cohesion: 0.15
Nodes (22): ABBREVIATION_EXPANSIONS, buildReadableMotivo(), computeRecencyBonus(), computeSimilarityScore(), computeStatementMatchScore(), ENTITY_KEYWORDS, expandStatementTokens(), extractEntityTags() (+14 more)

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

### Community 84 - "sysSaasService.js"
Cohesion: 0.18
Nodes (22): clearSaasCache(), { getAccountingDb, getExternalDb, withRetry }, getAndelsaCostos(), getAndelsaCuentasPorCobrar(), getAndelsaFinanzasResumen(), getAndelsaInventarios(), getAndelsaVentasPorCliente(), getAndelsaVentasPorProducto() (+14 more)

### Community 85 - "cierreContable.js"
Cohesion: 0.11
Nodes (18): isPlainObject(), isValidCalendarDateString(), validateAndNormalizeField(), validateRequest(), { authenticateToken, requirePermission }, {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
}, cierreManagePerms, cierreViewPerms (+10 more)

### Community 86 - "conversationalAiService.js"
Cohesion: 0.13
Nodes (21): appendToHistory(), cleanExpiredSessions(), clearConversation(), clearLiveContextCache(), consultasModule, conversationHistory, dbModule, getActiveConversationsCount() (+13 more)

### Community 87 - "tasks.js"
Cohesion: 0.05
Nodes (43): { authenticateToken, requirePermission, isAdminUser }, canAccessTask(), canModifyAttachment(), createAndEmitNotification(), dbModule, {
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
}, ensureTaskAttachmentsTable(), express (+35 more)

### Community 88 - "telegramSentinelService.js"
Cohesion: 0.11
Nodes (29): { auditStationCloseoutsAndRemesas }, BANK_IN_APP_PERMS, BANK_SENTINEL_CATEGORY_LABELS, buildWindowDayMap(), cron, dbModule, dispatchBankInAppNotifications(), ensuredSentinelPools (+21 more)

### Community 89 - "telegramPerformance.test.js"
Cohesion: 0.10
Nodes (9): clearSolarCache(), solarMemoryCache, assert, axios, { describe, it, beforeEach, afterEach }, router, {
    saasMemoryCache,
    getCachedSaas,
    setCachedSaas,
    clearSaasCache
}, {
    sendChatAction,
    queryMemoryCache,
    getCachedQuery,
    setCachedQuery,
    clearQueryCache,
    setTelegramWebhook,
    deleteTelegramWebhook,
    getTelegramWebhookInfo
} (+1 more)

### Community 90 - "ref_path"
Cohesion: 0.10
Nodes (11): dbConfig, dotenv, mysql, path, mysql, path, mysql, path (+3 more)

### Community 91 - "useToast"
Cohesion: 0.12
Nodes (28): SafeMarkdownView(), SipeBrandLogo(), AGENT_PLATFORMS, AI_EXECUTION_MODES, TicketAiBundleModal(), ToastContext, useToast(), ConciliacionEfectivoCard() (+20 more)

### Community 92 - "bancosIntegrityService.js"
Cohesion: 0.05
Nodes (65): createUnifiedMockDb(), {
    parseStrictDBDate,
    computeMovementFingerprint
}, isAdminUser(), requireSchemaContextPerm(), handleCuentaResumen(), { authenticateToken, requirePermission }, dbModule, express (+57 more)

### Community 93 - "consultas.js"
Cohesion: 0.10
Nodes (31): { authenticateToken, requirePermission }, { buildLatestPortalCostsMap, resolveFuelCostBreakdown }, dbModule, diffCalendarDaysYmd(), express, getAccountingDb(), getConsolidadoVentasData(), getCortesTiendaData() (+23 more)

### Community 94 - "ConceptoAutocomplete.jsx"
Cohesion: 0.17
Nodes (23): buildSourceBadge(), ConceptoAutocomplete(), HighlightedText(), normalizeSignoParam(), parsePositiveInt(), SOURCE_BADGE_STYLES, CruceAgrupadoModal(), buildCharMap() (+15 more)

### Community 95 - "sync-dgehm-direct.js"
Cohesion: 0.05
Nodes (65): { authenticateToken, requirePermission }, crypto, dbModule, express, getDb(), { getElSalvadorTodayYMD }, {
    getLatestCompetenciaRows,
    fetchLatestHistoryByStation,
    mergeSnapshotPreservingPrevious
}, {
    preciosEstacionViewPerms,
    preciosCompetenciaViewPerms
} (+57 more)

### Community 96 - "ConsultaPedidos.jsx"
Cohesion: 0.25
Nodes (14): calculateOrderCost(), ConsultaPedidoDetailModal(), formatCurrency(), formatNumber(), OrderStatusBadge(), ConsultaPedidoReceiveModal(), formatCurrency(), formatNumber() (+6 more)

### Community 97 - "cierreContableService.js"
Cohesion: 0.17
Nodes (23): normalizeMovementDirection(), buildPrePartidasPreview(), buildPrePartidasPreviewInternal(), contabilizarPrePartida(), createServiceError(), findSuggestedCodCtaFromCatalogo(), findSuggestedCodCtaFromRules(), generateCorrelativeNumPartida() (+15 more)

### Community 98 - "stationDiscrepancyAudit.test.js"
Cohesion: 0.15
Nodes (12): generarAnalisisDescuadre(), mapCierreRowConExplicacion(), branchToEmpId, assert, consultasRouter, { describe, it }, assert, {
    auditStationCloseoutsAndRemesas,
    formatStationDiscrepancyAuditMessage,
    runStationDiscrepancyAlertCheck
} (+4 more)

### Community 99 - "localLlmFallbackService.js"
Cohesion: 0.18
Nodes (15): generateGeminiContentWithFallback(), ALLOWED_STATION_IDS, checkLocalLlmHealth(), convertGeminiContentsToOllamaMessages(), generateWithLocalLlm(), { getElSalvadorNowParts }, getLocalLlmConfig(), hasNonTextGeminiParts() (+7 more)

### Community 100 - "energyLatamService.js"
Cohesion: 0.19
Nodes (17): checkPortalStatus(), cleanupStaleBrowserLocks(), fs, { getDb, withRetry }, getPortalCredentials(), isTransientPuppeteerError(), launchBrowser(), normalizeEstacion() (+9 more)

### Community 101 - "config.js"
Cohesion: 0.16
Nodes (12): { authenticateToken, requireRole }, dbModule, express, getDb(), invalidateConfigCache(), nodemailer, parseValidPort(), router (+4 more)

### Community 102 - "salesHourlyService.js"
Cohesion: 0.34
Nodes (12): compilarAnalisisHoras(), generarFallbackAnaliticoHoras(), { getAccountingDb, withRetry }, getFranjaCategoria(), getFranjaLabel(), getHorasPicoRango(), getHorasPicoVentas(), getVolumenDiarioEstimado() (+4 more)

### Community 103 - "bancosBloquesABC.test.js"
Cohesion: 0.13
Nodes (12): assert, {
    computeAccountsReconciliationSummaryBatch
}, dbModule, { describe, it, before, after, beforeEach }, express, fs, { getAuditoriaDineroEnTransito }, http (+4 more)

### Community 104 - "tutorials/index.js"
Cohesion: 0.27
Nodes (6): BANCOS_TUTORIALS, FLUJOS_MAESTROS_TUTORIALS, ALL_TUTORIALS, DIFFICULTY_STYLES, TUTORIAL_CATEGORIES, OPERACIONES_TUTORIALS

### Community 105 - "uploadSigner.js"
Cohesion: 0.27
Nodes (12): applyProtectedNoCacheHeaders(), { authenticateToken, requirePermission, JWT_SECRET }, BANCOS_UPLOAD_VIEW_PERMS, crypto, guardProtectedUploadsMiddleware(), normalizeUploadSubpath(), PROTECTED_DIR_PERMISSIONS, PROTECTED_UPLOAD_DIRS (+4 more)

### Community 106 - "backend/utils/pedidoDurationUtils.js"
Cohesion: 0.38
Nodes (9): extractHour24(), formatDurationDays(), isReadingDayCompleted(), normalizeYMD(), projectDurationEndDate(), roundDurationDays(), shiftYMD(), toDurationTenths() (+1 more)

### Community 107 - "bancosP0Remediation.test.js"
Cohesion: 0.05
Nodes (28): assert, CHECK_PDF_SERVICE_PATH, { describe, it, beforeEach, afterEach }, FRONTEND_PAGES_DIR, FRONTEND_UTILS_DIR, fs, path, assert (+20 more)

### Community 108 - "src/utils/pedidoDurationUtils.js"
Cohesion: 0.38
Nodes (9): extractHour24(), formatDurationDays(), isReadingDayCompleted(), normalizeYMD(), projectDurationEndDate(), roundDurationDays(), shiftYMD(), toDurationTenths() (+1 more)

### Community 109 - "birthdayNotifier.js"
Cohesion: 0.18
Nodes (14): buildBirthdayEmailHtml(), cron, dbModule, formatSpanishDate(), getAccountingDb(), getDb(), getTodaysBirthdays(), nodemailer (+6 more)

### Community 110 - "DashboardLayout.jsx"
Cohesion: 0.07
Nodes (42): Responsive / Mobile, ColorIcon(), createColorIcon(), ICON_ALIASES, CommandPalette(), TICKET_KEYWORDS, SidebarCollapsedFlyout(), TabBarOptionsMenu() (+34 more)

### Community 111 - "telegramAdvancedCapabilities.test.js"
Cohesion: 0.11
Nodes (6): assert, axios, consultasModule, dbModule, { describe, it, beforeEach, afterEach }, {
    transcribeTelegramVoice,
    userConversationContext,
    getUserConversationContext,
    setUserConversationContext,
    clearUserConversationContext,
    pendingAlertJustifications,
    getDiscrepancyInlineMarkup,
    formatDiscrepancyAlertMessage,
    formatFeedbackListMessage,
    handleIncomingMessage,
    handleCallbackQuery,
    parseNaturalLanguageQuery,
    parseSpanishPeriodOrDate,
    shiftDate,
    findStationById,
    findFuelByKey,
    broadcastDiscrepancyAlerts
}

### Community 112 - "formatDateDMY"
Cohesion: 0.07
Nodes (53): Frontend Conventions, App(), DashboardLayout, Login, PermissionRoute(), ProtectedRoute(), ConfirmProvider(), ESTRATEGIA_TABS (+45 more)

### Community 113 - "admTicketsValidation.test.js"
Cohesion: 0.19
Nodes (15): assert, dbModule, { describe, it, afterEach }, {
    extractInvoiceFuelCosts,
    buildLatestPortalCostsMap,
    resolveFuelCostBreakdown
}, { getHomeResumenInteligente }, path, { pathToFileURL }, buildBreakdownFromBase() (+7 more)

### Community 114 - "AGENTS.md"
Cohesion: 0.08
Nodes (23): 1. Arquitectura de Dos Servidores y Cero Afectación a Producción, 2. Integración con Graphify (`Graphify-Labs/graphify`), 3. Grupo de Subagentes Especializados, 4. Nuevas Funciones y Endpoints en Backend (API Gateway para Agentes IA), 5. Nuevas Pantallas Proyectadas en Frontend (SIPE Admin), 6. Catálogo de Actividades Automatizadas en n8n y Servidor de Automatizaciones, Bitácora (Audit Log), Commands (+15 more)

### Community 115 - "deploy.js"
Cohesion: 0.25
Nodes (6): { execSync }, path, parts, pkg, pkgPath, { readFileSync }

### Community 116 - "systemHardeningAudit.test.js"
Cohesion: 0.11
Nodes (13): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, http, { isSafeAgyTargetPath }, jwt (+5 more)

### Community 117 - "telegramProductivityService.js"
Cohesion: 0.04
Nodes (134): addMinutesToSvSql(), buildMibotInlineKeyboard(), canActorModifyProgramacion(), cancelMibotProgramacion(), checkLinkedPaymentStatus(), computeNextScheduleSql(), createMibotProgramacion(), cron (+126 more)

### Community 118 - "consultasCierresRoutes.js"
Cohesion: 0.24
Nodes (11): { authenticateToken, requirePermission }, {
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
}, dbModule, { generateWithGeminiFallback }, getAccountingDb(), getExternalDb(), registerConsultasCierresRoutes(), { sendSafeError } (+3 more)

### Community 119 - "integracionMysqlCore.test.js"
Cohesion: 0.29
Nodes (6): assert, {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
}, { describe, it, after }, {
    ensureRecordatoriosPagosTables,
    getNativeConsolidationStatus
}, { initDB, getDb, withTransaction, closeAllPools }, path

### Community 120 - "authorization.test.js"
Cohesion: 0.20
Nodes (5): assert, crypto, { describe, it }, { requirePermission }, { sendSafeError }

### Community 121 - "cierreContable.test.js"
Cohesion: 0.20
Nodes (6): assert, {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
}, cierreContableRouter, { describe, it }, {
    ensureRecordatoriosPagosTables,
    getNativeConsolidationStatus
}, EventEmitter

### Community 122 - "finanzas.js"
Cohesion: 0.06
Nodes (21): { authenticateToken, requirePermission }, calculatePMT(), {
    computeMovementFingerprint,
    isDateInClosedPeriod,
    summarizeChecksAging,
    recordBankAudit
}, dbModule, express, finanzasCatalogosPerms, { generateWithGeminiFallback }, { getElSalvadorTodayYMD, addDaysYMD, formatDateYMD } (+13 more)

### Community 123 - "sendSafeError"
Cohesion: 0.04
Nodes (59): requirePermission(), handleSchemaContext(), { authenticateToken, requirePermission }, bitacoraPerms, express, { getDb }, router, { sendSafeError } (+51 more)

### Community 124 - "operationalAuditService.js"
Cohesion: 0.16
Nodes (20): formatYMD(), { branchToEmpId, formatYMD, normalizeSaasBranchId }, { buildMonthLikePatterns, parseBankDateDmyToIso }, dbModule, getAccountingDb(), getAuditoriaDineroEnTransito(), getDb(), { getElSalvadorTodayYMD, addDaysYMD } (+12 more)

### Community 125 - "tickets.js"
Cohesion: 0.25
Nodes (8): { authenticateToken, isAdminUser }, canManageTickets(), express, getActorName(), isTicketOwner(), router, { sendSafeError }, ticketService

### Community 126 - "gracefulShutdown"
Cohesion: 0.38
Nodes (7): gracefulShutdown(), stopAutoSyncScheduler(), stopBirthdayScheduler(), stopMibotScheduler(), stopPaymentScheduler(), stopTicketRealtimeWatcher(), markSchedulerStopped()

### Community 127 - "onedrive.js"
Cohesion: 0.22
Nodes (12): { authenticateToken, requirePermission }, express, findLatestFile(), navigateIntoFolder(), parseDateFromFileName(), parseRelativeDate(), router, scrapeItems() (+4 more)

### Community 129 - "getElSalvadorTodayYMD"
Cohesion: 0.07
Nodes (53): {
    auditStationCloseoutsAndRemesas,
    runStationDiscrepancyAlertCheck
}, { authenticateToken, requirePermission }, express, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getFlashEjecutivo, enviarFlashPorEmail }, { getFlujoCajaProyectado }, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia } (+45 more)

### Community 132 - "telegramAlerts.test.js"
Cohesion: 0.15
Nodes (7): assert, axios, { describe, it, beforeEach, afterEach }, {
    formatDiscrepancyAlertMessage,
    broadcastDiscrepancyAlerts,
    broadcastCustomAlert
}, jwt, { JWT_SECRET }, telegramRouter

### Community 135 - "ControlNAS.jsx"
Cohesion: 0.15
Nodes (18): ConsultasPreciosCompetencia(), ControlNAS(), EMPTY_FORM, formatBytes(), formatDateTime(), formatDuration(), FREQUENCY_OPTIONS, getStatusBadgeMeta() (+10 more)

### Community 137 - "operationalIntelligenceV2.test.js"
Cohesion: 0.11
Nodes (22): OFFICIAL_ESTACIONES, saasBranchMap, { branchToEmpId, saasBranchMap, OFFICIAL_ESTACIONES }, dbModule, getAccountingDb(), getDb(), getElasticidadPreciosCompetencia(), { getElSalvadorTodayYMD, addDaysYMD } (+14 more)

### Community 139 - "architectureAndContracts.test.js"
Cohesion: 0.25
Nodes (7): assert, BACKEND_ROOT, collectJsFiles(), { describe, it }, dfs(), fs, path

### Community 140 - "middleware/bitacora.js"
Cohesion: 0.31
Nodes (6): autoLogMiddleware(), { getDb }, logAction(), sanitizeData(), assert, { describe, it }

### Community 141 - "consultasVentasResumenService.js"
Cohesion: 0.42
Nodes (10): getCleanStationName(), getCleanTiendaName(), dbModule, getAccountingDb(), {
    getCleanStationName,
    getCleanTiendaName,
    branchToEmpId,
    normalizeSaasBranchId,
    OFFICIAL_ESTACIONES
}, getComparativoAnualData(), getResumenMensualData(), getResumenRangoVentasData() (+2 more)

### Community 142 - "telegramVoice.test.js"
Cohesion: 0.25
Nodes (3): assert, { describe, it }, {
    sanitizeAudioMimeType,
    sanitizeGeminiApiKey,
    getGeminiApiKey,
    transcribeTelegramVoice
}

### Community 148 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, build, bump, dev, lint, preview, test

### Community 149 - "agregar_nuevo_modulo.md"
Cohesion: 0.50
Nodes (3): 1. Definir el Módulo en `navigation.js`, 2. ¡CRÍTICO! Registrar en `allNavCategories`, 3. Registrar las Rutas en `App.jsx`

### Community 151 - "getDb"
Cohesion: 0.67
Nodes (3): getDb(), getGraphifyStatsSafe(), handleAgentsControlCenter()

## Knowledge Gaps
- **22 isolated node(s):** `axios`, `axios-cookiejar-support`, `tough-cookie`, `eslint`, `nodemon` (+17 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1932 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `express` connect `sendSafeError` to `telegramImprovementsAB.test.js`, `getElSalvadorTodayYMD`, `server.js`, `operaciones.js`, `githubChanges.js`, `backend/package.json`, `bankStatementParserService.js`, `bancos.js`, `conceptos.js`, `consultasCxcRoutes.js`, `conciliacion.js`, `jsonwebtoken`, `ai.js`, `telegramBotService.js`, `e2eHarness.helper.js`, `middleware/auth.js`, `cheques.js`, `bancosM1B.test.js`, `consultasAnticiposRoutes.js`, `controlPagosCapturas.test.js`, `consultaPedidos.js`, `cierreContable.js`, `tasks.js`, `bancosIntegrityService.js`, `consultas.js`, `sync-dgehm-direct.js`, `config.js`, `bancosBloquesABC.test.js`, `bancosP0Remediation.test.js`, `systemHardeningAudit.test.js`, `finanzas.js`, `tickets.js`, `onedrive.js`?**
  _High betweenness centrality (0.032) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `useToast()` (e.g. with `Frontend Conventions` and `Regla obligatoria para NUEVAS pantallas (no opcional)`) actually correct?**
  _`useToast()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `axios`, `axios-cookiejar-support`, `tough-cookie` to the rest of the system?**
  _22 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `telegramImprovementsAB.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.08907563025210084 - nodes in this community are weakly interconnected._
- **Why does `react` connect `react` to `ConsultaPedidos.jsx`, `lazyPages.js`, `Modal`, `frontend/package.json`, `ControlNAS.jsx`, `Cheques.jsx`, `ConciliacionBancaria.jsx`, `DashboardLayout.jsx`, `formatDateDMY`, `themeUtils.js`, `useToast`, `ReportPreviewModal`, `ConceptoAutocomplete.jsx`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `handleSmartNaturalLanguageQuery()` (e.g. with `telegramBotService.js` and `noReplyKeyboardFn()`) actually correct?**
  _`handleSmartNaturalLanguageQuery()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `lazyPages.js` be split into smaller, more focused modules?**
  _Cohesion score 0.06001984126984127 - nodes in this community are weakly interconnected._