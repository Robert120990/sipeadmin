/**
 * Catálogo oficial de identificadores (flags de estado/flujo) para Mi Correo Corporativo.
 * Compartido en UI para filas de bandeja, barra de filtros, acciones masivas y panel de lectura.
 */

export const EMAIL_WORKFLOW_TAGS = [
    {
        key: 'alerta',
        label: 'En Alerta',
        shortLabel: 'Alerta',
        emoji: '🔴',
        color: '#ef4444',
        textColor: '#fca5a5',
        bg: 'rgba(239, 68, 68, 0.16)',
        border: 'rgba(239, 68, 68, 0.45)',
        description: 'Urgente / requiere atención inmediata'
    },
    {
        key: 'en_programacion',
        label: 'En Programación',
        shortLabel: 'Programación',
        emoji: '🟣',
        color: '#a855f7',
        textColor: '#d8b4fe',
        bg: 'rgba(168, 85, 247, 0.16)',
        border: 'rgba(168, 85, 247, 0.45)',
        description: 'Ya ingresado o enviado a Control de Pagos / programación'
    },
    {
        key: 'pendiente_pago',
        label: 'Pendiente Pago',
        shortLabel: 'Pend. Pago',
        emoji: '🟠',
        color: '#f97316',
        textColor: '#fdba74',
        bg: 'rgba(249, 115, 22, 0.16)',
        border: 'rgba(249, 115, 22, 0.45)',
        description: 'Factura o cobro pendiente de programar o pagar'
    },
    {
        key: 'en_revision',
        label: 'En Revisión',
        shortLabel: 'Revisión',
        emoji: '🟡',
        color: '#eab308',
        textColor: '#fde047',
        bg: 'rgba(234, 179, 8, 0.16)',
        border: 'rgba(234, 179, 8, 0.45)',
        description: 'En seguimiento / esperando confirmación o respuesta'
    },
    {
        key: 'completado',
        label: 'Gestionado',
        shortLabel: 'Gestionado',
        emoji: '🟢',
        color: '#10b981',
        textColor: '#6ee7b7',
        bg: 'rgba(16, 185, 129, 0.16)',
        border: 'rgba(16, 185, 129, 0.45)',
        description: 'Atendido, pagado o cerrado'
    },
    {
        key: 'informativo',
        label: 'Informativo',
        shortLabel: 'Info',
        emoji: '🔵',
        color: '#38bdf8',
        textColor: '#7dd3fc',
        bg: 'rgba(56, 189, 248, 0.16)',
        border: 'rgba(56, 189, 248, 0.45)',
        description: 'Referencia o consulta'
    }
];

export const EMAIL_WORKFLOW_TAG_MAP = Object.fromEntries(
    EMAIL_WORKFLOW_TAGS.map((t) => [t.key, t])
);

export function getEmailWorkflowTag(tagKey) {
    if (!tagKey) return null;
    return EMAIL_WORKFLOW_TAG_MAP[String(tagKey).trim().toLowerCase()] || null;
}
