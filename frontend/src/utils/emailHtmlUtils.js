import DOMPurify from 'dompurify';

export const MAX_EMAIL_ATTACHMENTS = 10;
export const MAX_EMAIL_TOTAL_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_INLINE_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export const BLOCKED_ATTACHMENT_EXTENSIONS = new Set([
    '.exe', '.bat', '.cmd', '.sh', '.ps1', '.js', '.mjs', '.cjs',
    '.msi', '.vbs', '.scr', '.com', '.pif', '.jar', '.hta',
    '.html', '.htm', '.svg', '.xhtml', '.lnk', '.iso', '.chm',
    '.dll', '.docm', '.xlsm', '.pptm', '.reg', '.wsf', '.wsh'
]);

const ALLOWED_EMAIL_CSS_PROPERTIES = new Set([
    'color', 'background-color', 'background',
    'font', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant',
    'line-height', 'letter-spacing', 'word-spacing',
    'text-align', 'text-decoration', 'text-decoration-line', 'text-decoration-color',
    'text-indent', 'text-transform', 'white-space', 'word-break', 'overflow-wrap', 'vertical-align',
    'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'border', 'border-top', 'border-right', 'border-bottom', 'border-left',
    'border-color', 'border-width', 'border-style', 'border-radius', 'border-collapse', 'border-spacing',
    'width', 'min-width', 'max-width', 'height', 'min-height', 'max-height',
    'display', 'list-style', 'list-style-type', 'opacity', 'box-sizing', 'table-layout',
    'overflow', 'overflow-x', 'overflow-y'
]);

const SAFE_EMAIL_DISPLAY_VALUES = new Set([
    'block', 'inline', 'inline-block', 'table', 'table-row', 'table-cell',
    'table-header-group', 'table-row-group', 'table-footer-group',
    'flex', 'inline-flex', 'list-item', 'none'
]);

