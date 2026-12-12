# Graph Report - SIPEOFI  (2026-12-12)

## Corpus Check
- 399 files · ~1,186,959 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: (none) 3, .example 2, .bat 2)

## Summary
- 4216 nodes · 12130 edges · 143 communities (135 shown, 8 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 863 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `bc5481f3`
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
- telegramControlPagosPay.test.js
- Cheques.jsx
- ticketService.js
- TicketContext.jsx
- tier4_workloads.e2e.js
- webhook-server.js
- dependencies
- githubChanges.js
- nasBackupService.js
- rhPlanillaService.js
- backend/package.json
- recordatoriosPagosService.js
- 5. Resumen de Módulos y Tablas Principales
- bancosM1C.test.js
- bancos.js
- backup-db.js
- ref_fs
- generate-icons.cjs
- conceptos.js
- telegramDataService.js
- date.js
- ticketTelegramAgyService.js
- consultasAnticiposRoutes.js
- businessGrowthAgyService.js
- autoSyncScheduler.js
- getDb
- scripts
- mibotNotifierService.js
- handleSmartNaturalLanguageQuery
- stationDiscrepancyAuditService.js
- conciliacion.js
- ref_node_assert
- scripts
- telegramAuditorService.js
- telegramTransportService.js
- dependencies
- telegramMediaInsightsService.js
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
- getExternalDb
- bankStatementParserService.js
- bancosM1A.test.js
- telegramPerformance.test.js
- e2eHarness.helper.js
- salesHourlyService.js
- migrate-bancos.js
- middleware/auth.js
- operationalRobustness.test.js
- rrhh.test.js
- bancosM1B.test.js
- config.js
- db.js
- sync_portal_pedidos.sh
- TransferenciasBancarias.jsx
- useConfirm
- getElSalvadorTodayYMD
- tier2_boundaries.e2e.js
- telegramGeminiService.js
- sync_dgehm_precios.sh
- conceptosPredictivosService.js
- consultaPedidos.js
- themeUtils.js
- andelsaTelegramBot.test.js
- sysSaasService.js
- inteligencia.js
- telegramAgentSentinelCD.test.js
- tasks.js
- telegramSentinelService.js
- tier1_features.e2e.js
- ref_path
- useToast
- bancosIntegrityService.js
- consultas.js
- Modal
- sync-dgehm-direct.js
- ConsultaPedidos.jsx
- cierreContableService.js
- stationDiscrepancyAudit.test.js
- localLlmFallbackService.js
- energyLatamService.js
- cierreContable.js
- ReportPreviewModal
- tier5_adversarial.e2e.js
- tutorials/index.js
- errorDiagnostics.js
- admTicketsValidation.test.js
- consultasCierresRoutes.js
- src/utils/pedidoDurationUtils.js
- birthdayNotifier.js
- DashboardLayout.jsx
- telegramAdvancedCapabilities.test.js
- App.jsx
- fuelMarginCosts.js
- AGENTS.md
- deploy.js
- uploadSigner.js
- telegramProductivityService.js
- telegramVisionAndPdf.test.js
- integracionMysqlCore.test.js
- WorkspaceTabsBar.jsx
- cierreContable.test.js
- finanzas.js
- sendSafeError
- operationalAuditService.js
- ventasMensual.test.js
- fuelIntelligence.js
- paymentNotifier.js
- telegramAlerts.test.js
- WorkspaceTabViewport.jsx
- ConceptoAutocomplete.jsx
- ControlNAS.jsx
- operationalIntelligenceV2.test.js
- architectureAndContracts.test.js
- middleware/bitacora.js
- telegramVoice.test.js
- CommandPalette.jsx
- gracefulShutdown
- scripts
- bundledIcons.js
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
- `Vista Previa de Reportes e Impresiones (`ReportPreviewModal`)` --references--> `ReportPreviewModal()`  [INFERRED]
  AGENTS.md → frontend/src/components/ReportPreviewModal.jsx
- `Bitácora (Audit Log)` --references--> `authenticateToken()`  [INFERRED]
  AGENTS.md → backend/middleware/auth.js
- `🔒 Seguridad y Control de Acceso` --references--> `requireRole()`  [INFERRED]
  README.md → backend/middleware/auth.js
- `Bitácora (Audit Log)` --references--> `autoLogMiddleware()`  [INFERRED]
  AGENTS.md → backend/middleware/bitacora.js

## Import Cycles
- None detected.

## Communities (143 total, 8 thin omitted)

### Community 0 - "telegramImprovementsAB.test.js"
Cohesion: 0.10
Nodes (24): CHRONIC_BANK_CATEGORIES, buildSessionKey(), dbModule, deleteTelegramSession(), ensuredSessionPools, ensureTelegramSessionsSchema(), loadTelegramSession(), pruneExpiredTelegramSessions() (+16 more)

### Community 1 - "lazyPages.js"
Cohesion: 0.06
Nodes (60): ADMIN_ROLE_NAMES, ROUTE_BY_FULL_PATH, AsistenteIA, BackupDBCheck, Bitacora, Carriers, CentroTutoriales, CheckDesigner (+52 more)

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
Nodes (17): axios, eslint, name, private, type, version, eslint-plugin-react, eslint-plugin-react-hooks (+9 more)

### Community 4 - "server.js"
Cohesion: 0.03
Nodes (65): aiLimiter, aiRoutes, allowedOrigins, apiLimiter, app, { authenticateToken, requireRole, requirePermission, isAdminUser, JWT_SECRET, isUserRevoked, resolveLiveUserAuthState }, authRoutes, { autoLogMiddleware } (+57 more)

### Community 5 - "operaciones.js"
Cohesion: 0.05
Nodes (47): addDaysYMD(), authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, buildCompactPresetValue(), buildEstacionFilterClause(), calculateHasMore(), compactBankCode(), crypto (+39 more)

### Community 6 - "telegramExecutiveSuite.test.js"
Cohesion: 0.06
Nodes (51): buildApprovalCardMarkup(), buildApprovalCardMessage(), createAndNotifyApprovalRequest(), dbModule, ensureApprovalsSchema(), ensuredApprovalPools, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, fetchAuthorizedApprovers() (+43 more)

### Community 7 - "infraObservabilityAndMigrations.test.js"
Cohesion: 0.08
Nodes (28): { logger }, ORDERED_MIGRATIONS, runMigrations(), { CONCEPTOS_SUGERIDOS }, assert, { CONCEPTOS_SUGERIDOS }, createMockRes(), { describe, it, beforeEach, afterEach } (+20 more)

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

### Community 9 - "telegramControlPagosPay.test.js"
Cohesion: 0.18
Nodes (9): alertsBroadcastService, assert, botService, controlPagosService, dbModule, { describe, it }, feedbackContextService, productivityService (+1 more)

### Community 10 - "Cheques.jsx"
Cohesion: 0.06
Nodes (53): hasRoutePermission(), getCategoryMeta(), applySnap(), DesignCanvas(), PropertyPanel(), DesignerView(), ZOOM_LEVELS, FormatManager() (+45 more)

### Community 11 - "ticketService.js"
Cohesion: 0.07
Nodes (66): acknowledgeResolution(), addTicketMessage(), AGY_MODEL_ALIASES, approveAndGeneratePlan(), autoTriageTicketsForAi(), AVAILABLE_AGY_MODELS, buildAgyPlanApprovalKeyboard(), buildAiPromptPackage() (+58 more)

### Community 12 - "TicketContext.jsx"
Cohesion: 0.14
Nodes (19): PRIORITIES, QuickTicketModal(), TYPES, COLORS, drawShape(), ScreenshotAnnotatorModal(), TOOLS, QuickTicketModal (+11 more)

### Community 13 - "tier4_workloads.e2e.js"
Cohesion: 0.10
Nodes (23): makeLargeString(), makeSizedValidPdfDataUrl(), makeSizedValidWebpDataUrl(), VALID_JPEG_BUFFER, VALID_PDF_BUFFER, VALID_PNG_BUFFER, VALID_WEBP_BUFFER, withMockBrowserDomForCompressor() (+15 more)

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
Nodes (26): author, description, devDependencies, eslint, nodemon, axios, eslint, keywords (+18 more)

### Community 20 - "recordatoriosPagosService.js"
Cohesion: 0.09
Nodes (41): BANK_RECONCILIABLE_METHODS, buildLegacyFormaPagoSummary(), computePaymentBalance(), crypto, DEFAULT_CASH_SOURCES, detectNativeTablesState(), enrichRecordatoriosList(), ensurePagosUploadsDir() (+33 more)

### Community 21 - "5. Resumen de Módulos y Tablas Principales"
Cohesion: 0.06
Nodes (30): 1. Información General de Conexión, 2. Arquitectura Multi-Tenant (Regla Crítica), 3.1. `account_types` (Tipos de Cuenta - Global), 3.2. `entry_types` (Tipos de Partida Contable - Global), 3.3. `chart_of_accounts` (Catálogo de Cuentas Contables), 3.4. `accounting_entries` (Cabecera de Partidas Contables), 3.5. `accounting_entry_lines` (Líneas de Partida Contable), 3.6. `accounting_entry_correlativos` (Control de Correlativos) (+22 more)

### Community 22 - "bancosM1C.test.js"
Cohesion: 0.10
Nodes (19): assert, CREATED_TEST_FILES, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http (+11 more)

### Community 23 - "bancos.js"
Cohesion: 0.07
Nodes (38): { authenticateToken, requirePermission }, bancosViewPerms, chequerasManagePerms, chequerasViewPerms, cleanupPendingIdempotency(), crypto, cuentasManagePerms, deleteMovementReceiptFileIfUnreferenced() (+30 more)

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

### Community 28 - "telegramDataService.js"
Cohesion: 0.07
Nodes (42): {
    BANK_NAME_MAP,
    escapeHtml,
    getDateStr,
    normalizeText,
    SPANISH_MONTH_NAMES,
    KNOWN_STATIONS,
    findStationById,
    findFuelByKey
}, calcPriceDiff(), clearQueryCache(), COMPETENCIA_STATION_NAMES, { computeAccountsReconciliationSummaryBatch, round2 }, dbModule, extractCompetitorBrand(), formatPreciosCompetenciaMessage() (+34 more)

### Community 29 - "date.js"
Cohesion: 0.12
Nodes (36): CalendarGrid(), DAYS, getStatusColor(), MONTHS, ColorIcon(), createColorIcon(), ICON_ALIASES, EstrategiaNav() (+28 more)

### Community 30 - "ticketTelegramAgyService.js"
Cohesion: 0.15
Nodes (33): buildAgyReviewBranchName(), buildBranchReviewKeyboard(), buildCurrentKeyboardForTicket(), buildModelPickerKeyboard(), buildPlanApprovalKeyboard(), buildRetryExecutionKeyboard(), buildTicketActionKeyboard(), discardAgyReviewBranchOnServer() (+25 more)

### Community 31 - "consultasAnticiposRoutes.js"
Cohesion: 0.05
Nodes (61): { anticiposViewPerms }, { authenticateToken, requirePermission }, dbModule, express, getAccountingDb(), {
    getAnticiposCatalogs,
    getAnticiposBalancesReport,
    getAnticiposCustomerMovements
}, { getElSalvadorTodayYMD }, requireAccountingPool() (+53 more)

### Community 32 - "businessGrowthAgyService.js"
Cohesion: 0.12
Nodes (35): applyFlexibleTextEdit(), autoBuildKnowledgeFromEcosystem(), calculatePMT(), dbModule, detectLocalAgyBinary(), emitCrecimientoAgySocket(), ensureCrecimientoSchema(), { execFileSync, spawn } (+27 more)

### Community 33 - "autoSyncScheduler.js"
Cohesion: 0.13
Nodes (20): AUTO_SYNC_FORMATTED_HOURS, AUTO_SYNC_HOURS, cron, energyLatamService, executeAutoSyncCycle(), getAutoSyncStatus(), initAutoSyncScheduler(), lastSyncMetadata (+12 more)

### Community 34 - "getDb"
Cohesion: 0.18
Nodes (23): getDb(), buildEnterpriseGrowthSnapshot(), dbModule, runInitialServiceSeeds(), { seedInitialPortalOrders }, { seedSolarEnergyData }, seedInitialPortalOrders(), calcularRegistroDiarioAnalitico() (+15 more)

### Community 35 - "scripts"
Cohesion: 0.20
Nodes (9): name, private, scripts, build, build:all, deploy, lint, test (+1 more)

### Community 36 - "mibotNotifierService.js"
Cohesion: 0.05
Nodes (73): {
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
}, { getDb, getExternalDb } (+65 more)

### Community 37 - "handleSmartNaturalLanguageQuery"
Cohesion: 0.08
Nodes (92): buildLiveProjectContext(), buildWeeklyExecutiveDossierPayload(), formatStationDiscrepancyAuditMessage(), formatChequesVencidosMessage(), formatPendingReaperturasMessage(), handleSmartNaturalLanguageQuery(), formatControlPagosMessage(), formatPaymentLineItem() (+84 more)

### Community 38 - "stationDiscrepancyAuditService.js"
Cohesion: 0.14
Nodes (23): auditStationCloseoutsAndRemesas(), buildAlertEntriesFromAudit(), buildMonthLikePatterns(), cron, dbModule, ensuredAuditPools, ensureDiscrepancyAlertSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr,
    shiftDate
} (+15 more)

