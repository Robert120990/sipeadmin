# Graph Report - SIPEOFI  (2026-12-20)

## Corpus Check
- 422 files · ~1,248,650 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: (none) 3, .example 2, .bat 2)

## Summary
- 4534 nodes · 12984 edges · 160 communities (151 shown, 9 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 888 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `afe33948`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- telegramImprovementsAB.test.js
- lazyPages.js
- telegramBot.test.js
- frontend/package.json
- backend/server.js
- operaciones.js
- ReportPreviewModal
- infraObservabilityAndMigrations.test.js
- telegramCompetencia.test.js
- MovimientosBancarios.jsx
- cheques.js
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
- conceptos.js
- handleCallbackQuery
- telegramAlertsBroadcastService.js
- ticketTelegramAgyService.js
- cxcNovaService.js
- businessGrowthAgyService.js
- FinanzasPrestamos.jsx
- telegramMediaInsightsService.js
- scripts
- mibotNotifierService.js
- handleSmartNaturalLanguageQuery
- telegramSentinelService.js
- conciliacion.js
- useCachedApiAndLazyExport.test.js
- bancosIntegrityService.js
- telegramAuditorService.js
- conceptosPredictivosService.js
- dependencies
- telegramControlPagosAndBirthdaysService.js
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
- ref_node_test
- middleware/auth.js
- bancosM1C.test.js
- migrate-bancos.js
- aiGateway.test.js
- remote-browser/server.js
- DashboardLayout.jsx
- requirePermission
- telegramPerformance.test.js
- Cheques.jsx
- bancosM1B.test.js
- energyLatamService.js
- systemHardeningAudit.test.js
- sync_portal_pedidos.sh
- dgehmService.js
- useConfirm
- securityAndAuditFixes.test.js
- db.js
- getDateStr
- sync_dgehm_precios.sh
- bancosBloquesABC.test.js
- consultaPedidos.js
- themeUtils.js
- fix_inverted_legacy_movimientos.js
- sysSaasService.js
- tareasAttachments.test.js
- telegramAgentSentinelCD.test.js
- tasks.js
- telegramProductivityAndPagos.test.js
- telegram.js
- cierreContable.js
- AGENTS.md
- telegramGeminiService.js
- consultas.js
- Modal
- sync-dgehm-direct.js
- ConsultaPedidos.jsx
- cierreContableService.js
- ref_node_assert
- webExplorer.js
- solarEnergyService.js
- localLlmFallbackService.js
- andelsaTelegramBot.test.js
- pedidoPlannerUtils.js
- tutorials/index.js
- ref_path
- conceptoRanking.js
- migrationRunner.js
- src/utils/pedidoDurationUtils.js
- config.js
- scripts
- telegramAdvancedCapabilities.test.js
- telegramSpanishScheduleParser.js
- admTicketsValidation.test.js
- auth.test.js
- deploy.js
- telegramTextAndDates.js
- remote-browser/package.json
- telegramProductivityService.js
- anticiposNovaService.js
- handleIncomingMessage
- salesHourlyService.js
- finanzas.js
- remoteBrowserBridge.js
- getElSalvadorTodayYMD
- bancosM1A.test.js
- telegramVisionAndPdf.test.js
- onedrive.js
- autoSyncScheduler.js
- consultasAnticiposRoutes.js
- supportTickets.test.js
- ExploradorWeb.jsx
- parseStrictDBDate
- telegramAlerts.test.js
- getDb
- markSchedulerStopped
- cierreContable.test.js
- adm0038WebExplorer.test.js
- paymentNotifier.js
- consultasCxcRoutes.js
- telegramBankActionsService.js
- ventasMensual.test.js
- DesignCanvas.jsx
- jsonwebtoken
- bancosP0Remediation.test.js
- read_and_send_dgehm.js
- operationalIntelligenceV2.test.js
- PedidosCombustible.jsx
- ssrfGuard.js
- telegramControlPagosPay.test.js
- cashflowForecast.js
- architectureAndContracts.test.js
- telegramSecurity.test.js
- solarAndSalesHourly.test.js
- query
- stationDiscrepancyAuditService.js
- scripts
- bundledIcons.js

## God Nodes (most connected - your core abstractions)
1. `useToast()` - 161 edges
2. `react` - 135 edges
3. `handleSmartNaturalLanguageQuery()` - 114 edges
4. `lucide-react` - 112 edges
5. `handleIncomingMessage()` - 111 edges
6. `Modal()` - 110 edges
7. `escapeHtml()` - 91 edges
8. `ReportPreviewModal()` - 84 edges
9. `api` - 78 edges
10. `useConfirm()` - 73 edges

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

## Communities (160 total, 9 thin omitted)

### Community 0 - "telegramImprovementsAB.test.js"
Cohesion: 0.10
Nodes (24): CHRONIC_BANK_CATEGORIES, buildSessionKey(), dbModule, deleteTelegramSession(), ensuredSessionPools, ensureTelegramSessionsSchema(), loadTelegramSession(), pruneExpiredTelegramSessions() (+16 more)

### Community 1 - "lazyPages.js"
Cohesion: 0.06
Nodes (62): ADMIN_ROLE_NAMES, ROUTE_BY_FULL_PATH, AsistenteIA, BackupDBCheck, Bitacora, BusquedaMovimientosGeneral, Carriers, CentroTutoriales (+54 more)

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

### Community 6 - "ReportPreviewModal"
Cohesion: 0.08
Nodes (69): CalendarGrid(), DAYS, getStatusColor(), MONTHS, ESTRATEGIA_TABS, EstrategiaNav(), ReportPreviewModal(), invalidateCachedApi() (+61 more)

### Community 7 - "infraObservabilityAndMigrations.test.js"
Cohesion: 0.09
Nodes (27): { CONCEPTOS_SUGERIDOS }, initBirthdayScheduler(), initPaymentScheduler(), initStationDiscrepancyWatcher(), initTicketRealtimeWatcher(), runTicketWatcherTick(), assert, { CONCEPTOS_SUGERIDOS } (+19 more)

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

### Community 9 - "MovimientosBancarios.jsx"
Cohesion: 0.06
Nodes (73): assert, CHECK_PDF_SERVICE_PATH, { describe, it, beforeEach, afterEach }, FRONTEND_PAGES_DIR, FRONTEND_UTILS_DIR, fs, path, CierreContableModal() (+65 more)

### Community 10 - "cheques.js"
Cohesion: 0.09
Nodes (18): { authenticateToken, requirePermission }, { CHEQUE_APPROVAL_THRESHOLD_USD, createAndNotifyApprovalRequest }, chequeManagePerms, chequePrintPerms, chequeViewPerms, contadoPerms, crypto, cuentaResumenPerms (+10 more)

### Community 11 - "ticketService.js"
Cohesion: 0.09
Nodes (60): acknowledgeResolution(), addTicketMessage(), AGY_MODEL_ALIASES, approveAndGeneratePlan(), autoTriageTicketsForAi(), AVAILABLE_AGY_MODELS, buildAgyPlanApprovalKeyboard(), buildAiPromptPackage() (+52 more)

### Community 12 - "useToast"
Cohesion: 0.04
Nodes (71): CommandPalette(), TICKET_KEYWORDS, SafeMarkdownView(), SipeBrandLogo(), PRIORITIES, QuickTicketModal(), TYPES, COLORS (+63 more)

### Community 13 - "tier5_adversarial.e2e.js"
Cohesion: 0.04
Nodes (68): BACKEND_ROOT, createE2eHarness(), {
    createSocketIoSpy,
    createTelegramAxiosSpy,
    createGeminiSdkSpy
}, { createUnifiedMockDb }, dbModule, express, fs, http (+60 more)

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
Cohesion: 0.05
Nodes (94): activeBackupJobs, ALLOWED_LOCAL_MOUNT_ROOTS, ALLOWED_MODES, ALLOWED_TYPES, authenticateNasAgentToken(), axios, buildHttpsAgent(), buildSynologyPullScript() (+86 more)

### Community 18 - "rhPlanillaService.js"
Cohesion: 0.11
Nodes (37): dbModule, drawReciboSection(), exportBancario(), formatCurrency(), formatFechaHora(), generatePlanillaReportePDF(), generateReciboIndividualPDF(), generateRecibosMasivosPDF() (+29 more)

### Community 19 - "backend/package.json"
Cohesion: 0.08
Nodes (29): author, description, devDependencies, eslint, nodemon, axios, dotenv, eslint (+21 more)

### Community 20 - "recordatoriosPagosService.js"
Cohesion: 0.09
Nodes (44): normalizeIncomingReceipts(), BANK_RECONCILIABLE_METHODS, buildLegacyFormaPagoSummary(), computePaymentBalance(), crypto, DEFAULT_CASH_SOURCES, deleteReceiptFile(), detectNativeTablesState() (+36 more)

### Community 21 - "5. Resumen de Módulos y Tablas Principales"
Cohesion: 0.06
Nodes (30): 1. Información General de Conexión, 2. Arquitectura Multi-Tenant (Regla Crítica), 3.1. `account_types` (Tipos de Cuenta - Global), 3.2. `entry_types` (Tipos de Partida Contable - Global), 3.3. `chart_of_accounts` (Catálogo de Cuentas Contables), 3.4. `accounting_entries` (Cabecera de Partidas Contables), 3.5. `accounting_entry_lines` (Líneas de Partida Contable), 3.6. `accounting_entry_correlativos` (Control de Correlativos) (+22 more)

### Community 22 - "bankStatementParserService.js"
Cohesion: 0.09
Nodes (47): BASE_CONCEPTOS, buildSeedConceptos(), { CONCEPTOS_SUGERIDOS }, normalizeConceptDescription(), SEED_CONCEPTOS, ALLOWED_STATEMENT_MIMES, analyzeRegexAstForRedos(), applyClassificationRules() (+39 more)

### Community 23 - "bancos.js"
Cohesion: 0.07
Nodes (36): { authenticateToken, requirePermission }, bancosViewPerms, chequerasManagePerms, chequerasViewPerms, cleanupPendingIdempotency(), crypto, cuentasManagePerms, deleteMovementReceiptFileIfUnreferenced() (+28 more)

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

### Community 28 - "handleCallbackQuery"
Cohesion: 0.10
Nodes (41): getStationAuditInlineMarkup(), computePollingBackoffMs(), getAccountingDb(), getDb(), getExternalDb(), getUserEffectivePermissions(), handleCallbackQuery(), initTelegramBot() (+33 more)

### Community 29 - "telegramAlertsBroadcastService.js"
Cohesion: 0.22
Nodes (16): { auditStationCloseoutsAndRemesas }, broadcastCustomAlert(), broadcastDiscrepancyAlerts(), dbModule, {
    escapeHtml,
    moneyFmt,
    numFmt,
    toDisplayDate,
    getDateStr,
    parseUserDate,
    resolveStationId
}, fetchAuthorizedAlertUsers(), formatDiscrepancyAlertMessage(), { getConsolidadoVentas } (+8 more)

### Community 30 - "ticketTelegramAgyService.js"
Cohesion: 0.15
Nodes (33): buildAgyReviewBranchName(), buildBranchReviewKeyboard(), buildCurrentKeyboardForTicket(), buildModelPickerKeyboard(), buildPlanApprovalKeyboard(), buildRetryExecutionKeyboard(), buildTicketActionKeyboard(), discardAgyReviewBranchOnServer() (+25 more)

### Community 31 - "cxcNovaService.js"
Cohesion: 0.19
Nodes (20): aggregateCustomerAging(), applyUnallocatedCreditToBuckets(), assignAgingBucket(), buildCreditSaleFilterSql(), buildCustomerLedger(), buildLatestDteColSql(), buildUnlinkedCreditSaleSql(), buildValidDteExistsSql() (+12 more)

### Community 32 - "businessGrowthAgyService.js"
Cohesion: 0.12
Nodes (33): applyFlexibleTextEdit(), autoBuildKnowledgeFromEcosystem(), calculatePMT(), dbModule, detectLocalAgyBinary(), emitCrecimientoAgySocket(), ensureCrecimientoSchema(), { execFileSync, spawn } (+25 more)

### Community 33 - "FinanzasPrestamos.jsx"
Cohesion: 0.22
Nodes (25): FinanzasCalculadora(), FinanzasInversiones(), FinanzasPrestamos(), formatLocalYMD(), calculateBCRatio(), calculateDiscountedPayback(), calculateIRR(), calculateNPV() (+17 more)

### Community 34 - "telegramMediaInsightsService.js"
Cohesion: 0.11
Nodes (25): BITMAP_FONT_5X7, buildAndSendExecutiveAudio(), buildAndSendTopicChart(), buildChartSvgHtml(), buildExecutiveAudioScript(), CHART_PALETTE, crc32(), encodeRgbaToPng() (+17 more)

### Community 35 - "scripts"
Cohesion: 0.20
Nodes (9): name, private, scripts, build, build:all, deploy, lint, test (+1 more)

### Community 36 - "mibotNotifierService.js"
Cohesion: 0.07
Nodes (61): addMinutesToSvSql(), buildMibotInlineKeyboard(), canActorModifyProgramacion(), cancelMibotProgramacion(), checkLinkedPaymentStatus(), computeNextScheduleSql(), createMibotProgramacion(), cron (+53 more)

### Community 37 - "handleSmartNaturalLanguageQuery"
Cohesion: 0.11
Nodes (65): formatStationDiscrepancyAuditMessage(), formatChequesVencidosMessage(), handleSmartNaturalLanguageQuery(), formatControlPagosMessage(), formatPaymentLineItem(), { askConversationalAgent }, {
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
}, generateImprovedResponseForFeedback() (+57 more)

### Community 38 - "telegramSentinelService.js"
Cohesion: 0.10
Nodes (30): { auditStationCloseoutsAndRemesas }, BANK_IN_APP_PERMS, BANK_SENTINEL_CATEGORY_LABELS, buildWindowDayMap(), countBusinessDaysBetween(), countCalendarDaysBetween(), cron, dbModule (+22 more)

### Community 39 - "conciliacion.js"
Cohesion: 0.05
Nodes (58): toDisplayDate(), toDisplayDate(), { authenticateToken, requirePermission }, { authenticateToken, requirePermission }, dbModule, express, { getElSalvadorTodayYMD }, {
    round2,
    parseStrictPositiveAmount,
    parseStrictDBDate,
    isDateInClosedPeriod,
    recordBankAudit,
    beginIdempotentRequest,
    saveIdempotentResponse,
    emitBankUpdate
} (+50 more)

### Community 40 - "useCachedApiAndLazyExport.test.js"
Cohesion: 0.19
Nodes (11): bumpKeyVersion(), detachSubscriberFromEntry(), inFlightRequests, isAbortError(), keyVersions, prepareForcedRefetch(), readCacheEntry(), resolveCacheKeyTransitionState() (+3 more)

### Community 41 - "bancosIntegrityService.js"
Cohesion: 0.07
Nodes (38): { authenticateToken, requirePermission }, dbModule, express, { getElSalvadorTodayYMD }, {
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
}, router, { sendSafeError }, {
    toDisplayDate,
    withRetry,
    conciliacionViewPerms,
    conciliacionManagePerms,
    safeJsonParseValue
} (+30 more)

### Community 42 - "telegramAuditorService.js"
Cohesion: 0.14
Nodes (27): activeUsers, checkDatabasesHealth(), checkFeedbackMetrics(), clearErrors(), errorBuffer, formatDiagnosticsMessage(), getActiveUsersCount(), { getDb, getExternalDb } (+19 more)

### Community 43 - "conceptosPredictivosService.js"
Cohesion: 0.13
Nodes (28): validateAndNormalizeReglaPayload(), validateClassificationRulePattern(), matchClassificationRule(), ABBREVIATION_EXPANSIONS, buildReadableMotivo(), computeRecencyBonus(), computeSimilarityScore(), computeStatementMatchScore() (+20 more)

### Community 44 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, axios, html2canvas, @iconify/react, jspdf, jspdf-autotable, konva, lucide-react (+7 more)

### Community 45 - "telegramControlPagosAndBirthdaysService.js"
Cohesion: 0.14
Nodes (21): crypto, dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    normalizeText,
    shiftDate,
    SPANISH_MONTH_NAMES
}, formatCumpleanosMessage(), { formatShortDM }, getAccountingDb(), getControlPagosDetailedData(), getControlPagosInlineMarkup() (+13 more)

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
Nodes (42): AI_SCHEMA_PERMS, authenticateAiRequest(), { authenticateToken, requirePermission, isAdminUser }, buildFallbackConsolidadoVentas(), cachedGraphifyStats, conversationalAiService, crypto, dbModule (+34 more)

