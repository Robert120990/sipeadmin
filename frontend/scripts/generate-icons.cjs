// Genera los iconos PWA oficiales de SIPE (PNG RGBA puro, sin dependencias)
// replicando la identidad visual de SipeBrandLogo.jsx y public/favicon.svg:
// hexágono tecnológico (#0f172a -> #1d4ed8 -> #06b6d4), gota energética y monograma "S".
// Uso: node frontend/scripts/generate-icons.cjs
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT_DIR = path.resolve(__dirname, '../public/icons');

// ── PNG helpers ──────────────────────────────────────────────────────────────
const CRC_TABLE = (() => {
    const table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        table[n] = c;
    }
    return table;
})();

function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function writePNG(file, size, pixelFn) {
    const stride = size * 4 + 1;
    const raw = Buffer.alloc(stride * size);
    for (let y = 0; y < size; y++) {
        raw[y * stride] = 0;
        for (let x = 0; x < size; x++) {
            const [r, g, b, a] = pixelFn(x, y);
            const o = y * stride + 1 + x * 4;
            raw[o] = r;
            raw[o + 1] = g;
            raw[o + 2] = b;
            raw[o + 3] = a;
        }
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(size, 0);
    ihdr.writeUInt32BE(size, 4);
    ihdr[8] = 8;
    ihdr[9] = 6; // RGBA
    const png = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr),
        chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
        chunk('IEND', Buffer.alloc(0)),
    ]);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, png);
    console.log('✓', path.relative(process.cwd(), file));
}

// ── Geometría vectorial (espacio normalizado 0..64) ──────────────────────────
const C_NAVY = [15, 23, 42];     // #0f172a
const C_BLUE = [29, 78, 216];    // #1d4ed8
const C_CYAN = [6, 182, 212];    // #06b6d4
const C_ICE = [186, 230, 253];   // #bae6fd
const C_SPARK = [103, 232, 249]; // #67e8f9
const C_WHITE = [255, 255, 255];

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

function mixColor(c1, c2, t) {
    const k = clamp(t, 0, 1);
    return [
        c1[0] + (c2[0] - c1[0]) * k,
        c1[1] + (c2[1] - c1[1]) * k,
        c1[2] + (c2[2] - c1[2]) * k
    ];
}

function blendOver(dst, src, alpha) {
    const a = clamp(alpha, 0, 1);
    return [
        dst[0] * (1 - a) + src[0] * a,
        dst[1] * (1 - a) + src[1] * a,
        dst[2] * (1 - a) + src[2] * a
    ];
}

// SDF de hexágono apuntado arriba/abajo con esquinas suavizadas
function sdHexagon(px, py, radius, cornerRadius) {
    const k = [-0.866025404, 0.5, 0.577350269];
    let x = Math.abs(px);
    let y = Math.abs(py);
    // Rotar 90 grados para hexágono vertical (punta arriba y abajo)
    const rx = y;
    const ry = x;
    const dot = 2 * Math.min(k[0] * rx + k[1] * ry, 0);
    let qx = rx - dot * k[0];
    let qy = ry - dot * k[1];
    qx -= clamp(qx, -k[2] * radius, k[2] * radius);
    qy -= radius;
    return Math.hypot(qx, qy) * Math.sign(qy) - cornerRadius;
}

// Distancia a un segmento de línea
function sdSegment(px, py, ax, ay, bx, by) {
    const pax = px - ax;
    const pay = py - ay;
    const bax = bx - ax;
    const bay = by - ay;
    const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay || 1), 0, 1);
    return Math.hypot(pax - bax * h, pay - bay * h);
}

