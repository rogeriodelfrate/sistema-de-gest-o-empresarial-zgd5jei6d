import fs from 'node:fs'
import path from 'node:path'

/**
 * Pré-build:
 * 1. Sincroniza src/lib/appVersion.ts (módulo GERADO — fonte única de versão) com package.json
 * 2. Gera public/version.json (consumido pelo pwa-register p/ detectar versão remota)
 * 3. Gera public/backend-config.json (consumido por backendUrlRuntime.ts em runtime)
 * 4. Injeta a versão em public/sw.js e public/index.html (sem hardcode manual)
 */

async function prebuildSync() {
  // TEMPORÁRIO (etapa 1 Cobertura 3 layouts): dump dos 3 modelos em
  // scripts/cobertura-dumps/ — o log vai para o console e o resultado para
  // scripts/qa-log.txt (a automação lê os arquivos gravados).
  try {
    await import('./dump-cobertura-3-modelos.mjs')
  } catch (e) {
    console.warn('[prebuild-sync] dump falhou:', e)
  }
  const rootDir = process.cwd()
  const pkgPath = path.join(rootDir, 'package.json')
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
  const version = pkg.version || '0.0.0'
  const buildTime = new Date().toISOString()

  // 1. src/lib/appVersion.ts (módulo gerado, repassado por src/lib/buildVersion.ts)
  const appVersionTs = `/**
 * Módulo GERADO no pré-build (scripts/prebuild-sync.mjs) — NÃO editar manualmente.
 * Fonte da versão: package.json → este arquivo → todos os consumidores.
 */
export const APP_VERSION = '${version}'
`
  fs.writeFileSync(path.join(rootDir, 'src/lib/appVersion.ts'), appVersionTs, 'utf8')

  // 2. public/version.json
  const versionJson = JSON.stringify({ version, buildTime }, null, 2)
  fs.writeFileSync(path.join(rootDir, 'public/version.json'), versionJson, 'utf8')

  // 3. public/backend-config.json (URL da env no momento do build — fallback de runtime)
  const envUrl = (process.env.VITE_POCKETBASE_URL || '').replace(/\/+$/, '')
  const backendConfig = JSON.stringify({ backendUrl: envUrl, buildTime }, null, 2)
  fs.writeFileSync(path.join(rootDir, 'public/backend-config.json'), backendConfig, 'utf8')

  // 4. public/sw.js — substitui marcador de versão
  const swPath = path.join(rootDir, 'public/sw.js')
  if (fs.existsSync(swPath)) {
    const sw = fs.readFileSync(swPath, 'utf8')
    const swReplaced = sw.replace(
      /const APP_VERSION = ['"][^'"]*['"]/,
      `const APP_VERSION = '${version}'`,
    )
    fs.writeFileSync(swPath, swReplaced, 'utf8')
  }

  // 5. public/index.html — meta app-version (se existir em public/)
  const htmlPath = path.join(rootDir, 'public/index.html')
  if (fs.existsSync(htmlPath)) {
    const html = fs.readFileSync(htmlPath, 'utf8')
    const htmlReplaced = html.replace(
      /(<meta\s+name="app-version"\s+content=")[^"]*(")/,
      `$1${version}$2`,
    )
    fs.writeFileSync(htmlPath, htmlReplaced, 'utf8')
  }

  console.log(`[prebuild-sync] Versão sincronizada: ${version}`)
}

prebuildSync()
