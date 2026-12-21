# Graph Report - SIPEOFI  (2026-12-20)

## Corpus Check
- 418 files · ~1,235,669 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: (none) 3, .example 2, .bat 2)

## Summary
- 4497 nodes · 12867 edges · 162 communities (155 shown, 7 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 888 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `25ba0236`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- telegramImprovementsAB.test.js
- lazyPages.js
- telegramBot.test.js
- frontend/package.json
- backend/server.js
- operaciones.js
- useToast
- infraObservabilityAndMigrations.test.js
- telegramCompetencia.test.js
- handleIncomingMessage
- getElSalvadorTodayYMD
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
- consultasCatalog.js
- telegramTransportService.js
- ticketTelegramAgyService.js
- consultasCxcRoutes.js
- businessGrowthAgyService.js
- errorDiagnostics.js
- bancosP0Remediation.test.js
- scripts
- mibotNotifierService.js
- handleSmartNaturalLanguageQuery
- telegramSentinelService.js
- conciliacion.js
- ref_node_fs
- bancosIntegrityService.js
- telegramAuditorService.js
- conceptosPredictivosService.js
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
- finanzasTorreBloque1.test.js
- sendSafeError
- cierreContable.js
- migrate-bancos.js
- e2eHarness.helper.js
- remote-browser/server.js
- DashboardLayout.jsx
- requirePermission
- getStoredUser
- Cheques.jsx
- bancosM1B.test.js
- localLlmFallbackService.js
- operationalRobustness.test.js
- sync_portal_pedidos.sh
- dgehmService.js
- MovimientosBancarios.jsx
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
- conversationalAiService.js
- tasks.js
- telegramAgentSentinelCD.test.js
- telegram.js
- FinanzasPrestamos.jsx
- AGENTS.md
- telegramGeminiService.js
- consultas.js
- Modal
- sync-dgehm-direct.js
- ConsultaPedidos.jsx
- cierreContableService.js
- ref_node_assert
- webExplorer.js
- getDb
- operationalAuditService.js
- andelsaTelegramBot.test.js
- pedidoSuggestionUtils.js
- tutorials/index.js
- ref_path
- conceptoRanking.js
- migrationRunner.js
- src/utils/pedidoDurationUtils.js
- birthdayNotifier.js
- scripts
- telegramAdvancedCapabilities.test.js
- conceptosPredictivos.test.js
- admTicketsValidation.test.js
- middleware/auth.js
- deploy.js
- telegramTextAndDates.js
- remote-browser/package.json
- telegramProductivityService.js
- read_and_send_dgehm.js
- telegramReceiptPaymentService.js
- salesHourlyService.js
- finanzas.js
- remoteBrowserBridge.js
- inteligencia.js
- controlPagosCapturas.test.js
- consultasAnticiposRoutes.js
- onedrive.js
- autoSyncScheduler.js
- executiveFlashService.js
- config.js
- ExploradorWeb.jsx
- telegramBankActionsService.js
- telegramAlerts.test.js
- WorkspaceTabViewport.jsx
- markSchedulerStopped
- cierreContable.test.js
- adm0038WebExplorer.test.js
- paymentNotifier.js
- architectureAndContracts.test.js
- telegramVoice.test.js
- integracionMysqlCore.test.js
- ticketDiagnostics.js
- ref_express
- WorkspaceTabsBar.jsx
- processMorningAgendaDigest
- operationalIntelligenceV2.test.js
- Toast.jsx
- ssrfGuard.js
- createMibotProgramacion
- useWorkspaceTabShortcuts.js
- notifications.js
- telegramSecurity.test.js
- getDb
- mibotNotifier.test.js
- agregar_nuevo_modulo.md
- stationDiscrepancyAuditService.js
- scripts
- mibotNluAndSchedule.test.js
- ColorIcon.jsx

## God Nodes (most connected - your core abstractions)
1. `useToast()` - 159 edges
2. `react` - 133 edges
3. `handleSmartNaturalLanguageQuery()` - 114 edges
4. `handleIncomingMessage()` - 111 edges
5. `lucide-react` - 110 edges
6. `Modal()` - 108 edges
7. `escapeHtml()` - 91 edges
8. `ReportPreviewModal()` - 82 edges
9. `api` - 77 edges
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

## Communities (162 total, 7 thin omitted)

### Community 0 - "telegramImprovementsAB.test.js"
Cohesion: 0.10
Nodes (24): CHRONIC_BANK_CATEGORIES, buildSessionKey(), dbModule, deleteTelegramSession(), ensuredSessionPools, ensureTelegramSessionsSchema(), loadTelegramSession(), pruneExpiredTelegramSessions() (+16 more)

### Community 1 - "lazyPages.js"
Cohesion: 0.06
Nodes (64): ADMIN_ROLE_NAMES, ROUTE_BY_FULL_PATH, BackupDBCheck(), Bitacora(), AsistenteIA, BackupDBCheck, Bitacora, BusquedaMovimientosGeneral (+56 more)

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

### Community 4 - "backend/server.js"
Cohesion: 0.03
Nodes (67): aiLimiter, aiRoutes, allowedOrigins, apiLimiter, app, { authenticateToken, requireRole, requirePermission, isAdminUser, JWT_SECRET, isUserRevoked, resolveLiveUserAuthState }, authRoutes, { autoLogMiddleware } (+59 more)

### Community 5 - "operaciones.js"
Cohesion: 0.06
Nodes (49): addDaysYMD(), aggregateTankHistoryRows(), authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, buildCompactPresetValue(), buildEstacionFilterClause(), calculateHasMore(), compactBankCode() (+41 more)

### Community 6 - "useToast"
Cohesion: 0.07
Nodes (84): CalendarGrid(), DAYS, getStatusColor(), MONTHS, CierreContableModal(), getCuentaId(), getDefaultMonthStart(), ESTRATEGIA_TABS (+76 more)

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

### Community 9 - "handleIncomingMessage"
Cohesion: 0.07
Nodes (48): mapLocalLlmIntentToCommandText(), getAccountingDb(), getExternalDb(), getUserEffectivePermissions(), handleIncomingMessage(), buildApprovalCardMarkup(), buildApprovalCardMessage(), canUserApproveFinancialOp() (+40 more)

### Community 10 - "getElSalvadorTodayYMD"
Cohesion: 0.09
Nodes (26): toDBDate(), toDisplayDate(), { authenticateToken, requirePermission }, { CHEQUE_APPROVAL_THRESHOLD_USD, createAndNotifyApprovalRequest }, chequeManagePerms, chequePrintPerms, chequeViewPerms, contadoPerms (+18 more)

### Community 11 - "ticketService.js"
Cohesion: 0.06
Nodes (68): acknowledgeResolution(), addTicketMessage(), AGY_MODEL_ALIASES, approveAndGeneratePlan(), autoTriageTicketsForAi(), AVAILABLE_AGY_MODELS, buildAgyPlanApprovalKeyboard(), buildAiPromptPackage() (+60 more)

### Community 12 - "react"
Cohesion: 0.04
Nodes (63): Regla obligatoria para NUEVAS pantallas (no opcional), Responsive / Mobile, CommandPalette(), TICKET_KEYWORDS, SipeBrandLogo(), PRIORITIES, QuickTicketModal(), TYPES (+55 more)

### Community 13 - "tier5_adversarial.e2e.js"
Cohesion: 0.04
Nodes (58): makeLargeString(), makeSizedValidPdfDataUrl(), makeSizedValidWebpDataUrl(), VALID_JPEG_BUFFER, VALID_PDF_BUFFER, VALID_PNG_BUFFER, VALID_WEBP_BUFFER, withMockBrowserDomForCompressor() (+50 more)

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
Cohesion: 0.05
Nodes (66): BASE_CONCEPTOS, buildSeedConceptos(), { CONCEPTOS_SUGERIDOS }, normalizeConceptDescription(), SEED_CONCEPTOS, ALLOWED_STATEMENT_MIMES, analyzeRegexAstForRedos(), applyClassificationRules() (+58 more)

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
Cohesion: 0.11
Nodes (17): { authenticateToken, requirePermission }, conceptosManagePerms, conceptosUsePerms, conceptosViewPerms, createConceptoSchema, express, { getDb, withTransaction }, idParamSchema (+9 more)

### Community 28 - "consultasCatalog.js"
Cohesion: 0.10
Nodes (26): { authenticateToken, requirePermission }, {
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
}, dbModule, { generateWithGeminiFallback }, getAccountingDb(), getExternalDb(), registerConsultasCierresRoutes(), { sendSafeError } (+18 more)

### Community 29 - "telegramTransportService.js"
Cohesion: 0.13
Nodes (29): formatMibotAttachmentCaption(), initTelegramBot(), answerCallbackQuery(), axios, dbModule, deleteTelegramWebhook(), detectDocumentMimeType(), detectImageMimeType() (+21 more)

### Community 30 - "ticketTelegramAgyService.js"
Cohesion: 0.15
Nodes (33): buildAgyReviewBranchName(), buildBranchReviewKeyboard(), buildCurrentKeyboardForTicket(), buildModelPickerKeyboard(), buildPlanApprovalKeyboard(), buildRetryExecutionKeyboard(), buildTicketActionKeyboard(), discardAgyReviewBranchOnServer() (+25 more)

### Community 31 - "consultasCxcRoutes.js"
Cohesion: 0.07
Nodes (48): { authenticateToken, requirePermission }, { cxcViewPerms }, dbModule, express, getAccountingDb(), { getElSalvadorTodayYMD }, requireAccountingPool(), router (+40 more)

### Community 32 - "businessGrowthAgyService.js"
Cohesion: 0.12
Nodes (35): applyFlexibleTextEdit(), autoBuildKnowledgeFromEcosystem(), calculatePMT(), dbModule, detectLocalAgyBinary(), emitCrecimientoAgySocket(), ensureCrecimientoSchema(), { execFileSync, spawn } (+27 more)

### Community 33 - "errorDiagnostics.js"
Cohesion: 0.14
Nodes (9): ErrorBoundary, clearErrorLogs(), copyDiagnosticToClipboard(), errorLogBuffer, generateDiagnosticReport(), getRecentErrorLogs(), recordApiError(), recordDiagnosticLog() (+1 more)

### Community 34 - "bancosP0Remediation.test.js"
Cohesion: 0.13
Nodes (11): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+3 more)

