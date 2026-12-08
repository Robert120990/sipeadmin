# Graph Report - SIPEOFI  (2026-12-08)

## Corpus Check
- 336 files · ~1,084,444 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: (none) 3, .example 2, .bat 2)

## Summary
- 3519 nodes · 10078 edges · 120 communities (114 shown, 6 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 735 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `8d76fadb`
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
- Cheques.jsx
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
- bancosBloquesABC.test.js
- config.js
- useToast
- ticketTelegramAgyService.js
- date.js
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
- telegramBotService.js
- dependencies
- sysSaasService.js
- PLAN ESTRATÉGICO DE INTEGRACIÓN: INTELIGENCIA ARTIFICIAL, CONTABILIDAD AUTOMÁTICA Y CONTROL FINANCIERO
- vercel.json
- deploy.sh
- 1. Formato Compacto y Ergonómico (Estándar Impresión de Cheques)
- sw.js
- ai.js
- Estándares del Backend - SIPE Admin
- telegram.js
- Reglas de Git, Commits y Sincronización Remota
- devDependencies
- db.js
- fix_inverted_legacy_movimientos.js
- uploadSigner.js
- bancosM1C.test.js
- e2eHarness.helper.js
- sendSafeError
- migrate-bancos.js
- middleware/auth.js
- operationalRobustness.test.js
- rrhh.test.js
- bancosM1B.test.js
- salesHourlyService.js
- tareasAttachments.test.js
- sync_portal_pedidos.sh
- mibotNotifierService.js
- useConfirm
- securityAndAuditFixes.test.js
- telegramDataService.js
- telegramGeminiService.js
- sync_dgehm_precios.sh
- admTicketsValidation.test.js
- consultaPedidos.js
- themeUtils.js
- andelsaTelegramBot.test.js
- bancosP0Remediation.test.js
- operationalAuditService.js
- conversationalAiService.js
- tasks.js
- telegramSentinelService.js
- solarEnergyService.js
- ref_path
- architectureAndContracts.test.js
- bancosIntegrityService.js
- consultas.js
- ControlRecordatorios.jsx
- onedrive.js
- birthdayNotifier.js
- DashboardLayout
- telegramVisionAndPdf.test.js
- localLlmFallback.test.js
- energyLatamService.js
- cheques.js
- WorkspaceTabViewport.jsx
- authorization.test.js
- tutorials/index.js
- errorDiagnostics.js
- dgehmService.js
- deploy.js
- rrhh.js
- paymentNotifier.js
- DashboardLayout.jsx
- Modal
- agregar_nuevo_modulo.md
- App.jsx
- AGENTS.md
- consultasCompetenciaRoutes.js
- 20260814_create_check_format_tables.js
- handleAiQuery
- WorkspaceTabsBar.jsx
- getDb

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

## Communities (120 total, 6 thin omitted)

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
Cohesion: 0.08
Nodes (24): axios, eslint, name, private, scripts, build, bump, dev (+16 more)

### Community 4 - "server.js"
Cohesion: 0.03
Nodes (64): aiLimiter, aiRoutes, allowedOrigins, apiLimiter, app, { authenticateToken, requireRole, isAdminUser, JWT_SECRET, isUserRevoked, resolveLiveUserAuthState }, authRoutes, { autoLogMiddleware } (+56 more)

### Community 5 - "operaciones.js"
Cohesion: 0.05
Nodes (47): addDaysYMD(), authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, buildCompactPresetValue(), buildEstacionFilterClause(), calculateHasMore(), compactBankCode(), crypto (+39 more)

### Community 6 - "telegramMediaInsightsService.js"
Cohesion: 0.06
Nodes (49): BITMAP_FONT_5X7, buildAndSendExecutiveAudio(), buildExecutiveAudioScript(), CHART_PALETTE, crc32(), encodeRgbaToPng(), ensureWavBuffer(), {
    escapeHtml,
    moneyFmt,
    numFmt,
    toDisplayDate,
    getDateStr,
    normalizeText
} (+41 more)

### Community 7 - "inteligencia.js"
Cohesion: 0.10
Nodes (35): {
    auditStationCloseoutsAndRemesas,
    runStationDiscrepancyAlertCheck
}, { authenticateToken, requirePermission }, express, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getFlashEjecutivo, enviarFlashPorEmail }, { getFlujoCajaProyectado }, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia } (+27 more)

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
Cohesion: 0.08
Nodes (14): assert, { describe, it }, assert, { describe, it }, salesHourlyService, solarEnergyService, assert, { describe, it } (+6 more)

