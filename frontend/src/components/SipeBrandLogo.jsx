import React, { useId } from 'react';

/**
 * Isotipo y marca oficial de SIPE Admin.
 * Escudo/hexágono tecnológico azul marino (#0f172a -> #1d4ed8 -> #06b6d4)
 * con gota de flujo energético y monograma "S" limpio.
 */
export default function SipeBrandLogo({
    size = 36,
    showText = true,
    title = 'SIPE',
    subtitle = '',
    compact = false,
    layout = 'horizontal',
    style = {}
}) {
    const uid = useId().replace(/:/g, '');
    const bgGradId = `sipe-bg-${uid}`;
    const accentGradId = `sipe-accent-${uid}`;
    const glowGradId = `sipe-glow-${uid}`;

    const isVertical = layout === 'vertical';

    const mark = (
        <svg
            width={size}
            height={size}
            viewBox="0 0 64 64"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            role="img"
            aria-label="SIPE Logo"
            style={{
                flexShrink: 0,
                display: 'block',
                filter: 'drop-shadow(0 4px 10px rgba(29, 78, 216, 0.25))'
            }}
        >
            <defs>
                <linearGradient id={bgGradId} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#0f172a" />
                    <stop offset="52%" stopColor="#1d4ed8" />
                    <stop offset="100%" stopColor="#06b6d4" />
                </linearGradient>
                <linearGradient id={accentGradId} x1="20" y1="14" x2="44" y2="50" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#ffffff" />
                    <stop offset="100%" stopColor="#bae6fd" />
                </linearGradient>
                <linearGradient id={glowGradId} x1="12" y1="8" x2="52" y2="56" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#ffffff" stopOpacity="0.08" />
                </linearGradient>
            </defs>

            {/* Hexágono / escudo tecnológico redondeado */}
            <path
                d="M32 4.5C33.4 4.5 34.8 4.85 36.05 5.55L53.2 15.2C55.65 16.58 57.15 19.17 57.15 21.98V42.02C57.15 44.83 55.65 47.42 53.2 48.8L36.05 58.45C33.55 59.85 30.45 59.85 27.95 58.45L10.8 48.8C8.35 47.42 6.85 44.83 6.85 42.02V21.98C6.85 19.17 8.35 16.58 10.8 15.2L27.95 5.55C29.2 4.85 30.6 4.5 32 4.5Z"
                fill={`url(#${bgGradId})`}
            />

            {/* Bisel interno sutil */}
            <path
                d="M32 7.2C33.05 7.2 34.08 7.46 35 7.98L50.85 16.9C52.68 17.93 53.8 19.86 53.8 21.96V42.04C53.8 44.14 52.68 46.07 50.85 47.1L35 56.02C33.14 57.07 30.86 57.07 29 56.02L13.15 47.1C11.32 46.07 10.2 44.14 10.2 42.04V21.96C10.2 19.86 11.32 17.93 13.15 16.9L29 7.98C29.92 7.46 30.95 7.2 32 7.2Z"
                stroke={`url(#${glowGradId})`}
                strokeWidth="1.4"
            />

            {/* Gota / núcleo de flujo energético */}
            <path
                d="M32 12.8C32 12.8 46.2 26.8 46.2 36.8C46.2 44.75 39.85 51.1 32 51.1C24.15 51.1 17.8 44.75 17.8 36.8C17.8 26.8 32 12.8 32 12.8Z"
                fill="#0f172a"
                fillOpacity="0.28"
                stroke="#67e8f9"
                strokeOpacity="0.45"
                strokeWidth="1.25"
            />

            {/* Monograma "S" dinámico de flujo */}
            <path
                d="M38.8 26.5C38.8 23.6 35.8 21.8 31.8 21.8C27.8 21.8 25.1 23.85 25.1 26.75C25.1 29.8 27.9 31.05 32.3 32.05C36.6 33.05 39.3 34.4 39.3 37.95C39.3 41.45 36.15 43.9 31.65 43.9C27.45 43.9 24.45 41.8 23.95 38.65"
                stroke={`url(#${accentGradId})`}
                strokeWidth="4.4"
                strokeLinecap="round"
                strokeLinejoin="round"
            />

            {/* Chispa de flujo energético superior */}
            <circle cx="39.5" cy="21.2" r="2.1" fill="#67e8f9" />
        </svg>
    );

    if (!showText) {
        return (
            <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', ...style }}>
                {mark}
            </div>
        );
    }

    return (
        <div
            style={{
                display: 'inline-flex',
                flexDirection: isVertical ? 'column' : 'row',
                alignItems: 'center',
                gap: isVertical ? '0.6rem' : compact ? '0.55rem' : '0.7rem',
                minWidth: 0,
                ...style
            }}
        >
            {mark}
            <div
                style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: isVertical ? 'center' : 'flex-start',
                    textAlign: isVertical ? 'center' : 'left',
                    lineHeight: 1.1,
                    minWidth: 0
                }}
            >
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.35rem', whiteSpace: 'nowrap' }}>
                    <span
                        style={{
                            fontWeight: 800,
                            fontSize: isVertical ? '1.35rem' : compact ? '1.05rem' : '1.15rem',
                            letterSpacing: '0.04em',
                            color: 'var(--text-primary, inherit)'
                        }}
                    >
                        {title}
                    </span>
                    {compact && subtitle ? (
                        <span
                            style={{
                                fontWeight: 700,
                                fontSize: '0.68rem',
                                letterSpacing: '0.08em',
                                color: '#06b6d4',
                                textTransform: 'uppercase'
                            }}
                        >
                            {subtitle}
                        </span>
                    ) : null}
                </div>
                {!compact && subtitle ? (
                    <span
                        style={{
                            fontSize: isVertical ? '0.82rem' : '0.7rem',
                            color: 'var(--text-muted)',
                            marginTop: '0.2rem',
                            whiteSpace: isVertical ? 'normal' : 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                        }}
                    >
                        {subtitle}
                    </span>
                ) : null}
            </div>
        </div>
    );
}