### Community 35 - "scripts"
Cohesion: 0.20
Nodes (9): name, private, scripts, build, build:all, deploy, lint, test (+1 more)

### Community 36 - "mibotNotifierService.js"
Cohesion: 0.09
Nodes (22): cron, crypto, dbModule, digestTableInitPromises, { escapeHtml }, FRECUENCIA_LABELS, fs, getEligibleSipeOnlyUsers() (+14 more)

### Community 37 - "handleSmartNaturalLanguageQuery"
Cohesion: 0.09
Nodes (77): formatStationDiscrepancyAuditMessage(), formatChequesVencidosMessage(), formatPendingReaperturasMessage(), handleCallbackQuery(), handleSmartNaturalLanguageQuery(), noReplyKeyboardFn(), formatControlPagosMessage(), formatPaymentLineItem() (+69 more)

### Community 38 - "telegramSentinelService.js"
Cohesion: 0.11
Nodes (26): { auditStationCloseoutsAndRemesas }, BANK_IN_APP_PERMS, BANK_SENTINEL_CATEGORY_LABELS, cron, dbModule, dispatchBankInAppNotifications(), ensuredSentinelPools, ensureSentinelSchema() (+18 more)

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

### Community 40 - "ref_node_fs"
Cohesion: 0.18
Nodes (11): bumpKeyVersion(), detachSubscriberFromEntry(), inFlightRequests, isAbortError(), keyVersions, prepareForcedRefetch(), readCacheEntry(), resolveCacheKeyTransitionState() (+3 more)

