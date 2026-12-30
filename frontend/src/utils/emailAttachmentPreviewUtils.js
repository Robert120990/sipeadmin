import { getStoredToken } from './auth';

export const ATTACHMENT_CHUNK_BYTES = 3584 * 1024; // 3.5 MB por fragmento HTTP

const EXT_MIME_FALLBACK = {
    '.pdf': 'application/pdf',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.doc': 'application/msword',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.xls': 'application/vnd.ms-excel',
    '.csv': 'text/csv',
    '.tsv': 'text/tab-separated-values',
    '.json': 'application/json',
    '.xml': 'application/xml',
    '.txt': 'text/plain',
    '.log': 'text/plain',
    '.md': 'text/plain',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
    '.zip': 'application/zip',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm'
};

export const getFileExtension = (filename = '') => {
    const clean = String(filename || '').trim().toLowerCase();
    const idx = clean.lastIndexOf('.');
    return idx >= 0 ? clean.slice(idx) : '';
};

export const inferMimeType = (filename = '', contentType = '') => {
    const cleanType = String(contentType || '').split(';')[0].trim().toLowerCase();
    if (cleanType && cleanType !== 'application/octet-stream' && cleanType !== 'binary/octet-stream') return cleanType;
    return EXT_MIME_FALLBACK[getFileExtension(filename)] || cleanType || 'application/octet-stream';
};

export const detectPreviewKind = (filename = '', contentType = '') => {
    const ext = getFileExtension(filename);
    const mime = inferMimeType(filename, contentType);
    if (ext === '.pdf' || mime === 'application/pdf') return 'pdf';
    if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'].includes(ext) || mime.startsWith('image/')) return 'image';
    if (
        ['.xlsx', '.xls', '.csv', '.tsv'].includes(ext) ||
        mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
        mime === 'application/vnd.ms-excel' ||
        mime === 'text/csv' ||
        mime === 'text/tab-separated-values'
    ) {
        return 'spreadsheet';
    }
    if (ext === '.json' || mime === 'application/json') return 'json';
    if (['.txt', '.xml', '.log', '.md'].includes(ext) || mime.startsWith('text/') || mime === 'application/xml') return 'text';
    if (['.mp3', '.wav', '.ogg'].includes(ext) || mime.startsWith('audio/')) return 'audio';
    if (['.mp4', '.webm'].includes(ext) || mime.startsWith('video/')) return 'video';
    return 'binary';
};

export const parseSpreadsheetPreview = async (bytes, { maxPreviewRows = 300 } = {}) => {
    const XLSX = await import('xlsx');
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const workbook = XLSX.read(u8, { type: 'array', cellDates: true, sheetRows: maxPreviewRows + 50 });
    const sheetNames = workbook.SheetNames || [];

    const sheets = sheetNames.map((name) => {
        const ws = workbook.Sheets[name];
        const allRows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
        let lastNonEmpty = allRows.length - 1;
        while (lastNonEmpty >= 0 && (!Array.isArray(allRows[lastNonEmpty]) || allRows[lastNonEmpty].every((c) => String(c ?? '').trim() === ''))) {
            lastNonEmpty -= 1;
        }
        const trimmedRows = allRows.slice(0, lastNonEmpty + 1);
        const maxCols = trimmedRows.reduce((m, r) => Math.max(m, Array.isArray(r) ? r.length : 0), 0);
        const previewRows = trimmedRows.slice(0, maxPreviewRows).map((r) => (
            Array.from({ length: maxCols }, (_, idx) => String(r?.[idx] ?? ''))
        ));

        return {
            name,
            rows: previewRows,
            totalRows: trimmedRows.length,
            totalCols: maxCols,
            truncated: trimmedRows.length > maxPreviewRows
        };
    });

    return { sheets };
};

export const base64ToUint8Array = (b64) => {
    const clean = String(b64 || '').replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
    if (!clean) return new Uint8Array(0);
    const binary = atob(clean);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
};

export const uint8ArrayToBase64 = (bytes) => {
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) return '';
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + chunkSize)));
    }
    return btoa(binary);
};

export const fetchEmailAttachmentBytes = async ({
    folder = 'INBOX',
    uid,
    attachment,
    attachmentIndex = 0,
    accountId = null,
    onProgress,
    signal
} = {}) => {
    if (!attachment) throw new Error('Archivo adjunto no especificado.');
    const resolvedMime = inferMimeType(attachment.filename, attachment.contentType);

    if (attachment.contentBase64) {
        const bytes = base64ToUint8Array(attachment.contentBase64);
        onProgress?.(bytes.byteLength, bytes.byteLength);
        return { bytes, filename: attachment.filename || 'adjunto', contentType: resolvedMime };
    }

    const idx = Number.isInteger(Number(attachment.index)) ? Number(attachment.index) : Number(attachmentIndex || 0);
    const token = getStoredToken();
    const chunks = [];
    let offset = 0;
    let totalBytes = Math.max(0, Number(attachment.size || 0));
    let serverFilename = attachment.filename || 'adjunto';
    let serverMime = resolvedMime;

    let hasMoreChunks = true;
    const accountParam = accountId ? `&accountId=${encodeURIComponent(accountId)}` : '';
    while (hasMoreChunks) {
        const url = `/api/email/messages/${encodeURIComponent(uid)}/attachments/${encodeURIComponent(idx)}?folder=${encodeURIComponent(folder)}&offset=${offset}&length=${ATTACHMENT_CHUNK_BYTES}${accountParam}`;
        const res = await fetch(url, {
            cache: 'no-store',
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            signal
        });
        if (!res.ok) {
            throw new Error(`No se pudo descargar el adjunto (HTTP ${res.status}).`);
        }
        const totalHeader = Number.parseInt(res.headers.get('x-attachment-total-bytes') || '', 10);
        if (Number.isInteger(totalHeader) && totalHeader >= 0) totalBytes = totalHeader;
        const nameHeader = res.headers.get('x-attachment-filename');
        if (nameHeader) { try { serverFilename = decodeURIComponent(nameHeader); } catch { /* noop */ } }
        const mimeHeader = res.headers.get('x-attachment-content-type');
        if (mimeHeader) serverMime = inferMimeType(serverFilename, mimeHeader);

        const part = new Uint8Array(await res.arrayBuffer());
        chunks.push(part);
        offset += part.byteLength;
        onProgress?.(offset, totalBytes || offset);
        if (part.byteLength === 0 || part.byteLength < ATTACHMENT_CHUNK_BYTES || (totalBytes > 0 && offset >= totalBytes)) {
            hasMoreChunks = false;
        }
    }

    const combined = new Uint8Array(offset);
    let cursor = 0;
    for (const part of chunks) { combined.set(part, cursor); cursor += part.byteLength; }
    return { bytes: combined, filename: serverFilename, contentType: serverMime };
};

export const triggerBrowserDownload = (bytesOrBlob, filename = 'archivo', contentType = 'application/octet-stream') => {
    const blob = bytesOrBlob instanceof Blob ? bytesOrBlob : new Blob([bytesOrBlob], { type: inferMimeType(filename, contentType) });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'archivo';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
};
