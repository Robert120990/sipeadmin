# Graph Report - SIPEOFI  (2026-12-20)

## Corpus Check
- 421 files · ~1,244,830 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: (none) 3, .example 2, .bat 2)

## Summary
- 4525 nodes · 12954 edges · 155 communities (147 shown, 8 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 888 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `4ecfd415`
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
- TransferenciasBancarias.jsx
- getElSalvadorTodayYMD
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
- authenticateToken
- telegramFeedbackAndContextService.js
- ticketTelegramAgyService.js
- consultasAnticiposRoutes.js
- businessGrowthAgyService.js
- securityAndFixesP0P1.test.js
- transferenciasInternas.test.js
- scripts
- mibotNotifierService.js
- escapeHtml
- telegramSentinelService.js
- conciliacion.js
- ref_node_fs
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
- ref_node_path
- ref_express
- bancosM1C.test.js
- migrate-bancos.js
- e2eHarness.helper.js
- remote-browser/server.js
- DashboardLayout.jsx
- consultasCompetenciaRoutes.js
- telegramPerformance.test.js
- Cheques.jsx
- bancosM1B.test.js
- energyLatamService.js
- uploadSigner.js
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
- operationalRobustness.test.js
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
- operationalAuditService.js
- andelsaTelegramBot.test.js
- pedidoPlannerUtils.js
- tutorials/index.js
- ref_path
- conceptoRanking.js
- ref_crypto
- src/utils/pedidoDurationUtils.js
- birthdayNotifier.js
- scripts
- telegramAdvancedCapabilities.test.js
- telegramSpanishScheduleParser.js
- admTicketsValidation.test.js
- middleware/auth.js
- deploy.js
- telegramTextAndDates.js
- remote-browser/package.json
- telegramProductivityService.js
- competenciaLatestPrices.test.js
- telegramExecutiveSuite.test.js
- salesHourlyService.js
- finanzas.js
- remoteBrowserBridge.js
- inteligencia.js
- controlPagosCapturas.test.js
- telegramVisionAndPdf.test.js
- onedrive.js
- autoSyncScheduler.js
- executiveFlashService.js
- config.js
- ExploradorWeb.jsx
- conciliacionControlPagosRoutes.js
- telegramAlerts.test.js
- 001_catalogo_conceptos.js
- markSchedulerStopped
- cierreContable.test.js
- adm0038WebExplorer.test.js
- paymentNotifier.js
- analyzeRegexAstForRedos
- telegramVoice.test.js
- ventasMensual.test.js
- DesignCanvas.jsx
- bancosP0Remediation.test.js
- operationalIntelligenceV2.test.js
- ControlNAS.jsx
- ssrfGuard.js
- telegramSecurity.test.js
- agregar_nuevo_modulo.md
- stationDiscrepancyAuditService.js
- scripts
- mibotNluAndSchedule.test.js
- bundledIcons.js

## God Nodes (most connected - your core abstractions)
1. `useToast()` - 161 edges
2. `react` - 134 edges
3. `handleSmartNaturalLanguageQuery()` - 114 edges
4. `handleIncomingMessage()` - 111 edges
5. `lucide-react` - 111 edges
6. `Modal()` - 108 edges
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

## Communities (155 total, 8 thin omitted)

### Community 0 - "telegramImprovementsAB.test.js"
Cohesion: 0.09
Nodes (29): canUserApproveBankReapertura(), cLabel(), dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, formatChequesVencidosMessage(), formatPendingReaperturasMessage(), getChequesVencidosData(), getDb() (+21 more)

### Community 1 - "lazyPages.js"
Cohesion: 0.05
Nodes (67): ADMIN_ROLE_NAMES, ROUTE_BY_FULL_PATH, AsistenteIA, BackupDBCheck, Bitacora, BusquedaMovimientosGeneral, Carriers, CentroTutoriales (+59 more)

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
Nodes (49): addDaysYMD(), aggregateTankHistoryRows(), authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, buildCompactPresetValue(), buildEstacionFilterClause(), calculateHasMore(), compactBankCode() (+41 more)

### Community 6 - "ReportPreviewModal"
Cohesion: 0.07
Nodes (78): CalendarGrid(), DAYS, getStatusColor(), MONTHS, ReportPreviewModal(), AsistenteIA(), buildStructuredFallbackByIntent(), detectClientIntent() (+70 more)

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

### Community 9 - "TransferenciasBancarias.jsx"
Cohesion: 0.11
Nodes (39): assert, CHECK_PDF_SERVICE_PATH, { describe, it, beforeEach, afterEach }, FRONTEND_PAGES_DIR, FRONTEND_UTILS_DIR, fs, path, classifyCheckAgingLocal() (+31 more)

### Community 10 - "getElSalvadorTodayYMD"
Cohesion: 0.08
Nodes (27): toDBDate(), toDisplayDate(), { authenticateToken, requirePermission }, { CHEQUE_APPROVAL_THRESHOLD_USD, createAndNotifyApprovalRequest }, chequeManagePerms, chequePrintPerms, chequeViewPerms, contadoPerms (+19 more)

### Community 11 - "ticketService.js"
Cohesion: 0.05
Nodes (82): acknowledgeResolution(), addTicketMessage(), AGY_MODEL_ALIASES, approveAndGeneratePlan(), autoTriageTicketsForAi(), AVAILABLE_AGY_MODELS, buildAgyPlanApprovalKeyboard(), buildAiPromptPackage() (+74 more)

### Community 12 - "useToast"
Cohesion: 0.06
Nodes (66): ESTRATEGIA_TABS, EstrategiaNav(), PRIORITIES, QuickTicketModal(), TYPES, COLORS, drawShape(), ScreenshotAnnotatorModal() (+58 more)

### Community 13 - "tier5_adversarial.e2e.js"
Cohesion: 0.04
Nodes (49): makeLargeString(), makeSizedValidPdfDataUrl(), makeSizedValidWebpDataUrl(), VALID_JPEG_BUFFER, VALID_PDF_BUFFER, VALID_PNG_BUFFER, VALID_WEBP_BUFFER, withMockBrowserDomForCompressor() (+41 more)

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
Cohesion: 0.15
Nodes (33): withTransaction(), handleDesconciliarCruce(), emitBankUpdate(), isDateInClosedPeriod(), recordBankAudit(), anularPagoPlanilla(), dbModule, drawReciboSection() (+25 more)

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
Cohesion: 0.14
Nodes (34): ALLOWED_STATEMENT_MIMES, applyClassificationRules(), BANK_PROFILES, createBadRequestError(), crypto, detectDateOrderMDY(), detectGroupedMatches(), detectHeaderAndColumns() (+26 more)

### Community 23 - "bancos.js"
Cohesion: 0.07
Nodes (34): { authenticateToken, requirePermission }, bancosViewPerms, chequerasManagePerms, chequerasViewPerms, cleanupPendingIdempotency(), crypto, cuentasManagePerms, deleteMovementReceiptFileIfUnreferenced() (+26 more)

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
Cohesion: 0.10
Nodes (21): isPlainObject(), isValidCalendarDateString(), validateAndNormalizeField(), validateRequest(), { authenticateToken, requirePermission }, conceptosManagePerms, conceptosUsePerms, conceptosViewPerms (+13 more)

### Community 28 - "authenticateToken"
Cohesion: 0.16
Nodes (18): getDbIfReady(), authenticateToken(), requirePermission(), syncRevokedUsersFromDb(), { authenticateToken, requirePermission }, {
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
}, dbModule, { generateWithGeminiFallback } (+10 more)

### Community 29 - "telegramFeedbackAndContextService.js"
Cohesion: 0.08
Nodes (37): { auditStationCloseoutsAndRemesas }, broadcastCustomAlert(), broadcastDiscrepancyAlerts(), dbModule, {
    escapeHtml,
    moneyFmt,
    numFmt,
    toDisplayDate,
    getDateStr,
    parseUserDate,
    resolveStationId
}, fetchAuthorizedAlertUsers(), formatDiscrepancyAlertMessage(), { getConsolidadoVentas } (+29 more)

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
Cohesion: 0.08
Nodes (51): applyFlexibleTextEdit(), autoBuildKnowledgeFromEcosystem(), calculatePMT(), dbModule, detectLocalAgyBinary(), emitCrecimientoAgySocket(), ensureCrecimientoSchema(), { execFileSync, spawn } (+43 more)

### Community 33 - "securityAndFixesP0P1.test.js"
Cohesion: 0.09
Nodes (23): assert, { getDb, getAccountingDb }, { numberToWords }, rhPlanillaService, { test, describe, after }, aiRouter, assert, dbModule (+15 more)

### Community 34 - "transferenciasInternas.test.js"
Cohesion: 0.09
Nodes (20): invalidateUserAuthCache(), restoreUser(), assert, dbModule, { describe, it, before, after, beforeEach }, express, http, jwt (+12 more)

### Community 35 - "scripts"
Cohesion: 0.20
Nodes (9): name, private, scripts, build, build:all, deploy, lint, test (+1 more)

### Community 36 - "mibotNotifierService.js"
Cohesion: 0.07
Nodes (57): addMinutesToSvSql(), buildMibotInlineKeyboard(), checkLinkedPaymentStatus(), computeNextScheduleSql(), createMibotProgramacion(), cron, crypto, dbDatetimeToSvSql() (+49 more)

### Community 37 - "escapeHtml"
Cohesion: 0.11
Nodes (62): formatControlPagosMessage(), formatPaymentLineItem(), formatFeedbackListMessage(), analyzeNegativeFeedbackBatch(), { askConversationalAgent }, buildDeterministicExecutiveFallback(), classifyNegativeFeedback(), {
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
} (+54 more)

### Community 38 - "telegramSentinelService.js"
Cohesion: 0.11
Nodes (29): { auditStationCloseoutsAndRemesas }, BANK_IN_APP_PERMS, BANK_SENTINEL_CATEGORY_LABELS, buildWindowDayMap(), CHRONIC_BANK_CATEGORIES, cron, dbModule, dispatchBankInAppNotifications() (+21 more)

### Community 39 - "conciliacion.js"
Cohesion: 0.04
Nodes (77): { authenticateToken, requirePermission }, { authenticateToken, requirePermission }, dbModule, express, { getElSalvadorTodayYMD }, {
    round2,
    parseStrictPositiveAmount,
    parseStrictDBDate,
    isDateInClosedPeriod,
    recordBankAudit,
    beginIdempotentRequest,
    saveIdempotentResponse,
    emitBankUpdate
}, router, { sendSafeError } (+69 more)

### Community 40 - "ref_node_fs"
Cohesion: 0.18
Nodes (11): bumpKeyVersion(), detachSubscriberFromEntry(), inFlightRequests, isAbortError(), keyVersions, prepareForcedRefetch(), readCacheEntry(), resolveCacheKeyTransitionState() (+3 more)

### Community 41 - "bancosIntegrityService.js"
Cohesion: 0.06
Nodes (58): createUnifiedMockDb(), {
    parseStrictDBDate,
    computeMovementFingerprint
}, AGING_BUCKETS_META, canEditMontoConciliacion(), classifyCheckAging(), computeAccountLedgerKardex(), computeAccountReconciliationSummary(), computeAccountsReconciliationSummaryBatch() (+50 more)

### Community 42 - "telegramAuditorService.js"
Cohesion: 0.14
Nodes (28): maskToken(), activeUsers, checkDatabasesHealth(), checkFeedbackMetrics(), clearErrors(), errorBuffer, formatDiagnosticsMessage(), getActiveUsersCount() (+20 more)

### Community 43 - "conceptosPredictivosService.js"
Cohesion: 0.10
Nodes (40): validateAndNormalizeReglaPayload(), validateClassificationRulePattern(), ABBREVIATION_EXPANSIONS, buildReadableMotivo(), computeRecencyBonus(), computeSimilarityScore(), computeStatementMatchScore(), createConcepto() (+32 more)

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
Nodes (43): AI_SCHEMA_PERMS, authenticateAiRequest(), { authenticateToken, requirePermission, isAdminUser }, buildFallbackConsolidadoVentas(), cachedGraphifyStats, conversationalAiService, crypto, dbModule (+35 more)

### Community 55 - "Estándares del Backend - SIPE Admin"
Cohesion: 0.29
Nodes (6): 1. Estructura de Archivos, 2. Creación de Nuevos Módulos, 3. Manejo de Errores, 4. WebSockets, 5. Base de Datos Externa, Estándares del Backend - SIPE Admin

### Community 56 - "telegramBotService.js"
Cohesion: 0.04
Nodes (123): formatStationDiscrepancyAuditMessage(), getStationAuditInlineMarkup(), attemptSelfHealingCorrection(), {
    auditStationCloseoutsAndRemesas,
    formatStationDiscrepancyAuditMessage,
    getStationAuditInlineMarkup
}, axios, {
    buildAndSendExecutiveAudio,
    buildAndSendTopicChart
}, clearedLegacyKeyboardChats, computePollingBackoffMs() (+115 more)

### Community 57 - "Reglas de Git, Commits y Sincronización Remota"
Cohesion: 0.40
Nodes (4): 1. Verificación y Sincronización Previa a cualquier Push, 2. Commits Atómicos, 3. Mensajes de Commit Estrictamente en Español, Reglas de Git, Commits y Sincronización Remota

### Community 58 - "devDependencies"
Cohesion: 0.17
Nodes (12): devDependencies, eslint, eslint-plugin-react, eslint-plugin-react-hooks, eslint-plugin-react-refresh, @iconify-json/flat-color-icons, @iconify-json/fluent-color, @iconify-json/fluent-emoji-flat (+4 more)

### Community 60 - "ref_node_path"
Cohesion: 0.08
Nodes (17): calculatePMT(), assert, { describe, it }, path, { pathToFileURL }, assert, express, http (+9 more)

### Community 61 - "ref_express"
Cohesion: 0.04
Nodes (46): { authenticateToken, requirePermission }, bitacoraPerms, express, { getDb }, router, { sendSafeError }, { authenticateToken, requirePermission }, catalogosViewPerms (+38 more)

### Community 62 - "bancosM1C.test.js"
Cohesion: 0.10
Nodes (19): assert, CREATED_TEST_FILES, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http (+11 more)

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
Cohesion: 0.04
Nodes (87): Frontend Conventions, App(), DashboardLayout, Login, PermissionRoute(), ProtectedRoute(), ColorIcon(), createColorIcon() (+79 more)

### Community 67 - "consultasCompetenciaRoutes.js"
Cohesion: 0.17
Nodes (17): authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, buildSyncServicePrincipal(), COMPETENCIA_SYNC_PERMS, crypto, dbModule, express, getDb() (+9 more)

### Community 68 - "telegramPerformance.test.js"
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

### Community 69 - "Cheques.jsx"
Cohesion: 0.09
Nodes (35): PropertyPanel(), DesignerView(), ZOOM_LEVELS, FormatManager(), ICON_MAP, Toolbox(), CalibrationDialog(), Preview() (+27 more)

### Community 70 - "bancosM1B.test.js"
Cohesion: 0.11
Nodes (18): apiCall(), assert, { computeAccountReconciliationSummary }, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware } (+10 more)