### Community 41 - "bancosIntegrityService.js"
Cohesion: 0.06
Nodes (64): createUnifiedMockDb(), {
    parseStrictDBDate,
    computeMovementFingerprint
}, handleCuentaResumen(), handleDesconciliarCruce(), diffCalendarDaysYmd(), AGING_BUCKETS_META, classifyCheckAging(), computeAccountLedgerKardex() (+56 more)

### Community 42 - "telegramAuditorService.js"
Cohesion: 0.14
Nodes (27): activeUsers, checkDatabasesHealth(), checkFeedbackMetrics(), clearErrors(), errorBuffer, formatDiagnosticsMessage(), getActiveUsersCount(), { getDb, getExternalDb } (+19 more)

### Community 43 - "conceptosPredictivosService.js"
Cohesion: 0.15
Nodes (22): ABBREVIATION_EXPANSIONS, buildReadableMotivo(), computeRecencyBonus(), computeSimilarityScore(), computeStatementMatchScore(), ENTITY_KEYWORDS, expandStatementTokens(), extractEntityTags() (+14 more)

### Community 44 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, axios, html2canvas, @iconify/react, jspdf, jspdf-autotable, konva, lucide-react (+7 more)

### Community 45 - "telegramMediaInsightsService.js"
Cohesion: 0.11
Nodes (22): BITMAP_FONT_5X7, buildExecutiveAudioScript(), CHART_PALETTE, crc32(), encodeRgbaToPng(), ensureWavBuffer(), {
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
Nodes (39): AI_SCHEMA_PERMS, authenticateAiRequest(), { authenticateToken, requirePermission, isAdminUser }, buildFallbackConsolidadoVentas(), cachedGraphifyStats, conversationalAiService, crypto, dbModule (+31 more)

### Community 55 - "Estándares del Backend - SIPE Admin"
Cohesion: 0.29
Nodes (6): 1. Estructura de Archivos, 2. Creación de Nuevos Módulos, 3. Manejo de Errores, 4. WebSockets, 5. Base de Datos Externa, Estándares del Backend - SIPE Admin

### Community 56 - "telegramBotService.js"
Cohesion: 0.03
Nodes (80): attemptSelfHealingCorrection(), {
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
} (+72 more)

### Community 57 - "Reglas de Git, Commits y Sincronización Remota"
Cohesion: 0.40
Nodes (4): 1. Verificación y Sincronización Previa a cualquier Push, 2. Commits Atómicos, 3. Mensajes de Commit Estrictamente en Español, Reglas de Git, Commits y Sincronización Remota

### Community 58 - "devDependencies"
Cohesion: 0.17
Nodes (12): devDependencies, eslint, eslint-plugin-react, eslint-plugin-react-hooks, eslint-plugin-react-refresh, @iconify-json/flat-color-icons, @iconify-json/fluent-color, @iconify-json/fluent-emoji-flat (+4 more)

### Community 60 - "finanzasTorreBloque1.test.js"
Cohesion: 0.15
Nodes (8): calculatePMT(), assert, express, http, jwt, path, { pathToFileURL }, test

### Community 61 - "sendSafeError"
Cohesion: 0.05
Nodes (34): handleSchemaContext(), { authenticateToken, requirePermission }, catalogosViewPerms, express, { getDb }, router, { sendSafeError }, ALLOWED_PUBLIC_HOSTS (+26 more)

### Community 62 - "cierreContable.js"
Cohesion: 0.11
Nodes (18): isPlainObject(), isValidCalendarDateString(), validateAndNormalizeField(), validateRequest(), { authenticateToken, requirePermission }, {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
}, cierreManagePerms, cierreViewPerms (+10 more)

### Community 63 - "migrate-bancos.js"
Cohesion: 0.12
Nodes (24): initDB(), { computeMovementFingerprint, round2 }, ensureMainSchema(), { getElSalvadorTodayYMD }, { initDB, getDb, getExternalDb, withTransaction, closeAllPools }, insertInBatches(), isValidCalendarDate(), migrateBanks() (+16 more)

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

### Community 67 - "requirePermission"
Cohesion: 0.08
Nodes (31): requirePermission(), authenticateSyncOrAdmin(), { authenticateToken, requirePermission }, buildSyncServicePrincipal(), COMPETENCIA_SYNC_PERMS, crypto, dbModule, express (+23 more)

### Community 68 - "getStoredUser"
Cohesion: 0.19
Nodes (17): hasRoutePermission(), getCategoryMeta(), CentroTutoriales(), getProgressStorageKey(), getTutorialGallery(), loadImageAsJpegDataUrl(), loadSavedProgress(), QUICK_SCENARIOS (+9 more)

### Community 69 - "Cheques.jsx"
Cohesion: 0.18
Nodes (21): CheckPdfService, DesignerService, Cheques(), formatSvDateTime(), getPeriodoDates(), getSvTodayYMD(), makeIdempotencyKey(), PERIOD_PRESETS (+13 more)

### Community 70 - "bancosM1B.test.js"
Cohesion: 0.11
Nodes (18): apiCall(), assert, { computeAccountReconciliationSummary }, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware } (+10 more)