### Community 55 - "Estándares del Backend - SIPE Admin"
Cohesion: 0.29
Nodes (6): 1. Estructura de Archivos, 2. Creación de Nuevos Módulos, 3. Manejo de Errores, 4. WebSockets, 5. Base de Datos Externa, Estándares del Backend - SIPE Admin

### Community 56 - "telegramBotService.js"
Cohesion: 0.04
Nodes (62): attemptSelfHealingCorrection(), {
    auditStationCloseoutsAndRemesas,
    formatStationDiscrepancyAuditMessage,
    getStationAuditInlineMarkup
}, axios, {
    buildAndSendExecutiveAudio,
    buildAndSendTopicChart
}, clearedLegacyKeyboardChats, dbModule, {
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
}, {
    evaluateSentinelAlerts,
    formatSentinelMessage,
    getSentinelInlineMarkup,
    runProactiveSentinelDispatch
} (+54 more)

### Community 57 - "Reglas de Git, Commits y Sincronización Remota"
Cohesion: 0.40
Nodes (4): 1. Verificación y Sincronización Previa a cualquier Push, 2. Commits Atómicos, 3. Mensajes de Commit Estrictamente en Español, Reglas de Git, Commits y Sincronización Remota

### Community 58 - "devDependencies"
Cohesion: 0.17
Nodes (12): devDependencies, eslint, eslint-plugin-react, eslint-plugin-react-hooks, eslint-plugin-react-refresh, @iconify-json/flat-color-icons, @iconify-json/fluent-color, @iconify-json/fluent-emoji-flat (+4 more)