### Community 71 - "energyLatamService.js"
Cohesion: 0.19
Nodes (17): checkPortalStatus(), cleanupStaleBrowserLocks(), fs, { getDb, withRetry }, getPortalCredentials(), isTransientPuppeteerError(), launchBrowser(), normalizeEstacion() (+9 more)

### Community 72 - "uploadSigner.js"
Cohesion: 0.09
Nodes (25): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, http, { isSafeAgyTargetPath }, jwt (+17 more)

### Community 74 - "dgehmService.js"
Cohesion: 0.29
Nodes (9): fetchLatestHistoryByStation(), cleanNum(), fetchDgehmPrices(), {
    fetchLatestHistoryByStation,
    mergeSnapshotPreservingPrevious
}, fs, { getElSalvadorTodayYMD }, normalizeName(), path (+1 more)

### Community 75 - "useConfirm"
Cohesion: 0.07
Nodes (73): 4. Modales de Creación y Edición de Registros, Reglas para Formularios:, ConfirmContext, useConfirm(), ControlPagosModal(), formatDateShort(), getMethodCategory(), getMethodLabel() (+65 more)

### Community 76 - "securityAndAuditFixes.test.js"
Cohesion: 0.10
Nodes (17): TAX_DEFAULTS, GEMINI_FALLBACK_MODELS, assert, { calcularEstadoPagoDte }, { computePaymentBalance }, dbModule, { describe, it }, fs (+9 more)