// Polilínea densa para la gota energética (contorno cerrado simplificado)
const DROPLET_PTS = (() => {
    const pts = [];
    // Arco inferior circular desde ángulo -15° a 195° centrado en (32, 36.8), radio 14.2
    const cx = 32;
    const cy = 36.8;
    const r = 14.1;
    for (let i = 0; i <= 24; i++) {
        const ang = (-10 + (200 * i) / 24) * (Math.PI / 180);
        pts.push([cx + Math.cos(ang) * r, cy + Math.sin(ang) * r]);
    }
    // Subida izquierda hacia la punta (32, 13.0)
    const lx0 = cx + Math.cos(190 * Math.PI / 180) * r;
    const ly0 = cy + Math.sin(190 * Math.PI / 180) * r;
    for (let i = 1; i <= 12; i++) {
        const t = i / 12;
        const x = (1 - t) * (1 - t) * lx0 + 2 * (1 - t) * t * 18.8 + t * t * 32;
        const y = (1 - t) * (1 - t) * ly0 + 2 * (1 - t) * t * 25.5 + t * t * 13.0;
        pts.push([x, y]);
    }
    // Bajada derecha desde (32, 13.0)
    const rx1 = cx + Math.cos(-10 * Math.PI / 180) * r;
    const ry1 = cy + Math.sin(-10 * Math.PI / 180) * r;
    for (let i = 1; i <= 11; i++) {
        const t = i / 12;
        const x = (1 - t) * (1 - t) * 32 + 2 * (1 - t) * t * 45.2 + t * t * rx1;
        const y = (1 - t) * (1 - t) * 13.0 + 2 * (1 - t) * t * 25.5 + t * t * ry1;
        pts.push([x, y]);
    }
    return pts;
})();

function sdPolygon(px, py, pts) {
    let d2 = Infinity;
    let s = 1;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const ax = pts[j][0];
        const ay = pts[j][1];
        const bx = pts[i][0];
        const by = pts[i][1];
        const ex = bx - ax;
        const ey = by - ay;
        const wx = px - ax;
        const wy = py - ay;
        const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1), 0, 1);
        const dx = wx - ex * t;
        const dy = wy - ey * t;
        d2 = Math.min(d2, dx * dx + dy * dy);
        const c1 = py >= ay;
        const c2 = py < by;
        const c3 = ex * wy > ey * wx;
        if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s *= -1;
    }
    return s * Math.sqrt(d2);
}

// Curva S vectorizada en espacio 0..64 mediante cúbica por tramos
function sampleCubic(p0, p1, p2, p3, steps = 20) {
    const out = [];
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
        const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
        out.push([x, y]);
    }
    return out;
}

const S_CURVE_PTS = [
    ...sampleCubic([38.8, 26.5], [38.8, 23.6], [35.8, 21.8], [31.8, 21.8], 16),
    ...sampleCubic([31.8, 21.8], [27.8, 21.8], [25.1, 23.85], [25.1, 26.75], 16).slice(1),
    ...sampleCubic([25.1, 26.75], [25.1, 29.8], [27.9, 31.05], [32.3, 32.05], 16).slice(1),
    ...sampleCubic([32.3, 32.05], [36.6, 33.05], [39.3, 34.4], [39.3, 37.95], 16).slice(1),
    ...sampleCubic([39.3, 37.95], [39.3, 41.45], [36.15, 43.9], [31.65, 43.9], 16).slice(1),
    ...sampleCubic([31.65, 43.9], [27.45, 43.9], [24.45, 41.8], [23.95, 38.65], 16).slice(1),
];

function sdSCurve(px, py) {
    let d = Infinity;
    for (let i = 0; i < S_CURVE_PTS.length - 1; i++) {
        const a = S_CURVE_PTS[i];
        const b = S_CURVE_PTS[i + 1];
        d = Math.min(d, sdSegment(px, py, a[0], a[1], b[0], b[1]));
    }
    return d;
}

function getBrandGradient(ux, uy) {
    // Gradiente diagonal (#0f172a -> #1d4ed8 -> #06b6d4)
    const t = clamp(((ux - 8) + (uy - 6)) / 98, 0, 1);
    return t < 0.52
        ? mixColor(C_NAVY, C_BLUE, t / 0.52)
        : mixColor(C_BLUE, C_CYAN, (t - 0.52) / 0.48);
}

