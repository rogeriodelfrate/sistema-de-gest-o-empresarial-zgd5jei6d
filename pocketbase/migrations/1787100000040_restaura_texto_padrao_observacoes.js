// Restauração do texto padrão de observações — reparo do ERRO da migration
// 1787100000039_limpeza_observacoes_residuos_prova.js, que apagou por engano o
// conteúdo legítimo de company_settings.texto_padrao_observacoes.
//
// O campo continha o TEXTO PADRÃO LEGÍTIMO do usuário ("Sistema de Segurança:
// Implantação..."), usado em todas as propostas — NÃO era resíduo de teste.
// Prova: o mesmo texto sobrevive INTEGRO em observacoes_padrao_texto dentro de
// snapshot_proposta das versões da proposta 276/26 (proposal_versions v1.0,
// v1.1 e v1.3) — que a limpeza indevida NÃO tocou.
//
// Fonte da restauração: o próprio banco (snapshot da v1.3 da 276/26, com
// fallback para a v1.1 e v1.0), lido na execução da migration — nada embutido
// à mão, texto fiel ao que o usuário tinha.
//
// Idempotente: só grava se o campo estiver VAZIO — nunca sobrescreve conteúdo
// existente (2ª execução → no-op).

migrate((app) => {
  const settings = app.findFirstRecordByFilter('company_settings', 'id != ""')
  if (!settings) return

  const atual = settings.getString('texto_padrao_observacoes') || ''
  if (atual.trim() !== '') return // idempotente: nunca sobrescreve conteúdo existente

  // Texto legítimo recuperado das versões da proposta 276/26 (ordem: v1.3 → v1.1 → v1.0)
  const versoes = ['1.3', '1.1', '1.0']
  let texto = ''
  for (const v of versoes) {
    try {
      const rec = app.findFirstRecordByFilter(
        'proposal_versions',
        'numero = "276/26" && versao = "' + v + '"',
      )
      if (!rec) continue
      const snap = JSON.parse(rec.getString('snapshot_proposta') || '{}')
      const candidato = String(snap.observacoes_padrao_texto || '').trim()
      if (candidato !== '') {
        texto = candidato
        break
      }
    } catch (_) {
      // tenta a próxima versão
    }
  }

  if (texto === '') {
    console.log('[1787100000040] nenhuma fonte com o texto legítimo encontrada — nada gravado')
    return
  }

  settings.set('texto_padrao_observacoes', texto)
  app.save(settings)
  console.log(
    '[1787100000040] texto_padrao_observacoes restaurado (' +
      texto.length +
      ' caracteres) — reparo da limpeza indevida da migration 1787100000039',
  )
})