### Community 10 - "Cheques.jsx"
Cohesion: 0.08
Nodes (39): applySnap(), DesignCanvas(), PropertyPanel(), DesignerView(), ZOOM_LEVELS, FormatManager(), ICON_MAP, Toolbox() (+31 more)

### Community 11 - "ticketService.js"
Cohesion: 0.07
Nodes (64): acknowledgeResolution(), addTicketMessage(), AGY_MODEL_ALIASES, approveAndGeneratePlan(), autoTriageTicketsForAi(), AVAILABLE_AGY_MODELS, buildAgyPlanApprovalKeyboard(), buildAiPromptPackage() (+56 more)

### Community 12 - "react"
Cohesion: 0.08
Nodes (38): ESTRATEGIA_TABS, EstrategiaNav(), PRIORITIES, QuickTicketModal(), TYPES, COLORS, drawShape(), ScreenshotAnnotatorModal() (+30 more)

### Community 13 - "tier5_adversarial.e2e.js"
Cohesion: 0.04
Nodes (49): makeLargeString(), makeSizedValidPdfDataUrl(), makeSizedValidWebpDataUrl(), VALID_JPEG_BUFFER, VALID_PDF_BUFFER, VALID_PNG_BUFFER, VALID_WEBP_BUFFER, withMockBrowserDomForCompressor() (+41 more)

### Community 14 - "webhook-server.js"
Cohesion: 0.17
Nodes (9): crypto, { exec }, fs, http, path, PORT, PROJECT_DIR, runDeploy() (+1 more)

### Community 15 - "dependencies"
Cohesion: 0.10
Nodes (20): dependencies, axios, axios-cookiejar-support, bcryptjs, cors, dotenv, express, express-rate-limit (+12 more)

### Community 16 - "githubChanges.js"
Cohesion: 0.14
Nodes (17): { authenticateToken, requirePermission }, commitCache, computeCommitKpis(), { execFile }, express, fetchCommitDetail(), fetchGithubCommits(), fetchLocalGitCommits() (+9 more)

### Community 17 - "nasBackupService.js"
Cohesion: 0.05
Nodes (90): activeBackupJobs, ALLOWED_MODES, ALLOWED_TYPES, authenticateNasAgentToken(), axios, buildHttpsAgent(), buildSynologyPullScript(), createNasServer() (+82 more)

### Community 18 - "rhPlanillaService.js"
Cohesion: 0.15
Nodes (29): getAccountingDb(), withRetry(), calcularEstadoPagoDte(), { getAccountingDb, withRetry }, getDetalleDtesCliente(), drawReciboSection(), exportBancario(), formatCurrency() (+21 more)

### Community 19 - "backend/package.json"
Cohesion: 0.08
Nodes (27): author, description, devDependencies, eslint, nodemon, axios, eslint, keywords (+19 more)

### Community 20 - "recordatoriosPagosService.js"
Cohesion: 0.10
Nodes (39): normalizeIncomingReceipts(), BANK_RECONCILIABLE_METHODS, buildLegacyFormaPagoSummary(), computePaymentBalance(), crypto, DEFAULT_CASH_SOURCES, deleteReceiptFile(), enrichRecordatoriosList() (+31 more)

### Community 21 - "5. Resumen de Módulos y Tablas Principales"
Cohesion: 0.06
Nodes (30): 1. Información General de Conexión, 2. Arquitectura Multi-Tenant (Regla Crítica), 3.1. `account_types` (Tipos de Cuenta - Global), 3.2. `entry_types` (Tipos de Partida Contable - Global), 3.3. `chart_of_accounts` (Catálogo de Cuentas Contables), 3.4. `accounting_entries` (Cabecera de Partidas Contables), 3.5. `accounting_entry_lines` (Líneas de Partida Contable), 3.6. `accounting_entry_correlativos` (Control de Correlativos) (+22 more)

