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
  const version = pkg.version || '0.0.174'

  const swSource = path.join(rootDir, `public/sw-${version}.js`)
  const swFallback = path.join(rootDir, 'public/sw.js')
  const activeSource = fs.existsSync(swSource) ? swSource : swFallback

  if (!fs.existsSync(activeSource)) {
    console.warn('[postbuild-copy] Nenhum sw.js encontrado em public/')
    return
  }

  const content = fs.readFileSync(activeSource, 'utf8')

  const targetDirs = ['dist', 'dev-dist']
  const versionJsonSource = path.join(rootDir, 'public/version.json')
  const versionJsonContent = fs.existsSync(versionJsonSource)
    ? fs.readFileSync(versionJsonSource, 'utf8')
    : JSON.stringify({ version, buildTime: new Date().toISOString() }, null, 2)

  const deliveryJsonSource = path.join(rootDir, 'public/delivery-conclusions.json')
  const deliveryJsonContent = fs.existsSync(deliveryJsonSource)
    ? fs.readFileSync(deliveryJsonSource, 'utf8')
    : null

  for (const dirName of targetDirs) {
    const dirPath = path.join(rootDir, dirName)
    if (fs.existsSync(dirPath)) {
      // 1. Gravar sw.js
      fs.writeFileSync(path.join(dirPath, 'sw.js'), content, 'utf8')
      // 2. Gravar sw-<version>.js
      fs.writeFileSync(path.join(dirPath, `sw-${version}.js`), content, 'utf8')
      // 3. Garantir version.json em dist e dev-dist
      fs.writeFileSync(path.join(dirPath, 'version.json'), versionJsonContent, 'utf8')
      // 4. Garantir delivery-conclusions.json em dist e dev-dist
      if (deliveryJsonContent) {
        fs.writeFileSync(
          path.join(dirPath, 'delivery-conclusions.json'),
          deliveryJsonContent,
          'utf8',
        )
      }

      // 5. Garantir _headers em dist e dev-dist se existir em public/
      const headersSource = path.join(rootDir, 'public/_headers')
      if (fs.existsSync(headersSource)) {
        fs.writeFileSync(
          path.join(dirPath, '_headers'),
          fs.readFileSync(headersSource, 'utf8'),
          'utf8',
        )
      }

      // 6. Garantir que outros sw-*.js mais recentes também estejam presentes se existirem
      const publicFiles = fs.readdirSync(path.join(rootDir, 'public'))
      for (const f of publicFiles) {
        if (f.startsWith('sw-') && f.endsWith('.js')) {
          fs.writeFileSync(
            path.join(dirPath, f),
            fs.readFileSync(path.join(rootDir, 'public', f), 'utf8'),
            'utf8',
          )
        }
      }

      console.log(
        `[postbuild-copy] Service workers, version.json, delivery-conclusions.json e _headers copiados para ${dirName}/`,
      )
    }
  }
}

postBuildCopy()
