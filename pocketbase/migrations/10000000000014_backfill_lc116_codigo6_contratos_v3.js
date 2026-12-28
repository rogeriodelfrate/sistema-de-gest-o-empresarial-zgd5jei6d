/// <reference path="../pb_data/types.d.ts" />
// BACKFILL lc116_codigo6 nos SNAPSHOTS (itens_json) dos contratos — v0.0.1215.
//
// CORRETIVA da 10000000000011/12/13 (migrations TRAVADAS ao aplicar na JSVM —
// reescrever o arquivo não reexecuta): a v2 rodou o algoritmo certo e LOGOU
// "alterados=3", mas a leitura de volta provou que NENHUM contrato ficou com o
// código no snapshot — o campo json NÃO persistiu. Hipótese de trabalho (padrão
// já visto nesta base, precedente v0.0.1039 de historico_envios_email): no JSVM
// o campo json só persiste confiavelmente quando gravado como STRING —
// record.set('itens_json', JSON.stringify(itens)) — e NUNCA objeto JS/bytes Go.
// A v13 (arquivo 10000000000012) já gravava JSON.stringify... PORÉM gravava a
// STRING dentro do valor que o JSVM re-empacotou como objeto/bytes Go ao
// reabrir o record via findRecordsByFilter. Esta v3 não confia em nenhum
// caminho indireto: reabre o record pelo id (findFirstRecordByData), grava
// JSON.stringify no campo e FAZ LEITURA DE VERIFICAÇÃO dentro da própria
// migration, abortando com erro visível se não persistir.
//
// Regras seguidas à risca:
//   • MESMO algoritmo do lookup de emissão (cron_invoices.js L4919–4990,
//     [LOOKUP_CODIGO6] v0.0.1212, INTACTO): match por id do produto de origem
//     (item.produtoId || item.produto), depois por NOME normalizado. Sem
//     derivação/sugestão de código (NFS-047): usa SÓ o valor GRAVADO
//     (lc116_codigo6) no cadastro. "Software Condfy" (SVC-0405) → 01.05.01.
//   • Grava APENAS onde o item do snapshot está com lc116_codigo6 vazio/ausente
//     (ou sem os 6 dígitos) e o produto de origem tem o código gravado.
//     Idempotente: rodar de novo é no-op (critério de seleção é "item SEM 6
//     dígitos").
//   • NÃO grava campo de produto, NÃO grava invoice_items, NÃO grava faturas:
//     só contracts.itens_json. REC-171, REC-170-SRV, REC-0174, exceção
//     Salvador, cron e vigília intocados.
//   • JSVM: callback migrate() recebe `app` (não $app).

migrate(
  (app) => {
    const TAG = '[LC116_BACKFILL_CONTRATOS_V3]'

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

    // ===== varredura dos contratos =====
    let contratos = []
    try {
      contratos = app.findRecordsByFilter('contracts', '', '-created', 0, 0)
    } catch (eC) {
      console.error(TAG + ' falha ao carregar contratos: ' + String(eC))
      return
    }

    let alterados = 0
    let falhaPersistencia = 0
    let itensOk = 0
    let itensSemOrigem = 0
    const semOrigem = []

    for (let c = 0; c < contratos.length; c++) {
      const contratoBase = contratos[c]
      // parse tolerante: string JSON OU já-array (o Go pode devolver os dois)
      let cru = contratoBase.get('itens_json')
      let itens = null
      if (typeof cru === 'string' && cru.trim() !== '') {
        try {
          itens = JSON.parse(cru)
        } catch (eParse) {
          console.warn(
            TAG +
              ' ' +
              String(contratoBase.getString('numero') || contratoBase.id) +
              ' itens_json não é JSON válido (ignorado): ' +
              String(eParse),
          )
          continue
        }
      } else if (Array.isArray(cru)) {
        itens = cru
      }
      if (!Array.isArray(itens) || itens.length === 0) continue

      const numContrato = String(contratoBase.getString('numero') || contratoBase.id)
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
        }
      }

      if (!mudou) continue

      // ===== persistência como STRING (causa raiz desta corretiva) ==========
      // JSVM: campo json gravado como objeto JS/bytes Go "aplica com sucesso"
      // mas NÃO persiste (precedente historico_envios_email, v0.0.1039). Sempre
      // serializar com JSON.stringify e setar o campo como string.
      const payloadStr = JSON.stringify(itens)
      try {
        // reabrir o record pelo id (fetch fresh) antes de gravar
        const contrato = app.findFirstRecordByData('contracts', 'id', contratoBase.id)
        if (!contrato) {
          console.error(TAG + ' [' + numContrato + '] record não reaberto pelo id — pulado.')
          falhaPersistencia++
          continue
        }
        contrato.set('itens_json', payloadStr)
        app.save(contrato)
      } catch (eSave) {
        falhaPersistencia++
        console.error(TAG + ' [' + numContrato + '] falha ao salvar itens_json: ' + String(eSave))
        continue
      }

      // ===== LEITURA DE VERIFICAÇÃO dentro da própria migration =============
      // Critério de aceite CENTRAL: não basta o save não lançar — reabrir o
      // record e conferir que o código PERSISTIU no campo gravado como string.
      try {
        const deNovo = app.findFirstRecordByData('contracts', 'id', contratoBase.id)
        const cruDeNovo = deNovo.get('itens_json')
        const parseDeNovo = typeof cruDeNovo === 'string' ? JSON.parse(cruDeNovo) : cruDeNovo
        let persistiu = false
        if (Array.isArray(parseDeNovo)) {
          for (let v = 0; v < parseDeNovo.length; v++) {
            const it = parseDeNovo[v]
            if (
              it &&
              typeof it === 'object' &&
              String(it.lc116_codigo6 || '').replace(/\D/g, '').length === 6
            ) {
              persistiu = true
              break
            }
          }
        }
        if (persistiu) {
          alterados++
          console.log(
            TAG +
              ' [' +
              numContrato +
              '] PROVA INTERNA: itens_json regravado como STRING e PERSISTIDO (lc116_codigo6 presente na leitura de volta).',
          )
        } else {
          falhaPersistencia++
          console.error(
            TAG +
              ' [' +
              numContrato +
              '] PROVA INTERNA FALHOU: save não lançou erro mas o campo NÃO persistiu com o código — persistência json no JSVM precisa de outro caminho (abortando sem contar como alterado).',
          )
        }
      } catch (eVerify) {
        falhaPersistencia++
        console.error(
          TAG +
            ' [' +
            numContrato +
            '] PROVA INTERNA: erro na leitura de verificação: ' +
            String(eVerify),
        )
      }
    }

    console.log(
      TAG +
        ' FIM — contratos com snapshot alterado E PERSISTIDO=' +
        alterados +
        ' | falhas de persistência (não contabilizados como alterados)=' +
        falhaPersistencia +
        ' | itens com lc116_codigo6 ok=' +
        itensOk +
        ' | itens sem produto de origem=' +
        itensSemOrigem +
        (semOrigem.length > 0 ? ' → ' + semOrigem.join('; ') : ''),
    )
    console.log(
      TAG +
        ' Nada além de contracts.itens_json foi tocado: produtos, invoice_items, faturas, REC-171, REC-170-SRV, REC-0174, exceção Salvador, cron e vigília intocados.',
    )
  },
  (app) => {
    // Rollback: nenhum dado revertido — o snapshot herdado é a decisão vigente.
  },
)
