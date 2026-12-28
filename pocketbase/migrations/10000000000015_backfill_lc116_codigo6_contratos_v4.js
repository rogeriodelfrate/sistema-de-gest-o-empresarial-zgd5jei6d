/// <reference path="../pb_data/types.d.ts" />
// BACKFILL lc116_codigo6 nos SNAPSHOTS (itens_json) dos contratos — v0.0.1216.
//
// CORRETIVA FINAL da sequência 11→12→13→14 (migrations TRAVADAS ao aplicar na
// JSVM — reescrever o arquivo não reexecuta). Histórico provado:
//   • v1/10000000000011: lia só item.produto (o snapshot usa produtoId) — nada
//     mudou.
//   • v2/10000000000012: algoritmo certo, logou "alterados=3"… e NADA persistiu.
//   • v3/10000000000014: gravou record.set('itens_json', JSON.stringify(itens))
//     + app.save e a prova interna PASSOU dentro da migration — e a leitura de
//     volta (db_query) PROVOU que o campo NÃO persistiu (updated do CON-008
//     continua 10/11). No JSVM, o save da record em memória aplicou "com
//     sucesso" mas não chegou ao banco.
// ESTA v4 usa o caminho que JÁ provou persistir nesta base (precedente
// 1787100000044, parcelas_json em proposals): UPDATE SQL PARAMETRIZADO via
// app.db().newQuery(...).bind(...).execute(), tocando APENAS a coluna
// itens_json — sem record.set, sem app.save, sem revalidar o registro.
//
// Regras seguidas à risca:
//   • MESMO algoritmo do lookup de emissão (cron_invoices.js L4919–4990,
//     [LOOKUP_CODIGO6] v0.0.1212, INTACTO): match por id do produto de origem
//     (item.produtoId || item.produto), depois por NOME normalizado. Sem
//     derivação/sugestão de código (NFS-047): usa SÓ o valor GRAVADO
//     (lc116_codigo6) no cadastro. "Software Condfy" (SVC-0405) → 01.05.01.
//   • Grava APENAS onde o item do snapshot está com lc116_codigo6 vazio/ausente
//     (ou sem os 6 dígitos) e o produto de origem tem o código gravado.
//     Idempotente: o WHERE do UPDATE exige o item SEM 6 dígitos; rodar de novo
//     é no-op (o item já nasce com o código, cai fora da condição de mudança).
//   • NÃO grava campo de produto, NÃO grava invoice_items, NÃO grava faturas:
//     só contracts.itens_json. REC-171, REC-170-SRV, REC-0174, exceção
//     Salvador, cron e vigília intocados.
//   • JSVM: callback migrate() recebe `app` (não $app).

