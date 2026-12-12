# Graph Report - SIPEOFI  (2026-12-12)

## Corpus Check
- 402 files · ~1,188,844 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: (none) 3, .example 2, .bat 2)

## Summary
- 4238 nodes · 12189 edges · 153 communities (146 shown, 7 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 870 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `3ed6dcbf`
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
- ImpresionCheques.jsx
- ticketService.js
- SupportTickets.jsx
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
- cxcNovaService.js
- businessGrowthAgyService.js
- autoSyncScheduler.js
- telegram.js
- scripts
- mibotNotifierService.js
- handleSmartNaturalLanguageQuery
- stationDiscrepancyAuditService.js
- conciliacion.js
- jsonwebtoken
- scripts
- telegramAuditorService.js
- transferenciasInternas.test.js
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
- ref_node_path
- fix_inverted_legacy_movimientos.js
- tareasAttachments.test.js
- bankStatementParserService.js
- e2eHarness.helper.js
- conceptosPredictivos.test.js
- db.js
- auth.test.js
- operationalRobustness.test.js
- telegramProductivityAndPagos.test.js
- bancosM1B.test.js
- config.js
- telegramAgentSentinelCD.test.js
- sync_portal_pedidos.sh
- consultasAnticiposRoutes.js
- useConfirm
- securityAndAuditFixes.test.js
- controlPagosCapturas.test.js
- telegramGeminiService.js
- sync_dgehm_precios.sh
- conceptosPredictivosService.js
- consultaPedidos.test.js
- themeUtils.js
- andelsaTelegramBot.test.js
- solarEnergyService.js
- executiveFlashService.js
- conversationalAiService.js
- tasks.js
- telegramSentinelService.js
- read_and_send_dgehm.js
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
- telegramBankActionsService.js
- FinanzasPrestamos.jsx
- bancosBloquesABC.test.js
- tutorials/index.js
- errorDiagnostics.js
- admTicketsValidation.test.js
- bancosP0Remediation.test.js
- src/utils/pedidoDurationUtils.js
- birthdayNotifier.js
- DashboardLayout.jsx
- telegramAdvancedCapabilities.test.js
- ConfirmDialog.jsx
- fuelMarginCosts.js
- AGENTS.md
- deploy.js
- systemHardeningAudit.test.js
- telegramProductivityService.js
- telegramVisionAndPdf.test.js
- integracionMysqlCore.test.js
- WorkspaceTabsBar.jsx
- cierreContable.test.js
- finanzas.js
- middleware/auth.js
- operationalAuditService.js
- consultasCompetenciaRoutes.js
- consultasCxcRoutes.js
- onedrive.js
- competenciaLatestPrices.test.js
- inteligencia.js
- logger.js
- detectGroupedMatches
- telegramAlerts.test.js
- WorkspaceTabViewport.jsx
- conceptoRanking.js
- ControlNAS.jsx
- dgehmService.js
- operationalIntelligenceV2.test.js
- parseAndMatchBankStatement
- architectureAndContracts.test.js
- middleware/bitacora.js
- consultasVentasResumenService.js
- telegramVoice.test.js
- mibotNotifier.test.js
- 001_catalogo_conceptos.js
- ticketDiagnostics.js
- scripts
- agregar_nuevo_modulo.md
- useWorkspaceTabShortcuts.js
- getDb
- matchesCompetenciaSearch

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

## Communities (153 total, 7 thin omitted)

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
Cohesion: 0.09
Nodes (21): axios, eslint, name, private, type, version, applySnap(), DesignCanvas() (+13 more)

### Community 4 - "server.js"
Cohesion: 0.03
Nodes (65): aiLimiter, aiRoutes, allowedOrigins, apiLimiter, app, { authenticateToken, requireRole, requirePermission, isAdminUser, JWT_SECRET, isUserRevoked, resolveLiveUserAuthState }, authRoutes, { autoLogMiddleware } (+57 more)

### Community 5 - "operaciones.js"
Cohesion: 0.05
Nodes (47): addDaysYMD(), authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, buildCompactPresetValue(), buildEstacionFilterClause(), calculateHasMore(), compactBankCode(), crypto (+39 more)

### Community 6 - "telegramExecutiveSuite.test.js"
Cohesion: 0.06
Nodes (51): buildApprovalCardMarkup(), buildApprovalCardMessage(), canUserApproveFinancialOp(), createAndNotifyApprovalRequest(), dbModule, ensureApprovalsSchema(), ensuredApprovalPools, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
} (+43 more)

