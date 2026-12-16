/**
 * Retourne l'origine HTTP/HTTPS publique réelle d'une requête Next.js.
 * Corrige notamment `0.0.0.0:3000` (qui provoque ERR_ADDRESS_INVALID sur Windows
 * lorsque Next.js tourne avec `-H 0.0.0.0`) en utilisant le vrai header Host / x-forwarded-host.
 */
export function getSafeRequestOrigin(request: Request): string {
    const rawUrl = new URL(request.url)
    const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
    const hostHeader = request.headers.get('host')?.split(',')[0]?.trim()
    const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()

    let host = forwardedHost || hostHeader || rawUrl.host

    if (host.startsWith('0.0.0.0')) {
        host = host.replace(/^0\.0\.0\.0/, 'localhost')
    }

    const isLocalHost =
        host.startsWith('localhost') ||
        host.startsWith('127.0.0.1') ||
        host.startsWith('192.168.') ||
        host.startsWith('10.') ||
        host.startsWith('172.')

    const proto =
        forwardedProto ||
        (isLocalHost ? 'http' : rawUrl.protocol.replace(':', '') || 'https')

    return `${proto}://${host}`
}