### Community 77 - "db.js"
Cohesion: 0.06
Nodes (38): closeAllPools(), closeExternalPools(), configCache, dbConfig, dotenv, externalPools, fetchCachedExternalConfig(), { generateAgentToken } (+30 more)

### Community 78 - "getDateStr"
Cohesion: 0.13
Nodes (37): buildLiveProjectContext(), buildWeeklyExecutiveDossierPayload(), {
    BANK_NAME_MAP,
    escapeHtml,
    getDateStr,
    normalizeText,
    SPANISH_MONTH_NAMES,
    KNOWN_STATIONS,
    findStationById,
    findFuelByKey
}, buildLocalAccountBalances(), calcPriceDiff(), clearQueryCache(), COMPETENCIA_STATION_NAMES, { computeAccountsReconciliationSummaryBatch, round2 } (+29 more)

### Community 79 - "sync_dgehm_precios.sh"
Cohesion: 0.40
Nodes (4): PATH, sync_dgehm_precios.sh script, SIPE_ADMIN_URL, SYNC_API_KEY

### Community 80 - "bancosBloquesABC.test.js"
Cohesion: 0.13
Nodes (12): assert, {
    computeAccountsReconciliationSummaryBatch
}, dbModule, { describe, it, before, after, beforeEach }, express, fs, { getAuditoriaDineroEnTransito }, http (+4 more)

