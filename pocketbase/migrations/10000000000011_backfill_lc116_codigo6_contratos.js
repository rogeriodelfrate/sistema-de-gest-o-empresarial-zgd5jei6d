/// <reference path="../pb_data/types.d.ts" />
// BACKFILL lc116_codigo6 nos SNAPSHOTS (itens_json) dos contratos — v0.0.1213.
//
// Fecha o conserto da emissão de contratos recorrentes (caso REC-0174/CON-008):
// o lookup de emissão (cron_invoices.js L4919–4990, bloco
// [LOOKUP_CODIGO6] (rotina)) herda o código do CADASTRO do produto em tempo de
// emissão; esta migration replica o MESMO algoritmo para dentro do snapshot
// gravado, para o dado ficar consistente em todos os caminhos.
//
// Regras seguidas à risca:
//   • MESMO algoritmo do lookup de emissão (match por id item.produto, depois
//     por NOME normalizado do item) — consistência total entre backfill e
//     emissão. Sem derivação/sugestão de código (NFS-047): usa SÓ o valor
//     GRAVADO (lc116_codigo6) no cadastro.
//   • Grava APENAS onde o item do snapshot está com lc116_codigo6 vazio/ausente
//     (ou com valor sem os 6 dígitos) e o produto de origem tem o código
//     gravado. Idempotente: rodar de novo é no-op.
//   • NÃO grava campo de produto, NÃO grava invoice_items, NÃO grava faturas:
//     só contracts.itens_json. REC-171, REC-170-SRV, exceção Salvador, cron e
//     vigília intocados.
//   • JSVM: callback migrate() recebe `app`; json do Go tem ordem de chaves não
//     determinística — sempre serializar com JSON.stringify do mapa reconstruído.
//
// Fonte dos dados (provas ao vivo 28/12):
//   • contracts: wzmn3qadso7nybv = CON-008 "Software Condfy", itens_json[0]
//     nome "Software Condfy", sem lc116_codigo6.
//   • products: 8c7707b892uh94l = SVC-0405, lc116_codigo6='01.05.01'
//     (migration 10000000000009, lote L12). O match do backfill é por NOME
//     normalizado ("software condfy") e/ou id do produto no item do snapshot.

migrate(
  (app) => {
    const TAG = '[LC116_BACKFILL_CONTRATOS]'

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
    let itensOk = 0
    let itensSemOrigem = 0
    const semOrigem = []

    for (let c = 0; c < contratos.length; c++) {
      const contrato = contratos[c]
      let itens = []
      const cru = contrato.get('itens_json')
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

      let mudou = false
      let numContrato = String(contrato.getString('numero') || contrato.id)
      for (let i = 0; i < itens.length; i++) {
        const item = itens[i]
        if (!item || typeof item !== 'object') continue

        // critério idêntico ao lookup: só trata item SEM lc116_codigo6 válido
        const atual = String(item.lc116_codigo6 || '').replace(/\D/g, '')
        if (atual.length === 6) {
          itensOk++
          continue
        }

        // match por id (item.produtoId || item.produto — o snapshot gravado pelo
        // ContractForm usa `produtoId`), depois por nome normalizado — lookup L4919-4990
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

      if (mudou) {
        // serializar com o mapa reconstruído (ordem de chaves do Go não é
        // determinística; JSON.stringify do objeto JS normaliza)
        contrato.set('itens_json', JSON.stringify(itens))
        try {
          app.save(contrato)
          alterados++
          console.log(
            TAG +
              ' [' +
              numContrato +
              '] snapshot atualizado com lc116_codigo6 herdado (itens_json gravado).',
          )
        } catch (eSave) {
          console.error(TAG + ' [' + numContrato + '] falha ao salvar itens_json: ' + String(eSave))
        }
      }
    }

    console.log(
      TAG +
        ' FIM — contratos com snapshot alterado=' +
        alterados +
        ' | itens com lc116_codigo6 ok=' +
        itensOk +
        ' | itens sem produto de origem=' +
        itensSemOrigem +
        (semOrigem.length > 0 ? ' → ' + semOrigem.join('; ') : ''),
    )
    console.log(
      TAG +
        ' Nada além de contracts.itens_json foi tocado: produtos, invoice_items, faturas, REC-171, REC-170-SRV, exceção Salvador, cron e vigília intocados.',
    )
  },
  (app) => {
    // Rollback: nenhum dado revertido — o snapshot herdado é a decisão vigente.
  },
)