### Community 71 - "localLlmFallbackService.js"
Cohesion: 0.18
Nodes (17): ALLOWED_LOCAL_INTENTS, ALLOWED_STATION_IDS, checkLocalLlmHealth(), classifyNaturalIntentWithLocalLlm(), convertGeminiContentsToOllamaMessages(), generateWithLocalLlm(), { getElSalvadorNowParts }, getLocalLlmConfig() (+9 more)

### Community 72 - "operationalRobustness.test.js"
Cohesion: 0.05
Nodes (39): assert, { closeExternalPools, closeAllPools }, { describe, it, afterEach }, fs, { getDateStr }, jwt, { JWT_SECRET }, path (+31 more)

### Community 74 - "dgehmService.js"
Cohesion: 0.20
Nodes (17): fetchLatestHistoryByStation(), getLatestCompetenciaRows(), hasValidCompetenciaPrice(), mergeLatestCompetenciaRows(), mergeSnapshotPreservingPrevious(), normStationKey(), PRICE_FIELDS, toNum() (+9 more)

### Community 75 - "MovimientosBancarios.jsx"
Cohesion: 0.05
Nodes (105): assert, CHECK_PDF_SERVICE_PATH, { describe, it, beforeEach, afterEach }, FRONTEND_PAGES_DIR, FRONTEND_UTILS_DIR, fs, path, CatalogoConceptosModal() (+97 more)

### Community 76 - "securityAndAuditFixes.test.js"
Cohesion: 0.08
Nodes (32): checkPortalStatus(), cleanupStaleBrowserLocks(), fs, { getDb, withRetry }, getPortalCredentials(), isTransientPuppeteerError(), launchBrowser(), normalizeEstacion() (+24 more)

### Community 77 - "db.js"
Cohesion: 0.07
Nodes (28): closeAllPools(), closeExternalPools(), configCache, dbConfig, dotenv, externalPools, fetchCachedExternalConfig(), { generateAgentToken } (+20 more)