### Community 81 - "consultaPedidos.js"
Cohesion: 0.08
Nodes (31): { authenticateToken, requirePermission, isAdminUser }, buildOrdersSummary(), computeOrderChanges(), consultaPedidosPerms, editConsultaPedidosPerms, evaluateOrderEditPolicy(), express, extractProtectedPaymentTokens() (+23 more)

### Community 82 - "themeUtils.js"
Cohesion: 0.26
Nodes (16): ThemeModal(), ThemeContext, ThemeProvider(), useTheme(), ConfiguracionTema(), ACCENT_PRESETS, adjustBrightness(), applyCustomThemeCSS() (+8 more)

### Community 83 - "fix_inverted_legacy_movimientos.js"
Cohesion: 0.12
Nodes (24): buildBackupTableName(), buildDbConfigFromEnv(), buildRollbackSql(), buildSqlFilters(), classifyMovementForSignFix(), DEFAULT_INFLOW_CODES, DEFAULT_OUTFLOW_CODES, main() (+16 more)

### Community 84 - "sysSaasService.js"
Cohesion: 0.12
Nodes (25): buildAndelsaCarteraSql(), clearSaasCache(), { getAccountingDb, getExternalDb, withRetry }, getAndelsaCostos(), getAndelsaCuentasPorCobrar(), getAndelsaInventarios(), getAndelsaVentasPorCliente(), getAndelsaVentasPorProducto() (+17 more)

