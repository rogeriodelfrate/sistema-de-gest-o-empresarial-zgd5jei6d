/// <reference path="../pb_data/types.d.ts" />
//
// v0.0.797 — Peça 2 do fluxo "Lançamento de Despesas": aprovação pelo gestor.
// Rota:
//   POST /backend/v1/despesas/aprovar
//     body: { despesa_id, decisao: 'aprovada'|'rejeitada', reembolso: bool, observacao? }
// Por que rota de hook: a update rule de expense_entries só permite o DONO —
// o gestor aprova/rejeita via hook, que grava no servidor:
// aprovada_por = auth.id, aprovada_em = agora, reembolso conforme o gestor.
// Despesa APROVADA com vínculo os/proposta => UMA linha em project_cost_entries
// do projeto correspondente, idempotente pelo marcador "despesa_campo:<id>".
//
// JSVM: TODA a lógica vive DENTRO do callback do routerAdd — funções de topo
// não são acessíveis em runtime no JSVM (deploy foi rejeitado por isso na
// rodada anterior). Papel de gestor: mesmo critério do app (cron_invoices.js)
// — user_roles com role Admin OU nivel_acesso Administrador/Gestor OU
// roles[] contendo Administrador/Gestor.

routerAdd(
  'POST',
  '/backend/v1/despesas/aprovar',
  (e) => {
    const info = e.requestInfo()
    const body = (info && info.body) || {}
    const despesaId = String(body.despesa_id || '').trim()
    const decisao = String(body.decisao || '').trim()
    const reembolso = body.reembolso === true || body.reembolso === 'true' || body.reembolso === 1
    const reembolsoJustificativa = String(body.reembolso_justificativa || '').trim()

    if (!e.auth) return e.unauthorizedError('autenticação obrigatória')
    if (!despesaId) return e.badRequestError('despesa_id obrigatório')
    if (decisao !== 'aprovada' && decisao !== 'rejeitada')
      return e.badRequestError("decisao deve ser 'aprovada' ou 'rejeitada'")
    // v0.0.966 — Rodada 1 do ciclo de reembolso: aprovar COM reembolso exige
    // a justificativa do gestor operacional (validação na raiz, no servidor —
    // o frontend também valida, mas a autoridade é aqui).
    if (decisao === 'aprovada' && reembolso && !reembolsoJustificativa)
      return e.badRequestError(
        'Justificativa do reembolso é obrigatória para aprovar a despesa com reembolso.',
      )

    // Papel de gestor (mesmo critério de cron_invoices.js / AuthContext)
    let gestor = false
    try {
      const roles = $app.findRecordsByFilter('user_roles', 'user = "' + e.auth.id + '"', '', 1, 0)
      if (Array.isArray(roles) && roles.length > 0) {
        const r = roles[0]
        const role = String(r.get('role') || '')
        const nivel = String(r.get('nivel_acesso') || '')
        const lista = r.get('roles')
        gestor =
          role === 'Admin' ||
          nivel === 'Administrador' ||
          nivel === 'Gestor' ||
          (Array.isArray(lista) &&
            (lista.indexOf('Gestor') !== -1 || lista.indexOf('Administrador') !== -1))
      }
    } catch (errRoles) {
      console.warn('despesas/aprovar: falha ao checar papel do usuário', errRoles)
    }
    if (!gestor)
      return e.json(403, {
        ok: false,
        erro: 'Somente gestor pode aprovar ou rejeitar despesas.',
      })

    let despesa
    try {
      despesa = $app.findRecordById('expense_entries', despesaId)
    } catch (errFind) {
      return e.json(404, { ok: false, erro: 'Despesa não encontrada.' })
    }

    // ——— REJEIÇÃO ———
    if (decisao === 'rejeitada') {
      if (String(despesa.get('status') || '') === 'aprovada')
        return e.json(400, {
          ok: false,
          erro: 'Despesa já aprovada não pode ser rejeitada.',
        })
      despesa.set('status', 'rejeitada')
      $app.save(despesa)
      return e.json(200, {
        ok: true,
        ja_aprovada: false,
        despesa: {
          id: despesa.id,
          status: 'rejeitada',
          reembolso: false,
          aprovada_por: '',
          aprovada_em: '',
        },
        projeto: { lancado: false, motivo: 'rejeitada', projetoId: '' },
      })
    }

    // ——— APROVAÇÃO (idempotente) ———
    if (String(despesa.get('status') || '') === 'aprovada')
      return e.json(200, {
        ok: true,
        ja_aprovada: true,
        despesa: {
          id: despesa.id,
          status: 'aprovada',
          reembolso: despesa.get('reembolso') === true,
          reembolso_status: String(despesa.get('reembolso_status') || ''),
          aprovada_por: String(despesa.get('aprovada_por') || ''),
          aprovada_em: String(despesa.get('aprovada_em') || ''),
        },
        projeto: { lancado: false, motivo: 'ja_aprovada', projetoId: '' },
      })

    despesa.set('status', 'aprovada')
    despesa.set('aprovada_por', e.auth.id)
    despesa.set('aprovada_em', new Date().toISOString().replace('T', ' ').slice(0, 19) + '.000Z')
    despesa.set('reembolso', reembolso)
    if (reembolso) {
      // v0.0.966 — ciclo do reembolso: aprovar com reembolso abre a etapa
      // 'pendente_aprovacao' (decisão administrativa vem na rodada 3).
      // Sem reembolso, os campos do ciclo NÃO são tocados (ficam vazios).
      despesa.set('reembolso_status', 'pendente_aprovacao')
      despesa.set('reembolso_justificativa', reembolsoJustificativa)
      despesa.set('reembolso_decisao_por', e.auth.id)
      despesa.set(
        'reembolso_decisao_em',
        new Date().toISOString().replace('T', ' ').slice(0, 19) + '.000Z',
      )
    }
    $app.save(despesa)

    // Computação no projeto do vínculo (idempotente pelo marcador)
    let projeto = { lancado: false, motivo: 'sem_vinculo_financeiro', projetoId: '' }
    try {
      const vinculoTipo = String(despesa.get('vinculo_tipo') || '')
      if (vinculoTipo === 'os' || vinculoTipo === 'proposta') {
        const marcador = 'despesa_campo:' + despesa.id
        const existentes = $app.findRecordsByFilter(
          'project_cost_entries',
          "observacoes ~ '" + marcador + "'",
          '',
          1,
          0,
        )
        if (Array.isArray(existentes) && existentes.length > 0) {
          projeto = {
            lancado: false,
            motivo: 'ja_lancado',
            projetoId: String(existentes[0].get('projeto') || ''),
          }
        } else {
          let projetoId = ''
          const vinculoOs = String(despesa.get('vinculo_os') || '')
          const vinculoProposta = String(despesa.get('vinculo_proposta') || '')

          if (vinculoTipo === 'os' && vinculoOs) {
            const diretos = $app.findRecordsByFilter(
              'projects',
              'ordem_servico = "' + vinculoOs + '"',
              '-created',
              1,
              0,
            )
            if (Array.isArray(diretos) && diretos.length > 0) {
              projetoId = String(diretos[0].id || '')
            } else {
              // Projeto pode ter sido gerado pela proposta de origem da OS
              try {
                const so = $app.findRecordById('service_orders', vinculoOs)
                const propostaOrigem = String(so.get('proposta_origem') || '')
                if (propostaOrigem) {
                  const viaProp = $app.findRecordsByFilter(
                    'projects',
                    'proposta = "' + propostaOrigem + '"',
                    '-created',
                    1,
                    0,
                  )
                  if (Array.isArray(viaProp) && viaProp.length > 0)
                    projetoId = String(viaProp[0].id || '')
                }
              } catch (errSo) {
                console.warn(
                  'despesas/aprovar: OS ' + vinculoOs + ' não encontrada para vínculo de projeto',
                )
              }
            }
          } else if (vinculoTipo === 'proposta' && vinculoProposta) {
            const viaProp = $app.findRecordsByFilter(
              'projects',
              'proposta = "' + vinculoProposta + '"',
              '-created',
              1,
              0,
            )
            if (Array.isArray(viaProp) && viaProp.length > 0)
              projetoId = String(viaProp[0].id || '')
          }

          if (projetoId) {
            const categoria = String(despesa.get('categoria') || 'Outros')
            const col = $app.findCollectionByNameOrId('project_cost_entries')
            const entry = new Record(col)
            entry.set('projeto', projetoId)
            entry.set('tipo', 'outro_direto')
            entry.set('descricao', 'Despesa de campo — ' + categoria)
            entry.set('data', String(despesa.get('data_despesa') || ''))
            entry.set('valor', Number(despesa.get('valor') || 0))
            entry.set('categoria', categoria)
            entry.set('registrado_por', e.auth.id)
            entry.set(
              'observacoes',
              marcador +
                ' | Origem: aprovação de despesa de campo (expense_entries ' +
                despesa.id +
                ')',
            )
            $app.save(entry)
            projeto = { lancado: true, motivo: '', projetoId: projetoId }
          } else {
            projeto = { lancado: false, motivo: 'projeto_nao_encontrado', projetoId: '' }
          }
        }
      }
    } catch (errComp) {
      console.error('despesas/aprovar: falha ao computar no projeto', errComp)
      projeto = { lancado: false, motivo: 'erro_computacao', projetoId: '' }
    }

    return e.json(200, {
      ok: true,
      ja_aprovada: false,
      despesa: {
        id: despesa.id,
        status: 'aprovada',
        reembolso: despesa.get('reembolso') === true,
        reembolso_status: String(despesa.get('reembolso_status') || ''),
        aprovada_por: e.auth.id,
        aprovada_em: String(despesa.get('aprovada_em') || ''),
      },
      projeto: projeto,
    })
  },
  $apis.requireAuth(),
)

