# Graph Report - SIPEOFI  (2026-12-10)

## Corpus Check
- 398 files · ~1,185,531 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: (none) 3, .example 2, .bat 2)

## Summary
- 4199 nodes · 12093 edges · 152 communities (145 shown, 7 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 858 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `293d6ea9`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- telegramImprovementsAB.test.js
- lazyPages.js
- telegramBot.test.js
- frontend/package.json
- server.js
- operaciones.js
- telegramMediaInsightsService.js
- infraObservabilityAndMigrations.test.js
- telegramCompetencia.test.js
- ref_node_assert
- Cheques.jsx
- ticketService.js
- TicketContext.jsx
- tier5_adversarial.e2e.js
- webhook-server.js
- dependencies
- githubChanges.js
- nasBackupService.js
- getElSalvadorTodayYMD
- backend/package.json
- recordatoriosPagosService.js
- 5. Resumen de Módulos y Tablas Principales
- bancosM1C.test.js
- bancos.js
- backup-db.js
- ref_fs
- generate-icons.cjs
- conceptos.js
- getDateStr
- ReportPreviewModal
- ticketTelegramAgyService.js
- consultasAnticiposRoutes.js
- businessGrowthAgyService.js
- autoSyncScheduler.js
- sync-dgehm-direct.js
- scripts
- mibotNotifierService.js
- escapeHtml
- stationDiscrepancyAuditService.js
- conciliacion.js
- jsonwebtoken
- scripts
- telegramAuditorService.js
- handleSmartNaturalLanguageQuery
- dependencies
- transferenciasInternas.test.js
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
- bancosP0Remediation.test.js
- tickets.js
- e2eHarness.helper.js
- DesignerView.jsx
- migrate-bancos.js
- middleware/auth.js
- operationalRobustness.test.js
- rrhh.test.js
- bancosM1B.test.js
- bancosYConciliacion.test.js
- tareasAttachments.test.js
- sync_portal_pedidos.sh
- MovimientosBancarios.jsx
- Modal
- securityAndAuditFixes.test.js
- telegramTextAndDates.js
- telegramGeminiService.js
- sync_dgehm_precios.sh
- conceptosPredictivosService.js
- consultaPedidos.js
- themeUtils.js
- andelsaTelegramBot.test.js
- solarEnergyService.js
- executiveFlashService.js
- conversationalAiService.js
- tasks.js
- telegramSentinelService.js
- telegramSpanishScheduleParser.js
- ref_path
- useToast
- bancosIntegrityService.js
- consultas.js
- ConciliacionBancaria.jsx
- onedrive.js
- ConsultaPedidos.jsx
- cierreContableService.js
- finanzasTorreBloque1.test.js
- localLlmFallbackService.js
- energyLatamService.js
- cierreContable.js
- FinanzasPrestamos.jsx
- telegram.js
- tutorials/index.js
- errorDiagnostics.js
- admTicketsValidation.test.js
- telegramAgentSentinelCD.test.js
- controlPagosCapturas.test.js
- birthdayNotifier.js
- DashboardLayout.jsx
- telegramAdvancedCapabilities.test.js
- App.jsx
- bankStatementParserService.js
- AGENTS.md
- bancosBloquesABC.test.js
- systemHardeningAudit.test.js
- telegramProductivityService.js
- telegramVisionAndPdf.test.js
- telegramBankActionsService.js
- read_and_send_dgehm.js
- integracionMysqlCore.test.js
- finanzas.js
- sendSafeError
- operationalAuditService.js
- telegramFeedbackAndContextService.js
- ref_node_path
- ref_crypto
- inteligencia.js
- fuelIntelligence.js
- telegramProductivityAndPagos.test.js
- paymentNotifier.js
- telegramAlerts.test.js
- WorkspaceTabViewport.jsx
- ConceptoAutocomplete.jsx
- ControlNAS.jsx
- profitabilityService.js
- operationalIntelligenceV2.test.js
- detectGroupedMatches
- architectureAndContracts.test.js
- middleware/bitacora.js
- 001_catalogo_conceptos.js
- telegramVoice.test.js
- SupportTickets.jsx
- agregar_nuevo_modulo.md
- gracefulShutdown
- scripts
- ColorIcon.jsx
- normalizeStatementFileInput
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

## Communities (152 total, 7 thin omitted)

### Community 0 - "telegramImprovementsAB.test.js"
Cohesion: 0.10
Nodes (15): CHRONIC_BANK_CATEGORIES, assert, { buildMibotInlineKeyboard }, {
    canUserApproveBankReapertura,
    getChequesVencidosData,
    formatChequesVencidosMessage,
    getPendingReaperturasData,
    formatPendingReaperturasMessage,
    getReaperturasInlineMarkup,
    resolveReaperturaFromTelegram,
    handleBankActionsCallback
}, {
    CHRONIC_BANK_CATEGORIES,
    recordNewBankSentinelAlerts
}, dbModule, express, { getCleanTiendaName } (+7 more)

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
Cohesion: 0.06
Nodes (45): addDaysYMD(), authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, buildCompactPresetValue(), buildEstacionFilterClause(), calculateHasMore(), compactBankCode(), crypto (+37 more)

### Community 6 - "telegramMediaInsightsService.js"
Cohesion: 0.05
Nodes (51): analyzeTelegramImageReceipt(), BITMAP_FONT_5X7, buildAndSendTopicChart(), buildChartSvgHtml(), buildExecutiveAudioScript(), CHART_PALETTE, crc32(), encodeRgbaToPng() (+43 more)

### Community 7 - "infraObservabilityAndMigrations.test.js"
Cohesion: 0.10
Nodes (24): { CONCEPTOS_SUGERIDOS }, initBirthdayScheduler(), initPaymentScheduler(), assert, { CONCEPTOS_SUGERIDOS }, createMockRes(), { describe, it, beforeEach, afterEach }, EventEmitter (+16 more)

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
Cohesion: 0.06
Nodes (22): assert, { describe, it }, assert, { describe, it }, assert, { describe, it }, salesHourlyService, solarEnergyService (+14 more)

### Community 10 - "Cheques.jsx"
Cohesion: 0.13
Nodes (29): CheckPdfService, DesignerService, CentroTutoriales(), getProgressStorageKey(), getTutorialGallery(), loadImageAsJpegDataUrl(), loadSavedProgress(), QUICK_SCENARIOS (+21 more)

### Community 11 - "ticketService.js"
Cohesion: 0.07
Nodes (66): acknowledgeResolution(), addTicketMessage(), AGY_MODEL_ALIASES, approveAndGeneratePlan(), autoTriageTicketsForAi(), AVAILABLE_AGY_MODELS, buildAgyPlanApprovalKeyboard(), buildAiPromptPackage() (+58 more)

### Community 12 - "TicketContext.jsx"
Cohesion: 0.11
Nodes (26): PRIORITIES, QuickTicketModal(), TYPES, COLORS, drawShape(), ScreenshotAnnotatorModal(), TOOLS, TicketAgyFlowModal() (+18 more)

### Community 13 - "tier5_adversarial.e2e.js"
Cohesion: 0.04
Nodes (49): makeLargeString(), makeSizedValidPdfDataUrl(), makeSizedValidWebpDataUrl(), VALID_JPEG_BUFFER, VALID_PDF_BUFFER, VALID_PNG_BUFFER, VALID_WEBP_BUFFER, withMockBrowserDomForCompressor() (+41 more)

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

### Community 18 - "getElSalvadorTodayYMD"
Cohesion: 0.11
Nodes (48): getAccountingDb(), withRetry(), handleDesconciliarCruce(), emitBankUpdate(), isDateInClosedPeriod(), recordBankAudit(), calcularEstadoPagoDte(), { getAccountingDb, withRetry } (+40 more)

### Community 19 - "backend/package.json"
Cohesion: 0.09
Nodes (21): author, description, devDependencies, eslint, nodemon, axios, eslint, keywords (+13 more)

### Community 20 - "recordatoriosPagosService.js"
Cohesion: 0.09
Nodes (42): normalizeIncomingReceipts(), BANK_RECONCILIABLE_METHODS, buildLegacyFormaPagoSummary(), computePaymentBalance(), crypto, DEFAULT_CASH_SOURCES, deleteReceiptFile(), enrichRecordatoriosList() (+34 more)

### Community 21 - "5. Resumen de Módulos y Tablas Principales"
Cohesion: 0.06
Nodes (30): 1. Información General de Conexión, 2. Arquitectura Multi-Tenant (Regla Crítica), 3.1. `account_types` (Tipos de Cuenta - Global), 3.2. `entry_types` (Tipos de Partida Contable - Global), 3.3. `chart_of_accounts` (Catálogo de Cuentas Contables), 3.4. `accounting_entries` (Cabecera de Partidas Contables), 3.5. `accounting_entry_lines` (Líneas de Partida Contable), 3.6. `accounting_entry_correlativos` (Control de Correlativos) (+22 more)

### Community 22 - "bancosM1C.test.js"
Cohesion: 0.10
Nodes (19): assert, CREATED_TEST_FILES, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http (+11 more)

### Community 23 - "bancos.js"
Cohesion: 0.04
Nodes (58): { authenticateToken, requirePermission }, bancosViewPerms, chequerasManagePerms, chequerasViewPerms, cleanupPendingIdempotency(), crypto, cuentasManagePerms, deleteMovementReceiptFileIfUnreferenced() (+50 more)

### Community 24 - "backup-db.js"
Cohesion: 0.10
Nodes (19): BACKUP_DIR, dotenv, executeBackup(), fallbackNodeDump(), fs, getTimestamp(), mysql, path (+11 more)

### Community 25 - "ref_fs"
Cohesion: 0.11
Nodes (12): fs, path, puppeteer, __dirname, parts, pkg, pkgPath, APP_BUILD_ID (+4 more)

### Community 26 - "generate-icons.cjs"
Cohesion: 0.12
Nodes (25): blendOver(), C_BLUE, C_CYAN, C_ICE, C_NAVY, C_SPARK, C_WHITE, chunk() (+17 more)

### Community 27 - "conceptos.js"
Cohesion: 0.08
Nodes (31): { authenticateToken, requirePermission }, conceptosManagePerms, conceptosUsePerms, conceptosViewPerms, createConceptoSchema, express, { getDb, withTransaction }, idParamSchema (+23 more)

### Community 28 - "getDateStr"
Cohesion: 0.15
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

### Community 29 - "ReportPreviewModal"
Cohesion: 0.07
Nodes (69): CalendarGrid(), DAYS, getStatusColor(), MONTHS, ESTRATEGIA_TABS, EstrategiaNav(), ReportPreviewModal(), bumpKeyVersion() (+61 more)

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
Cohesion: 0.15
Nodes (14): AUTO_SYNC_FORMATTED_HOURS, AUTO_SYNC_HOURS, cron, energyLatamService, executeAutoSyncCycle(), getAutoSyncStatus(), initAutoSyncScheduler(), lastSyncMetadata (+6 more)

### Community 34 - "sync-dgehm-direct.js"
Cohesion: 0.15
Nodes (20): axios, cleanNum(), dotenv, ensureLogDir(), fetchAllFuelPricesWithFallback(), fetchMirrorGasolinaSv(), fetchPrimaryDgehm(), formatIsoToDgehmDate() (+12 more)

### Community 35 - "scripts"
Cohesion: 0.20
Nodes (9): name, private, scripts, build, build:all, deploy, lint, test (+1 more)

### Community 36 - "mibotNotifierService.js"
Cohesion: 0.07
Nodes (61): addMinutesToSvSql(), buildMibotInlineKeyboard(), canActorModifyProgramacion(), cancelMibotProgramacion(), checkLinkedPaymentStatus(), computeNextScheduleSql(), createMibotProgramacion(), cron (+53 more)

### Community 37 - "escapeHtml"
Cohesion: 0.11
Nodes (68): formatStationDiscrepancyAuditMessage(), handleCallbackQuery(), formatControlPagosMessage(), formatPaymentLineItem(), filterBankOrChequeraAccounts(), analyzeNegativeFeedbackBatch(), { askConversationalAgent }, classifyNegativeFeedback() (+60 more)

### Community 38 - "stationDiscrepancyAuditService.js"
Cohesion: 0.10
Nodes (31): branchToEmpId, computeSaasStoreShiftMetrics(), auditStationCloseoutsAndRemesas(), buildAlertEntriesFromAudit(), buildMonthLikePatterns(), cron, dbModule, ensuredAuditPools (+23 more)

### Community 39 - "conciliacion.js"
Cohesion: 0.04
Nodes (74): { authenticateToken, requirePermission }, { authenticateToken, requirePermission }, dbModule, { ensureRecordatoriosPagosTables }, express, { getElSalvadorTodayYMD }, {
    round2,
    parseStrictPositiveAmount,
    parseStrictDBDate,
    computeMovementFingerprint,
    isDateInClosedPeriod,
    recordBankAudit,
    emitBankUpdate
}, router (+66 more)

### Community 40 - "jsonwebtoken"
Cohesion: 0.05
Nodes (32): aiRouter, assert, axios, { describe, it, beforeEach, afterEach }, jwt, { JWT_SECRET }, assert, dbModule (+24 more)

### Community 41 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, backup:db, dev, lint, migrate:bancos, start, sync:dgehm, test

### Community 42 - "telegramAuditorService.js"
Cohesion: 0.14
Nodes (27): activeUsers, checkDatabasesHealth(), checkFeedbackMetrics(), clearErrors(), errorBuffer, formatDiagnosticsMessage(), getActiveUsersCount(), { getDb, getExternalDb } (+19 more)

### Community 43 - "handleSmartNaturalLanguageQuery"
Cohesion: 0.09
Nodes (47): getStationAuditInlineMarkup(), attemptSelfHealingCorrection(), getAccountingDb(), getDb(), getExternalDb(), getUserEffectivePermissions(), handleIncomingMessage(), handleSmartNaturalLanguageQuery() (+39 more)

### Community 44 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, axios, html2canvas, @iconify/react, jspdf, jspdf-autotable, konva, lucide-react (+7 more)

### Community 45 - "transferenciasInternas.test.js"
Cohesion: 0.17
Nodes (10): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, http, jwt, { JWT_SECRET, invalidateUserAuthCache, restoreUser } (+2 more)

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
Cohesion: 0.04
Nodes (71): mapLocalLlmIntentToCommandText(), {
    auditStationCloseoutsAndRemesas,
    formatStationDiscrepancyAuditMessage,
    getStationAuditInlineMarkup
}, axios, {
    buildAndSendExecutiveAudio,
    buildAndSendTopicChart
}, clearedLegacyKeyboardChats, computePollingBackoffMs(), dbModule, {
    escapeHtml,
    moneyFmt,
    numFmt,
    toDisplayDate,
    getDateStr,
    normalizeText,
    shiftDate,
    parseSpanishDateText,
    SPANISH_MONTH_NAMES,
    parseSpanishPeriodOrDate,
    parseUserDate,
    KNOWN_STATIONS,
    KNOWN_FUELS,
    KNOWN_BANKS,
    KNOWN_ACCOUNT_HOLDERS,
    KNOWN_STORE_LINES,
    resolveStationId,
    findStationById,
    findFuelByKey,
    parseNaturalLanguageQuery
} (+63 more)

### Community 57 - "Reglas de Git, Commits y Sincronización Remota"
Cohesion: 0.40
Nodes (4): 1. Verificación y Sincronización Previa a cualquier Push, 2. Commits Atómicos, 3. Mensajes de Commit Estrictamente en Español, Reglas de Git, Commits y Sincronización Remota

### Community 58 - "devDependencies"
Cohesion: 0.17
Nodes (12): devDependencies, eslint, eslint-plugin-react, eslint-plugin-react-hooks, eslint-plugin-react-refresh, @iconify-json/flat-color-icons, @iconify-json/fluent-color, @iconify-json/fluent-emoji-flat (+4 more)

### Community 60 - "db.js"
Cohesion: 0.10
Nodes (26): closeAllPools(), closeExternalPools(), configCache, dbConfig, dotenv, externalPools, fetchCachedExternalConfig(), { generateAgentToken } (+18 more)

### Community 61 - "fix_inverted_legacy_movimientos.js"
Cohesion: 0.12
Nodes (25): buildBackupTableName(), buildDbConfigFromEnv(), buildRollbackSql(), buildSqlFilters(), classifyMovementForSignFix(), DEFAULT_INFLOW_CODES, DEFAULT_OUTFLOW_CODES, main() (+17 more)

### Community 62 - "bancosP0Remediation.test.js"
Cohesion: 0.13
Nodes (11): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+3 more)

