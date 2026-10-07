import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Share, PlusSquare, Smartphone, CheckCircle2 } from 'lucide-react'

interface IosInstallDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export const IosInstallDialog: React.FC<IosInstallDialogProps> = ({ open, onOpenChange }) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-white border-slate-200">
        <DialogHeader className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="h-10 w-10 rounded-xl bg-[#0F172A] p-2 flex items-center justify-center text-amber-400">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">
                Instalar no iPhone ou iPad
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Acesse o app direto da tela inicial em modo tela cheia
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs text-slate-700">
          <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="h-7 w-7 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
              1
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-slate-900">Abra no Safari e toque em Compartilhar</p>
              <p className="text-slate-500 flex items-center gap-1.5 flex-wrap">
                Toque no botão <Share className="h-3.5 w-3.5 text-blue-600 inline" /> na barra
                inferior do Safari.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="h-7 w-7 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
              2
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-slate-900">Selecione "Adicionar à Tela de Início"</p>
              <p className="text-slate-500 flex items-center gap-1.5 flex-wrap">
                Role para baixo no menu e toque em{' '}
                <span className="font-semibold text-slate-800 inline-flex items-center gap-1">
                  <PlusSquare className="h-3.5 w-3.5 text-slate-600" /> Adicionar à Tela de Início
                </span>
                .
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="h-7 w-7 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
              3
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-slate-900">Confirme tocando em "Adicionar"</p>
              <p className="text-slate-500">
                O ícone do <strong>RD Gestão</strong> será criado na sua tela inicial e funcionará
                como um aplicativo nativo.
              </p>
            </div>
          </div>

          <div className="p-2.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-amber-600 shrink-0" />
            <span className="text-[11px]">
              Mesmo endereço, sem ocupar memória da loja e com atualização automática!
            </span>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <Button
            onClick={() => onOpenChange(false)}
            className="bg-slate-900 text-white hover:bg-slate-800 text-xs h-8"
          >
            Entendi
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
