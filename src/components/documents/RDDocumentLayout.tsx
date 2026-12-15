import React, { useRef, useState, useEffect, useMemo } from 'react'
import { rdLogoUrl } from '@/assets/logo'
import { rdAssinaturaUrl } from '@/assets/assinatura'
import { resolveCompanyLogoUrl, handleCompanyLogoError } from '@/lib/companyLogo'
import {
  CustomerModel,
  QuoteModel,
  QuoteItemModel,
  ProposalModel,
  ContractModel,
  CompanySettingsModel,
  DocTemplateModel,
  calculateLocacaoPricing,
  ClientAddressModel,
} from '@/types/erp'
import pb from '@/lib/pocketbase/client'
import { formatCurrency, formatDate, formatCPFCNPJ, formatPhone, formatCEP } from '@/lib/formatters'
import { calculateProposalTotals } from '@/lib/proposalDiscounts'
import { formatProposalNumberDisplay } from '@/services/proposalNumberService'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { SafeProductImage } from '@/components/products/SafeProductImage'
import {
  Printer,
  ArrowLeft,
  Mail,
  Phone,
  Globe,
  Instagram,
  Facebook,
  Calendar,
  CreditCard,
  Building,
  CheckCircle2,
  FileText,
  ShieldCheck,
  UserCheck,
  QrCode,
  MapPin,
} from 'lucide-react'

export interface RDDocumentLayoutProps {
  type?: 'orcamento' | 'proposta' | 'contrato'
  documentNumber: string
  title: string
  client: CustomerModel | null
  items?: QuoteItemModel[]
  quote?: QuoteModel | null
  proposal?: ProposalModel | null
  contract?: ContractModel | null
  company: CompanySettingsModel | null
  template?: DocTemplateModel | null
  includeCover?: boolean
  coverModel?: string
  customNotes?: string
  customWarranty?: string
  customPayment?: string
  selectedMeiosPagamento?: string[]
  formaPagamentoTipo?: string
  formaPagamentoDetalhe?: string
  contatoAosCuidados?: string
  prazoExecucao?: string
  prazosAgrupamento?: 'ambiente' | 'sistema'
  prazosPorGrupo?: Array<{ nome: string; prazo: string; dias?: number }>
  ocultarValoresServicos?: boolean
  onOcultarValoresServicosChange?: (checked: boolean) => void
  enderecoExecucao?: ClientAddressModel | null
  onBack?: () => void
}

