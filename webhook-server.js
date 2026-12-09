const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const { execFile } = require('child_process');
const path = require('path');

function loadEnvFileIfPresent(filePath) {
    try {
        if (!fs.existsSync(filePath)) return;
        const content = fs.readFileSync(filePath, 'utf8');
        for (const rawLine of content.split(/\r?\n/)) {
            const line = rawLine.trim();
            if (!line || line.startsWith('#')) continue;
            const eqIdx = line.indexOf('=');
            if (eqIdx <= 0) continue;
            const key = line.slice(0, eqIdx).trim();
            let val = line.slice(eqIdx + 1).trim();
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                val = val.slice(1, -1);
            }
            if (!process.env[key]) {
                process.env[key] = val;
            }
        }
    } catch (_) {
        // Ignorar errores de lectura opcional de .env
    }
}

loadEnvFileIfPresent(path.join(__dirname, 'backend', '.env'));
loadEnvFileIfPresent(path.join(__dirname, '.env'));

const PORT = parseInt(process.env.WEBHOOK_PORT || '7778', 10);
const SECRET = process.env.WEBHOOK_SECRET;
const BRANCH = process.env.AUTO_UPDATE_BRANCH || 'main';
const PROJECT_DIR = path.resolve(__dirname);

if (!SECRET) {
    console.error('ADVERTENCIA CRÍTICA: WEBHOOK_SECRET no está configurado en las variables de entorno. Los despliegues automáticos requerirán autenticación obligatoria.');
}

const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024;
const DEPLOY_TIMEOUT_MS = 10 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQ = 20;
const DELIVERY_TTL_MS = 10 * 60 * 1000;
const MAX_DELIVERY_CACHE = 200;

const ipHits = new Map();
const seenDeliveries = new Map();

function isRateLimited(ip) {
    const now = Date.now();
    const entry = ipHits.get(ip);
    if (!entry || now > entry.resetAt) {
        ipHits.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
        if (ipHits.size > 500) {
            for (const [k, v] of ipHits.entries()) {
                if (now > v.resetAt) ipHits.delete(k);
            }
        }
        return false;
    }
    entry.count += 1;
    return entry.count > RATE_LIMIT_MAX_REQ;
}

function isDuplicateDelivery(deliveryId) {
    if (!deliveryId) return false;
    const now = Date.now();
    for (const [k, exp] of seenDeliveries.entries()) {
        if (now > exp) seenDeliveries.delete(k);
    }
    if (seenDeliveries.has(deliveryId)) return true;
    seenDeliveries.set(deliveryId, now + DELIVERY_TTL_MS);
    while (seenDeliveries.size > MAX_DELIVERY_CACHE) {
        const oldest = seenDeliveries.keys().next().value;
        if (!oldest) break;
        seenDeliveries.delete(oldest);
    }
    return false;
}

let isDeploying = false;
let pendingDeploy = false;

function runDeploy() {
    isDeploying = true;
    // Pasar solo entorno mínimo permitido a deploy.sh para no exponer JWT_SECRET / DB_PASSWORD en builds
    const deployEnv = {
        HOME: process.env.HOME || '/home/sistemas',
        USER: process.env.USER || 'sistemas',
        LANG: process.env.LANG || 'C.UTF-8',
        NODE_ENV: process.env.NODE_ENV || 'production',
        AUTO_UPDATE_BRANCH: BRANCH,
        PATH: `/home/sistemas/.local/share/pnpm:/home/sistemas/.pnpm-global/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${process.env.PATH || ''}`
    };

    execFile(
        'bash',
        [path.join(PROJECT_DIR, 'deploy.sh')],
        {
            env: deployEnv,
            cwd: PROJECT_DIR,
            maxBuffer: 25 * 1024 * 1024,
            timeout: DEPLOY_TIMEOUT_MS,
            killSignal: 'SIGTERM'
        },
        (error, stdout, stderr) => {
            if (error) {
                console.error(`Deploy error: ${error.message}`);
                if (stderr) console.error(stderr);
            } else {
                console.log(`Deploy stdout: ${stdout}`);
            }

            if (pendingDeploy) {
                pendingDeploy = false;
                console.log(`[${new Date().toISOString()}] Running queued follow-up deploy for ${BRANCH}...`);
                runDeploy();
                return;
            }
            isDeploying = false;
        }
    );
}

