const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { pathToFileURL } = require('node:url');
const express = require('express');

const webExplorerRouter = require('../routes/webExplorer');
const remoteSsrfGuard = require('../../services/remote-browser/ssrfGuard');
const {
    registerRemoteSessionOwnership,
    getUserRemoteSession
} = require('../services/remoteBrowserBridge');
const {
    isPrivateIpAddress,
    validatePublicWebUrl,
    assertPublicHostDns,
    evaluateFrameHeaders,
    evaluateDownloadHeaders,
    sanitizeDownloadFilename,
    validateCaptureExtension
} = webExplorerRouter;

describe('ADM-0038: Explorador Web Externo (SSRF, headers de iframe, descargas y cableado UI)', () => {
    it('bloquea direcciones privadas, loopback, esquemas peligrosos y puertos no estándar', async () => {
        assert.equal(isPrivateIpAddress('127.0.0.1'), true);
        assert.equal(isPrivateIpAddress('10.20.30.40'), true);
        assert.equal(isPrivateIpAddress('172.16.0.1'), true);
        assert.equal(isPrivateIpAddress('192.168.1.10'), true);
        assert.equal(isPrivateIpAddress('169.254.169.254'), true);
        assert.equal(isPrivateIpAddress('::1'), true);
        assert.equal(isPrivateIpAddress('::ffff:192.168.1.1'), true);
        assert.equal(isPrivateIpAddress('8.8.8.8'), false);

        for (const bad of [
            '',
            'javascript:alert(1)',
            'file:///etc/passwd',
            'http://localhost:5001/api/health',
            'https://user:pass@dgehm.gob.sv',
            'https://nas.local',
            'http://192.168.31.222:5000',
            'https://dgehm.gob.sv:8443'
        ]) {
            const res = validatePublicWebUrl(bad);
            assert.equal(res.ok, false, `Debió rechazar URL insegura: ${bad}`);
        }

        const okDomain = validatePublicWebUrl('dgehm.gob.sv');
        assert.equal(okDomain.ok, true);
        assert.equal(okDomain.url, 'https://dgehm.gob.sv/');

        await assert.rejects(
            () => assertPublicHostDns('fake-internal.example.com', async () => [{ address: '10.0.0.5', family: 4 }]),
            (err) => err.status === 403
        );
    });

    it('detecta correctamente restricciones X-Frame-Options y CSP frame-ancestors', () => {
        const denyRes = evaluateFrameHeaders({ 'x-frame-options': 'DENY' }, 'www.bancoagricola.com');
        assert.equal(denyRes.embeddable, false);
        assert.match(denyRes.blockReason, /X-Frame-Options|marco/i);

        const sameOriginExt = evaluateFrameHeaders({ 'x-frame-options': 'SAMEORIGIN' }, 'www.baccredomatic.com');
        assert.equal(sameOriginExt.embeddable, false);

        const sameOriginSelf = evaluateFrameHeaders({ 'x-frame-options': 'SAMEORIGIN' }, 'admin.sipesv.com');
        assert.equal(sameOriginSelf.embeddable, true);

        const cspBlocked = evaluateFrameHeaders({
            'content-security-policy': "default-src 'self'; frame-ancestors 'self'"
        }, 'portal.externo.com');
        assert.equal(cspBlocked.embeddable, false);
        assert.match(cspBlocked.blockReason, /frame-ancestors/i);

        const cspAllowed = evaluateFrameHeaders({
            'x-frame-options': 'SAMEORIGIN',
            'content-security-policy': "frame-ancestors 'self' https://admin.sipesv.com"
        }, 'portal.partner.com');
        assert.equal(cspAllowed.embeddable, true);

        const openSite = evaluateFrameHeaders({ 'content-type': 'text/html' }, 'dgehm.gob.sv');
        assert.equal(openSite.embeddable, true);
        assert.equal(openSite.blockReason, null);
    });

    it('detecta archivos descargables por cabeceras/extensión y bloquea ejecutables peligrosos', () => {
        const pdfDisp = evaluateDownloadHeaders({
            'content-type': 'application/pdf',
            'content-disposition': 'attachment; filename="Extracto BAC 12.pdf"',
            'content-length': '204800'
        }, 'https://portal.banco.example/download');
        assert.equal(pdfDisp.isDownloadable, true);
        assert.equal(pdfDisp.suggestedFileName, 'Extracto_BAC_12.pdf');
        assert.equal(pdfDisp.contentLength, 204800);

        const xlsxUrl = evaluateDownloadHeaders({
            'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        }, 'https://dgehm.gob.sv/precios_quincena.xlsx');
        assert.equal(xlsxUrl.isDownloadable, true);
        assert.equal(xlsxUrl.suggestedFileName, 'precios_quincena.xlsx');

        const htmlPage = evaluateDownloadHeaders({
            'content-type': 'text/html; charset=utf-8'
        }, 'https://www.mh.gob.sv/index.html');
        assert.equal(htmlPage.isDownloadable, false);

        assert.equal(sanitizeDownloadFilename('../../malware?.pdf', 'application/pdf'), 'malware_.pdf');
        assert.equal(validateCaptureExtension('reporte.pdf', 'application/pdf').ok, true);
        assert.equal(validateCaptureExtension('estado.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').ok, true);
        assert.equal(validateCaptureExtension('payload.exe', 'application/octet-stream').ok, false);
        assert.equal(validateCaptureExtension('script.ps1', 'text/plain').ok, false);
        assert.equal(validateCaptureExtension('page.html', 'text/html').ok, false);
    });

    it('protege todos los endpoints de /api/web-explorer contra accesos sin autenticar', async () => {
        const app = express();
        app.use(express.json());
        app.use('/api/web-explorer', webExplorerRouter);

        const srv = http.createServer(app);
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
        const { port } = srv.address();
        const base = `http://127.0.0.1:${port}`;

        try {
            const checkRes = await fetch(`${base}/api/web-explorer/check?url=https://dgehm.gob.sv`);
            assert.equal(checkRes.status, 401);

            const listRes = await fetch(`${base}/api/web-explorer/downloads`);
            assert.equal(listRes.status, 401);

            const capRes = await fetch(`${base}/api/web-explorer/downloads/capture-url`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: 'https://dgehm.gob.sv', mode: 'screen' })
            });
            assert.equal(capRes.status, 401);

            const upRes = await fetch(`${base}/api/web-explorer/downloads/upload`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ filename: 'test.pdf', base64Data: 'JVBERi0xLjQ=' })
            });
            assert.equal(upRes.status, 401);

            const fileRes = await fetch(`${base}/api/web-explorer/downloads/1/file`);
            assert.equal(fileRes.status, 401);

            const delRes = await fetch(`${base}/api/web-explorer/downloads/1`, { method: 'DELETE' });
            assert.equal(delRes.status, 401);

            const remStatusRes = await fetch(`${base}/api/web-explorer/remote/status`);
            assert.equal(remStatusRes.status, 401);

            const remTransferRes = await fetch(`${base}/api/web-explorer/remote/downloads/dl-1/transfer`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sessionId: 'rb-1-abc', mode: 'screen' })
            });
            assert.equal(remTransferRes.status, 401);
        } finally {
            await new Promise((resolve) => srv.close(resolve));
        }
    });

    it('valida SSRF en services/remote-browser y ownership de sesiones en remoteBrowserBridge', async () => {
        assert.equal(remoteSsrfGuard.isPrivateIpAddress('127.0.0.1'), true);
        assert.equal(remoteSsrfGuard.isPrivateIpAddress('169.254.169.254'), true);
        assert.equal(remoteSsrfGuard.isPrivateIpAddress('8.8.8.8'), false);
        assert.equal(remoteSsrfGuard.validatePublicWebUrl('http://localhost:8795/health').ok, false);
        assert.equal(remoteSsrfGuard.validatePublicWebUrl('https://sys.sipesv.com/').ok, true);
        assert.equal(remoteSsrfGuard.validatePublicWebUrl('https://www.mh.gob.sv/').ok, true);

        await assert.rejects(
            () => remoteSsrfGuard.assertPublicHostDns('interno.test', async () => [{ address: '192.168.1.1', family: 4 }]),
            (err) => err.status === 403
        );

        registerRemoteSessionOwnership('rb-7-test123', 7);
        assert.equal(getUserRemoteSession(7, 'rb-7-test123'), true);
        assert.equal(getUserRemoteSession(99, 'rb-7-test123'), false);
        assert.equal(getUserRemoteSession(7, 'rb-other'), false);
    });

    it('normaliza URLs, clasifica vistas previas en frontend y mantiene cableado en UI', async () => {
        const utilsUrl = pathToFileURL(
            path.resolve(__dirname, '..', '..', 'frontend', 'src', 'utils', 'webExplorerUtils.js')
        ).href;
        const {
            normalizeBrowserUrl,
            resolveOmniboxInput,
            extractDirectUrlCandidate,
            formatBytesHuman,
            getCapturePreviewKind,
            WEB_EXPLORER_PATH
        } = await import(utilsUrl);

        assert.equal(WEB_EXPLORER_PATH, '/dashboard/explorador-web');
        assert.equal(normalizeBrowserUrl('www.mh.gob.sv').url, 'https://www.mh.gob.sv/');
        assert.equal(normalizeBrowserUrl('javascript:void(0)').ok, false);
        assert.equal(resolveOmniboxInput('precio gasolina el salvador').url, 'https://www.bing.com/search?q=precio%20gasolina%20el%20salvador&setlang=es');
        assert.equal(resolveOmniboxInput('precio gasolina el salvador').isSearch, true);
        assert.equal(resolveOmniboxInput('hacienda').url, 'https://www.bing.com/search?q=hacienda&setlang=es');
        assert.equal(resolveOmniboxInput('hacienda', { searchEngine: 'google' }).url, 'https://www.google.com/search?q=hacienda&hl=es');
        assert.equal(resolveOmniboxInput('sys.sipesv.com').url, 'https://sys.sipesv.com/');
        assert.equal(resolveOmniboxInput('sys.sipesv.com').isSearch, false);
        assert.equal(resolveOmniboxInput('javascript:alert(1)').ok, false);
        assert.equal(extractDirectUrlCandidate('Control de Pagos'), null);
        assert.equal(extractDirectUrlCandidate('dgehm.gob.sv'), 'https://dgehm.gob.sv/');
        assert.equal(formatBytesHuman(1536), '1.5 KB');
        assert.equal(getCapturePreviewKind('factura.pdf', 'application/pdf'), 'pdf');
        assert.equal(getCapturePreviewKind('movimientos.xlsx', ''), 'spreadsheet');
        assert.equal(getCapturePreviewKind('dte.json', 'application/json'), 'text');
        assert.equal(getCapturePreviewKind('comprobante.png', 'image/png'), 'image');

        const navSrc = fs.readFileSync(path.resolve(__dirname, '..', '..', 'frontend', 'src', 'config', 'navigation.js'), 'utf8');
        const routeSrc = fs.readFileSync(path.resolve(__dirname, '..', '..', 'frontend', 'src', 'config', 'routeRegistry.jsx'), 'utf8');
        const pickerSrc = fs.readFileSync(path.resolve(__dirname, '..', '..', 'frontend', 'src', 'components', 'workspace', 'SplitScreenPicker.jsx'), 'utf8');
        const layoutSrc = fs.readFileSync(path.resolve(__dirname, '..', '..', 'frontend', 'src', 'pages', 'DashboardLayout.jsx'), 'utf8');

        assert.match(navSrc, /exploradorWebNavItem/);
        assert.match(navSrc, /\/dashboard\/explorador-web/);
        assert.match(routeSrc, /defineRoute\('explorador-web'/);
        assert.match(routeSrc, /\/dashboard\/explorador-web/);
        assert.match(pickerSrc, /entry\.keywords/);
        assert.match(pickerSrc, /extractDirectUrlCandidate/);
        assert.match(layoutSrc, /exploradorWebNavItem/);
    });
});
