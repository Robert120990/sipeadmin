/**
 * Utilidades seguras de autenticación y sesión local.
 * Evita excepciones de render o pantallas en blanco por valores corruptos en localStorage.
 */

export const getStoredUser = () => {
    try {
        const item = localStorage.getItem('user');
        if (!item || item === 'undefined' || item === 'null') return {};
        const parsed = JSON.parse(item);
        return typeof parsed === 'object' && parsed !== null ? parsed : {};
    } catch (e) {
        console.warn('Error leyendo usuario en localStorage, restableciendo:', e);
        try {
            localStorage.removeItem('user');
        } catch (_) {
            /* ignore */
        }
        return {};
    }
};

export const getStoredToken = () => {
    try {
        const token = localStorage.getItem('token');
        return token && token !== 'undefined' && token !== 'null' ? token : null;
    } catch (e) {
        return null;
    }
};

export const USER_UPDATED_EVENT = 'sipe-user-updated';

export const syncStoredUser = (liveUser) => {
    if (!liveUser || typeof liveUser !== 'object') return false;
    try {
        const current = getStoredUser();
        const merged = {
            ...current,
            ...liveUser,
            role: liveUser.role || liveUser.role_name || current.role,
            role_name: liveUser.role_name || liveUser.role || current.role_name,
            permissions: Array.isArray(liveUser.permissions) ? liveUser.permissions : (current.permissions || [])
        };
        const prevStr = JSON.stringify(current);
        const nextStr = JSON.stringify(merged);
        if (prevStr !== nextStr) {
            localStorage.setItem('user', nextStr);
            window.dispatchEvent(new Event(USER_UPDATED_EVENT));
            return true;
        }
        return false;
    } catch (_) {
        return false;
    }
};

export const clearSession = () => {
    try {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
    } catch (_) {
        /* ignore */
    }
};