### Community 22 - "bankStatementParserService.js"
Cohesion: 0.09
Nodes (48): ALLOWED_STATEMENT_MIMES, analyzeRegexAstForRedos(), applyClassificationRules(), BANK_PROFILES, CONCEPTOS_SUGERIDOS, crypto, detectDateOrderMDY(), detectGroupedMatches() (+40 more)

### Community 23 - "bancos.js"
Cohesion: 0.07
Nodes (43): withTransaction(), { authenticateToken, requirePermission }, bancosViewPerms, chequerasManagePerms, chequerasViewPerms, cleanupPendingIdempotency(), crypto, cuentasManagePerms (+35 more)

### Community 24 - "backup-db.js"
Cohesion: 0.19
Nodes (13): BACKUP_DIR, dotenv, executeBackup(), fallbackNodeDump(), fs, getTimestamp(), mysql, path (+5 more)

### Community 25 - "ref_fs"
Cohesion: 0.12
Nodes (11): fs, path, puppeteer, __dirname, parts, pkg, pkgPath, __dirname (+3 more)

### Community 26 - "generate-icons.cjs"
Cohesion: 0.16
Nodes (11): BG, chunk(), crc32(), CRC_TABLE, fs, OUT_DIR, path, S_ROWS (+3 more)

### Community 27 - "bancosBloquesABC.test.js"
Cohesion: 0.06
Nodes (28): assert, {
    computeAccountsReconciliationSummaryBatch
}, dbModule, { describe, it, before, after, beforeEach }, express, fs, { getAuditoriaDineroEnTransito }, http (+20 more)

### Community 28 - "config.js"
Cohesion: 0.16
Nodes (12): { authenticateToken, requireRole }, dbModule, express, getDb(), invalidateConfigCache(), nodemailer, parseValidPort(), router (+4 more)

### Community 29 - "useToast"
Cohesion: 0.08
Nodes (68): ReportPreviewModal(), useToast(), AsistenteIA(), buildStructuredFallbackByIntent(), detectClientIntent(), normalizeAiQueryResponse(), QUICK_CHIPS, renderSafeRichText() (+60 more)

### Community 30 - "ticketTelegramAgyService.js"
Cohesion: 0.17
Nodes (29): buildAgyReviewBranchName(), buildBranchReviewKeyboard(), buildCurrentKeyboardForTicket(), buildModelPickerKeyboard(), buildPlanApprovalKeyboard(), buildRetryExecutionKeyboard(), buildTicketActionKeyboard(), discardAgyReviewBranchOnServer() (+21 more)

### Community 31 - "date.js"
Cohesion: 0.32
Nodes (14): CalendarGrid(), DAYS, getStatusColor(), MONTHS, Dashboard(), addMonthsPreservingDay(), dateFromParts(), dateOnlyToDate() (+6 more)

### Community 32 - "businessGrowthAgyService.js"
Cohesion: 0.13
Nodes (34): applyFlexibleTextEdit(), autoBuildKnowledgeFromEcosystem(), buildEnterpriseGrowthSnapshot(), calculatePMT(), detectLocalAgyBinary(), emitCrecimientoAgySocket(), ensureCrecimientoSchema(), { execFileSync, spawn } (+26 more)

### Community 33 - "autoSyncScheduler.js"
Cohesion: 0.16
Nodes (12): AUTO_SYNC_FORMATTED_HOURS, AUTO_SYNC_HOURS, cron, energyLatamService, executeAutoSyncCycle(), initAutoSyncScheduler(), lastSyncMetadata, syncDGEHM (+4 more)

### Community 34 - "sync-dgehm-direct.js"
Cohesion: 0.10
Nodes (34): axios, cleanNum(), dotenv, ensureLogDir(), fetchAllFuelPricesWithFallback(), fetchMirrorGasolinaSv(), fetchPrimaryDgehm(), formatIsoToDgehmDate() (+26 more)

### Community 35 - "scripts"
Cohesion: 0.20
Nodes (9): name, private, scripts, build, build:all, deploy, lint, test (+1 more)

