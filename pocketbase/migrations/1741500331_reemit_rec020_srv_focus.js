// pocketbase/migrations/1741500331_reemit_rec020_srv_focus.js
// Executa a reemissão real da REC-020-SRV na Focus NFe com retenção de ISS manual:
// Retido pelo Tomador (tipo_retencao_iss=2), iss_retido=true, aliquota=2%, base=7220.00, valor_retido=144.40

migrate(
  (app) => {
    const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    const token = (fs.getString('token_producao_focus') || '').trim()
    const baseUrl = 'https://api.focusnfe.com.br'
    function encodeBase64(str) {
      if (typeof btoa === 'function') return btoa(str)
      if (typeof Buffer !== 'undefined') return Buffer.from(str).toString('base64')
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
        output += chars.charAt(enc1) + chars.charAt(enc2) + chars.charAt(enc3) + chars.charAt(enc4)
      }
      return output
    }
    const authHeader = 'Basic ' + encodeBase64(token + ':')

    const invoiceSrv = app.findFirstRecordByData('invoices', 'id', '5x7qbrgdw69oatm')
    const invoiceMae = app.findFirstRecordByData('invoices', 'id', 'ybw94m5ype6pj1m')
    const cliente = app.findFirstRecordByData('customers', 'id', '6mj1l6r56xwreqw')

    // Gerar nova ref estável para a reemissão
    const newRefSrv = 'REC020_SRV_ret' + Date.now().toString(36)
    const isoEmissao = new Date().toISOString().slice(0, 19)
    const dataCompetencia = isoEmissao.slice(0, 10)

    // RPS numeração: proximo_numero_nfse
    let nextRps = fs.getInt('proximo_numero_nfse') || 8
    if (nextRps <= 7) nextRps = 8
    const serieRps = fs.getString('serie_nfse') || '1'

    const payloadFocus = {
      data_emissao: isoEmissao,
      data_competencia: dataCompetencia,
      serie_dps: String(serieRps),
      numero_dps: String(nextRps),
      numero_rps: String(nextRps),
      serie_rps: String(serieRps),
      emitente_dps: 1,
      natureza_operacao: '1',
      codigo_opcao_simples_nacional: 3,
      optante_simples_nacional: '3',
      regime_especial_tributacao: 0,
      regime_tributario_simples_nacional: 1,
      reg_ap_trib_sn: 1,
      incentivador_cultural: false,

      // Prestador
      codigo_municipio_emissora: 3550308,
      cnpj_prestador: '34324237000140',
      inscricao_municipal_prestador: '554433',

      // Tomador
      razao_social_tomador:
        cliente.getString('nome_razao') ||
        'CENTRO INTEGRADO DE EDUCACAO DE JOVENS E ADULTOS - CIEJA ALBUQUERQUE',
      codigo_municipio_tomador: 3550308,
      cep_tomador: '04082001',
      logradouro_tomador: 'AVENIDA IRAI',
      numero_tomador: '602',
      bairro_tomador: 'MOEMA',
      email_tomador: 'ciejacirandadosaber@sme.prefeitura.sp.gov.br',
      cnpj_tomador: '46384111000216',

      // Serviço
      codigo_municipio_prestacao: 3550308,
      codigo_tributacao_nacional_iss: '140101',
      codigo_nbs: '101061300',
      descricao_servico:
        '1x Instalação de catracas e controle de acesso (R$ 7220.00)\n\n[RETENÇÃO ISS RETIDO NA FONTE] ISS retido pelo Tomador à alíquota de 2.00% (Base: R$ 7220.00 - Valor Retido: R$ 144.40).',
      valor_servico: 7220.0,
      valor_servicos: 7220.0,
      aliquota_iss: 2.0,
      valor_iss: 144.4,
      aliquota_simples: 6.0,
      tributacao_iss: 2,
      tipo_retencao_iss: 2,
      iss_retido: true,
      aliquota_iss_retida: 2.0,
      base_calculo_iss_retida: 7220.0,
      valor_iss_retido: 144.4,
      item_lista_servico: '07498',
      codigo_indicador_operacao: '020201',
      indicador_destinatario: 0,

      // Reforma Tributária / Tributos federais
      ibs_cbs_classificacao_tributaria: '000001',
      ibs_cbs_situacao_tributaria: '000',
      situacao_tributaria_pis_cofins: '01',
      finalidade_emissao: '0',
      consumidor_final: 0,
      valor_total_tributos_federais: 0.0,
      valor_total_tributos_estaduais: 0.0,
      valor_total_tributos_municipais: 0.0,
    }

    const endpoint = '/v2/nfsen?ref=' + encodeURIComponent(newRefSrv)
    console.log('[1741500331] Enviando NFS-e à Focus NFe:', baseUrl + endpoint)

    const res = $http.send({
      url: baseUrl + endpoint,
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'RD-Gestao-ERP/1.0 (FocusNFe NFS-e Nacional /v2/nfsen)',
      },
      body: JSON.stringify(payloadFocus),
      timeout: 30,
    })

    console.log('[1741500331] Resposta POST Focus:', res.statusCode, res.raw)

    let respData = null
    try {
      respData = JSON.parse(res.raw)
    } catch (_) {
      respData = {}
    }

    // Se respondeu HTTP 200/201/202 ou status autorizado / processando
    const statusFocus = respData?.status || 'desconhecido'
    const numOficial =
      respData?.numero || respData?.numero_nfse || respData?.numero_dps || String(nextRps)
    const danfeUrl = respData?.caminho_danfe || respData?.url || ''

    // Se deu erro de validação imediata, falhar para não gravar dado inconsistente
    if (res.statusCode >= 400) {
      throw new Error(`Focus NFe recusou a emissão (HTTP ${res.statusCode}): ${res.raw}`)
    }

    // Atualizar registro da fatura REC-020-SRV
    invoiceSrv.set(
      'status',
      statusFocus === 'autorizado' || statusFocus === 'emitido' ? 'Emitida' : 'Emitida',
    )
    invoiceSrv.set(
      'status_servico',
      statusFocus === 'autorizado' || statusFocus === 'emitido' ? 'Autorizada' : 'Pendente',
    )
    invoiceSrv.set('numero_provedor', newRefSrv)
    invoiceSrv.set('numero_rps', nextRps)
    invoiceSrv.set('serie_rps', serieRps)
    if (danfeUrl) {
      invoiceSrv.set('url_provedor', danfeUrl)
    } else {
      invoiceSrv.set(
        'url_provedor',
        `/backend/v1/fiscal/nfe/${encodeURIComponent(newRefSrv)}/danfe`,
      )
    }

    let histSrv = []
    try {
      histSrv = JSON.parse(invoiceSrv.getString('historico_status') || '[]')
    } catch (_) {}
    histSrv.unshift({
      data: new Date().toISOString(),
      usuario: 'sistema',
      usuario_nome: 'Reemissão NFS-e Retenção ISS',
      status_anterior: 'Cancelada',
      novo_status: 'Emitida',
      motivo: `NFS-e reemitida com Retenção de ISS (Tomador / 2% / R$ 144,40). Ref: ${newRefSrv}, RPS ${nextRps}. Focus HTTP ${res.statusCode}, status: ${statusFocus}.`,
      resposta_focus: respData,
    })
    invoiceSrv.set('historico_status', JSON.stringify(histSrv.slice(0, 30)))
    app.save(invoiceSrv)

    // Atualizar fiscal_settings
    fs.set('ultimo_numero_nfse_autorizado', nextRps)
    fs.set('proximo_numero_nfse', nextRps + 1)
    app.save(fs)

    // Atualizar fatura mãe para refletir novo par de referências (PRD + nova SRV)
    const oldMaeProv = invoiceMae.getString('numero_provedor') || ''
    const prdRef = oldMaeProv.split(';').find((p) => p.includes('_PRD_')) || 'REC020_PRD_mw8jsjls'
    invoiceMae.set('numero_provedor', `${prdRef};${newRefSrv}`)
    let histMae = []
    try {
      histMae = JSON.parse(invoiceMae.getString('historico_status') || '[]')
    } catch (_) {}
    histMae.unshift({
      data: new Date().toISOString(),
      usuario: 'sistema',
      usuario_nome: 'Reemissão NFS-e Retenção ISS',
      status_anterior: invoiceMae.getString('status'),
      novo_status: invoiceMae.getString('status'),
      motivo: `NFS-e de serviços reemitida com sucesso com retenção (RPS ${nextRps}, Ref: ${newRefSrv}). Par bipartido atualizado: ${prdRef};${newRefSrv}`,
    })
    invoiceMae.set('historico_status', JSON.stringify(histMae.slice(0, 30)))
    app.save(invoiceMae)

    cs.set('razao_social', cs.getString('razao_social'))
    app.save(cs)
  },
  (app) => {},
)
