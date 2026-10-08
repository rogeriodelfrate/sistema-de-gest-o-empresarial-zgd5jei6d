import React, { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  History,
  Eye,
  RotateCcw,
  Loader2,
  Calendar,
  DollarSign,
  User,
  FileText,
  AlertCircle,
  GitBranch,
} from 'lucide-react'
import { ProposalModel, ProposalVersionRecord, CustomerModel } from '@/types/erp'
import { formatProposalNumberDisplay } from '@/services/proposalNumberService'
import { formatCurrency, formatDateTime } from '@/lib/formatters'
import { listProposalVersions, restoreProposalVersion } from '@/services/proposalVersionService'
import DocumentPreviewDialog from '@/components/documents/DocumentPreviewDialog'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'

interface ProposalVersionHistoryDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  proposal: ProposalModel | null
  customers: CustomerModel[]
  onVersionRestored?: (newProposal: ProposalModel) => void
}

export function ProposalVersionHistoryDialog({
  open,
  onOpenChange,
  proposal,
  customers,
  onVersionRestored,
}: ProposalVersionHistoryDialogProps) {
  const [loading, setLoading] = useState(false)
  const [versions, setVersions] = useState<ProposalVersionRecord[]>([])
  const [selectedVersionForPreview, setSelectedVersionForPreview] =
    useState<ProposalVersionRecord | null>(null)
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(null)

  const { toast } = useToast()
  const { user } = useAuth()

  useEffect(() => {
    if (open && proposal?.id) {
      loadVersions()
    } else {
      setVersions([])
      setSelectedVersionForPreview(null)
    }
  }, [open, proposal?.id])

  const loadVersions = async () => {
    if (!proposal?.id) return
    setLoading(true)
    try {
      const list = await listProposalVersions(proposal.id)
      setVersions(list)
    } catch (err) {
      console.error('Erro ao carregar histórico de versões:', err)
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar as versões da proposta.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  const handleRestore = async (verRec: ProposalVersionRecord) => {
    if (!proposal) return
    const isCurrent = verRec.versao === (proposal.versao || '1.0')
    if (isCurrent) {
      toast({
        title: 'Versão atual',
        description: 'Esta já é a versão atual da proposta comercial.',
      })
      return
    }

    const confirmRestore = window.confirm(
      `Deseja restaurar a versão ${verRec.versao}? Uma nova versão com este conteúdo será criada para preservar o histórico.`,
    )
    if (!confirmRestore) return

    setRestoringVersionId(verRec.id)
    try {
      const result = await restoreProposalVersion({
        currentProposal: proposal,
        sourceVersionRecord: verRec,
        userId: user?.id,
        userName: user?.name || user?.email,
      })

      toast({
        title: `Versão ${result.newVersion} gerada com sucesso!`,
        description: `O conteúdo da versão ${verRec.versao} foi restaurado como uma nova versão. A versão anterior foi mantida intacta.`,
      })

      if (onVersionRestored) {
        onVersionRestored(result.newProposal)
      }
      onOpenChange(false)
    } catch (err: any) {
      console.error('Erro ao restaurar versão:', err)
      toast({
        title: 'Erro ao restaurar',
        description: err?.message || 'Falha ao restaurar a versão selecionada.',
        variant: 'destructive',
      })
    } finally {
      setRestoringVersionId(null)
    }
  }

  if (!proposal) return null

  // Cliente da proposta
  const clientObj =
    customers.find((c) => c.id === proposal.cliente) || proposal.expand?.cliente || null

  // Converter snapshot da versão para prévia
  const previewProposalModel: ProposalModel | null = selectedVersionForPreview
    ? ({
        ...proposal,
        numero: selectedVersionForPreview.numero || proposal.numero,
        versao: selectedVersionForPreview.versao,
        descricao: selectedVersionForPreview.snapshot_proposta?.descricao ?? proposal.descricao,
        valor:
          selectedVersionForPreview.valor_total ??
          selectedVersionForPreview.snapshot_proposta?.valor ??
          proposal.valor,
        contato_aos_cuidados:
          selectedVersionForPreview.snapshot_proposta?.contato_aos_cuidados ??
          proposal.contato_aos_cuidados,
        observacoes_padrao_texto:
          selectedVersionForPreview.snapshot_proposta?.observacoes_padrao_texto ??
          proposal.observacoes_padrao_texto,
        meios_pagamento:
          selectedVersionForPreview.snapshot_proposta?.meios_pagamento ?? proposal.meios_pagamento,
        forma_pagamento_tipo:
          selectedVersionForPreview.snapshot_proposta?.forma_pagamento_tipo ??
          proposal.forma_pagamento_tipo,
        forma_pagamento_detalhe:
          selectedVersionForPreview.snapshot_proposta?.forma_pagamento_detalhe ??
          proposal.forma_pagamento_detalhe,
        condicoes_garantia_texto:
          selectedVersionForPreview.snapshot_proposta?.condicoes_garantia_texto ??
          proposal.condicoes_garantia_texto,
        prazo_execucao:
          selectedVersionForPreview.snapshot_proposta?.prazo_execucao ?? proposal.prazo_execucao,
        ocultar_valores_servicos:
          selectedVersionForPreview.snapshot_proposta?.ocultar_valores_servicos ??
          proposal.ocultar_valores_servicos,
      } as ProposalModel)
    : null

  const previewItems = selectedVersionForPreview
    ? (selectedVersionForPreview.snapshot_itens || []).map((it: any) => ({
        id: it.id || Math.random().toString(),
        collectionId: 'quote_items',
        collectionName: 'quote_items',
        created: '',
        updated: '',
        orcamento: it.orcamento || '',
        ambiente: it.ambiente || 'Geral',
        grupo_nome: it.grupo_nome || it.sistema_nome || 'Geral',
        sistema_id: it.sistema_id,
        sistema_nome: it.sistema_nome || it.grupo_nome || '',
        produto: it.produto,
        nome_item: it.nome_item || '',
        quantidade: it.quantidade || 1,
        preco_unitario: it.preco_unitario || 0,
        desconto_percentual: it.desconto_percentual || 0,
        subtotal: it.subtotal || 0,
        tipo_item: it.tipo_item || 'produto',
      }))
    : []

  const currentVersionNum = proposal.versao || '1.0'

  // Combina lista do banco com histórico resumido da proposta se houver registros legados
  const historyListFromProp = Array.isArray(proposal.historico_versoes)
    ? proposal.historico_versoes
    : []

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[700px] max-h-[85vh] flex flex-col p-0">
          <DialogHeader className="p-5 pb-3 border-b border-slate-100">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 flex items-center justify-center">
                  <History className="h-4 w-4" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                    Hall de Versões da Proposta{' '}
                    <span className="font-mono text-teal-800">
                      {formatProposalNumberDisplay(proposal.numero)}
                    </span>
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 mt-0.5">
                    Cliente: {clientObj?.nome_razao || '-'} · Versão ativa no momento:{' '}
                    <strong className="text-slate-800 font-mono">ver {currentVersionNum}</strong>
                  </DialogDescription>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge
                  variant="outline"
                  className="border-teal-300 bg-teal-50 text-teal-900 text-xs font-semibold"
                >
                  {versions.length > 0 ? `${versions.length} versões no Hall` : 'Versão 1.0'}
                </Badge>
              </div>
            </div>
          </DialogHeader>

          <div className="p-5 overflow-y-auto space-y-3 flex-1">
            {/* Banner explicativo do Hall de Versões com os 2 passos solicitados */}
            <div className="bg-teal-50/70 border border-teal-200 rounded-lg p-3 text-xs text-slate-700 flex items-start gap-2.5">
              <GitBranch className="h-4 w-4 text-teal-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-teal-950">
                  Hall de Versões Imutáveis & Duplicação Segura
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Cada versão listada abaixo é um snapshot completo (itens, quantidades, ambientes e
                  valores). Ao criar uma nova versão, a anterior fica salva e intacta aqui no Hall,
                  e a proposta avança para uma cópia independente com o mesmo número (
                  {formatProposalNumberDisplay(proposal.numero)}).
                </p>
              </div>
            </div>

            {loading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-6 w-6 animate-spin text-teal-700" />
                <span>Carregando histórico de versões...</span>
              </div>
            ) : versions.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 space-y-2">
                <AlertCircle className="h-6 w-6 mx-auto text-slate-400" />
                <p className="font-medium text-slate-700">
                  Nenhum snapshot detalhado encontrado para esta proposta.
                </p>
                {historyListFromProp.length > 0 && (
                  <div className="mt-3 text-left border border-slate-200 rounded-md p-3 bg-white space-y-2">
                    <p className="text-[11px] font-semibold text-slate-700">
                      Histórico registrado na proposta:
                    </p>
                    <ul className="space-y-1 text-[11px]">
                      {historyListFromProp.map((h, i) => (
                        <li key={i} className="flex justify-between border-b border-slate-100 py-1">
                          <span className="font-mono font-bold text-teal-800">ver {h.versao}</span>
                          <span className="text-slate-500">{h.descricao_resumo || '-'}</span>
                          <span className="font-semibold text-slate-800">
                            {formatCurrency(h.valor || 0)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Se há entradas no historico_versoes que não possuem snapshot completo em proposal_versions, avisar */}
                {historyListFromProp.some((h) => !versions.some((v) => v.versao === h.versao)) && (
                  <div className="border border-amber-200 bg-amber-50/70 rounded-md p-2.5 text-[11px] text-amber-900 flex items-start gap-2">
                    <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold">Histórico de revisões registrado:</span>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {historyListFromProp.map((h, idx) => {
                          const hasSnap = versions.some((v) => v.versao === h.versao)
                          return (
                            <span
                              key={idx}
                              className={`px-1.5 py-0.5 rounded font-mono text-[10px] border ${
                                hasSnap
                                  ? 'bg-emerald-100/70 border-emerald-300 text-emerald-900'
                                  : 'bg-amber-100 border-amber-300 text-amber-900'
                              }`}
                            >
                              ver {h.versao} {hasSnap ? '✓' : '(registro)'}
                            </span>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                )}
                <div className="space-y-2.5">
                  {versions.map((ver) => {
                    const isCurrent = ver.versao === currentVersionNum
                    const itemCount = Array.isArray(ver.snapshot_itens)
                      ? ver.snapshot_itens.length
                      : 0
                    const creatorName =
                      ver.expand?.criado_por?.name || ver.expand?.criado_por?.email

                    return (
                      <div
                        key={ver.id}
                        className={`p-3.5 rounded-lg border transition-all ${
                          isCurrent
                            ? 'border-teal-500 bg-teal-50/40 shadow-xs ring-1 ring-teal-500/20'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-teal-100 text-teal-900 border border-teal-300">
                                ver {ver.versao}
                              </span>
                              {isCurrent && (
                                <Badge className="bg-teal-700 hover:bg-teal-700 text-white text-[10px] h-5">
                                  Versão Atual
                                </Badge>
                              )}
                              <span className="font-bold text-xs text-slate-900">
                                {formatCurrency(
                                  ver.valor_total ?? ver.snapshot_proposta?.valor ?? 0,
                                )}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                              <span className="flex items-center gap-1">
                                <Calendar className="h-3 w-3 text-slate-400" />
                                {formatDateTime(ver.created)}
                              </span>
                              {creatorName && (
                                <span className="flex items-center gap-1">
                                  <User className="h-3 w-3 text-slate-400" />
                                  {creatorName}
                                </span>
                              )}
                              <span className="flex items-center gap-1">
                                <FileText className="h-3 w-3 text-slate-400" />
                                {itemCount} {itemCount === 1 ? 'item' : 'itens'}
                              </span>
                            </div>

                            {ver.observacao_versao && (
                              <p className="text-[11px] text-slate-600 italic">
                                &ldquo;{ver.observacao_versao}&rdquo;
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 self-end sm:self-center">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setSelectedVersionForPreview(ver)}
                              className="h-8 text-xs border-slate-300 text-slate-700 hover:bg-slate-100 shadow-2xs"
                              title="Visualizar documento desta versão em tela cheia (somente leitura / impressão PDF)"
                            >
                              <Eye className="mr-1.5 h-3.5 w-3.5 text-slate-600" />
                              Visualizar
                            </Button>

                            {!isCurrent && (
                              <Button
                                type="button"
                                size="sm"
                                disabled={restoringVersionId === ver.id}
                                onClick={() => handleRestore(ver)}
                                className="h-8 text-xs bg-slate-900 hover:bg-slate-800 text-white shadow-2xs font-medium"
                                title="Restaurar criando uma NOVA versão a partir do conteúdo desta versão (preserva histórico)"
                              >
                                {restoringVersionId === ver.id ? (
                                  <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                                ) : (
                                  <RotateCcw className="mr-1.5 h-3.5 w-3.5 text-teal-300" />
                                )}
                                Restaurar Versão
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
          </div>

          <div className="p-3 bg-slate-50 border-t border-slate-100 flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="text-xs"
            >
              Fechar
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal de Prévia / Impressão PDF com os dados exatos da versão selecionada */}
      {selectedVersionForPreview && previewProposalModel && (
        <DocumentPreviewDialog
          open={Boolean(selectedVersionForPreview)}
          onOpenChange={(open) => !open && setSelectedVersionForPreview(null)}
          type="proposta"
          documentNumber={selectedVersionForPreview.numero || proposal.numero}
          title={
            selectedVersionForPreview.snapshot_proposta?.descricao ||
            proposal.descricao ||
            'Proposta Comercial'
          }
          client={clientObj}
          items={previewItems}
          proposal={previewProposalModel}
          customNotes={
            selectedVersionForPreview.snapshot_proposta?.observacoes_padrao_texto ||
            proposal.observacoes_padrao_texto
          }
          customWarranty={
            selectedVersionForPreview.snapshot_proposta?.condicoes_garantia_texto ||
            proposal.condicoes_garantia_texto
          }
          customPayment={
            selectedVersionForPreview.snapshot_proposta?.forma_pagamento_tipo ||
            proposal.forma_pagamento_tipo
          }
          selectedMeiosPagamento={
            selectedVersionForPreview.snapshot_proposta?.meios_pagamento ||
            proposal.meios_pagamento ||
            []
          }
          formaPagamentoTipo={
            selectedVersionForPreview.snapshot_proposta?.forma_pagamento_tipo ||
            proposal.forma_pagamento_tipo
          }
          formaPagamentoDetalhe={
            selectedVersionForPreview.snapshot_proposta?.forma_pagamento_detalhe ||
            proposal.forma_pagamento_detalhe
          }
          contatoAosCuidados={
            selectedVersionForPreview.snapshot_proposta?.contato_aos_cuidados ||
            proposal.contato_aos_cuidados
          }
          prazoExecucao={
            selectedVersionForPreview.snapshot_proposta?.prazo_execucao || proposal.prazo_execucao
          }
          ocultarValoresServicos={
            selectedVersionForPreview.snapshot_proposta?.ocultar_valores_servicos ??
            proposal.ocultar_valores_servicos
          }
        />
      )}
    </>
  )
}
