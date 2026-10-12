import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ShieldCheck, Download, ExternalLink } from 'lucide-react'
import { PrivacyPolicyModel } from '@/types/erp'

interface PrivacyPolicyViewerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  policy: PrivacyPolicyModel | null
}

export const PrivacyPolicyViewerDialog: React.FC<PrivacyPolicyViewerDialogProps> = ({
  open,
  onOpenChange,
  policy,
}) => {
  if (!policy) return null

  const handlePrint = () => {
    const printWindow = window.open('', '_blank')
    if (!printWindow) return
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${policy.titulo} - v${policy.versao}</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; line-height: 1.6; padding: 40px; color: #1e293b; max-width: 800px; margin: 0 auto; }
            h1 { font-size: 20px; color: #0f172a; margin-bottom: 8px; border-bottom: 2px solid #e2e8f0; padding-bottom: 12px; }
            h2, h3 { font-size: 16px; color: #1e293b; margin-top: 24px; }
            p, li { font-size: 13px; color: #334155; }
            hr { border: none; border-top: 1px solid #e2e8f0; margin: 20px 0; }
            .badge { display: inline-block; background: #e0f2fe; color: #0369a1; padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: bold; }
          </style>
        </head>
        <body>
          <div style="margin-bottom: 16px;">
            <span class="badge">Versão ${policy.versao}</span>
            <span style="font-size: 12px; color: #64748b; margin-left: 8px;">Vigência: ${policy.data_vigencia || 'Atual'}</span>
          </div>
          <pre style="white-space: pre-wrap; font-family: inherit;">${policy.conteudo}</pre>
        </body>
      </html>
    `)
    printWindow.document.close()
    printWindow.focus()
    setTimeout(() => {
      printWindow.print()
    }, 300)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl w-[95vw] h-[85vh] max-h-[800px] flex flex-col p-0 gap-0 overflow-hidden sm:rounded-xl">
        <DialogHeader className="p-5 sm:p-6 pb-4 border-b bg-slate-50/80">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-blue-100 text-blue-700">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold text-slate-900 leading-tight">
                {policy.titulo || 'Política de Privacidade e Proteção de Dados'}
              </DialogTitle>
              <DialogDescription className="text-xs sm:text-sm text-slate-600 mt-1">
                Versão {policy.versao} • Vigente desde {policy.data_vigencia || 'Atual'} • RD
                Engenharia e Segurança
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <ScrollArea className="flex-1 p-6 text-sm text-slate-700 leading-relaxed bg-white">
          <div className="max-w-none prose prose-sm prose-slate whitespace-pre-wrap font-sans">
            {policy.conteudo}
          </div>
        </ScrollArea>

        <DialogFooter className="p-4 sm:p-5 border-t bg-slate-50 flex flex-row items-center justify-between">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handlePrint}
            className="text-slate-700 text-xs sm:text-sm gap-2"
          >
            <Download className="w-4 h-4" />
            Imprimir / Salvar PDF
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm"
          >
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
