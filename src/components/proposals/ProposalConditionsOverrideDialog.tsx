import { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { AlertCircle, Sliders, CheckCircle2, ArrowRight } from 'lucide-react'
import { PriceTableModel, StatusAprovacaoCondicoes } from '@/types/erp'

export interface ProposalConditionsOverrideDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  tables: PriceTableModel[]
  currentTable?: PriceTableModel | null
  currentTableId?: string
  currentServicosPercent?: number
  currentProdutosPercent?: number
  currentServicosAdj?: number
  currentProdutosAdj?: number
  isConsultorUser?: boolean
  isGestor?: boolean
  statusAprovacao?: StatusAprovacaoCondicoes
  detalhesSolicitacao?: any
  contrapropostaJson?: any
  onResponderContraproposta?: (
    acao: 'aceitar' | 'recusar',
    novaJustificativa?: string,
  ) => Promise<void> | void
  onApplyOverride: (data: {
    tabela_preco_id?: string
    tabela_preco_nome?: string
    ajuste_servicos_percentual: number
    ajuste_produtos_percentual: number
    status_aprovacao_condicoes?: StatusAprovacaoCondicoes
    solicitante_aprovacao_id?: string
    solicitante_aprovacao_nome?: string
    data_solicitacao_aprovacao?: string
    detalhes_solicitacao_condicoes?: any
    tabelaId?: string
    tabelaNome?: string
    ajusteServicos?: number
    ajusteProdutos?: number
    motivo?: string
    solicitarAprovacao?: boolean
  }) => void
}

