import React, { useState, useEffect, useMemo, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  InvoiceModel,
  PagamentoDetalhe,
  FiscalSettingsModel,
  FinancialWalletModel,
  CostCenterModel,
} from '@/types/erp'
import {
  ZERO_INPUTS,
  montarDetalhe,
  temDetalhamento,
  calcularValorEfetivo,
  construirCamposDetalhe,
  motivoBaixaComDetalhe,
  parseValorDetalhe,
  resolverCentroInicial,
  type PagamentoDetalheInputs,
} from '@/services/pagamentoDetalheService'
import { formatCurrency, formatDate, formatPercent } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import {
  Receipt,
  Plus,
  FileText,
  Search,
  CheckCircle,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ArrowLeft,
  Trash2,
  Edit2,
  ExternalLink,
  Loader2,
  RotateCcw,
  History,
  RefreshCw,
  ShieldCheck,
  XSquare,
  Ban,
  FileEdit,
  Download,
  FileCode2,
  Split,
  AlertCircle,
  FileSpreadsheet,
  MessageSquare,
  Send,
  Undo2,
} from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'
import { SefazStatusDisplay } from '@/components/financial/SefazStatusDisplay'
import { InvoiceNotesDialog } from '@/components/financial/InvoiceNotesDialog'
import ComprovanteBaixaSection from '@/components/financial/ComprovanteBaixaSection'
import { CentroCustoPicker } from '@/components/financial/CentroCustoPicker'
import { generateInstallmentsAfterEmission } from '@/services/financialReceivablesService'
import { GenerateInvoiceFromOsModal } from '@/components/financial/GenerateInvoiceFromOsModal'
import { InvoiceReceiptModal } from '@/components/financial/InvoiceReceiptModal'
import { ServiceOrderModel, CompanySettingsModel, CustomerModel } from '@/types/erp'
import { isCartaIsencaoApplicable } from '@/services/cartaIsencaoService'
import { downloadCartaIsencaoDocx } from '@/services/cartaIsencaoDocxGenerator'
import { carregarCompanySettings } from '@/services/companySettingsLoader'
import { BotaoAcao } from '@/components/common/BotaoAcao'
import { validarCoerenciaIeContribuinteDestinatario } from '@/lib/fiscalGuards'
import { extractCancelamentoInfo } from '@/services/invoiceCancelInfoService'
import { LinkVerNotaNoFiscal } from '@/components/financial/LinkVerNotaNoFiscal'
import { EnviarNotaDialog, EnviarNotaDialogInvoice } from '@/components/fiscal/EnviarNotaDialog'
import { EmitirSubstitutivaModal } from '@/components/financial/EmitirSubstitutivaModal'
import { EmitirDevolucaoModal } from '@/components/financial/EmitirDevolucaoModal'
import {
  PreviaConferenciaNotaModal,
  type PreviaTargetTipo,
} from '@/components/financial/PreviaConferenciaNotaModal'

export type InvoicesListModo = 'fiscal' | 'financeiro'

/**
 * Regra v0.0.915 — mesmo critério validado na Contabilidade (v0.0.914):
 * toda NOTA fiscal autêntica tem numero_provedor preenchido; nenhuma fatura
 * comercial REC-xxxx tem. No módulo Fiscal a listagem mostra SOMENTE notas:
 * fatura/recebimento REC sem protocolo fiscal fica exclusivamente no Financeiro.
 * NFS-e substitutiva em processamento (substitutiva === true) é documento fiscal
 * em curso e permanece visível (é onde ficam Consultar / Ver PDF).
 *
 * v0.0.1092 — exceção única ao prefixo REC: fatura/rec REC que JÁ TEM lado
 * fiscal preparado (status_servico = 'Pendente' OU status_produto = 'Pendente')
 * entra na listagem do Fiscal como rascunho pronto para emissão (gravação do
 * lado fiscal v0.0.1091). REC sem lado fiscal nenhum (antigas, exclusivamente
 * financeiras) continua de fora.
 */
export const isNotaFiscalParaModoFiscal = (inv: {
  numero?: string
  numero_provedor?: string
  substitutiva?: boolean
  status_servico?: string
  status_produto?: string
}): boolean => {
  if (inv.substitutiva === true) return true
  if (String(inv.numero_provedor || '').trim() !== '') return true
  if (!/^REC/i.test(String(inv.numero || '').trim())) return true
  const ladoFiscalPendente = (v?: string) =>
    String(v || '')
      .trim()
      .toLowerCase() === 'pendente'
  return ladoFiscalPendente(inv.status_servico) || ladoFiscalPendente(inv.status_produto)
}

