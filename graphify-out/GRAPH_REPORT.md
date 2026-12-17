# Graph Report - SIPEOFI  (2026-12-17)

## Corpus Check
- 411 files · ~1,211,273 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: (none) 3, .example 2, .bat 2)

## Summary
- 4362 nodes · 12583 edges · 157 communities (150 shown, 7 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 877 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `a0df9b2e`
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
- bancosBloquesABC.test.js
- react
- ticketService.js
- TicketContext.jsx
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
- getDateStr
- useToast
- ticketTelegramAgyService.js
- consultasAnticiposRoutes.js
- businessGrowthAgyService.js
- parseStrictDBDate
- db.js
- scripts
- mibotNotifierService.js
- handleSmartNaturalLanguageQuery
- stationDiscrepancyAuditService.js
- conciliacion.js
- ref_node_fs
- fix_inverted_legacy_movimientos.js
- telegramAuditorService.js
- telegramProductivityAndPagos.test.js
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
- ref_node_path
- errorDiagnostics.js
- migrate-bancos.js
- e2eHarness.helper.js
- handleIncomingMessage
- getDb
- requirePermission
- TransferenciasBancarias.jsx
- getElSalvadorTodayYMD
- bancosM1B.test.js
- config.js
- bancosM1C.test.js
- sync_portal_pedidos.sh
- dgehmService.js
- useConfirm
- securityAndAuditFixes.test.js
- tareasAttachments.test.js
- telegramGeminiService.js
- sync_dgehm_precios.sh
- conceptosPredictivosService.js
- consultaPedidos.js
- themeUtils.js
- andelsaTelegramBot.test.js
- sysSaasService.js
- cierreContable.js
- telegramAgentSentinelCD.test.js
- tasks.js
- telegramSentinelService.js
- solarEnergyService.js
- FinanzasPrestamos.jsx
- AGENTS.md
- bancosIntegrityService.js
- consultas.js
- ConciliacionBancaria.jsx
- sync-dgehm-direct.js
- Modal
- cierreContableService.js
- ref_node_assert
- express
- energyLatamService.js
- telegramFinanceApprovalService.js
- salesHourlyService.js
- pedidoSuggestionUtils.js
- tutorials/index.js
- ref_path
- conceptoRanking.js
- bancosP0Remediation.test.js
- src/utils/pedidoDurationUtils.js
- birthdayNotifier.js
- DashboardLayout.jsx
- telegramAdvancedCapabilities.test.js
- localLlmFallbackService.js
- admTicketsValidation.test.js
- auth.test.js
- deploy.js
- operationalRobustness.test.js
- telegramProductivityService.js
- telegramControlPagosAndBirthdaysService.js
- read_and_send_dgehm.js
- securityAndFixesP0P1.test.js
- cierreContable.test.js
- finanzas.js
- sendSafeError
- operationalAuditService.js
- telegramVisionAndPdf.test.js
- scripts
- onedrive.js
- autoSyncScheduler.js
- executiveFlashService.js
- agregar_nuevo_modulo.md
- ColorIcon.jsx
- telegramAlerts.test.js
- telegramTextAndDates.js
- WorkspaceTabViewport.jsx
- ControlNAS.jsx
- telegramSpanishScheduleParser.js
- supportTickets.test.js
- paymentNotifier.js
- architectureAndContracts.test.js
- competenciaLatestPrices.test.js
- telegramBankActionsService.js
- telegramVoice.test.js
- 001_catalogo_conceptos.js
- inteligencia.js
- fuelIntelligence.js
- operationalIntelligenceV2.test.js
- App.jsx
- profitabilityService.js
- telegramSecurity.test.js
- rrhh.js
- ticketDiagnostics.js
- useWorkspaceTabShortcuts.js
- competenciaSearchUtils.js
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
- `🔒 Seguridad y Control de Acceso` --references--> `requirePermission()`  [INFERRED]
  README.md → backend/middleware/auth.js

## Import Cycles
- None detected.

## Communities (157 total, 7 thin omitted)

### Community 0 - "telegramImprovementsAB.test.js"
Cohesion: 0.10
Nodes (24): CHRONIC_BANK_CATEGORIES, buildSessionKey(), dbModule, deleteTelegramSession(), ensuredSessionPools, ensureTelegramSessionsSchema(), loadTelegramSession(), pruneExpiredTelegramSessions() (+16 more)

### Community 1 - "lazyPages.js"
Cohesion: 0.05
Nodes (66): ADMIN_ROLE_NAMES, ROUTE_BY_FULL_PATH, AsistenteIA, BackupDBCheck, Bitacora, Carriers, CentroTutoriales, CheckDesigner (+58 more)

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
Cohesion: 0.09
Nodes (21): axios, eslint, name, private, type, version, applySnap(), DesignCanvas() (+13 more)

### Community 4 - "server.js"
Cohesion: 0.03
Nodes (65): aiLimiter, aiRoutes, allowedOrigins, apiLimiter, app, { authenticateToken, requireRole, requirePermission, isAdminUser, JWT_SECRET, isUserRevoked, resolveLiveUserAuthState }, authRoutes, { autoLogMiddleware } (+57 more)

### Community 5 - "operaciones.js"
Cohesion: 0.06
Nodes (50): withTransaction(), addDaysYMD(), aggregateTankHistoryRows(), authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, buildCompactPresetValue(), buildEstacionFilterClause(), calculateHasMore() (+42 more)

### Community 6 - "telegramMediaInsightsService.js"
Cohesion: 0.05
Nodes (55): canUserManageControlPagos(), analyzeTelegramImageReceipt(), BITMAP_FONT_5X7, buildAndSendExecutiveAudio(), buildAndSendTopicChart(), buildChartSvgHtml(), buildExecutiveAudioScript(), CHART_PALETTE (+47 more)

### Community 7 - "infraObservabilityAndMigrations.test.js"
Cohesion: 0.08
Nodes (37): gracefulShutdown(), stopAutoSyncScheduler(), { CONCEPTOS_SUGERIDOS }, initBirthdayScheduler(), stopBirthdayScheduler(), stopMibotScheduler(), stopNasBackupSchedulers(), initPaymentScheduler() (+29 more)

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

### Community 9 - "bancosBloquesABC.test.js"
Cohesion: 0.05
Nodes (35): aiRouter, assert, axios, { describe, it, beforeEach, afterEach }, jwt, { JWT_SECRET }, assert, {
    computeAccountsReconciliationSummaryBatch
} (+27 more)

### Community 10 - "react"
Cohesion: 0.07
Nodes (42): SipeBrandLogo(), TabBarOptionsMenu(), TabContextMenu(), WorkspaceTabsBar(), PropertyPanel(), DesignerView(), ZOOM_LEVELS, FormatManager() (+34 more)

### Community 11 - "ticketService.js"
Cohesion: 0.09
Nodes (61): acknowledgeResolution(), addTicketMessage(), AGY_MODEL_ALIASES, approveAndGeneratePlan(), autoTriageTicketsForAi(), AVAILABLE_AGY_MODELS, buildAgyPlanApprovalKeyboard(), buildAiPromptPackage() (+53 more)

### Community 12 - "TicketContext.jsx"
Cohesion: 0.08
Nodes (33): CommandPalette(), TICKET_KEYWORDS, PRIORITIES, QuickTicketModal(), TYPES, COLORS, drawShape(), ScreenshotAnnotatorModal() (+25 more)

### Community 13 - "tier5_adversarial.e2e.js"
Cohesion: 0.04
Nodes (51): UPLOADS_DIR, makeLargeString(), makeSizedValidPdfDataUrl(), makeSizedValidWebpDataUrl(), VALID_JPEG_BUFFER, VALID_PDF_BUFFER, VALID_PNG_BUFFER, VALID_WEBP_BUFFER (+43 more)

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
Cohesion: 0.18
Nodes (26): dbModule, drawReciboSection(), exportBancario(), formatCurrency(), formatFechaHora(), generatePlanillaReportePDF(), generateReciboIndividualPDF(), generateRecibosMasivosPDF() (+18 more)

### Community 19 - "backend/package.json"
Cohesion: 0.07
Nodes (29): author, description, devDependencies, eslint, nodemon, axios, eslint, keywords (+21 more)

### Community 20 - "recordatoriosPagosService.js"
Cohesion: 0.09
Nodes (44): normalizeIncomingReceipts(), BANK_RECONCILIABLE_METHODS, buildLegacyFormaPagoSummary(), computePaymentBalance(), crypto, DEFAULT_CASH_SOURCES, deleteReceiptFile(), detectNativeTablesState() (+36 more)

### Community 21 - "5. Resumen de Módulos y Tablas Principales"
Cohesion: 0.06
Nodes (30): 1. Información General de Conexión, 2. Arquitectura Multi-Tenant (Regla Crítica), 3.1. `account_types` (Tipos de Cuenta - Global), 3.2. `entry_types` (Tipos de Partida Contable - Global), 3.3. `chart_of_accounts` (Catálogo de Cuentas Contables), 3.4. `accounting_entries` (Cabecera de Partidas Contables), 3.5. `accounting_entry_lines` (Líneas de Partida Contable), 3.6. `accounting_entry_correlativos` (Control de Correlativos) (+22 more)

### Community 22 - "bankStatementParserService.js"
Cohesion: 0.08
Nodes (51): ALLOWED_STATEMENT_MIMES, analyzeRegexAstForRedos(), applyClassificationRules(), BANK_PROFILES, createBadRequestError(), crypto, detectDateOrderMDY(), detectGroupedMatches() (+43 more)

### Community 23 - "bancos.js"
Cohesion: 0.07
Nodes (33): { authenticateToken, requirePermission }, bancosViewPerms, chequerasManagePerms, chequerasViewPerms, cleanupPendingIdempotency(), crypto, cuentasManagePerms, deleteMovementReceiptFileIfUnreferenced() (+25 more)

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

### Community 28 - "getDateStr"
Cohesion: 0.16
Nodes (33): buildLiveProjectContext(), buildWeeklyExecutiveDossierPayload(), {
    BANK_NAME_MAP,
    escapeHtml,
    getDateStr,
    normalizeText,
    SPANISH_MONTH_NAMES,
    KNOWN_STATIONS,
    findStationById,
    findFuelByKey
}, buildLocalAccountBalances(), calcPriceDiff(), { computeAccountsReconciliationSummaryBatch, round2 }, dbModule, extractCompetitorBrand() (+25 more)

### Community 29 - "useToast"
Cohesion: 0.07
Nodes (88): CalendarGrid(), DAYS, getStatusColor(), MONTHS, CierreContableModal(), getCuentaId(), getDefaultMonthStart(), ESTRATEGIA_TABS (+80 more)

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
Nodes (34): applyFlexibleTextEdit(), autoBuildKnowledgeFromEcosystem(), buildEnterpriseGrowthSnapshot(), calculatePMT(), dbModule, detectLocalAgyBinary(), emitCrecimientoAgySocket(), ensureCrecimientoSchema() (+26 more)

### Community 33 - "parseStrictDBDate"
Cohesion: 0.09
Nodes (34): createUnifiedMockDb(), {
    parseStrictDBDate,
    computeMovementFingerprint
}, { authenticateToken, requirePermission }, dbModule, { ensureRecordatoriosPagosTables }, express, { getElSalvadorTodayYMD }, {
    round2,
    parseStrictPositiveAmount,
    parseStrictDBDate,
    computeMovementFingerprint,
    isDateInClosedPeriod,
    recordBankAudit,
    emitBankUpdate
} (+26 more)

### Community 34 - "db.js"
Cohesion: 0.05
Nodes (42): closeAllPools(), closeExternalPools(), configCache, dbConfig, dotenv, externalPools, { generateAgentToken }, getDbIfReady() (+34 more)

### Community 35 - "scripts"
Cohesion: 0.20
Nodes (9): name, private, scripts, build, build:all, deploy, lint, test (+1 more)

### Community 36 - "mibotNotifierService.js"
Cohesion: 0.07
Nodes (62): addMinutesToSvSql(), buildMibotInlineKeyboard(), canActorModifyProgramacion(), cancelMibotProgramacion(), checkLinkedPaymentStatus(), computeNextScheduleSql(), createMibotProgramacion(), cron (+54 more)

### Community 37 - "handleSmartNaturalLanguageQuery"
Cohesion: 0.09
Nodes (76): formatStationDiscrepancyAuditMessage(), formatChequesVencidosMessage(), formatPendingReaperturasMessage(), handleSmartNaturalLanguageQuery(), formatControlPagosMessage(), formatPaymentLineItem(), filterBankOrChequeraAccounts(), analyzeNegativeFeedbackBatch() (+68 more)

### Community 38 - "stationDiscrepancyAuditService.js"
Cohesion: 0.15
Nodes (21): auditStationCloseoutsAndRemesas(), buildAlertEntriesFromAudit(), cron, dbModule, ensuredAuditPools, ensureDiscrepancyAlertSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr,
    shiftDate
}, extractDeclaredTotalFromComment() (+13 more)