### Community 78 - "getDateStr"
Cohesion: 0.14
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
Cohesion: 0.26
Nodes (16): ThemeModal(), ThemeContext, ThemeProvider(), useTheme(), ConfiguracionTema(), ACCENT_PRESETS, adjustBrightness(), applyCustomThemeCSS() (+8 more)

### Community 83 - "fix_inverted_legacy_movimientos.js"
Cohesion: 0.12
Nodes (24): buildBackupTableName(), buildDbConfigFromEnv(), buildRollbackSql(), buildSqlFilters(), classifyMovementForSignFix(), DEFAULT_INFLOW_CODES, DEFAULT_OUTFLOW_CODES, main() (+16 more)

### Community 84 - "sysSaasService.js"
Cohesion: 0.14
Nodes (26): withRetry(), buildAndelsaCarteraSql(), clearSaasCache(), { getAccountingDb, getExternalDb, withRetry }, getAndelsaCostos(), getAndelsaCuentasPorCobrar(), getAndelsaFinanzasResumen(), getAndelsaInventarios() (+18 more)

### Community 85 - "tareasAttachments.test.js"
Cohesion: 0.10
Nodes (18): assert, axios, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http (+10 more)

### Community 86 - "conversationalAiService.js"
Cohesion: 0.13
Nodes (22): appendToHistory(), askConversationalAgent(), cleanExpiredSessions(), clearConversation(), consultasModule, conversationHistory, dbModule, getActiveConversationsCount() (+14 more)

### Community 87 - "tasks.js"
Cohesion: 0.10
Nodes (21): { authenticateToken, requirePermission, isAdminUser }, canAccessTask(), canModifyAttachment(), createAndEmitNotification(), dbModule, {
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
}, ensureTaskAttachmentsTable(), express (+13 more)

### Community 88 - "telegramAgentSentinelCD.test.js"
Cohesion: 0.12
Nodes (16): clearLiveContextCache(), clearGeminiModelCooldowns(), {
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
} (+8 more)

### Community 89 - "telegram.js"
Cohesion: 0.05
Nodes (26): {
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
}, { getDb, getExternalDb } (+18 more)

### Community 90 - "FinanzasPrestamos.jsx"
Cohesion: 0.19
Nodes (27): SafeMarkdownView(), FinanzasAsesor(), FinanzasCalculadora(), FinanzasInversiones(), FinanzasPrestamos(), formatLocalYMD(), calculateBCRatio(), calculateDiscountedPayback() (+19 more)

### Community 91 - "AGENTS.md"
Cohesion: 0.07
Nodes (26): 1. Arquitectura de Dos Servidores y Cero Afectación a Producción, 2. Integración con Graphify (`Graphify-Labs/graphify`), 3. Grupo de Subagentes Especializados, 4. Nuevas Funciones y Endpoints en Backend (API Gateway para Agentes IA), 5. Nuevas Pantallas Proyectadas en Frontend (SIPE Admin), 6. Catálogo de Actividades Automatizadas en n8n y Servidor de Automatizaciones, Bitácora (Audit Log), Commands (+18 more)

### Community 92 - "telegramGeminiService.js"
Cohesion: 0.14
Nodes (30): analyzePaymentReceiptWithAI(), analyzeTelegramImageReceipt(), askGeminiAssistant(), dbModule, ensuredTelegramSchemaPools, ensureTelegramConfigSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, generateWithGeminiFallback() (+22 more)

### Community 93 - "consultas.js"
Cohesion: 0.09
Nodes (40): { authenticateToken, requirePermission }, { buildLatestPortalCostsMap, resolveFuelCostBreakdown }, dbModule, express, generarAnalisisDescuadre(), getAccountingDb(), getConsolidadoVentasData(), getCortesTiendaData() (+32 more)

### Community 94 - "Modal"
Cohesion: 0.09
Nodes (47): EMPTY_FORM, TIPO_BADGE_META, buildSourceBadge(), ConceptoAutocomplete(), HighlightedText(), normalizeSignoParam(), parsePositiveInt(), SOURCE_BADGE_STYLES (+39 more)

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
Cohesion: 0.17
Nodes (23): normalizeMovementDirection(), buildPrePartidasPreview(), buildPrePartidasPreviewInternal(), contabilizarPrePartida(), createServiceError(), findSuggestedCodCtaFromCatalogo(), findSuggestedCodCtaFromRules(), generateCorrelativeNumPartida() (+15 more)

### Community 98 - "ref_node_assert"
Cohesion: 0.05
Nodes (21): assert, { describe, it }, assert, { describe, it }, assert, { describe, it }, alertsBroadcastService, assert (+13 more)