### Community 63 - "tickets.js"
Cohesion: 0.25
Nodes (8): { authenticateToken, isAdminUser }, canManageTickets(), express, getActorName(), isTicketOwner(), router, { sendSafeError }, ticketService

### Community 64 - "e2eHarness.helper.js"
Cohesion: 0.13
Nodes (19): BACKEND_ROOT, createE2eHarness(), {
    createSocketIoSpy,
    createTelegramAxiosSpy,
    createGeminiSdkSpy
}, { createUnifiedMockDb }, dbModule, express, fs, http (+11 more)

### Community 65 - "DesignerView.jsx"
Cohesion: 0.15
Nodes (16): applySnap(), DesignCanvas(), PropertyPanel(), DesignerView(), ZOOM_LEVELS, ICON_MAP, Toolbox(), CalibrationDialog() (+8 more)

### Community 66 - "migrate-bancos.js"
Cohesion: 0.16
Nodes (20): { computeMovementFingerprint, round2 }, ensureMainSchema(), { getElSalvadorTodayYMD }, { initDB, getDb, getExternalDb, withTransaction, closeAllPools }, insertInBatches(), isValidCalendarDate(), migrateBanks(), { normalizeConceptText } (+12 more)

### Community 67 - "middleware/auth.js"
Cohesion: 0.05
Nodes (51): getDbIfReady(), authenticateToken(), deletedUsers, fetchLiveUserAuthState(), invalidateRoleAuthCache(), invalidateUserAuthCache(), isUserRevoked(), jwt (+43 more)

