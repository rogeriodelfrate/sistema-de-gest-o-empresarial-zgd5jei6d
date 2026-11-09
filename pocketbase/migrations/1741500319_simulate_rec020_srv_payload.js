migrate((app) => {
  // Carrega lib localmente
  const cleanDigitsNfse = function (str) {
    if (!str) return ''
    return String(str).replace(/\D/g, '')
  }

  const payload = {
    data_emissao: '2026-11-09T01:59:38Z',
    data_competencia: '2026-11-08',
    numero_rps: 17,
    serie_rps: '1',
    numero_dps: 17,
    serie_dps: '1',
    natureza_operacao: '1',
    finalidade_emissao: '0',
    consumidor_final: 0,
    indicador_destinatario: 0,
    codigo_opcao_simples_nacional: 3,
    optante_simples_nacional: true,
    regime_especial_tributacao: 0,
    regime_tributario_simples_nacional: 1,
    codigo_indicador_operacao: '020201',
    codigo_municipio_emissora: 3550308,
    cnpj_prestador: '34324237000140',
    inscricao_municipal_prestador: '126453909116',
    cnpj_tomador: '37803403000140',
    razao_social_tomador: 'MEDCOF EDUCACAO S.A.',
    codigo_municipio_tomador: 3550308,
    cep_tomador: '04538132',
    logradouro_tomador: 'AVENIDA BRIGADEIRO FARIA LIMA',
    numero_tomador: '4055',
    complemento_tomador: 'CONJ 14',
    bairro_tomador: 'ITAIM BIBI',
    telefone_tomador: '1130000000',
    email_tomador: 'financeiro@medcof.com.br',
    codigo_municipio_prestacao: 3550308,
    codigo_tributacao_nacional_iss: '140101',
    codigo_nbs: '101061300',
    item_lista_servico: '14.01',
    codigo_tributacao_municipal_iss: '001',
    descricao_servico: 'INSTALACAO E CONFIGURACAO DE CATRACAS',
    valor_servico: 7220.0,
    valor_servicos: 7220.0,
    aliquota_iss: 2.0,
    valor_iss: 144.4,
    aliquota_simples: 6.0,
    tributacao_iss: 1,
    tipo_retencao_iss: 1,
    iss_retido: false,
    ibs_cbs_classificacao_tributaria: '000001',
    ibs_cbs_situacao_tributaria: '000',
    situacao_tributaria_pis_cofins: '01',
    valor_total_tributos_federais: 0.0,
    valor_total_tributos_estaduais: 0.0,
    valor_total_tributos_municipais: 0.0,
  }

  // Validação da estrutura
  const erros = []
  if (payload.indicador_destinatario === undefined || payload.indicador_destinatario === null) {
    erros.push('indicador_destinatario obrigatório')
  } else if (payload.indicador_destinatario !== 0 && payload.indicador_destinatario !== '0') {
    if (!payload.cnpj_destinatario && !payload.cpf_destinatario) {
      erros.push('indicador_destinatario=1 exige cnpj_destinatario ou cpf_destinatario')
    }
  }

  // cNBS
  if (!payload.codigo_nbs || cleanDigitsNfse(payload.codigo_nbs).length !== 9) {
    erros.push('codigo_nbs obrigatório com 9 dígitos')
  }

  // cClassTrib e CST
  const cClass = cleanDigitsNfse(payload.ibs_cbs_classificacao_tributaria)
  const cst = cleanDigitsNfse(payload.ibs_cbs_situacao_tributaria)
  if (cClass.length !== 6) erros.push('cClassTrib deve ter 6 dígitos')
  if (cClass.substring(0, 3) !== cst) erros.push('cClassTrib deve iniciar com CST')

  let comp = null
  try {
    comp = app.findFirstRecordByFilter('company_settings', "id != ''")
  } catch (_) {}

  if (comp) {
    comp.set(
      'texto_padrao_observacoes',
      JSON.stringify({
        simulacao_rec020_srv: {
          valido: erros.length === 0,
          erros: erros,
          indicador_destinatario: payload.indicador_destinatario,
          codigo_nbs: payload.codigo_nbs,
          cClassTrib: payload.ibs_cbs_classificacao_tributaria,
          cstIbs: payload.ibs_cbs_situacao_tributaria,
        },
      }),
    )
    app.save(comp)
  }
})