### Community 39 - "conciliacion.js"
Cohesion: 0.05
Nodes (65): { authenticateToken, requirePermission }, { authenticateToken, requirePermission }, dbModule, express, { getElSalvadorTodayYMD }, {
    round2,
    parseStrictPositiveAmount,
    parseStrictDBDate,
    isDateInClosedPeriod,
    recordBankAudit,
    beginIdempotentRequest,
    saveIdempotentResponse,
    emitBankUpdate
}, router, { sendSafeError } (+57 more)

### Community 40 - "ref_node_fs"
Cohesion: 0.08
Nodes (16): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, http, jwt, { JWT_SECRET } (+8 more)

### Community 41 - "fix_inverted_legacy_movimientos.js"
Cohesion: 0.12
Nodes (24): buildBackupTableName(), buildDbConfigFromEnv(), buildRollbackSql(), buildSqlFilters(), classifyMovementForSignFix(), DEFAULT_INFLOW_CODES, DEFAULT_OUTFLOW_CODES, main() (+16 more)

### Community 42 - "telegramAuditorService.js"
Cohesion: 0.14
Nodes (28): maskToken(), activeUsers, checkDatabasesHealth(), checkFeedbackMetrics(), clearErrors(), errorBuffer, formatDiagnosticsMessage(), getActiveUsersCount() (+20 more)