function makeIcon(size, { maskable = false, opaqueRoundedBg = false } = {}) {
    const SAMPLE = 3; // supermuestreo 3x3 por píxel
    const scale = maskable ? 0.78 : 0.94;
    const half = 32;

    const evalSample = (sx, sy) => {
        // Mapear coordenada de píxel a espacio 0..64 centrado
        const nx = ((sx / size) - 0.5) * (64 / scale) + half;
        const ny = ((sy / size) - 0.5) * (64 / scale) + half;

        const baseGrad = getBrandGradient(
            (sx / size) * 64,
            (sy / size) * 64
        );

        let rgb = maskable || opaqueRoundedBg ? baseGrad : [0, 0, 0];
        let alpha = maskable || opaqueRoundedBg ? 1 : 0;

        // Hexágono principal
        const hexDist = sdHexagon(nx - 32, ny - 32, 22.8, 3.8);
        const hexAlpha = clamp(0.8 - hexDist * 1.4, 0, 1);

        if (hexAlpha > 0) {
            const hexGrad = getBrandGradient(nx, ny);
            if (maskable || opaqueRoundedBg) {
                rgb = blendOver(rgb, hexGrad, hexAlpha);
            } else {
                rgb = hexGrad;
                alpha = Math.max(alpha, hexAlpha);
            }
        }

        // Bisel interior del hexágono
        const innerHexDist = Math.abs(sdHexagon(nx - 32, ny - 32, 20.6, 3.2)) - 0.65;
        const innerStrokeAlpha = clamp(0.8 - innerHexDist * 1.6, 0, 1) * 0.38;
        if (innerStrokeAlpha > 0) {
            rgb = blendOver(rgb, C_SPARK, innerStrokeAlpha);
        }

        // Gota energética interior
        const dropDist = sdPolygon(nx, ny, DROPLET_PTS);
        const dropFillAlpha = clamp(0.75 - dropDist * 1.4, 0, 1) * 0.28;
        if (dropFillAlpha > 0) {
            rgb = blendOver(rgb, C_NAVY, dropFillAlpha);
        }
        const dropStrokeDist = Math.abs(dropDist) - 0.6;
        const dropStrokeAlpha = clamp(0.75 - dropStrokeDist * 1.4, 0, 1) * 0.5;
        if (dropStrokeAlpha > 0) {
            rgb = blendOver(rgb, C_SPARK, dropStrokeAlpha);
        }

        // Monograma "S"
        const sDist = sdSCurve(nx, ny) - 2.25;
        const sAlpha = clamp(0.8 - sDist * 1.5, 0, 1);
        if (sAlpha > 0) {
            const sGrad = mixColor(C_WHITE, C_ICE, clamp((ny - 21) / 23, 0, 1));
            rgb = blendOver(rgb, sGrad, sAlpha);
            alpha = Math.max(alpha, sAlpha);
        }

        // Chispa de flujo energético superior
        const sparkDist = Math.hypot(nx - 39.5, ny - 21.2) - 2.1;
        const sparkAlpha = clamp(0.8 - sparkDist * 1.5, 0, 1);
        if (sparkAlpha > 0) {
            rgb = blendOver(rgb, C_SPARK, sparkAlpha);
            alpha = Math.max(alpha, sparkAlpha);
        }

        return [rgb[0], rgb[1], rgb[2], alpha];
    };

    return (x, y) => {
        let rsum = 0;
        let gsum = 0;
        let bsum = 0;
        let asum = 0;
        for (let j = 0; j < SAMPLE; j++) {
            for (let i = 0; i < SAMPLE; i++) {
                const [sr, sg, sb, sa] = evalSample(x + (i + 0.5) / SAMPLE, y + (j + 0.5) / SAMPLE);
                rsum += sr * sa;
                gsum += sg * sa;
                bsum += sb * sa;
                asum += sa;
            }
        }
        const n = SAMPLE * SAMPLE;
        const avgA = asum / n;
        if (avgA <= 0.001) return [0, 0, 0, 0];
        return [
            Math.round(clamp(rsum / asum, 0, 255)),
            Math.round(clamp(gsum / asum, 0, 255)),
            Math.round(clamp(bsum / asum, 0, 255)),
            Math.round(clamp(avgA * 255, 0, 255))
        ];
    };
}

writePNG(path.join(OUT_DIR, 'icon-192.png'), 192, makeIcon(192));
writePNG(path.join(OUT_DIR, 'icon-512.png'), 512, makeIcon(512));
writePNG(path.join(OUT_DIR, 'icon-maskable-512.png'), 512, makeIcon(512, { maskable: true }));
writePNG(path.join(OUT_DIR, 'apple-touch-icon.png'), 180, makeIcon(180, { opaqueRoundedBg: true }));
console.log('Iconos oficiales SIPE generados en public/icons/');
