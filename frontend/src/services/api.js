import axios from 'axios';
import { recordApiError } from '../utils/errorDiagnostics';
import { recordNetworkErrorForTicket } from '../utils/ticketDiagnostics';

const api = axios.create({
    baseURL: '/api',
    timeout: 45000
});

api.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    if ((!config.timeout || config.timeout === 45000) && typeof config.url === 'string' && /(\/ai\/|\/sync|\/analizar-comprobante|\/ocr|\/pdf|\/backup|\/operaciones\/portal\/)/i.test(config.url)) {
        config.timeout = 120000;
    }
    return config;
});

let isRedirecting = false;

api.interceptors.response.use(
    (response) => response,
    (error) => {
        const requestId = error.response?.data?.requestId || error.response?.headers?.['x-request-id'] || null;
        if (requestId) {
            error.requestId = requestId;
        }

        // Ignorar cancelaciones intencionales (AbortController / axios.Cancel) para no contaminar diagnósticos
        const isCanceled = axios.isCancel(error) || error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError' || error?.name === 'AbortError';
        if (!isCanceled) {
            recordNetworkErrorForTicket(error);
            recordApiError({
                method: error.config?.method?.toUpperCase() || 'GET',
                url: error.config?.url || '',
                status: error.response?.status || 0,
                message: error.response?.data?.message || error.message || 'Error de API',
                data: error.response?.data,
                requestId
            });
        }

        // 401: Sesión expirada o no autenticado
        if (error.response?.status === 401) {
            const isLoginRequest = error.config?.url?.includes('/login');
            if (!isLoginRequest && !isRedirecting && !window.location.pathname.startsWith('/login')) {
                isRedirecting = true;
                localStorage.removeItem('token');
                localStorage.removeItem('user');
                window.location.href = '/login?expired=1';
            }
        }
        // 403 es permiso denegado en una acción específica (no expulsa al usuario)
        return Promise.reject(error);
    }
);

export default api;
