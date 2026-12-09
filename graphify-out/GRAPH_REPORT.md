# Graph Report - SIPEOFI  (2026-12-09)

## Corpus Check
- 341 files · ~1,098,465 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: (none) 3, .example 2, .bat 2)

## Summary
- 3638 nodes · 10450 edges · 137 communities (131 shown, 6 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 763 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ffab5a03`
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
- inteligencia.js
- telegramCompetencia.test.js
- ref_node_assert
- Cheques.jsx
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
- middleware/auth.js
- ReportPreviewModal
- ticketTelegramAgyService.js
- solarEnergyService.js
- businessGrowthAgyService.js
- consultasCompetenciaRoutes.js
- sync-dgehm-direct.js
- scripts
- telegramProductivityService.js
- handleSmartNaturalLanguageQuery
- stationDiscrepancyAuditService.js
- conciliacion.js
- bancosAuditAndDaniaTickets.test.js
- scripts
- getDb
- cheques.js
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
- controlPagosCapturas.test.js
- tickets.js
- e2eHarness.helper.js
- telegramMediaInsightsService.js
- migrate-bancos.js
- auth.test.js
- operationalRobustness.test.js
- rrhh.test.js
- bancosM1B.test.js
- salesHourlyService.js
- tareasAttachments.test.js
- sync_portal_pedidos.sh
- mibotNotifierService.js
- useConfirm
- securityAndAuditFixes.test.js
- getDateStr
- telegramGeminiService.js
- sync_dgehm_precios.sh
- fuelMarginCosts.js
- ConsultaPedidos.jsx
- themeUtils.js
- andelsaTelegramBot.test.js
- mibotNotifier.test.js
- operationalIntelligenceV2.test.js
- conversationalAiService.js
- tasks.js
- telegramSentinelService.js
- FinanzasPrestamos.jsx
- ref_path
- SupportTickets.jsx
- bancosIntegrityService.js
- consultas.js
- ConciliacionBancaria.jsx
- onedrive.js
- date.js
- createMibotProgramacion
- TicketContext.jsx
- localLlmFallbackService.js
- energyLatamService.js
- systemHardeningAudit.test.js
- WorkspaceTabViewport.jsx
- telegram.js
- tutorials/index.js
- errorDiagnostics.js
- dgehmService.js
- deploy.js
- getExternalDb
- config.js
- DashboardLayout.jsx
- Modal
- App.jsx
- CentroTutoriales.jsx
- AGENTS.md
- bancosBloquesABC.test.js
- paymentNotifier.js
- handleAiQuery
- telegramVisionAndPdf.test.js
- getDb
- SIPE Admin
- processMorningAgendaDigest
- finanzas.js
- sendSafeError
- operationalAuditService.js
- read_and_send_dgehm.js
- operacionesPedidos.test.js
- FinanzasCrecimiento.jsx
- bancosYConciliacion.test.js
- checkDesigner.js
- notifications.js
- fetchProgramadosEstacion
- architectureAndContracts.test.js
- analisisDescuadre.test.js
- ColorIcon.jsx
- dbBootstrapSeeds.js
- auditStationCloseoutsAndRemesas

## God Nodes (most connected - your core abstractions)
1. `useToast()` - 143 edges
2. `handleSmartNaturalLanguageQuery()` - 120 edges
3. `react` - 115 edges
4. `handleIncomingMessage()` - 108 edges
5. `lucide-react` - 97 edges
6. `escapeHtml()` - 86 edges
7. `Modal()` - 84 edges
8. `toDisplayDate()` - 68 edges
9. `ReportPreviewModal()` - 68 edges
10. `moneyFmt()` - 67 edges

## Surprising Connections (you probably didn't know these)
- `4. Nuevas Funciones y Endpoints en Backend (API Gateway para Agentes IA)` --references--> `getUserEffectivePermissions()`  [INFERRED]
  AGENTS.md → backend/services/telegramBotService.js
- `Vista Previa de Reportes e Impresiones (`ReportPreviewModal`)` --references--> `ReportPreviewModal()`  [INFERRED]
  AGENTS.md → frontend/src/components/ReportPreviewModal.jsx
- `Frontend` --references--> `UpdateNotifier()`  [INFERRED]
  README.md → frontend/src/components/UpdateNotifier.jsx
- `Bitácora (Audit Log)` --references--> `authenticateToken()`  [INFERRED]
  AGENTS.md → backend/middleware/auth.js
- `🔒 Seguridad y Control de Acceso` --references--> `requirePermission()`  [INFERRED]
  README.md → backend/middleware/auth.js

## Import Cycles
- None detected.

## Communities (137 total, 6 thin omitted)

### Community 0 - "telegramImprovementsAB.test.js"
Cohesion: 0.08
Nodes (42): canUserApproveBankReapertura(), cLabel(), dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, getChequesVencidosData(), getDb(), getPendingReaperturasData(), { getRealtimeIo } (+34 more)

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
Nodes (65): aiLimiter, aiRoutes, allowedOrigins, apiLimiter, app, { authenticateToken, requireRole, isAdminUser, JWT_SECRET, isUserRevoked, resolveLiveUserAuthState }, authRoutes, { autoLogMiddleware } (+57 more)

### Community 5 - "operaciones.js"
Cohesion: 0.07
Nodes (28): authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, crypto, energiaSolarViewPerms, energyLatamService, express, fetchTankReadings(), formatSqlDateTimeSV() (+20 more)

### Community 6 - "telegramExecutiveSuite.test.js"
Cohesion: 0.06
Nodes (53): buildApprovalCardMarkup(), buildApprovalCardMessage(), canUserApproveFinancialOp(), createAndNotifyApprovalRequest(), dbModule, ensureApprovalsSchema(), ensuredApprovalPools, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
} (+45 more)

### Community 7 - "inteligencia.js"
Cohesion: 0.10
Nodes (37): {
    auditStationCloseoutsAndRemesas,
    runStationDiscrepancyAlertCheck
}, { authenticateToken, requirePermission }, express, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getFlashEjecutivo, enviarFlashPorEmail }, { getFlujoCajaProyectado }, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia } (+29 more)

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
Nodes (28): assert, dbModule, { describe, it, afterEach }, {
    extractInvoiceFuelCosts,
    buildLatestPortalCostsMap,
    resolveFuelCostBreakdown
}, { getHomeResumenInteligente }, path, { pathToFileURL }, assert (+20 more)

### Community 10 - "Cheques.jsx"
Cohesion: 0.08
Nodes (38): applySnap(), DesignCanvas(), PropertyPanel(), DesignerView(), ZOOM_LEVELS, FormatManager(), ICON_MAP, Toolbox() (+30 more)

### Community 11 - "ticketService.js"
Cohesion: 0.07
Nodes (66): acknowledgeResolution(), addTicketMessage(), AGY_MODEL_ALIASES, approveAndGeneratePlan(), autoTriageTicketsForAi(), AVAILABLE_AGY_MODELS, buildAgyPlanApprovalKeyboard(), buildAiPromptPackage() (+58 more)

### Community 12 - "useToast"
Cohesion: 0.12
Nodes (31): ESTRATEGIA_TABS, EstrategiaNav(), AGY_STATUS_META, DEFAULT_MODELS, AGENT_PLATFORMS, AI_EXECUTION_MODES, TicketAiBundleModal(), ToastContext (+23 more)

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
Nodes (93): activeBackupJobs, ALLOWED_LOCAL_MOUNT_ROOTS, ALLOWED_MODES, ALLOWED_TYPES, authenticateNasAgentToken(), axios, buildHttpsAgent(), buildSynologyPullScript() (+85 more)

### Community 18 - "rhPlanillaService.js"
Cohesion: 0.16
Nodes (31): getAccountingDb(), withRetry(), withTransaction(), handleDesconciliarCruce(), emitBankUpdate(), isDateInClosedPeriod(), recordBankAudit(), anularPagoPlanilla() (+23 more)

### Community 19 - "backend/package.json"
Cohesion: 0.08
Nodes (27): author, description, devDependencies, eslint, nodemon, axios, eslint, keywords (+19 more)

### Community 20 - "recordatoriosPagosService.js"
Cohesion: 0.10
Nodes (40): normalizeIncomingReceipts(), getActiveMibotCountsByVencimientos(), BANK_RECONCILIABLE_METHODS, buildLegacyFormaPagoSummary(), computePaymentBalance(), crypto, DEFAULT_CASH_SOURCES, deleteReceiptFile() (+32 more)

### Community 21 - "5. Resumen de Módulos y Tablas Principales"
Cohesion: 0.06
Nodes (30): 1. Información General de Conexión, 2. Arquitectura Multi-Tenant (Regla Crítica), 3.1. `account_types` (Tipos de Cuenta - Global), 3.2. `entry_types` (Tipos de Partida Contable - Global), 3.3. `chart_of_accounts` (Catálogo de Cuentas Contables), 3.4. `accounting_entries` (Cabecera de Partidas Contables), 3.5. `accounting_entry_lines` (Líneas de Partida Contable), 3.6. `accounting_entry_correlativos` (Control de Correlativos) (+22 more)

### Community 22 - "bankStatementParserService.js"
Cohesion: 0.06
Nodes (63): notifyReaperturaEvent(), ALLOWED_STATEMENT_MIMES, analyzeRegexAstForRedos(), applyClassificationRules(), BANK_PROFILES, CONCEPTOS_SUGERIDOS, createBadRequestError(), crypto (+55 more)

### Community 23 - "bancos.js"
Cohesion: 0.06
Nodes (40): { authenticateToken, requirePermission }, bancosViewPerms, chequerasManagePerms, chequerasViewPerms, cleanupPendingIdempotency(), crypto, cuentasManagePerms, deleteMovementReceiptFileIfUnreferenced() (+32 more)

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
Cohesion: 0.13
Nodes (11): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+3 more)

### Community 28 - "middleware/auth.js"
Cohesion: 0.13
Nodes (20): getDbIfReady(), authenticateToken(), deletedUsers, fetchLiveUserAuthState(), invalidateRoleAuthCache(), isUserRevoked(), jwt, resolveLiveUserAuthState() (+12 more)

### Community 29 - "ReportPreviewModal"
Cohesion: 0.11
Nodes (40): ReportPreviewModal(), AsistenteIA(), buildStructuredFallbackByIntent(), detectClientIntent(), normalizeAiQueryResponse(), QUICK_CHIPS, renderSafeRichText(), ConfiguracionAgentesIA() (+32 more)

### Community 30 - "ticketTelegramAgyService.js"
Cohesion: 0.15
Nodes (33): buildAgyReviewBranchName(), buildBranchReviewKeyboard(), buildCurrentKeyboardForTicket(), buildModelPickerKeyboard(), buildPlanApprovalKeyboard(), buildRetryExecutionKeyboard(), buildTicketActionKeyboard(), discardAgyReviewBranchOnServer() (+25 more)

### Community 31 - "solarEnergyService.js"
Cohesion: 0.10
Nodes (25): calcularRegistroDiarioAnalitico(), clearSolarCache(), getCachedSolar(), { getDb, withRetry }, getDeterministicVariation(), getInstalacionesSolares(), getSolarAhorroDiario(), getSolarAhorroMensual() (+17 more)

### Community 32 - "businessGrowthAgyService.js"
Cohesion: 0.07
Nodes (56): applyFlexibleTextEdit(), autoBuildKnowledgeFromEcosystem(), buildEnterpriseGrowthSnapshot(), calculatePMT(), detectLocalAgyBinary(), emitCrecimientoAgySocket(), ensureCrecimientoSchema(), { execFileSync, spawn } (+48 more)

### Community 33 - "consultasCompetenciaRoutes.js"
Cohesion: 0.09
Nodes (24): { authenticateToken, requirePermission }, crypto, dbModule, express, getDb(), { getElSalvadorTodayYMD }, {
    preciosEstacionViewPerms,
    preciosCompetenciaViewPerms
}, registerConsultasCompetenciaRoutes() (+16 more)

### Community 34 - "sync-dgehm-direct.js"
Cohesion: 0.16
Nodes (20): axios, cleanNum(), dotenv, ensureLogDir(), fetchAllFuelPricesWithFallback(), fetchMirrorGasolinaSv(), fetchPrimaryDgehm(), formatIsoToDgehmDate() (+12 more)

### Community 35 - "scripts"
Cohesion: 0.20
Nodes (9): name, private, scripts, build, build:all, deploy, lint, test (+1 more)

### Community 36 - "telegramProductivityService.js"
Cohesion: 0.06
Nodes (86): formatDisplayDateTimeSv(), getElSalvadorNowSql(), getRealtimeIo(), buildActorUserFromTelegram(), buildCandidateSearchTokens(), buildEventConfirmationMarkup(), buildEventConfirmationMessage(), buildEventTimePickerMarkup() (+78 more)

### Community 37 - "handleSmartNaturalLanguageQuery"
Cohesion: 0.08
Nodes (84): formatStationDiscrepancyAuditMessage(), formatChequesVencidosMessage(), formatPendingReaperturasMessage(), handleSmartNaturalLanguageQuery(), filterBankOrChequeraAccounts(), analyzeNegativeFeedbackBatch(), { askConversationalAgent }, buildDeterministicExecutiveFallback() (+76 more)

### Community 38 - "stationDiscrepancyAuditService.js"
Cohesion: 0.09
Nodes (25): branchToEmpId, buildMonthLikePatterns(), cron, dbModule, ensuredAuditPools, ensureDiscrepancyAlertSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr,
    shiftDate
}, fetchStationAuditRecipients() (+17 more)

### Community 39 - "conciliacion.js"
Cohesion: 0.08
Nodes (29): { authenticateToken, requirePermission }, cleanupPendingIdempotency(), conciliacionManagePerms, conciliacionReglasManagePerms, conciliacionReglasViewPerms, conciliacionViewPerms, { ensureRecordatoriosPagosTables }, express (+21 more)

### Community 40 - "bancosAuditAndDaniaTickets.test.js"
Cohesion: 0.08
Nodes (17): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, http, jwt, { JWT_SECRET } (+9 more)

### Community 41 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, backup:db, dev, lint, migrate:bancos, start, sync:dgehm, test

### Community 42 - "getDb"
Cohesion: 0.14
Nodes (29): getDb(), maskToken(), activeUsers, checkDatabasesHealth(), checkFeedbackMetrics(), clearErrors(), errorBuffer, formatDiagnosticsMessage() (+21 more)

### Community 43 - "cheques.js"
Cohesion: 0.09
Nodes (18): { authenticateToken, requirePermission }, { CHEQUE_APPROVAL_THRESHOLD_USD, createAndNotifyApprovalRequest }, chequeManagePerms, chequePrintPerms, chequeViewPerms, contadoPerms, crypto, cuentaResumenPerms (+10 more)

### Community 44 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, axios, html2canvas, @iconify/react, jspdf, jspdf-autotable, konva, lucide-react (+7 more)

### Community 45 - "transferenciasInternas.test.js"
Cohesion: 0.09
Nodes (20): invalidateUserAuthCache(), restoreUser(), assert, dbModule, { describe, it, before, after, beforeEach }, express, http, jwt (+12 more)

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
Cohesion: 0.06
Nodes (27): AI_SCHEMA_PERMS, authenticateAiRequest(), { authenticateToken, requirePermission, isAdminUser }, cachedGraphifyStats, conversationalAiService, crypto, dbModule, DEFAULT_AI_SUGGESTIONS (+19 more)

### Community 55 - "Estándares del Backend - SIPE Admin"
Cohesion: 0.29
Nodes (6): 1. Estructura de Archivos, 2. Creación de Nuevos Módulos, 3. Manejo de Errores, 4. WebSockets, 5. Base de Datos Externa, Estándares del Backend - SIPE Admin

### Community 56 - "telegramBotService.js"
Cohesion: 0.04
Nodes (106): handleWebhooksTrigger(), formatMibotAttachmentCaption(), getStationAuditInlineMarkup(), attemptSelfHealingCorrection(), {
    auditStationCloseoutsAndRemesas,
    formatStationDiscrepancyAuditMessage,
    getStationAuditInlineMarkup
}, axios, broadcastCustomAlert(), broadcastDiscrepancyAlerts() (+98 more)

### Community 57 - "Reglas de Git, Commits y Sincronización Remota"
Cohesion: 0.40
Nodes (4): 1. Verificación y Sincronización Previa a cualquier Push, 2. Commits Atómicos, 3. Mensajes de Commit Estrictamente en Español, Reglas de Git, Commits y Sincronización Remota

### Community 58 - "devDependencies"
Cohesion: 0.17
Nodes (12): devDependencies, eslint, eslint-plugin-react, eslint-plugin-react-hooks, eslint-plugin-react-refresh, @iconify-json/flat-color-icons, @iconify-json/fluent-color, @iconify-json/fluent-emoji-flat (+4 more)

### Community 60 - "db.js"
Cohesion: 0.11
Nodes (17): Bitácora (Audit Log), closeAllPools(), closeExternalPools(), configCache, dbConfig, dotenv, externalPools, { generateAgentToken } (+9 more)

### Community 61 - "fix_inverted_legacy_movimientos.js"
Cohesion: 0.12
Nodes (25): buildBackupTableName(), buildDbConfigFromEnv(), buildRollbackSql(), buildSqlFilters(), classifyMovementForSignFix(), DEFAULT_INFLOW_CODES, DEFAULT_OUTFLOW_CODES, main() (+17 more)

### Community 62 - "controlPagosCapturas.test.js"
Cohesion: 0.06
Nodes (27): aiRouter, assert, axios, { describe, it, beforeEach, afterEach }, jwt, { JWT_SECRET }, assert, dbModule (+19 more)

### Community 63 - "tickets.js"
Cohesion: 0.29
Nodes (7): { authenticateToken, isAdminUser }, express, getActorName(), isTicketOwner(), router, { sendSafeError }, ticketService

### Community 64 - "e2eHarness.helper.js"
Cohesion: 0.13
Nodes (19): BACKEND_ROOT, createE2eHarness(), {
    createSocketIoSpy,
    createTelegramAxiosSpy,
    createGeminiSdkSpy
}, { createUnifiedMockDb }, dbModule, express, fs, http (+11 more)

### Community 65 - "telegramMediaInsightsService.js"
Cohesion: 0.12
Nodes (21): BITMAP_FONT_5X7, buildAndSendExecutiveAudio(), buildExecutiveAudioScript(), CHART_PALETTE, crc32(), encodeRgbaToPng(), {
    escapeHtml,
    moneyFmt,
    numFmt,
    toDisplayDate,
    getDateStr,
    normalizeText
}, fmtUsdSpoken() (+13 more)

### Community 66 - "migrate-bancos.js"
Cohesion: 0.17
Nodes (19): { computeMovementFingerprint, round2 }, ensureMainSchema(), { getElSalvadorTodayYMD }, { initDB, getDb, getExternalDb, withTransaction, closeAllPools }, insertInBatches(), isValidCalendarDate(), migrateBanks(), normalizeRrsVoucherFlags() (+11 more)

### Community 67 - "auth.test.js"
Cohesion: 0.07
Nodes (28): isAdminUser(), requireRole(), requireSchemaContextPerm(), { authenticateToken, requirePermission, requireRole, isAdminUser, JWT_SECRET, revokeUser, restoreUser, invalidateUserAuthCache, invalidateRoleAuthCache }, bcrypt, dbModule, express, findLoginUser() (+20 more)

### Community 68 - "operationalRobustness.test.js"
Cohesion: 0.10
Nodes (26): pendingFeedbackUsers, assert, { closeExternalPools, closeAllPools }, { describe, it, afterEach }, fs, { getDateStr }, jwt, { JWT_SECRET } (+18 more)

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
Cohesion: 0.10
Nodes (19): cron, crypto, dbModule, digestTableInitPromises, { escapeHtml }, FRECUENCIA_LABELS, fs, getElSalvadorNowParts() (+11 more)

### Community 75 - "useConfirm"
Cohesion: 0.13
Nodes (38): ConfirmContext, useConfirm(), ControlPagosModal(), formatDateShort(), getMethodCategory(), getMethodLabel(), mc(), OPERATION_TYPES (+30 more)

### Community 76 - "securityAndAuditFixes.test.js"
Cohesion: 0.09
Nodes (21): calcularEstadoPagoDte(), { getAccountingDb, withRetry }, getDetalleDtesCliente(), GEMINI_FALLBACK_MODELS, assert, { describe, it }, assert, { calcularEstadoPagoDte } (+13 more)

### Community 77 - "getDateStr"
Cohesion: 0.10
Nodes (48): buildLiveProjectContext(), buildWeeklyExecutiveDossierPayload(), {
    BANK_NAME_MAP,
    escapeHtml,
    getDateStr,
    normalizeText,
    SPANISH_MONTH_NAMES,
    KNOWN_STATIONS,
    findStationById,
    findFuelByKey
}, buildLocalAccountBalances(), calcPriceDiff(), { computeAccountsReconciliationSummaryBatch, round2 }, dbModule, extractCompetitorBrand() (+40 more)

### Community 78 - "telegramGeminiService.js"
Cohesion: 0.12
Nodes (34): resolveAiClient(), askConversationalAgent(), getGeminiApiKey(), analyzePaymentReceiptWithAI(), analyzeTelegramImageReceipt(), askGeminiAssistant(), dbModule, ensuredTelegramSchemaPools (+26 more)

### Community 79 - "sync_dgehm_precios.sh"
Cohesion: 0.40
Nodes (4): PATH, sync_dgehm_precios.sh script, SIPE_ADMIN_URL, SYNC_API_KEY

### Community 80 - "fuelMarginCosts.js"
Cohesion: 0.42
Nodes (8): buildBreakdownFromBase(), buildBreakdownFromTotal(), buildLatestPortalCostsMap(), classifyFuelProduct(), extractInvoiceFuelCosts(), parseNumericString(), resolveFuelCostBreakdown(), round5()

### Community 81 - "ConsultaPedidos.jsx"
Cohesion: 0.10
Nodes (33): { authenticateToken, requirePermission }, buildOrdersSummary(), consultaPedidosPerms, express, formatDateToDDMMYYYY(), formatOrderDateYMD(), { getExternalDb }, loadStationsList() (+25 more)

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
Cohesion: 0.16
Nodes (12): addMinutesToSvSql(), buildMibotInlineKeyboard(), computeNextScheduleSql(), dbDatetimeToSvSql(), getActiveMibotSummaryByTaskIds(), handleMibotCallbackQuery(), normalizeScheduleDatetime(), pad2() (+4 more)

### Community 85 - "operationalIntelligenceV2.test.js"
Cohesion: 0.11
Nodes (21): OFFICIAL_ESTACIONES, { branchToEmpId, OFFICIAL_ESTACIONES }, dbModule, getAccountingDb(), getDb(), getElasticidadPreciosCompetencia(), { getElSalvadorTodayYMD, addDaysYMD }, getRentabilidadPorEstacion() (+13 more)

### Community 86 - "conversationalAiService.js"
Cohesion: 0.17
Nodes (16): appendToHistory(), cleanExpiredSessions(), clearConversation(), consultasModule, conversationHistory, dbModule, getActiveConversationsCount(), getDb() (+8 more)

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
Nodes (30): { auditStationCloseoutsAndRemesas }, BANK_IN_APP_PERMS, BANK_SENTINEL_CATEGORY_LABELS, countBusinessDaysBetween(), countCalendarDaysBetween(), cron, dbModule, dispatchBankInAppNotifications() (+22 more)

### Community 89 - "FinanzasPrestamos.jsx"
Cohesion: 0.24
Nodes (17): FinanzasCalculadora(), FinanzasPrestamos(), PedidosCombustible(), addPeriodToDate(), calculateDisbursementCommission(), calculatePeriodInsurance(), calculatePeriodSavings(), calculatePMT() (+9 more)

### Community 90 - "ref_path"
Cohesion: 0.10
Nodes (11): dbConfig, dotenv, mysql, path, mysql, path, mysql, path (+3 more)

### Community 91 - "SupportTickets.jsx"
Cohesion: 0.15
Nodes (14): CommandPalette(), TICKET_KEYWORDS, TicketAgyFlowModal(), TicketFiltersBar(), TicketSummaryCards(), useTickets(), formatDateTime(), PRIORITY_STYLES (+6 more)

### Community 92 - "bancosIntegrityService.js"
Cohesion: 0.09
Nodes (32): createUnifiedMockDb(), {
    parseStrictDBDate,
    computeMovementFingerprint
}, diffCalendarDaysYmd(), AGING_BUCKETS_META, classifyCheckAging(), computeAccountLedgerKardex(), computeMovementFingerprint(), consumeTalonarioNumber() (+24 more)

### Community 93 - "consultas.js"
Cohesion: 0.07
Nodes (57): requirePermission(), { authenticateToken, requirePermission }, { buildLatestPortalCostsMap, resolveFuelCostBreakdown }, dbModule, express, getAccountingDb(), getConsolidadoVentasData(), getCortesTiendaData() (+49 more)

### Community 94 - "ConciliacionBancaria.jsx"
Cohesion: 0.07
Nodes (73): Regla obligatoria para NUEVAS pantallas (no opcional), ChequesContado(), makeIdempotencyKey(), ToggleSwitch(), ConciliacionBancaria(), detectCounterpartAccountFromText(), formatCruceTipoLabel(), formatMoney() (+65 more)

### Community 95 - "onedrive.js"
Cohesion: 0.22
Nodes (12): { authenticateToken, requirePermission }, express, findLatestFile(), navigateIntoFolder(), parseDateFromFileName(), parseRelativeDate(), router, scrapeItems() (+4 more)

### Community 96 - "date.js"
Cohesion: 0.28
Nodes (16): CalendarGrid(), DAYS, getStatusColor(), MONTHS, ColorIcon(), ConsultasCumpleanos(), Dashboard(), addMonthsPreservingDay() (+8 more)

### Community 97 - "createMibotProgramacion"
Cohesion: 0.25
Nodes (16): canActorModifyProgramacion(), cancelMibotProgramacion(), checkLinkedPaymentStatus(), createMibotProgramacion(), dispatchMibotProgramacion(), emitMibotSystemNotifications(), ensureMibotSchema(), getEligibleMibotRecipients() (+8 more)

### Community 98 - "TicketContext.jsx"
Cohesion: 0.12
Nodes (25): PRIORITIES, QuickTicketModal(), TYPES, COLORS, drawShape(), ScreenshotAnnotatorModal(), TOOLS, formatDateTimeLocal() (+17 more)

### Community 99 - "localLlmFallbackService.js"
Cohesion: 0.19
Nodes (16): ALLOWED_LOCAL_INTENTS, ALLOWED_STATION_IDS, checkLocalLlmHealth(), classifyNaturalIntentWithLocalLlm(), convertGeminiContentsToOllamaMessages(), generateWithLocalLlm(), { getElSalvadorNowParts }, getLocalLlmConfig() (+8 more)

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
Cohesion: 0.06
Nodes (20): {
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
}, { getDb, getExternalDb } (+12 more)

### Community 104 - "tutorials/index.js"
Cohesion: 0.27
Nodes (6): BANCOS_TUTORIALS, FLUJOS_MAESTROS_TUTORIALS, ALL_TUTORIALS, DIFFICULTY_STYLES, TUTORIAL_CATEGORIES, OPERACIONES_TUTORIALS

### Community 105 - "errorDiagnostics.js"
Cohesion: 0.15
Nodes (9): ErrorBoundary, clearErrorLogs(), copyDiagnosticToClipboard(), errorLogBuffer, generateDiagnosticReport(), getRecentErrorLogs(), recordApiError(), recordDiagnosticLog() (+1 more)

### Community 106 - "dgehmService.js"
Cohesion: 0.31
Nodes (6): cleanNum(), fetchDgehmPrices(), fs, normalizeName(), path, syncDgehmWithDatabase()

### Community 107 - "deploy.js"
Cohesion: 0.25
Nodes (6): { execSync }, path, parts, pkg, pkgPath, { readFileSync }

### Community 108 - "getExternalDb"
Cohesion: 0.17
Nodes (12): fetchCachedExternalConfig(), getExternalDb(), initDB(), { getExternalDb }, up(), { getDb, getExternalDb }, up(), { getDb, getExternalDb } (+4 more)

### Community 109 - "config.js"
Cohesion: 0.09
Nodes (26): { authenticateToken, requireRole }, dbModule, express, getDb(), invalidateConfigCache(), nodemailer, parseValidPort(), router (+18 more)

### Community 110 - "DashboardLayout.jsx"
Cohesion: 0.10
Nodes (30): Responsive / Mobile, SidebarCollapsedFlyout(), TabBarOptionsMenu(), TabContextMenu(), WorkspaceTabsBar(), allNavCategories, bancosMenu, bancosReportes (+22 more)

### Community 111 - "Modal"
Cohesion: 0.14
Nodes (23): 4. Modales de Creación y Edición de Registros, Reglas para Formularios:, Modal(), ConsultaPedidoReceiveModal(), formatCurrency(), formatNumber(), FUEL_FIELDS, CorteTiendaModal() (+15 more)

### Community 112 - "App.jsx"
Cohesion: 0.09
Nodes (26): Frontend Conventions, PWA, Versioning, 1. Definir el Módulo en `navigation.js`, 2. ¡CRÍTICO! Registrar en `allNavCategories`, 3. Registrar las Rutas en `App.jsx`, App(), DashboardLayout (+18 more)

### Community 113 - "CentroTutoriales.jsx"
Cohesion: 0.24
Nodes (13): hasRoutePermission(), getCategoryMeta(), CentroTutoriales(), getProgressStorageKey(), getTutorialGallery(), loadImageAsJpegDataUrl(), loadSavedProgress(), QUICK_SCENARIOS (+5 more)

### Community 114 - "AGENTS.md"
Cohesion: 0.11
Nodes (16): 1. Arquitectura de Dos Servidores y Cero Afectación a Producción, 2. Integración con Graphify (`Graphify-Labs/graphify`), 3. Grupo de Subagentes Especializados, 4. Nuevas Funciones y Endpoints en Backend (API Gateway para Agentes IA), 5. Nuevas Pantallas Proyectadas en Frontend (SIPE Admin), 6. Catálogo de Actividades Automatizadas en n8n y Servidor de Automatizaciones, Commands, Deployment & Architecture (VPS Host) (+8 more)

### Community 115 - "bancosBloquesABC.test.js"
Cohesion: 0.13
Nodes (12): assert, {
    computeAccountsReconciliationSummaryBatch
}, dbModule, { describe, it, before, after, beforeEach }, express, fs, { getAuditoriaDineroEnTransito }, http (+4 more)

### Community 116 - "paymentNotifier.js"
Cohesion: 0.23
Nodes (13): buildPaymentEmailHtml(), cron, formatCurrency(), formatSpanishDate(), { getDb, getExternalDb }, getDuePayments(), initPaymentScheduler(), nodemailer (+5 more)

### Community 117 - "handleAiQuery"
Cohesion: 0.29
Nodes (8): buildFallbackConsolidadoVentas(), getConsolidadoVentasSafe(), getIsoDate(), getPreciosCompetenciaSafe(), handleAiQuery(), handleSolarAndelsaDashboard(), stripHtmlToText(), userHasAnyPerm()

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

### Community 119 - "getDb"
Cohesion: 0.67
Nodes (3): getDb(), getGraphifyStatsSafe(), handleAgentsControlCenter()

### Community 120 - "SIPE Admin"
Cohesion: 0.29
Nodes (6): 🚀 Arquitectura y Entorno de Producción, Backend, 💻 Comandos Principales, Frontend, SIPE Admin, 🛠️ Tecnologías

### Community 121 - "processMorningAgendaDigest"
Cohesion: 0.29
Nodes (10): ensureMibotDigestTable(), formatDateOnlyDMY(), formatMibotPersonalMessage(), formatMoney(), formatUserPersonalMibotInbox(), getDb(), getExternalDb(), initMibotScheduler() (+2 more)

### Community 122 - "finanzas.js"
Cohesion: 0.12
Nodes (11): { authenticateToken, requirePermission }, express, finanzasCatalogosPerms, { generateWithGeminiFallback }, { getDb, withTransaction }, mantenimientoViewPerms, prestamosViewPerms, proyectosViewPerms (+3 more)

### Community 123 - "sendSafeError"
Cohesion: 0.05
Nodes (40): handleSchemaContext(), { authenticateToken, requirePermission }, bitacoraPerms, express, { getDb }, router, { sendSafeError }, { authenticateToken, requirePermission } (+32 more)

### Community 124 - "operationalAuditService.js"
Cohesion: 0.16
Nodes (20): formatYMD(), { branchToEmpId, formatYMD, normalizeSaasBranchId }, { buildMonthLikePatterns, parseBankDateDmyToIso }, dbModule, getAccountingDb(), getAuditoriaDineroEnTransito(), getDb(), { getElSalvadorTodayYMD, addDaysYMD } (+12 more)

### Community 125 - "read_and_send_dgehm.js"
Cohesion: 0.27
Nodes (14): cleanNum(), formatIsoToDgehmDate(), httpRequest(), https, loadMysql2(), main(), matchStations(), normExact() (+6 more)

### Community 126 - "operacionesPedidos.test.js"
Cohesion: 0.15
Nodes (12): buildCompactPresetValue(), buildEstacionFilterClause(), calculateHasMore(), compactBankCode(), inferBankNameFromText(), inferUbicacionTags(), parsePedidosPagination(), savePortalCredentials() (+4 more)

### Community 127 - "FinanzasCrecimiento.jsx"
Cohesion: 0.13
Nodes (20): NotificationContext, ControlNAS(), EMPTY_FORM, formatBytes(), formatDateTime(), formatDuration(), FREQUENCY_OPTIONS, getStatusBadgeMeta() (+12 more)

### Community 128 - "bancosYConciliacion.test.js"
Cohesion: 0.12
Nodes (23): computeAccountReconciliationSummary(), computeAccountsReconciliationSummaryBatch(), parseStrictFiniteAmount(), parseStrictNonNegativeAmount(), parseStrictPositiveAmount(), round2(), { computeAccountsReconciliationSummaryBatch, round2 }, dbModule (+15 more)

### Community 129 - "checkDesigner.js"
Cohesion: 0.22
Nodes (6): { authenticateToken, requirePermission }, checkDesignerPerms, express, { getDb }, router, { sendSafeError }

### Community 130 - "notifications.js"
Cohesion: 0.25
Nodes (7): { authenticateToken }, express, { getDb }, router, { sendSafeError }, { setRealtimeIo }, setRealtimeIo()

### Community 131 - "fetchProgramadosEstacion"
Cohesion: 0.48
Nodes (7): addDaysYMD(), fetchProgramadosEstacion(), fetchPromedios(), formatDateYMD(), getCleanStationName(), getElSalvadorTodayYMD(), reconcileScheduledOrdersWithRefills()

### Community 132 - "architectureAndContracts.test.js"
Cohesion: 0.25
Nodes (7): assert, BACKEND_ROOT, collectJsFiles(), { describe, it }, dfs(), fs, path

### Community 133 - "analisisDescuadre.test.js"
Cohesion: 0.40
Nodes (5): generarAnalisisDescuadre(), mapCierreRowConExplicacion(), assert, consultasRouter, { describe, it }

### Community 134 - "ColorIcon.jsx"
Cohesion: 0.33
Nodes (4): createColorIcon(), ICON_ALIASES, bundledCollections, @iconify/react

### Community 135 - "dbBootstrapSeeds.js"
Cohesion: 0.40
Nodes (5): dbModule, runInitialServiceSeeds(), { seedInitialPortalOrders }, { seedSolarEnergyData }, seedInitialPortalOrders()

### Community 136 - "auditStationCloseoutsAndRemesas"
Cohesion: 0.67
Nodes (4): auditStationCloseoutsAndRemesas(), buildAlertEntriesFromAudit(), extractDeclaredTotalFromComment(), round2()

## Knowledge Gaps
- **22 isolated node(s):** `axios`, `axios-cookiejar-support`, `tough-cookie`, `eslint`, `nodemon` (+17 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1627 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `useToast` to `lazyPages.js`, `frontend/package.json`, `ColorIcon.jsx`, `Cheques.jsx`, `ReportPreviewModal`, `useConfirm`, `ConsultaPedidos.jsx`, `themeUtils.js`, `FinanzasPrestamos.jsx`, `SupportTickets.jsx`, `ConciliacionBancaria.jsx`, `date.js`, `TicketContext.jsx`, `WorkspaceTabViewport.jsx`, `errorDiagnostics.js`, `DashboardLayout.jsx`, `Modal`, `App.jsx`, `CentroTutoriales.jsx`, `FinanzasCrecimiento.jsx`?**
  _High betweenness centrality (0.040) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `useToast()` (e.g. with `Frontend Conventions` and `Regla obligatoria para NUEVAS pantallas (no opcional)`) actually correct?**
  _`useToast()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `axios`, `axios-cookiejar-support`, `tough-cookie` to the rest of the system?**
  _22 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `telegramImprovementsAB.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.07536231884057971 - nodes in this community are weakly interconnected._
- **Why does `express` connect `sendSafeError` to `bancosYConciliacion.test.js`, `checkDesigner.js`, `notifications.js`, `telegramImprovementsAB.test.js`, `server.js`, `operaciones.js`, `inteligencia.js`, `githubChanges.js`, `backend/package.json`, `bankStatementParserService.js`, `bancos.js`, `bancosP0Remediation.test.js`, `middleware/auth.js`, `consultasCompetenciaRoutes.js`, `conciliacion.js`, `bancosAuditAndDaniaTickets.test.js`, `cheques.js`, `transferenciasInternas.test.js`, `ai.js`, `controlPagosCapturas.test.js`, `tickets.js`, `e2eHarness.helper.js`, `auth.test.js`, `bancosM1B.test.js`, `tareasAttachments.test.js`, `ConsultaPedidos.jsx`, `tasks.js`, `bancosIntegrityService.js`, `consultas.js`, `onedrive.js`, `systemHardeningAudit.test.js`, `telegram.js`, `config.js`, `bancosBloquesABC.test.js`, `finanzas.js`?**
  _High betweenness centrality (0.024) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `handleSmartNaturalLanguageQuery()` (e.g. with `telegramBotService.js` and `noReplyKeyboardFn()`) actually correct?**
  _`handleSmartNaturalLanguageQuery()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `lazyPages.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0633879781420765 - nodes in this community are weakly interconnected._