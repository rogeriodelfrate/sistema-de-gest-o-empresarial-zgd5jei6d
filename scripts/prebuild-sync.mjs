import fs from 'node:fs'
import path from 'node:path'

/**
 * Pré-build:
 * 0. Executa scripts/repair-conflicts.mjs --apply (reparo determinístico de
 *    conflitos de merge em pocketbase/hooks — fail-fast: se a sintaxe do
 *    resultado for inválida, nada é gravado e o build aborta).
 * 1. Sincroniza src/lib/appVersion.ts (módulo GERADO — fonte única de versão) com package.json
 * 2. Gera public/version.json (consumido pelo pwa-register p/ detectar versão remota)
 * 3. Gera public/backend-config.json (consumido por backendUrlRuntime.ts em runtime)
 * 4. Injeta a versão em public/sw.js e public/index.html (sem hardcode manual)
 */

async function repairConflicts() {
  const { execFileSync } = await import('node:child_process')
  console.log('[prebuild-sync] Executando reparo de conflitos (repair-conflicts.mjs)…')
  try {
    const out = execFileSync(process.execPath, ['scripts/repair-conflicts.mjs', '--apply'], {
      cwd: process.cwd(),
      encoding: 'utf8',
    })
    // Reparo do cabeçalho de InvoicesList.tsx (colisão patch_file + '=======')
    const outHeader = execFileSync(
      process.execPath,
      ['scripts/repair-invoiceslist-header.mjs', '--apply'],
      {
        cwd: process.cwd(),
        encoding: 'utf8',
      },
    )
    process.stdout.write(out)
    process.stdout.write(outHeader || '')
    console.log('[prebuild-sync] Reparo de conflitos: OK.')
  } catch (err) {
    // Fail-fast: o repair-conflicts sai com código 1 se o resultado ficar com
    // sintaxe inválida (nada quebrado é gravado nem buildado).
    process.stdout.write(err.stdout || '')
    process.stderr.write(err.stderr || String(err))
    console.error('[prebuild-sync] Reparo de conflitos FALHOU — build abortado.')
    process.exit(1)
  }
}

async function prebuildSync() {
  // Cobertura 3 layouts: o dump dos 3 modelos já foi gravado em
  // scripts/cobertura-dumps/ e é a fonte a partir de agora — o build NÃO
  // abre mais os .docx reais (o dump estourava memória no prebuild).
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

repairConflicts()
prebuildSync()
