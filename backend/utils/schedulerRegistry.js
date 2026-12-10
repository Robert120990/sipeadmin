const registry = new Map();

function cloneEntry(entry) {
    return {
        name: entry.name,
        status: entry.status,
        cronExpression: entry.cronExpression,
        timezone: entry.timezone,
        registeredAt: entry.registeredAt,
        stoppedAt: entry.stoppedAt,
        runCount: entry.runCount,
        errorCount: entry.errorCount,
        lastRunAt: entry.lastRunAt,
        lastSuccessAt: entry.lastSuccessAt,
        lastErrorAt: entry.lastErrorAt,
        lastDurationMs: entry.lastDurationMs,
        lastError: entry.lastError,
        lastDetails: entry.lastDetails ? { ...entry.lastDetails } : null,
        meta: { ...entry.meta }
    };
}

/**
 * Registra o actualiza un scheduler en el inventario en memoria.
 */
function registerScheduler(name, meta = {}) {
    if (!name || typeof name !== 'string') return null;
    const nowIso = new Date().toISOString();
    const existing = registry.get(name);
    const {
        status = 'running',
        cronExpression = null,
        timezone = null,
        ...restMeta
    } = meta || {};

    const entry = existing
        ? {
            ...existing,
            status,
            cronExpression: cronExpression !== null ? cronExpression : existing.cronExpression,
            timezone: timezone !== null ? timezone : existing.timezone,
            stoppedAt: status === 'stopped' ? nowIso : null,
            meta: { ...existing.meta, ...restMeta }
        }
        : {
            name,
            status,
            cronExpression,
            timezone,
            registeredAt: nowIso,
            stoppedAt: status === 'stopped' ? nowIso : null,
            runCount: 0,
            errorCount: 0,
            lastRunAt: null,
            lastSuccessAt: null,
            lastErrorAt: null,
            lastDurationMs: null,
            lastError: null,
            lastDetails: null,
            meta: { ...restMeta }
        };

    registry.set(name, entry);
    return cloneEntry(entry);
}

/**
 * Registra el resultado de una ejecución del scheduler.
 */
function recordSchedulerRun(name, { ok = true, durationMs = 0, error = null, details = null } = {}) {
    if (!name || typeof name !== 'string') return null;
    if (!registry.has(name)) {
        registerScheduler(name, { status: 'running' });
    }
    const entry = registry.get(name);
    const nowIso = new Date().toISOString();

    entry.runCount += 1;
    entry.lastRunAt = nowIso;
    entry.lastDurationMs = Number.isFinite(Number(durationMs)) ? Number(durationMs) : 0;

    if (ok) {
        entry.lastSuccessAt = nowIso;
        entry.lastError = null;
    } else {
        entry.errorCount += 1;
        entry.lastErrorAt = nowIso;
        entry.lastError = error instanceof Error
            ? error.message
            : (error ? String(error) : 'Error desconocido');
    }

    entry.lastDetails = details && typeof details === 'object' ? { ...details } : null;
    return cloneEntry(entry);
}

/**
 * Marca un scheduler como detenido limpiamente.
 */
function markSchedulerStopped(name) {
    if (!name || typeof name !== 'string') return null;
    if (!registry.has(name)) {
        return registerScheduler(name, { status: 'stopped' });
    }
    const entry = registry.get(name);
    entry.status = 'stopped';
    entry.stoppedAt = new Date().toISOString();
    return cloneEntry(entry);
}

/**
 * Retorna una instantánea segura del estado de todos los schedulers registrados.
 */
function getSchedulerSnapshot() {
    const schedulers = {};
    let activeCount = 0;
    let stoppedCount = 0;

    for (const [name, entry] of registry.entries()) {
        schedulers[name] = cloneEntry(entry);
        if (entry.status === 'running' || entry.status === 'registered') {
            activeCount += 1;
        } else if (entry.status === 'stopped') {
            stoppedCount += 1;
        }
    }

    return {
        total: registry.size,
        activeCount,
        stoppedCount,
        schedulers
    };
}

/**
 * Limpia el registro en memoria (solo para pruebas).
 */
function resetSchedulerRegistry() {
    registry.clear();
}

module.exports = {
    registerScheduler,
    recordSchedulerRun,
    markSchedulerStopped,
    getSchedulerSnapshot,
    resetSchedulerRegistry
};
