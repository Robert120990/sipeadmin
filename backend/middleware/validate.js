const ISO_DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isPlainObject(val) {
    return val !== null && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date);
}

function isValidCalendarDateString(str) {
    if (ISO_DATE_ONLY_RE.test(str)) {
        const [y, m, d] = str.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d));
        return dt.getUTCFullYear() === y && (dt.getUTCMonth() + 1) === m && dt.getUTCDate() === d;
    }
    const parsed = Date.parse(str);
    return Number.isFinite(parsed);
}

function validateAndNormalizeField(location, field, rawValue, rule = {}) {
    let value = rawValue;

    if (value === undefined) {
        if (rule.default !== undefined) {
            value = typeof rule.default === 'function' ? rule.default() : rule.default;
        } else if (rule.required) {
            return {
                ok: false,
                error: { location, field, message: `El campo '${field}' es requerido` }
            };
        } else {
            return { ok: true, value: undefined, skipSet: true };
        }
    }

    if (value === null) {
        if (rule.nullable) {
            return { ok: true, value: null };
        }
        return {
            ok: false,
            error: {
                location,
                field,
                message: rule.required
                    ? `El campo '${field}' es requerido`
                    : `El campo '${field}' no puede ser nulo`
            }
        };
    }

    const type = rule.type || 'string';

    if (type === 'string') {
        if (typeof value !== 'string') {
            return {
                ok: false,
                error: { location, field, message: `El campo '${field}' debe ser una cadena de texto` }
            };
        }
        if (rule.trim) {
            value = value.trim();
        }
        if (rule.required && value.length === 0) {
            return {
                ok: false,
                error: { location, field, message: `El campo '${field}' es requerido` }
            };
        }
        const minLen = rule.minLength !== undefined ? rule.minLength : rule.min;
        const maxLen = rule.maxLength !== undefined ? rule.maxLength : rule.max;
        if (minLen !== undefined && value.length < minLen) {
            return {
                ok: false,
                error: { location, field, message: `El campo '${field}' debe tener al menos ${minLen} caracteres` }
            };
        }
        if (maxLen !== undefined && value.length > maxLen) {
            return {
                ok: false,
                error: { location, field, message: `El campo '${field}' no debe exceder ${maxLen} caracteres` }
            };
        }
        return { ok: true, value };
    }

    if (type === 'number' || type === 'integer') {
        let num;
        if (typeof value === 'number') {
            num = value;
        } else if (typeof value === 'string') {
            const trimmed = value.trim();
            if (trimmed === '') {
                return {
                    ok: false,
                    error: {
                        location,
                        field,
                        message: rule.required
                            ? `El campo '${field}' es requerido`
                            : `El campo '${field}' debe ser numérico`
                    }
                };
            }
            num = Number(trimmed);
        } else {
            return {
                ok: false,
                error: { location, field, message: `El campo '${field}' debe ser numérico` }
            };
        }

        if (!Number.isFinite(num)) {
            return {
                ok: false,
                error: { location, field, message: `El campo '${field}' debe ser un número válido` }
            };
        }
        if (type === 'integer' && !Number.isInteger(num)) {
            return {
                ok: false,
                error: { location, field, message: `El campo '${field}' debe ser un número entero` }
            };
        }
        if (rule.min !== undefined && num < rule.min) {
            return {
                ok: false,
                error: { location, field, message: `El campo '${field}' debe ser mayor o igual a ${rule.min}` }
            };
        }
        if (rule.max !== undefined && num > rule.max) {
            return {
                ok: false,
                error: { location, field, message: `El campo '${field}' debe ser menor o igual a ${rule.max}` }
            };
        }
        return { ok: true, value: num };
    }

    if (type === 'boolean') {
        if (typeof value === 'boolean') {
            return { ok: true, value };
        }
        if (typeof value === 'string') {
            const lower = value.trim().toLowerCase();
            if (lower === 'true' || lower === '1') return { ok: true, value: true };
            if (lower === 'false' || lower === '0') return { ok: true, value: false };
        }
        if (value === 1) return { ok: true, value: true };
        if (value === 0) return { ok: true, value: false };
        return {
            ok: false,
            error: { location, field, message: `El campo '${field}' debe ser booleano` }
        };
    }

    if (type === 'date') {
        if (value instanceof Date) {
            if (Number.isNaN(value.getTime())) {
                return {
                    ok: false,
                    error: { location, field, message: `El campo '${field}' debe ser una fecha válida` }
                };
            }
            return { ok: true, value };
        }
        if (typeof value === 'string') {
            const trimmed = rule.trim !== false ? value.trim() : value;
            if (!trimmed) {
                return {
                    ok: false,
                    error: {
                        location,
                        field,
                        message: rule.required
                            ? `El campo '${field}' es requerido`
                            : `El campo '${field}' debe ser una fecha válida`
                    }
                };
            }
            if (!isValidCalendarDateString(trimmed)) {
                return {
                    ok: false,
                    error: { location, field, message: `El campo '${field}' debe ser una fecha válida` }
                };
            }
            return { ok: true, value: trimmed };
        }
        return {
            ok: false,
            error: { location, field, message: `El campo '${field}' debe ser una fecha válida` }
        };
    }

    if (type === 'enum') {
        if (typeof value === 'string' && rule.trim) {
            value = value.trim();
        }
        const allowed = Array.isArray(rule.values) ? rule.values : [];
        if (!allowed.includes(value)) {
            return {
                ok: false,
                error: {
                    location,
                    field,
                    message: `El campo '${field}' debe ser uno de: ${allowed.join(', ')}`
                }
            };
        }
        return { ok: true, value };
    }

    if (type === 'array') {
        if (!Array.isArray(value)) {
            return {
                ok: false,
                error: { location, field, message: `El campo '${field}' debe ser un arreglo` }
            };
        }
        if (rule.required && value.length === 0) {
            return {
                ok: false,
                error: { location, field, message: `El campo '${field}' debe contener al menos un elemento` }
            };
        }
        if (rule.min !== undefined && value.length < rule.min) {
            return {
                ok: false,
                error: { location, field, message: `El campo '${field}' debe tener al menos ${rule.min} elementos` }
            };
        }
        if (rule.max !== undefined && value.length > rule.max) {
            return {
                ok: false,
                error: { location, field, message: `El campo '${field}' no debe exceder ${rule.max} elementos` }
            };
        }
        return { ok: true, value };
    }

    if (type === 'object') {
        if (!isPlainObject(value)) {
            return {
                ok: false,
                error: { location, field, message: `El campo '${field}' debe ser un objeto válido` }
            };
        }
        return { ok: true, value };
    }

    return { ok: true, value };
}

/**
 * Middleware declarativo para validar `req.body`, `req.query` y `req.params`.
 */
function validateRequest(schema = {}) {
    const sections = ['params', 'query', 'body'].filter(
        (key) => schema[key] && typeof schema[key] === 'object'
    );

    return (req, res, next) => {
        const details = [];

        for (const section of sections) {
            const rules = schema[section];
            if (!req[section] || typeof req[section] !== 'object') {
                req[section] = {};
            }

            for (const [field, rule] of Object.entries(rules)) {
                const result = validateAndNormalizeField(section, field, req[section][field], rule || {});
                if (!result.ok) {
                    details.push(result.error);
                } else if (!result.skipSet) {
                    req[section][field] = result.value;
                }
            }
        }

        if (details.length > 0) {
            return res.status(400).json({
                error: 'Validación fallida',
                details
            });
        }

        return next();
    };
}

module.exports = {
    validateRequest,
    validateAndNormalizeField
};
