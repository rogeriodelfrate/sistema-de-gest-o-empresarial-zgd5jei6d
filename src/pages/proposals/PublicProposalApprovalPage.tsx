import React, { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  CheckCircle2,
  XCircle,
  FileText,
  Printer,
  ShieldCheck,
  Building,
  UserCheck,
  AlertTriangle,
  Loader2,
  Calendar,
  CreditCard,
  Phone,
  Mail,
  MapPin,
  Clock,
  ExternalLink,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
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
import { rdLogoUrl } from '@/assets/logo'
import { resolveCompanyLogoUrl, handleCompanyLogoError } from '@/lib/companyLogo'
import { rdAssinaturaUrl } from '@/assets/assinatura'
import { generateProjectForAcceptedProposal } from '@/services/projectCostService'

interface ProposalPublicData {
  id: string
  numero: string
  versao: string
  descricao: string
  valor: number
  data: string
  validade: string
  status: string
  respondido_em?: string | null
  public_response_at?: string | null
  motivo_recusa?: string | null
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

export const PublicProposalApprovalPage: React.FC = () => {
  const { token } = useParams<{ token: string }>()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [proposalData, setProposalData] = useState<ProposalPublicData | null>(null)

  // Estados de confirmação
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [submittingAction, setSubmittingAction] = useState(false)
  const [actionSuccess, setActionSuccess] = useState<'Aceita' | 'Rejeitada' | null>(null)
  const [actionMessage, setActionMessage] = useState<string>('')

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

        // Usar pb.send para chamar o endpoint seguro no PocketBase backend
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

  // Aceitar Proposta
  const handleAcceptProposal = async () => {
    if (!token || submittingAction) return
    try {
      setSubmittingAction(true)
      const json = await pb.send<any>(
        `/backend/v1/rd/public/propostas/${encodeURIComponent(token)}/responder`,
        {
          method: 'POST',
          body: {
            acao: 'aceitar',
          },
          requestKey: null,
        },
      )

      if (!json || !json.ok) {
        throw new Error(json?.message || 'Falha ao confirmar o aceite da proposta.')
      }

      setActionSuccess('Aceita')
      setActionMessage(
        json.sinal_gerado
          ? `Proposta aprovada com sucesso! A fatura de entrada no valor de ${formatCurrency(
              json.valor_sinal || 0,
            )} e o Projeto de Execução foram gerados para continuidade dos trabalhos.`
          : 'Proposta aprovada com sucesso! O Projeto de Execução foi gerado e nossa equipe entrará em contato para agendamento do início dos serviços.',
      )

      if (proposalData) {
        setProposalData({
          ...proposalData,
          status: 'Aceita',
          respondido_em: json.respondido_em,
        })
      }

      // Garantir geração do projeto no cliente caso o webhook do backend não o tenha gerado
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
        console.warn('Tentativa de criação do projeto no aceite público:', projClientErr)
      }
    } catch (err: any) {
      alert(err?.message || 'Ocorreu um erro ao aceitar a proposta. Tente novamente.')
    } finally {
      setSubmittingAction(false)
    }
  }

  // Recusar Proposta
  const handleRejectProposal = async () => {
    if (!token || submittingAction) return
    try {
      setSubmittingAction(true)
      const json = await pb.send<any>(
        `/backend/v1/rd/public/propostas/${encodeURIComponent(token)}/responder`,
        {
          method: 'POST',
          body: {
            acao: 'recusar',
            motivo: rejectReason,
          },
          requestKey: null,
        },
      )

      if (!json || !json.ok) {
        throw new Error(json?.message || 'Falha ao registrar a recusa da proposta.')
      }

      setRejectDialogOpen(false)
      setActionSuccess('Rejeitada')
      setActionMessage('Retorno registrado com sucesso. Agradecemos pelo seu tempo e avaliação.')

      if (proposalData) {
        setProposalData({
          ...proposalData,
          status: 'Rejeitada',
          respondido_em: json.respondido_em,
          motivo_recusa: rejectReason,
        })
      }
    } catch (err: any) {
      alert(err?.message || 'Ocorreu um erro ao recusar a proposta. Tente novamente.')
    } finally {
      setSubmittingAction(false)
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
    data,
    validade,
    status,
    cliente,
    empresa,
    items = [],
    condicoes_garantia_texto,
    condicoes_pagamento_texto,
    observacoes_padrao_texto,
    forma_pagamento_tipo,
    forma_pagamento_detalhe,
    prazo_execucao,
    vendedor,
    endereco_execucao,
  } = proposalData

  const proposalFormattedNum = formatProposalNumberDisplay(numero)
  const produtos = items.filter((i) => i.tipo_item === 'produto')
  const servicos = items.filter((i) => i.tipo_item === 'servico')
  const totalProdutos = produtos.reduce((acc, it) => acc + (it.subtotal || 0), 0)
  const totalServicos = servicos.reduce((acc, it) => acc + (it.subtotal || 0), 0)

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
    <div className="min-h-screen bg-slate-200/80 text-slate-800 py-4 sm:py-8 px-2 sm:px-4 print:bg-white print:p-0">
      {/* Top Banner de Ações com Aprovação/Recusa em Destaque */}
      <header className="max-w-4xl mx-auto mb-4 bg-white border border-slate-200 rounded-xl p-4 shadow-sm print:hidden">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 bg-blue-900 text-white rounded-lg flex items-center justify-center font-bold text-sm shrink-0">
              RD
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold text-slate-900">
                  Proposta Comercial {proposalFormattedNum}
                </h1>
                <Badge variant="outline" className="text-[10px] font-mono bg-slate-50">
                  ver {versao || '1.0'}
                </Badge>
              </div>
              <p className="text-xs text-slate-500">
                Cliente:{' '}
                <strong className="text-slate-800">{cliente?.nome_razao || 'Cliente'}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              className="h-9 text-xs"
            >
              <Printer className="h-3.5 w-3.5 mr-1.5" />
              Imprimir / PDF
            </Button>

            {!isFinalized && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setRejectDialogOpen(true)}
                  disabled={submittingAction}
                  className="h-9 text-xs text-rose-700 border-rose-200 hover:bg-rose-50 hover:text-rose-800"
                >
                  <XCircle className="h-3.5 w-3.5 mr-1.5 text-rose-600" />
                  Recusar
                </Button>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={handleAcceptProposal}
                  disabled={submittingAction}
                  className="h-9 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-xs"
                >
                  {submittingAction ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  Aceitar Proposta
                </Button>
              </>
            )}

            {status === 'Aceita' && (
              <Badge className="bg-emerald-100 text-emerald-900 border-emerald-300 text-xs py-1 px-3">
                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
                Proposta Aceita
              </Badge>
            )}

            {status === 'Rejeitada' && (
              <Badge className="bg-rose-100 text-rose-900 border-rose-300 text-xs py-1 px-3">
                <XCircle className="h-3.5 w-3.5 mr-1.5 text-rose-600" />
                Proposta Recusada
              </Badge>
            )}
          </div>
        </div>

        {/* Banner de Feedback de Aceite ou Recusa */}
        {actionSuccess && (
          <div
            className={`mt-3 p-3 rounded-lg text-xs flex items-center gap-2.5 ${
              actionSuccess === 'Aceita'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border border-rose-200 text-rose-900'
            }`}
          >
            {actionSuccess === 'Aceita' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 text-rose-600 shrink-0" />
            )}
            <div className="flex-1">
              <strong>
                {actionSuccess === 'Aceita' ? 'Proposta Aprovada!' : 'Proposta Recusada!'}
              </strong>{' '}
              {actionMessage ||
                (actionSuccess === 'Aceita'
                  ? 'Obrigado pela confiança! Nossos engenheiros já receberam sua aprovação.'
                  : 'Registramos sua decisão com sucesso.')}
            </div>
          </div>
        )}
      </header>

      {/* DOCUMENTO OFICIAL RD (Fiel ao RDDocumentLayout impresso) */}
      <main
        className="max-w-4xl mx-auto bg-white text-slate-900 shadow-xl border border-slate-200/80 rounded-sm p-6 sm:p-10 print:p-0 print:border-0 print:shadow-none print:max-w-none print:m-0"
        style={{
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
          color: '#0f172a',
          lineHeight: '1.45',
        }}
      >
        {/* Cabeçalho Corporativo */}
        <div className="rounded-lg overflow-hidden border border-blue-950/20 shadow-sm mb-6 print:rounded-none print:shadow-none print:border-b print:border-t-0 print:border-l-0 print:border-r-0 print:border-blue-950">
          <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-slate-900 text-white px-5 sm:px-6 py-4 relative">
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

          <div className="bg-slate-50 border-t border-slate-200 px-5 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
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

          {/* Local de Execução da Atividade / Unidade Selecionada (Destaque Âmbar) */}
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
                  {cliente?.logradouro &&
                    endereco_execucao.nome_unidade &&
                    endereco_execucao.nome_unidade !== 'Matriz / Principal' && (
                      <div className="pt-1 text-[10px] text-slate-500 border-t border-amber-200/60">
                        <span className="font-semibold">Sede / Faturamento:</span>{' '}
                        {cliente.cidade || ''}/{cliente.uf || ''}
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

        {/* Tabela de Produtos e Equipamentos */}
        {produtos.length > 0 && (
          <section className="mb-6">
            <h3 className="text-xs font-bold text-blue-950 uppercase tracking-wider mb-2 border-b border-blue-950/20 pb-1 flex items-center justify-between">
              <span>Equipamentos e Materiais</span>
              <span className="text-[11px] font-mono text-slate-600">
                Subtotal: {formatCurrency(totalProdutos)}
              </span>
            </h3>
            <div className="border border-slate-200 rounded overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-semibold">
                  <tr>
                    <th className="p-2 sm:p-2.5">Item / Descrição</th>
                    <th className="p-2 sm:p-2.5 text-center w-16">Qtd</th>
                    <th className="p-2 sm:p-2.5 text-right w-24">Unitário</th>
                    <th className="p-2 sm:p-2.5 text-right w-24">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {produtos.map((item, idx) => (
                    <tr key={item.id || idx} className="hover:bg-slate-50">
                      <td className="p-2 sm:p-2.5 font-medium text-slate-800">
                        {item.nome_item}
                        {item.ambiente && item.ambiente !== 'Geral' && (
                          <span className="block text-[10px] text-slate-400">
                            Local: {item.ambiente}
                          </span>
                        )}
                      </td>
                      <td className="p-2 sm:p-2.5 text-center font-mono">{item.quantidade}</td>
                      <td className="p-2 sm:p-2.5 text-right font-mono text-slate-600">
                        {formatCurrency(item.preco_unitario)}
                      </td>
                      <td className="p-2 sm:p-2.5 text-right font-mono font-semibold text-slate-900">
                        {formatCurrency(item.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Tabela de Serviços Especializados */}
        {servicos.length > 0 && (
          <section className="mb-6">
            <h3 className="text-xs font-bold text-blue-950 uppercase tracking-wider mb-2 border-b border-blue-950/20 pb-1 flex items-center justify-between">
              <span>Mão de Obra e Serviços Especializados</span>
              <span className="text-[11px] font-mono text-slate-600">
                Subtotal: {formatCurrency(totalServicos)}
              </span>
            </h3>
            <div className="border border-slate-200 rounded overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-semibold">
                  <tr>
                    <th className="p-2 sm:p-2.5">Descrição do Serviço</th>
                    <th className="p-2 sm:p-2.5 text-center w-16">Qtd</th>
                    <th className="p-2 sm:p-2.5 text-right w-24">Unitário</th>
                    <th className="p-2 sm:p-2.5 text-right w-24">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {servicos.map((item, idx) => (
                    <tr key={item.id || idx} className="hover:bg-slate-50">
                      <td className="p-2 sm:p-2.5 font-medium text-slate-800">{item.nome_item}</td>
                      <td className="p-2 sm:p-2.5 text-center font-mono">{item.quantidade}</td>
                      <td className="p-2 sm:p-2.5 text-right font-mono text-slate-600">
                        {formatCurrency(item.preco_unitario)}
                      </td>
                      <td className="p-2 sm:p-2.5 text-right font-mono font-semibold text-slate-900">
                        {formatCurrency(item.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Totalizador Comercial e Detalhamento de Descontos */}
        {hasDescontos && (
          <div className="mb-4 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1.5">
            <div className="text-slate-700 font-bold uppercase text-[11px] border-b border-slate-200 pb-1 mb-2">
              Resumo Financeiro & Descontos Concedidos
            </div>
            {servicos.length > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Subtotal Serviços:</span>
                <span className="font-mono font-semibold">{formatCurrency(totalServicos)}</span>
              </div>
            )}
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
            {produtos.length > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Subtotal Materiais & Equipamentos:</span>
                <span className="font-mono font-semibold">{formatCurrency(totalProdutos)}</span>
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
            <div className="flex justify-between text-emerald-800 font-bold pt-1.5 border-t border-slate-200">
              <span>Economia Total em Descontos:</span>
              <span className="font-mono text-emerald-700">
                -{formatCurrency(discountsCalc.totalDescontos)}
              </span>
            </div>
          </div>
        )}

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
            <div className="text-slate-700 leading-relaxed font-semibold">
              {forma_pagamento_tipo || '50% Sinal + 50% ao Término'}
            </div>
            {forma_pagamento_detalhe && (
              <div className="text-slate-600 text-[11px] mt-1">{forma_pagamento_detalhe}</div>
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

        {/* Botões de Ação na parte inferior do documento */}
        {!isFinalized && (
          <div className="mt-10 p-6 rounded-xl bg-slate-50 border-2 border-dashed border-slate-300 text-center space-y-3 print:hidden">
            <h4 className="text-sm font-bold text-slate-900">
              Deseja aprovar esta proposta comercial?
            </h4>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Ao clicar em Aceitar, sua aprovação é registrada instantaneamente em nossos sistemas e
              nossa equipe dará início à mobilização dos serviços.
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRejectDialogOpen(true)}
                disabled={submittingAction}
                className="text-xs text-rose-700 border-rose-200 hover:bg-rose-50"
              >
                <XCircle className="h-4 w-4 mr-1.5 text-rose-600" />
                Recusar Proposta
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={handleAcceptProposal}
                disabled={submittingAction}
                className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-6 shadow-sm"
              >
                {submittingAction ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 mr-1.5" />
                )}
                Aceitar Proposta Agora
              </Button>
            </div>
          </div>
        )}
      </main>

      {/* Diálogo de Recusa */}
      <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <DialogContent className="max-w-md p-5 rounded-2xl">
          <DialogHeader className="text-left space-y-1">
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <XCircle className="h-4 w-4 text-rose-600" />
              Recusar Proposta Comercial
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Se desejar, informe o motivo ou observações para que nossa equipe possa ajustar as
              condições para seu projeto.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label htmlFor="reject-reason" className="text-xs font-semibold text-slate-700">
                Motivo / Justificativa (Opcional)
              </Label>
              <Textarea
                id="reject-reason"
                rows={3}
                placeholder="Ex: Valor acima do orçamento, prazo incompatível, necessidade de revisão de escopo..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="text-xs mt-1.5"
              />
            </div>
          </div>

          <DialogFooter className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRejectDialogOpen(false)}
              className="text-xs"
            >
              Voltar
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleRejectProposal}
              disabled={submittingAction}
              className="text-xs bg-rose-600 hover:bg-rose-700 text-white"
            >
              {submittingAction ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
              ) : (
                <XCircle className="h-3.5 w-3.5 mr-1.5" />
              )}
              Confirmar Recusa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default PublicProposalApprovalPage
