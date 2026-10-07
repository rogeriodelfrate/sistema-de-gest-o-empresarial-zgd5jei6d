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
import { Save, GitBranch, AlertCircle, History } from 'lucide-react'
import { formatProposalNumberDisplay } from '@/services/proposalNumberService'

interface SaveVersionConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentVersion: string
  nextVersion: string
  proposalNumber: string
  onSaveKeepVersion: () => void
  onSaveNewVersion: () => void
  saving?: boolean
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
}: SaveVersionConfirmDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base text-slate-900">
            <GitBranch className="h-4 w-4 text-teal-600" />
            Como deseja salvar as alterações?
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Esta proposta já foi gravada anteriormente. Escolha se deseja sobrescrever a versão
            atual ou registrar uma nova versão no histórico do documento.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2 text-xs">
          {/* Card Opção 1: Nova Versão */}
          <div
            onClick={!saving ? onSaveNewVersion : undefined}
            className="group p-3.5 rounded-lg border-2 border-teal-600/60 hover:border-teal-600 bg-teal-50/40 hover:bg-teal-50/70 transition-all cursor-pointer"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="h-7 w-7 rounded-full bg-teal-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  <GitBranch className="h-3.5 w-3.5" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                    Salvar e gerar nova versão
                    <span className="bg-teal-100 border border-teal-300 text-teal-900 text-[10px] px-1.5 py-0.2 rounded font-mono font-semibold">
                      ver {nextVersion}
                    </span>
                  </h4>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                    Mantém o mesmo número ({formatProposalNumberDisplay(proposalNumber)}), avança a
                    versão de{' '}
                    <strong className="font-mono text-slate-800">ver {currentVersion}</strong> para{' '}
                    <strong className="font-mono text-teal-700">ver {nextVersion}</strong> e
                    preserva o registro histórico.
                  </p>
                </div>
              </div>
            </div>
            <div className="mt-2 pt-2 border-t border-teal-200/60 flex items-center justify-between text-[10px] text-teal-800">
              <span className="flex items-center gap-1 font-medium">
                <History className="h-3 w-3" /> Recomendado para adequações ou revisões de clientes
              </span>
              <Button
                type="button"
                size="sm"
                disabled={saving}
                className="h-7 text-xs bg-teal-700 hover:bg-teal-800 text-white font-medium"
                onClick={(e) => {
                  e.stopPropagation()
                  onSaveNewVersion()
                }}
              >
                Gerar ver {nextVersion}
              </Button>
            </div>
          </div>

          {/* Card Opção 2: Manter Versão Atual */}
          <div
            onClick={!saving ? onSaveKeepVersion : undefined}
            className="group p-3.5 rounded-lg border border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50 transition-all cursor-pointer"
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
                <AlertCircle className="h-3 w-3 text-slate-400" /> Ideal para correção de erros de
                digitação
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
        </div>

        <DialogFooter className="border-t border-slate-100 pt-3">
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