const SAFE_EMAIL_BG_COLOR_RE = /^(?:#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)|hsla?\([^()]{1,40}\)|[a-z]{3,24}|transparent)$/i;

export const sanitizeEmailInlineStyle = (rawStyle = '') => {
    const src = String(rawStyle || '').trim();
    if (!src) return '';
    const safeDecls = [];
    for (const part of src.split(';')) {
        const colonIdx = part.indexOf(':');
        if (colonIdx <= 0) continue;
        const prop = part.slice(0, colonIdx).trim().toLowerCase();
        const val = part.slice(colonIdx + 1).trim();
        if (!prop || !val || !ALLOWED_EMAIL_CSS_PROPERTIES.has(prop)) continue;
        if (/\\|\/\*|\*\/|@import|expression\s*\(|behavior\s*:|-moz-binding|javascript\s*:|vbscript\s*:|url\s*\(|data\s*:|var\s*\(|[<>{}]/i.test(val)) {
            continue;
        }
        if (prop === 'background' && !SAFE_EMAIL_BG_COLOR_RE.test(val)) continue;
        if (prop === 'display' && !SAFE_EMAIL_DISPLAY_VALUES.has(val.toLowerCase())) continue;
        safeDecls.push(`${prop}: ${val}`);
    }
    return safeDecls.join('; ');
};

const MEDIA_URL_ATTRS = new Set(['src', 'srcset', 'background', 'poster', 'lowsrc', 'dynsrc']);
const EXTERNAL_URL_RE = /^(?:https?:)?\/\//i;
const INLINE_IMAGE_URL_RE = /^(?:cid:|data:image\/)/i;

const isBlockedMediaUrl = (rawVal, { blockExternalImages = false, blockInlineImages = false } = {}) => {
    const val = String(rawVal || '').trim();
    if (!val) return null;
    if (blockExternalImages && EXTERNAL_URL_RE.test(val)) return 'external';
    if (blockInlineImages && INLINE_IMAGE_URL_RE.test(val)) return 'inline';
    return null;
};

const isTinyTrackingPixelAttrs = (attrs = '') => {
    const wMatch = attrs.match(/\bwidth\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/i);
    const hMatch = attrs.match(/\bheight\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/i);
    const w = wMatch ? Number(wMatch[1] || wMatch[2] || wMatch[3]) : null;
    const h = hMatch ? Number(hMatch[1] || hMatch[2] || hMatch[3]) : null;
    if ((w !== null && w <= 3) || (h !== null && h <= 3)) return true;
    return /display\s*:\s*none|visibility\s*:\s*hidden/i.test(attrs);
};

const extractAttrValueFromTag = (attrs, attrName) => {
    const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`' + `]+))`, 'i');
    const m = String(attrs || '').match(re);
    return m ? String(m[1] ?? m[2] ?? m[3] ?? '').trim() : '';
};

/**
 * Pre-paso determinista que elimina imágenes remotas/incrustadas y fondos externos
 * antes de renderizar en DOM, evitando cualquier petición HTTP automática (tracking pixels o contenido no confiable).
 */
export const stripBlockedImagesInHtml = (rawHtml, { blockExternalImages = false, blockInlineImages = false } = {}) => {
    const source = String(rawHtml || '');
    if (!source || (!blockExternalImages && !blockInlineImages)) {
        return { html: source, blockedExternalImages: 0, blockedInlineImages: 0, totalBlockedImages: 0 };
    }

    let blockedExternalImages = 0;
    let blockedInlineImages = 0;

    // 1. Reemplazar etiquetas <img> cuya fuente (src / srcset) esté bloqueada por placeholder sin peticiones HTTP
    let html = source.replace(/<img\b((?:"[^"]*"|'[^']*'|[^>"'])*)\/?>/gi, (full, attrs) => {
        const srcVal = extractAttrValueFromTag(attrs, 'src');
        const srcsetVal = extractAttrValueFromTag(attrs, 'srcset');
        const srcKind = isBlockedMediaUrl(srcVal, { blockExternalImages, blockInlineImages });
        const srcsetKind = !srcKind && srcsetVal
            ? isBlockedMediaUrl(srcsetVal.split(',')[0].trim().split(/\s+/)[0], { blockExternalImages, blockInlineImages })
            : null;
        const kind = srcKind || srcsetKind;
        if (!kind) return full;

        if (kind === 'external') blockedExternalImages += 1;
        else blockedInlineImages += 1;

        if (isTinyTrackingPixelAttrs(attrs)) {
            return '';
        }
        const altRaw = extractAttrValueFromTag(attrs, 'alt').replace(/\s+/g, ' ').trim().slice(0, 70);
        const label = altRaw ? `Imagen bloqueada: ${altRaw}` : 'Imagen bloqueada (remitente no verificado)';
        return `<span style="display: inline-block; padding: 3px 8px; margin: 2px; border: 1px dashed #94a3b8; border-radius: 4px; background-color: #f8fafc; color: #475569; font-size: 11px;">[${escapeHtml(label)}]</span>`;
    });

    // 2. Eliminar atributos background, poster, srcset, src en otras etiquetas multimedia o de tabla
    html = html.replace(/<([a-z][a-z0-9]*)(\s(?:"[^"]*"|'[^']*'|[^>"'])*)(\/?)>/gi, (full, tagName, attrs, selfClose) => {
        const lowerTag = String(tagName || '').toLowerCase();
        if (lowerTag === 'a') return full;
        let changed = false;
        const nextAttrs = attrs.replace(
            /\s+(src|srcset|background|poster|lowsrc|dynsrc)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi,
            (attrFull, attrName, q1, q2, q3) => {
                const rawVal = String(q1 ?? q2 ?? q3 ?? '').trim();
                const checkVal = String(attrName).toLowerCase() === 'srcset'
                    ? rawVal.split(',')[0].trim().split(/\s+/)[0]
                    : rawVal;
                const kind = isBlockedMediaUrl(checkVal, { blockExternalImages, blockInlineImages });
                if (!kind) return attrFull;
                changed = true;
                if (kind === 'external') blockedExternalImages += 1;
                else blockedInlineImages += 1;
                return '';
            }
        );
        return changed ? `<${tagName}${nextAttrs}${selfClose}>` : full;
    });

    return {
        html,
        blockedExternalImages,
        blockedInlineImages,
        totalBlockedImages: blockedExternalImages + blockedInlineImages
    };
};

export const sanitizeEmailHtmlWithDomPurify = (rawHtml, purifyConfig = {}, domPurify = DOMPurify) => {
    const source = String(rawHtml || '');
    if (!source) return '';
    const {
        blockExternalImages = false,
        blockInlineImages = false,
        ...restPurifyConfig
    } = purifyConfig || {};

    const pre = (blockExternalImages || blockInlineImages)
        ? stripBlockedImagesInHtml(source, { blockExternalImages, blockInlineImages }).html
        : source;

    if (!domPurify || typeof domPurify.sanitize !== 'function') return pre;

    const hasHooks = typeof domPurify.addHook === 'function' && typeof domPurify.removeHook === 'function';
    if (hasHooks) {
        domPurify.addHook('uponSanitizeAttribute', (node, data) => {
            const attrLower = String(data?.attrName || '').toLowerCase();
            if (attrLower === 'style') {
                const cleaned = sanitizeEmailInlineStyle(data.attrValue || '');
                if (!cleaned) data.keepAttr = false;
                else data.attrValue = cleaned;
                return;
            }
            if ((blockExternalImages || blockInlineImages) && MEDIA_URL_ATTRS.has(attrLower)) {
                const tagUpper = String(node?.tagName || '').toUpperCase();
                if (tagUpper !== 'A') {
                    const checkVal = attrLower === 'srcset'
                        ? String(data.attrValue || '').split(',')[0].trim().split(/\s+/)[0]
                        : String(data.attrValue || '');
                    if (isBlockedMediaUrl(checkVal, { blockExternalImages, blockInlineImages })) {
                        data.keepAttr = false;
                    }
                }
            }
        });
        domPurify.addHook('afterSanitizeAttributes', (node) => {
            if (node && String(node.tagName || '').toUpperCase() === 'A' && node.hasAttribute?.('href')) {
                node.setAttribute('rel', 'noopener noreferrer');
                node.setAttribute('target', '_blank');
            }
        });
    }

    try {
        return domPurify.sanitize(pre, {
            FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'style', 'svg', 'math', 'link', 'meta', 'base'],
            ALLOW_DATA_ATTR: false,
            ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|cid):|data:image\/(?:png|jpeg|jpg|gif|webp);base64,)/i,
            ...restPurifyConfig
        });
    } finally {
        if (hasHooks) {
            try { domPurify.removeHook('uponSanitizeAttribute'); } catch { /* noop */ }
            try { domPurify.removeHook('afterSanitizeAttributes'); } catch { /* noop */ }
        }
    }
};

export const sanitizeEmailHtmlForReading = (
    rawHtml,
    { blockExternalImages = false, blockInlineImages = false } = {},
    domPurify = DOMPurify
) => {
    const pre = stripBlockedImagesInHtml(rawHtml, { blockExternalImages, blockInlineImages });
    const html = sanitizeEmailHtmlWithDomPurify(
        pre.html,
        { blockExternalImages, blockInlineImages },
        domPurify
    );
    return {
        html,
        blockedExternalImages: pre.blockedExternalImages,
        blockedInlineImages: pre.blockedInlineImages,
        totalBlockedImages: pre.totalBlockedImages
    };
};

export const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const plainTextToHtml = (text) => {
    const normalized = String(text ?? '').replace(/\r\n?/g, '\n');
    if (!normalized.trim()) return '';
    return normalized
        .split(/\n{2,}/)
        .map((block) => `<p style="margin: 0 0 10px 0;">${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
        .join('');
};

export const htmlToPlainText = (html) => {
    let out = String(html ?? '');
    if (!out) return '';
    return out
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<(script|style|xml)[\s\S]*?<\/\1>/gi, '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(th|td)>/gi, '\t')
        .replace(/<\/tr>/gi, '\n')
        .replace(/<\/(p|div|h[1-6]|li|blockquote|table)>/gi, '\n')
        .replace(/<li[^>]*>/gi, '- ')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&amp;/gi, '&')
        .replace(/\t+\n/g, '\n')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
};

const DEFAULT_TABLE_STYLE = 'border-collapse: collapse; width: auto; max-width: 100%; font-size: 13px; color: #1e293b; margin: 8px 0; border: 1px solid #cbd5e1;';
const DEFAULT_TH_STYLE = 'border: 1px solid #cbd5e1; padding: 6px 9px; background-color: #f1f5f9; color: #0f172a; font-weight: 700; text-align: left; vertical-align: top;';
const DEFAULT_TD_STYLE = 'border: 1px solid #cbd5e1; padding: 6px 9px; color: #1e293b; vertical-align: top;';

const LEGACY_FONT_SIZE_MAP = {
    '1': '10px',
    '2': '12px',
    '3': '14px',
    '4': '16px',
    '5': '20px',
    '6': '24px',
    '7': '32px'
};

export const convertLegacyFontTagsToSpans = (rawHtml, { overrideSizeSeven = null } = {}) => {
    let html = String(rawHtml ?? '');
    if (!html || !/<font\b/i.test(html)) return html;

    for (let pass = 0; pass < 6 && /<font\b/i.test(html); pass += 1) {
        html = html.replace(/<font\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/font>/gi, (_full, attrs, inner) => {
            const styles = [];
            const existingStyleMatch = attrs.match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
            if (existingStyleMatch) {
                const rawStyle = sanitizeEmailInlineStyle(existingStyleMatch[1] ?? existingStyleMatch[2] ?? '').replace(/;+\s*$/, '');
                if (rawStyle) styles.push(rawStyle);
            }

            const sizeMatch = attrs.match(/\bsize\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
            if (sizeMatch) {
                const sizeKey = String(sizeMatch[1] ?? sizeMatch[2] ?? sizeMatch[3] ?? '').trim();
                const mappedSize = (sizeKey === '7' && overrideSizeSeven)
                    ? overrideSizeSeven
                    : (LEGACY_FONT_SIZE_MAP[sizeKey] || null);
                if (mappedSize) styles.push(`font-size: ${mappedSize}`);
            }

            const faceMatch = attrs.match(/\bface\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
            if (faceMatch) {
                const faceVal = String(faceMatch[1] ?? faceMatch[2] ?? faceMatch[3] ?? '')
                    .split(';')[0]
                    .replace(/["';<>:]/g, '')
                    .trim();
                if (faceVal) styles.push(`font-family: ${faceVal}`);
            }

            const colorMatch = attrs.match(/\bcolor\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
            if (colorMatch) {
                const colorVal = String(colorMatch[1] ?? colorMatch[2] ?? colorMatch[3] ?? '')
                    .split(';')[0]
                    .replace(/["';<>:]/g, '')
                    .trim();
                if (colorVal && SAFE_EMAIL_BG_COLOR_RE.test(colorVal)) styles.push(`color: ${colorVal}`);
            }

            const styleAttr = styles.length > 0 ? ` style="${styles.join('; ')};"` : '';
            return `<span${styleAttr}>${inner}</span>`;
        });
    }

    return html;
};

export const tsvTextToHtmlTable = (plainText) => {
    const normalized = String(plainText ?? '').replace(/\r\n?/g, '\n').trim();
    if (!normalized || !normalized.includes('\t')) return null;

    const rawLines = normalized.split('\n').filter((line) => line.trim().length > 0);
    if (rawLines.length < 2) return null;

    const parsedRows = rawLines.map((line) => line.split('\t'));
    const hasMultiCols = parsedRows.filter((row) => row.length >= 2).length >= 2;
    if (!hasMultiCols) return null;

    const maxCols = parsedRows.reduce((max, row) => Math.max(max, row.length), 0);
    if (maxCols < 2) return null;

    const headCells = Array.from({ length: maxCols }, (_, i) => (
        `<th style="${DEFAULT_TH_STYLE}">${escapeHtml(parsedRows[0][i] ?? '') || '&nbsp;'}</th>`
    )).join('');

    const bodyRows = parsedRows.slice(1).map((row) => {
        const cells = Array.from({ length: maxCols }, (_, i) => (
            `<td style="${DEFAULT_TD_STYLE}">${escapeHtml(row[i] ?? '') || '&nbsp;'}</td>`
        )).join('');
        return `<tr>${cells}</tr>`;
    }).join('');

    return `<table style="${DEFAULT_TABLE_STYLE}"><thead><tr>${headCells}</tr></thead><tbody>${bodyRows}</tbody></table><p><br></p>`;
};

const ensureInlineStyleOnTag = (attrs, defaultStyle) => {
    const styleMatch = attrs.match(/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (!styleMatch) {
        return `${attrs} style="${defaultStyle}"`;
    }
    const existing = (styleMatch[1] ?? styleMatch[2] ?? '').trim();
    const mergedParts = [];
    if (!/border-collapse/i.test(existing) && defaultStyle.includes('border-collapse')) {
        mergedParts.push('border-collapse: collapse');
    }
    if (!/\bborder\s*:/i.test(existing) && /border:\s*1px/i.test(defaultStyle)) {
        mergedParts.push('border: 1px solid #cbd5e1');
    }
    if (!/\bpadding\s*:/i.test(existing) && /padding:/i.test(defaultStyle)) {
        mergedParts.push('padding: 6px 9px');
    }
    if (!existing) {
        return attrs.replace(styleMatch[0], ` style="${defaultStyle}"`);
    }
    const finalStyle = mergedParts.length > 0
        ? `${mergedParts.join('; ')}; ${existing}`
        : existing;
    return attrs.replace(styleMatch[0], ` style="${finalStyle}"`);
};

export const normalizeEmailTableHtml = (rawHtml) => {
    let clean = String(rawHtml ?? '');
    if (!clean) return '';

    const bodyMatch = clean.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch) clean = bodyMatch[1];

    clean = clean
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<xml[\s\S]*?<\/xml>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<(meta|link|base|title)\b[^>]*>/gi, '')
        .replace(/<\/?(html|head|body|o:[^>]*|v:[^>]*|w:[^>]*|m:[^>]*)\b[^>]*>/gi, '')
        .replace(/\sclass\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/\sxmlns(?::[a-z0-9-]+)?\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
        .replace(/\s(?:mso-[a-z-]+|tab-stops)\s*:[^;"']*;?/gi, '');

    clean = convertLegacyFontTagsToSpans(clean);

    clean = clean.replace(/<table\b([^>]*)>/gi, (_, attrs) => (
        `<table${ensureInlineStyleOnTag(attrs, DEFAULT_TABLE_STYLE)}>`
    ));
    clean = clean.replace(/<th\b([^>]*)>/gi, (_, attrs) => (
        `<th${ensureInlineStyleOnTag(attrs, DEFAULT_TH_STYLE)}>`
    ));
    clean = clean.replace(/<td\b([^>]*)>/gi, (_, attrs) => (
        `<td${ensureInlineStyleOnTag(attrs, DEFAULT_TD_STYLE)}>`
    ));

    return clean.trim();
};

export const buildEditableTableHtml = (rows = 3, cols = 3) => {
    const safeRows = Math.min(Math.max(Number.parseInt(String(rows), 10) || 3, 1), 15);
    const safeCols = Math.min(Math.max(Number.parseInt(String(cols), 10) || 3, 1), 10);
    const headerCells = Array.from({ length: safeCols }, (_, c) => `<th style="${DEFAULT_TH_STYLE}">Columna ${c + 1}</th>`).join('');
    const bodyRows = Array.from({ length: Math.max(1, safeRows - 1) }, () => (
        `<tr>${Array.from({ length: safeCols }, () => `<td style="${DEFAULT_TD_STYLE}">&nbsp;</td>`).join('')}</tr>`
    )).join('');
    return `<table style="${DEFAULT_TABLE_STYLE}"><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table><p><br></p>`;
};

export const wrapEmailHtmlDocument = (innerHtml) => {
    const content = convertLegacyFontTagsToSpans(String(innerHtml ?? '').trim()).replace(/\u200B/g, '');
    if (!content) return '';
    return `<div style="font-family: Arial, Helvetica, sans-serif; font-size: 14px; color: #1e293b; line-height: 1.55;">${content}</div>`;
};

export const estimateInlineDataImagesBytes = (html) => {
    const source = String(html ?? '');
    if (!source || !source.includes('data:image/')) return 0;
    const regex = /src\s*=\s*(?:"data:image\/(?:png|jpeg|jpg|gif|webp);base64,([^"]+)"|'data:image\/(?:png|jpeg|jpg|gif|webp);base64,([^']+)')/gi;
    let total = 0;
    let match;
    while ((match = regex.exec(source)) !== null) {
        const b64 = (match[1] ?? match[2] ?? '').replace(/\s+/g, '');
        if (!b64) continue;
        const padding = b64.endsWith('==') ? 2 : (b64.endsWith('=') ? 1 : 0);
        total += Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
    }
    return total;
};

export const validateClientFile = (
    file,
    existingFiles = [],
    { reservedCount = 0, reservedBytes = 0, maxFiles = MAX_EMAIL_ATTACHMENTS, maxTotalBytes = MAX_EMAIL_TOTAL_BYTES } = {}
) => {
    const effectiveMaxFiles = Math.min(Math.max(1, Number(maxFiles || MAX_EMAIL_ATTACHMENTS)), MAX_EMAIL_ATTACHMENTS);
    const effectiveMaxBytes = Math.min(Math.max(1024 * 1024, Number(maxTotalBytes || MAX_EMAIL_TOTAL_BYTES)), MAX_EMAIL_TOTAL_BYTES);
    const name = String(file?.name || '').trim();
    if (!name) return { valid: false, error: 'El archivo no tiene un nombre válido.' };
    const dotIdx = name.lastIndexOf('.');
    const ext = dotIdx >= 0 ? name.slice(dotIdx).toLowerCase() : '';
    if (BLOCKED_ATTACHMENT_EXTENSIONS.has(ext)) {
        return { valid: false, error: `Tipo de archivo no permitido por seguridad: ${name}` };
    }
    const size = Number(file?.size || 0);
    if (size <= 0) return { valid: false, error: `El archivo "${name}" está vacío.` };

    const currentCount = (Array.isArray(existingFiles) ? existingFiles.length : 0) + Number(reservedCount || 0);
    if (currentCount + 1 > effectiveMaxFiles) {
        return { valid: false, error: `Máximo ${effectiveMaxFiles} archivos adjuntos por correo.` };
    }
    const currentBytes = (Array.isArray(existingFiles) ? existingFiles : []).reduce((acc, f) => acc + Number(f?.size || 0), 0) + Number(reservedBytes || 0);
    if (currentBytes + size > effectiveMaxBytes) {
        const limitMb = (effectiveMaxBytes / (1024 * 1024)).toFixed(0);
        return { valid: false, error: `Agregar "${name}" excedería el límite total de ${limitMb} MB.` };
    }
    return { valid: true };
};

export const EMAIL_FONT_SIZES = [
    { label: '11 px', value: '11px' },
    { label: '12 px', value: '12px' },
    { label: '13 px', value: '13px' },
    { label: '14 px', value: '14px' },
    { label: '16 px', value: '16px' },
    { label: '18 px', value: '18px' },
    { label: '24 px', value: '24px' }
];
