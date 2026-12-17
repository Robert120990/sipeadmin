# Graph Report - SIPEOFI  (2026-12-17)

## Corpus Check
- 415 files · ~1,222,463 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: (none) 3, .example 2, .bat 2)

## Summary
- 4458 nodes · 12739 edges · 161 communities (154 shown, 7 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 888 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `bfae5f90`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- telegramImprovementsAB.test.js
- lazyPages.js
- telegramBot.test.js
- frontend/package.json
- backend/server.js
- operaciones.js
- telegramExecutiveSuite.test.js
- infraObservabilityAndMigrations.test.js
- telegramCompetencia.test.js
- jsonwebtoken
- api.js
- ticketService.js
- react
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
- conceptos.js
- bancosM1C.test.js
- useToast
- ticketTelegramAgyService.js
- consultasAnticiposRoutes.js
- businessGrowthAgyService.js
- bancosIntegrityService.js
- db.js
- scripts
- mibotNotifierService.js
- handleSmartNaturalLanguageQuery
- stationDiscrepancyAuditService.js
- conciliacion.js
- useCachedApiAndLazyExport.test.js
- round2
- getDb
- conceptosPredictivosService.js
- dependencies
- telegram.js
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
- ref_crypto
- finanzasTorreBloque1.test.js
- errorDiagnostics.js
- migrate-bancos.js
- e2eHarness.helper.js
- remote-browser/server.js
- DashboardLayout.jsx
- middleware/auth.js
- MovimientosBancarios.jsx
- cheques.js
- bancosM1B.test.js
- config.js
- uploadSigner.js
- sync_portal_pedidos.sh
- competenciaLatestPrices.test.js
- useConfirm
- securityAndAuditFixes.test.js
- controlPagosCapturas.test.js
- getDateStr
- sync_dgehm_precios.sh
- bancosBloquesABC.test.js
- consultaPedidos.js
- themeUtils.js
- andelsaTelegramBot.test.js
- sysSaasService.js
- tareasAttachments.test.js
- handleIncomingMessage
- tasks.js
- telegramSentinelService.js
- telegramPerformance.test.js
- FinanzasPrestamos.jsx
- AGENTS.md
- CentroTutoriales.jsx
- consultas.js
- Modal
- sync-dgehm-direct.js
- ConsultaPedidos.jsx
- cierreContableService.js
- ref_node_assert
- webExplorer.js
- solarEnergyService.js
- markSchedulerStopped
- energyLatamService.js
- pedidoSuggestionUtils.js
- tutorials/index.js
- ref_path
- conceptoRanking.js
- bancosP0Remediation.test.js
- src/utils/pedidoDurationUtils.js
- birthdayNotifier.js
- scripts
- telegramAdvancedCapabilities.test.js
- nasBackup.test.js
- ref_node_path
- ref_express
- deploy.js
- operationalRobustness.test.js
- remote-browser/package.json
- telegramProductivityService.js
- read_and_send_dgehm.js
- runBackupToNas
- salesHourlyService.js
- finanzas.js
- remoteBrowserBridge.js
- operationalAuditService.js
- telegramVisionAndPdf.test.js
- scripts
- onedrive.js
- autoSyncScheduler.js
- executiveFlashService.js
- DesignCanvas.jsx
- ExploradorWeb.jsx
- telegramAlerts.test.js
- stationDiscrepancyAudit.test.js
- getNasByIdRaw
- getConsolidadoVentasData
- WorkspaceTabViewport.jsx
- adm0038WebExplorer.test.js
- paymentNotifier.js
- architectureAndContracts.test.js
- ControlNAS.jsx
- validateAndNormalizeNasPayload
- 001_catalogo_conceptos.js
- dgehmService.js
- inteligencia.js
- fuelMarginCosts.js
- operationalIntelligenceV2.test.js
- App.jsx
- ssrfGuard.js
- middleware/bitacora.js
- telegramVoice.test.js
- analyzeRegexAstForRedos
- CommandPalette.jsx
- safeJsonParse
- validate.js
- WorkspaceTabsBar.jsx
- agregar_nuevo_modulo.md
- useWorkspaceTabShortcuts.js
- getDb

## God Nodes (most connected - your core abstractions)
1. `useToast()` - 155 edges
2. `react` - 131 edges
3. `handleSmartNaturalLanguageQuery()` - 114 edges
4. `handleIncomingMessage()` - 111 edges
5. `lucide-react` - 108 edges
6. `Modal()` - 106 edges
7. `escapeHtml()` - 91 edges
8. `ReportPreviewModal()` - 80 edges
9. `api` - 74 edges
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
- `Regla obligatoria para NUEVAS pantallas (no opcional)` --references--> `useConfirm()`  [INFERRED]
  AGENTS.md → frontend/src/components/ConfirmDialog.jsx

## Import Cycles
- None detected.

## Communities (161 total, 7 thin omitted)

### Community 0 - "telegramImprovementsAB.test.js"
Cohesion: 0.08
Nodes (38): canUserApproveBankReapertura(), cLabel(), dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, getChequesVencidosData(), getDb(), getPendingReaperturasData(), { getRealtimeIo } (+30 more)

### Community 1 - "lazyPages.js"
Cohesion: 0.06
Nodes (62): ADMIN_ROLE_NAMES, ROUTE_BY_FULL_PATH, ConfiguracionEmail(), AsistenteIA, BackupDBCheck, Bitacora, Carriers, CentroTutoriales (+54 more)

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

### Community 4 - "backend/server.js"
Cohesion: 0.03
Nodes (67): aiLimiter, aiRoutes, allowedOrigins, apiLimiter, app, { authenticateToken, requireRole, requirePermission, isAdminUser, JWT_SECRET, isUserRevoked, resolveLiveUserAuthState }, authRoutes, { autoLogMiddleware } (+59 more)

### Community 5 - "operaciones.js"
Cohesion: 0.06
Nodes (48): addDaysYMD(), aggregateTankHistoryRows(), authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, buildCompactPresetValue(), buildEstacionFilterClause(), calculateHasMore(), compactBankCode() (+40 more)

### Community 6 - "telegramExecutiveSuite.test.js"
Cohesion: 0.06
Nodes (50): buildApprovalCardMarkup(), createAndNotifyApprovalRequest(), dbModule, ensureApprovalsSchema(), ensuredApprovalPools, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, fetchAuthorizedApprovers(), getApprovalsListMarkup() (+42 more)

### Community 7 - "infraObservabilityAndMigrations.test.js"
Cohesion: 0.10
Nodes (25): { CONCEPTOS_SUGERIDOS }, initBirthdayScheduler(), initPaymentScheduler(), initStationDiscrepancyWatcher(), assert, { CONCEPTOS_SUGERIDOS }, createMockRes(), { describe, it, beforeEach, afterEach } (+17 more)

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

### Community 9 - "jsonwebtoken"
Cohesion: 0.06
Nodes (25): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, http, jwt, { JWT_SECRET } (+17 more)

### Community 10 - "api.js"
Cohesion: 0.08
Nodes (43): CatalogoConceptosModal(), EMPTY_FORM, TIPO_BADGE_META, buildSourceBadge(), ConceptoAutocomplete(), HighlightedText(), normalizeSignoParam(), parsePositiveInt() (+35 more)

### Community 11 - "ticketService.js"
Cohesion: 0.06
Nodes (68): acknowledgeResolution(), addTicketMessage(), AGY_MODEL_ALIASES, approveAndGeneratePlan(), autoTriageTicketsForAi(), AVAILABLE_AGY_MODELS, buildAgyPlanApprovalKeyboard(), buildAiPromptPackage() (+60 more)

### Community 12 - "react"
Cohesion: 0.05
Nodes (55): PRIORITIES, QuickTicketModal(), TYPES, COLORS, drawShape(), ScreenshotAnnotatorModal(), TOOLS, AGY_STATUS_META (+47 more)

### Community 13 - "tier5_adversarial.e2e.js"
Cohesion: 0.04
Nodes (50): UPLOADS_DIR, makeLargeString(), makeSizedValidPdfDataUrl(), makeSizedValidWebpDataUrl(), VALID_JPEG_BUFFER, VALID_PDF_BUFFER, VALID_PNG_BUFFER, VALID_WEBP_BUFFER (+42 more)

### Community 14 - "webhook-server.js"
Cohesion: 0.14
Nodes (13): crypto, { execFile }, fs, http, ipHits, isDuplicateDelivery(), isRateLimited(), path (+5 more)

### Community 15 - "dependencies"
Cohesion: 0.10
Nodes (21): dependencies, axios, axios-cookiejar-support, bcryptjs, cors, dotenv, express, express-rate-limit (+13 more)

### Community 16 - "githubChanges.js"
Cohesion: 0.14
Nodes (17): { authenticateToken, requirePermission }, commitCache, computeCommitKpis(), { execFile }, express, fetchCommitDetail(), fetchGithubCommits(), fetchLocalGitCommits() (+9 more)

### Community 17 - "nasBackupService.js"
Cohesion: 0.08
Nodes (34): activeBackupJobs, ALLOWED_LOCAL_MOUNT_ROOTS, ALLOWED_MODES, ALLOWED_TYPES, cron, crypto, dbModule, dsmDeleteFiles() (+26 more)

### Community 18 - "rhPlanillaService.js"
Cohesion: 0.10
Nodes (38): dbModule, drawReciboSection(), exportBancario(), formatCurrency(), formatFechaHora(), generatePlanillaReportePDF(), generateReciboIndividualPDF(), generateRecibosMasivosPDF() (+30 more)

### Community 19 - "backend/package.json"
Cohesion: 0.08
Nodes (29): author, description, devDependencies, eslint, nodemon, axios, dotenv, eslint (+21 more)

### Community 20 - "recordatoriosPagosService.js"
Cohesion: 0.07
Nodes (51): normalizeIncomingReceipts(), analyzePaymentReceiptWithAI(), BANK_RECONCILIABLE_METHODS, buildLegacyFormaPagoSummary(), computePaymentBalance(), crypto, DEFAULT_CASH_SOURCES, deleteReceiptFile() (+43 more)

### Community 21 - "5. Resumen de Módulos y Tablas Principales"
Cohesion: 0.06
Nodes (30): 1. Información General de Conexión, 2. Arquitectura Multi-Tenant (Regla Crítica), 3.1. `account_types` (Tipos de Cuenta - Global), 3.2. `entry_types` (Tipos de Partida Contable - Global), 3.3. `chart_of_accounts` (Catálogo de Cuentas Contables), 3.4. `accounting_entries` (Cabecera de Partidas Contables), 3.5. `accounting_entry_lines` (Líneas de Partida Contable), 3.6. `accounting_entry_correlativos` (Control de Correlativos) (+22 more)

### Community 22 - "bankStatementParserService.js"
Cohesion: 0.14
Nodes (34): ALLOWED_STATEMENT_MIMES, applyClassificationRules(), BANK_PROFILES, createBadRequestError(), crypto, detectDateOrderMDY(), detectGroupedMatches(), detectHeaderAndColumns() (+26 more)

### Community 23 - "bancos.js"
Cohesion: 0.07
Nodes (37): { authenticateToken, requirePermission }, bancosViewPerms, chequerasManagePerms, chequerasViewPerms, cleanupPendingIdempotency(), crypto, cuentasManagePerms, deleteMovementReceiptFileIfUnreferenced() (+29 more)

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
Cohesion: 0.08
Nodes (30): { authenticateToken, requirePermission }, conceptosManagePerms, conceptosUsePerms, conceptosViewPerms, createConceptoSchema, express, { getDb, withTransaction }, idParamSchema (+22 more)

### Community 28 - "bancosM1C.test.js"
Cohesion: 0.05
Nodes (39): invalidateUserAuthCache(), restoreUser(), assert, CREATED_TEST_FILES, dbModule, { describe, it, before, after, beforeEach }, express, fs (+31 more)

### Community 29 - "useToast"
Cohesion: 0.08
Nodes (72): CalendarGrid(), DAYS, getStatusColor(), MONTHS, CierreContableModal(), getCuentaId(), getDefaultMonthStart(), ESTRATEGIA_TABS (+64 more)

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
Cohesion: 0.07
Nodes (50): applyFlexibleTextEdit(), autoBuildKnowledgeFromEcosystem(), calculatePMT(), dbModule, detectLocalAgyBinary(), emitCrecimientoAgySocket(), ensureCrecimientoSchema(), { execFileSync, spawn } (+42 more)

### Community 33 - "bancosIntegrityService.js"
Cohesion: 0.06
Nodes (58): isAdminUser(), toDBDate(), { authenticateToken, requirePermission }, dbModule, express, { getElSalvadorTodayYMD }, {
    round2,
    parseStrictFiniteAmount,
    parseStrictDBDate,
    computeAccountReconciliationSummary,
    recordBankAudit,
    canApproveReapertura,
    canCloseConciliacion,
    getReaperturaApproverIds,
    notifyReaperturaEvent,
    emitBankUpdate
}, router (+50 more)

### Community 34 - "db.js"
Cohesion: 0.06
Nodes (38): closeAllPools(), closeExternalPools(), configCache, dbConfig, dotenv, externalPools, fetchCachedExternalConfig(), { generateAgentToken } (+30 more)

### Community 35 - "scripts"
Cohesion: 0.20
Nodes (9): name, private, scripts, build, build:all, deploy, lint, test (+1 more)

### Community 36 - "mibotNotifierService.js"
Cohesion: 0.06
Nodes (67): addMinutesToSvSql(), buildMibotInlineKeyboard(), canActorModifyProgramacion(), cancelMibotProgramacion(), checkLinkedPaymentStatus(), computeNextScheduleSql(), createMibotProgramacion(), cron (+59 more)

### Community 37 - "handleSmartNaturalLanguageQuery"
Cohesion: 0.08
Nodes (90): formatStationDiscrepancyAuditMessage(), formatChequesVencidosMessage(), formatPendingReaperturasMessage(), getAccountingDb(), getExternalDb(), handleCallbackQuery(), handleSmartNaturalLanguageQuery(), noReplyKeyboardFn() (+82 more)

### Community 38 - "stationDiscrepancyAuditService.js"
Cohesion: 0.09
Nodes (36): auditStationCloseoutsAndRemesas(), buildAlertEntriesFromAudit(), cron, dbModule, ensuredAuditPools, ensureDiscrepancyAlertSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr,
    shiftDate
}, extractDeclaredTotalFromComment() (+28 more)