### Community 39 - "conciliacion.js"
Cohesion: 0.05
Nodes (64): { authenticateToken, requirePermission }, { authenticateToken, requirePermission }, dbModule, express, { getElSalvadorTodayYMD }, {
    round2,
    parseStrictPositiveAmount,
    parseStrictDBDate,
    isDateInClosedPeriod,
    recordBankAudit,
    beginIdempotentRequest,
    saveIdempotentResponse,
    emitBankUpdate
}, router, { sendSafeError } (+56 more)

### Community 40 - "ref_node_assert"
Cohesion: 0.02
Nodes (99): calculatePMT(), aiRouter, assert, axios, { describe, it, beforeEach, afterEach }, jwt, { JWT_SECRET }, assert (+91 more)

### Community 41 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, backup:db, dev, lint, migrate:bancos, start, sync:dgehm, test

### Community 42 - "telegramAuditorService.js"
Cohesion: 0.14
Nodes (27): activeUsers, checkDatabasesHealth(), checkFeedbackMetrics(), clearErrors(), errorBuffer, formatDiagnosticsMessage(), getActiveUsersCount(), { getDb, getExternalDb } (+19 more)

### Community 43 - "telegramTransportService.js"
Cohesion: 0.17
Nodes (25): initTelegramBot(), answerCallbackQuery(), axios, dbModule, deleteTelegramWebhook(), detectDocumentMimeType(), detectImageMimeType(), editMessageReplyMarkup() (+17 more)