### Community 99 - "webExplorer.js"
Cohesion: 0.10
Nodes (30): ALLOWED_SELF_HOSTS, assertPublicHostDns(), { authenticateToken, isAdminUser }, BLOCKED_FILE_EXTENSIONS, BLOCKED_HOSTNAMES, {
    checkRemoteBrowserHealth,
    fetchRemoteDownload,
    getUserRemoteSession
}, crypto, DOWNLOAD_EXTENSIONS (+22 more)

### Community 100 - "getDb"
Cohesion: 0.18
Nodes (23): getDb(), buildEnterpriseGrowthSnapshot(), dbModule, runInitialServiceSeeds(), { seedInitialPortalOrders }, { seedSolarEnergyData }, seedInitialPortalOrders(), calcularRegistroDiarioAnalitico() (+15 more)

### Community 101 - "operationalAuditService.js"
Cohesion: 0.16
Nodes (20): formatYMD(), { branchToEmpId, formatYMD, normalizeSaasBranchId }, { buildMonthLikePatterns, parseBankDateDmyToIso }, dbModule, getAccountingDb(), getAuditoriaDineroEnTransito(), getDb(), { getElSalvadorTodayYMD, addDaysYMD } (+12 more)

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

### Community 107 - "migrationRunner.js"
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

### Community 112 - "conceptosPredictivos.test.js"
Cohesion: 0.16
Nodes (19): validateAndNormalizeReglaPayload(), validateClassificationRulePattern(), matchClassificationRule(), createConcepto(), deactivateConcepto(), getNextCodigo(), listConceptos(), normalizeConceptText() (+11 more)

### Community 113 - "admTicketsValidation.test.js"
Cohesion: 0.13
Nodes (24): assert, dbModule, { describe, it, afterEach }, {
    extractInvoiceFuelCosts,
    buildLatestPortalCostsMap,
    resolveFuelCostBreakdown
}, { getHomeResumenInteligente }, path, { pathToFileURL }, buildBreakdownFromBase() (+16 more)

### Community 114 - "middleware/auth.js"
Cohesion: 0.03
Nodes (72): getDbIfReady(), authenticateToken(), deletedUsers, fetchLiveUserAuthState(), invalidateRoleAuthCache(), invalidateUserAuthCache(), isAdminUser(), isUserRevoked() (+64 more)

### Community 115 - "deploy.js"
Cohesion: 0.25
Nodes (6): { execSync }, path, parts, pkg, pkgPath, { readFileSync }

### Community 116 - "telegramTextAndDates.js"
Cohesion: 0.09
Nodes (34): { auditStationCloseoutsAndRemesas }, broadcastCustomAlert(), broadcastDiscrepancyAlerts(), dbModule, {
    escapeHtml,
    moneyFmt,
    numFmt,
    toDisplayDate,
    getDateStr,
    parseUserDate,
    resolveStationId
}, fetchAuthorizedAlertUsers(), formatDiscrepancyAlertMessage(), { getConsolidadoVentas } (+26 more)

### Community 117 - "remote-browser/package.json"
Cohesion: 0.12
Nodes (16): playwright-core, dependencies, dotenv, express, playwright-core, ws, description, dotenv (+8 more)

### Community 118 - "telegramProductivityService.js"
Cohesion: 0.06
Nodes (91): getElSalvadorNowSql(), getRealtimeIo(), canUserManageControlPagos(), crypto, dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    normalizeText,
    shiftDate,
    SPANISH_MONTH_NAMES
}, formatCumpleanosMessage(), { formatShortDM } (+83 more)

### Community 119 - "read_and_send_dgehm.js"
Cohesion: 0.30
Nodes (14): cleanNum(), formatIsoToDgehmDate(), httpRequest(), https, loadMysql2(), main(), matchStations(), normExact() (+6 more)

### Community 120 - "telegramReceiptPaymentService.js"
Cohesion: 0.18
Nodes (15): applyReceiptDraftToVencimiento(), buildReceiptDraftInlineMarkup(), { canUserManageControlPagos }, clearPendingReceiptPayments(), crypto, dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr,
    normalizeText
}, extractSignificantTokens() (+7 more)

### Community 121 - "salesHourlyService.js"
Cohesion: 0.21
Nodes (17): getAccountingDb(), compilarAnalisisHoras(), generarFallbackAnaliticoHoras(), { getAccountingDb, withRetry }, getFranjaCategoria(), getFranjaLabel(), getHorasPicoRango(), getHorasPicoVentas() (+9 more)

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
Nodes (23): {
    auditStationCloseoutsAndRemesas,
    runStationDiscrepancyAlertCheck
}, { authenticateToken, requirePermission }, express, { generateExecutiveReportPdf }, {
    getAuditoriaDineroEnTransito,
    getHomeResumenInteligente,
    buildWeeklyExecutiveDossierPayload
}, { getFlashEjecutivo, enviarFlashPorEmail }, { getFlujoCajaProyectado }, { getRentabilidadPorEstacion, getElasticidadPreciosCompetencia } (+15 more)

