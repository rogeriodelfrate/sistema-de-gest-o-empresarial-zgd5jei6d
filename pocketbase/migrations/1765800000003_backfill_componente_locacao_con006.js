// v0.0.634 — COMPLEMENTO DO BACKFILL de componentes_json do CON-006 (rodada de
// fechamento de provas). A migração 1741500600 gravou os componentes de
// MANUTENÇÃO (07498/14.01, cIndOp 100301) e SOFTWARE Condfy (02800/1.05,
// cIndOp 100301, 2,9%), mas NÃO o componente de LOCAÇÃO DOS MOTORES: a locação
// do CON-006 não existe como item em itens_json — ela vive nos campos
// valor_locacao_mensal=110, tipo_locacao=true, meses_locacao=36.
// Regras (mesmas da 1741500600):
//   (i)   snapshot ANTES de gravar: componentes_snapshot recebe ESTA rodada
//         (migracao/motivo/componentes_json_anterior) e o snapshot ANTERIOR
//         fica PRESERVADO dentro dele (snapshot_anterior_preservado) — nada
//         de auditoria é perdido;
//   (ii)  idempotente: no-op se componentes_json já contiver componente de
//         natureza 'locacao'; no-op se componentes_json estiver vazio (aí quem
//         age é a 1741500600); no-op em banco vazio (sem CON-006);
//   (iii) NÃO altera itens_json, valor_locacao_mensal nem os componentes já
//         gravados — NÃO cria item de locação (a locação é representada pelo
//         componente, com o valor lido de valor_locacao_mensal; nunca inventar
//         valor);
//   (iv)  perfil fiscal pela natureza (lib validada lib_fiscal_natureza.js):
//         locação de bens móveis → cIndOp 010103, LC 116 3.01, ISS NÃO
//         incidente (Súmula Vinculante 31), codigo_municipal vazio.
migrate(
  (app) => {
    const recs = app.findRecordsByFilter('contracts', "numero = 'CON-006'", '-created', 1, 0)
    if (recs.length === 0) return // banco vazio / sem CON-006: no-op
    const rec = recs[0]

    // Mesmos formatos de campo JSON tratados na lib validada (string, []byte,
    // array de objetos, object).
    function parseJsonArray(raw) {
      try {
        if (typeof raw === 'string' && raw.trim() !== '' && raw.trim() !== 'null') {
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

    const comps = parseJsonArray(rec.get('componentes_json'))
    if (comps.length === 0) return // vazio: 1741500600 é quem age — no-op aqui

    // (ii) idempotência: componente de locação já presente → no-op
    for (let i = 0; i < comps.length; i++) {
      if (comps[i] && typeof comps[i] === 'object' && String(comps[i].natureza || '') === 'locacao')
        return
    }

    // (iii) valor NUNCA inventado: lido de contracts.valor_locacao_mensal
    const valorLocacao = Math.round((Number(rec.getFloat('valor_locacao_mensal')) || 0) * 100) / 100
    if (valorLocacao <= 0) return // sem valor de locação não há componente a criar

    const componenteLocacao = {
      id: 'comp_locacao',
      nome: 'Locação de motores',
      natureza: 'locacao',
      codigo_municipal: '',
      lc116: '3.01',
      c_indicador_operacao: '010103',
      aliquota_iss: 0,
      iss_incidente: false,
      valor_mensal: valorLocacao,
      subtotal: valorLocacao,
      item_ids: [],
      origem_valor: 'contracts.valor_locacao_mensal',
    }

    // Ordem canônica das notas (lib validada): manutenção → locação → software
    // → demais serviços. Insere o componente de locação nessa ordem, sem tocar
    // nos componentes existentes.
    const ordem = { manutencao: 0, locacao: 1, software: 2, servico: 3 }
    const novos = comps.slice()
    novos.push(componenteLocacao)
    novos.sort(function (a, b) {
      const oa = ordem[String((a && a.natureza) || '')]
      const ob = ordem[String((b && b.natureza) || '')]
      return (oa == null ? 9 : oa) - (ob == null ? 9 : ob)
    })

    // (i) snapshot ANTES da gravação — o snapshot anterior fica preservado
    let snapshotAnterior = null
    const rawSnap = rec.get('componentes_snapshot')
    try {
      if (typeof rawSnap === 'string' && rawSnap.trim() !== '' && rawSnap.trim() !== 'null') {
        snapshotAnterior = JSON.parse(rawSnap)
      } else if (rawSnap && typeof rawSnap === 'object') {
        snapshotAnterior = JSON.parse(JSON.stringify(rawSnap))
      }
    } catch (_) {}

    const snapshot = {
      gerado_em: new Date().toISOString(),
      migracao: '1765800000003_backfill_componente_locacao_con006',
      motivo:
        'componente de locação ausente em componentes_json — a locação do CON-006 vive em valor_locacao_mensal (não existe como item em itens_json)',
      componentes_json_anterior: JSON.parse(JSON.stringify(comps)),
      snapshot_anterior_preservado: snapshotAnterior,
    }
    rec.set('componentes_snapshot', snapshot)
    rec.set('componentes_json', novos)
    app.save(rec)
  },
  (app) => {
    // rollback: restaura componentes_json ao estado anterior a ESTA rodada e
    // devolve o snapshot anterior preservado
    let rec = null
    try {
      rec = app.findRecordsByFilter('contracts', "numero = 'CON-006'", '-created', 1, 0)[0]
    } catch (_) {
      return
    }
    if (!rec) return
    let snap = rec.get('componentes_snapshot')
    try {
      if (typeof snap === 'string' && snap.trim() !== '' && snap.trim() !== 'null')
        snap = JSON.parse(snap)
    } catch (_) {
      snap = null
    }
    if (
      snap &&
      String(snap.migracao || '') === '1765800000003_backfill_componente_locacao_con006'
    ) {
      rec.set('componentes_json', snap.componentes_json_anterior || '')
      rec.set('componentes_snapshot', snap.snapshot_anterior_preservado || '')
      app.save(rec)
    }
  },
)
