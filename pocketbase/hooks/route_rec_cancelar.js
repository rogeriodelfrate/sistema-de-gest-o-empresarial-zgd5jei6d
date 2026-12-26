// pocketbase/hooks/route_rec_cancelar.js
// POST /backend/v1/faturas/{id}/cancelar-rec — Cancelamento consolidado no nível da REC.
//
// Pedido da usuária (caso REC-161): "criar um botão de cancelamento da REC — assim
// não apaga nada, não duplica nada. Cria-se uma nova e inativa-se a atual."
//
// O que a rota faz, numa transação lógica (all-or-nothing quanto ao PROVEDOR):
// 1. Localiza a REC (invoices) por id;
// 2. Coleta TODAS as notas fiscais vinculadas: os refs da própria REC
//    (numero_provedor, suporta bipartido 'PRD;SRV') + notas-filhas do desdobramento
//    (fatura_pai = REC, tipo_documento_financeiro != 'recebivel');
// 3. Para cada nota AINDA NÃO cancelada: envia o cancelamento ao Focus NFe pelos
//    MESMOS endpoints já usados pela rota existente de cancelamento individual
//    (route_fiscal_operations.js): DELETE /v2/nfe/{ref} (NF-e),
//    DELETE /v2/nfsen/{ref} com fallback /v2/nfse/{ref} (NFS-e). Nenhuma chamada
//    nova ao provedor é inventada;
//    Notas JÁ canceladas (espelho local 'Cancelado'/'Cancelada'): NÃO são rechamadas
//    ao provedor — idempotente, apenas confirmadas;
// 4. Só se TODAS as notas ativas forem aceitas pelo provedor (ou já estivessem
//    canceladas), a REC é marcada status='Cancelada' (valor válido do select);
// 5. Recebíveis/parcelas abertos — da REC-mãe E de todas as filhas do
//    desdobramento bipartido (fatura_pai ∈ {REC, filhas}, tipo_documento_financeiro =
//    'recebivel', status != 'Paga') — são INATIVADOS com status='Cancelada' — nada é
//    deletado, o registro permanece com a marcação e o histórico;
//    (Causa raiz v0.0.1142: a busca antiga só olhava fatura_pai = REC; numa fatura
//    bipartida os recebíveis do lado serviços pendem da FILHA, e ficavam abertos.)
// 6. Histórico preservado: tudo vai por unshift em historico_status
//    (JSON.stringify — campos json recebem string, nunca objeto cru) e a
//    justificativa + autor + data também entram nas observacoes.
//
// Idempotência: REC com status 'Cancelada' responde 200/ok sem alterar nada.