### Community 44 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, axios, html2canvas, @iconify/react, jspdf, jspdf-autotable, konva, lucide-react (+7 more)

### Community 45 - "telegramMediaInsightsService.js"
Cohesion: 0.10
Nodes (25): isGeminiApiKeyInvalidError(), BITMAP_FONT_5X7, buildAndSendExecutiveAudio(), buildExecutiveAudioScript(), CHART_PALETTE, crc32(), encodeRgbaToPng(), ensureWavBuffer() (+17 more)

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
Nodes (38): AI_SCHEMA_PERMS, authenticateAiRequest(), { authenticateToken, requirePermission, isAdminUser }, buildFallbackConsolidadoVentas(), cachedGraphifyStats, conversationalAiService, crypto, dbModule (+30 more)

### Community 55 - "Estándares del Backend - SIPE Admin"
Cohesion: 0.29
Nodes (6): 1. Estructura de Archivos, 2. Creación de Nuevos Módulos, 3. Manejo de Errores, 4. WebSockets, 5. Base de Datos Externa, Estándares del Backend - SIPE Admin

### Community 56 - "telegramBotService.js"
Cohesion: 0.03
Nodes (112): mapLocalLlmIntentToCommandText(), getStationAuditInlineMarkup(), { auditStationCloseoutsAndRemesas }, broadcastCustomAlert(), broadcastDiscrepancyAlerts(), dbModule, {
    escapeHtml,
    moneyFmt,
    numFmt,
    toDisplayDate,
    getDateStr,
    parseUserDate,
    resolveStationId
}, fetchAuthorizedAlertUsers() (+104 more)

