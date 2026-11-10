/**
 * Simulação e prova obrigatória de validação do payload NFS-e Nacional para REC-0034
 * Job executado uma única vez ao carregar ou via cron imediato para auditar nos logs do backend.
 */
cronAdd('test_e0322_validation_rec0034', '* * * * *', () => {
  try {
    const libNfse = (typeof globalThis !== 'undefined' && globalThis.__libNfseNacional) || null
    if (!libNfse) {
      console.error('[PROVA_E0322] __libNfseNacional não encontrado')
      return
    }

    const invoice = $app.findFirstRecordByData('invoices', 'numero', 'REC-0034')
    if (!invoice) {
      console.error('[PROVA_E0322] Fatura REC-0034 não encontrada')
      return
    }

    const fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    const cs = $app.findFirstRecordByData('company_settings', 'singleton_key', 'only')

    const opSimpNacEnum = '3' // Simples Nacional ME/EPP
    const codigoOpcaoSimplesNum = 3
    const regApTribSNNum = 1

    const items = $app.findRecordsByFilter(
      'invoice_items',
      `fatura = "${invoice.id}"`,
      'created',
      10,
      0,
    )
    const item0 = items.length > 0 ? items[0] : null
    const valorServicos = invoice.getFloat('valor') || 331.76

    const discriminacao =
      items
        .map(
          (it) =>
            `${it.getFloat('quantidade') || 1}x ${it.getString('nome_item')} (R$ ${(it.getFloat('subtotal') || 0).toFixed(2)})`,
        )
        .join(' | ') || 'Prestação de serviços ref. fatura REC-0034'

    const tributoCampos = libNfse.buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum)

    const payload = {
      data_emissao: new Date().toISOString().replace(/\.\d{3}Z$/, '-03:00'),
      data_competencia: new Date().toISOString().slice(0, 10),
      serie_dps: '1',
      numero_dps: '1',
      numero_rps: '1',
      serie_rps: '1',
      emitente_dps: 1,
      natureza_operacao: '1',
      codigo_opcao_simples_nacional: codigoOpcaoSimplesNum,
      optante_simples_nacional: opSimpNacEnum,
      regime_especial_tributacao: 0,
      regime_tributario_simples_nacional: regApTribSNNum,
      reg_ap_trib_sn: regApTribSNNum,
      incentivador_cultural: false,

      codigo_municipio_emissora: 3550308,
      cnpj_prestador: '41748281000100',
      inscricao_municipal_prestador: '554433',

      razao_social_tomador: 'MEDCOF GESTAO DE CONTEUDO E CURSOS PREPARATORIOS LTDA',
      cnpj_tomador: '37222166000104',
      codigo_municipio_tomador: 3550308,
      cep_tomador: '01310100',
      logradouro_tomador: 'Avenida Paulista',
      numero_tomador: '1000',
      complemento_tomador: '',
      bairro_tomador: 'Bela Vista',

      codigo_municipio_prestacao: 3550308,
      codigo_tributacao_nacional_iss: '140601',
      codigo_nbs: libNfse.resolverCodigoNbsNfseNacional(item0, discriminacao, '140601'),
      item_lista_servico: '07498',
      descricao_servico: discriminacao,
      valor_servico: valorServicos,
      valor_servicos: valorServicos,
      aliquota_iss: 2.01,
      valor_iss: parseFloat(((valorServicos * 2.01) / 100).toFixed(2)),
      aliquota_simples: 6.0,
      tributacao_iss: 1,
      tipo_retencao_iss: 1,
      iss_retido: false,
      codigo_indicador_operacao: '100301',
      indicador_destinatario: 0,
    }

    const tribKeys = Object.keys(tributoCampos)
    for (let i = 0; i < tribKeys.length; i++) {
      payload[tribKeys[i]] = tributoCampos[tribKeys[i]]
    }

    libNfse.sanitizarPayloadNfseNacional(payload)
    libNfse.ordenarPayloadNfseNacional(payload)

    const resultadoValidacao = libNfse.validarEstruturaNfseNacional(payload)

    console.log(
      '[PROVA_E0322][RESULTADO]',
      JSON.stringify({
        valido: resultadoValidacao.valido,
        erros: resultadoValidacao.erros,
        has_ibs_cbs: Boolean(
          payload.ibs_cbs_classificacao_tributaria || payload.ibs_cbs_situacao_tributaria,
        ),
        codigo_nbs_presente: Boolean(payload.codigo_nbs),
        codigo_nbs: payload.codigo_nbs,
        valor_servico: payload.valor_servico,
        invoice_numero: invoice.getString('numero'),
        payload_keys: Object.keys(payload),
      }),
    )
  } catch (errProva) {
    console.error('[PROVA_E0322][ERRO]', errProva)
  }
})
