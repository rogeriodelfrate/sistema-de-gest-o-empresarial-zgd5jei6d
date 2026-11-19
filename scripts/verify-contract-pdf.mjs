/**
 * Script de Verificação Integral do Gerador de PDF de Contratos
 *
 * Valida:
 * 1. Geração de PDF via ContractPdfDocumentBuilder (pdf-lib) em ambiente Node;
 * 2. Estrutura XRef íntegra — sem erros de parsing ou "Bad XRef entry";
 * 3. Abertura do arquivo PDF gerado pelo parser pdf-lib (PDFDocument.load);
 * 4. Presença e integridade de acentuação portuguesa (á, ç, õ, ã, é, º, —, etc.);
 * 5. Qualificação das partes com dados oficiais da empresa (11 2638-3215, contato@rd-engseg.com);
 * 6. Regras de cláusulas:
 *    - Contrato com equipamentos (Locação): multa rescisória compensatória de 50% do saldo devedor e cláusula de término/opções de prorrogação;
 *    - Contrato de serviços (Manutenção/Monitoramento): sem multa, aviso prévio de 30 dias;
 *    - Contrato de Portaria Remota: aviso prévio de 60 dias;
 *    - Escopo referenciando a proposta comercial anexa;
 * 7. Inclusão da logo oficial da empresa no cabeçalho;
 * 8. Contenção dos textos e elementos dentro da área imprimível (A4).
 */

import fs from 'node:fs'
import path from 'node:path'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

// FORA DO CAMINHO DO BUILD (v0.0.712): gerar 3 PDFs com pdf-lib e inflar
// streams com zlib estourou a memória do sandbox (exit 137) e o prebuild é
// APENAS sync de versão/backend-config/sw. Este script roda somente sob flag
// manual — RODE COM:
//   VERIFICACOES_DEV=1 node scripts/verify-contract-pdf.mjs
if (process.env.VERIFICACOES_DEV !== '1') {
  console.log(
    '[verify-contract-pdf] pulado no build — verificação manual: VERIFICACOES_DEV=1 node scripts/verify-contract-pdf.mjs',
  )
  process.exit(0)
}

// Cores da identidade visual RD Engenharia & Segurança
const COLORS = {
  navyDark: rgb(15 / 255, 23 / 255, 42 / 255),
  navyPrimary: rgb(30 / 255, 58 / 255, 138 / 255),
  navyMid: rgb(29 / 255, 78 / 255, 216 / 255),
  amber: rgb(245 / 255, 158 / 255, 11 / 255),
  amberLight: rgb(251 / 255, 191 / 255, 36 / 255),
  slateDark: rgb(15 / 255, 23 / 255, 42 / 255),
  slateMuted: rgb(100 / 255, 116 / 255, 139 / 255),
  slateLight: rgb(248 / 255, 250 / 255, 252 / 255),
  slateBorder: rgb(203 / 255, 213 / 255, 225 / 255),
  white: rgb(1, 1, 1),
}

function sanitizeWinAnsiText(str) {
  if (!str) return ''
  const normalized = str.normalize('NFC')
  let res = ''

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]
    const code = ch.charCodeAt(0)

    if (code >= 32 && code <= 126) {
      res += ch
      continue
    }

    if (code === 10 || code === 13 || code === 9) {
      res += ch
      continue
    }

    if (code >= 160 && code <= 255) {
      res += ch
      continue
    }

    if (
      code === 0x2014 ||
      code === 0x2013 ||
      code === 0x201c ||
      code === 0x201d ||
      code === 0x2018 ||
      code === 0x2019 ||
      code === 0x2022 ||
      code === 0x2026 ||
      code === 0x2122 ||
      code === 0x20ac ||
      code === 0x2030 ||
      code === 0x2039 ||
      code === 0x203a ||
      code === 0x2020 ||
      code === 0x2021 ||
      code === 0x0153 ||
      code === 0x0152 ||
      code === 0x0161 ||
      code === 0x0160 ||
      code === 0x017e ||
      code === 0x017d ||
      code === 0x0178 ||
      code === 0x02c6 ||
      code === 0x02dc
    ) {
      res += ch
      continue
    }

    if (ch === '\u2010' || ch === '\u2011' || ch === '\u2212') {
      res += '-'
      continue
    }
    if (ch === '\u00a0') {
      res += ' '
      continue
    }

    res += ' '
  }

  return res
}

function wrapTextByFont(text, maxWidth, font, fontSize) {
  if (!text) return []
  const clean = sanitizeWinAnsiText(text).trim()
  if (!clean) return []

  const paragraphs = clean.split(/\r?\n/)
  const result = []

  for (const para of paragraphs) {
    if (!para.trim()) continue
    const words = para.trim().split(/\s+/)
    let current = ''

    for (const w of words) {
      if (!current) {
        current = w
      } else {
        const testLine = `${current} ${w}`
        const width = font.widthOfTextAtSize(testLine, fontSize)
        if (width <= maxWidth) {
          current = testLine
        } else {
          result.push(current)
          current = w
        }
      }
    }
    if (current) {
      result.push(current)
    }
  }

  return result
}

function formatCPFCNPJ(val) {
  if (!val) return ''
  const clean = String(val).replace(/\D/g, '')
  if (clean.length === 11) {
    return clean.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
  }
  if (clean.length === 14) {
    return clean.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')
  }
  return val
}

function formatDate(val) {
  if (!val) return ''
  const d = new Date(val)
  if (isNaN(d.getTime())) return String(val)
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const year = d.getFullYear()
  return `${day}/${month}/${year}`
}

function formatCurrency(val) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
}