// ————————————————————————————————————————————————————————————————
// v0.0.968 — Rodada 3 do ciclo de reembolso: decisão do gestor
// ADMINISTRATIVO sobre um reembolso 'pendente_aprovacao'.
//   POST /backend/v1/despesas/reembolso/decidir
//     body: { despesa_id, decisao: 'rejeitar'|'aprovar',
//             parecer?, modo?: 'integral'|'parcial',
//             valor?, motivo_parcial? }
// Regras (validação NA RAIZ — autoridade é o servidor):
//   • decisão só aceita quando reembolso_status = 'pendente_aprovacao'
//     (IDEMPOTÊNCIA — duplo clique/chamada repetida retorna erro claro e
//     NÃO grava duas vezes);
//   • rejeitar: parecer OBRIGATÓRIO; despesa original vai a 'rejeitada'
//     (decisão do usuário na modelagem) e o ciclo vai a 'rejeitado';
//   • aprovar integral: reembolso_valor = valor total da despesa,
//     ciclo vai a 'pendente_pagamento';
//   • aprovar parcial: valor digitado > 0 e <= total + motivo OBRIGATÓRIO;
//     grava reembolso_valor = valor digitado, reembolso_motivo_parcial,
//     ciclo vai a 'pendente_pagamento'.
// Em TODOS os casos grava reembolso_decisao_por (usuário logado) e
// reembolso_decisao_em (agora).
// v0.0.969 — Rodada 4: na APROVAÇÃO (integral ou parcial) cria TAMBÉM a
// despesa de pagamento no Financeiro (coleção expenses), idempotente na raiz:
// antes de criar, procura por marcador "reembolso:<id da despesa de campo>"
// nas observacoes da expenses — existindo, NÃO cria de novo (à prova de
// corrida/repetição por qualquer caminho). O id da despesa criada grava em
// reembolso_despesa_financeiro_id (migração 1787100000013) e a despesa do
// Financeiro carrega a origem no observacoes (busca nos dois sentidos).
// Status inicial 'Pendente' (a pagar programada; 'Pago' é a Rodada 5 —
// não tocada aqui). A despesa do Financeiro é pagamento, não despesa de
// campo: categoria 'Outros' + marcador no observacoes distinguem nos
// relatórios (nenhum relatório agrega por categoria/tipo de despesa de
// campo — a origem expense_entries fica fora dos agregados de despesas).
// JSVM: toda a lógica vive DENTRO do callback do routerAdd.
// ————————————————————————————————————————————————————————————————