### Community 39 - "conciliacion.js"
Cohesion: 0.04
Nodes (80): { authenticateToken, requirePermission }, { authenticateToken, requirePermission }, dbModule, { ensureRecordatoriosPagosTables }, express, { getElSalvadorTodayYMD }, {
    round2,
    parseStrictPositiveAmount,
    parseStrictDBDate,
    computeMovementFingerprint,
    isDateInClosedPeriod,
    recordBankAudit,
    emitBankUpdate
}, router (+72 more)

### Community 40 - "useCachedApiAndLazyExport.test.js"
Cohesion: 0.20
Nodes (13): bumpKeyVersion(), detachSubscriberFromEntry(), inFlightRequests, invalidateCachedApi(), isAbortError(), keyVersions, prepareForcedRefetch(), readCacheEntry() (+5 more)

### Community 41 - "round2"
Cohesion: 0.08
Nodes (39): buildBackupTableName(), buildDbConfigFromEnv(), buildRollbackSql(), buildSqlFilters(), classifyMovementForSignFix(), DEFAULT_INFLOW_CODES, DEFAULT_OUTFLOW_CODES, main() (+31 more)

### Community 42 - "getDb"
Cohesion: 0.14
Nodes (28): getDb(), activeUsers, checkDatabasesHealth(), checkFeedbackMetrics(), clearErrors(), errorBuffer, formatDiagnosticsMessage(), getActiveUsersCount() (+20 more)

