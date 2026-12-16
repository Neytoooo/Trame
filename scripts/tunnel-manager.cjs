const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ENV_TS_PATHS = [
    path.join(__dirname, '..', 'Kota_Mobile', 'src', 'config', 'env.ts'),
    path.join(__dirname, '..', '..', 'Server', 'Kota_Mobile', 'src', 'config', 'env.ts'),
];
const TUNNEL_URL_FILE = path.join(__dirname, '..', 'data', 'tunnel_url.txt');
const CLOUD_SYNC_TOPIC = 'kota_btp_tunnel_sync_7f8a92';
const LOCAL_PORT = process.env.PORT || '3000';

let lastKnownUrl = null;
let currentChild = null;
let isShuttingDown = false;

function detectLanIp() {
    const interfaces = os.networkInterfaces();
    const candidates = [];

    for (const [name, list] of Object.entries(interfaces)) {
        if (!list) continue;
        const lower = name.toLowerCase();
        // Ignorer les interfaces virtuelles courantes sous Windows (WSL, VirtualBox, Hyper-V, VPN)
        if (
            lower.includes('vethernet') ||
            lower.includes('virtualbox') ||
            lower.includes('vmware') ||
            lower.includes('wsl') ||
            lower.includes('loopback') ||
            lower.includes('bluetooth')
        ) {
            continue;
        }
        for (const iface of list) {
            if (iface.family !== 'IPv4' || iface.internal) continue;
            if (
                iface.address.startsWith('169.254.') ||
                iface.address.startsWith('192.168.56.') ||
                iface.address.startsWith('127.')
            ) {
                continue;
            }
            candidates.push({ name: lower, address: iface.address });
        }
    }

    const preferred =
        candidates.find((c) => c.name.includes('wi-fi') || c.name.includes('wifi') || c.name.includes('ethernet')) ||
        candidates[0];

    return preferred ? preferred.address : null;
}

async function isLocalWebReady() {
    try {
        const controller = new AbortController();
        const t = setTimeout(() => controller.abort(), 2000);
        const res = await fetch(`http://127.0.0.1:${LOCAL_PORT}/api/mobile/ping`, {
            signal: controller.signal,
        });
        clearTimeout(t);
        if (!res.ok) return false;
        const data = await res.json().catch(() => null);
        return Boolean(data && data.ok);
    } catch {
        return false;
    }
}

async function publishToCloud(url) {
    if (!url || !url.startsWith('https://')) return;

    const webReady = await isLocalWebReady();
    if (!webReady) {
        return;
    }

    const lanIp = detectLanIp();
    const title = lanIp ? `KOTA|lan=http://${lanIp}:${LOCAL_PORT}` : 'KOTA Tunnel Actif';

    try {
        const res = await fetch(`https://ntfy.sh/${CLOUD_SYNC_TOPIC}`, {
            method: 'POST',
            body: url,
            headers: {
                Title: title,
                Priority: 'default',
                Tags: 'rocket,mobile',
            },
        });
        if (res.ok) {
            console.log(
                `[TUNNEL] 📡 Synchronisé vers KOTA Mobile : ${url}${lanIp ? ` (Wi-Fi: http://${lanIp}:${LOCAL_PORT})` : ''}`
            );
        }
    } catch (err) {
        console.warn('[TUNNEL] ⚠️ Erreur lors de la publication cloud :', err.message);
    }
}

function updateConfigFiles(newUrl) {
    if (!newUrl || newUrl === lastKnownUrl) return;
    lastKnownUrl = newUrl;
    const lanIp = detectLanIp();
    console.log(`[TUNNEL] 🚀 Nouvelle URL active : ${newUrl}`);

    try {
        if (!fs.existsSync(path.dirname(TUNNEL_URL_FILE))) {
            fs.mkdirSync(path.dirname(TUNNEL_URL_FILE), { recursive: true });
        }
        fs.writeFileSync(TUNNEL_URL_FILE, newUrl, 'utf8');

        for (const envPath of ENV_TS_PATHS) {
            if (fs.existsSync(envPath)) {
                let content = fs.readFileSync(envPath, 'utf8');
                content = content.replace(
                    /export const ACTIVE_TUNNEL_URL = '[^']*'/g,
                    `export const ACTIVE_TUNNEL_URL = '${newUrl}'`
                );
                if (lanIp) {
                    content = content.replace(
                        /export const SERVER_LOCAL_IP = '[^']*'/g,
                        `export const SERVER_LOCAL_IP = '${lanIp}'`
                    );
                }
                fs.writeFileSync(envPath, content, 'utf8');
                console.log(`[TUNNEL] ✅ Mis à jour dans ${envPath}`);
            }
        }

        // Publier dès que Next.js répond (avec essais rapides si le serveur démarre)
        publishWhenReady(newUrl, 0);
    } catch (err) {
        console.error('[TUNNEL] ❌ Erreur lors de la mise à jour des configs:', err);
    }
}

async function publishWhenReady(url, attempt) {
    if (isShuttingDown || url !== lastKnownUrl) return;
    const ready = await isLocalWebReady();
    if (ready) {
        await publishToCloud(url);
        return;
    }
    if (attempt < 20) {
        setTimeout(() => publishWhenReady(url, attempt + 1), 2000);
    }
}

// Heartbeat toutes les 60s tant que Next.js répond localement
setInterval(() => {
    if (lastKnownUrl && !isShuttingDown) {
        publishToCloud(lastKnownUrl);
    }
}, 60 * 1000);

function startTunnel() {
    if (isShuttingDown) return;
    console.log('[TUNNEL] Démarrage de la connexion automatique KOTA Web <-> Mobile...');
    const child = spawn(
        'ssh',
        [
            '-T',
            '-o', 'StrictHostKeyChecking=no',
            '-o', 'ServerAliveInterval=15',
            '-o', 'ServerAliveCountMax=3',
            '-R', `80:127.0.0.1:${LOCAL_PORT}`,
            'nokey@localhost.run',
        ],
        {
            stdio: ['ignore', 'pipe', 'pipe'],
        }
    );
    currentChild = child;

    const onOutput = (chunk) => {
        const text = chunk.toString();
        const match = text.match(/https:\/\/[a-z0-9.-]+\.lhr\.life/i);
        if (match && match[0]) {
            updateConfigFiles(match[0]);
        }
    };

    child.stdout.on('data', onOutput);
    child.stderr.on('data', onOutput);

    child.on('close', (code) => {
        if (isShuttingDown) return;
        console.warn(`[TUNNEL] ⚠️ Déconnexion du tunnel (code ${code}). Reconnexion dans 3s...`);
        setTimeout(startTunnel, 3000);
    });

    child.on('error', (err) => {
        if (isShuttingDown) return;
        console.error('[TUNNEL] ❌ Erreur processus tunnel:', err.message);
        setTimeout(startTunnel, 5000);
    });
}

function shutdown() {
    isShuttingDown = true;
    if (currentChild) {
        try {
            currentChild.kill();
        } catch {}
    }
    process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

startTunnel();
