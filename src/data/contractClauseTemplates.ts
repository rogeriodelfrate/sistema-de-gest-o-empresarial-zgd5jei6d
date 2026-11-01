import { ContractModel, CustomerModel, CompanySettingsModel } from '@/types/erp'
import { formatCurrency, formatDate, formatPhone, formatCPFCNPJ, formatCEP } from '@/lib/formatters'
import { CONTRACT_FISCAL_MAP } from './contractFiscalMapping'

export interface ContractClauseTemplate {
  numero: string
  titulo: string
  texto: string
}

export interface ContractFormalTemplate {
  tipo: string
  tituloDocumento: string
  subtitulo: string
  clausulas: ContractClauseTemplate[]
  notasEspecificas?: string[]
}

/**
 * Retorna a qualificação padrão das partes:
 * - CONTRATADA: Dados da RD Gestão / Empresa das configurações
 * - CONTRATANTE: Dados do Cliente selecionado
 */
export function getPartesQualificacao(
  contract: ContractModel,
  client?: CustomerModel | null,
  company?: CompanySettingsModel | null,
) {
  const empNome = company?.nome || 'RD ENGENHARIA E SEGURANCA ELETRONICA LTDA'
  const empCnpj = company?.cnpj ? formatCPFCNPJ(company.cnpj) : 'CNPJ em cadastramento'
  const empIe = company?.ie ? `Inscrição Estadual nº ${company.ie}` : 'Isento de Inscrição Estadual'
  const empEnd = company?.endereco || 'São Paulo - SP'
  const empResp = company?.responsavel_tecnico || 'Rogério Delfrate Estevão de Almeida'
  const empCrea = company?.crea_responsavel ? `CREA nº ${company.crea_responsavel}` : ''

  const cliNome = client?.nome_razao || contract.expand?.cliente?.nome_razao || 'CONTRATANTE'
  const cliDoc =
    client?.documento || contract.expand?.cliente?.documento
      ? formatCPFCNPJ(client?.documento || contract.expand?.cliente?.documento || '')
      : 'Documento não informado'
  const cliTipoDoc = (client?.tipo || contract.expand?.cliente?.tipo) === 'PF' ? 'CPF' : 'CNPJ'
  const cliEnd =
    [
      client?.logradouro,
      client?.numero ? `nº ${client.numero}` : '',
      client?.complemento,
      client?.bairro,
      client?.cidade && client?.uf ? `${client.cidade}/${client.uf}` : '',
      client?.cep ? `CEP ${formatCEP(client.cep)}` : '',
    ]
      .filter(Boolean)
      .join(', ') || 'Endereço não informado'

  const empTel = company?.telefone || '11 2638-3215'
  const empEmail = company?.email_contato || 'contato@rd-engseg.com'
  const contratadaTexto = `${empNome}, pessoa jurídica de direito privado, inscrita no CNPJ sob o nº ${empCnpj}, ${empIe}, com sede em ${empEnd}, telefone ${empTel}, e-mail ${empEmail}, neste ato representada por seu responsável legal e técnico ${empResp}${empCrea ? `, portador do ${empCrea}` : ''}, doravante denominada simplesmente CONTRATADA.`

  const contratanteTexto = `${cliNome}, ${cliTipoDoc === 'CPF' ? 'pessoa física' : 'pessoa jurídica de direito privado'}, inscrita no ${cliTipoDoc} sob o nº ${cliDoc}, sediada/residente em ${cliEnd}, doravante denominada simplesmente CONTRATANTE.`

  return {
    contratada: contratadaTexto,
    contratante: contratanteTexto,
    empNome,
    empResp,
    cliNome,
    cliDoc,
    empTel,
    empEmail,
  }
}

/**
 * Gera a minuta formal das cláusulas jurídicas para cada tipo de contrato
 */