### Community 68 - "operationalRobustness.test.js"
Cohesion: 0.09
Nodes (26): assert, { closeExternalPools, closeAllPools }, { describe, it, afterEach }, fs, { getDateStr }, jwt, { JWT_SECRET }, path (+18 more)

### Community 69 - "rrhh.test.js"
Cohesion: 0.20
Nodes (10): assert, { getDb, getAccountingDb }, { numberToWords }, rhPlanillaService, { test, describe, after }, CENTENAS, DECENAS, numberToWords() (+2 more)

### Community 70 - "bancosM1B.test.js"
Cohesion: 0.11
Nodes (18): apiCall(), assert, { computeAccountReconciliationSummary }, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware } (+10 more)

### Community 71 - "bancosYConciliacion.test.js"
Cohesion: 0.14
Nodes (20): detectDateOrderMDY(), extractBankStatementWithGemini(), inferDirectionFromDescription(), looksLikeMoneyToken(), parseAndMatchBankStatement(), parseBankAmount(), parseDelimitedRows(), parseGeminiStatementJson() (+12 more)

### Community 72 - "tareasAttachments.test.js"
Cohesion: 0.10
Nodes (18): assert, axios, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http (+10 more)

### Community 74 - "MovimientosBancarios.jsx"
Cohesion: 0.08
Nodes (55): CatalogoConceptosModal(), CierreContableModal(), getCuentaId(), getDefaultMonthStart(), hasRoutePermission(), Consultas(), getAgingBadgeStyle(), getSvTodayYMD() (+47 more)

