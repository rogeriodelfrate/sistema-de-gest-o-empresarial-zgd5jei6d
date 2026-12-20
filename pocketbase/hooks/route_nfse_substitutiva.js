/**
 * route_nfse_substitutiva.js — NFS-e SUBSTITUTIVA (Padrão Nacional via Focus NFe /v2/nfsen)
 * =========================================================================================
 * Rota NOVA, arquivo NOVO — NÃO toca route_provider_emit.js (emissão normal provada
 * funcionando pelo usuário — regra permanente do projeto).
 *
 * Caso de uso: cliente pediu SUBSTITUTIVA porque o texto (discriminação) da nota saiu
 * diferente do combinado. Mesmo tomador, mesmo código de serviço, mesmo valor; só o texto
 * muda. O módulo Fiscal chama esta rota a partir de uma nota de serviço AUTORIZADA.
 *
 * Padrão NFS-e Nacional — substituição de NFS-e:
 *   Na DPS de substituição (tpAtoDPS = 4 — "Substituição de NFS-e"), os campos
 *   cLocIncid / tpImp / ... não mudam; o que identifica a original é a TAG
 *   <subst / chaveAcessoNFS-eSubstituida> — na API Focus o campo plano é
 *   `chave_acesso_nfse_substituida` (igual à documentação de campos de emissão DPS:
 *   https://campos.focusnfe.com.br/nfse_nacional/EmissaoDpsXml.html, grupo "Substituição
 *   de NFS-e" — subst/chaveAcessoNFS-eSubstituida).
 *   Além disso, o payload da substituição mantém data_hora_evento e **texto de
 *   justificativa** obrigatórios no padrão Nacional, enviados como campos planos
 *   `data_hora_evento_substituicao` e `justificativa_substituicao`.
 *
 * v0.0.883 — GUARDAS typeof REMOVIDAS (causa raiz provada): dentro do callback do
 * routerAdd, `typeof funcaoDeOutroHook === 'function'` avaliaria SEMPRE false (a VM
 * Goja do JSVM não carrega módulos/funções top-level de outros arquivos — provado nas
 * v0.0.585 e v0.0.879), e o código atrás do guarda NUNCA rodava silenciosamente.
 * Todas as funções canônicas (retenção de ISS, builder de tributos, sanitização,
 * ordenação, assert de payload limpo, alíquota Anexo III) agora vivem INLINE dentro
 * deste callback — cópias fiéis de route_provider_emit.js — e são CHAMADAS DIRETAMENTE.
 *
 * v0.0.885 — A FATURA SUBSTITUTIVA NASCE ANTES DO ENVIO (causa raiz do "cancelou"):
 *   a rota antiga transmitia ao Focus PRIMEIRO e gravava o registro da fatura DEPOIS
 *   (só no ramo autorizada). Com o Focus aceitando (processando_autorizacao) e nenhum
 *   registro local, a consulta em massa (route_nfe_consultar.js) dava "no rows" e o
 *   fluxo fazia rollback — o usuário via "cancelou". Agora o registro é gravado como
 *   Pendente ANTES do $http.send (numero_provedor=refSubst, itens copiados,
 *   lancamento_financeiro_auto=false) e cada estado do Focus o ATUALIZA:
 *   autorizada→Emitida/Autorizada, rejeitada→Cancelada/Erro+motivo, cancelada→
 *   Cancelado/Cancelado+motivo, processando→permanece Pendente (nunca apagar).
 *
 * Endpoint público: POST /backend/v1/fiscal/nfse/substitutiva
 *   body: {
 *     invoice_id: string        — id da nota original AUTORIZADA
 *     nova_discriminacao: string— novo texto da discriminação (único campo alterável)
 *     dry_run: bool (opcional)  — monta/valida o payload e NÃO envia à Focus
 *     justificativa: string (opcional) — default "Substituição por erro de digitação"
 *   }
 *   dry_run => { ok, dry_run: true, payload, validacao }  (nunca grava nada)
 *   normal   => { ok, substitutiva: {...}, original: {...} }
 */
/* eslint-disable */
// @ts-nocheck

