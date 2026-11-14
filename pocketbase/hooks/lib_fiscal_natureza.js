// v0.0.630 — RODADA 2 DO PROCESSO DE LOCAÇÃO (Toulousse).
// MOTOR FISCAL PELA NATUREZA DO COMPONENTE (regra canônica, estrutural):
// o cIndOp/código municipal e a separação de notas vêm da NATUREZA do
// item/componente — NÃO do tipo do contrato. Vale para todos os contratos,
// inclusive Misto. Perfis (decisão do usuário):
//   manutenção  → cIndOp 100301, LC 116 14.01, código municipal 07498
//   locação de bens móveis → cIndOp 010103, LC 116 3.01, ISS NÃO incidente
//   licenciamento software (Condfy) → cIndOp 100301, LC 116 1.05, código 02800, alíquota 2,9%
// Estende por composição: NÃO altera funções validadas (calcularPrecoLocacao,
// mapeamento fiscal existente, regra canônica de retenção de ISS).
;(function (g) {
  function decodeJsonField(raw) {
    try {
      if (typeof raw === 'string' && raw.trim() !== '' && raw.trim() !== 'null') {
        const p = JSON.parse(raw)
        if (Array.isArray(p)) return p
      } else if (Array.isArray(raw)) {
        // PocketBase/Goja: campo JSON do SQLite pode chegar como []byte
        if (raw.length > 0 && typeof raw[0] === 'number') {
          const p = JSON.parse(String.fromCharCode.apply(null, raw))
          if (Array.isArray(p)) return p
        }
        return raw
      }
    } catch (_) {}
    return []
  }

  function isNaturezaLocacao(texto) {
    const t = String(texto || '').toLowerCase()
    return t.indexOf('locaç') >= 0 || t.indexOf('locac') >= 0
  }
  function isNaturezaManutencao(texto) {
    const t = String(texto || '').toLowerCase()
    return (
      t.indexOf('manuten') >= 0 ||
      t.indexOf('monitoramento') >= 0 ||
      t.indexOf('assistencia') >= 0 ||
      t.indexOf('assistência') >= 0
    )
  }
  function isNaturezaSoftware(texto) {
    const t = String(texto || '').toLowerCase()
    return (
      t.indexOf('condfy') >= 0 ||
      t.indexOf('licenciamento') >= 0 ||
      t.indexOf('software') >= 0 ||
      t.indexOf('sistema de gestão') >= 0
    )
  }

  // NATUREZA DO ITEM: 1º código municipal oficial (010103 = locação de bens
  // móveis); depois natureza declarada no componente; depois texto do nome.
  function resolverNaturezaItem(it) {
    if (!it || typeof it !== 'object') return 'servico'
    const codMun = String(it.codigo_municipal || '').trim()
    if (codMun === '010103') return 'locacao'
    const nat = String(it.natureza || it.natureza_componente || it.tipo_componente || '').trim()
    if (nat) {
      if (isNaturezaLocacao(nat)) return 'locacao'
      if (isNaturezaSoftware(nat)) return 'software'
      if (isNaturezaManutencao(nat)) return 'manutencao'
    }
    const nome = String(it.nome || it.nome_item || it.descricao || '')
    if (isNaturezaLocacao(nome)) return 'locacao'
    if (isNaturezaSoftware(nome)) return 'software'
    if (isNaturezaManutencao(nome)) return 'manutencao'
    return 'servico'
  }

  // PERFIS FISCAIS POR NATUREZA (Rodada 2)
  const PERFIS = {
    manutencao: {
      cIndOp: '100301',
      lc116: '14.01',
      codigo_municipal: '07498',
      aliquota_iss_fixa: null,
      iss_incidente: true,
      rotulo: 'Manutenção',
    },
    locacao: {
      cIndOp: '010103',
      lc116: '3.01',
      codigo_municipal: '010103',
      aliquota_iss_fixa: 0,
      iss_incidente: false,
      rotulo: 'Locação de bens móveis',
    },
    software: {
      cIndOp: '100301',
      lc116: '1.05',
      codigo_municipal: '02800',
      aliquota_iss_fixa: 2.9,
      iss_incidente: true,
      rotulo: 'Licenciamento de software (Condfy)',
    },
    servico: {
      cIndOp: '100301',
      lc116: '',
      codigo_municipal: '',
      aliquota_iss_fixa: null,
      iss_incidente: true,
      rotulo: 'Serviços',
    },
  }

  function perfilDaNatureza(nat) {
    return PERFIS[nat] || PERFIS.servico
  }

  // cIndOp da NOTA pela natureza dos itens/componentes.
  // 1º itens (da nota em construção); 2º componentes_json + itens_json do contrato;
  // 3º locação pura pelo contrato (valor_locacao_mensal / tipo_locacao / tipo_contrato).
  // Retorna '010103' SÓ se TODOS os itens forem de locação (nota exclusiva de
  // locação); retorna '100301' se há qualquer outra natureza; null = não decidível
  // pela natureza (chamador cai no fallback validado tipo_contrato).
  function resolverCIndOpPorNatureza(contrato, itens) {
    try {
      let lista = Array.isArray(itens) && itens.length > 0 ? itens : null
      if (!lista && contrato) {
        const comps = decodeJsonField(
          typeof contrato.get === 'function'
            ? contrato.get('componentes_json')
            : contrato.componentes_json,
        )
        const its = decodeJsonField(
          typeof contrato.get === 'function' ? contrato.get('itens_json') : contrato.itens_json,
        )
        const compsArr = Array.isArray(comps) ? comps : []
        const itsArr = Array.isArray(its) ? its : []
        // Misto R1: itens_json pode conter o item sintético "Componente principal:
        // X (R$ y)" — natureza NUNCA vem de item sintético, só de componente real.
        lista = compsArr.concat(
          itsArr.filter(function (it) {
            return !(it && typeof it === 'object' && String(it.sintetico || '') === 'true')
          }),
        )
      }
      if (lista && lista.length > 0) {
        let temLoc = false
        let temOutros = false
        for (let i = 0; i < lista.length; i++) {
          const nat = resolverNaturezaItem(lista[i])
          if (nat === 'locacao') temLoc = true
          else temOutros = true
        }
        if (temLoc && !temOutros) return '010103'
        if (temOutros) return '100301'
        return null
      }
      if (contrato) {
        const vLoc =
          Number(
            typeof contrato.getFloat === 'function'
              ? contrato.getFloat('valor_locacao_mensal')
              : contrato.valor_locacao_mensal,
          ) || 0
        const tipoLoc = Boolean(
          typeof contrato.getBool === 'function'
            ? contrato.getBool('tipo_locacao')
            : contrato.tipo_locacao,
        )
        const tipoC = String(
          typeof contrato.getString === 'function'
            ? contrato.getString('tipo_contrato')
            : contrato.tipo_contrato || '',
        ).toLowerCase()
        if (vLoc > 0 || tipoLoc || tipoC.indexOf('locac') >= 0 || tipoC.indexOf('locaç') >= 0) {
          return '010103'
        }
        return '100301'
      }
    } catch (_) {}
    return null
  }

  // SEPARAÇÃO DE NOTAS POR NATUREZA (Rodada 2): um contrato com múltiplas
  // naturezas (Misto) gera UMA NFS-e por natureza a partir da mesma fatura.
  function agruparItensPorNatureza(itens) {
    const ordem = ['manutencao', 'software', 'locacao', 'servico']
    const grupos = []
    for (let o = 0; o < ordem.length; o++) {
      grupos.push({ natureza: ordem[o], itens: [], valor: 0 })
    }
    const arr = Array.isArray(itens) ? itens : []
    for (let i = 0; i < arr.length; i++) {
      const it = arr[i]
      if (!it) continue
      const nat = resolverNaturezaItem(it)
      const sub =
        Math.round(
          (Number(
            it.subtotal != null && it.subtotal !== ''
              ? it.subtotal
              : (Number(it.quantidade) || 1) * (Number(it.preco) || 0),
          ) || 0) * 100,
        ) / 100
      let g = null
      for (let gi = 0; gi < grupos.length; gi++) {
        if (grupos[gi].natureza === nat) {
          g = grupos[gi]
          break
        }
      }
      if (!g) {
        g = { natureza: nat, itens: [], valor: 0 }
        grupos.push(g)
      }
      g.itens.push(it)
      g.valor = Math.round((g.valor + sub) * 100) / 100
    }
    return grupos.filter(function (gr) {
      return gr.itens.length > 0 && gr.valor > 0
    })
  }

  g.__libFiscalNatureza = {
    decodeJsonField: decodeJsonField,
    resolverNaturezaItem: resolverNaturezaItem,
    perfilDaNatureza: perfilDaNatureza,
    resolverCIndOpPorNatureza: resolverCIndOpPorNatureza,
    agruparItensPorNatureza: agruparItensPorNatureza,
    PERFIS: PERFIS,
  }
})(typeof globalThis !== 'undefined' ? globalThis : this)