### Community 85 - "tareasAttachments.test.js"
Cohesion: 0.10
Nodes (18): assert, axios, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http (+10 more)

### Community 86 - "telegramAgentSentinelCD.test.js"
Cohesion: 0.06
Nodes (49): appendToHistory(), askConversationalAgent(), cleanExpiredSessions(), clearConversation(), clearLiveContextCache(), consultasModule, conversationHistory, dbModule (+41 more)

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

### Community 88 - "telegramProductivityAndPagos.test.js"
Cohesion: 0.11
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

### Community 89 - "telegram.js"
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

### Community 90 - "operationalRobustness.test.js"
Cohesion: 0.11
Nodes (14): assert, { closeExternalPools, closeAllPools }, { describe, it, afterEach }, fs, { getDateStr }, jwt, { JWT_SECRET }, path (+6 more)

### Community 91 - "AGENTS.md"
Cohesion: 0.07
Nodes (25): 1. Arquitectura de Dos Servidores y Cero Afectación a Producción, 2. Integración con Graphify (`Graphify-Labs/graphify`), 3. Grupo de Subagentes Especializados, 4. Nuevas Funciones y Endpoints en Backend (API Gateway para Agentes IA), 5. Nuevas Pantallas Proyectadas en Frontend (SIPE Admin), 6. Catálogo de Actividades Automatizadas en n8n y Servidor de Automatizaciones, Commands, Deployment & Architecture (VPS Host) (+17 more)

### Community 92 - "telegramGeminiService.js"
Cohesion: 0.06
Nodes (56): getGeminiApiKey(), analyzePaymentReceiptWithAI(), analyzeTelegramImageReceipt(), askGeminiAssistant(), clearGeminiModelCooldowns(), dbModule, ensuredTelegramSchemaPools, ensureTelegramConfigSchema() (+48 more)

### Community 93 - "consultas.js"
Cohesion: 0.08
Nodes (49): { authenticateToken, requirePermission }, { buildLatestPortalCostsMap, resolveFuelCostBreakdown }, dbModule, diffCalendarDaysYmd(), express, generarAnalisisDescuadre(), getAccountingDb(), getConsolidadoVentasData() (+41 more)

### Community 94 - "Modal"
Cohesion: 0.07
Nodes (66): Regla obligatoria para NUEVAS pantallas (no opcional), Responsive / Mobile, CatalogoConceptosModal(), EMPTY_FORM, TIPO_BADGE_META, CierreContableModal(), getCuentaId(), getDefaultMonthStart() (+58 more)

### Community 95 - "sync-dgehm-direct.js"
Cohesion: 0.14
Nodes (22): axios, cleanNum(), dotenv, ensureLogDir(), fetchAllFuelPricesWithFallback(), {
    fetchLatestHistoryByStation,
    mergeSnapshotPreservingPrevious
}, fetchMirrorGasolinaSv(), fetchPrimaryDgehm() (+14 more)

### Community 96 - "ConsultaPedidos.jsx"
Cohesion: 0.12
Nodes (32): assert, consultaPedidosRouter, { describe, it }, calculateOrderCost(), ConsultaPedidoDetailModal(), formatCurrency(), formatNumber(), OrderStatusBadge() (+24 more)

### Community 97 - "cierreContableService.js"
Cohesion: 0.08
Nodes (38): { authenticateToken, requirePermission }, {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
}, cierreManagePerms, cierreViewPerms, contabilizarBodySchema, { emitBankUpdate }, express, { getDb } (+30 more)