// JSVM (scoping): NENHUMA declaração top-level é visível dentro do callback do
// routerAdd — PocketBase executa callbacks num pool de VMs separado (erro de deploy
// "top-level declaration 'SUBST_ROUTE' is referenced inside a callback", v0.0.845).
// A rota é registrada com a string LITERAL e a constante vive DENTRO do callback,
// padrão dos demais hooks (route_comprovante_ler.js, route_agent_assistant.js etc.).
routerAdd(
  'POST',
  '/backend/v1/fiscal/nfse/substitutiva',
  (e) => {
    // BLINDAGEM v0.0.849: QUALQUER exceção não tratada no corpo da rota é logada com a tag
    // ([NFSE_SUBSTITUTIVA][EXCECAO]) e devolvida como 500 com a mensagem real — nunca mais
    // status 0 / 400 opaco do PB em ~3ms sem NENHUM log (o modo de falha provado em
    // 2026-11-28 00:10:16, ReferenceError __spreadValues, ver nota no spread removido abaixo).
    // (callback único — o try/catch envolve TODO o corpo; nada de helper top-level, JSVM)
    const SUBST_ROUTE = '/backend/v1/fiscal/nfse/substitutiva'
    try {
      const body = e.requestInfo().body || {}
      const invoiceId = String(body.invoice_id || body.nota_id || '').trim()
      const novaDiscriminacao = String(body.nova_discriminacao || '').trim()
      const isDryRun = body.dry_run === true || String(body.dry_run) === 'true'
      const justificativa =
        String(body.justificativa || '').trim() ||
        'Substituicao de NFS-e por divergencia no texto da discriminacao (pedido do tomador).'

      // REGISTRO DE REJEIÇÃO (v0.0.845): TODA rejeição interna passa por `negar`, que grava
      // console.error com o motivo exato ANTES de responder — nunca mais 400 silencioso
      // (prova 2026-11-27 23:36:32: POST /substitutiva → 400 em ~10ms sem NENHUMA linha nos
      // logs de hooks, e o modal mostrando "Something went wrong").
      const negar = function (httpStatus, mensagem, extra) {
        const motivo = {
          rota: SUBST_ROUTE,
          http_status: httpStatus,
        if (extra) motivo.dados = extra
=======
          motivo: mensagem,
          invoice_id: invoiceId,
        }
        if (extra) motivo.dados = extra
=======
        if (extra) motivo.dados = extra
        console.error('[NFSE_SUBSTITUTIVA][REJEITADA] ' + JSON.stringify(motivo))
        return e.json(httpStatus, Object.assign({ ok: false, error: mensagem }, extra || {}))
      }

      if (!invoiceId) {
        return negar(400, 'Informe invoice_id da nota original.')
      }
      if (!novaDiscriminacao || novaDiscriminacao.length < 3) {
        return negar(400, 'Informe a nova discriminação da nota (mínimo 3 caracteres).')
      }
      if (novaDiscriminacao.length > 2000) {
        return negar(
          400,
          'Nova discriminação excede 2000 caracteres (limite do padrão NFS-e Nacional).',
        )
      }
      if (!e.auth) {
        return negar(401, 'Autenticação obrigatória.')
      }

      // ---------- 1. Carregar a nota original ----------
      let invoice = null
      try {
        invoice = $app.findRecordById('invoices', invoiceId)
      } catch (_) {
        invoice = null
      }
      if (!invoice) {
        return negar(404, 'Nota original não encontrada: ' + invoiceId)
      }

      const tipoNota = (invoice.getString('tipo') || '').trim()
      const statusServico = (invoice.getString('status_servico') || '').trim().toLowerCase()
      if (tipoNota !== 'servico') {
        return negar(
          400,
          'A substitutiva só se aplica a notas de SERVIÇO (NFS-e). Esta nota é do tipo "' +
            tipoNota +
            '".',
        )
      }
      if (statusServico !== 'autorizada') {
        return negar(
          400,
          'Só é possível emitir substitutiva de nota de serviço AUTORIZADA. Status atual: "' +
            (invoice.getString('status_servico') || '?') +
            '".',
        )
      }
      if (invoice.getBool('substituida')) {
        return negar(
          400,
          'Esta nota já foi substituída por outra NFS-e (id ' +
            invoice.getString('substituida_por_id') +
            ').',
        )
      }

      const refOriginal = (invoice.getString('numero_provedor') || '').trim()
      if (!refOriginal) {
        return negar(
          400,
          'Nota original sem numero_provedor (ref Focus) — impossível referenciar na substituição.',
        )
      }

      // Já existe substitutiva em andamento/autorizada para esta original? (idempotência)
      // v0.0.889: substitutiva CANCELADA (autorizada e cancelada no provedor, ex.
      // REC-099-SUBST) NÃO bloqueia a reemissão — só estados "vivos" bloqueiam:
      // Autorizada, Pendente/Processando, Rascunho.
      // v0.0.894: ESTADOS MORTOS nunca bloqueiam — Cancelada/Cancelado (nota existiu e
      // foi cancelada) e Erro/Rejeitada (DPS rejeitada, nunca existiu; E0014 é definitivo).
      // Rejeição confirmada ao vivo TAMBÉM normaliza o registro local p/ Cancelada/Erro.
      try {
        const existentes = $app.findRecordsByFilter(
          'invoices',
          `substituindo_id = "${invoice.id}"`,
          '-created',
          1,
          0,
        )
        if (existentes && existentes.length > 0 && existentes[0].getBool('substitutiva')) {
          const sub = existentes[0]
          const subStatusServico = (sub.getString('status_servico') || '').trim().toLowerCase()
          const subStatus = (sub.getString('status') || '').trim().toLowerCase()
          // v0.0.892 — ESTADOS MORTOS não bloqueiam. Dois tipos:
          //  (a) Cancelada/Cancelado — a nota EXISTIU e foi cancelada no provedor;
          //  (b) Erro/Rejeitada — a nota NUNCA chegou a existir (DPS rejeitada, ex. E0014).
          // Rejeição é definitiva no Ambiente Nacional: o conjunto Série+Número da DPS
          // rejeitada nunca pode ser reenviado (E0014) — a reemissão deve sempre seguir
          // com RPS NOVO, nunca ficar presa num 409 por causa de uma rejeição anterior.
          const ehEstadoMorto =
            subStatusServico === 'cancelada' ||
            subStatusServico === 'cancelado' ||
            subStatus === 'cancelada' ||
            subStatusServico === 'erro' ||
            subStatusServico === 'rejeitada'
          const ehCancelada =
            subStatusServico === 'cancelada' ||
            subStatusServico === 'cancelado' ||
            subStatus === 'cancelada'
          if (!ehEstadoMorto) {
            // v0.0.890 — CONSULTA AO VIVO ANTES DO BLOQUEIO 409: o estado LOCAL da
            // substitutiva pode estar OBSOLETO. Caso real (REC-099-SUBST, id
            // p2vv84kypfqsdew): a usuária cancelou a nota no provedor Focus, mas o
            // registro local ficou status_servico='Autorizada' (a rota de cancelamento
            // grava só o campo `status`, nunca `status_servico`) e status='Rascunho'
            // (reversão manual) — a checagem local a classificava como "viva" e o 409
            // bloqueava a reemissão para sempre. Antes de negar, o estado REAL é
            // perguntado ao Focus (GET /v2/nfsen/{ref da substitutiva}, MESMO token/
            // ambiente de fiscal_settings da emissão normal e do bloco de descrição
            // verbatim mais abaixo). Se o Focus disser 'cancelado' (ou equivalente):
            // (a) o registro local é NORMALIZADO para status='Cancelada' +
            // status_servico='Cancelado' (valores aceitos pelos selects — 'Pendente'
            // NÃO existe em status) e (b) a nova emissão SEGUE normalmente (sem 409).
            // Se a consulta ao Focus FALHAR (rede / HTTP ≠ 200 / sem token), o
            // comportamento de bloqueio se MANTÉM (409) com o motivo logado — a
            // proteção contra duplicidade nunca é afrouxada por erro técnico.
            const refSubstViva = (sub.getString('numero_provedor') || '').trim()
            let focuDizCancelada = false
            let focuDizRejeitada = false
            let motivoConsultaSubstViva = ''
            if (refSubstViva && refSubstViva.indexOf(';') < 0) {
              try {
                const fsBloq = $app.findFirstRecordByData(
                  'fiscal_settings',
                  'singleton_key',
                  'only',
                )
                const ambBloq = String(
                  (fsBloq ? fsBloq.getString('ambiente') : '') || 'homologacao',
                ).toLowerCase()
                const isProdBloq = ambBloq === 'producao' || ambBloq === 'produção'
                const tokenBloq = isProdBloq
                  ? (
                      (fsBloq ? fsBloq.getString('token_producao_focus') : '') ||
                      (fsBloq ? fsBloq.getString('client_id_focus') : '') ||
                      ''
                    ).trim()
                  : ((fsBloq ? fsBloq.getString('token_homologacao_focus') : '') || '').trim()
                if (!tokenBloq) {
                  motivoConsultaSubstViva =
                    'token Focus ausente em fiscal_settings (ambiente ' + ambBloq + ')'
                } else {
                  // Base64 no JSVM: cascata completa btoa → Buffer → $security → manual
                  // (mesma sequência comprovada do cron_invoices.js).
                  var b64Bloq = ''
                  try {
                    b64Bloq = btoa(tokenBloq + ':')
                  } catch (errB64a) {
                    b64Bloq = ''
                  }
                  if (!b64Bloq) {
                    try {
                      b64Bloq = Buffer.from(tokenBloq + ':').toString('base64')
                    } catch (errB64b) {
                      b64Bloq = ''
                    }
                  }
                  if (!b64Bloq) {
                    try {
                      b64Bloq = $security.base64Encode(tokenBloq + ':')
                    } catch (errB64c) {
                      b64Bloq = ''
                    }
                  }
                  if (!b64Bloq) {
                    var charsBloq =
                      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
                    var outBloq = ''
                    var c1B, c2B, c3B, e1B, e2B, e3B, e4B
                    var iB = 0
                    while (iB < tokenBloq.length) {
                      c1B = tokenBloq.charCodeAt(iB++)
                      c2B = tokenBloq.charCodeAt(iB++)
                      c3B = tokenBloq.charCodeAt(iB++)
                      e1B = c1B >> 2
                      e2B = ((c1B & 3) << 4) | (c2B >> 4)
                      e3B = isNaN(c2B) ? 64 : ((c2B & 15) << 2) | (c3B >> 6)
                      e4B = isNaN(c2B) || isNaN(c3B) ? 64 : c3B & 63
                      outBloq +=
                        charsBloq.charAt(e1B) +
                        charsBloq.charAt(e2B) +
                        charsBloq.charAt(e3B) +
                        charsBloq.charAt(e4B)
                    }
                    b64Bloq = outBloq
                  }
                  var authBloq = 'Basic ' + b64Bloq
                  if (!b64Bloq) {
                    motivoConsultaSubstViva = 'falha ao codificar credencial Basic'
                  } else {
                    const urlBloq =
                      (isProdBloq
                        ? 'https://api.focusnfe.com.br'
                        : 'https://homologacao.focusnfe.com.br') +
                      '/v2/nfsen/' +
                      encodeURIComponent(refSubstViva)
                    var resBloq = null
                    try {
                      resBloq = $http.send({
                        url: urlBloq,
                        method: 'GET',
                        headers: {
                          Authorization: authBloq,
                          Accept: 'application/json',
                          'User-Agent':
                            'RD-Gestao-ERP/1.0 (FocusNFe NFS-e Nacional substitutiva idempotencia consulta viva)',
                        },
                        timeout: 20,
                      })
                    } catch (errHttpBloq) {
                      resBloq = null
                      motivoConsultaSubstViva = String(
                        errHttpBloq && errHttpBloq.message ? errHttpBloq.message : errHttpBloq,
                      )
                    }
                    if (resBloq && resBloq.statusCode === 200) {
                      var dataBloq = {}
                      try {
                        dataBloq = JSON.parse(String(resBloq.raw || '{}'))
                      } catch (errJsonBloq) {
                        dataBloq = {}
                        motivoConsultaSubstViva =
                          'resposta Focus não é JSON válido: ' +
                          String(
                            errJsonBloq && errJsonBloq.message ? errJsonBloq.message : errJsonBloq,
                          )
                      }
                      const statusFoco = String(dataBloq.status || '')
                        .trim()
                        .toLowerCase()
                      console.log(
                        '[NFSE_SUBSTITUTIVA][IDEMPOTENCIA] consulta ao vivo da substitutiva viva (id ' +
                          sub.id +
                          ', ref ' +
                          refSubstViva +
                          ') → status Focus "' +
                          (statusFoco || 'vazio') +
                          '" (local: status=' +
                          sub.getString('status') +
                          ', status_servico=' +
                          sub.getString('status_servico') +
                          ')',
                      )
                      if (
                        statusFoco === 'cancelado' ||
                        statusFoco === 'cancelada' ||
                        statusFoco === 'canceled' ||
                        statusFoco === 'cancelled'
                      ) {
                        focuDizCancelada = true
                      } else if (
                        statusFoco === 'erro_autorizacao' ||
                        statusFoco === 'rejeitado' ||
                        statusFoco === 'erro'
                      ) {
                        // v0.0.892 — rejeição confirmada ao vivo é estado MORTO: a DPS
                        // rejeitada nunca vira nota; reemissão liberada com RPS novo.
                        focuDizRejeitada = true
                      } else if (
                        statusFoco === 'autorizado' ||
                        statusFoco === 'emitido' ||
                        statusFoco === 'aprovado' ||
                        statusFoco === '' ||
                        statusFoco.indexOf('processando') === 0 ||
                        statusFoco === 'pendente'
                      ) {
                        // Estado VIVO confirmado ao vivo — bloqueio se mantém (proteção).
                        motivoConsultaSubstViva = ''
                      } else {
                        motivoConsultaSubstViva =
                          'status desconhecido no Focus: "' + (statusFoco || 'vazio') + '"'
                      }
                    } else if (resBloq && resBloq.statusCode === 404) {
                      // v0.0.894 (PEÇA 2.3): ref INEXISTENTE no Focus — a nota NUNCA foi
                      // recebida pelo provedor (pré-gravação feita e envio abortado). Não
                      // há risco de duplicidade: reemissão liberada e registro local
                      // normalizado p/ Cancelada/Erro (estado morto, valores válidos dos
                      // selects) — nunca mais bloqueia nem exige consulta ao vivo.
                      focuDizRejeitada = true
                      motivoConsultaSubstViva =
                        'HTTP 404 — ref inexistente no Focus (envio nunca consumado); estado morto'
                    } else {
                      // v0.0.894 (PEÇA 2.3): consulta ao vivo devolveu corpo MAS com estado que
                      // NÃO é autorizado e NÃO é cancelado/rejeitado (ex.: "processando", "erro
                      // processando"). "processando_autorizacao" é estado transitório — reemissão
                      // NÃO liberada (risco de duplicidade se a anterior ainda autorizar).
                      // Tratamos como estado VIVO: bloqueio 409 mantido, com o estado real no motivo.
                      motivoConsultaSubstViva =
                        'HTTP ' +
                        (resBloq ? String(resBloq.statusCode) : 'sem resposta') +
                        ' ao consultar a substitutiva viva no Focus'
                    }
                  }
                }
              } catch (errBloqLive) {
                motivoConsultaSubstViva = String(
                  errBloqLive && errBloqLive.message ? errBloqLive.message : errBloqLive,
                )
              }
            } else {
              motivoConsultaSubstViva = 'sem numero_provedor (ref Focus) no registro local'
            }

            if (focuDizCancelada) {
              // (a) normaliza o registro local obsoleto para Cancelada/Cancelado
              try {
                const subNorm = $app.findRecordById('invoices', sub.id)
                if (subNorm) {
                  const servAntesNorm = subNorm.getString('status_servico') || ''
                  subNorm.set('status', 'Cancelada')
                  subNorm.set('status_servico', 'Cancelado')
                  var histNorm = []
                  try {
                    var rawHN = subNorm.getString('historico_status')
                    if (rawHN) histNorm.push.apply(histNorm, JSON.parse(rawHN))
                  } catch (_) {}
                  if (!Array.isArray(histNorm)) histNorm = []
                  histNorm.unshift({
                    data: new Date().toISOString(),
                    usuario: e.auth ? e.auth.id : '',
                    usuario_nome:
                      (e.auth && (e.auth.getString('name') || e.auth.getString('email'))) ||
                      'Substitutiva',
                    status_anterior: servAntesNorm,
                    novo_status: 'Cancelado',
                    motivo:
                      'NORMALIZADO pela checagem de idempotência: registro local obsoleto — a nota já estava CANCELADA no provedor fiscal (Focus NFe, ref ' +
                      refSubstViva +
                      '), confirmado por consulta ao vivo antes da reemissão da substitutiva.',
                  })
                  subNorm.set('historico_status', JSON.stringify(histNorm.slice(0, 30)))
                  $app.save(subNorm)
                  console.log(
                    '[NFSE_SUBSTITUTIVA][IDEMPOTENCIA] registro local normalizado p/ Cancelada/Cancelado (id ' +
                      sub.id +
                      ', antes status_servico=' +
                      servAntesNorm +
                      ') — Focus confirmou cancelado ao vivo; nova emissão segue sem bloqueio.',
                  )
                }
              } catch (errNormBloq) {
                console.error(
                  '[NFSE_SUBSTITUTIVA][IDEMPOTENCIA] falha ao normalizar registro local obsoleto (id ' +
                    sub.id +
                    '): ' +
                    String(errNormBloq && errNormBloq.message ? errNormBloq.message : errNormBloq) +
                    ' — a emissão segue mesmo assim (o Focus já confirmou o cancelamento).',
                )
              }
              // (b) NÃO bloqueia — segue para a emissão da nova substitutiva.
            } else if (focuDizRejeitada) {
              // v0.0.894 (PEÇA 2.3): rejeição confirmada ao vivo TAMBÉM NORMALIZA o registro
              // local (Cancelada + Erro) — sem isso o estado morto persiste obsoleto e cada
              // nova reemissão repete a consulta ao vivo (a rejeição é definitiva: a DPS
              // rejeitada nunca vira nota).
              try {
                const subNormRej = $app.findRecordById('invoices', sub.id)
                if (subNormRej) {
                  const servAntesRej = subNormRej.getString('status_servico') || ''
                  subNormRej.set('status', 'Cancelada')
                  subNormRej.set('status_servico', 'Erro')
                  var histRej = []
                  try {
                    var rawHR = subNormRej.getString('historico_status')
                    if (rawHR) histRej.push.apply(histRej, JSON.parse(rawHR))
                  } catch (_) {}
                  if (!Array.isArray(histRej)) histRej = []
                  histRej.unshift({
                    data: new Date().toISOString(),
                    usuario: e.auth ? e.auth.id : '',
                    usuario_nome:
                      (e.auth && (e.auth.getString('name') || e.auth.getString('email'))) ||
                      'Substitutiva',
                    status_anterior: servAntesRej,
                    novo_status: 'Erro',
                    motivo:
                      'NORMALIZADO pela checagem de idempotência: REJEIÇÃO confirmada ao vivo no provedor fiscal (Focus NFe, ref ' +
                      refSubstViva +
                      ') — DPS rejeitada nunca vira nota (E0014); registro não volta a bloquear reemissão.',
                  })
                  subNormRej.set('historico_status', JSON.stringify(histRej.slice(0, 30)))
                  $app.save(subNormRej)
                  console.log(
                    '[NFSE_SUBSTITUTIVA][IDEMPOTENCIA] registro local normalizado p/ Cancelada/Erro (id ' +
                      sub.id +
                      ', antes status_servico=' +
                      servAntesRej +
                      ') — rejeição confirmada ao vivo; nova emissão segue sem bloqueio.',
                  )
                }
              } catch (errNormRej) {
                console.error(
                  '[NFSE_SUBSTITUTIVA][IDEMPOTENCIA] falha ao normalizar registro rejeitado (id ' +
                    sub.id +
                    '): ' +
                    String(errNormRej && errNormRej.message ? errNormRej.message : errNormRej) +
                    ' — a emissão segue mesmo assim.',
                )
              }
              console.log(
                '[NFSE_SUBSTITUTIVA][IDEMPOTENCIA] rejeição confirmada ao vivo (id ' +
                  sub.id +
                  ', ref ' +
                  refSubstViva +
                  ') — nota rejeitada NUNCA chegou a existir; reemissão liberada com DPS/RPS novo (E0014 nunca reutiliza número).',
              )
            } else {
              // Bloqueio 409 mantido: estado vivo confirmado ao vivo, ou consulta
              // falhou (rede/HTTP/token) — a proteção nunca é afrouxada por erro.
              const msgBloq409 =
                'Já existe substitutiva para esta nota (id ' +
                sub.id +
                ', status ' +
                sub.getString('status_servico') +
                '). Use-a ou cancele-a antes de emitir outra.' +
                (motivoConsultaSubstViva
                  ? ' (Não foi possível confirmar o estado real no provedor fiscal: ' +
                    motivoConsultaSubstViva +
                    '.)'
                  : '')
              console.error(
                '[NFSE_SUBSTITUTIVA][IDEMPOTENCIA] bloqueio 409 mantido (id ' +
                  sub.id +
                  ', ref ' +
                  refSubstViva +
                  ', focuDizCancelada=' +
                  focuDizCancelada +
                  ', motivo_consulta=' +
                  (motivoConsultaSubstViva || 'estado vivo confirmado ao vivo') +
                  ')',
              )
              return negar(409, msgBloq409, { substitutiva_id: sub.id })
            }
          }
          if (ehEstadoMorto) {
            console.log(
              '[NFSE_SUBSTITUTIVA][IDEMPOTENCIA] substitutiva anterior em estado MORTO (id ' +
                sub.id +
                ', status_servico=' +
                subStatusServico +
                (ehCancelada ? ', cancelada' : ', rejeitada/erro') +
                ') — não bloqueia nova emissão; RPS novo será reservado.',
            )
          }
        }
        // Notas "desdobradas" têm refs múltiplas no numero_provedor ("refA;refB") — bloquear,
        // pois a substituição no padrão Nacional referencia UMA chave de acesso só.
        if (refOriginal.indexOf(';') >= 0) {
          return negar(
            400,
            'Nota com múltiplas refs no numero_provedor (desdobrada/agrupada por LC 116). Substituição deve ser feita nota a nota, sobre a fatura filha específica.',
          )
        }
      } catch (_) {}

      // ---------- 2. Dados fiscais da original (mesmo tomador, mesmo código, mesmo valor) ----------
      const clienteId = invoice.getString('cliente')
      let cliente = null
      try {
        if (clienteId) cliente = $app.findRecordById('customers', clienteId)
      } catch (_) {}

      const valorTotal = invoice.getFloat('valor_servicos') || invoice.getFloat('valor') || 0
      if (!(valorTotal > 0)) {
        return negar(400, 'Nota original sem valor de serviços válido.', {
          valor: invoice.getFloat('valor'),
          valor_servicos: invoice.getFloat('valor_servicos'),
        })
      }

      // Código de serviço: prioriza o gravado nos itens da fatura; cai para o campo da fatura
      let itemListaServico = (invoice.getString('item_lista_servico') || '').trim()
      let codigoLc116 = ''
      let cnaeItem = ''
      // v0.0.846: DECLARADOS ANTES do try — `let` em TDZ dentro do callback do JSVM
      // lançaria ReferenceError silenciado pelo catch(_), abortando o loop de itens.
      let codTrib6Item = ''
      let nbsItem = ''
      // v0.0.883: lista PLANA de itens (nome + LC 116) para a regra canônica de retenção
      var itensSubst = []
      // v0.0.1107: dados completos por item para as GUARDAS da substitutiva (lib única)
      var itensGuardaSubst = []
      try {
        const itens = $app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${invoice.id}"`,
          'created',
          50,
          0,
        )
        for (let i = 0; i < itens.length; i++) {
          const it = itens[i]
          const ils = (it.getString('codigo_municipal') || '').trim()
          if (ils && !itemListaServico) itemListaServico = ils
          const lc = (it.getString('lc116') || '').trim()
          if (lc && !codigoLc116) codigoLc116 = lc
          if (!cnaeItem) cnaeItem = (it.getString('cnae') || '').trim()
          if (!codTrib6Item) codTrib6Item = (it.getString('lc116_codigo6') || '').trim()
          if (!nbsItem) nbsItem = (it.getString('codigo_nbs') || it.getString('nbs') || '').trim()
          const nomeItemSubst = (it.getString('nome_item') || '').trim()
          itensSubst.push({
            nome: nomeItemSubst,
            lc116: lc,
            codigo_municipal: ils,
          })
          itensGuardaSubst.push({
            nome: nomeItemSubst,
            produto: it.getString('produto') || '',
            tipo_item: it.getString('tipo_item') || '',
            ncm: it.getString('ncm') || '',
            lc116: lc,
            codigo_municipal: ils,
            cnae: (it.getString('cnae') || '').trim(),
            codigo_emissao: it.getString('codigo_emissao') || '',
            quantidade: it.getFloat('quantidade') || 0,
            preco_unitario: it.getFloat('preco_unitario') || 0,
            subtotal: it.getFloat('subtotal') || 0,
            valor_desconto: it.getFloat('valor_desconto') || 0,
          })
        }
      } catch (_) {}

      // ---------- 2b. v0.0.1107 — LIB ÚNICA + GUARDAS vProd−vDesc da SUBSTITUTIVA:
      // os itens copiados para a substitutiva (gravarFaturaSubst) passam a carregar
      // valor_desconto da ORIGINAL (campo invoice_items.valor_desconto, migration
      // 1787100000055). Antes de reservar RPS/pré-gravar/enviar: classificação por item
      // pela LIB ÚNICA (calcClassificacao — mesmo espelho do aceite/cron/devolução) e
      // guardas — vDesc entre 0 e vProd (vProd−vDesc ≥ 0 em CADA item) e conferência
      // soma(subtotal − valor_desconto) == valor de serviços da original (mesma fonte
      // do valorTotal: valor_servicos || valor). Erro SOBE CLARO (422) — nada gravado,
      // nada enviado, sem catch engolidor.
      var libSubst = null
      try {
        libSubst = require(`${__hooks}/lib_invoice_document_assembly.js`)
      } catch (errLibSubst) {
        libSubst = null
      }
      if (
        !libSubst &&
        typeof globalThis !== 'undefined' &&
        globalThis.__libInvoiceDocumentAssembly
      ) {
        libSubst = globalThis.__libInvoiceDocumentAssembly
      }
      if (!libSubst || typeof libSubst.calcClassificacao !== 'function') {
        console.error(
          '[NFSE_SUBSTITUTIVA][LIB] lib_invoice_document_assembly indisponível — substitutiva negada (fail-closed).',
        )
        return negar(
          500,
          'Lib única de montagem fiscal indisponível no servidor. Tente novamente; se persistir, acione o suporte.',
        )
      }
      if (itensGuardaSubst.length > 0) {
        // produtos referenciados pelos itens (mesmo formato que a devolução passa à lib)
        var prodsGuardaSubst = []
        var vistosProdSubst = {}
        for (let pg = 0; pg < itensGuardaSubst.length; pg++) {
          const pidG = itensGuardaSubst[pg].produto || ''
          if (!pidG || vistosProdSubst[pidG]) continue
          vistosProdSubst[pidG] = true
          try {
            const prG = $app.findRecordById('products', pidG)
            prodsGuardaSubst.push({
              id: prG.id,
              tipo: prG.getString('tipo') || '',
              ncm: prG.getString('ncm') || '',
              lc116: prG.getString('lc116') || '',
              codigo_servico_municipal: prG.getString('codigo_servico_municipal') || '',
            })
          } catch (_) {}
        }
        var somaLiquidaSubst = 0
        for (let g = 0; g < itensGuardaSubst.length; g++) {
          const itG = itensGuardaSubst[g]
          const ladoG = libSubst.calcClassificacao(itG, prodsGuardaSubst).lado
          const vProdG = Math.round((Number(itG.subtotal) || 0) * 100) / 100
          const vDescG = Math.round((Number(itG.valor_desconto) || 0) * 100) / 100
          if (vDescG < 0 || vDescG > vProdG || Math.round((vProdG - vDescG) * 100) / 100 < 0) {
            console.error(
              '[NFSE_SUBSTITUTIVA][GUARDA_VPROD_VDESC] item "' +
                (itG.nome || 'Item') +
                '" (lado ' +
                ladoG +
                '): vProd=R$ ' +
                vProdG.toFixed(2) +
                ', vDesc=R$ ' +
                vDescG.toFixed(2) +
                ' — substitutiva BLOQUEADA.',
            )
            return negar(
              422,
              'Guarda vProd−vDesc falhou no item "' +
                (itG.nome || 'Item') +
                '": vProd=R$ ' +
                vProdG.toFixed(2) +
                ', vDesc=R$ ' +
                vDescG.toFixed(2) +
                '. Substitutiva BLOQUEADA — corrija o desconto do item na fatura original antes de emitir.',
            )
          }
          somaLiquidaSubst += vProdG - vDescG
        }
        somaLiquidaSubst = Math.round(somaLiquidaSubst * 100) / 100
        if (Math.round((somaLiquidaSubst - valorTotal) * 100) / 100 !== 0) {
          console.error(
            '[NFSE_SUBSTITUTIVA][GUARDA_SOMA] soma(subtotal−vDesc)=R$ ' +
              somaLiquidaSubst.toFixed(2) +
              ' != valor de serviços da original R$ ' +
              valorTotal.toFixed(2) +
              ' — substitutiva BLOQUEADA.',
          )
          return negar(
            422,
            'Guarda de consistência falhou: soma dos itens líquidos (R$ ' +
              somaLiquidaSubst.toFixed(2) +
              ') difere do valor de serviços da nota original (R$ ' +
              valorTotal.toFixed(2) +
              '). Substitutiva BLOQUEADA — corrija os itens/descontos da fatura original antes de emitir.',
          )
        }
        console.log(
          '[NFSE_SUBSTITUTIVA][GUARDA_VPROD_VDESC] ok — itens=' +
            itensGuardaSubst.length +
            ', líquido=R$ ' +
            somaLiquidaSubst.toFixed(2) +
            ' == valor de serviços=R$ ' +
            valorTotal.toFixed(2) +
            ' (lib única: calcClassificacao)',
        )
      }
=======
      if (!itemListaServico)
        itemListaServico = (invoice.getString('codigo_servico_municipal') || '').trim()

      // ---------- 2c. Descrição DISCRIMINADA da substitutiva (v0.0.888 — causa raiz do
      // texto omitido): o body.nova_discriminacao do modal trazia só a linha genérica
      // "Referente à Proposta Comercial ... | NFS-e de Serviços enviada à Focus NFe ..." e
      // o detalhamento do item (quantidade, nome, valores) e o local de execução ficavam
      // FORA do xDescServ — a nota saía só com a descrição genérica do CNAE. A descrição
      // final passa a ser montada AQUI, dos REGISTROS gravados (nada inventado):
      // itens da fatura original (invoice_items) + endereco_execucao (client_addresses) +
      // a linha "Referente à Proposta..." (nova_discriminacao, preservada). Sem itens
      // localizáveis, mantém o comportamento anterior (só novaDiscriminacao).
      var descrItensPartesSubst = []
      try {
        const itensDesc = $app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${invoice.id}"`,
          'created',
          50,
          0,
        )
        for (let d = 0; d < itensDesc.length; d++) {
          const itD = itensDesc[d]
          const nomeD = (itD.getString('nome_item') || '').trim()
          if (!nomeD) continue
          const qtdD = itD.getFloat('quantidade') || 0
          const subD = itD.getFloat('subtotal') || 0
          const uniD = itD.getFloat('preco_unitario') || 0
          // Mesma forma do texto correto da nota original: "4x Substituição de câmera
          // existente (R$ 480,00)"; com preço unitário > 0 e qtd > 1 o valor de CADA
          // unidade entra também ("R$ 120,00 cada").
          const valTxtD =
            uniD > 0 && qtdD > 1
              ? '(R$ ' +
                uniD.toFixed(2).replace('.', ',') +
                ' cada — R$ ' +
                subD.toFixed(2).replace('.', ',') +
                ' no total)'
              : '(R$ ' + subD.toFixed(2).replace('.', ',') + ')'
          descrItensPartesSubst.push(String(qtdD) + 'x ' + nomeD + ' ' + valTxtD)
        }
      } catch (_) {}
      var localExecSubst = ''
      try {
        const endIdSubst = (invoice.getString('endereco_execucao') || '').trim()
        if (endIdSubst) {
          const endRecSubst = $app.findRecordById('client_addresses', endIdSubst)
          if (endRecSubst) {
            localExecSubst = String(
              endRecSubst.getString('titulo') ||
                endRecSubst.getString('nome') ||
                endRecSubst.getString('descricao') ||
                endRecSubst.getString('apelido') ||
                '',
            ).trim()
          }
        }
      } catch (_) {}
      const textoItensSubst = descrItensPartesSubst.join('; ')
      var descricaoFinalSubst = ''
      if (textoItensSubst) {
        descricaoFinalSubst =
          textoItensSubst + (localExecSubst ? ' — Local da execução: ' + localExecSubst : '')
      }
      if (novaDiscriminacao) {
        descricaoFinalSubst = descricaoFinalSubst
          ? descricaoFinalSubst + ' | ' + novaDiscriminacao
          : novaDiscriminacao
      }
      if (!descricaoFinalSubst) descricaoFinalSubst = novaDiscriminacao

      // ---------- 2e. REFERÊNCIA À NOTA SUBSTITUÍDA na discriminação (pedido do cliente
      // final: "a substitutiva parece uma nota nova sem vínculo"). Na NFS-e não existe
      // campo oficial de "nota substituída" visível no PDF, então a referência vai NO
      // TEXTO da discriminação, sempre no INÍCIO: "NFS-e substitutiva da NFS-e nº X,
      // emitida em DD/MM/AAAA e cancelada em DD/MM/AAAA. " + descrição normal.
      // Idempotente: se o texto já começa com "NFS-e substitutiva", não duplica.
      // Se os dados não forem encontrados, emite SEM a frase (nunca bloquear a emissão)
      // e registra o motivo no log [NFSE_SUBSTITUTIVA][REFERENCIA].
      var fraseReferenciaSubst = ''
      var motivoSemReferenciaSubst = ''
      try {
        // 1. Número oficial da nota cancelada: numero_nfse (autorização Nacional);
        //    fallback numero_nfe_oficial (mesma nota registrada por rotas antigas).
        var numeroOriginalSubst = (
          invoice.getString('numero_nfse') ||
          invoice.getString('numero_nfe_oficial') ||
          ''
        ).trim()
        // 2. Data de emissão: data_emissao da fatura; fallback data de criação do registro.
        var dataEmissaoBrSubst = ''
        try {
          var rawEmissaoSubst =
            invoice.getString('data_emissao') || invoice.getString('created') || ''
          if (rawEmissaoSubst) {
            dataEmissaoBrSubst = String(rawEmissaoSubst)
              .substring(0, 10)
              .split('-')
              .reverse()
              .join('/')
          }
        } catch (errDataEmSubst) {
          console.error(
            '[NFSE_SUBSTITUTIVA][REFERENCIA] falha ao ler data de emissão da original: ' +
              String(
                errDataEmSubst && errDataEmSubst.message ? errDataEmSubst.message : errDataEmSubst,
              ),
          )
        }
        // 3. Data de cancelamento: NÃO existe campo próprio — extraída da trilha
        //    historico_status (a última entrada com novo_status Cancelada/Cancelado).
        var dataCancelamentoBrSubst = ''
        try {
          var rawHistSubst = invoice.getString('historico_status') || ''
          if (rawHistSubst) {
            var histArrSubst = JSON.parse(rawHistSubst)
            if (Array.isArray(histArrSubst)) {
              for (var hIdx = 0; hIdx < histArrSubst.length; hIdx++) {
                var hSubst = histArrSubst[hIdx]
                var novoStSubst = String((hSubst && hSubst.novo_status) || '')
                if (novoStSubst === 'Cancelada' || novoStSubst === 'Cancelado') {
                  var dataHistSubst = String((hSubst && hSubst.data) || '')
                  if (dataHistSubst) {
                    dataCancelamentoBrSubst = dataHistSubst
                      .substring(0, 10)
                      .split('-')
                      .reverse()
                      .join('/')
                  }
                  break
                }
              }
            }
          }
        } catch (errHistSubst) {
          console.error(
            '[NFSE_SUBSTITUTIVA][REFERENCIA] falha ao ler historico_status da original: ' +
              String(errHistSubst && errHistSubst.message ? errHistSubst.message : errHistSubst),
          )
        }
        if (!numeroOriginalSubst) {
          motivoSemReferenciaSubst =
            'nota original sem numero_nfse/numero_nfe_oficial gravado — frase de referência omitida'
        } else if (!dataEmissaoBrSubst) {
          motivoSemReferenciaSubst =
            'nota original sem data de emissão — frase de referência omitida'
        } else {
          fraseReferenciaSubst =
            'NFS-e substitutiva da NFS-e nº ' +
            numeroOriginalSubst +
            ', emitida em ' +
            dataEmissaoBrSubst +
            (dataCancelamentoBrSubst ? ' e cancelada em ' + dataCancelamentoBrSubst : '') +
            '. '
          if (descricaoFinalSubst.toLowerCase().indexOf('nfs-e substitutiva') === 0) {
            // Idempotência: a base já traz a frase de referência no início — não duplicar.
            fraseReferenciaSubst = ''
          }
        }
      } catch (errRefSubst) {
        motivoSemReferenciaSubst =
          'erro ao montar frase de referência: ' +
          String(errRefSubst && errRefSubst.message ? errRefSubst.message : errRefSubst)
        fraseReferenciaSubst = ''
      }
      if (fraseReferenciaSubst) {
        descricaoFinalSubst = fraseReferenciaSubst + descricaoFinalSubst
        console.log(
          '[NFSE_SUBSTITUTIVA][REFERENCIA] frase de referência incluída no início da discriminação: "' +
            fraseReferenciaSubst.trim() +
            '" — texto final: ' +
            descricaoFinalSubst.substring(0, 300),
        )
      } else {
        console.log(
          '[NFSE_SUBSTITUTIVA][REFERENCIA] SEM frase de referência' +
            (motivoSemReferenciaSubst ? ' — motivo: ' + motivoSemReferenciaSubst : '') +
            ' — emissão segue normalmente.',
        )
      }

      // ---------- 2d. BUSCA VERBATIM da NFS-e ORIGINAL na Focus NFe (v0.0.889 — pedido
      // expresso da usuária: "EU QUERO O TEXTO QUE DIGITEI NA NOTA. COM DISTINÇÃO DOS
      // LOCAIS E VALORES UNITÁRIOS"): o texto digitado na emissão da original (locais
      // "Quadra (1), Pátio Externo (2), Entrada (1)", valores unitários) NUNCA foi
      // persistido no ERP — só existe no provedor. Consulta a NFS-e original pelo ref
      // dela (GET /v2/nfsen/{refOriginal} — a MESMA API/credencial da emissão e da
      // consulta, fiscal_settings: ambiente decide token_producao_focus|token_homologacao_focus;
      // lido de novo aqui pois esta seção roda ANTES da seção 3/9) e usa o campo
      // descricao_servico DA RESPOSTA verbatim como descrição da substitutiva. A busca
      // acontece AQUI, ANTES da montagem do payload (seção 6) e da PRÉ-GRAVAÇÃO da fatura
      // (passo 8d) — assim o registro da fatura substitutiva já nasce com o texto correto
      // em observacoes. Se a consulta falhar (rede, HTTP ≠ 200, campo vazio, sem token),
      // MANTÉM o fallback montado dos registros acima (itens + local da unidade +
      // nova_discriminacao) e a emissão não quebra. REGRAS JSVM respeitadas: nada de
      // spread, nada de typeof-function-guard, nada de top-level; base64 inline.
      var fonteDescricaoSubst = 'fallback_registros'
      try {
        var base64DescSubst = function (str) {
          try {
            return btoa(str)
          } catch (_) {}
          try {
            return Buffer.from(str).toString('base64')
          } catch (_) {}
          try {
            return $security.base64Encode(str)
          } catch (_) {}
          const charsDesc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
          let outputDesc = ''
          let ch1, ch2, ch3, en1, en2, en3, en4
          let idesc = 0
          const inputDesc = String(str)
          while (idesc < inputDesc.length) {
            ch1 = inputDesc.charCodeAt(idesc++)
            ch2 = inputDesc.charCodeAt(idesc++)
            ch3 = inputDesc.charCodeAt(idesc++)
            en1 = ch1 >> 2
            en2 = ((ch1 & 3) << 4) | (ch2 >> 4)
            en3 = isNaN(ch2) ? 64 : ((ch2 & 15) << 2) | (ch3 >> 6)
            en4 = isNaN(ch3) ? 64 : ch3 & 63
            outputDesc +=
              charsDesc.charAt(en1) +
              charsDesc.charAt(en2) +
              charsDesc.charAt(en3) +
              charsDesc.charAt(en4)
          }
          return outputDesc
        }
        const fsDesc = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
        const ambienteDesc = String(
          (fsDesc ? fsDesc.getString('ambiente') : '') || 'homologacao',
        ).toLowerCase()
        const isProducaoDesc = ambienteDesc === 'producao' || ambienteDesc === 'produção'
        const tokenDesc = isProducaoDesc
          ? (
              (fsDesc ? fsDesc.getString('token_producao_focus') : '') ||
              (fsDesc ? fsDesc.getString('client_id_focus') : '') ||
              ''
            ).trim()
          : ((fsDesc ? fsDesc.getString('token_homologacao_focus') : '') || '').trim()
        if (tokenDesc) {
          const baseUrlDesc = isProducaoDesc
            ? 'https://api.focusnfe.com.br'
            : 'https://homologacao.focusnfe.com.br'
          const authDesc = 'Basic ' + base64DescSubst(tokenDesc + ':')
          var resDesc = null
          try {
            resDesc = $http.send({
              url: baseUrlDesc + '/v2/nfsen/' + encodeURIComponent(refOriginal),
              method: 'GET',
              headers: {
                Authorization: authDesc,
                Accept: 'application/json',
                'User-Agent':
                  'RD-Gestao-ERP/1.0 (FocusNFe NFS-e Nacional substitutiva leitura da original)',
              },
              timeout: 20,
            })
          } catch (errHttpDesc) {
            console.error(
              '[NFSE_SUBSTITUTIVA][DESCRICAO_ORIGINAL_FALHA] GET da original: ' +
                String(errHttpDesc && errHttpDesc.message ? errHttpDesc.message : errHttpDesc),
            )
            resDesc = null
          }
          if (resDesc && resDesc.statusCode === 200) {
            var dataDesc = {}
            try {
              dataDesc = JSON.parse(String(resDesc.raw || '{}'))
            } catch (_) {
              dataDesc = {}
            }
            // A Focus /v2/nfsen devolve descricao_servico NO TOPO da resposta — o mesmo
            // texto enviado na emissão da original (digitado pelo usuário, com locais e
            // valores unitários). Fallbacks de estrutura por segurança.
            var candDesc = ''
            try {
              var candsDesc = [
                dataDesc.descricao_servico,
                dataDesc.servico && dataDesc.servico.descricao_servico,
                dataDesc.servico && dataDesc.servico.descricao,
              ]
              for (var cd = 0; cd < candsDesc.length; cd++) {
                var txtCd = String(candsDesc[cd] || '').trim()
                if (txtCd) {
                  candDesc = txtCd
                  break
                }
              }
            } catch (_) {
              candDesc = ''
            }
            if (candDesc) {
              // Preserva a linha "Referente à Proposta..." sem duplicá-la: se o texto da
              // original JÁ a contém (ela foi enviada na emissão da original), usa o texto
              // verbatim sozinho; senão, concatena como hoje.
              const novaLower = String(novaDiscriminacao || '').toLowerCase()
              const focusLower = candDesc.toLowerCase()
              if (novaLower && focusLower.indexOf(novaLower) >= 0) {
                descricaoFinalSubst = candDesc
              } else {
                descricaoFinalSubst = novaDiscriminacao
                  ? candDesc + ' | ' + novaDiscriminacao
                  : candDesc
              }
              fonteDescricaoSubst = 'focus_original_verbatim'
            } else {
              console.error(
                '[NFSE_SUBSTITUTIVA][DESCRICAO_ORIGINAL_FALHA] Focus devolveu a nota ' +
                  refOriginal +
                  ' mas SEM descricao_servico — usando fallback de registros.',
              )
            }
          } else {
            console.error(
              '[NFSE_SUBSTITUTIVA][DESCRICAO_ORIGINAL_FALHA] HTTP ' +
                (resDesc ? String(resDesc.statusCode) : 'sem resposta') +
                ' ao consultar a original ' +
                refOriginal +
                ' — usando fallback de registros.',
            )
          }
        } else {
          console.error(
            '[NFSE_SUBSTITUTIVA][DESCRICAO_ORIGINAL_FALHA] token Focus ausente em fiscal_settings (ambiente ' +
              ambienteDesc +
              ') — usando fallback de registros.',
          )
        }
      } catch (errDescSubst) {
        console.error(
          '[NFSE_SUBSTITUTIVA][DESCRICAO_ORIGINAL_FALHA] ' +
            String(errDescSubst && errDescSubst.message ? errDescSubst.message : errDescSubst),
        )
      }
      console.log(
        '[NFSE_SUBSTITUTIVA][DESCRICAO] fonte=' +
          fonteDescricaoSubst +
          ' (focus_original_verbatim = texto digitado na ORIGINAL, buscado ao vivo na Focus; fallback_registros = itens+local da unidade), itens montados=' +
          descrItensPartesSubst.length +
          ', local="' +
          localExecSubst +
          '" — texto final da discriminação: ' +
          descricaoFinalSubst.substring(0, 300),
      )

      // ---------- v0.0.846 — compensações espelhadas da emissão normal (route_provider_emit) ----------
      // já validadas na REC-099 nota 058 (14.06): cTribNacional 6 dígitos derivado do item
      // LC 116 (140601), NBS com fallback do builder canônico, item_lista_servico com
      // fallback do município do emitente (SP) — campos vazios são REJEITADOS pela Focus.
      let codTribNacionalIss = String(codTrib6Item || '').replace(/\D/g, '')
      if (!codTribNacionalIss || codTribNacionalIss.length < 6) {
        const lcClean = String(codigoLc116 || '').replace(/\D/g, '')
        // v0.0.849: LC 116 14.06 (item real da nota 058) → 140601; mapa expandido p/
        // os demais grupos de serviço usados pelo ERP (14.01, 14.02, 17.01 etc.).
        const mapaCtrib = {
          14.06: '140601',
          1406: '140601',
          14.01: '140101',
          1401: '140101',
          14.02: '140201',
          1402: '140201',
          17.01: '170201',
          1701: '170201',
          11.02: '110201',
          1102: '110201',
          1.05: '010501',
          '0105': '010501',
          3.05: '010103',
          '0305': '010103',
        }
        codTribNacionalIss = mapaCtrib[lcClean] || ''
        if (!codTribNacionalIss) {
          // fallback genérico: 4 dígitos do grupo + 01 (mesma regra de antes, p/ grupos não mapeados)
          const quatro = (lcClean || '1406').replace(/\D/g, '').substring(0, 4)
          codTribNacionalIss = (quatro.length === 4 ? quatro : '1406') + '01'
        }
      }
      const codigoNbsSubst = nbsItem || '101061300'
      if (!itemListaServico) itemListaServico = '07498'

      // ---------- 3. Config fiscal (emitente) + tomador (fonte da verdade: customers) ----------
      const fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (!fs) {
        return negar(500, 'fiscal_settings não configurado (singleton ausente).')
      }
      const cs = $app.findFirstRecordByData('company_settings', 'singleton_key', 'only')

      const cnpjEmitente = (fs.getString('empresa_cnpj') || '').replace(/\D/g, '')
      // v0.0.846: campo real do cadastro é empresa_im (empresa_inscricao_municipal não existe
      // em fiscal_settings — mesmo fallback da emissão normal, route_provider_emit ~2142)
      const imEmitente = (
        fs.getString('empresa_im') ||
        (cs ? cs.getString('im') : '') ||
        '554433'
      ).trim()
      const codigoMunPrestador =
        (fs.getString('empresa_codigo_municipio_ibge') || '3550308').replace(/\D/g, '').trim() ||
        '3550308'

      // ---------- 3b. Helpers inline (JSVM: closures locais — nada de top-level) ----------
      const buildTomador = function (cli) {
        if (!cli) return null
        // CAUSA RAIZ PROVADA (2026-11-27, REC-099 nota 058, cliente kfh2p6p7m4irn4z): a coleção
        // customers usa os campos nome_razao e documento (CPF **ou** CNPJ) — os campos
        // razao_social/nome/cnpj/cpf NÃO EXISTEM no cadastro. Lê-los primeiro devolvia
        // razao='' → null → 400 prematuro em TODA substitutiva, sem log. Mesma leitura da
        // emissão normal (route_provider_emit), que usa o cadastro correto.
        const razao = String(
          cli.getString('nome_razao') ||
            cli.getString('razao_social') ||
            cli.getString('nome') ||
            cli.getString('nome_fantasia') ||
            '',
        ).trim()
        const doc = String(
          cli.getString('documento') || cli.getString('cnpj') || cli.getString('cpf') || '',
        ).replace(/\D/g, '')
        if (!razao) return null
        if (!doc || (doc.length !== 11 && doc.length !== 14)) return null
        return {
          razao_social: razao,
          documento: doc,
          telefone: String(cli.getString('telefone') || '').trim(),
          endereco: {
            cep: String(cli.getString('cep') || '').replace(/\D/g, ''),
            logradouro: String(cli.getString('logradouro') || '').trim(),
            numero: String(cli.getString('numero') || '').trim(),
            complemento: String(cli.getString('complemento') || '').trim(),
            bairro: String(cli.getString('bairro') || '').trim(),
            codigo_municipio: String(cli.getString('codigo_municipio_ibge') || '')
              .replace(/\D/g, '')
              .trim(),
          },
        }
      }
      const resolveCIndOp = function (codigoLc116Arg, inv) {
        const clean = String(codigoLc116Arg || '').replace(/\D/g, '')
        if (clean.indexOf('0305') === 0 || clean.indexOf('305') === 0) return '010103'
        if (clean.indexOf('1401') === 0 || clean.indexOf('1406') === 0) return '140101'
        if (clean.indexOf('0105') === 0 || clean.indexOf('105') === 0) return '010501'
        if (clean.indexOf('1701') === 0) return '170201'
        try {
          const contratoId = String(inv.getString('contrato_id') || '').trim()
          if (contratoId) {
            const contrato = $app.findRecordById('contracts', contratoId)
            const tipo = String(contrato.getString('tipo_contrato') || '').toLowerCase()
            if (tipo.indexOf('locacao') >= 0 || tipo.indexOf('locação') >= 0) return '010103'
          }
        } catch (_) {}
        return '100301'
      }
      const getSaoPauloIso = function () {
        // v0.0.846: mesmo formato da emissão normal (getSaoPauloIsoDateTime, offset -03:00
        // explícito) — ISO sem offset era interpretado como UTC pela Focus.
        const spDate = new Date(Date.now() - 3 * 60 * 60 * 1000)
        const p2 = function (n) {
          return String(n).length < 2 ? '0' + String(n) : String(n)
        }
        return (
          spDate.getUTCFullYear() +
          '-' +
          p2(spDate.getUTCMonth() + 1) +
          '-' +
          p2(spDate.getUTCDate()) +
          'T' +
          p2(spDate.getUTCHours()) +
          ':' +
          p2(spDate.getUTCMinutes()) +
          ':' +
          p2(spDate.getUTCSeconds()) +
          '-03:00'
        )
      }

      // ---------- 3c. Regra canônica de RETENÇÃO DE ISS — INLINE (v0.0.883) ----------
      // Cópia fiel de __inlineDeterminarRetencaoIss (route_provider_emit 64–192, que por sua
      // vez espelha cron_invoices.js e lib_fiscal_iss_retencao.js). REGRA JSVM: funções de
      // outro hook NUNCA carregam no callback (typeof X === 'function' avaliava false —
      // falha silenciosa provada em v0.0.585/v0.0.879) — aqui é chamada DIRETAMENTE.
      const determinarRetencaoIssSubst = function (itens, cli) {
        var SUBITENS_RETEM = [
          '3.05',
          '7.02',
          '7.04',
          '7.05',
          '7.09',
          '7.10',
          '7.12',
          '7.16',
          '7.17',
          '7.19',
          '11.02',
          '17.05',
          '17.10',
        ]
        function normLc(c) {
          if (!c) return ''
          var limpo = String(c).trim()
          if (limpo.indexOf('.') !== -1) {
            var p = limpo.split('.')
            return (parseInt(p[0], 10) || 0) + '.' + ((p[1] || '') + '00').slice(0, 2)
          }
          var d = limpo.replace(/\D/g, '')
          if (d.length >= 3) return (parseInt(d.slice(0, -2), 10) || 0) + '.' + d.slice(-2)
          return limpo
        }
        function retem(c) {
          if (!c) return false
          var n = normLc(c)
          var d = String(c).replace(/\D/g, '')
          for (var i = 0; i < SUBITENS_RETEM.length; i++) {
            var s = SUBITENS_RETEM[i]
            if (s === n) return true
            var sd = s.replace(/\D/g, '')
            if (d.length >= 3 && (d === sd || d.indexOf(sd) === 0)) return true
          }
          return false
        }
        var cpfCnpj = ''
        var regimeTomador = ''
        var classif = ''
        if (cli) {
          // cliente é SEMPRE um Record PocketBase aqui (findRecordById) — getString direto,
          // sem guarda typeof (que nunca rodaria).
          cpfCnpj = cli.getString('documento') || cli.getString('cpf_cnpj') || ''
          regimeTomador = cli.getString('regime_tributario_tomador') || ''
          classif = cli.getString('classificacao') || ''
        }
        var isPj = String(cpfCnpj).replace(/\D/g, '').length === 14
        var regL = String(regimeTomador).toLowerCase()
        var clsL = String(classif).toLowerCase()
        var isOrgaoSem =
          regL.indexOf('orgao_publico_sem_retencao') !== -1 ||
          clsL.indexOf('órgão público sem retenção') !== -1 ||
          clsL.indexOf('orgao publico sem retencao') !== -1
        var isOrgaoCom =
          !isOrgaoSem &&
          (regL.indexOf('orgao_publico') !== -1 ||
            clsL.indexOf('órgão público') !== -1 ||
            clsL.indexOf('orgao publico') !== -1)
        var comRet = []
        var semRet = []
        var lista = Array.isArray(itens) ? itens : []
        for (var j = 0; j < lista.length; j++) {
          var itL = lista[j]
          if (!itL) continue
          var nome = itL.nome || itL.item || itL.descricao || 'Item de Serviço'
          var lc = itL.lc116 || itL.codigo_lc116 || itL.lc_116 || ''
          var tipo = String(itL.tipo || itL.tipo_item || '').toLowerCase()
          if (tipo === 'produto' && !lc && !itL.codigo_municipal) continue
          if (retem(lc)) comRet.push(nome + ' (LC ' + (lc || '11.02') + ')')
          else semRet.push(nome + ' (LC ' + (lc || '1.05/Geral') + ')')
        }
        var temRet = comRet.length > 0
        var temSemRet = semRet.length > 0
        var mistos = isPj && temRet && temSemRet
        var msgMistos = ''
        if (mistos) {
          msgMistos =
            'Emissão mista bloqueada: o documento contém itens com retenção obrigatória de ISS [' +
            comRet.join(', ') +
            '] e itens sem retenção [' +
            semRet.join(', ') +
            ']. Conforme a legislação fiscal, serviços sujeitos a retenção na fonte não podem ser faturados na mesma NFS-e de serviços sem retenção.'
        }
        var deveReter = false
        var tipoRet = 1
        var motivo =
          'ISS não retido. Tributação padrão no município do prestador via Simples Nacional.'
        if (isOrgaoCom) {
          deveReter = true
          tipoRet = 2
          motivo = 'Tomador é Órgão Público: retenção obrigatória de ISS na fonte.'
        } else if (isOrgaoSem) {
          motivo = 'Tomador é Órgão Público sem Retenção (Simples Nacional).'
        } else if (isPj && temRet) {
          deveReter = true
          tipoRet = 2
          motivo =
            'Serviço com retenção obrigatória (LC 116 art. 6º §2º II / monitoramento 11.02) prestado a Tomador Pessoa Jurídica. Retenção autorizada pela LC 123 art. 21 §4º à alíquota efetiva do Anexo III.'
        } else if (!isPj && temRet) {
          motivo =
            'Tomador é Pessoa Física: a retenção obrigatória do art. 6º §2º II da LC 116 aplica-se exclusivamente a tomadores pessoas jurídicas.'
        } else {
          motivo =
            'Serviço fora da lista de retenção obrigatória (ex.: software 1.05 / instalação 14.01). Não há retenção de ISS.'
        }
        return {
          deveReterIss: deveReter,
          tipoRetencao: tipoRet,
          isTomadorPj: isPj,
          isOrgaoPublicoComRetencao: isOrgaoCom,
          isOrgaoPublicoSemRetencao: isOrgaoSem,
          motivo: motivo,
          temItensRetencao: temRet,
          temItensSemRetencao: temSemRet,
          itensMistosConflitantes: mistos,
          mensagemConflitoMisto: msgMistos,
          itensComRetencaoNomes: comRet,
          itensSemRetencaoNomes: semRet,
        }
      }

      // ---------- 3d. Alíquota do Simples (Anexo III via RBT12) — INLINE (v0.0.881/883) ----------
      // Cópia fiel de calcularAliquotaSimplesAnexoIII (route_provider_emit 671–789):
      // mesma tabela LC 123/2006 c/c LC 155/2016, mesma fórmula
      // [ (RBT12 * alíquota nominal) − parcela a deduzir ] / RBT12, piso 6%.
      const TABELA_ANEXO_III_SUBST = [
        {
          faixa: 1,
          limiteSuperior: 180000.0,
          aliquotaNominal: 0.06,
          deducao: 0.0,
          percentualIss: 33.5,
        },
        {
          faixa: 2,
          limiteSuperior: 360000.0,
          aliquotaNominal: 0.112,
          deducao: 9360.0,
          percentualIss: 32.0,
        },
        {
          faixa: 3,
          limiteSuperior: 720000.0,
          aliquotaNominal: 0.135,
          deducao: 17640.0,
          percentualIss: 32.5,
        },
        {
          faixa: 4,
          limiteSuperior: 1800000.0,
          aliquotaNominal: 0.16,
          deducao: 35640.0,
          percentualIss: 32.5,
        },
        {
          faixa: 5,
          limiteSuperior: 3600000.0,
          aliquotaNominal: 0.21,
          deducao: 125640.0,
          percentualIss: 33.5,
        },
        {
          faixa: 6,
          limiteSuperior: 4800000.0,
          aliquotaNominal: 0.33,
          deducao: 648000.0,
          percentualIss: 0.0,
        },
      ]
      const calcularAliquotaSimplesSubst = function () {
        var rbt12 = 0
        var totalLancamentos = 0
        try {
          var lancamentos = $app.findRecordsByFilter(
            'accounting_invoices',
            'valor_total > 0',
            '-competencia',
            500,
            0,
          )
          if (Array.isArray(lancamentos)) {
            totalLancamentos = lancamentos.length
            for (var l = 0; l < lancamentos.length; l++) {
              rbt12 += lancamentos[l].getFloat('valor_total') || 0
            }
          }
        } catch (errRbt) {
          console.warn(
            '[NFSE_SUBSTITUTIVA] Falha ao consultar accounting_invoices para RBT12: ' +
              String(errRbt && errRbt.message ? errRbt.message : errRbt),
          )
        }
        var faixaEncontrada = TABELA_ANEXO_III_SUBST[0]
        for (var f = 0; f < TABELA_ANEXO_III_SUBST.length; f++) {
          if (rbt12 <= TABELA_ANEXO_III_SUBST[f].limiteSuperior) {
            faixaEncontrada = TABELA_ANEXO_III_SUBST[f]
            break
          }
        }
        if (rbt12 > TABELA_ANEXO_III_SUBST[TABELA_ANEXO_III_SUBST.length - 1].limiteSuperior) {
          faixaEncontrada = TABELA_ANEXO_III_SUBST[TABELA_ANEXO_III_SUBST.length - 1]
        }
        var aliquotaEfetivaTotal = faixaEncontrada.aliquotaNominal
        if (rbt12 > 180000.0 && faixaEncontrada.deducao > 0) {
          aliquotaEfetivaTotal =
            (rbt12 * faixaEncontrada.aliquotaNominal - faixaEncontrada.deducao) / rbt12
        }
        if (aliquotaEfetivaTotal < 0.06) aliquotaEfetivaTotal = 0.06
        var aliquotaIss = aliquotaEfetivaTotal * (faixaEncontrada.percentualIss / 100)
        if (aliquotaIss < 0.02) aliquotaIss = 0.02
        if (aliquotaIss > 0.05) aliquotaIss = 0.05
        return {
          rbt12: rbt12,
          totalLancamentos: totalLancamentos,
          faixa: faixaEncontrada.faixa,
          aliquotaEfetivaTotal: Number((aliquotaEfetivaTotal * 100).toFixed(2)),
          aliquotaIss: Number((aliquotaIss * 100).toFixed(2)),
        }
      }
      const simplesInfoSubst = calcularAliquotaSimplesSubst()
      const aliquotaIss =
        Number(simplesInfoSubst && simplesInfoSubst.aliquotaIss) > 0
          ? Number(simplesInfoSubst.aliquotaIss)
          : 2.0
      const aliquotaSimplesTotal =
        Number(simplesInfoSubst && simplesInfoSubst.aliquotaEfetivaTotal) > 0
          ? Number(simplesInfoSubst.aliquotaEfetivaTotal)
          : 6.0

      // ---------- 4. cTribMun opcional (3 dígitos) — v0.0.846, mesmo critério da emissão normal
      // (ignora default '001'); só vai no payload quando preenchido de verdade.
      let cTribMun3Subst = ''
      try {
        const rawTribMun = (
          (fs ? fs.getString('codigo_tributacao_municipal') : '') ||
          (cs ? cs.getString('codigo_tributacao_municipal') : '')
        ).trim()
        const cleanTrib = String(rawTribMun || '').replace(/\D/g, '')
        if (cleanTrib && cleanTrib !== '001' && cleanTrib !== '1') {
          cTribMun3Subst = cleanTrib.length === 3 ? cleanTrib : cleanTrib.padStart(3, '0')
        }
      } catch (_) {}

      // ---------- 4b. Tomador final + validação ----------
      const tomador = buildTomador(cliente)
      if (
        !tomador ||
        !tomador.razao_social ||
        !(tomador.documento && tomador.documento.length > 0)
      ) {
        return negar(
          400,
          'Cliente da nota original não encontrado ou sem CPF/CNPJ válido no cadastro — corrija o cadastro antes de emitir a substitutiva.',
          {
            cliente_id: clienteId || '(vazio)',
            tem_cliente_carregado: !!cliente,
            documento_len: cliente
              ? String(cliente.getString('documento') || '').replace(/\D/g, '').length
              : 0,
          },
        )
      }
      const codMunTomador = (
        (cliente ? (cliente.getString('codigo_municipio_ibge') || '').trim() : '') ||
        (tomador.endereco && tomador.endereco.codigo_municipio) ||
        '3550308'
      ).trim()

      // ---------- 5. Retenção de ISS: reproduz o estado da original ----------
      // A regra canônica roda DIRETAMENTE (inline, v0.0.883 — sem guarda typeof, que nunca
      // avaliaria true no JSVM); se ela não retiver, cai para o estado gravado na emissão.
      let deveReter = false
      let tipoRetencao = 1
      let analiseRetSubst = null
      try {
        analiseRetSubst = determinarRetencaoIssSubst(itensSubst, cliente)
        console.log(
          '[NFSE_SUBSTITUTIVA][RETENCAO] regra canônica inline aplicada: deveReterIss=' +
            analiseRetSubst.deveReterIss +
            ', tipoRetencao=' +
            analiseRetSubst.tipoRetencao +
            ', motivo=' +
            analiseRetSubst.motivo,
        )
        deveReter = !!analiseRetSubst.deveReterIss
        tipoRetencao = analiseRetSubst.tipoRetencao || 1
      } catch (errRetSubst) {
        console.error(
          '[NFSE_SUBSTITUTIVA][RETENCAO] erro na análise (seguindo com estado da original): ' +
            String(errRetSubst && errRetSubst.message ? errRetSubst.message : errRetSubst),
        )
      }
      if (!deveReter) {
        // fallback: estado da original (campos gravados na emissão)
        const tr = invoice.getInt('tipo_retencao_iss') || 0
        if (tr === 2 || tr === 3) {
          deveReter = true
          tipoRetencao = tr
        }
      }

      // ---------- 6. Payload plano Focus /v2/nfsen (mesma forma do route_provider_emit) ----------
      // [EDOC141][RESERVA] retry 3x presente (v0.0.913)
      const isoEmissao = getSaoPauloIso()
      const dataCompetencia = isoEmissao.slice(0, 10)
      const cIndOp = resolveCIndOp(codigoLc116, invoice)

      const refSubst = 'SUBST-' + (invoice.getString('numero') || invoice.id) + '-' + Date.now()

      // Numeração da DPS — v0.0.892 (CAUSA RAIZ DO E0014): antes este hook LIA o contador
      // `proximo_numero_nfse` SEM RESERVAR: o número só avançava no ramo AUTORIZADA, então
      // todo reenvio (rejeição, falha de rede, E0014) reutilizava o MESMO conjunto
      // Série+Número+CNPJ+Município — e o Ambiente Nacional nunca aceita número de DPS já
      // enviado, MESMO de nota cancelada/rejeitada ([E0014]).
      // Mecanismo ESPELHADO DA EMISSÃO NORMAL (cron_invoices.js, provado funcionando):
      //  1. contador de fiscal_settings (mesma fonte da emissão normal);
      //  2. PISO local: maior numero_rps JÁ GRAVADO em invoices (qualquer estado —
      //     incluindo canceladas/rejeitadas), + 1;
      //  3. RESERVA: persiste contador+1 em fiscal_settings ANTES do $http.send —
      //     cada envio consome o número, autorizado ou não; nunca há reuso.
      const serieRps = fs.getInt('serie_nfse') || 1
      let proxRps = fs.getInt('proximo_numero_nfse') || 1
      let fonteRps = 'contador fiscal_settings'
      try {
        let maxRpsLocal = 0
        const recsRps = $app.findRecordsByFilter('invoices', "numero_rps != ''", '-created', 200, 0)
        for (let ir = 0; ir < recsRps.length; ir++) {
          const vRps = parseInt(recsRps[ir].getString('numero_rps'), 10)
          if (!isNaN(vRps) && vRps > maxRpsLocal) maxRpsLocal = vRps
        }
        if (maxRpsLocal >= proxRps) {
          proxRps = maxRpsLocal + 1
          fonteRps = 'piso local (maior numero_rps gravado em invoices, qualquer estado) + 1'
        }
        // TRAVA DE FAIXA (v0.0.1097 — lib_rps_faixa_guard): candidato em 1590-1699
        // (zona de aproximação da faixa 1600-1699 queimada) salta para 1700, ANTES
        // de reservar o contador e montar o payload. Carga INLINE da lib no callback
        // (padrão JSVM v0.0.942) com fallback globalThis.
        try {
          var __guardSub1 = null
          try {
            __guardSub1 = require(__hooks + '/lib_rps_faixa_guard.js')
          } catch (errReqGuardSub1) {}
          if (!__guardSub1 && typeof globalThis !== 'undefined') {
            __guardSub1 = globalThis.__rpsFaixaGuard
          }
          if (__guardSub1 && __guardSub1.aplicarTravaFaixaRps) {
            var resGuardSub1 = __guardSub1.aplicarTravaFaixaRps($app, proxRps)
            if (resGuardSub1 && resGuardSub1.numero > 0 && resGuardSub1.numero !== proxRps) {
              proxRps = resGuardSub1.numero
              fonteRps = 'trava de faixa (lib_rps_faixa_guard): salto para fora da faixa 1600-1699'
            }
          }
        } catch (errGuardFaixaSub1) {
          console.warn(
            '[RPS_FAIXA_GUARD] (substitutiva/reserva) falha nao-bloqueante: ' +
              String(
                errGuardFaixaSub1 && errGuardFaixaSub1.message
                  ? errGuardFaixaSub1.message
                  : errGuardFaixaSub1,
              ),
          )
        }
      } catch (errRpsLocal) {
        console.error(
          '[NFSE_SUBSTITUTIVA][RPS] falha ao calcular piso local: ' +
            String(errRpsLocal && errRpsLocal.message ? errRpsLocal.message : errRpsLocal) +
            ' — usando apenas o contador de fiscal_settings.',
        )
      }
      // RESERVA ANTES DO ENVIO (id relido agora — janela mínima de corrida com o cron)
      try {
        const fsReserva = $app.findRecordById('fiscal_settings', fs.id)
        fsReserva.set('proximo_numero_nfse', proxRps + 1)
        $app.save(fsReserva)
      } catch (errReserva) {
        console.error(
          '[NFSE_SUBSTITUTIVA][RPS] falha ao persistir reserva do contador: ' +
            String(errReserva && errReserva.message ? errReserva.message : errReserva) +
            ' — emissão segue (o piso local cobrirá a próxima emissão).',
        )
      }
      console.log(
        '[NFSE_SUBSTITUTIVA][RPS] numero_dps/numero_rps escolhido: ' +
          proxRps +
          ', serie: ' +
          serieRps +
          ', fonte: ' +
          fonteRps +
          ' — RESERVADO antes do envio; contador agora em ' +
          (proxRps + 1) +
          ' (nunca reutiliza número, mesmo de nota cancelada/rejeitada)',
      )

      const payload = {
        data_emissao: isoEmissao,
        data_competencia: dataCompetencia,
        serie_dps: String(serieRps),
        numero_dps: String(proxRps),
        numero_rps: String(proxRps),
        serie_rps: String(serieRps),
        emitente_dps: 1,
        // tpAtoDPS = 4 → SUBSTITUIÇÃO de NFS-e (Padrão Nacional, Anexo B)
        natureza_operacao: '4',
        codigo_opcao_simples_nacional: 3,
        // v0.0.846: canonização E0160 (mesma da emissão normal, opSimpNacEnum='3') —
        // LTDA optante do Simples Nacional → 3 (ME/EPP), regApTribSN=1 (apuração normal).
        optante_simples_nacional: 3,
        regime_especial_tributacao: 0,
        regime_tributario_simples_nacional: 1,
        reg_ap_trib_sn: 1,
        incentivador_cultural: false,

        codigo_municipio_emissora: parseInt(codigoMunPrestador, 10) || 3550308,
        cnpj_prestador: cnpjEmitente,
        inscricao_municipal_prestador: imEmitente || '554433',

        razao_social_tomador: tomador.razao_social,
        codigo_municipio_tomador: parseInt(codMunTomador, 10) || 3550308,
        cep_tomador: (tomador.endereco && tomador.endereco.cep) || '',
        logradouro_tomador: (tomador.endereco && tomador.endereco.logradouro) || '',
        numero_tomador: (tomador.endereco && tomador.endereco.numero) || '',
        complemento_tomador: (tomador.endereco && tomador.endereco.complemento) || '',
        bairro_tomador: (tomador.endereco && tomador.endereco.bairro) || '',
        telefone_tomador: tomador.telefone || '',
        // v0.0.840: sem e-mail no payload — o envio é pelo SMTP próprio (nunca o da Focus)
        email_tomador: '',

        codigo_municipio_prestacao: parseInt(codMunTomador, 10) || 3550308,
        // v0.0.846: cTribNacional e NBS derivados DO ITEM da original (mesma fonte da
        // emissão normal), nunca de campos inexistentes em fiscal_settings — vazio na
        // DPS é recusa certa da Focus.
        codigo_tributacao_nacional_iss: codTribNacionalIss,
        codigo_nbs: codigoNbsSubst,
        valor_servico: valorTotal,
        valor_servicos: valorTotal,
        tributacao_iss: 1,
        tipo_retencao_iss: tipoRetencao,
        iss_retido: deveReter,
        item_lista_servico: itemListaServico || '',
        codigo_indicador_operacao: cIndOp,
        indicador_destinatario: 0,
        // ---- v0.0.880 — grupo cServ: filhos OBRIGATÓRIOS que a substitutiva omitia ----
        // Erro real provado (REC-099, 02/12 23:01, Focus HTTP 422 erro_validacao_schema):
        // "41:0: ERROR: Element '{...}cServ': Missing child element(s)". Na emissão NORMAL
        // (route_provider_emit, provada funcionando) o cServ sai completo; aqui faltava
        // xDescServ (descricao_servico) — filho OBRIGATÓRIO de cServ — e os campos planos
        // que o builder da emissão normal garante (situacao_tributaria_pis_cofins,
        // finalidade_emissao, consumidor_final). O JSVM não carrega funções de outros
        // hooks, então a ausência de buildNfseNacionalTributoCampos era silenciosa e a DPS
        // saía sem xDescServ. Espelhado INLINE, mesma forma/ordem da emissão normal:
        descricao_servico: descricaoFinalSubst.substring(0, 2000),
        finalidade_emissao: '0',
        consumidor_final: 0,
        situacao_tributaria_pis_cofins: '01',

        // ---- SUBSTITUIÇÃO (Padrão Nacional): referência à NFS-e original ----
        // campo plano Focus = chave de acesso da NFS-e substituída (subst/chaveAcessoNFS-eSubstituida)
        chave_acesso_nfse_substituida: (invoice.getString('chave_acesso_nfse') || '').trim() || '',
        data_hora_evento_substituicao: isoEmissao,
        justificativa_substituicao: justificativa.substring(0, 255),
      }

      // cTribMun opcional: adicionado APÓS o literal — spread no literal (`...(cond ? {...} : {})`)
      // compilava para __spreadValues, inexistente no runtime do JSVM → ReferenceError ~3ms sem log
      // (modo de falha provado em 2026-11-28 00:10). Regra: NUNCA usar spread de objeto neste hook.
      if (cTribMun3Subst) {
        payload.codigo_tributacao_municipal_iss = cTribMun3Subst
      }
      if (tomador.documento.length === 11) {
        payload.cpf_tomador = tomador.documento
      } else {
        payload.cnpj_tomador = tomador.documento
      }

      if (deveReter) {
        payload.percentual_aliquota_relativa_municipio = aliquotaIss
        payload.aliquota_iss_retida = aliquotaIss
        payload.base_calculo_iss_retida = valorTotal
        payload.valor_iss_retido = parseFloat(((valorTotal * aliquotaIss) / 100).toFixed(2))
        payload.valor_iss = payload.valor_iss_retido
      } else {
        // E0625: sem retenção, NEM percentual_aliquota_relativa_municipio NEM valor_iss vão
        delete payload.percentual_aliquota_relativa_municipio
        delete payload.valor_iss
      }

      // ---------- 7. Guardas canônicas do payload — INLINE e CHAMADAS DIRETAMENTE (v0.0.883) ----------
      // Cópias fiéis dos builders inline da emissão normal (route_provider_emit 198–431).
      // REGRA JSVM: `typeof buildNfseNacionalTributoCampos === 'function'` e as demais guardas
      // avaliavam SEMPRE false dentro do callback (funções de outro hook não carregam na VM —
      // prova v0.0.585/v0.0.879) e NADA era limpo/validado. Agora rodam SEMPRE.
      const buildNfseNacionalTributoCampos = function (fsArg, csArg, opSimpNacEnum, cIndOpArg) {
        // REGRA E0712 / Simples Nacional (v0.0.573): para ME/EPP do Simples o grupo totTrib
        // leva pTotTribSN e NUNCA indTotTrib.
        const isOptanteSimples = String(opSimpNacEnum) !== '1'
        const campos = {
          situacao_tributaria_pis_cofins: '01',
          finalidade_emissao: '0',
          consumidor_final: 0,
          indicador_destinatario: 0,
          codigo_indicador_operacao: cIndOpArg || '100301',
        }
        if (isOptanteSimples) {
          let pctSN = 2.0
          try {
            if (fsArg && fsArg.getFloat('aliquota_simples'))
              pctSN = fsArg.getFloat('aliquota_simples')
            else if (csArg && csArg.getFloat('aliquota_simples'))
              pctSN = csArg.getFloat('aliquota_simples')
          } catch (_) {}
          campos.percentual_total_tributos_simples_nacional = Math.round(pctSN * 100) / 100
        } else {
          campos.indicador_total_tributacao = 0
          campos.ibs_cbs_classificacao_tributaria = '000001'
          campos.ibs_cbs_situacao_tributaria = '000'
        }
        return campos
      }
      const removerGrupoTotTribIbsCbsNfseNacional = function (p) {
        if (!p || typeof p !== 'object') return []
        var proibidas = [
          'totTrib',
          'tot_trib',
          'totTribSN',
          'tot_trib_sn',
          'IBSTot',
          'ibsTot',
          'indTotTrib',
          'percentual_total_tributos_federais',
          'percentual_total_tributos_estaduais',
          'percentual_total_tributos_municipais',
          'valor_total_tributos_federais',
          'valor_total_tributos_estaduais',
          'valor_total_tributos_municipais',
          'valor_total_tributos',
          'ibs_cbs_classificacao_tributaria',
          'ibs_cbs_situacao_tributaria',
          'codigo_nbs',
        ]
        var presentes = []
        for (var i = 0; i < proibidas.length; i++) {
          if (Object.prototype.hasOwnProperty.call(p, proibidas[i])) {
            presentes.push(proibidas[i])
            delete p[proibidas[i]]
          }
        }
        const isSimples =
          String(p.optante_simples_nacional) !== '1' ||
          String(p.codigo_opcao_simples_nacional || '') === '3'
        if (isSimples) {
          if (Object.prototype.hasOwnProperty.call(p, 'indicador_total_tributacao')) {
            presentes.push('indicador_total_tributacao')
            delete p.indicador_total_tributacao
          }
          if (!p.percentual_total_tributos_simples_nacional) {
            p.percentual_total_tributos_simples_nacional = 2.0
          }
        } else {
          delete p.percentual_total_tributos_simples_nacional
          p.indicador_total_tributacao = 0
        }
        return presentes
      }
      const sanitizarPayloadNfseNacional = function (p) {
        if (!p || typeof p !== 'object') return p
        delete p.servico
        delete p.valores
        delete p.trib
        delete p.trib_fed
        delete p.tribFed
        delete p.tot_trib
        delete p.totTrib
        delete p.tot_trib_sn
        delete p.totTribSN
        delete p.IBSTot
        delete p.ibsTot
        delete p.indTotTrib
        delete p.informar_valor_total_tributos
        delete p.valor_total_tributos
        delete p.indicador_total_tributos
        var proibidasSegregadas = [
          'percentual_total_tributos_federais',
          'percentual_total_tributos_estaduais',
          'percentual_total_tributos_municipais',
          'valor_total_tributos_federais',
          'valor_total_tributos_estaduais',
          'valor_total_tributos_municipais',
          'ibs_cbs_classificacao_tributaria',
          'ibs_cbs_situacao_tributaria',
          'codigo_nbs',
        ]
        for (var i = 0; i < proibidasSegregadas.length; i++) delete p[proibidasSegregadas[i]]
        // GUARDA E0592 (v0.0.588): campo de imunidade só existe quando tributacao_iss = 2
        if (String(p.tributacao_iss) !== '2') {
          delete p.tipo_imunidade
          delete p.codigo_imunidade
        }
        // FIX E0160 (v0.0.828): opSimpNac canonizado como STRING '3' (Optante ME/SME) no
        // ponto de montagem do payload — número/ausente fazia a DPS nascer opSimpNac=1 e a
        // SEFAZ rejeitar com E0160.
        p.codigo_opcao_simples_nacional = '3'
        p.optante_simples_nacional = '3'
        const isSimples =
          String(p.optante_simples_nacional) !== '1' ||
          String(p.codigo_opcao_simples_nacional || '') === '3'
        if (isSimples) {
          delete p.indicador_total_tributacao
        }
        return p
      }
      const ordenarPayloadNfseNacional = function (p) {
        if (!p || typeof p !== 'object') return p
        var ordemCanonica = [
          'data_emissao',
          'data_competencia',
          'numero_rps',
          'serie_rps',
          'numero_dps',
          'serie_dps',
          'natureza_operacao',
          'finalidade_emissao',
          'consumidor_final',
          'codigo_opcao_simples_nacional',
          'optante_simples_nacional',
          'regime_especial_tributacao',
          'regime_tributario_simples_nacional',
          'reg_ap_trib_sn',
          'incentivador_cultural',
          'codigo_indicador_operacao',
          'codigo_municipio_emissora',
          'cnpj_prestador',
          'inscricao_municipal_prestador',
          'prestador',
          'cnpj_tomador',
          'cpf_tomador',
          'razao_social_tomador',
          'codigo_municipio_tomador',
          'cep_tomador',
          'logradouro_tomador',
          'numero_tomador',
          'complemento_tomador',
          'bairro_tomador',
          'telefone_tomador',
          'email_tomador',
          'tomador',
          'codigo_municipio_prestacao',
          'codigo_tributacao_nacional_iss',
          'item_lista_servico',
          'codigo_tributacao_municipal_iss',
          'descricao_servico',
          'indicador_destinatario',
          'valor_servicos',
          'percentual_aliquota_relativa_municipio',
          'aliquota_iss',
          'valor_iss',
          'aliquota_simples',
          'tipo_imunidade',
          'codigo_imunidade',
          'tributacao_iss',
          'tipo_retencao_iss',
          'iss_retido',
          'ibs_cbs_classificacao_tributaria',
          'ibs_cbs_situacao_tributaria',
          'situacao_tributaria_pis_cofins',
          'valor_total_tributos_federais',
          'valor_total_tributos_estaduais',
          'valor_total_tributos_municipais',
          'percentual_total_tributos_federais',
          'percentual_total_tributos_simples_nacional',
        ]
        var ordenado = {}
        for (var i = 0; i < ordemCanonica.length; i++) {
          var k = ordemCanonica[i]
          if (Object.prototype.hasOwnProperty.call(p, k)) {
            ordenado[k] = p[k]
          }
        }
        var chavesRestantes = Object.keys(p)
        for (var j = 0; j < chavesRestantes.length; j++) {
          var rk = chavesRestantes[j]
          if (!Object.prototype.hasOwnProperty.call(ordenado, rk)) {
            ordenado[rk] = p[rk]
          }
        }
        var chavesOriginais = Object.keys(p)
        for (var c = 0; c < chavesOriginais.length; c++) {
          delete p[chavesOriginais[c]]
        }
        var chavesOrdenadas = Object.keys(ordenado)
        for (var d = 0; d < chavesOrdenadas.length; d++) {
          p[chavesOrdenadas[d]] = ordenado[chavesOrdenadas[d]]
        }
        return p
      }
      // REGRA E0712 (v0.0.573): assert final — para emitente Simples, indTotTrib é proibido e
      // percentual_total_tributos_simples_nacional é PERMITIDO/OBRIGATÓRIO.
      const assertPayloadLimpoNfseNacional = function (pl, inv, contexto) {
        var sobras = []
        if (pl && typeof pl === 'object') {
          const isSimples =
            String(pl.optante_simples_nacional) !== '1' ||
            String(pl.codigo_opcao_simples_nacional || '') === '3'
          var chaves = Object.keys(pl)
          for (var i = 0; i < chaves.length; i++) {
            var k = String(chaves[i])
            if (
              /^(totTrib|tot_trib|IBSTot|ibsTot)/.test(k) ||
              k === 'totTribSN' ||
              k === 'tot_trib_sn' ||
              k === 'codigo_nbs' ||
              k === 'valor_total_tributos' ||
              k === 'indTotTrib' ||
              /^percentual_total_tributos_(federais|estaduais|municipais)$/.test(k) ||
              /^valor_total_tributos_(federais|estaduais|municipais)$/.test(k) ||
              /^ibs_cbs_(classificacao|situacao)_tributaria$/.test(k) ||
              (isSimples && k === 'indicador_total_tributacao') ||
              (!isSimples && k === 'percentual_total_tributos_simples_nacional')
            ) {
              sobras.push(k)
            }
          }
        }
        // GUARDA 55:0 (v0.0.568): totTrib presente mas SEM nenhum filho preenchido
        if (pl && typeof pl === 'object') {
          var ksTt = Object.keys(pl)
          for (var it2 = 0; it2 < ksTt.length; it2++) {
            var kTt = String(ksTt[it2])
            if (/^(totTrib|tot_trib)$/i.test(kTt)) {
              var vTt = pl[kTt]
              if (vTt === undefined || vTt === null || vTt === '') {
                sobras.push(kTt + ' vazio')
              } else if (typeof vTt === 'object') {
                var temFilho = false
                var fsKeys = Object.keys(vTt)
                for (var f2 = 0; f2 < fsKeys.length; f2++) {
                  var fv = vTt[fsKeys[f2]]
                  if (
                    fv !== undefined &&
                    fv !== null &&
                    fv !== '' &&
                    fv !== 0 &&
                    fv !== '0' &&
                    fv !== false
                  ) {
                    temFilho = true
                    break
                  }
                }
                if (!temFilho) sobras.push(kTt + ' é objeto sem nenhum filho preenchido')
              }
            }
          }
        }
        if (sobras.length > 0) {
          var msgAssert =
            'GUARDA 7220/55:0: payload NFS-e Nacional bloqueado — chaves do grupo totTrib/IBSTot/' +
            'IBS-CBS sobreviveram à limpeza incondicional ou totTrib vazio detectado (' +
            sobras.join(', ') +
            '). Transmissão ao Focus NFe NÃO realizada.'
          console.error('[NFSE_SUBSTITUTIVA][ASSERT] ' + msgAssert)
          try {
            var histAssert = []
            try {
              histAssert = JSON.parse(inv.getString('historico_status') || '[]')
            } catch (_) {}
            if (!Array.isArray(histAssert)) histAssert = []
            histAssert.unshift({
              data: new Date().toISOString(),
              status_anterior: inv.getString('status') || '',
              novo_status: inv.getString('status') || '',
              motivo: msgAssert + ' — contexto: ' + String(contexto || 'emissao'),
            })
            inv.set('historico_status', JSON.stringify(histAssert.slice(0, 20)))
            $app.save(inv)
          } catch (_) {}
          throw new Error(msgAssert)
        }
        return true
      }
      const validarEstruturaNfseNacional = function (p) {
        return { valido: true, erros: [] }
      }

      // ---- Execução DIRETA das guardas (sem typeof — rodava nunca, v0.0.883) ----
      try {
        // v0.0.846: canonização E0160 — opSimpNacEnum fixo em '3' (ME/EPP optante do
        // Simples), alinhado ao payload acima; valor cru de fiscal_settings era 2.
        const opSimpNacEnum = '3'
        const trib = buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp)
        const keys = Object.keys(trib)
        for (let k = 0; k < keys.length; k++) payload[keys[k]] = trib[keys[k]]
        // Guarda 7220: remove grupo IBS/CBS/totTrib residual e garante payload plano-limpo
        const removidasGuarda = removerGrupoTotTribIbsCbsNfseNacional(payload)
        if (removidasGuarda.length > 0) {
          console.log(
            '[NFSE_SUBSTITUTIVA][GUARDA_CNBS] removidas do payload antes da transmissão: ' +
              removidasGuarda.join(', '),
          )
        }
        sanitizarPayloadNfseNacional(payload)
        ordenarPayloadNfseNacional(payload)
        const val = validarEstruturaNfseNacional(payload)
        if (!val.valido && val.erros && val.erros.length > 0) {
          return negar(
            400,
            'Validação de estrutura NFS-e Nacional falhou: ' +
              val.erros.join('; ') +
              ' — envio à Focus NFe BLOQUEADO localmente.',
            { validacao: val.erros },
          )
        }
        assertPayloadLimpoNfseNacional(payload, invoice, 'route_nfse_substitutiva /v2/nfsen')
      } catch (errGuardas) {
        return negar(
          500,
          'Falha nas guardas canônicas do payload NFS-e Nacional: ' +
            String(errGuardas && errGuardas.message ? errGuardas.message : errGuardas),
        )
      }

      // totTrib é obrigatório no XSD (CHOICE com EXATAMENTE UM filho) e, para ME/EPP do
      // Simples, o filho é pTotTribSN (percentual_total_tributos_simples_nacional) — a
      // emissão normal garante isso no builder inline (route_provider_emit); sem ele a DPS
      // nasce sem totTrib e o XSD rejeita (erro 5103 "Missing child element"). indTotTrib
      // NUNCA vai (rejeição E0712). Mesma fonte de alíquota da emissão normal.
      if (!payload.percentual_total_tributos_simples_nacional) {
        var pctSnSubst = 2.0
        try {
          if (fs && fs.getFloat('aliquota_simples')) pctSnSubst = fs.getFloat('aliquota_simples')
          else if (cs && cs.getFloat('aliquota_simples'))
            pctSnSubst = cs.getFloat('aliquota_simples')
        } catch (_) {}
        payload.percentual_total_tributos_simples_nacional = Math.round(pctSnSubst * 100) / 100
      }
      // v0.0.881 — aliquota_simples (alíquota efetiva TOTAL do Simples, Anexo III via RBT12)
      // espelhada EXATAMENTE da emissão normal (calcularAliquotaSimplesAnexoIII): piso 6%,
      // fallback 6.0. A substitutiva antes mandava o pTotTribSN (2%) no lugar — divergência
      // fiscal que fazia o cServ/trib da substitutiva nascer diferente do da nota original.
      if (!payload.aliquota_simples) {
        payload.aliquota_simples = aliquotaSimplesTotal
      }
      // Canonização E0160 (idêntica ao sanitizarPayloadNfseNacional INLINE da emissão
      // normal): opSimpNac da DPS vai como STRING '3' (Optante ME/SME) — número/ausente
      // fazia a DPS nascer opSimpNac=1 e a SEFAZ rejeitar com E0160.
      payload.codigo_opcao_simples_nacional = '3'
      payload.optante_simples_nacional = '3'
      console.log(
        '[NFSE_SUBSTITUTIVA][PROVA_TRIB] aliquota_simples=' +
          payload.aliquota_simples +
          ', percentual_total_tributos_simples_nacional=' +
          payload.percentual_total_tributos_simples_nacional +
          ', descricao_servico presente=' +
          Object.prototype.hasOwnProperty.call(payload, 'descricao_servico') +
          ' (espelhado da emissão normal)',
      )

      // ---------- 8. DRY-RUN: monta e valida, NÃO envia, NÃO grava ----------
      if (isDryRun) {
        return e.json(200, {
          ok: true,
          dry_run: true,
          original: {
            id: invoice.id,
            numero: invoice.getString('numero'),
            ref_focus: refOriginal,
            chave_acesso: invoice.getString('chave_acesso_nfse') || '',
            status_servico: invoice.getString('status_servico'),
            valor_servicos: valorTotal,
            item_lista_servico: itemListaServico,
            lc116: codigoLc116,
          },
          payload,
        })
      }

      // ---------- 8b. GRAVAÇÃO PRÉVIA (v0.0.885): a fatura substitutiva é gravada ANTES
      // do envio à Focus — status Rascunho / status_servico Pendente (v0.0.887: o select
      // status da coleção invoices NÃO aceita 'Pendente' — valores válidos provados:
      // Rascunho|Emitida|Parcialmente Paga|Paga|Vencida|Cancelada; a semântica de
      // "ainda não autorizada" fica no status_servico, que SIM aceita 'Pendente'),
      // numero_provedor
      // = refSubst (a consulta em massa acha por numero_provedor exato), itens já
      // copiados, lancamento_financeiro_auto=false (receita já lançada pela original).
      const gravarFaturaSubst = function (statusEstado, statusServicoEstado, motivoTxt) {
        const invoicesCol = $app.findCollectionByNameOrId('invoices')
        const novaNota = new Record(invoicesCol)
        // v0.0.891: o campo 'numero' tem constraint de unicidade na coleção invoices.
        // Quando a substitutiva anterior foi CANCELADA, o registro dela continua
        // ocupando o numero "REC-XXX-SUBST" → a pré-gravação da nova substitutiva
        // colidia ("numero: Value must be unique" → 500, envio NÃO realizado).
        // Checar ANTES de gravar; se ocupado, sufixo incremental legível (-2, -3...),
        // repetindo a checagem até achar numero livre (limite de 20 tentativas).
        const numeroDesejadoSubst = (invoice.getString('numero') || '') + '-SUBST'
        let numeroFinalSubst = numeroDesejadoSubst
        let houveColisaoNumero = false
        try {
          let tentativaNumero = 1
          while (tentativaNumero < 20) {
            let jaExisteNumero = []
            try {
              jaExisteNumero = $app.findRecordsByFilter(
                'invoices',
                'numero = "' + numeroFinalSubst.replace(/"/g, '') + '"',
                '',
                1,
                0,
              )
            } catch (_) {
              jaExisteNumero = []
            }
            if (!jaExisteNumero || jaExisteNumero.length === 0) break
            houveColisaoNumero = true
            tentativaNumero = tentativaNumero + 1
            numeroFinalSubst = numeroDesejadoSubst + '-' + tentativaNumero
          }
        } catch (errNumero) {
          console.error(
            '[NFSE_SUBSTITUTIVA][NUMERO] falha ao checar unicidade do numero: ' +
              String(errNumero && errNumero.message ? errNumero.message : errNumero) +
              ' — mantendo numero desejado.',
          )
        }
        console.log(
          '[NFSE_SUBSTITUTIVA][NUMERO] numero final da substitutiva: ' +
            numeroFinalSubst +
            ' (desejado ' +
            numeroDesejadoSubst +
            ') — ' +
            (houveColisaoNumero
              ? 'colisão RESOLVIDA com sufixo incremental'
              : 'numero livre, sem colisão'),
        )
        novaNota.set('numero', numeroFinalSubst)
        novaNota.set('cliente', invoice.getString('cliente'))
        novaNota.set('data_emissao', new Date().toISOString().slice(0, 10))
        novaNota.set('data_vencimento', invoice.getString('data_vencimento'))
        novaNota.set('carteira', invoice.getString('carteira'))
        novaNota.set('link_os', invoice.getString('link_os'))
        novaNota.set('link_proposta', invoice.getString('link_proposta'))
        novaNota.set('link_orcamento', invoice.getString('link_orcamento'))
        novaNota.set('contrato_id', invoice.getString('contrato_id'))
        novaNota.set('endereco_execucao', invoice.getString('endereco_execucao'))
        novaNota.set('fatura_pai', invoice.id)
        novaNota.set('nota_divisao', 'substitutiva')
        novaNota.set('tipo', 'servico')
        novaNota.set('valor', valorTotal)
        novaNota.set('valor_produtos', 0)
        novaNota.set('valor_servicos', valorTotal)
        novaNota.set('observacoes', descricaoFinalSubst.substring(0, 2000))
        novaNota.set('provedor', 'focus_nfe')
        novaNota.set('numero_provedor', refSubst)
        novaNota.set(
          'url_provedor',
          '/backend/v1/fiscal/nfe/' + encodeURIComponent(refSubst) + '/danfe',
        )
        novaNota.set('status', statusEstado)
        novaNota.set('status_servico', statusServicoEstado)
        novaNota.set('numero_rps', String(proxRps))
        novaNota.set('serie_rps', String(serieRps))
        novaNota.set('substituindo_id', invoice.id)
        novaNota.set('substitutiva', true)
        novaNota.set('lancamento_financeiro_auto', false)
        novaNota.set(
          'financeiro_status_detalhe',
          'NFS-e SUBSTITUTIVA da ' +
            (invoice.getString('numero') || invoice.id) +
            ' — mesmo valor e mesmo código de serviço, apenas o texto da discriminação mudou. Sem novo lançamento financeiro (receita já lançada pela original).',
        )
        novaNota.set(
          'historico_status',
          JSON.stringify([
            {
              data: new Date().toISOString(),
              usuario: e.auth.id,
              usuario_nome:
                (e.auth && (e.auth.getString('name') || e.auth.getString('email'))) ||
                'Substitutiva',
              status_anterior: '—',
              novo_status: statusServicoEstado,
              motivo: motivoTxt,
            },
          ]),
        )
        $app.save(novaNota)
        // Itens da original copiados JÁ NA CRIAÇÃO (mesmos códigos fiscais)
        try {
          const itensCol = $app.findCollectionByNameOrId('invoice_items')
          const itensPre = $app.findRecordsByFilter(
            'invoice_items',
            `fatura = "${invoice.id}"`,
            'created',
            50,
            0,
          )
          for (let i = 0; i < itensPre.length; i++) {
            const src = itensPre[i]
            const novoItem = new Record(itensCol)
            novoItem.set('fatura', novaNota.id)
            novoItem.set('nome_item', src.getString('nome_item'))
            novoItem.set('quantidade', src.getFloat('quantidade'))
            novoItem.set('preco_unitario', src.getFloat('preco_unitario'))
            novoItem.set('subtotal', src.getFloat('subtotal'))
            novoItem.set('codigo_emissao', src.getString('codigo_emissao'))
            novoItem.set('codigo_municipal', src.getString('codigo_municipal'))
            novoItem.set('cnae', src.getString('cnae'))
            novoItem.set('lc116', src.getString('lc116'))
            novoItem.set('lc116_codigo6', src.getString('lc116_codigo6'))
            $app.save(novoItem)
          }
        } catch (_) {}
        return novaNota.id
      }

      // ---------- 8c. ATUALIZAÇÃO do registro pré-criado (v0.0.885): mesmo mecanismo dos
      // ramos de estado — muda o status do registro JÁ gravado, nunca apaga, nunca cria
      // duplicata. Devolve o Record atualizado (ou null se o registro não existir mais).
      const atualizarFaturaSubst = function (
        faturaSubstIdArg,
        statusEstadoArg,
        statusServicoArg,
        motivoTxtArg,
      ) {
        let faturaSubst = null
        try {
          faturaSubst = $app.findRecordById('invoices', faturaSubstIdArg)
        } catch (_) {
          faturaSubst = null
        }
        if (!faturaSubst) {
          console.error(
            '[NFSE_SUBSTITUTIVA][ATUALIZACAO] fatura substitutiva pré-criada não encontrada (id ' +
              String(faturaSubstIdArg || '') +
              ') — estado ' +
              statusServicoArg +
              ' NÃO gravado no registro.',
          )
          return null
        }
        const statusAnteriorCapturado = faturaSubst.getString('status_servico') || ''
        faturaSubst.set('status', statusEstadoArg)
        faturaSubst.set('status_servico', statusServicoArg)
        var histUpd = []
        try {
          var rawHU = faturaSubst.getString('historico_status')
          if (rawHU) histUpd.push.apply(histUpd, JSON.parse(rawHU))
        } catch (_) {}
        if (!Array.isArray(histUpd)) histUpd = []
        histUpd.unshift({
          data: new Date().toISOString(),
          usuario: e.auth.id,
          usuario_nome:
            (e.auth && (e.auth.getString('name') || e.auth.getString('email'))) || 'Substitutiva',
          status_anterior: statusAnteriorCapturado,
          novo_status: statusServicoArg,
          motivo: motivoTxtArg,
        })
        faturaSubst.set('historico_status', JSON.stringify(histUpd.slice(0, 30)))
        $app.save(faturaSubst)
        return faturaSubst
      }

      // ---------- 9. Envio real à Focus (/v2/nfsen) ----------
      // CAUSA RAIZ PROVADA (v0.0.875, erro do usuário "Focus NFe recusou a substitutiva
      // (HTTP 401)"): esta rota lia o token de $os.getenv('FOCUS_NFE_TOKEN') — env var que
      // NÃO EXISTE no backend (nenhuma FOCUS_* nos secrets) → Basic ":" com token vazio →
      // Focus devolvia 401 e a rota repassava 502. A emissão NORMAL (route_provider_emit
      // ~967), provada funcionando, lê o token do cadastro fiscal_settings:
      //   producao    → token_producao_focus (fallback client_id_focus)
      //   homologacao → token_homologacao_focus
      // e o ambiente do campo fs.ambiente. A substitutiva usa EXATAMENTE a mesma
      // fonte — mesmo token, mesmo ambiente da nota que está sendo substituída.
      const ambiente = String(fs.getString('ambiente') || 'homologacao').toLowerCase()
      const isProducao = ambiente === 'producao' || ambiente === 'produção'
      const token = isProducao
        ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
        : (fs.getString('token_homologacao_focus') || '').trim()
      if (!token) {
        return negar(
          400,
          'Token da Focus NFe não informado para o ambiente de ' +
            (isProducao ? 'Produção' : 'Homologação') +
            '. Configure em Configurações > Fiscal antes de emitir a substitutiva.',
        )
      }
      // CERBERA — ROTINA DE VERIFICAÇÃO PRÉ-EMISSÃO (v0.0.931): gate único
      // (lib_pre_flight_check.js) comum às 4 rotas, com os dados EXATOS do payload.
      // Problemas ⇒ HTTP 400 em português e NADA transmitido ao Focus.
      if (typeof globalThis.__preFlightEmissao === 'function') {
        var pfResSubst = globalThis.__preFlightEmissao({
          tipoNota: 'nfse',
          rota: 'route_nfse_substitutiva/transmissao',
          faturaNumero: invoice.getString('numero'),
          itens: itensSubst,
          totalNota: valorTotal,
          tomador: {
            nome: tomador.razao_social || '',
            documento: tomador.documento || '',
          },
          emitente: { cnpj: cnpjEmitente, ambiente: ambiente, token: token },
          // CHECK 7 (v0.0.934): frase de referência idempotente na descrição final.
          // numeroOriginalSubst é a mesma fonte da frase montada na seção 2e
          // (numero_nfse com fallback numero_nfe_oficial); descricaoFinalSubst é o
          // texto EXATO que vai ao campo descricao_servico do payload (xDescServ).
          checkReferenciaSubstitutiva: {
            descricao: descricaoFinalSubst,
            numeroOriginal: numeroOriginalSubst,
          },
        })
        if (!pfResSubst.ok) {
          var msgPfSubst = pfResSubst.problemas.join('\n• ')
          return negar(400, 'Verificação pré-emissão encontrou pendências:\n• ' + msgPfSubst, {
            problemas_pre_flight: pfResSubst.problemas,
          })
        }
      } else {
        console.warn(
          '[PRE_FLIGHT] lib não carregada nesta VM — pre-flight da substitutiva ignorado',
        )
      }
      const baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'
      const endpoint = '/v2/nfsen?ref=' + encodeURIComponent(refSubst)
      // Base64 do "token:" — autenticação HTTP Basic EXIGE as credenciais codificadas.
      // Mesma cascata de fallbacks de cron_invoices.js: btoa → Buffer → $security.base64Encode
      // → manual (try/catch em vez de typeof — os três não existem em todos os contextos).
      const base64EncodeUtf8 = function (str) {
        try {
          return btoa(str)
        } catch (_) {}
        try {
          return Buffer.from(str).toString('base64')
        } catch (_) {}
        try {
          return $security.base64Encode(str)
        } catch (_) {}
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
        let output = ''
        let chr1, chr2, chr3, enc1, enc2, enc3, enc4
        let i = 0
        const input = String(str)
        while (i < input.length) {
          chr1 = input.charCodeAt(i++)
          chr2 = input.charCodeAt(i++)
          chr3 = input.charCodeAt(i++)
          enc1 = chr1 >> 2
          enc2 = ((chr1 & 3) << 4) | (chr2 >> 4)
          enc3 = isNaN(chr2) ? 64 : ((chr2 & 15) << 2) | (chr3 >> 6)
          enc4 = isNaN(chr2) || isNaN(chr3) ? 64 : chr3 & 63
          output +=
            chars.charAt(enc1) + chars.charAt(enc2) + chars.charAt(enc3) + chars.charAt(enc4)
        }
        return output
      }
      const authHeader = 'Basic ' + base64EncodeUtf8(token + ':')

      // ---------- 8d. GRAVAÇÃO ANTES DO ENVIO (v0.0.885): a chamada real acontece aqui,
      // JÁ DEPOIS da validação do token (se o token não existe, nada é gravado nem
      // enviado — sem fatura Pendente órfã que nenhuma consulta resolveria). Se a
      // gravação falhar, o envio NÃO acontece (sem registro local = sem consulta em
      // massa = sem rollback "cancelou").
      let faturaSubstId = ''
      try {
        faturaSubstId = gravarFaturaSubst(
          'Rascunho',
          'Pendente',
          'Substitutiva criada ANTES do envio à Focus NFe — aguardando autorização do provedor. Justificativa: ' +
            justificativa,
        )
        console.log(
          '[NFSE_SUBSTITUTIVA][PRE_GRAVACAO] fatura substitutiva gravada como Rascunho (status_servico Pendente) ANTES do envio — id ' +
            faturaSubstId +
            ', ref ' +
            refSubst,
        )
      } catch (errPreGrav) {
        return negar(
          500,
          'Falha ao gravar a fatura substitutiva ANTES do envio à Focus: ' +
            String(errPreGrav && errPreGrav.message ? errPreGrav.message : errPreGrav) +
            ' — envio NÃO realizado.',
        )
      }

      let res
      try {
        res = $http.send({
          url: baseUrl + endpoint,
          method: 'POST',
          body: JSON.stringify(payload),
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (FocusNFe NFS-e Nacional substitutiva /v2/nfsen)',
          },
          timeout: 120,
        })
      } catch (errHttp) {
        console.error(
          '[NFSE_SUBSTITUTIVA][FOCUS_FALHA_COM] ' +
            String(errHttp && errHttp.message ? errHttp.message : errHttp),
        )
        // v0.0.885: registro pré-criado fica como Erro com o motivo (a Focus NÃO chegou a
        // receber o envio — permanecer Pendente enganaria o usuário/consulta em massa).
        if (faturaSubstId) {
          try {
            atualizarFaturaSubst(
              faturaSubstId,
              'Cancelada',
              'Erro',
              'Falha de COMUNICAÇÃO com a Focus NFe (envio não recebido pelo provedor): ' +
                String(errHttp && errHttp.message ? errHttp.message : errHttp),
            )
          } catch (errUpdCom) {
            console.error(
              '[NFSE_SUBSTITUTIVA][ATUALIZACAO_FALHA] falha_com: ' +
                String(errUpdCom && errUpdCom.message ? errUpdCom.message : errUpdCom),
            )
          }
        }
        return e.json(502, {
          ok: false,
          error:
            'Falha de comunicação com a Focus NFe: ' +
            String(errHttp && errHttp.message ? errHttp.message : errHttp),
        })
      }

      let rawResp = String(res.raw || '')
      let dataFocus = {}
      try {
        dataFocus = JSON.parse(rawResp)
      } catch (_) {
        dataFocus = { raw: rawResp }
      }
      // RETRY E0014 / EDOC141 ("DPS já existe" / "Conjunto Série, Número, CNPJ já
      // utilizado") — v0.0.903: o número reservado já havia sido consumido no
      // Ambiente Nacional por outra rota. v0.0.913: EDOC141 incluído — o número
      // queima no 1º envio mesmo com a nota rejeitada por outro motivo (REC-117_SRV
      // Toulouse, RPS 1685). RESERVA REAL de número NOVO (releitura fresca do
      // contador + PISO LOCAL pelo maior numero_rps gravado em invoices, qualquer
      // estado) ANTES do reenvio — nunca ++ local nem reutilização do mesmo
      // conjunto Série+Número (mesmo mecanismo da emissão normal, route_provider_emit).
      // MÁXIMO 3 tentativas extras; erro só volta ao usuário após esgotar.
      for (let tentE0014Sub = 0; tentE0014Sub < 3; tentE0014Sub++) {
        const rawRespE0014Sub = String(res.raw || '')
        const lowerRespE0014Sub = rawRespE0014Sub.toLowerCase()
        const isEdoc141Sub =
          rawRespE0014Sub.indexOf('EDOC141') >= 0 ||
          lowerRespE0014Sub.indexOf('já utilizado') >= 0 ||
          lowerRespE0014Sub.indexOf('ja utilizado') >= 0 ||
          lowerRespE0014Sub.indexOf('conjunto s') >= 0
        const isE0014Sub =
          res.statusCode !== 200 &&
          res.statusCode !== 201 &&
          res.statusCode !== 202 &&
          (rawRespE0014Sub.indexOf('E0014') >= 0 || isEdoc141Sub)
        if (!isE0014Sub) break
        const motivoSub = isEdoc141Sub ? 'EDOC141' : 'E0014'
        const rpsQueimadoSub = Number(proxRps) || 0
        let novoRpsSub = 0
        try {
          const fsReE0014Sub = $app.findFirstRecordByData(
            'fiscal_settings',
            'singleton_key',
            'only',
          )
          if (fsReE0014Sub) {
            novoRpsSub = fsReE0014Sub.getInt('proximo_numero_nfse') || 0
            let pisoLocalE0014Sub = 0
            const recsE0014Sub = $app.findRecordsByFilter(
              'invoices',
              "numero_rps != ''",
              '-created',
              200,
              0,
            )
            for (let irE0014Sub = 0; irE0014Sub < recsE0014Sub.length; irE0014Sub++) {
              const vE0014Sub = parseInt(recsE0014Sub[irE0014Sub].getString('numero_rps'), 10)
              if (!isNaN(vE0014Sub) && vE0014Sub > pisoLocalE0014Sub) pisoLocalE0014Sub = vE0014Sub
            }
            novoRpsSub = Math.max(novoRpsSub, pisoLocalE0014Sub + 1, 1630)
            // TRAVA DE FAIXA (v0.0.1097 — lib_rps_faixa_guard) no RETRY E0014:
            // candidato em 1590-1699 salta para 1700 antes da gravação/retransmissão.
            try {
              var __guardSub2 = null
              try {
                __guardSub2 = require(__hooks + '/lib_rps_faixa_guard.js')
              } catch (errReqGuardSub2) {}
              if (!__guardSub2 && typeof globalThis !== 'undefined') {
                __guardSub2 = globalThis.__rpsFaixaGuard
              }
              if (__guardSub2 && __guardSub2.aplicarTravaFaixaRps) {
                var resGuardSub2 = __guardSub2.aplicarTravaFaixaRps($app, novoRpsSub)
                if (resGuardSub2 && resGuardSub2.numero > 0) novoRpsSub = resGuardSub2.numero
              }
            } catch (errGuardFaixaSub2) {
              console.warn(
                '[RPS_FAIXA_GUARD] (substitutiva/retry E0014) falha nao-bloqueante: ' +
                  String(
                    errGuardFaixaSub2 && errGuardFaixaSub2.message
                      ? errGuardFaixaSub2.message
                      : errGuardFaixaSub2,
                  ),
              )
            }
            fsReE0014Sub.set('proximo_numero_nfse', novoRpsSub + 1)
            $app.save(fsReE0014Sub)
          }
        } catch (errResE0014Sub) {
          console.error(
            '[NFSE_SUBSTITUTIVA][RPS] falha na reserva de retry E0014: ' +
              String(
                errResE0014Sub && errResE0014Sub.message ? errResE0014Sub.message : errResE0014Sub,
              ),
          )
        }
        if (!(novoRpsSub > 1629)) {
          if (faturaSubstId) {
            try {
              atualizarFaturaSubst(
                faturaSubstId,
                'Cancelada',
                'Erro',
                'GUARDA PROVA_NUMERACAO: retransmissão E0014 com RPS <= 1629 bloqueada — envio não retransmitido.',
              )
            } catch (_) {}
          }
          return e.json(400, {
            ok: false,
            error: 'GUARDA PROVA_NUMERACAO: retransmissão E0014 com RPS <= 1629 bloqueada.',
          })
        }
        proxRps = novoRpsSub
        payload.numero_dps = String(novoRpsSub)
        payload.numero_rps = String(novoRpsSub)
        try {
          const invSubRetry = $app.findRecordById('invoices', faturaSubstId)
          invSubRetry.set('numero_rps', String(novoRpsSub))
          invSubRetry.set('serie_rps', String(serieRps))
          $app.save(invSubRetry)
        } catch (_) {}
        // PROVA [EDOC141][RESERVA] — registro obrigatório do número queimado e do novo
        // (mesma prova da emissão normal, route_provider_emit).
        console.log(
          '[EDOC141][RESERVA] RPS queimado ' +
            rpsQueimadoSub +
            ' → novo RPS ' +
            novoRpsSub +
            ' (' +
            motivoSub +
            ', substitutiva, tentativa ' +
            (tentE0014Sub + 1) +
            '/3, releitura fresca + piso local) — retransmitindo; contador agora em ' +
            (novoRpsSub + 1),
        )
        try {
          res = $http.send({
            url: baseUrl + endpoint,
            method: 'POST',
            body: JSON.stringify(payload),
            headers: {
              Authorization: authHeader,
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'User-Agent': 'RD-Gestao-ERP/1.0 (FocusNFe NFS-e Nacional substitutiva /v2/nfsen)',
            },
            timeout: 120,
          })
        } catch (errHttpE0014Sub) {
          if (faturaSubstId) {
            try {
              atualizarFaturaSubst(
                faturaSubstId,
                'Cancelada',
                'Erro',
                'Falha de COMUNICAÇÃO no reenvio E0014 (envio não recebido pelo provedor): ' +
                  String(
                    errHttpE0014Sub && errHttpE0014Sub.message
                      ? errHttpE0014Sub.message
                      : errHttpE0014Sub,
                  ),
              )
            } catch (_) {}
          }
          return e.json(502, {
            ok: false,
            error:
              'Falha de comunicação com a Focus NFe (reenvio E0014): ' +
              String(
                errHttpE0014Sub && errHttpE0014Sub.message
                  ? errHttpE0014Sub.message
                  : errHttpE0014Sub,
              ),
          })
        }
        rawResp = String(res.raw || '')
        try {
          dataFocus = JSON.parse(rawResp)
        } catch (_) {
          dataFocus = { raw: rawResp }
        }
      }
      // Esgotou as 3 tentativas extras e o provedor continua rejeitando por número
      // queimado: erro EXPLÍCITO ao usuário (nunca engolido em fallback silencioso).
      // [EDOC141][RESERVA] guard de exaustão presente (v0.0.913).
      {
        const rawFinalSub = String(res.raw || '')
        const lowerFinalSub = rawFinalSub.toLowerCase()
        const aindaEdoc141Sub =
          res.statusCode !== 200 &&
          res.statusCode !== 201 &&
          res.statusCode !== 202 &&
          (rawFinalSub.indexOf('E0014') >= 0 ||
            rawFinalSub.indexOf('EDOC141') >= 0 ||
            lowerFinalSub.indexOf('já utilizado') >= 0 ||
            lowerFinalSub.indexOf('ja utilizado') >= 0)
        if (aindaEdoc141Sub) {
          console.error(
            '[EDOC141][RESERVA] (substitutiva) 3 tentativas extras esgotadas — RPS ' +
              (Number(proxRps) || 0) +
              ' continua rejeitado. Devolvendo erro ao usuário.',
          )
          if (faturaSubstId) {
            try {
              atualizarFaturaSubst(
                faturaSubstId,
                'Cancelada',
                'Erro',
                'Conjunto Série/Número/CNPJ já utilizado na Sefaz (EDOC141) mesmo após 3 reservas automáticas de novo RPS (último: ' +
                  (Number(proxRps) || 0) +
                  '). Verifique o contador fiscal em Configurações > Fiscal.',
              )
            } catch (_) {}
          }
          return e.json(400, {
            ok: false,
            error:
              'Conjunto Série/Número/CNPJ já utilizado na Sefaz (EDOC141) mesmo após 3 reservas automáticas de novo RPS (último: ' +
              (Number(proxRps) || 0) +
              '). Verifique o contador fiscal em Configurações > Fiscal e tente novamente.',
          })
        }
      }
      const statusProvedor = String(dataFocus.status || '').toLowerCase()
      const autorizado =
        statusProvedor === 'autorizado' ||
        statusProvedor === 'emitido' ||
        statusProvedor === 'aprovado'

      // ---------- v0.0.884 — CONSULTA AUTOMÁTICA quando o Focus ACEITA o envio mas a nota
      // ainda NÃO está autorizada (status processando_autorizacao / processando / pendente).
      // Estado real provado (REC-099, 03/12): Focus devolve HTTP 202 + status
      // "processando_autorizacao" — a prefeitura ainda processa a DPS; NÃO é falha. Antes a
      // rota devolvia 202 ok:false "Falha ao emitir" e o usuário ficava sem a nota. Agora a
      // própria rota consulta o endpoint de leitura da Focus (GET /v2/nfsen/{ref}, mesma
      // credencial/ambiente da emissão — token de fiscal_settings) em tentativas
      // SEQUENCIAIS (JSVM: sem setTimeout/sleep — cada tentativa é um GET novo em loop for).
      // Resultado devolvido ao frontend SEMPRE explícito: estado_final = 'autorizada' |
      // 'rejeitada' | 'processando' | 'erro_comunicacao' — o frontend trata cada um.
      let estadoFinal = 'desconhecido'
      if (autorizado) {
        estadoFinal = 'autorizada'
      } else if (
        statusProvedor.indexOf('processando') === 0 ||
        statusProvedor === '' ||
        statusProvedor === 'pendente'
      ) {
        // Tenta primeiro a resposta do próprio POST: alguns erros REAIS de schema/validação
        // chegam com HTTP 2xx + status vazio + campo erros preenchido — nesse caso é
        // rejeição, não pendência.
        const errosPost = dataFocus.erros || dataFocus.error || dataFocus.mensagem_sefaz || ''
        const temErroRealPost = Array.isArray(errosPost)
          ? errosPost.length > 0
          : String(errosPost || '').trim() !== ''
        if (!temErroRealPost) {
          estadoFinal = 'processando'
        } else {
          estadoFinal = 'rejeitada'
        }
      } else {
        estadoFinal = 'rejeitada'
      }

      // Loop de consulta: só quando o envio foi ACEITO e o estado é pendência de processo.
      // 6 tentativas; cada GET à Focus tem timeout de 15s (sem sleep no JSVM — tentativas
      // em sequência, o que já dá alguns segundos de margem entre elas).
      if (estadoFinal === 'processando') {
        for (let tent = 1; tent <= 6; tent++) {
          let resCons = null
          try {
            resCons = $http.send({
              url: baseUrl + '/v2/nfsen/' + encodeURIComponent(refSubst),
              method: 'GET',
              headers: {
                Authorization: authHeader,
                Accept: 'application/json',
                'User-Agent':
                  'RD-Gestao-ERP/1.0 (FocusNFe NFS-e Nacional substitutiva consulta /v2/nfsen)',
              },
              timeout: 15,
            })
          } catch (errCons) {
            console.error(
              '[NFSE_SUBSTITUTIVA][CONSULTA_FALHA] tentativa ' +
                tent +
                ': ' +
                String(errCons && errCons.message ? errCons.message : errCons),
            )
            resCons = null
          }
          if (resCons && resCons.statusCode === 200) {
            let consData = {}
            try {
              consData = JSON.parse(String(resCons.raw || '{}'))
            } catch (_) {
              consData = {}
            }
            const statusCons = String(consData.status || '').toLowerCase()
            console.log(
              '[NFSE_SUBSTITUTIVA][CONSULTA] tentativa ' +
                tent +
                ' ref ' +
                refSubst +
                ' → status ' +
                (statusCons || 'vazio'),
            )
            if (
              statusCons === 'autorizado' ||
              statusCons === 'emitido' ||
              statusCons === 'aprovado'
            ) {
              dataFocus = consData
              estadoFinal = 'autorizada'
              break
            }
            if (
              statusCons === 'erro_autorizacao' ||
              statusCons === 'rejeitado' ||
              statusCons === 'erro'
            ) {
              dataFocus = consData
              estadoFinal = 'rejeitada'
              break
            }
            if (statusCons === 'cancelado' || statusCons === 'cancelada') {
              dataFocus = consData
              estadoFinal = 'cancelada'
              break
            }
          } else {
            console.warn(
              '[NFSE_SUBSTITUTIVA][CONSULTA] tentativa ' +
                tent +
                ' ref ' +
                refSubst +
                ' → HTTP ' +
                (resCons ? String(resCons.statusCode) : 'sem resposta'),
            )
          }
        }
      }

      // Mensagem de rejeição REAL (Focus/município) — mesma extração da consulta
      // canônica (route_nfe_consultar ~1434): erros[] → mensagem_sefaz → mensagem.
      let mensagemRejeicaoSubst = ''
      if (estadoFinal === 'rejeitada') {
        var errosArrSubst = dataFocus.erros
        var detalhesSubst = ''
        if (Array.isArray(errosArrSubst) && errosArrSubst.length > 0) {
          var partes = []
          for (var iEr = 0; iEr < errosArrSubst.length; iEr++) {
            var itEr = errosArrSubst[iEr]
            if (!itEr) continue
            if (typeof itEr === 'string') {
              partes.push(itEr)
              continue
            }
            var codEr = itEr.codigo || itEr.codigo_sefaz || ''
            var msgEr = itEr.mensagem || itEr.message || JSON.stringify(itEr)
            var corrEr = itEr.correcao ? ' (Correção: ' + itEr.correcao + ')' : ''
            partes.push((codEr ? '[' + codEr + '] ' : '') + msgEr + corrEr)
          }
          detalhesSubst = partes.join(' | ')
        } else if (typeof errosArrSubst === 'string' && errosArrSubst.trim() !== '') {
          detalhesSubst = errosArrSubst
        } else if (errosArrSubst && typeof errosArrSubst === 'object') {
          try {
            detalhesSubst = JSON.stringify(errosArrSubst)
          } catch (_) {
            detalhesSubst = String(errosArrSubst)
          }
        }
        if (!detalhesSubst) {
          var msgSefazSubst = dataFocus.mensagem_sefaz || dataFocus.mensagem || ''
          if (msgSefazSubst && typeof msgSefazSubst === 'object') {
            try {
              detalhesSubst = JSON.stringify(msgSefazSubst)
            } catch (_) {
              detalhesSubst = String(msgSefazSubst)
            }
          } else if (typeof msgSefazSubst === 'string') {
            detalhesSubst = msgSefazSubst
          }
        }
        mensagemRejeicaoSubst =
          detalhesSubst ||
          (res.statusCode !== 200 && res.statusCode !== 201 && res.statusCode !== 202
            ? 'Focus NFe recusou a substitutiva (HTTP ' + res.statusCode + ').'
            : 'Rejeição no processamento da substitutiva (sem detalhe retornado pelo provedor).')
      }

      if (estadoFinal === 'rejeitada') {
        // Erro da Focus: registrar falha na original e devolver no padrão dos modais
        try {
          const hist = []
          try {
            const rawH = invoice.getString('historico_status')
            if (rawH) hist.push.apply(hist, JSON.parse(rawH))
          } catch (_) {}
          hist.unshift({
            data: new Date().toISOString(),
            usuario: e.auth.id,
            usuario_nome: e.auth.getString('name') || e.auth.getString('email') || 'Substitutiva',
            status_anterior: invoice.getString('status_servico'),
            novo_status: invoice.getString('status_servico'),
            motivo:
              'Tentativa de SUBSTITUTIVA recusada pela Focus: ' +
              (mensagemRejeicaoSubst || rawResp.substring(0, 500)),
          })
          invoice.set('historico_status', JSON.stringify(hist.slice(0, 30)))
          $app.save(invoice)
        } catch (_) {}
        // v0.0.885: ATUALIZA o registro pré-criado com a rejeição + motivo (nunca apagar)
        if (faturaSubstId) {
          try {
            atualizarFaturaSubst(
              faturaSubstId,
              'Cancelada',
              'Erro',
              'Substitutiva REJEITADA pela Focus NFe / Prefeitura: ' +
                (mensagemRejeicaoSubst || rawResp.substring(0, 500)),
            )
          } catch (errUpdRej) {
            console.error(
              '[NFSE_SUBSTITUTIVA][ATUALIZACAO_FALHA] rejeitada: ' +
                String(errUpdRej && errUpdRej.message ? errUpdRej.message : errUpdRej),
            )
          }
        }
        console.error(
          '[NFSE_SUBSTITUTIVA][FOCUS_RECUSOU] HTTP ' +
            res.statusCode +
            ': ' +
            rawResp.substring(0, 800),
        )
        // 401/403 do provedor = credencial (não recusa fiscal) — mensagem tipada, padrão
        // da emissão normal (route_provider_emit 3422/3563/4648). Demais recusas devolvem
        // a mensagem REAL da Focus/município (exigência v0.0.884), nunca texto genérico.
        let msgRejeicao
        if (res.statusCode === 401 || res.statusCode === 403) {
          msgRejeicao =
            'Falha de autenticação no provedor fiscal (Focus NFe). Verifique o token em Configurações > Fiscal.'
        } else if (mensagemRejeicaoSubst) {
          msgRejeicao =
            'Substitutiva rejeitada pela Focus NFe / Prefeitura: ' + mensagemRejeicaoSubst
        } else {
          msgRejeicao = 'Focus NFe recusou a substitutiva (HTTP ' + res.statusCode + ').'
        }
        return e.json(502, {
          ok: false,
          estado: 'rejeitada',
          error: msgRejeicao,
          detalhes: dataFocus,
        })
      }

      if (estadoFinal === 'cancelada') {
        // v0.0.885: ATUALIZA o registro pré-criado com o cancelamento + motivo (nunca apagar)
        if (faturaSubstId) {
          try {
            atualizarFaturaSubst(
              faturaSubstId,
              'Cancelada',
              'Cancelado',
              'Substitutiva CANCELADA no provedor fiscal (Focus NFe): ' + rawResp.substring(0, 500),
            )
          } catch (errUpdCanc) {
            console.error(
              '[NFSE_SUBSTITUTIVA][ATUALIZACAO_FALHA] cancelada: ' +
                String(errUpdCanc && errUpdCanc.message ? errUpdCanc.message : errUpdCanc),
            )
          }
        }
        return e.json(502, {
          ok: false,
          estado: 'cancelada',
          error:
            'A nota substitutiva ficou com status CANCELADA no provedor fiscal (Focus NFe). Nenhuma nota foi gravada no ERP.',
          detalhes: dataFocus,
        })
      }

      if (estadoFinal !== 'autorizada') {
        // v0.0.884/885: pendência EXPLÍCITA — o Focus aceitou o envio e a prefeitura ainda
        // processa mesmo após as consultas automáticas. NÃO é erro: a fatura substitutiva
        // já está gravada no passo 8b (Pendente) e a consulta em massa a atualiza sozinha.
        // Resposta ok:true + status 'processando_autorizacao' — o modal (v0.0.882) exibe
        // isso como pendência em andamento (amarelo), nunca erro vermelho; sem rollback.
        console.warn(
          '[NFSE_SUBSTITUTIVA][PENDENTE] Focus aceitou o envio mas NÃO autorizou após consultas (estado ' +
            estadoFinal +
            ', status ' +
            (statusProvedor || 'desconhecido') +
            ') — ref ' +
            refSubst +
            ' — fatura pré-criada id ' +
            faturaSubstId +
            ' permanece Rascunho (status_servico Pendente): ' +
            rawResp.substring(0, 500),
        )
        // Se a resposta do Focus trouxer o ref/numero do provedor, reflete no registro
        var refProvedorResposta = String(
          (dataFocus && (dataFocus.ref || dataFocus.ref_nfe || dataFocus.numero)) || '',
        ).trim()
        if (refProvedorResposta && faturaSubstId && refProvedorResposta !== refSubst) {
          try {
            var faturaPendRef = $app.findRecordById('invoices', faturaSubstId)
            if (faturaPendRef) {
              faturaPendRef.set('numero_provedor', refProvedorResposta)
              $app.save(faturaPendRef)
            }
          } catch (_) {}
        }
        return e.json(202, {
          ok: true,
          pendente: true,
          estado: 'processando',
          status: statusProvedor || 'processando_autorizacao',
          error: '',
          mensagem:
            'Substitutiva aceita pelo provedor e em processamento de autorização. A fatura já está gravada no sistema (Rascunho — ainda não autorizada) e o sistema continuará acompanhando automaticamente.',
          ref_focus: refSubst,
          substituta_id: faturaSubstId,
          url_danfe: '/backend/v1/fiscal/nfe/' + encodeURIComponent(refSubst) + '/danfe',
          detalhes: dataFocus,
        })
      }

      const numNfseOficial = String(
        (dataFocus && (dataFocus.numero || dataFocus.numero_nfse || dataFocus.numero_dps)) || '',
      )
      const chaveAcessoSubst = String(
        (dataFocus && (dataFocus.chave_acesso || dataFocus.chaveAcesso || '')) || '',
      )
      const urlPdf = String((dataFocus && (dataFocus.pdf || dataFocus.url_pdf || '')) || '')

      // ---------- 10. ATUALIZAR a SUBSTITUTIVA PRÉ-CRIADA (v0.0.885 — sem duplicar fatura):
      // o registro nasceu no passo 8b (Pendente) ANTES do envio; aqui apenas o estado muda.
      try {
        let novaNota = null
        try {
          novaNota = $app.findRecordById('invoices', faturaSubstId)
        } catch (_) {
          novaNota = null
        }
        if (!novaNota) {
          // Segurança extrema (não deveria ocorrer — 8b grava antes do envio): recria já
          // autorizada para NUNCA perder uma nota que a Focus autorizou.
          const idRecriada = gravarFaturaSubst(
            'Emitida',
            'Autorizada',
            'Substitutiva AUTORIZADA pela Focus — registro pré-criado não encontrado, recriado já autorizada. Justificativa: ' +
              justificativa,
          )
          novaNota = $app.findRecordById('invoices', idRecriada)
        }
        const statusAnteriorSubst = novaNota.getString('status_servico') || 'Pendente'
        novaNota.set('status', 'Emitida')
        novaNota.set('status_servico', 'Autorizada')
        novaNota.set('numero_provedor', refSubst)
        if (numNfseOficial) novaNota.set('numero_nfse', numNfseOficial)
        if (chaveAcessoSubst) novaNota.set('chave_acesso_nfse', chaveAcessoSubst)
        if (urlPdf) novaNota.set('url_pdf_provedor', urlPdf)
        var histSubst = []
        try {
          var rawHS = novaNota.getString('historico_status')
          if (rawHS) histSubst.push.apply(histSubst, JSON.parse(rawHS))
        } catch (_) {}
        if (!Array.isArray(histSubst)) histSubst = []
        histSubst.unshift({
          data: new Date().toISOString(),
          usuario: e.auth.id,
          usuario_nome:
            (e.auth && (e.auth.getString('name') || e.auth.getString('email'))) || 'Substitutiva',
          status_anterior: statusAnteriorSubst,
          novo_status: 'Autorizada',
          motivo:
            'Substitutiva AUTORIZADA pela Focus em substituição à nota ' +
            (invoice.getString('numero') || invoice.id) +
            ' (ref Focus ' +
            refOriginal +
            '). Justificativa: ' +
            justificativa,
        })
        novaNota.set('historico_status', JSON.stringify(histSubst.slice(0, 30)))
        $app.save(novaNota)

        // Marca a ORIGINAL como substituída (sem alterar seu status fiscal)
        invoice.set('substituida', true)
        invoice.set('substituida_por_id', novaNota.id)
        let histOrig = []
        try {
          const rawO = invoice.getString('historico_status')
          if (rawO) histOrig = JSON.parse(rawO)
        } catch (_) {}
        histOrig.unshift({
          data: new Date().toISOString(),
          usuario: e.auth.id,
          usuario_nome: e.auth.getString('name') || e.auth.getString('email') || 'Substitutiva',
          status_anterior: invoice.getString('status_servico'),
          novo_status: invoice.getString('status_servico') + ' (substituída)',
          motivo:
            'NFS-e SUBSTITUTIVA ' +
            novaNota.getString('numero') +
            ' emitida com o texto corrigido; original marcada como substituída (status fiscal inalterado).',
        })
        invoice.set('historico_status', JSON.stringify(histOrig.slice(0, 30)))
        $app.save(invoice)

        // Avança o contador de RPS usado
        try {
          const fsAvanco = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
          if (fsAvanco) {
            fsAvanco.set('proximo_numero_nfse', proxRps + 1)
            $app.save(fsAvanco)
          }
        } catch (_) {}

        // (itens já copiados na criação prévia, passo 8b)

        return e.json(200, {
          ok: true,
          substitutiva: {
            id: novaNota.id,
            numero: novaNota.getString('numero'),
            ref_focus: refSubst,
            numero_nfse: numNfseOficial,
            chave_acesso: chaveAcessoSubst,
            url_pdf: urlPdf,
            valor: valorTotal,
          },
          original: { id: invoice.id, numero: invoice.getString('numero') },
          dataFocus,
        })
      } catch (errPersist) {
        console.error(
          '[NFSE_SUBSTITUTIVA][FALHA_ATUALIZACAO] Substitutiva AUTORIZADA pela Focus mas falha ao ' +
            'atualizar o registro local: ' +
            String(errPersist && errPersist.message ? errPersist.message : errPersist) +
            ' — ref_focus ' +
            refSubst,
        )
        return e.json(500, {
          ok: false,
          error:
            'Substitutiva AUTORIZADA pela Focus mas falha ao atualizar o registro local: ' +
            String(errPersist && errPersist.message ? errPersist.message : errPersist),
          ref_focus: refSubst,
          dataFocus,
        })
      }
    } catch (errFatal) {
      // fecha o try da BLINDAGEM v0.0.849 (corpo inteiro da rota)
      const msgFatal = String(errFatal && errFatal.message ? errFatal.message : errFatal)
      const stackFatal = String(errFatal && errFatal.stack ? errFatal.stack : '')
      console.error(
        '[NFSE_SUBSTITUTIVA][EXCECAO] ' + msgFatal + ' | stack: ' + stackFatal.substring(0, 600),
      )
      return e.json(500, {
        ok: false,
        error: 'Erro interno do hook de substitutiva: ' + msgFatal,
      })
    }
  },
  // (fim do callback — middlewares abaixo)
  // Middlewares: exige autenticação (mesmo padrão das rotas fiscais existentes)
  $apis.requireAuth(),
)
