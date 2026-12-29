import React, { useMemo, useState } from 'react';
import { isPriorityContactEmail, mergeRecipientEmail } from '../../utils/emailSettingsUtils';

export default function EmailRecipientsInput({
    label,
    value = '',
    onChange,
    contacts = [],
    placeholder = 'correo@dominio.com (separados por coma)',
    required = false,
    disabled = false
}) {
    const [focused, setFocused] = useState(false);

    const activeToken = useMemo(() => {
        const parts = String(value || '').split(/[,;]+/);
        return (parts[parts.length - 1] || '').trim().toLowerCase();
    }, [value]);

    const suggestions = useMemo(() => {
        if (!focused || !Array.isArray(contacts) || contacts.length === 0) return [];
        const q = activeToken;
        return contacts
            .filter((c) => {
                if (!c?.email) return false;
                if (!q) return true;
                return c.email.toLowerCase().includes(q) || String(c.name || '').toLowerCase().includes(q);
            })
            .sort((a, b) => (isPriorityContactEmail(b.email) ? 1 : 0) - (isPriorityContactEmail(a.email) ? 1 : 0))
            .slice(0, 6);
    }, [focused, contacts, activeToken]);

    const handlePick = (contactEmail) => {
        const raw = String(value || '');
        const lastSepIdx = Math.max(raw.lastIndexOf(','), raw.lastIndexOf(';'));
        const prefix = lastSepIdx >= 0 ? raw.slice(0, lastSepIdx + 1) : '';
        const merged = mergeRecipientEmail(prefix, contactEmail);
        onChange(merged ? `${merged}, ` : contactEmail);
    };

    return (
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            {label && (
                <label style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary, #94a3b8)' }}>
                    {label} {required && <span style={{ color: '#ef4444' }}>*</span>}
                </label>
            )}
            <input
                type="text"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onFocus={() => setFocused(true)}
                onBlur={() => setTimeout(() => setFocused(false), 160)}
                placeholder={placeholder}
                disabled={disabled}
                style={{ height: '36px', fontSize: '0.825rem', padding: '0 0.65rem', width: '100%' }}
            />
            {suggestions.length > 0 && (
                <div
                    className="card glass"
                    style={{
                        position: 'absolute',
                        top: '100%',
                        left: 0,
                        right: 0,
                        zIndex: 40,
                        marginTop: '2px',
                        padding: '0.25rem',
                        maxHeight: '220px',
                        overflowY: 'auto'
                    }}
                >
                    {suggestions.map((c) => (
                        <button
                            key={c.id || c.email}
                            type="button"
                            onMouseDown={(e) => { e.preventDefault(); handlePick(c.email); }}
                            style={{
                                width: '100%',
                                textAlign: 'left',
                                background: 'transparent',
                                border: 'none',
                                color: 'inherit',
                                padding: '0.4rem 0.55rem',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '0.5rem',
                                fontSize: '0.78rem'
                            }}
                        >
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                <strong>{c.name}</strong> <span style={{ opacity: 0.7 }}>&lt;{c.email}&gt;</span>
                            </span>
                            {c.category && (
                                <span className="badge" style={{ fontSize: '0.68rem', padding: '0.1rem 0.4rem' }}>{c.category}</span>
                            )}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