### Community 60 - "ref_node_test"
Cohesion: 0.05
Nodes (34): calculatePMT(), assert, { describe, it }, path, { pathToFileURL }, assert, { describe, it }, {
    normStationKey,
    hasValidCompetenciaPrice,
    mergeLatestCompetenciaRows,
    mergeSnapshotPreservingPrevious
} (+26 more)

### Community 61 - "middleware/auth.js"
Cohesion: 0.03
Nodes (76): getDbIfReady(), authenticateToken(), deletedUsers, fetchLiveUserAuthState(), isUserRevoked(), jwt, resolveLiveUserAuthState(), revokedUsers (+68 more)

### Community 62 - "bancosM1C.test.js"
Cohesion: 0.10
Nodes (19): assert, CREATED_TEST_FILES, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http (+11 more)

### Community 63 - "migrate-bancos.js"
Cohesion: 0.16
Nodes (20): { computeMovementFingerprint, round2 }, ensureMainSchema(), { getElSalvadorTodayYMD }, { initDB, getDb, getExternalDb, withTransaction, closeAllPools }, insertInBatches(), isValidCalendarDate(), migrateBanks(), { normalizeConceptText } (+12 more)

### Community 64 - "aiGateway.test.js"
Cohesion: 0.20
Nodes (6): aiRouter, assert, axios, { describe, it, beforeEach, afterEach }, jwt, { JWT_SECRET }

