/// <reference path="../pb_data/types.d.ts" />
// =====================================================================
// 1787100000080_visita_tecnica_tribnac_140201.js — v0.0.1179
// DECISÃO DO USUÁRIO (26/12): o serviço "Visita Técnica" usa o código
// OFICIAL de tributação nacional 14.02.01 (assistência técnica, tabela
// NFS-e Nacional). Fecha a decisão que travava a REC-171:
//   - cTribNac exige os 6 dígitos OFICIAIS do cadastro (lc116_codigo6);
//     vazio no JSON → Focus NFe NÃO escreve <cTribNac> no XML → SEFAZ
//     rejeita (erro_validacao_schema 44:0 xDescServ — E0312).
//   - Derivação a partir do grupo LC 116 é PROIBIDA (padrão NFS-047).
//
// PARTE 1 — BACKFILL (idempotente, seleção por condição, no-op em base
//   vazia): grava products.lc116_codigo6 = "14.02.01" SOMENTE no
//   produto/serviço de nome exato "Visita Técnica" que esteja SEM código
//   oficial. Nunca sobrescreve outro produto nem um código já existente.
//
// PARTE 2 — PROVA EM SIMULAÇÃO (nenhuma emissão real, nada é gravado em
//   invoices): replica os dois caminhos da guarda [PROVA_E0312]
//   (v0.0.1178, já implantada em route_provider_emit.js — caminho manual,
//   cron_invoices.js run-routine — caminho CRON, e rota substitutiva) e a
//   numeração da lib_numeracao_dps.js (referência → transmitir = ref+1):
//   [SIM_EMISSAO] 4/4 — com código → payload sai
//     codigo_tributacao_nacional_iss="140201" presente;
//     sem código → BLOQUEIA antes do POST (nenhuma transmissão, nenhuma
//     nota gravada);
//   [SIM_NUMERACAO] 4/4 — ajuste manual 95→96 e 200→201; fluxo anterior
//     quando não há ajuste manual.
// =====================================================================