### Community 43 - "telegramProductivityAndPagos.test.js"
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

### Community 44 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, axios, html2canvas, @iconify/react, jspdf, jspdf-autotable, konva, lucide-react (+7 more)

### Community 45 - "telegram.js"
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
}, { getDb, getExternalDb } (+10 more)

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
Cohesion: 0.04
Nodes (75): { auditStationCloseoutsAndRemesas }, broadcastCustomAlert(), broadcastDiscrepancyAlerts(), dbModule, {
    escapeHtml,
    moneyFmt,
    numFmt,
    toDisplayDate,
    getDateStr,
    parseUserDate,
    resolveStationId
}, fetchAuthorizedAlertUsers(), formatDiscrepancyAlertMessage(), { getConsolidadoVentas } (+67 more)

### Community 57 - "Reglas de Git, Commits y Sincronización Remota"
Cohesion: 0.40
Nodes (4): 1. Verificación y Sincronización Previa a cualquier Push, 2. Commits Atómicos, 3. Mensajes de Commit Estrictamente en Español, Reglas de Git, Commits y Sincronización Remota

### Community 58 - "devDependencies"
Cohesion: 0.17
Nodes (12): devDependencies, eslint, eslint-plugin-react, eslint-plugin-react-hooks, eslint-plugin-react-refresh, @iconify-json/flat-color-icons, @iconify-json/fluent-color, @iconify-json/fluent-emoji-flat (+4 more)