### Community 65 - "remote-browser/server.js"
Cohesion: 0.08
Nodes (23): activeSessions, API_KEY, app, authMiddleware(), BLOCKED_DOWNLOAD_EXT, { chromium }, crypto, destroySession() (+15 more)

### Community 66 - "DashboardLayout.jsx"
Cohesion: 0.05
Nodes (69): Frontend Conventions, App(), DashboardLayout, Login, PermissionRoute(), ProtectedRoute(), ColorIcon(), createColorIcon() (+61 more)

### Community 67 - "requirePermission"
Cohesion: 0.08
Nodes (31): requirePermission(), authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, buildSyncServicePrincipal(), COMPETENCIA_SYNC_PERMS, crypto, dbModule, express (+23 more)

### Community 68 - "telegramPerformance.test.js"
Cohesion: 0.10
Nodes (10): clearSolarCache(), solarMemoryCache, saasMemoryCache, assert, axios, { describe, it, beforeEach, afterEach }, router, {
    saasMemoryCache,
    getCachedSaas,
    setCachedSaas,
    clearSaasCache
} (+2 more)

### Community 69 - "Cheques.jsx"
Cohesion: 0.18
Nodes (21): CheckPdfService, DesignerService, Cheques(), formatSvDateTime(), getPeriodoDates(), getSvTodayYMD(), makeIdempotencyKey(), PERIOD_PRESETS (+13 more)

### Community 70 - "bancosM1B.test.js"
Cohesion: 0.11
Nodes (18): apiCall(), assert, { computeAccountReconciliationSummary }, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware } (+10 more)

### Community 71 - "energyLatamService.js"
Cohesion: 0.14
Nodes (22): dbModule, runInitialServiceSeeds(), { seedInitialPortalOrders }, { seedSolarEnergyData }, checkPortalStatus(), cleanupStaleBrowserLocks(), fs, { getDb, withRetry } (+14 more)

### Community 72 - "systemHardeningAudit.test.js"
Cohesion: 0.11
Nodes (13): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, http, { isSafeAgyTargetPath }, jwt (+5 more)

### Community 74 - "dgehmService.js"
Cohesion: 0.20
Nodes (17): fetchLatestHistoryByStation(), getLatestCompetenciaRows(), hasValidCompetenciaPrice(), mergeLatestCompetenciaRows(), mergeSnapshotPreservingPrevious(), normStationKey(), PRICE_FIELDS, toNum() (+9 more)

### Community 75 - "useConfirm"
Cohesion: 0.10
Nodes (44): 4. Modales de Creación y Edición de Registros, Reglas para Formularios:, EMPTY_FORM, TIPO_BADGE_META, ConfirmContext, useConfirm(), ControlPagosModal(), formatDateShort() (+36 more)

### Community 76 - "securityAndAuditFixes.test.js"
Cohesion: 0.10
Nodes (17): TAX_DEFAULTS, GEMINI_FALLBACK_MODELS, assert, { calcularEstadoPagoDte }, { computePaymentBalance }, dbModule, { describe, it }, fs (+9 more)