### Community 7 - "infraObservabilityAndMigrations.test.js"
Cohesion: 0.09
Nodes (31): gracefulShutdown(), stopAutoSyncScheduler(), { CONCEPTOS_SUGERIDOS }, initBirthdayScheduler(), stopBirthdayScheduler(), stopMibotScheduler(), initPaymentScheduler(), stopPaymentScheduler() (+23 more)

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
Cohesion: 0.07
Nodes (19): assert, { describe, it }, assert, { describe, it }, assert, { describe, it }, salesHourlyService, solarEnergyService (+11 more)

### Community 10 - "ImpresionCheques.jsx"
Cohesion: 0.10
Nodes (25): PropertyPanel(), DesignerView(), ZOOM_LEVELS, FormatManager(), ICON_MAP, Toolbox(), CalibrationDialog(), Preview() (+17 more)

### Community 11 - "ticketService.js"
Cohesion: 0.07
Nodes (66): acknowledgeResolution(), addTicketMessage(), AGY_MODEL_ALIASES, approveAndGeneratePlan(), autoTriageTicketsForAi(), AVAILABLE_AGY_MODELS, buildAgyPlanApprovalKeyboard(), buildAiPromptPackage() (+58 more)

### Community 12 - "SupportTickets.jsx"
Cohesion: 0.08
Nodes (30): CommandPalette(), TICKET_KEYWORDS, PRIORITIES, QuickTicketModal(), TYPES, COLORS, drawShape(), ScreenshotAnnotatorModal() (+22 more)

### Community 13 - "tier5_adversarial.e2e.js"
Cohesion: 0.04
Nodes (50): makeLargeString(), makeSizedValidPdfDataUrl(), makeSizedValidWebpDataUrl(), VALID_JPEG_BUFFER, VALID_PDF_BUFFER, VALID_PNG_BUFFER, VALID_WEBP_BUFFER, withMockBrowserDomForCompressor() (+42 more)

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
Cohesion: 0.08
Nodes (53): fetchCachedExternalConfig(), getAccountingDb(), withRetry(), calcularEstadoPagoDte(), { getAccountingDb, withRetry }, getDetalleDtesCliente(), getRiesgoCreditoFlotas(), drawReciboSection() (+45 more)

### Community 19 - "backend/package.json"
Cohesion: 0.09
Nodes (26): author, description, devDependencies, eslint, nodemon, axios, eslint, keywords (+18 more)

### Community 20 - "recordatoriosPagosService.js"
Cohesion: 0.08
Nodes (46): normalizeIncomingReceipts(), getActiveMibotCountsByVencimientos(), analyzePaymentReceiptWithAI(), BANK_RECONCILIABLE_METHODS, buildLegacyFormaPagoSummary(), computePaymentBalance(), crypto, DEFAULT_CASH_SOURCES (+38 more)

### Community 21 - "5. Resumen de Módulos y Tablas Principales"
Cohesion: 0.06
Nodes (30): 1. Información General de Conexión, 2. Arquitectura Multi-Tenant (Regla Crítica), 3.1. `account_types` (Tipos de Cuenta - Global), 3.2. `entry_types` (Tipos de Partida Contable - Global), 3.3. `chart_of_accounts` (Catálogo de Cuentas Contables), 3.4. `accounting_entries` (Cabecera de Partidas Contables), 3.5. `accounting_entry_lines` (Líneas de Partida Contable), 3.6. `accounting_entry_correlativos` (Control de Correlativos) (+22 more)

### Community 22 - "bancosM1C.test.js"
Cohesion: 0.10
Nodes (19): assert, CREATED_TEST_FILES, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http (+11 more)

### Community 23 - "bancos.js"
Cohesion: 0.04
Nodes (56): { authenticateToken, requirePermission }, bancosViewPerms, chequerasManagePerms, chequerasViewPerms, cleanupPendingIdempotency(), crypto, cuentasManagePerms, deleteMovementReceiptFileIfUnreferenced() (+48 more)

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
Cohesion: 0.08
Nodes (62): CalendarGrid(), DAYS, getStatusColor(), MONTHS, ESTRATEGIA_TABS, EstrategiaNav(), ReportPreviewModal(), bumpKeyVersion() (+54 more)

### Community 30 - "ticketTelegramAgyService.js"
Cohesion: 0.15
Nodes (33): buildAgyReviewBranchName(), buildBranchReviewKeyboard(), buildCurrentKeyboardForTicket(), buildModelPickerKeyboard(), buildPlanApprovalKeyboard(), buildRetryExecutionKeyboard(), buildTicketActionKeyboard(), discardAgyReviewBranchOnServer() (+25 more)

### Community 31 - "cxcNovaService.js"
Cohesion: 0.11
Nodes (36): aggregateAnticiposBalances(), buildAnticiposLedger(), createCustomerAdvanceRecord(), formatAdvancePaymentDetails(), formatAmountStr(), getAnticiposBalancesReport(), getAnticiposCustomerMovements(), { getElSalvadorTodayYMD } (+28 more)