### Community 57 - "Reglas de Git, Commits y Sincronización Remota"
Cohesion: 0.40
Nodes (4): 1. Verificación y Sincronización Previa a cualquier Push, 2. Commits Atómicos, 3. Mensajes de Commit Estrictamente en Español, Reglas de Git, Commits y Sincronización Remota

### Community 58 - "devDependencies"
Cohesion: 0.17
Nodes (12): devDependencies, eslint, eslint-plugin-react, eslint-plugin-react-hooks, eslint-plugin-react-refresh, @iconify-json/flat-color-icons, @iconify-json/fluent-color, @iconify-json/fluent-emoji-flat (+4 more)

### Community 60 - "getExternalDb"
Cohesion: 0.18
Nodes (11): getExternalDb(), initDB(), { getExternalDb }, up(), { getDb, getExternalDb }, up(), { getDb, getExternalDb }, up() (+3 more)

### Community 61 - "bankStatementParserService.js"
Cohesion: 0.05
Nodes (72): BASE_CONCEPTOS, buildSeedConceptos(), { CONCEPTOS_SUGERIDOS }, normalizeConceptDescription(), SEED_CONCEPTOS, buildBackupTableName(), buildDbConfigFromEnv(), buildRollbackSql() (+64 more)

### Community 62 - "bancosM1A.test.js"
Cohesion: 0.10
Nodes (22): consumeTalonarioNumber(), { computeAccountsReconciliationSummaryBatch, round2 }, dbModule, getAccountingDb(), getDb(), getExternalDb(), getFlujoCajaProyectado(), withRetry() (+14 more)

### Community 63 - "telegramPerformance.test.js"
Cohesion: 0.10
Nodes (10): clearSolarCache(), solarMemoryCache, saasMemoryCache, assert, axios, { describe, it, beforeEach, afterEach }, router, {
    saasMemoryCache,
    getCachedSaas,
    setCachedSaas,
    clearSaasCache
} (+2 more)

### Community 64 - "e2eHarness.helper.js"
Cohesion: 0.13
Nodes (19): BACKEND_ROOT, createE2eHarness(), {
    createSocketIoSpy,
    createTelegramAxiosSpy,
    createGeminiSdkSpy
}, { createUnifiedMockDb }, dbModule, express, fs, http (+11 more)

### Community 65 - "salesHourlyService.js"
Cohesion: 0.21
Nodes (16): compilarAnalisisHoras(), generarFallbackAnaliticoHoras(), { getAccountingDb, withRetry }, getFranjaCategoria(), getFranjaLabel(), getHorasPicoRango(), getHorasPicoVentas(), getVolumenDiarioEstimado() (+8 more)

### Community 66 - "migrate-bancos.js"
Cohesion: 0.16
Nodes (20): { computeMovementFingerprint, round2 }, ensureMainSchema(), { getElSalvadorTodayYMD }, { initDB, getDb, getExternalDb, withTransaction, closeAllPools }, insertInBatches(), isValidCalendarDate(), migrateBanks(), { normalizeConceptText } (+12 more)

### Community 67 - "middleware/auth.js"
Cohesion: 0.06
Nodes (47): getDbIfReady(), authenticateToken(), deletedUsers, fetchLiveUserAuthState(), invalidateRoleAuthCache(), invalidateUserAuthCache(), isAdminUser(), isUserRevoked() (+39 more)

### Community 68 - "operationalRobustness.test.js"
Cohesion: 0.11
Nodes (14): assert, { closeExternalPools, closeAllPools }, { describe, it, afterEach }, fs, { getDateStr }, jwt, { JWT_SECRET }, path (+6 more)

### Community 69 - "rrhh.test.js"
Cohesion: 0.20
Nodes (10): assert, { getDb, getAccountingDb }, { numberToWords }, rhPlanillaService, { test, describe, after }, CENTENAS, DECENAS, numberToWords() (+2 more)

### Community 70 - "bancosM1B.test.js"
Cohesion: 0.11
Nodes (18): apiCall(), assert, { computeAccountReconciliationSummary }, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware } (+10 more)

### Community 71 - "config.js"
Cohesion: 0.16
Nodes (12): { authenticateToken, requireRole }, dbModule, express, getDb(), invalidateConfigCache(), nodemailer, parseValidPort(), router (+4 more)

### Community 72 - "db.js"
Cohesion: 0.16
Nodes (11): closeAllPools(), closeExternalPools(), configCache, dbConfig, dotenv, externalPools, { generateAgentToken }, invalidateConfigCache() (+3 more)