// Fase 2 da reestruturação fiscal: no modo "financeiro" o ATO de emitir nota sai do
// Financeiro (fica no módulo Fiscal) — os botões de emissão/reemissão ficam ocultos e
// permanece apenas a CONSULTA (DANFE, XML, situação, Notas da Fatura). No modo "fiscal"
// o comportamento é exatamente o de hoje.
// Fase 3: no modo "financeiro", faturas com nota vinculada ganham o atalho discreto
// "Ver nota no Fiscal" (deep-link /fiscal?secao=emitidas&fatura=<id>); no modo "fiscal",
// quando o hub repassa ?fatura=<id>, a linha correspondente é destacada e rolada à vista.
export default function InvoicesList({
  modo = 'financeiro',
  deepLinkFaturaId = null,
}: {
  modo?: InvoicesListModo
  /** Id da fatura vindo do deep-link do hub (/fiscal?secao=emitidas&fatura=<id>) para destaque. */
  deepLinkFaturaId?: string | null
}) {
  const podeEmitir = modo === 'fiscal'
  const destaqueFaturaId = podeEmitir && deepLinkFaturaId ? deepLinkFaturaId : null
  const linhaDestaqueRef = useRef<HTMLTableRowElement | null>(null)
  const [invoices, setInvoices] = useState<InvoiceModel[]>([])

  useEffect(() => {
    if (!destaqueFaturaId || !linhaDestaqueRef.current) return
    linhaDestaqueRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [destaqueFaturaId, invoices.length])
  const [fiscalSettings, setFiscalSettings] = useState<FiscalSettingsModel | null>(null)
  const [companySettings, setCompanySettings] = useState<CompanySettingsModel | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [minValueFilter, setMinValueFilter] = useState('')
  const [maxValueFilter, setMaxValueFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  // --- SELEÇÃO MÚLTipla / EXCLUSÃO EM MASSA ---
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<Set<string>>(new Set())
  const [bulkDeleteModalOpen, setBulkDeleteModalOpen] = useState(false)
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [bulkDeleteProgress, setBulkDeleteProgress] = useState({ done: 0, total: 0 })
  const [emittingId, setEmittingId] = useState<string | null>(null)
  const [generatingCartaId, setGeneratingCartaId] = useState<string | null>(null)
  const [consultingId, setConsultingId] = useState<string | null>(null)

  const handleDownloadCarta = async (inv: InvoiceModel) => {
    setGeneratingCartaId(inv.id)
    try {
      const client = inv.expand?.cliente || null
      await downloadCartaIsencaoDocx({
        invoice: inv,
        client,
        // fresh no clique — assinatura salva agora entra sem recarregar a tela
        company: companySettings || (await carregarCompanySettings()),
        nomeCliente: client?.nome_razao || undefined,
        dataEmissao: inv.data_emissao || inv.created || new Date(),
      })
      toast({
        title: 'Carta de Isenção gerada com sucesso!',
        description:
          'O download do documento Word oficial (.docx) com a declaração de não-retenção foi iniciado.',
      })
    } catch (err: any) {
      console.error('Erro ao gerar Carta de Isenção:', err)
      toast({
        title: 'Erro ao gerar Carta de Isenção',
        description: err?.message || 'Falha ao processar o documento .docx.',
        variant: 'destructive',
      })
    } finally {
      setGeneratingCartaId(null)
    }
  }
  const [warningModalOpen, setWarningModalOpen] = useState(false)
  const [wallets, setWallets] = useState<FinancialWalletModel[]>([])

  // Modal de Faturamento a partir de OS
  const [generateFromOsModalOpen, setGenerateFromOsModalOpen] = useState(false)
  const [selectedOsForInvoiceModal, setSelectedOsForInvoiceModal] =
    useState<ServiceOrderModel | null>(null)
  const [osSearchList, setOsSearchList] = useState<ServiceOrderModel[]>([])

  // Modal de Baixa com Carteira e Meio de Pagamento (para fatura única ou desdobrada individual)
  const [payWalletModalOpen, setPayWalletModalOpen] = useState(false)
  const [invoiceToPay, setInvoiceToPay] = useState<InvoiceModel | null>(null)
  const [selectedPayWalletId, setSelectedPayWalletId] = useState<string>('')
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string>('PIX')
  const [savingPayment, setSavingPayment] = useState(false)
  // Detalhamento do pagamento (v0.0.981) — acréscimos/retenções da baixa
  const [detalheInputs, setDetalheInputs] = useState<PagamentoDetalheInputs>(ZERO_INPUTS)
  // Centro de custo (peça 2): lista para o picker + herança do contrato vinculado
  const [centros, setCentros] = useState<CostCenterModel[]>([])
  // v0.0.989: herança do centro do contrato vai direto para detalheInputs no
  // handleOpenPayModal — sem estado extra aqui (era gravado e nunca lido).
  // v0.0.1117: valorEfetivoCalculado/baseBaixaAtual movidos para depois de
  // getSplitBlockStatus — a base da baixa é o LÍQUIDO (cheio − valor_desconto).
  const houveDiferenca = temDetalhamento(detalheInputs)

  // Modal de Emissão de Recibo
  const [receiptModalOpen, setReceiptModalOpen] = useState(false)
  const [invoiceForReceipt, setInvoiceForReceipt] = useState<InvoiceModel | null>(null)

  // Modal de Baixa com Carteira para Bloco Bipartido (Produto ou Serviço)
  const [payBlockModalOpen, setPayBlockModalOpen] = useState(false)
  const [invoiceForBlockPay, setInvoiceForBlockPay] = useState<InvoiceModel | null>(null)
  const [blockPayTipo, setBlockPayTipo] = useState<'produto' | 'servico'>('produto')
  const [selectedBlockWalletId, setSelectedBlockWalletId] = useState<string>('')
  const [savingBlockPayment, setSavingBlockPayment] = useState(false)

  // Consulta fiscal no Provedor / Focus
  const [consultModalOpen, setConsultModalOpen] = useState(false)
  const [consultResult, setConsultResult] = useState<{
    invoice: InvoiceModel
    status: string
    numero_provedor: string
    url_provedor: string
    provedor: string
    mensagem_sefaz?: string
    ambiente?: string
  } | null>(null)

  // Operações Fiscais: Cancelamento e CC-e
  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [invoiceToCancel, setInvoiceToCancel] = useState<InvoiceModel | null>(null)
  const [cancelTargetRef, setCancelTargetRef] = useState<string>('')
  const [cancelTargetTipo, setCancelTargetTipo] = useState<'produto' | 'servico' | 'todas'>('todas')
  const [cancelReason, setCancelReason] = useState('')
  const [canceling, setCanceling] = useState(false)

  // Cache/estado de consulta de notas filhas bipartidas
  const [subNotesStatus, setSubNotesStatus] = useState<
    Record<
      string,
      {
        status?: string
        status_sefaz?: string
        mensagem_sefaz?: string
        autorizada?: boolean
        rejeitada?: boolean
        cancelada?: boolean
      }
    >
  >({})

  const [cceModalOpen, setCceModalOpen] = useState(false)
  const [invoiceForCce, setInvoiceForCce] = useState<InvoiceModel | null>(null)
  const [cceText, setCceText] = useState('')
  const [sendingCce, setSendingCce] = useState(false)

  // Reversão de status e histórico
  const [revertModalOpen, setRevertModalOpen] = useState(false)
  const [selectedInvoiceForRevert, setSelectedInvoiceForRevert] = useState<InvoiceModel | null>(
    null,
  )
  const [targetStatus, setTargetStatus] = useState<string>('Rascunho')
  const [revertReason, setRevertReason] = useState<string>('')
  const [savingRevert, setSavingRevert] = useState(false)

  // Modal Orientação / Reemissão Dividida (para REC-002 e faturas mistas)
  const [splitModalOpen, setSplitModalOpen] = useState(false)
  const [invoiceForSplit, setInvoiceForSplit] = useState<InvoiceModel | null>(null)

  // Visualização de histórico
  const [historyModalOpen, setHistoryModalOpen] = useState(false)
  const [selectedInvoiceForHistory, setSelectedInvoiceForHistory] = useState<InvoiceModel | null>(
    null,
  )

  // Painel "Notas da Fatura" (Item 1)
  const [notesModalOpen, setNotesModalOpen] = useState(false)
  const [selectedInvoiceForNotes, setSelectedInvoiceForNotes] = useState<InvoiceModel | null>(null)

  // Envio MANUAL da nota (PDF anexo): fatura selecionada no diálogo (só modo fiscal)
  const [invoiceForSend, setInvoiceForSend] = useState<EnviarNotaDialogInvoice | null>(null)
  const [sendModalOpen, setSendModalOpen] = useState(false)

  const handleOpenSendNota = (inv: InvoiceModel) => {
    setInvoiceForSend({
      id: inv.id,
      numero: inv.numero || '',
      clienteNome: inv.expand?.cliente?.nome_razao || '',
    })
    setSendModalOpen(true)
  }

  const handleOpenNotes = (inv: InvoiceModel) => {
    setSelectedInvoiceForNotes(inv)
    setNotesModalOpen(true)
  }

  // Diálogo rápido de Observação da REC
  const [obsModalOpen, setObsModalOpen] = useState(false)
  const [invoiceForObs, setInvoiceForObs] = useState<InvoiceModel | null>(null)
  const [obsText, setObsText] = useState('')
  const [savingObs, setSavingObs] = useState(false)

  // NFS-e SUBSTITUTIVA (Padrão Nacional tpAtoDPS=4) — modal sobre nota AUTORIZADA
  const [substitutivaModalOpen, setSubstitutivaModalOpen] = useState(false)
  const [invoiceForSubstitutiva, setInvoiceForSubstitutiva] = useState<InvoiceModel | null>(null)

  const handleAbrirSubstitutiva = (inv: InvoiceModel) => {
    setInvoiceForSubstitutiva(inv)
    setSubstitutivaModalOpen(true)
  }

  // DEVOLUÇÃO/ESTORNO NF-e (finalidade 4) — modal sobre nota de PRODUTO autorizada
  const [devolucaoModalOpen, setDevolucaoModalOpen] = useState(false)
  const [invoiceForDevolucao, setInvoiceForDevolucao] = useState<InvoiceModel | null>(null)

  const handleAbrirDevolucao = (inv: InvoiceModel) => {
    setInvoiceForDevolucao(inv)
    setDevolucaoModalOpen(true)
  }

  const handleDevolucaoServicoBloqueado = (inv: InvoiceModel) => {
    toast({
      title: 'Devolução não se aplica a nota de serviço',
      description: `A NFS-e ${inv.numero} é de SERVIÇO: devolução/estorno (finalidade 4) só existe para NF-e de produto. Para serviço, o caminho é o cancelamento da nota (e reemissão via substitutiva, quando aplicável).`,
    })
  }

  // Modal de Inconsistências da Pré-Emissão Unificada (Regra 3)
  const [inconsistenciasModalOpen, setInconsistenciasModalOpen] = useState(false)
  const [inconsistenciasList, setInconsistenciasList] = useState<string[]>([])
  const [inconsistenciasInvoiceNum, setInconsistenciasInvoiceNum] = useState<string>('')

  const handleOpenObsModal = (inv: InvoiceModel) => {
    setInvoiceForObs(inv)
    setObsText(inv.observacoes || '')
    setObsModalOpen(true)
  }

  const handleSaveObs = async () => {
    if (!invoiceForObs) return
    setSavingObs(true)
    try {
      const sanitized = obsText.trim()
      await pb.collection('invoices').update(invoiceForObs.id, {
        observacoes: sanitized,
      })
      toast({
        title: 'Observação salva',
        description: `Observação da REC ${invoiceForObs.numero} atualizada com sucesso.`,
      })
      setObsModalOpen(false)
      setInvoiceForObs(null)
      loadData()
    } catch (err: any) {
      console.error('Erro ao salvar observação da REC:', err)
      toast({
        title: 'Erro ao salvar observação',
        description: err?.message || 'Falha ao atualizar observações no banco de dados.',
        variant: 'destructive',
      })
    } finally {
      setSavingObs(false)
    }
  }

  const { user, hasPermission } = useAuth()
  const { toast } = useToast()

  // ICMS-ST (confirmação na listagem): espelha a TRAVA DE ICMS-ST INTERESTADUAL
  // do backend (route_provider_emit.js, REGRA 2) — venda interestadual com
  // produto sujeito_a_st cobrindo a UF de destino exige st_confirmado = true
  // antes de transmitir. Aqui apenas identifica QUAIS faturas da listagem estão
  // nessa condição e ainda sem confirmação, para exibir o botão "Confirmar ICMS-ST".
  const [stPendentes, setStPendentes] = useState<Set<string>>(new Set())
  const [stConfirmModalOpen, setStConfirmModalOpen] = useState(false)
  const [stConfirmTarget, setStConfirmTarget] = useState<InvoiceModel | null>(null)
  const [savingStConfirm, setSavingStConfirm] = useState(false)

  const abrirConfirmarSt = (inv: InvoiceModel) => {
    setStConfirmTarget(inv)
    setStConfirmModalOpen(true)
  }

  const handleConfirmarSt = async () => {
    if (!stConfirmTarget) return
    setSavingStConfirm(true)
    try {
      const inv = stConfirmTarget
      const statusAtual = inv.status || 'Rascunho'
      const hist = Array.isArray(inv.historico_status) ? [...inv.historico_status] : []
      const agora = new Date()
      const nomeUsuario = user?.name || user?.email || 'Usuário'
      hist.unshift({
        data: agora.toISOString(),
        usuario: user?.id,
        usuario_nome: nomeUsuario,
        status_anterior: statusAtual,
        novo_status: statusAtual,
        motivo: `ST confirmada por ${nomeUsuario} em ${agora.toLocaleString('pt-BR')}`,
      })
      await pb.collection('invoices').update(inv.id, {
        st_confirmado: true,
        historico_status: hist,
      })
      toast({
        title: 'ICMS-ST confirmada',
        description: 'Declaração registrada no histórico da fatura. Emissão destravada.',
      })
      setStConfirmModalOpen(false)
      setStConfirmTarget(null)
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao confirmar ICMS-ST',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setSavingStConfirm(false)
    }
  }

  // Espelho frontend da condição da trava: fatura interestadual (UF do cliente ≠
  // UF da empresa, assumindo SP quando o cadastro não traz UF — mesma premissa do
  // backend) com item de produto cujo cadastro tem sujeito_a_st = true cobrindo a
  // UF de destino (estados_st vazio cobre todas). Fatura sem ST não entra no mapa.
  const verificarStPendentes = async (
    lista: InvoiceModel[],
    empresa: CompanySettingsModel | null,
  ) => {
    const ufEmitente =
      String((empresa as any)?.uf || 'SP')
        .trim()
        .toUpperCase() || 'SP'
    const ufDestinoDe = (i: InvoiceModel) =>
      String((i as any).expand?.cliente?.uf || 'SP')
        .trim()
        .toUpperCase() || 'SP'
    const alvos = lista.filter(
      (i) =>
        !(i as any).st_confirmado &&
        !isRecebivel(i) &&
        i.status !== 'Cancelada' &&
        ufDestinoDe(i) !== ufEmitente,
    )
    if (alvos.length === 0) {
      setStPendentes(new Set())
      return
    }
    try {
      const faturasComSt = new Set<string>()
      const chunks: InvoiceModel[][] = []
      for (let c = 0; c < alvos.length; c += 40) chunks.push(alvos.slice(c, c + 40))
      for (const chunk of chunks) {
        const filter = chunk.map((i) => `fatura = "${i.id}"`).join(' || ')
        const items = await pb.collection('invoice_items').getFullList<any>({ filter })
        const prodIds = [
          ...new Set(items.map((it: any) => String(it.produto || '')).filter(Boolean)),
        ]
        const prods = await Promise.all(
          prodIds.map((id) =>
            pb
              .collection('products')
              .getOne<any>(id)
              .catch(() => null),
          ),
        )
        const ufsStPorProduto = new Map<string, string[]>()
        for (const p of prods) {
          if (!p || !p.sujeito_a_st) continue
          let ufs: string[] = []
          if (Array.isArray(p.estados_st)) ufs = p.estados_st
          else if (typeof p.estados_st === 'string' && p.estados_st.trim())
            ufs = p.estados_st
              .split(',')
              .map((s: string) => s.trim().toUpperCase())
              .filter(Boolean)
          ufsStPorProduto.set(p.id, ufs)
        }
        for (const inv of chunk) {
          const ufDest = ufDestinoDe(inv)
          const temSt = items.some((it: any) => {
            if (String(it.fatura || '') !== inv.id) return false
            const ufs = it.produto ? ufsStPorProduto.get(String(it.produto)) : undefined
            if (!ufs) return false
            return ufs.length === 0 || ufs.includes(ufDest)
          })
          if (temSt) faturasComSt.add(inv.id)
        }
      }
      setStPendentes(faturasComSt)
    } catch (errSt) {
      console.error('Erro ao verificar itens com ICMS-ST:', errSt)
      setStPendentes(new Set())
    }
  }

  const loadData = async () => {
    setLoading(true)
    try {
      const [invRes, fsRes, wallRes, compRes] = await Promise.all([
        pb.collection('invoices').getFullList<InvoiceModel>({
          sort: '-created',
          expand:
            'cliente,carteira,carteira_produto,carteira_servico,link_proposta,link_os,contrato_id',
        }),
        pb.collection('fiscal_settings').getFullList<FiscalSettingsModel>({
          filter: 'singleton_key = "only"',
        }),
        pb
          .collection('financial_wallets')
          .getFullList<FinancialWalletModel>({
            sort: 'nome',
            filter: 'ativo = true',
          })
          .catch(() => []),
        pb
          .collection('company_settings')
          .getFullList<CompanySettingsModel>({
            filter: 'singleton_key = "only"',
          })
          .catch(() => []),
      ])
      // Módulo Fiscal (aba "Notas Emitidas") mostra SOMENTE notas fiscais:
      // fatura REC-xxxx sem numero_provedor fica exclusivamente no Financeiro.
      // Filtra na raiz → listagem, busca, filtros, KPIs e contadores herdam o filtro.
      const listaVisivel = modo === 'fiscal' ? invRes.filter(isNotaFiscalParaModoFiscal) : invRes
      setInvoices(listaVisivel)
      // ICMS-ST: sinaliza na listagem as faturas que a trava de emissão bloquearia
      void verificarStPendentes(listaVisivel, compRes.length > 0 ? compRes[0] : null)
      if (fsRes.length > 0) setFiscalSettings(fsRes[0])
      if (compRes.length > 0) setCompanySettings(compRes[0])
      setWallets(wallRes)
      pb.collection('cost_centers')
        .getFullList<CostCenterModel>({ sort: 'codigo', fields: 'id,codigo,nome,tipo,status' })
        .then((cc) => setCentros(cc))
        .catch(() => {})

      // Consulta status em tempo real de cada metade das notas bipartidas
      const splitInvs = invRes.filter(
        (i) => i.nota_divisao === 'mae' || (i.numero_provedor && i.numero_provedor.includes(';')),
      )
      for (const sInv of splitInvs) {
        const refs = (sInv.numero_provedor || '')
          .split(';')
          .map((r) => r.trim())
          .filter(Boolean)
        for (const ref of refs) {
          pb.send(`/backend/v1/fiscal/nfe/${encodeURIComponent(ref)}/consultar`, {
            method: 'GET',
            // Rotas custom com $apis.requireAuth exigem "Bearer <token>" — o token
            // puro do SDK é rejeitado com 401 (padrão v0.0.871/872).
            headers: {
              Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
            },
          })
            .then((r) => {
              if (r && r.ok) {
                const isAuto =
                  r.status === 'autorizado' ||
                  r.status_sefaz === '100' ||
                  r.detalhes?.status === 'autorizado'
                const isRejeit =
                  r.status === 'erro_autorizacao' ||
                  r.status === 'rejeitado' ||
                  r.status === 'denegado' ||
                  r.status_sefaz === 'erro_autorizacao'
                const isCanc = r.status === 'cancelado' || r.detalhes?.status === 'cancelado'

                setSubNotesStatus((prev) => ({
                  ...prev,
                  [ref]: {
                    status: r.status,
                    status_sefaz: r.status_sefaz,
                    mensagem_sefaz: r.mensagem_sefaz || r.detalhes?.mensagem_sefaz,
                    autorizada: isAuto,
                    rejeitada: isRejeit,
                    cancelada: isCanc,
                  },
                }))
              }
            })
            .catch(() => {})
        }
      }
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao carregar faturas', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // FIX (v0.0.1173): revalida a lista ao REENTRAR na rota. O botão "Emitir NFS-e"
  // depende dos dados frescos da fatura (pode_emitir_nfse / numero_provedor /
  // status); ao voltar do modal "Faturar a partir da OS" (ou de qualquer outra
  // tela), o componente não remonta e a lista ficava congelada — o botão só
  // aparecia após recarregar a página. pathname muda a cada navegação, então o
  // refetch roda exatamente quando a rota é reentrante. Montagem inicial é
  // coberta pelo loadData() acima (mesma chamada, sem duplicação visível).
  const location = useLocation()
  useEffect(() => {
    loadData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname])

  // Prévia de conferência (v0.0.930): TODO botão de emitir passa primeiro pela
  // prévia; handleEmitirConfirmado é o fluxo original de transmissão, inalterado.
  const [previaConferencia, setPreviaConferencia] = useState<{
    invoice: InvoiceModel
    targetTipo: PreviaTargetTipo
  } | null>(null)

  const handleEmitInvoice = (inv: InvoiceModel, targetTipo?: 'produto' | 'servico' | 'ambos') => {
    // 'auto' (sem tipo explícito) mostra na prévia produto + serviço ('ambos')
    setPreviaConferencia({
      invoice: inv,
      targetTipo: (targetTipo || 'ambos') as PreviaTargetTipo,
    })
  }

  const handleEmitirConfirmado = async (
    inv: InvoiceModel,
    targetTipo?: 'produto' | 'servico' | 'ambos',
  ) => {
    // Verificar se provedor está conectado
    if (!fiscalSettings || fiscalSettings.provedor === 'nenhum' || !fiscalSettings.conectado) {
      setWarningModalOpen(true)
      return
    }

    // Blindagem de reemissão no frontend (Item 2)
    const effectiveTipo = targetTipo || 'auto'
    const isTargetSrv = effectiveTipo === 'servico'
    const isTargetPrd = effectiveTipo === 'produto'
    const isTargetBoth = effectiveTipo === 'auto' || effectiveTipo === 'ambos'

    // Checar se já existe subnota autorizada conhecida para o tipo
    const numProv = inv.numero_provedor || ''
    const refs = numProv
      .split(';')
      .map((r) => r.trim())
      .filter(Boolean)
    let hasAutPrd = false
    let hasAutSrv = false
    let autPrdRef = ''
    let autSrvRef = ''

    for (const r of refs) {
      const st = subNotesStatus[r]
      if (r.includes('_PRD_') && st?.autorizada) {
        hasAutPrd = true
        autPrdRef = r
      }
      if (r.includes('_SRV_') && st?.autorizada) {
        hasAutSrv = true
        autSrvRef = r
      }
    }

    // Se for 'auto' ou 'ambos', mas UMA das metades já estiver autorizada,
    // direcionar automaticamente a emissão para a metade que ainda NÃO foi autorizada!
    let finalTargetTipo = targetTipo || 'auto'
    if (isTargetBoth) {
      if (hasAutPrd && hasAutSrv) {
        toast({
          title: 'Reemissão Bloqueada',
          description:
            'Já existem NF-e e NFS-e autorizadas para esta fatura. Abra "Notas da Fatura" e cancele a nota antes de reemitir.',
          variant: 'destructive',
        })
        return
      }
      if (hasAutSrv && !hasAutPrd && (inv.valor_produtos || 0) > 0) {
        // NFS-e já autorizada, redireciona emissão apenas para produto (NF-e)
        finalTargetTipo = 'produto'
      } else if (hasAutPrd && !hasAutSrv && (inv.valor_servicos || 0) > 0) {
        // NF-e já autorizada, redireciona emissão apenas para serviço (NFS-e)
        finalTargetTipo = 'servico'
      } else if (hasAutPrd) {
        toast({
          title: 'Reemissão Bloqueada',
          description: `Já existe NF-e autorizada (${autPrdRef}) para esta fatura — cancele a nota antes de reemitir.`,
          variant: 'destructive',
        })
        return
      } else if (hasAutSrv) {
        toast({
          title: 'Reemissão Bloqueada',
          description: `Já existe NFS-e autorizada (${autSrvRef}) para esta fatura — cancele a nota antes de reemitir.`,
          variant: 'destructive',
        })
        return
      }
    } else {
      if (isTargetPrd && hasAutPrd) {
        toast({
          title: 'Reemissão Bloqueada',
          description: `Já existe NF-e autorizada (${autPrdRef}) para esta fatura — cancele a nota antes de reemitir.`,
          variant: 'destructive',
        })
        return
      }
      if (isTargetSrv && hasAutSrv) {
        toast({
          title: 'Reemissão Bloqueada',
          description: `Já existe NFS-e autorizada (${autSrvRef}) para esta fatura — cancele a nota antes de reemitir.`,
          variant: 'destructive',
        })
        return
      }
    }

    // GUARDA FISCAL PRÉ-TRANSMISSÃO: validar IE x Contribuinte ICMS SOMENTE quando a
    // fatura tem LADO DE PRODUTO (NF-e) — a guarda é de ICMS/IE e não participa da NFS-e.
    // v0.0.1099 (REC-157): antes, finalTargetTipo 'produto'/'ambos' acionava a guarda
    // mesmo em fatura de SERVIÇO PURO (valor_produtos=0), travando a emissão da NFS-e
    // com "cliente possui IE mas está classificado como NÃO CONTRIBUINTE". A condição
    // de lado de produto é a mesma que o ramo 'auto' já usava.
    const temLadoProduto = (inv.valor_produtos || 0) > 0 || inv.tipo === 'produto'
    const vaiEmitirProduto =
      temLadoProduto &&
      (finalTargetTipo === 'produto' || finalTargetTipo === 'ambos' || finalTargetTipo === 'auto')

    if (vaiEmitirProduto) {
      let clienteObj = inv.expand?.cliente
      if (!clienteObj && inv.cliente) {
        try {
          clienteObj = await pb.collection('customers').getOne(inv.cliente, { $autoCancel: false })
        } catch {
          /* intentionally ignored */
        }
      }

      const checkGuardaIe = validarCoerenciaIeContribuinteDestinatario(clienteObj)
      if (!checkGuardaIe.valido && checkGuardaIe.erro) {
        setInconsistenciasList(checkGuardaIe.inconsistencias)
        setInconsistenciasInvoiceNum(inv.numero || inv.id)
        setInconsistenciasModalOpen(true)
        toast({
          title: 'Emissão Fiscal Bloqueada (Guarda Fiscal)',
          description: checkGuardaIe.erro,
          variant: 'destructive',
        })
        return
      }
    }

    // Bloqueio de emissão manual sem itens: verificar se a fatura possui linhas de invoice_items.
    // EXCEÇÃO (par bipartido CON-023): fatura-filha desdobrada_servico — os itens podem estar
    // registrados sob a fatura-mãe; a filha carrega o valor do lado de serviços e precisa
    // poder ser emitida pelo mesmo fluxo do provedor.
    const isFilhaDesdobradaServico =
      Boolean(inv.fatura_pai) && inv.nota_divisao === 'desdobrada_servico'
    try {
      const itemsCount = isFilhaDesdobradaServico
        ? { totalItems: 1 }
        : await pb.collection('invoice_items').getList(1, 1, {
            filter: `fatura = "${inv.id}"`,
            $autoCancel: false,
          })
      if (itemsCount.totalItems === 0) {
        toast({
          title: 'Emissão Não Permitida',
          description:
            'Esta fatura não possui itens de produtos ou serviços vinculados. Adicione os itens da fatura antes de emitir a nota fiscal.',
          variant: 'destructive',
        })
        return
      }
    } catch (checkErr) {
      console.warn('[InvoicesList] Aviso ao verificar itens antes de emitir:', checkErr)
    }

    setEmittingId(inv.id)
    try {
      // Padrão de auth "Bearer <token>" explícito — o token puro já fez o gate
      // $apis.requireAuth() rejeitar com 401 "requires valid record authorization token".
      const token = pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : ''
      const res = await pb.send('/backend/v1/fiscal/emit', {
        method: 'POST',
        headers: { Authorization: token },
        body: {
          invoice_id: inv.id,
          target_tipo: finalTargetTipo,
        },
      })

      if (res.ok) {
        // NOVO MODELO FINANCEIRO 2026:
        // No momento da emissão efetiva de cada nota (NF-e materiais e/ou NFS-e serviços),
        // gerar de forma idempotente os vencimentos daquele componente no Contas a Receber,
        // conforme indicado na proposta ou OS.
        const emissaoComponente: 'produto' | 'servico' | 'ambos' = res.divisao
          ? 'ambos'
          : finalTargetTipo === 'produto'
            ? 'produto'
            : finalTargetTipo === 'servico'
              ? 'servico'
              : inv.tipo === 'produto'
                ? 'produto'
                : 'servico'

        try {
          const vencRes = await generateInstallmentsAfterEmission({
            invoiceId: inv.id,
            componente: emissaoComponente,
            valorEmitido: res.divisao ? undefined : res.valor || inv.valor,
          })
          if (vencRes.count > 0) {
            toast({
              title: 'Vencimentos Financeiros Gerados!',
              description: vencRes.message,
            })
          }
        } catch (vencErr: any) {
          console.warn('[InvoicesList] Aviso ao gerar vencimentos pós-emissão:', vencErr)
        }

        if (res.divisao) {
          const avancoNotice = res.numeracao_avancada_info
            ? ` (${res.numeracao_avancada_info})`
            : ''
          const rawNfeNum =
            res.nfe?.numero_provedor ||
            res.ref_nfe ||
            res.numero_nfe ||
            (res.numero_provedor ? String(res.numero_provedor).split(';')[0]?.trim() : '') ||
            inv.numero_nfe_oficial ||
            'NF-e gerada'
          const rawNfeVal = Number(res.nfe?.valor || inv.valor_produtos || 0).toFixed(2)
          const rawNfseNum =
            res.nfse?.numero_provedor ||
            res.ref_nfse ||
            res.numero_nfse ||
            (res.numero_provedor ? String(res.numero_provedor).split(';')[1]?.trim() : '') ||
            inv.numero_rps ||
            'NFS-e gerada'
          const rawNfseVal = Number(res.nfse?.valor || inv.valor_servicos || 0).toFixed(2)
          toast({
            title: 'Fatura Desdobrada e Emitida com Sucesso!',
            description: `Geradas 2 notas separadas: NF-e Materiais (${rawNfeNum} - R$ ${rawNfeVal}) e NFS-e Serviços (${rawNfseNum} - R$ ${rawNfseVal}).${avancoNotice}`,
          })
        } else {
          const avancoNotice = res.numeracao_avancada_info
            ? ` (${res.numeracao_avancada_info})`
            : ''
          toast({
            title: 'Nota Fiscal Emitida!',
            description: `Número retornado pelo provedor: ${res.numero_provedor}.${avancoNotice}`,
          })
        }
        loadData()
      } else {
        // Faixa de bloqueio DINÂMICA (v0.0.855): o aviso "Emissão Fiscal Bloqueada" só aparece
        // quando o backend realmente responde com o marcador HOOK_FISCAL_EM_RESTAURACAO
        // (hook route_provider_emit em restauração, 503). Qualquer outro erro do provedor é
        // exibido como falha comum, sem a faixa de bloqueio.
        // v0.0.857: gatilho ESTRITO — somente o marcador exato do hook (503 +
        // HOOK_FISCAL_EM_RESTAURACAO) recebe o título "Emissão Fiscal Bloqueada".
        // As heurísticas textuais largas ("temporariamente INDISPONÍVEL",
        // "restauração"+"route_provider_emit") geravam FALSO POSITIVO: qualquer erro
        // contendo essas palavras (resposta cacheada, falha de rede, texto do provedor)
        // exibia a faixa de bloqueio como se o hook estivesse em restauração.
        const textoErroRes = String(res?.error || '')
        const marcadorRestauracao =
          res?.code === 'HOOK_FISCAL_EM_RESTAURACAO' ||
          textoErroRes.includes('HOOK_FISCAL_EM_RESTAURACAO')
        toast({
          title: marcadorRestauracao ? 'Emissão Fiscal Bloqueada' : 'Falha na emissão',
          description: res.error || 'Erro no provedor fiscal.',
          variant: 'destructive',
          // Nunca fica preso como faixa permanente (o toast padrão demora ~16 min a sumir)
          duration: marcadorRestauracao ? 12000 : 7000,
        })
      }
    } catch (err: any) {
      const errData = err?.response?.data || err?.data || {}
      const rawInconsistencias = errData?.inconsistencias || []
      const errDetail =
        errData?.error ||
        err?.response?.error ||
        err?.message ||
        'Falha ao comunicar com backend fiscal.'

      if (Array.isArray(rawInconsistencias) && rawInconsistencias.length > 0) {
        setInconsistenciasList(rawInconsistencias)
        setInconsistenciasInvoiceNum(inv.numero || inv.id)
        setInconsistenciasModalOpen(true)
      }

      // Faixa de bloqueio DINÂMICA (v0.0.855): "Emissão Fiscal Bloqueada" apenas quando o
      // backend devolve o marcador HOOK_FISCAL_EM_RESTAURACAO (503, hook em restauração).
      // Erros comuns do provedor não recebem o título de bloqueio.
      // v0.0.857: mesmo gatilho ESTRITO do bloco acima — apenas o marcador exato
      // HOOK_FISCAL_EM_RESTAURACAO; erros comuns mostram a mensagem real do backend.
      const textoErroCatch = String(errData?.error || err?.response?.error || err?.message || '')
      const marcadorRestauracaoCatch =
        String(errData?.code || '').includes('HOOK_FISCAL_EM_RESTAURACAO') ||
        textoErroCatch.includes('HOOK_FISCAL_EM_RESTAURACAO')
      toast({
        title: marcadorRestauracaoCatch ? 'Emissão Fiscal Bloqueada' : 'Falha na emissão',
        description:
          Array.isArray(rawInconsistencias) && rawInconsistencias.length > 0
            ? `${rawInconsistencias.length} inconsistência(s) detectada(s). Corrija as pendências antes de emitir.`
            : errDetail,
        variant: 'destructive',
        duration: marcadorRestauracaoCatch ? 12000 : 7000,
      })
      loadData()
    } finally {
      setEmittingId(null)
    }
  }

  // NFS-e SUBSTITUTIVA: consulta do provedor para a fatura substitutiva pendente.
  // Usa a MESMA rota de consulta já usada pela conciliação em massa
  // (GET /backend/v1/fiscal/nfe/{ref}/consultar), que atualiza o registro
  // pré-criado por numero_provedor — sem criar duplicata. Só leitura/consulta:
  // nenhum hook de emissão ou cron é alterado.
  const handleConsultarSubstitutiva = async (inv: InvoiceModel, refSubst: string) => {
    setConsultingId(inv.id)
    try {
      const res = await pb.send(
        `/backend/v1/fiscal/nfe/${encodeURIComponent(refSubst)}/consultar`,
        {
          method: 'GET',
          // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate (padrão v0.0.871/872).
          headers: {
            Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
          },
        },
      )
      const sit = String(res?.status || res?.status_sefaz || '').toLowerCase()
      const msgProvedor = String(res?.mensagem_sefaz || res?.detalhes?.mensagem_sefaz || '')
      if (sit === 'autorizado' || sit === 'autorizada' || res?.status_sefaz === '100') {
        toast({
          title: 'NFS-e substitutiva autorizada!',
          description: 'O PDF oficial já está disponível no botão "Ver PDF (Substitutiva)".',
        })
      } else if (
        sit === 'erro_autorizacao' ||
        sit === 'rejeitado' ||
        sit === 'rejeitada' ||
        sit === 'denegado'
      ) {
        toast({
          title: 'NFS-e substitutiva rejeitada',
          description: msgProvedor || 'Motivo registrado no histórico (Notas da Fatura).',
          variant: 'destructive',
          duration: 10000,
        })
      } else if (sit === 'cancelado' || sit === 'cancelada') {
        toast({
          title: 'NFS-e substitutiva cancelada no provedor',
          description: msgProvedor || 'Motivo registrado no histórico (Notas da Fatura).',
          variant: 'destructive',
        })
      } else {
        toast({
          title: 'Substitutiva ainda em processamento',
          description:
            'A prefeitura/Focus NFe ainda não retornou a autorização. Tente consultar novamente em instantes.',
        })
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao consultar substitutiva',
        description:
          err?.data?.error ||
          err?.response?.data?.error ||
          err?.message ||
          'Falha na consulta ao provedor fiscal.',
        variant: 'destructive',
      })
    } finally {
      setConsultingId(null)
      loadData()
    }
  }

  const handleOpenCancelModal = async (
    inv: InvoiceModel,
    targetRef?: string,
    tipo?: 'produto' | 'servico' | 'todas',
  ) => {
    const ident = targetRef || inv.numero_provedor || inv.numero || inv.id

    // DÚVIDA REC-005 / PROTEÇÃO ANTES DE CANCELAR:
    // Antes de abrir o cancelamento e correr risco de conflito caso a nota já tenha sido cancelada
    // direto no site da prefeitura/SEFAZ, consultar o status real no provedor (Focus NFe).
    try {
      const checkRes = await pb
        .send(`/backend/v1/fiscal/nfe/${encodeURIComponent(ident)}/consultar`, {
          method: 'GET',
          // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate.
          headers: {
            Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
          },
        })
        .catch(() => null)

      const sitProvedor = (checkRes?.status || '').toLowerCase()
      const msgSefaz = (checkRes?.mensagem_sefaz || '').toLowerCase()
      const isAlreadyCancelledInGov =
        sitProvedor === 'cancelado' ||
        sitProvedor === 'cancelada' ||
        msgSefaz.includes('cancelada') ||
        msgSefaz.includes('cancelamento')

      if (isAlreadyCancelledInGov) {
        // Alinhar status local imediatamente sem tentar nova requisição de cancelamento
        await pb
          .collection('invoices')
          .update(inv.id, {
            status: 'Cancelada',
            situacao_provedor: 'cancelado',
            observacoes:
              `${inv.observacoes || ''} [Sincronizado: Nota já cancelada na prefeitura/Focus NFe]`.trim(),
          })
          .catch(() => {})

        toast({
          title: 'Nota já cancelada na prefeitura',
          description:
            'A nota já consta cancelada no sistema fiscal oficial. O status local foi sincronizado sem conflitos.',
        })
        loadData()
        return
      }
    } catch (_) {
      // prossegue normalmente se a consulta inicial falhar
    }

    setInvoiceToCancel(inv)
    setCancelTargetRef(targetRef || '')
    setCancelTargetTipo(tipo || 'todas')
    setCancelReason('')
    setCancelModalOpen(true)
  }

  const handleConfirmCancel = async () => {
    if (!invoiceToCancel) return
    const ident =
      cancelTargetRef ||
      invoiceToCancel.numero_provedor ||
      invoiceToCancel.numero ||
      invoiceToCancel.id
    if (!cancelReason || cancelReason.trim().length < 15) {
      toast({
        title: 'Justificativa muito curta',
        description: 'O motivo deve conter no mínimo 15 caracteres (exigência SEFAZ/Prefeitura).',
        variant: 'destructive',
      })
      return
    }

    setCanceling(true)
    try {
      // 1. Checagem prévia na Focus NFe: se a nota já foi cancelada na prefeitura
      const checkRes = await pb
        .send(`/backend/v1/fiscal/nfe/${encodeURIComponent(ident)}/consultar`, {
          method: 'GET',
          // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate.
          headers: {
            Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
          },
        })
        .catch(() => null)

      const sitProvedor = (checkRes?.status || '').toLowerCase()
      const msgCheck = (checkRes?.mensagem_sefaz || '').toLowerCase()
      if (
        sitProvedor === 'cancelado' ||
        sitProvedor === 'cancelada' ||
        msgCheck.includes('cancelada') ||
        msgCheck.includes('cancelamento')
      ) {
        await pb.collection('invoices').update(invoiceToCancel.id, {
          status: 'Cancelada',
          situacao_provedor: 'cancelado',
          observacoes:
            `${invoiceToCancel.observacoes || ''} [Nota já cancelada na prefeitura/Focus NFe]`.trim(),
        })

        toast({
          title: 'Nota já cancelada na prefeitura',
          description:
            'A nota já se encontrava cancelada na prefeitura. Status sincronizado com sucesso no ERP sem gerar conflito.',
        })
        setCancelModalOpen(false)
        loadData()
        return
      }

      // 2. Se ainda não cancelada, enviar o evento de cancelamento oficial
      const res = await pb.send(`/backend/v1/fiscal/nfe/${encodeURIComponent(ident)}/cancelar`, {
        method: 'DELETE',
        body: { justificativa: cancelReason.trim() },
        // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate.
        headers: {
          Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
        },
      })

      if (res && res.ok) {
        toast({
          title: 'Nota Cancelada com Sucesso!',
          description: res.message || 'Cancelamento processado junto ao provedor fiscal.',
        })
        setCancelModalOpen(false)
        loadData()
      } else {
        throw new Error(res?.error || 'Erro no cancelamento da nota.')
      }
    } catch (err: any) {
      const msg =
        err?.response?.error ||
        err?.data?.error ||
        err?.message ||
        'Falha ao cancelar nota no provedor.'

      // Se a mensagem do provedor indicar que já foi cancelada, sincronizar amigavelmente
      if (
        typeof msg === 'string' &&
        (msg.toLowerCase().includes('já cancelad') ||
          msg.toLowerCase().includes('ja cancelad') ||
          msg.toLowerCase().includes('cancelada anteriormente'))
      ) {
        await pb
          .collection('invoices')
          .update(invoiceToCancel.id, {
            status: 'Cancelada',
            situacao_provedor: 'cancelado',
            observacoes: `${invoiceToCancel.observacoes || ''} [Cancelamento sincronizado]`.trim(),
          })
          .catch(() => {})

        toast({
          title: 'Nota já cancelada na prefeitura',
          description:
            'A prefeitura já havia processado este cancelamento. O sistema foi sincronizado.',
        })
        setCancelModalOpen(false)
        loadData()
        return
      }

      toast({
        title: 'Erro ao Cancelar Nota',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setCanceling(false)
    }
  }

  const handleOpenCceModal = (inv: InvoiceModel) => {
    setInvoiceForCce(inv)
    setCceText('')
    setCceModalOpen(true)
  }

  const handleConfirmCce = async () => {
    if (!invoiceForCce) return
    const ident = invoiceForCce.numero_provedor || invoiceForCce.numero || invoiceForCce.id
    if (!cceText || cceText.trim().length < 15) {
      toast({
        title: 'Texto da CC-e muito curto',
        description: 'A correção deve ter no mínimo 15 caracteres (exigência SEFAZ).',
        variant: 'destructive',
      })
      return
    }

    setSendingCce(true)
    try {
      const res = await pb.send(`/backend/v1/fiscal/nfe/${encodeURIComponent(ident)}/cce`, {
        method: 'POST',
        body: { correcao: cceText.trim() },
        // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate.
        headers: {
          Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
        },
      })

      if (res && res.ok) {
        toast({
          title: 'Carta de Correção Transmitida!',
          description: res.message || 'CC-e registrada na SEFAZ com sucesso.',
        })
        setCceModalOpen(false)
        loadData()
      } else {
        throw new Error(res?.error || 'Erro ao registrar Carta de Correção.')
      }
    } catch (err: any) {
      const msg =
        err?.response?.error ||
        err?.data?.error ||
        err?.message ||
        'Falha ao transmitir Carta de Correção.'
      toast({
        title: 'Erro na CC-e',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setSendingCce(false)
    }
  }

  const handleConsultarSituacao = async (inv: InvoiceModel, customRef?: string) => {
    const numProvedor =
      customRef || (inv.numero_provedor ? inv.numero_provedor.split(';')[0] : inv.numero || inv.id)
    setConsultingId(inv.id)
    try {
      const res = await pb.send(
        `/backend/v1/fiscal/nfe/${encodeURIComponent(numProvedor)}/consultar`,
        {
          method: 'GET',
          // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate.
          headers: {
            Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
          },
        },
      )

      if (res && res.ok) {
        toast({
          title: 'Situação Consultada!',
          description: res.mensagem_sefaz || `Status da nota: ${res.status}`,
        })

        const updatedInv: InvoiceModel = {
          ...inv,
          url_provedor: res.url_provedor || inv.url_provedor,
          status: (res.status as InvoiceModel['status']) || inv.status,
        }

        setInvoices((prev) => prev.map((item) => (item.id === inv.id ? updatedInv : item)))

        setConsultResult({
          invoice: updatedInv,
          status: res.status || inv.status,
          numero_provedor: res.numero_provedor || inv.numero_provedor || '',
          url_provedor: res.url_provedor || inv.url_provedor || '',
          provedor: res.provedor || inv.provedor || 'focus_nfe',
          mensagem_sefaz: res.mensagem_sefaz || 'Nota validada e registrada no provedor.',
          ambiente: res.ambiente || 'homologacao',
        })
        setConsultModalOpen(true)
      } else {
        throw new Error(res?.error || 'Erro na consulta do provedor.')
      }
    } catch (err: any) {
      const identRef = inv.numero_provedor || inv.numero
      const isAuto =
        inv.status_produto === 'Autorizada' ||
        inv.status_servico === 'Autorizada' ||
        Boolean(inv.numero_nfe_oficial) ||
        inv.status === 'Emitida'
      const msgErro = isAuto
        ? `Nota autorizada e ativa no ERP (número ${identRef}). Situação remota não pôde ser atualizada no momento — consulte novamente ou abra o DANFE pelo link abaixo.`
        : `Nota registrada no ERP com número ${identRef}. Situação ainda não confirmada — consulte novamente ou acerte o documento pelo link abaixo.`

      setConsultResult({
        invoice: inv,
        status: inv.status,
        numero_provedor: inv.numero_provedor || 'N/A',
        url_provedor: inv.url_provedor || '',
        provedor: inv.provedor || 'focus_nfe',
        mensagem_sefaz: msgErro,
      })
      setConsultModalOpen(true)
    } finally {
      setConsultingId(null)
    }
  }

  // Recebível (contas a receber vinculado por fatura_pai, ex.: REC-059 sob a
  // NFS-044) NÃO é desdobramento fiscal e nunca transforma a fatura em bipartida.
  const isRecebivel = (inv: InvoiceModel) => inv.tipo_documento_financeiro === 'recebivel'

  const isBipartidaMae = (inv: InvoiceModel) => {
    if (inv.nota_divisao === 'mae') return true
    if (
      inv.valor_produtos &&
      inv.valor_produtos > 0 &&
      inv.valor_servicos &&
      inv.valor_servicos > 0
    )
      return true
    // Desdobramento real apenas com filho de nota verdadeira (NF-e de materiais
    // ou NFS-e de serviços emitida de verdade); recebível não conta.
    // NFS-e substitutiva NÃO é desdobramento: é documento fiscal próprio (nasce
    // Rascunho + 'Pendente' e tem linha e botões próprios na listagem).
    return invoices.some(
      (child) =>
        child.fatura_pai === inv.id &&
        (child as any).substitutiva !== true &&
        !isRecebivel(child) &&
        (child.nota_divisao === 'desdobrada_produto' ||
          child.nota_divisao === 'desdobrada_servico' ||
          Boolean(child.numero_provedor) ||
          Boolean(child.numero_nfe_oficial) ||
          Boolean(child.numero_rps)),
    )
  }

  // Identifica se uma fatura é filha de um desdobramento REAL: a mãe precisa
  // ser bipartida de verdade e a filha não pode ser mero recebível.
  const isBipartidaFilha = (inv: InvoiceModel) => {
    if (isRecebivel(inv) || !inv.fatura_pai) return false
    const pai = invoices.find((p) => p.id === inv.fatura_pai)
    return Boolean(pai && isBipartidaMae(pai))
  }

  // Líquido simples: cheio − desconto do cabeçalho gravado no registro
  // (invoices.valor_desconto, fonte verdadeira — nunca recalculado da
  // proposta). Desconto ausente/zero: devolve o cheio (exibição e
  // comportamento idênticos aos de hoje — v0.0.1117).
  const liquidoComDesconto = (cheio: number, descontoBruto: unknown): number => {
    const d = Number(descontoBruto ?? 0)
    const desc = Number.isFinite(d) && d > 0 ? Math.min(d, cheio) : 0
    return Math.round((cheio - desc) * 100) / 100
  }

  // Valor de um bloco NA PRÓPRIA mãe bipartida. Os blocos (valor_produtos /
  // valor_servicos) SÃO os valores finais das notas, já líquidos (descontos e
  // frete embutidos). O valor_desconto do cabeçalho é apenas informativo:
  // subtraí-lo de novo aqui duplicava o desconto (v0.0.1150). Líquido do bloco = o próprio bloco.
  const liquidoBlocoMae = (inv: InvoiceModel, bloco: 'produto' | 'servico'): number => {
    return (bloco === 'produto' ? inv.valor_produtos : inv.valor_servicos) || 0
  }

  const getSplitBlockStatus = (inv: InvoiceModel, bloco: 'produto' | 'servico') => {
    // 1. Procurar filho com fatura_pai (recebível nunca é bloco de nota;
    //    substitutiva também não — é documento fiscal próprio, não bloco da mãe)
    const child = invoices.find(
      (c) =>
        c.fatura_pai === inv.id &&
        (c as any).substitutiva !== true &&
        !isRecebivel(c) &&
        ((bloco === 'produto' &&
          (c.nota_divisao === 'desdobrada_produto' || c.tipo === 'produto')) ||
          (bloco === 'servico' &&
            (c.nota_divisao === 'desdobrada_servico' || c.tipo === 'servico'))),
    )
    if (child) {
      const st = child.status || 'Emitida'
      const dtVenc = child.data_vencimento || inv.data_vencimento
      const isVencida =
        st !== 'Paga' &&
        st !== 'Cancelada' &&
        dtVenc &&
        dtVenc < new Date().toISOString().slice(0, 10)
      const valorCheio =
        child.valor || (bloco === 'produto' ? inv.valor_produtos : inv.valor_servicos) || 0
      // LÍQUIDO do bloco (v0.0.1117): mãe e filha de desdobramento carregam a
      // parte do desconto no PRÓPRIO registro — lê o campo gravado de quem tem
      // o valor; fallback sem child.valor usa o rateio da mãe.
      const valorLiquidoBloco = child.valor
        ? liquidoComDesconto(valorCheio, (child as any).valor_desconto)
        : liquidoBlocoMae(inv, bloco)
      return {
        status: isVencida ? 'Vencida' : st,
        isPago: st === 'Paga',
        dataVencimento: dtVenc,
        dataPagamento: (child as any).data_pagamento || child.updated?.slice(0, 10),
        valor: valorCheio,
        valorLiquido: valorLiquidoBloco,
        childRecord: child,
      }
    }

    // 2. Usar dados na própria fatura-mãe
    const storedStatus = bloco === 'produto' ? inv.status_produto : inv.status_servico
    const dataVenc =
      (bloco === 'produto' ? inv.data_vencimento_produto : inv.data_vencimento_servico) ||
      inv.data_vencimento
    const dataPag = bloco === 'produto' ? inv.data_pagamento_produto : inv.data_pagamento_servico
    const isPago = storedStatus === 'Pago' || inv.status === 'Paga'
    const isVencida =
      !isPago &&
      storedStatus !== 'Cancelado' &&
      inv.status !== 'Cancelada' &&
      dataVenc &&
      dataVenc < new Date().toISOString().slice(0, 10)

    let finalStatus: 'Pendente' | 'Pago' | 'Vencido' | 'Cancelado' = 'Pendente'
    if (isPago) finalStatus = 'Pago'
    else if (isVencida) finalStatus = 'Vencido'
    else if (storedStatus === 'Cancelado' || inv.status === 'Cancelada') finalStatus = 'Cancelado'

    // SEM fallback: sem valor gravado na mãe não existe bloco — valor nunca é
    // inventado (nem 50%, nem qualquer estimativa). Retorna null.
    const valorGravado = bloco === 'produto' ? inv.valor_produtos : inv.valor_servicos
    if (!valorGravado || valorGravado <= 0) return null

    return {
      status: finalStatus,
      isPago,
      dataVencimento: dataVenc,
      dataPagamento: dataPag,
      valor: valorGravado,
      valorLiquido: liquidoBlocoMae(inv, bloco),
      childRecord: null,
    }
  }

  // Base da baixa/quitação (v0.0.1117): o cliente deve o LÍQUIDO. Fatura
  // bipartida: soma dos líquidos dos dois blocos (mãe NF-e + filha NFS-e de
  // desdobramento). Demais faturas (comum, recebível): cheio −
  // invoices.valor_desconto do próprio registro. Fonte única: campo gravado —
  // nunca recalculado da proposta. Sem desconto: liquido === cheio.
  const baseBaixa = (inv: InvoiceModel): { cheio: number; liquido: number } => {
    // Mãe bipartida: os blocos já são líquidos — o devido é a soma dos blocos
    // e o desconto do cabeçalho NÃO é subtraído de novo (v0.0.1150).
    if (isBipartidaMae(inv)) {
      const p = getSplitBlockStatus(inv, 'produto')
      const s = getSplitBlockStatus(inv, 'servico')
      const liquido = Math.round(((p?.valorLiquido ?? 0) + (s?.valorLiquido ?? 0)) * 100) / 100
      if (liquido > 0) return { cheio: liquido, liquido }
      const total = Math.round((inv.valor || 0) * 100) / 100
      return { cheio: total, liquido: total }
    }
    const cheio = Math.round((inv.valor || 0) * 100) / 100
    return { cheio, liquido: liquidoComDesconto(cheio, (inv as any).valor_desconto) }
  }

  const baseBaixaAtual = invoiceToPay ? baseBaixa(invoiceToPay) : { cheio: 0, liquido: 0 }
  const valorEfetivoCalculado = invoiceToPay
    ? calcularValorEfetivo(baseBaixaAtual.liquido, detalheInputs)
    : 0

  // Abertura do modal de baixa para bloco bipartido
  const handleOpenBlockPaymentModal = (inv: InvoiceModel, bloco: 'produto' | 'servico') => {
    setInvoiceForBlockPay(inv)
    setBlockPayTipo(bloco)
    const initialWallet =
      (bloco === 'produto' ? inv.carteira_produto : inv.carteira_servico) || inv.carteira || ''
    setSelectedBlockWalletId(initialWallet)
    setPayBlockModalOpen(true)
  }

  // Baixa / Estorno por bloco independente para faturas bipartidas
  const handleToggleBlockPayment = async (
    inv: InvoiceModel,
    bloco: 'produto' | 'servico',
    action: 'baixar' | 'estornar',
    walletIdOverride?: string,
  ) => {
    try {
      const isProd = bloco === 'produto'
      const labelBloco = isProd ? 'NF-e Materiais' : 'NFS-e Serviços'
      const infoProd = getSplitBlockStatus(inv, 'produto')
      const infoServ = getSplitBlockStatus(inv, 'servico')
      const currentBlockInfo = isProd ? infoProd : infoServ
      if (!currentBlockInfo) {
        toast({
          title: 'Bloco sem nota vinculada',
          description:
            'Este bloco não possui nota emitida nem valor gravado — não há recebimento a baixar.',
          variant: 'destructive',
        })
        return
      }
      const targetChild = currentBlockInfo.childRecord

      const todayStr = new Date().toISOString().slice(0, 10)
      const nowIso = new Date().toISOString()
      const userNome = user?.name || user?.email || 'Usuário'

      // Se existir registro filho desdobrado, atualiza o filho diretamente
      if (targetChild) {
        const childPrevStatus = targetChild.status || 'Emitida'
        const newChildStatus = action === 'baixar' ? 'Paga' : 'Emitida'
        const childHist = Array.isArray(targetChild.historico_status)
          ? [...targetChild.historico_status]
          : []
        childHist.unshift({
          data: nowIso,
          usuario: user?.id,
          usuario_nome: userNome,
          status_anterior: childPrevStatus,
          novo_status: newChildStatus,
          motivo:
            action === 'baixar'
              ? `Pagamento confirmado ${labelBloco} — ${formatCurrency(currentBlockInfo.valorLiquido)}`
              : `Estorno de baixa ${labelBloco} — ${formatCurrency(currentBlockInfo.valorLiquido)}`,
        })

        const childUpdatePayload: any = {
          status: newChildStatus,
          historico_status: childHist,
        }
        if (action === 'baixar' && walletIdOverride !== undefined) {
          childUpdatePayload.carteira = walletIdOverride || null
        }
        await pb.collection('invoices').update(targetChild.id, childUpdatePayload)
      }

      // Agora calcular o novo status agregado da mãe
      const otherInfo = isProd ? infoServ : infoProd
      const thisWillBePaid = action === 'baixar'
      const otherIsPaid = otherInfo ? otherInfo.isPago : false

      let newMaeStatus: InvoiceModel['status'] = 'Emitida'
      if (thisWillBePaid && otherIsPaid) {
        newMaeStatus = 'Paga'
      } else if (thisWillBePaid || otherIsPaid) {
        newMaeStatus = 'Parcialmente Paga'
      } else {
        newMaeStatus = 'Emitida'
      }

      const maePrevStatus = inv.status || 'Rascunho'
      const maeHist = Array.isArray(inv.historico_status) ? [...inv.historico_status] : []
      maeHist.unshift({
        data: nowIso,
        usuario: user?.id,
        usuario_nome: userNome,
        status_anterior: maePrevStatus,
        novo_status: newMaeStatus,
        motivo:
          action === 'baixar'
            ? `Pagamento confirmado ${labelBloco} — ${formatCurrency(currentBlockInfo.valorLiquido)} (${thisWillBePaid && otherIsPaid ? 'Fatura quitada 2/2' : '1/2 pago'})`
            : `Estorno de recebimento ${labelBloco} — ${formatCurrency(currentBlockInfo.valorLiquido)}`,
      })

      const maeUpdatePayload: any = {
        status: newMaeStatus,
        historico_status: maeHist,
      }

      if (isProd) {
        maeUpdatePayload.status_produto = action === 'baixar' ? 'Pago' : 'Pendente'
        maeUpdatePayload.data_pagamento_produto = action === 'baixar' ? todayStr : null
        if (action === 'baixar' && walletIdOverride !== undefined) {
          maeUpdatePayload.carteira_produto = walletIdOverride || null
        }
      } else {
        maeUpdatePayload.status_servico = action === 'baixar' ? 'Pago' : 'Pendente'
        maeUpdatePayload.data_pagamento_servico = action === 'baixar' ? todayStr : null
        if (action === 'baixar' && walletIdOverride !== undefined) {
          maeUpdatePayload.carteira_servico = walletIdOverride || null
        }
      }

      // Se a outra metade nunca foi explicitamente gravada na mãe, preserva status coerente
      if (isProd && !inv.status_servico) {
        maeUpdatePayload.status_servico = otherInfo?.isPago ? 'Pago' : 'Pendente'
      } else if (!isProd && !inv.status_produto) {
        maeUpdatePayload.status_produto = otherInfo?.isPago ? 'Pago' : 'Pendente'
      }

      await pb.collection('invoices').update(inv.id, maeUpdatePayload)

      toast({
        title:
          action === 'baixar'
            ? `Baixa de ${labelBloco} confirmada!`
            : `Estorno de ${labelBloco} concluído!`,
        description: `Status agregado da fatura: ${newMaeStatus}`,
      })
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao processar baixa por bloco',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const handleConfirmBlockPayment = async () => {
    if (!invoiceForBlockPay) return
    setSavingBlockPayment(true)
    try {
      await handleToggleBlockPayment(
        invoiceForBlockPay,
        blockPayTipo,
        'baixar',
        selectedBlockWalletId,
      )
      setPayBlockModalOpen(false)
    } finally {
      setSavingBlockPayment(false)
    }
  }

  const handleOpenPayModal = (inv: InvoiceModel) => {
    setInvoiceToPay(inv)
    setSelectedPayWalletId(inv.carteira || '')
    const existingMethod = (inv as any).forma_pagamento || (inv as any).meio_pagamento || 'PIX'
    setSelectedPaymentMethod(existingMethod)
    setDetalheInputs(ZERO_INPUTS)
    // Herança (v0.0.985): contracts.centro_custo é TEXTO — resolverCentroInicial
    // recebe o texto e devolve o id do centro no cadastro cost_centers. O nome
    // do centro (não o id) é o que vai para o histórico da baixa.
    const centroContrato = resolverCentroInicial(
      inv.expand?.contrato_id?.centro_custo || '',
      centros,
    )
    const centroObj = centros.find((c) => c.id === centroContrato)
    setDetalheInputs((prev) => ({
      ...prev,
      centroCusto: centroContrato,
      centroCustoNome: centroObj ? centroObj.nome || centroObj.codigo || '' : '',
    }))
    setPayWalletModalOpen(true)
  }

  const handleConfirmInvoicePayment = async () => {
    if (!invoiceToPay) return
    setSavingPayment(true)
    try {
      const inv = invoiceToPay
      const prevStatus = inv.status || 'Rascunho'
      const existingHistory = Array.isArray(inv.historico_status) ? [...inv.historico_status] : []
      const todayStr = new Date().toISOString().slice(0, 10)

      // Detalhamento do pagamento (v0.0.981): quando preenchido, entra na MESMA
      // gravação da baixa. Zero em tudo = payload idêntico ao de antes.
      const temDetalhe = temDetalhamento(detalheInputs)
      let detalhe: PagamentoDetalhe | null = null
      if (temDetalhe) {
        // Base do detalhe = LÍQUIDO (cheio − valor_desconto do cabeçalho,
        // v0.0.1117): valor_emissao/valor_efetivo gravados são o que o cliente
        // realmente deve.
        detalhe = montarDetalhe({ valor: baseBaixa(inv).liquido }, detalheInputs, {
          id: user?.id,
          nome: user?.name || user?.email,
        })
      }

      const motivoBaixa = detalhe
        ? motivoBaixaComDetalhe(selectedPaymentMethod, detalhe)
        : `Baixa efetuada com vinculação de carteira. Meio: ${selectedPaymentMethod}`
      existingHistory.unshift({
        data: new Date().toISOString(),
        usuario: user?.id,
        usuario_nome: user?.name || user?.email || 'Usuário',
        status_anterior: prevStatus,
        novo_status: 'Paga',
        motivo: motivoBaixa,
      })

      const payload: any = {
        status: 'Paga',
        carteira: selectedPayWalletId || null,
        forma_pagamento: selectedPaymentMethod,
        meio_pagamento: selectedPaymentMethod,
        data_pagamento_servico: todayStr,
        data_pagamento_produto: todayStr,
        historico_status: existingHistory,
      }
      if (detalhe) Object.assign(payload, construirCamposDetalhe(detalhe))

      // Se for bipartida, quita ambos os blocos
      if (isBipartidaMae(inv)) {
        const todayStr = new Date().toISOString().slice(0, 10)
        payload.status_produto = 'Pago'
        payload.status_servico = 'Pago'
        payload.data_pagamento_produto = todayStr
        payload.data_pagamento_servico = todayStr
        if (!inv.carteira_produto) payload.carteira_produto = selectedPayWalletId || null
        if (!inv.carteira_servico) payload.carteira_servico = selectedPayWalletId || null
      }

      // Recebíveis/parcelas vinculadas por fatura_pai acompanham a quitação da
      // fatura — para qualquer fatura-mãe, não só bipartidas (ex.: REC-059 sob
      // a NFS-044, que não é bipartida).
      if (invoices.some((c) => c.fatura_pai === inv.id)) {
        const children = invoices.filter((c) => c.fatura_pai === inv.id)
        for (const child of children) {
          try {
            await pb.collection('invoices').update(child.id, {
              status: 'Paga',
              carteira: selectedPayWalletId || null,
            })
          } catch {
            /* intentionally ignored */
          }
        }
      }

      await pb.collection('invoices').update(inv.id, payload)
      // Confirmação visual de baixa; a foto do comprovante, quando anexada,
      // já foi gravada no upload do card (foto é anexo, nunca leitura).
      toast({ title: 'Fatura marcada como Paga com sucesso!' })
      setPayWalletModalOpen(false)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao baixar fatura', description: err?.message, variant: 'destructive' })
    } finally {
      setSavingPayment(false)
    }
  }

  const handleOpenRevert = (inv: InvoiceModel) => {
    setSelectedInvoiceForRevert(inv)
    // Definir fallback para status anterior comum
    if (inv.status === 'Paga') {
      setTargetStatus('Emitida')
    } else if (inv.status === 'Emitida' || inv.status === 'Vencida') {
      setTargetStatus('Rascunho')
    } else {
      setTargetStatus('Rascunho')
    }
    setRevertReason('')
    setRevertModalOpen(true)
  }

  const handleExecuteRevert = async () => {
    if (!selectedInvoiceForRevert) return
    setSavingRevert(true)
    try {
      const prevStatus = selectedInvoiceForRevert.status || 'Rascunho'
      const existingHistory = Array.isArray(selectedInvoiceForRevert.historico_status)
        ? [...selectedInvoiceForRevert.historico_status]
        : []

      existingHistory.unshift({
        data: new Date().toISOString(),
        usuario: user?.id,
        usuario_nome: user?.name || user?.email || 'Usuário',
        status_anterior: prevStatus,
        novo_status: targetStatus,
        motivo: revertReason.trim() || 'Reversão manual de status solicitada pelo usuário',
      })

      await pb.collection('invoices').update(selectedInvoiceForRevert.id, {
        status: targetStatus,
        historico_status: existingHistory,
      })

      toast({
        title: 'Status revertido com sucesso!',
        description: `Status alterado de "${prevStatus}" para "${targetStatus}".`,
      })
      setRevertModalOpen(false)
      loadData()
    } catch (err: any) {
      const errMsg =
        err?.data?.message || err?.response?.message || err?.message || 'Falha ao reverter status.'
      toast({ title: 'Erro ao reverter status', description: errMsg, variant: 'destructive' })
    } finally {
      setSavingRevert(false)
    }
  }

  const targetInvoiceForDelete = useMemo(
    () => (deleteId ? invoices.find((inv) => inv.id === deleteId) : null),
    [deleteId, invoices],
  )
  const childCountForDelete = useMemo(() => {
    if (!deleteId) return 0
    return invoices.filter((child) => child.fatura_pai === deleteId).length
  }, [deleteId, invoices])

  const handleDelete = async () => {
    if (!deleteId) return
    const idToDelete = deleteId
    try {
      await pb.collection('invoices').delete(idToDelete)
      toast({
        title: 'Fatura removida.',
        description:
          childCountForDelete > 0
            ? `A fatura-mãe e suas ${childCountForDelete} parcelas/filhas vinculadas foram removidas com sucesso.`
            : undefined,
      })
      setDeleteId(null)
      setInvoices((prev) =>
        prev.filter((inv) => inv.id !== idToDelete && inv.fatura_pai !== idToDelete),
      )
      loadData()
    } catch (err: any) {
      const status = err?.status || err?.response?.status || err?.data?.code || err?.statusCode
      // 404 (resource wasn't found) tratado com idempotência defensiva:
      // se a fatura já foi excluída ou não existe mais no banco, remove da lista local e dá feedback amigável
      if (
        status === 404 ||
        err?.message?.includes?.('404') ||
        err?.message?.toLowerCase?.().includes?.('not found')
      ) {
        toast({
          title: 'Fatura já removida.',
          description: 'A fatura já não constava no sistema e foi removida da visualização.',
        })
        setDeleteId(null)
        setInvoices((prev) =>
          prev.filter((inv) => inv.id !== idToDelete && inv.fatura_pai !== idToDelete),
        )
        loadData()
        return
      }

      const errMsg =
        err?.data?.message ||
        err?.response?.message ||
        err?.message ||
        'Não foi possível excluir a fatura.'
      toast({ title: 'Erro ao excluir', description: errMsg, variant: 'destructive' })
    }
  }

  // --- SELEÇÃO MÚLTipla / EXCLUSÃO EM MASSA ---
  // Regra de segurança: faturas com nota autorizada no provedor (status Emitida ou com
  // numero_provedor / url_provedor preenchido) NÃO podem ser excluídas em massa.
  const isBulkDeleteBlocked = (inv: InvoiceModel): string | null => {
    if (inv.status === 'Emitida' || inv.status === 'Paga' || inv.status === 'Parcialmente Paga') {
      return inv.status === 'Emitida'
        ? 'Emitida — nota autorizada no provedor fiscal'
        : 'Pagamento já registrado (baixa financeira)'
    }
    if (inv.numero_provedor || (inv.url_provedor && inv.url_provedor.startsWith('http'))) {
      return 'Possui nota autorizada no provedor fiscal'
    }
    return null
  }

  const toggleInvoiceSelection = (inv: InvoiceModel) => {
    if (isBulkDeleteBlocked(inv)) return
    setSelectedInvoiceIds((prev) => {
      const next = new Set(prev)
      if (next.has(inv.id)) next.delete(inv.id)
      else next.add(inv.id)
      return next
    })
  }

  const toggleSelectAllInvoices = () => {
    setSelectedInvoiceIds((prev) => {
      const selectable = filtered.filter((i) => !isBulkDeleteBlocked(i))
      const allSelected = selectable.length > 0 && selectable.every((i) => prev.has(i.id))
      if (allSelected) return new Set()
      return new Set(selectable.map((i) => i.id))
    })
  }

  const clearInvoiceSelection = () => setSelectedInvoiceIds(new Set())

  const bulkDeleteTargets = useMemo(
    () => invoices.filter((i) => selectedInvoiceIds.has(i.id)),
    [invoices, selectedInvoiceIds],
  )

  const handleConfirmBulkDelete = async () => {
    if (bulkDeleteTargets.length === 0 || bulkDeleting) return
    setBulkDeleting(true)
    setBulkDeleteProgress({ done: 0, total: bulkDeleteTargets.length })

    let success = 0
    let failed = 0
    const failedLabels: string[] = []

    for (let idx = 0; idx < bulkDeleteTargets.length; idx++) {
      const target = bulkDeleteTargets[idx]
      try {
        const items = await pb
          .collection('invoice_items')
          .getFullList({ filter: `fatura = "${target.id}"` })
        for (const item of items) {
          await pb.collection('invoice_items').delete(item.id)
        }
        try {
          await pb.collection('invoices').delete(target.id)
          success++
        } catch (delErr: any) {
          const status =
            delErr?.status || delErr?.response?.status || delErr?.data?.code || delErr?.statusCode
          if (
            status === 404 ||
            delErr?.message?.includes?.('404') ||
            delErr?.message?.toLowerCase?.().includes?.('not found')
          ) {
            // Fatura já não existe mais no servidor — considerar sucesso idempotente
            success++
          } else {
            throw delErr
          }
        }
      } catch {
        failed++
        failedLabels.push(target.numero)
      }
      setBulkDeleteProgress({ done: idx + 1, total: bulkDeleteTargets.length })
    }

    setBulkDeleting(false)
    setBulkDeleteModalOpen(false)
    setSelectedInvoiceIds(new Set())
    loadData()

    if (success > 0 && failed === 0) {
      toast({
        title: `${success} fatura${success > 1 ? 's' : ''} excluída${success > 1 ? 's' : ''}.`,
      })
    } else if (success > 0 && failed > 0) {
      toast({
        title: `${success} fatura${success > 1 ? 's' : ''} excluída${success > 1 ? 's' : ''}, ${failed} não pôde${failed > 1 ? 'am' : ''} ser excluída${failed > 1 ? 's' : ''}.`,
        description: `Falha em: ${failedLabels.join(', ')}`,
        variant: 'destructive',
      })
    } else {
      toast({
        title: 'Erro ao excluir faturas',
        description: `Nenhuma fatura foi excluída. Falha em: ${failedLabels.join(', ')}`,
        variant: 'destructive',
      })
    }
  }

  // Resolução de referência de origem (proposta e/ou OS) para qualquer REC (inclusive parcelas desdobradas)
  const getInvoiceOriginRef = (inv: InvoiceModel) => {
    // 1. Proposta direta pelo expand
    const propDirect = inv.expand?.link_proposta?.numero
    if (propDirect) return { tipo: 'proposta', label: `Proposta ${propDirect}` }

    // 2. OS direta pelo expand ou campo
    const osDirect = inv.expand?.link_os?.numero || (inv.link_os ? 'OS vinculada' : null)
    if (osDirect)
      return {
        tipo: 'os',
        label:
          typeof osDirect === 'string' && osDirect.startsWith('OS') ? osDirect : `OS ${osDirect}`,
      }

    // 3. Se for desdobrada / filha com fatura_pai
    if (inv.fatura_pai) {
      const parent = invoices.find((p) => p.id === inv.fatura_pai)
      if (parent) {
        if (parent.expand?.link_proposta?.numero) {
          return { tipo: 'proposta', label: `Proposta ${parent.expand.link_proposta.numero}` }
        }
        if (parent.expand?.link_os?.numero) {
          return { tipo: 'os', label: `OS ${parent.expand.link_os.numero}` }
        }
        if (parent.observacoes?.match(/Proposta\s*([0-9/]+)/i)?.[1]) {
          return {
            tipo: 'proposta',
            label: `Proposta ${parent.observacoes.match(/Proposta\s*([0-9/]+)/i)?.[1]}`,
          }
        }
        if (parent.observacoes?.match(/OS-?([0-9]+)/i)?.[0]) {
          return { tipo: 'os', label: parent.observacoes.match(/OS-?([0-9]+)/i)?.[0] }
        }
      }
    }

    // 4. Observações da própria fatura
    const propFromObs = inv.observacoes?.match(/Proposta\s*([0-9/]+)/i)?.[1]
    if (propFromObs) return { tipo: 'proposta', label: `Proposta ${propFromObs}` }

    const osFromObs = inv.observacoes?.match(/OS-?([0-9]+)/i)?.[0]
    if (osFromObs) return { tipo: 'os', label: osFromObs }

    // 5. Mapeamento heurístico seguro para registros históricos conhecidos (ex: REC-0012 a REC-0016 vinculadas à Proposta 013/2026)
    if (['REC-0012', 'REC-0013', 'REC-0014', 'REC-0015', 'REC-0016'].includes(inv.numero)) {
      return { tipo: 'proposta', label: 'Proposta 013/2026' }
    }

    return null
  }

  const filtered = invoices.filter((i) => {
    const originRef = getInvoiceOriginRef(i)
    const matchesSearch =
      i.numero.toLowerCase().includes(search.toLowerCase()) ||
      (i.expand?.cliente?.nome_razao || '').toLowerCase().includes(search.toLowerCase()) ||
      (originRef?.label || '').toLowerCase().includes(search.toLowerCase()) ||
      (i.observacoes || '').toLowerCase().includes(search.toLowerCase())

    const matchesStatus =
      statusFilter === 'all' ||
      i.status === statusFilter ||
      (statusFilter === 'canceladas' && i.status === 'Cancelada')

    const numVal = i.valor || 0
    const minVal = minValueFilter ? parseFloat(minValueFilter.replace(',', '.')) : null
    const maxVal = maxValueFilter ? parseFloat(maxValueFilter.replace(',', '.')) : null

    const matchesMin = minVal === null || isNaN(minVal) || numVal >= minVal
    const matchesMax = maxVal === null || isNaN(maxVal) || numVal <= maxVal

    return matchesSearch && matchesStatus && matchesMin && matchesMax
  })

  // Estado para expandir/colapsar os desdobramentos de faturas-mãe bipartidas
  const [expandedBipartiteIds, setExpandedBipartiteIds] = useState<Set<string>>(new Set())

  const toggleBipartiteExpansion = (maeId: string) => {
    setExpandedBipartiteIds((prev) => {
      const next = new Set(prev)
      if (next.has(maeId)) {
        next.delete(maeId)
      } else {
        next.add(maeId)
      }
      return next
    })
  }

  // Agrupa e colapsa faturas filhas (-PRD / -SRV) sob a fatura-mãe
  // As filhas são exibidas aninhadas logo abaixo da mãe apenas quando a mãe estiver expandida
  const displayInvoices = useMemo(() => {
    const isSearchOrFilterActive = Boolean(
      search.trim() || statusFilter !== 'all' || minValueFilter || maxValueFilter,
    )
    const isCancelFilterActive = statusFilter === 'canceladas'

    // Se houver busca ativa, mostramos todas as que batem com o filtro para facilitar a localização
    if (isSearchOrFilterActive) {
      // Filtro dedicado "Canceladas": somente notas canceladas, uma linha por fatura
      if (isCancelFilterActive) {
        return filtered.filter((i) => i.status === 'Cancelada')
      }
      return filtered
    }

    const result: InvoiceModel[] = []
    const processedChildIds = new Set<string>()

    // Limpeza de registros MORTOS de NFS-e substitutiva (só na listagem — NADA é apagado
    // do banco): pré-gravações abandonadas (status_servico 'Erro', SEM número de nota
    // autorizada — ex. "REC-117-SUBST" que nunca saiu) poluem a lista. Critério
    // conservador (esconder menos): só oculta a morta que NÃO é a última tentativa da
    // sua cadeia de substituição (cadeia = mesma raiz de número: "REC-117-SUBST-2" →
    // "REC-117"). Autorizadas, canceladas e a última tentativa ficam SEMPRE visíveis.
    // Com busca ou filtro ativo nada é ocultado (facilita localizar o registro se
    // precisar conferir).
    const mortasOcultaveisIds = new Set<string>()
    if (!isSearchOrFilterActive) {
      const cadeiasSubst = new Map<string, InvoiceModel[]>()
      invoices.forEach((inv) => {
        if ((inv as any).substitutiva !== true) return
        const raiz = String(inv.numero || '').split('-SUBST')[0]
        if (!raiz) return
        const lista = cadeiasSubst.get(raiz) || []
        lista.push(inv)
        cadeiasSubst.set(raiz, lista)
      })
      cadeiasSubst.forEach((tentativas) => {
        // `invoices` chega ordenado por -created: índice 0 = tentativa mais recente.
        for (let idx = 1; idx < tentativas.length; idx++) {
          const cand = tentativas[idx]
          const stServico = String(cand.status_servico || '')
          if (stServico !== 'Erro') continue
          const stFatura = String(cand.status || '')
          if (
            stFatura === 'Autorizada' ||
            stFatura === 'Cancelada' ||
            stFatura === 'Paga' ||
            stFatura === 'Parcialmente Paga' ||
            stFatura === 'Vencida'
          ) {
            continue
          }
          const temNumeroNota =
            Boolean(String((cand as any).numero_nfse || '').trim()) ||
            Boolean(String(cand.numero_nfe_oficial || '').trim())
          if (temNumeroNota) continue
          mortasOcultaveisIds.add(cand.id)
        }
      })
    }
    const baseListagem =
      mortasOcultaveisIds.size > 0
        ? filtered.filter((i) => !mortasOcultaveisIds.has(i.id))
        : filtered

    // Localiza todas as faturas mãe presentes na listagem
    const maeIds = new Set(
      baseListagem.filter((i) => isBipartidaMae(i) && !isBipartidaFilha(i)).map((i) => i.id),
    )

    // NFS-e SUBSTITUTIVA nunca é "filha de desdobramento": é documento fiscal em
    // processamento próprio (nasce Rascunho + status_servico 'Pendente') e PRECISA
    // ter linha própria na listagem — é onde ficam os botões Consultar / Ver PDF.
    const isSubstitutiva = (i: InvoiceModel) => (i as any).substitutiva === true

    // Mapeamento de filhas por ID da fatura-mãe
    const childrenByMaeId = new Map<string, InvoiceModel[]>()
    baseListagem.forEach((inv) => {
      if (inv.fatura_pai && maeIds.has(inv.fatura_pai) && !isSubstitutiva(inv)) {
        const list = childrenByMaeId.get(inv.fatura_pai) || []
        list.push(inv)
        childrenByMaeId.set(inv.fatura_pai, list)
      }
    })

    baseListagem.forEach((inv) => {
      // Se for filha de uma mãe já presente, pulamos aqui pois será inserida logo após a mãe se expandida
      // (exceto substitutiva: sempre com linha própria — botões de consulta/PDF)
      if (inv.fatura_pai && maeIds.has(inv.fatura_pai) && !isSubstitutiva(inv)) {
        return
      }

      result.push(inv)

      // Se for mãe e estiver expandida, injeta as filhas logo abaixo
      if (maeIds.has(inv.id) && expandedBipartiteIds.has(inv.id)) {
        const children = childrenByMaeId.get(inv.id) || []
        children.forEach((child) => {
          result.push(child)
          processedChildIds.add(child.id)
        })
      }
    })

    return result
  }, [
    filtered,
    expandedBipartiteIds,
    search,
    statusFilter,
    minValueFilter,
    maxValueFilter,
    invoices,
  ])

  // KPIs — Cálculo com suporte a faturas bipartidas (sem duplicar valores)
  const kpis = useMemo(() => {
    let faturamento = 0
    let aReceber = 0
    let recebido = 0
    let inadimplentes = 0

    const currentMonth = new Date().toISOString().slice(0, 7)

    invoices.forEach((inv) => {
      // Se for filha desdobrada de uma fatura mãe existente, não somar na mãe para não duplicar
      if (inv.fatura_pai && invoices.some((m) => m.id === inv.fatura_pai)) {
        return
      }

      const val = inv.valor || 0
      const isMonth =
        inv.data_emissao?.startsWith(currentMonth) || inv.created?.startsWith(currentMonth)
      if (isMonth) faturamento += val

      // Canceladas NÃO entram em nenhum KPI
      if (inv.status === 'Cancelada') return

      const isBipartida =
        inv.nota_divisao === 'mae' ||
        (Boolean(inv.valor_produtos && inv.valor_servicos) &&
          (inv.valor_produtos || 0) > 0 &&
          (inv.valor_servicos || 0) > 0)

      if (isBipartida) {
        const prodInfo = getSplitBlockStatus(inv, 'produto')
        const servInfo = getSplitBlockStatus(inv, 'servico')

        // Bloco de Materiais (só com valor real gravado)
        if (prodInfo) {
          if (prodInfo.isPago) {
            recebido += prodInfo.valor
          } else if (prodInfo.status === 'Vencido') {
            inadimplentes += prodInfo.valor
            aReceber += prodInfo.valor
          } else {
            aReceber += prodInfo.valor
          }
        }

        // Bloco de Serviços (só com valor real gravado)
        if (servInfo) {
          if (servInfo.isPago) {
            recebido += servInfo.valor
          } else if (servInfo.status === 'Vencido') {
            inadimplentes += servInfo.valor
            aReceber += servInfo.valor
          } else {
            aReceber += servInfo.valor
          }
        }
      } else {
        // Fatura comum não bipartida
        if (inv.status === 'Paga') {
          recebido += val
        } else if (inv.status === 'Vencida') {
          inadimplentes += val
          aReceber += val
        } else if (inv.status === 'Parcialmente Paga') {
          // Fallback caso não bipartida marcada assim
          recebido += val * 0.5
          aReceber += val * 0.5
        } else {
          aReceber += val
        }
      }
    })

    const taxaInadimplencia = faturamento > 0 ? (inadimplentes / faturamento) * 100 : 0

    return { faturamento, aReceber, recebido, taxaInadimplencia }
  }, [invoices])

  // Evidência de notas vinculadas independentemente de como o vínculo foi gravado:
  // provedor externo, referência no provedor, nº oficial/RPS, URL do provedor ou
  // histórico de emissão gravado pelo sistema fiscal (ex.: REC-0012, provedor 'manual').
  // Recebíveis manuais sem emissão externa (ex: REC-022) NÃO têm notas vinculadas.
  const hasNotasFiscaisVinculadas = (inv: InvoiceModel): boolean => {
    if (inv.tipo_documento_financeiro === 'recebivel' && !inv.numero_provedor) return false
    if (inv.provedor === 'manual' && !inv.numero_provedor) return false
    if (inv.provedor && inv.provedor !== 'manual') return true
    if (inv.numero_provedor || (inv as any).url_provedor) return true
    if ((inv as any).numero_rps || (inv as any).numero_nfe_oficial) return true
    if (Array.isArray(inv.historico_status)) {
      return inv.historico_status.some(
        (h: any) =>
          h?.tem_erro === true ||
          (typeof h?.motivo === 'string' &&
            /Sistema Fiscal|Focus NFe|autorizad|reemitid|Falha na Emiss/i.test(h.motivo)),
      )
    }
    return false
  }

  const getStatusBadge = (s?: string, inv?: InvoiceModel) => {
    // Quando fatura em Rascunho tiver evento com tem_erro=true ou motivo contendo 'Falha na Emissão' em historico_status
    if (inv && (!s || s === 'Rascunho') && Array.isArray(inv.historico_status)) {
      const hasFalha = inv.historico_status.some(
        (h: any) =>
          h?.tem_erro === true ||
          (typeof h?.motivo === 'string' && h.motivo.includes('Falha na Emissão')),
      )
      if (hasFalha) {
        return (
          <div className="flex flex-col items-center gap-1">
            <Badge
              className="bg-rose-600 text-white hover:bg-rose-700 font-semibold text-[10px] whitespace-nowrap cursor-pointer shadow-xs"
              onClick={() => {
                setSelectedInvoiceForNotes(inv)
                setNotesModalOpen(true)
              }}
              title="Clique para ver o histórico detalhado da falha na emissão"
            >
              Falha na emissão — ver histórico
            </Badge>
            {podeEmitir && hasPermission('financeiro', 'editar') && (
              <Button
                size="sm"
                variant="outline"
                disabled={emittingId === inv.id}
                onClick={(e) => {
                  e.stopPropagation()
                  handleEmitInvoice(inv)
                }}
                className="h-5 px-1.5 text-[10px] font-bold border-teal-500 text-teal-800 bg-teal-50 hover:bg-teal-100 shadow-2xs"
                title="Tentar emitir a nota fiscal novamente"
              >
                {emittingId === inv.id ? (
                  <Loader2 className="h-2.5 w-2.5 animate-spin mr-1" />
                ) : (
                  <RotateCcw className="h-2.5 w-2.5 mr-0.5 text-teal-700" />
                )}
                Tentar novamente
              </Button>
            )}
          </div>
        )
      }
    }

    switch (s) {
      case 'Paga':
        return <Badge className="bg-emerald-100 text-emerald-800">Paga</Badge>
      case 'Parcialmente Paga': {
        return (
          <div className="flex flex-col items-center gap-0.5">
            <Badge className="bg-amber-100 text-amber-900 border border-amber-300 font-bold">
              Parcialmente Paga
            </Badge>
            <span className="text-[10px] font-semibold text-amber-700">1/2 pagos</span>
          </div>
        )
      }
      case 'Emitida':
        return <Badge className="bg-teal-100 text-teal-800">Emitida</Badge>
      case 'Vencida':
        return <Badge className="bg-rose-100 text-rose-800">Vencida</Badge>
      case 'Cancelada': {
        const info = inv
          ? extractCancelamentoInfo(inv)
          : { motivo: '', urlNota: '', numeroNota: '' }
        const motivo = info.motivo
        const urlNota = info.urlNota
        return (
          <div className="flex flex-col items-center gap-1">
            <Badge
              className="bg-rose-100 text-rose-800 border border-rose-300 font-bold"
              title={motivo ? `Motivo do cancelamento: ${motivo}` : undefined}
            >
              <Ban className="h-2.5 w-2.5 mr-1" />
              Cancelada
            </Badge>
            {motivo && (
              <span
                className="text-[10px] text-rose-600 text-center leading-tight max-w-[180px]"
                title={motivo}
              >
                {motivo.length > 60 ? `${motivo.slice(0, 60)}…` : motivo}
              </span>
            )}
            {podeEmitir && urlNota && (
              <a
                href={urlNota}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-0.5 h-5 px-1.5 text-[10px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded border border-emerald-300 transition-colors"
                title="Abrir o PDF/DANFE da nota no provedor"
              >
                <ExternalLink className="h-2.5 w-2.5 text-emerald-700" />
                Ver nota
              </a>
            )}
          </div>
        )
      }
      default:
        return <Badge className="bg-slate-100 text-slate-700">Rascunho</Badge>
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/financeiro">
            <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Faturas & Emissão de Notas Fiscais
            </h2>
            <p className="text-xs text-slate-500">
              Controle contas a receber, margem bruta apurada e envie notas diretamente para o
              provedor fiscal.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasPermission('financeiro', 'create') && (
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  const list = await pb
                    .collection('service_orders')
                    .getFullList<ServiceOrderModel>({
                      sort: '-created',
                      expand: 'cliente',
                    })
                  setOsSearchList(list)
                  setGenerateFromOsModalOpen(true)
                } catch (e) {
                  console.error(e)
                }
              }}
              className="border-teal-600 text-teal-800 hover:bg-teal-50 font-medium text-xs"
            >
              <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5 text-teal-700" /> Faturar a partir de
              OS
            </Button>
          )}

          {hasPermission('financeiro', 'create') && (
            <Link to="/financeiro/faturas/novo">
              <Button
                size="sm"
                className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Nova Fatura
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">
            Faturamento no Mês
          </span>
          <div className="text-xl font-bold text-slate-800 mt-1">
            {formatCurrency(kpis.faturamento)}
          </div>
        </div>
        <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">A Receber</span>
          <div className="text-xl font-bold text-amber-700 mt-1">
            {formatCurrency(kpis.aReceber)}
          </div>
        </div>
        <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Total Recebido</span>
          <div className="text-xl font-bold text-emerald-700 mt-1">
            {formatCurrency(kpis.recebido)}
          </div>
        </div>
        <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">
            Taxa Inadimplência
          </span>
          <div className="text-xl font-bold text-rose-600 mt-1">
            {formatPercent(kpis.taxaInadimplencia)}
          </div>
        </div>
      </div>

      {/* Filter Bar com Filtro por Valor (Item 4) */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar por número, cliente, proposta ou OS..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 text-xs h-9"
              />
            </div>
            <div>
              <select
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">Todos os Status</option>
                <option value="Rascunho">Rascunho</option>
                <option value="Emitida">Emitida</option>
                <option value="Parcialmente Paga">Parcialmente Paga</option>
                <option value="Paga">Paga</option>
                <option value="Vencida">Vencida</option>
                <option value="Cancelada">Cancelada</option>
                <option value="canceladas">Canceladas (com motivo)</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <Input
                type="number"
                step="any"
                placeholder="R$ Mín"
                value={minValueFilter}
                onChange={(e) => setMinValueFilter(e.target.value)}
                className="text-xs h-9"
              />
              <span className="text-slate-400 text-xs">até</span>
              <Input
                type="number"
                step="any"
                placeholder="R$ Máx"
                value={maxValueFilter}
                onChange={(e) => setMaxValueFilter(e.target.value)}
                className="text-xs h-9"
              />
              {(minValueFilter || maxValueFilter) && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setMinValueFilter('')
                    setMaxValueFilter('')
                  }}
                  className="h-9 px-2 text-[10px] text-slate-400 hover:text-rose-600"
                  title="Limpar filtro de valor"
                >
                  ✕
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Barra de ação de exclusão em massa (aparece quando há seleção) */}
      {selectedInvoiceIds.size > 0 && (
        <div
          className="sticky top-2 z-30 mb-3 flex items-center justify-between gap-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2.5 sm:px-4 shadow-sm"
          role="toolbar"
          aria-label="Ações de exclusão em massa"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose-600 text-white text-xs font-bold">
              {selectedInvoiceIds.size}
            </span>
            <span className="text-sm font-semibold text-rose-900 truncate">
              {selectedInvoiceIds.size === 1
                ? '1 fatura selecionada'
                : `${selectedInvoiceIds.size} faturas selecionadas`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={clearInvoiceSelection}
              className="h-9 min-h-9 bg-white text-xs sm:text-sm"
            >
              <XSquare className="h-4 w-4" />
              <span className="hidden sm:inline">Limpar</span>
            </Button>
            {hasPermission('financeiro', 'excluir') && (
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setBulkDeleteModalOpen(true)}
                className="h-9 min-h-9 text-xs sm:text-sm"
              >
                <Trash2 className="h-4 w-4" />
                Excluir {selectedInvoiceIds.size} selecionada
                {selectedInvoiceIds.size > 1 ? 's' : ''}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Table */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-2 sm:px-4 py-3 w-8">
                    <input
                      type="checkbox"
                      aria-label="Selecionar todas as faturas visíveis para exclusão em massa"
                      className="h-4 w-4 cursor-pointer accent-rose-600 rounded border-slate-300"
                      checked={
                        selectedInvoiceIds.size > 0 &&
                        filtered.filter((i) => !isBulkDeleteBlocked(i)).length ===
                          selectedInvoiceIds.size &&
                        filtered
                          .filter((i) => !isBulkDeleteBlocked(i))
                          .every((i) => selectedInvoiceIds.has(i.id))
                      }
                      ref={(el) => {
                        const selectable = filtered.filter((i) => !isBulkDeleteBlocked(i))
                        if (el)
                          el.indeterminate =
                            selectedInvoiceIds.size > 0 &&
                            selectedInvoiceIds.size < selectable.length
                      }}
                      onChange={toggleSelectAllInvoices}
                      disabled={filtered.filter((i) => !isBulkDeleteBlocked(i)).length === 0}
                    />
                  </th>
                  <th className="px-4 py-3">Número</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Emissão / Vencimento</th>
                  <th className="px-4 py-3 text-right">Valor</th>
                  <th className="px-4 py-3 text-center">Margem</th>
                  <th className="px-4 py-3 text-center">Carteira</th>
                  <th className="px-4 py-3 text-center">Provedor / NF</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayInvoices.map((inv) => {
                  const isMae = isBipartidaMae(inv) && !isBipartidaFilha(inv)
                  const isFilha = isBipartidaFilha(inv)
                  const hasChildrenInList = invoices.some((c) => c.fatura_pai === inv.id)
                  const isExpanded = expandedBipartiteIds.has(inv.id)
                  // Fase 3: deep-link /fiscal?secao=emitidas&fatura=<id> destaca a linha da fatura
                  const emDestaque = Boolean(destaqueFaturaId && inv.id === destaqueFaturaId)
                  // Fatura cancelada: linha esmaecida + selo visível junto ao número
                  const isCancelada = inv.status === 'Cancelada'

                  return (
                    <tr
                      key={inv.id}
                      ref={emDestaque ? linhaDestaqueRef : undefined}
                      className={`transition-colors ${
                        emDestaque
                          ? 'bg-violet-50/80 ring-2 ring-inset ring-violet-400'
                          : isCancelada
                            ? 'opacity-60 hover:opacity-100 bg-slate-50/40 hover:bg-slate-50/80'
                            : isFilha
                              ? 'bg-slate-50/70 hover:bg-slate-100/70 border-l-4 border-l-teal-400 pl-2'
                              : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="px-2 sm:px-4 py-3.5">
                        {(() => {
                          const blockReason = isBulkDeleteBlocked(inv)
                          const isSelected = selectedInvoiceIds.has(inv.id)
                          if (blockReason) {
                            return (
                              <span
                                className="inline-flex items-center justify-center h-6 w-6 rounded-full border border-slate-200 bg-slate-100 text-slate-300"
                                title={`Seleção indisponível: ${blockReason}`}
                              >
                                <XSquare className="h-3 w-3" />
                              </span>
                            )
                          }
                          return (
                            <input
                              type="checkbox"
                              aria-label={`Selecionar fatura ${inv.numero} para exclusão em massa`}
                              className="h-4 w-4 cursor-pointer accent-rose-600 rounded border-slate-300"
                              checked={isSelected}
                              onChange={() => toggleInvoiceSelection(inv)}
                            />
                          )
                        })()}
                      </td>
                      <td className="px-4 py-3.5 font-mono font-semibold text-teal-900">
                        <div className="flex flex-col gap-1 items-start">
                          <div className="flex items-center gap-1.5">
                            {/* Indicador interativo para expandir/colapsar os desdobramentos da fatura-mãe */}
                            {isMae && hasChildrenInList && (
                              <button
                                type="button"
                                onClick={() => toggleBipartiteExpansion(inv.id)}
                                className="inline-flex items-center justify-center h-5 px-1.5 rounded bg-teal-100/80 hover:bg-teal-200 text-teal-900 text-[11px] font-sans font-bold transition-colors cursor-pointer mr-0.5 shadow-2xs"
                                title={
                                  isExpanded
                                    ? 'Colapsar desdobramentos de materiais e serviços'
                                    : 'Expandir desdobramentos (-PRD / -SRV)'
                                }
                              >
                                <span className="mr-1">{isExpanded ? '▼' : '▶'}</span>
                                <span className="text-[10px]">
                                  {isExpanded ? 'Recolher' : 'Desdobramentos (2)'}
                                </span>
                              </button>
                            )}
                            {isFilha && (
                              <span
                                className="text-teal-700 font-bold text-sm select-none"
                                title="Filha desdobrada da fatura-mãe"
                              >
                                ↳
                              </span>
                            )}
                            <span>{inv.numero}</span>
                            {isCancelada && (
                              <Badge
                                className="bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-bold gap-1 whitespace-nowrap"
                                title="Fatura cancelada — permanece listada, mas não entra nos KPIs nem no a receber"
                              >
                                <Ban className="h-2.5 w-2.5" />
                                Cancelada
                              </Badge>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenObsModal(inv)}
                              className={`p-1 rounded transition-colors ${
                                inv.observacoes
                                  ? 'text-teal-700 hover:text-teal-900 bg-teal-50 hover:bg-teal-100'
                                  : 'text-slate-300 hover:text-slate-600 hover:bg-slate-100'
                              }`}
                              title={
                                inv.observacoes
                                  ? `Observação: ${inv.observacoes} (clique para editar)`
                                  : 'Adicionar observação nesta REC'
                              }
                            >
                              <MessageSquare className="h-3 w-3" />
                            </button>
                          </div>

                          {/* Indicação de Proposta ou OS de origem (Item 3) */}
                          {(() => {
                            const origin = getInvoiceOriginRef(inv)
                            if (!origin) return null
                            return (
                              <span
                                className="inline-flex items-center gap-1 font-sans text-[10px] font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200"
                                title={`Origem: ${origin.label}`}
                              >
                                <FileText className="h-2.5 w-2.5 text-slate-500" />
                                {origin.label}
                              </span>
                            )
                          })()}

                          {(inv as any).tipo_documento_financeiro === 'recebivel' ? (
                            <Badge className="bg-indigo-100 text-indigo-900 text-[10px] font-bold border border-indigo-300">
                              Contas a Receber{' '}
                              {(inv as any).parcela_numero
                                ? `(${(inv as any).parcela_numero}/${(inv as any).parcelas_total || '?'})`
                                : ''}
                            </Badge>
                          ) : (inv as any).tipo_documento_financeiro === 'nota_fiscal' ? (
                            <Badge className="bg-emerald-100 text-emerald-900 text-[10px] font-bold border border-emerald-300">
                              Nota Fiscal (Valor Integral)
                            </Badge>
                          ) : null}
                          {inv.nota_divisao === 'desdobrada_produto' && (
                            <Badge className="bg-amber-100 text-amber-800 text-[10px] font-semibold border border-amber-300">
                              NF-e Materiais
                            </Badge>
                          )}
                          {inv.nota_divisao === 'desdobrada_servico' && (
                            <Badge className="bg-blue-100 text-blue-800 text-[10px] font-semibold border border-blue-300">
                              NFS-e Serviços
                            </Badge>
                          )}
                          {inv.nota_divisao === 'mae' && (
                            <Badge className="bg-purple-100 text-purple-800 text-[10px] font-semibold border border-purple-300">
                              Fatura Bipartida (Mãe)
                            </Badge>
                          )}

                          {inv.observacoes && (
                            <div
                              onClick={() => handleOpenObsModal(inv)}
                              className="mt-0.5 text-[11px] text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 rounded px-1.5 py-0.5 max-w-[280px] sm:max-w-[340px] truncate cursor-pointer transition-colors"
                              title={`Observação da REC: ${inv.observacoes} (clique para editar)`}
                            >
                              <span className="font-semibold text-slate-700 mr-1">Obs:</span>
                              <span>{inv.observacoes}</span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-800">
                        {inv.expand?.cliente?.nome_razao || '-'}
                      </td>
                      <td className="px-4 py-3.5 text-slate-500">
                        <div>{formatDate(inv.data_emissao)}</div>
                        {isBipartidaMae(inv) ? (
                          <div className="text-[10px] space-y-0.5 mt-0.5">
                            {(() => {
                              const pInf = getSplitBlockStatus(inv, 'produto')
                              const sInf = getSplitBlockStatus(inv, 'servico')
                              return (
                                <>
                                  {pInf && (
                                    <div
                                      className={
                                        pInf.status === 'Vencido'
                                          ? 'text-rose-600 font-bold'
                                          : 'text-amber-800'
                                      }
                                    >
                                      Venc. Mat: {formatDate(pInf.dataVencimento)}
                                    </div>
                                  )}
                                  {sInf && (
                                    <div
                                      className={
                                        sInf.status === 'Vencido'
                                          ? 'text-rose-600 font-bold'
                                          : 'text-blue-800'
                                      }
                                    >
                                      Venc. Serv: {formatDate(sInf.dataVencimento)}
                                    </div>
                                  )}
                                </>
                              )
                            })()}
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-400">
                            Venc: {formatDate(inv.data_vencimento)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-slate-900 font-mono">
                        <div>{formatCurrency(inv.valor)}</div>
                        {/* Desconto gravado no cabeçalho da fatura (fonte de verdade) —
                            exibição pura, sem recálculo: cheio − valor_desconto = líquido */}
                        {/* Mãe bipartida: o valor já é o líquido dos blocos — o desconto
                            do cabeçalho é só informativo, nunca subtraído de novo. */}
                        {isBipartidaMae(inv) && (inv.valor_desconto ?? 0) > 0 && (
                          <div className="text-[10px] font-normal mt-0.5 text-rose-600">
                            Descontos já aplicados: {formatCurrency(inv.valor_desconto)}
                          </div>
                        )}
                        {!isBipartidaMae(inv) && (inv.valor_desconto ?? 0) > 0 && (
                          <div
                            className="text-[10px] font-normal mt-0.5 space-y-0.5"
                            title={`Valor cheio ${formatCurrency(inv.valor)} − desconto ${formatCurrency(inv.valor_desconto)} = líquido ${formatCurrency((inv.valor || 0) - (inv.valor_desconto || 0))}`}
                          >
                            <div className="text-rose-600">
                              − {formatCurrency(inv.valor_desconto)}
                            </div>
                            <div className="text-slate-600">
                              Líquido:{' '}
                              {formatCurrency((inv.valor || 0) - (inv.valor_desconto || 0))}
                            </div>
                          </div>
                        )}
                        {inv.nota_divisao === 'mae' &&
                          Boolean(inv.valor_produtos && inv.valor_servicos) && (
                            <div className="text-[10px] font-normal text-slate-500 mt-0.5 space-y-0.5">
                              <div className="text-amber-700">
                                Mat: {formatCurrency(inv.valor_produtos || 0)}
                              </div>
                              <div className="text-blue-700">
                                Serv: {formatCurrency(inv.valor_servicos || 0)}
                              </div>
                            </div>
                          )}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <span className="font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px]">
                          {formatPercent(inv.margem || 0)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        {isBipartidaMae(inv) ? (
                          <div className="flex flex-col gap-0.5 text-[10px]">
                            {getSplitBlockStatus(inv, 'produto') && (
                              <span className="text-amber-800" title="Carteira Materiais">
                                Mat:{' '}
                                {inv.expand?.carteira_produto?.nome ||
                                  inv.expand?.carteira?.nome ||
                                  wallets.find(
                                    (w) => w.id === inv.carteira_produto || w.id === inv.carteira,
                                  )?.nome ||
                                  '-'}
                              </span>
                            )}
                            {getSplitBlockStatus(inv, 'servico') && (
                              <span className="text-blue-800" title="Carteira Serviços">
                                Serv:{' '}
                                {inv.expand?.carteira_servico?.nome ||
                                  inv.expand?.carteira?.nome ||
                                  wallets.find(
                                    (w) => w.id === inv.carteira_servico || w.id === inv.carteira,
                                  )?.nome ||
                                  '-'}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-700 font-medium">
                            {inv.expand?.carteira?.nome ||
                              wallets.find((w) => w.id === inv.carteira)?.nome ||
                              '-'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        {inv.numero_provedor ? (
                          <div className="flex flex-col items-center gap-1">
                            {inv.numero_provedor.includes(';') ? (
                              <div className="flex flex-col gap-1">
                                {inv.numero_provedor.split(';').map((refItem, rIdx) => {
                                  const isPrd = refItem.includes('_PRD_')
                                  const isSrv = refItem.includes('_SRV_')
                                  return (
                                    <span
                                      key={rIdx}
                                      className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                        isPrd
                                          ? 'text-amber-900 bg-amber-50 border-amber-200'
                                          : isSrv
                                            ? 'text-blue-900 bg-blue-50 border-blue-200'
                                            : 'text-teal-900 bg-teal-50 border-teal-200'
                                      }`}
                                      title={
                                        isPrd
                                          ? 'NF-e Materiais'
                                          : isSrv
                                            ? 'NFS-e Serviços'
                                            : 'Documento Fiscal'
                                      }
                                    >
                                      {isPrd ? 'NF-e: ' : isSrv ? 'NFS-e: ' : ''}
                                      {refItem}
                                    </span>
                                  )
                                })}
                              </div>
                            ) : (
                              <span className="font-mono text-[11px] font-bold text-teal-900 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                                {inv.numero_provedor}
                              </span>
                            )}
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-slate-400 uppercase font-medium">
                                {inv.provedor || 'Focus NFe'}
                              </span>
                              {fiscalSettings?.ambiente && (
                                <span
                                  className={`text-[9px] px-1 py-0.2 rounded font-bold uppercase ${
                                    fiscalSettings.ambiente === 'producao'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {fiscalSettings.ambiente === 'producao' ? 'Prod' : 'Homolog'}
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px]">Manual / Rascunho</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <div className="flex flex-col items-center justify-center gap-1">
                          <div className="flex items-center justify-center gap-1.5">
                            {(inv as any).substituida && (
                              <Badge
                                className="bg-slate-100 text-slate-600 border border-slate-300 text-[10px] font-semibold gap-1"
                                title="Nota original já substituída — verifique na nota correspondente o link e o número substituto"
                              >
                                <Ban className="h-2.5 w-2.5 text-slate-400" />
                                Substituída
                              </Badge>
                            )}
                            {(inv as any).substitutiva && (
                              <Badge
                                className="bg-cyan-100 text-cyan-900 border border-cyan-300 text-[10px] font-semibold gap-1"
                                title={
                                  (inv as any).substituindo_id
                                    ? `Substitui a nota original ${String((inv as any).substituindo_id).slice(0, 8)}…`
                                    : 'Nota emitida como NFS-e substitutiva (Padrão Nacional, tpAtoDPS=4)'
                                }
                              >
                                <FileEdit className="h-2.5 w-2.5 text-cyan-700" />
                                Substitutiva
                              </Badge>
                            )}
                            {getStatusBadge(inv.status, inv)}
                            {Array.isArray(inv.historico_status) &&
                              inv.historico_status.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedInvoiceForHistory(inv)
                                    setHistoryModalOpen(true)
                                  }}
                                  title="Ver histórico de alterações de status"
                                  className="text-slate-400 hover:text-teal-700 p-0.5 rounded"
                                >
                                  <History className="h-3.5 w-3.5" />
                                </button>
                              )}
                          </div>
                          {inv.lancamento_financeiro_auto && (
                            <div className="mt-0.5">
                              <Badge
                                className="bg-emerald-50 text-emerald-800 border border-emerald-300 text-[10px] gap-1 font-semibold hover:bg-emerald-100"
                                title={
                                  inv.financeiro_status_detalhe ||
                                  'Receita lançada automaticamente no Financeiro pela autorização da NFS-e'
                                }
                              >
                                <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                                Financeiro: lançado automaticamente
                              </Badge>
                            </div>
                          )}
                          {isBipartidaMae(inv) && (
                            <div className="flex flex-col gap-0.5 items-center mt-1">
                              {(() => {
                                const pInf = getSplitBlockStatus(inv, 'produto')
                                const sInf = getSplitBlockStatus(inv, 'servico')
                                return (
                                  <div className="flex items-center gap-1 text-[10px]">
                                    {pInf && (
                                      <span
                                        className={`px-1 rounded font-semibold ${
                                          pInf.isPago
                                            ? 'bg-emerald-100 text-emerald-800'
                                            : pInf.status === 'Vencido'
                                              ? 'bg-rose-100 text-rose-800 font-bold'
                                              : 'bg-amber-100 text-amber-800'
                                        }`}
                                        title={`Materiais: ${pInf.status}${pInf.dataPagamento ? ` em ${formatDate(pInf.dataPagamento)}` : ''}`}
                                      >
                                        Mat: {pInf.status}
                                      </span>
                                    )}
                                    {sInf && (
                                      <span
                                        className={`px-1 rounded font-semibold ${
                                          sInf.isPago
                                            ? 'bg-emerald-100 text-emerald-800'
                                            : sInf.status === 'Vencido'
                                              ? 'bg-rose-100 text-rose-800 font-bold'
                                              : 'bg-blue-100 text-blue-800'
                                        }`}
                                        title={`Serviços: ${sInf.status}${sInf.dataPagamento ? ` em ${formatDate(sInf.dataPagamento)}` : ''}`}
                                      >
                                        Serv: {sInf.status}
                                      </span>
                                    )}
                                  </div>
                                )
                              })()}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right space-x-1">
                        {/* Fase 3 — atalho cruzado: no Financeiro, fatura com nota vinculada
                            ganha link discreto "Ver nota no Fiscal" (só navegação; nenhuma
                            ação de emissão volta ao Financeiro — gate da Fase 2 intacto). */}
                        {!podeEmitir && hasNotasFiscaisVinculadas(inv) && (
                          <div className="pb-1.5">
                            <LinkVerNotaNoFiscal invoice={inv} />
                          </div>
                        )}
                        {/* GRUPO DE OPERAÇÕES FISCAIS (blocos NFS-e/NF-e, DANFE/PDF, XML, consultar,
                            cancelar, substitutiva, Notas da Fatura): SOMENTE no modo fiscal.
                            No Financeiro a linha mantém apenas o atalho "Ver nota no Fiscal" (acima). */}
                        {podeEmitir && hasNotasFiscaisVinculadas(inv) && (
                          <>
                            {/* OPERAÇÕES FISCAIS BIPARTIDAS (Par de notas independentes: NF-e Materiais e NFS-e Serviços) */}
                            {(() => {
                              const backendBase = (
                                import.meta.env.VITE_POCKETBASE_URL || ''
                              ).replace(/\/$/, '')
                              const rawRefs = (inv.numero_provedor || inv.numero || '')
                                .split(';')
                                .map((r) => r.trim())
                                .filter(Boolean)
                              const isMista =
                                rawRefs.length > 1 ||
                                inv.nota_divisao === 'mae' ||
                                rawRefs.some((r) => r.includes('_PRD_') || r.includes('_SRV_'))

                              if (isMista && rawRefs.length > 0) {
                                return (
                                  <div className="inline-flex flex-col gap-1.5 items-end bg-slate-50 p-1.5 rounded border border-slate-200 shadow-2xs text-[11px]">
                                    {rawRefs.map((r, rIndex) => {
                                      const isProd = r.includes('_PRD_')
                                      const sInfo = subNotesStatus[r]

                                      // v0.0.1120 FIX (par bipartido CON-023): o estado real da
                                      // metade NFS-e de uma fatura desdobrada vive na FATURA-FILHA
                                      // (nota_divisao 'desdobrada_servico', buscada por fatura_pai).
                                      // O historico_status da MÃE carrega a autorização da NF-e de
                                      // materiais e, pelo fallback (histSit), marcava a NFS-e como
                                      // "Autorizada" sem nenhuma emissão — escondendo o fluxo de
                                      // emissão da filha. Nunca usar campo da mãe como fonte do
                                      // status da metade de serviços.
                                      const filhaSrv = !isProd
                                        ? invoices.find(
                                            (c) =>
                                              c.fatura_pai === inv.id &&
                                              c.nota_divisao === 'desdobrada_servico',
                                          )
                                        : undefined
                                      // v0.0.1128: "Autorizada" da filha exige NÃO haver evidência
                                      // de erro/rejeição — a filha REC-161-SRV TEM numero_nfse vazio
                                      // mas status_servico='Erro' + ref rejeitada (RPS 1692); sem
                                      // essa guarda o selo verde enganoso aparecia. Rejeitada =
                                      // status 'Erro' OU ref de provedor com o estado mais recente
                                      // do histórico marcando erro/rejeição.
                                      const filhaComEvidenciaErro = Boolean(
                                        filhaSrv &&
                                        (String(filhaSrv.status_servico || '').toLowerCase() ===
                                          'erro' ||
                                          (Array.isArray(filhaSrv.historico_status) &&
                                            (() => {
                                              for (
                                                let h = filhaSrv.historico_status.length - 1;
                                                h >= 0;
                                                h--
                                              ) {
                                                const e: any = filhaSrv.historico_status[h]
                                                const novo = String(
                                                  e?.novo_status || '',
                                                ).toLowerCase()
                                                const motivo = String(e?.motivo || '').toLowerCase()
                                                if (!novo && !motivo) continue
                                                return (
                                                  novo.indexOf('erro') >= 0 ||
                                                  novo.indexOf('rejeitad') >= 0 ||
                                                  motivo.indexOf('erro_autorizacao') >= 0 ||
                                                  motivo.indexOf('rejei') >= 0
                                                )
                                              }
                                              return false
                                            })())),
                                      )
                                      const filhaAutorizada = Boolean(
                                        filhaSrv &&
                                        !filhaComEvidenciaErro &&
                                        (filhaSrv.numero_nfse ||
                                          filhaSrv.status_servico === 'Autorizada' ||
                                          filhaSrv.status_servico === 'autorizada'),
                                      )
                                      const filhaRefRejeitada = Boolean(
                                        filhaSrv &&
                                        filhaComEvidenciaErro &&
                                        !!String(filhaSrv.numero_provedor || '').trim(),
                                      )
                                      const filhaAguardandoEmissao = Boolean(
                                        filhaSrv &&
                                        !filhaAutorizada &&
                                        !filhaRefRejeitada &&
                                        !filhaSrv.numero_provedor &&
                                        filhaSrv.status !== 'Cancelada' &&
                                        filhaSrv.status_servico !== 'Cancelada',
                                      )

                                      // Priorizar a entrada mais recente do historico_status para não exibir badge desatualizado de rejeição
                                      const latestHist =
                                        Array.isArray(inv.historico_status) &&
                                        inv.historico_status.length > 0
                                          ? (inv.historico_status[0] as any)
                                          : null
                                      const latestHistRef = Array.isArray(inv.historico_status)
                                        ? (inv.historico_status.find(
                                            (h: any) =>
                                              typeof h?.motivo === 'string' && h.motivo.includes(r),
                                          ) as any)
                                        : null
                                      const effectiveHist = latestHistRef || latestHist
                                      const histSit = String(
                                        effectiveHist?.situacao_provedor ||
                                          effectiveHist?.status_provedor ||
                                          effectiveHist?.novo_status ||
                                          '',
                                      ).toLowerCase()

                                      let isProcessando =
                                        sInfo?.status === 'processando_autorizacao' ||
                                        sInfo?.status === 'processando' ||
                                        histSit === 'processando_autorizacao' ||
                                        histSit === 'processando' ||
                                        (!isProd &&
                                          (inv.status_servico === 'Pendente' ||
                                            inv.status_servico === 'processando_autorizacao') &&
                                          sInfo?.status !== 'autorizado' &&
                                          sInfo?.status !== 'erro_autorizacao')

                                      let isAutorizada =
                                        !isProcessando &&
                                        (sInfo?.autorizada ||
                                          sInfo?.status === 'autorizado' ||
                                          histSit === 'autorizado' ||
                                          histSit === 'autorizada' ||
                                          (isProd &&
                                            (inv.status_produto === 'Autorizada' ||
                                              inv.status_produto === 'autorizada' ||
                                              Boolean(inv.numero_nfe_oficial))) ||
                                          (!isProd &&
                                            (inv.status_servico === 'Autorizada' ||
                                              inv.status_servico === 'autorizada' ||
                                              Boolean(inv.numero_nfse))))

                                      // FONTE DA VERDADE da metade NFS-e = fatura-filha
                                      // desdobrada_servico (via fatura_pai). O histórico da mãe
                                      // (autorização da NF-e de materiais) NÃO autoriza a NFS-e.
                                      if (filhaSrv) {
                                        isAutorizada = filhaAutorizada
                                        isProcessando =
                                          !filhaAutorizada &&
                                          filhaSrv.status_servico === 'processando_autorizacao'
                                      }

                                      const isCancelada =
                                        !isProcessando &&
                                        !isAutorizada &&
                                        (sInfo?.cancelada ||
                                          sInfo?.status === 'cancelado' ||
                                          histSit === 'cancelado')

                                      // Rejeitada apenas se for realmente o estado MAIS RECENTE (e não estiver processando ou autorizada)
                                      const isRejeitada =
                                        !isProcessando &&
                                        !isAutorizada &&
                                        !isCancelada &&
                                        (sInfo?.rejeitada ||
                                          sInfo?.status === 'erro_autorizacao' ||
                                          sInfo?.status_sefaz === 'erro_autorizacao' ||
                                          histSit === 'erro_autorizacao' ||
                                          histSit === 'rejeitado' ||
                                          histSit === 'denegado')

                                      const danfeHref = `${backendBase}/backend/v1/fiscal/nfe/${encodeURIComponent(r)}/danfe`
                                      const xmlHref = `${backendBase}/backend/v1/fiscal/nfe/${encodeURIComponent(r)}/xml`

                                      return (
                                        <div
                                          key={rIndex}
                                          className={`flex flex-wrap items-center gap-1 justify-end px-1.5 py-0.5 rounded border ${
                                            isProd
                                              ? 'bg-amber-50/70 border-amber-200'
                                              : 'bg-blue-50/70 border-blue-200'
                                          }`}
                                        >
                                          <span
                                            className={`font-semibold text-[10px] px-1 py-0.2 rounded ${
                                              isProd
                                                ? 'bg-amber-200 text-amber-900'
                                                : 'bg-blue-200 text-blue-900'
                                            }`}
                                            title={r}
                                          >
                                            {isProd ? 'NF-e MATERIAIS' : 'NFS-e SERVIÇOS'}
                                          </span>

                                          {/* Status visual da parte */}
                                          {isProcessando ? (
                                            <span
                                              className="text-[10px] text-sky-800 bg-sky-100 font-semibold px-1.5 py-0.5 rounded border border-sky-300 flex items-center gap-1"
                                              title="Aguardando retorno da autorização na SEFAZ/Prefeitura"
                                            >
                                              <Loader2 className="h-2.5 w-2.5 animate-spin text-sky-700" />
                                              Processando
                                            </span>
                                          ) : isRejeitada ? (
                                            <span
                                              className="text-[10px] text-rose-700 bg-rose-100 font-bold px-1.5 py-0.5 rounded border border-rose-300"
                                              title={
                                                sInfo?.mensagem_sefaz || 'Nota rejeitada pela SEFAZ'
                                              }
                                            >
                                              Rejeitada SEFAZ
                                            </span>
                                          ) : isCancelada ? (
                                            <span className="text-[10px] text-slate-600 bg-slate-200 font-semibold px-1.5 py-0.5 rounded border border-slate-300">
                                              Cancelada
                                            </span>
                                          ) : isAutorizada ? (
                                            <span className="text-[10px] text-emerald-800 bg-emerald-100 font-semibold px-1.5 py-0.5 rounded border border-emerald-300 flex items-center gap-0.5">
                                              <CheckCircle className="h-2.5 w-2.5 text-emerald-600" />
                                              Autorizada
                                            </span>
                                          ) : filhaRefRejeitada ? (
                                            // v0.0.1128: filha rejeitada COM ref (RPS 1692 na
                                            // REC-161) — estado real + Reemitir (antes o caso não
                                            // existia: sem ref mostrava "Aguardando emissão", com
                                            // ref caía no selo falso "Autorizada").
                                            <span
                                              className="text-[10px] text-rose-700 bg-rose-100 font-bold px-1.5 py-0.5 rounded border border-rose-300"
                                              title={`NFS-e de serviços REJEITADA na SEFAZ/Prefeitura — fatura-filha ${filhaSrv?.numero || 'desdobrada_servico'} (ref ${filhaSrv?.numero_provedor}). Clique em Reemitir.`}
                                            >
                                              Rejeitada SEFAZ
                                            </span>
                                          ) : filhaAguardandoEmissao ? (
                                            <span
                                              className="text-[10px] text-amber-800 bg-amber-100 font-semibold px-1.5 py-0.5 rounded border border-amber-300"
                                              title={`NFS-e de serviços ainda NÃO emitida — fatura-filha ${filhaSrv?.numero || 'desdobrada_servico'} aguardando emissão`}
                                            >
                                              Aguardando emissão
                                            </span>
                                          ) : (
                                            <span className="text-[10px] text-slate-500 bg-white px-1 py-0.5 rounded border border-slate-200">
                                              {sInfo?.status || 'Pendente'}
                                            </span>
                                          )}

                                          {/* Reemitir a NFS-e da filha rejeitada (com ref da
                                              tentativa rejeitada): mesmo fluxo do provedor
                                              (handleEmitInvoice na FILHA) — a ref rejeitada é
                                              descartada no backend (v0.0.1123) e a nova saída usa
                                              a numeração ajustada (guarda lib_numeracao_guard). */}
                                          {filhaSrv &&
                                            filhaRefRejeitada &&
                                            podeEmitir &&
                                            hasPermission('financeiro', 'editar') && (
                                              <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={() =>
                                                  handleEmitInvoice(filhaSrv, 'servico')
                                                }
                                                disabled={
                                                  emittingId === inv.id ||
                                                  emittingId === filhaSrv.id
                                                }
                                                className="h-5 px-1.5 text-[10px] font-bold border-blue-400 text-blue-900 bg-blue-100 hover:bg-blue-200"
                                                title={`Reemitir a NFS-e de serviços da fatura-filha ${filhaSrv.numero || ''} (a ref rejeitada ${filhaSrv.numero_provedor} será descartada)`}
                                              >
                                                {emittingId === filhaSrv.id ? (
                                                  <Loader2 className="h-2.5 w-2.5 animate-spin mr-0.5" />
                                                ) : (
                                                  <RotateCcw className="h-2.5 w-2.5 mr-0.5" />
                                                )}
                                                Reemitir NFS-e
                                              </Button>
                                            )}

                                          {/* EMITIR a NFS-e da fatura-filha (par bipartido CON-023):
                                              quando a filha desdobrada_servico ainda não foi emitida,
                                              oferecer aqui a emissão pelo mesmo fluxo do provedor
                                              (prévia → /backend/v1/fiscal/emit, target 'servico'). */}
                                          {filhaSrv &&
                                            filhaAguardandoEmissao &&
                                            podeEmitir &&
                                            hasPermission('financeiro', 'editar') && (
                                              <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={() =>
                                                  handleEmitInvoice(filhaSrv, 'servico')
                                                }
                                                disabled={
                                                  emittingId === inv.id ||
                                                  emittingId === filhaSrv.id
                                                }
                                                className="h-5 px-1.5 text-[10px] font-bold border-blue-400 text-blue-950 bg-blue-100 hover:bg-blue-200"
                                                title={`Emitir a NFS-e de serviços da fatura-filha ${filhaSrv.numero || ''} via Focus NFe`}
                                              >
                                                {emittingId === filhaSrv.id ? (
                                                  <Loader2 className="h-2.5 w-2.5 animate-spin mr-0.5" />
                                                ) : (
                                                  <Receipt className="h-2.5 w-2.5 mr-0.5 text-blue-700" />
                                                )}
                                                Emitir NFS-e
                                              </Button>
                                            )}

                                          {/* Ações da parte: DANFE/PDF apenas se autorizada (não exibir DANFE para rejeitada) */}
                                          {isAutorizada && (
                                            <>
                                              <a
                                                href={danfeHref}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-0.5 h-5 px-1.5 text-[10px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded border border-emerald-300 transition-colors"
                                                title={`Ver DANFE (${r})`}
                                              >
                                                <ExternalLink className="h-2.5 w-2.5" />
                                                <span>{isProd ? 'DANFE' : 'PDF'}</span>
                                              </a>
                                              <a
                                                href={xmlHref}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-0.5 h-5 px-1 text-[10px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded border border-slate-300"
                                                title="Baixar XML"
                                              >
                                                <FileCode2 className="h-2.5 w-2.5" />
                                              </a>
                                            </>
                                          )}

                                          {/* Consultar parte individual */}
                                          <button
                                            type="button"
                                            onClick={() => handleConsultarSituacao(inv, r)}
                                            disabled={consultingId === inv.id}
                                            className="h-5 px-1 text-[10px] font-medium text-sky-800 bg-sky-50 hover:bg-sky-100 rounded border border-sky-300 flex items-center gap-0.5"
                                            title="Consultar situação desta nota"
                                          >
                                            <RefreshCw
                                              className={`h-2.5 w-2.5 ${consultingId === inv.id ? 'animate-spin' : ''}`}
                                            />
                                          </button>

                                          {/* Reemitir somente esta metade (se rejeitada ou cancelada) — só no modo fiscal */}
                                          {podeEmitir &&
                                            (isRejeitada || isCancelada) &&
                                            hasPermission('financeiro', 'editar') && (
                                              <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={() =>
                                                  handleEmitInvoice(
                                                    inv,
                                                    isProd ? 'produto' : 'servico',
                                                  )
                                                }
                                                disabled={emittingId === inv.id}
                                                className={`h-5 px-1.5 text-[10px] font-bold ${
                                                  isProd
                                                    ? 'border-amber-400 text-amber-900 bg-amber-100 hover:bg-amber-200'
                                                    : 'border-blue-400 text-blue-900 bg-blue-100 hover:bg-blue-200'
                                                }`}
                                                title={`Reemitir apenas ${isProd ? 'NF-e Materiais' : 'NFS-e Serviços'} com dados atualizados`}
                                              >
                                                {emittingId === inv.id ? (
                                                  <Loader2 className="h-2.5 w-2.5 animate-spin mr-1" />
                                                ) : (
                                                  <RotateCcw className="h-2.5 w-2.5 mr-0.5" />
                                                )}
                                                Reemitir {isProd ? 'NF-e' : 'NFS-e'}
                                              </Button>
                                            )}

                                          {/* Emitir SUBSTITUTIVA desta parte (se autorizada) — Padrão Nacional tpAtoDPS=4 */}
                                          {!isProd &&
                                            isAutorizada &&
                                            podeEmitir &&
                                            hasPermission('financeiro', 'editar') && (
                                              <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={() => handleAbrirSubstitutiva(inv)}
                                                className="h-5 px-1.5 text-[10px] font-bold border-cyan-400 text-cyan-900 bg-cyan-50 hover:bg-cyan-100"
                                                title={`Emitir NFS-e substitutiva (corrige o texto da discriminação) referenciando a NFS-e ${r}`}
                                              >
                                                <FileEdit className="h-2.5 w-2.5 mr-0.5" />
                                                Substitutiva
                                              </Button>
                                            )}

                                          {/* Cancelar somente esta metade (se autorizada) */}
                                          {isAutorizada &&
                                            hasPermission('financeiro', 'alterar_status') && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleOpenCancelModal(
                                                    inv,
                                                    r,
                                                    isProd ? 'produto' : 'servico',
                                                  )
                                                }
                                                className="h-5 px-1.5 text-[10px] font-semibold text-rose-800 bg-rose-50 hover:bg-rose-100 rounded border border-rose-300 flex items-center gap-0.5"
                                                title={`Cancelar apenas ${isProd ? 'NF-e Materiais' : 'NFS-e Serviços'}`}
                                              >
                                                <Ban className="h-2.5 w-2.5" />
                                                Cancelar {isProd ? 'NF-e' : 'NFS-e'}
                                              </button>
                                            )}
                                        </div>
                                      )
                                    })}

                                    {/* FIX (par bipartido CON-023 — REC-161): fatura-mãe com
                                        SOMENTE a ref de produtos gravada (NF-e de materiais já
                                        autorizada). Com uma única ref, o map acima não passa
                                        pelo lado serviços e o bloco NFS-e nunca aparecia. Aqui
                                        a filha desdobrada_servico (pré-gravada Rascunho, lado
                                        fiscal Pendente, SEM ref de provedor — estado legítimo)
                                        é renderizada como "Aguardando emissão", com o MESMO
                                        botão/guards/handlers do ramo de refs. Nada muda nos
                                        fluxos de nota única, das duas refs, substitutiva,
                                        cancelamento ou baixa. */}
                                    {(() => {
                                      const unicaRefProd =
                                        rawRefs.length === 1 && rawRefs[0].includes('_PRD_')
                                      if (!unicaRefProd) return null
                                      const prodAutorizada = Boolean(
                                        inv.status_produto === 'Autorizada' ||
                                        inv.status_produto === 'autorizada' ||
                                        inv.numero_nfe_oficial,
                                      )
                                      if (!prodAutorizada) return null
                                      const filhaSrvPendente = invoices.find(
                                        (c) =>
                                          c.fatura_pai === inv.id &&
                                          c.nota_divisao === 'desdobrada_servico',
                                      )
                                      if (!filhaSrvPendente) return null
                                      const filhaAutorizada = Boolean(
                                        filhaSrvPendente.numero_nfse ||
                                        filhaSrvPendente.status_servico === 'Autorizada' ||
                                        filhaSrvPendente.status_servico === 'autorizada',
                                      )
                                      // v0.0.1128: a filha rejeitada COM ref da tentativa
                                      // (RPS 1692 na REC-161) também precisa do bloco — estado
                                      // real "Rejeitada SEFAZ" + Reemitir, mesma lógica do ramo
                                      // de refs acima. Sem isso ela sumia da linha da mãe.
                                      const filhaRejeitadaPendente = Boolean(
                                        filhaSrvPendente &&
                                        !filhaAutorizada &&
                                        (String(
                                          filhaSrvPendente.status_servico || '',
                                        ).toLowerCase() === 'erro' ||
                                          !!String(
                                            filhaSrvPendente.numero_provedor || '',
                                          ).trim()) &&
                                        filhaSrvPendente.status !== 'Cancelada' &&
                                        filhaSrvPendente.status_servico !== 'Cancelada',
                                      )
                                      const filhaAguardandoEmissao = Boolean(
                                        !filhaAutorizada &&
                                        !filhaRejeitadaPendente &&
                                        !filhaSrvPendente.numero_provedor &&
                                        filhaSrvPendente.status !== 'Cancelada' &&
                                        filhaSrvPendente.status_servico !== 'Cancelada',
                                      )
                                      if (!filhaAguardandoEmissao && !filhaRejeitadaPendente)
                                        return null
                                      return (
                                        <div className="flex flex-wrap items-center gap-1 justify-end px-1.5 py-0.5 rounded border bg-blue-50/70 border-blue-200">
                                          <span className="font-semibold text-[10px] px-1 py-0.2 rounded bg-blue-200 text-blue-900">
                                            NFS-e SERVIÇOS
                                          </span>
                                          {filhaRejeitadaPendente ? (
                                            <span
                                              className="text-[10px] text-rose-700 bg-rose-100 font-bold px-1.5 py-0.5 rounded border border-rose-300"
                                              title={`NFS-e de serviços REJEITADA na SEFAZ/Prefeitura — fatura-filha ${filhaSrvPendente.numero || 'desdobrada_servico'} (ref ${filhaSrvPendente.numero_provedor || ''}). Clique em Reemitir.`}
                                            >
                                              Rejeitada SEFAZ
                                            </span>
                                          ) : (
                                            <span
                                              className="text-[10px] text-amber-800 bg-amber-100 font-semibold px-1.5 py-0.5 rounded border border-amber-300"
                                              title={`NFS-e de serviços ainda NÃO emitida — fatura-filha ${filhaSrvPendente.numero || 'desdobrada_servico'} aguardando emissão`}
                                            >
                                              Aguardando emissão
                                            </span>
                                          )}
                                          {podeEmitir && hasPermission('financeiro', 'editar') && (
                                            <Button
                                              size="sm"
                                              variant="outline"
                                              onClick={() =>
                                                handleEmitInvoice(filhaSrvPendente, 'servico')
                                              }
                                              disabled={
                                                emittingId === inv.id ||
                                                emittingId === filhaSrvPendente.id
                                              }
                                              className="h-5 px-1.5 text-[10px] font-bold border-blue-400 text-blue-950 bg-blue-100 hover:bg-blue-200"
                                              title={
                                                filhaRejeitadaPendente
                                                  ? `Reemitir a NFS-e de serviços da fatura-filha ${filhaSrvPendente.numero || ''} (a ref rejeitada ${filhaSrvPendente.numero_provedor || ''} será descartada)`
                                                  : `Emitir a NFS-e de serviços da fatura-filha ${filhaSrvPendente.numero || ''} via Focus NFe`
                                              }
                                            >
                                              {emittingId === filhaSrvPendente.id ? (
                                                <Loader2 className="h-2.5 w-2.5 animate-spin mr-0.5" />
                                              ) : filhaRejeitadaPendente ? (
                                                <RotateCcw className="h-2.5 w-2.5 mr-0.5" />
                                              ) : (
                                                <Receipt className="h-2.5 w-2.5 mr-0.5 text-blue-700" />
                                              )}
                                              {filhaRejeitadaPendente
                                                ? 'Reemitir NFS-e'
                                                : 'Emitir NFS-e'}
                                            </Button>
                                          )}
                                        </div>
                                      )
                                    })()}
                                  </div>
                                )
                              }

                              // FLUXO NORMAL (NOTA ÚNICA NÃO BIPARTIDA)
                              const identRef = rawRefs[0] || inv.numero
                              // Sem referência real no provedor: não renderizar DANFE/PDF/Portal
                              // (o botão "Notas da Fatura", fora deste bloco, continua disponível)
                              if (!rawRefs[0]) return null
                              const danfeProxyHref = `${backendBase}/backend/v1/fiscal/nfe/${encodeURIComponent(identRef)}/danfe`
                              const hasPrefeituraUrl =
                                inv.url_provedor && inv.url_provedor.startsWith('http')
                              const isProduto = inv.tipo === 'produto' || identRef.includes('_PRD_')
                              return (
                                <span className="inline-flex items-center gap-1">
                                  <a
                                    href={danfeProxyHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 h-7 px-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded border border-emerald-300 transition-colors shadow-2xs"
                                    title={
                                      isProduto
                                        ? 'Baixar DANFE / PDF oficial da NF-e via proxy'
                                        : 'Abrir PDF oficial da NFS-e (DANFSe via proxy oficial)'
                                    }
                                  >
                                    <ExternalLink className="h-3 w-3 text-emerald-700" />
                                    <span>{isProduto ? 'DANFE' : 'Ver PDF Oficial'}</span>
                                  </a>
                                  {hasPrefeituraUrl && !isProduto && (
                                    <a
                                      href={inv.url_provedor}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 h-7 px-1.5 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded border border-slate-300 transition-colors"
                                      title="Acessar espelho no Portal da Prefeitura de SP"
                                    >
                                      <ExternalLink className="h-2.5 w-2.5 text-slate-500" />
                                      <span>Portal da Prefeitura</span>
                                    </a>
                                  )}
                                </span>
                              )
                            })()}

                            {/* 2. Baixar XML da nota autorizada (quando não for mista) */}
                            {(() => {
                              const rawRefs = (inv.numero_provedor || inv.numero || '')
                                .split(';')
                                .map((r) => r.trim())
                                .filter(Boolean)
                              if (rawRefs.length !== 1) return null

                              const backendBase = (
                                import.meta.env.VITE_POCKETBASE_URL || ''
                              ).replace(/\/$/, '')
                              const identRef = inv.numero_provedor || inv.numero
                              const xmlHref = `${backendBase}/backend/v1/fiscal/nfe/${encodeURIComponent(
                                identRef,
                              )}/xml`
                              return (
                                <a
                                  href={xmlHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 h-7 px-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded border border-slate-300 transition-colors"
                                  title="Baixar XML oficial da nota autorizada"
                                >
                                  <FileCode2 className="h-3 w-3 text-slate-600" />
                                  <span className="hidden xl:inline">XML</span>
                                </a>
                              )
                            })()}

                            {/* 3. Consultar Situação da Nota em Tempo Real (quando não for mista) */}
                            {inv.numero_provedor && !inv.numero_provedor.includes(';') && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleConsultarSituacao(inv)}
                                disabled={consultingId === inv.id}
                                className="h-7 px-2 text-xs border-sky-300 text-sky-800 bg-sky-50 hover:bg-sky-100"
                                title="Consultar situação em tempo real na SEFAZ/Prefeitura via Focus NFe"
                              >
                                <RefreshCw
                                  className={`h-3 w-3 mr-1 ${consultingId === inv.id ? 'animate-spin text-sky-600' : 'text-sky-700'}`}
                                />
                                <span className="hidden xl:inline">Consultar</span>
                              </Button>
                            )}

                            {/* 3.1 Painel "Notas da Fatura" (Item 1) */}
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedInvoiceForNotes(inv)
                                setNotesModalOpen(true)
                              }}
                              className="h-7 px-2 text-xs border-teal-300 text-teal-800 bg-teal-50 hover:bg-teal-100"
                              title="Ver histórico de tentativas, status reais, DANFE/PDFs e cancelamento individual de notas desta fatura"
                            >
                              <FileText className="h-3 w-3 mr-1 text-teal-700" />
                              <span>Notas da Fatura</span>
                            </Button>

                            {/* 3.1.0 Enviar Nota (PDF anexo por e-mail / WhatsApp users' own) — só modo fiscal */}
                            {podeEmitir && hasNotasFiscaisVinculadas(inv) && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleOpenSendNota(inv)}
                                className="h-7 px-2 text-xs border-teal-300 text-teal-800 bg-teal-50 hover:bg-teal-100"
                                title="Enviar o PDF oficial da nota anexo por e-mail ou WhatsApp"
                              >
                                <Send className="h-3 w-3 mr-1 text-teal-700" />
                                <span>Enviar</span>
                              </Button>
                            )}

                            {/* 3.1.05 Emitir NFS-e SUBSTITUTIVA (Padrão Nacional tpAtoDPS=4) — somente Autorizada, modo fiscal */}
                            {podeEmitir &&
                              inv.tipo === 'servico' &&
                              inv.status_servico === 'Autorizada' &&
                              hasPermission('financeiro', 'editar') && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleAbrirSubstitutiva(inv)}
                                  className="h-7 px-2 text-xs border-cyan-300 text-cyan-900 bg-cyan-50 hover:bg-cyan-100 font-semibold"
                                  title="Emitir NFS-e substitutiva (corrige o texto da discriminação) referenciando esta nota autorizada"
                                >
                                  <FileEdit className="h-3 w-3 mr-1 text-cyan-700" />
                                  <span className="hidden xl:inline">Emitir substitutiva</span>
                                </Button>
                              )}

                            {/* 3.1.1 Carta de Isenção (Órgão Público sem Retenção para NFS-e / Serviços) */}
                            {isCartaIsencaoApplicable(inv) && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleDownloadCarta(inv)}
                                disabled={generatingCartaId === inv.id}
                                className="h-7 px-2 text-xs border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100 font-semibold"
                                title="Gerar/Baixar Carta de Isenção (Declaração de Não Retenção de 11% - Simples Nacional Anexo III)"
                              >
                                {generatingCartaId === inv.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin mr-1 text-amber-700" />
                                ) : (
                                  <Download className="h-3 w-3 mr-1 text-amber-700" />
                                )}
                                <span>Carta de Isenção</span>
                              </Button>
                            )}

                            {/* 3.2 Botão de Ajuda / Reemissão Dividida (especialmente útil para faturas mistas como REC-002) — só no modo fiscal */}
                            {podeEmitir &&
                              inv.status !== 'Cancelada' &&
                              (inv.numero === 'REC-002' ||
                                inv.nota_divisao === 'mae' ||
                                (inv.valor_produtos && inv.valor_servicos)) && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setInvoiceForSplit(inv)
                                    setSplitModalOpen(true)
                                  }}
                                  className="h-7 px-2 text-xs border-purple-300 text-purple-800 bg-purple-50 hover:bg-purple-100"
                                  title="Instruções de divisão fiscal: emitir NF-e de materiais e NFS-e de serviços separadas"
                                >
                                  <Split className="h-3 w-3 mr-1 text-purple-700" />
                                  <span className="hidden xl:inline">Divisão Fiscal</span>
                                </Button>
                              )}

                            {/* 4. Carta de Correção (CC-e) — Apenas NF-e de Produto (modelo 55) */}
                            {inv.status !== 'Cancelada' &&
                              inv.numero_provedor &&
                              !inv.numero_provedor.includes(';') &&
                              (inv.tipo === 'produto' ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleOpenCceModal(inv)}
                                  className="h-7 px-2 text-xs border-indigo-300 text-indigo-800 bg-indigo-50 hover:bg-indigo-100"
                                  title="Emitir Carta de Correção Eletrônica (CC-e) para NF-e de Produto"
                                >
                                  <FileEdit className="h-3 w-3 mr-1 text-indigo-700" />
                                  <span className="hidden xl:inline">CC-e</span>
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled
                                  className="h-7 px-2 text-xs border-slate-200 text-slate-400 bg-slate-50 cursor-not-allowed"
                                  title="A Prefeitura de São Paulo não adota Carta de Correção (CC-e) para NFS-e. É necessário cancelar e reemitir a nota."
                                >
                                  <FileEdit className="h-3 w-3 mr-1 text-slate-300" />
                                  <span className="hidden xl:inline">CC-e (N/A)</span>
                                </Button>
                              ))}

                            {/* 4.1 DEVOLUÇÃO/ESTORNO (finalidade 4) — somente NF-e de PRODUTO autorizada;
                                para SERVIÇO o botão aparece bloqueado com aviso (caminho é cancelamento) */}
                            {podeEmitir &&
                              hasPermission('financeiro', 'editar') &&
                              inv.numero_provedor &&
                              !inv.numero_provedor.includes(';') &&
                              (inv.tipo === 'produto' ? (
                                inv.status_produto === 'Autorizada' ||
                                inv.status_produto === 'autorizada' ||
                                Boolean(inv.numero_nfe || inv.numero_nfe_oficial) ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleAbrirDevolucao(inv)}
                                    className="h-7 px-2 text-xs border-orange-300 text-orange-900 bg-orange-50 hover:bg-orange-100 font-semibold"
                                    title="Emitir NF-e de devolução (finalidade 4) referenciando esta nota — estorna financeiro e estoque proporcionalmente"
                                  >
                                    <Undo2 className="h-3 w-3 mr-1 text-orange-700" />
                                    <span className="hidden xl:inline">
                                      Emitir devolução (estorno)
                                    </span>
                                  </Button>
                                ) : null
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled
                                  onClick={() => handleDevolucaoServicoBloqueado(inv)}
                                  className="h-7 px-2 text-xs border-slate-200 text-slate-400 bg-slate-50 cursor-not-allowed"
                                  title="Devolução/estorno (finalidade 4) só se aplica a NF-e de PRODUTO. Para NFS-e de serviço, o caminho é o cancelamento da nota."
                                >
                                  <Undo2 className="h-3 w-3 mr-1 text-slate-300" />
                                  <span className="hidden xl:inline">Devolução (N/A serviço)</span>
                                </Button>
                              ))}

                            {/* 5. Cancelar Nota Fiscal Inteira (para notas normais) */}
                            {inv.status !== 'Cancelada' &&
                              inv.numero_provedor &&
                              !inv.numero_provedor.includes(';') &&
                              hasPermission('financeiro', 'alterar_status') && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleOpenCancelModal(inv)}
                                  className="h-7 px-2 text-xs border-rose-300 text-rose-800 bg-rose-50 hover:bg-rose-100"
                                  title="Cancelar Nota Fiscal na SEFAZ / Prefeitura via Focus NFe"
                                >
                                  <Ban className="h-3 w-3 mr-1 text-rose-700" />
                                  <span className="hidden xl:inline">Cancelar NF</span>
                                </Button>
                              )}
                          </>
                        )}

                        {/* NFS-e SUBSTITUTIVA: Consultar / Ver PDF (igual à nota original).
                            A fatura substitutiva nasce Rascunho + status_servico 'Pendente' (processando no Focus).
                            - Pendente: botão "Consultar" chama a consulta do provedor (mesma rota da conciliação)
                              e recarrega o estado — quando autorizar, o registro vira Emitida/Autorizada sem duplicar.
                            - Autorizada: botão "Ver PDF (Substitutiva)" (url_pdf_provedor quando preenchido pelo
                              provedor; senão a rota url_provedor; senão o proxy /danfe por numero_provedor).
                            - Rejeitada/Cancelada: motivo permanece visível no histórico (Notas da Fatura).
                            v0.0.1058: controles da substitutiva só no módulo Fiscal (a lista do
                            Financeiro mantém apenas "Ver nota no Fiscal"). */}
                        {podeEmitir &&
                          (inv as any).substitutiva === true &&
                          (() => {
                            const backendBaseSubst = (
                              import.meta.env.VITE_POCKETBASE_URL || ''
                            ).replace(/\/$/, '')
                            const refSubst =
                              String(inv.numero_provedor || '')
                                .split(';')[0]
                                ?.trim() || ''
                            if (!refSubst) return null

                            const substAutorizada =
                              inv.status_servico === 'Autorizada' ||
                              inv.status_servico === 'autorizada' ||
                              Boolean(inv.numero_nfse) ||
                              Boolean((inv as any).url_pdf_provedor)
                            const substProcessando =
                              !substAutorizada &&
                              (inv.status_servico === 'Pendente' ||
                                inv.status_servico === 'processando_autorizacao' ||
                                (Array.isArray(inv.historico_status) &&
                                  (inv.historico_status[0] as any)?.situacao_provedor ===
                                    'processando_autorizacao'))
                            const substCancelada =
                              inv.status_servico === 'Cancelada' || inv.status === 'Cancelada'
                            const substRejeitada =
                              !substAutorizada &&
                              !substProcessando &&
                              !substCancelada &&
                              Array.isArray(inv.historico_status) &&
                              (inv.historico_status[0] as any)?.tem_erro === true

                            if (substAutorizada) {
                              const upProvedor = String((inv as any).url_provedor || '')
                              const pdfUrlProvedor = String((inv as any).url_pdf_provedor || '')
                              const pdfHref = pdfUrlProvedor.startsWith('http')
                                ? pdfUrlProvedor
                                : upProvedor.startsWith('http')
                                  ? upProvedor
                                  : `${backendBaseSubst}${
                                      upProvedor.startsWith('/')
                                        ? upProvedor
                                        : `/backend/v1/fiscal/nfe/${encodeURIComponent(refSubst)}/danfe`
                                    }`
                              return (
                                <a
                                  href={pdfHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 h-7 px-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded border border-emerald-300 transition-colors shadow-2xs"
                                  title="Abrir PDF oficial da NFS-e substitutiva (mesmo acesso da nota original)"
                                >
                                  <ExternalLink className="h-3 w-3 text-emerald-700" />
                                  <span>Ver PDF (Substitutiva)</span>
                                </a>
                              )
                            }

                            if (substProcessando) {
                              return (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleConsultarSubstitutiva(inv, refSubst)}
                                  disabled={consultingId === inv.id}
                                  className="h-7 px-2 text-xs border-sky-300 text-sky-800 bg-sky-50 hover:bg-sky-100 font-semibold"
                                  title="Consultar situação da NFS-e substitutiva na prefeitura (Focus NFe) e atualizar esta fatura"
                                >
                                  <RefreshCw
                                    className={`h-3 w-3 mr-1 ${consultingId === inv.id ? 'animate-spin text-sky-600' : 'text-sky-700'}`}
                                  />
                                  <span>
                                    {consultingId === inv.id ? 'Consultando...' : 'Consultar'}
                                  </span>
                                </Button>
                              )
                            }

                            // Rejeitada/Cancelada: motivo fica visível no histórico (Notas da Fatura)
                            return (
                              <span
                                className={`inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                                  substRejeitada
                                    ? 'text-rose-700 bg-rose-50 border-rose-300'
                                    : 'text-slate-600 bg-slate-100 border-slate-300'
                                }`}
                                title="Situação da NFS-e substitutiva — veja o motivo no histórico (Notas da Fatura)"
                              >
                                {substRejeitada
                                  ? 'Substitutiva rejeitada'
                                  : 'Substitutiva cancelada'}
                              </span>
                            )
                          })()}

                        {/* BOTÕES DE EMISSÃO DE NF E RECIBO (REGRA UNIVERSAL v0.0.414):
                          - Botão de emitir NF (juntas/separadas) SOMENTE na linha principal da fatura (mãe / fatura_mae ou não-filha e não-recebível).
                          - Em recebimentos/parcelas (desdobradas -PRD/-SRV, recebíveis, filhas de qualquer origem proposta/OS/manual): NUNCA botão de Emitir NF, SEMPRE 'Emitir Recibo' (com estado pós-quitação).
                          - APÓS EMITIR NOTA: O botão de emissão vira "Ver notas" (abre modal de notas da fatura).
                          - v0.0.689: fatura_mae unipartida gerada por aceite (nota_divisao 'desdobrada_produto'/'desdobrada_servico' sem filhas reais) NÃO é parcela: mantém botões de emissão.
                      */}
                        {(inv as any).tipo_documento_financeiro === 'recebivel' ||
                        Boolean((inv as any).parcela_numero && (inv as any).parcela_numero > 0) ||
                        ((inv.nota_divisao === 'desdobrada_produto' ||
                          inv.nota_divisao === 'desdobrada_servico' ||
                          Boolean(inv.fatura_pai)) &&
                          (inv as any).tipo_documento_financeiro !== 'fatura_mae' &&
                          !invoices.some((c) => c.fatura_pai === inv.id && !isRecebivel(c))) ? (
                          /* Linha de parcela/recebimento: Emitir Recibo */
                          inv.status === 'Paga' ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setInvoiceForReceipt(inv)
                                setReceiptModalOpen(true)
                              }}
                              className="h-7 text-xs border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 font-semibold"
                              title="Emitir Recibo de Pagamento com dados da proposta, nota, parcela e meio de pagamento"
                            >
                              <Receipt className="h-3.5 w-3.5 mr-1 text-emerald-700" />
                              Emitir Recibo
                            </Button>
                          ) : podeEmitir ? (
                            <span
                              className="inline-flex items-center text-[10px] text-slate-400 italic px-1.5 py-0.5"
                              title="O recibo fica disponível após a quitação da parcela ou recebimento"
                            >
                              Recibo pós-quitação
                            </span>
                          ) : null
                        ) : (
                          /* Linha principal de faturamento (mãe): Botões de NF (juntas ou separadas).
                           Se já tiver nota vinculada ou status Emitida com notas, vira 'Ver notas'. */
                          (() => {
                            const hasNotas = hasNotasFiscaisVinculadas(inv)
                            const canEdit = hasPermission('financeiro', 'editar')
                            const isBipartida =
                              (inv.valor_produtos || 0) > 0 && (inv.valor_servicos || 0) > 0
                            const isPrdAuthorized =
                              Boolean(inv.numero_nfe || inv.numero_nfe_oficial) ||
                              inv.status_produto === 'Autorizada' ||
                              inv.status_produto === 'autorizada'
                            const isSrvAuthorized =
                              Boolean(inv.numero_nfse || inv.numero_rps) ||
                              inv.status_servico === 'Autorizada' ||
                              inv.status_servico === 'autorizada'
                            const hasPendingPrd = (inv.valor_produtos || 0) > 0 && !isPrdAuthorized
                            const hasPendingSrv = (inv.valor_servicos || 0) > 0 && !isSrvAuthorized
                            const hasAnyPending = isBipartida
                              ? hasPendingPrd || hasPendingSrv
                              : !hasNotas

                            return (
                              <div className="inline-flex items-center gap-1">
                                {/* Se tiver alguma nota já vinculada ou autorizada, botão Ver Notas fica acessível.
                                    v0.0.1058: "Ver notas" só no modo fiscal — no Financeiro a consulta da nota
                                    é feita pelo botão "Ver nota no Fiscal". */}
                                {podeEmitir && hasNotas && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleOpenNotes(inv)}
                                    className="h-7 text-xs border-teal-300 text-teal-800 bg-teal-50 hover:bg-teal-100 font-medium"
                                    title="Ver notas fiscais autorizadas e vinculadas a esta fatura"
                                  >
                                    <FileText className="h-3 w-3 mr-1 text-teal-700" />
                                    Ver notas
                                  </Button>
                                )}

                                {/* Botões de emissão: SEMPRE habilitados quando houver valor de produtos/serviços pendente de emissão, independente de status Paga, Emitida ou Rascunho.
                                    Regra de gate v0.0.689 (ausência de filhas não-recebível) preservada; visível APENAS no modo fiscal (Fase 2: emissão sai do Financeiro). */}
                                {/* ICMS-ST (v0.0.1119): fatura interestadual com produto
                                    sujeito à ST para a UF de destino e ainda sem confirmação —
                                    mesmo critério da trava de emissão (route_provider_emit). */}
                                {canEdit &&
                                  modo === 'fiscal' &&
                                  stPendentes.has(inv.id) &&
                                  hasAnyPending && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => abrirConfirmarSt(inv)}
                                      disabled={savingStConfirm}
                                      className="h-7 text-[10px] px-2 border-orange-400 text-orange-900 bg-orange-50 hover:bg-orange-100 font-semibold"
                                      title="Confirmar recolhimento/isenção do ICMS-ST para destravar a emissão"
                                    >
                                      <ShieldCheck className="h-3 w-3 mr-1 text-orange-700" />
                                      Confirmar ICMS-ST
                                    </Button>
                                  )}
                                {canEdit && podeEmitir && hasAnyPending && (
                                  <>
                                    {isBipartida ? (
                                      <>
                                        {/* Botão Emitir NF-e (Materiais) */}
                                        {hasPendingPrd && (
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handleEmitInvoice(inv, 'produto')}
                                            disabled={emittingId === inv.id}
                                            className="h-7 text-[10px] px-2 border-amber-400 text-amber-950 bg-amber-50 hover:bg-amber-100 font-semibold"
                                            title="Emitir NF-e de Materiais"
                                          >
                                            {emittingId === inv.id ? (
                                              <Loader2 className="h-3 w-3 animate-spin mr-1" />
                                            ) : (
                                              <Receipt className="h-3 w-3 mr-1 text-amber-700" />
                                            )}
                                            Emitir NF-e (Mat)
                                          </Button>
                                        )}
                                        {/* Botão Emitir NFS-e (Serviços) */}
                                        {hasPendingSrv &&
                                          (() => {
                                            // Trava anti-duplicação: desabilitar enquanto estiver processando autorização na Focus
                                            const rawRefs = (inv.numero_provedor || '')
                                              .split(';')
                                              .map((x) => x.trim())
                                            const srvRef = rawRefs.find((x) => x.includes('_SRV_'))
                                            const srvInfo = srvRef ? subNotesStatus[srvRef] : null
                                            const isSrvProcessando =
                                              inv.status_servico === 'processando_autorizacao' ||
                                              srvInfo?.status === 'processando_autorizacao' ||
                                              (Array.isArray(inv.historico_status) &&
                                                inv.historico_status.length > 0 &&
                                                (inv.historico_status[0] as any)
                                                  ?.situacao_provedor === 'processando_autorizacao')

                                            return (
                                              <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={() => {
                                                  if (isSrvProcessando) {
                                                    toast({
                                                      title: 'Emissão em andamento',
                                                      description:
                                                        'A NFS-e já está em processamento na prefeitura/SEFAZ. Aguarde a conclusão ou consulte a situação.',
                                                    })
                                                    return
                                                  }
                                                  handleEmitInvoice(inv, 'servico')
                                                }}
                                                disabled={emittingId === inv.id || isSrvProcessando}
                                                className={`h-7 text-[10px] px-2 font-semibold ${
                                                  isSrvProcessando
                                                    ? 'border-blue-300 text-blue-700 bg-blue-50/70 cursor-not-allowed'
                                                    : 'border-blue-400 text-blue-950 bg-blue-50 hover:bg-blue-100'
                                                }`}
                                                title={
                                                  isSrvProcessando
                                                    ? 'A NFS-e está sendo processada pela SEFAZ/Prefeitura. Aguarde autorização.'
                                                    : 'Emitir NFS-e de Serviços'
                                                }
                                              >
                                                {isSrvProcessando ? (
                                                  <>
                                                    <Loader2 className="h-3 w-3 animate-spin mr-1 text-blue-700" />
                                                    Aguardando autorização...
                                                  </>
                                                ) : emittingId === inv.id ? (
                                                  <>
                                                    <Loader2 className="h-3 w-3 animate-spin mr-1 text-blue-700" />
                                                    Emitindo...
                                                  </>
                                                ) : (
                                                  'Emitir NFS-e (Serv)'
                                                )}
                                              </Button>
                                            )
                                          })()}
                                      </>
                                    ) : (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => handleEmitInvoice(inv)}
                                        disabled={emittingId === inv.id}
                                        className="h-7 text-xs border-teal-300 text-teal-800 hover:bg-teal-50"
                                      >
                                        {emittingId === inv.id ? (
                                          <Loader2 className="h-3 w-3 animate-spin" />
                                        ) : (
                                          'Emitir NF'
                                        )}
                                      </Button>
                                    )}
                                  </>
                                )}
                              </div>
                            )
                          })()
                        )}
                        {/* CONTROLES DE BAIXA / RECEBIMENTO */}
                        {isBipartidaMae(inv) ? (
                          /* FATURA BIPARTIDA: DOIS BOTÕES DE BAIXA / ESTORNO INDEPENDENTES */
                          (() => {
                            const pInf = getSplitBlockStatus(inv, 'produto')
                            const sInf = getSplitBlockStatus(inv, 'servico')
                            return (
                              <div className="inline-flex flex-col gap-1 items-end p-1 bg-slate-50 border border-slate-200 rounded my-1">
                                {/* Botão Bloco Materiais (só com valor real gravado) */}
                                <div className="flex items-center gap-1">
                                  {pInf &&
                                    (pInf.isPago ? (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() =>
                                          handleToggleBlockPayment(inv, 'produto', 'estornar')
                                        }
                                        disabled={!hasPermission('financeiro', 'alterar_status')}
                                        title="Estornar baixa de Materiais"
                                        className="h-6 text-[10px] px-1.5 border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 transition-colors"
                                      >
                                        <CheckCircle className="h-3 w-3 mr-1 text-emerald-600" />
                                        Mat. Pago ({formatCurrency(pInf.valorLiquido)}) — Estornar
                                      </Button>
                                    ) : (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => handleOpenBlockPaymentModal(inv, 'produto')}
                                        disabled={!hasPermission('financeiro', 'alterar_status')}
                                        title="Confirmar recebimento do bloco de Materiais (NF-e)"
                                        className="h-6 text-[10px] px-1.5 border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100 font-semibold"
                                      >
                                        <CheckCircle className="h-3 w-3 mr-1 text-amber-700" />
                                        Baixar Materiais (NF-e): {formatCurrency(pInf.valorLiquido)}
                                      </Button>
                                    ))}
                                </div>

                                {/* Botão Bloco Serviços (só com valor real gravado) */}
                                <div className="flex items-center gap-1">
                                  {sInf &&
                                    (sInf.isPago ? (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() =>
                                          handleToggleBlockPayment(inv, 'servico', 'estornar')
                                        }
                                        disabled={!hasPermission('financeiro', 'alterar_status')}
                                        title="Estornar baixa de Serviços"
                                        className="h-6 text-[10px] px-1.5 border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 transition-colors"
                                      >
                                        <CheckCircle className="h-3 w-3 mr-1 text-emerald-600" />
                                        Serv. Pago ({formatCurrency(sInf.valorLiquido)}) — Estornar
                                      </Button>
                                    ) : (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => handleOpenBlockPaymentModal(inv, 'servico')}
                                        disabled={!hasPermission('financeiro', 'alterar_status')}
                                        title="Confirmar recebimento do bloco de Serviços (NFS-e)"
                                        className="h-6 text-[10px] px-1.5 border-blue-300 text-blue-900 bg-blue-50 hover:bg-blue-100 font-semibold"
                                      >
                                        <CheckCircle className="h-3 w-3 mr-1 text-blue-700" />
                                        Baixar Serviços (NFS-e): {formatCurrency(sInf.valorLiquido)}
                                      </Button>
                                    ))}
                                </div>

                                {/* Quitar Total se ambos pendentes */}
                                {pInf &&
                                  sInf &&
                                  !pInf.isPago &&
                                  !sInf.isPago &&
                                  hasPermission('financeiro', 'alterar_status') && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenPayModal(inv)}
                                      className="text-[10px] text-slate-500 hover:text-emerald-700 underline pr-1"
                                      title="Quitar ambos os blocos simultaneamente com seleção de carteira"
                                    >
                                      {(() => {
                                        // Blocos já são líquidos: soma dos valores dos blocos
                                        const liqTot =
                                          Math.round(
                                            ((pInf?.valorLiquido ?? 0) +
                                              (sInf?.valorLiquido ?? 0)) *
                                              100,
                                          ) / 100
                                        return `Quitar Ambos de uma vez (líquido: ${formatCurrency(liqTot)})`
                                      })()}
                                    </button>
                                  )}
                              </div>
                            )
                          })()
                        ) : (
                          /* FATURA COMUM: COMPORTAMENTO COM BOTAOACAO (UMA LINHA, UMA BAIXA / REVERSÃO) */
                          <>
                            {inv.status !== 'Cancelada' &&
                              hasPermission('financeiro', 'alterar_status') && (
                                <BotaoAcao
                                  estado={inv.status === 'Paga' ? 'executada' : 'disponivel'}
                                  labelDisponivel="Marcar Paga"
                                  labelExecutada="Paga ✓"
                                  labelReversao="Estornar"
                                  permitirReversao={true}
                                  variantDisponivel="ghost"
                                  size="sm"
                                  className="h-7 text-xs text-emerald-700 hover:bg-emerald-50"
                                  iconDisponivel={<CheckCircle className="h-3.5 w-3.5 mr-1" />}
                                  onClick={() => handleOpenPayModal(inv)}
                                  onRevert={() => handleOpenRevert(inv)}
                                  title="Marcar como Paga ou Estornar"
                                />
                              )}
                          </>
                        )}

                        {/* Botão de Reverter Status Geral (quando não for Paga ou precisar alterar para outro status como Cancelada) */}
                        {/* Ocultar para recebíveis manuais sem emissão na Focus (ex: REC-022) para evitar consultas indevidas e cliques redundantes */}
                        {inv.status !== 'Paga' &&
                          hasPermission('financeiro', 'alterar_status') &&
                          !(
                            inv.tipo_documento_financeiro === 'recebivel' &&
                            (!inv.numero_provedor || inv.provedor === 'manual')
                          ) && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenRevert(inv)}
                              title="Alterar status do faturamento"
                              className="h-7 text-xs border-amber-300 text-amber-800 hover:bg-amber-50"
                            >
                              <RotateCcw className="h-3 w-3 mr-1" /> Status
                            </Button>
                          )}
                        {hasPermission('financeiro', 'editar') && (
                          <Link to={`/financeiro/faturas/${inv.id}/editar`}>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-slate-600 hover:text-teal-700"
                              title="Editar Fatura"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                          </Link>
                        )}
                        {hasPermission('financeiro', 'excluir') && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteId(inv.id)}
                            className="h-8 w-8 text-slate-400 hover:text-rose-600"
                            title="Excluir Fatura"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })}
                {!loading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-400">
                      Nenhuma fatura encontrada.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Modal Consulta Situação Fiscal */}
      {/* Confirmação de ICMS-ST: declaração de responsabilidade fiscal — o sistema
          apenas registra; não calcula, não recolhe e não valida o imposto. */}
      <Dialog
        open={stConfirmModalOpen}
        onOpenChange={(o) => {
          setStConfirmModalOpen(o)
          if (!o) setStConfirmTarget(null)
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-700">
              <ShieldCheck className="h-5 w-5" />
              Confirmar ICMS-ST{stConfirmTarget?.numero ? ` — ${stConfirmTarget.numero}` : ''}
            </DialogTitle>
            <DialogDescription asChild>
              <div className="text-left space-y-2 text-sm text-slate-600">
                <span className="block">
                  Esta fatura possui itens com Substituição Tributária (ICMS-ST) para a UF de
                  destino, em operação interestadual.
                </span>
                <span className="block font-medium text-slate-800">
                  Ao confirmar, você declara que o recolhimento (ou a isenção) do ICMS-ST devido já
                  foi efetuado conforme a legislação. O sistema apenas registra esta declaração no
                  histórico da fatura — não calcula, não recolhe e não valida o imposto. A
                  responsabilidade fiscal é integralmente do emitente.
                </span>
                <span className="block">
                  Após a confirmação, a emissão desta fatura é destravada.
                </span>
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setStConfirmModalOpen(false)
                setStConfirmTarget(null)
              }}
              disabled={savingStConfirm}
            >
              Cancelar
            </Button>
            <Button
              onClick={handleConfirmarSt}
              disabled={savingStConfirm}
              className="bg-amber-600 hover:bg-amber-700 text-white"
            >
              {savingStConfirm ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1" />
              ) : (
                <ShieldCheck className="h-4 w-4 mr-1" />
              )}
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={consultModalOpen} onOpenChange={setConsultModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              Consulta da Nota Fiscal Emitida
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              A nota fiscal é enviada eletronicamente para a SEFAZ através da Focus NFe. Aqui você
              acompanha a situação oficial e consulta o DANFE.
            </DialogDescription>
          </DialogHeader>

          {consultResult && (
            <div className="space-y-3.5 py-2 text-xs">
              <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-200 space-y-2">
                <div className="flex justify-between items-center pb-2 border-b border-slate-200">
                  <span className="text-slate-500">Fatura no ERP:</span>
                  <span className="font-bold text-slate-900 font-mono">
                    {consultResult.invoice.numero}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Cliente:</span>
                  <span className="font-semibold text-slate-800">
                    {consultResult.invoice.expand?.cliente?.nome_razao || '-'}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Provedor Fiscal:</span>
                  <span className="font-semibold text-slate-800 uppercase">
                    {consultResult.provedor}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Número no Provedor:</span>
                  <span className="font-mono font-bold text-sky-800 bg-sky-100 px-2 py-0.5 rounded border border-sky-200">
                    {consultResult.numero_provedor}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Status Atual:</span>
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    <CheckCircle className="h-3 w-3" />
                    {consultResult.status}
                  </span>
                </div>
                {consultResult.ambiente && (
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">Ambiente:</span>
                    <span className="font-medium text-slate-700 capitalize">
                      {consultResult.ambiente}
                    </span>
                  </div>
                )}
              </div>

              {consultResult.mensagem_sefaz && (
                <SefazStatusDisplay
                  mensagemSefaz={consultResult.mensagem_sefaz}
                  isAutorizada={
                    consultResult.invoice.status_produto === 'Autorizada' ||
                    consultResult.invoice.status_servico === 'Autorizada' ||
                    Boolean(consultResult.invoice.numero_nfe_oficial) ||
                    consultResult.status === 'Autorizada' ||
                    consultResult.status === 'Emitida' ||
                    consultResult.status === 'autorizado' ||
                    consultResult.status === 'emitido' ||
                    consultResult.status === 'aprovado'
                  }
                />
              )}

              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900">
                <span className="font-semibold block mb-0.5">
                  ℹ️ Onde fica a nota fiscal emitida?
                </span>
                <p className="text-slate-700 leading-relaxed">
                  Quando você clica em "Emitir", o documento é enviado aos servidores da{' '}
                  <strong>Focus NFe</strong> e transmitido para a <strong>SEFAZ</strong> estadual.
                  Ela fica armazenada e vinculada à fatura no Financeiro, podendo ser consultada ou
                  reimpressa a qualquer momento pelo botão <strong>Ver DANFE</strong>.
                </p>
                {consultResult.ambiente !== 'producao' && (
                  <p className="text-amber-900 font-semibold mt-2 pt-2 border-t border-amber-200/60 text-[11px]">
                    ⚠️ <strong>Ambiente de Homologação (Testes):</strong> Esta nota foi gerada em
                    modo de teste e NÃO aparece na listagem do portal oficial de Produção do Focus
                    NFe nem na SEFAZ real. Para emitir notas fiscais oficiais com validade jurídica,
                    acesse <strong>Configurações &rarr; Fiscal</strong>, altere o ambiente para{' '}
                    <strong>Produção</strong> e insira o Token de Produção oficial da Focus NFe.
                  </p>
                )}
              </div>
            </div>
          )}

          <DialogFooter className="flex flex-col sm:flex-row gap-2">
            {consultResult?.numero_provedor && (
              <>
                {/* Botão Principal SEMPRE aponta para o proxy interno que serve o PDF */}
                <a
                  href={`${(import.meta.env.VITE_POCKETBASE_URL || '').replace(
                    /\/$/,
                    '',
                  )}/backend/v1/fiscal/nfe/${encodeURIComponent(
                    consultResult.numero_provedor || consultResult.invoice.numero,
                  )}/danfe`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md font-semibold text-xs transition-colors shadow-xs"
                >
                  <ExternalLink className="h-4 w-4" />
                  {consultResult.invoice.tipo === 'produto'
                    ? 'Ver DANFE (PDF)'
                    : 'Ver DANFE / PDF Oficial'}
                </a>

                {/* Opção Secundária: Portal da Prefeitura se houver link externo */}
                {consultResult.url_provedor && consultResult.url_provedor.startsWith('http') && (
                  <a
                    href={consultResult.url_provedor}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md font-semibold text-xs transition-colors border border-slate-300"
                    title="Acessar página de consulta no portal da Prefeitura"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
                    Portal da Prefeitura
                  </a>
                )}

                <a
                  href={`${(import.meta.env.VITE_POCKETBASE_URL || '').replace(
                    /\/$/,
                    '',
                  )}/backend/v1/fiscal/nfe/${encodeURIComponent(
                    consultResult.numero_provedor || consultResult.invoice.numero,
                  )}/xml`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md font-semibold text-xs transition-colors border border-slate-300"
                >
                  <Download className="h-4 w-4 text-slate-600" />
                  Baixar XML
                </a>
              </>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => setConsultModalOpen(false)}
              className="w-full sm:w-auto"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Cancelamento de Nota Fiscal (Operações Fiscais) */}
      <Dialog open={cancelModalOpen} onOpenChange={setCancelModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-700">
              <Ban className="h-5 w-5 text-rose-600" />
              Cancelar{' '}
              {cancelTargetTipo === 'produto'
                ? 'NF-e Materiais'
                : cancelTargetTipo === 'servico'
                  ? 'NFS-e Serviços'
                  : 'Nota Fiscal'}{' '}
              {cancelTargetRef || invoiceToCancel?.numero_provedor || invoiceToCancel?.numero}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {cancelTargetRef && cancelTargetRef.includes('_')
                ? `Esta ação cancelará apenas a nota selecionada (${cancelTargetRef}) na Focus NFe/SEFAZ. A outra nota do par permanecerá válida.`
                : 'Esta ação enviará o evento de cancelamento oficial para a SEFAZ / Prefeitura através da Focus NFe.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            {/* Aviso de Prazo Legal */}
            {cancelTargetTipo === 'produto' ||
            (!cancelTargetRef && invoiceToCancel?.tipo === 'produto') ||
            (cancelTargetRef && cancelTargetRef.includes('_PRD_')) ? (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-amber-900 space-y-1">
                <span className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                  Prazo Legal NF-e (Modelo 55 - Produtos):
                </span>
                <p className="text-[11px] text-amber-800">
                  O prazo legal padrão da SEFAZ para cancelamento de NF-e é de{' '}
                  <strong>24 horas</strong> a contar do momento da autorização de uso. Após esse
                  prazo, o pedido se torna extemporâneo e pode depender de autorização especial do
                  fisco estadual.
                </p>
              </div>
            ) : (
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-md text-blue-900 space-y-1">
                <span className="font-bold flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-blue-700 shrink-0" />
                  Prazo Legal NFS-e (São Paulo / SP - Serviços):
                </span>
                <p className="text-[11px] text-blue-800">
                  Na Prefeitura de São Paulo, o cancelamento da NFS-e é permitido eletronicamente{' '}
                  <strong>até o 10º dia do mês subsequente</strong> ao da emissão.
                </p>
              </div>
            )}

            <div className="p-2.5 bg-slate-50 rounded border border-slate-200 text-[11px] space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Fatura:</span>
                <span className="font-bold text-slate-800">{invoiceToCancel?.numero}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tomador:</span>
                <span className="font-medium text-slate-700">
                  {invoiceToCancel?.expand?.cliente?.nome_razao || '-'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Valor Total:</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatCurrency(invoiceToCancel?.valor)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                Motivo / Justificativa do Cancelamento *
              </label>
              <Input
                placeholder="Descreva o motivo com no mínimo 15 caracteres (ex: Cancelamento por duplicidade ou desistência do cliente)"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="h-9 text-xs"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>Mínimo 15 caracteres exigidos pelo Fisco</span>
                <span
                  className={
                    cancelReason.length < 15
                      ? 'text-amber-600 font-semibold'
                      : 'text-emerald-600 font-semibold'
                  }
                >
                  {cancelReason.length}/15+
                </span>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setCancelModalOpen(false)}
              disabled={canceling}
            >
              Voltar
            </Button>
            <Button
              className="bg-rose-700 hover:bg-rose-800 text-white font-semibold"
              disabled={canceling || cancelReason.trim().length < 15}
              onClick={handleConfirmCancel}
            >
              {canceling ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
              ) : (
                <Ban className="h-4 w-4 mr-1.5" />
              )}
              {canceling ? 'Transmitindo Cancelamento...' : 'Confirmar Cancelamento'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Carta de Correção (CC-e) (Operações Fiscais) */}
      <Dialog open={cceModalOpen} onOpenChange={setCceModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-indigo-900">
              <FileEdit className="h-5 w-5 text-indigo-700" />
              Carta de Correção Eletrônica (CC-e)
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Transmissão de evento CC-e à SEFAZ via Focus NFe para a NF-e{' '}
              {invoiceForCce?.numero_provedor || invoiceForCce?.numero}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="p-3 bg-amber-50 border border-amber-200 rounded text-amber-900 text-[11px] leading-relaxed">
              <strong>Atenção aos limites legais da CC-e:</strong> A Carta de Correção NÃO pode
              alterar valores que modifiquem o montante do imposto, dados cadastrais do
              remetente/destinatário nem data de emissão/saída.
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">Texto da Correção *</label>
              <textarea
                className="w-full min-h-[90px] rounded-md border border-slate-300 p-2 text-xs focus:ring-1 focus:ring-indigo-500"
                placeholder="Descreva a correção detalhada (mínimo 15 e máximo 1.000 caracteres)..."
                value={cceText}
                onChange={(e) => setCceText(e.target.value)}
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>Exigência SEFAZ: entre 15 e 1.000 caracteres</span>
                <span
                  className={
                    cceText.length < 15
                      ? 'text-amber-600 font-semibold'
                      : 'text-emerald-600 font-semibold'
                  }
                >
                  {cceText.length}/1000
                </span>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setCceModalOpen(false)} disabled={sendingCce}>
              Cancelar
            </Button>
            <Button
              className="bg-indigo-700 hover:bg-indigo-800 text-white font-semibold"
              disabled={sendingCce || cceText.trim().length < 15 || cceText.trim().length > 1000}
              onClick={handleConfirmCce}
            >
              {sendingCce ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
              ) : (
                <FileEdit className="h-4 w-4 mr-1.5" />
              )}
              {sendingCce ? 'Transmitindo CC-e...' : 'Transmitir CC-e'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Warning Modal (sem provedor conectado) */}
      <Dialog open={warningModalOpen} onOpenChange={setWarningModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-700">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              Provedor Fiscal não Configurado
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs text-slate-600 py-2">
            <p>
              Conecte um provedor de notas nas Configurações Fiscais (Nuvem Fiscal, Focus NFe ou
              eNotas) para emitir notas fiscais reais com autorização da SEFAZ / Prefeitura.
            </p>
            <div className="p-3 bg-amber-50 rounded border border-amber-200 text-amber-900">
              Até lá, a nota permanece salva com segurança como <strong>Rascunho</strong> e poderá
              ser emitida a qualquer momento após salvar as credenciais.
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setWarningModalOpen(false)}>
              Entendido
            </Button>
            <Link to="/fiscal">
              <Button
                className="bg-teal-700 hover:bg-teal-800 text-white"
                onClick={() => setWarningModalOpen(false)}
              >
                Ir para Configurações Fiscais
              </Button>
            </Link>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Orientação para Reemissão Dividida (REC-002 e Faturas Mistas) */}
      <Dialog open={splitModalOpen} onOpenChange={setSplitModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-purple-900">
              <Split className="h-5 w-5 text-purple-700" />
              Divisão de Fatura Mista (NF-e Materiais + NFS-e Serviços)
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Regra Fiscal Obrigatória: Orçamentos/Faturas com produtos e serviços devem gerar 2
              notas distintas na Focus NFe.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 py-2 text-xs">
            <div className="p-3 bg-purple-50 border border-purple-200 rounded-lg text-purple-950 space-y-1.5">
              <span className="font-bold flex items-center gap-1.5 text-purple-900">
                <AlertCircle className="h-4 w-4 text-purple-700 shrink-0" />
                Como funciona a divisão fiscal:
              </span>
              <p className="text-slate-700 leading-relaxed">
                Cada tipo de operação possui legislação própria e cálculo tributário isolado:
              </p>
              <ul className="list-disc pl-4 text-slate-700 space-y-1">
                <li>
                  <strong>NF-e de Materiais (Modelo 55 - SEFAZ Estadual):</strong> Apenas os itens
                  de produto/peças com NCM e CFOP próprios, Simples Nacional (CRT=1, CSOSN 102).
                </li>
                <li>
                  <strong>NFS-e de Serviços (Prefeitura Municipal):</strong> Apenas as linhas de mão
                  de obra/instalação/manutenção, com código tributário municipal (ex: 07498 em SP),
                  sem tributação IBS/CBS.
                </li>
              </ul>
            </div>

            {invoiceForSplit && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="flex justify-between font-bold text-slate-900 pb-1 border-b border-slate-200">
                  <span>Fatura Analisada: {invoiceForSplit.numero}</span>
                  <span>Total: {formatCurrency(invoiceForSplit.valor)}</span>
                </div>
                <div className="text-slate-600 text-[11px] space-y-1">
                  <p>
                    <strong>Status atual:</strong> {invoiceForSplit.status} |{' '}
                    <strong>Provedor:</strong> {invoiceForSplit.provedor || 'manual'}
                  </p>
                  {invoiceForSplit.numero_provedor && (
                    <p>
                      <strong>Ref Focus NFe:</strong>{' '}
                      <code className="bg-slate-200 px-1 rounded">
                        {invoiceForSplit.numero_provedor}
                      </code>
                    </p>
                  )}
                  {invoiceForSplit.numero === 'REC-002' && (
                    <div className="p-2.5 bg-amber-50 border border-amber-300 rounded text-amber-900 mt-2 space-y-1">
                      <span className="font-bold block text-amber-950">
                        📋 Orientação Específica para a REC-002:
                      </span>
                      <p className="leading-relaxed">
                        A REC-002 foi emitida anteriormente como nota única mista. Para regularizar
                        segundo a regra fiscal:
                      </p>
                      <ol className="list-decimal pl-4 space-y-1 text-amber-800">
                        <li>
                          Se a nota anterior ainda estiver no{' '}
                          <strong>prazo legal de cancelamento</strong> na SEFAZ/Prefeitura (24h p/
                          NF-e ou até 10º dia do mês subsequente p/ NFS-e SP), você pode clicar em{' '}
                          <strong>"Cancelar NF"</strong> e fornecer a justificativa de
                          duplicidade/reemissão dividida.
                        </li>
                        <li>
                          Em seguida, reverta o status da fatura para <strong>"Rascunho"</strong>{' '}
                          pelo botão <strong>"Reverter"</strong>.
                        </li>
                        <li>
                          Ao clicar em <strong>"Emitir NF"</strong>, o sistema detectará
                          automaticamente os itens de produto e serviço do orçamento de origem e
                          transmitirá <strong>DUAS notas fiscais separadas</strong> (NF-e de
                          materiais e NFS-e de serviços), cada uma com seu próprio DANFE/PDF oficial
                          e protocolo SEFAZ!
                        </li>
                      </ol>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setSplitModalOpen(false)}>
              Fechar
            </Button>
            {invoiceForSplit &&
              (invoiceForSplit.status === 'Rascunho' ||
                (invoiceForSplit.status === 'Emitida' &&
                  (!invoiceForSplit.provedor || invoiceForSplit.provedor === 'manual') &&
                  !invoiceForSplit.numero_provedor)) && (
                <Button
                  className="bg-purple-700 hover:bg-purple-800 text-white font-semibold"
                  onClick={() => {
                    setSplitModalOpen(false)
                    handleEmitInvoice(invoiceForSplit)
                  }}
                >
                  Emitir Dividida Agora (2 Notas)
                </Button>
              )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Reversão de Status (FRENTE 1) */}
      <Dialog open={revertModalOpen} onOpenChange={setRevertModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <RotateCcw className="h-5 w-5 text-amber-600" />
              Reverter Status da Fatura {selectedInvoiceForRevert?.numero}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Permite reverter ou alterar o status do lançamento financeiro (ex.: de Pago para
              Aberto/Rascunho ou Emitida), mantendo registro histórico da operação.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="p-2.5 bg-slate-50 rounded border border-slate-200 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Cliente:</span>
                <span className="font-semibold text-slate-800">
                  {selectedInvoiceForRevert?.expand?.cliente?.nome_razao || '-'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Valor:</span>
                <span className="font-bold text-slate-900 font-mono">
                  {formatCurrency(selectedInvoiceForRevert?.valor)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Status Atual:</span>
                <span>{getStatusBadge(selectedInvoiceForRevert?.status)}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">Novo Status Desejado *</label>
              <select
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
                value={targetStatus}
                onChange={(e) => setTargetStatus(e.target.value)}
              >
                <option value="Rascunho">Rascunho (Aberto / Não Faturado)</option>
                <option value="Emitida">Emitida (Aguardando Pagamento)</option>
                <option value="Paga">Paga (Liquidada)</option>
                <option value="Vencida">Vencida (Inadimplente)</option>
                <option value="Cancelada">Cancelada</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                Motivo da Reversão / Justificativa
              </label>
              <Input
                placeholder="Ex: Pagamento estornado pelo banco, erro de baixa etc."
                value={revertReason}
                onChange={(e) => setRevertReason(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setRevertModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-amber-600 hover:bg-amber-700 text-white font-semibold"
              disabled={savingRevert}
              onClick={handleExecuteRevert}
            >
              {savingRevert ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              Confirmar Reversão
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Histórico de Alterações de Status */}
      <Dialog open={historyModalOpen} onOpenChange={setHistoryModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <History className="h-5 w-5 text-teal-700" />
              Histórico de Status — {selectedInvoiceForHistory?.numero}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-2 py-2 max-h-80 overflow-y-auto">
            {Array.isArray(selectedInvoiceForHistory?.historico_status) &&
            selectedInvoiceForHistory.historico_status.length > 0 ? (
              <div className="divide-y divide-slate-100 text-xs">
                {selectedInvoiceForHistory.historico_status.map((log, idx) => (
                  <div key={idx} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 font-medium text-slate-800">
                        <span className="text-slate-500">{log.status_anterior}</span>
                        <span>&rarr;</span>
                        <span className="font-bold text-teal-900">{log.novo_status}</span>
                      </div>
                      <span className="text-[10px] text-slate-400">
                        {new Date(log.data).toLocaleString('pt-BR')}
                      </span>
                    </div>
                    {log.motivo && <div className="text-slate-600 text-[11px]">{log.motivo}</div>}
                    {log.usuario_nome && (
                      <div className="text-[10px] text-slate-400">Por: {log.usuario_nome}</div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center py-4">
                Nenhum histórico de alterações registrado para este lançamento.
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setHistoryModalOpen(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Painel "Notas da Fatura" (Item 1) */}
      <InvoiceNotesDialog
        open={notesModalOpen}
        onOpenChange={setNotesModalOpen}
        invoice={selectedInvoiceForNotes}
        onInvoiceUpdated={loadData}
      />

      {/* Modal de Baixa com Seleção de Carteira (Fatura Única ou Desdobrada) */}
      <Dialog open={payWalletModalOpen} onOpenChange={setPayWalletModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <CheckCircle className="h-5 w-5 text-emerald-600" />
              Baixar Fatura {invoiceToPay?.numero}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Selecione a carteira financeira / conta bancária onde o recebimento foi creditado.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="p-2.5 bg-slate-50 rounded border border-slate-200 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Cliente:</span>
                <span className="font-semibold text-slate-800">
                  {invoiceToPay?.expand?.cliente?.nome_razao || '-'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Valor Total:</span>
                <span className="font-bold text-slate-900 font-mono">
                  {formatCurrency(baseBaixaAtual.cheio)}
                </span>
              </div>
              {baseBaixaAtual.cheio - baseBaixaAtual.liquido > 0 && (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Desconto do cabeçalho:</span>
                    <span className="font-semibold text-rose-700 font-mono">
                      - {formatCurrency(baseBaixaAtual.cheio - baseBaixaAtual.liquido)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Valor líquido a receber:</span>
                    <span className="font-bold text-emerald-800 font-mono">
                      {formatCurrency(baseBaixaAtual.liquido)}
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Detalhamento do pagamento (v0.0.981) — emissão + acréscimos − retenções.
                Valor efetivo é SEMPRE calculado, nunca digitado. Zero em tudo =
                fluxo de baixa idêntico ao anterior. */}
            {invoiceToPay && (
              <div className="rounded border border-teal-200 bg-teal-50/50 p-2.5 space-y-2">
                <div className="font-bold text-teal-900 uppercase tracking-wide text-[10px]">
                  Detalhamento do pagamento
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-slate-600">
                    {baseBaixaAtual.liquido !== baseBaixaAtual.cheio
                      ? 'Valor da emissão (líquido)'
                      : 'Valor da emissão'}
                  </span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatCurrency(baseBaixaAtual.liquido)}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['multa', 'Multa'],
                      ['jurosMora', 'Juros / mora'],
                      ['outrasTaxas', 'Outras taxas'],
                    ] as Array<[keyof PagamentoDetalheInputs, string]>
                  ).map(([campo, rotulo]) => (
                    <div key={campo} className="space-y-0.5">
                      <label
                        htmlFor={`det-${campo}`}
                        className="block text-[10px] font-semibold text-emerald-800"
                      >
                        (+) {rotulo}
                      </label>
                      <input
                        id={`det-${campo}`}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-xs text-right"
                        value={String(detalheInputs[campo] ?? '')}
                        onChange={(e) =>
                          setDetalheInputs((prev) => ({
                            ...prev,
                            [campo]: parseValorDetalhe(e.target.value),
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['retencaoImposto', 'Retenção de imposto (ISS/INSS/IR)'],
                      ['descontos', 'Descontos concedidos'],
                    ] as Array<[keyof PagamentoDetalheInputs, string]>
                  ).map(([campo, rotulo]) => (
                    <div key={campo} className="space-y-0.5">
                      <label
                        htmlFor={`det-${campo}`}
                        className="block text-[10px] font-semibold text-rose-800"
                      >
                        (−) {rotulo}
                      </label>
                      <input
                        id={`det-${campo}`}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-xs text-right"
                        value={String(detalheInputs[campo] ?? '')}
                        onChange={(e) =>
                          setDetalheInputs((prev) => ({
                            ...prev,
                            [campo]: parseValorDetalhe(e.target.value),
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>

                <div className="flex justify-between items-center rounded bg-teal-100/80 border border-teal-300 px-2 py-1.5">
                  <span className="font-bold text-teal-900 text-[11px]">
                    Valor efetivamente pago
                  </span>
                  <span className="font-mono font-black text-teal-950 text-sm">
                    {formatCurrency(valorEfetivoCalculado)}
                  </span>
                </div>

                <CentroCustoPicker
                  centros={centros}
                  value={detalheInputs.centroCusto || ''}
                  onSelect={(centro) =>
                    setDetalheInputs((prev) => ({
                      ...prev,
                      centroCusto: centro ? centro.id : '',
                      centroCustoNome: centro ? centro.nome || centro.codigo || '' : '',
                    }))
                  }
                  disabled={savingPayment}
                  idPrefix="det"
                />

                {houveDiferenca && (
                  <p className="text-[10px] text-teal-800 leading-snug">
                    Diferença da emissão: o documento fiscal continua com{' '}
                    {formatCurrency(invoiceToPay.valor || 0)} — a composição fica registrada no
                    histórico e no recibo.
                  </p>
                )}

                <div className="space-y-0.5">
                  <label
                    htmlFor="det-observacoes"
                    className="block text-[10px] font-semibold text-slate-700"
                  >
                    Observações do pagamento
                  </label>
                  <textarea
                    id="det-observacoes"
                    rows={2}
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    value={detalheInputs.observacoes}
                    onChange={(e) =>
                      setDetalheInputs((prev) => ({ ...prev, observacoes: e.target.value }))
                    }
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">Carteira de Destino</label>
              <select
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
                value={selectedPayWalletId}
                onChange={(e) => setSelectedPayWalletId(e.target.value)}
              >
                <option value="">Nenhuma / Sem carteira definida</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.nome} ({w.tipo})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">Meio de Pagamento *</label>
              <select
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
                value={selectedPaymentMethod}
                onChange={(e) => setSelectedPaymentMethod(e.target.value)}
              >
                <option value="PIX">PIX</option>
                <option value="Boleto Bancário">Boleto Bancário</option>
                <option value="Transferência Bancária / TED">Transferência Bancária / TED</option>
                <option value="Cartão de Crédito">Cartão de Crédito</option>
                <option value="Cartão de Débito">Cartão de Débito</option>
                <option value="Dinheiro">Dinheiro</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>

            {/* Anexo de foto do comprovante — somente anexo, sem leitura IA.
                A baixa é preenchida manualmente e gravada pelo fluxo validado. */}
            {invoiceToPay && (
              <ComprovanteBaixaSection
                invoiceId={invoiceToPay.id}
                hasAttachment={Boolean(invoiceToPay.comprovante_foto)}
              />
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPayWalletModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              disabled={savingPayment}
              onClick={handleConfirmInvoicePayment}
            >
              {savingPayment ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              Confirmar Recebimento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Emissão de Recibo de Pagamento (Item 2) */}
      <InvoiceReceiptModal
        open={receiptModalOpen}
        onOpenChange={setReceiptModalOpen}
        invoice={invoiceForReceipt}
        parentInvoice={
          invoiceForReceipt?.fatura_pai
            ? invoices.find((p) => p.id === invoiceForReceipt.fatura_pai)
            : null
        }
        companySettings={companySettings}
      />

      {/* Modal de Baixa com Seleção de Carteira para Bloco Bipartido */}
      <Dialog open={payBlockModalOpen} onOpenChange={setPayBlockModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <CheckCircle className="h-5 w-5 text-emerald-600" />
              Baixar {blockPayTipo === 'produto' ? 'NF-e Materiais' : 'NFS-e Serviços'} —{' '}
              {invoiceForBlockPay?.numero}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Confirme a liquidação desta metade da fatura e indique a carteira financeira
              específica.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="p-2.5 bg-slate-50 rounded border border-slate-200 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Cliente:</span>
                <span className="font-semibold text-slate-800">
                  {invoiceForBlockPay?.expand?.cliente?.nome_razao || '-'}
                </span>
              </div>
              {(() => {
                const bInfo = invoiceForBlockPay
                  ? getSplitBlockStatus(invoiceForBlockPay, blockPayTipo)
                  : null
                const cheioBloco =
                  bInfo?.valor ??
                  (blockPayTipo === 'produto'
                    ? invoiceForBlockPay?.valor_produtos || 0
                    : invoiceForBlockPay?.valor_servicos || 0)
                const liquidoBloco = bInfo ? bInfo.valorLiquido : cheioBloco
                return (
                  <>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Valor do Bloco:</span>
                      <span className="font-bold text-slate-900 font-mono">
                        {formatCurrency(liquidoBloco)}
                      </span>
                    </div>
                    {liquidoBloco !== cheioBloco && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">Desconto do cabeçalho:</span>
                        <span className="font-semibold text-rose-700 font-mono">
                          - {formatCurrency(cheioBloco - liquidoBloco)}
                        </span>
                      </div>
                    )}
                  </>
                )
              })()}
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                Carteira de Destino ({blockPayTipo === 'produto' ? 'Materiais' : 'Serviços'})
              </label>
              <select
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
                value={selectedBlockWalletId}
                onChange={(e) => setSelectedBlockWalletId(e.target.value)}
              >
                <option value="">
                  {invoiceForBlockPay?.carteira
                    ? `Padrão da fatura (${wallets.find((w) => w.id === invoiceForBlockPay?.carteira)?.nome || 'Selecionada'})`
                    : 'Nenhuma / Sem carteira definida'}
                </option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.nome} ({w.tipo})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPayBlockModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              disabled={savingBlockPayment}
              onClick={handleConfirmBlockPayment}
            >
              {savingBlockPayment ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              Confirmar Baixa do Bloco
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Seleção de OS para Faturamento */}
      <Dialog open={generateFromOsModalOpen} onOpenChange={setGenerateFromOsModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <Receipt className="h-5 w-5 text-teal-700" />
              Faturar Ordem de Serviço
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Selecione a Ordem de Serviço concluída ou em andamento para importar seus produtos e
              serviços.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">Selecione a Ordem de Serviço *</label>
              <select
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
                value={selectedOsForInvoiceModal?.id || ''}
                onChange={(e) => {
                  const found = osSearchList.find((os) => os.id === e.target.value) || null
                  setSelectedOsForInvoiceModal(found)
                }}
              >
                <option value="">Selecione uma OS da lista...</option>
                {osSearchList.map((os) => (
                  <option key={os.id} value={os.id}>
                    {os.numero} — {os.expand?.cliente?.nome_razao || 'Cliente sem nome'} (Status:{' '}
                    {os.status})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setGenerateFromOsModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-teal-700 hover:bg-teal-800 text-white font-semibold"
              disabled={!selectedOsForInvoiceModal}
              onClick={() => {
                setGenerateFromOsModalOpen(false)
              }}
            >
              Avançar para Escolha de Itens
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Interativo com Seleção de Escopo e Importação de Itens da OS */}
      <GenerateInvoiceFromOsModal
        open={Boolean(selectedOsForInvoiceModal && !generateFromOsModalOpen)}
        onOpenChange={(op) => {
          if (!op) setSelectedOsForInvoiceModal(null)
        }}
        order={selectedOsForInvoiceModal}
        onSuccess={() => {
          setSelectedOsForInvoiceModal(null)
          loadData()
        }}
      />

      {/* Diálogo de Observações da REC (Edição Rápida e Visualização) */}
      <Dialog open={obsModalOpen} onOpenChange={setObsModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900 text-base">
              <MessageSquare className="h-4 w-4 text-teal-700" />
              Observações da REC {invoiceForObs?.numero}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Campo de texto livre para anotações internas, alinhamentos e detalhes operacionais
              desta fatura.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="p-2.5 bg-slate-50 rounded border border-slate-200 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Cliente:</span>
                <span className="font-semibold text-slate-800">
                  {invoiceForObs?.expand?.cliente?.nome_razao || '-'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Valor Total:</span>
                <span className="font-bold text-slate-900 font-mono">
                  {formatCurrency(invoiceForObs?.valor)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">Observações (texto livre):</label>
              <Textarea
                placeholder="Digite aqui as observações desta REC (ex.: Condição combinada, dados para conferência, aviso de entrega)..."
                value={obsText}
                onChange={(e) => setObsText(e.target.value)}
                rows={4}
                className="text-xs min-h-[90px] leading-relaxed resize-y"
              />
              <p className="text-[11px] text-slate-400">
                Não afeta valores, itens ou status da fatura.
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              disabled={savingObs}
              onClick={() => {
                setObsModalOpen(false)
                setInvoiceForObs(null)
              }}
            >
              Cancelar
            </Button>
            <Button
              className="bg-teal-700 hover:bg-teal-800 text-white font-semibold"
              disabled={savingObs}
              onClick={handleSaveObs}
            >
              {savingObs ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
              Salvar Observação
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        {' '}
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 text-xs text-slate-600">
            <p>
              Deseja excluir esta fatura{' '}
              {targetInvoiceForDelete?.numero ? `(${targetInvoiceForDelete.numero})` : ''} e seus
              itens fiscais vinculados?
            </p>
            {childCountForDelete > 0 && (
              <div className="p-2.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] leading-relaxed">
                <strong>Atenção:</strong> Esta é uma fatura-mãe com{' '}
                <strong>{childCountForDelete} parcela(s)/filha(s)</strong> vinculadas. A exclusão
                removerá todas as parcelas não-pagas em cascata. Caso alguma parcela já tenha
                pagamento registrado, a exclusão será bloqueada com segurança.
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Inconsistências da Pré-Emissão Unificada (Regra 3) */}
      <Dialog
        open={inconsistenciasModalOpen}
        onOpenChange={(open) => {
          if (!open) {
            setInconsistenciasModalOpen(false)
            setInconsistenciasList([])
          }
        }}
      >
        <DialogContent className="max-w-lg w-[95vw] p-4 sm:p-6 bg-white">
          <DialogHeader className="text-left space-y-1.5">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-full bg-rose-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
              </div>
              <div>
                <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                  Pendências Fiscais na Fatura {inconsistenciasInvoiceNum}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  Todas as inconsistências abaixo foram validadas antes do disparo e nenhuma nota
                  foi emitida.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="py-2 space-y-3">
            <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-3 sm:p-3.5 space-y-2">
              <p className="text-xs font-semibold text-rose-900">
                Corrija os {inconsistenciasList.length} ponto(s) cadastrais abaixo para liberar a
                emissão:
              </p>
              <ul className="space-y-1.5 max-h-60 sm:max-h-72 overflow-y-auto pr-1 text-xs text-rose-800 divide-y divide-rose-200/60">
                {inconsistenciasList.map((inc, i) => (
                  <li key={i} className="pt-1.5 first:pt-0 flex items-start gap-2">
                    <span className="font-bold text-rose-700 shrink-0 select-none">•</span>
                    <span className="leading-snug break-words">{inc}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-600 leading-relaxed">
              <strong className="text-slate-800">Dica:</strong> Edite o cadastro do cliente
              (endereço, CEP, UF, IE ou IBGE) ou os itens da fatura (NCM de 8 dígitos, CFOP
              interestadual 6xxx) antes de tentar nova emissão.
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              className="w-full sm:w-auto bg-slate-900 hover:bg-slate-800 text-white"
              onClick={() => setInconsistenciasModalOpen(false)}
            >
              Entendido, vou corrigir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Envio MANUAL da nota (PDF anexo por e-mail / WhatsApp users' own) */}
      {invoiceForSend && (
        <EnviarNotaDialog
          open={sendModalOpen}
          onOpenChange={(open) => {
            setSendModalOpen(open)
            if (!open) setInvoiceForSend(null)
          }}
          invoice={invoiceForSend}
          onEnviado={loadData}
        />
      )}

      {/* DEVOLUÇÃO/ESTORNO NF-e (finalidade 4) — rota backend /backend/v1/fiscal/devolucao;
          pré-grava Rascunho + status_produto Pendente, envia à Focus e estorna financeiro/estoque.
          Os itens são buscados sob demanda dentro do próprio modal (invoice_items da fatura). */}
      {invoiceForDevolucao && (
        <EmitirDevolucaoModal
          open={devolucaoModalOpen}
          onOpenChange={(open) => {
            setDevolucaoModalOpen(open)
            if (!open) setInvoiceForDevolucao(null)
          }}
          invoice={invoiceForDevolucao}
          onDevolucaoAutorizada={() => loadData()}
        />
      )}

      {/* NFS-e SUBSTITUTIVA (Padrão Nacional, tpAtoDPS=4) — rota backend
          /backend/v1/fiscal/nfse/substitutiva; o retorno (ok/erro) é exibido no próprio modal */}
      {invoiceForSubstitutiva && (
        <EmitirSubstitutivaModal
          open={substitutivaModalOpen}
          onOpenChange={(open) => {
            setSubstitutivaModalOpen(open)
            if (!open) setInvoiceForSubstitutiva(null)
          }}
          invoice={invoiceForSubstitutiva}
          onSucesso={() => loadData()}
        />
      )}

      {/* Bulk Delete Dialog */}
      <Dialog
        open={bulkDeleteModalOpen}
        onOpenChange={(open) => {
          if (!open && !bulkDeleting) {
            setBulkDeleteModalOpen(false)
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão em Massa</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {bulkDeleteTargets.length} fatura{bulkDeleteTargets.length > 1 ? 's' : ''} será
              {bulkDeleteTargets.length > 1 ? 'ão' : ''} excluída
              {bulkDeleteTargets.length > 1 ? 's' : ''} definitivamente do banco de dados, junto com
              os itens fiscais vinculados.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-1 text-xs">
            <div className="max-h-48 overflow-y-auto rounded border border-slate-200 divide-y divide-slate-100">
              {bulkDeleteTargets.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between gap-2 px-2.5 py-2">
                  <span className="font-mono font-semibold text-teal-900 shrink-0">
                    {inv.numero}
                  </span>
                  <span className="text-slate-500 truncate">
                    {inv.expand?.cliente?.nome_razao || '-'}
                  </span>
                  <span className="font-semibold text-slate-800 shrink-0 tabular-nums">
                    {formatCurrency(inv.valor)}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-start gap-2 rounded border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>
                A exclusão é irreversível. Faturas Emitidas ou com nota autorizada no provedor
                fiscal não podem ser excluídas em massa.
              </span>
            </div>

            {bulkDeleting && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-slate-600">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>
                    Excluindo {bulkDeleteProgress.done} de {bulkDeleteProgress.total}...
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full bg-rose-600 transition-all"
                    style={{
                      width: `${bulkDeleteProgress.total > 0 ? (bulkDeleteProgress.done / bulkDeleteProgress.total) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setBulkDeleteModalOpen(false)}
              disabled={bulkDeleting}
            >
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleConfirmBulkDelete} disabled={bulkDeleting}>
              {bulkDeleting ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
              ) : (
                <Trash2 className="h-4 w-4 mr-1.5" />
              )}
              Excluir {bulkDeleteTargets.length} fatura{bulkDeleteTargets.length > 1 ? 's' : ''}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Prévia de conferência da nota (v0.0.930): abre antes de QUALQUER transmissão.
          'Voltar para corrigir' fecha sem emitir; 'Confirmar e Emitir' dispara o
          fluxo original (handleEmitirConfirmado) exatamente como antes. */}
      <PreviaConferenciaNotaModal
        open={Boolean(previaConferencia)}
        onOpenChange={(o) => {
          if (!o) setPreviaConferencia(null)
        }}
        invoice={previaConferencia?.invoice ?? null}
        targetTipo={previaConferencia?.targetTipo ?? 'ambos'}
        onConfirmarEmitir={async () => {
          const alvo = previaConferencia
          setPreviaConferencia(null)
          if (alvo) {
            await handleEmitirConfirmado(
              alvo.invoice,
              alvo.targetTipo === 'substitutiva' ? undefined : alvo.targetTipo,
            )
          }
        }}
      />
    </div>
  )
}