### Community 98 - "ref_node_assert"
Cohesion: 0.05
Nodes (24): assert, crypto, { describe, it }, { requirePermission }, { sendSafeError }, assert, { describe, it }, assert (+16 more)

### Community 99 - "webExplorer.js"
Cohesion: 0.10
Nodes (30): ALLOWED_SELF_HOSTS, assertPublicHostDns(), { authenticateToken, isAdminUser }, BLOCKED_FILE_EXTENSIONS, BLOCKED_HOSTNAMES, {
    checkRemoteBrowserHealth,
    fetchRemoteDownload,
    getUserRemoteSession
}, crypto, DOWNLOAD_EXTENSIONS (+22 more)

### Community 100 - "solarEnergyService.js"
Cohesion: 0.16
Nodes (24): withRetry(), buildEnterpriseGrowthSnapshot(), dbModule, runInitialServiceSeeds(), { seedInitialPortalOrders }, { seedSolarEnergyData }, seedInitialPortalOrders(), calcularRegistroDiarioAnalitico() (+16 more)

### Community 101 - "operationalAuditService.js"
Cohesion: 0.17
Nodes (19): formatYMD(), { branchToEmpId, formatYMD, normalizeSaasBranchId }, { buildMonthLikePatterns, parseBankDateDmyToIso }, dbModule, getAccountingDb(), getAuditoriaDineroEnTransito(), getDb(), { getElSalvadorTodayYMD, addDaysYMD } (+11 more)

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
Cohesion: 0.18
Nodes (24): buildWeekdayDemandProfile(), FUEL_KEYS, getDateInfo(), MONTH_SHORT_ES, normalizeYMD(), round2(), selectBestTankerForSimulation(), shiftYMD() (+16 more)

### Community 104 - "tutorials/index.js"
Cohesion: 0.27
Nodes (6): BANCOS_TUTORIALS, FLUJOS_MAESTROS_TUTORIALS, ALL_TUTORIALS, DIFFICULTY_STYLES, TUTORIAL_CATEGORIES, OPERACIONES_TUTORIALS

### Community 105 - "ref_path"
Cohesion: 0.10
Nodes (10): dbConfig, dotenv, mysql, path, mysql, path, mysql, path (+2 more)

### Community 106 - "conceptoRanking.js"
Cohesion: 0.49
Nodes (8): buildCharMap(), extractPrimaryText(), extractSecondaryText(), filterAndRankLocalConcepts(), findHighlightRanges(), getFrequencyBoost(), normalizeConceptText(), scoreConceptMatch()

### Community 107 - "ref_crypto"
Cohesion: 0.14
Nodes (16): acquireMigrationLock(), computeMigrationChecksum(), crypto, fs, { logger }, ORDERED_MIGRATIONS, path, runMigrations() (+8 more)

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

### Community 112 - "telegramSpanishScheduleParser.js"
Cohesion: 0.23
Nodes (17): handleActiveProductivityWizardMessage(), buildCandidateSearchTokens(), cleanExtractedTitle(), extractDateAndTimeFromSpanish(), {
    getElSalvadorNowSql,
    addMinutesToSvSql
}, inferPriority(), inferTaskCategory(), matchSingleCandidateSegment() (+9 more)

### Community 113 - "admTicketsValidation.test.js"
Cohesion: 0.13
Nodes (24): assert, dbModule, { describe, it, afterEach }, {
    extractInvoiceFuelCosts,
    buildLatestPortalCostsMap,
    resolveFuelCostBreakdown
}, { getHomeResumenInteligente }, path, { pathToFileURL }, buildBreakdownFromBase() (+16 more)

### Community 114 - "middleware/auth.js"
Cohesion: 0.05
Nodes (48): deletedUsers, fetchLiveUserAuthState(), invalidateRoleAuthCache(), isAdminUser(), isUserRevoked(), jwt, requireRole(), resolveLiveUserAuthState() (+40 more)

### Community 115 - "deploy.js"
Cohesion: 0.25
Nodes (6): { execSync }, path, parts, pkg, pkgPath, { readFileSync }

### Community 116 - "telegramTextAndDates.js"
Cohesion: 0.13
Nodes (25): filterBankOrChequeraAccounts(), formatPreciosCompetenciaMessage(), detectIntentInfo(), BANK_NAME_MAP, EL_SALVADOR_DATE_FMT, escapeRegex(), findFuelByKey(), findStationById() (+17 more)

### Community 117 - "remote-browser/package.json"
Cohesion: 0.12
Nodes (16): playwright-core, dependencies, dotenv, express, playwright-core, ws, description, dotenv (+8 more)