### Community 60 - "ref_crypto"
Cohesion: 0.14
Nodes (16): acquireMigrationLock(), computeMigrationChecksum(), crypto, fs, { logger }, ORDERED_MIGRATIONS, path, runMigrations() (+8 more)

### Community 61 - "ref_node_path"
Cohesion: 0.07
Nodes (23): calculatePMT(), assert, { describe, it }, path, { pathToFileURL }, assert, express, http (+15 more)

### Community 62 - "errorDiagnostics.js"
Cohesion: 0.14
Nodes (9): ErrorBoundary, clearErrorLogs(), copyDiagnosticToClipboard(), errorLogBuffer, generateDiagnosticReport(), getRecentErrorLogs(), recordApiError(), recordDiagnosticLog() (+1 more)

### Community 63 - "migrate-bancos.js"
Cohesion: 0.16
Nodes (20): { computeMovementFingerprint, round2 }, ensureMainSchema(), { getElSalvadorTodayYMD }, { initDB, getDb, getExternalDb, withTransaction, closeAllPools }, insertInBatches(), isValidCalendarDate(), migrateBanks(), { normalizeConceptText } (+12 more)

### Community 64 - "e2eHarness.helper.js"
Cohesion: 0.09
Nodes (29): BACKEND_ROOT, createE2eHarness(), {
    createSocketIoSpy,
    createTelegramAxiosSpy,
    createGeminiSdkSpy
}, { createUnifiedMockDb }, dbModule, express, fs, http (+21 more)

### Community 65 - "handleIncomingMessage"
Cohesion: 0.09
Nodes (50): mapLocalLlmIntentToCommandText(), computePollingBackoffMs(), getAccountingDb(), getDb(), getExternalDb(), handleCallbackQuery(), handleIncomingMessage(), initTelegramBot() (+42 more)

### Community 66 - "getDb"
Cohesion: 0.20
Nodes (13): fetchCachedExternalConfig(), getDb(), getExternalDb(), initDB(), { getExternalDb }, up(), { getDb, getExternalDb }, up() (+5 more)

### Community 67 - "requirePermission"
Cohesion: 0.18
Nodes (17): requirePermission(), authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, buildSyncServicePrincipal(), COMPETENCIA_SYNC_PERMS, crypto, dbModule, express (+9 more)

### Community 68 - "TransferenciasBancarias.jsx"
Cohesion: 0.11
Nodes (38): assert, CHECK_PDF_SERVICE_PATH, { describe, it, beforeEach, afterEach }, FRONTEND_PAGES_DIR, FRONTEND_UTILS_DIR, fs, path, classifyCheckAgingLocal() (+30 more)

### Community 69 - "getElSalvadorTodayYMD"
Cohesion: 0.09
Nodes (26): toDBDate(), toDisplayDate(), { authenticateToken, requirePermission }, { CHEQUE_APPROVAL_THRESHOLD_USD, createAndNotifyApprovalRequest }, chequeManagePerms, chequePrintPerms, chequeViewPerms, contadoPerms (+18 more)

### Community 70 - "bancosM1B.test.js"
Cohesion: 0.11
Nodes (18): apiCall(), assert, { computeAccountReconciliationSummary }, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware } (+10 more)

### Community 71 - "config.js"
Cohesion: 0.16
Nodes (12): { authenticateToken, requireRole }, dbModule, express, getDb(), invalidateConfigCache(), nodemailer, parseValidPort(), router (+4 more)

### Community 72 - "bancosM1C.test.js"
Cohesion: 0.10
Nodes (19): assert, CREATED_TEST_FILES, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http (+11 more)

### Community 74 - "dgehmService.js"
Cohesion: 0.29
Nodes (9): fetchLatestHistoryByStation(), cleanNum(), fetchDgehmPrices(), {
    fetchLatestHistoryByStation,
    mergeSnapshotPreservingPrevious
}, fs, { getElSalvadorTodayYMD }, normalizeName(), path (+1 more)

### Community 75 - "useConfirm"
Cohesion: 0.11
Nodes (46): ConfirmContext, useConfirm(), ControlPagosModal(), formatDateShort(), getMethodCategory(), getMethodLabel(), mc(), OPERATION_TYPES (+38 more)

### Community 76 - "securityAndAuditFixes.test.js"
Cohesion: 0.10
Nodes (17): TAX_DEFAULTS, GEMINI_FALLBACK_MODELS, assert, { calcularEstadoPagoDte }, { computePaymentBalance }, dbModule, { describe, it }, fs (+9 more)