### Community 43 - "conceptosPredictivosService.js"
Cohesion: 0.13
Nodes (27): validateClassificationRulePattern(), matchClassificationRule(), ABBREVIATION_EXPANSIONS, buildReadableMotivo(), computeRecencyBonus(), computeSimilarityScore(), computeStatementMatchScore(), ENTITY_KEYWORDS (+19 more)

### Community 44 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, axios, html2canvas, @iconify/react, jspdf, jspdf-autotable, konva, lucide-react (+7 more)

### Community 45 - "telegram.js"
Cohesion: 0.06
Nodes (46): {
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
} (+38 more)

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
Nodes (39): AI_SCHEMA_PERMS, authenticateAiRequest(), { authenticateToken, requirePermission, isAdminUser }, buildFallbackConsolidadoVentas(), cachedGraphifyStats, conversationalAiService, crypto, dbModule (+31 more)

### Community 55 - "Estándares del Backend - SIPE Admin"
Cohesion: 0.29
Nodes (6): 1. Estructura de Archivos, 2. Creación de Nuevos Módulos, 3. Manejo de Errores, 4. WebSockets, 5. Base de Datos Externa, Estándares del Backend - SIPE Admin

### Community 56 - "telegramBotService.js"
Cohesion: 0.03
Nodes (86): { auditStationCloseoutsAndRemesas }, broadcastCustomAlert(), broadcastDiscrepancyAlerts(), dbModule, {
    escapeHtml,
    moneyFmt,
    numFmt,
    toDisplayDate,
    getDateStr,
    parseUserDate,
    resolveStationId
}, fetchAuthorizedAlertUsers(), formatDiscrepancyAlertMessage(), { getConsolidadoVentas } (+78 more)