### Community 118 - "telegramProductivityService.js"
Cohesion: 0.11
Nodes (44): formatDisplayDateTimeSv(), buildActorUserFromTelegram(), buildEventConfirmationMarkup(), buildEventConfirmationMessage(), buildEventTimePickerMarkup(), buildEventWizardMarkup(), buildTaskWizardConfirmMarkup(), buildTaskWizardStep1Markup() (+36 more)

### Community 119 - "competenciaLatestPrices.test.js"
Cohesion: 0.27
Nodes (12): getLatestCompetenciaRows(), hasValidCompetenciaPrice(), mergeLatestCompetenciaRows(), mergeSnapshotPreservingPrevious(), normStationKey(), PRICE_FIELDS, toNum(), assert (+4 more)

### Community 120 - "telegramExecutiveSuite.test.js"
Cohesion: 0.09
Nodes (29): canUserManageControlPagos(), applyReceiptDraftToVencimiento(), buildReceiptDraftInlineMarkup(), { canUserManageControlPagos }, clearPendingReceiptPayments(), crypto, dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr,
    normalizeText
} (+21 more)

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

### Community 124 - "inteligencia.js"
Cohesion: 0.13
Nodes (22): {
    auditStationCloseoutsAndRemesas,
    runStationDiscrepancyAlertCheck
}, { authenticateToken, requirePermission }, express, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getFlashEjecutivo, enviarFlashPorEmail }, { getFlujoCajaProyectado }, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia } (+14 more)

### Community 125 - "controlPagosCapturas.test.js"
Cohesion: 0.12
Nodes (13): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+5 more)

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

### Community 129 - "executiveFlashService.js"
Cohesion: 0.18
Nodes (16): dbModule, enviarFlashPorEmail(), flashAiCache, formatFechaTexto(), { generateWithGeminiFallback }, getAccountingDb(), getDb(), { getElSalvadorTodayYMD, addDaysYMD, formatDateYMD } (+8 more)

### Community 130 - "config.js"
Cohesion: 0.16
Nodes (12): { authenticateToken, requireRole }, dbModule, express, getDb(), invalidateConfigCache(), nodemailer, parseValidPort(), router (+4 more)

### Community 131 - "ExploradorWeb.jsx"
Cohesion: 0.09
Nodes (26): ErrorBoundary, LoadingFallback(), SplitPaneFrame(), SplitScreenPicker(), WorkspaceTabViewport(), getRouteElement(), TabActivityContext, TabActivityProvider() (+18 more)

### Community 132 - "conciliacionControlPagosRoutes.js"
Cohesion: 0.18
Nodes (10): { authenticateToken, requirePermission }, dbModule, { ensureRecordatoriosPagosTables }, express, { getElSalvadorTodayYMD }, {
    round2,
    parseStrictPositiveAmount,
    parseStrictDBDate,
    computeMovementFingerprint,
    isDateInClosedPeriod,
    recordBankAudit,
    emitBankUpdate
}, router, { sendSafeError } (+2 more)

### Community 133 - "telegramAlerts.test.js"
Cohesion: 0.15
Nodes (7): assert, axios, { describe, it, beforeEach, afterEach }, {
    formatDiscrepancyAlertMessage,
    broadcastDiscrepancyAlerts,
    broadcastCustomAlert
}, jwt, { JWT_SECRET }, telegramRouter

### Community 134 - "001_catalogo_conceptos.js"
Cohesion: 0.28
Nodes (6): BASE_CONCEPTOS, buildSeedConceptos(), { CONCEPTOS_SUGERIDOS }, normalizeConceptDescription(), SEED_CONCEPTOS, CONCEPTOS_SUGERIDOS

### Community 135 - "markSchedulerStopped"
Cohesion: 0.36
Nodes (10): gracefulShutdown(), stopAutoSyncScheduler(), stopBirthdayScheduler(), stopMibotScheduler(), stopNasBackupSchedulers(), stopPaymentScheduler(), stopStationDiscrepancyWatcher(), stopTelegramSentinelScheduler() (+2 more)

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

### Community 139 - "analyzeRegexAstForRedos"
Cohesion: 0.43
Nodes (7): analyzeRegexAstForRedos(), getCharClassDomain(), getCharDomainBit(), parseEscapeAtom(), parseQuantifierAt(), readCharClassUnit(), regexAtomsOverlap()

### Community 140 - "telegramVoice.test.js"
Cohesion: 0.25
Nodes (3): assert, { describe, it }, {
    sanitizeAudioMimeType,
    sanitizeGeminiApiKey,
    getGeminiApiKey,
    transcribeTelegramVoice
}

