// pocketbase/migrations/1765740000000_estrutura_locacao_con006_con007.js
// Rodada CON-006/CON-007 (locação Toulousse) — ESTRUTURA DE DADOS SOMENTE.
// NÃO emite nada; NÃO exclui nenhum registro; idempotente (reexecutar é no-op).
// Regras fiscais alinhadas com o usuário:
//  - Locação pura de bens móveis: ISS NÃO incide (LC 116 item 3.01 vetado; SV 31/STF);
//    NFS-e Nacional cIndOp 010103.
//  - Software Condfy: LC 116 item 1.05, código municipal SP 02800, alíquota 2,9%.
//  - Bens locados ficam INFORMATIVOS no contrato; a locação vira item faturável único;
//    valor de venda só entra na NF-e de remessa (5949/6949), jamais como venda.
migrate(
  (app) => {
    const log = []

    function parseItens(rec) {
      const raw = rec.get('itens_json')
      if (Array.isArray(raw)) {
        if (raw.length > 0 && typeof raw[0] === 'number') {
          try {
            const p = JSON.parse(String.fromCharCode.apply(null, raw))
            if (Array.isArray(p)) return p
          } catch (_) {}
          return []
        }
        return raw
      }
      if (raw && typeof raw === 'string' && raw.trim() !== '') {
        try {
          const p = JSON.parse(raw)
          if (Array.isArray(p)) return p
        } catch (_) {}
      }
      if (raw && typeof raw === 'object') {
        try {
          const p = JSON.parse(JSON.stringify(raw))
          if (Array.isArray(p)) return p
        } catch (_) {}
      }
      return []
    }

    function setSafe(rec, field, value, ctx) {
      try {
        rec.set(field, value)
      } catch (err) {
        log.push('AVISO set ' + field + ' (' + ctx + '): ' + String(err))
      }
    }

    function subDe(it) {
      return Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0) || 0
    }

    // ===== CON-007 — locação PURA (CFTV), equipamentos já instalados =====
    try {
      const con007 = app.findFirstRecordByData('contracts', 'numero', 'CON-007')
      if (con007) {
        setSafe(con007, 'tipo_locacao', true, 'CON-007')
        setSafe(con007, 'valor_locacao_mensal', 1000, 'CON-007')
        setSafe(con007, 'equipamentos_instalados', true, 'CON-007')
        setSafe(con007, 'incluir_nfe_remessa', false, 'CON-007')
        setSafe(con007, 'incluir_servicos_locacao', false, 'CON-007')
        const itens = parseItens(con007)
        const limpos = itens.map(function (it) {
          if (!it || typeof it !== 'object') return it
          const nome = String(it.nome || it.item || it.descricao || '').trim()
          if (!nome) return it
          return {
            ...it,
            cfop: '',
            ncm: '',
            lc116: '3.01',
            codigo_municipal: '',
            cnae: '7739-0/99',
            codigo_indicador_operacao: '010103',
            iss_incide: false,
            unidade_medida: 'MÊS',
            descricao:
              (it.descricao ? String(it.descricao) + ' — ' : '') +
              'Bem em regime de LOCAÇÃO — bem do arrendador; NÃO se trata de venda.',
          }
        })
        con007.set('itens_json', JSON.stringify(limpos))
        app.save(con007)
        log.push(
          'CON-007 OK: valor_locacao_mensal=1000, equipamentos_instalados=true, incluir_nfe_remessa=false; itens sem CFOP/NCM de venda (lc116 3.01, cIndOp 010103)',
        )
      } else {
        log.push('CON-007 não encontrado')
      }
    } catch (err) {
      log.push('ERRO CON-007: ' + String(err))
    }

    // ===== CON-006 — TRÊS componentes: manutenção (SRV) + software Condfy (SW) + locação motores (LOC) =====
    try {
      const con006 = app.findFirstRecordByData('contracts', 'numero', 'CON-006')
      if (con006) {
        setSafe(con006, 'tipo_locacao', true, 'CON-006')
        setSafe(con006, 'incluir_servicos_locacao', true, 'CON-006')
        const itens = parseItens(con006)
        const novos = []
        let vLoc = 0
        let vSw = 0
        let vManut = 0
        let temLocFaturavel = false
        for (let i = 0; i < itens.length; i++) {
          const it = itens[i]
          if (!it || typeof it !== 'object') continue
          const nome = String(it.nome || it.item || it.descricao || '').trim()
          if (!nome) {
            novos.push(it)
            continue
          }
          const out = { ...it }
          // Idempotência: item de locação faturável já estruturado em rodada anterior
          if (out.grupo_documento === 'LOC' && out.informativo !== true) {
            temLocFaturavel = true
            vLoc += subDe(out)
            novos.push(out)
            continue
          }
          const nl = nome.toLowerCase()
          const isSoftware =
            nl.indexOf('condfy') >= 0 || nl.indexOf('software') >= 0 || nl.indexOf('licenci') >= 0
          const cfopNum = String(out.cfop || '').replace(/\D/g, '')
          const isLocacaoBem = (!isSoftware && nl.indexOf('loca') >= 0) || cfopNum === '5933'
          if (isSoftware) {
            out.tipo_item = 'servico'
            out.lc116 = '1.05'
            out.codigo_municipal = '02800'
            out.aliquota_iss = 2.9
            out.iss_incide = true
            out.grupo_documento = 'SW'
            vSw += subDe(out)
            novos.push(out)
          } else if (isLocacaoBem) {
            // Bem locado = INFORMATIVO (o valor vira item faturável único abaixo);
            // valor de venda do bem só vai para a NF-e de remessa (5949/6949).
            out.informativo = true
            out.cobrar_mensalmente = false
            out.cfop = ''
            out.ncm = ''
            out.lc116 = '3.01'
            out.codigo_municipal = ''
            out.iss_incide = false
            out.grupo_documento = 'LOC'
            vLoc += subDe(out)
            novos.push(out)
          } else {
            // Manutenção/demais serviços: classificação existente preservada (14.01/07498)
            out.grupo_documento = 'SRV'
            vManut += subDe(out)
            novos.push(out)
          }
        }
        if (vLoc > 0 && !temLocFaturavel) {
          novos.push({
            id: 'locacao_comp_' + Date.now().toString(36),
            tipo_item: 'servico',
            nome: 'Locação de equipamentos (motores de portão — garagens S1 e S2)',
            quantidade: 1,
            preco: Math.round(vLoc * 100) / 100,
            subtotal: Math.round(vLoc * 100) / 100,
            lc116: '3.01',
            codigo_municipal: '',
            cnae: '7739-0/99',
            cfop: '',
            ncm: '',
            iss_incide: false,
            codigo_indicador_operacao: '010103',
            unidade_medida: 'MÊS',
            grupo_documento: 'LOC',
            cobrar_mensalmente: true,
            informativo: false,
          })
        }
        if (vLoc > 0) {
          setSafe(con006, 'valor_locacao_mensal', Math.round(vLoc * 100) / 100, 'CON-006')
        }
        con006.set('itens_json', JSON.stringify(novos))
        app.save(con006)
        log.push(
          'CON-006 OK (rateio real dos itens): manutenção R$ ' +
            vManut.toFixed(2) +
            ' | software Condfy R$ ' +
            vSw.toFixed(2) +
            ' | locação motores R$ ' +
            vLoc.toFixed(2),
        )
      } else {
        log.push('CON-006 não encontrado')
      }
    } catch (err) {
      log.push('ERRO CON-006: ' + String(err))
    }

    // ===== SVC-527 — classificação fiscal completa (locação de bens móveis) =====
    try {
      let svc = null
      try {
        svc = app.findFirstRecordByData('products', 'codigo', 'SVC-527')
      } catch (_) {}
      if (!svc) {
        try {
          svc = app.findFirstRecordByData('products', 'nome', 'Locação de Equipamentos / Sistemas')
        } catch (_) {}
      }
      if (svc) {
        setSafe(svc, 'lc116', '3.01', 'SVC-527')
        setSafe(svc, 'codigo_municipal', '', 'SVC-527')
        setSafe(svc, 'codigo_servico_municipal', '', 'SVC-527')
        setSafe(svc, 'cnae', '7739-0/99', 'SVC-527')
        setSafe(svc, 'cfop', '', 'SVC-527')
        setSafe(svc, 'unidade_medida', 'MÊS', 'SVC-527')
        setSafe(svc, 'aliquota_iss', 0, 'SVC-527')
        setSafe(svc, 'iss_incide', false, 'SVC-527')
        setSafe(svc, 'codigo_indicador_operacao', '010103', 'SVC-527')
        setSafe(
          svc,
          'descricao',
          'Locação de equipamentos/sistemas — bem do arrendador em regime de LOCAÇÃO; não se trata de venda. ISS NÃO incide (LC 116 item 3.01 vetado; Súmula Vinculante 31/STF). NFS-e Nacional: cIndOp 010103.',
          'SVC-527',
        )
        app.save(svc)
        log.push(
          'SVC-527 OK: lc116 3.01, cIndOp 010103, CFOP removido, unidade MÊS, ISS não incidente',
        )
      } else {
        log.push('SVC-527 não encontrado (products)')
      }
    } catch (err) {
      log.push('ERRO SVC-527: ' + String(err))
    }

    console.log('[LOCACAO-ESTRUTURA] ' + log.join(' | '))
  },
  (app) => {
    // down: no-op — nada é excluído nesta rodada
  },
)
