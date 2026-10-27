// pocketbase/migrations/1741500124_financial_model_evolution_and_nfe_due_dates.js
migrate(
  (app) => {
    // 1. Expandir coleção fiscal_settings com dados bancários/PIX para NF-e
    const colFiscal = app.findCollectionByNameOrId('fiscal_settings')
    if (!colFiscal.fields.getByName('banco_nome')) {
      colFiscal.fields.add(new TextField({ name: 'banco_nome' }))
    }
    if (!colFiscal.fields.getByName('banco_agencia')) {
      colFiscal.fields.add(new TextField({ name: 'banco_agencia' }))
    }
    if (!colFiscal.fields.getByName('banco_conta')) {
      colFiscal.fields.add(new TextField({ name: 'banco_conta' }))
    }
    if (!colFiscal.fields.getByName('banco_chave_pix')) {
      colFiscal.fields.add(new TextField({ name: 'banco_chave_pix' }))
    }
    if (!colFiscal.fields.getByName('banco_favorecido')) {
      colFiscal.fields.add(new TextField({ name: 'banco_favorecido' }))
    }
    if (!colFiscal.fields.getByName('dados_pagamento_nfe')) {
      colFiscal.fields.add(new TextField({ name: 'dados_pagamento_nfe' }))
    }
    app.save(colFiscal)

    // 2. Expandir invoices para suporte ao novo modelo financeiro
    // (Notas integrais por natureza + Recebíveis separados + Modo de pagamento + Cartão / Antecipação)
    const colInvoices = app.findCollectionByNameOrId('invoices')
    if (!colInvoices.fields.getByName('tipo_documento_financeiro')) {
      colInvoices.fields.add(
        new SelectField({
          name: 'tipo_documento_financeiro',
          values: ['nota_fiscal', 'recebivel', 'fatura_mae'],
          maxSelect: 1,
        }),
      )
    }
    if (!colInvoices.fields.getByName('modo_pagamento_fiscal')) {
      colInvoices.fields.add(
        new SelectField({
          name: 'modo_pagamento_fiscal',
          values: ['juntas', 'separadas'],
          maxSelect: 1,
        }),
      )
    }
    if (!colInvoices.fields.getByName('cartao_modalidade')) {
      colInvoices.fields.add(
        new SelectField({
          name: 'cartao_modalidade',
          values: ['parcelado', 'antecipado'],
          maxSelect: 1,
        }),
      )
    }
    if (!colInvoices.fields.getByName('taxa_antecipacao_percentual')) {
      colInvoices.fields.add(new NumberField({ name: 'taxa_antecipacao_percentual' }))
    }
    if (!colInvoices.fields.getByName('valor_antecipado_liquido')) {
      colInvoices.fields.add(new NumberField({ name: 'valor_antecipado_liquido' }))
    }
    if (!colInvoices.fields.getByName('data_antecipacao')) {
      colInvoices.fields.add(new DateField({ name: 'data_antecipacao' }))
    }
    if (!colInvoices.fields.getByName('parcela_numero')) {
      colInvoices.fields.add(new NumberField({ name: 'parcela_numero' }))
    }
    if (!colInvoices.fields.getByName('parcelas_total')) {
      colInvoices.fields.add(new NumberField({ name: 'parcelas_total' }))
    }
    if (!colInvoices.fields.getByName('duplicatas_json')) {
      colInvoices.fields.add(new JSONField({ name: 'duplicatas_json' }))
    }
    app.save(colInvoices)

    // 3. Expandir proposals para controle de pagamento conjunto/separado e cartão/antecipação
    const colProposals = app.findCollectionByNameOrId('proposals')
    if (!colProposals.fields.getByName('modo_pagamento_fiscal')) {
      colProposals.fields.add(
        new SelectField({
          name: 'modo_pagamento_fiscal',
          values: ['juntas', 'separadas'],
          maxSelect: 1,
        }),
      )
    }
    if (!colProposals.fields.getByName('cartao_modalidade')) {
      colProposals.fields.add(
        new SelectField({
          name: 'cartao_modalidade',
          values: ['parcelado', 'antecipado'],
          maxSelect: 1,
        }),
      )
    }
    if (!colProposals.fields.getByName('taxa_antecipacao_percentual')) {
      colProposals.fields.add(new NumberField({ name: 'taxa_antecipacao_percentual' }))
    }
    if (!colProposals.fields.getByName('valor_antecipado_liquido')) {
      colProposals.fields.add(new NumberField({ name: 'valor_antecipado_liquido' }))
    }
    app.save(colProposals)

    // 4. Inicializar dados bancários em fiscal_settings a partir de company_settings se estiver em branco
    try {
      const fsRecords = app.findRecordsByFilter(
        'fiscal_settings',
        'singleton_key = "only"',
        '',
        1,
        0,
      )
      const csRecords = app.findRecordsByFilter(
        'company_settings',
        'singleton_key = "only"',
        '',
        1,
        0,
      )
      if (fsRecords.length > 0) {
        const fs = fsRecords[0]
        const cs = csRecords.length > 0 ? csRecords[0] : null
        if (!fs.getString('banco_nome')) {
          fs.set('banco_nome', (cs && cs.getString('banco_nome')) || 'Banco Itaú')
        }
        if (!fs.getString('banco_agencia')) {
          fs.set('banco_agencia', (cs && cs.getString('banco_agencia')) || '0765')
        }
        if (!fs.getString('banco_conta')) {
          fs.set('banco_conta', (cs && cs.getString('banco_conta')) || '38017-5')
        }
        if (!fs.getString('banco_chave_pix')) {
          fs.set('banco_chave_pix', (cs && cs.getString('banco_chave_pix')) || '34.324.237/0001-40')
        }
        if (!fs.getString('banco_favorecido')) {
          fs.set(
            'banco_favorecido',
            (cs && cs.getString('banco_favorecido')) || 'RDE de Almeida Engenharia e Seguranca',
          )
        }
        if (!fs.getString('dados_pagamento_nfe')) {
          fs.set(
            'dados_pagamento_nfe',
            'Dados para Pagamento: Bco Itau Ag 0765 C/C 38017-5 RDE de Almeida Engenharia e Seguranca CNPJ / PIX 34.324.237/0001-40',
          )
        }
        app.save(fs)
      }
    } catch (eFs) {
      console.warn('[migration 1741500124] Erro ao sincronizar dados bancários fiscais:', eFs)
    }

    // 5. FRENTE A: Exclusão das duas faturas erradas (REC-0009 e REC-0010 de R$ 32.559,47 e R$ 32.559,46)
    // Geradas pela divisão indevida da proposta 264. Excluir com segurança e idempotência.
    try {
      const erradas = app.findRecordsByFilter(
        'invoices',
        '(numero = "REC-0009" || numero = "REC-0010" || numero = "REC-009" || numero = "REC-010") && (valor >= 32559 && valor <= 32560)',
        '',
        10,
        0,
      )
      for (let i = 0; i < erradas.length; i++) {
        const invErrada = erradas[i]
        // Excluir invoice_items vinculados se houver
        try {
          const items = app.findRecordsByFilter(
            'invoice_items',
            `fatura = "${invErrada.id}"`,
            '',
            100,
            0,
          )
          for (let j = 0; j < items.length; j++) {
            app.delete(items[j])
          }
        } catch (_) {}
        app.delete(invErrada)
      }
    } catch (eDel) {
      console.warn('[migration 1741500124] Erro ao excluir faturas erradas da proposta 264:', eDel)
    }

    // 6. FRENTE C: Regenerar faturas e recebíveis da Proposta 264 com o NOVO MODELO
    // Proposta 264/26:
    // - NF-e Materiais no valor integral dos produtos: R$ 56.948,93 (PRODUTOS)
    // - NFS-e Serviços no valor integral dos serviços: R$ 8.170,00 (SERVIÇOS)
    // - 3 Recebíveis separados conforme condições atuais (3x Cartão de Crédito de R$ 21.706,31 cada)
    try {
      const pList = app.findRecordsByFilter(
        'proposals',
        'numero = "264/26" || numero = "264"',
        '-created',
        1,
        0,
      )
      if (pList.length > 0) {
        const prop264 = pList[0]
        const clienteId = prop264.getString('cliente')
        const quoteId = prop264.getString('orcamento_origem')

        // Atualizar campos da proposta 264 para refletir as condições atuais
        prop264.set('forma_pagamento_tipo', 'Parcelas _____')
        prop264.set('forma_pagamento_detalhe', '3x no Cartão de Crédito')
        prop264.set('meios_pagamento', JSON.stringify(['Cartão de Crédito']))
        prop264.set('modo_pagamento_fiscal', 'juntas')
        prop264.set('cartao_modalidade', 'parcelado')
        app.save(prop264)

        // Verificar se já foram recriadas
        const existingNew = app.findRecordsByFilter(
          'invoices',
          `link_proposta = "${prop264.id}"`,
          '',
          10,
          0,
        )

        if (existingNew.length === 0) {
          // Achar próximo número sequencial
          let nextSeq = 12
          try {
            const allInvs = app.findRecordsByFilter('invoices', '', '-created', 20, 0)
            for (let k = 0; k < allInvs.length; k++) {
              const n = allInvs[k].getString('numero') || ''
              const m = n.match(/\d+/)
              if (m && m[0]) {
                const parsed = parseInt(m[0], 10)
                if (parsed >= nextSeq) nextSeq = parsed + 1
              }
            }
          } catch (_) {}

          const dataEmissaoBase = '2026-10-21'

          // 6.1 NOTA FISCAL 1: NF-e Materiais (integral produtos = R$ 56.948,93)
          const seqNfe = 'REC-' + String(nextSeq++).padStart(4, '0')
          const nfeRec = new Record(colInvoices)
          nfeRec.set('numero', seqNfe)
          nfeRec.set('cliente', clienteId)
          nfeRec.set('tipo', 'produto')
          nfeRec.set('data_emissao', dataEmissaoBase)
          nfeRec.set('data_vencimento', '2026-11-20')
          nfeRec.set('status', 'Emitida')
          nfeRec.set('valor', 56948.93)
          nfeRec.set('valor_produtos', 56948.93)
          nfeRec.set('valor_servicos', 0)
          nfeRec.set('custo_total', 0)
          nfeRec.set('margem', 100)
          nfeRec.set('provedor', 'manual')
          nfeRec.set('link_proposta', prop264.id)
          if (quoteId) nfeRec.set('link_orcamento', quoteId)
          nfeRec.set('nota_divisao', 'desdobrada_produto')
          nfeRec.set('tipo_documento_financeiro', 'nota_fiscal')
          nfeRec.set('modo_pagamento_fiscal', 'juntas')
          nfeRec.set(
            'observacoes',
            'NF-e de Materiais no valor integral dos produtos — Proposta 264/26. Assunto: Instalação Catracas Speed Gate [Maria José dos Santos]',
          )
          nfeRec.set('duplicatas_json', [
            { numero: '001', data_vencimento: '2026-11-20', valor: 18982.98 },
            { numero: '002', data_vencimento: '2026-12-20', valor: 18982.98 },
            { numero: '003', data_vencimento: '2027-01-20', valor: 18982.97 },
          ])
          nfeRec.set('historico_status', [
            {
              data: new Date().toISOString(),
              status_anterior: '',
              novo_status: 'Emitida',
              motivo:
                'Gerada com valor integral de produtos (R$ 56.948,93) conforme novo modelo financeiro (Proposta 264/26)',
            },
          ])
          app.save(nfeRec)

          // 6.2 NOTA FISCAL 2: NFS-e Serviços (integral serviços = R$ 8.170,00)
          const seqNfse = 'REC-' + String(nextSeq++).padStart(4, '0')
          const nfseRec = new Record(colInvoices)
          nfseRec.set('numero', seqNfse)
          nfseRec.set('cliente', clienteId)
          nfseRec.set('tipo', 'servico')
          nfseRec.set('data_emissao', dataEmissaoBase)
          nfseRec.set('data_vencimento', '2026-11-20')
          nfseRec.set('status', 'Emitida')
          nfseRec.set('valor', 8170.0)
          nfseRec.set('valor_produtos', 0)
          nfseRec.set('valor_servicos', 8170.0)
          nfseRec.set('custo_total', 0)
          nfseRec.set('margem', 100)
          nfseRec.set('provedor', 'manual')
          nfseRec.set('link_proposta', prop264.id)
          if (quoteId) nfseRec.set('link_orcamento', quoteId)
          nfseRec.set('nota_divisao', 'desdobrada_servico')
          nfseRec.set('tipo_documento_financeiro', 'nota_fiscal')
          nfseRec.set('modo_pagamento_fiscal', 'juntas')
          nfseRec.set(
            'observacoes',
            'NFS-e de Serviços no valor integral da mão de obra — Proposta 264/26. Assunto: Instalação Catracas Speed Gate [Maria José dos Santos]',
          )
          nfseRec.set('historico_status', [
            {
              data: new Date().toISOString(),
              status_anterior: '',
              novo_status: 'Emitida',
              motivo:
                'Gerada com valor integral de serviços (R$ 8.170,00) conforme novo modelo financeiro (Proposta 264/26)',
            },
          ])
          app.save(nfseRec)

          // 6.3 RECEBÍVEIS SEPARADOS: 3 parcelas de cartão de crédito de R$ 21.706,31
          const dueDates = ['2026-11-20', '2026-12-20', '2027-01-20']
          const parcelasValues = [21706.31, 21706.31, 21706.31]

          for (let pIdx = 0; pIdx < 3; pIdx++) {
            const seqRec = 'REC-' + String(nextSeq++).padStart(4, '0')
            const rec = new Record(colInvoices)
            rec.set('numero', seqRec)
            rec.set('cliente', clienteId)
            rec.set('tipo', 'servico')
            rec.set('data_emissao', dataEmissaoBase)
            rec.set('data_vencimento', dueDates[pIdx])
            rec.set('status', 'Emitida')
            rec.set('valor', parcelasValues[pIdx])
            rec.set('custo_total', 0)
            rec.set('margem', 100)
            rec.set('provedor', 'manual')
            rec.set('link_proposta', prop264.id)
            if (quoteId) rec.set('link_orcamento', quoteId)
            rec.set('tipo_documento_financeiro', 'recebivel')
            rec.set('fatura_pai', nfeRec.id) // Vinculado às notas
            rec.set('modo_pagamento_fiscal', 'juntas')
            rec.set('cartao_modalidade', 'parcelado')
            rec.set('parcela_numero', pIdx + 1)
            rec.set('parcelas_total', 3)
            rec.set('nota_divisao', 'unica')
            rec.set(
              'observacoes',
              `Contas a Receber — Parcela ${pIdx + 1}/3 no Cartão de Crédito — Proposta 264/26 (Vencimento: ${dueDates[pIdx]}). Cobre NF-e (${seqNfe}) + NFS-e (${seqNfse}) juntas.`,
            )
            rec.set('historico_status', [
              {
                data: new Date().toISOString(),
                status_anterior: '',
                novo_status: 'Emitida',
                motivo: `Recebível ${pIdx + 1}/3 gerado separadamente no fluxo financeiro conforme condições comerciais da Proposta 264/26`,
              },
            ])
            app.save(rec)
          }
        }
      }
    } catch (eRegen) {
      console.warn('[migration 1741500124] Erro na regeneração da proposta 264:', eRegen)
    }

    // 7. FRENTE D: Realimentar AUTOMATICAMENTE as 5 novas regras combinadas no painel Combinados & Regras
    const colRules = app.findCollectionByNameOrId('combined_rules')
    const nowIsoDate = new Date().toISOString().slice(0, 10)

    const newRules = [
      {
        slug: 'nota-valor-integral-uma-vez',
        titulo:
          'Nota fiscal no valor integral, uma única vez por natureza (sem divisão por parcelas)',
        descricao:
          'A nota fiscal é gerada uma vez só no valor integral por natureza de operação: NF-e de materiais para o valor integral dos produtos e NFS-e de serviços para o valor integral da mão de obra. Nunca dividir o valor total das notas pelo número de faturas/parcelas nem gerar metades divididas.',
        categoria: 'Fiscal',
        status: 'ativo',
        ordem: 20,
      },
      {
        slug: 'contas-a-receber-separados-das-notas',
        titulo: 'Contas a receber (vencimentos) separados das notas fiscais',
        descricao:
          'O contas a receber (vencimentos e parcelas) não é a mesma coisa que as notas fiscais e deve ser gerado separadamente no fluxo financeiro, rigorosamente conforme as condições e prazos acordados na proposta comercial, garantindo controle independente e conciliação bancária precisa.',
        categoria: 'Financeiro',
        status: 'ativo',
        ordem: 21,
      },
      {
        slug: 'controle-pagamento-juntas-ou-separadas',
        titulo: 'Controle de pagamento de faturas: NF-e + NFS-e juntas ou separadas',
        descricao:
          'Controle formal de como as notas fiscais serão liquidadas pelo cliente: NF-e + NFS-e pagas juntas no mesmo recebível/pagamento ou separadas, cada qual com seu registro financeiro independente alocado nas datas de vencimento correspondentes.',
        categoria: 'Financeiro',
        status: 'ativo',
        ordem: 22,
      },
      {
        slug: 'cartao-parcelas-ou-antecipacao-com-taxa',
        titulo:
          'Cartão de crédito no financeiro: parcelas individuais ou antecipação com taxa descontada',
        descricao:
          'No faturamento com cartão de crédito, o sistema abre escolha entre: (a) indicação de vencimentos individuais de cada parcela ou (b) antecipação total de todas as parcelas em uma data única, com campo para informar a taxa de antecipação (%) a ser descontada do total bruto gerando o valor líquido a receber.',
        categoria: 'Financeiro',
        status: 'ativo',
        ordem: 23,
      },
      {
        slug: 'nfe-materiais-faturas-duplicatas-dados-bancarios',
        titulo:
          'NF-e de materiais com faturas/duplicatas e dados de pagamento bancário/PIX no DANFE',
        descricao:
          'Na emissão de NF-e via Focus NFe, incluir obrigatoriamente: (1) o bloco FATURA/DUPLICATA com número sequencial (001, 002...), vencimento e valor de cada parcela acordada, e (2) os dados bancários completos da empresa (Banco, Agência, Conta Corrente, CNPJ e PIX) mais o vencimento nas Informações Complementares do DANFE.',
        categoria: 'Fiscal',
        status: 'ativo',
        ordem: 24,
      },
    ]

    for (let rIdx = 0; rIdx < newRules.length; rIdx++) {
      const nr = newRules[rIdx]
      try {
        const foundRules = app.findRecordsByFilter(
          'combined_rules',
          `slug = "${nr.slug}"`,
          '',
          1,
          0,
        )
        let ruleRec = null
        if (foundRules.length > 0) {
          ruleRec = foundRules[0]
        } else {
          ruleRec = new Record(colRules)
          ruleRec.set('slug', nr.slug)
          ruleRec.set('data_registro', nowIsoDate)
        }
        ruleRec.set('titulo', nr.titulo)
        ruleRec.set('descricao', nr.descricao)
        ruleRec.set('categoria', nr.categoria)
        ruleRec.set('status', nr.status)
        ruleRec.set('ordem', nr.ordem)
        ruleRec.set('data_ultima_atualizacao', nowIsoDate)
        ruleRec.set('observacao_pendente', 'Regra fiscal e financeira ativa e homologada.')
        app.save(ruleRec)
      } catch (errRule) {
        console.warn('[migration 1741500124] Erro ao salvar regra combinada:', nr.slug, errRule)
      }
    }
  },
  (app) => {
    // Reverter regras combinadas criadas
    const slugs = [
      'nota-valor-integral-uma-vez',
      'contas-a-receber-separados-das-notas',
      'controle-pagamento-juntas-ou-separadas',
      'cartao-parcelas-ou-antecipacao-com-taxa',
      'nfe-materiais-faturas-duplicatas-dados-bancarios',
    ]
    for (let i = 0; i < slugs.length; i++) {
      try {
        const r = app.findFirstRecordByData('combined_rules', 'slug', slugs[i])
        if (r) app.delete(r)
      } catch (_) {}
    }
  },
)
