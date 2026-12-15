import React, { useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import {
  CheckCircle2,
  XCircle,
  Printer,
  ShieldCheck,
  Building,
  AlertTriangle,
  Loader2,
  CreditCard,
  Phone,
  Mail,
  MapPin,
  Clock,
  KeyRound,
  User,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  Lock,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { formatCurrency, formatDate, formatCPFCNPJ, formatPhone, formatCEP } from '@/lib/formatters'
import { calculateProposalTotals } from '@/lib/proposalDiscounts'
import pb from '@/lib/pocketbase/client'
import { formatProposalNumberDisplay } from '@/services/proposalNumberService'
import { resolveCompanyLogoUrl, handleCompanyLogoError } from '@/lib/companyLogo'
import { rdAssinaturaUrl } from '@/assets/assinatura'
import { generateProjectForAcceptedProposal } from '@/services/projectCostService'

interface ProposalPublicData {
  id: string
  numero: string
  versao: string
  descricao: string
  valor: number
  frete?: number
  data: string
  validade: string
  status: string
  respondido_em?: string | null
  public_response_at?: string | null
  motivo_recusa?: string | null
  aprovador_nome?: string | null
  aprovador_email?: string | null
  condicoes_pagamento_texto?: string
  condicoes_garantia_texto?: string
  observacoes_padrao_texto?: string
  meios_pagamento?: string[]
  forma_pagamento_tipo?: string
  forma_pagamento_detalhe?: string
  contato_aos_cuidados?: string
  prazo_execucao?: string
  ocultar_valores_servicos?: boolean
  modalidade?: string
  meses_locacao?: number
  taxa_implantacao?: number
  indice_reajuste?: string
  tem_emails_cadastrados?: boolean
  emails_autorizados_mascarados?: string[]
  vendedor?: {
    name: string
    email: string
  } | null
  endereco_execucao?: {
    id: string
    nome_unidade?: string
    tipo_unidade?: string
    cep?: string
    logradouro?: string
    numero?: string
    complemento?: string
    bairro?: string
    cidade?: string
    uf?: string
    contato_nome?: string
    contato_telefone?: string
    contato_email?: string
    contato_cargo?: string
    observacoes?: string
    principal?: boolean
  } | null
  cliente?: {
    id: string
    nome_razao: string
    nome_fantasia?: string
    documento?: string
    email?: string
    telefone?: string
    cidade?: string
    uf?: string
    logradouro?: string
    numero?: string
    bairro?: string
    cep?: string
    contato_nome?: string
  } | null
  empresa?: {
    nome: string
    cnpj: string
    ie?: string
    endereco: string
    email_contato: string
    telefone: string
    chave_pix?: string
    dados_bancarios?: string
    logo_url?: string
    assinatura_url?: string
    responsavel_tecnico?: string
    crea_responsavel?: string
  } | null
  items: Array<{
    id: string
    ambiente: string
    grupo_nome: string
    sistema_id?: string | null
    sistema_nome?: string
    produto?: string | null
    nome_item: string
    quantidade: number
    preco_unitario: number
    desconto_percentual: number
    subtotal: number
    tipo_item: 'produto' | 'servico'
  }>
  desconto_servicos_valor?: number
  desconto_servicos_tipo?: 'percentual' | 'valor'
  desconto_materiais_valor?: number
  desconto_materiais_tipo?: 'percentual' | 'valor'
}

type ApprovalStep = 'email' | 'codigo' | 'deliberacao'

export const PublicProposalApprovalPage: React.FC = () => {
  const { token } = useParams<{ token: string }>()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [proposalData, setProposalData] = useState<ProposalPublicData | null>(null)

  // Estados do fluxo em 3 etapas com validação de identidade
  const [approvalModalOpen, setApprovalModalOpen] = useState(false)
  const [currentStep, setCurrentStep] = useState<ApprovalStep>('email')
  const [emailInput, setEmailInput] = useState('')
  const [nomeInput, setNomeInput] = useState('')
  const [codigoInput, setCodigoInput] = useState('')
  const [sessaoToken, setSessaoToken] = useState<string>('')
  const [maskedEmailSent, setMaskedEmailSent] = useState<string>('')

  // Cooldown de reenvio de código (60 segundos)
  const [resendCooldown, setResendCooldown] = useState(0)

  // Mensagens e erros do fluxo
  const [stepError, setStepError] = useState<string | null>(null)
  const [stepSuccessMsg, setStepSuccessMsg] = useState<string | null>(null)
  const [stepLoading, setStepLoading] = useState(false)

  // Decisão final
  const [targetAction, setTargetAction] = useState<'aceitar' | 'recusar'>('aceitar')
  const [rejectReason, setRejectReason] = useState('')
  const [submittingFinalAction, setSubmittingFinalAction] = useState(false)
  const [actionSuccess, setActionSuccess] = useState<'Aceita' | 'Rejeitada' | null>(null)
  const [actionMessage, setActionMessage] = useState<string>('')

  // Controlar timer de cooldown
  useEffect(() => {
    if (resendCooldown <= 0) return
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [resendCooldown])

  // Carregar dados da proposta pública
  useEffect(() => {
    let isMounted = true
    const loadPublicProposal = async () => {
      if (!token) {
        setError('Token da proposta não fornecido na URL.')
        setLoading(false)
        return
      }

      try {
        setLoading(true)
        setError(null)

        const json = await pb.send<any>(
          `/backend/v1/rd/public/propostas/${encodeURIComponent(token)}`,
          {
            method: 'GET',
            requestKey: null,
          },
        )

        if (!json || !json.ok || !json.proposal) {
          throw new Error(json?.message || 'Proposta não encontrada ou link expirado.')
        }

        if (isMounted) {
          setProposalData(json.proposal)
          if (json.proposal.status === 'Aceita' || json.proposal.status === 'Rejeitada') {
            setActionSuccess(json.proposal.status)
            if (json.proposal.aprovador_nome) {
              setNomeInput(json.proposal.aprovador_nome)
            }
          }
        }
      } catch (err: any) {
        if (isMounted) {
          setError(err?.message || 'Falha ao carregar proposta comercial.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadPublicProposal()
    return () => {
      isMounted = false
    }
  }, [token])

  // Abrir fluxo modal para uma ação (aceitar ou recusar)
  const openFlowForAction = (acao: 'aceitar' | 'recusar') => {
    setTargetAction(acao)
    setStepError(null)
    setStepSuccessMsg(null)
    setApprovalModalOpen(true)
  }

  // ETAPA 1: Solicitar envio de código para o e-mail informado
  const handleRequestCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!token || stepLoading) return

    const emailTrimmed = emailInput.trim().toLowerCase()
    if (!emailTrimmed || !emailTrimmed.includes('@') || !emailTrimmed.includes('.')) {
      setStepError('Por favor, informe um endereço de e-mail válido.')
      return
    }

    try {
      setStepLoading(true)
      setStepError(null)
      setStepSuccessMsg(null)

      const res = await pb.send<any>(
        `/backend/v1/rd/public/propostas/${encodeURIComponent(token)}/solicitar-codigo`,
        {
          method: 'POST',
          body: {
            email: emailTrimmed,
            nome: nomeInput.trim(),
          },
          requestKey: null,
        },
      )

      if (!res || !res.ok) {
        throw new Error(res?.message || 'Não foi possível solicitar o código de validação.')
      }

      setSessaoToken(res.sessao_token)
      setMaskedEmailSent(res.email_mascarado || emailTrimmed)
      setResendCooldown(60) // 60s cooldown
      setCurrentStep('codigo')
      setStepSuccessMsg(
        res.message || `Código enviado com sucesso para ${res.email_mascarado || emailTrimmed}!`,
      )
    } catch (err: any) {
      setStepError(
        err?.message ||
          'E-mail não autorizado para este cliente. Utilize o e-mail cadastrado na proposta.',
      )
    } finally {
      setStepLoading(false)
    }
  }

  // Reenviar código (respeitando cooldown)
  const handleResendCode = async () => {
    if (resendCooldown > 0 || stepLoading) return
    await handleRequestCode()
  }

  // ETAPA 2: Validar o código de 6 dígitos informado
  const handleValidateCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!token || stepLoading) return

    const codClean = codigoInput.trim().replace(/\D/g, '')
    if (codClean.length !== 6) {
      setStepError('Por favor, digite o código completo de 6 dígitos recebido por e-mail.')
      return
    }

    try {
      setStepLoading(true)
      setStepError(null)
      setStepSuccessMsg(null)

      const res = await pb.send<any>(
        `/backend/v1/rd/public/propostas/${encodeURIComponent(token)}/validar-codigo`,
        {
          method: 'POST',
          body: {
            sessao_token: sessaoToken,
            codigo: codClean,
            nome: nomeInput.trim(),
          },
          requestKey: null,
        },
      )

      if (!res || !res.ok) {
        throw new Error(res?.message || 'Código incorreto ou expirado.')
      }

      setStepSuccessMsg('Código validado com sucesso! Confirme seu nome completo para concluir.')
      setCurrentStep('deliberacao')
    } catch (err: any) {
      setStepError(
        err?.message || 'Código inválido. Verifique o número digitado e tente novamente.',
      )
    } finally {
      setStepLoading(false)
    }
  }

  // ETAPA 3: Deliberar (Aprovar / Recusar) com Nome Completo obrigatório
  const handleFinalizeAction = async (acaoParaEnviar?: 'aceitar' | 'recusar') => {
    const acao = acaoParaEnviar || targetAction
    if (!token || submittingFinalAction) return

    const nomeTrimmed = nomeInput.trim()
    if (!nomeTrimmed || nomeTrimmed.length < 3) {
      setStepError('Informe seu nome completo (mínimo de 3 caracteres) para validação legal.')
      return
    }

    if (acao === 'recusar' && rejectReason.trim().length === 0) {
      // Opcional, mas se for recusa podemos pedir motivo
    }

    try {
      setSubmittingFinalAction(true)
      setStepError(null)

      const res = await pb.send<any>(
        `/backend/v1/rd/public/propostas/${encodeURIComponent(token)}/responder`,
        {
          method: 'POST',
          body: {
            acao: acao,
            motivo: rejectReason.trim(),
            sessao_token: sessaoToken,
            nome: nomeTrimmed,
          },
          requestKey: null,
        },
      )

      if (!res || !res.ok) {
        throw new Error(res?.message || 'Falha ao registrar a resposta da proposta.')
      }

      setApprovalModalOpen(false)

      if (acao === 'aceitar') {
        setActionSuccess('Aceita')
        setActionMessage(
          res.sinal_gerado
            ? `Proposta aprovada com sucesso por ${nomeTrimmed}! A fatura de entrada no valor de ${formatCurrency(
                res.valor_sinal || 0,
              )} e o Projeto de Execução foram gerados no sistema.`
            : `Proposta aprovada com sucesso por ${nomeTrimmed}! O Projeto de Execução foi gerado e nossa equipe entrará em contato para os próximos passos.`,
        )

        if (proposalData) {
          setProposalData({
            ...proposalData,
            status: 'Aceita',
            respondido_em: res.respondido_em,
            aprovador_nome: nomeTrimmed,
            aprovador_email: res.aprovador_email || emailInput,
          })
        }

        // Criar projeto no cliente se aplicável
        try {
          if (proposalData?.id) {
            await generateProjectForAcceptedProposal({
              id: proposalData.id,
              numero: proposalData.numero,
              cliente: proposalData.cliente?.id || proposalData.cliente,
              descricao: proposalData.descricao,
              valor: totalGeral,
              orcamento_origem: (proposalData as any).orcamento_origem,
              prazo_execucao: proposalData.prazo_execucao,
              vendedor: (proposalData as any).vendedor?.id,
              status: 'Aceita',
            } as any)
          }
        } catch (projClientErr) {
          console.warn('Criação do projeto via client-side fallback:', projClientErr)
        }
      } else {
        setActionSuccess('Rejeitada')
        setActionMessage(
          `Decisão registrada com sucesso por ${nomeTrimmed}. Agradecemos pela avaliação e feedback.`,
        )

        if (proposalData) {
          setProposalData({
            ...proposalData,
            status: 'Rejeitada',
            respondido_em: res.respondido_em,
            motivo_recusa: rejectReason,
            aprovador_nome: nomeTrimmed,
            aprovador_email: res.aprovador_email || emailInput,
          })
        }
      }
    } catch (err: any) {
      setStepError(err?.message || 'Ocorreu um erro ao registrar a resposta. Tente novamente.')
    } finally {
      setSubmittingFinalAction(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl shadow-xl border border-slate-200 text-center max-w-md w-full space-y-4">
          <div className="h-12 w-12 rounded-full bg-blue-50 text-blue-900 flex items-center justify-center mx-auto">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-800">Carregando Proposta Comercial</h2>
            <p className="text-xs text-slate-500 mt-1">
              Aguarde enquanto buscamos os detalhes oficiais da proposta...
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (error || !proposalData) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl shadow-xl border border-rose-200 text-center max-w-md w-full space-y-4">
          <div className="h-12 w-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Proposta Não Encontrada</h2>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              {error || 'Não foi possível encontrar a proposta comercial com o link informado.'}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.location.reload()}
            className="text-xs"
          >
            Tentar Novamente
          </Button>
        </div>
      </div>
    )
  }

  const {
    numero,
    versao,
    descricao,
    valor,
    frete,
    data,
    validade,
    status,
    cliente,
    empresa,
    items = [],
    condicoes_garantia_texto,
    condicoes_pagamento_texto,
    observacoes_padrao_texto,
    forma_pagamento_detalhe,
    prazo_execucao,
    ocultar_valores_servicos,
    vendedor,
    endereco_execucao,
    aprovador_nome,
    aprovador_email,
  } = proposalData

  const proposalFormattedNum = formatProposalNumberDisplay(numero)
  const produtos = items.filter((i) => i.tipo_item === 'produto')
  const servicos = items.filter((i) => i.tipo_item === 'servico')
  const totalProdutos = produtos.reduce((acc, it) => acc + (it.subtotal || 0), 0)
  const totalServicos = servicos.reduce((acc, it) => acc + (it.subtotal || 0), 0)

  // Agrupamento por Ambiente (Fases do Projeto)
  // Cada ambiente é uma seção visível independente com subtotais próprios e resumo no quadro de valores
  interface PublicAmbienteGroup {
    nome: string
    itens: typeof items
    produtos: typeof items
    servicos: typeof items
    subtotal: number
    subtotalProdutos: number
    subtotalServicos: number
  }

  // Agrupamento direto dos itens por ambiente
  const ambMap = new Map<string, typeof items>()
  const ambOrdem: string[] = []

  items.forEach((it) => {
    const ambNome = (it.ambiente && it.ambiente.trim()) || 'Geral'
    if (!ambMap.has(ambNome)) {
      ambMap.set(ambNome, [])
      ambOrdem.push(ambNome)
    }
    ambMap.get(ambNome)!.push(it)
  })

  const ambientesAgrupados: PublicAmbienteGroup[] = ambOrdem.map((nome) => {
    const itList = ambMap.get(nome) || []
    const prods = itList.filter((i) => i.tipo_item === 'produto')
    const srvs = itList.filter((i) => i.tipo_item === 'servico')
    const subProd = prods.reduce((acc, i) => acc + (i.subtotal || i.preco_unitario || 0), 0)
    const subSrv = srvs.reduce((acc, i) => acc + (i.subtotal || i.preco_unitario || 0), 0)
    const subTotal = itList.reduce((acc, i) => acc + (i.subtotal || i.preco_unitario || 0), 0)

    return {
      nome,
      itens: itList,
      produtos: prods,
      servicos: srvs,
      subtotal: subTotal,
      subtotalProdutos: subProd,
      subtotalServicos: subSrv,
    }
  })

  const descServicosValor = Number(proposalData.desconto_servicos_valor) || 0
  const descServicosTipo = proposalData.desconto_servicos_tipo || 'percentual'
  const descMateriaisValor = Number(proposalData.desconto_materiais_valor) || 0
  const descMateriaisTipo = proposalData.desconto_materiais_tipo || 'percentual'

  const discountsCalc = calculateProposalTotals(totalServicos, totalProdutos, {
    desconto_servicos_valor: descServicosValor,
    desconto_servicos_tipo: descServicosTipo,
    desconto_materiais_valor: descMateriaisValor,
    desconto_materiais_tipo: descMateriaisTipo,
  })

  const hasDescontoServicos = discountsCalc.descontoServicosCalculado > 0
  const hasDescontoMateriais = discountsCalc.descontoMateriaisCalculado > 0
  const hasDescontos = hasDescontoServicos || hasDescontoMateriais

  const totalGeral = valor || discountsCalc.totalGeral || totalProdutos + totalServicos
  const isFinalized = status === 'Aceita' || status === 'Rejeitada'

  return (
    <div className="min-h-screen bg-slate-200/80 text-slate-800 py-3 sm:py-8 px-2 sm:px-4 print:bg-white print:p-0">
      {/* Top Banner de Ações com Aprovação/Recusa em Destaque */}
      <header className="max-w-4xl mx-auto mb-4 bg-white border border-slate-200 rounded-xl p-3 sm:p-4 shadow-sm print:hidden">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 bg-blue-900 text-white rounded-lg flex items-center justify-center font-bold text-sm shrink-0">
              RD
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm font-bold text-slate-900 truncate">
                  Proposta {proposalFormattedNum}
                </h1>
                <Badge variant="outline" className="text-[10px] font-mono bg-slate-50">
                  v{versao || '1.0'}
                </Badge>
              </div>
              <p className="text-xs text-slate-500 truncate">
                Cliente:{' '}
                <strong className="text-slate-800">{cliente?.nome_razao || 'Cliente'}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              className="h-9 text-xs flex-1 sm:flex-none"
            >
              <Printer className="h-3.5 w-3.5 mr-1.5" />
              Imprimir
            </Button>

            {!isFinalized && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openFlowForAction('recusar')}
                  className="h-9 text-xs text-rose-700 border-rose-200 hover:bg-rose-50 hover:text-rose-800 flex-1 sm:flex-none"
                >
                  <XCircle className="h-3.5 w-3.5 mr-1.5 text-rose-600" />
                  Recusar
                </Button>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={() => openFlowForAction('aceitar')}
                  className="h-9 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-xs flex-1 sm:flex-none"
                >
                  <ShieldCheck className="h-3.5 w-3.5 mr-1.5" />
                  Aprovar Proposta
                </Button>
              </>
            )}

            {status === 'Aceita' && (
              <Badge className="bg-emerald-100 text-emerald-900 border-emerald-300 text-xs py-1.5 px-3 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  Aprovada por <strong>{aprovador_nome || 'Cliente'}</strong>
                </span>
              </Badge>
            )}

            {status === 'Rejeitada' && (
              <Badge className="bg-rose-100 text-rose-900 border-rose-300 text-xs py-1.5 px-3 flex items-center gap-1.5">
                <XCircle className="h-4 w-4 text-rose-600 shrink-0" />
                <span>
                  Recusada por <strong>{aprovador_nome || 'Cliente'}</strong>
                </span>
              </Badge>
            )}
          </div>
        </div>

        {/* Banner de Feedback de Aceite ou Recusa */}
        {actionSuccess && (
          <div
            className={`mt-3 p-3 rounded-lg text-xs flex items-start gap-2.5 ${
              actionSuccess === 'Aceita'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border border-rose-200 text-rose-900'
            }`}
          >
            {actionSuccess === 'Aceita' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="flex-1">
              <strong>
                {actionSuccess === 'Aceita' ? 'Proposta Aprovada!' : 'Proposta Recusada!'}
              </strong>{' '}
              {actionMessage ||
                (actionSuccess === 'Aceita'
                  ? 'Obrigado pela confiança! Nossos engenheiros já receberam sua aprovação.'
                  : 'Registramos sua decisão com sucesso.')}
              {aprovador_email && (
                <div className="text-[11px] opacity-80 mt-1 font-mono">
                  Validação realizada via: {aprovador_email}
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* DOCUMENTO OFICIAL RD */}
      <main
        className="max-w-4xl mx-auto bg-white text-slate-900 shadow-xl border border-slate-200/80 rounded-sm p-4 sm:p-10 print:p-0 print:border-0 print:shadow-none print:max-w-none print:m-0"
        style={{
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
          color: '#0f172a',
          lineHeight: '1.45',
        }}
      >
        {/* Cabeçalho Corporativo com LOGO OFICIAL */}
        <div className="rounded-lg overflow-hidden border border-blue-950/20 shadow-sm mb-6 print:rounded-none print:shadow-none print:border-b print:border-t-0 print:border-l-0 print:border-r-0 print:border-blue-950">
          <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-slate-900 text-white px-4 sm:px-6 py-4 relative">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600" />
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-1">
              <div className="flex items-center gap-3.5">
                <div className="h-11 w-11 sm:h-12 sm:w-12 bg-white rounded-md p-1 shadow-xs flex items-center justify-center shrink-0">
                  <img
                    src={resolveCompanyLogoUrl(empresa?.logo_url)}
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
                  </div>
                  <h2 className="text-base sm:text-lg font-black tracking-tight text-white leading-tight">
                    PROPOSTA COMERCIAL
                  </h2>
                </div>
              </div>

              <div className="sm:text-right">
                <div className="inline-block bg-blue-900/90 border border-blue-400/40 rounded px-2.5 py-1">
                  <div className="text-[9px] uppercase tracking-wider text-blue-200 font-semibold">
                    Número da Proposta
                  </div>
                  <div className="text-sm sm:text-base font-black font-mono text-amber-300">
                    {proposalFormattedNum}
                    {versao && versao !== '1.0' && (
                      <span className="ml-1.5 text-xs text-white">v{versao}</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-slate-50 border-t border-slate-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <div>
              Data de Emissão: <strong className="text-slate-900">{formatDate(data)}</strong>
            </div>
            {validade && (
              <div>
                Validade da Proposta:{' '}
                <strong className="text-slate-900">{formatDate(validade)}</strong>
              </div>
            )}
            {vendedor && (
              <div>
                Consultor Responsável: <strong className="text-slate-900">{vendedor.name}</strong>
              </div>
            )}
          </div>
        </div>

        {/* Dados do Cliente */}
        <section className="mb-6 p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs">
          <div className="flex items-center gap-2 mb-2 font-bold text-slate-800 uppercase tracking-wider text-[11px]">
            <Building className="h-3.5 w-3.5 text-blue-900" />
            Dados do Cliente
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-700">
            <div>
              <span className="text-slate-500">Razão Social / Nome:</span>{' '}
              <strong className="text-slate-900">{cliente?.nome_razao || 'Não informado'}</strong>
            </div>
            <div>
              <span className="text-slate-500">CNPJ / CPF:</span>{' '}
              <strong className="text-slate-900">
                {cliente?.documento ? formatCPFCNPJ(cliente.documento) : 'Não informado'}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Contato:</span>{' '}
              <strong className="text-slate-900">{cliente?.contato_nome || 'Aos cuidados'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Telefone:</span>{' '}
              <strong className="text-slate-900">
                {cliente?.telefone ? formatPhone(cliente.telefone) : 'Não informado'}
              </strong>
            </div>
            {cliente?.logradouro && (
              <div className="sm:col-span-2">
                <span className="text-slate-500">Endereço (Sede/Faturamento):</span>{' '}
                <strong className="text-slate-900">
                  {cliente.logradouro}, {cliente.numero || 's/n'} — {cliente.bairro || ''},{' '}
                  {cliente.cidade || ''}-{cliente.uf || ''}
                  {cliente.cep ? ` · CEP ${formatCEP(cliente.cep)}` : ''}
                </strong>
              </div>
            )}
          </div>

          {/* Local de Execução da Atividade / Unidade Selecionada */}
          {endereco_execucao && (
            <div className="mt-3 p-3 rounded-md bg-amber-50/70 border border-amber-200 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase text-amber-900 flex items-center gap-1.5 mb-1">
                    <MapPin className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    <span>Local de Execução:</span>{' '}
                    <span className="text-slate-900 font-black">
                      {endereco_execucao.nome_unidade || 'Unidade de Atendimento'}
                    </span>
                  </div>
                  <div className="text-slate-700 text-[11px] leading-relaxed">
                    {endereco_execucao.logradouro ? (
                      <div>
                        {endereco_execucao.logradouro}
                        {endereco_execucao.numero ? `, ${endereco_execucao.numero}` : ', s/n'}
                        {endereco_execucao.complemento ? ` (${endereco_execucao.complemento})` : ''}
                      </div>
                    ) : null}
                    {(endereco_execucao.bairro ||
                      endereco_execucao.cidade ||
                      endereco_execucao.uf) && (
                      <div>
                        {endereco_execucao.bairro ? `${endereco_execucao.bairro}, ` : ''}
                        {endereco_execucao.cidade || ''}
                        {endereco_execucao.uf ? `/${endereco_execucao.uf}` : ''}
                      </div>
                    )}
                    {endereco_execucao.cep && <div>CEP: {formatCEP(endereco_execucao.cep)}</div>}
                  </div>
                </div>

                <div className="space-y-1 md:border-l md:border-amber-200 md:pl-3 text-[11px] text-slate-700 flex flex-col justify-center">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-900 mb-0.5">
                    Contato no Local
                  </div>
                  {endereco_execucao.contato_nome && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-500">Responsável:</span>
                      <span className="font-semibold text-slate-900">
                        {endereco_execucao.contato_nome}
                      </span>
                    </div>
                  )}
                  {endereco_execucao.contato_telefone && (
                    <div className="flex items-center gap-1.5">
                      <Phone className="h-3 w-3 text-amber-700 shrink-0" />
                      <span className="font-medium text-slate-900">
                        {formatPhone(endereco_execucao.contato_telefone)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Escopo do Projeto */}
        {descricao && (
          <section className="mb-6">
            <h3 className="text-xs font-bold text-blue-950 uppercase tracking-wider mb-2 border-b border-blue-950/20 pb-1">
              Objeto da Proposta / Escopo Técnico
            </h3>
            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line bg-slate-50/50 p-3 rounded border border-slate-200">
              {descricao}
            </p>
          </section>
        )}

        {/* ======================================================== */}
        {/* SEÇÕES POR AMBIENTE (FASES DO PROJETO)                    */}
        {/* Sempre visível como seção com cabeçalho, mesmo sem sistema */}
        {/* Cada seção termina com subtotal daquele ambiente           */}
        {/* ======================================================== */}
        {ambientesAgrupados.map((amb, ambIdx) => {
          const hasMultipleAmbs = ambientesAgrupados.length > 1
          const isFaseLabel =
            amb.nome.toLowerCase().includes('fase') ||
            amb.nome.toLowerCase().includes('etapa') ||
            hasMultipleAmbs

          return (
            <div
              key={amb.nome || ambIdx}
              className="mb-6 rounded-lg border-2 border-slate-200 bg-white shadow-2xs overflow-hidden"
            >
              {/* Cabeçalho da Seção do Ambiente / Fase */}
              <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-slate-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b-2 border-amber-400">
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
                    <table className="w-full text-xs text-left min-w-[320px]">
                      <thead className="bg-slate-50 text-slate-700 border-b border-slate-200 font-bold text-[11px]">
                        <tr>
                          <th className="py-2 px-3 text-slate-900">Descrição do Serviço</th>
                          <th className="py-2 px-2 text-center w-16 text-slate-900">Qtd</th>
                          {!ocultar_valores_servicos && (
                            <>
                              <th className="py-2 px-2 text-right w-24 text-slate-900">Unitário</th>
                              <th className="py-2 px-3 text-right w-24 text-slate-900">Total</th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {amb.servicos.map((s, idx) => (
                          <tr key={s.id || idx} className="hover:bg-slate-50">
                            <td className="py-2 px-3 font-medium text-slate-800">{s.nome_item}</td>
                            <td className="py-2 px-2 text-center font-mono">{s.quantidade}</td>
                            {!ocultar_valores_servicos && (
                              <>
                                <td className="py-2 px-2 text-right font-mono text-slate-600">
                                  {formatCurrency(s.preco_unitario)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900">
                                  {formatCurrency(s.subtotal)}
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

              {/* Tabela de Produtos deste Ambiente */}
              {amb.produtos.length > 0 && (
                <div>
                  <div className="bg-slate-100/90 text-slate-800 px-4 py-1.5 flex items-center justify-between border-b border-slate-200">
                    <span className="text-[11px] font-black uppercase tracking-wider text-blue-950 flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                      Equipamentos e Materiais
                    </span>
                    <span className="text-[10px] text-slate-600 font-semibold">
                      {amb.produtos.length} {amb.produtos.length === 1 ? 'item' : 'itens'}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs min-w-[320px]">
                      <thead className="bg-slate-50 text-slate-700 border-b border-slate-200 font-bold text-[11px]">
                        <tr>
                          <th className="py-2 px-3 text-slate-900">Item / Descrição</th>
                          <th className="py-2 px-2 text-center w-16 text-slate-900">Qtd</th>
                          <th className="py-2 px-2 text-right w-24 text-slate-900">Unitário</th>
                          <th className="py-2 px-3 text-right w-24 text-slate-900">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {amb.produtos.map((p, idx) => (
                          <tr key={p.id || idx} className="hover:bg-slate-50">
                            <td className="py-2 px-3 font-medium text-slate-800">{p.nome_item}</td>
                            <td className="py-2 px-2 text-center font-mono">{p.quantidade}</td>
                            <td className="py-2 px-2 text-right font-mono text-slate-600">
                              {formatCurrency(p.preco_unitario)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900">
                              {formatCurrency(p.subtotal)}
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
                    Custo da Fase / {amb.nome}:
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

        {/* Resumo do Quadro de Valores (Uma linha por ambiente + descontos) */}
        <div className="mb-4 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs space-y-2">
          <div className="text-slate-800 font-bold uppercase text-[11px] border-b border-slate-200 pb-1 mb-2 flex items-center justify-between">
            <span>Resumo do Quadro de Valores por Ambiente / Fase</span>
            <span className="text-[10px] text-slate-500 font-normal">BRL</span>
          </div>

          {/* Uma linha por ambiente */}
          <div className="divide-y divide-slate-100">
            {ambientesAgrupados.map((amb, idx) => (
              <div key={amb.nome || idx} className="flex justify-between py-1.5 text-slate-700">
                <span className="font-semibold flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-900" />
                  {amb.nome}
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {formatCurrency(amb.subtotal)}
                </span>
              </div>
            ))}
          </div>

          {/* Linha de Frete — apenas demonstrativa: o valor total (proposal.valor)
              já inclui o frete; só aparece quando existe valor (> 0). */}
          {Number(frete) > 0 && (
            <div className="flex justify-between py-1.5 text-slate-700">
              <span className="font-semibold flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-blue-900" />
                Frete
              </span>
              <span className="font-mono font-bold text-slate-900">
                {formatCurrency(Number(frete))}
              </span>
            </div>
          )}

          {hasDescontos && (
            <div className="pt-2 border-t border-slate-200 space-y-1.5">
              {hasDescontoServicos && (
                <div className="flex justify-between text-rose-700 font-medium">
                  <span>
                    Desconto Serviços (
                    {descServicosTipo === 'percentual' ? `${descServicosValor}%` : 'R$'}):
                  </span>
                  <span className="font-mono font-bold">
                    -{formatCurrency(discountsCalc.descontoServicosCalculado)}
                  </span>
                </div>
              )}
              {hasDescontoMateriais && (
                <div className="flex justify-between text-rose-700 font-medium">
                  <span>
                    Desconto Materiais/Mão de Obra (
                    {descMateriaisTipo === 'percentual' ? `${descMateriaisValor}%` : 'R$'}):
                  </span>
                  <span className="font-mono font-bold">
                    -{formatCurrency(discountsCalc.descontoMateriaisCalculado)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-emerald-800 font-bold pt-1 border-t border-slate-200">
                <span>Economia Total em Descontos:</span>
                <span className="font-mono text-emerald-700">
                  -{formatCurrency(discountsCalc.totalDescontos)}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="mb-8 p-4 rounded-lg bg-blue-950 text-white flex flex-col sm:flex-row items-center justify-between gap-3 shadow-sm">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-amber-400 font-bold">
              {hasDescontos ? 'Investimento Total Líquido' : 'Investimento Total'}
            </div>
            <div className="text-xs text-blue-200">
              {hasDescontos
                ? 'Fornecimento de materiais, equipamentos e serviços com descontos aplicados'
                : 'Fornecimento de materiais, equipamentos e serviços conforme escopo'}
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black font-mono text-amber-300">
            {formatCurrency(totalGeral)}
          </div>
        </div>

        {/* Condições de Pagamento e Prazo */}
        <section className="mb-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
            <div className="flex items-center gap-1.5 font-bold text-slate-800 mb-1.5">
              <CreditCard className="h-4 w-4 text-blue-900" />
              Condições de Pagamento
            </div>
            {/* Regra do usuário: NÃO mostrar a modalidade (forma_pagamento_tipo,
                ex. "Sinal (30% a 50%) + Parcelas (2 a 5)") — somente as condições
                escolhidas (forma_pagamento_detalhe). Igual ao PDF do WhatsApp. */}
            {forma_pagamento_detalhe && (
              <div className="text-slate-700 leading-relaxed font-semibold">
                {forma_pagamento_detalhe}
              </div>
            )}
            {condicoes_pagamento_texto && (
              <div className="text-slate-500 text-[10px] mt-2 border-t border-slate-200 pt-1.5">
                {condicoes_pagamento_texto}
              </div>
            )}
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50">
            <div className="flex items-center gap-1.5 font-bold text-slate-800 mb-1.5">
              <Clock className="h-4 w-4 text-blue-900" />
              Prazo de Execução & Garantia
            </div>
            <div className="text-slate-700 text-[11px]">
              Prazo previsto:{' '}
              <strong className="text-slate-900">{prazo_execucao || 'A combinar'}</strong>
            </div>
            <div className="text-slate-600 text-[10px] mt-2 border-t border-slate-200 pt-1.5 leading-relaxed">
              {condicoes_garantia_texto ||
                'Garantia de 12 meses para equipamentos contra defeitos de fabricação e 90 dias para mão de obra.'}
            </div>
          </div>
        </section>

        {/* Observações Gerais */}
        {observacoes_padrao_texto && (
          <section className="mb-8 p-3 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
            <strong className="text-slate-800 block mb-1">Observações Gerais:</strong>
            {observacoes_padrao_texto}
          </section>
        )}

        {/* Assinatura da Empresa */}
        <div className="mt-8 pt-6 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="text-center sm:text-left">
            <div className="h-16 flex items-end justify-center sm:justify-start">
              <img
                src={empresa?.assinatura_url || rdAssinaturaUrl}
                alt="Assinatura Responsável Técnico"
                className="max-h-14 object-contain select-none"
              />
            </div>
            <div className="font-bold text-xs text-slate-900 mt-1">
              {empresa?.responsavel_tecnico || 'Rogério Del Frate'}
            </div>
            <div className="text-[10px] text-slate-500">
              {empresa?.crea_responsavel || 'CREASP - 5061347568'} · Diretor Técnico
            </div>
          </div>

          <div className="text-center sm:text-right text-[10px] text-slate-500 space-y-0.5">
            <div className="font-bold text-slate-800">
              {empresa?.nome || 'RD ENGENHARIA E SEGURANÇA LTDA'}
            </div>
            <div>CNPJ: {empresa?.cnpj || '34.324.237/0001-40'}</div>
            <div>{empresa?.endereco || 'São Paulo - SP'}</div>
            <div>{empresa?.telefone || '11 2638-3215'} · rd-engseg.com</div>
          </div>
        </div>

        {/* Bloco de Chamada para Ação no Rodapé (Mobile First) */}
        {!isFinalized && (
          <div className="mt-10 p-5 sm:p-6 rounded-2xl bg-gradient-to-b from-slate-50 to-teal-50/30 border-2 border-teal-200/80 text-center space-y-3 print:hidden shadow-xs">
            <div className="inline-flex p-2 rounded-full bg-teal-100 text-teal-800 mb-1">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h4 className="text-sm sm:text-base font-bold text-slate-900">
              Aprovação Segura de Proposta Comercial
            </h4>
            <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
              Para sua segurança jurídica e mitigação de aprovações indevidas, o processo exige
              validação do código enviado para o e-mail autorizado do cliente.
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-2 max-w-md mx-auto">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openFlowForAction('recusar')}
                className="text-xs text-rose-700 border-rose-200 hover:bg-rose-50 h-10 order-2 sm:order-1"
              >
                <XCircle className="h-4 w-4 mr-1.5 text-rose-600" />
                Recusar Proposta
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => openFlowForAction('aceitar')}
                className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-6 shadow-sm h-10 order-1 sm:order-2"
              >
                <ShieldCheck className="h-4 w-4 mr-1.5" />
                Validar e Aprovar Proposta
              </Button>
            </div>
          </div>
        )}
      </main>

      {/* DIÁLOGO MULTI-ETAPAS COM VALIDAÇÃO DE IDENTIDADE POR E-MAIL */}
      <Dialog open={approvalModalOpen} onOpenChange={setApprovalModalOpen}>
        <DialogContent className="max-w-md p-0 gap-0 overflow-hidden rounded-2xl">
          {/* Header do Diálogo */}
          <div className="bg-slate-900 text-white p-5 border-b border-slate-800">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className={`h-9 w-9 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 ${
                    targetAction === 'aceitar'
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'bg-rose-500/20 text-rose-400'
                  }`}
                >
                  {targetAction === 'aceitar' ? (
                    <ShieldCheck className="h-5 w-5" />
                  ) : (
                    <XCircle className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <DialogTitle className="text-sm font-bold text-white flex items-center gap-2">
                    {targetAction === 'aceitar' ? 'Aprovação de Proposta' : 'Recusa de Proposta'}
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                      {proposalFormattedNum}
                    </span>
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-400 mt-0.5">
                    Etapa{' '}
                    {currentStep === 'email'
                      ? '1 de 3: Identificação'
                      : currentStep === 'codigo'
                        ? '2 de 3: Código de Validação'
                        : '3 de 3: Deliberação Final'}
                  </DialogDescription>
                </div>
              </div>
            </div>

            {/* Indicador de Passos */}
            <div className="grid grid-cols-3 gap-1.5 mt-4">
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  currentStep === 'email' ||
                  currentStep === 'codigo' ||
                  currentStep === 'deliberacao'
                    ? 'bg-emerald-500'
                    : 'bg-slate-700'
                }`}
              />
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  currentStep === 'codigo' || currentStep === 'deliberacao'
                    ? 'bg-emerald-500'
                    : 'bg-slate-700'
                }`}
              />
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  currentStep === 'deliberacao' ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              />
            </div>
          </div>

          <div className="p-5 space-y-4">
            {/* Mensagem de Erro da Etapa */}
            {stepError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2 animate-in fade-in">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                <div className="flex-1 leading-relaxed">{stepError}</div>
              </div>
            )}

            {/* Mensagem de Sucesso da Etapa */}
            {stepSuccessMsg && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2 animate-in fade-in">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                <div className="flex-1 leading-relaxed">{stepSuccessMsg}</div>
              </div>
            )}

            {/* ETAPA 1: INFORMAR O E-MAIL DO CLIENTE */}
            {currentStep === 'email' && (
              <form onSubmit={handleRequestCode} className="space-y-4">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="auth-email"
                    className="text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                  >
                    <Mail className="h-3.5 w-3.5 text-teal-700" />
                    E-mail do Representante Autorizado
                  </Label>
                  <Input
                    id="auth-email"
                    type="email"
                    placeholder="ex: contato@suaempresa.com.br"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    autoFocus
                    required
                    className="h-10 text-xs bg-slate-50 focus:bg-white"
                  />
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Informe o e-mail cadastrado na ficha do cliente junto à RD. Um código de
                    segurança de 6 dígitos será enviado instantaneamente.
                  </p>
                </div>

                {/* Dica de e-mails mascarados se existirem */}
                {proposalData.emails_autorizados_mascarados &&
                  proposalData.emails_autorizados_mascarados.length > 0 && (
                    <div className="p-2.5 rounded-md bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                      <span className="font-semibold block text-slate-700 mb-0.5">
                        Contatos cadastrados para este cliente:
                      </span>
                      <div className="flex flex-wrap gap-1 mt-1 font-mono">
                        {proposalData.emails_autorizados_mascarados.map((em, idx) => (
                          <Badge
                            key={idx}
                            variant="outline"
                            className="bg-white text-slate-700 text-[10px]"
                          >
                            {em}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                <DialogFooter className="pt-2 flex flex-row items-center justify-between sm:justify-between">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setApprovalModalOpen(false)}
                    className="text-xs"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    variant="default"
                    size="sm"
                    disabled={stepLoading || !emailInput.trim()}
                    className="text-xs bg-teal-700 hover:bg-teal-800 text-white h-9 px-4 font-semibold"
                  >
                    {stepLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                    ) : (
                      <ArrowRight className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    Enviar Código
                  </Button>
                </DialogFooter>
              </form>
            )}

            {/* ETAPA 2: DIGITAR O CÓDIGO DE 6 DÍGITOS */}
            {currentStep === 'codigo' && (
              <form onSubmit={handleValidateCode} className="space-y-4">
                <div className="text-center p-3 rounded-lg bg-teal-50/50 border border-teal-100">
                  <KeyRound className="h-6 w-6 text-teal-700 mx-auto mb-1" />
                  <p className="text-xs text-slate-700 font-medium">
                    Enviamos um código de 6 dígitos para:
                  </p>
                  <p className="text-xs font-mono font-bold text-teal-950 mt-0.5">
                    {maskedEmailSent || emailInput}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="auth-code"
                    className="text-xs font-semibold text-slate-800 text-center block"
                  >
                    Digite o Código de 6 Dígitos
                  </Label>
                  <Input
                    id="auth-code"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    placeholder="000000"
                    value={codigoInput}
                    onChange={(e) => setCodigoInput(e.target.value.replace(/\D/g, ''))}
                    autoFocus
                    required
                    className="h-12 text-center text-xl font-mono tracking-widest font-bold bg-slate-50 focus:bg-white"
                  />
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-slate-500">Válido por 15 minutos</span>
                    <button
                      type="button"
                      onClick={handleResendCode}
                      disabled={resendCooldown > 0 || stepLoading}
                      className="text-[11px] text-teal-700 hover:text-teal-900 font-medium disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {resendCooldown > 0
                        ? `Reenviar código em ${resendCooldown}s`
                        : 'Reenviar código'}
                    </button>
                  </div>
                </div>

                <DialogFooter className="pt-2 flex flex-row items-center justify-between sm:justify-between">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setCurrentStep('email')
                      setStepError(null)
                    }}
                    className="text-xs"
                  >
                    <ArrowLeft className="h-3.5 w-3.5 mr-1" />
                    Alterar E-mail
                  </Button>
                  <Button
                    type="submit"
                    variant="default"
                    size="sm"
                    disabled={stepLoading || codigoInput.length !== 6}
                    className="text-xs bg-teal-700 hover:bg-teal-800 text-white h-9 px-4 font-semibold"
                  >
                    {stepLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    Validar Código
                  </Button>
                </DialogFooter>
              </form>
            )}

            {/* ETAPA 3: NOME COMPLETO E DELIBERAÇÃO FINAL */}
            {currentStep === 'deliberacao' && (
              <div className="space-y-4">
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                  <div className="flex-1">
                    Identidade validada com sucesso via <strong>{emailInput}</strong>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="aprovador-nome"
                    className="text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                  >
                    <User className="h-3.5 w-3.5 text-teal-700" />
                    Seu Nome Completo (Obrigatório)
                  </Label>
                  <Input
                    id="aprovador-nome"
                    type="text"
                    placeholder="Ex: Carlos Eduardo de Oliveira"
                    value={nomeInput}
                    onChange={(e) => setNomeInput(e.target.value)}
                    autoFocus
                    required
                    className="h-10 text-xs bg-slate-50 focus:bg-white"
                  />
                  <p className="text-[11px] text-slate-500">
                    Seu nome completo e e-mail validado serão registrados na trilha de auditoria
                    desta proposta para efeito legal.
                  </p>
                </div>

                {/* Se a ação for recusa, campo opcional de motivo */}
                {targetAction === 'recusar' && (
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="motivo-recusa-final"
                      className="text-xs font-semibold text-slate-800"
                    >
                      Motivo / Justificativa da Recusa (Opcional)
                    </Label>
                    <Textarea
                      id="motivo-recusa-final"
                      rows={2}
                      placeholder="Ex: Valor acima do orçamento, prazo ou escopo..."
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      className="text-xs"
                    />
                  </div>
                )}

                <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
                  {targetAction === 'aceitar' ? (
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      onClick={() => handleFinalizeAction('aceitar')}
                      disabled={submittingFinalAction || nomeInput.trim().length < 3}
                      className="w-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold h-10 shadow-sm"
                    >
                      {submittingFinalAction ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 mr-1.5" />
                      )}
                      Confirmar Aprovação da Proposta
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => handleFinalizeAction('recusar')}
                      disabled={submittingFinalAction || nomeInput.trim().length < 3}
                      className="w-full text-xs bg-rose-600 hover:bg-rose-700 text-white font-semibold h-10 shadow-sm"
                    >
                      {submittingFinalAction ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                      ) : (
                        <XCircle className="h-4 w-4 mr-1.5" />
                      )}
                      Confirmar Recusa da Proposta
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={submittingFinalAction}
                    onClick={() => setApprovalModalOpen(false)}
                    className="text-xs text-slate-500"
                  >
                    Voltar depois
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default PublicProposalApprovalPage