### Community 32 - "businessGrowthAgyService.js"
Cohesion: 0.12
Nodes (34): applyFlexibleTextEdit(), autoBuildKnowledgeFromEcosystem(), buildEnterpriseGrowthSnapshot(), calculatePMT(), dbModule, detectLocalAgyBinary(), emitCrecimientoAgySocket(), ensureCrecimientoSchema() (+26 more)

### Community 33 - "autoSyncScheduler.js"
Cohesion: 0.14
Nodes (12): AUTO_SYNC_FORMATTED_HOURS, AUTO_SYNC_HOURS, cron, energyLatamService, getAutoSyncStatus(), lastSyncMetadata, {
    registerScheduler,
    recordSchedulerRun,
    markSchedulerStopped
}, syncDGEHM (+4 more)

### Community 34 - "telegram.js"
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
}, { getDb, getExternalDb } (+9 more)

### Community 35 - "scripts"
Cohesion: 0.20
Nodes (9): name, private, scripts, build, build:all, deploy, lint, test (+1 more)

### Community 36 - "mibotNotifierService.js"
Cohesion: 0.10
Nodes (41): canActorModifyProgramacion(), cancelMibotProgramacion(), checkLinkedPaymentStatus(), createMibotProgramacion(), cron, crypto, dbModule, digestTableInitPromises (+33 more)

### Community 37 - "handleSmartNaturalLanguageQuery"
Cohesion: 0.10
Nodes (69): formatStationDiscrepancyAuditMessage(), formatChequesVencidosMessage(), handleSmartNaturalLanguageQuery(), filterBankOrChequeraAccounts(), analyzeNegativeFeedbackBatch(), { askConversationalAgent }, buildDeterministicExecutiveFallback(), classifyNegativeFeedback() (+61 more)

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
Cohesion: 0.04
Nodes (81): withTransaction(), { authenticateToken, requirePermission }, { authenticateToken, requirePermission }, dbModule, { ensureRecordatoriosPagosTables }, express, { getElSalvadorTodayYMD }, {
    round2,
    parseStrictPositiveAmount,
    parseStrictDBDate,
    computeMovementFingerprint,
    isDateInClosedPeriod,
    recordBankAudit,
    emitBankUpdate
} (+73 more)

### Community 40 - "jsonwebtoken"
Cohesion: 0.05
Nodes (32): aiRouter, assert, axios, { describe, it, beforeEach, afterEach }, jwt, { JWT_SECRET }, assert, dbModule (+24 more)

### Community 41 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, backup:db, dev, lint, migrate:bancos, start, sync:dgehm, test

### Community 42 - "telegramAuditorService.js"
Cohesion: 0.14
Nodes (28): maskToken(), activeUsers, checkDatabasesHealth(), checkFeedbackMetrics(), clearErrors(), errorBuffer, formatDiagnosticsMessage(), getActiveUsersCount() (+20 more)

### Community 43 - "transferenciasInternas.test.js"
Cohesion: 0.08
Nodes (17): assert, express, fs, http, jwt, path, test, assert (+9 more)

### Community 44 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, axios, html2canvas, @iconify/react, jspdf, jspdf-autotable, konva, lucide-react (+7 more)

### Community 45 - "telegramMediaInsightsService.js"
Cohesion: 0.11
Nodes (22): BITMAP_FONT_5X7, buildAndSendExecutiveAudio(), buildExecutiveAudioScript(), CHART_PALETTE, crc32(), encodeRgbaToPng(), {
    escapeHtml,
    moneyFmt,
    numFmt,
    toDisplayDate,
    getDateStr,
    normalizeText
}, fmtUsdSpoken() (+14 more)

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
Nodes (133): askConversationalAgent(), classifyNaturalIntentWithLocalLlm(), isLocalLlmConfigured(), mapLocalLlmIntentToCommandText(), getStationAuditInlineMarkup(), { auditStationCloseoutsAndRemesas }, broadcastCustomAlert(), broadcastDiscrepancyAlerts() (+125 more)

### Community 57 - "Reglas de Git, Commits y Sincronización Remota"
Cohesion: 0.40
Nodes (4): 1. Verificación y Sincronización Previa a cualquier Push, 2. Commits Atómicos, 3. Mensajes de Commit Estrictamente en Español, Reglas de Git, Commits y Sincronización Remota

### Community 58 - "devDependencies"
Cohesion: 0.17
Nodes (12): devDependencies, eslint, eslint-plugin-react, eslint-plugin-react-hooks, eslint-plugin-react-refresh, @iconify-json/flat-color-icons, @iconify-json/fluent-color, @iconify-json/fluent-emoji-flat (+4 more)