### Community 77 - "db.js"
Cohesion: 0.05
Nodes (36): closeAllPools(), closeExternalPools(), configCache, dbConfig, dotenv, externalPools, { generateAgentToken }, initDB() (+28 more)

### Community 78 - "getDateStr"
Cohesion: 0.14
Nodes (38): buildLiveProjectContext(), buildWeeklyExecutiveDossierPayload(), {
    BANK_NAME_MAP,
    escapeHtml,
    getDateStr,
    normalizeText,
    SPANISH_MONTH_NAMES,
    KNOWN_STATIONS,
    findStationById,
    findFuelByKey
}, buildLocalAccountBalances(), calcPriceDiff(), { computeAccountsReconciliationSummaryBatch, round2 }, dbModule, extractCompetitorBrand() (+30 more)

### Community 79 - "sync_dgehm_precios.sh"
Cohesion: 0.40
Nodes (4): PATH, sync_dgehm_precios.sh script, SIPE_ADMIN_URL, SYNC_API_KEY

### Community 80 - "bancosBloquesABC.test.js"
Cohesion: 0.13
Nodes (12): assert, {
    computeAccountsReconciliationSummaryBatch
}, dbModule, { describe, it, before, after, beforeEach }, express, fs, { getAuditoriaDineroEnTransito }, http (+4 more)

### Community 81 - "consultaPedidos.js"
Cohesion: 0.07
Nodes (42): { authenticateToken, requirePermission, isAdminUser }, buildOrdersSummary(), computeOrderChanges(), consultaPedidosPerms, editConsultaPedidosPerms, evaluateOrderEditPolicy(), express, extractProtectedPaymentTokens() (+34 more)

### Community 82 - "themeUtils.js"
Cohesion: 0.19
Nodes (19): 1. Definir el Módulo en `navigation.js`, 2. ¡CRÍTICO! Registrar en `allNavCategories`, 3. Registrar las Rutas en `App.jsx`, ThemeModal(), ThemeContext, ThemeProvider(), useTheme(), ConfiguracionTema() (+11 more)

### Community 83 - "fix_inverted_legacy_movimientos.js"
Cohesion: 0.12
Nodes (24): buildBackupTableName(), buildDbConfigFromEnv(), buildRollbackSql(), buildSqlFilters(), classifyMovementForSignFix(), DEFAULT_INFLOW_CODES, DEFAULT_OUTFLOW_CODES, main() (+16 more)

### Community 84 - "sysSaasService.js"
Cohesion: 0.14
Nodes (26): withRetry(), buildAndelsaCarteraSql(), clearSaasCache(), { getAccountingDb, getExternalDb, withRetry }, getAndelsaCostos(), getAndelsaCuentasPorCobrar(), getAndelsaFinanzasResumen(), getAndelsaInventarios() (+18 more)

### Community 85 - "tareasAttachments.test.js"
Cohesion: 0.10
Nodes (18): assert, axios, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http (+10 more)

### Community 86 - "telegramAgentSentinelCD.test.js"
Cohesion: 0.07
Nodes (38): appendToHistory(), askConversationalAgent(), cleanExpiredSessions(), clearConversation(), clearLiveContextCache(), consultasModule, conversationHistory, dbModule (+30 more)

### Community 87 - "tasks.js"
Cohesion: 0.09
Nodes (26): { authenticateToken, requirePermission, isAdminUser }, canAccessTask(), canModifyAttachment(), createAndEmitNotification(), dbModule, {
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
}, ensureTaskAttachmentsTable(), express (+18 more)

### Community 88 - "telegramProductivityAndPagos.test.js"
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

### Community 89 - "telegram.js"
Cohesion: 0.06
Nodes (21): {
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
}, { getDb, getExternalDb } (+13 more)

### Community 90 - "cierreContable.js"
Cohesion: 0.11
Nodes (18): isPlainObject(), isValidCalendarDateString(), validateAndNormalizeField(), validateRequest(), { authenticateToken, requirePermission }, {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
}, cierreManagePerms, cierreViewPerms (+10 more)

### Community 91 - "AGENTS.md"
Cohesion: 0.08
Nodes (23): 1. Arquitectura de Dos Servidores y Cero Afectación a Producción, 2. Integración con Graphify (`Graphify-Labs/graphify`), 3. Grupo de Subagentes Especializados, 4. Nuevas Funciones y Endpoints en Backend (API Gateway para Agentes IA), 5. Nuevas Pantallas Proyectadas en Frontend (SIPE Admin), 6. Catálogo de Actividades Automatizadas en n8n y Servidor de Automatizaciones, Bitácora (Audit Log), Commands (+15 more)

### Community 92 - "telegramGeminiService.js"
Cohesion: 0.13
Nodes (30): getGeminiApiKey(), analyzePaymentReceiptWithAI(), askGeminiAssistant(), dbModule, ensuredTelegramSchemaPools, ensureTelegramConfigSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, generateWithGeminiFallback() (+22 more)

### Community 93 - "consultas.js"
Cohesion: 0.06
Nodes (66): { authenticateToken, requirePermission }, { buildLatestPortalCostsMap, resolveFuelCostBreakdown }, dbModule, diffCalendarDaysYmd(), express, generarAnalisisDescuadre(), getAccountingDb(), getConsolidadoVentasData() (+58 more)

### Community 94 - "Modal"
Cohesion: 0.07
Nodes (60): Regla obligatoria para NUEVAS pantallas (no opcional), Responsive / Mobile, CatalogoConceptosModal(), buildSourceBadge(), ConceptoAutocomplete(), HighlightedText(), normalizeSignoParam(), parsePositiveInt() (+52 more)

