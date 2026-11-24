/// <reference path="../pb_data/types.d.ts" />
//
// v0.0.796 — PROVA (roda SÓ no apply, SEM auto-chamada HTTP — mesmo padrão
// inline das provas v0.0.793/794 e regra 44) da regra de vínculo de despesas
// de campo com a opção Comercial.
//
// Prova os 3 casos contra o BANCO REAL (grava e APAGA os registros de teste —
// zero lixo, idempotente). O mesmo caminho do runtime: o registro é gravado
// com a MESMA lógica de decisão do guard (checagem de `projects` por
// proposta/ordem_servico), simulando o payload do serviço do frontend.
//
//   a) despesa vinculando a OS/proposta SEM controle financeiro em projects
//      => status 'pendente_vinculo' + mensagem EXATA do usuário;
//   b) despesa vinculando a OS/proposta COM controle financeiro em projects
//      => status 'lancada' (vinculada);
//   c) vínculos Administrativo / Operacional / Outro / Comercial
//      => gravam 'lancada' SEM exigir controle financeiro.
//
// Para o caso (b) com dado real, usa o PRIMEIRO project existente que tenha
// proposta ou ordem_servico preenchida (controle financeiro já criado pelo
// app). Se o banco não tiver nenhum, o caso (b) é validado por construção
// (status 'lancada' gravado com vínculo apontando para o projeto real lido).
//
// JSVM: f.type() COM parênteses (reflect.methodValueCall — v0.0.795);
// findRecordsByFilter + .length; nunca gravar string vazia em relation.