### Community 60 - "ref_node_path"
Cohesion: 0.09
Nodes (14): calculatePMT(), assert, {
    computeAccountReconciliationSummary,
    computeAccountsReconciliationSummaryBatch
}, crypto, { describe, it, after }, { initDB, getDb, withTransaction, closeAllPools }, path, assert (+6 more)

### Community 61 - "fix_inverted_legacy_movimientos.js"
Cohesion: 0.12
Nodes (24): buildBackupTableName(), buildDbConfigFromEnv(), buildRollbackSql(), buildSqlFilters(), classifyMovementForSignFix(), DEFAULT_INFLOW_CODES, DEFAULT_OUTFLOW_CODES, main() (+16 more)

### Community 62 - "tareasAttachments.test.js"
Cohesion: 0.09
Nodes (20): normalizeIncomingTaskAttachments(), parseTaskAttachmentDataUrl(), assert, axios, dbModule, { describe, it, before, after, beforeEach }, express, fs (+12 more)

### Community 63 - "bankStatementParserService.js"
Cohesion: 0.17
Nodes (20): ALLOWED_STATEMENT_MIMES, analyzeRegexAstForRedos(), applyClassificationRules(), BANK_PROFILES, createBadRequestError(), crypto, detectHeaderAndColumns(), getCharClassDomain() (+12 more)

### Community 64 - "e2eHarness.helper.js"
Cohesion: 0.12
Nodes (22): BACKEND_ROOT, createE2eHarness(), {
    createSocketIoSpy,
    createTelegramAxiosSpy,
    createGeminiSdkSpy
}, { createUnifiedMockDb }, dbModule, express, fs, http (+14 more)

### Community 65 - "conceptosPredictivos.test.js"
Cohesion: 0.16
Nodes (19): validateAndNormalizeReglaPayload(), validateClassificationRulePattern(), matchClassificationRule(), createConcepto(), deactivateConcepto(), getNextCodigo(), listConceptos(), normalizeConceptText() (+11 more)

### Community 66 - "db.js"
Cohesion: 0.06
Nodes (47): closeAllPools(), closeExternalPools(), configCache, dbConfig, dotenv, externalPools, { generateAgentToken }, getDb() (+39 more)

### Community 67 - "auth.test.js"
Cohesion: 0.07
Nodes (26): invalidateRoleAuthCache(), requireRole(), { authenticateToken, requirePermission, requireRole, isAdminUser, JWT_SECRET, revokeUser, restoreUser, invalidateUserAuthCache, invalidateRoleAuthCache }, bcrypt, dbModule, express, findLoginUser(), getDb() (+18 more)

### Community 68 - "operationalRobustness.test.js"
Cohesion: 0.11
Nodes (14): assert, { closeExternalPools, closeAllPools }, { describe, it, afterEach }, fs, { getDateStr }, jwt, { JWT_SECRET }, path (+6 more)

### Community 69 - "telegramProductivityAndPagos.test.js"
Cohesion: 0.10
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

### Community 70 - "bancosM1B.test.js"
Cohesion: 0.11
Nodes (18): apiCall(), assert, { computeAccountReconciliationSummary }, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware } (+10 more)

### Community 71 - "config.js"
Cohesion: 0.09
Nodes (26): { authenticateToken, requireRole }, dbModule, express, getDb(), invalidateConfigCache(), nodemailer, parseValidPort(), router (+18 more)

### Community 72 - "telegramAgentSentinelCD.test.js"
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

### Community 74 - "consultasAnticiposRoutes.js"
Cohesion: 0.13
Nodes (13): { anticiposViewPerms }, { authenticateToken, requirePermission }, dbModule, express, getAccountingDb(), {
    getAnticiposCatalogs,
    getAnticiposBalancesReport,
    getAnticiposCustomerMovements
}, { getElSalvadorTodayYMD }, requireAccountingPool() (+5 more)

### Community 75 - "useConfirm"
Cohesion: 0.05
Nodes (111): Regla obligatoria para NUEVAS pantallas (no opcional), assert, CHECK_PDF_SERVICE_PATH, { describe, it, beforeEach, afterEach }, FRONTEND_PAGES_DIR, FRONTEND_UTILS_DIR, fs, path (+103 more)

### Community 76 - "securityAndAuditFixes.test.js"
Cohesion: 0.09
Nodes (28): { branchToEmpId, saasBranchMap, OFFICIAL_ESTACIONES }, dbModule, getAccountingDb(), getDb(), getElasticidadPreciosCompetencia(), { getElSalvadorTodayYMD, addDaysYMD }, getRentabilidadPorEstacion(), resolveStationEmpCode() (+20 more)

### Community 77 - "controlPagosCapturas.test.js"
Cohesion: 0.12
Nodes (13): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+5 more)

