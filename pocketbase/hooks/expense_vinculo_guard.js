/// <reference path="../pb_data/types.d.ts" />
//
// v0.0.795 — Peça 1 do refinamento do fluxo "Lançamento de Despesas".
// GUARD de vínculo a projeto (server-side, autoridade única da regra):
//   - vínculo 'proposta' exige projeto (controle financeiro) com
//     projects.proposta apontando para ela;
//   - vínculo 'os' exige projeto com projects.ordem_servico apontando para a OS;
//   - sem controle financeiro => o registro é salvo como
//     status 'pendente_vinculo' (dados e foto preservados) e a rota devolve a
//     MENSAGEM EXATA do usuário para o quadro/modal com botão OK.
//   - 'operacional' / 'administrativo' / 'outro': gravam normalmente, sem
//     depender de controle financeiro.
//
// Estratégia: o serviço do frontend cria o registro via a MESMA rota (não via
// API padrão), para que a checagem de vínculo e a decisão pendente/de vínculo
// sejam feitas no backend. A API padrão do PocketBase continua funcionando
// (createRule exigindo usuario = auth.id) para o histórico/gestor.
//
// JSVM: toda a lógica dentro do callback; relação multi-select via
// record.get() + Array.isArray.

routerAdd(
  'POST',
  '/backend/v1/despesas/vinculo/verificar',
  (e) => {
    const userId = e.auth?.id
    if (!userId) return e.unauthorizedError('autenticação obrigatória')

    const body = e.requestInfo().body || {}
    const vinculoTipo = String(body.vinculo_tipo || '').trim()
    const vinculoOs = String(body.vinculo_os || '').trim()
    const vinculoProposta = String(body.vinculo_proposta || '').trim()

    // Sem vínculo a projeto: sempre disponível.
    if (vinculoTipo !== 'proposta' && vinculoTipo !== 'os') {
      return e.json(200, { disponivel: true, mensagem: '', projeto_id: '' })
    }

    const filtro =
      vinculoTipo === 'proposta'
        ? 'proposta = "' + vinculoProposta + '"'
        : 'ordem_servico = "' + vinculoOs + '"'

    let projetos = []
    try {
      projetos = $app.findRecordsByFilter('projects', filtro, '-created', 1, 0)
    } catch (_) {
      projetos = []
    }

    if (Array.isArray(projetos) && projetos.length > 0) {
      return e.json(200, {
        disponivel: true,
        mensagem: '',
        projeto_id: String(projetos[0].id || ''),
      })
    }

    return e.json(200, {
      disponivel: false,
      mensagem:
        'não é possível lançar a despesa, por que porque o controle financeiro do projeto indicado ainda não disponível. Informe o ocorrido para o gestor',
      projeto_id: '',
    })
  },
  $apis.requireAuth(),
)

// Criação da despesa COM a regra de vínculo aplicada no backend.
routerAdd(
  'POST',
  '/backend/v1/despesas/criar',
  (e) => {
    const userId = e.auth?.id
    if (!userId) return e.unauthorizedError('autenticação obrigatória')

    const body = e.requestInfo().body || {}
    const categoria = String(body.categoria || '').trim()
    const descricao = String(body.descricao || '').trim()
    const valor = Number(body.valor)
    const dataDespesa = String(body.data_despesa || '').trim()
    const vinculoTipo = String(body.vinculo_tipo || '').trim()
    const vinculoOs = String(body.vinculo_os || '').trim()
    const vinculoProposta = String(body.vinculo_proposta || '').trim()
    const vinculoOutro = String(body.vinculo_outro_texto || '').trim()

    // Validação dura (DTO do contrato da coleção)
    if (!categoria) return e.badRequestError('categoria obrigatória')
    if (!descricao) return e.badRequestError('descrição obrigatória')
    if (!isFinite(valor) || valor <= 0) return e.badRequestError('valor inválido')
    if (!dataDespesa) return e.badRequestError('data da despesa obrigatória')
    if (!vinculoTipo) return e.badRequestError('vínculo obrigatório')

    if (vinculoTipo === 'os' && !vinculoOs)
      return e.badRequestError('informe a ordem de serviço do vínculo')
    if (vinculoTipo === 'proposta' && !vinculoProposta)
      return e.badRequestError('informe a proposta do vínculo')
    if (vinculoTipo === 'outro' && !vinculoOutro)
      return e.badRequestError('especifique o vínculo "Outro"')

    // Regra estrutural: vínculo a projeto exige controle financeiro existente.
    let statusFinal = 'lancada'
    let mensagemVinculo = ''
    let projetoId = ''
    if (vinculoTipo === 'proposta' || vinculoTipo === 'os') {
      const filtro =
        vinculoTipo === 'proposta'
          ? 'proposta = "' + vinculoProposta + '"'
          : 'ordem_servico = "' + vinculoOs + '"'
      let projetos = []
      try {
        projetos = $app.findRecordsByFilter('projects', filtro, '-created', 1, 0)
      } catch (_) {
        projetos = []
      }
      if (Array.isArray(projetos) && projetos.length > 0) {
        projetoId = String(projetos[0].id || '')
      } else {
        statusFinal = 'pendente_vinculo'
        mensagemVinculo =
          'não é possível lançar a despesa, por que porque o controle financeiro do projeto indicado ainda não disponível. Informe o ocorrido para o gestor'
      }
    }

    const col = $app.findCollectionByNameOrId('expense_entries')
    // Fluxo com foto: a despesa provisória (criada para a leitura) já existe —
    // o mesmo registro é ATUALIZADO com os dados conferidos, com a regra de
    // vínculo aplicada (o usuário nunca perde a foto nem os dados).
    const despesaId = String(body.despesa_id || '').trim()
    let rec = null
    if (despesaId) {
      try {
        rec = $app.findRecordById('expense_entries', despesaId)
      } catch (_) {
        rec = null
      }
      if (!rec) return e.badRequestError('despesa provisória não encontrada')
      if (String(rec.get('usuario') || '') !== userId)
        return e.badRequestError('despesa pertence a outro usuário')
    } else {
      rec = new Record(col)
      rec.set('usuario', userId)
    }

    rec.set('categoria', categoria)
    rec.set('descricao', descricao)
    rec.set('valor', valor)
    rec.set('data_despesa', dataDespesa)
    rec.set('vinculo_tipo', vinculoTipo)
    if (vinculoOs) rec.set('vinculo_os', vinculoOs)
    if (vinculoProposta) rec.set('vinculo_proposta', vinculoProposta)
    rec.set('vinculo_outro_texto', vinculoOutro)
    rec.set('status', statusFinal)
    if (!despesaId) rec.set('comprovante_leitura_json', '')

    try {
      $app.save(rec)
    } catch (err) {
      return e.badRequestError(
        'falha ao gravar a despesa: ' + (err && err.message ? err.message : String(err)),
      )
    }

    return e.json(200, {
      id: rec.id,
      status: statusFinal,
      pendente_vinculo: statusFinal === 'pendente_vinculo',
      mensagem_vinculo: mensagemVinculo,
      projeto_id: projetoId,
    })
  },
  $apis.requireAuth(),
)
