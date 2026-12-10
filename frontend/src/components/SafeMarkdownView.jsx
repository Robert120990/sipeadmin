import React from 'react';

export default function SafeMarkdownView({ text = '' }) {
    if (!text) return null;
    const lines = String(text).split('\n');

    const renderInline = (lineText) => {
        const parts = String(lineText).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
        return parts.map((part, idx) => {
            if (part.startsWith('**') && part.endsWith('**')) {
                return <strong key={idx} style={{ color: 'var(--text)' }}>{part.slice(2, -2)}</strong>;
            }
            if (part.startsWith('`') && part.endsWith('`')) {
                return (
                    <code
                        key={idx}
                        style={{
                            background: 'rgba(99, 102, 241, 0.12)',
                            color: 'var(--primary)',
                            padding: '0.1rem 0.35rem',
                            borderRadius: '4px',
                            fontSize: '0.78rem'
                        }}
                    >
                        {part.slice(1, -1)}
                    </code>
                );
            }
            return <React.Fragment key={idx}>{part}</React.Fragment>;
        });
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem', fontSize: '0.83rem', lineHeight: 1.55 }}>
            {lines.map((rawLine, idx) => {
                const line = rawLine.trim();
                if (!line) return <div key={idx} style={{ height: '0.2rem' }} />;
                if (line.startsWith('#### ')) {
                    return <h5 key={idx} style={{ margin: '0.35rem 0 0.1rem', fontSize: '0.86rem', fontWeight: 700, color: 'var(--primary)' }}>{renderInline(line.slice(5))}</h5>;
                }
                if (line.startsWith('### ')) {
                    return <h4 key={idx} style={{ margin: '0.4rem 0 0.15rem', fontSize: '0.92rem', fontWeight: 700, color: 'var(--text)' }}>{renderInline(line.slice(4))}</h4>;
                }
                if (line.startsWith('## ') || line.startsWith('# ')) {
                    const clean = line.replace(/^#+\s*/, '');
                    return <h4 key={idx} style={{ margin: '0.45rem 0 0.15rem', fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)' }}>{renderInline(clean)}</h4>;
                }
                if (line.startsWith('- ') || line.startsWith('* ')) {
                    return (
                        <div key={idx} style={{ display: 'flex', gap: '0.45rem', paddingLeft: '0.25rem' }}>
                            <span style={{ color: 'var(--primary)', fontWeight: 700 }}>•</span>
                            <span style={{ flex: 1 }}>{renderInline(line.slice(2))}</span>
                        </div>
                    );
                }
                if (/^\d+\.\s+/.test(line)) {
                    const numMatch = line.match(/^(\d+\.)\s+(.*)$/);
                    return (
                        <div key={idx} style={{ display: 'flex', gap: '0.45rem', paddingLeft: '0.25rem' }}>
                            <span style={{ color: 'var(--primary)', fontWeight: 700, minWidth: '1.1rem' }}>{numMatch[1]}</span>
                            <span style={{ flex: 1 }}>{renderInline(numMatch[2])}</span>
                        </div>
                    );
                }
                return <p key={idx} style={{ margin: 0 }}>{renderInline(rawLine)}</p>;
            })}
        </div>
    );
}
