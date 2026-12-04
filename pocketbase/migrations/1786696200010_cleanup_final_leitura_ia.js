/// <reference path="../pb_data/types.d.ts" />
//
// Remoção final da leitura por IA de fotos (decisão do usuário: "toda foto
// com ia pode remover. Fotos são só anexos."). Com as rotas
// /backend/v1/comprovantes/ler (route_comprovante_ler.js) e
// /backend/v1/frota/km/ler-painel (route_km_painel_ler.js) removidas, não
// sobra NENHUM chamador de IA de leitura: a baixa de recebimentos e o km do
// painel passam a ser exclusivamente manuais, com a foto só como anexo.
// Não há agente nativo dedicado a estas leituras em nenhuma migração anterior
// (o 'leitor-comprovantes' já foi apagado pela 1786696100010) — e nenhuma
// coleção é alterada: comprovante_foto continua existindo para o anexo.
migrate(
  (app) => {
    // Idempotente e sem efeito colateral: garante que nenhum agente de
    // leitura por foto reste no banco (double-check da Rodada 3).
    try {
      $ai.agents.delete(app, 'leitor-comprovantes')
      console.log('[CLEANUP_LEITURA_IA_FINAL] agente leitor-comprovantes removido (re-check)')
    } catch (err) {
      console.log(
        '[CLEANUP_LEITURA_IA_FINAL] agente leitor-comprovantes já ausente: ' + String(err),
      )
    }
  },
  (app) => {
    // Rollback vazio: a leitura por IA de fotos foi descontinuada por decisão
    // do dono — nada a recriar.
  },
)