### Community 75 - "Modal"
Cohesion: 0.12
Nodes (45): 4. Modales de Creación y Edición de Registros, Reglas para Formularios:, ConfirmContext, useConfirm(), ControlPagosModal(), formatDateShort(), getMethodCategory(), getMethodLabel() (+37 more)

### Community 76 - "securityAndAuditFixes.test.js"
Cohesion: 0.10
Nodes (17): TAX_DEFAULTS, GEMINI_FALLBACK_MODELS, assert, { calcularEstadoPagoDte }, { computePaymentBalance }, dbModule, { describe, it }, fs (+9 more)

### Community 77 - "telegramTextAndDates.js"
Cohesion: 0.09
Nodes (28): canUserManageControlPagos(), dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    normalizeText,
    shiftDate,
    SPANISH_MONTH_NAMES
}, { formatShortDM }, getDb(), { getElSalvadorNowSql }, getExternalDb(), handleControlPagosPayCallback() (+20 more)

### Community 78 - "telegramGeminiService.js"
Cohesion: 0.13
Nodes (30): getGeminiApiKey(), analyzePaymentReceiptWithAI(), askGeminiAssistant(), dbModule, ensuredTelegramSchemaPools, ensureTelegramConfigSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, generateWithGeminiFallback() (+22 more)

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

