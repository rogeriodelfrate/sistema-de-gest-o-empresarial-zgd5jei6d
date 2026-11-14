// v0.0.633 — BACKFILL IDEMPOTENTE de componentes_json do CON-006 (autorizado
// pelo usuário: "Continua"). O campo componentes_json estava VAZIO e por isso
// a separação das 3 notas (manutenção / locação motores / Condfy) não acontecia.
// Regras:
//   (i)  SNAPSHOT do estado anterior salvo em contracts.componentes_snapshot
//        (novo campo json criado aqui, idempotente) — nada excluído/sobrescrito
//        sem guardar o antes;
//   (ii) idempotente: só roda quando componentes_json está vazio; nova rodada
//        é no-op; em banco vazio (sem CON-006) também é no-op;
//   (iii) NÃO altera itens_json, valores, valor_locacao_mensal — só cria
//        componentes_json;
//   (iv) componentes LIDOS DO PRÓPRIO itens_json (código municipal/LC 116 dos
//        itens; perfil fiscal por natureza apenas preenche o que falta).
// Naturezas (lib lib_fiscal_natureza.js, canônica):
//   manutenção → 07498 / 14.01 / cIndOp 100301
//   locação bens móveis → 010103 / 3.01 / ISS não incidente
//   licenciamento software (Condfy) → 02800 / 1.05 / alíquota 2,9%
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('contracts')

    // (i) campo de auditoria para o snapshot — criado uma única vez
    try {
      const jaExiste = collection.fields.getByName('componentes_snapshot')
      if (!jaExiste) {
        collection.fields.add(new JSONField({ name: 'componentes_snapshot' }))
        app.save(collection)
      }
    } catch (err) {
      console.warn('[migration 1741500600] componentes_snapshot: ' + err)
    }

    const recs = app.findRecordsByFilter('contracts', "numero = 'CON-006'", '-created', 1, 0)
    if (recs.length === 0) return // banco vazio / sem CON-006: no-op
    const rec = recs[0]

    // (ii) idempotência: só age quando componentes_json está vazio
    const compsRaw = rec.getString('componentes_json') || ''
    if (compsRaw.trim() !== '' && compsRaw.trim() !== 'null') return

    // --- helpers de natureza (mesma semântica da lib validada) ---
    function isLocacao(t) {
      return t.indexOf('locaç') >= 0 || t.indexOf('locac') >= 0
    }
    function isSoftware(t) {
      return (
        t.indexOf('condfy') >= 0 || t.indexOf('licenciamento') >= 0 || t.indexOf('software') >= 0
      )
    }
    function isManutencao(t) {
      return (
        t.indexOf('manuten') >= 0 ||
        t.indexOf('monitoramento') >= 0 ||
        t.indexOf('assistencia') >= 0 ||
        t.indexOf('assistência') >= 0
      )
    }
    function naturezaDoItem(it) {
      const codMun = String(it.codigo_municipal || '').trim()
      if (codMun === '010103') return 'locacao'
      const nat = String(it.natureza || it.natureza_componente || it.tipo_componente || '').trim()
      if (nat) {
        if (isLocacao(nat)) return 'locacao'
        if (isSoftware(nat)) return 'software'
        if (isManutencao(nat)) return 'manutencao'
      }
      const nome = String(it.nome || it.nome_item || it.descricao || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
      if (isLocacao(nome)) return 'locacao'
      if (isSoftware(nome)) return 'software'
      if (isManutencao(nome)) return 'manutencao'
      return 'servico'
    }

    const PERFIS = {
      manutencao: {
        cIndOp: '100301',
        lc116: '14.01',
        codigo_municipal: '07498',
        aliquota_iss: null,
        iss_incidente: true,
        rotulo: 'Manutenção',
      },
      locacao: {
        cIndOp: '010103',
        lc116: '3.01',
        codigo_municipal: '010103',
        aliquota_iss: 0,
        iss_incidente: false,
        rotulo: 'Locação de bens móveis',
      },
      software: {
        cIndOp: '100301',
        lc116: '1.05',
        codigo_municipal: '02800',
        aliquota_iss: 2.9,
        iss_incidente: true,
        rotulo: 'Licenciamento de software (Condfy)',
      },
      servico: {
        cIndOp: '100301',
        lc116: '',
        codigo_municipal: '',
        aliquota_iss: null,
        iss_incidente: true,
        rotulo: 'Serviços',
      },
    }

    // --- lê itens_json do próprio registro ---
    // PocketBase/Goja: campo JSON do SQLite pode chegar como string, []byte
    // (array de números), array de objetos ou types.JsonRaw (object) — mesmos
    // formatos já tratados em cron_invoices.js.
    function parseJsonCampo(raw) {
      try {
        if (typeof raw === 'string' && raw.trim() !== '') {
          const p = JSON.parse(raw)
          if (Array.isArray(p)) return p
        } else if (Array.isArray(raw)) {
          if (raw.length > 0 && typeof raw[0] === 'number') {
            const p = JSON.parse(String.fromCharCode.apply(null, raw))
            if (Array.isArray(p)) return p
          }
          return raw
        } else if (raw && typeof raw === 'object') {
          const p = JSON.parse(JSON.stringify(raw))
          if (Array.isArray(p)) return p
        }
      } catch (_) {}
      return []
    }
    let itens = parseJsonCampo(rec.get('itens_json'))
    if (itens.length === 0) return // sem itens não há o que compor: no-op seguro

    // --- agrupa por natureza, na ordem canônica ---
    const ordem = ['manutencao', 'locacao', 'software', 'servico']
    const grupos = {}
    for (let i = 0; i < itens.length; i++) {
      const it = itens[i]
      if (!it || typeof it !== 'object') continue
      if (String(it.sintetico || '') === 'true') continue // item sintético não gera componente
      const nat = naturezaDoItem(it)
      if (!grupos[nat]) grupos[nat] = []
      grupos[nat].push(it)
    }

    const componentes = []
    for (let o = 0; o < ordem.length; o++) {
      const nat = ordem[o]
      const arr = grupos[nat]
      if (!arr || arr.length === 0) continue
      const perfil = PERFIS[nat]
      let valor = 0
      for (let k = 0; k < arr.length; k++) {
        const it = arr[k]
        const sub =
          it.subtotal != null && it.subtotal !== ''
            ? Number(it.subtotal) || 0
            : (Number(it.quantidade) || 1) * (Number(it.preco) || 0)
        valor += sub
      }
      valor = Math.round(valor * 100) / 100
      const primeiro = arr[0]
      componentes.push({
        id: 'comp_' + nat,
        nome:
          arr.length === 1
            ? String(primeiro.nome || perfil.rotulo)
            : perfil.rotulo + ' (' + arr.length + ' itens)',
        natureza: nat,
        codigo_municipal: String(primeiro.codigo_municipal || perfil.codigo_municipal),
        lc116: String(primeiro.lc116 || perfil.lc116),
        c_indicador_operacao: perfil.cIndOp,
        aliquota_iss: perfil.aliquota_iss,
        iss_incidente: perfil.iss_incidente,
        valor_mensal: valor,
        subtotal: valor,
        item_ids: arr.map(function (it) {
          return String(it.id || '')
        }),
      })
    }
    if (componentes.length === 0) return

    // --- grava snapshot ANTES de criar componentes_json ---
    const snapshot = {
      gerado_em: new Date().toISOString(),
      migracao: '1741500600_backfill_componentes_json_con006',
      motivo: 'componentes_json vazio — separação de notas por natureza (CON-006)',
      componentes_json_anterior: compsRaw,
      itens_json_anterior: itens,
    }
    rec.set('componentes_snapshot', snapshot)
    rec.set('componentes_json', componentes)
    app.save(rec)
  },
  (app) => {
    // rollback: restaura estado anterior a partir do snapshot
    let rec = null
    try {
      rec = app.findRecordsByFilter('contracts', "numero = 'CON-006'", '-created', 1, 0)[0]
    } catch (_) {
      return
    }
    if (!rec) return
    let snap = rec.get('componentes_snapshot')
    try {
      if (typeof snap === 'string' && snap.trim() !== '') snap = JSON.parse(snap)
    } catch (_) {
      snap = null
    }
    if (snap) {
      rec.set('componentes_json', snap.componentes_json_anterior || '')
      rec.set('componentes_snapshot', '')
      app.save(rec)
    }
  },
)