### Community 57 - "Reglas de Git, Commits y Sincronización Remota"
Cohesion: 0.40
Nodes (4): 1. Verificación y Sincronización Previa a cualquier Push, 2. Commits Atómicos, 3. Mensajes de Commit Estrictamente en Español, Reglas de Git, Commits y Sincronización Remota

### Community 58 - "devDependencies"
Cohesion: 0.17
Nodes (12): devDependencies, eslint, eslint-plugin-react, eslint-plugin-react-hooks, eslint-plugin-react-refresh, @iconify-json/flat-color-icons, @iconify-json/fluent-color, @iconify-json/fluent-emoji-flat (+4 more)

### Community 60 - "ref_crypto"
Cohesion: 0.14
Nodes (16): acquireMigrationLock(), computeMigrationChecksum(), crypto, fs, { logger }, ORDERED_MIGRATIONS, path, runMigrations() (+8 more)

### Community 61 - "finanzasTorreBloque1.test.js"
Cohesion: 0.09
Nodes (15): calculatePMT(), assert, CHECK_PDF_SERVICE_PATH, { describe, it, beforeEach, afterEach }, FRONTEND_PAGES_DIR, FRONTEND_UTILS_DIR, fs, path (+7 more)

### Community 62 - "errorDiagnostics.js"
Cohesion: 0.12
Nodes (14): ErrorBoundary, clearErrorLogs(), copyDiagnosticToClipboard(), errorLogBuffer, generateDiagnosticReport(), getRecentErrorLogs(), recordApiError(), recordDiagnosticLog() (+6 more)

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

### Community 65 - "remote-browser/server.js"
Cohesion: 0.08
Nodes (23): activeSessions, API_KEY, app, authMiddleware(), BLOCKED_DOWNLOAD_EXT, { chromium }, crypto, destroySession() (+15 more)

### Community 66 - "DashboardLayout.jsx"
Cohesion: 0.13
Nodes (22): SidebarCollapsedFlyout(), allNavCategories, bancosMenu, bancosReportes, catalogItems, configuracionMenu, consultasEstaciones, consultasItemsRoot (+14 more)

### Community 67 - "middleware/auth.js"
Cohesion: 0.04
Nodes (70): getDbIfReady(), authenticateToken(), deletedUsers, fetchLiveUserAuthState(), invalidateRoleAuthCache(), isUserRevoked(), jwt, requirePermission() (+62 more)

### Community 68 - "MovimientosBancarios.jsx"
Cohesion: 0.09
Nodes (58): CorteTiendaModal(), moneyFmt(), ConciliacionEfectivoCard(), DiferenciaDescuadreModal(), moneyFmt(), DrillDownPistaModal(), moneyFmt(), numFmt() (+50 more)

### Community 69 - "cheques.js"
Cohesion: 0.09
Nodes (18): { authenticateToken, requirePermission }, { CHEQUE_APPROVAL_THRESHOLD_USD, createAndNotifyApprovalRequest }, chequeManagePerms, chequePrintPerms, chequeViewPerms, contadoPerms, crypto, cuentaResumenPerms (+10 more)

### Community 70 - "bancosM1B.test.js"
Cohesion: 0.11
Nodes (18): apiCall(), assert, { computeAccountReconciliationSummary }, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware } (+10 more)

### Community 71 - "config.js"
Cohesion: 0.16
Nodes (12): { authenticateToken, requireRole }, dbModule, express, getDb(), invalidateConfigCache(), nodemailer, parseValidPort(), router (+4 more)

### Community 72 - "uploadSigner.js"
Cohesion: 0.09
Nodes (25): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, http, { isSafeAgyTargetPath }, jwt (+17 more)

### Community 74 - "competenciaLatestPrices.test.js"
Cohesion: 0.24
Nodes (14): fetchLatestHistoryByStation(), getLatestCompetenciaRows(), hasValidCompetenciaPrice(), mergeLatestCompetenciaRows(), mergeSnapshotPreservingPrevious(), normStationKey(), PRICE_FIELDS, toNum() (+6 more)

### Community 75 - "useConfirm"
Cohesion: 0.12
Nodes (41): 4. Modales de Creación y Edición de Registros, Reglas para Formularios:, ConfirmContext, useConfirm(), ControlPagosModal(), formatDateShort(), getMethodCategory(), getMethodLabel() (+33 more)

### Community 76 - "securityAndAuditFixes.test.js"
Cohesion: 0.09
Nodes (28): { branchToEmpId, saasBranchMap, OFFICIAL_ESTACIONES }, dbModule, getAccountingDb(), getDb(), getElasticidadPreciosCompetencia(), { getElSalvadorTodayYMD, addDaysYMD }, getRentabilidadPorEstacion(), resolveStationEmpCode() (+20 more)

### Community 77 - "controlPagosCapturas.test.js"
Cohesion: 0.12
Nodes (13): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+5 more)

### Community 78 - "getDateStr"
Cohesion: 0.08
Nodes (57): buildLiveProjectContext(), buildWeeklyExecutiveDossierPayload(), {
    BANK_NAME_MAP,
    escapeHtml,
    getDateStr,
    normalizeText,
    SPANISH_MONTH_NAMES,
    KNOWN_STATIONS,
    findStationById,
    findFuelByKey
}, buildLocalAccountBalances(), calcPriceDiff(), { computeAccountsReconciliationSummaryBatch, round2 }, dbModule, extractCompetitorBrand() (+49 more)

### Community 79 - "sync_dgehm_precios.sh"
Cohesion: 0.40
Nodes (4): PATH, sync_dgehm_precios.sh script, SIPE_ADMIN_URL, SYNC_API_KEY