### Community 84 - "solarEnergyService.js"
Cohesion: 0.06
Nodes (47): buildEnterpriseGrowthSnapshot(), calcularRegistroDiarioAnalitico(), clearSolarCache(), getCachedSolar(), { getDb, withRetry }, getDeterministicVariation(), getInstalacionesSolares(), getSolarAhorroDiario() (+39 more)

### Community 85 - "executiveFlashService.js"
Cohesion: 0.18
Nodes (16): dbModule, enviarFlashPorEmail(), flashAiCache, formatFechaTexto(), { generateWithGeminiFallback }, getAccountingDb(), getDb(), { getElSalvadorTodayYMD, addDaysYMD, formatDateYMD } (+8 more)

### Community 86 - "conversationalAiService.js"
Cohesion: 0.11
Nodes (31): appendToHistory(), askConversationalAgent(), cleanExpiredSessions(), clearConversation(), clearLiveContextCache(), consultasModule, conversationHistory, dbModule (+23 more)

### Community 87 - "tasks.js"
Cohesion: 0.09
Nodes (24): { authenticateToken, requirePermission, isAdminUser }, canAccessTask(), canModifyAttachment(), createAndEmitNotification(), dbModule, {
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
}, ensureTaskAttachmentsTable(), express (+16 more)

### Community 88 - "telegramSentinelService.js"
Cohesion: 0.11
Nodes (29): { auditStationCloseoutsAndRemesas }, BANK_IN_APP_PERMS, BANK_SENTINEL_CATEGORY_LABELS, buildWindowDayMap(), cron, dbModule, dispatchBankInAppNotifications(), ensuredSentinelPools (+21 more)

### Community 89 - "telegramSpanishScheduleParser.js"
Cohesion: 0.20
Nodes (17): buildCandidateSearchTokens(), cleanExtractedTitle(), extractDateAndTimeFromSpanish(), {
    getElSalvadorNowSql,
    addMinutesToSvSql
}, inferPriority(), inferTaskCategory(), matchSingleCandidateSegment(), NAME_STOP_TOKENS (+9 more)

### Community 90 - "ref_path"
Cohesion: 0.10
Nodes (11): dbConfig, dotenv, mysql, path, mysql, path, mysql, path (+3 more)

### Community 91 - "useToast"
Cohesion: 0.09
Nodes (39): EMPTY_FORM, TIPO_BADGE_META, SafeMarkdownView(), SipeBrandLogo(), AGY_STATUS_META, DEFAULT_MODELS, AGENT_PLATFORMS, AI_EXECUTION_MODES (+31 more)

### Community 92 - "bancosIntegrityService.js"
Cohesion: 0.05
Nodes (62): createUnifiedMockDb(), {
    parseStrictDBDate,
    computeMovementFingerprint
}, isAdminUser(), requireSchemaContextPerm(), { authenticateToken, requirePermission }, dbModule, express, { getElSalvadorTodayYMD } (+54 more)

### Community 93 - "consultas.js"
Cohesion: 0.07
Nodes (58): { authenticateToken, requirePermission }, { buildLatestPortalCostsMap, resolveFuelCostBreakdown }, dbModule, diffCalendarDaysYmd(), express, generarAnalisisDescuadre(), getAccountingDb(), getConsolidadoVentasData() (+50 more)

### Community 94 - "ConciliacionBancaria.jsx"
Cohesion: 0.08
Nodes (45): Regla obligatoria para NUEVAS pantallas (no opcional), ColorIcon(), AssignMovementModal(), ConciliacionSecondaryTabs(), DocumentDetailModal(), PeriodosAuditoriaModal(), ReglasClasificacionModal(), ValidarSaldoModal() (+37 more)

### Community 95 - "onedrive.js"
Cohesion: 0.11
Nodes (23): { authenticateToken, requirePermission }, express, findLatestFile(), getPuppeteer(), navigateIntoFolder(), parseDateFromFileName(), parseRelativeDate(), router (+15 more)

### Community 96 - "ConsultaPedidos.jsx"
Cohesion: 0.25
Nodes (14): calculateOrderCost(), ConsultaPedidoDetailModal(), formatCurrency(), formatNumber(), OrderStatusBadge(), ConsultaPedidoReceiveModal(), formatCurrency(), formatNumber() (+6 more)

### Community 97 - "cierreContableService.js"
Cohesion: 0.16
Nodes (25): validateClassificationRulePattern(), buildPrePartidasPreviewInternal(), contabilizarPrePartida(), createServiceError(), findSuggestedCodCtaFromCatalogo(), findSuggestedCodCtaFromRules(), generateCorrelativeNumPartida(), { getElSalvadorTodayYMD } (+17 more)

### Community 98 - "finanzasTorreBloque1.test.js"
Cohesion: 0.15
Nodes (8): calculatePMT(), assert, express, http, jwt, path, { pathToFileURL }, test

### Community 99 - "localLlmFallbackService.js"
Cohesion: 0.18
Nodes (17): ALLOWED_LOCAL_INTENTS, ALLOWED_STATION_IDS, checkLocalLlmHealth(), classifyNaturalIntentWithLocalLlm(), convertGeminiContentsToOllamaMessages(), generateWithLocalLlm(), { getElSalvadorNowParts }, getLocalLlmConfig() (+9 more)

