import fs from 'node:fs'
import path from 'node:path'

/**
 * Script de pré-build que sincroniza a versão de package.json com:
 * 1. public/sw.js (APP_VERSION)
 * 2. src/lib/pwa-register.ts (APP_VERSION)
 * 3. index.html (placeholders __APP_VERSION__ e query params de cache-busting)
 * 4. public/version.json (version e buildTime)
 */
async function syncAppVersion() {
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

  // 0.1 Gerar public/delivery-conclusions.json a partir de src/data/deliveryConclusions.ts para busca dinâmica
  try {
    const deliveryTsPath = path.join(rootDir, 'src/data/deliveryConclusions.ts')
    if (fs.existsSync(deliveryTsPath)) {
      // Extrair data de atualização e versão corrente
      const deliveryTs = fs.readFileSync(deliveryTsPath, 'utf8')
      const lastUpdateMatch = deliveryTs.match(
        /export const LAST_DELIVERY_UPDATE\s*=\s*['"]([^'"]+)['"]/,
      )
      const lastUpdate = lastUpdateMatch ? lastUpdateMatch[1] : 'Recente'

      // Importar ou ler itens dinamicamente: extrai os itens do array DELIVERY_CONCLUSIONS
      const itemsMatch = deliveryTs.match(
        /export const DELIVERY_CONCLUSIONS:\s*DeliveryConclusionItem\[\]\s*=\s*(\[[\s\S]*?\n\])/,
      )
      if (itemsMatch) {
        // Avaliação segura do array literal
        const evalFunc = new Function(`return ${itemsMatch[1]}`)
        const items = evalFunc()
        const targetJson = {
          version: `v${version}`,
          lastUpdate: lastUpdate,
          updatedAt: buildTime,
          items: items,
        }
        const deliveryJsonPath = path.join(rootDir, 'public/delivery-conclusions.json')
        fs.writeFileSync(deliveryJsonPath, JSON.stringify(targetJson, null, 2) + '\n', 'utf8')
        console.log(
          `[prebuild-sync] public/delivery-conclusions.json gerado com ${items.length} itens`,
        )
      }
    }
  } catch (err) {
    console.warn('[prebuild-sync] Aviso ao gerar public/delivery-conclusions.json:', err.message)
  }

  // 1. Sincronizar public/sw.js e emitir cópia versionada public/sw-<versão>.js
  const swPath = path.join(rootDir, 'public/sw.js')
  if (fs.existsSync(swPath)) {
    let swContent = fs.readFileSync(swPath, 'utf8')
    swContent = swContent.replace(/const APP_VERSION = '.*?'/, `const APP_VERSION = '${version}'`)
    // Garantir que sw.js sempre contenha skipWaiting() e clients.claim()
    if (!swContent.includes('self.skipWaiting()')) {
      console.warn('[prebuild-sync] Inserindo self.skipWaiting() ausente no sw.js')
      swContent = swContent.replace(
        "self.addEventListener('install', (event) => {",
        "self.addEventListener('install', (event) => {\n  self.skipWaiting()",
      )
    }
    if (!swContent.includes('self.clients.claim()') && !swContent.includes('clients.claim()')) {
      console.warn('[prebuild-sync] Inserindo clients.claim() ausente no sw.js')
      swContent = swContent.replace(
        "self.addEventListener('activate', (event) => {",
        "self.addEventListener('activate', (event) => {\n  self.clients.claim()",
      )
    }
    fs.writeFileSync(swPath, swContent, 'utf8')
    console.log(`[prebuild-sync] public/sw.js atualizado para v${version}`)

    // Também atualizar dist/sw.js se dist já existir durante builds parciais
    const distSwPath = path.join(rootDir, 'dist/sw.js')
    if (fs.existsSync(distSwPath)) {
      fs.writeFileSync(distSwPath, swContent, 'utf8')
    }

    // Também emitir o SW com nome versionado (ex: public/sw-0.0.83.js) para compatibilidade retroativa
    const versionedSwPath = path.join(rootDir, `public/sw-${version}.js`)
    fs.writeFileSync(versionedSwPath, swContent, 'utf8')
    console.log(`[prebuild-sync] public/sw-${version}.js gerado com sucesso`)
  }

  // 1.1 Se dist/version.json existir, atualizar também
  const distVersionJsonPath = path.join(rootDir, 'dist/version.json')
  if (fs.existsSync(distVersionJsonPath)) {
    fs.writeFileSync(distVersionJsonPath, JSON.stringify(versionData, null, 2) + '\n', 'utf8')
  }

  // 2. Sincronizar src/lib/pwa-register.ts (APP_VERSION e BUILD_INFO.buildDate)
  const pwaRegisterPath = path.join(rootDir, 'src/lib/pwa-register.ts')
  if (fs.existsSync(pwaRegisterPath)) {
    let pwaReg = fs.readFileSync(pwaRegisterPath, 'utf8')
    pwaReg = pwaReg.replace(
      /export const APP_VERSION = '.*?'/,
      `export const APP_VERSION = '${version}'`,
    )
    pwaReg = pwaReg.replace(/buildDate:\s*['"][^'"]*['"]/, `buildDate: '${buildTime}'`)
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
    // Atualiza meta name="app-version" (com ou sem barra final)
    indexHtml = indexHtml.replace(
      /<meta name="app-version" content=".*?"\s*\/?>/,
      `<meta name="app-version" content="${version}" />`,
    )
    // Atualiza query strings tipo ?v=0.0.XX
    indexHtml = indexHtml.replace(/\?v=0\.\d+\.\d+/g, `?v=${version}`)
    fs.writeFileSync(indexPath, indexHtml, 'utf8')
    console.log(`[prebuild-sync] index.html sincronizado com versão v${version}`)
  }
}

syncAppVersion()

// 4. Executar verificação estrita do rodapé de impressão
try {
  const currentRoot = process.cwd()
  const printVerifyPath = path.join(currentRoot, 'scripts/verify-print-footer.mjs')
  if (fs.existsSync(printVerifyPath)) {
    console.log('[prebuild-sync] Executando scripts/verify-print-footer.mjs...')
    const { execSync } = await import('node:child_process')
    execSync('node scripts/verify-print-footer.mjs', { stdio: 'inherit' })
  }
} catch (err) {
  console.error('[prebuild-sync] Falha na verificação do rodapé de impressão:', err)
  process.exit(1)
}
