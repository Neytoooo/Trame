const { spawn } = require('child_process');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PORT = process.env.PORT || '3000';
const nextBin = path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');

console.log('[KOTA] Démarrage automatique de KOTA Web + connexion Mobile...');

const webProc = spawn(process.execPath, [nextBin, 'dev', '-H', '0.0.0.0', '-p', PORT], {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env,
});

const tunnelProc = spawn(process.execPath, [path.join(__dirname, 'tunnel-manager.cjs')], {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env,
});

function cleanup() {
    try {
        tunnelProc.kill();
    } catch {}
    try {
        webProc.kill();
    } catch {}
    process.exit(0);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);

webProc.on('exit', (code) => {
    try {
        tunnelProc.kill();
    } catch {}
    process.exit(code ?? 0);
});