### Community 125 - "controlPagosCapturas.test.js"
Cohesion: 0.12
Nodes (13): assert, dbModule, { describe, it, before, after, beforeEach }, express, fs, { guardProtectedUploadsMiddleware }, http, jwt (+5 more)

### Community 126 - "consultasAnticiposRoutes.js"
Cohesion: 0.13
Nodes (13): { anticiposViewPerms }, { authenticateToken, requirePermission }, dbModule, express, getAccountingDb(), {
    getAnticiposCatalogs,
    getAnticiposBalancesReport,
    getAnticiposCustomerMovements
}, { getElSalvadorTodayYMD }, requireAccountingPool() (+5 more)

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
Cohesion: 0.19
Nodes (18): blobToBase64(), clampRemoteViewport(), createInnerTab(), ExploradorWeb(), getDomainLabel(), PRESET_BOOKMARKS, SPECIAL_REMOTE_KEYS, triggerBrowserSave() (+10 more)

### Community 132 - "telegramBankActionsService.js"
Cohesion: 0.27
Nodes (13): canUserApproveBankReapertura(), cLabel(), dbModule, {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
}, getChequesVencidosData(), getDb(), getPendingReaperturasData(), { getRealtimeIo } (+5 more)

### Community 133 - "telegramAlerts.test.js"
Cohesion: 0.15
Nodes (7): assert, axios, { describe, it, beforeEach, afterEach }, {
    formatDiscrepancyAlertMessage,
    broadcastDiscrepancyAlerts,
    broadcastCustomAlert
}, jwt, { JWT_SECRET }, telegramRouter

### Community 134 - "WorkspaceTabViewport.jsx"
Cohesion: 0.29
Nodes (7): LoadingFallback(), SplitPaneFrame(), SplitScreenPicker(), WorkspaceTabViewport(), getRouteElement(), TabActivityContext, TabActivityProvider()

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

### Community 139 - "architectureAndContracts.test.js"
Cohesion: 0.25
Nodes (7): assert, BACKEND_ROOT, collectJsFiles(), { describe, it }, dfs(), fs, path

### Community 140 - "telegramVoice.test.js"
Cohesion: 0.25
Nodes (3): assert, { describe, it }, {
    sanitizeAudioMimeType,
    sanitizeGeminiApiKey,
    getGeminiApiKey,
    transcribeTelegramVoice
}

### Community 141 - "integracionMysqlCore.test.js"
Cohesion: 0.29
Nodes (6): assert, {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
}, { describe, it, after }, {
    ensureRecordatoriosPagosTables,
    getNativeConsolidationStatus
}, { initDB, getDb, withTransaction, closeAllPools }, path

### Community 142 - "ticketDiagnostics.js"
Cohesion: 0.53
Nodes (5): initTicketDiagnosticsCollector(), pushBounded(), recordNetworkErrorForTicket(), safeStringify(), state

### Community 143 - "ref_express"
Cohesion: 0.03
Nodes (55): { authenticateToken, requirePermission }, bitacoraPerms, express, { getDb }, router, { sendSafeError }, aiRouter, assert (+47 more)

### Community 144 - "WorkspaceTabsBar.jsx"
Cohesion: 0.80
Nodes (3): TabBarOptionsMenu(), TabContextMenu(), WorkspaceTabsBar()

### Community 147 - "processMorningAgendaDigest"
Cohesion: 0.25
Nodes (11): emitMibotSystemNotifications(), ensureMibotDigestTable(), formatDateOnlyDMY(), formatMibotPersonalMessage(), formatMoney(), formatUserPersonalMibotInbox(), getDb(), getExternalDb() (+3 more)

### Community 148 - "operationalIntelligenceV2.test.js"
Cohesion: 0.11
Nodes (22): OFFICIAL_ESTACIONES, saasBranchMap, { branchToEmpId, saasBranchMap, OFFICIAL_ESTACIONES }, dbModule, getAccountingDb(), getDb(), getElasticidadPreciosCompetencia(), { getElSalvadorTodayYMD, addDaysYMD } (+14 more)

### Community 149 - "Toast.jsx"
Cohesion: 0.06
Nodes (49): Frontend Conventions, 4. Modales de Creación y Edición de Registros, Reglas para Formularios:, App(), DashboardLayout, Login, PermissionRoute(), ProtectedRoute() (+41 more)

### Community 150 - "ssrfGuard.js"
Cohesion: 0.31
Nodes (6): assertUrlSafeToVisit(), assertPublicHostDns(), BLOCKED_HOSTNAMES, isPrivateIpAddress(), net, validatePublicWebUrl()