### Community 100 - "energyLatamService.js"
Cohesion: 0.13
Nodes (23): dbModule, runInitialServiceSeeds(), { seedInitialPortalOrders }, { seedSolarEnergyData }, checkPortalStatus(), cleanupStaleBrowserLocks(), fs, { getDb, withRetry } (+15 more)

### Community 101 - "cierreContable.js"
Cohesion: 0.11
Nodes (18): isPlainObject(), isValidCalendarDateString(), validateAndNormalizeField(), validateRequest(), { authenticateToken, requirePermission }, {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
}, cierreManagePerms, cierreViewPerms (+10 more)

### Community 102 - "FinanzasPrestamos.jsx"
Cohesion: 0.22
Nodes (25): FinanzasCalculadora(), FinanzasInversiones(), FinanzasPrestamos(), formatLocalYMD(), calculateBCRatio(), calculateDiscountedPayback(), calculateIRR(), calculateNPV() (+17 more)

### Community 103 - "telegram.js"
Cohesion: 0.08
Nodes (16): {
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
} (+8 more)

### Community 104 - "tutorials/index.js"
Cohesion: 0.24
Nodes (7): BANCOS_TUTORIALS, FLUJOS_MAESTROS_TUTORIALS, ALL_TUTORIALS, DIFFICULTY_STYLES, getCategoryMeta(), TUTORIAL_CATEGORIES, OPERACIONES_TUTORIALS

### Community 105 - "errorDiagnostics.js"
Cohesion: 0.15
Nodes (9): ErrorBoundary, clearErrorLogs(), copyDiagnosticToClipboard(), errorLogBuffer, generateDiagnosticReport(), getRecentErrorLogs(), recordApiError(), recordDiagnosticLog() (+1 more)

### Community 106 - "admTicketsValidation.test.js"
Cohesion: 0.18
Nodes (15): assert, dbModule, { describe, it, afterEach }, {
    extractInvoiceFuelCosts,
    buildLatestPortalCostsMap,
    resolveFuelCostBreakdown
}, { getHomeResumenInteligente }, path, { pathToFileURL }, buildBreakdownFromBase() (+7 more)

### Community 107 - "telegramAgentSentinelCD.test.js"
Cohesion: 0.12
Nodes (15): clearGeminiModelCooldowns(), {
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

### Community 108 - "controlPagosCapturas.test.js"
Cohesion: 0.12
Nodes (13): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+5 more)

### Community 109 - "birthdayNotifier.js"
Cohesion: 0.20
Nodes (13): buildBirthdayEmailHtml(), cron, dbModule, formatSpanishDate(), getAccountingDb(), getDb(), getTodaysBirthdays(), nodemailer (+5 more)

### Community 110 - "DashboardLayout.jsx"
Cohesion: 0.10
Nodes (30): Responsive / Mobile, SidebarCollapsedFlyout(), TabBarOptionsMenu(), TabContextMenu(), WorkspaceTabsBar(), allNavCategories, bancosMenu, bancosReportes (+22 more)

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
Cohesion: 0.13
Nodes (21): Frontend Conventions, App(), DashboardLayout, Login, PermissionRoute(), ProtectedRoute(), ConfirmProvider(), formatTimeAgo() (+13 more)

### Community 113 - "bankStatementParserService.js"
Cohesion: 0.22
Nodes (15): ALLOWED_STATEMENT_MIMES, analyzeRegexAstForRedos(), applyClassificationRules(), BANK_PROFILES, crypto, detectHeaderAndColumns(), getCharClassDomain(), getCharDomainBit() (+7 more)

### Community 114 - "AGENTS.md"
Cohesion: 0.08
Nodes (23): 1. Arquitectura de Dos Servidores y Cero Afectación a Producción, 2. Integración con Graphify (`Graphify-Labs/graphify`), 3. Grupo de Subagentes Especializados, 4. Nuevas Funciones y Endpoints en Backend (API Gateway para Agentes IA), 5. Nuevas Pantallas Proyectadas en Frontend (SIPE Admin), 6. Catálogo de Actividades Automatizadas en n8n y Servidor de Automatizaciones, Bitácora (Audit Log), Commands (+15 more)

### Community 115 - "bancosBloquesABC.test.js"
Cohesion: 0.13
Nodes (12): assert, {
    computeAccountsReconciliationSummaryBatch
}, dbModule, { describe, it, before, after, beforeEach }, express, fs, { getAuditoriaDineroEnTransito }, http (+4 more)

### Community 116 - "systemHardeningAudit.test.js"
Cohesion: 0.11
Nodes (13): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, http, { isSafeAgyTargetPath }, jwt (+5 more)

### Community 117 - "telegramProductivityService.js"
Cohesion: 0.10
Nodes (56): getRealtimeIo(), formatCumpleanosMessage(), getAccountingDb(), getControlPagosDetailedData(), getControlPagosInlineMarkup(), getCumpleanosData(), getCumpleanosInlineMarkup(), getSvToday() (+48 more)

### Community 118 - "telegramVisionAndPdf.test.js"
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

### Community 119 - "telegramBankActionsService.js"
Cohesion: 0.24
Nodes (15): canUserApproveBankReapertura(), cLabel(), dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, formatChequesVencidosMessage(), formatPendingReaperturasMessage(), getChequesVencidosData(), getDb() (+7 more)

