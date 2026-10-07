migrate(
  (app) => {
    // Reclassificação fiscal em lote dos serviços (collection 'products', tipo 'Serviço')
    // por PREFIXO do nome (tolerando maiúsculas/minúsculas e acentuação).
    //
    // GRUPO 1 — prefixos: "instalação", "montagem", "configuração", "conectorização", "conexão",
    //                     "fixação", "fusão", "reinstalação", "retrofit", "organização"
    //   -> codigo_emissao = "14.06", lc116 = "14.06", codigo_municipal = "07285", cnae = "43.21-5-00"
    //
    // GRUPO 2 — prefixos: "manutenção", "contrato de manutenção", "conserto", "reparo", "desmontagem",
    //                     "diária", "reforma", "remanejamento", "remoção", "substituição", "visita"
    //   -> codigo_emissao = "14.02", lc116 = "14.02", codigo_municipal = "07498", cnae = "43.21-5-00"
    //
    // GRUPO 3 — prefixos: "assessoria", "projeto", "consultoria", "gestão"
    //   -> codigo_emissao = "07.03", lc116 = "07.03", codigo_municipal = "01694", cnae = "71.12-0-00"
    //
    // GRUPO 4 — prefixos: "monitoramento", "gravação", "monit." (prefixo "monit")
    //   -> codigo_emissao = "11.02", lc116 = "11.02", codigo_municipal = "07870", cnae = "80.20-0-01"
    //
    // Ordem de avaliação: Grupo 4 -> Grupo 3 -> Grupo 2 -> Grupo 1.
    // "contrato de manutenção" precede "manutenção" e "monit" cobre "monit.".
    // Registros sem correspondência permanecem inalterados.

    function normalizeText(str) {
      if (!str) return ''
      let s = String(str).toLowerCase().trim()
      // Remove acentos
      s = s.replace(/[áàâãä]/g, 'a')
      s = s.replace(/[éèêë]/g, 'e')
      s = s.replace(/[íìîï]/g, 'i')
      s = s.replace(/[óòôõö]/g, 'o')
      s = s.replace(/[úùûü]/g, 'u')
      s = s.replace(/[ç]/g, 'c')
      return s
    }

    const rules = [
      {
        group: 4,
        prefixes: ['monitoramento', 'gravacao', 'monit'],
        data: {
          codigo_emissao: '11.02',
          lc116: '11.02',
          codigo_municipal: '07870',
          cnae: '80.20-0-01',
        },
      },
      {
        group: 3,
        prefixes: ['assessoria', 'projeto', 'consultoria', 'gestao'],
        data: {
          codigo_emissao: '07.03',
          lc116: '07.03',
          codigo_municipal: '01694',
          cnae: '71.12-0-00',
        },
      },
      {
        group: 2,
        prefixes: [
          'contrato de manutencao',
          'manutencao',
          'conserto',
          'reparo',
          'desmontagem',
          'diaria',
          'reforma',
          'remanejamento',
          'remocao',
          'substituicao',
          'visita',
        ],
        data: {
          codigo_emissao: '14.02',
          lc116: '14.02',
          codigo_municipal: '07498',
          cnae: '43.21-5-00',
        },
      },
      {
        group: 1,
        prefixes: [
          'reinstalacao',
          'instalacao',
          'montagem',
          'configuracao',
          'conectorizacao',
          'conexao',
          'fixacao',
          'fusao',
          'retrofit',
          'organizacao',
        ],
        data: {
          codigo_emissao: '14.06',
          lc116: '14.06',
          codigo_municipal: '07285',
          cnae: '43.21-5-00',
        },
      },
    ]

    function matchRule(nome) {
      const norm = normalizeText(nome)
      for (let r = 0; r < rules.length; r++) {
        const item = rules[r]
        for (let p = 0; p < item.prefixes.length; p++) {
          const pref = item.prefixes[p]
          if (norm.indexOf(pref) === 0) {
            return item
          }
        }
      }
      return null
    }

    // Buscar todos os registros do tipo 'Serviço' na collection products
    const services = app.findRecordsByFilter('products', "tipo = 'Serviço'", 'codigo', 1000, 0)

    let countG1 = 0
    let countG2 = 0
    let countG3 = 0
    let countG4 = 0
    let countUnmatched = 0
    const unmatchedNames = []

    for (let i = 0; i < services.length; i++) {
      const rec = services[i]
      const nome = rec.getString('nome') || ''
      const matched = matchRule(nome)

      if (!matched) {
        countUnmatched++
        unmatchedNames.push(rec.getString('codigo') + ': ' + nome)
        continue
      }

      if (matched.group === 1) countG1++
      else if (matched.group === 2) countG2++
      else if (matched.group === 3) countG3++
      else if (matched.group === 4) countG4++

      rec.set('codigo_emissao', matched.data.codigo_emissao)
      rec.set('lc116', matched.data.lc116)
      rec.set('codigo_municipal', matched.data.codigo_municipal)
      rec.set('cnae', matched.data.cnae)

      app.save(rec)
    }

    console.log('--- RECLASSIFICAÇÃO FISCAL DE SERVIÇOS (MIGRATION 0024) ---')
    console.log('Total de serviços analisados: ' + services.length)
    console.log(
      'Grupo 1 (Instalação/Montagem - LC 14.06 / Mun 07285 / CNAE 43.21-5-00): ' + countG1,
    )
    console.log('Grupo 2 (Manutenção/Reparo - LC 14.02 / Mun 07498 / CNAE 43.21-5-00): ' + countG2)
    console.log('Grupo 3 (Assessoria/Projeto - LC 07.03 / Mun 01694 / CNAE 71.12-0-00): ' + countG3)
    console.log(
      'Grupo 4 (Monitoramento/Gravação - LC 11.02 / Mun 07870 / CNAE 80.20-0-01): ' + countG4,
    )
    console.log('Sem regra aplicada (mantidos inalterados): ' + countUnmatched)
    if (unmatchedNames.length > 0) {
      console.log('Exemplos sem classificação: ' + unmatchedNames.slice(0, 10).join(' | '))
    }
  },
  (app) => {
    // Reversão não necessária / não destrutiva, pois os registros originais permanecem na base.
  },
)