const server = http.createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    if (req.method === 'GET' && reqPath === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
            status: 'ok',
            isDeploying,
            pendingDeploy,
            uptime: process.uptime()
        }));
    }

    if (req.method !== 'POST') {
        res.writeHead(405, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Method Not Allowed' }));
    }

    const clientIp = req.socket?.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Too Many Requests' }));
    }

    const chunks = [];
    let totalBytes = 0;
    let payloadTooLarge = false;

    req.on('data', chunk => {
        if (payloadTooLarge) return;
        totalBytes += chunk.length;
        if (totalBytes > MAX_PAYLOAD_BYTES) {
            payloadTooLarge = true;
            if (!res.headersSent) {
                res.writeHead(413, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Payload Too Large' }));
            }
            req.destroy();
            return;
        }
        chunks.push(chunk);
    });

    req.on('end', () => {
        if (payloadTooLarge) return;
        const rawBody = Buffer.concat(chunks);
        const body = rawBody.toString('utf8');
        const sig = req.headers['x-hub-signature-256'] || '';
        const ghEvent = String(req.headers['x-github-event'] || '').toLowerCase();

        if (!SECRET) {
            res.writeHead(503, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ error: 'Webhook secret not configured on server' }));
        }

        if (!sig) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ error: 'Missing x-hub-signature-256 header' }));
        }

        try {
            const hmac = crypto.createHmac('sha256', SECRET);
            const digest = 'sha256=' + hmac.update(rawBody).digest('hex');
            const sigBuffer = Buffer.from(sig, 'utf8');
            const digestBuffer = Buffer.from(digest, 'utf8');

            if (sigBuffer.length !== digestBuffer.length || !crypto.timingSafeEqual(sigBuffer, digestBuffer)) {
                res.writeHead(401, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ error: 'Invalid signature' }));
            }
        } catch (cryptoErr) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ error: 'Signature verification failed' }));
        }

        if (ghEvent !== 'push') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ message: `Ignored GitHub event '${ghEvent || 'missing'}'. Only 'push' triggers deploy.` }));
        }

        const deliveryId = String(req.headers['x-github-delivery'] || '').trim();
        if (deliveryId && isDuplicateDelivery(deliveryId)) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ message: 'Duplicate delivery ignored' }));
        }

        try {
            const payload = JSON.parse(body || '{}');
            const ref = payload.ref || '';
            const targetRef = `refs/heads/${BRANCH}`;

            if (payload.deleted) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ message: `Ignored branch deletion event for ${ref}.` }));
            }

            if (ref !== targetRef) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ message: `Ignored push to ${ref}. Watching ${targetRef}.` }));
            }

            if (isDeploying) {
                pendingDeploy = true;
                res.writeHead(202, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ message: 'Deployment in progress; follow-up deploy queued' }));
            }

            res.writeHead(202, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Deployment started' }));

            console.log(`[${new Date().toISOString()}] GitHub Webhook triggered for ${BRANCH}. Running deploy.sh...`);
            runDeploy();
        } catch (err) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: `Bad Request: ${err.message}` }));
        }
    });
});

const shutdownWebhook = (signal) => {
    console.log(`[Webhook] Señal ${signal} recibida, cerrando servidor...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
};

process.on('SIGTERM', () => shutdownWebhook('SIGTERM'));
process.on('SIGINT', () => shutdownWebhook('SIGINT'));

server.requestTimeout = 15000;
server.headersTimeout = 10000;

server.listen(PORT, '127.0.0.1', () => {
    console.log(`SIPE Admin Webhook listening on 127.0.0.1:${PORT}`);
});