export function getContractClauses(
  contract: ContractModel,
  client?: CustomerModel | null,
  company?: CompanySettingsModel | null,
): ContractClauseTemplate[] {
  const tipo = contract.tipo_contrato || 'Locação de Equipamentos'
  const fiscal = CONTRACT_FISCAL_MAP[tipo] || CONTRACT_FISCAL_MAP['Outro']

  const valorMensalFmt = formatCurrency(contract.valor_mensal || 0)
  const taxaImplantacaoFmt = formatCurrency(contract.taxa_implantacao || 0)
  const mesesLoc = contract.meses_locacao || 36
  const diaRef = contract.dia_referencia || 5
  const indiceReajuste = contract.indice_reajuste || 'IPCA'
  const periodoReajuste = contract.periodo_reajuste || 'Anual'
  const dataInicioFmt = contract.data_inicio ? formatDate(contract.data_inicio) : 'da assinatura'
  const dataFimFmt = contract.data_fim ? formatDate(contract.data_fim) : 'prazo indeterminado'

  const customClausulas = contract.clausulas_personalizadas || {}

  // 1. Objeto específico por tipo
  let objetoTexto = ''
  let escopoTexto = ''
  let responsabilidadesTexto = ''

  // Trecho padrão integrando a descrição / serviços inclusos como resumo do projeto e menção à proposta anexa
  const resumoProjetoDescricao = contract.descricao ? contract.descricao.trim() : ''
  const sufixoPropostaAnexa =
    'Os detalhes técnicos, quantitativos de itens, cronograma e especificações operacionais complementares estão descritos na proposta comercial anexa a este instrumento, da qual passa a fazer parte integrante e indissociável.'

  // Dias da semana configurados e observação de horário comercial
  const diasSemanaArray = Array.isArray(contract.dias_semana) ? contract.dias_semana : []
  const diasSemanaTexto =
    diasSemanaArray.length > 0 ? `Dias de prestação do serviço: ${diasSemanaArray.join(', ')}.` : ''
  const horarioComercialTexto =
    'Os serviços serão prestados em horário comercial, salvo exceções que deverão ser tratadas previamente entre as partes.'

  const complementoOperacionalEscopo = [diasSemanaTexto, horarioComercialTexto]
    .filter(Boolean)
    .join(' ')

  const comporEscopoComResumo = (baseEscopo: string) => {
    const partesEscopo = [
      resumoProjetoDescricao
        ? `Resumo do Projeto / Serviços Inclusos: ${resumoProjetoDescricao}.`
        : '',
      baseEscopo,
      complementoOperacionalEscopo,
      sufixoPropostaAnexa,
    ].filter(Boolean)
    return partesEscopo.join(' ')
  }

  switch (tipo) {
    case 'Locação de Equipamentos':
      objetoTexto =
        customClausulas['objeto'] ||
        `O presente contrato tem por objeto a cessão onerosa do direito de uso e locação dos equipamentos e sistemas eletrônicos descritos na proposta/especificação técnica em anexo, com garantia integral e assistência técnica corretiva prestada pela CONTRATADA durante todo o período de vigência contratual.`
      escopoTexto =
        contract.dias_semana && contract.dias_semana.length > 0
          ? comporEscopoComResumo(
              `Compreende o escopo deste instrumento: a disponibilização dos equipamentos de alta performance em perfeito estado de funcionamento; a montagem, fixação, cabeamento e parametrização dos ativos nas instalações indicadas pela CONTRATANTE; suporte técnico para substituição de componentes avariados por desgaste natural ou falha intrínseca de fabricação no prazo máximo de 48 (quarenta e oito) horas úteis após formalização do chamado.`,
            )
          : customClausulas['escopo'] ||
            comporEscopoComResumo(
              `Compreende o escopo deste instrumento: a disponibilização dos equipamentos de alta performance em perfeito estado de funcionamento; a montagem, fixação, cabeamento e parametrização dos ativos nas instalações indicadas pela CONTRATANTE; suporte técnico para substituição de componentes avariados por desgaste natural ou falha intrínseca de fabricação no prazo máximo de 48 (quarenta e oito) horas úteis após formalização do chamado.`,
            )
      responsabilidadesTexto =
        customClausulas['responsabilidades'] ||
        `São responsabilidades da CONTRATADA: fornecer equipamentos certificados, prestar assistência tempestiva e manter estoque de peças sobressalentes. São responsabilidades da CONTRATANTE: zelar pela integridade física dos equipamentos cedidos, não permitir a intervenção de terceiros não credenciados, assegurar infraestrutura elétrica estável (aterramento e nobreaks) e disponibilizar link de internet compatível para operação remota.`
      break

    case 'Monitoramento de Alarmes e Imagens':
      objetoTexto =
        customClausulas['objeto'] ||
        `O presente contrato tem por objeto a prestação continuada de serviços técnicos de monitoramento eletrônico 24 (vinte e quatro) horas por dia, 7 (sete) dias por semana, de sinais de alarme e visualização remota de imagens de segurança (CFTV) nas instalações da CONTRATANTE.`
      escopoTexto =
        contract.dias_semana && contract.dias_semana.length > 0
          ? comporEscopoComResumo(
              `O escopo contempla a recepção e tratamento dos sinais de intrusão, pânico, incêndio e corte de linha emitidos pela central local; verificação remota por imagem (videomonitoramento) das ocorrências; acionamento imediato da lista de contatos autorizados da CONTRATANTE e dos órgãos de segurança pública competentes; realização de testes periódicos de conectividade (keep-alive) e relatório de eventos mediante requisição formal.`,
            )
          : customClausulas['escopo'] ||
            comporEscopoComResumo(
              `O escopo contempla a recepção e tratamento dos sinais de intrusão, pânico, incêndio e corte de linha emitidos pela central local; verificação remota por imagem (videomonitoramento) das ocorrências; acionamento imediato da lista de contatos autorizados da CONTRATANTE e dos órgãos de segurança pública competentes; realização de testes periódicos de conectividade (keep-alive) e relatório de eventos mediante requisição formal.`,
            )
      responsabilidadesTexto =
        customClausulas['responsabilidades'] ||
        `A CONTRATADA obriga-se a manter sua central operacional guarnecida por operadores qualificados, sistemas redundantes de energia e nobreaks. A CONTRATANTE obriga-se a manter link de telecomunicações operante no local monitorado, fornecer lista cadastral atualizada de contatos com autorização para abertura de portas ou desarme e testar mensalmente seus sensores.`
      break

    case 'Portaria Remota':
      objetoTexto =
        customClausulas['objeto'] ||
        `O presente instrumento tem por objeto a prestação especializada de serviços de Portaria Remota / Portaria Virtual 24 horas, atuando no gerenciamento centralizado e à distância do controle de acesso de pedestres, visitantes, prestadores de serviços e veículos nas dependências da CONTRATANTE.`
      escopoTexto =
        contract.dias_semana && contract.dias_semana.length > 0
          ? comporEscopoComResumo(
              `O escopo compreende: atendimento de interfonia via central remota integrada; conferência de identidade e autorização expressa prévia com os condôminos/moradores/gestores; liberação de eclusas e portões por comando remoto; monitoramento ininterrupto de imagens das entradas; abertura de chamados prioritários em casos de travamento mecânico ou emergências; gravação em nuvem dos registros de áudio e vídeo de cada atendimento.`,
            )
          : customClausulas['escopo'] ||
            comporEscopoComResumo(
              `O escopo compreende: atendimento de interfonia via central remota integrada; conferência de identidade e autorização expressa prévia com os condôminos/moradores/gestores; liberação de eclusas e portões por comando remoto; monitoramento ininterrupto de imagens das entradas; abertura de chamados prioritários em casos de travamento mecânico ou emergências; gravação em nuvem dos registros de áudio e vídeo de cada atendimento.`,
            )
      responsabilidadesTexto =
        customClausulas['responsabilidades'] ||
        `A CONTRATADA responde pela diligência e urbanidade de sua equipe na identificação dos transeuntes e acionamento seguro dos acessos. A CONTRATANTE assume a obrigação de aprovar o regimento interno de portaria com seus usuários, cadastrar moradores e prestadores com biometria/tags, e zelar pela integridade física das portas, portões mecânicos e molas das eclusas.`
      break

    case 'Manutenção Corretiva e Preventiva':
      objetoTexto =
        customClausulas['objeto'] ||
        `O presente contrato tem por objeto a prestação de serviços continuados de manutenção preventiva periódica e manutenção corretiva sob demanda em sistemas eletrônicos de segurança, controle de acesso, interfonia, cabeamento e circuito fechado de televisão (CFTV).`
      escopoTexto =
        contract.dias_semana && contract.dias_semana.length > 0
          ? comporEscopoComResumo(
              `O escopo da manutenção preventiva abrange visitas programadas periódicas para limpeza técnica de lentes, checagem de fontes de alimentação, aperto de conexões, testes de baterias, atualização de firmwares e medições elétricas. O escopo da manutenção corretiva inclui atendimento ilimitado a chamados de falhas ou paradas dos sistemas contratados, com prazo máximo de atendimento de até 24 (vinte e quatro) horas úteis.`,
            )
          : customClausulas['escopo'] ||
            comporEscopoComResumo(
              `O escopo da manutenção preventiva abrange visitas programadas periódicas para limpeza técnica de lentes, checagem de fontes de alimentação, aperto de conexões, testes de baterias, atualização de firmwares e medições elétricas. O escopo da manutenção corretiva inclui atendimento ilimitado a chamados de falhas ou paradas dos sistemas contratados, com prazo máximo de atendimento de até 24 (vinte e quatro) horas úteis.`,
            )
      responsabilidadesTexto =
        customClausulas['responsabilidades'] ||
        `A CONTRATADA garante corpo técnico devidamente registrado, com uso integral de EPIs e cumprimento das NORMAS VIGENTES. A CONTRATANTE obriga-se a garantir livre acesso às instalações, prover ponto de energia adequado e aprovar previamente o orçamento de peças de reposição que não estejam expressamente inclusas no plano de cobertura contratado.`
      break

    case 'Alocação de Mão de Obra':
      objetoTexto =
        customClausulas['objeto'] ||
        `O presente instrumento tem por objeto a prestação de serviços especializados mediante cessão/alocação de profissionais técnicos qualificados pertencentes ao quadro permanente da CONTRATADA, para a execução das atividades operacionais e técnicas solicitadas pela CONTRATANTE.`
      escopoTexto =
        contract.dias_semana && contract.dias_semana.length > 0
          ? comporEscopoComResumo(
              `O escopo engloba o fornecimento de equipe técnica devidamente treinada, uniformizada, munida de ferramental e EPIs necessários, atuando nos turnos, horários e rotinas operacionais acordados, com supervisão técnica e responsabilidade operacional direta da CONTRATADA.`,
            )
          : customClausulas['escopo'] ||
            comporEscopoComResumo(
              `O escopo engloba o fornecimento de equipe técnica devidamente treinada, uniformizada, munida de ferramental e EPIs necessários, atuando nos turnos, horários e rotinas operacionais acordados, com supervisão técnica e responsabilidade operacional direta da CONTRATADA.`,
            )
      responsabilidadesTexto =
        customClausulas['responsabilidades'] ||
        `A CONTRATADA assume com exclusividade toda a responsabilidade patronal, trabalhista, previdenciária, securitária e de acidentes de trabalho em relação aos profissionais alocados. A CONTRATANTE obriga-se a fiscalizar o cumprimento das normas sanitárias e de segurança internas de seu estabelecimento, sem jamais exercer poder disciplinar direto sobre os colaboradores da CONTRATADA.`
      break

    default:
      objetoTexto =
        customClausulas['objeto'] ||
        `O presente contrato tem por objeto a prestação continuada de serviços técnicos e fornecimento de soluções corporativas descritas na proposta comercial de referência, em estrita observância aos padrões de engenharia e segurança.`
      escopoTexto =
        contract.dias_semana && contract.dias_semana.length > 0
          ? comporEscopoComResumo(
              `Compreende a execução das rotinas técnicas, fornecimento de componentes contratados, suporte tempestivo e assistência continuada para assegurar o funcionamento dos sistemas atendidos.`,
            )
          : customClausulas['escopo'] ||
            comporEscopoComResumo(
              `Compreende a execução das rotinas técnicas, fornecimento de componentes contratados, suporte tempestivo e assistência continuada para assegurar o funcionamento dos sistemas atendidos.`,
            )
      responsabilidadesTexto =
        customClausulas['responsabilidades'] ||
        `As partes obrigam-se reciprocamente a atuar com boa-fé, sigilo e cooperação mútua na execução do presente contrato, respondendo cada qual pelas infrações que der causa.`
      break
  }

  // Cláusula de pagamento e documento fiscal
  const docFiscalDetalhe =
    fiscal.documento_fiscal_tipo === 'nfe'
      ? `A operação será faturada mediante Nota Fiscal de Produtos/Locação (NF-e), observada a não incidência de ISS para locação de bens móveis conforme jurisprudência consolidada do STF.`
      : `O faturamento mensal será instruído mediante Nota Fiscal de Serviços Eletrônica (NFS-e), com base no subitem ${contract.lc116_codigo || fiscal.lc116_padrao || '14.01'} da Lei Complementar nº 116/2003${fiscal.codigo_municipal_sp ? ` e código de serviço municipal ${fiscal.codigo_municipal_sp} de São Paulo` : ''}.`

  // FRENTE 2 — ITEM 1: Considerar dia de emissão da nota, vencimento e tipo de pagamento
  // ITEM 2: Multa por atraso e mora com suspensão em 5 dias e justa causa após 30 dias
  const diaVencimentoEfetivo = contract.dia_vencimento || diaRef
  const tipoPagamentoEfetivo = contract.tipo_pagamento || 'Boleto Bancário'
  const valorVisitaImprodutivaEfetivo = contract.valor_visita_improdutiva ?? 350
  const valorVisitaImprodutivaFmt = formatCurrency(valorVisitaImprodutivaEfetivo)
  const prazoOrdinarioEfetivo =
    contract.prazo_chamado_ordinario || 'até 24 (vinte e quatro) horas úteis'
  const prazoUrgenteEfetivo = contract.prazo_chamado_urgente || 'até 4 (quatro) horas'

  const condicoesPagamentoDinamico = `Pelos serviços e direitos pactuados no presente instrumento, a CONTRATANTE pagará à CONTRATADA a mensalidade recorrente de ${valorMensalFmt} (${contract.intervalo || 'Mensal'}), considerando a data de emissão da respectiva nota fiscal e com vencimento fixado para todo dia ${diaVencimentoEfetivo} de cada mês, a ser liquidado preferencialmente via ${tipoPagamentoEfetivo} (ou mediante Transferência Bancária, Pix ou Boleto Bancário conforme emissão de cobrança).${
    contract.taxa_implantacao && contract.taxa_implantacao > 0
      ? ` Fica estabelecida ainda uma Taxa de Implantação e Infraestrutura inicial no valor único de ${taxaImplantacaoFmt}, faturada na data de assinatura ou início da operação.`
      : ''
  } ${docFiscalDetalhe} Os valores sofrerão reajuste monetário a cada período ${periodoReajuste.toLowerCase()} com base na variação positiva do índice ${indiceReajuste}. Em caso de mora ou inadimplência, incidirão juros de 1% (um por cento) ao mês e multa moratória de 2% (dois por cento) sobre o saldo devedor. Ademais, atrasos superiores a 5 (cinco) dias poderão causar a suspensão do serviço e acima de 30 (trinta) dias poderão, a critério da Contratada, evoluir para encerramento imediato por justa causa, sem prejuízo dos valores devidos até o encerramento.`

  // Se o contrato tem dia de vencimento ou tipo de pagamento definidos (ou valor), a versão dinâmica sempre reflete o contrato atual
  const condicoesPagamentoTexto =
    contract.dia_vencimento || contract.tipo_pagamento
      ? condicoesPagamentoDinamico
      : customClausulas['pagamento'] || condicoesPagamentoDinamico

  // FRENTE 2 — ITENS 3 e 4: SLA com chamados ordinários/urgentes e visitas improdutivas configuráveis
  // Quando o contrato possui prazos/valores definidos no próprio registro, os valores salvos prevalecem sobre texto estático antigo
  const slaDinamico = `A assistência técnica e os atendimentos serão prestados em conformidade com as seguintes diretrizes de SLA (Nível de Serviço): a) Chamados Ordinários: atendimento em ${prazoOrdinarioEfetivo}; b) Chamados Urgentes ou Críticos: atendimento prioritário em ${prazoUrgenteEfetivo}. Parágrafo Primeiro: O prazo final da solução poderá depender de ações futuras, que poderão depender de serviços externos, como consertos em assistências técnicas de fabricantes ou outros, que possam impactar no prazo final, não podendo exceder 30 dias, ou outro prazo, a depender do entendimento entre as partes.`
  const slaAtendimentoTexto =
    contract.prazo_chamado_ordinario || contract.prazo_chamado_urgente
      ? slaDinamico
      : customClausulas['sla_atendimento'] || slaDinamico

  const visitasImprodutivasTexto =
    customClausulas['visitas_improdutivas'] ||
    `Visitas improdutivas ou chamados indevidos serão cobradas à parte no valor de ${valorVisitaImprodutivaFmt} cada, caracterizadas por impedimento para realizar os serviços, ou chamados para problemas que não existam, ou sejam de sistemas não cobertos pelo contrato, sendo este valor discriminado e sujeito ao reajuste do índice do contrato (${indiceReajuste}).`

  // Regra de rescisão:
  // - Contratos com fornecimento de equipamentos (Locação de Equipamentos ou modalidade Locação): multa de 50% do saldo devedor
  // - Contratos só de serviços (Manutenção, Monitoramento, Portaria Remota, Alocação): SEM multa rescisória compensatória,
  //   apenas aviso prévio formal (30 dias para Manutenção/Monitoramento/Alocação; 60 dias para Portaria Remota),
  //   sendo o valor do aviso prévio pago antecipadamente caso o cliente deseje encerrar imediatamente o contrato.
  const hasEquipamentos = tipo === 'Locação de Equipamentos' || contract.modalidade === 'Locação'
  const isPortariaRemota = tipo === 'Portaria Remota'
  const diasAvisoPrevio = isPortariaRemota ? 60 : 30

  let rescisaoTexto = ''
  if (customClausulas['rescisao']) {
    rescisaoTexto = customClausulas['rescisao']
  } else if (hasEquipamentos) {
    rescisaoTexto = `O presente contrato vigorará a partir de ${dataInicioFmt} até ${dataFimFmt} com prazo mínimo estipulado de ${mesesLoc} meses. Qualquer das partes poderá rescindir o presente contrato mediante aviso prévio por escrito com antecedência mínima de 30 (trinta) dias. Por envolver fornecimento e imobilização de equipamentos pela CONTRATADA, na hipótese de rescisão antecipada imotivada por iniciativa da CONTRATANTE antes do término do prazo mínimo de vigência ajustado, incidirá multa rescisória compensatória equivalente a 50% (cinquenta por cento) do saldo devedor restante das mensalidades até o término do contrato. O valor da multa rescisória poderá ser quitado em parcela única ou parcelado mediante conveniência mútua das partes, mantendo-se sua plena exigibilidade até a quitação integral.`
  } else {
    rescisaoTexto = `O presente contrato vigorará a partir de ${dataInicioFmt} até ${dataFimFmt}. Por se tratar de prestação de serviços continuados sem fornecimento de equipamentos, a rescisão imotivada deste contrato NÃO estará sujeita à aplicação de multa rescisória compensatória, exigindo-se exclusivamente o cumprimento de aviso prévio formal por escrito com antecedência mínima de ${diasAvisoPrevio} (${diasAvisoPrevio === 60 ? 'sessenta' : 'trinta'}) dias. Na hipótese de a CONTRATANTE desejar o encerramento imediato do contrato sem o cumprimento do período do aviso prévio trabalhado, as mensalidades correspondentes ao período de ${diasAvisoPrevio} dias deverão ser quitadas antecipadamente à data do desligamento.`
  }

  // Cláusula de Término do Contrato de Locação (específica quando envolver locação de equipamentos)
  const fimLocacaoTexto =
    customClausulas['fim_locacao'] ||
    `Ao término do presente contrato de locação, aplicar-se-ão as seguintes disposições: a) No último dia de vigência contratual, a CONTRATADA promoverá a vistoria técnica e a remoção de todos os componentes e equipamentos do sistema cedidos em locação, excetuando-se tão somente o cabeamento e a infraestrutura física já instalados nas dependências da CONTRATANTE; b) Ao final do prazo mínimo estipulado, caso não haja manifestação expressa de nenhuma das partes com antecedência mínima de 30 (trinta) dias, o contrato prorrogar-se-á automaticamente nas mesmas condições vigentes; c) Em alternativa à prorrogação simples, a CONTRATANTE poderá optar por: 1 - Diminuir o valor da mensalidade mantendo os mesmos equipamentos já instalados e preservando a cobertura integral de garantia e assistência técnica; ou 2 - Adquirir definitivamente os equipamentos instalados mediante o pagamento de uma parcela adicional de aquisição ajustada entre as partes, hipótese na qual cessa a garantia de locação, facultando-se à CONTRATANTE firmar, ou não, um novo contrato exclusivo de prestação de manutenção.`

  const clausulas: ContractClauseTemplate[] = [
    {
      numero: 'CLÁUSULA PRIMEIRA',
      titulo: 'DO OBJETO',
      texto: objetoTexto,
    },
    {
      numero: 'CLÁUSULA SEGUNDA',
      titulo: 'DO ESCOPO DOS SERVIÇOS E EQUIPAMENTOS',
      texto: escopoTexto,
    },
    {
      numero: 'CLÁUSULA TERCEIRA',
      titulo: 'DAS CONDIÇÕES DE PAGAMENTO E DO DOCUMENTO FISCAL',
      texto: condicoesPagamentoTexto,
    },
    {
      numero: 'CLÁUSULA QUARTA',
      titulo: 'DAS OBRIGAÇÕES E RESPONSABILIDADES DAS PARTES',
      texto: `${responsabilidadesTexto} ${visitasImprodutivasTexto}`,
    },
    {
      numero: 'CLÁUSULA QUINTA',
      titulo: 'DO SLA, PRAZOS DE ATENDIMENTO E SERVIÇOS EXTERNOS',
      texto: slaAtendimentoTexto,
    },
    {
      numero: 'CLÁUSULA SEXTA',
      titulo: 'DA VIGÊNCIA E RESCISÃO CONTRATUAL',
      texto: rescisaoTexto,
    },
    ...(hasEquipamentos
      ? [
          {
            numero: 'CLÁUSULA SÉTIMA',
            titulo: 'DO TÉRMINO DA LOCAÇÃO, DESTINAÇÃO DOS ATIVOS E OPÇÕES DE PRORROGAÇÃO',
            texto: fimLocacaoTexto,
          },
        ]
      : []),
    {
      numero: hasEquipamentos ? 'CLÁUSULA OITAVA' : 'CLÁUSULA SÉTIMA',
      titulo: 'DA EXCLUSÃO DE VÍNCULO EMPREGATÍCIO',
      texto:
        customClausulas['vinculo'] ||
        `Fica expressamente estabelecido que este contrato não gera qualquer relação ou vínculo de emprego, subordinação jurídica, societária ou de representação entre a CONTRATANTE e os sócios, empregados, técnicos ou prepostos da CONTRATADA. A CONTRATADA assume integralmente a responsabilidade exclusiva pelo pagamento de salários, encargos trabalhistas, previdenciários e tributários de sua equipe, garantindo a ampla e total indenidade da CONTRATANTE.`,
    },
    {
      numero: hasEquipamentos ? 'CLÁUSULA NONA' : 'CLÁUSULA OITAVA',
      titulo: 'DA RESPONSABILIDADE CIVIL E SEGUROS',
      texto:
        customClausulas['responsabilidade_civil'] ||
        `A CONTRATADA responde pelos danos materiais diretos comprovadamente causados por dolo ou culpa grave de seus prepostos às instalações da CONTRATANTE no estrito exercício de suas atribuições técnicas. A responsabilidade da CONTRATADA não alcança lucros cessantes, danos indiretos, furtos perpetrados por ação criminosa com violência desmedida ou falhas decorrentes de intempéries da natureza, desabastecimento de energia pública ou colapso da rede de internet de concessionárias.`,
    },
    {
      numero: hasEquipamentos ? 'CLÁUSULA DÉCIMA' : 'CLÁUSULA NONA',
      titulo: 'DA CONFIDENCIALIDADE E SIGILO',
      texto:
        customClausulas['confidencialidade'] ||
        `As partes comprometem-se a manter sob absoluto sigilo e confidencialidade todas as informações técnicas, senhas, rotas de segurança, mapas de instalação, arquitetura de rede, segredos comerciais e dados operacionais obtidos em razão deste instrumento, não podendo revelá-los a terceiros sem prévia autorização escrita, sob pena de indenização por perdas e danos.`,
    },
    {
      numero: hasEquipamentos ? 'CLÁUSULA DÉCIMA PRIMEIRA' : 'CLÁUSULA DÉCIMA',
      titulo: 'DA PROTEÇÃO DE DADOS PESSOAIS (LGPD)',
      texto:
        customClausulas['lgpd'] ||
        `As partes declaram conhecer e comprometem-se a cumprir integralmente as disposições da Lei Federal nº 13.709/2018 (Lei Geral de Proteção de Dados Pessoais - LGPD). Em caso de tratamento de dados pessoais de condôminos, usuários, visitantes e funcionários, as partes atuarão nos limites estritos da execução do contrato e da segurança legítima dos titulares. A CONTRATADA mantém encarregado pelo tratamento de dados pessoais (DPO) instituído na pessoa de Rogério Delfrate Estevão de Almeida, acessível formalmente pelo canal público de privacidade da empresa.`,
    },
    {
      numero: hasEquipamentos ? 'CLÁUSULA DÉCIMA SEGUNDA' : 'CLÁUSULA DÉCIMA PRIMEIRA',
      titulo: 'DOS CANAIS DE COMUNICAÇÃO E NOTIFICAÇÕES',
      texto:
        customClausulas['comunicacao'] ||
        `Quaisquer comunicações, notificações, avisos ou solicitações de abertura de chamados técnicos deverão ser formalizados por escrito, sendo considerados válidos quando transmitidos via correio eletrônico corporativo, canal oficial de chamados do sistema ou correspondência protocolada nos endereços e e-mails indicados na qualificação inicial das partes.`,
    },
    {
      numero: hasEquipamentos ? 'CLÁUSULA DÉCIMA TERCEIRA' : 'CLÁUSULA DÉCIMA SEGUNDA',
      titulo: 'DO FORO DE ELEIÇÃO',
      texto:
        customClausulas['foro'] ||
        `Para dirimir quaisquer dúvidas, controvérsias ou litígios oriundos do presente contrato ou de sua execução, as partes elegem de comum acordo o Foro da Comarca da Capital do Estado de São Paulo / SP, com expressa renúncia a qualquer outro, por mais privilegiado que seja ou venha a ser.`,
    },
  ]

  return clausulas
}