### Community 74 - "TransferenciasBancarias.jsx"
Cohesion: 0.12
Nodes (38): assert, CHECK_PDF_SERVICE_PATH, { describe, it, beforeEach, afterEach }, FRONTEND_PAGES_DIR, FRONTEND_UTILS_DIR, fs, path, classifyCheckAgingLocal() (+30 more)

### Community 75 - "useConfirm"
Cohesion: 0.10
Nodes (50): 4. Modales de Creación y Edición de Registros, Reglas para Formularios:, useConfirm(), ControlPagosModal(), formatDateShort(), getMethodCategory(), getMethodLabel(), mc() (+42 more)

### Community 76 - "getElSalvadorTodayYMD"
Cohesion: 0.05
Nodes (43): toDBDate(), toDisplayDate(), { authenticateToken, requirePermission }, { CHEQUE_APPROVAL_THRESHOLD_USD, createAndNotifyApprovalRequest }, chequeManagePerms, chequePrintPerms, chequeViewPerms, contadoPerms (+35 more)

### Community 77 - "tier2_boundaries.e2e.js"
Cohesion: 0.14
Nodes (8): assert, { createE2eHarness }, { describe, it, before, after, beforeEach }, FRONTEND_ROOT, fs, path, { pathToFileURL }, {
    VALID_WEBP_BUFFER,
    VALID_WEBP_DATA_URL,
    SPOOFED_WEBP_WITH_PNG_BYTES,
    SPOOFED_PDF_WITH_TEXT,
    HTML_DATA_URL,
    SVG_DATA_URL,
    EMPTY_WEBP_DATA_URL,
    makeSizedValidWebpDataUrl,
    makeSizedValidPdfDataUrl,
    makeLargeString,
    withMockBrowserDomForCompressor
}

### Community 78 - "telegramGeminiService.js"
Cohesion: 0.14
Nodes (27): getGeminiApiKey(), analyzePaymentReceiptWithAI(), askGeminiAssistant(), dbModule, ensuredTelegramSchemaPools, ensureTelegramConfigSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, generateWithGeminiFallback() (+19 more)

### Community 79 - "sync_dgehm_precios.sh"
Cohesion: 0.40
Nodes (4): PATH, sync_dgehm_precios.sh script, SIPE_ADMIN_URL, SYNC_API_KEY

### Community 80 - "conceptosPredictivosService.js"
Cohesion: 0.11
Nodes (38): ABBREVIATION_EXPANSIONS, buildReadableMotivo(), computeRecencyBonus(), computeSimilarityScore(), computeStatementMatchScore(), createConcepto(), deactivateConcepto(), ENTITY_KEYWORDS (+30 more)

### Community 81 - "consultaPedidos.js"
Cohesion: 0.16
Nodes (16): { authenticateToken, requirePermission }, buildOrdersSummary(), consultaPedidosPerms, express, formatDateToDDMMYYYY(), formatOrderDateYMD(), { getExternalDb }, loadStationsList() (+8 more)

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
Cohesion: 0.19
Nodes (21): clearSaasCache(), { getAccountingDb, getExternalDb, withRetry }, getAndelsaCostos(), getAndelsaCuentasPorCobrar(), getAndelsaFinanzasResumen(), getAndelsaInventarios(), getAndelsaVentasPorCliente(), getAndelsaVentasPorProducto() (+13 more)

### Community 85 - "inteligencia.js"
Cohesion: 0.09
Nodes (28): {
    auditStationCloseoutsAndRemesas,
    runStationDiscrepancyAlertCheck
}, { authenticateToken, requirePermission }, express, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getFlashEjecutivo, enviarFlashPorEmail }, { getFlujoCajaProyectado }, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia } (+20 more)

### Community 86 - "telegramAgentSentinelCD.test.js"
Cohesion: 0.07
Nodes (37): appendToHistory(), askConversationalAgent(), cleanExpiredSessions(), clearConversation(), clearLiveContextCache(), consultasModule, conversationHistory, dbModule (+29 more)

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
Cohesion: 0.12
Nodes (26): { auditStationCloseoutsAndRemesas }, BANK_IN_APP_PERMS, BANK_SENTINEL_CATEGORY_LABELS, cron, dbModule, dispatchBankInAppNotifications(), ensuredSentinelPools, ensureSentinelSchema() (+18 more)

### Community 89 - "tier1_features.e2e.js"
Cohesion: 0.14
Nodes (9): assert, { createE2eHarness }, { describe, it, before, after, beforeEach }, FRONTEND_ROOT, fs, path, { pathToFileURL }, { registerHooks } (+1 more)

### Community 90 - "ref_path"
Cohesion: 0.10
Nodes (11): dbConfig, dotenv, mysql, path, mysql, path, mysql, path (+3 more)

### Community 91 - "useToast"
Cohesion: 0.06
Nodes (68): EMPTY_FORM, TIPO_BADGE_META, ConfirmContext, ESTRATEGIA_TABS, SafeMarkdownView(), SipeBrandLogo(), AGY_STATUS_META, DEFAULT_MODELS (+60 more)