### Community 77 - "tareasAttachments.test.js"
Cohesion: 0.10
Nodes (18): assert, axios, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http (+10 more)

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
Cohesion: 0.13
Nodes (28): validateAndNormalizeReglaPayload(), validateClassificationRulePattern(), matchClassificationRule(), ABBREVIATION_EXPANSIONS, buildReadableMotivo(), computeRecencyBonus(), computeSimilarityScore(), computeStatementMatchScore() (+20 more)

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

### Community 85 - "cierreContable.js"
Cohesion: 0.11
Nodes (18): isPlainObject(), isValidCalendarDateString(), validateAndNormalizeField(), validateRequest(), { authenticateToken, requirePermission }, {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
}, cierreManagePerms, cierreViewPerms (+10 more)

### Community 86 - "telegramAgentSentinelCD.test.js"
Cohesion: 0.07
Nodes (38): appendToHistory(), askConversationalAgent(), cleanExpiredSessions(), clearConversation(), clearLiveContextCache(), consultasModule, conversationHistory, dbModule (+30 more)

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

### Community 89 - "solarEnergyService.js"
Cohesion: 0.09
Nodes (26): calcularRegistroDiarioAnalitico(), clearSolarCache(), getCachedSolar(), { getDb, withRetry }, getDeterministicVariation(), getInstalacionesSolares(), getSolarAhorroDiario(), getSolarAhorroMensual() (+18 more)

### Community 90 - "FinanzasPrestamos.jsx"
Cohesion: 0.19
Nodes (27): SafeMarkdownView(), FinanzasAsesor(), FinanzasCalculadora(), FinanzasInversiones(), FinanzasPrestamos(), formatLocalYMD(), calculateBCRatio(), calculateDiscountedPayback() (+19 more)

### Community 91 - "AGENTS.md"
Cohesion: 0.07
Nodes (25): 1. Arquitectura de Dos Servidores y Cero Afectación a Producción, 2. Integración con Graphify (`Graphify-Labs/graphify`), 3. Grupo de Subagentes Especializados, 4. Nuevas Funciones y Endpoints en Backend (API Gateway para Agentes IA), 5. Nuevas Pantallas Proyectadas en Frontend (SIPE Admin), 6. Catálogo de Actividades Automatizadas en n8n y Servidor de Automatizaciones, Commands, Deployment & Architecture (VPS Host) (+17 more)

### Community 92 - "bancosIntegrityService.js"
Cohesion: 0.07
Nodes (43): handleCuentaResumen(), AGING_BUCKETS_META, canCloseConciliacion(), classifyCheckAging(), computeAccountLedgerKardex(), computeAccountReconciliationSummary(), computeAccountsReconciliationSummaryBatch(), consumeTalonarioNumber() (+35 more)

### Community 93 - "consultas.js"
Cohesion: 0.06
Nodes (71): { authenticateToken, requirePermission }, { buildLatestPortalCostsMap, resolveFuelCostBreakdown }, dbModule, express, generarAnalisisDescuadre(), getAccountingDb(), getConsolidadoVentasData(), getCortesTiendaData() (+63 more)

### Community 94 - "ConciliacionBancaria.jsx"
Cohesion: 0.06
Nodes (59): Regla obligatoria para NUEVAS pantallas (no opcional), CatalogoConceptosModal(), EMPTY_FORM, TIPO_BADGE_META, buildSourceBadge(), ConceptoAutocomplete(), HighlightedText(), normalizeSignoParam() (+51 more)

### Community 95 - "sync-dgehm-direct.js"
Cohesion: 0.13
Nodes (22): axios, cleanNum(), dotenv, ensureLogDir(), fetchAllFuelPricesWithFallback(), {
    fetchLatestHistoryByStation,
    mergeSnapshotPreservingPrevious
}, fetchMirrorGasolinaSv(), fetchPrimaryDgehm() (+14 more)

### Community 96 - "Modal"
Cohesion: 0.12
Nodes (37): 4. Modales de Creación y Edición de Registros, Reglas para Formularios:, Modal(), calculateOrderCost(), ConsultaPedidoDetailModal(), formatCurrency(), formatNumber(), OrderStatusBadge() (+29 more)

### Community 97 - "cierreContableService.js"
Cohesion: 0.12
Nodes (29): normalizeMovementDirection(), buildPrePartidasPreview(), buildPrePartidasPreviewInternal(), contabilizarPrePartida(), createServiceError(), findSuggestedCodCtaFromCatalogo(), findSuggestedCodCtaFromRules(), generateCorrelativeNumPartida() (+21 more)

### Community 98 - "ref_node_assert"
Cohesion: 0.06
Nodes (25): assert, {
    computeAccountReconciliationSummary,
    computeAccountsReconciliationSummaryBatch
}, crypto, { describe, it, after }, { initDB, getDb, withTransaction, closeAllPools }, path, assert, dbModule (+17 more)