### Community 78 - "telegramGeminiService.js"
Cohesion: 0.13
Nodes (26): resolveAiClient(), getGeminiApiKey(), dbModule, ensuredTelegramSchemaPools, ensureTelegramConfigSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, getDb(), getGeminiApiKey() (+18 more)

### Community 79 - "sync_dgehm_precios.sh"
Cohesion: 0.40
Nodes (4): PATH, sync_dgehm_precios.sh script, SIPE_ADMIN_URL, SYNC_API_KEY

### Community 80 - "conceptosPredictivosService.js"
Cohesion: 0.15
Nodes (22): ABBREVIATION_EXPANSIONS, buildReadableMotivo(), computeRecencyBonus(), computeSimilarityScore(), computeStatementMatchScore(), ENTITY_KEYWORDS, expandStatementTokens(), extractEntityTags() (+14 more)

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

### Community 84 - "solarEnergyService.js"
Cohesion: 0.06
Nodes (46): calcularRegistroDiarioAnalitico(), clearSolarCache(), getCachedSolar(), { getDb, withRetry }, getDeterministicVariation(), getInstalacionesSolares(), getSolarAhorroDiario(), getSolarAhorroMensual() (+38 more)

### Community 85 - "executiveFlashService.js"
Cohesion: 0.18
Nodes (16): dbModule, enviarFlashPorEmail(), flashAiCache, formatFechaTexto(), { generateWithGeminiFallback }, getAccountingDb(), getDb(), { getElSalvadorTodayYMD, addDaysYMD, formatDateYMD } (+8 more)

### Community 86 - "conversationalAiService.js"
Cohesion: 0.13
Nodes (21): appendToHistory(), cleanExpiredSessions(), clearConversation(), clearLiveContextCache(), consultasModule, conversationHistory, dbModule, getActiveConversationsCount() (+13 more)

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
Nodes (30): { auditStationCloseoutsAndRemesas }, BANK_IN_APP_PERMS, BANK_SENTINEL_CATEGORY_LABELS, buildWindowDayMap(), cron, dbModule, dispatchBankInAppNotifications(), ensuredSentinelPools (+22 more)

### Community 89 - "read_and_send_dgehm.js"
Cohesion: 0.27
Nodes (14): cleanNum(), formatIsoToDgehmDate(), httpRequest(), https, loadMysql2(), main(), matchStations(), normExact() (+6 more)

### Community 90 - "ref_path"
Cohesion: 0.10
Nodes (11): dbConfig, dotenv, mysql, path, mysql, path, mysql, path (+3 more)

### Community 91 - "useToast"
Cohesion: 0.08
Nodes (53): EMPTY_FORM, TIPO_BADGE_META, SafeMarkdownView(), SipeBrandLogo(), AGENT_PLATFORMS, AI_EXECUTION_MODES, TicketAiBundleModal(), ToastContext (+45 more)

### Community 92 - "bancosIntegrityService.js"
Cohesion: 0.05
Nodes (74): createUnifiedMockDb(), {
    parseStrictDBDate,
    computeMovementFingerprint
}, isAdminUser(), requireSchemaContextPerm(), { authenticateToken, requirePermission }, dbModule, express, { getElSalvadorTodayYMD } (+66 more)

### Community 93 - "consultas.js"
Cohesion: 0.08
Nodes (47): { authenticateToken, requirePermission }, { buildLatestPortalCostsMap, resolveFuelCostBreakdown }, dbModule, express, getAccountingDb(), getConsolidadoVentasData(), getCortesTiendaData(), getDb() (+39 more)

### Community 94 - "Modal"
Cohesion: 0.08
Nodes (50): Responsive / Mobile, 4. Modales de Creación y Edición de Registros, Reglas para Formularios:, buildSourceBadge(), ConceptoAutocomplete(), HighlightedText(), normalizeSignoParam(), parsePositiveInt() (+42 more)

### Community 95 - "sync-dgehm-direct.js"
Cohesion: 0.15
Nodes (21): axios, cleanNum(), dotenv, ensureLogDir(), fetchAllFuelPricesWithFallback(), {
    fetchLatestHistoryByStation,
    mergeSnapshotPreservingPrevious
}, fetchMirrorGasolinaSv(), fetchPrimaryDgehm() (+13 more)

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
Cohesion: 0.16
Nodes (18): generateGeminiContentWithFallback(), ALLOWED_LOCAL_INTENTS, ALLOWED_STATION_IDS, checkLocalLlmHealth(), convertGeminiContentsToOllamaMessages(), generateWithLocalLlm(), { getElSalvadorNowParts }, getLocalLlmConfig() (+10 more)

### Community 100 - "energyLatamService.js"
Cohesion: 0.14
Nodes (22): dbModule, runInitialServiceSeeds(), { seedInitialPortalOrders }, { seedSolarEnergyData }, checkPortalStatus(), cleanupStaleBrowserLocks(), fs, { getDb, withRetry } (+14 more)