### Community 80 - "bancosBloquesABC.test.js"
Cohesion: 0.08
Nodes (18): aiRouter, assert, axios, { describe, it, beforeEach, afterEach }, jwt, { JWT_SECRET }, assert, {
    computeAccountsReconciliationSummaryBatch
} (+10 more)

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
Cohesion: 0.14
Nodes (26): withRetry(), buildAndelsaCarteraSql(), clearSaasCache(), { getAccountingDb, getExternalDb, withRetry }, getAndelsaCostos(), getAndelsaCuentasPorCobrar(), getAndelsaFinanzasResumen(), getAndelsaInventarios() (+18 more)

### Community 85 - "tareasAttachments.test.js"
Cohesion: 0.10
Nodes (18): assert, axios, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http (+10 more)

### Community 86 - "handleIncomingMessage"
Cohesion: 0.04
Nodes (84): appendToHistory(), askConversationalAgent(), cleanExpiredSessions(), clearConversation(), clearLiveContextCache(), consultasModule, conversationHistory, dbModule (+76 more)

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
Nodes (30): computeAccountReconciliationSummary(), { auditStationCloseoutsAndRemesas }, BANK_IN_APP_PERMS, BANK_SENTINEL_CATEGORY_LABELS, countBusinessDaysBetween(), countCalendarDaysBetween(), cron, dbModule (+22 more)

### Community 89 - "telegramPerformance.test.js"
Cohesion: 0.10
Nodes (10): clearSolarCache(), solarMemoryCache, saasMemoryCache, assert, axios, { describe, it, beforeEach, afterEach }, router, {
    saasMemoryCache,
    getCachedSaas,
    setCachedSaas,
    clearSaasCache
} (+2 more)

### Community 90 - "FinanzasPrestamos.jsx"
Cohesion: 0.22
Nodes (25): FinanzasCalculadora(), FinanzasInversiones(), FinanzasPrestamos(), formatLocalYMD(), calculateBCRatio(), calculateDiscountedPayback(), calculateIRR(), calculateNPV() (+17 more)

### Community 91 - "AGENTS.md"
Cohesion: 0.07
Nodes (25): 1. Arquitectura de Dos Servidores y Cero Afectación a Producción, 2. Integración con Graphify (`Graphify-Labs/graphify`), 3. Grupo de Subagentes Especializados, 4. Nuevas Funciones y Endpoints en Backend (API Gateway para Agentes IA), 5. Nuevas Pantallas Proyectadas en Frontend (SIPE Admin), 6. Catálogo de Actividades Automatizadas en n8n y Servidor de Automatizaciones, Commands, Deployment & Architecture (VPS Host) (+17 more)

### Community 92 - "CentroTutoriales.jsx"
Cohesion: 0.18
Nodes (16): SafeMarkdownView(), useTickets(), getCategoryMeta(), CentroTutoriales(), getProgressStorageKey(), getTutorialGallery(), loadImageAsJpegDataUrl(), loadSavedProgress() (+8 more)

### Community 93 - "consultas.js"
Cohesion: 0.08
Nodes (48): { authenticateToken, requirePermission }, { buildLatestPortalCostsMap, resolveFuelCostBreakdown }, dbModule, diffCalendarDaysYmd(), express, { getElSalvadorTodayYMD }, {
    normalizeStationName,
    getResumenMensualData,
    getResumenRangoVentasData,
    getComparativoAnualData
}, { registerConsultasCierresRoutes } (+40 more)

### Community 94 - "Modal"
Cohesion: 0.08
Nodes (51): Regla obligatoria para NUEVAS pantallas (no opcional), Responsive / Mobile, AssignMovementModal(), ConciliacionSecondaryTabs(), DocumentDetailModal(), PeriodosAuditoriaModal(), ReglasClasificacionModal(), ValidarSaldoModal() (+43 more)

### Community 95 - "sync-dgehm-direct.js"
Cohesion: 0.13
Nodes (21): axios, cleanNum(), dotenv, ensureLogDir(), fetchAllFuelPricesWithFallback(), {
    fetchLatestHistoryByStation,
    mergeSnapshotPreservingPrevious
}, fetchMirrorGasolinaSv(), fetchPrimaryDgehm() (+13 more)

### Community 96 - "ConsultaPedidos.jsx"
Cohesion: 0.25
Nodes (14): calculateOrderCost(), ConsultaPedidoDetailModal(), formatCurrency(), formatNumber(), OrderStatusBadge(), ConsultaPedidoReceiveModal(), formatCurrency(), formatNumber() (+6 more)

### Community 97 - "cierreContableService.js"
Cohesion: 0.09
Nodes (37): { authenticateToken, requirePermission }, {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
}, cierreManagePerms, cierreViewPerms, contabilizarBodySchema, { emitBankUpdate }, express, { getDb } (+29 more)

### Community 98 - "ref_node_assert"
Cohesion: 0.07
Nodes (19): assert, { describe, it }, assert, { describe, it }, assert, { describe, it }, salesHourlyService, solarEnergyService (+11 more)

### Community 99 - "webExplorer.js"
Cohesion: 0.10
Nodes (30): ALLOWED_SELF_HOSTS, assertPublicHostDns(), { authenticateToken, isAdminUser }, BLOCKED_FILE_EXTENSIONS, BLOCKED_HOSTNAMES, {
    checkRemoteBrowserHealth,
    fetchRemoteDownload,
    getUserRemoteSession
}, crypto, DOWNLOAD_EXTENSIONS (+22 more)

### Community 100 - "solarEnergyService.js"
Cohesion: 0.17
Nodes (22): buildEnterpriseGrowthSnapshot(), dbModule, runInitialServiceSeeds(), { seedInitialPortalOrders }, { seedSolarEnergyData }, seedInitialPortalOrders(), calcularRegistroDiarioAnalitico(), getCachedSolar() (+14 more)