### Community 99 - "express"
Cohesion: 0.11
Nodes (22): ALLOWED_SELF_HOSTS, assertPublicHostDns(), { authenticateToken }, BLOCKED_HOSTNAMES, evaluateFrameHeaders(), express, isPrivateIpAddress(), net (+14 more)

### Community 100 - "energyLatamService.js"
Cohesion: 0.11
Nodes (27): getPuppeteer(), dbModule, runInitialServiceSeeds(), { seedInitialPortalOrders }, { seedSolarEnergyData }, getPuppeteer(), checkPortalStatus(), cleanupStaleBrowserLocks() (+19 more)

### Community 101 - "telegramFinanceApprovalService.js"
Cohesion: 0.14
Nodes (25): getUserEffectivePermissions(), buildApprovalCardMarkup(), buildApprovalCardMessage(), canUserApproveFinancialOp(), createAndNotifyApprovalRequest(), dbModule, ensureApprovalsSchema(), ensuredApprovalPools (+17 more)

### Community 102 - "salesHourlyService.js"
Cohesion: 0.21
Nodes (17): getAccountingDb(), compilarAnalisisHoras(), generarFallbackAnaliticoHoras(), { getAccountingDb, withRetry }, getFranjaCategoria(), getFranjaLabel(), getHorasPicoRango(), getHorasPicoVentas() (+9 more)

### Community 103 - "pedidoSuggestionUtils.js"
Cohesion: 0.32
Nodes (12): buildBucketStates(), calculateCompartmentSuggestion(), computeBucketMetrics(), deriveDefaultFuelPrices(), extractTankerSlots(), FUEL_META, FUEL_ORDER, packContiguousCompartments() (+4 more)

### Community 104 - "tutorials/index.js"
Cohesion: 0.27
Nodes (6): BANCOS_TUTORIALS, FLUJOS_MAESTROS_TUTORIALS, ALL_TUTORIALS, DIFFICULTY_STYLES, TUTORIAL_CATEGORIES, OPERACIONES_TUTORIALS

### Community 105 - "ref_path"
Cohesion: 0.10
Nodes (11): dbConfig, dotenv, mysql, path, mysql, path, mysql, path (+3 more)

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

### Community 110 - "DashboardLayout.jsx"
Cohesion: 0.13
Nodes (22): SidebarCollapsedFlyout(), allNavCategories, bancosMenu, bancosReportes, catalogItems, configuracionMenu, consultasEstaciones, consultasItemsRoot (+14 more)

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

### Community 112 - "localLlmFallbackService.js"
Cohesion: 0.18
Nodes (18): generateGeminiContentWithFallback(), resolveAiClient(), ALLOWED_STATION_IDS, checkLocalLlmHealth(), classifyNaturalIntentWithLocalLlm(), convertGeminiContentsToOllamaMessages(), generateWithLocalLlm(), { getElSalvadorNowParts } (+10 more)

### Community 113 - "admTicketsValidation.test.js"
Cohesion: 0.13
Nodes (24): assert, dbModule, { describe, it, afterEach }, {
    extractInvoiceFuelCosts,
    buildLatestPortalCostsMap,
    resolveFuelCostBreakdown
}, { getHomeResumenInteligente }, path, { pathToFileURL }, buildBreakdownFromBase() (+16 more)

### Community 114 - "auth.test.js"
Cohesion: 0.06
Nodes (33): isAdminUser(), requireRole(), { authenticateToken, requirePermission, requireRole, isAdminUser, JWT_SECRET, revokeUser, restoreUser, invalidateUserAuthCache, invalidateRoleAuthCache }, bcrypt, dbModule, express, findLoginUser(), getDb() (+25 more)

### Community 115 - "deploy.js"
Cohesion: 0.25
Nodes (6): { execSync }, path, parts, pkg, pkgPath, { readFileSync }

### Community 116 - "operationalRobustness.test.js"
Cohesion: 0.05
Nodes (39): assert, { closeExternalPools, closeAllPools }, { describe, it, afterEach }, fs, { getDateStr }, jwt, { JWT_SECRET }, path (+31 more)

### Community 117 - "telegramProductivityService.js"
Cohesion: 0.11
Nodes (53): getElSalvadorNowSql(), getRealtimeIo(), formatCumpleanosMessage(), getControlPagosInlineMarkup(), getCumpleanosInlineMarkup(), buildActorUserFromTelegram(), buildEventConfirmationMarkup(), buildEventConfirmationMessage() (+45 more)

### Community 118 - "telegramControlPagosAndBirthdaysService.js"
Cohesion: 0.16
Nodes (18): crypto, dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    normalizeText,
    shiftDate,
    SPANISH_MONTH_NAMES
}, { formatShortDM }, getAccountingDb(), getControlPagosDetailedData(), getCumpleanosData(), getDb() (+10 more)

### Community 119 - "read_and_send_dgehm.js"
Cohesion: 0.30
Nodes (14): cleanNum(), formatIsoToDgehmDate(), httpRequest(), https, loadMysql2(), main(), matchStations(), normExact() (+6 more)