### Community 101 - "telegramBankActionsService.js"
Cohesion: 0.26
Nodes (14): canUserApproveBankReapertura(), cLabel(), dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, formatPendingReaperturasMessage(), getChequesVencidosData(), getDb(), getPendingReaperturasData() (+6 more)

### Community 102 - "FinanzasPrestamos.jsx"
Cohesion: 0.23
Nodes (24): FinanzasCalculadora(), FinanzasInversiones(), FinanzasPrestamos(), calculateBCRatio(), calculateDiscountedPayback(), calculateIRR(), calculateNPV(), calculatePayback() (+16 more)

### Community 103 - "bancosBloquesABC.test.js"
Cohesion: 0.13
Nodes (12): assert, {
    computeAccountsReconciliationSummaryBatch
}, dbModule, { describe, it, before, after, beforeEach }, express, fs, { getAuditoriaDineroEnTransito }, http (+4 more)

### Community 104 - "tutorials/index.js"
Cohesion: 0.27
Nodes (6): BANCOS_TUTORIALS, FLUJOS_MAESTROS_TUTORIALS, ALL_TUTORIALS, DIFFICULTY_STYLES, TUTORIAL_CATEGORIES, OPERACIONES_TUTORIALS

### Community 105 - "errorDiagnostics.js"
Cohesion: 0.14
Nodes (9): ErrorBoundary, clearErrorLogs(), copyDiagnosticToClipboard(), errorLogBuffer, generateDiagnosticReport(), getRecentErrorLogs(), recordApiError(), recordDiagnosticLog() (+1 more)

### Community 106 - "admTicketsValidation.test.js"
Cohesion: 0.16
Nodes (16): assert, dbModule, { describe, it, afterEach }, {
    extractInvoiceFuelCosts,
    buildLatestPortalCostsMap,
    resolveFuelCostBreakdown
}, { getHomeResumenInteligente }, path, { pathToFileURL }, extractHour24() (+8 more)

### Community 107 - "bancosP0Remediation.test.js"
Cohesion: 0.13
Nodes (11): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+3 more)

### Community 108 - "src/utils/pedidoDurationUtils.js"
Cohesion: 0.38
Nodes (9): extractHour24(), formatDurationDays(), isReadingDayCompleted(), normalizeYMD(), projectDurationEndDate(), roundDurationDays(), shiftYMD(), toDurationTenths() (+1 more)

### Community 109 - "birthdayNotifier.js"
Cohesion: 0.20
Nodes (13): buildBirthdayEmailHtml(), cron, dbModule, formatSpanishDate(), getAccountingDb(), getDb(), getTodaysBirthdays(), nodemailer (+5 more)

### Community 110 - "DashboardLayout.jsx"
Cohesion: 0.10
Nodes (26): ColorIcon(), createColorIcon(), ICON_ALIASES, SidebarCollapsedFlyout(), bundledCollections, allNavCategories, bancosMenu, bancosReportes (+18 more)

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

### Community 112 - "ConfirmDialog.jsx"
Cohesion: 0.07
Nodes (45): Frontend Conventions, App(), DashboardLayout, Login, PermissionRoute(), ProtectedRoute(), ConfirmContext, ConfirmProvider() (+37 more)

### Community 113 - "fuelMarginCosts.js"
Cohesion: 0.42
Nodes (8): buildBreakdownFromBase(), buildBreakdownFromTotal(), buildLatestPortalCostsMap(), classifyFuelProduct(), extractInvoiceFuelCosts(), parseNumericString(), resolveFuelCostBreakdown(), round5()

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
Cohesion: 0.05
Nodes (104): addMinutesToSvSql(), computeNextScheduleSql(), dbDatetimeToSvSql(), formatDisplayDateTimeSv(), formatUserPersonalMibotInbox(), getElSalvadorNowSql(), getRealtimeIo(), handleMibotCallbackQuery() (+96 more)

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

### Community 123 - "middleware/auth.js"
Cohesion: 0.02
Nodes (113): getDbIfReady(), authenticateToken(), deletedUsers, fetchLiveUserAuthState(), isUserRevoked(), jwt, requirePermission(), resolveLiveUserAuthState() (+105 more)

### Community 124 - "operationalAuditService.js"
Cohesion: 0.16
Nodes (18): { branchToEmpId, formatYMD, normalizeSaasBranchId }, { buildMonthLikePatterns, parseBankDateDmyToIso }, dbModule, getAccountingDb(), getAuditoriaDineroEnTransito(), getDb(), { getElSalvadorTodayYMD, addDaysYMD }, getExternalDb() (+10 more)