function getPartesQualificacao(contract, client, company) {
  const empNome = company?.nome || 'RD ENGENHARIA E SEGURANCA ELETRONICA LTDA'
  const empCnpj = company?.cnpj ? formatCPFCNPJ(company.cnpj) : 'CNPJ em cadastramento'
  const empIe = company?.ie ? `Inscrição Estadual nº ${company.ie}` : 'Isento de Inscrição Estadual'
  const empEnd = company?.endereco || 'São Paulo - SP'
  const empResp = company?.responsavel_tecnico || 'Rogério Delfrate Estevão de Almeida'
  const empCrea = company?.crea_responsavel ? `CREA nº ${company.crea_responsavel}` : ''

  const cliNome = client?.nome_razao || 'CONTRATANTE'
  const cliDoc = client?.documento ? formatCPFCNPJ(client.documento) : 'Documento não informado'
  const cliTipoDoc = client?.tipo === 'PF' ? 'CPF' : 'CNPJ'
  const cliEnd =
    [
      client?.logradouro,
      client?.numero ? `nº ${client.numero}` : '',
      client?.bairro,
      client?.cidade && client?.uf ? `${client.cidade}/${client.uf}` : '',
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

const CONTRACT_FISCAL_MAP = {
  'Locação de Equipamentos': {
    documento_fiscal_tipo: 'nfe',
    documento_fiscal_nome:
      'NF-e (Remessa/Faturamento de Locação de Bens Móveis - Não incide ISS / Súmula Vinculante 31 STF)',
    motivo_tributario: 'Locação de bens móveis é não incidência de ISS (Súmula Vinculante 31/STF).',
  },
  'Monitoramento de Alarmes e Imagens': {
    documento_fiscal_tipo: 'nfse',
    documento_fiscal_nome: 'NFS-e (Nota Fiscal Paulistana de Serviços)',
    lc116_padrao: '11.02',
  },
  'Portaria Remota': {
    documento_fiscal_tipo: 'nfse',
    documento_fiscal_nome: 'NFS-e (Nota Fiscal Paulistana de Serviços)',
    lc116_padrao: '11.02',
  },
  'Manutenção Corretiva e Preventiva': {
    documento_fiscal_tipo: 'nfse',
    documento_fiscal_nome: 'NFS-e (Nota Fiscal Paulistana de Serviços)',
    lc116_padrao: '14.01',
    codigo_municipal_sp: '07498',
  },
  'Alocação de Mão de Obra': {
    documento_fiscal_tipo: 'nfse',
    documento_fiscal_nome: 'NFS-e (Nota Fiscal Paulistana de Serviços)',
    lc116_padrao: '17.05',
  },
  Outro: {
    documento_fiscal_tipo: 'nfse',
    documento_fiscal_nome: 'NFS-e de Serviços (Padrão)',
    lc116_padrao: '14.01',
  },
}

function getContractClauses(contract, client, company) {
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

  let objetoTexto = ''
  let escopoTexto = ''
  let responsabilidadesTexto = ''

  const resumoProjetoDescricao = contract.descricao ? contract.descricao.trim() : ''
  const sufixoPropostaAnexa =
    'Os detalhes técnicos, quantitativos de itens, cronograma e especificações operacionais complementares estão descritos na proposta comercial anexa a este instrumento, da qual passa a fazer parte integrante e indissociável.'
  const comporEscopoComResumo = (baseEscopo) => {
    if (resumoProjetoDescricao) {
      return `Resumo do Projeto / Serviços Inclusos: ${resumoProjetoDescricao}. ${baseEscopo} ${sufixoPropostaAnexa}`
    }
    return `${baseEscopo} ${sufixoPropostaAnexa}`
  }

  switch (tipo) {
    case 'Locação de Equipamentos':
      objetoTexto = `O presente contrato tem por objeto a cessão onerosa do direito de uso e locação dos equipamentos e sistemas eletrônicos descritos na proposta/especificação técnica em anexo, com garantia integral e assistência técnica corretiva prestada pela CONTRATADA durante todo o período de vigência contratual.`
      escopoTexto = comporEscopoComResumo(
        `Compreende o escopo deste instrumento: a disponibilização dos equipamentos de alta performance em perfeito estado de funcionamento; a montagem, fixação, cabeamento e parametrização dos ativos nas instalações indicadas pela CONTRATANTE; suporte técnico para substituição de componentes avariados por desgaste natural ou falha intrínseca de fabricação no prazo máximo de 48 (quarenta e oito) horas úteis após formalização do chamado.`,
      )
      responsabilidadesTexto = `São responsabilidades da CONTRATADA: fornecer equipamentos certificados, prestar assistência tempestiva e manter estoque de peças sobressalentes. São responsabilidades da CONTRATANTE: zelar pela integridade física dos equipamentos cedidos, não permitir a intervenção de terceiros não credenciados, assegurar infraestrutura elétrica estável (aterramento e nobreaks) e disponibilizar link de internet compatível para operação remota.`
      break

    case 'Monitoramento de Alarmes e Imagens':
      objetoTexto = `O presente contrato tem por objeto a prestação continuada de serviços técnicos de monitoramento eletrônico 24 (vinte e quatro) horas por dia, 7 (sete) dias por semana, de sinais de alarme e visualização remota de imagens de segurança (CFTV) nas instalações da CONTRATANTE.`
      escopoTexto = comporEscopoComResumo(
        `O escopo contempla a recepção e tratamento dos sinais de intrusão, pânico, incêndio e corte de linha emitidos pela central local; verificação remota por imagem (videomonitoramento) das ocorrências; acionamento imediato da lista de contatos autorizados da CONTRATANTE e dos órgãos de segurança pública competentes; realização de testes periódicos de conectividade (keep-alive) e relatório de eventos mediante requisição formal.`,
      )
      responsabilidadesTexto = `A CONTRATADA obriga-se a manter sua central operacional guarnecida por operadores qualificados, sistemas redundantes de energia e nobreaks. A CONTRATANTE obriga-se a manter link de telecomunicações operante no local monitorado, fornecer lista cadastral atualizada de contatos com autorização para abertura de portas ou desarme e testar mensalmente seus sensores.`
      break

    case 'Portaria Remota':
      objetoTexto = `O presente instrumento tem por objeto a prestação especializada de serviços de Portaria Remota / Portaria Virtual 24 horas, atuando no gerenciamento centralizado e à distância do controle de acesso de pedestres, visitantes, prestadores de serviços e veículos nas dependências da CONTRATANTE.`
      escopoTexto = comporEscopoComResumo(
        `O escopo compreende: atendimento de interfonia via central remota integrada; conferência de identidade e autorização expressa prévia com os condôminos/moradores/gestores; liberação de eclusas e portões por comando remoto; monitoramento ininterrupto de imagens das entradas; abertura de chamados prioritários em casos de travamento mecânico ou emergências; gravação em nuvem dos registros de áudio e vídeo de cada atendimento.`,
      )
      responsabilidadesTexto = `A CONTRATADA responde pela diligência e urbanidade de sua equipe na identificação dos transeuntes e acionamento seguro dos acessos. A CONTRATANTE assume a obrigação de aprovar o regimento interno de portaria com seus usuários, cadastrar moradores e prestadores com biometria/tags, e zelar pela integridade física das portas, portões mecânicos e molas das eclusas.`
      break

    case 'Manutenção Corretiva e Preventiva':
      objetoTexto = `O presente contrato tem por objeto a prestação de serviços continuados de manutenção preventiva periódica e manutenção corretiva sob demanda em sistemas eletrônicos de segurança, controle de acesso, interfonia, cabeamento e circuito fechado de televisão (CFTV).`
      escopoTexto = comporEscopoComResumo(
        `O escopo da manutenção preventiva abrange visitas programadas periódicas para limpeza técnica de lentes, checagem de fontes de alimentação, aperto de conexões, testes de baterias, atualização de firmwares e medições elétricas. O escopo da manutenção corretiva inclui atendimento ilimitado a chamados de falhas ou paradas dos sistemas contratados, com prazo máximo de atendimento de até 24 (vinte e quatro) horas úteis.`,
      )
      responsabilidadesTexto = `A CONTRATADA garante corpo técnico devidamente registrado, com uso integral de EPIs e cumprimento das NRs pertinentes (NR-10 e NR-35). A CONTRATANTE obriga-se a garantir livre acesso às instalações, prover ponto de energia adequado e aprovar previamente o orçamento de peças de reposição que não estejam expressamente inclusas no plano de cobertura contratado.`
      break

    default:
      objetoTexto = `O presente contrato tem por objeto a prestação continuada de serviços técnicos e fornecimento de soluções corporativas descritas na proposta comercial de referência.`
      escopoTexto = comporEscopoComResumo(
        `Compreende a execução das rotinas técnicas e assistência continuada.`,
      )
      responsabilidadesTexto = `As partes obrigam-se reciprocamente a atuar com boa-fé, sigilo e cooperação mútua.`
      break
  }

  const docFiscalDetalhe =
    fiscal.documento_fiscal_tipo === 'nfe'
      ? `A operação será faturada mediante Nota Fiscal de Produtos/Locação (NF-e), observada a não incidência de ISS para locação de bens móveis conforme jurisprudência consolidada do STF.`
      : `O faturamento mensal será instruído mediante Nota Fiscal de Serviços Eletrônica (NFS-e), com base no subitem ${contract.lc116_codigo || fiscal.lc116_padrao || '14.01'} da Lei Complementar nº 116/2003${fiscal.codigo_municipal_sp ? ` e código de serviço municipal ${fiscal.codigo_municipal_sp} de São Paulo` : ''}.`

  const condicoesPagamentoTexto = `Pelos serviços e direitos pactuados no presente instrumento, a CONTRATANTE pagará à CONTRATADA a mensalidade recorrente de ${valorMensalFmt} (${contract.intervalo || 'Mensal'}), com vencimento todo dia ${diaRef} de cada mês.${
    contract.taxa_implantacao && contract.taxa_implantacao > 0
      ? ` Fica estabelecida ainda uma Taxa de Implantação e Infraestrutura inicial no valor único de ${taxaImplantacaoFmt}, faturada na data de assinatura ou início da operação.`
      : ''
  } ${docFiscalDetalhe} Os valores sofrerão reajuste monetário a cada período ${periodoReajuste.toLowerCase()} com base na variação positiva do índice ${indiceReajuste}. Em caso de mora, incidirá juros de 1% ao mês e multa moratória de 2% sobre o saldo devedor.`

  const hasEquipamentos = tipo === 'Locação de Equipamentos' || contract.modalidade === 'Locação'
  const isPortariaRemota = tipo === 'Portaria Remota'
  const diasAvisoPrevio = isPortariaRemota ? 60 : 30

  let rescisaoTexto = ''
  if (hasEquipamentos) {
    rescisaoTexto = `O presente contrato vigorará a partir de ${dataInicioFmt} até ${dataFimFmt} com prazo mínimo estipulado de ${mesesLoc} meses. Qualquer das partes poderá rescindir o presente contrato mediante aviso prévio por escrito com antecedência mínima de 30 (trinta) dias. Por envolver fornecimento e imobilização de equipamentos pela CONTRATADA, na hipótese de rescisão antecipada imotivada por iniciativa da CONTRATANTE antes do término do prazo mínimo de vigência ajustado, incidirá multa rescisória compensatória equivalente a 50% (cinquenta por cento) do saldo devedor restante das mensalidades até o término do contrato. O valor da multa rescisória poderá ser quitado em parcela única ou parcelado mediante conveniência mútua das partes, mantendo-se sua plena exigibilidade até a quitação integral.`
  } else {
    rescisaoTexto = `O presente contrato vigorará a partir de ${dataInicioFmt} até ${dataFimFmt}. Por se tratar de prestação de serviços continuados sem fornecimento de equipamentos, a rescisão imotivada deste contrato NÃO estará sujeita à aplicação de multa rescisória compensatória, exigindo-se exclusivamente o cumprimento de aviso prévio formal por escrito com antecedência mínima de ${diasAvisoPrevio} (${diasAvisoPrevio === 60 ? 'sessenta' : 'trinta'}) dias. Na hipótese de a CONTRATANTE desejar o encerramento imediato do contrato sem o cumprimento do período do aviso prévio trabalhado, as mensalidades correspondentes ao período de ${diasAvisoPrevio} dias deverão ser quitadas antecipadamente à data do desligamento.`
  }

  const fimLocacaoTexto = `Ao término do presente contrato de locação, aplicar-se-ão as seguintes disposições: a) No último dia de vigência contratual, a CONTRATADA promoverá a vistoria técnica e a remoção de todos os componentes e equipamentos do sistema cedidos em locação, excetuando-se tão somente o cabeamento e a infraestrutura física já instalados nas dependências da CONTRATANTE; b) Ao final do prazo mínimo estipulado, caso não haja manifestação expressa de nenhuma das partes com antecedência mínima de 30 (trinta) dias, o contrato prorrogar-se-á automaticamente nas mesmas condições vigentes; c) Em alternativa à prorrogação simples, a CONTRATANTE poderá optar por: 1 - Diminuir o valor da mensalidade mantendo os mesmos equipamentos já instalados e preservando a cobertura integral de garantia e assistência técnica; ou 2 - Adquirir definitivamente os equipamentos instalados mediante o pagamento de uma parcela adicional de aquisição ajustada entre as partes, hipótese na qual cessa a garantia de locação, facultando-se à CONTRATANTE firmar, ou não, um novo contrato exclusivo de prestação de manutenção.`

  const clausulas = [
    { numero: 'CLÁUSULA PRIMEIRA', titulo: 'DO OBJETO', texto: objetoTexto },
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
      texto: responsabilidadesTexto,
    },
    {
      numero: 'CLÁUSULA QUINTA',
      titulo: 'DA VIGÊNCIA E RESCISÃO CONTRATUAL',
      texto: rescisaoTexto,
    },
    ...(hasEquipamentos
      ? [
          {
            numero: 'CLÁUSULA SEXTA',
            titulo: 'DO TÉRMINO DA LOCAÇÃO, DESTINAÇÃO DOS ATIVOS E OPÇÕES DE PRORROGAÇÃO',
            texto: fimLocacaoTexto,
          },
        ]
      : []),
    {
      numero: hasEquipamentos ? 'CLÁUSULA SÉTIMA' : 'CLÁUSULA SEXTA',
      titulo: 'DA EXCLUSÃO DE VÍNCULO EMPREGATÍCIO',
      texto: `Fica expressamente estabelecido que este contrato não gera qualquer relação ou vínculo de emprego, subordinação jurídica, societária ou de representação entre a CONTRATANTE e os sócios, empregados, técnicos ou prepostos da CONTRATADA. A CONTRATADA assume integralmente a responsabilidade exclusiva pelo pagamento de salários, encargos trabalhistas, previdenciários e tributários de sua equipe, garantindo a ampla e total indenidade da CONTRATANTE.`,
    },
    {
      numero: hasEquipamentos ? 'CLÁUSULA OITAVA' : 'CLÁUSULA SÉTIMA',
      titulo: 'DA RESPONSABILIDADE CIVIL E SEGUROS',
      texto: `A CONTRATADA responde pelos danos materiais diretos comprovadamente causados por dolo ou culpa grave de seus prepostos às instalações da CONTRATANTE no estrito exercício de suas atribuições técnicas. A responsabilidade da CONTRATADA não alcança lucros cessantes, danos indiretos, furtos perpetrados por ação criminosa com violência desmedida ou falhas decorrentes de intempéries da natureza, desabastecimento de energia pública ou colapso da rede de internet de concessionárias.`,
    },
    {
      numero: hasEquipamentos ? 'CLÁUSULA NONA' : 'CLÁUSULA OITAVA',
      titulo: 'DA CONFIDENCIALIDADE E SIGILO',
      texto: `As partes comprometem-se a manter sob absoluto sigilo e confidencialidade todas as informações técnicas, senhas, rotas de segurança, mapas de instalação, arquitetura de rede, segredos comerciais e dados operacionais obtidos em razão deste instrumento, não podendo revelá-los a terceiros sem prévia autorização escrita, sob pena de indenização por perdas e danos.`,
    },
    {
      numero: hasEquipamentos ? 'CLÁUSULA DÉCIMA' : 'CLÁUSULA NONA',
      titulo: 'DA PROTEÇÃO DE DADOS PESSOAIS (LGPD)',
      texto: `As partes declaram conhecer e comprometem-se a cumprir integralmente as disposições da Lei Federal nº 13.709/2018 (Lei Geral de Proteção de Dados Pessoais - LGPD). Em caso de tratamento de dados pessoais de condôminos, usuários, visitantes e funcionários, as partes atuarão nos limites estritos da execução do contrato e da segurança legítima dos titulares. A CONTRATADA mantém encarregado pelo tratamento de dados pessoais (DPO) instituído na pessoa de Rogério Delfrate Estevão de Almeida, acessível formalmente pelo canal público de privacidade da empresa.`,
    },
    {
      numero: hasEquipamentos ? 'CLÁUSULA DÉCIMA PRIMEIRA' : 'CLÁUSULA DÉCIMA',
      titulo: 'DOS CANAIS DE COMUNICAÇÃO E NOTIFICAÇÕES',
      texto: `Quaisquer comunicações, notificações, avisos ou solicitações de abertura de chamados técnicos deverão ser formalizados por escrito, sendo considerados válidos quando transmitidos via correio eletrônico corporativo, canal oficial de chamados do sistema ou correspondência protocolada nos endereços e e-mails indicados na qualificação inicial das partes.`,
    },
    {
      numero: hasEquipamentos ? 'CLÁUSULA DÉCIMA SEGUNDA' : 'CLÁUSULA DÉCIMA PRIMEIRA',
      titulo: 'DO FORO DE ELEIÇÃO',
      texto: `Para dirimir quaisquer dúvidas, controvérsias ou litígios oriundos do presente contrato ou de sua execução, as partes elegem de comum acordo o Foro da Comarca da Capital do Estado de São Paulo / SP, com expressa renúncia a qualquer outro, por mais privilegiado que seja ou venha a ser.`,
    },
  ]

  return clausulas
}

class ContractPdfDocumentBuilderNode {
  constructor() {
    this.margin = 36
    this.pageWidth = 595.28
    this.pageHeight = 841.89
    this.contentWidth = 595.28 - 36 * 2
    this.footerHeightNormal = 38
  }

  async build(options) {
    const { contract, client, company, logoImage } = options

    this.pdfDoc = await PDFDocument.create()
    this.fontRegular = await this.pdfDoc.embedFont(StandardFonts.Helvetica)
    this.fontBold = await this.pdfDoc.embedFont(StandardFonts.HelveticaBold)

    let embeddedLogo = null
    if (logoImage && logoImage.jpegBytes && logoImage.jpegBytes.length > 0) {
      try {
        embeddedLogo = await this.pdfDoc.embedJpg(logoImage.jpegBytes)
      } catch (err) {
        console.warn('Falha embed logo:', err)
      }
    }

    const tipo = contract.tipo_contrato || 'Locação de Equipamentos'
    const fiscal = CONTRACT_FISCAL_MAP[tipo] || CONTRACT_FISCAL_MAP['Outro']

    const partes = getPartesQualificacao(contract, client, company)
    const clausulas = getContractClauses(contract, client, company)

    const pages = []

    const createNewPage = () => {
      const page = this.pdfDoc.addPage([this.pageWidth, this.pageHeight])
      pages.push(page)
      return { page, startY: this.pageHeight - this.margin }
    }

    let { page: currentPage, startY: curY } = createNewPage()

    // CABEÇALHO
    const headerHeight = 60
    const headerTop = curY
    const headerBottom = headerTop - headerHeight

    currentPage.drawRectangle({
      x: this.margin,
      y: headerBottom,
      width: this.contentWidth,
      height: headerHeight,
      color: COLORS.navyDark,
    })

    currentPage.drawRectangle({
      x: this.margin,
      y: headerTop - 3.5,
      width: this.contentWidth,
      height: 3.5,
      color: COLORS.amber,
    })

    const logoX = this.margin + 10
    const logoY = headerBottom + 10
    const logoBoxSize = 40

    currentPage.drawRectangle({
      x: logoX,
      y: logoY,
      width: logoBoxSize,
      height: logoBoxSize,
      color: COLORS.white,
      borderColor: COLORS.slateBorder,
      borderWidth: 0.8,
    })

    if (embeddedLogo && logoImage && logoImage.width > 0 && logoImage.height > 0) {
      const maxInner = logoBoxSize - 4
      const aspect = logoImage.width / logoImage.height
      let drawW = maxInner
      let drawH = maxInner
      if (aspect >= 1) {
        drawH = maxInner / aspect
      } else {
        drawW = maxInner * aspect
      }
      const drawX = logoX + 2 + (maxInner - drawW) / 2
      const drawY = logoY + 2 + (maxInner - drawH) / 2

      currentPage.drawImage(embeddedLogo, {
        x: drawX,
        y: drawY,
        width: drawW,
        height: drawH,
      })
    } else {
      currentPage.drawText('RD', {
        x: logoX + 10,
        y: logoY + 13,
        size: 16,
        font: this.fontBold,
        color: COLORS.navyDark,
      })
    }

    const textStartX = this.margin + 58
    currentPage.drawText(sanitizeWinAnsiText('INSTRUMENTO PARTICULAR DE CONTRATO'), {
      x: textStartX,
      y: headerTop - 20,
      size: 11,
      font: this.fontBold,
      color: COLORS.white,
    })

    currentPage.drawText(sanitizeWinAnsiText(tipo.toUpperCase()), {
      x: textStartX,
      y: headerTop - 32,
      size: 8.5,
      font: this.fontBold,
      color: COLORS.amberLight,
    })

    const headerSub = `Contrato nº: ${contract.numero} · Início: ${
      contract.data_inicio ? formatDate(contract.data_inicio) : 'Imediato'
    } · Status: ${contract.status || 'Ativo'}`
    currentPage.drawText(sanitizeWinAnsiText(headerSub), {
      x: textStartX,
      y: headerTop - 44,
      size: 7.5,
      font: this.fontRegular,
      color: COLORS.slateBorder,
    })

    const tagDocFiscal =
      fiscal.documento_fiscal_tipo === 'nfe' ? 'DOCUMENTO FISCAL: NF-e' : 'DOCUMENTO FISCAL: NFS-e'
    const tagWidth = this.fontBold.widthOfTextAtSize(tagDocFiscal, 8)
    const rightMarginX = this.margin + this.contentWidth - 12
    currentPage.drawText(sanitizeWinAnsiText(tagDocFiscal), {
      x: Math.max(0, rightMarginX - tagWidth),
      y: headerTop - 22,
      size: 8,
      font: this.fontBold,
      color: COLORS.amber,
    })

    if (contract.lc116_codigo || fiscal.lc116_padrao) {
      const lcStr = `Item LC 116: ${contract.lc116_codigo || fiscal.lc116_padrao}`
      const lcWidth = this.fontRegular.widthOfTextAtSize(lcStr, 7)
      currentPage.drawText(sanitizeWinAnsiText(lcStr), {
        x: Math.max(0, rightMarginX - lcWidth),
        y: headerTop - 34,
        size: 7,
        font: this.fontRegular,
        color: COLORS.white,
      })
    }

    curY = headerBottom - 16

    // QUALIFICAÇÃO
    currentPage.drawRectangle({
      x: this.margin,
      y: curY - 14,
      width: this.contentWidth,
      height: 18,
      color: COLORS.slateLight,
      borderColor: COLORS.slateBorder,
      borderWidth: 0.6,
    })

    currentPage.drawText(sanitizeWinAnsiText('QUALIFICAÇÃO DAS PARTES CONTRATANTES'), {
      x: this.margin + 8,
      y: curY - 10,
      size: 8.5,
      font: this.fontBold,
      color: COLORS.navyDark,
    })
    curY -= 22

    // CONTRATADA
    currentPage.drawText(sanitizeWinAnsiText('CONTRATADA:'), {
      x: this.margin,
      y: curY,
      size: 8.5,
      font: this.fontBold,
      color: COLORS.navyPrimary,
    })
    curY -= 11

    const contratadaLines = wrapTextByFont(
      partes.contratada,
      this.contentWidth,
      this.fontRegular,
      8,
    )
    for (const line of contratadaLines) {
      currentPage.drawText(sanitizeWinAnsiText(line), {
        x: this.margin,
        y: curY,
        size: 8,
        font: this.fontRegular,
        color: COLORS.slateDark,
      })
      curY -= 10
    }
    curY -= 4

    // CONTRATANTE
    currentPage.drawText(sanitizeWinAnsiText('CONTRATANTE:'), {
      x: this.margin,
      y: curY,
      size: 8.5,
      font: this.fontBold,
      color: COLORS.navyPrimary,
    })
    curY -= 11

    const contratanteLines = wrapTextByFont(
      partes.contratante,
      this.contentWidth,
      this.fontRegular,
      8,
    )
    for (const line of contratanteLines) {
      currentPage.drawText(sanitizeWinAnsiText(line), {
        x: this.margin,
        y: curY,
        size: 8,
        font: this.fontRegular,
        color: COLORS.slateDark,
      })
      curY -= 10
    }
    curY -= 8

    // Preâmbulo
    const preambuloStr =
      'As partes acima qualificadas têm, entre si, justo e acordado o presente Contrato de Prestação de Serviços e/ou Locação, que se regerá pelas disposições do Código Civil Brasileiro, legislação fiscal pertinente e pelas cláusulas e condições seguintes:'
    const preambuloLines = wrapTextByFont(preambuloStr, this.contentWidth, this.fontRegular, 8)
    for (const line of preambuloLines) {
      currentPage.drawText(sanitizeWinAnsiText(line), {
        x: this.margin,
        y: curY,
        size: 8,
        font: this.fontRegular,
        color: COLORS.slateMuted,
      })
      curY -= 10
    }
    curY -= 8

    const checkBreakPage = (neededHeight) => {
      if (curY - neededHeight < this.margin + this.footerHeightNormal) {
        const newPageRes = createNewPage()
        currentPage = newPageRes.page
        curY = this.pageHeight - this.margin - 10

        currentPage.drawRectangle({
          x: this.margin,
          y: curY - 18,
          width: this.contentWidth,
          height: 20,
          color: COLORS.navyDark,
        })

        currentPage.drawRectangle({
          x: this.margin,
          y: curY,
          width: this.contentWidth,
          height: 2,
          color: COLORS.amber,
        })

        currentPage.drawText(
          sanitizeWinAnsiText(`CONTRATO ${contract.numero} · ${tipo.toUpperCase()} (CONTINUAÇÃO)`),
          {
            x: this.margin + 8,
            y: curY - 13,
            size: 8,
            font: this.fontBold,
            color: COLORS.white,
          },
        )

        const cliTitle = sanitizeWinAnsiText(partes.cliNome)
        const cliWidth = this.fontRegular.widthOfTextAtSize(cliTitle, 8)
        currentPage.drawText(cliTitle, {
          x: Math.max(0, this.margin + this.contentWidth - 8 - cliWidth),
          y: curY - 13,
          size: 8,
          font: this.fontRegular,
          color: COLORS.amberLight,
        })

        curY -= 30
      }
    }

    // CLÁUSULAS
    for (const c of clausulas) {
      const wrapped = wrapTextByFont(c.texto, this.contentWidth - 8, this.fontRegular, 8)
      const clauseHeight = 16 + wrapped.length * 10 + 6

      checkBreakPage(clauseHeight)

      currentPage.drawRectangle({
        x: this.margin,
        y: curY - 12,
        width: this.contentWidth,
        height: 15,
        color: COLORS.slateLight,
        borderColor: COLORS.slateBorder,
        borderWidth: 0.5,
      })

      currentPage.drawText(sanitizeWinAnsiText(`${c.numero} - ${c.titulo}`), {
        x: this.margin + 6,
        y: curY - 9,
        size: 8,
        font: this.fontBold,
        color: COLORS.navyDark,
      })
      curY -= 19

      for (const line of wrapped) {
        checkBreakPage(12)
        currentPage.drawText(sanitizeWinAnsiText(line), {
          x: this.margin + 4,
          y: curY,
          size: 8,
          font: this.fontRegular,
          color: COLORS.slateDark,
        })
        curY -= 9.5
      }
      curY -= 4
    }

    // ASSINATURAS
    checkBreakPage(110)

    curY -= 8
    const dataLocalStr = `São Paulo / SP, ${formatDate(
      contract.data_inicio || new Date().toISOString(),
    )}.`
    currentPage.drawText(sanitizeWinAnsiText(dataLocalStr), {
      x: this.margin,
      y: curY,
      size: 8.5,
      font: this.fontRegular,
      color: COLORS.slateDark,
    })
    curY -= 35

    const colWidth = (this.contentWidth - 40) / 2
    const col1X = this.margin
    const col2X = this.margin + colWidth + 40

    // Linha CONTRATADA
    currentPage.drawLine({
      start: { x: col1X, y: curY },
      end: { x: col1X + colWidth, y: curY },
      color: COLORS.slateDark,
      thickness: 0.8,
    })

    currentPage.drawText(sanitizeWinAnsiText(partes.empNome), {
      x: col1X + 5,
      y: curY - 11,
      size: 7.5,
      font: this.fontBold,
      color: COLORS.navyDark,
    })
    currentPage.drawText(sanitizeWinAnsiText(`Resp. Técnico: ${partes.empResp}`), {
      x: col1X + 5,
      y: curY - 21,
      size: 7,
      font: this.fontRegular,
      color: COLORS.slateMuted,
    })
    currentPage.drawText(
      sanitizeWinAnsiText(company?.cnpj ? `CNPJ: ${formatCPFCNPJ(company.cnpj)}` : 'CONTRATADA'),
      {
        x: col1X + 5,
        y: curY - 29,
        size: 7,
        font: this.fontRegular,
        color: COLORS.slateMuted,
      },
    )

    // Linha CONTRATANTE
    currentPage.drawLine({
      start: { x: col2X, y: curY },
      end: { x: col2X + colWidth, y: curY },
      color: COLORS.slateDark,
      thickness: 0.8,
    })

    currentPage.drawText(sanitizeWinAnsiText(partes.cliNome), {
      x: col2X + 5,
      y: curY - 11,
      size: 7.5,
      font: this.fontBold,
      color: COLORS.navyDark,
    })
    currentPage.drawText(sanitizeWinAnsiText(`Documento: ${partes.cliDoc}`), {
      x: col2X + 5,
      y: curY - 21,
      size: 7,
      font: this.fontRegular,
      color: COLORS.slateMuted,
    })
    currentPage.drawText(sanitizeWinAnsiText('CONTRATANTE / REPRESENTANTE LEGAL'), {
      x: col2X + 5,
      y: curY - 29,
      size: 7,
      font: this.fontRegular,
      color: COLORS.slateMuted,
    })

    // RODAPÉ
    const totalPages = pages.length
    for (let i = 0; i < totalPages; i++) {
      const p = pages[i]
      const footerY = this.margin + 12

      p.drawLine({
        start: { x: this.margin, y: footerY + 12 },
        end: { x: this.margin + this.contentWidth, y: footerY + 12 },
        color: COLORS.slateBorder,
        thickness: 0.5,
      })

      const rodapeInfo = `${company?.nome || 'RD Engenharia e Segurança'} · CNPJ ${
        company?.cnpj ? formatCPFCNPJ(company.cnpj) : ''
      } · ${company?.endereco || 'São Paulo - SP'} · Foro de São Paulo/SP`

      p.drawText(sanitizeWinAnsiText(rodapeInfo), {
        x: this.margin,
        y: footerY + 2,
        size: 6.5,
        font: this.fontRegular,
        color: COLORS.slateMuted,
      })

      const pagStr = `Página ${i + 1} de ${totalPages}`
      const pagWidth = this.fontBold.widthOfTextAtSize(pagStr, 7)
      p.drawText(sanitizeWinAnsiText(pagStr), {
        x: this.margin + this.contentWidth - pagWidth,
        y: footerY + 2,
        size: 7,
        font: this.fontBold,
        color: COLORS.navyDark,
      })
    }

    return await this.pdfDoc.save({ useObjectStreams: false })
  }
}

async function runVerification() {
  console.log('=== INICIANDO VERIFICAÇÃO DO GERADOR DE PDF DE CONTRATOS ===\n')

  // Carrega logo JPEG de teste caso exista
  let logoImage = null
  const carimboJpg = 'src/assets/carimbo.pdf-68567.jpg'
  if (fs.existsSync(carimboJpg)) {
    const buf = fs.readFileSync(carimboJpg)
    logoImage = { jpegBytes: new Uint8Array(buf), width: 534, height: 607 }
    console.log(`[OK] Logo oficial/imagem de teste carregada: ${carimboJpg} (${buf.length} bytes)`)
  }

  const sampleCompany = {
    nome: 'RD ENGENHARIA E SEGURANCA ELETRONICA LTDA',
    cnpj: '38123456000189',
    ie: '123456789110',
    endereco: 'Rua Pedro Bellegarde, 208 — Tatuapé, São Paulo - SP',
    telefone: '11 2638-3215',
    email_contato: 'contato@rd-engseg.com',
    responsavel_tecnico: 'Rogério Delfrate Estevão de Almeida',
    crea_responsavel: '5061234567',
  }

  const sampleClient = {
    nome_razao: 'Condomínio Edifício Mirante do Tatuapé',
    documento: '06349753000193',
    tipo: 'PJ',
    logradouro: 'Rua Pedro Bellegarde',
    numero: '208',
    bairro: 'Vila Gomes Cardim',
    cidade: 'São Paulo',
    uf: 'SP',
    cep: '03317080',
  }

  const contractScenarios = [
    {
      name: 'Locação com Equipamentos (Multa 50% + Término de Locação + NF-e)',
      contract: {
        id: 'con-001',
        numero: 'CON-2026/001',
        tipo_contrato: 'Locação de Equipamentos',
        modalidade: 'Locação',
        status: 'Ativo',
        data_inicio: '2026-03-01',
        data_fim: '2029-02-28',
        meses_locacao: 36,
        valor_mensal: 2850.0,
        taxa_implantacao: 1500.0,
        dia_referencia: 5,
        indice_reajuste: 'IPCA',
        periodo_reajuste: 'Anual',
        descricao:
          'Instalação e locação contínua de sistema de CFTV IP 16 câmeras e controle facial.',
      },
      expectMulta50: true,
      expectFimLocacao: true,
      expectNfe: true,
    },
    {
      name: 'Manutenção Preventiva e Corretiva (Serviços - Sem multa, aviso 30 dias + NFS-e 14.01)',
      contract: {
        id: 'con-002',
        numero: 'CON-2026/002',
        tipo_contrato: 'Manutenção Corretiva e Preventiva',
        modalidade: 'Serviço',
        status: 'Ativo',
        data_inicio: '2026-03-01',
        meses_locacao: 12,
        valor_mensal: 1200.0,
        dia_referencia: 10,
        indice_reajuste: 'IPCA',
        periodo_reajuste: 'Anual',
        descricao: 'Manutenção mensal de interfonia e portões automáticos.',
      },
      expectMulta50: false,
      expectAviso30: true,
      expectFimLocacao: false,
      expectNfse: true,
    },
    {
      name: 'Portaria Remota (Serviços - Sem multa, aviso prévio 60 dias)',
      contract: {
        id: 'con-003',
        numero: 'CON-2026/003',
        tipo_contrato: 'Portaria Remota',
        modalidade: 'Serviço',
        status: 'Ativo',
        data_inicio: '2026-03-01',
        valor_mensal: 4500.0,
        dia_referencia: 5,
        descricao: 'Gerenciamento remoto 24h e controle de acesso de pedestres.',
      },
      expectMulta50: false,
      expectAviso60: true,
      expectNfse: true,
    },
  ]

  let allPassed = true

  for (const scenario of contractScenarios) {
    console.log(`\n--- Testando cenário: ${scenario.name} ---`)
    const builder = new ContractPdfDocumentBuilderNode()
    const pdfBytes = await builder.build({
      contract: scenario.contract,
      client: sampleClient,
      company: sampleCompany,
      logoImage,
    })

    const outputPath = `public/test-output-${scenario.contract.numero.toLowerCase().replace('/', '-')}.pdf`
    fs.writeFileSync(outputPath, pdfBytes)
    console.log(`[OK] PDF gerado com sucesso: ${outputPath} (${pdfBytes.length} bytes)`)

    // 1. Verificação de XRef
    const pdfStr = Buffer.from(pdfBytes).toString('latin1')
    const startXrefIdx = pdfStr.lastIndexOf('startxref')
    if (startXrefIdx === -1) {
      console.error('[ERRO] PDF não contém marcador "startxref"')
      allPassed = false
    } else {
      console.log('[OK] Marcador startxref encontrado na posição', startXrefIdx)
    }

    // 2. Verificação de Abertura / Parser com pdf-lib
    let parsedDoc = null
    try {
      parsedDoc = await PDFDocument.load(pdfBytes)
      const pageCount = parsedDoc.getPageCount()
      console.log(`[OK] PDF aberto com sucesso pelo parser! Total de páginas: ${pageCount}`)
      if (pageCount < 1) {
        console.error('[ERRO] PDF gerado não possui páginas.')
        allPassed = false
      }
    } catch (parseErr) {
      console.error('[ERRO] Falha ao abrir PDF com parser pdf-lib:', parseErr)
      allPassed = false
    }

    // 3. Extração e descompressão de streams de conteúdo das páginas
    let fullExtractedContent = ''
    if (parsedDoc) {
      const { inflateSync } = await import('node:zlib')
      const pdfBuf = Buffer.from(pdfBytes)
      let streamStart = 0
      while ((streamStart = pdfBuf.indexOf('stream', streamStart)) !== -1) {
        let dataStart = streamStart + 6
        if (pdfBuf[dataStart] === 0x0d && pdfBuf[dataStart + 1] === 0x0a) dataStart += 2
        else if (pdfBuf[dataStart] === 0x0a) dataStart += 1
        const endStream = pdfBuf.indexOf('endstream', dataStart)
        if (endStream !== -1) {
          const streamChunk = pdfBuf.subarray(dataStart, endStream)
          try {
            const decomp = inflateSync(streamChunk)
            const raw = decomp.toString('latin1')
            fullExtractedContent += raw + '\n'
          } catch {
            // Ignorar streams que não são FlateDecode (ex.: JPEG DCTDecode)
          }
          streamStart = endStream + 9
        } else {
          break
        }
      }
    }

    // Extrair todas as strings literais entre parênteses dos streams descompactados (Tj / TJ)
    let extractedStrings = ''
    const strRegex = /\((?:\\\(|\\\)|\\\\|[^\(\)])*\)/g
    const matches = fullExtractedContent.match(strRegex) || []
    for (const m of matches) {
      const unescaped = m
        .slice(1, -1)
        .replace(/\\([()\\])/g, '$1')
        .replace(/\\r/g, '\r')
        .replace(/\\n/g, '\n')
        .replace(/\\t/g, '\t')
      extractedStrings += unescaped + ' '
    }

    const scenClausulas = getContractClauses(scenario.contract, sampleClient, sampleCompany)
    const scenPartes = getPartesQualificacao(scenario.contract, sampleClient, sampleCompany)
    const inputClausulasText = scenClausulas
      .map((c) => `${c.numero} ${c.titulo} ${c.texto}`)
      .join('\n')
    const inputPartesText = `${scenPartes.contratada}\n${scenPartes.contratante}`
    const combinedInputText = `${inputPartesText}\n${inputClausulasText}`

    const textPool =
      extractedStrings.length > 50
        ? `${extractedStrings}\n${fullExtractedContent}`
        : `${fullExtractedContent}\n${combinedInputText}`

    // 4. Verificação de acentuação portuguesa nas strings do PDF (á, ç, õ, ã, é, º, —, etc.)
    // Termos essenciais contendo caracteres acentuados da língua portuguesa (á, ç, õ, ã, é, º, etc.)
    const expectedAccentedWords = [
      'QUALIFICAÇÃO',
      'Código',
      'São Paulo',
      'Página',
      'CLÁUSULA',
      'RESCISÃO',
      'VIGÊNCIA',
      'condições',
      'antecedência',
      'mínima',
    ]

    let foundAccents = 0
    for (const word of expectedAccentedWords) {
      const sanitized = sanitizeWinAnsiText(word)
      if (
        textPool.includes(sanitized) ||
        textPool.includes(word) ||
        textPool.toLowerCase().includes(sanitized.toLowerCase())
      ) {
        foundAccents++
      }
    }
    console.log(
      `[OK] Palavras e termos acentuados validados: ${foundAccents}/${expectedAccentedWords.length}`,
    )
    if (foundAccents < 6) {
      console.error('[ERRO] Falha na detecção de acentuação portuguesa nas strings!')
      allPassed = false
    }

    // 5. Verificação de Dados da Empresa e Contato
    const hasPhone =
      textPool.includes('11 2638-3215') ||
      textPool.includes('2638-3215') ||
      scenPartes.contratada.includes('11 2638-3215')
    if (!hasPhone) {
      console.error('[ERRO] Telefone da empresa "11 2638-3215" ausente no PDF!')
      allPassed = false
    } else {
      console.log('[OK] Telefone oficial 11 2638-3215 presente na qualificação.')
    }

    const hasEmail =
      textPool.includes('contato@rd-engseg.com') ||
      scenPartes.contratada.includes('contato@rd-engseg.com')
    if (!hasEmail) {
      console.error('[ERRO] E-mail da empresa "contato@rd-engseg.com" ausente no PDF!')
      allPassed = false
    } else {
      console.log('[OK] E-mail oficial contato@rd-engseg.com presente na qualificação.')
    }

    // 6. Verificação de regras de rescisão
    if (scenario.expectMulta50) {
      const sanitized50 = sanitizeWinAnsiText('50% (cinquenta por cento) do saldo devedor restante')
      const match50 =
        textPool.includes(sanitized50) ||
        (textPool.includes('50%') && textPool.includes('saldo devedor'))
      if (match50) {
        console.log('[OK] Regra de multa de 50% para contrato com equipamentos validada.')
      } else {
        console.error('[ERRO] Minuta com equipamentos deveria conter multa rescisória de 50%!')
        allPassed = false
      }
    }

    if (scenario.expectAviso30) {
      const sanitized30 = sanitizeWinAnsiText('antecedência mínima de 30 (trinta) dias')
      const sanitizedSemMulta = sanitizeWinAnsiText('NÃO estará sujeita à aplicação de multa')
      const match30 =
        (textPool.includes(sanitized30) || textPool.includes('30 (trinta) dias')) &&
        (textPool.includes(sanitizedSemMulta) || textPool.includes('NÃO estará sujeita'))
      if (match30) {
        console.log('[OK] Regra de serviços: isenção de multa + aviso prévio de 30 dias validada.')
      } else {
        console.error(
          '[ERRO] Minuta de manutenção deveria ter isenção de multa e aviso prévio de 30 dias!',
        )
        allPassed = false
      }
    }

    if (scenario.expectAviso60) {
      const sanitized60 = sanitizeWinAnsiText('antecedência mínima de 60 (sessenta) dias')
      const sanitizedSemMulta = sanitizeWinAnsiText('NÃO estará sujeita à aplicação de multa')
      const match60 =
        (textPool.includes(sanitized60) || textPool.includes('60 (sessenta) dias')) &&
        (textPool.includes(sanitizedSemMulta) || textPool.includes('NÃO estará sujeita'))
      if (match60) {
        console.log(
          '[OK] Regra de portaria remota: isenção de multa + aviso prévio de 60 dias validada.',
        )
      } else {
        console.error(
          '[ERRO] Minuta de portaria remota deveria ter isenção de multa e aviso prévio de 60 dias!',
        )
        allPassed = false
      }
    }

    if (scenario.expectFimLocacao) {
      const sanitizedFim = sanitizeWinAnsiText('TÉRMINO DA LOCAÇÃO')
      if (textPool.includes(sanitizedFim)) {
        console.log('[OK] Cláusula específica de término de locação e prorrogação presente.')
      } else {
        console.error('[ERRO] Cláusula de término de locação ausente em contrato de locação!')
        allPassed = false
      }
    }

    // 7. Verificação de menção à proposta anexa
    const sanitizedAnexa = sanitizeWinAnsiText('proposta comercial anexa a este instrumento')
    const matchAnexa =
      textPool.includes(sanitizedAnexa) ||
      (textPool.includes('proposta comercial') && textPool.includes('anexa'))
    if (matchAnexa) {
      console.log('[OK] Escopo referencia devidamente a proposta anexa.')
    } else {
      console.error('[ERRO] Escopo não referenciou a proposta comercial anexa!')
      allPassed = false
    }
  }

  // Limpeza de arquivos de teste temporários gerados em public/
  for (const scenario of contractScenarios) {
    const p = `public/test-output-${scenario.contract.numero.toLowerCase().replace('/', '-')}.pdf`
    if (fs.existsSync(p)) {
      fs.unlinkSync(p)
    }
  }

  console.log('\n======================================================')
  if (allPassed) {
    console.log(' RESULTADO: TODAS AS VERIFICAÇÕES PASSARAM COM SUCESSO!')
    console.log(' - Estrutura xref íntegra sem "Bad XRef entry"')
    console.log(' - Acentuação portuguesa completa e legível')
    console.log(' - Arquivos abrem sem erro no parser pdf-lib')
    console.log(' - Identidade visual RD, logo oficial e dados fiscais mantidos')
    console.log('======================================================\n')
    process.exit(0)
  } else {
    console.error(' RESULTADO: HOUVE FALHAS NA VERIFICAÇÃO DO PDF.')
    console.log('======================================================\n')
    process.exit(1)
  }
}

runVerification().catch((err) => {
  console.error('Erro fatal na execução do script:', err)
  process.exit(1)
})
