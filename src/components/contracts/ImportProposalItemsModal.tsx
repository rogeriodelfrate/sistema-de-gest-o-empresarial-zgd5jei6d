import React, { useState } from 'react'
import { Download, AlertTriangle, PlusCircle, RefreshCw, Sparkles, Info } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Label } from '@/components/ui/label'

export type ProposalImportMode = 'replace' | 'append'

interface ImportProposalItemsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  propostaNumero?: string
  currentItemsCount: number
  loading?: boolean
  onConfirm: (mode: ProposalImportMode) => Promise<void>
}

export function ImportProposalItemsModal({
  open,
  onOpenChange,
  propostaNumero,
  currentItemsCount,
  loading,
  onConfirm,
}: ImportProposalItemsModalProps) {
  // Se não há itens cadastrados, o padrão é substituir (que simplesmente insere).
  // Se já há itens, o usuário escolhe claramente entre acrescentar ou substituir.
  const [mode, setMode] = useState<ProposalImportMode>(currentItemsCount > 0 ? 'append' : 'replace')

  const handleConfirm = async () => {
    await onConfirm(mode)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-full bg-teal-100 text-teal-800">
              <Download className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold text-slate-900">
                Importar Itens da Proposta
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 mt-0.5">
                {propostaNumero
                  ? `Proposta vinculada: ${propostaNumero}`
                  : 'Importar linhas vinculadas'}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* AVISO IMPORTANTE: ITENS IMPORTADOS ENTRAM COMO INFORMATIVOS */}
          <div className="p-3.5 rounded-lg border border-teal-300 bg-teal-50/80 text-xs text-teal-950 flex items-start gap-2.5 shadow-sm">
            <Info className="h-4 w-4 text-teal-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-teal-900">
                Itens importados ficam como INFORMATIVOS — não entram na nota mensal.
              </p>
              <p className="text-[11px] text-teal-800 leading-relaxed">
                Marque como &quot;Cobrar na mensalidade&quot; os itens que devem faturar todo mês.
              </p>
            </div>
          </div>

          {currentItemsCount > 0 ? (
            <>
              <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/70 text-xs text-amber-900 flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    Este contrato já possui {currentItemsCount} item(ns) cadastrado(s).
                  </p>
                  <p className="text-[11px] text-amber-800">
                    Como você deseja que as linhas da proposta sejam importadas?
                  </p>
                </div>
              </div>

              <RadioGroup
                value={mode}
                onValueChange={(val) => setMode(val as ProposalImportMode)}
                className="space-y-2.5 pt-1"
              >
                {/* Opção 1: Acrescentar / Mesclar */}
                <div
                  className={`p-3 rounded-lg border cursor-pointer transition-all ${
                    mode === 'append'
                      ? 'border-teal-400 bg-teal-50/50 ring-1 ring-teal-300'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                  onClick={() => setMode('append')}
                >
                  <div className="flex items-start gap-3">
                    <RadioGroupItem value="append" id="import-mode-append" className="mt-1" />
                    <div className="flex-1 space-y-1">
                      <div className="flex items-center justify-between">
                        <Label
                          htmlFor="import-mode-append"
                          className="font-semibold text-xs text-slate-900 cursor-pointer flex items-center gap-1.5"
                        >
                          <PlusCircle className="h-3.5 w-3.5 text-teal-700" />
                          Acrescentar aos itens existentes
                        </Label>
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-teal-100 text-teal-800 border-teal-200"
                        >
                          Recomendado
                        </Badge>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Mantém o que você já digitou manualmente. Se houver item idêntico (mesma
                        descrição, valor e códigos fiscais), a quantidade será somada sem criar
                        linha duplicada.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Opção 2: Substituir tudo */}
                <div
                  className={`p-3 rounded-lg border cursor-pointer transition-all ${
                    mode === 'replace'
                      ? 'border-red-400 bg-red-50/40 ring-1 ring-red-300'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                  onClick={() => setMode('replace')}
                >
                  <div className="flex items-start gap-3">
                    <RadioGroupItem value="replace" id="import-mode-replace" className="mt-1" />
                    <div className="flex-1 space-y-1">
                      <Label
                        htmlFor="import-mode-replace"
                        className="font-semibold text-xs text-red-900 cursor-pointer flex items-center gap-1.5"
                      >
                        <RefreshCw className="h-3.5 w-3.5 text-red-700" />
                        Substituir todos os itens atuais
                      </Label>
                      <p className="text-[11px] text-slate-500">
                        Descarta as {currentItemsCount} linha(s) atuais e recria a lista exatamente
                        com os itens e códigos fiscais trazidos da proposta.
                      </p>
                    </div>
                  </div>
                </div>
              </RadioGroup>
            </>
          ) : (
            <div className="p-3.5 rounded-lg border border-teal-200 bg-teal-50/40 text-xs text-teal-900 space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <Sparkles className="h-4 w-4 text-teal-700 shrink-0" />
                Nenhum item cadastrado no momento
              </div>
              <p className="text-[11px] text-slate-600">
                Os itens da proposta vinculada serão carregados com seus respectivos valores, tipos
                (serviço ou material) e códigos fiscais (NCM, CFOP, LC 116 e código municipal).
              </p>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 pt-1 border-t border-teal-100">
                <Info className="h-3 w-3 text-teal-600" />
                Após importar, você poderá adicionar mais itens manualmente ou ajustar quantidades e
                valores livremente.
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={loading}
            className="text-xs"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleConfirm}
            disabled={loading}
            className={`text-xs text-white ${
              mode === 'replace' && currentItemsCount > 0
                ? 'bg-red-700 hover:bg-red-800'
                : 'bg-teal-700 hover:bg-teal-800'
            }`}
          >
            {loading
              ? 'Importando...'
              : mode === 'replace' && currentItemsCount > 0
                ? 'Confirmar e Substituir Itens'
                : 'Importar Itens da Proposta'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