routerAdd(
  'POST',
  '/backend/v1/faturas/{id}/cancelar-rec',
  (e) => {
    try {
      const recId = (e.request.pathValue('id') || '').trim()
      if (!recId) {
        return e.json(400, { ok: false, error: 'Identificador da REC é obrigatório.' })
      }

      let body = {}
      try {
        body = e.requestInfo().body || {}
      } catch (_) {}
      const justificativa = (body.justificativa || body.motivo || '').trim()
      if (!justificativa || justificativa.length < 15) {
        return e.json(400, {
          ok: false,
          error:
            'A justificativa do cancelamento é obrigatória e deve conter no mínimo 15 caracteres (exigência SEFAZ/Prefeitura).',
        })
      }
      if (justificativa.length > 1000) {
        return e.json(400, {
          ok: false,
          error: 'Justificativa não pode ultrapassar 1000 caracteres.',
        })
      }

      let rec = null
      try {
        rec = $app.findRecordById('invoices', recId)
      } catch (_) {}
      if (!rec) {
        return e.json(404, { ok: false, error: 'REC (fatura) não localizada.' })
      }

      const agora = new Date().toISOString()
      const userNome = e.auth
        ? e.auth.getString('name') || e.auth.getString('email') || 'Usuário'
        : 'sistema'

      // IDEMPOTÊNCIA: REC já cancelada — confirmar espelho, sem rechamar provedor.
      if (rec.getString('status') === 'Cancelada') {
        return e.json(200, {
          ok: true,
          idempotente: true,
          message: 'Esta REC já está com status "Cancelada". Nada foi alterado.',
          fatura_id: rec.id,
          numero_fatura: rec.getString('numero'),
        })
      }

      // ---------------- Coleta de notas vinculadas ----------------
      const notas = [] // { ref, isServico, dono (record) }
      const refMae = rec.getString('numero_provedor') || ''
      if (refMae) {
        const partesMae = refMae.split(';')
        for (let i = 0; i < partesMae.length; i++) {
          const p = partesMae[i].trim()
          if (!p) continue
          notas.push({
            ref: p,
            isServico:
              p.indexOf('_SRV_') >= 0 ||
              p.indexOf('NFS') >= 0 ||
              rec.getString('tipo') === 'servico',
            dono: rec,
          })
        }
      }

      let recebiveis = []
      try {
        // Recebíveis diretos da REC-mãe...
        recebiveis = $app.findRecordsByFilter(
          'invoices',
          'fatura_pai = "' + rec.id + '" && tipo_documento_financeiro = "recebivel"',
          '-created',
          100,
          0,
        )
        // ...e os de TODAS as filhas (desdobramento bipartido: lado produtos pendem
        // da mãe, lado serviços pendem da filha — cobrir os DOIS lados, sempre).
        const filhasRecebiveis = $app.findRecordsByFilter(
          'invoices',
          'fatura_pai = "' + rec.id + '" && tipo_documento_financeiro != "recebivel"',
          '-created',
          50,
          0,
        )
        for (let fr = 0; fr < filhasRecebiveis.length; fr++) {
          const idFilha = filhasRecebiveis[fr].id
          let recbsFilha = []
          try {
            recbsFilha = $app.findRecordsByFilter(
              'invoices',
              'fatura_pai = "' + idFilha + '" && tipo_documento_financeiro = "recebivel"',
              '-created',
              100,
              0,
            )
          } catch (_) {
            recbsFilha = []
          }
          for (let rf = 0; rf < recbsFilha.length; rf++) {
            recebiveis.push(recbsFilha[rf])
          }
        }
      } catch (_) {
        recebiveis = []
      }

      let filhasNota = []
      try {
        filhasNota = $app.findRecordsByFilter(
          'invoices',
          'fatura_pai = "' + rec.id + '" && tipo_documento_financeiro != "recebivel"',
          '-created',
          50,
          0,
        )
      } catch (_) {
        filhasNota = []
      }
      for (let f = 0; f < filhasNota.length; f++) {
        const filha = filhasNota[f]
        const refF = filha.getString('numero_provedor') || ''
        if (!refF) continue
        const partes = refF.split(';')
        for (let i = 0; i < partes.length; i++) {
          const p = partes[i].trim()
          if (!p) continue
          notas.push({
            ref: p,
            isServico:
              p.indexOf('_SRV_') >= 0 ||
              p.indexOf('NFS') >= 0 ||
              filha.getString('tipo') === 'servico',
            dono: filha,
          })
        }
      }

      // Espelho local já cancelado? (não rechamar o provedor)
      const isNotaJaCancelada = function (donoRec, isServico) {
        if (donoRec.getString('status') === 'Cancelada') return true
        const st = isServico
          ? donoRec.getString('status_servico')
          : donoRec.getString('status_produto')
        return st === 'Cancelado' || st === 'Cancelada'
      }

      // ---------------- Configuração Focus (mesma da rota de cancelamento individual) ----------------
      let fs = null
      try {
        fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {}
      const ambiente = fs ? fs.getString('ambiente') || 'homologacao' : 'homologacao'
      const isProducao =
        String(ambiente).toLowerCase() === 'producao' ||
        String(ambiente).toLowerCase() === 'produção'
      const token = fs
        ? isProducao
          ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
          : (fs.getString('token_homologacao_focus') || '').trim()
        : ''
      if (!token) {
        return e.json(400, {
          ok: false,
          error: 'Token da Focus NFe não está configurado em Configurações > Fiscal.',
        })
      }
      const baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'
      const authStr = token + ':'
      let basicCredentials = ''
      if (typeof btoa === 'function') {
        basicCredentials = btoa(authStr)
      } else if (typeof Buffer !== 'undefined') {
        basicCredentials = Buffer.from(authStr).toString('base64')
      } else {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
        let i = 0
        while (i < authStr.length) {
          const c1 = authStr.charCodeAt(i++)
          const c2 = authStr.charCodeAt(i++)
          const c3 = authStr.charCodeAt(i++)
          const e1 = c1 >> 2
          const e2 = ((c1 & 3) << 4) | (c2 >> 4)
          const e3 = isNaN(c2) ? 64 : ((c2 & 15) << 2) | (c3 >> 6)
          const e4 = isNaN(c2) || isNaN(c3) ? 64 : c3 & 63
          basicCredentials +=
            chars.charAt(e1) + chars.charAt(e2) + chars.charAt(e3) + chars.charAt(e4)
        }
      }
      const authHeader = 'Basic ' + basicCredentials

      // Resolver CHAVE DE ACESSO (44 dígitos) para ref de emissão — mesma proteção da
      // rota individual (v0.0.1008): a Focus indexa NF-e pela ref, não pela chave.
      let resolver = null
      try {
        // PRIMÁRIO (v0.0.1184): template literal INLINE — ÚNICO formato que o
        // loader do JSVM reconhece (a concatenação retorna GoError Invalid module).
        resolver = require(`${__hooks}/lib_focus_ref_resolver.js`)
        console.log('[LIB_CARREGADA] lib_focus_ref_resolver.js (route_rec_cancelar)')
      } catch (errRefResRc) {
        resolver = typeof globalThis !== 'undefined' ? globalThis.__lib_focus_ref_resolver : null
      }
      const resolverRef = function (ref) {
        if (!/^\d{44}$/.test(ref) || !resolver || !resolver.isChaveAcesso) return ref
        try {
          const rImport = resolver.importarPorChave(ref, {
            baseUrl: baseUrl,
            authHeader: authHeader,
          })
          if (rImport && rImport.ok && rImport.ref) {
            console.log('[REC_CANCELAR][REF_RESOLVER] chave ' + ref + ' → ref ' + rImport.ref)
            return rImport.ref
          }
          console.log(
            '[REC_CANCELAR][REF_RESOLVER] falha ao resolver chave ' +
              ref +
              ': ' +
              (rImport && rImport.mensagem),
          )
        } catch (rErr) {
          console.log('[REC_CANCELAR][REF_RESOLVER] erro: ' + String(rErr))
        }
        return ref
      }

      // ---------------- Cancelamento de cada nota ativa no provedor ----------------
      const resultados = []
      let falhou = false
      for (let n = 0; n < notas.length; n++) {
        const nota = notas[n]
        if (isNotaJaCancelada(nota.dono, nota.isServico)) {
          resultados.push({ ref: nota.ref, acao: 'ja_cancelada', ok: true })
          continue
        }
        const refAlvo = resolverRef(nota.ref)
        const endpointCandidatos = nota.isServico
          ? ['/v2/nfsen/' + encodeURIComponent(refAlvo), '/v2/nfse/' + encodeURIComponent(refAlvo)]
          : ['/v2/nfe/' + encodeURIComponent(refAlvo)]

        let statusCode = 0
        let respData = null
        let ultimoErroRede = null
        for (let c = 0; c < endpointCandidatos.length; c++) {
          try {
            const resFocus = $http.send({
              url: baseUrl + endpointCandidatos[c],
              method: 'DELETE',
              body: JSON.stringify({ justificativa: justificativa }),
              headers: {
                Authorization: authHeader,
                'Content-Type': 'application/json',
                Accept: 'application/json',
                'User-Agent': 'RD-Gestao-ERP/1.0 (Cancel REC NFe/NFSeN)',
              },
              timeout: 30,
            })
            statusCode = resFocus.statusCode
            try {
              respData = JSON.parse(resFocus.raw)
            } catch (_) {
              respData = resFocus.json || {}
            }
          } catch (netErr) {
            ultimoErroRede = netErr
            break
          }
          if (statusCode === 200 || statusCode === 202) break
          const msgBruta = String(
            (respData && (respData.mensagem || respData.error)) || '',
          ).toLowerCase()
          const refDesconhecida =
            statusCode === 404 ||
            msgBruta.indexOf('não encontrad') >= 0 ||
            msgBruta.indexOf('nao encontrad') >= 0 ||
            msgBruta.indexOf('not found') >= 0
          if (refDesconhecida && c < endpointCandidatos.length - 1) continue
          break
        }

        if (ultimoErroRede) {
          falhou = true
          resultados.push({
            ref: nota.ref,
            acao: 'erro_rede',
            ok: false,
            erro: String(ultimoErroRede),
          })
          continue
        }
        const okNota = statusCode === 200 || statusCode === 202
        let erroMsg = ''
        if (!okNota) {
          erroMsg =
            (respData && (respData.mensagem_sefaz || respData.mensagem || respData.error)) ||
            'Erro no cancelamento da nota'
          if (respData && respData.erros && respData.erros.length) {
            erroMsg +=
              ' — ' +
              respData.erros
                .map(function (er) {
                  return typeof er === 'string' ? er : er.mensagem || JSON.stringify(er)
                })
                .join('; ')
          }
          falhou = true
        }
        resultados.push({
          ref: nota.ref,
          ref_usada: refAlvo,
          acao: okNota ? 'cancelada_no_provedor' : 'recusada',
          ok: okNota,
          http: statusCode,
          erro: erroMsg,
        })
      }

      // Espelhos das notas ACEITAS (marca local mesmo se depois abortar —
      // o provedor já autorizou o cancelamento dessas).
      for (let n = 0; n < notas.length; n++) {
        const nota = notas[n]
        const r = resultados[n]
        if (!r.ok) continue
        try {
          let hNota = []
          try {
            const rawHN = nota.dono.getString('historico_status')
            if (rawHN) hNota = JSON.parse(rawHN)
          } catch (_) {}
          if (!Array.isArray(hNota)) hNota = []
          hNota.unshift({
            data: agora,
            usuario: e.auth ? e.auth.id : 'sistema',
            usuario_nome: userNome,
            status_anterior: nota.dono.getString('status') || 'Emitida',
            novo_status: 'Cancelada',
            motivo:
              'Cancelamento consolidado da REC ' +
              (rec.getString('numero') || rec.id) +
              ' via Focus NFe (' +
              ambiente +
              '). Ref ' +
              nota.ref +
              '. Motivo: "' +
              justificativa +
              '"',
          })
          nota.dono.set('status', 'Cancelada')
          if (nota.isServico) nota.dono.set('status_servico', 'Cancelado')
          else nota.dono.set('status_produto', 'Cancelado')
          nota.dono.set('lancamento_financeiro_auto', false)
          nota.dono.set('historico_status', JSON.stringify(hNota.slice(0, 30)))
          $app.save(nota.dono)
        } catch (espErr) {
          console.log(
            '[REC_CANCELAR] falha ao gravar espelho da nota ' + nota.ref + ': ' + String(espErr),
          )
        }
      }

      if (falhou) {
        // Aborta a REC: provedor recusou ou rede falhou em alguma nota ativa.
        let histFalha = []
        try {
          const rawHF = rec.getString('historico_status')
          if (rawHF) histFalha = JSON.parse(rawHF)
        } catch (_) {}
        if (!Array.isArray(histFalha)) histFalha = []
        const falhasTxt = resultados
          .filter(function (r) {
            return !r.ok
          })
          .map(function (r) {
            return r.ref + ': ' + (r.erro || r.acao)
          })
          .join(' | ')
        histFalha.unshift({
          data: agora,
          usuario: e.auth ? e.auth.id : 'sistema',
          usuario_nome: userNome,
          status_anterior: rec.getString('status') || 'Emitida',
          novo_status: rec.getString('status') || 'Emitida',
          motivo: 'Tentativa de CANCELAR REC recusada — notas não canceladas: ' + falhasTxt,
        })
        rec.set('historico_status', JSON.stringify(histFalha.slice(0, 30)))
        try {
          $app.save(rec)
        } catch (_) {}
        return e.json(400, {
          ok: false,
          error:
            'Nem todas as notas puderam ser canceladas — a REC NÃO foi cancelada. Falhas: ' +
            falhasTxt,
          resultados: resultados,
        })
      }

      // ---------------- Finaliza: REC Cancelada + recebíveis inativados ----------------
      let histRec = []
      try {
        const rawHR = rec.getString('historico_status')
        if (rawHR) histRec = JSON.parse(rawHR)
      } catch (_) {}
      if (!Array.isArray(histRec)) histRec = []
      histRec.unshift({
        data: agora,
        usuario: e.auth ? e.auth.id : 'sistema',
        usuario_nome: userNome,
        status_anterior: rec.getString('status') || 'Emitida',
        novo_status: 'Cancelada',
        motivo:
          'REC CANCELADA no nível da fatura via Focus NFe (' +
          ambiente +
          '). Notas: ' +
          resultados
            .map(function (r) {
              return r.ref + ' (' + r.acao + ')'
            })
            .join(', ') +
          '. Recebíveis abertos inativados. Justificativa: "' +
          justificativa +
          '"',
      })
      rec.set('status', 'Cancelada')
      rec.set('status_servico', 'Cancelado')
      rec.set('status_produto', 'Cancelado')
      rec.set('lancamento_financeiro_auto', false)
      rec.set(
        'financeiro_status_detalhe',
        'REC cancelada em ' +
          agora.slice(0, 10) +
          ' — notas canceladas no provedor e recebíveis abertos inativados (sem exclusão de registros).',
      )
      rec.set('historico_status', JSON.stringify(histRec.slice(0, 30)))
      rec.set(
        'observacoes',
        (rec.getString('observacoes') || '') +
          ' | [CANCELAMENTO REC ' +
          (rec.getString('numero') || rec.id) +
          '] em ' +
          agora +
          ' por ' +
          userNome +
          ': ' +
          justificativa,
      )
      $app.save(rec)

      let recebiveisInativados = 0
      for (let rIdx = 0; rIdx < recebiveis.length; rIdx++) {
        const recb = recebiveis[rIdx]
        if (recb.getString('status') === 'Paga') continue // quitação preservada
        if (recb.getString('status') === 'Cancelada') continue // já inativado
        try {
          let hR = []
          try {
            const rawHR2 = recb.getString('historico_status')
            if (rawHR2) hR = JSON.parse(rawHR2)
          } catch (_) {}
          if (!Array.isArray(hR)) hR = []
          hR.unshift({
            data: agora,
            usuario: e.auth ? e.auth.id : 'sistema',
            usuario_nome: userNome,
            status_anterior: recb.getString('status') || 'Aberto',
            novo_status: 'Cancelada',
            motivo:
              'Recebível INATIVADO pelo cancelamento consolidado da REC ' +
              (rec.getString('numero') || rec.id) +
              '. Registro preservado (não deletado). Justificativa: "' +
              justificativa +
              '"',
          })
          recb.set('status', 'Cancelada')
          recb.set(
            'financeiro_status_detalhe',
            'Inativado pelo cancelamento da REC ' +
              (rec.getString('numero') || rec.id) +
              ' em ' +
              agora.slice(0, 10),
          )
          recb.set('historico_status', JSON.stringify(hR.slice(0, 30)))
          $app.save(recb)
          recebiveisInativados++
        } catch (recbErr) {
          console.log(
            '[REC_CANCELAR] falha ao inativar recebível ' + recb.id + ': ' + String(recbErr),
          )
        }
      }

      console.log(
        '[REC_CANCELAR] REC ' +
          (rec.getString('numero') || rec.id) +
          ' cancelada — notas: ' +
          resultados.length +
          ', recebíveis inativados: ' +
          recebiveisInativados +
          ', ambiente: ' +
          ambiente,
      )

      return e.json(200, {
        ok: true,
        message:
          'REC cancelada: ' +
          resultados.length +
          ' nota(s) tratada(s) no provedor e ' +
          recebiveisInativados +
          ' recebível(is) aberto(s) inativado(s). Nada foi apagado — histórico preservado.',
        fatura_id: rec.id,
        numero_fatura: rec.getString('numero'),
        notas: resultados,
        recebiveis_inativados: recebiveisInativados,
      })
    } catch (err) {
      console.log('[REC_CANCELAR] erro interno: ' + String(err))
      return e.json(500, { ok: false, error: 'Erro interno ao cancelar a REC: ' + String(err) })
    }
  },
  $apis.requireAuth(),
)