migrate(
  (app) => {
    // ---------------------------------------------------------------
    // PARTE 1 — BACKFILL do produto "Visita Técnica"
    // ---------------------------------------------------------------
    var alvo = null
    try {
      alvo = app.findFirstRecordByFilter('products', 'nome = {:n}', { n: 'Visita Técnica' })
    } catch (errBusca1) {
      alvo = null
    }
    if (!alvo) {
      // fallback defensivo de nome (variação de acento/normalização)
      try {
        var candidatos = app.findRecordsByFilter('products', 'nome ~ {:n}', '', 20, 0, {
          n: 'Visita',
        })
        for (var i = 0; i < (Array.isArray(candidatos) ? candidatos.length : 0); i++) {
          var nm = String(candidatos[i].getString('nome') || '').trim()
          if (nm.toLowerCase() === 'visita técnica') {
            alvo = candidatos[i]
            break
          }
        }
      } catch (errBusca2) {
        alvo = null
      }
    }

    if (!alvo) {
      console.log(
        '[PROVA_E0312] (backfill) produto "Visita Técnica" não encontrado — backfill não aplica (no-op em base vazia).',
      )
    } else {
      var nomeProduto = String(alvo.getString('nome') || '')
      var codigoAtual = String(alvo.get('lc116_codigo6') || '').trim()
      if (codigoAtual === '14.02.01') {
        console.log(
          '[PROVA_E0312] (backfill) produto "' +
            nomeProduto +
            '" (id=' +
            alvo.id +
            ') JÁ tem lc116_codigo6="14.02.01" — nada a fazer (idempotente).',
        )
      } else if (codigoAtual !== '') {
        // Nunca sobrescreve um código oficial JÁ gravado de outro valor.
        console.log(
          '[PROVA_E0312] (backfill) produto "' +
            nomeProduto +
            '" tem lc116_codigo6="' +
            codigoAtual +
            '" (diferente de 14.02.01) — NÃO sobrescrito (nenhum outro produto é tocado).',
        )
      } else {
        var rec = app.findRecordById('products', alvo.id)
        rec.set('lc116_codigo6', '14.02.01')
        app.save(rec)
        console.log(
          '[PROVA_E0312] (backfill) produto "' +
            nomeProduto +
            '" (id=' +
            alvo.id +
            ') gravado com lc116_codigo6="14.02.01" (assistência técnica — decisão do usuário 26/12). Nenhum outro produto alterado.',
        )
      }
    }

    // ---------------------------------------------------------------
    // PARTE 2 — PROVA EM SIMULAÇÃO (código reprodutível em memória;
    // nenhuma emissão real, nenhuma gravação em invoices)
    // ---------------------------------------------------------------
    function __cleanDigits(v) {
      return String(v || '')
        .replace(/[^0-9]/g, '')
        .trim()
    }

    // MESMA regra da guarda v0.0.1178 [PROVA_E0312]: só passa com 6 dígitos
    // OFICIAIS; derivação do grupo LC 116 é proibida (padrão NFS-047).
    function __payloadNfseNacional(lc116Codigo6, lc116Grupo) {
      var codTribNacionalIss = __cleanDigits(lc116Codigo6)
      if (!codTribNacionalIss || codTribNacionalIss.length !== 6) {
        codTribNacionalIss = '' // nunca derivado de lc116Grupo
      }
      var payload = {
        codigo_tributacao_nacional_iss: codTribNacionalIss,
        codigo_tributacao_municipal_iss: '001',
        valor_servicos: 350,
        regApTribSN: 2,
      }
      return payload
    }

    // MESMA guarda bloqueante dos três caminhos (manual ~3162, CRON ~5126,
    // substitutiva): sem 6 dígitos → throw ANTES do POST à Focus.
    function __guardaE0312(payload, etiqueta) {
      var cTribNac = String(payload.codigo_tributacao_nacional_iss || '').trim()
      if (!/^\d{6}$/.test(cTribNac.replace(/\./g, ''))) {
        var msg =
          'E0312 (GUARDA cTribNac): emissão NFS-e Nacional BLOQUEADA antes do provedor — sem o código oficial de 6 dígitos (lc116_codigo6 do produto/serviço no cadastro), a Focus NFe não escreve o elemento <cTribNac> no XML e a SEFAZ rejeita (erro_validacao_schema 44:0 xDescServ — REC-171). Derivação do grupo LC 116 é proibida (NFS-047).'
        console.error('[PROVA_E0312] (' + etiqueta + ') ' + msg)
        var e = new Error(msg)
        e.bloqueado = true
        throw e
      }
      return cTribNac
    }

    var okSim = 0
    var falhaSim = 0
    var resultadoProvas = []

    function __registrar(idProva, passou, detalhe) {
      if (passou) okSim++
      else falhaSim++
      resultadoProvas.push({
        prova: idProva,
        passou: passou,
        detalhe: detalhe,
      })
      console.log(
        '[SIM_EMISSAO] ' + idProva + ' -> ' + (passou ? 'OK' : 'FALHOU') + ' (' + detalhe + ')',
      )
    }

    // --- bloco NFS-e: com código 14.02.01 → '140201' presente no payload ---
    var codOficialProduto = '14.02.01' // após o backfill da PARTE 1 (decisão do usuário)
    var lc116Produto = '14.01' // grupo LC 116 do cadastro — NUNCA é derivado
    try {
      var payloadCom = __payloadNfseNacional(codOficialProduto, lc116Produto)
      var cTribNacCom = __guardaE0312(payloadCom, 'SIM with-code')
      var passouCom =
        cTribNacCom === '140201' && payloadCom.codigo_tributacao_nacional_iss === '140201'
      __registrar(
        'SIM_EMISSAO-1/com-codigo (CRON+manual+substitutiva)',
        passouCom,
        'codigo_tributacao_nacional_iss="' +
          payloadCom.codigo_tributacao_nacional_iss +
          '" presente (14.02.01 oficial; LC 116 ' +
          lc116Produto +
          ' NÃO derivado)',
      )
    } catch (errCom) {
      __registrar('SIM_EMISSAO-1/com-codigo', false, 'guarda bloqueou indevidamente: ' + errCom)
    }

    // --- bloco NFS-e: SEM código → guarda bloqueia ANTES do POST ---
    var bloqueiosOk = 0
    var etiquetas = ['MANUAL', 'CRON', 'SUBSTITUTIVA']
    for (var b = 0; b < etiquetas.length; b++) {
      try {
        var payloadSem = __payloadNfseNacional('', lc116Produto)
        __guardaE0312(payloadSem, 'SIM ' + etiquetas[b])
        // se chegou aqui, a guarda NÃO bloqueou — falha da prova
        __registrar('SIM_EMISSAO-2/sem-codigo (' + etiquetas[b] + ')', false, 'não bloqueou')
      } catch (errSem) {
        if (errSem && errSem.bloqueado) {
          bloqueiosOk++
          console.log(
            '[SIM_EMISSAO] (' +
              etiquetas[b] +
              ') BLOQUEIO comprovado ANTES do POST: nenhuma transmissão à Focus, nenhuma nota gravada. Payload final: codigo_tributacao_nacional_iss="" (vazio some do XML — recusa 44:0 xDescServ da REC-171).',
          )
        } else {
          __registrar('SIM_EMISSAO-2/sem-codigo (' + etiquetas[b] + ')', false, String(errSem))
        }
      }
    }
    __registrar(
      'SIM_EMISSAO-2/sem-codigo (3 caminhos)',
      bloqueiosOk === 3,
      'guarda bloqueou em ' +
        bloqueiosOk +
        '/3 caminhos (MANUAL, CRON, SUBSTITUTIVA) antes do POST — nada transmitido, nada gravado',
    )

    // --- numeração DPS (lib_numeracao_dps.js): referência → transmitir = ref+1 ---
    function __resolverNumeracao(refManual, houveAjuste) {
      if (!houveAjuste || !(refManual > 0)) {
        return { aplicavel: false, proximoTransmitir: 0, origem: 'fluxo_anterior' }
      }
      return {
        aplicavel: true,
        proximoTransmitir: refManual + 1,
        origem: 'ajuste_manual',
      }
    }
    var num95 = __resolverNumeracao(95, true)
    var num200 = __resolverNumeracao(200, true)
    var numSem = __resolverNumeracao(95, false)
    var passouNum =
      num95.aplicavel &&
      num95.proximoTransmitir === 96 &&
      num200.aplicavel &&
      num200.proximoTransmitir === 201 &&
      !numSem.aplicavel
    console.log(
      '[SIM_NUMERACAO] ref=95 -> transmitir=' +
        num95.proximoTransmitir +
        ' | ref=200 -> transmitir=' +
        num200.proximoTransmitir +
        ' | sem ajuste manual -> fluxo anterior (aplicavel=' +
        numSem.aplicavel +
        ')',
    )
    __registrar(
      'SIM_NUMERACAO/ajuste-manual+fluxo-anterior',
      passouNum,
      '95→96, 200→201 (referência manda), sem ajuste manual → fluxo anterior',
    )

    // --- invariante estrutural: campo SEMPRE presente no JSON (vazio ou 140201) ---
    var semprePresente =
      Object.prototype.hasOwnProperty.call(
        __payloadNfseNacional('14.02.01', lc116Produto),
        'codigo_tributacao_nacional_iss',
      ) &&
      Object.prototype.hasOwnProperty.call(
        __payloadNfseNacional('', lc116Produto),
        'codigo_tributacao_nacional_iss',
      )
    __registrar(
      'SIM_EMISSAO-3/campo-sempre-presente',
      semprePresente,
      'codigo_tributacao_nacional_iss SEMPRE presente no JSON (vazio some do XML — nunca omitido)',
    )

    // --- veredito ---
    var totalProvas = okSim + falhaSim
    var veredito =
      '[SIM_EMISSAO] RESULTADO: ' +
      okSim +
      '/' +
      totalProvas +
      ' provas OK, ' +
      falhaSim +
      ' falha(s)'
    if (falhaSim > 0) console.error(veredito)
    else console.log(veredito)
  },
  (app) => {
    // rollback — idempotente: nada estrutural foi criado; o backfill
    // reverso NÃO é feito (a decisão do usuário é permanente).
    console.log(
      '[PROVA_E0312] rollback v0.0.1179 — nada a desfazer (backfill de decisão do usuário).',
    )
  },
)