### Community 120 - "securityAndFixesP0P1.test.js"
Cohesion: 0.09
Nodes (23): assert, { getDb, getAccountingDb }, { numberToWords }, rhPlanillaService, { test, describe, after }, aiRouter, assert, dbModule (+15 more)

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
Cohesion: 0.05
Nodes (33): handleSchemaContext(), { authenticateToken, requirePermission }, bitacoraPerms, express, { getDb }, router, { sendSafeError }, { authenticateToken, requirePermission, isAdminUser } (+25 more)

### Community 124 - "operationalAuditService.js"
Cohesion: 0.15
Nodes (20): { branchToEmpId, formatYMD, normalizeSaasBranchId }, { buildMonthLikePatterns, parseBankDateDmyToIso }, dbModule, getAccountingDb(), getAuditoriaDineroEnTransito(), getDb(), { getElSalvadorTodayYMD, addDaysYMD }, getExternalDb() (+12 more)

### Community 125 - "telegramVisionAndPdf.test.js"
Cohesion: 0.08
Nodes (15): alertsBroadcastService, assert, botService, controlPagosService, dbModule, { describe, it }, feedbackContextService, productivityService (+7 more)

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

### Community 130 - "agregar_nuevo_modulo.md"
Cohesion: 0.50
Nodes (3): 1. Definir el Módulo en `navigation.js`, 2. ¡CRÍTICO! Registrar en `allNavCategories`, 3. Registrar las Rutas en `App.jsx`

### Community 131 - "ColorIcon.jsx"
Cohesion: 0.33
Nodes (4): createColorIcon(), ICON_ALIASES, bundledCollections, @iconify/react

### Community 132 - "telegramAlerts.test.js"
Cohesion: 0.15
Nodes (7): assert, axios, { describe, it, beforeEach, afterEach }, {
    formatDiscrepancyAlertMessage,
    broadcastDiscrepancyAlerts,
    broadcastCustomAlert
}, jwt, { JWT_SECRET }, telegramRouter

### Community 133 - "telegramTextAndDates.js"
Cohesion: 0.19
Nodes (18): formatPreciosCompetenciaMessage(), BANK_NAME_MAP, EL_SALVADOR_DATE_FMT, escapeRegex(), findFuelByKey(), findStationById(), formatYMD(), KNOWN_ACCOUNT_HOLDERS (+10 more)

### Community 134 - "WorkspaceTabViewport.jsx"
Cohesion: 0.19
Nodes (12): LoadingFallback(), SplitPaneFrame(), SplitScreenPicker(), WorkspaceTabViewport(), getRouteElement(), TabActivityContext, TabActivityProvider(), extractDirectUrlCandidate() (+4 more)

### Community 135 - "ControlNAS.jsx"
Cohesion: 0.18
Nodes (14): ControlNAS(), EMPTY_FORM, formatBytes(), formatDateTime(), formatDuration(), FREQUENCY_OPTIONS, getStatusBadgeMeta(), isPrivateIpClient() (+6 more)

### Community 136 - "telegramSpanishScheduleParser.js"
Cohesion: 0.20
Nodes (17): buildCandidateSearchTokens(), cleanExtractedTitle(), extractDateAndTimeFromSpanish(), formatShortDM(), {
    getElSalvadorNowSql,
    addMinutesToSvSql
}, inferPriority(), inferTaskCategory(), matchSingleCandidateSegment() (+9 more)

### Community 137 - "supportTickets.test.js"
Cohesion: 0.12
Nodes (6): UPLOADS_DIR, assert, { describe, it }, fs, path, { saveBase64Screenshot, UPLOADS_DIR }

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

### Community 140 - "competenciaLatestPrices.test.js"
Cohesion: 0.27
Nodes (12): getLatestCompetenciaRows(), hasValidCompetenciaPrice(), mergeLatestCompetenciaRows(), mergeSnapshotPreservingPrevious(), normStationKey(), PRICE_FIELDS, toNum(), assert (+4 more)

### Community 141 - "telegramBankActionsService.js"
Cohesion: 0.27
Nodes (13): canUserApproveBankReapertura(), cLabel(), dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, getChequesVencidosData(), getDb(), getPendingReaperturasData(), { getRealtimeIo } (+5 more)

### Community 142 - "telegramVoice.test.js"
Cohesion: 0.25
Nodes (3): assert, { describe, it }, {
    sanitizeAudioMimeType,
    sanitizeGeminiApiKey,
    getGeminiApiKey,
    transcribeTelegramVoice
}

### Community 143 - "001_catalogo_conceptos.js"
Cohesion: 0.28
Nodes (6): BASE_CONCEPTOS, buildSeedConceptos(), { CONCEPTOS_SUGERIDOS }, normalizeConceptDescription(), SEED_CONCEPTOS, CONCEPTOS_SUGERIDOS

### Community 144 - "inteligencia.js"
Cohesion: 0.15
Nodes (12): {
    auditStationCloseoutsAndRemesas,
    runStationDiscrepancyAlertCheck
}, { authenticateToken, requirePermission }, express, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getFlashEjecutivo, enviarFlashPorEmail }, { getFlujoCajaProyectado }, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia } (+4 more)

