import React from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Save, GitBranch, AlertCircle, History, Archive, CopyCheck, ArrowRight } from 'lucide-react'
import { formatProposalNumberDisplay } from '@/services/proposalNumberService'

interface SaveVersionConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentVersion: string
  nextVersion: string
  proposalNumber: string
  onSaveKeepVersion?: () => void
  onSaveNewVersion: () => void
  saving?: boolean
  onOpenHistory?: () => void
  /**
   * Quando variationOnly for true, o diálogo é exclusivo para confirmar a criação da Nova Variação
   * preservando a versão atual intacta como proposta-irmã viva (sem opção de manter/sobrescrever).
   */
  variationOnly?: boolean
}

export function SaveVersionConfirmDialog({
  open,
  onOpenChange,
  currentVersion,
  nextVersion,
  proposalNumber,
  onSaveKeepVersion,
  onSaveNewVersion,
  saving = false,
  onOpenHistory,
  variationOnly = false,
}: SaveVersionConfirmDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base text-slate-900">
            <GitBranch className="h-4 w-4 text-teal-600" />
            {variationOnly
              ? `Criar Nova Variação (ver ${nextVersion})?`
              : 'Como deseja salvar as alterações?'}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {variationOnly
              ? `Deseja criar a variação ver ${nextVersion} preservando a versão atual (${currentVersion}) intacta como proposta-irmã autônoma?`
              : 'Esta proposta já foi gravada anteriormente. Escolha se deseja sobrescrever a versão atual ou registrar uma nova versão no histórico do documento.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2 text-xs">
          {/* Card Principal: Nova Variação / Nova Versão com fluxo explícito em dois passos */}
          <div
            onClick={!saving ? onSaveNewVersion : undefined}
            className="group p-3.5 rounded-lg border-2 border-teal-600/70 hover:border-teal-600 bg-teal-50/50 hover:bg-teal-50/80 transition-all cursor-pointer relative"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="h-8 w-8 rounded-full bg-teal-600 text-white flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 shadow-xs">
                  <GitBranch className="h-4 w-4" />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-bold text-slate-900 text-xs">
                      {variationOnly ? 'Criar variação independente' : 'Salvar e gerar nova versão'}
                    </h4>
                    <span className="bg-teal-600 text-white text-[10px] px-1.5 py-0.2 rounded font-mono font-bold shadow-2xs">
                      ver {nextVersion}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-600 leading-snug">
                    Mantém o mesmo número ({formatProposalNumberDisplay(proposalNumber)}), preserva
                    a <strong className="font-mono text-slate-800">ver {currentVersion}</strong>{' '}
                    intacta na listagem e gera a{' '}
                    <strong className="font-mono text-teal-700">ver {nextVersion}</strong> como novo
                    documento autônomo.
                  </p>

                  {/* Fluxo Passo 1 e Passo 2 solicitado pelo usuário */}
                  <div className="mt-2 pt-2 border-t border-teal-200/80 space-y-1.5 bg-white/70 p-2.5 rounded-md border text-[11px]">
                    <div className="flex items-start gap-1.5 text-slate-700">
                      <Archive className="h-3.5 w-3.5 text-teal-700 shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-teal-900">Passo 1:</strong> A versão atual{' '}
                        <span className="font-mono font-semibold">ver {currentVersion}</span>{' '}
                        permanece 100% preservada, viva e editável na sua listagem e no{' '}
                        <strong className="text-teal-900">Hall de Versões</strong>.
                      </div>
                    </div>
                    <div className="flex items-start gap-1.5 text-slate-700">
                      <CopyCheck className="h-3.5 w-3.5 text-teal-700 shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-teal-900">Passo 2:</strong> O sistema gera a{' '}
                        <span className="font-mono font-semibold text-teal-800">
                          ver {nextVersion}
                        </span>{' '}
                        como nova proposta independente com seus próprios itens e orçamento
                        vinculados.
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-3 pt-2 border-t border-teal-200/60 flex items-center justify-between text-[10px] text-teal-800">
              <span className="flex items-center gap-1 font-medium">
                <History className="h-3 w-3 text-teal-700" /> Ideal para revisões, opções
                alternativas ou contrapropostas
              </span>
              <Button
                type="button"
                size="sm"
                disabled={saving}
                className="h-7 text-xs bg-teal-700 hover:bg-teal-800 text-white font-medium shadow-xs"
                onClick={(e) => {
                  e.stopPropagation()
                  onSaveNewVersion()
                }}
              >
                Gerar ver {nextVersion}
                <ArrowRight className="ml-1 h-3 w-3" />
              </Button>
            </div>
          </div>

          {/* Card Opção 2: Manter Versão Atual (oculto se variationOnly for true) */}
          {!variationOnly && onSaveKeepVersion && (
            <div
              onClick={!saving ? onSaveKeepVersion : undefined}
              className="group p-3 rounded-lg border border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50 transition-all cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs shrink-0">
                    <Save className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                      Apenas salvar
                      <span className="bg-slate-100 border border-slate-200 text-slate-700 text-[10px] px-1.5 py-0.2 rounded font-mono">
                        manter ver {currentVersion}
                      </span>
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      Atualiza o documento no banco sem alterar a numeração da versão.
                    </p>
                  </div>
                </div>
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
                <span className="flex items-center gap-1">
                  <AlertCircle className="h-3 w-3 text-slate-400" /> Ideal para correção rápida de
                  erros de digitação
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  className="h-7 text-xs border-slate-300 text-slate-700"
                  onClick={(e) => {
                    e.stopPropagation()
                    onSaveKeepVersion()
                  }}
                >
                  Manter ver {currentVersion}
                </Button>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="border-t border-slate-100 pt-3 flex items-center justify-between">
          {onOpenHistory ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                onOpenChange(false)
                onOpenHistory()
              }}
              className="text-xs text-teal-800 border-teal-200 hover:bg-teal-50"
            >
              <History className="mr-1.5 h-3.5 w-3.5" />
              Abrir Hall de Versões
            </Button>
          ) : (
            <div />
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={saving}
            className="text-xs text-slate-500"
          >
            Voltar e continuar editando
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