### Community 125 - "consultasCompetenciaRoutes.js"
Cohesion: 0.16
Nodes (13): { authenticateToken, requirePermission }, crypto, dbModule, express, getDb(), { getElSalvadorTodayYMD }, {
    getLatestCompetenciaRows,
    fetchLatestHistoryByStation,
    mergeSnapshotPreservingPrevious
}, {
    preciosEstacionViewPerms,
    preciosCompetenciaViewPerms
} (+5 more)

### Community 126 - "consultasCxcRoutes.js"
Cohesion: 0.15
Nodes (12): { authenticateToken, requirePermission }, { cxcViewPerms }, dbModule, express, getAccountingDb(), { getElSalvadorTodayYMD }, requireAccountingPool(), router (+4 more)

### Community 127 - "onedrive.js"
Cohesion: 0.22
Nodes (12): { authenticateToken, requirePermission }, express, findLatestFile(), navigateIntoFolder(), parseDateFromFileName(), parseRelativeDate(), router, scrapeItems() (+4 more)

### Community 128 - "competenciaLatestPrices.test.js"
Cohesion: 0.27
Nodes (12): getLatestCompetenciaRows(), hasValidCompetenciaPrice(), mergeLatestCompetenciaRows(), mergeSnapshotPreservingPrevious(), normStationKey(), PRICE_FIELDS, toNum(), assert (+4 more)

### Community 129 - "inteligencia.js"
Cohesion: 0.13
Nodes (23): {
    auditStationCloseoutsAndRemesas,
    runStationDiscrepancyAlertCheck
}, { authenticateToken, requirePermission }, express, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getFlashEjecutivo, enviarFlashPorEmail }, { getFlujoCajaProyectado }, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia } (+15 more)

### Community 130 - "logger.js"
Cohesion: 0.21
Nodes (10): { logger }, ORDERED_MIGRATIONS, createLogger(), createRequestLogger(), crypto, isSensitiveKey(), LOG_LEVELS, logger (+2 more)

### Community 131 - "detectGroupedMatches"
Cohesion: 0.31
Nodes (11): detectGroupedMatches(), detectInternalTransferForStatementRow(), extractAccountDigits(), findBoundedSubsetSumCents(), formatYMDParts(), getNormalizedPendingDateYMD(), getNormalizedPendingDir(), getYmdDaysDiff() (+3 more)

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

### Community 134 - "conceptoRanking.js"
Cohesion: 0.49
Nodes (8): buildCharMap(), extractPrimaryText(), extractSecondaryText(), filterAndRankLocalConcepts(), findHighlightRanges(), getFrequencyBoost(), normalizeConceptText(), scoreConceptMatch()

### Community 135 - "ControlNAS.jsx"
Cohesion: 0.27
Nodes (10): ControlNAS(), EMPTY_FORM, formatBytes(), formatDateTime(), formatDuration(), FREQUENCY_OPTIONS, getStatusBadgeMeta(), isPrivateIpClient() (+2 more)

### Community 136 - "dgehmService.js"
Cohesion: 0.25
Nodes (8): fetchLatestHistoryByStation(), cleanNum(), fetchDgehmPrices(), {
    fetchLatestHistoryByStation,
    mergeSnapshotPreservingPrevious
}, fs, normalizeName(), path, syncDgehmWithDatabase()

### Community 137 - "operationalIntelligenceV2.test.js"
Cohesion: 0.17
Nodes (9): aiRouter, assert, dbModule, { describe, it, afterEach }, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia }, { getTanquesAutonomia, getAuditoriaMermas } (+1 more)

### Community 138 - "parseAndMatchBankStatement"
Cohesion: 0.31
Nodes (10): detectDateOrderMDY(), extractBankStatementWithGemini(), inferDirectionFromDescription(), looksLikeMoneyToken(), parseAndMatchBankStatement(), parseBankAmount(), parseDelimitedRows(), parseGeminiStatementJson() (+2 more)

### Community 139 - "architectureAndContracts.test.js"
Cohesion: 0.25
Nodes (7): assert, BACKEND_ROOT, collectJsFiles(), { describe, it }, dfs(), fs, path

### Community 140 - "middleware/bitacora.js"
Cohesion: 0.31
Nodes (6): autoLogMiddleware(), { getDb }, logAction(), sanitizeData(), assert, { describe, it }

### Community 141 - "consultasVentasResumenService.js"
Cohesion: 0.44
Nodes (9): getCleanStationName(), dbModule, getAccountingDb(), {
    getCleanStationName,
    getCleanTiendaName,
    branchToEmpId,
    normalizeSaasBranchId,
    OFFICIAL_ESTACIONES
}, getComparativoAnualData(), getResumenMensualData(), getResumenRangoVentasData(), normalizeStationName() (+1 more)