### Community 36 - "telegramProductivityService.js"
Cohesion: 0.06
Nodes (82): getElSalvadorNowSql(), getRealtimeIo(), buildActorUserFromTelegram(), buildCandidateSearchTokens(), buildEventConfirmationMarkup(), buildEventConfirmationMessage(), buildEventTimePickerMarkup(), buildEventWizardMarkup() (+74 more)

### Community 37 - "escapeHtml"
Cohesion: 0.10
Nodes (71): buildWeeklyExecutiveDossierPayload(), buildAlertEntriesFromAudit(), formatStationDiscrepancyAuditMessage(), formatFeedbackListMessage(), handleCallbackQuery(), getConsolidadoVentas(), analyzeNegativeFeedbackBatch(), { askConversationalAgent } (+63 more)

### Community 38 - "stationDiscrepancyAuditService.js"
Cohesion: 0.17
Nodes (18): auditStationCloseoutsAndRemesas(), cron, dbModule, ensuredAuditPools, ensureDiscrepancyAlertSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr,
    shiftDate
}, extractDeclaredTotalFromComment(), fetchStationAuditRecipients() (+10 more)

### Community 39 - "conciliacion.js"
Cohesion: 0.08
Nodes (29): { authenticateToken, requirePermission }, cleanupPendingIdempotency(), conciliacionManagePerms, conciliacionReglasManagePerms, conciliacionReglasViewPerms, conciliacionViewPerms, { ensureRecordatoriosPagosTables }, express (+21 more)

### Community 40 - "m5Carryovers.test.js"
Cohesion: 0.05
Nodes (30): aiRouter, assert, axios, { describe, it, beforeEach, afterEach }, jwt, { JWT_SECRET }, assert, crecimientoRouter (+22 more)

### Community 41 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, backup:db, dev, lint, migrate:bancos, start, sync:dgehm, test

### Community 42 - "telegramAuditorService.js"
Cohesion: 0.14
Nodes (28): maskToken(), activeUsers, checkFeedbackMetrics(), clearErrors(), errorBuffer, formatDiagnosticsMessage(), getActiveUsersCount(), { getDb, getExternalDb } (+20 more)

### Community 43 - "telegramBotService.js"
Cohesion: 0.05
Nodes (87): handleWebhooksTrigger(), getStationAuditInlineMarkup(), attemptSelfHealingCorrection(), {
    auditStationCloseoutsAndRemesas,
    formatStationDiscrepancyAuditMessage,
    getStationAuditInlineMarkup
}, axios, broadcastCustomAlert(), broadcastDiscrepancyAlerts(), {
    buildAndSendExecutiveAudio,
    buildAndSendTopicChart
} (+79 more)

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
Nodes (3): HOME, deploy.sh script, PATH

### Community 49 - "1. Formato Compacto y Ergonómico (Estándar Impresión de Cheques)"
Cohesion: 0.20
Nodes (9): 1. Formato Compacto y Ergonómico (Estándar Impresión de Cheques), 2. Vista Previa de Reportes e Impresiones (`ReportPreviewModal`), 3. Exportación a Excel y PDF Rápido, A. Jerarquía y Espaciados, B. Controles de Formulario e Inputs, C. Selectores de Cuentas Bancarias, D. Tablas de Datos Compactas y Densas, Ejemplo de Integración (+1 more)

### Community 54 - "ai.js"
Cohesion: 0.06
Nodes (25): authenticateAiRequest(), { authenticateToken, requirePermission, isAdminUser }, cachedGraphifyStats, conversationalAiService, crypto, dbModule, DEFAULT_AI_SUGGESTIONS, express (+17 more)

### Community 55 - "Estándares del Backend - SIPE Admin"
Cohesion: 0.29
Nodes (6): 1. Estructura de Archivos, 2. Creación de Nuevos Módulos, 3. Manejo de Errores, 4. WebSockets, 5. Base de Datos Externa, Estándares del Backend - SIPE Admin

### Community 56 - "telegram.js"
Cohesion: 0.06
Nodes (47): {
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
} (+39 more)

### Community 57 - "Reglas de Git, Commits y Sincronización Remota"
Cohesion: 0.40
Nodes (4): 1. Verificación y Sincronización Previa a cualquier Push, 2. Commits Atómicos, 3. Mensajes de Commit Estrictamente en Español, Reglas de Git, Commits y Sincronización Remota