### Community 95 - "sync-dgehm-direct.js"
Cohesion: 0.13
Nodes (21): axios, cleanNum(), dotenv, ensureLogDir(), fetchAllFuelPricesWithFallback(), {
    fetchLatestHistoryByStation,
    mergeSnapshotPreservingPrevious
}, fetchMirrorGasolinaSv(), fetchPrimaryDgehm() (+13 more)

### Community 96 - "ConsultaPedidos.jsx"
Cohesion: 0.16
Nodes (22): calculateOrderCost(), ConsultaPedidoDetailModal(), formatCurrency(), formatNumber(), OrderStatusBadge(), buildFallbackPolicy(), ConsultaPedidoEditModal(), fmtMoney() (+14 more)

### Community 97 - "cierreContableService.js"
Cohesion: 0.12
Nodes (29): normalizeMovementDirection(), buildPrePartidasPreview(), buildPrePartidasPreviewInternal(), contabilizarPrePartida(), createServiceError(), findSuggestedCodCtaFromCatalogo(), findSuggestedCodCtaFromRules(), generateCorrelativeNumPartida() (+21 more)

### Community 98 - "ref_node_assert"
Cohesion: 0.17
Nodes (4): assert, { describe, it }, assert, { describe, it }

### Community 99 - "webExplorer.js"
Cohesion: 0.10
Nodes (30): ALLOWED_SELF_HOSTS, assertPublicHostDns(), { authenticateToken, isAdminUser }, BLOCKED_FILE_EXTENSIONS, BLOCKED_HOSTNAMES, {
    checkRemoteBrowserHealth,
    fetchRemoteDownload,
    getUserRemoteSession
}, crypto, DOWNLOAD_EXTENSIONS (+22 more)

### Community 100 - "solarEnergyService.js"
Cohesion: 0.26
Nodes (16): buildEnterpriseGrowthSnapshot(), calcularRegistroDiarioAnalitico(), getCachedSolar(), { getDb, withRetry }, getDeterministicVariation(), getInstalacionesSolares(), getSolarAhorroDiario(), getSolarAhorroMensual() (+8 more)

### Community 101 - "localLlmFallbackService.js"
Cohesion: 0.18
Nodes (18): generateGeminiContentWithFallback(), resolveAiClient(), ALLOWED_STATION_IDS, checkLocalLlmHealth(), classifyNaturalIntentWithLocalLlm(), convertGeminiContentsToOllamaMessages(), generateWithLocalLlm(), { getElSalvadorNowParts } (+10 more)

### Community 102 - "andelsaTelegramBot.test.js"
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

### Community 103 - "pedidoPlannerUtils.js"
Cohesion: 0.13
Nodes (32): BrandDot(), fmtK(), fmtMoney(), fmtMoneyShort(), fmtNum(), FuelMixBar(), PlanificadorVisualMatrix(), buildStationWeekMatrix() (+24 more)

### Community 104 - "tutorials/index.js"
Cohesion: 0.27
Nodes (6): BANCOS_TUTORIALS, FLUJOS_MAESTROS_TUTORIALS, ALL_TUTORIALS, DIFFICULTY_STYLES, TUTORIAL_CATEGORIES, OPERACIONES_TUTORIALS

### Community 105 - "ref_path"
Cohesion: 0.10
Nodes (10): dbConfig, dotenv, mysql, path, mysql, path, mysql, path (+2 more)

### Community 106 - "conceptoRanking.js"
Cohesion: 0.49
Nodes (8): buildCharMap(), extractPrimaryText(), extractSecondaryText(), filterAndRankLocalConcepts(), findHighlightRanges(), getFrequencyBoost(), normalizeConceptText(), scoreConceptMatch()

### Community 107 - "migrationRunner.js"
Cohesion: 0.14
Nodes (16): acquireMigrationLock(), computeMigrationChecksum(), crypto, fs, { logger }, ORDERED_MIGRATIONS, path, runMigrations() (+8 more)

### Community 108 - "src/utils/pedidoDurationUtils.js"
Cohesion: 0.38
Nodes (9): extractHour24(), formatDurationDays(), isReadingDayCompleted(), normalizeYMD(), projectDurationEndDate(), roundDurationDays(), shiftYMD(), toDurationTenths() (+1 more)

### Community 109 - "config.js"
Cohesion: 0.09
Nodes (26): { authenticateToken, requireRole }, dbModule, express, getDb(), invalidateConfigCache(), nodemailer, parseValidPort(), router (+18 more)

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

### Community 112 - "telegramSpanishScheduleParser.js"
Cohesion: 0.22
Nodes (14): buildCandidateSearchTokens(), extractDateAndTimeFromSpanish(), {
    getElSalvadorNowSql,
    addMinutesToSvSql
}, inferPriority(), inferTaskCategory(), matchSingleCandidateSegment(), NAME_STOP_TOKENS, {
    normalizeText,
    shiftDate,
    parseSpanishDateText
} (+6 more)

### Community 113 - "admTicketsValidation.test.js"
Cohesion: 0.13
Nodes (24): assert, dbModule, { describe, it, afterEach }, {
    extractInvoiceFuelCosts,
    buildLatestPortalCostsMap,
    resolveFuelCostBreakdown
}, { getHomeResumenInteligente }, path, { pathToFileURL }, buildBreakdownFromBase() (+16 more)

### Community 114 - "auth.test.js"
Cohesion: 0.07
Nodes (33): invalidateRoleAuthCache(), invalidateUserAuthCache(), isAdminUser(), requireRole(), restoreUser(), revokeUser(), { authenticateToken, requirePermission, requireRole, isAdminUser, JWT_SECRET, revokeUser, restoreUser, invalidateUserAuthCache, invalidateRoleAuthCache }, bcrypt (+25 more)