### Community 141 - "ventasMensual.test.js"
Cohesion: 0.50
Nodes (3): assert, consultasRouter, { describe, it }

### Community 142 - "DesignCanvas.jsx"
Cohesion: 0.67
Nodes (3): applySnap(), DesignCanvas(), react-konva

### Community 143 - "bancosP0Remediation.test.js"
Cohesion: 0.04
Nodes (42): aiRouter, assert, axios, { describe, it, beforeEach, afterEach }, jwt, { JWT_SECRET }, assert, dbModule (+34 more)

### Community 148 - "operationalIntelligenceV2.test.js"
Cohesion: 0.13
Nodes (20): { branchToEmpId, saasBranchMap, OFFICIAL_ESTACIONES }, dbModule, getAccountingDb(), getDb(), getElasticidadPreciosCompetencia(), { getElSalvadorTodayYMD, addDaysYMD }, getRentabilidadPorEstacion(), resolveStationEmpCode() (+12 more)

### Community 149 - "ControlNAS.jsx"
Cohesion: 0.15
Nodes (17): NotificationContext, NotificationProvider(), readStoredUser(), ControlNAS(), EMPTY_FORM, formatBytes(), formatDateTime(), formatDuration() (+9 more)

### Community 150 - "ssrfGuard.js"
Cohesion: 0.31
Nodes (6): assertUrlSafeToVisit(), assertPublicHostDns(), BLOCKED_HOSTNAMES, isPrivateIpAddress(), net, validatePublicWebUrl()

### Community 154 - "telegramSecurity.test.js"
Cohesion: 0.27
Nodes (7): Bitácora (Audit Log), autoLogMiddleware(), { getDb }, logAction(), sanitizeData(), assert, { describe, it }

### Community 158 - "agregar_nuevo_modulo.md"
Cohesion: 0.50
Nodes (3): 1. Definir el Módulo en `navigation.js`, 2. ¡CRÍTICO! Registrar en `allNavCategories`, 3. Registrar las Rutas en `App.jsx`

### Community 160 - "stationDiscrepancyAuditService.js"
Cohesion: 0.11
Nodes (27): auditStationCloseoutsAndRemesas(), buildAlertEntriesFromAudit(), buildMonthLikePatterns(), cron, dbModule, ensuredAuditPools, ensureDiscrepancyAlertSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr,
    shiftDate
} (+19 more)

### Community 162 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, build, bump, dev, lint, preview, test

### Community 163 - "mibotNluAndSchedule.test.js"
Cohesion: 0.15
Nodes (16): canActorModifyProgramacion(), cancelMibotProgramacion(), ensureMibotSchema(), getLatestEditableMibotProgramacionForUser(), getMibotProgramacionById(), rescheduleMibotProgramacion(), getLastScheduledEvent(), handleRescheduleEventNaturalLanguage() (+8 more)

## Knowledge Gaps
- **28 isolated node(s):** `axios`, `axios-cookiejar-support`, `dotenv`, `express`, `tough-cookie` (+23 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 2079 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `useToast` to `ConsultaPedidos.jsx`, `lazyPages.js`, `DashboardLayout.jsx`, `frontend/package.json`, `ExploradorWeb.jsx`, `Cheques.jsx`, `ReportPreviewModal`, `ref_node_fs`, `TransferenciasBancarias.jsx`, `useConfirm`, `DesignCanvas.jsx`, `themeUtils.js`, `ControlNAS.jsx`, `Modal`?**
  _High betweenness centrality (0.023) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `useToast()` (e.g. with `Frontend Conventions` and `Regla obligatoria para NUEVAS pantallas (no opcional)`) actually correct?**
  _`useToast()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `axios`, `axios-cookiejar-support`, `dotenv` to the rest of the system?**
  _28 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `telegramImprovementsAB.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.09206349206349207 - nodes in this community are weakly interconnected._
- **Why does `jsonwebtoken` connect `bancosP0Remediation.test.js` to `e2eHarness.helper.js`, `transferenciasInternas.test.js`, `backend/server.js`, `telegramAlerts.test.js`, `bancosM1B.test.js`, `uploadSigner.js`, `bancosIntegrityService.js`, `bancosBloquesABC.test.js`, `middleware/auth.js`, `backend/package.json`, `tareasAttachments.test.js`, `operationalRobustness.test.js`, `ref_node_path`, `controlPagosCapturas.test.js`, `bancosM1C.test.js`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `handleSmartNaturalLanguageQuery()` (e.g. with `telegramBotService.js` and `noReplyKeyboardFn()`) actually correct?**
  _`handleSmartNaturalLanguageQuery()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `lazyPages.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05311871227364185 - nodes in this community are weakly interconnected._