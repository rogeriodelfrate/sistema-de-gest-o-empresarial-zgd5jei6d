import fs from 'node:fs'
import path from 'node:path'

/**
 * Script de pré-build que sincroniza a versão de package.json com:
 * 1. public/sw.js (APP_VERSION)
 * 2. src/lib/pwa-register.ts (APP_VERSION)
 * 3. index.html (placeholders __APP_VERSION__ e query params de cache-busting)
 * 4. public/version.json (version e buildTime)
 */
function syncAppVersion() {
  const rootDir = process.cwd()
  const pkgPath = path.join(rootDir, 'package.json')
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
  const version = pkg.version || '0.0.174'
  const buildTime = new Date().toISOString()

  console.log(`[prebuild-sync] Sincronizando versão v${version} nos arquivos essenciais...`)

  // 0. Gerar public/version.json
  const versionJsonPath = path.join(rootDir, 'public/version.json')
  const versionData = {
    version: version,
    buildTime: buildTime,
  }
  fs.writeFileSync(versionJsonPath, JSON.stringify(versionData, null, 2) + '\n', 'utf8')
  console.log(`[prebuild-sync] public/version.json gerado com sucesso (v${version}, ${buildTime})`)

  // 1. Sincronizar public/sw.js e emitir cópia versionada public/sw-<versão>.js
  const swPath = path.join(rootDir, 'public/sw.js')
  if (fs.existsSync(swPath)) {
    let swContent = fs.readFileSync(swPath, 'utf8')
    swContent = swContent.replace(/const APP_VERSION = '.*?'/, `const APP_VERSION = '${version}'`)
    fs.writeFileSync(swPath, swContent, 'utf8')
    console.log(`[prebuild-sync] public/sw.js atualizado para v${version}`)

    // Também emitir o SW com nome versionado (ex: public/sw-0.0.83.js)
    const versionedSwPath = path.join(rootDir, `public/sw-${version}.js`)
    fs.writeFileSync(versionedSwPath, swContent, 'utf8')
    console.log(`[prebuild-sync] public/sw-${version}.js gerado com sucesso`)
  }

  // 2. Sincronizar src/lib/pwa-register.ts
  const pwaRegisterPath = path.join(rootDir, 'src/lib/pwa-register.ts')
  if (fs.existsSync(pwaRegisterPath)) {
    let pwaReg = fs.readFileSync(pwaRegisterPath, 'utf8')
    pwaReg = pwaReg.replace(
      /export const APP_VERSION = '.*?'/,
      `export const APP_VERSION = '${version}'`,
    )
    fs.writeFileSync(pwaRegisterPath, pwaReg, 'utf8')
    console.log(`[prebuild-sync] src/lib/pwa-register.ts atualizado para v${version}`)
  }

  // 3. Sincronizar index.html (substituir __APP_VERSION__, CURRENT_APP_VERSION, meta app-version e query strings)
  const indexPath = path.join(rootDir, 'index.html')
  if (fs.existsSync(indexPath)) {
    let indexHtml = fs.readFileSync(indexPath, 'utf8')
    // Substitui __APP_VERSION__
    indexHtml = indexHtml.replace(/__APP_VERSION__/g, version)
    // Atualiza CURRENT_APP_VERSION no script de self-healing inline
    indexHtml = indexHtml.replace(
      /var CURRENT_APP_VERSION = '.*?';/,
      `var CURRENT_APP_VERSION = '${version}';`,
    )
    // Atualiza meta name="app-version"
    indexHtml = indexHtml.replace(
      /<meta name="app-version" content=".*?" \/>/,
      `<meta name="app-version" content="${version}" />`,
    )
    // Atualiza query strings tipo ?v=0.0.XX
    indexHtml = indexHtml.replace(/\?v=0\.\d+\.\d+/g, `?v=${version}`)
    fs.writeFileSync(indexPath, indexHtml, 'utf8')
    console.log(`[prebuild-sync] index.html sincronizado com versão v${version}`)
  }
}

syncAppVersion()
