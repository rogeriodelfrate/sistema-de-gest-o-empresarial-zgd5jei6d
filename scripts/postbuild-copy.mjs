import fs from 'node:fs'
import path from 'node:path'

/**
 * Script de pós-build:
 * Garante que tanto dist/ quanto dev-dist/ contenham:
 * 1. sw.js
 * 2. sw-<version>.js (ex: sw-0.0.83.js)
 */
function postBuildCopy() {
  const rootDir = process.cwd()
  const pkgPath = path.join(rootDir, 'package.json')
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
  const version = pkg.version || '0.0.83'

  const swSource = path.join(rootDir, `public/sw-${version}.js`)
  const swFallback = path.join(rootDir, 'public/sw.js')
  const activeSource = fs.existsSync(swSource) ? swSource : swFallback

  if (!fs.existsSync(activeSource)) {
    console.warn('[postbuild-copy] Nenhum sw.js encontrado em public/')
    return
  }

  const content = fs.readFileSync(activeSource, 'utf8')

  const targetDirs = ['dist', 'dev-dist']
  for (const dirName of targetDirs) {
    const dirPath = path.join(rootDir, dirName)
    if (fs.existsSync(dirPath)) {
      // 1. Gravar sw.js
      fs.writeFileSync(path.join(dirPath, 'sw.js'), content, 'utf8')
      // 2. Gravar sw-<version>.js
      fs.writeFileSync(path.join(dirPath, `sw-${version}.js`), content, 'utf8')
      console.log(
        `[postbuild-copy] Service workers copiados para ${dirName}/ (sw.js e sw-${version}.js)`,
      )
    }
  }
}

postBuildCopy()