### Community 101 - "markSchedulerStopped"
Cohesion: 0.36
Nodes (10): gracefulShutdown(), stopAutoSyncScheduler(), stopBirthdayScheduler(), stopMibotScheduler(), stopNasBackupSchedulers(), stopPaymentScheduler(), stopStationDiscrepancyWatcher(), stopTelegramSentinelScheduler() (+2 more)

### Community 102 - "energyLatamService.js"
Cohesion: 0.19
Nodes (17): checkPortalStatus(), cleanupStaleBrowserLocks(), fs, { getDb, withRetry }, getPortalCredentials(), isTransientPuppeteerError(), launchBrowser(), normalizeEstacion() (+9 more)

### Community 103 - "pedidoSuggestionUtils.js"
Cohesion: 0.32
Nodes (12): buildBucketStates(), calculateCompartmentSuggestion(), computeBucketMetrics(), deriveDefaultFuelPrices(), extractTankerSlots(), FUEL_META, FUEL_ORDER, packContiguousCompartments() (+4 more)

### Community 104 - "tutorials/index.js"
Cohesion: 0.27
Nodes (6): BANCOS_TUTORIALS, FLUJOS_MAESTROS_TUTORIALS, ALL_TUTORIALS, DIFFICULTY_STYLES, TUTORIAL_CATEGORIES, OPERACIONES_TUTORIALS

### Community 105 - "ref_path"
Cohesion: 0.10
Nodes (10): dbConfig, dotenv, mysql, path, mysql, path, mysql, path (+2 more)

### Community 106 - "conceptoRanking.js"
Cohesion: 0.49
Nodes (8): buildCharMap(), extractPrimaryText(), extractSecondaryText(), filterAndRankLocalConcepts(), findHighlightRanges(), getFrequencyBoost(), normalizeConceptText(), scoreConceptMatch()

### Community 107 - "bancosP0Remediation.test.js"
Cohesion: 0.13
Nodes (11): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+3 more)

### Community 108 - "src/utils/pedidoDurationUtils.js"
Cohesion: 0.38
Nodes (9): extractHour24(), formatDurationDays(), isReadingDayCompleted(), normalizeYMD(), projectDurationEndDate(), roundDurationDays(), shiftYMD(), toDurationTenths() (+1 more)

### Community 109 - "birthdayNotifier.js"
Cohesion: 0.18
Nodes (14): buildBirthdayEmailHtml(), cron, dbModule, formatSpanishDate(), getAccountingDb(), getDb(), getTodaysBirthdays(), nodemailer (+6 more)

### Community 110 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, backup:db, dev, lint, migrate:bancos, start, sync:dgehm, test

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

### Community 112 - "nasBackup.test.js"
Cohesion: 0.16
Nodes (15): authenticateNasAgentToken(), assert, { describe, it }, {
    encryptSecret,
    decryptSecret,
    generateAgentToken,
    hashSecret,
    timingSafeEqualHex
}, nasRouter, nasService, { requirePermission }, { sanitizeData } (+7 more)

### Community 113 - "ref_node_path"
Cohesion: 0.12
Nodes (20): assert, { describe, it }, path, { pathToFileURL }, assert, dbModule, { describe, it, afterEach }, {
    extractInvoiceFuelCosts,
    buildLatestPortalCostsMap,
    resolveFuelCostBreakdown
} (+12 more)

### Community 114 - "ref_express"
Cohesion: 0.03
Nodes (62): handleSchemaContext(), { authenticateToken, requirePermission }, bitacoraPerms, express, { getDb }, router, { sendSafeError }, { authenticateToken, requirePermission } (+54 more)

### Community 115 - "deploy.js"
Cohesion: 0.25
Nodes (6): { execSync }, path, parts, pkg, pkgPath, { readFileSync }

### Community 116 - "operationalRobustness.test.js"
Cohesion: 0.11
Nodes (14): assert, { closeExternalPools, closeAllPools }, { describe, it, afterEach }, fs, { getDateStr }, jwt, { JWT_SECRET }, path (+6 more)

### Community 117 - "remote-browser/package.json"
Cohesion: 0.12
Nodes (16): playwright-core, dependencies, dotenv, express, playwright-core, ws, description, dotenv (+8 more)

### Community 118 - "telegramProductivityService.js"
Cohesion: 0.06
Nodes (90): getElSalvadorNowSql(), getRealtimeIo(), canUserManageControlPagos(), crypto, dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    normalizeText,
    shiftDate,
    SPANISH_MONTH_NAMES
}, formatCumpleanosMessage(), { formatShortDM } (+82 more)

### Community 119 - "read_and_send_dgehm.js"
Cohesion: 0.30
Nodes (14): cleanNum(), formatIsoToDgehmDate(), httpRequest(), https, loadMysql2(), main(), matchStations(), normExact() (+6 more)

### Community 120 - "runBackupToNas"
Cohesion: 0.35
Nodes (16): axios, buildHttpsAgent(), createBadRequestError(), dsmListFiles(), dsmLogin(), dsmLogout(), dsmUploadFileStream(), ensureWebdavFolders() (+8 more)

### Community 121 - "salesHourlyService.js"
Cohesion: 0.32
Nodes (13): getAccountingDb(), compilarAnalisisHoras(), generarFallbackAnaliticoHoras(), { getAccountingDb, withRetry }, getFranjaCategoria(), getFranjaLabel(), getHorasPicoRango(), getHorasPicoVentas() (+5 more)

### Community 122 - "finanzas.js"
Cohesion: 0.08
Nodes (13): { authenticateToken, requirePermission }, {
    computeMovementFingerprint,
    isDateInClosedPeriod,
    summarizeChecksAging,
    recordBankAudit
}, dbModule, express, finanzasCatalogosPerms, { generateWithGeminiFallback }, { getElSalvadorTodayYMD, addDaysYMD, formatDateYMD }, mantenimientoViewPerms (+5 more)