routerAdd(
  'POST',
  '/backend/v1/despesas/reembolso/decidir',
  (e) => {
    const info = e.requestInfo()
    const body = (info && info.body) || {}
    const despesaId = String(body.despesa_id || '').trim()
    const decisao = String(body.decisao || '').trim()
    const parecer = String(body.parecer || '').trim()
    const modo = String(body.modo || '').trim()
    const motivoParcial = String(body.motivo_parcial || '').trim()

    if (!e.auth) return e.unauthorizedError('autenticação obrigatória')
    if (!despesaId) return e.badRequestError('despesa_id obrigatório')
    if (decisao !== 'rejeitar' && decisao !== 'aprovar')
      return e.badRequestError("decisao deve ser 'rejeitar' ou 'aprovar'")

    // Papel de gestor (mesmo critério da rota de aprovação operacional)
    let gestor = false
    try {
      const roles = $app.findRecordsByFilter('user_roles', 'user = "' + e.auth.id + '"', '', 1, 0)
      if (Array.isArray(roles) && roles.length > 0) {
        const r = roles[0]
        const role = String(r.get('role') || '')
        const nivel = String(r.get('nivel_acesso') || '')
        const lista = r.get('roles')
        gestor =
          role === 'Admin' ||
          nivel === 'Administrador' ||
          nivel === 'Gestor' ||
          (Array.isArray(lista) &&
            (lista.indexOf('Gestor') !== -1 || lista.indexOf('Administrador') !== -1))
      }
    } catch (errRoles) {
      console.warn('despesas/reembolso/decidir: falha ao checar papel do usuário', errRoles)
    }
    if (!gestor) return e.json(403, { ok: false, erro: 'Somente gestor pode decidir o reembolso.' })

    let despesa
    try {
      despesa = $app.findRecordById('expense_entries', despesaId)
    } catch (errFind) {
      return e.json(404, { ok: false, erro: 'Despesa não encontrada.' })
    }

    // IDEMPOTÊNCIA NA RAIZ: decisão só é aceita a partir de
    // 'pendente_aprovacao' — qualquer outro estado recusa com erro claro.
    const cicloAtual = String(despesa.get('reembolso_status') || '')
    if (cicloAtual !== 'pendente_aprovacao') {
      return e.json(409, {
        ok: false,
        ja_decidida: true,
        erro:
          'Este reembolso já foi decidido (status atual: ' +
          (cicloAtual || 'sem ciclo') +
          '). Não é possível decidir novamente.',
      })
    }

    const agora = new Date().toISOString().replace('T', ' ').slice(0, 19) + '.000Z'
    despesa.set('reembolso_decisao_por', e.auth.id)
    despesa.set('reembolso_decisao_em', agora)

    if (decisao === 'rejeitar') {
      if (!parecer) return e.badRequestError('Parecer é obrigatório para rejeitar o reembolso.')
      despesa.set('reembolso_status', 'rejeitado')
      despesa.set('reembolso_parecer', parecer)
      // Despesa original vai a REJEITADA (decisão do usuário na modelagem)
      despesa.set('status', 'rejeitada')
      $app.save(despesa)
      return e.json(200, {
        ok: true,
        despesa: {
          id: despesa.id,
          status: 'rejeitada',
          reembolso_status: 'rejeitado',
          reembolso_valor: null,
          reembolso_motivo_parcial: '',
          reembolso_parecer: parecer,
        },
      })
    }

    // ——— APROVAÇÃO: integral × parcial ———
    const valorTotal = Number(despesa.get('valor') || 0)
    let valorReembolso = 0
    if (modo === 'integral') {
      valorReembolso = valorTotal
    } else if (modo === 'parcial') {
      const valor = Number(body.valor)
      if (typeof body.valor !== 'number' || isNaN(valor))
        return e.badRequestError('Valor do reembolso parcial é obrigatório.')
      if (valor <= 0)
        return e.badRequestError('Valor do reembolso parcial deve ser maior que zero.')
      if (valor > valorTotal)
        return e.badRequestError(
          'Valor do reembolso parcial não pode exceder o valor total da despesa.',
        )
      if (!motivoParcial) return e.badRequestError('Motivo é obrigatório para o reembolso parcial.')
      valorReembolso = valor
    } else {
      return e.badRequestError("modo deve ser 'integral' ou 'parcial'")
    }

    despesa.set('reembolso_status', 'pendente_pagamento')
    despesa.set('reembolso_valor', valorReembolso)
    despesa.set('reembolso_motivo_parcial', modo === 'parcial' ? motivoParcial : '')
    if (parecer) despesa.set('reembolso_parecer', parecer)
    // status da despesa permanece 'aprovada' (não volta para pendente)
    $app.save(despesa)

    // ——— RODADA 4: despesa de pagamento no FINANCEIRO ———
    // Idempotente na raiz: procura despesa existente pelo marcador
    // "reembolso:<id da despesa de campo>" nas observacoes da expenses —
    // existindo, NÃO cria de novo (à prova de repetição/corrida).
    // Campos de expense_entries usados: usuario (colaborador que recebe),
    // aprovada_por (gestor operacional), reembolso_decisao_por (administrativo).
    let financeiro = { criada: false, despesa_id: '', motivo: '', ja_existia: false }
    try {
      const marcadorFin = 'reembolso:' + despesa.id
      const jaExistentes = $app.findRecordsByFilter(
        'expenses',
        "observacoes ~ '" + marcadorFin + "'",
        '-created',
        1,
        0,
      )
      if (Array.isArray(jaExistentes) && jaExistentes.length > 0) {
        // Já existe — grava o vínculo na despesa de campo se faltar
        // (auto-recuperação; nunca cria despesa duplicada).
        if (String(despesa.get('reembolso_despesa_financeiro_id') || '') !== jaExistentes[0].id) {
          despesa.set('reembolso_despesa_financeiro_id', jaExistentes[0].id)
          $app.save(despesa)
        }
        financeiro = {
          criada: false,
          ja_existia: true,
          despesa_id: jaExistentes[0].id,
          motivo: 'ja_existente',
        }
      } else {
        // Nomes dos envolvidos (colaborador + gestores aprovadores) —
        // a despesa do Financeiro não tem relation a users; os nomes
        // ficam na descrição (mesmo padrão de comissões/folha).
        function nomeUsuario(id) {
          if (!id) return ''
          try {
            const u = $app.findRecordById('users', id)
            return String(u.get('name') || u.get('email') || '')
          } catch (errNome) {
            return ''
          }
        }
        const nomeColaborador = nomeUsuario(String(despesa.get('usuario') || ''))
        const nomeGestorOper = nomeUsuario(String(despesa.get('aprovada_por') || ''))
        const nomeGestorAdm = nomeUsuario(String(despesa.get('reembolso_decisao_por') || ''))
        const aprovadores = [nomeGestorOper, nomeGestorAdm].filter(Boolean).join(' e ')
        const categoriaCampo = String(despesa.get('categoria') || '')
        const dataDespesa = String(despesa.get('data_despesa') || '').slice(0, 10)

        const colExp = $app.findCollectionByNameOrId('expenses')
        const nova = new Record(colExp)
        nova.set(
          'descricao',
          'Reembolso de despesa de campo — ' + (nomeColaborador || 'colaborador'),
        )
        nova.set('categoria', 'Outros')
        nova.set('valor', valorReembolso)
        nova.set('data', dataDespesa || new Date().toISOString().slice(0, 10))
        nova.set('status', 'Pendente')
        nova.set('fornecedor', nomeColaborador)
        nova.set('centro_custo', 'Reembolso de campo')
        nova.set(
          'observacoes',
          marcadorFin +
            ' Origem: despesa de campo ' +
            despesa.id +
            ' (' +
            categoriaCampo +
            (dataDespesa ? ', ' + dataDespesa : '') +
            ')' +
            (aprovadores ? ' — aprovado por: ' + aprovadores : '') +
            (modo === 'parcial' && motivoParcial ? ' — parcial: ' + motivoParcial : '') +
            '. Pagamento programado ao colaborador (despesa de campo ' +
            despesa.id +
            ').',
        )
        $app.save(nova)

        // Vínculo de volta (busca em ambos os sentidos):
        despesa.set('reembolso_despesa_financeiro_id', nova.id)
        $app.save(despesa)

        financeiro = { criada: true, despesa_id: nova.id, motivo: '', ja_existia: false }
      }
    } catch (errFin) {
      // A decisão JÁ gravou; a despesa do Financeiro é etapa seguinte —
      // não derruba a resposta do gestor, mas registra o erro.
      console.error('despesas/reembolso/decidir: falha ao criar despesa no Financeiro', errFin)
      financeiro = { criada: false, despesa_id: '', motivo: 'erro_criacao', ja_existia: false }
    }

    return e.json(200, {
      ok: true,
      despesa: {
        id: despesa.id,
        status: 'aprovada',
        reembolso_status: 'pendente_pagamento',
        reembolso_valor: valorReembolso,
        reembolso_motivo_parcial: modo === 'parcial' ? motivoParcial : '',
        reembolso_parecer: parecer,
        reembolso_despesa_financeiro_id: String(
          despesa.get('reembolso_despesa_financeiro_id') || '',
        ),
      },
      financeiro: financeiro,
    })
  },
  $apis.requireAuth(),
)