### Community 151 - "createMibotProgramacion"
Cohesion: 0.29
Nodes (10): getExternalDb(), scheduleMibotForTask(), buildMibotInlineKeyboard(), checkLinkedPaymentStatus(), createMibotProgramacion(), dispatchMibotProgramacion(), getEligibleMibotRecipients(), loadTaskMediaForMibot() (+2 more)

### Community 152 - "useWorkspaceTabShortcuts.js"
Cohesion: 0.83
Nodes (3): hasBlockingDialogOpen(), isTypingTarget(), useWorkspaceTabShortcuts()

### Community 153 - "notifications.js"
Cohesion: 0.25
Nodes (7): { authenticateToken }, express, { getDb }, router, { sendSafeError }, { setRealtimeIo }, setRealtimeIo()

### Community 154 - "telegramSecurity.test.js"
Cohesion: 0.31
Nodes (6): autoLogMiddleware(), { getDb }, logAction(), sanitizeData(), assert, { describe, it }

### Community 155 - "getDb"
Cohesion: 0.67
Nodes (3): getDb(), getGraphifyStatsSafe(), handleAgentsControlCenter()

### Community 156 - "mibotNotifier.test.js"
Cohesion: 0.17
Nodes (13): addMinutesToSvSql(), computeNextScheduleSql(), dbDatetimeToSvSql(), formatDisplayDateTimeSv(), getActiveMibotCountsByVencimientos(), getActiveMibotSummaryByTaskIds(), handleMibotCallbackQuery(), normalizeScheduleDatetime() (+5 more)

### Community 158 - "agregar_nuevo_modulo.md"
Cohesion: 0.50
Nodes (3): 1. Definir el Módulo en `navigation.js`, 2. ¡CRÍTICO! Registrar en `allNavCategories`, 3. Registrar las Rutas en `App.jsx`

### Community 160 - "stationDiscrepancyAuditService.js"
Cohesion: 0.15
Nodes (21): auditStationCloseoutsAndRemesas(), buildAlertEntriesFromAudit(), cron, dbModule, ensuredAuditPools, ensureDiscrepancyAlertSchema(), {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr,
    shiftDate
}, extractDeclaredTotalFromComment() (+13 more)

### Community 162 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, build, bump, dev, lint, preview, test

### Community 163 - "mibotNluAndSchedule.test.js"
Cohesion: 0.15
Nodes (15): canActorModifyProgramacion(), cancelMibotProgramacion(), ensureMibotSchema(), getLatestEditableMibotProgramacionForUser(), getMibotProgramacionById(), hydrateProgramacionRow(), listMibotProgramaciones(), rescheduleMibotProgramacion() (+7 more)

### Community 165 - "ColorIcon.jsx"
Cohesion: 0.33
Nodes (4): createColorIcon(), ICON_ALIASES, bundledCollections, @iconify/react

## Knowledge Gaps
- **28 isolated node(s):** `axios`, `axios-cookiejar-support`, `dotenv`, `express`, `tough-cookie` (+23 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 2067 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `lazyPages.js`, `frontend/package.json`, `ExploradorWeb.jsx`, `useToast`, `WorkspaceTabViewport.jsx`, `WorkspaceTabsBar.jsx`, `Toast.jsx`, `useWorkspaceTabShortcuts.js`, `errorDiagnostics.js`, `ColorIcon.jsx`, `ref_node_fs`, `DashboardLayout.jsx`, `getStoredUser`, `Cheques.jsx`, `MovimientosBancarios.jsx`, `themeUtils.js`, `FinanzasPrestamos.jsx`, `Modal`, `ConsultaPedidos.jsx`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `useToast()` (e.g. with `Frontend Conventions` and `Regla obligatoria para NUEVAS pantallas (no opcional)`) actually correct?**
  _`useToast()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `axios`, `axios-cookiejar-support`, `dotenv` to the rest of the system?**
  _28 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `telegramImprovementsAB.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0967741935483871 - nodes in this community are weakly interconnected._
- **Why does `jsonwebtoken` connect `ref_express` to `e2eHarness.helper.js`, `bancosP0Remediation.test.js`, `backend/server.js`, `telegramAlerts.test.js`, `bancosM1B.test.js`, `operationalRobustness.test.js`, `bancosIntegrityService.js`, `bancosBloquesABC.test.js`, `middleware/auth.js`, `backend/package.json`, `tareasAttachments.test.js`, `bankStatementParserService.js`, `finanzasTorreBloque1.test.js`, `controlPagosCapturas.test.js`?**
  _High betweenness centrality (0.016) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `handleSmartNaturalLanguageQuery()` (e.g. with `telegramBotService.js` and `noReplyKeyboardFn()`) actually correct?**
  _`handleSmartNaturalLanguageQuery()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `lazyPages.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05541346973572037 - nodes in this community are weakly interconnected._