### Community 123 - "remoteBrowserBridge.js"
Cohesion: 0.21
Nodes (12): attachRemoteBrowserSocketHandlers(), checkRemoteBrowserHealth(), fetchRemoteDownload(), getRemoteBrowserConfig(), getUserRemoteSession(), isRemoteBrowserConfigured(), markRemoteSessionClosedOwnership(), path (+4 more)

### Community 124 - "operationalAuditService.js"
Cohesion: 0.16
Nodes (21): formatYMD(), { branchToEmpId, formatYMD, normalizeSaasBranchId }, { buildMonthLikePatterns, parseBankDateDmyToIso }, dbModule, getAccountingDb(), getAuditoriaDineroEnTransito(), getDb(), { getElSalvadorTodayYMD, addDaysYMD } (+13 more)

### Community 125 - "telegramVisionAndPdf.test.js"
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

### Community 126 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, build, bump, dev, lint, preview, test

### Community 127 - "onedrive.js"
Cohesion: 0.18
Nodes (12): { authenticateToken, requirePermission }, express, findLatestFile(), navigateIntoFolder(), parseDateFromFileName(), parseRelativeDate(), router, scrapeItems() (+4 more)

### Community 128 - "autoSyncScheduler.js"
Cohesion: 0.15
Nodes (14): AUTO_SYNC_FORMATTED_HOURS, AUTO_SYNC_HOURS, cron, energyLatamService, executeAutoSyncCycle(), getAutoSyncStatus(), initAutoSyncScheduler(), lastSyncMetadata (+6 more)

### Community 129 - "executiveFlashService.js"
Cohesion: 0.18
Nodes (16): dbModule, enviarFlashPorEmail(), flashAiCache, formatFechaTexto(), { generateWithGeminiFallback }, getAccountingDb(), getDb(), { getElSalvadorTodayYMD, addDaysYMD, formatDateYMD } (+8 more)

### Community 130 - "DesignCanvas.jsx"
Cohesion: 0.67
Nodes (3): applySnap(), DesignCanvas(), react-konva

### Community 131 - "ExploradorWeb.jsx"
Cohesion: 0.13
Nodes (21): ColorIcon(), createColorIcon(), ICON_ALIASES, bundledCollections, blobToBase64(), clampRemoteViewport(), createInnerTab(), ExploradorWeb() (+13 more)

### Community 132 - "telegramAlerts.test.js"
Cohesion: 0.15
Nodes (7): assert, axios, { describe, it, beforeEach, afterEach }, {
    formatDiscrepancyAlertMessage,
    broadcastDiscrepancyAlerts,
    broadcastCustomAlert
}, jwt, { JWT_SECRET }, telegramRouter

### Community 133 - "stationDiscrepancyAudit.test.js"
Cohesion: 0.15
Nodes (12): generarAnalisisDescuadre(), mapCierreRowConExplicacion(), branchToEmpId, assert, consultasRouter, { describe, it }, assert, {
    auditStationCloseoutsAndRemesas,
    formatStationDiscrepancyAuditMessage,
    runStationDiscrepancyAlertCheck
} (+4 more)

### Community 134 - "getNasByIdRaw"
Cohesion: 0.22
Nodes (13): buildSynologyPullScript(), createNasServer(), deleteNasServer(), getEffectiveAgentToken(), getNasByIdRaw(), getSynologySetupPackage(), initNasBackupScheduler(), isPrivateIpAddress() (+5 more)

### Community 135 - "getConsolidadoVentasData"
Cohesion: 0.24
Nodes (11): getAccountingDb(), getConsolidadoVentasData(), getCortesTiendaData(), getDb(), getExternalDb(), getPreciosEstacionData(), getTurnosPorEmpresa(), withRetry() (+3 more)

### Community 136 - "WorkspaceTabViewport.jsx"
Cohesion: 0.29
Nodes (7): LoadingFallback(), SplitPaneFrame(), SplitScreenPicker(), WorkspaceTabViewport(), getRouteElement(), TabActivityContext, TabActivityProvider()

### Community 137 - "adm0038WebExplorer.test.js"
Cohesion: 0.18
Nodes (10): assert, { describe, it }, express, fs, http, path, { pathToFileURL }, {
    registerRemoteSessionOwnership,
    getUserRemoteSession
} (+2 more)

### Community 138 - "paymentNotifier.js"
Cohesion: 0.22
Nodes (13): buildPaymentEmailHtml(), cron, formatCurrency(), formatSpanishDate(), { getDb, getExternalDb }, getDuePayments(), nodemailer, {
    registerScheduler,
    recordSchedulerRun,
    markSchedulerStopped
} (+5 more)

### Community 139 - "architectureAndContracts.test.js"
Cohesion: 0.25
Nodes (7): assert, BACKEND_ROOT, collectJsFiles(), { describe, it }, dfs(), fs, path

### Community 140 - "ControlNAS.jsx"
Cohesion: 0.27
Nodes (10): ControlNAS(), EMPTY_FORM, formatBytes(), formatDateTime(), formatDuration(), FREQUENCY_OPTIONS, getStatusBadgeMeta(), isPrivateIpClient() (+2 more)

### Community 141 - "validateAndNormalizeNasPayload"
Cohesion: 0.31
Nodes (10): resolveDefaultPort(), runCommandNoShell(), runScpUpload(), runSshExec(), validateAndNormalizeNasPayload(), validateSafeHost(), validateSafeLocalMountPath(), validateSafeRemotePath() (+2 more)

### Community 142 - "001_catalogo_conceptos.js"
Cohesion: 0.28
Nodes (6): BASE_CONCEPTOS, buildSeedConceptos(), { CONCEPTOS_SUGERIDOS }, normalizeConceptDescription(), SEED_CONCEPTOS, CONCEPTOS_SUGERIDOS

