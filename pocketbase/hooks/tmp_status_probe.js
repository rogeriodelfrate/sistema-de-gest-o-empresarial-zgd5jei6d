/// <reference path="../pb_data/types.d.ts" />
// ============================================================================
// PROBE TEMPORÁRIO (SOMENTE LEITURA) — nfse_status_probe_rd
// Contexto: investigação das notas Curitiba RD Engenharia (NFS-e 24699, 24696,
// 24694 deveriam estar canceladas; NF-e produto 246701 deveria estar válida).
//
// LIÇÃO v0.0.799: cron NÃO deve se auto-chamar via HTTP (a própria rota com gate
// FISCAL_STATUS_KEY respondeu 403 — JSVM/nginx bloqueia a auto-chamada). Aqui a
// lógica roda INLINE, direto contra a API da Focus NFe via $http.send, usando o
// MESMO mecanismo de credenciais das rotas de emissão (cron_invoices.js /
// route_nfse_status_provedor.js): fiscal_settings singleton_key='only' →
// ambiente + token_producao_focus/client_id_focus (producao) ou
// token_homologacao_focus (homologacao). Nenhuma chamada às nossas rotas.
//
// GARANTIA DE LEITURA: apenas $http.send GET contra api.focusnfe.com.br.
// Não há $app.save(), $app.delete(), POST no provedor nem gravação de registro.
// Sera REMOVIDO em rodada futura (depois que o log for lido) — não remover agora.
// ============================================================================
// v0.0.801: janela curta (*/5) para garantir 2 execuções futuras próximas
// (prova nos logs) — o arquivo é removido do projeto logo após a leitura.
cronAdd('nfse_status_probe_rd', '*/5 * * * *', () => {
  try {
    // ---- Configuração fiscal (leitura, mesmo mecanismo de cron_invoices.js) ----
    let fs = null
    try {
      fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}
    if (!fs) {
      console.error('[NFSE_STATUS_PROBE] ERRO: fiscal_settings ausente (singleton_key=only).')
      return
    }
    const isProducao = String(fs.getString('ambiente') || '').toLowerCase() === 'producao'
    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const token = isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()
    if (!token) {
      console.error(
        '[NFSE_STATUS_PROBE] ERRO: Token Focus NFe ausente para ambiente ' +
          (isProducao ? 'producao' : 'homologacao') +
          ' — confira token_producao_focus/client_id_focus em fiscal_settings.',
      )
      return
    }
    const authStr = token + ':'
    const basic =
      typeof btoa === 'function' ? btoa(authStr) : Buffer.from(authStr).toString('base64')

    // ---- (a) Consulta DIRETA da NF-e de produto 246701 (ref ERP REC020_PRD_mw83jeq5) ----
    // Copiado inline de route_nfse_status_provedor.js (lógica numero→ref→consulta):
    // ref com sufixo _PRD_ ⇒ NF-e de PRODUTO ⇒ GET /v2/nfe/<ref> (e /v2/nfes fallback).
    const refProduto = 'REC020_PRD_mw83jeq5'
    const consultarRef = function (ref) {
      const saida = {
        ref: ref,
        http: 0,
        status: '',
        numero: '',
        numero_nfse: '',
        mensagem_sefaz: '',
        data_emissao: '',
        valor: '',
        erros: [],
      }
      const isPrd = ref.indexOf('_PRD_') >= 0
      const candidatos = isPrd
        ? [
            '/v2/nfe/' + encodeURIComponent(ref) + '?completa=1',
            '/v2/nfes/' + encodeURIComponent(ref) + '?completa=1',
          ]
        : ['/v2/nfsen/' + encodeURIComponent(ref), '/v2/nfse/' + encodeURIComponent(ref)]
      for (let k = 0; k < candidatos.length; k++) {
        try {
          const res = $http.send({
            url: baseUrl + candidatos[k],
            method: 'GET',
            headers: { Authorization: 'Basic ' + basic, Accept: 'application/json' },
            timeout: 20,
          })
          saida.http = res.statusCode
          if (res.statusCode !== 200) continue
          let data = null
          try {
            data = JSON.parse(res.raw)
          } catch (_) {
            data = res.json || null
          }
          if (!data) continue
          saida.status = String(data.status || '')
          saida.numero = String(data.numero || '')
          saida.numero_nfse = String(data.numero_nfse || '')
          saida.mensagem_sefaz = String(data.mensagem_sefaz || data.mensagem || '')
          saida.data_emissao = String(data.data_emissao || '')
          saida.valor = String(
            data.valor_produtos ||
              data.valor_liquido ||
              data.valor_total ||
              data.valor_servicos ||
              '',
          )
          if (Array.isArray(data.erros)) {
            saida.erros = data.erros.map(function (er) {
              return er && er.codigo ? String(er.codigo) : JSON.stringify(er)
            })
          }
          if (saida.status) break
        } catch (errC) {
          saida.mensagem_sefaz = 'excecao: ' + String(errC)
        }
      }
      return saida
    }
    const cPrd = consultarRef(refProduto)
    console.log(
      '[NFSE_STATUS_PROBE] NF-e PRODUTO 246701 ref=' +
        refProduto +
        ' http=' +
        cPrd.http +
        ' status_provedor=' +
        (cPrd.status || '(sem status)') +
        ' numero=' +
        cPrd.numero +
        ' data_emissao=' +
        cPrd.data_emissao +
        ' valor=' +
        cPrd.valor +
        ' mensagem_sefaz=' +
        cPrd.mensagem_sefaz +
        (cPrd.erros.length ? ' erros=' + JSON.stringify(cPrd.erros) : ''),
    )

    // ---- (b) NFS-e Nacional (Curitiba) — tentar LISTAGEM emitidas (GET /v2/nfsen) ----
    // Período: últimos ~40 dias (cobre 24699/24696/24694). Somente GET, lote de 100.
    const cnpjEmit = (fs.getString('empresa_cnpj') || '34324237000140').replace(/\D+/g, '')
    const agora = new Date()
    const dIni = new Date(agora.getTime() - 40 * 24 * 60 * 60 * 1000)
    const iso = function (d) {
      return d.toISOString().substring(0, 10)
    }
    const listarEmitidas = function () {
      try {
        const res = $http.send({
          url:
            baseUrl +
            '/v2/nfsen?cnpj_emitente=' +
            encodeURIComponent(cnpjEmit) +
            '&data_inicial=' +
            iso(dIni) +
            '&data_final=' +
            iso(agora) +
            '&limite=100',
          method: 'GET',
          headers: { Authorization: 'Basic ' + basic, Accept: 'application/json' },
          timeout: 20,
        })
        let data = null
        try {
          data = JSON.parse(res.raw)
        } catch (_) {
          data = res.json || null
        }
        return { http: res.statusCode, data: data }
      } catch (errL) {
        return { http: 0, data: null, erro: String(errL) }
      }
    }
    const lst = listarEmitidas()
    const arrNfsen =
      lst.data && Array.isArray(lst.data.nfsen)
        ? lst.data.nfsen
        : lst.data && Array.isArray(lst.data)
          ? lst.data
          : []
    if (lst.http === 200 && arrNfsen.length > 0) {
      console.log(
        '[NFSE_STATUS_PROBE] LISTAGEM emitidas /v2/nfsen http=200 total=' +
          arrNfsen.length +
          ' periodo=' +
          iso(dIni) +
          '..' +
          iso(agora),
      )
      for (let n = 0; n < arrNfsen.length; n++) {
        const it = arrNfsen[n]
        const canceladaPorStatus =
          String(it.status || '') === 'cancelado' ||
          String(it.status || '').toLowerCase() === 'cancelada'
        const temCancXml =
          !!it.caminho_xml_cancelamento ||
          !!it.data_cancelamento ||
          Object.prototype.hasOwnProperty.call(it, 'cancelamento')
        console.log(
          '[NFSE_STATUS_PROBE] NFSEN numero=' +
            (it.numero || it.numero_nfse || '') +
            ' ref=' +
            (it.ref || '') +
            ' status=' +
            (it.status || '') +
            ' cancelada=' +
            (canceladaPorStatus || temCancXml ? 'sim' : 'nao') +
            ' valor=' +
            (it.valor_liquido || it.valor_servicos || it.valor_total || '') +
            ' data_emissao=' +
            (it.data_emissao || '') +
            ' tomador=' +
            ((it.tomador && (it.tomador.razao_social || it.tomador.cnpj)) ||
              it.cnpj_tomador ||
              it.cpf_tomador ||
              '') +
            ' chave=' +
            (it.chave_acesso || it.chave || ''),
        )
      }
    } else {
      // Sem listagem de emitidas no padrão Nacional (documentação Focus: lote só
      // para nfsens_recebidas). Fallback: consultar as 3 refs NFS-e de Curitiba
      // conhecidas (24699/24696/24694 deveriam estar canceladas) + log claro.
      console.log(
        '[NFSE_STATUS_PROBE] LISTAGEM emitidas /v2/nfsen http=' +
          lst.http +
          ' total=0' +
          (lst.erro ? ' erro=' + lst.erro : '') +
          ' — fallback: consulta individual das NFS-e de Curitiba',
      )
      const refsCuritiba = [
        { ref: 'REC020_SRV_retmw9xaww8', esperado: 'cancelado (NFSe 24699)' },
        { ref: 'REC020_SRV_mw8jsjls', esperado: 'cancelado (NFSe 24696)' },
        { ref: 'REC020_SRV_mwhk3jqk', esperado: 'cancelado (NFSe 24694)' },
      ]
      for (let c = 0; c < refsCuritiba.length; c++) {
        const r2 = consultarRef(refsCuritiba[c].ref)
        console.log(
          '[NFSE_STATUS_PROBE] NFSE ' +
            refsCuritiba[c].esperado +
            ' ref=' +
            refsCuritiba[c].ref +
            ' http=' +
            r2.http +
            ' status_provedor=' +
            (r2.status || '(sem status)') +
            ' numero=' +
            r2.numero +
            ' numero_nfse=' +
            r2.numero_nfse +
            ' data_emissao=' +
            r2.data_emissao +
            ' valor=' +
            r2.valor +
            ' mensagem_sefaz=' +
            r2.mensagem_sefaz +
            (r2.erros.length ? ' erros=' + JSON.stringify(r2.erros) : ''),
        )
      }
    }

    // ---- (b2) Fallback de listagem para o padrão municipal (/v2/nfse) ----
    // NFS-e de Curitiba pode ter sido emitida no caminho municipal. Log do HTTP
    // real — 200 com conteúdo prova a listagem; 404/400 prova que não existe
    // listagem municipal e mantém o fallback individual como fonte da verdade.
    try {
      const resM = $http.send({
        url:
          baseUrl +
          '/v2/nfse?cnpj_emitente=' +
          encodeURIComponent(cnpjEmit) +
          '&data_inicial=' +
          iso(dIni) +
          '&data_final=' +
          iso(agora) +
          '&limite=100',
        method: 'GET',
        headers: { Authorization: 'Basic ' + basic, Accept: 'application/json' },
        timeout: 20,
      })
      let dataM = null
      try {
        dataM = JSON.parse(resM.raw)
      } catch (_) {
        dataM = resM.json || null
      }
      const arrM =
        dataM && Array.isArray(dataM.nfse) ? dataM.nfse : dataM && Array.isArray(dataM) ? dataM : []
      console.log(
        '[NFSE_STATUS_PROBE] LISTAGEM municipal /v2/nfse http=' +
          resM.statusCode +
          ' total=' +
          arrM.length +
          (resM.statusCode !== 200 ? ' body=' + String(resM.raw).substring(0, 300) : ''),
      )
      if (resM.statusCode === 200 && arrM.length > 0) {
        for (let n = 0; n < arrM.length; n++) {
          const it = arrM[n]
          const canceladaPorStatus =
            String(it.status || '') === 'c' || String(it.status || '') === 'cancelado'
          console.log(
            '[NFSE_STATUS_PROBE] NFSE-MUN numero=' +
              (it.numero || it.numero_nfse || '') +
              ' ref=' +
              (it.ref || '') +
              ' status=' +
              (it.status || '') +
              ' cancelada=' +
              (canceladaPorStatus || it.data_recebimento_cancelamento ? 'sim' : 'nao') +
              ' valor=' +
              (it.valor_liquido || it.valor_servicos || it.valor_total || '') +
              ' data_emissao=' +
              (it.data_emissao || '') +
              ' tomador=' +
              ((it.tomador && (it.tomador.razao_social || it.tomador.cnpj)) ||
                it.cnpj_tomador ||
                it.cpf_tomador ||
                '') +
              ' chave=' +
              (it.chave_acesso || it.chave || ''),
          )
        }
      }
    } catch (errM) {
      console.error('[NFSE_STATUS_PROBE] LISTAGEM municipal excecao: ' + String(errM))
    }
  } catch (errG) {
    console.error('[NFSE_STATUS_PROBE] ERRO: ' + String(errG))
  }
})