### Community 58 - "devDependencies"
Cohesion: 0.17
Nodes (12): devDependencies, eslint, eslint-plugin-react, eslint-plugin-react-hooks, eslint-plugin-react-refresh, @iconify-json/flat-color-icons, @iconify-json/fluent-color, @iconify-json/fluent-emoji-flat (+4 more)

### Community 60 - "db.js"
Cohesion: 0.08
Nodes (30): closeAllPools(), closeExternalPools(), configCache, dbConfig, dotenv, externalPools, fetchCachedExternalConfig(), { generateAgentToken } (+22 more)

### Community 61 - "fix_inverted_legacy_movimientos.js"
Cohesion: 0.10
Nodes (29): createUnifiedMockDb(), {
    parseStrictDBDate,
    computeMovementFingerprint
}, buildBackupTableName(), buildDbConfigFromEnv(), buildRollbackSql(), buildSqlFilters(), classifyMovementForSignFix(), DEFAULT_INFLOW_CODES (+21 more)

### Community 62 - "uploadSigner.js"
Cohesion: 0.09
Nodes (24): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+16 more)

### Community 63 - "bancosM1C.test.js"
Cohesion: 0.08
Nodes (25): notifyReaperturaEvent(), createBadRequestError(), normalizeStatementFileInput(), normalizeStatementFiles(), normalizeStatementMime(), validateStatementMagicBytes(), assert, CREATED_TEST_FILES (+17 more)

### Community 64 - "e2eHarness.helper.js"
Cohesion: 0.13
Nodes (21): BACKEND_ROOT, createE2eHarness(), {
    createSocketIoSpy,
    createTelegramAxiosSpy,
    createGeminiSdkSpy
}, { createUnifiedMockDb }, dbModule, express, fs, http (+13 more)

### Community 65 - "sendSafeError"
Cohesion: 0.04
Nodes (48): handleSchemaContext(), { authenticateToken, requirePermission }, bitacoraPerms, express, { getDb }, router, { sendSafeError }, { authenticateToken, requirePermission } (+40 more)

### Community 66 - "migrate-bancos.js"
Cohesion: 0.17
Nodes (19): { computeMovementFingerprint, round2 }, ensureMainSchema(), { getElSalvadorTodayYMD }, { initDB, getDb, getExternalDb, withTransaction, closeAllPools }, insertInBatches(), isValidCalendarDate(), migrateBanks(), normalizeRrsVoucherFlags() (+11 more)

### Community 67 - "middleware/auth.js"
Cohesion: 0.05
Nodes (54): getDbIfReady(), authenticateToken(), deletedUsers, fetchLiveUserAuthState(), invalidateRoleAuthCache(), isAdminUser(), isUserRevoked(), jwt (+46 more)

### Community 68 - "operationalRobustness.test.js"
Cohesion: 0.07
Nodes (23): pendingAlertJustifications, pendingFeedbackUsers, userConversationContext, assert, { closeExternalPools, closeAllPools }, { describe, it, afterEach }, fs, { getDateStr } (+15 more)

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
Cohesion: 0.06
Nodes (65): addMinutesToSvSql(), buildMibotInlineKeyboard(), canActorModifyProgramacion(), cancelMibotProgramacion(), checkLinkedPaymentStatus(), computeNextScheduleSql(), createMibotProgramacion(), cron (+57 more)

### Community 75 - "useConfirm"
Cohesion: 0.07
Nodes (45): 4. Modales de Creación y Edición de Registros, Reglas para Formularios:, ConfirmContext, useConfirm(), formatDateDMY(), formatMibotDateTime(), formatMoney(), getDeliveryBadgeStyle() (+37 more)

### Community 76 - "securityAndAuditFixes.test.js"
Cohesion: 0.11
Nodes (16): TAX_DEFAULTS, assert, { calcularEstadoPagoDte }, { computePaymentBalance }, dbModule, { describe, it }, fs, { GEMINI_FALLBACK_MODELS, isGeminiApiKeyInvalidError } (+8 more)

