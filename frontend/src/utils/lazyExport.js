/**
 * Helpers de carga dinámica (lazy loading) con caché de promesas
 * para librerías pesadas de exportación (XLSX y jsPDF + jspdf-autotable).
 */

import { sanitizeSpreadsheetRows } from './exportSanitizer.js';

let xlsxPromise = null;
let jsPdfPromise = null;

/**
 * Carga bajo demanda la librería `xlsx` y cachea la promesa compartida.
 * Si la importación falla, limpia la caché para permitir reintentos.
 *
 * @returns {Promise<{ XLSX: typeof import('xlsx') }>}
 */
export function loadXlsx() {
    if (!xlsxPromise) {
        xlsxPromise = import('xlsx')
            .then((mod) => {
                const XLSX = mod?.utils ? mod : (mod?.default || mod);
                return { XLSX };
            })
            .catch((err) => {
                xlsxPromise = null;
                throw err;
            });
    }
    return xlsxPromise;
}

/**
 * Carga bajo demanda `jspdf` y `jspdf-autotable`, registrando el plugin
 * de tablas sobre el constructor `jsPDF` (compatible con jsPDF v2/v3/v4).
 *
 * @returns {Promise<{ jsPDF: any, autoTable: Function }>}
 */
export function loadJsPdf() {
    if (!jsPdfPromise) {
        jsPdfPromise = Promise.all([
            import('jspdf'),
            import('jspdf-autotable')
        ])
            .then(([jspdfMod, autoTableMod]) => {
                const jsPDF =
                    jspdfMod?.jsPDF ||
                    jspdfMod?.default?.jsPDF ||
                    jspdfMod?.default;

                const autoTable =
                    autoTableMod?.autoTable ||
                    autoTableMod?.default;

                const applyPlugin = autoTableMod?.applyPlugin;
                if (typeof applyPlugin === 'function' && jsPDF && !jsPDF.API?.autoTable) {
                    applyPlugin(jsPDF);
                }

                return { jsPDF, autoTable };
            })
            .catch((err) => {
                jsPdfPromise = null;
                throw err;
            });
    }
    return jsPdfPromise;
}

/**
 * Crea una instancia `jsPDF` tamaño Carta por defecto con `autoTable` listo.
 *
 * @param {Object} [options] - Opciones de jsPDF ({ orientation, unit, format, ... })
 * @returns {Promise<{ doc: any, jsPDF: any, autoTable: Function }>}
 */
export async function createPdfDocument(options = {}) {
    const { jsPDF, autoTable } = await loadJsPdf();
    const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'letter',
        ...options
    });
    return { doc, jsPDF, autoTable };
}

/**
 * Exporta un arreglo de objetos planos a un archivo Excel (.xlsx).
 *
 * @param {Object} params
 * @param {Array<Object>} params.rows - Filas a exportar
 * @param {string} [params.sheetName='Datos'] - Nombre de la hoja
 * @param {string} [params.fileName='export.xlsx'] - Nombre del archivo resultante
 * @param {Object} [params.sheetOptions] - Opciones para `XLSX.utils.json_to_sheet`
 * @param {boolean} [params.sanitize=true] - Neutraliza fórmulas CWE-1236 antes de exportar
 * @returns {Promise<void>}
 */
export async function exportJsonToExcel({
    rows = [],
    sheetName = 'Datos',
    fileName = 'export.xlsx',
    sheetOptions = {},
    sanitize = true,
    _xlsx = null
} = {}) {
    const { XLSX } = _xlsx ? { XLSX: _xlsx } : await loadXlsx();
    const cleanRows = sanitize ? sanitizeSpreadsheetRows(rows) : rows;
    const worksheet = XLSX.utils.json_to_sheet(cleanRows, sheetOptions);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, String(sheetName).slice(0, 31) || 'Datos');
    XLSX.writeFile(workbook, fileName);
}