export function ProposalConditionsOverrideDialog({
  open,
  onOpenChange,
  tables,
  currentTable,
  currentTableId,
  currentServicosPercent,
  currentProdutosPercent,
  currentServicosAdj,
  currentProdutosAdj,
  isConsultorUser,
  isGestor,
  statusAprovacao,
  detalhesSolicitacao,
  contrapropostaJson,
  onResponderContraproposta,
  onApplyOverride,
}: ProposalConditionsOverrideDialogProps) {
  const [selectedTableId, setSelectedTableId] = useState<string>('')
  const [servicosAdj, setServicosAdj] = useState<number>(0)
  const [produtosAdj, setProdutosAdj] = useState<number>(0)
  const [motivo, setMotivo] = useState<string>('')

  const effectiveServicos = currentServicosPercent ?? currentServicosAdj ?? 0
  const effectiveProdutos = currentProdutosPercent ?? currentProdutosAdj ?? 0
  const effectiveTableId = currentTableId || currentTable?.id || ''
  const isConsultor = isConsultorUser ?? !isGestor

  useEffect(() => {
    if (open) {
      setSelectedTableId(effectiveTableId)
      setServicosAdj(effectiveServicos)
      setProdutosAdj(effectiveProdutos)
      setMotivo('')
    }
  }, [open, effectiveTableId, effectiveServicos, effectiveProdutos])

  const handleSelectTable = (tblId: string) => {
    setSelectedTableId(tblId)
    const tbl = tables.find((t) => t.id === tblId)
    if (tbl) {
      setServicosAdj(Number(tbl.percentual_servicos) || 0)
      setProdutosAdj(Number(tbl.percentual_produtos) || 0)
    }
  }

  const handleConfirm = () => {
    const tbl = tables.find((t) => t.id === selectedTableId) || currentTable
    const tId = tbl?.id || ''
    const tNome = tbl?.nome || 'Personalizada'
    const sAdj = Number(servicosAdj) || 0
    const pAdj = Number(produtosAdj) || 0
    const m = motivo.trim()

    onApplyOverride({
      tabela_preco_id: tId,
      tabela_preco_nome: tNome,
      ajuste_servicos_percentual: sAdj,
      ajuste_produtos_percentual: pAdj,
      status_aprovacao_condicoes: isGestor ? 'aprovado' : 'pendente',
      data_solicitacao_aprovacao: new Date().toISOString(),
      detalhes_solicitacao_condicoes: {
        tabela_solicitada_id: tId,
        tabela_solicitada_nome: tNome,
        ajuste_servicos_solicitado: sAdj,
        ajuste_produtos_solicitado: pAdj,
        motivo_solicitacao: m,
      },
      tabelaId: tId,
      tabelaNome: tNome,
      ajusteServicos: sAdj,
      ajusteProdutos: pAdj,
      motivo: m,
      solicitarAprovacao: isConsultor,
    })
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base font-bold flex items-center gap-2">
            <Sliders className="h-5 w-5 text-blue-700" />
            Condições Comerciais Pontuais da Proposta
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Altere a tabela de preço ou defina percentuais específicos para esta proposta conforme
            tratativas comerciais.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          {/* AVISO DE POLÍTICA DE COMISSÃO & APROVAÇÃO */}
          {isConsultor && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <strong>Atenção (Política de Comissão):</strong>
                <p className="mt-0.5 text-amber-800 leading-relaxed">
                  Por seu perfil de Consultor/Executivo, toda alteração pontual de condições exige{' '}
                  <strong>aprovação prévia de um gestor</strong> antes de a proposta poder ser
                  compartilhada ou enviada por e-mail.
                </p>
              </div>
            </div>
          )}

          {/* SELEÇÃO DA TABELA (OVERRIDE PONTUAL DE TABELA) */}
          <div className="space-y-1.5 bg-slate-50 p-3 rounded-lg border border-slate-200">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-bold text-slate-900">
                Alterar Tabela de Preço Pontualmente
              </Label>
              <span className="text-[10px] text-slate-500">
                Base estipulada pelo tipo de cliente
              </span>
            </div>
            <select
              value={selectedTableId}
              onChange={(e) => handleSelectTable(e.target.value)}
              className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-semibold shadow-xs focus:ring-2 focus:ring-blue-700"
            >
              <option value="">(Tabela Oficial Padrão)</option>
              {tables.map((t) => {
                const sPerc = Number(t.percentual_servicos) || 0
                const pPerc = Number(t.percentual_produtos) || 0
                return (
                  <option key={t.id} value={t.id}>
                    {t.nome} — [Serviços: {sPerc > 0 ? `+${sPerc}%` : `${sPerc}%`} | Produtos:{' '}
                    {pPerc > 0 ? `+${pPerc}%` : `${pPerc}%`}]
                  </option>
                )
              })}
            </select>
            {selectedTableId &&
              (() => {
                const tbl = tables.find((t) => t.id === selectedTableId)
                return tbl?.descricao ? (
                  <p className="text-[11px] text-slate-600 italic mt-1">{tbl.descricao}</p>
                ) : null
              })()}
          </div>

          {/* PERCENTUAIS DE AJUSTE */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Ajuste em Serviços (%)</Label>
              <div className="relative">
                <Input
                  type="number"
                  step="0.1"
                  value={servicosAdj}
                  onChange={(e) => setServicosAdj(parseFloat(e.target.value) || 0)}
                  className="h-9 text-xs font-mono font-bold pr-6"
                />
                <span className="absolute right-2 top-2 text-xs font-bold text-slate-400 pointer-events-none">
                  %
                </span>
              </div>
              <span className="text-[10px] text-slate-400 block">Negativo = Desconto</span>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Ajuste em Produtos (%)</Label>
              <div className="relative">
                <Input
                  type="number"
                  step="0.1"
                  value={produtosAdj}
                  onChange={(e) => setProdutosAdj(parseFloat(e.target.value) || 0)}
                  className="h-9 text-xs font-mono font-bold pr-6"
                />
                <span className="absolute right-2 top-2 text-xs font-bold text-slate-400 pointer-events-none">
                  %
                </span>
              </div>
              <span className="text-[10px] text-slate-400 block">Positivo = Acréscimo</span>
            </div>
          </div>

          {/* MOTIVO / JUSTIFICATIVA DA TRATATIVA */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700">
              Justificativa Comercial / Política de Comissão {isConsultor && '*'}
            </Label>
            <Textarea
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Descreva o contexto comercial da negociação (ex: cliente estratégico com volume anual garantido)..."
              className="text-xs min-h-[70px]"
              required={isConsultor}
            />
          </div>
        </div>

        <DialogFooter className="pt-3 border-t border-slate-100">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleConfirm}
            disabled={Boolean(isConsultor && !motivo.trim())}
            className="text-xs bg-blue-900 hover:bg-blue-800 text-white font-semibold"
          >
            {isConsultor ? 'Solicitar Aprovação de Condições' : 'Aplicar Condições'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
export default ProposalConditionsOverrideDialog