### Community 77 - "telegramDataService.js"
Cohesion: 0.07
Nodes (56): buildLiveProjectContext(), {
    BANK_NAME_MAP,
    escapeHtml,
    getDateStr,
    normalizeText,
    SPANISH_MONTH_NAMES,
    KNOWN_STATIONS,
    findStationById,
    findFuelByKey
}, buildLocalAccountBalances(), calcPriceDiff(), clearQueryCache(), COMPETENCIA_STATION_NAMES, { computeAccountsReconciliationSummaryBatch, round2 }, dbModule (+48 more)

### Community 78 - "telegramGeminiService.js"
Cohesion: 0.16
Nodes (26): resolveAiClient(), analyzePaymentReceiptWithAI(), analyzeTelegramImageReceipt(), askGeminiAssistant(), dbModule, ensuredTelegramSchemaPools, ensureTelegramConfigSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
} (+18 more)

### Community 79 - "sync_dgehm_precios.sh"
Cohesion: 0.40
Nodes (4): PATH, sync_dgehm_precios.sh script, SIPE_ADMIN_URL, SYNC_API_KEY

### Community 80 - "admTicketsValidation.test.js"
Cohesion: 0.18
Nodes (15): assert, dbModule, { describe, it, afterEach }, {
    extractInvoiceFuelCosts,
    buildLatestPortalCostsMap,
    resolveFuelCostBreakdown
}, { getHomeResumenInteligente }, path, { pathToFileURL }, buildBreakdownFromBase() (+7 more)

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

### Community 84 - "bancosP0Remediation.test.js"
Cohesion: 0.13
Nodes (11): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+3 more)

### Community 85 - "operationalAuditService.js"
Cohesion: 0.08
Nodes (37): { branchToEmpId, formatYMD, normalizeSaasBranchId }, { buildMonthLikePatterns, parseBankDateDmyToIso }, dbModule, getAccountingDb(), getAuditoriaDineroEnTransito(), getDb(), getExternalDb(), getHomeResumenInteligente() (+29 more)

### Community 86 - "conversationalAiService.js"
Cohesion: 0.16
Nodes (18): appendToHistory(), askConversationalAgent(), cleanExpiredSessions(), clearConversation(), consultasModule, conversationHistory, dbModule, getActiveConversationsCount() (+10 more)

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
Cohesion: 0.12
Nodes (26): { auditStationCloseoutsAndRemesas }, BANK_IN_APP_PERMS, BANK_SENTINEL_CATEGORY_LABELS, cron, dbModule, dispatchBankInAppNotifications(), ensuredSentinelPools, ensureSentinelSchema() (+18 more)

### Community 89 - "solarEnergyService.js"
Cohesion: 0.09
Nodes (25): calcularRegistroDiarioAnalitico(), clearSolarCache(), getCachedSolar(), { getDb, withRetry }, getDeterministicVariation(), getInstalacionesSolares(), getSolarAhorroDiario(), getSolarAhorroMensual() (+17 more)

### Community 90 - "ref_path"
Cohesion: 0.17
Nodes (6): mysql, path, mysql, path, mysql, mysql2

### Community 91 - "architectureAndContracts.test.js"
Cohesion: 0.25
Nodes (7): assert, BACKEND_ROOT, collectJsFiles(), { describe, it }, dfs(), fs, path

### Community 92 - "bancosIntegrityService.js"
Cohesion: 0.07
Nodes (48): diffCalendarDaysYmd(), AGING_BUCKETS_META, canApproveReapertura(), canCloseConciliacion(), canEditMontoConciliacion(), classifyCheckAging(), computeAccountLedgerKardex(), computeAccountReconciliationSummary() (+40 more)

### Community 93 - "consultas.js"
Cohesion: 0.06
Nodes (65): { authenticateToken, requirePermission }, { buildLatestPortalCostsMap, resolveFuelCostBreakdown }, dbModule, express, generarAnalisisDescuadre(), getAccountingDb(), getConsolidadoVentasData(), getCortesTiendaData() (+57 more)

### Community 94 - "ControlRecordatorios.jsx"
Cohesion: 0.07
Nodes (80): Regla obligatoria para NUEVAS pantallas (no opcional), assert, { describe, it, beforeEach, afterEach }, FRONTEND_PAGES_DIR, FRONTEND_UTILS_DIR, fs, path, PRINT_ENGINE_PATH (+72 more)

