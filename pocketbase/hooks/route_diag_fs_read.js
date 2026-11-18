// DIAGNÓSTICO TEMPORÁRIO — descobre a API de leitura de ARQUIVOS LOCAIS do servidor
// no JSVM desta instância (necessária para a prova inline do gerador de Cobertura
// ler o modelo .docx do repo). Sem efeitos colaterais: só loga typeof e erros.
console.log('[DIAG_FS_READ] hook carregado no boot')

routerAdd('GET', '/backend/v1/diag/fs-read', (e) => {
  const r = {}
  const tentar = (nome, fn) => {
    try {
      r[nome] = String(fn())
    } catch (err) {
      r[nome] = 'ERRO: ' + String(err).slice(0, 200)
    }
  }
  tentar('typeof_os', () => typeof $os)
  tentar('typeof_filesystem', () => typeof $filesystem)
  tentar('typeof_require', () => typeof require)
  tentar('typeof_process', () => typeof process)
  tentar('typeof_Bolt', () => typeof Bolt)
  tentar('typeof___hook_fs', () => typeof ___hook_fs)
  try {
    r.chaves_os = Object.getOwnPropertyNames($os).join(',')
  } catch (err) {
    r.chaves_os = 'ERRO: ' + String(err).slice(0, 200)
  }
  try {
    r.chaves_filesystem = Object.getOwnPropertyNames($filesystem).join(',')
  } catch (err) {
    r.chaves_filesystem = 'ERRO: ' + String(err).slice(0, 200)
  }
  console.log('[DIAG_FS_READ] ' + JSON.stringify(r))
  return e.json(200, { ok: true, diagnostico: r })
})