### Community 147 - "fuelIntelligence.js"
Cohesion: 0.33
Nodes (11): { branchToEmpId, formatYMD }, calcularSimuladorDGEHM(), dbModule, getAccountingDb(), getAuditoriaMermas(), getDb(), { getElSalvadorTodayYMD, addDaysYMD }, getTanquesAutonomia() (+3 more)

### Community 148 - "operationalIntelligenceV2.test.js"
Cohesion: 0.17
Nodes (9): aiRouter, assert, dbModule, { describe, it, afterEach }, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia }, { getTanquesAutonomia, getAuditoriaMermas } (+1 more)

### Community 149 - "App.jsx"
Cohesion: 0.08
Nodes (40): Frontend Conventions, Responsive / Mobile, App(), DashboardLayout, Login, PermissionRoute(), ProtectedRoute(), ColorIcon() (+32 more)

### Community 150 - "profitabilityService.js"
Cohesion: 0.33
Nodes (10): { branchToEmpId, saasBranchMap, OFFICIAL_ESTACIONES }, dbModule, getAccountingDb(), getDb(), getElasticidadPreciosCompetencia(), { getElSalvadorTodayYMD, addDaysYMD }, getRentabilidadPorEstacion(), resolveStationEmpCode() (+2 more)

### Community 151 - "telegramSecurity.test.js"
Cohesion: 0.27
Nodes (7): Bitácora (Audit Log), autoLogMiddleware(), { getDb }, logAction(), sanitizeData(), assert, { describe, it }

### Community 152 - "rrhh.js"
Cohesion: 0.22
Nodes (8): { authenticateToken, requirePermission }, { createAndNotifyApprovalRequest }, express, { getDb }, PERMISSION_REQUIRED, rhPlanillaService, router, { sendSafeError }

### Community 153 - "ticketDiagnostics.js"
Cohesion: 0.53
Nodes (5): initTicketDiagnosticsCollector(), pushBounded(), recordNetworkErrorForTicket(), safeStringify(), state

### Community 154 - "useWorkspaceTabShortcuts.js"
Cohesion: 0.83
Nodes (3): hasBlockingDialogOpen(), isTypingTarget(), useWorkspaceTabShortcuts()

### Community 155 - "competenciaSearchUtils.js"
Cohesion: 0.83
Nodes (3): levenshteinBounded(), matchesCompetenciaSearch(), normalizeSearchText()

### Community 156 - "getDb"
Cohesion: 0.67
Nodes (3): getDb(), getGraphifyStatsSafe(), handleAgentsControlCenter()

## Knowledge Gaps
- **22 isolated node(s):** `axios`, `axios-cookiejar-support`, `tough-cookie`, `eslint`, `nodemon` (+17 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1995 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `express` connect `express` to `telegramImprovementsAB.test.js`, `server.js`, `operaciones.js`, `bancosBloquesABC.test.js`, `githubChanges.js`, `inteligencia.js`, `backend/package.json`, `bankStatementParserService.js`, `bancos.js`, `rrhh.js`, `conceptos.js`, `consultasAnticiposRoutes.js`, `parseStrictDBDate`, `db.js`, `conciliacion.js`, `ref_node_fs`, `telegram.js`, `ai.js`, `ref_node_path`, `e2eHarness.helper.js`, `requirePermission`, `getElSalvadorTodayYMD`, `bancosM1B.test.js`, `config.js`, `bancosM1C.test.js`, `tareasAttachments.test.js`, `consultaPedidos.js`, `cierreContable.js`, `tasks.js`, `bancosIntegrityService.js`, `consultas.js`, `ref_node_assert`, `bancosP0Remediation.test.js`, `auth.test.js`, `operationalRobustness.test.js`, `securityAndFixesP0P1.test.js`, `finanzas.js`, `sendSafeError`, `onedrive.js`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `useToast()` (e.g. with `Frontend Conventions` and `Regla obligatoria para NUEVAS pantallas (no opcional)`) actually correct?**
  _`useToast()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `axios`, `axios-cookiejar-support`, `tough-cookie` to the rest of the system?**
  _22 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `telegramImprovementsAB.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0967741935483871 - nodes in this community are weakly interconnected._
- **Why does `react` connect `react` to `Modal`, `lazyPages.js`, `frontend/package.json`, `ColorIcon.jsx`, `TransferenciasBancarias.jsx`, `WorkspaceTabViewport.jsx`, `useWorkspaceTabShortcuts.js`, `ControlNAS.jsx`, `useConfirm`, `TicketContext.jsx`, `DashboardLayout.jsx`, `themeUtils.js`, `ref_node_path`, `App.jsx`, `errorDiagnostics.js`, `FinanzasPrestamos.jsx`, `useToast`, `ConciliacionBancaria.jsx`?**
  _High betweenness centrality (0.036) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `handleSmartNaturalLanguageQuery()` (e.g. with `telegramBotService.js` and `noReplyKeyboardFn()`) actually correct?**
  _`handleSmartNaturalLanguageQuery()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `lazyPages.js` be split into smaller, more focused modules?**
  _Cohesion score 0.053830227743271224 - nodes in this community are weakly interconnected._