### Community 92 - "bancosIntegrityService.js"
Cohesion: 0.05
Nodes (78): withTransaction(), createUnifiedMockDb(), {
    parseStrictDBDate,
    computeMovementFingerprint
}, { authenticateToken, requirePermission }, dbModule, { ensureRecordatoriosPagosTables }, express, { getElSalvadorTodayYMD } (+70 more)

### Community 93 - "consultas.js"
Cohesion: 0.10
Nodes (42): { authenticateToken, requirePermission }, { buildLatestPortalCostsMap, resolveFuelCostBreakdown }, dbModule, diffCalendarDaysYmd(), express, getAccountingDb(), getConsolidadoVentasData(), getCortesTiendaData() (+34 more)

### Community 94 - "Modal"
Cohesion: 0.06
Nodes (64): Regla obligatoria para NUEVAS pantallas (no opcional), CatalogoConceptosModal(), CierreContableModal(), getCuentaId(), getDefaultMonthStart(), ConceptoAutocomplete(), AssignMovementModal(), ConciliacionSecondaryTabs() (+56 more)

### Community 95 - "sync-dgehm-direct.js"
Cohesion: 0.06
Nodes (52): { authenticateToken, requirePermission }, express, findLatestFile(), navigateIntoFolder(), parseDateFromFileName(), parseRelativeDate(), router, scrapeItems() (+44 more)

### Community 96 - "ConsultaPedidos.jsx"
Cohesion: 0.18
Nodes (21): calculateOrderCost(), ConsultaPedidoDetailModal(), formatCurrency(), formatNumber(), OrderStatusBadge(), ConsultaPedidoReceiveModal(), formatCurrency(), formatNumber() (+13 more)

### Community 97 - "cierreContableService.js"
Cohesion: 0.17
Nodes (23): buildPrePartidasPreview(), buildPrePartidasPreviewInternal(), contabilizarPrePartida(), createServiceError(), findSuggestedCodCtaFromCatalogo(), findSuggestedCodCtaFromRules(), generateCorrelativeNumPartida(), { getElSalvadorTodayYMD } (+15 more)

### Community 98 - "stationDiscrepancyAudit.test.js"
Cohesion: 0.15
Nodes (12): generarAnalisisDescuadre(), mapCierreRowConExplicacion(), branchToEmpId, assert, consultasRouter, { describe, it }, assert, {
    auditStationCloseoutsAndRemesas,
    formatStationDiscrepancyAuditMessage,
    runStationDiscrepancyAlertCheck
} (+4 more)

### Community 99 - "localLlmFallbackService.js"
Cohesion: 0.18
Nodes (17): ALLOWED_LOCAL_INTENTS, ALLOWED_STATION_IDS, checkLocalLlmHealth(), classifyNaturalIntentWithLocalLlm(), convertGeminiContentsToOllamaMessages(), generateWithLocalLlm(), { getElSalvadorNowParts }, getLocalLlmConfig() (+9 more)

### Community 100 - "energyLatamService.js"
Cohesion: 0.19
Nodes (17): checkPortalStatus(), cleanupStaleBrowserLocks(), fs, { getDb, withRetry }, getPortalCredentials(), isTransientPuppeteerError(), launchBrowser(), normalizeEstacion() (+9 more)

### Community 101 - "cierreContable.js"
Cohesion: 0.11
Nodes (18): isPlainObject(), isValidCalendarDateString(), validateAndNormalizeField(), validateRequest(), { authenticateToken, requirePermission }, {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
}, cierreManagePerms, cierreViewPerms (+10 more)

### Community 102 - "ReportPreviewModal"
Cohesion: 0.14
Nodes (39): ReportPreviewModal(), ConfiguracionAgentesIA(), ConsultasPreciosCompetencia(), DiferenciasCombustible(), EstadoAnticipos(), formatCurrency(), getStatusBadgeStyle(), EstadoCxc() (+31 more)

### Community 103 - "tier5_adversarial.e2e.js"
Cohesion: 0.15
Nodes (10): assert, { createE2eHarness, UPLOADS_DIR }, { describe, it, before, after, beforeEach }, FRONTEND_ROOT, fs, path, { pathToFileURL }, { registerHooks } (+2 more)

### Community 104 - "tutorials/index.js"
Cohesion: 0.27
Nodes (6): BANCOS_TUTORIALS, FLUJOS_MAESTROS_TUTORIALS, ALL_TUTORIALS, DIFFICULTY_STYLES, TUTORIAL_CATEGORIES, OPERACIONES_TUTORIALS

### Community 105 - "errorDiagnostics.js"
Cohesion: 0.15
Nodes (8): ErrorBoundary, copyDiagnosticToClipboard(), errorLogBuffer, generateDiagnosticReport(), getRecentErrorLogs(), recordApiError(), recordDiagnosticLog(), recordGlobalError()

### Community 106 - "admTicketsValidation.test.js"
Cohesion: 0.16
Nodes (16): assert, dbModule, { describe, it, afterEach }, {
    extractInvoiceFuelCosts,
    buildLatestPortalCostsMap,
    resolveFuelCostBreakdown
}, { getHomeResumenInteligente }, path, { pathToFileURL }, extractHour24() (+8 more)

### Community 107 - "consultasCierresRoutes.js"
Cohesion: 0.22
Nodes (12): { authenticateToken, requirePermission }, {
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
}, dbModule, { generateWithGeminiFallback }, getAccountingDb(), getExternalDb(), registerConsultasCierresRoutes(), { sendSafeError } (+4 more)