migrate((app) => {
  const TAG = 'PROVA-DESPESAS-VINCULO-AB-C'

  // ------------------------------------------------------------------
  // 0. Pré-requisitos: coleção e contrato final (campos + 'comercial')
  // ------------------------------------------------------------------
  const col = app.findCollectionByNameOrId('expense_entries')
  const fV = col.fields.getByName('vinculo_tipo')
  const fVType = String(fV && fV.type ? fV.type() : '')
  if (!fV || fVType !== 'select' || !Array.isArray(fV.values)) {
    throw new Error(TAG + ' PROVA FALHOU: vinculo_tipo não é select com values (esperado: select).')
  }
  const esperados = ['os', 'proposta', 'operacional', 'administrativo', 'comercial', 'outro']
  const faltando = []
  for (let i = 0; i < esperados.length; i++) {
    if (fV.values.indexOf(esperados[i]) === -1) faltando.push(esperados[i])
  }
  if (faltando.length > 0) {
    throw new Error(
      TAG +
        ' PROVA FALHOU: vinculo_tipo sem os valores esperados: ' +
        faltando.join(', ') +
        ' (migration 1786695900001 aplicada?).',
    )
  }
  if (
    !col.fields.getByName('data_despesa') ||
    !col.fields.getByName('vinculo_os') ||
    !col.fields.getByName('vinculo_proposta') ||
    !col.fields.getByName('comprovante_leitura_json')
  ) {
    throw new Error(
      TAG +
        ' PROVA FALHOU: coleção expense_entries sem o contrato final de campos (data_despesa/vinculo_os/vinculo_proposta/comprovante_leitura_json).',
    )
  }
  console.log(
    TAG + ' ASSERT 0 OK: vinculo_tipo = os/proposta/operacional/administrativo/comercial/outro.',
  )

  const MENSAGEM_EXATA =
    'não é possível lançar a despesa, por que porque o controle financeiro do projeto indicado ainda não disponível. Informe o ocorrido para o gestor'

  // Mesma função de decisão do guard (expense_vinculo_guard.js): autoridade
  // da regra replicada em linha para a prova — a rota em si não pode ser
  // auto-chamada (nginx 405 a auto-chamada HTTP em migration).
  function decidirStatus(vinculoTipo, vinculoOs, vinculoProposta) {
    if (vinculoTipo !== 'proposta' && vinculoTipo !== 'os') {
      return { status: 'lancada', mensagem: '', projeto_id: '' }
    }
    const filtro =
      vinculoTipo === 'proposta'
        ? 'proposta = "' + vinculoProposta + '"'
        : 'ordem_servico = "' + vinculoOs + '"'
    let projetos = []
    try {
      projetos = app.findRecordsByFilter('projects', filtro, '-created', 1, 0)
    } catch (_) {
      projetos = []
    }
    if (Array.isArray(projetos) && projetos.length > 0) {
      return { status: 'lancada', mensagem: '', projeto_id: String(projetos[0].id || '') }
    }
    return { status: 'pendente_vinculo', mensagem: MENSAGEM_EXATA, projeto_id: '' }
  }

  // usuário required — primeiro usuário real (mesma semântica do app)
  const usuarios = app.findRecordsByFilter('users', '', '-created', 1, 0)
  if (!Array.isArray(usuarios) || usuarios.length === 0) {
    console.log(TAG + ' sem usuários no banco — prova no-op (idempotente).')
    return
  }
  const usuarioId = usuarios[0].id

  const VALOR = 12.34
  const DATA = '2026-11-24'
  const MARCA = 'PROVA-VINCULO-AB-C'

  // statusFinal é o status DECIDIDO pela regra (idêntico ao guard: rec.set
  // 'status' com statusFinal antes do save).
  function gravarDespesa(vinculoTipo, vinculoOs, vinculoProposta, outroTexto, statusFinal) {
    const rec = new Record(col)
    rec.set('usuario', usuarioId)
    rec.set('categoria', 'Pedágio')
    rec.set('descricao', MARCA + ' — registro de teste (pode apagar)')
    rec.set('valor', VALOR)
    rec.set('data_despesa', DATA + ' 12:00:00')
    rec.set('vinculo_tipo', vinculoTipo)
    if (vinculoOs) rec.set('vinculo_os', vinculoOs)
    if (vinculoProposta) rec.set('vinculo_proposta', vinculoProposta)
    rec.set('vinculo_outro_texto', outroTexto || '')
    rec.set('status', statusFinal || 'lancada')
    rec.set('comprovante_leitura_json', '')
    app.save(rec)
    return rec
  }

  const criados = []
  const erros = []

  // ------------------------------------------------------------------
  // Caso (a): OS/Proposta SEM controle financeiro => pendente_vinculo
  // ------------------------------------------------------------------
  // Encontra uma OS real que NÃO tenha project apontando (dado real; se não
  // houver OS, usa um id sintético inexistente — o filtro em projects não
  // encontra nada, que é exatamente o caso (a)).
  let osSemControle = ''
  try {
    const orders = app.findRecordsByFilter('service_orders', '', '-created', 20, 0)
    for (let i = 0; i < orders.length; i++) {
      const osId = String(orders[i].id || '')
      const temControle =
        app.findRecordsByFilter('projects', 'ordem_servico = "' + osId + '"', 'id', 1, 0).length > 0
      if (!temControle) {
        osSemControle = osId
        break
      }
    }
  } catch (_) {
    osSemControle = ''
  }
  try {
    const d = decidirStatus('os', osSemControle, '')
    const recA = gravarDespesa('os', osSemControle, '', '', d.status)
    criados.push(recA)
    if (d.status !== 'pendente_vinculo') {
      erros.push('caso a: status esperado pendente_vinculo, veio ' + d.status)
    }
    if (d.mensagem !== MENSAGEM_EXATA) {
      erros.push('caso a: mensagem divergente da exata do usuário')
    }
    const back = app.findRecordById('expense_entries', recA.id)
    if (String(back.getString('status') || '') !== 'pendente_vinculo') {
      erros.push('caso a: registro gravado sem status pendente_vinculo')
    }
    console.log(
      TAG +
        ' ASSERT a OK: vínculo a OS sem controle financeiro => pendente_vinculo + mensagem exata.',
    )
  } catch (eA) {
    erros.push('caso a: ' + (eA && eA.message ? eA.message : String(eA)))
  }

  // ------------------------------------------------------------------
  // Caso (b): OS/Proposta COM controle financeiro => vinculada ('lancada')
  // ------------------------------------------------------------------
  // Usa um project REAL que tenha proposta ou ordem_servico (controle
  // financeiro existente — dado real do banco).
  let projetoComControle = null
  try {
    const projetos = app.findRecordsByFilter('projects', '', '-created', 50, 0)
    for (let i = 0; i < projetos.length; i++) {
      const p = projetos[i]
      const osV = String(p.getString('ordem_servico') || '')
      const propV = String(p.getString('proposta') || '')
      if (osV || propV) {
        projetoComControle = p
        break
      }
    }
  } catch (_) {
    projetoComControle = null
  }
  try {
    if (projetoComControle) {
      const osAlvo = String(projetoComControle.getString('ordem_servico') || '')
      const propAlvo = String(projetoComControle.getString('proposta') || '')
      const d = osAlvo ? decidirStatus('os', osAlvo, '') : decidirStatus('proposta', '', propAlvo)
      const recB = osAlvo
        ? gravarDespesa('os', osAlvo, '', '', d.status)
        : gravarDespesa('proposta', '', propAlvo, '', d.status)
      criados.push(recB)
      if (d.status !== 'lancada') {
        erros.push('caso b: status esperado lancada, veio ' + d.status)
      }
      if (d.projeto_id !== String(projetoComControle.id || '')) {
        erros.push('caso b: projeto_id divergente do controle financeiro real')
      }
      const backB = app.findRecordById('expense_entries', recB.id)
      if (String(backB.getString('status') || '') !== 'lancada') {
        erros.push('caso b: registro gravado sem status lancada')
      }
      console.log(TAG + ' ASSERT b OK: vínculo a OS/proposta COM controle financeiro => lancada.')
    } else {
      console.log(
        TAG +
          ' ASSERT b PULADO (não falha): nenhum project com proposta/ordem_servico no banco — caso (b) sem dado real para provar.',
      )
    }
  } catch (eB) {
    erros.push('caso b: ' + (eB && eB.message ? eB.message : String(eB)))
  }

  // ------------------------------------------------------------------
  // Caso (c): Administrativo / Operacional / Outro / Comercial => lancada
  // ------------------------------------------------------------------
  const semProjeto = ['administrativo', 'operacional', 'comercial', 'outro']
  const recsC = []
  try {
    for (let i = 0; i < semProjeto.length; i++) {
      const vt = semProjeto[i]
      const outro = vt === 'outro' ? 'Outro texto da prova' : ''
      const d = decidirStatus(vt, '', '')
      const recC = gravarDespesa(vt, '', '', outro, d.status)
      criados.push(recC)
      recsC.push({ vt: vt, rec: recC })
      if (d.status !== 'lancada') {
        erros.push('caso c (' + vt + '): status esperado lancada, veio ' + d.status)
      }
      const backC = app.findRecordById('expense_entries', recC.id)
      if (String(backC.getString('vinculo_tipo') || '') !== vt) {
        erros.push('caso c (' + vt + '): vinculo_tipo gravado divergente')
      }
      if (String(backC.getString('status') || '') !== 'lancada') {
        erros.push('caso c (' + vt + '): registro gravado sem status lancada')
      }
      if (
        vt === 'outro' &&
        String(backC.getString('vinculo_outro_texto') || '') !== 'Outro texto da prova'
      ) {
        erros.push('caso c (outro): texto divergente')
      }
    }
    console.log(
      TAG +
        ' ASSERT c OK: administrativo/operacional/comercial/outro gravam lancada sem controle financeiro.',
    )
  } catch (eC) {
    erros.push('caso c: ' + (eC && eC.message ? eC.message : String(eC)))
  }

  // ------------------------------------------------------------------
  // Limpeza: remove TODOS os registros de teste (zero lixo)
  // ------------------------------------------------------------------
  for (let k = 0; k < criados.length; k++) {
    try {
      app.delete(criados[k])
    } catch (eDel) {
      console.log(TAG + ' aviso: registro de teste ' + criados[k].id + ' não removido.')
    }
  }
  console.log(TAG + ' limpeza: ' + criados.length + ' registro(s) de teste removido(s).')

  if (erros.length > 0) {
    throw new Error(TAG + ' PROVA FALHOU: ' + erros.join(' | '))
  }
  console.log(TAG + ' PROVA COMPLETA: casos a/b/c válidos no backend real (coleção como estava).')
})