### Community 142 - "telegramVoice.test.js"
Cohesion: 0.25
Nodes (3): assert, { describe, it }, {
    sanitizeAudioMimeType,
    sanitizeGeminiApiKey,
    getGeminiApiKey,
    transcribeTelegramVoice
}

### Community 143 - "mibotNotifier.test.js"
Cohesion: 0.22
Nodes (5): buildMibotInlineKeyboard(), assert, {
    normalizeScheduleDatetime,
    addMinutesToSvSql,
    computeNextScheduleSql,
    formatDisplayDateTimeSv,
    formatMibotPersonalMessage,
    buildMibotInlineKeyboard,
    createMibotProgramacion,
    dispatchMibotProgramacion,
    handleMibotCallbackQuery,
    processDueMibotSchedules,
    getActiveMibotCountsByVencimientos
}, query(), test

### Community 144 - "001_catalogo_conceptos.js"
Cohesion: 0.28
Nodes (6): BASE_CONCEPTOS, buildSeedConceptos(), { CONCEPTOS_SUGERIDOS }, normalizeConceptDescription(), SEED_CONCEPTOS, CONCEPTOS_SUGERIDOS

### Community 147 - "ticketDiagnostics.js"
Cohesion: 0.53
Nodes (5): initTicketDiagnosticsCollector(), pushBounded(), recordNetworkErrorForTicket(), safeStringify(), state

### Community 148 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, build, bump, dev, lint, preview, test

### Community 149 - "agregar_nuevo_modulo.md"
Cohesion: 0.50
Nodes (3): 1. Definir el Módulo en `navigation.js`, 2. ¡CRÍTICO! Registrar en `allNavCategories`, 3. Registrar las Rutas en `App.jsx`

### Community 150 - "useWorkspaceTabShortcuts.js"
Cohesion: 0.83
Nodes (3): hasBlockingDialogOpen(), isTypingTarget(), useWorkspaceTabShortcuts()

### Community 151 - "getDb"
Cohesion: 0.67
Nodes (3): getDb(), getGraphifyStatsSafe(), handleAgentsControlCenter()

### Community 152 - "matchesCompetenciaSearch"
Cohesion: 0.83
Nodes (3): levenshteinBounded(), matchesCompetenciaSearch(), normalizeSearchText()

## Knowledge Gaps
- **22 isolated node(s):** `axios`, `axios-cookiejar-support`, `tough-cookie`, `eslint`, `nodemon` (+17 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1930 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `express` connect `middleware/auth.js` to `telegramImprovementsAB.test.js`, `inteligencia.js`, `server.js`, `operaciones.js`, `githubChanges.js`, `backend/package.json`, `bancosM1C.test.js`, `bancos.js`, `conceptos.js`, `telegram.js`, `conciliacion.js`, `jsonwebtoken`, `transferenciasInternas.test.js`, `ai.js`, `ref_node_path`, `tareasAttachments.test.js`, `e2eHarness.helper.js`, `auth.test.js`, `bancosM1B.test.js`, `config.js`, `consultasAnticiposRoutes.js`, `controlPagosCapturas.test.js`, `tasks.js`, `bancosIntegrityService.js`, `consultas.js`, `bancosBloquesABC.test.js`, `bancosP0Remediation.test.js`, `systemHardeningAudit.test.js`, `finanzas.js`, `consultasCompetenciaRoutes.js`, `consultasCxcRoutes.js`, `onedrive.js`?**
  _High betweenness centrality (0.033) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `useToast()` (e.g. with `Frontend Conventions` and `Regla obligatoria para NUEVAS pantallas (no opcional)`) actually correct?**
  _`useToast()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `axios`, `axios-cookiejar-support`, `tough-cookie` to the rest of the system?**
  _22 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `telegramImprovementsAB.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0967741935483871 - nodes in this community are weakly interconnected._
- **Why does `react` connect `useToast` to `ConsultaPedidos.jsx`, `lazyPages.js`, `frontend/package.json`, `WorkspaceTabViewport.jsx`, `FinanzasPrestamos.jsx`, `ControlNAS.jsx`, `errorDiagnostics.js`, `ImpresionCheques.jsx`, `useConfirm`, `SupportTickets.jsx`, `DashboardLayout.jsx`, `ConfirmDialog.jsx`, `themeUtils.js`, `useWorkspaceTabShortcuts.js`, `WorkspaceTabsBar.jsx`, `ReportPreviewModal`, `Modal`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `handleSmartNaturalLanguageQuery()` (e.g. with `telegramBotService.js` and `noReplyKeyboardFn()`) actually correct?**
  _`handleSmartNaturalLanguageQuery()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `lazyPages.js` be split into smaller, more focused modules?**
  _Cohesion score 0.06144393241167435 - nodes in this community are weakly interconnected._