### Community 108 - "src/utils/pedidoDurationUtils.js"
Cohesion: 0.38
Nodes (9): extractHour24(), formatDurationDays(), isReadingDayCompleted(), normalizeYMD(), projectDurationEndDate(), roundDurationDays(), shiftYMD(), toDurationTenths() (+1 more)

### Community 109 - "birthdayNotifier.js"
Cohesion: 0.18
Nodes (14): buildBirthdayEmailHtml(), cron, dbModule, formatSpanishDate(), getAccountingDb(), getDb(), getTodaysBirthdays(), nodemailer (+6 more)

### Community 110 - "DashboardLayout.jsx"
Cohesion: 0.11
Nodes (28): Responsive / Mobile, SidebarCollapsedFlyout(), allNavCategories, bancosMenu, bancosReportes, catalogItems, configuracionMenu, consultasEstaciones (+20 more)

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

### Community 112 - "App.jsx"
Cohesion: 0.11
Nodes (23): Frontend Conventions, 1. Definir el Módulo en `navigation.js`, 2. ¡CRÍTICO! Registrar en `allNavCategories`, 3. Registrar las Rutas en `App.jsx`, App(), DashboardLayout, Login, PermissionRoute() (+15 more)

### Community 113 - "fuelMarginCosts.js"
Cohesion: 0.42
Nodes (8): buildBreakdownFromBase(), buildBreakdownFromTotal(), buildLatestPortalCostsMap(), classifyFuelProduct(), extractInvoiceFuelCosts(), parseNumericString(), resolveFuelCostBreakdown(), round5()

### Community 114 - "AGENTS.md"
Cohesion: 0.07
Nodes (26): 1. Arquitectura de Dos Servidores y Cero Afectación a Producción, 2. Integración con Graphify (`Graphify-Labs/graphify`), 3. Grupo de Subagentes Especializados, 4. Nuevas Funciones y Endpoints en Backend (API Gateway para Agentes IA), 5. Nuevas Pantallas Proyectadas en Frontend (SIPE Admin), 6. Catálogo de Actividades Automatizadas en n8n y Servidor de Automatizaciones, Bitácora (Audit Log), Commands (+18 more)

### Community 115 - "deploy.js"
Cohesion: 0.25
Nodes (6): { execSync }, path, parts, pkg, pkgPath, { readFileSync }

### Community 116 - "uploadSigner.js"
Cohesion: 0.09
Nodes (25): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, http, { isSafeAgyTargetPath }, jwt (+17 more)

### Community 117 - "telegramProductivityService.js"
Cohesion: 0.05
Nodes (99): canActorModifyProgramacion(), cancelMibotProgramacion(), getLatestEditableMibotProgramacionForUser(), getMibotProgramacionById(), getRealtimeIo(), rescheduleMibotProgramacion(), canUserManageControlPagos(), dbModule (+91 more)

### Community 118 - "telegramVisionAndPdf.test.js"
Cohesion: 0.14
Nodes (7): {
    analyzeTelegramImageReceipt,
    verifyReceiptInBankMovements,
    formatReceiptAnalysisMessage,
    generateExecutiveReportPdf,
    sendTelegramDocument,
    handleIncomingMessage,
    handleCallbackQuery
}, assert, axios, consultasModule, dbModule, { describe, it, beforeEach, afterEach }, @google/genai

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

### Community 120 - "WorkspaceTabsBar.jsx"
Cohesion: 0.80
Nodes (3): TabBarOptionsMenu(), TabContextMenu(), WorkspaceTabsBar()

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
Cohesion: 0.08
Nodes (13): { authenticateToken, requirePermission }, {
    computeMovementFingerprint,
    isDateInClosedPeriod,
    summarizeChecksAging,
    recordBankAudit
}, dbModule, express, finanzasCatalogosPerms, { generateWithGeminiFallback }, { getElSalvadorTodayYMD, addDaysYMD, formatDateYMD }, mantenimientoViewPerms (+5 more)

### Community 123 - "sendSafeError"
Cohesion: 0.03
Nodes (73): requirePermission(), { authenticateToken, requirePermission }, bitacoraPerms, express, { getDb }, router, { sendSafeError }, { authenticateToken, requirePermission } (+65 more)

### Community 124 - "operationalAuditService.js"
Cohesion: 0.16
Nodes (18): { branchToEmpId, formatYMD, normalizeSaasBranchId }, { buildMonthLikePatterns, parseBankDateDmyToIso }, dbModule, getAccountingDb(), getAuditoriaDineroEnTransito(), getDb(), { getElSalvadorTodayYMD, addDaysYMD }, getExternalDb() (+10 more)

### Community 125 - "ventasMensual.test.js"
Cohesion: 0.50
Nodes (3): assert, consultasRouter, { describe, it }

### Community 129 - "fuelIntelligence.js"
Cohesion: 0.32
Nodes (12): formatYMD(), { branchToEmpId, formatYMD }, calcularSimuladorDGEHM(), dbModule, getAccountingDb(), getAuditoriaMermas(), getDb(), { getElSalvadorTodayYMD, addDaysYMD } (+4 more)