### Community 120 - "read_and_send_dgehm.js"
Cohesion: 0.30
Nodes (14): cleanNum(), formatIsoToDgehmDate(), httpRequest(), https, loadMysql2(), main(), matchStations(), normExact() (+6 more)

### Community 121 - "integracionMysqlCore.test.js"
Cohesion: 0.11
Nodes (15): buildPrePartidasPreview(), detectNativeTablesState(), getNativeConsolidationStatus(), assert, {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
}, cierreContableRouter, { describe, it }, {
    ensureRecordatoriosPagosTables,
    getNativeConsolidationStatus
} (+7 more)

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
Nodes (75): requirePermission(), handleSchemaContext(), { authenticateToken, requirePermission }, bitacoraPerms, express, { getDb }, router, { sendSafeError } (+67 more)

### Community 124 - "operationalAuditService.js"
Cohesion: 0.17
Nodes (17): { branchToEmpId, formatYMD, normalizeSaasBranchId }, { buildMonthLikePatterns, parseBankDateDmyToIso }, dbModule, getAccountingDb(), getAuditoriaDineroEnTransito(), getDb(), { getElSalvadorTodayYMD, addDaysYMD }, getExternalDb() (+9 more)

### Community 125 - "telegramFeedbackAndContextService.js"
Cohesion: 0.08
Nodes (39): { auditStationCloseoutsAndRemesas }, broadcastCustomAlert(), broadcastDiscrepancyAlerts(), dbModule, {
    escapeHtml,
    moneyFmt,
    numFmt,
    toDisplayDate,
    getDateStr,
    parseUserDate,
    resolveStationId
}, fetchAuthorizedAlertUsers(), formatDiscrepancyAlertMessage(), { getConsolidadoVentas } (+31 more)

### Community 126 - "ref_node_path"
Cohesion: 0.07
Nodes (20): assert, CHECK_PDF_SERVICE_PATH, { describe, it, beforeEach, afterEach }, FRONTEND_PAGES_DIR, FRONTEND_UTILS_DIR, fs, path, assert (+12 more)

### Community 127 - "ref_crypto"
Cohesion: 0.17
Nodes (11): { logger }, ORDERED_MIGRATIONS, runMigrations(), createLogger(), createRequestLogger(), crypto, isSensitiveKey(), LOG_LEVELS (+3 more)

### Community 128 - "inteligencia.js"
Cohesion: 0.15
Nodes (12): {
    auditStationCloseoutsAndRemesas,
    runStationDiscrepancyAlertCheck
}, { authenticateToken, requirePermission }, express, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getFlashEjecutivo, enviarFlashPorEmail }, { getFlujoCajaProyectado }, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia } (+4 more)

### Community 129 - "fuelIntelligence.js"
Cohesion: 0.33
Nodes (11): formatYMD(), { branchToEmpId, formatYMD }, calcularSimuladorDGEHM(), dbModule, getAccountingDb(), getAuditoriaMermas(), getDb(), { getElSalvadorTodayYMD, addDaysYMD } (+3 more)

### Community 130 - "telegramProductivityAndPagos.test.js"
Cohesion: 0.07
Nodes (15): lastScheduledEventByUser, pendingEventWizards, pendingTaskWizards, assert, { describe, it }, {
    normalizeScheduleDatetime,
    dbDatetimeToSvSql,
    formatDisplayDateTimeSv,
    getMibotProgramacionById,
    rescheduleMibotProgramacion,
    cancelMibotProgramacion
}, { parseNaturalLanguageQuery }, {
    pendingEventWizards,
    lastScheduledEventByUser,
    extractDateAndTimeFromSpanish,
    parseScheduleEventInput,
    startEventScheduleWizard,
    handleActiveProductivityWizardMessage,
    handleProductivityCallbackQuery,
    handleRescheduleEventNaturalLanguage
} (+7 more)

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
Nodes (23): buildSourceBadge(), ConceptoAutocomplete(), HighlightedText(), normalizeSignoParam(), parsePositiveInt(), SOURCE_BADGE_STYLES, CruceAgrupadoModal(), buildCharMap() (+15 more)

### Community 135 - "ControlNAS.jsx"
Cohesion: 0.21
Nodes (13): ControlNAS(), EMPTY_FORM, formatBytes(), formatDateTime(), formatDuration(), FREQUENCY_OPTIONS, getStatusBadgeMeta(), isPrivateIpClient() (+5 more)

### Community 136 - "profitabilityService.js"
Cohesion: 0.32
Nodes (11): { branchToEmpId, saasBranchMap, OFFICIAL_ESTACIONES }, dbModule, getAccountingDb(), getDb(), getElasticidadPreciosCompetencia(), { getElSalvadorTodayYMD, addDaysYMD }, getRentabilidadPorEstacion(), resolveStationEmpCode() (+3 more)

### Community 137 - "operationalIntelligenceV2.test.js"
Cohesion: 0.17
Nodes (9): aiRouter, assert, dbModule, { describe, it, afterEach }, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia }, { getTanquesAutonomia, getAuditoriaMermas } (+1 more)

### Community 138 - "detectGroupedMatches"
Cohesion: 0.31
Nodes (11): detectGroupedMatches(), detectInternalTransferForStatementRow(), extractAccountDigits(), findBoundedSubsetSumCents(), formatYMDParts(), getNormalizedPendingDateYMD(), getNormalizedPendingDir(), getYmdDaysDiff() (+3 more)

