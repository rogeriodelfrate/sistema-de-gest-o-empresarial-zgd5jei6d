import React, { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  FileText,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertCircle,
  Clock,
  ArrowRight,
  FolderOpen,
  ShieldCheck,
  DollarSign,
  Package,
  Layers,
  Sliders,
  History,
  Sparkles,
  ExternalLink,
  Info,
  Check,
  X,
  FileCheck2,
  AlertTriangle,
  Upload,
  PackagePlus,
  Loader2,
  Calendar,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import pb from '@/lib/pocketbase/client'
import { InboundInvoiceModel, ProductModel, FiscalSettingsModel } from '@/types/erp'
import { formatCurrency, formatDate, formatCPFCNPJ } from '@/lib/formatters'
import { BotaoAcao } from '@/components/common/BotaoAcao'
import { revertInboundServicePayment } from '@/services/servicePaymentService'
import { useToast } from '@/hooks/use-toast'
import {
  fetchReceivedNfes,
  syncReceivedNfesBackend,
  manifestNfe,
  getFiscalSettings,
  updateAutomationRules,
  processAutomationsForInboundNfes,
  FocusReceivedNfeItem,
  AutomationExecutionReport,
} from '@/services/receivedInvoicesService'
import { getAllNfeItemLinks } from '@/services/nfeItemLinkService'
import { fetchAndPopulateInboundInvoiceItems } from '@/services/receivedInvoicesService'
import {
  ServiceInvoicePayDialog,
  type ServiceInvoicePayTarget,
} from '@/components/financial/ServiceInvoicePayDialog'
import {
  ServiceInvoiceScheduleDialog,
  type ServiceInvoiceScheduleTarget,
} from '@/components/financial/ServiceInvoiceScheduleDialog'
import { useAuth } from '@/contexts/AuthContext'

export function ReceivedInvoicesPage() {
  const { toast } = useToast()
  const navigate = useNavigate()
  const { user, hasPermission } = useAuth()

  // Estados principais
  const [loading, setLoading] = useState(false)
  const [polling, setPolling] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [activeTab, setActiveTab] = useState<'todas' | 'pendentes' | 'manifestadas' | 'entradas'>(
    'todas',
  )

  // Configurações fiscais e regras
  const [fiscalSettings, setFiscalSettings] = useState<FiscalSettingsModel | null>(null)
  const [rules, setRules] = useState({
    auto_manifestacao_nfe: false,
    auto_entrada_financeiro: false,
    auto_entrada_estoque: false,
  })
  const [savingRules, setSavingRules] = useState(false)

  // Status de detecção da API Focus NFe
  const [dfeStatus, setDfeStatus] = useState<{
    disponivel: boolean
    motivo?: string
    mensagem?: string
    ultimaConsulta?: string
    ambiente?: string
    provedor?: string
  }>({
    disponivel: true,
  })

  // Notas salvas no ERP e notas detectadas
  const [invoices, setInvoices] = useState<InboundInvoiceModel[]>([])
  const [detectedRemote, setDetectedRemote] = useState<FocusReceivedNfeItem[]>([])
  const [executionReports, setExecutionReports] = useState<AutomationExecutionReport[]>([])

  // Modal de detalhes / auditoria da nota
  const [selectedInvoice, setSelectedInvoice] = useState<InboundInvoiceModel | null>(null)
  const [auditModalOpen, setAuditModalOpen] = useState(false)

  // Modal de manifestação manual direta
  const [manifestModalOpen, setManifestModalOpen] = useState(false)
  const [targetManifestNota, setTargetManifestNota] = useState<{
    chave: string
    numero: string
    emitente: string
  } | null>(null)
  const [selectedManifestType, setSelectedManifestType] = useState<
    'ciencia' | 'confirmacao' | 'desconhecimento' | 'nao_realizada'
  >('confirmacao')
  const [manifestJustificativa, setManifestJustificativa] = useState('')
  const [submittingManifest, setSubmittingManifest] = useState(false)

  // Diálogos de pagamento de serviço recebido
  const [payTarget, setPayTarget] = useState<ServiceInvoicePayTarget | null>(null)
  const [payDialogOpen, setPayDialogOpen] = useState(false)
  const [scheduleTarget, setScheduleTarget] = useState<ServiceInvoiceScheduleTarget | null>(null)
  const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false)
  const [fetchingItemsId, setFetchingItemsId] = useState<string | null>(null)

  // Helpers de classificação e status
  const isServiceNota = (inv: InboundInvoiceModel) => {
    const st = String(inv.status || '')
    return (
      inv.tipo_documento === 'nfse' ||
      st === 'Processada sem Estoque' ||
      st === 'Dispensada de Manifestação SEFAZ' ||
      inv.dispensa_estoque_servico === true
    )
  }

  const isNfeMaterial = (inv: InboundInvoiceModel) => {
    return inv.tipo_documento !== 'nfse' && !inv.dispensa_estoque_servico
  }

  const canDarEntradaEstoque = (inv: InboundInvoiceModel) => {
    if (!isNfeMaterial(inv)) return false
    const statusLower = String(inv.status || '').toLowerCase()
    if (
      statusLower === 'processada com estoque' ||
      statusLower === 'processada sem estoque' ||
      statusLower === 'processado'
    ) {
      return false
    }

    const manifestTipo = (inv.manifestacao_tipo || '').toLowerCase()
    const manifestStatus = (inv.manifestacao_status || '').toLowerCase()
    const statusAuto = (inv.status_automacao || '').toLowerCase()

    const isManifestada =
      Boolean(inv.manifestacao_tipo) ||
      manifestTipo.includes('ciencia') ||
      manifestTipo.includes('ciência') ||
      manifestTipo.includes('confirm') ||
      manifestStatus.includes('ciencia') ||
      manifestStatus.includes('ciência') ||
      manifestStatus.includes('confirm') ||
      statusAuto.includes('manifestada')

    const hasItens = Array.isArray(inv.itens_json) && inv.itens_json.length > 0

    return isManifestada || hasItens
  }

  // "Alocar a Projeto" aparece para TODAS as notas já lançadas/conferidas — com estoque,
  // sem estoque ("Processada sem Estoque"), material ou despesa/serviço direto (NFS-e).
  // Fica escondido apenas para notas ainda em processamento (sem entrada/conferência) e
  // para Canceladas/Rejeitadas/Não Localizadas (cancelamento anula as alocações via hook
  // inbound_project_cost_cascade — não deve reabrir alocação). Mesma regra de /notas-compra.
  const canAlocarProjeto = (inv: InboundInvoiceModel) => {
    const statusLower = String(inv.status || '').toLowerCase()
    if (
      statusLower === 'cancelada' ||
      statusLower === 'rejeitada' ||
      statusLower === 'nao localizada'
    )
      return false
    const statusConfLower = String(inv.status_conferencia || '').toLowerCase()
    const statusAutoLower = String(inv.status_automacao || '').toLowerCase()
    const emitNome = (inv.emitente_nome || '').toUpperCase()
    const obs = (inv.observacoes || '').toLowerCase()
    const isAtlanta = emitNome.includes('ATLANTA')
    return (
      statusLower === 'processada com estoque' ||
      statusLower === 'processada sem estoque' ||
      statusLower === 'processado' ||
      statusLower === 'concluída' ||
      statusLower === 'concluida' ||
      statusConfLower === 'concluida' ||
      statusConfLower === 'concluída' ||
      statusConfLower === 'conferida' ||
      statusAutoLower === 'entrada completa gerada' ||
      statusAutoLower === 'entrada no estoque gerada' ||
      statusAutoLower === 'entrada financeira gerada' ||
      obs.includes('nenhum item movimentou estoque físico') ||
      obs.includes('nota de compra com entrada de estoque') ||
      isAtlanta ||
      // Notas de serviço (NFS-e/despensa de estoque) lançadas como despesa direta:
      // a entrada delas é a própria conclusão da nota, sem passagem por conferência.
      isServiceNota(inv)
    )
  }

  const handleDarEntradaEstoque = async (inv: InboundInvoiceModel) => {
    let items = inv.itens_json || []

    // Nota de serviço (NFS-e/despacho sem itens): não há itens na SEFAZ para buscar —
    // navega direto para a conferência com o item representativo (mesmo caminho de
    // /notas-compra), sem passar pelo fetch que falharia com "Itens indisponíveis".
    if (items.length === 0 && isServiceNota(inv)) {
      navigate('/notas-compra', { state: { openEntradaNotaId: inv.id } })
      return
    }

    if (items.length === 0) {
      setFetchingItemsId(inv.id)
      try {
        const res = await fetchAndPopulateInboundInvoiceItems(inv)
        if (!res.ok || !res.itens || res.itens.length === 0) {
          toast({
            title: 'Itens da nota indisponíveis',
            description:
              'Itens da nota ainda não disponíveis na SEFAZ — tente novamente em alguns minutos',
            variant: 'destructive',
          })
          return
        }
        items = res.itens
        setInvoices((prev) => prev.map((i) => (i.id === inv.id ? { ...i, itens_json: items } : i)))
      } catch (err: any) {
        toast({
          title: 'Itens da nota indisponíveis',
          description:
            'Itens da nota ainda não disponíveis na SEFAZ — tente novamente em alguns minutos',
          variant: 'destructive',
        })
        return
      } finally {
        setFetchingItemsId(null)
      }
    }

    navigate('/notas-compra', { state: { openEntradaNotaId: inv.id } })
  }

  const handleOpenPayDialog = (inv: InboundInvoiceModel) => {
    setPayTarget({
      id: inv.id,
      numero: inv.numero_nota || 'S/N',
      fornecedorOuCliente: inv.emitente_nome || 'Prestador de Serviço',
      valor: Number(inv.valor_total) || 0,
      tipoOrigem: 'inbound',
      carteiraAtual: inv.carteira_pagamento,
      observacoesAtuais: inv.pagamento_observacoes,
    })
    setPayDialogOpen(true)
  }

  const handleOpenScheduleDialog = (inv: InboundInvoiceModel) => {
    setScheduleTarget({
      id: inv.id,
      numero: inv.numero_nota || 'S/N',
      fornecedorOuCliente: inv.emitente_nome || 'Prestador de Serviço',
      valor: Number(inv.valor_total) || 0,
      tipoOrigem: 'inbound',
      parcelasIniciais: inv.pagamento_parcelas_json,
    })
    setScheduleDialogOpen(true)
  }

  const renderPaymentBadge = (inv: InboundInvoiceModel) => {
    const status = inv.pagamento_status || 'pendente'
    if (status === 'pago') {
      const dataPaga = inv.pagamento_pago_em || (inv as any).pagamento_data
      return (
        <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] gap-1 font-semibold whitespace-nowrap">
          <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
          Pago {dataPaga ? `(${formatDate(dataPaga)})` : ''}
        </Badge>
      )
    }
    if (status === 'programado') {
      const primeiraData = inv.pagamento_parcelas_json?.[0]?.vencimento
      return (
        <Badge className="bg-blue-100 text-blue-800 border-blue-300 text-[10px] gap-1 font-semibold whitespace-nowrap">
          <Calendar className="h-3 w-3 text-blue-600 shrink-0" />
          Programado {primeiraData ? `(${formatDate(primeiraData)})` : ''}
        </Badge>
      )
    }
    return (
      <Badge
        variant="outline"
        className="text-slate-600 border-slate-300 bg-slate-50 text-[10px] whitespace-nowrap"
      >
        Pendente
      </Badge>
    )
  }

  // Carregar dados iniciais
  useEffect(() => {
    loadInitialData()
  }, [])

  const loadInitialData = async () => {
    setLoading(true)
    try {
      // 1. Carregar Configurações Fiscais e Regras
      const fs = await getFiscalSettings()
      if (fs) {
        setFiscalSettings(fs)
        setRules({
          auto_manifestacao_nfe: Boolean(fs.auto_manifestacao_nfe),
          auto_entrada_financeiro: Boolean(fs.auto_entrada_financeiro),
          auto_entrada_estoque: Boolean(fs.auto_entrada_estoque),
        })
      }

      // 2. Carregar Notas Recebidas já salvas no banco
      const invList = await pb.collection('inbound_invoices').getFullList<InboundInvoiceModel>({
        sort: '-created',
      })
      setInvoices(invList)
    } catch (err: any) {
      console.error('Erro ao carregar dados:', err)
      toast({
        title: 'Erro de carregamento',
        description: 'Não foi possível carregar as notas ou regras do sistema.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  // Toggle e persistência de regras de automação
  const handleToggleRule = async (
    ruleKey: 'auto_manifestacao_nfe' | 'auto_entrada_financeiro' | 'auto_entrada_estoque',
    val: boolean,
  ) => {
    const updated = {
      ...rules,
      [ruleKey]: val,
    }
    setRules(updated)
    setSavingRules(true)

    const ok = await updateAutomationRules({ [ruleKey]: val })
    setSavingRules(false)

    if (ok) {
      toast({
        title: 'Regra de automação atualizada',
        description: `Regra "${
          ruleKey === 'auto_manifestacao_nfe'
            ? 'Manifestação Automática'
            : ruleKey === 'auto_entrada_financeiro'
              ? 'Entrada Financeira Automática'
              : 'Entrada no Estoque Automática'
        }" ${val ? 'ativada' : 'desativada'} com sucesso.`,
      })
    } else {
      toast({
        title: 'Erro ao salvar',
        description: 'Falha ao gravar a preferência no servidor.',
        variant: 'destructive',
      })
    }
  }

  // Ação de polling: Buscar novas notas no provedor e aplicar automações ativas
  const handlePollNewNotes = async () => {
    setPolling(true)
    try {
      // 1. Dispara primeiro a sincronização ativa no backend (/backend/v1/fiscal/dfe/sync)
      const syncResult = await syncReceivedNfesBackend()

      if (!syncResult.ok && syncResult.error) {
        toast({
          title: 'Aviso na sincronização do servidor',
          description: syncResult.error,
          variant: 'destructive',
        })
      }

      // 2. Consulta o backend para obter os detalhes atualizados e notas remotas
      const result = await fetchReceivedNfes()

      const amb = result.ambiente || fiscalSettings?.ambiente || 'homologacao'
      const isHomolog = amb === 'homologacao'

      setDfeStatus({
        disponivel: result.disponivel,
        motivo: result.motivo,
        mensagem: result.mensagem,
        ambiente: amb,
        provedor: result.provedor || fiscalSettings?.provedor || 'focus_nfe',
        ultimaConsulta: new Date().toLocaleTimeString('pt-BR'),
      })

      // Recarregar lista do banco atualizada imediatamente
      const refreshedInvoices = await pb
        .collection('inbound_invoices')
        .getFullList<InboundInvoiceModel>({
          sort: '-created',
        })
      setInvoices(refreshedInvoices)

      if (syncResult.ok && syncResult.report) {
        const rep = syncResult.report
        const msg =
          rep.resumo ||
          `${rep.novas_importadas || 0} nova(s) nota(s) importada(s), ${rep.manifestadas || 0} manifestada(s).`
        toast({
          title: 'Sincronização DF-e concluída com sucesso',
          description: msg,
        })
      }

      if (!result.disponivel) {
        if (!syncResult.ok) {
          toast({
            title: 'Integração Fiscal Inativa ou Indisponível',
            description:
              result.motivo ||
              'Não foi possível consultar notas. Configure as credenciais em Configurações > Fiscal ou use a importação manual de XML.',
            variant: 'destructive',
          })
        }
        return
      }

      setDetectedRemote(result.notas)

      if (
        result.notas.length === 0 &&
        (!syncResult.report || syncResult.report.novas_importadas === 0)
      ) {
        const descMsg = isHomolog
          ? 'Consulta realizada com sucesso na Focus NFe no ambiente de HOMOLOGAÇÃO (testes). Nenhuma nota de teste foi emitida contra o CNPJ da empresa. Se esperava notas reais de compras/fornecedores, ative o ambiente de Produção com o token oficial em Configurações > Fiscal.'
          : result.mensagem ||
            'A Focus NFe / SEFAZ respondeu com sucesso: nenhuma nova nota fiscal emitida contra o CNPJ da empresa no período.'

        toast({
          title: 'Nenhuma nota nova pendente',
          description: descMsg,
        })
        return
      }

      // Se houver notas detectadas, carregar dados de apoio para automação
      if (result.notas.length > 0) {
        const [allProds, links] = await Promise.all([
          pb.collection('products').getFullList<ProductModel>(),
          getAllNfeItemLinks(),
        ])

        const execReports = await processAutomationsForInboundNfes({
          rules,
          detectedNotes: result.notas,
          catalogProducts: allProds,
          links,
        })

        setExecutionReports(execReports)

        // Atualiza novamente após pós-processamento
        const finalInvoices = await pb
          .collection('inbound_invoices')
          .getFullList<InboundInvoiceModel>({
            sort: '-created',
          })
        setInvoices(finalInvoices)
      }
    } catch (err: any) {
      console.error('Erro no polling:', err)
      toast({
        title: 'Falha na busca',
        description: err?.message || 'Erro inesperado ao consultar notas.',
        variant: 'destructive',
      })
    } finally {
      setPolling(false)
    }
  }

  // Manifestar manualmente uma nota
  const handleOpenManifestModal = (nota: { chave: string; numero: string; emitente: string }) => {
    setTargetManifestNota(nota)
    setSelectedManifestType('confirmacao')
    setManifestJustificativa('')
    setManifestModalOpen(true)
  }

  const handleSubmitManifestation = async () => {
    if (!targetManifestNota) return
    setSubmittingManifest(true)

    try {
      const res = await manifestNfe({
        chave: targetManifestNota.chave,
        tipo: selectedManifestType,
        justificativa: manifestJustificativa,
      })

      if (res.ok) {
        toast({
          title: 'Manifestação transmitida!',
          description: `Evento registrado na SEFAZ: ${res.mensagem_sefaz || 'Sucesso'}.`,
        })

        // Atualizar registro no ERP se existir
        const match = invoices.find((inv) => inv.chave_acesso === targetManifestNota.chave)
        if (match) {
          const logs = Array.isArray(match.audit_log_json) ? match.audit_log_json : []
          await pb.collection('inbound_invoices').update(match.id, {
            manifestacao_tipo: selectedManifestType,
            manifestacao_status: 'Manifestada com sucesso',
            manifestacao_data: new Date().toISOString(),
            manifestacao_protocolo: res.protocolo || '',
            audit_log_json: [
              ...logs,
              {
                data: new Date().toISOString(),
                usuario: 'Usuário do Sistema',
                acao: `Manifestação Manual (${selectedManifestType})`,
                detalhe: res.mensagem_sefaz || 'Sucesso',
              },
            ],
          })
          await loadInitialData()
        }

        setManifestModalOpen(false)
      } else {
        toast({
          title: 'Falha ao manifestar',
          description: res.error || 'A SEFAZ recusou a manifestação.',
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      toast({
        title: 'Erro',
        description: err?.message || 'Falha na comunicação com SEFAZ.',
        variant: 'destructive',
      })
    } finally {
      setSubmittingManifest(false)
    }
  }

  // Filtragem da listagem
  const filteredInvoices = invoices.filter((inv) => {
    const q = searchTerm.toLowerCase()
    const matchesSearch =
      (inv.numero_nota || '').toLowerCase().includes(q) ||
      (inv.emitente_nome || '').toLowerCase().includes(q) ||
      (inv.emitente_cnpj || '').toLowerCase().includes(q) ||
      (inv.chave_acesso || '').toLowerCase().includes(q)

    if (!matchesSearch) return false

    if (activeTab === 'pendentes') {
      return inv.status_automacao === 'Aguardando conferência manual' || inv.status === 'Importada'
    }
    if (activeTab === 'manifestadas') {
      return (
        Boolean(inv.manifestacao_tipo) ||
        inv.status_automacao === 'Manifestada automaticamente' ||
        inv.status_automacao === 'Entrada completa gerada'
      )
    }
    if (activeTab === 'entradas') {
      return (
        inv.status === 'Processada com Estoque' ||
        inv.status === 'Processada sem Estoque' ||
        inv.status_automacao === 'Entrada financeira gerada' ||
        inv.status_automacao === 'Entrada no estoque gerada' ||
        inv.status_automacao === 'Entrada completa gerada'
      )
    }

    return true
  })

  // Contadores rápidos para resumo
  const countTotal = invoices.length
  const countPendentes = invoices.filter(
    (i) => i.status_automacao === 'Aguardando conferência manual' || i.status === 'Importada',
  ).length
  const countEntradasAuto = invoices.filter(
    (i) =>
      i.status_automacao === 'Entrada completa gerada' ||
      i.status_automacao === 'Entrada financeira gerada' ||
      i.status_automacao === 'Entrada no estoque gerada',
  ).length

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* CABEÇALHO */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-sky-100 text-sky-900 rounded-lg">
              <FileCheck2 className="h-5 w-5 text-sky-800" />
            </span>
            <div>
              <h1 className="text-xl md:text-2xl font-bold tracking-tight text-slate-900">
                Notas Recebidas (Emitidas contra a Empresa)
              </h1>
              <span className="text-[11px] font-semibold text-sky-800 bg-sky-50 px-2 py-0.5 rounded border border-sky-200 inline-block mt-0.5">
                Rastreamento DF-e • SEFAZ / Focus NFe
              </span>
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-1.5">
            Pesquisa automática de notas contra o CNPJ da RD Engenharia, manifestação do
            destinatário e regras de automação financeira e de estoque.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <Button
            size="default"
            onClick={handlePollNewNotes}
            disabled={polling}
            className="h-11 sm:h-10 px-4 text-xs sm:text-sm gap-2 bg-blue-900 hover:bg-blue-950 text-white font-bold shadow-md hover:shadow-lg transition-all rounded-lg border-2 border-blue-700/60"
            title="Consultar SEFAZ via Focus NFe para buscar novas notas emitidas contra seu CNPJ"
          >
            <RefreshCw
              className={`h-4 w-4 ${polling ? 'animate-spin text-amber-300' : 'text-amber-400'}`}
            />
            {polling ? 'Consultando SEFAZ/Focus...' : '🔍 Buscar Novas Notas Agora'}
          </Button>

          <Link to="/notas-compra" className="w-full sm:w-auto">
            <Button
              variant="outline"
              size="default"
              className="w-full h-11 sm:h-10 text-xs sm:text-xs gap-1.5 border-slate-300 hover:bg-slate-100"
            >
              <Upload className="h-3.5 w-3.5" />
              Importar XML Manual
            </Button>
          </Link>
        </div>
      </div>

      {/* BANNER DE INFORMAÇÃO DE AMBIENTE / CREDENCIAIS FISCAIS */}
      {fiscalSettings && (
        <div className="p-3 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border-slate-200">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-slate-700">Integração Fiscal:</span>
            <Badge
              variant="outline"
              className={
                fiscalSettings.conectado && fiscalSettings.provedor !== 'nenhum'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : 'bg-amber-50 text-amber-800 border-amber-300'
              }
            >
              {fiscalSettings.conectado && fiscalSettings.provedor !== 'nenhum'
                ? `Ativa (${fiscalSettings.provedor === 'focus_nfe' ? 'Focus NFe' : fiscalSettings.provedor})`
                : 'Inativa / Sem Credenciais'}
            </Badge>

            <span className="text-slate-400">|</span>

            <span className="font-semibold text-slate-700">Ambiente Ativo:</span>
            <Badge
              variant="outline"
              className={
                fiscalSettings.ambiente === 'producao'
                  ? 'bg-emerald-600 text-white font-bold border-emerald-700'
                  : 'bg-amber-100 text-amber-900 border-amber-400 font-bold'
              }
            >
              {fiscalSettings.ambiente === 'producao'
                ? 'PRODUÇÃO (Notas Oficiais SEFAZ)'
                : 'HOMOLOGAÇÃO (Testes / Sem Valor Fiscal)'}
            </Badge>

            {fiscalSettings.ambiente !== 'producao' && (
              <span className="text-[11px] text-amber-800 font-medium">
                ⚠️ Notas de fornecedores reais só aparecem com o ambiente em{' '}
                <strong>Produção</strong> e token de produção preenchido.
              </span>
            )}
          </div>

          <Link to="/fiscal" className="shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11px] border-slate-300 text-slate-700 hover:bg-slate-100"
            >
              Configurar Credenciais Fiscais &rarr;
            </Button>
          </Link>
        </div>
      )}

      {/* ALERTA DE DEGRADAÇÃO ELEGANTE (SE SERVIÇO ESTIVER INDISPONÍVEL OU SEM CREDENCIAIS) */}
      {!dfeStatus.disponivel && (
        <Alert className="bg-amber-50 border-amber-300 text-amber-900">
          <AlertCircle className="h-4 w-4 text-amber-700" />
          <AlertTitle className="text-xs font-bold text-amber-950">
            Detecção Automática Indisponível no Provedor Fiscal
          </AlertTitle>
          <AlertDescription className="text-xs text-amber-800 space-y-1 mt-1">
            <p>
              {dfeStatus.motivo ||
                'O serviço de consulta de NF-e recebidas da Focus NFe não está configurado ou não está habilitado no plano fiscal atual.'}
            </p>
            <p className="font-semibold text-amber-950">
              O sistema continua 100% operacional: você pode configurar as credenciais em{' '}
              <strong>Configurações &rarr; Fiscal</strong> ou importar o XML da nota recebida
              manualmente pelo módulo de Notas de Compra para processar conferência, estoque e
              financeiro com todas as regras de vínculo e desmembramento.
            </p>
            <div className="pt-1 flex items-center gap-2 flex-wrap">
              <Link to="/fiscal">
                <Button
                  size="sm"
                  className="h-7 text-[11px] bg-teal-700 hover:bg-teal-800 text-white"
                >
                  Configurar Credenciais Fiscais
                </Button>
              </Link>
              <Link to="/notas-compra">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px] bg-white border-amber-400 text-amber-900 hover:bg-amber-100"
                >
                  <Upload className="h-3 w-3 mr-1" /> Ir para Importação Manual de XML
                </Button>
              </Link>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {/* PAINEL DE REGRAS DE AUTOMAÇÃO */}
      <Card className="border-slate-200 shadow-sm bg-gradient-to-br from-white to-slate-50/50">
        <CardHeader className="pb-3 border-b border-slate-100 bg-slate-50/70">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sliders className="h-5 w-5 text-blue-900" />
              <div>
                <CardTitle className="text-sm md:text-base font-bold text-slate-900">
                  Interruptores das 3 Regras de Automação
                </CardTitle>
                <span className="text-[10px] text-slate-500 font-medium">
                  Ative ou desative cada regra individualmente com um toque
                </span>
              </div>
            </div>
            {savingRules && (
              <span className="text-[11px] text-blue-700 animate-pulse font-medium bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                Salvando alterações de regra...
              </span>
            )}
          </div>
          <CardDescription className="text-xs text-slate-600 mt-1">
            Configure quais passos o ERP deve executar sozinho ao detectar ou receber notas fiscais
            emitidas contra seu CNPJ (Manifestação, Entrada Financeira e Entrada no Estoque).
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* REGRA 1: Manifestação Automática */}
            <div className="p-3.5 bg-white rounded-lg border border-slate-200 shadow-2xs flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-indigo-600" />
                    <span className="text-xs font-bold text-slate-900">
                      1. Manifestação Automática
                    </span>
                  </div>
                  <Switch
                    checked={rules.auto_manifestacao_nfe}
                    onCheckedChange={(val) => handleToggleRule('auto_manifestacao_nfe', val)}
                  />
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Toda nota detectada é manifestada automaticamente na SEFAZ (Ciência da Operação),
                  reconhecendo a emissão e liberando o download do XML integral da nota.
                </p>
              </div>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px]">
                <span className="text-slate-500 font-medium">Status da Regra:</span>
                <Badge
                  variant={rules.auto_manifestacao_nfe ? 'default' : 'outline'}
                  className={
                    rules.auto_manifestacao_nfe
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white text-[10px]'
                      : 'text-slate-500 border-slate-300 text-[10px]'
                  }
                >
                  {rules.auto_manifestacao_nfe ? 'Ativa' : 'Desativada'}
                </Badge>
              </div>
            </div>

            {/* REGRA 2: Entrada Financeira Automática */}
            <div className="p-3.5 bg-white rounded-lg border border-slate-200 shadow-2xs flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <DollarSign className="h-4 w-4 text-emerald-600" />
                    <span className="text-xs font-bold text-slate-900">
                      2. Entrada Financeira Automática
                    </span>
                  </div>
                  <Switch
                    checked={rules.auto_entrada_financeiro}
                    onCheckedChange={(val) => handleToggleRule('auto_entrada_financeiro', val)}
                  />
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Se <strong>TODOS</strong> os itens da nota já estiverem cadastrados no catálogo
                  (por auto-vínculo ou código), gera a entrada e o Contas a Pagar sem conferência
                  manual. Se faltar algum item, aguarda conferência.
                </p>
              </div>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px]">
                <span className="text-slate-500 font-medium">Status da Regra:</span>
                <Badge
                  variant={rules.auto_entrada_financeiro ? 'default' : 'outline'}
                  className={
                    rules.auto_entrada_financeiro
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white text-[10px]'
                      : 'text-slate-500 border-slate-300 text-[10px]'
                  }
                >
                  {rules.auto_entrada_financeiro ? 'Ativa' : 'Desativada'}
                </Badge>
              </div>
            </div>

            {/* REGRA 3: Entrada no Estoque Automática */}
            <div className="p-3.5 bg-white rounded-lg border border-slate-200 shadow-2xs flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Package className="h-4 w-4 text-blue-600" />
                    <span className="text-xs font-bold text-slate-900">
                      3. Entrada no Estoque Automática
                    </span>
                  </div>
                  <Switch
                    checked={rules.auto_entrada_estoque}
                    onCheckedChange={(val) => handleToggleRule('auto_entrada_estoque', val)}
                  />
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Contabiliza a movimentação no <strong>Estoque Central</strong> para os itens
                  cadastrados. Itens marcados com a memória <em>"Não movimentar estoque"</em> são
                  ignorados automaticamente pelo sistema.
                </p>
              </div>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px]">
                <span className="text-slate-500 font-medium">Status da Regra:</span>
                <Badge
                  variant={rules.auto_entrada_estoque ? 'default' : 'outline'}
                  className={
                    rules.auto_entrada_estoque
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white text-[10px]'
                      : 'text-slate-500 border-slate-300 text-[10px]'
                  }
                >
                  {rules.auto_entrada_estoque ? 'Ativa' : 'Desativada'}
                </Badge>
              </div>
            </div>
          </div>

          {/* ÚLTIMO RESULTADO DE EXECUÇÃO */}
          {fiscalSettings?.ultimos_resultados_automacao_json && (
            <div className="p-3 bg-slate-100/70 border border-slate-200 rounded-md flex flex-col sm:flex-row sm:items-center justify-between text-xs text-slate-700 gap-2">
              <div className="flex items-center gap-2">
                <History className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                <span>
                  <strong>Última execução:</strong>{' '}
                  {fiscalSettings.ultimos_resultados_automacao_json.ultima_execucao
                    ? new Date(
                        fiscalSettings.ultimos_resultados_automacao_json.ultima_execucao,
                      ).toLocaleString('pt-BR')
                    : 'Ainda não executada'}
                </span>
                <span className="text-slate-400">|</span>
                <span>{fiscalSettings.ultimos_resultados_automacao_json.mensagem}</span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-indigo-800">
                  Manifestadas:{' '}
                  {fiscalSettings.ultimos_resultados_automacao_json.notas_manifestadas || 0}
                </span>
                <span className="text-emerald-800">
                  Financeiro:{' '}
                  {fiscalSettings.ultimos_resultados_automacao_json.entradas_financeiras || 0}
                </span>
                <span className="text-blue-800">
                  Estoque: {fiscalSettings.ultimos_resultados_automacao_json.entradas_estoque || 0}
                </span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* CARDS DE RESUMO RÁPIDO */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-slate-200 shadow-2xs">
          <CardContent className="pt-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Total de Notas Detectadas</p>
              <h3 className="text-2xl font-bold text-slate-900 mt-1">{countTotal}</h3>
            </div>
            <div className="h-10 w-10 bg-slate-100 text-slate-700 rounded-lg flex items-center justify-center">
              <FileText className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-2xs">
          <CardContent className="pt-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-amber-700">Aguardando Conferência Manual</p>
              <h3 className="text-2xl font-bold text-amber-900 mt-1">{countPendentes}</h3>
            </div>
            <div className="h-10 w-10 bg-amber-50 text-amber-700 rounded-lg flex items-center justify-center">
              <AlertTriangle className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-2xs">
          <CardContent className="pt-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-emerald-700">Entradas Automáticas Geradas</p>
              <h3 className="text-2xl font-bold text-emerald-900 mt-1">{countEntradasAuto}</h3>
            </div>
            <div className="h-10 w-10 bg-emerald-50 text-emerald-700 rounded-lg flex items-center justify-center">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* LISTAGEM DE NOTAS RECEBIDAS */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="pb-3 border-b border-slate-100">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold text-slate-900">
                Notas Fiscais Detectadas contra o CNPJ
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Acompanhe o status de manifestação e cada automação aplicada.
              </CardDescription>
            </div>

            <div className="w-full md:w-72">
              <div className="relative">
                <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-slate-400" />
                <Input
                  placeholder="Buscar número, emitente ou CNPJ..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 h-9 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="pt-2">
            <Tabs value={activeTab} onValueChange={(val: any) => setActiveTab(val)}>
              <TabsList className="bg-slate-100 h-8">
                <TabsTrigger value="todas" className="text-xs">
                  Todas ({countTotal})
                </TabsTrigger>
                <TabsTrigger value="pendentes" className="text-xs">
                  Aguardando Conferência ({countPendentes})
                </TabsTrigger>
                <TabsTrigger value="manifestadas" className="text-xs">
                  Manifestadas
                </TabsTrigger>
                <TabsTrigger value="entradas" className="text-xs">
                  Entradas Geradas ({countEntradasAuto})
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="p-12 text-center text-xs text-slate-500">
              <RefreshCw className="h-6 w-6 animate-spin mx-auto text-blue-900 mb-2" />
              Carregando notas fiscais recebidas...
            </div>
          ) : filteredInvoices.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <FileText className="h-10 w-10 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-slate-700">Nenhuma nota encontrada</div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Clique no botão <strong>"Buscar Novas Notas"</strong> para consultar a SEFAZ via
                Focus NFe ou utilize o módulo de <strong>Notas de Compra</strong> para fazer o
                upload manual do XML recebido do fornecedor.
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <Button
                  size="sm"
                  onClick={handlePollNewNotes}
                  className="h-8 text-xs bg-blue-900 hover:bg-blue-950 text-white"
                >
                  <RefreshCw className="h-3 w-3 mr-1.5" /> Buscar Novas Notas
                </Button>
                <Link to="/notas-compra">
                  <Button size="sm" variant="outline" className="h-8 text-xs border-slate-300">
                    <Upload className="h-3 w-3 mr-1.5" /> Importar XML Manualmente
                  </Button>
                </Link>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="px-3.5 py-3">Número / Série</th>
                    <th className="px-3.5 py-3">Emitente (Fornecedor)</th>
                    <th className="px-3.5 py-3">Data Emissão</th>
                    <th className="px-3.5 py-3 text-right">Valor Total</th>
                    <th className="px-3.5 py-3 text-center">Manifestação SEFAZ</th>
                    <th className="px-3.5 py-3 text-center">Status das Automações</th>
                    <th className="px-3.5 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredInvoices.map((inv) => {
                    const isManifestada =
                      Boolean(inv.manifestacao_tipo) ||
                      inv.status_automacao === 'Manifestada automaticamente' ||
                      inv.status_automacao === 'Entrada completa gerada'

                    const isFinGerado =
                      inv.status_automacao === 'Entrada financeira gerada' ||
                      inv.status_automacao === 'Entrada completa gerada' ||
                      inv.status === 'Processada com Estoque' ||
                      inv.status === 'Processada sem Estoque'

                    const isEstoqueGerado =
                      inv.status_automacao === 'Entrada no estoque gerada' ||
                      inv.status_automacao === 'Entrada completa gerada' ||
                      inv.status === 'Processada com Estoque'

                    const isAguardando =
                      inv.status_automacao === 'Aguardando conferência manual' ||
                      (!inv.status_automacao && inv.status === 'Importada')

                    return (
                      <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                        {/* NÚMERO / SÉRIE */}
                        <td className="px-3.5 py-3 align-top font-mono">
                          <div className="font-bold text-slate-900">NF-e {inv.numero_nota}</div>
                          <div className="text-[10px] text-slate-400">
                            Série: {inv.serie || '1'}
                          </div>
                          {inv.chave_acesso && (
                            <span
                              className="text-[9px] text-slate-400 font-mono block truncate max-w-[140px]"
                              title={inv.chave_acesso}
                            >
                              {inv.chave_acesso.slice(0, 8)}...{inv.chave_acesso.slice(-8)}
                            </span>
                          )}
                        </td>

                        {/* EMITENTE */}
                        <td className="px-3.5 py-3 align-top">
                          <div className="font-semibold text-slate-900">
                            {inv.emitente_nome || 'Fornecedor'}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {formatCPFCNPJ(inv.emitente_cnpj || '')}
                          </div>
                        </td>

                        {/* DATA EMISSÃO */}
                        <td className="px-3.5 py-3 align-top text-slate-600 whitespace-nowrap">
                          {inv.data_emissao ? formatDate(inv.data_emissao) : '-'}
                        </td>

                        {/* VALOR TOTAL */}
                        <td className="px-3.5 py-3 align-top text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                          {formatCurrency(inv.valor_total || 0)}
                        </td>

                        {/* STATUS DE MANIFESTAÇÃO */}
                        <td className="px-3.5 py-3 align-top text-center">
                          {isManifestada ? (
                            <Badge className="bg-indigo-100 text-indigo-900 border-indigo-200 text-[10px] gap-1 font-semibold">
                              <ShieldCheck className="h-3 w-3 text-indigo-700" />
                              {inv.manifestacao_tipo === 'concluida_dispensada'
                                ? 'DISPENSADA (NFS-E)'
                                : inv.manifestacao_tipo
                                  ? inv.manifestacao_tipo.toUpperCase()
                                  : 'Manifestada'}
                            </Badge>
                          ) : isServiceNota(inv) ? (
                            <div className="flex flex-col items-center gap-1">
                              <Badge
                                variant="outline"
                                className="bg-slate-50 text-slate-600 border-slate-300 text-[10px]"
                              >
                                NFS-e Municipal
                              </Badge>
                              <BotaoAcao
                                estado={
                                  inv.manifestacao_tipo === 'concluida_dispensada' ||
                                  inv.manifestacao_status?.includes('Dispensada')
                                    ? 'executada'
                                    : 'disponivel'
                                }
                                labelDisponivel="Concluir (dispensa manifestação)"
                                labelExecutada="Concluída ✓"
                                size="sm"
                                variantDisponivel="outline"
                                className="h-6 text-[10px] text-emerald-800 border-emerald-300 hover:bg-emerald-50 px-1.5 font-semibold"
                                title="Concluir NFS-e sem transmissão à SEFAZ"
                                onClick={async () => {
                                  try {
                                    await pb.collection('inbound_invoices').update(inv.id, {
                                      manifestacao_tipo: 'concluida_dispensada',
                                      manifestacao_status:
                                        'Dispensada de Manifestação SEFAZ (NFS-e de Serviço)',
                                      manifestacao_data: new Date().toISOString(),
                                      dispensa_estoque_servico: true,
                                      financeiro_auto_gerado: true,
                                      status:
                                        inv.status === 'Importada'
                                          ? 'Processada sem Estoque'
                                          : inv.status,
                                      status_automacao:
                                        'NFS-e concluída (dispensa manifestação municipal)',
                                    })
                                    toast({
                                      title: 'NFS-e Concluída',
                                      description:
                                        'NFS-e concluída com sucesso (documento municipal dispensado de manifestação SEFAZ).',
                                    })
                                    await loadInitialData()
                                  } catch (err: any) {
                                    toast({
                                      title: 'Erro ao concluir',
                                      description: err?.message || 'Falha ao atualizar nota.',
                                      variant: 'destructive',
                                    })
                                  }
                                }}
                              />
                            </div>
                          ) : (
                            <div className="flex flex-col items-center gap-1">
                              <Badge
                                variant="outline"
                                className="text-slate-500 border-slate-300 text-[10px]"
                              >
                                Não manifestada
                              </Badge>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  handleOpenManifestModal({
                                    chave: inv.chave_acesso,
                                    numero: inv.numero_nota,
                                    emitente: inv.emitente_nome,
                                  })
                                }
                                className="h-5 text-[10px] text-blue-700 hover:text-blue-900 p-0 underline"
                              >
                                Manifestar agora
                              </Button>
                            </div>
                          )}
                        </td>

                        {/* STATUS DAS AUTOMAÇÕES */}
                        <td className="px-3.5 py-3 align-top text-center">
                          <div className="flex flex-col items-center gap-1">
                            <div className="flex flex-wrap items-center justify-center gap-1">
                              {isAguardando && (
                                <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-[10px] gap-1 font-semibold">
                                  <Clock className="h-3 w-3 text-amber-700" />
                                  Aguardando conferência manual
                                </Badge>
                              )}

                              {isFinGerado && (
                                <Badge className="bg-emerald-100 text-emerald-900 border-emerald-300 text-[10px] gap-1 font-semibold">
                                  <DollarSign className="h-3 w-3 text-emerald-700" />
                                  Entrada financeira gerada
                                </Badge>
                              )}

                              {isEstoqueGerado && (
                                <Badge className="bg-blue-100 text-blue-900 border-blue-300 text-[10px] gap-1 font-semibold">
                                  <Package className="h-3 w-3 text-blue-700" />
                                  Entrada no estoque gerada
                                </Badge>
                              )}

                              {!isAguardando && !isFinGerado && !isEstoqueGerado && (
                                <Badge
                                  variant="outline"
                                  className="text-slate-500 border-slate-300 text-[10px]"
                                >
                                  {inv.status || 'Pendente'}
                                </Badge>
                              )}
                            </div>
                            {isServiceNota(inv) && (
                              <div className="mt-0.5">{renderPaymentBadge(inv)}</div>
                            )}
                          </div>
                        </td>

                        {/* AÇÕES */}
                        <td className="px-3.5 py-3 align-top text-right">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            {/* Botão Dar Entrada no Estoque (NF-e de materiais) */}
                            {canDarEntradaEstoque(inv) && (
                              <Button
                                type="button"
                                size="sm"
                                disabled={fetchingItemsId === inv.id}
                                onClick={() => handleDarEntradaEstoque(inv)}
                                className="h-7 text-[11px] gap-1.5 bg-blue-900 hover:bg-blue-950 text-white font-semibold shadow-xs"
                                title="Dar entrada no estoque e conferir desmembramento"
                              >
                                {fetchingItemsId === inv.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <PackagePlus className="h-3.5 w-3.5 text-blue-200" />
                                )}
                                <span>Dar Entrada no Estoque</span>
                                {(!inv.itens_json || inv.itens_json.length === 0) && (
                                  <span className="text-[9px] bg-blue-800 text-blue-200 px-1 py-0.2 rounded font-normal border border-blue-700/60">
                                    baixar itens
                                  </span>
                                )}
                              </Button>
                            )}

                            {/* Nota já lançada (entrada realizada ou serviço): reabre o MESMO
                                dialog de conferência em modo update para alocar o custo a
                                projeto/obra — independente de classificação material/despesa */}
                            {canAlocarProjeto(inv) && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={fetchingItemsId === inv.id}
                                onClick={() => handleDarEntradaEstoque(inv)}
                                className="h-7 text-[11px] gap-1.5 border-violet-300 text-violet-800 hover:bg-violet-50 font-semibold"
                                title="Reabrir a conferência desta nota para alocar o custo a um projeto/obra"
                              >
                                {fetchingItemsId === inv.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <FolderOpen className="h-3.5 w-3.5 text-violet-700" />
                                )}
                                <span>Alocar a Projeto</span>
                              </Button>
                            )}

                            {/* Botões de Pagamento (NFS-e / notas de serviço) */}
                            {isServiceNota(inv) && hasPermission('financeiro', 'editar') && (
                              <>
                                <BotaoAcao
                                  estado={
                                    inv.pagamento_status === 'pago' ? 'executada' : 'disponivel'
                                  }
                                  labelDisponivel="Marcar como Paga"
                                  labelExecutada="Paga"
                                  labelReversao="Estornar Pagamento"
                                  permitirReversao={true}
                                  variantDisponivel="outline"
                                  size="sm"
                                  className="h-7 text-[11px]"
                                  iconDisponivel={
                                    <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                                  }
                                  onClick={() => handleOpenPayDialog(inv)}
                                  onRevert={async () => {
                                    try {
                                      await revertInboundServicePayment(inv.id, user?.name)
                                      toast({
                                        title: 'Pagamento Estornado',
                                        description:
                                          'A nota retornou para o status Pendente com sucesso.',
                                      })
                                      await loadInitialData()
                                    } catch (revErr: any) {
                                      toast({
                                        title: 'Erro ao estornar',
                                        description:
                                          revErr?.message || 'Falha ao estornar pagamento.',
                                        variant: 'destructive',
                                      })
                                    }
                                  }}
                                  title="Marcar nota de serviço como paga"
                                />
                                {inv.pagamento_status !== 'pago' && (
                                  <BotaoAcao
                                    estado={
                                      inv.pagamento_status === 'programado'
                                        ? 'executada'
                                        : 'disponivel'
                                    }
                                    labelDisponivel="Programar Pagamento"
                                    labelExecutada="Programada"
                                    size="sm"
                                    variantDisponivel="outline"
                                    className="h-7 text-[11px]"
                                    iconDisponivel={
                                      <Calendar className="h-3 w-3 text-indigo-700" />
                                    }
                                    onClick={() => handleOpenScheduleDialog(inv)}
                                    title="Programar vencimentos da nota de serviço"
                                  />
                                )}
                              </>
                            )}

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSelectedInvoice(inv)
                                setAuditModalOpen(true)
                              }}
                              className="h-7 text-[11px] gap-1 border-slate-300 text-slate-700 hover:bg-slate-100"
                              title="Ver histórico de auditoria e detalhes"
                            >
                              <History className="h-3 w-3" />
                              Auditoria
                            </Button>

                            <Link to="/notas-compra">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px] gap-1 border-blue-300 text-blue-900 hover:bg-blue-50"
                                title="Abrir no módulo de conferência manual"
                              >
                                <ArrowRight className="h-3 w-3" />
                                Conferir
                              </Button>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* MODAL DE HISTÓRICO DE AUDITORIA DA NOTA */}
      <Dialog open={auditModalOpen} onOpenChange={setAuditModalOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <History className="h-4 w-4 text-blue-900" />
              Auditoria da NF-e {selectedInvoice?.numero_nota}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Emitente: {selectedInvoice?.emitente_nome} • Valor:{' '}
              {formatCurrency(selectedInvoice?.valor_total || 0)}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Resumo de Regras Aplicadas */}
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Sliders className="h-3.5 w-3.5 text-blue-900" />
                Resumo das Regras Automáticas Avaliadas:
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-slate-500">Status Geral:</span>{' '}
                  <strong className="text-slate-900">
                    {selectedInvoice?.status_automacao || selectedInvoice?.status}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Todos Itens Cadastrados:</span>{' '}
                  <strong
                    className={
                      selectedInvoice?.regras_aplicadas_json?.todos_itens_cadastrados
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }
                  >
                    {selectedInvoice?.regras_aplicadas_json?.todos_itens_cadastrados
                      ? 'Sim (100% catalogados)'
                      : 'Não'}
                  </strong>
                </div>
              </div>

              {selectedInvoice?.regras_aplicadas_json?.itens_sem_estoque_flag &&
                selectedInvoice.regras_aplicadas_json.itens_sem_estoque_flag.length > 0 && (
                  <div className="pt-1 border-t border-slate-200 text-[11px] text-amber-900">
                    <span className="font-bold">
                      Itens ignorados no estoque por memória prévia ("Não movimentar estoque"):
                    </span>{' '}
                    {selectedInvoice.regras_aplicadas_json.itens_sem_estoque_flag.join(', ')}
                  </div>
                )}
            </div>

            {/* Linha do Tempo / Log de Auditoria */}
            <div>
              <div className="font-bold text-slate-900 mb-2">Trilha de Eventos e Auditoria:</div>
              {selectedInvoice?.audit_log_json && selectedInvoice.audit_log_json.length > 0 ? (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {selectedInvoice.audit_log_json.map((log: any, idx: number) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded bg-white border border-slate-200 shadow-2xs space-y-1 text-[11px]"
                    >
                      <div className="flex items-center justify-between text-slate-500">
                        <span className="font-semibold text-blue-950">{log.acao}</span>
                        <span>{new Date(log.data).toLocaleString('pt-BR')}</span>
                      </div>
                      <div className="text-slate-700">{log.detalhe}</div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        Registrado por: <strong>{log.usuario}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 text-center text-slate-400 text-xs bg-slate-50 rounded border border-dashed border-slate-200">
                  Nenhum evento registrado ainda. A nota entrou via fluxo padrão.
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAuditModalOpen(false)}
              className="text-xs"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL DE MANIFESTAÇÃO MANUAL DIRETA */}
      <Dialog open={manifestModalOpen} onOpenChange={setManifestModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-indigo-700" />
              Manifestar NF-e {targetManifestNota?.numero}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Emitente: {targetManifestNota?.emitente}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Tipo de Evento SEFAZ</Label>
              <Select
                value={selectedManifestType}
                onValueChange={(val: any) => setSelectedManifestType(val)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="confirmacao">
                    Confirmação da Operação (Nota confirmada)
                  </SelectItem>
                  <SelectItem value="ciencia">Ciência da Emissão (Reconhece emissão)</SelectItem>
                  <SelectItem value="desconhecimento">
                    Desconhecimento da Operação (Não reconhece)
                  </SelectItem>
                  <SelectItem value="nao_realizada">
                    Operação não Realizada (Recusa comercial)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {selectedManifestType === 'nao_realizada' && (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Justificativa (obrigatória para Operação não Realizada)
                </Label>
                <Input
                  value={manifestJustificativa}
                  onChange={(e) => setManifestJustificativa(e.target.value)}
                  placeholder="Motivo da não realização da operação..."
                  className="h-9 text-xs"
                />
              </div>
            )}

            <Alert className="bg-indigo-50/70 border-indigo-200 text-indigo-900 text-xs py-2">
              <Info className="h-4 w-4 text-indigo-700" />
              <AlertDescription>
                A manifestação será transmitida diretamente para a SEFAZ pelo provedor fiscal
                configurado.
              </AlertDescription>
            </Alert>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setManifestModalOpen(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={submittingManifest}
              onClick={handleSubmitManifestation}
              className="bg-indigo-900 hover:bg-indigo-950 text-white text-xs font-semibold"
            >
              {submittingManifest ? 'Transmitindo...' : 'Confirmar Manifestação'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIÁLOGOS DE PAGAMENTO DE NFS-E / NOTAS DE SERVIÇO */}
      <ServiceInvoicePayDialog
        open={payDialogOpen}
        onOpenChange={setPayDialogOpen}
        target={payTarget}
        onSuccess={() => {
          loadInitialData()
        }}
      />

      <ServiceInvoiceScheduleDialog
        open={scheduleDialogOpen}
        onOpenChange={setScheduleDialogOpen}
        target={scheduleTarget}
        onSuccess={() => {
          loadInitialData()
        }}
      />
    </div>
  )
}