### Community 131 - "paymentNotifier.js"
Cohesion: 0.20
Nodes (14): buildPaymentEmailHtml(), cron, formatCurrency(), formatSpanishDate(), { getDb, getExternalDb }, getDuePayments(), nodemailer, {
    registerScheduler,
    recordSchedulerRun,
    markSchedulerStopped
} (+6 more)

### Community 132 - "telegramAlerts.test.js"
Cohesion: 0.15
Nodes (7): assert, axios, { describe, it, beforeEach, afterEach }, {
    formatDiscrepancyAlertMessage,
    broadcastDiscrepancyAlerts,
    broadcastCustomAlert
}, jwt, { JWT_SECRET }, telegramRouter

### Community 133 - "WorkspaceTabViewport.jsx"
Cohesion: 0.27
Nodes (7): LoadingFallback(), SplitPaneFrame(), SplitScreenPicker(), WorkspaceTabViewport(), getRouteElement(), TabActivityContext, TabActivityProvider()

### Community 134 - "ConceptoAutocomplete.jsx"
Cohesion: 0.17
Nodes (21): buildSourceBadge(), HighlightedText(), normalizeSignoParam(), parsePositiveInt(), SOURCE_BADGE_STYLES, buildCharMap(), extractPrimaryText(), extractSecondaryText() (+13 more)

### Community 135 - "ControlNAS.jsx"
Cohesion: 0.21
Nodes (13): ControlNAS(), EMPTY_FORM, formatBytes(), formatDateTime(), formatDuration(), FREQUENCY_OPTIONS, getStatusBadgeMeta(), isPrivateIpClient() (+5 more)

### Community 137 - "operationalIntelligenceV2.test.js"
Cohesion: 0.12
Nodes (20): saasBranchMap, { branchToEmpId, saasBranchMap, OFFICIAL_ESTACIONES }, dbModule, getAccountingDb(), getDb(), getElasticidadPreciosCompetencia(), { getElSalvadorTodayYMD, addDaysYMD }, getRentabilidadPorEstacion() (+12 more)

### Community 139 - "architectureAndContracts.test.js"
Cohesion: 0.25
Nodes (7): assert, BACKEND_ROOT, collectJsFiles(), { describe, it }, dfs(), fs, path

### Community 140 - "middleware/bitacora.js"
Cohesion: 0.31
Nodes (6): autoLogMiddleware(), { getDb }, logAction(), sanitizeData(), assert, { describe, it }

### Community 142 - "telegramVoice.test.js"
Cohesion: 0.25
Nodes (3): assert, { describe, it }, {
    sanitizeAudioMimeType,
    sanitizeGeminiApiKey,
    getGeminiApiKey,
    transcribeTelegramVoice
}

### Community 143 - "CommandPalette.jsx"
Cohesion: 0.46
Nodes (6): CommandPalette(), TICKET_KEYWORDS, useTickets(), copyTextToClipboard(), evaluateSafeMath(), evaluateSafeMathNumeric()

### Community 147 - "gracefulShutdown"
Cohesion: 0.38
Nodes (7): gracefulShutdown(), stopAutoSyncScheduler(), stopBirthdayScheduler(), stopMibotScheduler(), stopPaymentScheduler(), stopTicketRealtimeWatcher(), markSchedulerStopped()

### Community 148 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, build, bump, dev, lint, preview, test

### Community 151 - "getDb"
Cohesion: 0.67
Nodes (3): getDb(), getGraphifyStatsSafe(), handleAgentsControlCenter()

## Knowledge Gaps
- **22 isolated node(s):** `axios`, `axios-cookiejar-support`, `tough-cookie`, `eslint`, `nodemon` (+17 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1921 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `devDependencies` connect `devDependencies` to `frontend/package.json`?**
  _High betweenness centrality (0.032) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `useToast()` (e.g. with `Frontend Conventions` and `Regla obligatoria para NUEVAS pantallas (no opcional)`) actually correct?**
  _`useToast()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `axios`, `axios-cookiejar-support`, `tough-cookie` to the rest of the system?**
  _22 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `telegramImprovementsAB.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0967741935483871 - nodes in this community are weakly interconnected._
- **Why does `express` connect `sendSafeError` to `telegramImprovementsAB.test.js`, `server.js`, `operaciones.js`, `githubChanges.js`, `backend/package.json`, `bancosM1C.test.js`, `bancos.js`, `conceptos.js`, `consultasAnticiposRoutes.js`, `mibotNotifierService.js`, `conciliacion.js`, `ref_node_assert`, `ai.js`, `bancosM1A.test.js`, `e2eHarness.helper.js`, `middleware/auth.js`, `bancosM1B.test.js`, `config.js`, `getElSalvadorTodayYMD`, `consultaPedidos.js`, `inteligencia.js`, `tasks.js`, `bancosIntegrityService.js`, `consultas.js`, `sync-dgehm-direct.js`, `cierreContable.js`, `uploadSigner.js`, `finanzas.js`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `handleSmartNaturalLanguageQuery()` (e.g. with `telegramBotService.js` and `noReplyKeyboardFn()`) actually correct?**
  _`handleSmartNaturalLanguageQuery()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `lazyPages.js` be split into smaller, more focused modules?**
  _Cohesion score 0.06144393241167435 - nodes in this community are weakly interconnected._