### Community 115 - "deploy.js"
Cohesion: 0.25
Nodes (6): { execSync }, path, parts, pkg, pkgPath, { readFileSync }

### Community 116 - "telegramTextAndDates.js"
Cohesion: 0.08
Nodes (42): canUserManageControlPagos(), filterBankOrChequeraAccounts(), analyzeNegativeFeedbackBatch(), classifyNegativeFeedback(), detectIntentInfo(), applyReceiptDraftToVencimiento(), buildReceiptDraftInlineMarkup(), { canUserManageControlPagos } (+34 more)

### Community 117 - "remote-browser/package.json"
Cohesion: 0.12
Nodes (16): playwright-core, dependencies, dotenv, express, playwright-core, ws, description, dotenv (+8 more)

### Community 118 - "telegramProductivityService.js"
Cohesion: 0.12
Nodes (47): buildActorUserFromTelegram(), buildEventConfirmationMarkup(), buildEventConfirmationMessage(), buildEventTimePickerMarkup(), buildEventWizardMarkup(), buildTaskWizardConfirmMarkup(), buildTaskWizardStep1Markup(), createMultiUserTasksFromTelegram() (+39 more)

### Community 119 - "anticiposNovaService.js"
Cohesion: 0.23
Nodes (15): aggregateAnticiposBalances(), buildAnticiposLedger(), createCustomerAdvanceRecord(), formatAdvancePaymentDetails(), formatAmountStr(), getAnticiposBalancesReport(), getAnticiposCustomerMovements(), { getElSalvadorTodayYMD } (+7 more)

### Community 120 - "handleIncomingMessage"
Cohesion: 0.08
Nodes (46): mapLocalLlmIntentToCommandText(), handleIncomingMessage(), isSupportedReceiptDocument(), buildApprovalCardMarkup(), canUserApproveFinancialOp(), createAndNotifyApprovalRequest(), dbModule, ensureApprovalsSchema() (+38 more)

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

### Community 124 - "getElSalvadorTodayYMD"
Cohesion: 0.08
Nodes (45): {
    auditStationCloseoutsAndRemesas,
    runStationDiscrepancyAlertCheck
}, { authenticateToken, requirePermission }, express, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getFlashEjecutivo, enviarFlashPorEmail }, { getFlujoCajaProyectado }, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia } (+37 more)

### Community 125 - "bancosM1A.test.js"
Cohesion: 0.06
Nodes (40): consumeTalonarioNumber(), assert, createM1AMockDb(), dbModule, { describe, it, before, after, beforeEach }, express, fs, { getFlujoCajaProyectado } (+32 more)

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

### Community 127 - "onedrive.js"
Cohesion: 0.18
Nodes (12): { authenticateToken, requirePermission }, express, findLatestFile(), navigateIntoFolder(), parseDateFromFileName(), parseRelativeDate(), router, scrapeItems() (+4 more)

### Community 128 - "autoSyncScheduler.js"
Cohesion: 0.15
Nodes (14): AUTO_SYNC_FORMATTED_HOURS, AUTO_SYNC_HOURS, cron, energyLatamService, executeAutoSyncCycle(), getAutoSyncStatus(), initAutoSyncScheduler(), lastSyncMetadata (+6 more)

### Community 129 - "consultasAnticiposRoutes.js"
Cohesion: 0.13
Nodes (13): { anticiposViewPerms }, { authenticateToken, requirePermission }, dbModule, express, getAccountingDb(), {
    getAnticiposCatalogs,
    getAnticiposBalancesReport,
    getAnticiposCustomerMovements
}, { getElSalvadorTodayYMD }, requireAccountingPool() (+5 more)

### Community 130 - "supportTickets.test.js"
Cohesion: 0.12
Nodes (6): UPLOADS_DIR, assert, { describe, it }, fs, path, { saveBase64Screenshot, UPLOADS_DIR }

### Community 131 - "ExploradorWeb.jsx"
Cohesion: 0.06
Nodes (38): ErrorBoundary, SplitPaneFrame(), SplitScreenPicker(), WorkspaceTabViewport(), getRouteElement(), TabActivityContext, TabActivityProvider(), blobToBase64() (+30 more)

### Community 132 - "parseStrictDBDate"
Cohesion: 0.10
Nodes (30): createUnifiedMockDb(), {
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
} (+22 more)

### Community 133 - "telegramAlerts.test.js"
Cohesion: 0.15
Nodes (7): assert, axios, { describe, it, beforeEach, afterEach }, {
    formatDiscrepancyAlertMessage,
    broadcastDiscrepancyAlerts,
    broadcastCustomAlert
}, jwt, { JWT_SECRET }, telegramRouter

### Community 134 - "getDb"
Cohesion: 0.20
Nodes (12): fetchCachedExternalConfig(), getDb(), getExternalDb(), withTransaction(), { getExternalDb }, up(), { getDb, getExternalDb }, up() (+4 more)

### Community 135 - "markSchedulerStopped"
Cohesion: 0.26
Nodes (13): gracefulShutdown(), stopAutoSyncScheduler(), stopBirthdayScheduler(), stopMibotScheduler(), stopNasBackupSchedulers(), stopPaymentScheduler(), stopStationDiscrepancyWatcher(), restartTelegramBot() (+5 more)

### Community 136 - "cierreContable.test.js"
Cohesion: 0.20
Nodes (6): assert, {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
}, cierreContableRouter, { describe, it }, {
    ensureRecordatoriosPagosTables,
    getNativeConsolidationStatus
}, EventEmitter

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

### Community 139 - "consultasCxcRoutes.js"
Cohesion: 0.14
Nodes (13): { authenticateToken, requirePermission }, { cxcViewPerms }, dbModule, express, getAccountingDb(), { getElSalvadorTodayYMD }, requireAccountingPool(), router (+5 more)