// Auto-teste quando executado direto no Node (fora da VM PocketBase):
if (typeof $app === 'undefined' && typeof routerAdd === 'undefined') {
  const mk = (nome, natureza, subtotal) => ({ nome, natureza, subtotal })
  const con006 = [
    mk('Manutenção preventiva motores', 'manutencao', 7220),
    mk('Locação motores', 'locacao', 1200),
    mk('Condfy', 'software', 500),
  ]
  const grupos = __libFiscalNatureza.agruparItensPorNatureza(con006)
  console.log(
    'grupos CON-006:',
    grupos
      .map(function (gr) {
        return gr.natureza + ' R$ ' + gr.valor.toFixed(2) + ' (' + gr.itens.length + ' itens)'
      })
      .join(' | '),
  )
  console.log('cIndOp CON-006:', __libFiscalNatureza.resolverCIndOpPorNatureza(null, con006))
  console.log(
    'cIndOp CON-007 (locação pura):',
    __libFiscalNatureza.resolverCIndOpPorNatureza(null, [mk('Locação', 'locacao', 1000)]),
  )
  console.log(
    'cIndOp sintético ignorado:',
    __libFiscalNatureza.resolverCIndOpPorNatureza({
      componentes_json: JSON.stringify(con006),
      itens_json: JSON.stringify([
        { nome: 'Componente principal: Manutenção (R$ 7220)', sintetico: 'true', subtotal: 8920 },
      ]),
    }),
  )
}