### Community 139 - "architectureAndContracts.test.js"
Cohesion: 0.25
Nodes (7): assert, BACKEND_ROOT, collectJsFiles(), { describe, it }, dfs(), fs, path

### Community 140 - "middleware/bitacora.js"
Cohesion: 0.31
Nodes (6): autoLogMiddleware(), { getDb }, logAction(), sanitizeData(), assert, { describe, it }

### Community 141 - "001_catalogo_conceptos.js"
Cohesion: 0.28
Nodes (6): BASE_CONCEPTOS, buildSeedConceptos(), { CONCEPTOS_SUGERIDOS }, normalizeConceptDescription(), SEED_CONCEPTOS, CONCEPTOS_SUGERIDOS

### Community 142 - "telegramVoice.test.js"
Cohesion: 0.25
Nodes (3): assert, { describe, it }, {
    sanitizeAudioMimeType,
    sanitizeGeminiApiKey,
    getGeminiApiKey,
    transcribeTelegramVoice
}

### Community 143 - "SupportTickets.jsx"
Cohesion: 0.13
Nodes (14): CommandPalette(), TICKET_KEYWORDS, TicketAiBundleModal(), TicketFiltersBar(), TicketSummaryCards(), useTickets(), formatDateTime(), PRIORITY_STYLES (+6 more)

### Community 144 - "agregar_nuevo_modulo.md"
Cohesion: 0.50
Nodes (3): 1. Definir el Módulo en `navigation.js`, 2. ¡CRÍTICO! Registrar en `allNavCategories`, 3. Registrar las Rutas en `App.jsx`

### Community 147 - "gracefulShutdown"
Cohesion: 0.32
Nodes (8): gracefulShutdown(), stopAutoSyncScheduler(), stopBirthdayScheduler(), stopMibotScheduler(), stopPaymentScheduler(), stopTelegramSentinelScheduler(), stopTicketRealtimeWatcher(), markSchedulerStopped()

### Community 148 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, build, bump, dev, lint, preview, test

### Community 149 - "ColorIcon.jsx"
Cohesion: 0.33
Nodes (4): createColorIcon(), ICON_ALIASES, bundledCollections, @iconify/react

### Community 150 - "normalizeStatementFileInput"
Cohesion: 0.50
Nodes (5): createBadRequestError(), normalizeStatementFileInput(), normalizeStatementFiles(), normalizeStatementMime(), validateStatementMagicBytes()

### Community 151 - "getDb"
Cohesion: 0.67
Nodes (3): getDb(), getGraphifyStatsSafe(), handleAgentsControlCenter()

## Knowledge Gaps
- **22 isolated node(s):** `axios`, `axios-cookiejar-support`, `tough-cookie`, `eslint`, `nodemon` (+17 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1918 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `express` connect `sendSafeError` to `inteligencia.js`, `telegramImprovementsAB.test.js`, `server.js`, `operaciones.js`, `githubChanges.js`, `backend/package.json`, `bancosM1C.test.js`, `bancos.js`, `conceptos.js`, `consultasAnticiposRoutes.js`, `conciliacion.js`, `jsonwebtoken`, `transferenciasInternas.test.js`, `ai.js`, `bancosP0Remediation.test.js`, `tickets.js`, `e2eHarness.helper.js`, `middleware/auth.js`, `bancosM1B.test.js`, `bancosYConciliacion.test.js`, `tareasAttachments.test.js`, `consultaPedidos.js`, `tasks.js`, `bancosIntegrityService.js`, `consultas.js`, `onedrive.js`, `finanzasTorreBloque1.test.js`, `cierreContable.js`, `telegram.js`, `controlPagosCapturas.test.js`, `bancosBloquesABC.test.js`, `systemHardeningAudit.test.js`, `finanzas.js`, `ref_node_path`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `useToast()` (e.g. with `Frontend Conventions` and `Regla obligatoria para NUEVAS pantallas (no opcional)`) actually correct?**
  _`useToast()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `axios`, `axios-cookiejar-support`, `tough-cookie` to the rest of the system?**
  _22 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `telegramImprovementsAB.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.1 - nodes in this community are weakly interconnected._
- **Why does `react` connect `useToast` to `lazyPages.js`, `frontend/package.json`, `WorkspaceTabViewport.jsx`, `ConceptoAutocomplete.jsx`, `ControlNAS.jsx`, `Cheques.jsx`, `TicketContext.jsx`, `SupportTickets.jsx`, `ColorIcon.jsx`, `ReportPreviewModal`, `DesignerView.jsx`, `MovimientosBancarios.jsx`, `Modal`, `themeUtils.js`, `ConciliacionBancaria.jsx`, `ConsultaPedidos.jsx`, `FinanzasPrestamos.jsx`, `errorDiagnostics.js`, `DashboardLayout.jsx`, `App.jsx`?**
  _High betweenness centrality (0.021) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `handleSmartNaturalLanguageQuery()` (e.g. with `telegramBotService.js` and `noReplyKeyboardFn()`) actually correct?**
  _`handleSmartNaturalLanguageQuery()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `lazyPages.js` be split into smaller, more focused modules?**
  _Cohesion score 0.06144393241167435 - nodes in this community are weakly interconnected._