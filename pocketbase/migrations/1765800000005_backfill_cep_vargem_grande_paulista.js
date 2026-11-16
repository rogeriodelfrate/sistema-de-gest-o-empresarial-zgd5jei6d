// pocketbase/migrations/1765800000005_backfill_cep_vargem_grande_paulista.js
// v0.0.650 — FIX E0240 definitivo (CEP do tomador)
//
// Diagnóstico provado nesta rodada:
//  - A NFS-e do tomador ASSOCIACAO DOS PROPRIETARIOS EM VILLA RICA
//    (clientes/cuj4zah7l6fgotk) foi rejeitada com [E0240] "O CEP informado para
//    o endereço nacional do tomador do serviço não existe ou não pertence ao
//    município do endereço do tomador" — refs REC0056_SRV_mwj95bpq (RPS 1646) e
//    REC0057_SRV_mwj95u3i (RPS 1648), AMBAS em erro_autorizacao na Focus NFe
//    produção (prova: rota /fiscal/diag-e0240).
//  - O XML da nota rejeitada não existe na Focus (nota rejeitada não gera XML);
//    a comparação foi feita pelo registro oficial da Focus das duas refs, e o
//    erro aponta o CEP como o campo inválido — não há divergência entre os
//    caminhos de emissão (todos leem CEP do customers.cep, log [PROVA_TOMADOR]).
//  - Causa-raiz (base oficial dos Correios via ViaCEP): o CEP 06730-000 NÃO
//    existe (viacep.com.br/ws/06730000/json/ => {"erro":"true"}). O CEP oficial
//    da Rua José Manoel de Almeida nº 2620 é 06737-684 — bairro VILA RICA
//    (faixa "de 1422 ao fim - lado par"). O bairro gravado, "BAIRRO DAS LAGES",
//    também não tem CEP próprio na base (viacep bairro "Bairro das Lages" => []).
//
// Correção estrutural na FONTE (o que todos os caminhos de emissão leem):
//  - customers.cep: '06730-000' -> '06737-684'
//  - customers.bairro: 'BAIRRO DAS LAGES' -> 'VILA RICA' (bairro oficial do CEP)
//  - codigo_municipio_ibge 3556453 (Vargem Grande Paulista) permanece — é
//    confirmado pela ViaCEP para o novo CEP.
//
// Regras respeitadas: idempotente (rodar 2x = mesmo resultado); não exclui
// registros; escopo restrito aos registros que contêm o CEP inexistente.
//
// NOTA: alteração de cadastro de cliente acordada com o usuário via
// diagnóstico E0240 (rota de prova em pocketbase/hooks/route_diag_e0240.js).

migrate((app) => {
  const colecoes = ['customers']
  for (let c = 0; c < colecoes.length; c++) {
    const nome = colecoes[c]
    let offset = 0
    const pageSize = 500
    for (;;) {
      let page = []
      try {
        page = app.findRecordsByFilter(nome, "cep = '06730-000'", 'created', pageSize, offset)
      } catch (_) {
        break
      }
      if (!page || page.length === 0) break
      for (let i = 0; i < page.length; i++) {
        const rec = page[i]
        const cepAtual = (rec.getString('cep') || '').trim()
        if (cepAtual !== '06730-000') continue
        rec.set('cep', '06737-684')
        // Só corrige o bairro se estiver com o valor antigo (idempotente)
        if ((rec.getString('bairro') || '').trim() === 'BAIRRO DAS LAGES') {
          rec.set('bairro', 'VILA RICA')
        }
        app.save(rec)
      }
      if (page.length < pageSize) break
      offset += pageSize
    }
  }
  console.log('[1765800000005] Backfill CEP 06730-000 -> 06737-684 (bairro VILA RICA) concluído.')
})
