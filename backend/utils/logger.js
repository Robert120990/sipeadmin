const crypto = require('crypto');

const SLOW_REQUEST_MS = 500;

const LOG_LEVELS = {
    silent: -1,
    error: 0,
    warn: 1,
    info: 2,
    debug: 3
};

const SENSITIVE_KEY_PATTERN = /(password|passwd|pwd|authorization|secret|api[-_]?key|apikey|jwt|cookie|private[-_]?key|credential)/i;
const SENSITIVE_TOKEN_PATTERN = /(^|[_-])token$|Token$/;

function isSensitiveKey(key) {
    if (typeof key !== 'string') return false;
    return SENSITIVE_KEY_PATTERN.test(key) || SENSITIVE_TOKEN_PATTERN.test(key);
}

/**
 * Enmascara recursivamente claves sensibles en objetos, arreglos y errores
 * preservando protección contra referencias circulares.
 */
function redactSensitive(value, seen = new WeakSet()) {
    if (value === null || value === undefined) return value;
    if (typeof value !== 'object') return value;
    if (value instanceof Date) return value.toISOString();

    if (seen.has(value)) {
        return '[Circular]';
    }
    seen.add(value);

    if (value instanceof Error) {
        const errOut = {
            name: value.name || 'Error',
            message: value.message || ''
        };
        if (value.code !== undefined) errOut.code = value.code;
        if (value.status !== undefined) errOut.status = value.status;
        if (value.stack) errOut.stack = value.stack;
        for (const [k, v] of Object.entries(value)) {
            errOut[k] = isSensitiveKey(k) ? '[REDACTED]' : redactSensitive(v, seen);
        }
        return errOut;
    }

    if (Array.isArray(value)) {
        return value.map((item) => redactSensitive(item, seen));
    }

    const sanitized = {};
    for (const [k, v] of Object.entries(value)) {
        if (isSensitiveKey(k)) {
            sanitized[k] = '[REDACTED]';
        } else {
            sanitized[k] = redactSensitive(v, seen);
        }
    }
    return sanitized;
}

function resolveLevelValue(levelName) {
    const normalized = String(levelName || process.env.LOG_LEVEL || 'info').trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(LOG_LEVELS, normalized)
        ? LOG_LEVELS[normalized]
        : LOG_LEVELS.info;
}

function defaultWrite(level, serialized) {
    if (level === 'error') {
        console.error(serialized);
    } else if (level === 'warn') {
        console.warn(serialized);
    } else {
        console.log(serialized);
    }
}

/**
 * Crea un logger estructurado en formato JSON sin dependencias externas.
 */
function createLogger(defaultContext = {}, options = {}) {
    const sink = typeof options.sink === 'function' ? options.sink : defaultWrite;

    const emit = (level, message, meta = {}) => {
        const minLevel = options.level !== undefined
            ? resolveLevelValue(options.level)
            : resolveLevelValue();
        const currentLevel = LOG_LEVELS[level];
        if (currentLevel === undefined || minLevel < currentLevel) {
            return null;
        }

        const safeMeta = meta && typeof meta === 'object' && !Array.isArray(meta)
            ? meta
            : (meta !== undefined ? { data: meta } : {});

        const merged = redactSensitive({
            ...defaultContext,
            ...safeMeta
        });

        const entry = {
            timestamp: new Date().toISOString(),
            level,
            message: String(message || ''),
            ...merged
        };

        let serialized;
        try {
            serialized = JSON.stringify(entry);
        } catch (_) {
            serialized = JSON.stringify({
                timestamp: entry.timestamp,
                level,
                message: entry.message,
                serializationError: true
            });
        }

        sink(level, serialized, entry);
        return entry;
    };

    return {
        error: (message, meta) => emit('error', message, meta),
        warn: (message, meta) => emit('warn', message, meta),
        info: (message, meta) => emit('info', message, meta),
        debug: (message, meta) => emit('debug', message, meta),
        child: (extraContext = {}) => createLogger(
            { ...defaultContext, ...(extraContext || {}) },
            options
        )
    };
}

const logger = createLogger({ service: 'sipe-backend' });

/**
 * Middleware Express para correlacionar `req.id`, adjuntar `req.log`
 * y registrar automáticamente errores (>=500) y respuestas lentas (>SLOW_REQUEST_MS).
 */
function createRequestLogger(options = {}) {
    const slowMs = Number.isFinite(Number(options.slowMs))
        ? Number(options.slowMs)
        : SLOW_REQUEST_MS;
    const baseLogger = options.logger || logger;
    const logAll = Boolean(options.logAll);

    return (req, res, next) => {
        if (!req.id) {
            const incomingId = typeof req.headers?.['x-request-id'] === 'string'
                ? req.headers['x-request-id'].trim()
                : '';
            req.id = /^[a-zA-Z0-9._-]{1,64}$/.test(incomingId) ? incomingId : crypto.randomUUID();
            if (res && typeof res.setHeader === 'function') {
                res.setHeader('X-Request-Id', req.id);
            }
        }

        req.log = baseLogger.child({ requestId: req.id });
        const startNs = process.hrtime.bigint();

        if (res && typeof res.on === 'function') {
            res.on('finish', () => {
                const durationMs = Math.round((Number(process.hrtime.bigint() - startNs) / 1e6) * 100) / 100;
                const meta = {
                    requestId: req.id,
                    method: req.method,
                    path: req.originalUrl || req.url,
                    statusCode: res.statusCode,
                    durationMs,
                    userId: req.user?.id || null
                };

                if (res.statusCode >= 500) {
                    req.log.error('HTTP request error', meta);
                } else if (durationMs > slowMs) {
                    req.log.warn('Slow HTTP request', meta);
                } else if (logAll) {
                    req.log.info('HTTP request completed', meta);
                }
            });
        }

        next();
    };
}

module.exports = {
    SLOW_REQUEST_MS,
    LOG_LEVELS,
    redactSensitive,
    createLogger,
    createRequestLogger,
    logger
};