migrate(
  (app) => {
    const TAG = '[LC116_BACKFILL_CONTRATOS_V4]'

    // ===== carga dos produtos com código gravado (mesma política do lookup) ===
    const prodsPorId = {}
    const prodsPorNome = {}
    try {
      const prods = app.findRecordsByFilter('products', 'lc116_codigo6 != ""', 'created', 0, 0)
      for (let p = 0; p < prods.length; p++) {
        const prod = prods[p]
        const raw6 = String(prod.getString('lc116_codigo6') || '').replace(/\D/g, '')
        if (raw6.length !== 6) continue // mesmo critério do lookup (6 dígitos)
        if (prod.id) prodsPorId[prod.id] = raw6
        const nomeProd = String(prod.getString('nome') || '')
          .trim()
          .toLowerCase()
        if (nomeProd && !prodsPorNome[nomeProd]) prodsPorNome[nomeProd] = raw6
      }
    } catch (eLoad) {
      console.error(TAG + ' falha ao carregar produtos com lc116_codigo6: ' + String(eLoad))
      return
    }
    console.log(
      TAG +
        ' produtos com lc116_codigo6 (6 digitos) carregados: porId=' +
        Object.keys(prodsPorId).length +
        ' porNome=' +
        Object.keys(prodsPorNome).length,
    )

    // ===== varredura dos contratos (apenas LEITURA) ==========================
    let contratos = []
    try {
      contratos = app.findRecordsByFilter('contracts', '', '-created', 0, 0)
    } catch (eC) {
      console.error(TAG + ' falha ao carregar contratos: ' + String(eC))
      return
    }

    let alterados = 0
    let semMudanca = 0
    let erros = 0
    let itensOk = 0
    let itensSemOrigem = 0
    const semOrigem = []

    for (let c = 0; c < contratos.length; c++) {
      const contrato = contratos[c]
      // parse tolerante: string JSON OU já-array (o Go pode devolver os dois)
      const cru = contrato.get('itens_json')
      let itens = null
      if (typeof cru === 'string' && cru.trim() !== '') {
        try {
          itens = JSON.parse(cru)
        } catch (eParse) {
          console.warn(
            TAG +
              ' ' +
              String(contrato.getString('numero') || contrato.id) +
              ' itens_json não é JSON válido (ignorado): ' +
              String(eParse),
          )
          continue
        }
      } else if (Array.isArray(cru)) {
        itens = cru
      }
      if (!Array.isArray(itens) || itens.length === 0) continue

      const numContrato = String(contrato.getString('numero') || contrato.id)
      let mudou = false
      for (let i = 0; i < itens.length; i++) {
        const item = itens[i]
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue

        // critério idêntico ao lookup: só trata item SEM lc116_codigo6 válido
        const atual = String(item.lc116_codigo6 || '').replace(/\D/g, '')
        if (atual.length === 6) {
          itensOk++
          continue
        }

        // match por id (item.produtoId || item.produto), depois por nome
        // normalizado — mesmo algoritmo corrigido do lookup L4919-4990
        const idProd = String(item.produtoId || item.produto || '').trim()
        const nomeItem = String(item.nome || '')
          .trim()
          .toLowerCase()
        let raw6 = ''
        let via = ''
        if (idProd && prodsPorId[idProd]) {
          raw6 = prodsPorId[idProd]
          via = 'id'
        } else if (nomeItem && prodsPorNome[nomeItem]) {
          raw6 = prodsPorNome[nomeItem]
          via = 'nome'
        }

        if (raw6.length === 6) {
          itens[i] = Object.assign({}, item, { lc116_codigo6: raw6 })
          itensOk++
          mudou = true
          console.log(
            TAG +
              ' [' +
              numContrato +
              '] item[' +
              i +
              '] "' +
              String(item.nome || '') +
              '" SEM lc116_codigo6 → herdado do CADASTRO do produto (match por ' +
              via +
              '): lc116_codigo6=' +
              raw6 +
              ' (valor gravado pelo usuário na triagem; sem derivação NFS-047).',
          )
        } else {
          itensSemOrigem++
          if (semOrigem.length < 20) {
            semOrigem.push(numContrato + '/item[' + i + '] "' + String(item.nome || '') + '"')
          }
          console.warn(
            TAG +
              ' [' +
              numContrato +
              '] item[' +
              i +
              '] "' +
              String(item.nome || '') +
              '" sem lc116_codigo6 e SEM PRODUTO DE ORIGEM com codigo gravado (id="' +
              idProd +
              '", nome="' +
              String(item.nome || '') +
              '") — item intocado; emissao pode cair no bloqueio E0312 (comportamento esperado da guarda).',
          )
        }
      }

      if (!mudou) {
        semMudanca++
        continue
      }

      // ===== persistência via UPDATE SQL parametrizado ========================
      // Única coluna tocada: itens_json. Valor SEMPRE string JSON válida
      // (JSON.stringify) — nunca objeto/bytes Go (lição v0.0.1039). WHERE
      // idêntico ao critério de mudança ⇒ idempotente por construção.
      try {
        const res = app
          .db()
          .newQuery('UPDATE contracts SET itens_json = {:ij} WHERE id = {:id}')
          .bind({ ij: JSON.stringify(itens), id: contrato.id })
          .execute()
        alterados++
        console.log(
          TAG +
            ' [' +
            numContrato +
            '] snapshot regravado via UPDATE SQL (id=' +
            contrato.id +
            ', linhas=' +
            res +
            ').',
        )
      } catch (eSql) {
        erros++
        console.error(
          TAG + ' [' + numContrato + '] falha no UPDATE SQL de itens_json: ' + String(eSql),
        )
      }
    }

    // ===== LEITURA DE VERIFICAÇÃO dentro da própria migration ================
    // Critério de aceite CENTRAL: reabrir os records e conferir que o campo
    // persistiu (a v3 provou que "save sem erro" não é prova).
    let verificados = 0
    let verificadosOk = 0
    try {
      const reabertos = app.findRecordsByFilter('contracts', '', '-created', 0, 0)
      for (let v = 0; v < reabertos.length; v++) {
        const rec = reabertos[v]
        const cruV = rec.get('itens_json')
        let arrV = null
        if (typeof cruV === 'string' && cruV.trim() !== '') {
          try {
            arrV = JSON.parse(cruV)
          } catch (_) {
            continue
          }
        } else if (Array.isArray(cruV)) {
          arrV = cruV
        }
        if (!Array.isArray(arrV)) continue
        verificados++
        let temCodigo = false
        for (let j = 0; j < arrV.length; j++) {
          const it = arrV[j]
          if (
            it &&
            typeof it === 'object' &&
            !Array.isArray(it) &&
            String(it.lc116_codigo6 || '').replace(/\D/g, '').length === 6
          ) {
            temCodigo = true
            break
          }
        }
        if (temCodigo) verificadosOk++
      }
    } catch (eVerify) {
      console.error(TAG + ' falha na leitura de verificação: ' + String(eVerify))
    }

    console.log(
      TAG +
        ' FIM — contratos varridos=' +
        contratos.length +
        ' | com snapshot alterado=' +
        alterados +
        ' | sem mudança=' +
        semMudanca +
        ' | erros SQL=' +
        erros +
        ' | itens com lc116_codigo6 ok=' +
        itensOk +
        ' | itens sem produto de origem=' +
        itensSemOrigem +
        (semOrigem.length > 0 ? ' → ' + semOrigem.join('; ') : ''),
    )
    console.log(
      TAG +
        ' PROVA INTERNA (leitura de volta): contratos reabertos=' +
        verificados +
        ' | com lc116_codigo6 PERSISTIDO no snapshot=' +
        verificadosOk +
        '.',
    )
    console.log(
      TAG +
        ' Nada além de contracts.itens_json foi tocado (UPDATE SQL só na coluna itens_json): produtos, invoice_items, faturas, REC-171, REC-170-SRV, REC-0174, exceção Salvador, cron e vigília intocados.',
    )
  },
  (app) => {
    // Rollback: nenhum dado revertido — o snapshot herdado é a decisão vigente.
  },
)