### Community 143 - "dgehmService.js"
Cohesion: 0.31
Nodes (8): cleanNum(), fetchDgehmPrices(), {
    fetchLatestHistoryByStation,
    mergeSnapshotPreservingPrevious
}, fs, { getElSalvadorTodayYMD }, normalizeName(), path, syncDgehmWithDatabase()

### Community 144 - "inteligencia.js"
Cohesion: 0.13
Nodes (22): {
    auditStationCloseoutsAndRemesas,
    runStationDiscrepancyAlertCheck
}, { authenticateToken, requirePermission }, express, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getFlashEjecutivo, enviarFlashPorEmail }, { getFlujoCajaProyectado }, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia } (+14 more)

### Community 147 - "fuelMarginCosts.js"
Cohesion: 0.42
Nodes (8): buildBreakdownFromBase(), buildBreakdownFromTotal(), buildLatestPortalCostsMap(), classifyFuelProduct(), extractInvoiceFuelCosts(), parseNumericString(), resolveFuelCostBreakdown(), round5()

### Community 148 - "operationalIntelligenceV2.test.js"
Cohesion: 0.17
Nodes (9): aiRouter, assert, dbModule, { describe, it, afterEach }, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia }, { getTanquesAutonomia, getAuditoriaMermas } (+1 more)

### Community 149 - "App.jsx"
Cohesion: 0.12
Nodes (23): Frontend Conventions, App(), DashboardLayout, Login, PermissionRoute(), ProtectedRoute(), ConfirmProvider(), formatTimeAgo() (+15 more)

### Community 150 - "ssrfGuard.js"
Cohesion: 0.31
Nodes (6): assertUrlSafeToVisit(), assertPublicHostDns(), BLOCKED_HOSTNAMES, isPrivateIpAddress(), net, validatePublicWebUrl()

### Community 151 - "middleware/bitacora.js"
Cohesion: 0.47
Nodes (5): Bitácora (Audit Log), autoLogMiddleware(), { getDb }, logAction(), sanitizeData()

### Community 152 - "telegramVoice.test.js"
Cohesion: 0.25
Nodes (3): assert, { describe, it }, {
    sanitizeAudioMimeType,
    sanitizeGeminiApiKey,
    getGeminiApiKey,
    transcribeTelegramVoice
}

### Community 153 - "analyzeRegexAstForRedos"
Cohesion: 0.43
Nodes (7): analyzeRegexAstForRedos(), getCharClassDomain(), getCharDomainBit(), parseEscapeAtom(), parseQuantifierAt(), readCharClassUnit(), regexAtomsOverlap()

### Community 154 - "CommandPalette.jsx"
Cohesion: 0.52
Nodes (5): CommandPalette(), TICKET_KEYWORDS, copyTextToClipboard(), evaluateSafeMath(), evaluateSafeMathNumeric()

### Community 155 - "safeJsonParse"
Cohesion: 0.53
Nodes (6): discoverSourceDatabases(), getOverview(), getPrimaryMySqlConfig(), listBackupLogs(), resolveTargetDatabasesForNas(), safeJsonParse()

### Community 156 - "validate.js"
Cohesion: 0.70
Nodes (4): isPlainObject(), isValidCalendarDateString(), validateAndNormalizeField(), validateRequest()

### Community 157 - "WorkspaceTabsBar.jsx"
Cohesion: 0.80
Nodes (3): TabBarOptionsMenu(), TabContextMenu(), WorkspaceTabsBar()

### Community 158 - "agregar_nuevo_modulo.md"
Cohesion: 0.50
Nodes (3): 1. Definir el Módulo en `navigation.js`, 2. ¡CRÍTICO! Registrar en `allNavCategories`, 3. Registrar las Rutas en `App.jsx`

### Community 159 - "useWorkspaceTabShortcuts.js"
Cohesion: 0.83
Nodes (3): hasBlockingDialogOpen(), isTypingTarget(), useWorkspaceTabShortcuts()

### Community 160 - "getDb"
Cohesion: 0.67
Nodes (3): getDb(), getGraphifyStatsSafe(), handleAgentsControlCenter()

## Knowledge Gaps
- **28 isolated node(s):** `axios`, `axios-cookiejar-support`, `dotenv`, `express`, `tough-cookie` (+23 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 2050 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `lazyPages.js`, `DesignCanvas.jsx`, `frontend/package.json`, `ExploradorWeb.jsx`, `WorkspaceTabViewport.jsx`, `api.js`, `ControlNAS.jsx`, `App.jsx`, `CommandPalette.jsx`, `WorkspaceTabsBar.jsx`, `useToast`, `useWorkspaceTabShortcuts.js`, `useCachedApiAndLazyExport.test.js`, `errorDiagnostics.js`, `DashboardLayout.jsx`, `MovimientosBancarios.jsx`, `useConfirm`, `themeUtils.js`, `FinanzasPrestamos.jsx`, `CentroTutoriales.jsx`, `Modal`, `ConsultaPedidos.jsx`?**
  _High betweenness centrality (0.038) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `useToast()` (e.g. with `Frontend Conventions` and `Regla obligatoria para NUEVAS pantallas (no opcional)`) actually correct?**
  _`useToast()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `axios`, `axios-cookiejar-support`, `dotenv` to the rest of the system?**
  _28 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `telegramImprovementsAB.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.07536231884057971 - nodes in this community are weakly interconnected._
- **Why does `mysql2` connect `ref_path` to `db.js`, `config.js`, `round2`, `nasBackupService.js`, `backend/package.json`, `backup-db.js`?**
  _High betweenness centrality (0.018) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `handleSmartNaturalLanguageQuery()` (e.g. with `telegramBotService.js` and `noReplyKeyboardFn()`) actually correct?**
  _`handleSmartNaturalLanguageQuery()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `lazyPages.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05827505827505827 - nodes in this community are weakly interconnected._