### Community 95 - "onedrive.js"
Cohesion: 0.22
Nodes (12): { authenticateToken, requirePermission }, express, findLatestFile(), navigateIntoFolder(), parseDateFromFileName(), parseRelativeDate(), router, scrapeItems() (+4 more)

### Community 96 - "birthdayNotifier.js"
Cohesion: 0.19
Nodes (14): buildBirthdayEmailHtml(), cron, dbModule, formatSpanishDate(), getAccountingDb(), getDb(), getTodaysBirthdays(), initBirthdayScheduler() (+6 more)

### Community 97 - "DashboardLayout"
Cohesion: 0.22
Nodes (12): CommandPalette(), TICKET_KEYWORDS, useTickets(), hasBlockingDialogOpen(), isTypingTarget(), useWorkspaceTabShortcuts(), clampRatio(), DashboardLayout() (+4 more)

### Community 98 - "telegramVisionAndPdf.test.js"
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

### Community 99 - "localLlmFallback.test.js"
Cohesion: 0.23
Nodes (15): ALLOWED_LOCAL_INTENTS, ALLOWED_STATION_IDS, checkLocalLlmHealth(), classifyNaturalIntentWithLocalLlm(), convertGeminiContentsToOllamaMessages(), generateWithLocalLlm(), getLocalLlmConfig(), hasNonTextGeminiParts() (+7 more)

### Community 100 - "energyLatamService.js"
Cohesion: 0.14
Nodes (22): dbModule, runInitialServiceSeeds(), { seedInitialPortalOrders }, { seedSolarEnergyData }, checkPortalStatus(), cleanupStaleBrowserLocks(), fs, { getDb, withRetry } (+14 more)

### Community 101 - "cheques.js"
Cohesion: 0.08
Nodes (24): toDBDate(), toDisplayDate(), { authenticateToken, requirePermission }, { CHEQUE_APPROVAL_THRESHOLD_USD, createAndNotifyApprovalRequest }, chequeManagePerms, chequePrintPerms, chequeViewPerms, contadoPerms (+16 more)

### Community 102 - "WorkspaceTabViewport.jsx"
Cohesion: 0.27
Nodes (7): LoadingFallback(), SplitPaneFrame(), SplitScreenPicker(), WorkspaceTabViewport(), getRouteElement(), TabActivityContext, TabActivityProvider()

### Community 103 - "authorization.test.js"
Cohesion: 0.20
Nodes (5): assert, crypto, { describe, it }, { requirePermission }, { sendSafeError }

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

### Community 108 - "rrhh.js"
Cohesion: 0.22
Nodes (8): { authenticateToken, requirePermission }, { createAndNotifyApprovalRequest }, express, { getDb }, PERMISSION_REQUIRED, rhPlanillaService, router, { sendSafeError }

### Community 109 - "paymentNotifier.js"
Cohesion: 0.23
Nodes (13): buildPaymentEmailHtml(), cron, formatCurrency(), formatSpanishDate(), { getDb, getExternalDb }, getDuePayments(), initPaymentScheduler(), nodemailer (+5 more)

### Community 110 - "DashboardLayout.jsx"
Cohesion: 0.12
Nodes (23): ColorIcon(), createColorIcon(), ICON_ALIASES, bundledCollections, allNavCategories, bancosMenu, bancosReportes, catalogItems (+15 more)

### Community 111 - "Modal"
Cohesion: 0.16
Nodes (25): Modal(), calculateOrderCost(), ConsultaPedidoDetailModal(), formatCurrency(), formatNumber(), OrderStatusBadge(), ConsultaPedidoReceiveModal(), formatCurrency() (+17 more)

### Community 112 - "agregar_nuevo_modulo.md"
Cohesion: 0.50
Nodes (3): 1. Definir el Módulo en `navigation.js`, 2. ¡CRÍTICO! Registrar en `allNavCategories`, 3. Registrar las Rutas en `App.jsx`

### Community 113 - "App.jsx"
Cohesion: 0.07
Nodes (47): Frontend Conventions, App(), DashboardLayout, Login, PermissionRoute(), ProtectedRoute(), ConfirmProvider(), formatTimeAgo() (+39 more)