export default function RDDocumentLayout({
  documentNumber: rawDocumentNumber,
  title,
  client,
  items = [],
  quote,
  proposal,
  company,
  template,
  customNotes,
  customWarranty,
  customPayment,
  selectedMeiosPagamento,
  formaPagamentoTipo,
  formaPagamentoDetalhe,
  contatoAosCuidados,
  prazoExecucao,
  prazosAgrupamento: propPrazosAgrupamento,
  prazosPorGrupo: propPrazosPorGrupo,
  ocultarValoresServicos,
  onOcultarValoresServicosChange,
  enderecoExecucao: propEnderecoExecucao,
  onBack,
}: RDDocumentLayoutProps) {
  const printRef = useRef<HTMLDivElement>(null)
  const [resolvedExecutionAddress, setResolvedExecutionAddress] =
    useState<ClientAddressModel | null>(
      propEnderecoExecucao ||
        (proposal?.expand as any)?.endereco_execucao ||
        (quote?.expand as any)?.endereco_execucao ||
        null,
    )

  useEffect(() => {
    if (propEnderecoExecucao) {
      setResolvedExecutionAddress(propEnderecoExecucao)
      return
    }

    const fromExpand =
      (proposal?.expand as any)?.endereco_execucao ||
      (quote?.expand as any)?.endereco_execucao ||
      null
    if (fromExpand) {
      setResolvedExecutionAddress(fromExpand)
      return
    }

    const addressId =
      proposal?.endereco_execucao ||
      quote?.endereco_execucao ||
      (proposal?.expand as any)?.orcamento_origem?.endereco_execucao ||
      null

    if (addressId && typeof addressId === 'string') {
      let isMounted = true
      pb.collection('client_addresses')
        .getOne<ClientAddressModel>(addressId)
        .then((addr) => {
          if (isMounted) setResolvedExecutionAddress(addr)
        })
        .catch(() => {
          /* ignore */
        })
      return () => {
        isMounted = false
      }
    } else {
      setResolvedExecutionAddress(null)
    }
  }, [
    propEnderecoExecucao,
    proposal?.endereco_execucao,
    quote?.endereco_execucao,
    (proposal?.expand as any)?.endereco_execucao,
    (quote?.expand as any)?.endereco_execucao,
    (proposal?.expand as any)?.orcamento_origem,
  ])

  const executionAddress = resolvedExecutionAddress
  const documentNumber = formatProposalNumberDisplay(rawDocumentNumber)

  const handlePrint = () => {
    window.print()
  }

  // Separar itens por produtos e serviços
  const produtos = items.filter(
    (i) => i.tipo_item === 'produto' || i.expand?.produto?.tipo === 'Produto',
  )
  const servicos = items.filter(
    (i) => i.tipo_item === 'servico' || i.expand?.produto?.tipo === 'Serviço',
  )

  const totalProdutos = produtos.reduce((acc, it) => acc + (it.subtotal || 0), 0)
  const totalServicos = servicos.reduce((acc, it) => acc + (it.subtotal || 0), 0)

  // Agrupamento por Ambiente (Fases do Projeto)
  // Cada ambiente representa uma seção independente com seus subtotais de produtos,
  // serviços e total daquele ambiente, mesmo que os itens não possuam sistema vinculado.
  interface SistemaGroup {
    nome: string
    itens: QuoteItemModel[]
    servicos: QuoteItemModel[]
    produtos: QuoteItemModel[]
    subtotal: number
  }

  interface AmbienteGroup {
    nome: string
    itens: QuoteItemModel[]
    servicos: QuoteItemModel[]
    produtos: QuoteItemModel[]
    subtotal: number
    subtotalServicos: number
    subtotalProdutos: number
    sistemas: SistemaGroup[]
  }

  const ambientesAgrupados = useMemo<AmbienteGroup[]>(() => {
    const map = new Map<string, QuoteItemModel[]>()
    const ordem: string[] = []

    items.forEach((it) => {
      const ambNome = (it.ambiente && it.ambiente.trim()) || 'Geral'
      if (!map.has(ambNome)) {
        map.set(ambNome, [])
        ordem.push(ambNome)
      }
      map.get(ambNome)!.push(it)
    })

    return ordem.map((nome) => {
      const itList = map.get(nome) || []
      const srvs = itList.filter(
        (i) => i.tipo_item === 'servico' || i.expand?.produto?.tipo === 'Serviço',
      )
      const prods = itList.filter(
        (i) => i.tipo_item === 'produto' || i.expand?.produto?.tipo === 'Produto',
      )
      const subSrv = srvs.reduce((acc, i) => acc + (i.subtotal || i.preco_unitario || 0), 0)
      const subProd = prods.reduce((acc, i) => acc + (i.subtotal || i.preco_unitario || 0), 0)
      const subTotal = itList.reduce((acc, i) => acc + (i.subtotal || i.preco_unitario || 0), 0)

      // Subgrupos por sistema dentro do ambiente (quando houver)
      const sysMap = new Map<string, QuoteItemModel[]>()
      const sysOrder: string[] = []
      itList.forEach((it) => {
        const sysNome = (it.sistema_nome || it.grupo_nome || '').trim()
        const chave = sysNome || ''
        if (!sysMap.has(chave)) {
          sysMap.set(chave, [])
          sysOrder.push(chave)
        }
        sysMap.get(chave)!.push(it)
      })

      const sistemas: SistemaGroup[] = sysOrder.map((sysNome) => {
        const sItens = sysMap.get(sysNome) || []
        const sSrvs = sItens.filter(
          (i) => i.tipo_item === 'servico' || i.expand?.produto?.tipo === 'Serviço',
        )
        const sProds = sItens.filter(
          (i) => i.tipo_item === 'produto' || i.expand?.produto?.tipo === 'Produto',
        )
        const sSub = sItens.reduce((acc, i) => acc + (i.subtotal || i.preco_unitario || 0), 0)
        return {
          nome: sysNome,
          itens: sItens,
          servicos: sSrvs,
          produtos: sProds,
          subtotal: sSub,
        }
      })

      return {
        nome,
        itens: itList,
        servicos: srvs,
        produtos: prods,
        subtotal: subTotal,
        subtotalServicos: subSrv,
        subtotalProdutos: subProd,
        sistemas,
      }
    })
  }, [items])

  // Descontos de Serviços e Materiais
  const discountsCalculated = calculateProposalTotals(totalServicos, totalProdutos, {
    desconto_servicos_valor:
      Number(proposal?.desconto_servicos_valor ?? (quote as any)?.desconto_servicos_valor) || 0,
    desconto_servicos_tipo:
      (proposal?.desconto_servicos_tipo ?? (quote as any)?.desconto_servicos_tipo) || 'percentual',
    desconto_materiais_valor:
      Number(proposal?.desconto_materiais_valor ?? (quote as any)?.desconto_materiais_valor) || 0,
    desconto_materiais_tipo:
      (proposal?.desconto_materiais_tipo ?? (quote as any)?.desconto_materiais_tipo) ||
      'percentual',
  })

  const descServicosValor =
    Number(proposal?.desconto_servicos_valor ?? (quote as any)?.desconto_servicos_valor) || 0
  const descServicosTipo =
    (proposal?.desconto_servicos_tipo ?? (quote as any)?.desconto_servicos_tipo) || 'percentual'
  const descMateriaisValor =
    Number(proposal?.desconto_materiais_valor ?? (quote as any)?.desconto_materiais_valor) || 0
  const descMateriaisTipo =
    (proposal?.desconto_materiais_tipo ?? (quote as any)?.desconto_materiais_tipo) || 'percentual'

  const hasDescontoServicos = discountsCalculated.descontoServicosCalculado > 0
  const hasDescontoMateriais = discountsCalculated.descontoMateriaisCalculado > 0
  const hasDescontos = hasDescontoServicos || hasDescontoMateriais

  const totalGeral =
    proposal?.valor || discountsCalculated.totalGeral || totalProdutos + totalServicos || 0

  // Item 3: Opção de ocultar valores por serviço no documento / impressão
  const [localOcultarServicos, setLocalOcultarServicos] = useState<boolean>(() => {
    return Boolean(
      ocultarValoresServicos ??
      proposal?.ocultar_valores_servicos ??
      quote?.ocultar_valores_servicos ??
      false,
    )
  })

  useEffect(() => {
    const resolved = Boolean(
      ocultarValoresServicos ??
      proposal?.ocultar_valores_servicos ??
      quote?.ocultar_valores_servicos ??
      false,
    )
    setLocalOcultarServicos(resolved)
  }, [ocultarValoresServicos, proposal?.ocultar_valores_servicos, quote?.ocultar_valores_servicos])

  const deveOcultarValoresServicos = localOcultarServicos

  // Resolução da Versão do Documento (Ex: "PRO-124 · ver 1.1")
  const versaoDoc = proposal?.versao || quote?.versao || ''
  const versaoExibicao =
    versaoDoc && versaoDoc !== '1.0' && versaoDoc !== '1'
      ? `ver ${versaoDoc}`
      : versaoDoc === '1.0'
        ? 'ver 1.0'
        : ''

  // Identificação e Dados Completos da Empresa (RD ENGENHARIA E SEGURANÇA LTDA)
  // Valores padrão com fallback robusto para garantir que os dados da empresa NUNCA sumam,
  // mesmo se o cadastro da empresa não tiver carregado ou se campos individuais vierem vazios.
  const DEFAULT_EMPRESA_RAZAO = 'RD ENGENHARIA E SEGURANÇA LTDA'
  const DEFAULT_EMPRESA_CNPJ = '34.324.237/0001-40'
  const DEFAULT_EMPRESA_ENDERECO =
    'Rua Antônio de Souza Campos, 22 - Sala 03, Vila Matilde - São Paulo/SP - CEP: 03511-010'
  const DEFAULT_EMPRESA_TELEFONE = '11 2638-3215'
  const DEFAULT_EMPRESA_EMAIL = 'contato@rd-engseg.com'

  const empresaRazao = company?.nome?.trim() || DEFAULT_EMPRESA_RAZAO
  const empresaFantasia = 'RD Engenharia e Segurança'
  const empresaCnpj = company?.cnpj?.trim() || DEFAULT_EMPRESA_CNPJ
  const empresaEndereco = company?.endereco?.trim() || DEFAULT_EMPRESA_ENDERECO
  const empresaTelefone = company?.telefone?.trim() || DEFAULT_EMPRESA_TELEFONE
  const empresaWhatsapp = company?.telefone?.trim() || DEFAULT_EMPRESA_TELEFONE
  const empresaEmail = company?.email_contato?.trim() || DEFAULT_EMPRESA_EMAIL
  const empresaSlogan = company?.slogan?.trim() || 'Experiência em segurança'
  const empresaLogo = resolveCompanyLogoUrl(company?.logo_url)
  // Assinatura oficial: se explicitamente vazia string "none" oculta; caso contrário usa o configurado na empresa ou fallback no asset oficial rdAssinaturaUrl
  const empresaAssinatura =
    company?.assinatura_url?.trim() === 'none'
      ? ''
      : company?.assinatura_url?.trim() || rdAssinaturaUrl
  const empresaSite = 'rd-engseg.com'
  const empresaRedes = '@rdengseg'
  const chavePix = company?.chave_pix || '34.324.237/0001-40'
  const dadosBancarios =
    company?.dados_bancarios ||
    'Banco Itaú (341) | Agência: 0765 | Conta Corrente: 38017-5 | Titular: RD ENGENHARIA E SEGURANÇA LTDA'

  const responsavelNome =
    company?.responsavel_tecnico || template?.responsavel_nome || 'Rogério Del Frate'
  const responsavelCrea =
    company?.crea_responsavel || template?.responsavel_crea || 'CREASP - 5061347568'

  // Data de Emissão Formatada
  const rawDate = quote?.data_emissao || proposal?.data || new Date().toISOString()
  const dataEmissaoFormatada = formatDate(rawDate)

  // Validade da Proposta
  const rawValidade = quote?.validade || proposal?.validade
  const dataValidadeFormatada = rawValidade ? formatDate(rawValidade) : ''

  // Aos cuidados de
  const aosCuidadosNome =
    contatoAosCuidados ||
    proposal?.contato_aos_cuidados ||
    quote?.contato_aos_cuidados ||
    client?.contato_nome ||
    ''

  // Descrição do Projeto / Assunto
  const descricaoProjeto =
    title || proposal?.descricao || quote?.ambiente || 'Ampliação do sistema de CFTV'

  // Descrição / Escopo específico deste projeto ou proposta (Informações Básicas / Escopo Técnico)
  const escopoDescricao =
    (customNotes && customNotes !== company?.texto_padrao_observacoes ? customNotes : '') ||
    proposal?.descricao ||
    quote?.ambiente ||
    (proposal?.observacoes_padrao_texto &&
    proposal.observacoes_padrao_texto !== company?.texto_padrao_observacoes
      ? proposal.observacoes_padrao_texto
      : '') ||
    (quote?.observacoes && quote.observacoes !== company?.texto_padrao_observacoes
      ? quote.observacoes
      : '') ||
    ''

  // Observações Gerais das Configurações da Empresa (Diárias, Km, prazos, condições gerais)
  // Conforme solicitação do usuário: a fonte da verdade é SEMPRE o texto vigente salvo
  // nas Configurações da Empresa (company_settings.texto_padrao_observacoes).
  const observacoesGeraisEmpresa =
    company?.texto_padrao_observacoes || template?.observacoes_gerais || ''

  // Prazo de Execução: campo editável pela proposta + texto fixo "Início: A combinar"
  // Suporte a agrupamento por Ambiente ou Sistema com soma total dos prazos
  const prazosAgrupamentoResolvido = (propPrazosAgrupamento ||
    proposal?.prazos_agrupamento ||
    (quote as any)?.prazos_agrupamento ||
    'ambiente') as 'ambiente' | 'sistema'

  const prazosPorGrupoResolvidos = (propPrazosPorGrupo ||
    proposal?.prazos_por_grupo ||
    (quote as any)?.prazos_por_grupo ||
    null) as Array<{ nome: string; prazo: string; dias?: number }> | null

  // Itens válidos com prazo preenchido
  const prazosGruposValidos = useMemo(() => {
    if (!Array.isArray(prazosPorGrupoResolvidos)) return []
    return prazosPorGrupoResolvidos.filter(
      (g) => g && g.nome && String(g.prazo || '').trim() !== '',
    )
  }, [prazosPorGrupoResolvidos])

  // Cálculo da soma total caso haja grupos informados
  const prazoTotalSomaInfo = useMemo(() => {
    if (prazosGruposValidos.length === 0) return null
    // Somar dias quando informados numericamente
    const temNumerico = prazosGruposValidos.every(
      (g) => typeof g.dias === 'number' && !isNaN(g.dias) && g.dias > 0,
    )
    if (temNumerico) {
      const soma = prazosGruposValidos.reduce((acc, g) => acc + (g.dias || 0), 0)
      return `${soma} ${soma === 1 ? 'dia útil' : 'dias úteis'}`
    }
    // Tenta extrair número de dias do texto de cada grupo se não tiver dias explícito
    let somaDiasExtraidos = 0
    let todosExtraiveis = true
    for (const g of prazosGruposValidos) {
      const match = String(g.prazo || '').match(/(\d+)/)
      if (match) {
        somaDiasExtraidos += parseInt(match[1], 10)
      } else {
        todosExtraiveis = false
        break
      }
    }
    if (todosExtraiveis && somaDiasExtraidos > 0) {
      return `${somaDiasExtraidos} ${somaDiasExtraidos === 1 ? 'dia útil' : 'dias úteis'}`
    }
    // Fallback: junta os textos dos prazos se não forem exclusivamente numéricos
    return prazosGruposValidos.map((g) => g.prazo).join(' + ')
  }, [prazosGruposValidos])

  const prazoExecucaoResolvido =
    (prazosGruposValidos.length > 0 && prazoTotalSomaInfo) ||
    prazoExecucao ||
    proposal?.prazo_execucao ||
    quote?.prazo_execucao ||
    ''

  // Meios de Pagamento Selecionados
  const meiosResolvidos = selectedMeiosPagamento ||
    proposal?.meios_pagamento ||
    quote?.meios_pagamento || ['Boleto Bancário', 'Transferência Bancária / TED', 'PIX']

  // Frete: apenas demonstrativo no quadro de valores (proposal.valor já o inclui).
  // Igual ao PDF do WhatsApp: linha só quando existe valor (> 0).
  const freteValorResolvido = Number(proposal?.frete) || 0

  // Forma de Pagamento e Detalhe
  const rawFormaTipo =
    formaPagamentoTipo ||
    proposal?.forma_pagamento_tipo ||
    quote?.forma_pagamento_tipo ||
    '50% Sinal + 50% ao Término'

  const formaTipoResolvida = (() => {
    if (rawFormaTipo === 'a_vista' || rawFormaTipo.toLowerCase() === 'a_vista') return 'À Vista'
    if (rawFormaTipo === 'faturado') return 'Faturado _____ dias'
    if (rawFormaTipo === 'parcelas' || rawFormaTipo === 'parcelado') return 'Parcelas _____'
    if (rawFormaTipo === '50_50' || rawFormaTipo === 'sinal_50') return '50% Sinal + 50% ao Término'
    return rawFormaTipo
  })()

  const formaDetalheResolvido =
    formaPagamentoDetalhe ||
    proposal?.forma_pagamento_detalhe ||
    quote?.forma_pagamento_detalhe ||
    ''

  // Montagem do texto legível das Condições de Pagamento
  const renderCondicoesPagamento = () => {
    if (formaTipoResolvida === 'À Vista') {
      return {
        titulo: 'À Vista',
        descricao:
          'Pagamento único com vencimento na conclusão, entrega técnica e aprovação dos serviços.',
        badge: 'À Vista',
        isLocacao: false,
      }
    }
    if (formaTipoResolvida === 'Faturado _____ dias') {
      const dias = formaDetalheResolvido || '30'
      return {
        titulo: `Faturado para ${dias} dias`,
        descricao: `Faturamento corporativo para liquidação em ${dias} dias após aceite formal da proposta e emissão da NF.`,
        badge: `${dias} dias`,
        isLocacao: false,
      }
    }
    if (formaTipoResolvida === 'Parcelas _____') {
      const parcelas = formaDetalheResolvido || '3x'
      const matchN = parcelas.match(/(\d+)/)
      const nParc = matchN ? parseInt(matchN[1], 10) : 3
      const valorParc = nParc > 0 ? Math.round((totalGeral / nParc) * 100) / 100 : totalGeral
      return {
        titulo: `Parcelado em ${parcelas}`,
        descricao: `Pagamento parcelado em ${nParc} parcelas mensais de ${formatCurrency(valorParc)} a cada 30 dias após o aceite formal.`,
        badge: parcelas,
        isLocacao: false,
      }
    }
    if (formaTipoResolvida === '50% Sinal + 50% ao Término') {
      return {
        titulo: '50% Sinal + 50% Conclusão',
        descricao:
          '50% de entrada no aceite da proposta (mobilização de materiais e equipe) e saldo de 50% na conclusão e entrega técnica.',
        badge: '50% + 50%',
        isLocacao: false,
      }
    }
    if (formaTipoResolvida.startsWith('Sinal') || formaTipoResolvida.includes('Sinal')) {
      let desc = formaDetalheResolvido
      // Se tiver parâmetros estruturados ou texto livre
      const matchPct = formaDetalheResolvido.match(/(\d{1,2})\s*%/)
      const matchParc = formaDetalheResolvido.match(/(\d+)\s*(?:x|vezes|parcelas?)/i)
      if (matchPct && matchParc) {
        const pct = parseInt(matchPct[1], 10)
        const nParc = parseInt(matchParc[1], 10)
        const valorSinal = Math.round(totalGeral * (pct / 100) * 100) / 100
        const valorRestante = totalGeral - valorSinal
        const valorParc = nParc > 0 ? Math.round((valorRestante / nParc) * 100) / 100 : 0
        desc = `Sinal de ${pct}% (${formatCurrency(valorSinal)}) no aceite formal da proposta + ${nParc} parcelas mensais de ${formatCurrency(valorParc)} a cada 30 dias.`
      } else if (!desc) {
        desc =
          'Sinal de 30% na confirmação e saldo em 3 parcelas sucessivas com vencimentos a cada 30 dias.'
      }

      return {
        titulo: 'Sinal + Parcelas',
        descricao: desc,
        badge: 'Sinal + Parcelas',
        isLocacao: false,
      }
    }
    if (formaTipoResolvida.startsWith('Locação') || formaTipoResolvida.includes('Locação')) {
      const meses = parseInt(formaDetalheResolvido || '36', 10)
      const loc = calculateLocacaoPricing({
        custoMateriais: totalProdutos,
        markup: 1.35,
        valorServicos: totalServicos,
        mesesContrato: meses,
      })
      return {
        titulo: `Locação Operacional de Equipamentos (${meses} meses)`,
        descricao: `Contrato de locação com manutenção e garantia durante toda a vigência. Taxa de implantação refere-se à infraestrutura e instalação inicial; mensalidades cobrem o comodato/locação e amortização dos equipamentos.`,
        taxaImplantacao: loc.taxaImplantacao,
        mensalidadeLocacao: loc.mensalidadeLocacao,
        meses,
        isLocacao: true,
      }
    }
    return {
      titulo: 'Condição Negociada',
      descricao:
        customPayment ||
        proposal?.condicoes_pagamento_texto ||
        'Conforme negociação e alinhamento comercial prévio.',
      badge: 'Personalizado',
      isLocacao: false,
    }
  }

  const condicaoInfo = renderCondicoesPagamento()

  // Garantia: Conforme solicitação do usuário, busca sempre a versão vigente das Configurações
  // (company.texto_padrao_garantia). Se o usuário preencheu uma garantia específica digitada nesta
  // proposta (diferente da padrão), essa tem precedência.
  const garantiaTexto =
    (customWarranty && customWarranty.trim() && customWarranty !== company?.texto_padrao_garantia
      ? customWarranty
      : '') ||
    (proposal?.condicoes_garantia_texto &&
    proposal.condicoes_garantia_texto.trim() &&
    proposal.condicoes_garantia_texto !== company?.texto_padrao_garantia
      ? proposal.condicoes_garantia_texto
      : '') ||
    company?.texto_padrao_garantia ||
    template?.condicoes_garantia ||
    'Garantia total de 12 (doze) meses para equipamentos, contra defeitos e/ou vícios de fabricação, contados a partir da entrega da obra. Para serviços, a garantia é de 90 dias, a contar da entrega da obra.'

  return (
    <div className="bg-slate-200/70 min-h-screen py-4 sm:py-8 px-2 sm:px-4 text-slate-800 font-sans print:bg-white print:min-h-0 print:p-0">
      {/* Barra de Ações Superior (oculta na impressão) */}
      <div className="max-w-4xl mx-auto mb-4 flex items-center justify-between print:hidden">
        <div className="flex items-center gap-2">
          {onBack && (
            <Button
              variant="outline"
              size="sm"
              onClick={onBack}
              className="text-xs h-8 bg-white border-slate-300 hover:bg-slate-100 shadow-2xs"
            >
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5 text-slate-600" /> Voltar
            </Button>
          )}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Documento:
            </span>
            <span className="font-mono text-blue-950 bg-blue-100/80 border border-blue-200/80 px-2.5 py-0.5 rounded text-xs font-bold flex items-center gap-1.5">
              <span>{documentNumber}</span>
              {versaoExibicao && (
                <span className="text-[10px] bg-blue-900 text-amber-300 px-1.5 py-0.2 rounded font-sans font-bold">
                  {versaoExibicao}
                </span>
              )}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Toggle de ocultar valores de serviço na barra superior de visualização impressa */}
          <div className="flex items-center gap-2 bg-white px-2.5 py-1 rounded-md border border-slate-300 shadow-2xs">
            <Switch
              id="rd-doc-ocultar-servicos"
              checked={localOcultarServicos}
              onCheckedChange={(checked) => {
                setLocalOcultarServicos(checked)
                onOcultarValoresServicosChange?.(checked)
              }}
              className="data-[state=checked]:bg-blue-900 h-4 w-7"
            />
            <Label
              htmlFor="rd-doc-ocultar-servicos"
              className="text-xs font-bold text-slate-700 cursor-pointer select-none whitespace-nowrap"
              title="Ocultar os preços unitários e subtotais dos serviços na impressão"
            >
              Ocultar valores de serviço
            </Label>
          </div>

          <Button
            size="sm"
            onClick={handlePrint}
            className="bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold h-8 shadow-sm transition-all"
          >
            <Printer className="mr-1.5 h-3.5 w-3.5" /> Imprimir / Salvar PDF
          </Button>
        </div>
      </div>

      {/* DOCUMENTO PRINCIPAL (Estilo Executivo RD - A4 Fiel ao Modelo Impresso) */}
      <div
        ref={printRef}
        className="max-w-4xl mx-auto bg-white text-slate-900 shadow-xl border border-slate-200/80 rounded-sm p-6 sm:p-10 print:p-0 print:border-0 print:shadow-none print:max-w-none print:m-0"
        style={{
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
          color: '#0f172a',
          lineHeight: '1.45',
        }}
      >
        {/* ======================================================== */}
        {/* 1. CABEÇALHO INSTITUCIONAL AZUL CORPORATIVO + ÂMBAR      */}
        {/* Logo RD proporcional no canto esquerdo, sem dados da     */}
        {/* empresa aqui (vão no rodapé conforme regra do usuário)   */}
        {/* ======================================================== */}
        <div className="rounded-lg overflow-hidden border border-blue-950/20 shadow-sm mb-6 print:rounded-none print:shadow-none print:border-b print:border-t-0 print:border-l-0 print:border-r-0 print:border-blue-950 page-break-inside-avoid">
          {/* Top Bar em Azul Corporativo com Linha de Destaque Âmbar */}
          <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-slate-900 text-white px-5 sm:px-6 py-4 relative">
            {/* Faixa decorativa em Âmbar */}
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600" />

            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-1">
              {/* Lado Esquerdo: Logo RD proporcional e título institucional */}
              <div className="flex items-center gap-3.5">
                <div className="h-11 w-11 sm:h-12 sm:w-12 bg-white rounded-md p-1 shadow-xs flex items-center justify-center shrink-0">
                  <img
                    src={empresaLogo}
                    alt="RD Engenharia e Segurança"
                    className="max-h-full max-w-full object-contain"
                    onError={handleCompanyLogoError}
                  />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] sm:text-[11px] font-black tracking-widest text-amber-400 uppercase">
                      RD ENGENHARIA E SEGURANÇA
                    </span>
                    <span className="hidden sm:inline-block h-1 w-1 rounded-full bg-amber-400" />
                    <span className="hidden sm:inline-block text-[10px] text-blue-200 font-medium">
                      {empresaSlogan}
                    </span>
                  </div>
                  <h1 className="text-base sm:text-lg font-black tracking-tight text-white uppercase mt-0.5">
                    PROPOSTA COMERCIAL
                  </h1>
                </div>
              </div>

              {/* Lado Direito: Número do documento e datas com badge executivo */}
              <div className="flex sm:flex-col items-end justify-between sm:justify-center w-full sm:w-auto border-t sm:border-t-0 border-blue-800/60 pt-2 sm:pt-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-blue-200 uppercase font-semibold">Nº:</span>
                  <span className="font-mono text-xs sm:text-sm font-black text-amber-400 bg-blue-950/80 px-2 py-0.5 rounded border border-blue-800 flex items-center gap-1.5">
                    <span>{documentNumber}</span>
                    {versaoExibicao && (
                      <span className="text-[10px] font-sans font-bold text-blue-950 bg-amber-400 px-1 py-0.2 rounded">
                        {versaoExibicao}
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-blue-100 font-medium mt-1">
                  <div className="flex items-center gap-1">
                    <Calendar className="h-3 w-3 text-amber-400" />
                    <span>Emissão: {dataEmissaoFormatada}</span>
                  </div>
                  {dataValidadeFormatada && (
                    <span className="text-blue-300 text-[10px]">
                      • Validade: {dataValidadeFormatada}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Faixa Inferior de Assunto / Descrição do Projeto */}
          <div className="bg-slate-50 border-t border-slate-200 px-5 sm:px-6 py-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-blue-950 bg-blue-100/70 border border-blue-200 px-2 py-0.5 rounded">
                Assunto
              </span>
              <span className="text-xs sm:text-sm font-bold text-slate-900 tracking-tight">
                {descricaoProjeto}
              </span>
            </div>
            <span className="hidden md:inline-block text-[10px] text-slate-500 font-medium">
              Engenharia & Soluções em Segurança Eletrônica
            </span>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 2. DADOS DO CLIENTE & AOS CUIDADOS DE                    */}
        {/* Com "Aos cuidados de: [Nome]" em destaque conforme regra */}
        {/* ======================================================== */}
        <div className="mb-6 rounded-lg border border-slate-200 bg-gradient-to-b from-white to-slate-50/50 p-4 sm:p-5 shadow-2xs page-break-inside-avoid">
          <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-200">
            <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-blue-950">
              <UserCheck className="h-3.5 w-3.5 text-amber-500" />
              <span>Dados do Cliente / Destinatário</span>
            </div>
            {client?.documento && (
              <span className="text-[11px] font-mono font-semibold text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded">
                CNPJ/CPF: {formatCPFCNPJ(client.documento)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {/* Coluna 1: Razão Social e Endereço */}
            <div className="space-y-1">
              <div className="text-sm font-black text-slate-900 leading-tight">
                {client?.nome_razao || 'Cliente Destinatário Não Informado'}
              </div>

              {client?.nome_fantasia && client.nome_fantasia !== client.nome_razao && (
                <div className="text-xs font-semibold text-slate-600">
                  Nome Fantasia: {client.nome_fantasia}
                </div>
              )}

              <div className="text-slate-600 leading-relaxed text-[11px] pt-1">
                {client?.logradouro ? (
                  <div>
                    {client.logradouro}
                    {client.numero ? `, ${client.numero}` : ''}
                    {client.complemento ? ` - ${client.complemento}` : ''}
                  </div>
                ) : null}
                {(client?.bairro || client?.cidade || client?.uf) && (
                  <div>
                    {client.bairro ? `${client.bairro}, ` : ''}
                    {client.cidade || ''}
                    {client.uf ? ` - ${client.uf}` : ''}
                  </div>
                )}
                {client?.cep && <div>CEP: {formatCEP(client.cep)}</div>}
              </div>
            </div>

            {/* Coluna 2: Contatos do Cliente */}
            <div className="space-y-1.5 md:border-l md:border-slate-200 md:pl-4 text-slate-700">
              {client?.email && (
                <div className="flex items-center gap-2">
                  <Mail className="h-3.5 w-3.5 text-blue-900 shrink-0" />
                  <span className="font-medium">{client.email}</span>
                </div>
              )}
              {client?.telefone && (
                <div className="flex items-center gap-2">
                  <Phone className="h-3.5 w-3.5 text-blue-900 shrink-0" />
                  <span className="font-medium">{formatPhone(client.telefone)}</span>
                </div>
              )}
              {client?.inscricao_estadual && (
                <div className="text-[11px] text-slate-500 font-mono">
                  Inscrição Estadual: {client.inscricao_estadual}
                </div>
              )}
            </div>
          </div>

          {/* Destaque para "Aos cuidados de: [Nome]" conforme regra literal */}
          {aosCuidadosNome && (
            <div className="mt-3 pt-3 border-t border-slate-200/80 flex items-center gap-2 text-xs">
              <span className="text-slate-500 font-medium">Aos cuidados de:</span>
              <span className="font-black text-blue-950 bg-amber-50 border border-amber-200 text-amber-950 px-2.5 py-0.5 rounded-sm">
                {aosCuidadosNome}
              </span>
            </div>
          )}

          {/* Local de Execução da Atividade / Unidade Selecionada (Destaque Âmbar) */}
          {executionAddress && (
            <div className="mt-3 p-3 rounded-md bg-amber-50/70 border border-amber-200 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase text-amber-900 flex items-center gap-1.5 mb-1">
                    <MapPin className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    <span>Local de Execução:</span>{' '}
                    <span className="text-slate-900 font-black">
                      {executionAddress.nome_unidade || 'Unidade de Atendimento'}
                    </span>
                  </div>
                  <div className="text-slate-700 text-[11px] leading-relaxed">
                    {executionAddress.logradouro ? (
                      <div>
                        {executionAddress.logradouro}
                        {executionAddress.numero ? `, ${executionAddress.numero}` : ', s/n'}
                        {executionAddress.complemento ? ` (${executionAddress.complemento})` : ''}
                      </div>
                    ) : null}
                    {(executionAddress.bairro ||
                      executionAddress.cidade ||
                      executionAddress.uf) && (
                      <div>
                        {executionAddress.bairro ? `${executionAddress.bairro}, ` : ''}
                        {executionAddress.cidade || ''}
                        {executionAddress.uf ? `/${executionAddress.uf}` : ''}
                      </div>
                    )}
                    {executionAddress.cep && <div>CEP: {formatCEP(executionAddress.cep)}</div>}
                  </div>
                </div>

                <div className="space-y-1 md:border-l md:border-amber-200 md:pl-3 text-[11px] text-slate-700 flex flex-col justify-center">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-900 mb-0.5">
                    Contato no Local
                  </div>
                  {executionAddress.contato_nome && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-500">Responsável:</span>
                      <span className="font-semibold text-slate-900">
                        {executionAddress.contato_nome}
                      </span>
                    </div>
                  )}
                  {executionAddress.contato_telefone && (
                    <div className="flex items-center gap-1.5">
                      <Phone className="h-3 w-3 text-amber-700 shrink-0" />
                      <span className="font-medium text-slate-900">
                        {formatPhone(executionAddress.contato_telefone)}
                      </span>
                    </div>
                  )}
                  {client?.logradouro &&
                    executionAddress.nome_unidade &&
                    executionAddress.nome_unidade !== 'Matriz / Principal' && (
                      <div className="pt-1 text-[10px] text-slate-500 border-t border-amber-200/60">
                        <span className="font-semibold">Sede / Faturamento:</span>{' '}
                        {client.cidade || ''}/{client.uf || ''}
                      </div>
                    )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ======================================================== */}
        {/* 3. DESCRIÇÃO DO PROJETO / INFORMAÇÕES BÁSICAS             */}
        {/* Card moderno com barra vertical azul/âmbar               */}
        {/* ======================================================== */}
        {/* SEM break-inside: avoid no wrapper: este bloco pode exceder uma página */}
        {/* inteira e, forçado a não quebrar, o Chrome corta/sobrepõe o conteúdo.  */}
        {/* A proteção fica só no cabeçalho (nunca órfão no fim da página).        */}
        {escopoDescricao && (
          <div className="mb-6 rounded-lg border border-slate-200 bg-white shadow-2xs overflow-hidden print:overflow-visible">
            <div className="bg-slate-100/80 px-4 py-2 border-b border-slate-200 flex items-center gap-2 page-break-inside-avoid">
              <FileText className="h-3.5 w-3.5 text-blue-950" />
              <h2 className="text-xs font-black uppercase tracking-wider text-blue-950">
                Informações Básicas & Escopo Técnico
              </h2>
            </div>
            <div className="p-4 border-l-4 border-blue-900 bg-gradient-to-r from-blue-50/20 to-white">
              <div className="text-xs text-slate-700 whitespace-pre-line leading-relaxed font-normal">
                {escopoDescricao}
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* 4. SEÇÕES POR AMBIENTE (FASES DO PROJETO)                */}
        {/* Cada ambiente cadastrado aparece como uma seção própria, */}
        {/* com seus equipamentos/serviços e SUBTOTAL daquele        */}
        {/* ambiente no rodapé da seção (itens com ou sem sistema).  */}
        {/* ======================================================== */}
        {ambientesAgrupados.map((amb, ambIdx) => {
          const hasMultipleAmbs = ambientesAgrupados.length > 1
          const isFaseLabel =
            amb.nome.toLowerCase().includes('fase') ||
            amb.nome.toLowerCase().includes('etapa') ||
            hasMultipleAmbs

          return (
            // SEM break-inside: avoid no wrapper da Fase: com dezenas de itens o
            // bloco é maior que a página e o avoid fazia o Chrome cortar metade
            // do conteúdo ao imprimir. Linhas de tabela continuam íntegras e o
            // cabeçalho nunca fica órfão no fim da página. overflow liberado na
            // impressão para permitir paginação natural do bloco.
            <div
              key={amb.nome || ambIdx}
              className="mb-6 rounded-lg border-2 border-slate-200 bg-white shadow-2xs overflow-hidden print:overflow-visible"
            >
              {/* Cabeçalho da Seção do Ambiente / Fase */}
              <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-slate-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b-2 border-amber-400 page-break-inside-avoid">
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400 shrink-0" />
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                      {isFaseLabel ? 'FASE / AMBIENTE' : 'AMBIENTE'}{' '}
                      {hasMultipleAmbs ? `${ambIdx + 1}` : ''}
                    </div>
                    <h3 className="text-sm font-black uppercase tracking-wide text-white">
                      {amb.nome}
                    </h3>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-blue-200 font-semibold uppercase bg-blue-950/60 px-2 py-0.5 rounded border border-blue-800/80">
                    {amb.itens.length} {amb.itens.length === 1 ? 'item' : 'itens'}
                  </span>
                  <span className="text-xs font-mono font-black text-amber-300 bg-blue-950/90 px-2.5 py-0.5 rounded border border-amber-400/40">
                    Subtotal: {formatCurrency(amb.subtotal)}
                  </span>
                </div>
              </div>

              {/* Tabela de Serviços deste Ambiente */}
              {amb.servicos.length > 0 && (
                <div className="border-b border-slate-200">
                  <div className="bg-slate-100/90 text-slate-800 px-4 py-1.5 flex items-center justify-between border-b border-slate-200">
                    <span className="text-[11px] font-black uppercase tracking-wider text-blue-950 flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-blue-900" />
                      Serviços e Mão de Obra Técnica
                    </span>
                    <span className="text-[10px] text-slate-600 font-semibold">
                      {amb.servicos.length} {amb.servicos.length === 1 ? 'item' : 'itens'}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="bg-slate-50 text-slate-700 border-b border-slate-200 font-bold text-[11px]">
                          <th className="py-2 px-3.5 text-slate-900">Descrição do Serviço</th>
                          <th className="py-2 px-3 text-center w-24 text-slate-900">Unidade</th>
                          <th className="py-2 px-3 text-center w-20 text-slate-900">Qtd.</th>
                          {!deveOcultarValoresServicos && (
                            <>
                              <th className="py-2 px-3 text-right w-28 text-slate-900">
                                Preço Unit.
                              </th>
                              <th className="py-2 px-3.5 text-right w-28 text-slate-900">
                                Subtotal
                              </th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {amb.servicos.map((s, idx) => (
                          <tr
                            key={s.id || idx}
                            className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}
                          >
                            <td className="py-2 px-3.5 text-slate-800">
                              <div className="font-bold text-slate-900">
                                {s.nome_item || s.expand?.produto?.nome || 'Serviço Técnico'}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500 mt-0.5">
                                {(s.sistema_nome || s.grupo_nome) &&
                                  (s.sistema_nome || s.grupo_nome) !== 'Geral' && (
                                    <span className="text-blue-900 font-semibold bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200">
                                      Sistema: {s.sistema_nome || s.grupo_nome}
                                    </span>
                                  )}
                                {s.expand?.produto?.descricao && (
                                  <span className="text-slate-500 line-clamp-1">
                                    {s.expand.produto.descricao}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-3 text-center text-slate-600 font-medium">
                              {s.expand?.produto?.unidade_medida || 'SV'}
                            </td>
                            <td className="py-2 px-3 text-center font-mono font-bold text-slate-900">
                              {s.quantidade || 1}
                            </td>
                            {!deveOcultarValoresServicos && (
                              <>
                                <td className="py-2 px-3 text-right font-mono text-slate-700">
                                  {formatCurrency(s.preco_unitario || 0)}
                                </td>
                                <td className="py-2 px-3.5 text-right font-mono font-bold text-blue-950 whitespace-nowrap">
                                  {formatCurrency(s.subtotal || s.preco_unitario || 0)}
                                </td>
                              </>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Tabela de Produtos e Materiais deste Ambiente */}
              {amb.produtos.length > 0 && (
                <div>
                  <div className="bg-slate-100/90 text-slate-800 px-4 py-1.5 flex items-center justify-between border-b border-slate-200">
                    <span className="text-[11px] font-black uppercase tracking-wider text-blue-950 flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                      Equipamentos, Materiais & Produtos
                    </span>
                    <span className="text-[10px] text-slate-600 font-semibold">
                      {amb.produtos.length} {amb.produtos.length === 1 ? 'item' : 'itens'}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="bg-slate-50 text-slate-700 border-b border-slate-200 font-bold text-[11px]">
                          <th className="py-2 px-3 text-center w-12 text-slate-900">Foto</th>
                          <th className="py-2 px-3 text-slate-900">Descrição do Produto</th>
                          <th className="py-2 px-2 text-center w-16 text-slate-900">Unid.</th>
                          <th className="py-2 px-2 text-right w-24 text-slate-900">Preço Unit.</th>
                          <th className="py-2 px-2 text-center w-14 text-slate-900">Qtd.</th>
                          <th className="py-2 px-3.5 text-right w-24 text-slate-900">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {amb.produtos.map((p, idx) => (
                          <tr
                            key={p.id || idx}
                            className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}
                          >
                            <td className="py-2 px-3 text-center align-middle">
                              <div className="flex items-center justify-center">
                                <SafeProductImage
                                  src={p.expand?.produto?.foto_url}
                                  alt={p.nome_item || p.expand?.produto?.nome}
                                  className="h-9 w-9 rounded-md border border-slate-200 object-cover shadow-2xs"
                                  fallbackClassName="h-9 w-9 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0"
                                  iconSize="sm"
                                />
                              </div>
                            </td>

                            <td className="py-2 px-3 text-slate-800">
                              <div className="font-bold text-slate-900 leading-tight">
                                {p.nome_item || p.expand?.produto?.nome || 'Equipamento'}
                              </div>

                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500 mt-0.5">
                                {p.expand?.produto?.fabricante && (
                                  <span>
                                    Marca:{' '}
                                    <strong className="text-slate-700">
                                      {p.expand.produto.fabricante}
                                    </strong>
                                  </span>
                                )}
                                {p.expand?.produto?.codigo && (
                                  <span>
                                    Cód:{' '}
                                    <span className="font-mono">{p.expand.produto.codigo}</span>
                                  </span>
                                )}
                                {p.expand?.produto?.ncm && (
                                  <span>
                                    NCM: <span className="font-mono">{p.expand.produto.ncm}</span>
                                  </span>
                                )}
                                {(p.sistema_nome || p.grupo_nome) &&
                                  (p.sistema_nome || p.grupo_nome) !== 'Geral' && (
                                    <span className="text-slate-700 font-semibold bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200">
                                      Sistema: {p.sistema_nome || p.grupo_nome}
                                    </span>
                                  )}
                              </div>
                            </td>

                            <td className="py-2 px-2 text-center text-slate-600 font-medium">
                              {p.expand?.produto?.unidade_medida || 'UN'}
                            </td>

                            <td className="py-2 px-2 text-right font-mono text-slate-700">
                              {formatCurrency(p.preco_unitario || 0)}
                            </td>

                            <td className="py-2 px-2 text-center font-mono font-bold text-slate-900">
                              {p.quantidade || 1}
                            </td>

                            <td className="py-2 px-3.5 text-right font-mono font-bold text-blue-950 whitespace-nowrap">
                              {formatCurrency(p.subtotal || p.preco_unitario || 0)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Subtotal da Seção do Ambiente */}
              <div className="bg-gradient-to-r from-slate-100 via-slate-50 to-blue-50/50 border-t-2 border-slate-300 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span className="font-bold uppercase text-slate-700">
                    Custo Total da Fase / {amb.nome}:
                  </span>
                  {amb.servicos.length > 0 && amb.produtos.length > 0 && (
                    <span className="text-[11px] text-slate-500">
                      (Serviços: {formatCurrency(amb.subtotalServicos)} | Materiais:{' '}
                      {formatCurrency(amb.subtotalProdutos)})
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-600 uppercase">
                    Subtotal {amb.nome}:
                  </span>
                  <span className="text-sm font-black font-mono text-blue-950 bg-white px-3 py-1 rounded border border-slate-300 shadow-2xs">
                    {formatCurrency(amb.subtotal)}
                  </span>
                </div>
              </div>
            </div>
          )
        })}

        {/* ======================================================== */}
        {/* 6. QUADRO DE TOTAIS EM DESTAQUE (CARD EXECUTIVO RD)     */}
        {/* Com resumo dos blocos/ambientes e TOTAL GERAL           */}
        {/* ======================================================== */}
        <div className="mb-6 flex justify-end page-break-inside-avoid">
          <div className="w-full sm:w-96 rounded-lg overflow-hidden border border-blue-950/20 shadow-sm bg-white">
            <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Resumo do Quadro de Valores
              </span>
              <span className="text-[10px] text-slate-500 font-medium">BRL</span>
            </div>

            <div className="divide-y divide-slate-100 text-xs px-4 py-1">
              {/* Linhas de resumo por Ambiente (Fase) quando há ambientes definidos */}
              {ambientesAgrupados.map((amb, idx) => (
                <div key={amb.nome || idx} className="flex justify-between py-1.5 text-slate-700">
                  <div className="flex items-center gap-1.5 truncate pr-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-900 shrink-0" />
                    <span className="font-semibold truncate">{amb.nome}</span>
                  </div>
                  <span className="font-mono font-bold text-slate-900 shrink-0">
                    {formatCurrency(amb.subtotal)}
                  </span>
                </div>
              ))}

              {/* Linha de Frete — apenas demonstrativa: o valor total (proposal.valor)
                  já inclui o frete; só aparece quando existe valor (> 0). */}
              {freteValorResolvido > 0 && (
                <div className="flex justify-between py-1.5 text-slate-700">
                  <div className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-900 shrink-0" />
                    <span className="font-semibold">Frete</span>
                  </div>
                  <span className="font-mono font-bold text-slate-900">
                    {formatCurrency(freteValorResolvido)}
                  </span>
                </div>
              )}

              {/* Subtotais clássicos por natureza (serviços e produtos) quando não houver múltiplos ambientes */}
              {ambientesAgrupados.length <= 1 && servicos.length > 0 && (
                <div className="flex justify-between py-1.5 text-slate-600 text-[11px]">
                  <span className="font-medium">
                    {hasDescontoServicos ? 'Subtotal Serviços' : 'Total de Serviços'}
                  </span>
                  <span className="font-mono font-bold text-slate-800">
                    {formatCurrency(totalServicos)}
                  </span>
                </div>
              )}
              {ambientesAgrupados.length <= 1 && produtos.length > 0 && (
                <div className="flex justify-between py-1.5 text-slate-600 text-[11px]">
                  <span className="font-medium">
                    {hasDescontoMateriais
                      ? 'Subtotal Materiais & Equipamentos'
                      : 'Total de Produtos & Materiais'}
                  </span>
                  <span className="font-mono font-bold text-slate-800">
                    {formatCurrency(totalProdutos)}
                  </span>
                </div>
              )}

              {hasDescontoServicos && (
                <div className="flex justify-between py-1.5 text-rose-700 bg-rose-50/50 -mx-4 px-4 font-medium">
                  <span>
                    Desconto Serviços (
                    {descServicosTipo === 'percentual' ? `${descServicosValor}%` : 'R$'})
                  </span>
                  <span className="font-mono font-bold">
                    -{formatCurrency(discountsCalculated.descontoServicosCalculado)}
                  </span>
                </div>
              )}
              {hasDescontoMateriais && (
                <div className="flex justify-between py-1.5 text-rose-700 bg-rose-50/50 -mx-4 px-4 font-medium">
                  <span>
                    Desconto Materiais/Mão de Obra (
                    {descMateriaisTipo === 'percentual' ? `${descMateriaisValor}%` : 'R$'})
                  </span>
                  <span className="font-mono font-bold">
                    -{formatCurrency(discountsCalculated.descontoMateriaisCalculado)}
                  </span>
                </div>
              )}
              {hasDescontos && (
                <div className="flex justify-between py-1.5 text-emerald-800 bg-emerald-50/40 -mx-4 px-4 font-bold border-t border-slate-200">
                  <span>Economia Total (Descontos)</span>
                  <span className="font-mono text-emerald-700">
                    -{formatCurrency(discountsCalculated.totalDescontos)}
                  </span>
                </div>
              )}
            </div>

            {/* Total Geral em Destaque Corporativo com Detalhes Âmbar */}
            <div className="bg-gradient-to-r from-blue-950 to-blue-900 text-white px-4 py-3 flex items-center justify-between border-t-2 border-amber-400">
              <div>
                <span className="text-xs font-black uppercase tracking-wider text-amber-400 block">
                  VALOR TOTAL GERAL
                </span>
                <span className="text-[10px] text-blue-200 font-normal">
                  Soma de todas as fases / ambientes
                </span>
              </div>
              <div className="text-right">
                <span className="text-lg sm:text-xl font-black font-mono text-white tracking-tight">
                  {formatCurrency(totalGeral)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 6.1. PRAZO DE EXECUÇÃO & PREVISÃO DE INÍCIO                */}
        {/* Padrão visual executivo RD (azul corporativo + âmbar)     */}
        {/* Conforme solicitação do cliente:                         */}
        {/* - REMOVIDO: tempo estimado de execução e equipe sugerida  */}
        {/* - MANTIDO: apenas Prazo de Execução e Previsão de Início  */}
        {/* - Separado por Ambiente ou Sistema (um ou outro) com      */}
        {/*   prazo total sendo a soma de cada grupo                   */}
        {/* ======================================================== */}
        <div className="mb-6 rounded-lg border border-slate-200 bg-white shadow-2xs overflow-hidden page-break-inside-avoid">
          <div className="bg-gradient-to-r from-blue-950 to-blue-900 text-white px-4 py-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              <Calendar className="h-3.5 w-3.5 text-amber-400" />
              <h2 className="text-xs font-black uppercase tracking-wider text-white">
                Prazo de Execução & Cronograma
              </h2>
            </div>
            <span className="text-[10px] text-blue-200 font-semibold uppercase tracking-wider">
              Execução Técnica RD
            </span>
          </div>

          <div className="p-4 border-l-4 border-amber-500 bg-gradient-to-r from-amber-50/20 via-white to-white space-y-3.5">
            {/* Linha superior: Prazo Total e Previsão de Início */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              {/* Elemento A: Prazo de Execução Total */}
              <div className="flex items-start sm:items-center gap-2.5">
                <div className="h-8 w-8 rounded-md bg-blue-100/80 border border-blue-200 flex items-center justify-center text-blue-950 shrink-0">
                  <CheckCircle2 className="h-4 w-4 text-blue-900" />
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-blue-950 block">
                    {prazosGruposValidos.length > 0
                      ? 'Prazo Total de Execução:'
                      : 'Prazo de Execução:'}
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-slate-900 tracking-tight">
                    {prazoExecucaoResolvido || 'A combinar'}
                  </span>
                </div>
              </div>

              {/* Elemento B: Início: A combinar (texto fixo institucional) */}
              <div className="flex items-start sm:items-center gap-2.5 sm:border-l sm:border-slate-200 sm:pl-4">
                <div className="h-8 w-8 rounded-md bg-amber-100/80 border border-amber-300 flex items-center justify-center text-amber-900 shrink-0">
                  <Calendar className="h-4 w-4 text-amber-700" />
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 block">
                    Previsão de Início:
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-bold text-xs sm:text-sm text-amber-950 bg-amber-50/90 border border-amber-300 px-2.5 py-0.5 rounded-sm">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
                    Início: A combinar
                  </span>
                </div>
              </div>
            </div>

            {/* Elemento C: Detalhamento por grupo (Ambiente ou Sistema) quando informado */}
            {prazosGruposValidos.length > 0 && (
              <div className="pt-2.5 border-t border-slate-200/80">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-600">
                    Prazo por {prazosAgrupamentoResolvido === 'sistema' ? 'Sistema' : 'Ambiente'}:
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500">
                    Soma dos prazos:{' '}
                    <strong className="text-blue-950 font-bold">{prazoExecucaoResolvido}</strong>
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {prazosGruposValidos.map((g, idx) => (
                    <div
                      key={idx}
                      className="bg-white/90 border border-slate-200 rounded px-2.5 py-1.5 flex items-center justify-between text-xs shadow-2xs"
                    >
                      <span
                        className="font-semibold text-slate-800 truncate mr-2 text-[11px]"
                        title={g.nome}
                      >
                        {g.nome}
                      </span>
                      <span className="font-mono font-bold text-blue-950 text-[11px] whitespace-nowrap bg-blue-50 border border-blue-200/60 px-1.5 py-0.5 rounded">
                        {g.prazo}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ======================================================== */}
        {/* 7. CONDIÇÕES COMERCIAIS: CARDS MODERNOS                   */}
        {/* Dois espaços distintos: Meios de Pagamento e Formas      */}
        {/* Mantendo lógica de locação CFTV (12..60 meses)          */}
        {/* ======================================================== */}
        <div className="mb-6 space-y-3 page-break-inside-avoid">
          <div className="flex items-center gap-2 pb-1 border-b border-slate-200">
            <CreditCard className="h-4 w-4 text-amber-500" />
            <h2 className="text-xs font-black uppercase tracking-wider text-blue-950">
              Condições Comerciais & Pagamento
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-3.5 text-xs">
            {/* CARD 1: MEIOS DE PAGAMENTO (SELEÇÃO MÚLTIPLA) */}
            <div className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-blue-950 text-xs uppercase tracking-tight flex items-center gap-1.5">
                  <CreditCard className="h-3.5 w-3.5 text-amber-500" />
                  Meios de Pagamento Aceitos
                </span>
                <span className="text-[10px] text-slate-500 font-semibold bg-slate-100 px-2 py-0.5 rounded">
                  Opções
                </span>
              </div>

              <div className="space-y-1.5 pt-1">
                {meiosResolvidos.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {meiosResolvidos.map((m, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 bg-blue-50 text-blue-950 border border-blue-200/80 px-2.5 py-1 rounded-sm text-[11px] font-semibold"
                      >
                        <CheckCircle2 className="h-3 w-3 text-amber-500 shrink-0" />
                        {m}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-600 text-xs font-medium">
                    Boleto Bancário ou Transferência Eletrônica.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* CARD 3: FORMA DE PAGAMENTO SELECIONADA */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-blue-950 text-xs uppercase tracking-tight flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-blue-900" />
                Forma de Pagamento Contratada
              </span>
              <span className="bg-blue-100 text-blue-950 border border-blue-200 font-bold px-2 py-0.5 rounded text-[10px]">
                {condicaoInfo.titulo}
              </span>
            </div>

            <p className="text-slate-800 leading-relaxed text-xs font-medium whitespace-pre-line pt-0.5">
              {condicaoInfo.descricao}
            </p>

            {/* Destaque especial se for Locação CFTV */}
            {condicaoInfo.isLocacao && (
              <div className="mt-3 p-3 bg-amber-50/70 border border-amber-200 rounded-md grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-[10px] font-bold text-amber-900 uppercase block">
                    Taxa de Implantação / Serviços:
                  </span>
                  <span className="text-sm font-black font-mono text-slate-900">
                    {formatCurrency(condicaoInfo.taxaImplantacao || 0)}
                  </span>
                  <span className="text-[10px] text-slate-500 block">
                    (paga na inicialização da obra)
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-amber-900 uppercase block">
                    Mensalidade de Locação:
                  </span>
                  <span className="text-sm font-black font-mono text-blue-950">
                    {formatCurrency(condicaoInfo.mensalidadeLocacao || 0)}/mês
                  </span>
                  <span className="text-[10px] text-slate-500 block">
                    ({condicaoInfo.meses} meses de contrato com suporte)
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ======================================================== */}
        {/* 8. GARANTIA & ASSISTÊNCIA TÉCNICA                        */}
        {/* Card elegante com selo de garantia                       */}
        {/* ======================================================== */}
        <div className="mb-6 rounded-lg border border-slate-200 bg-white p-4 shadow-2xs page-break-inside-avoid">
          <div className="flex items-center gap-1.5 pb-2 mb-2 border-b border-slate-100">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <h2 className="text-xs font-black uppercase tracking-wider text-blue-950">
              Garantia & Assistência Técnica RD
            </h2>
          </div>
          <p className="text-slate-700 whitespace-pre-line leading-relaxed text-xs">
            {garantiaTexto}
          </p>
        </div>

        {/* ======================================================== */}
        {/* 8.1. OBSERVAÇÕES GERAIS (DAS CONFIGURAÇÕES DA EMPRESA)    */}
        {/* Solicitado pelo usuário: "ABAIXO DO CAMPO DE GARANTIA"   */}
        {/* Mantendo o estilo visual executivo RD com azul/âmbar      */}
        {/* e preservando quebras de linha com whitespace-pre-line   */}
        {/* ======================================================== */}
        {observacoesGeraisEmpresa && (
          // SEM break-inside: avoid no wrapper: o texto de observações pode ser
          // maior que uma página — forçar avoid cortava o bloco ao meio na
          // impressão. Cabeçalho protegido contra orfandade.
          <div className="mb-6 rounded-lg border border-slate-200 bg-white shadow-2xs overflow-hidden print:overflow-visible">
            <div className="bg-gradient-to-r from-blue-950 to-blue-900 text-white px-4 py-2.5 flex items-center justify-between page-break-inside-avoid">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                <FileText className="h-3.5 w-3.5 text-amber-400" />
                <h2 className="text-xs font-black uppercase tracking-wider text-white">
                  Observações Gerais & Condições de Execução
                </h2>
              </div>
              <span className="text-[10px] text-blue-200 font-medium">
                RD Engenharia e Segurança
              </span>
            </div>
            <div className="p-4 border-l-4 border-amber-500 bg-gradient-to-r from-amber-50/20 via-white to-white">
              <div className="text-xs text-slate-800 whitespace-pre-line leading-relaxed font-normal">
                {observacoesGeraisEmpresa}
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* 9. ASSINATURAS E ACEITE FORMAL DA PROPOSTA               */}
        {/* Bloco corporativo em 2 colunas com linhas elegantes      */}
        {/* ======================================================== */}
        <div className="pt-6 mb-8 border-t border-slate-200 page-break-inside-avoid">
          <p className="text-center text-xs italic text-slate-500 mb-1">
            "Agradecemos a confiança, e fazemos valer."
          </p>
          <p className="text-center text-xs font-bold text-slate-800 mb-8">
            São Paulo - SP, {dataEmissaoFormatada}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 text-center text-xs pt-2">
            {/* Empresa RD */}
            <div className="space-y-1">
              {/* Linha com assinatura manuscrita opcional renderizada sobreposta/acima */}
              <div
                className="relative w-4/5 mx-auto h-20 flex flex-col justify-end print:h-20"
                style={{
                  breakInside: 'avoid',
                  pageBreakInside: 'avoid',
                  WebkitPrintColorAdjust: 'exact',
                  printColorAdjust: 'exact',
                }}
              >
                {empresaAssinatura ? (
                  <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none pb-1 print:z-20">
                    <img
                      src={empresaAssinatura}
                      alt="Assinatura Manuscrita do Responsável Técnico"
                      className="max-w-[200px] max-h-[75px] object-contain select-none transform -rotate-1 drop-shadow-2xs print:max-h-[75px] print:block print:opacity-100"
                      style={{
                        WebkitPrintColorAdjust: 'exact',
                        printColorAdjust: 'exact',
                      }}
                      onError={(e) => {
                        ;(e.currentTarget as HTMLImageElement).src = rdAssinaturaUrl
                      }}
                    />
                  </div>
                ) : null}
                <div className="border-b-2 border-slate-400 w-full relative z-10" />
              </div>
              <div className="font-black text-blue-950 text-xs uppercase tracking-tight pt-1">
                {empresaFantasia}
              </div>
              <div className="font-semibold text-slate-800">{responsavelNome}</div>
              <div className="text-[11px] text-slate-500 font-mono">{responsavelCrea}</div>
            </div>

            {/* Cliente Aceite */}
            <div className="space-y-1">
              <div className="relative w-4/5 mx-auto h-20 flex flex-col justify-end">
                <div className="border-b-2 border-slate-400 w-full" />
              </div>
              <div className="font-black text-slate-900 text-xs pt-1">
                {client?.nome_razao || 'De Acordo / Aceite do Cliente'}
              </div>
              <div className="text-slate-700">{aosCuidadosNome || 'Responsável Autorizado'}</div>
              <div className="text-[10px] text-slate-400">Data do Aceite: _____/_____/202___</div>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 10. RODAPÉ INSTITUCIONAL RD (DADOS OFICIAIS DA EMPRESA)   */}
        {/* Bloco NORMAL no fluxo do documento, ao final do conteúdo */}
        {/* (renderiza com 100% de confiabilidade em qualquer         */}
        {/* navegador desktop e mobile/Android, sem position: fixed). */}
        {/* Protegido com break-inside: avoid para não quebrar.       */}
        {/* ======================================================== */}
        <div
          data-page-footer="true"
          className="document-page-footer mt-8 pt-3 border-t border-slate-300 text-slate-600 text-[9px] leading-tight select-none print:block print:static print:opacity-100 print:visible print:mt-6 print:pt-2.5"
          style={{
            breakInside: 'avoid',
            pageBreakInside: 'avoid',
            WebkitPrintColorAdjust: 'exact',
            printColorAdjust: 'exact',
            position: 'static',
          }}
        >
          {/* Linha 1: Razão Social, CNPJ, Telefone/WhatsApp e E-mail */}
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
            <div className="flex items-center flex-wrap gap-x-1.5 text-slate-700">
              <span className="font-bold text-slate-800 uppercase tracking-tight">
                {empresaRazao}
              </span>
              <span className="text-slate-400">•</span>
              <span className="font-medium text-slate-600">
                CNPJ: <span className="font-mono">{empresaCnpj}</span>
              </span>
            </div>

            <div className="flex items-center flex-wrap gap-x-2 text-slate-600">
              <span className="inline-flex items-center gap-1">
                <Phone className="h-2.5 w-2.5 text-slate-500 shrink-0" />
                <span>{empresaWhatsapp || empresaTelefone}</span>
              </span>
              {empresaEmail && (
                <>
                  <span className="text-slate-400">•</span>
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-2.5 w-2.5 text-slate-500 shrink-0" />
                    <span>{empresaEmail}</span>
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Linha 2: Endereço resumido, Site e Redes sociais (tudo em tons neutros, sem laranja) */}
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-slate-500 border-t border-slate-100 pt-1">
            <span className="max-w-[550px] text-[8.5px] break-words">{empresaEndereco}</span>
            <div className="flex items-center gap-2 text-[8.5px] text-slate-500 shrink-0">
              {empresaSite && <span>{empresaSite}</span>}
              {empresaRedes && (
                <>
                  <span className="text-slate-300">•</span>
                  <span>{empresaRedes}</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