### Community 140 - "telegramBankActionsService.js"
Cohesion: 0.26
Nodes (14): canUserApproveBankReapertura(), cLabel(), dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, formatPendingReaperturasMessage(), getChequesVencidosData(), getDb(), getPendingReaperturasData() (+6 more)

### Community 141 - "ventasMensual.test.js"
Cohesion: 0.50
Nodes (3): assert, consultasRouter, { describe, it }

### Community 142 - "DesignCanvas.jsx"
Cohesion: 0.67
Nodes (3): applySnap(), DesignCanvas(), react-konva

### Community 143 - "jsonwebtoken"
Cohesion: 0.05
Nodes (33): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, http, jwt, { JWT_SECRET } (+25 more)

### Community 144 - "bancosP0Remediation.test.js"
Cohesion: 0.13
Nodes (11): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+3 more)

### Community 147 - "read_and_send_dgehm.js"
Cohesion: 0.30
Nodes (14): cleanNum(), formatIsoToDgehmDate(), httpRequest(), https, loadMysql2(), main(), matchStations(), normExact() (+6 more)

### Community 148 - "operationalIntelligenceV2.test.js"
Cohesion: 0.13
Nodes (19): { branchToEmpId, saasBranchMap, OFFICIAL_ESTACIONES }, dbModule, getAccountingDb(), getDb(), getElasticidadPreciosCompetencia(), { getElSalvadorTodayYMD, addDaysYMD }, getRentabilidadPorEstacion(), resolveStationEmpCode() (+11 more)

### Community 149 - "PedidosCombustible.jsx"
Cohesion: 0.12
Nodes (22): BUFFER_OPTIONS, fmtMoney(), fmtNum(), HORIZON_OPTIONS, LEAD_OPTIONS, PlanificadorPipasPanel(), UrgencyBadge(), ControlNAS() (+14 more)

### Community 150 - "ssrfGuard.js"
Cohesion: 0.31
Nodes (6): assertUrlSafeToVisit(), assertPublicHostDns(), BLOCKED_HOSTNAMES, isPrivateIpAddress(), net, validatePublicWebUrl()

### Community 151 - "telegramControlPagosPay.test.js"
Cohesion: 0.18
Nodes (9): alertsBroadcastService, assert, botService, controlPagosService, dbModule, { describe, it }, feedbackContextService, productivityService (+1 more)

### Community 152 - "cashflowForecast.js"
Cohesion: 0.39
Nodes (7): { computeAccountsReconciliationSummaryBatch, round2 }, dbModule, getAccountingDb(), getDb(), getExternalDb(), getFlujoCajaProyectado(), withRetry()

### Community 153 - "architectureAndContracts.test.js"
Cohesion: 0.25
Nodes (7): assert, BACKEND_ROOT, collectJsFiles(), { describe, it }, dfs(), fs, path

### Community 154 - "telegramSecurity.test.js"
Cohesion: 0.31
Nodes (6): autoLogMiddleware(), { getDb }, logAction(), sanitizeData(), assert, { describe, it }

### Community 155 - "solarAndSalesHourly.test.js"
Cohesion: 0.40
Nodes (4): assert, { describe, it }, salesHourlyService, solarEnergyService

### Community 160 - "stationDiscrepancyAuditService.js"
Cohesion: 0.09
Nodes (40): formatYMD(), { branchToEmpId, formatYMD, normalizeSaasBranchId }, { buildMonthLikePatterns, parseBankDateDmyToIso }, dbModule, getAccountingDb(), getAuditoriaDineroEnTransito(), getDb(), { getElSalvadorTodayYMD, addDaysYMD } (+32 more)

### Community 162 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, build, bump, dev, lint, preview, test

## Knowledge Gaps
- **28 isolated node(s):** `axios`, `axios-cookiejar-support`, `dotenv`, `express`, `tough-cookie` (+23 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 2079 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `useToast` to `ConsultaPedidos.jsx`, `lazyPages.js`, `DashboardLayout.jsx`, `frontend/package.json`, `ExploradorWeb.jsx`, `Cheques.jsx`, `ReportPreviewModal`, `pedidoPlannerUtils.js`, `useCachedApiAndLazyExport.test.js`, `MovimientosBancarios.jsx`, `FinanzasPrestamos.jsx`, `useConfirm`, `DesignCanvas.jsx`, `themeUtils.js`, `PedidosCombustible.jsx`, `Modal`?**
  _High betweenness centrality (0.022) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `useToast()` (e.g. with `Frontend Conventions` and `Regla obligatoria para NUEVAS pantallas (no opcional)`) actually correct?**
  _`useToast()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `axios`, `axios-cookiejar-support`, `dotenv` to the rest of the system?**
  _28 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `telegramImprovementsAB.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0967741935483871 - nodes in this community are weakly interconnected._
- **Why does `jsonwebtoken` connect `jsonwebtoken` to `aiGateway.test.js`, `backend/server.js`, `telegramAlerts.test.js`, `bancosM1B.test.js`, `systemHardeningAudit.test.js`, `bancosIntegrityService.js`, `tier5_adversarial.e2e.js`, `db.js`, `bancosBloquesABC.test.js`, `bancosP0Remediation.test.js`, `auth.test.js`, `backend/package.json`, `bancosM1A.test.js`, `tareasAttachments.test.js`, `ref_node_test`, `middleware/auth.js`, `bancosM1C.test.js`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `handleSmartNaturalLanguageQuery()` (e.g. with `telegramBotService.js` and `noReplyKeyboardFn()`) actually correct?**
  _`handleSmartNaturalLanguageQuery()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `lazyPages.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05961538461538462 - nodes in this community are weakly interconnected._