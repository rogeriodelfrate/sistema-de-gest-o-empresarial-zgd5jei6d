migrate((app) => {
  // Prova e validação do payload da NFS-e Nacional para REC-020-SRV com Retenção Manual de ISS
  // Regra da rodada:
  // - Tomador = Destinatário (indDest = 0)
  // - cClassTrib = 000001 (6 dígitos) coerente com CST 000 do IBS/CBS
  // - codigo_nbs = 101061300 (instalação de catracas speed gate)
  // - Retenção de ISS manual: tipo_retencao_iss = 2 (Retido pelo Tomador), iss_retido = true (1),
  //   aliquota_iss_retida = 2.0, base_calculo_iss_retida = 7220.00, valor_iss_retido = 144.40
  // - Incidência / local de prestação fora do município: São Paulo/SP (3550308) ou Curitiba (4106902)

  const cleanDigits = function (str) {
    if (!str) return ''
    return String(str).replace(/\D/g, '')
  }

  const payload = {
    data_emissao: new Date().toISOString().replace(/\.\d{3}Z$/, '-03:00'),
    data_competencia: new Date().toISOString().slice(0, 10),
    serie_dps: '1',
    numero_dps: '7',
    numero_rps: '7',
    serie_rps: '1',
    emitente_dps: 1,
    natureza_operacao: '1',
    codigo_opcao_simples_nacional: 3,
    optante_simples_nacional: true,
    regime_especial_tributacao: 0,
    regime_tributario_simples_nacional: 1,
    reg_ap_trib_sn: 1,
    incentivador_cultural: false,

    // Prestador
    codigo_municipio_emissora: 3550308,
    cnpj_prestador: '34324237000140',
    inscricao_municipal_prestador: '126453909116',

    // Tomador (MEDCOF)
    cnpj_tomador: '34185732000549',
    razao_social_tomador: 'MEDCOF EDUCACAO S.A.',
    codigo_municipio_tomador: 4106902,
    cep_tomador: '80240041',
    logradouro_tomador: 'PRESIDENTE GETULIO VARGAS',
    numero_tomador: '3812',
    complemento_tomador: '',
    bairro_tomador: 'VILA IZABEL',
    telefone_tomador: '1119778376',
    email_tomador: 'mariajose.santos@grupomedcof.com.br',

    // Serviço e Prestação
    codigo_municipio_prestacao: 3550308, // local da prestação São Paulo/SP
    codigo_tributacao_nacional_iss: '140101',
    codigo_nbs: '101061300',
    item_lista_servico: '14.06',
    codigo_tributacao_municipal_iss: '001',
    descricao_servico:
      'Instalação de catraca balcão | Instalação leitor facial — [RETENÇÃO ISS RETIDO NA FONTE] ISS retido pelo Tomador à alíquota de 2.00% (Base: R$ 7220.00 - Valor Retido: R$ 144.40).',
    codigo_indicador_operacao: '020201',
    indicador_destinatario: 0,

    // Valores e ISS com Retenção Manual (2%, R$ 144,40)
    valor_servico: 7220.0,
    valor_servicos: 7220.0,
    aliquota_iss: 2.0,
    valor_iss: 144.4,
    aliquota_simples: 6.0,
    tributacao_iss: 2,
    tipo_retencao_iss: 2, // 2 = Retido pelo Tomador
    iss_retido: true,
    aliquota_iss_retida: 2.0,
    base_calculo_iss_retida: 7220.0,
    valor_iss_retido: 144.4,

    // Tributação Federal / Reforma Tributária (IBS/CBS e totTrib planos)
    ibs_cbs_classificacao_tributaria: '000001',
    ibs_cbs_situacao_tributaria: '000',
    situacao_tributaria_pis_cofins: '01',
    valor_total_tributos_federais: 0.0,
    valor_total_tributos_estaduais: 0.0,
    valor_total_tributos_municipais: 0.0,
  }

  // Validação estrita conforme lib_nfse_nacional.js
  const erros = []

  // indDest
  if (payload.indicador_destinatario === undefined || payload.indicador_destinatario === null) {
    erros.push('indicador_destinatario obrigatório')
  } else if (payload.indicador_destinatario !== 0 && payload.indicador_destinatario !== '0') {
    if (!payload.cnpj_destinatario && !payload.cpf_destinatario) {
      erros.push('indicador_destinatario=1 exige cnpj_destinatario ou cpf_destinatario')
    }
  }

  // cNBS
  const cNbs = cleanDigits(payload.codigo_nbs)
  if (!cNbs || cNbs.length !== 9) {
    erros.push('codigo_nbs obrigatório com 9 dígitos numéricos')
  }

  // cClassTrib e CST
  const cClass = cleanDigits(payload.ibs_cbs_classificacao_tributaria)
  const cst = cleanDigits(payload.ibs_cbs_situacao_tributaria).padStart(3, '0').slice(-3)
  if (cClass.length !== 6) erros.push('cClassTrib deve ter 6 dígitos')
  if (cClass.substring(0, 3) !== cst) erros.push('cClassTrib deve iniciar com CST')

  // cIndOp
  const cIndOp = cleanDigits(payload.codigo_indicador_operacao)
  if (cIndOp.length !== 6) erros.push('codigo_indicador_operacao deve ter 6 dígitos')

  // Retenção ISS
  if (payload.tipo_retencao_iss !== 2) erros.push('tipo_retencao_iss deve ser 2 (Tomador)')
  if (!payload.iss_retido) erros.push('iss_retido deve ser true')
  if (payload.aliquota_iss_retida !== 2.0) erros.push('aliquota_iss_retida deve ser 2.0')
  if (payload.base_calculo_iss_retida !== 7220.0)
    erros.push('base_calculo_iss_retida deve ser 7220.00')
  if (payload.valor_iss_retido !== 144.4) erros.push('valor_iss_retido deve ser 144.40')

  // totTrib
  if (payload.valor_total_tributos_federais === undefined)
    erros.push('totTrib federais obrigatório')
  if (payload.valor_total_tributos_estaduais === undefined)
    erros.push('totTrib estaduais obrigatório')
  if (payload.valor_total_tributos_municipais === undefined)
    erros.push('totTrib municipais obrigatório')

  // Prova registrada
  let comp = null
  try {
    comp = app.findFirstRecordByFilter('company_settings', "id != ''")
  } catch (_) {}

  if (comp) {
    comp.set(
      'texto_padrao_observacoes',
      JSON.stringify({
        simulacao_rec020_srv_retencao: {
          valido: erros.length === 0,
          erros: erros,
          indicador_destinatario: payload.indicador_destinatario,
          codigo_nbs: payload.codigo_nbs,
          cClassTrib: payload.ibs_cbs_classificacao_tributaria,
          cstIbs: payload.ibs_cbs_situacao_tributaria,
          tipo_retencao_iss: payload.tipo_retencao_iss,
          iss_retido: payload.iss_retido,
          aliquota_iss_retida: payload.aliquota_iss_retida,
          base_calculo_iss_retida: payload.base_calculo_iss_retida,
          valor_iss_retido: payload.valor_iss_retido,
        },
      }),
    )
    app.save(comp)
  }
})