### Community 114 - "AGENTS.md"
Cohesion: 0.07
Nodes (26): 1. Arquitectura de Dos Servidores y Cero Afectación a Producción, 2. Integración con Graphify (`Graphify-Labs/graphify`), 3. Grupo de Subagentes Especializados, 4. Nuevas Funciones y Endpoints en Backend (API Gateway para Agentes IA), 5. Nuevas Pantallas Proyectadas en Frontend (SIPE Admin), 6. Catálogo de Actividades Automatizadas en n8n y Servidor de Automatizaciones, Bitácora (Audit Log), Commands (+18 more)

### Community 115 - "consultasCompetenciaRoutes.js"
Cohesion: 0.18
Nodes (12): { authenticateToken, requirePermission }, crypto, dbModule, express, getDb(), {
    preciosEstacionViewPerms,
    preciosCompetenciaViewPerms
}, registerConsultasCompetenciaRoutes(), { sendSafeError } (+4 more)

### Community 116 - "20260814_create_check_format_tables.js"
Cohesion: 0.25
Nodes (5): dbConfig, dotenv, mysql, path, dotenv

### Community 117 - "handleAiQuery"
Cohesion: 0.29
Nodes (8): buildFallbackConsolidadoVentas(), getConsolidadoVentasSafe(), getIsoDate(), getPreciosCompetenciaSafe(), handleAiQuery(), handleSolarAndelsaDashboard(), stripHtmlToText(), userHasAnyPerm()

### Community 118 - "WorkspaceTabsBar.jsx"
Cohesion: 0.80
Nodes (3): TabBarOptionsMenu(), TabContextMenu(), WorkspaceTabsBar()

### Community 119 - "getDb"
Cohesion: 0.67
Nodes (3): getDb(), getGraphifyStatsSafe(), handleAgentsControlCenter()

## Knowledge Gaps
- **22 isolated node(s):** `axios`, `axios-cookiejar-support`, `tough-cookie`, `eslint`, `nodemon` (+17 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1557 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `getDb()` connect `db.js` to `server.js`, `operaciones.js`, `rhPlanillaService.js`, `bancos.js`, `bancosBloquesABC.test.js`, `businessGrowthAgyService.js`, `autoSyncScheduler.js`, `sync-dgehm-direct.js`, `escapeHtml`, `conciliacion.js`, `telegramAuditorService.js`, `telegram.js`, `sendSafeError`, `migrate-bancos.js`, `rrhh.test.js`, `solarEnergyService.js`, `energyLatamService.js`, `cheques.js`, `dgehmService.js`, `rrhh.js`, `paymentNotifier.js`?**
  _High betweenness centrality (0.024) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `useToast()` (e.g. with `Frontend Conventions` and `Regla obligatoria para NUEVAS pantallas (no opcional)`) actually correct?**
  _`useToast()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `axios`, `axios-cookiejar-support`, `tough-cookie` to the rest of the system?**
  _22 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `ConciliacionBancaria.jsx` be split into smaller, more focused modules?**
  _Cohesion score 0.1455026455026455 - nodes in this community are weakly interconnected._
- **Why does `express` connect `sendSafeError` to `server.js`, `operaciones.js`, `inteligencia.js`, `githubChanges.js`, `backend/package.json`, `bankStatementParserService.js`, `bancos.js`, `bancosBloquesABC.test.js`, `config.js`, `conciliacion.js`, `m5Carryovers.test.js`, `ai.js`, `telegram.js`, `uploadSigner.js`, `bancosM1C.test.js`, `e2eHarness.helper.js`, `middleware/auth.js`, `bancosM1B.test.js`, `tareasAttachments.test.js`, `consultaPedidos.js`, `bancosP0Remediation.test.js`, `tasks.js`, `bancosIntegrityService.js`, `consultas.js`, `onedrive.js`, `cheques.js`, `rrhh.js`, `consultasCompetenciaRoutes.js`?**
  _High betweenness centrality (0.021) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `handleSmartNaturalLanguageQuery()` (e.g. with `telegramBotService.js` and `noReplyKeyboardFn()`) actually correct?**
  _`handleSmartNaturalLanguageQuery()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `lazyPages.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0633879781420765 - nodes in this community are weakly interconnected._