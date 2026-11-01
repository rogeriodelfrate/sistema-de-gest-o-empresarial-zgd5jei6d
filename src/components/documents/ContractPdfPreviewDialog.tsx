import React, { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Download, Loader2, FileText, AlertCircle, RefreshCw } from 'lucide-react'
import { ContractModel } from '@/types/erp'
import { generateContractPdfBlob } from '@/services/contractPdfExport'

interface ContractPdfPreviewDialogProps {
  contract: ContractModel | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export const ContractPdfPreviewDialog: React.FC<ContractPdfPreviewDialogProps> = ({
  contract,
  open,
  onOpenChange,
}) => {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let currentUrl: string | null = null

    if (open && contract) {
      setLoading(true)
      setError(null)

      generateContractPdfBlob(contract)
        .then((blob) => {
          currentUrl = URL.createObjectURL(blob)
          setPdfUrl(currentUrl)
          setLoading(false)
        })
        .catch((err) => {
          console.error('[ContractPdfPreviewDialog] Erro ao renderizar PDF:', err)
          setError(err?.message || 'Falha na renderização do PDF formal do contrato.')
          setLoading(false)
        })
    } else {
      setPdfUrl(null)
      setError(null)
    }

    return () => {
      if (currentUrl) {
        URL.revokeObjectURL(currentUrl)
      }
    }
  }, [open, contract])

  const handleDownload = () => {
    if (!pdfUrl || !contract) return
    const a = document.createElement('a')
    a.href = pdfUrl
    a.download = `Contrato_${contract.numero || 'Formal'}.pdf`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl w-[94vw] h-[90vh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-6 py-4 border-b bg-slate-50 flex-shrink-0 flex flex-row items-center justify-between">
          <div>
            <DialogTitle className="flex items-center gap-2 text-slate-900 text-lg">
              <FileText className="h-5 w-5 text-blue-600" />
              Minuta Formal do Contrato {contract?.numero}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 mt-0.5">
              Visualização prévia do documento formal com cláusulas jurídicas completas e
              qualificação das partes.
            </DialogDescription>
          </div>
          <div className="flex items-center gap-2 pr-6">
            <Button
              variant="outline"
              size="sm"
              onClick={handleDownload}
              disabled={!pdfUrl || loading}
              className="gap-1.5"
            >
              <Download className="h-4 w-4" /> Baixar PDF
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 bg-slate-200 relative overflow-hidden flex items-center justify-center">
          {loading && (
            <div className="flex flex-col items-center gap-2 text-slate-600">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
              <p className="text-sm font-medium">Gerando minuta jurídica formal em PDF...</p>
            </div>
          )}

          {error && (
            <div className="p-6 bg-white rounded-lg border border-red-200 text-center max-w-md mx-4">
              <AlertCircle className="h-8 w-8 text-red-600 mx-auto mb-2" />
              <p className="text-sm text-red-800 font-medium mb-1">Não foi possível gerar o PDF</p>
              <p className="text-xs text-slate-500 mb-4">{error}</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (contract) {
                    setLoading(true)
                    setError(null)
                    generateContractPdfBlob(contract)
                      .then((blob) => {
                        const url = URL.createObjectURL(blob)
                        setPdfUrl(url)
                        setLoading(false)
                      })
                      .catch((e) => {
                        setError(e?.message)
                        setLoading(false)
                      })
                  }
                }}
              >
                <RefreshCw className="h-3.5 w-3.5 mr-1" /> Tentar novamente
              </Button>
            </div>
          )}

          {!loading && !error && pdfUrl && (
            <iframe
              src={pdfUrl}
              className="w-full h-full border-0"
              title={`Prévia do Contrato ${contract?.numero}`}
            />
          )}
        </div>

        <DialogFooter className="px-6 py-3 border-t bg-slate-50 flex items-center justify-between sm:justify-between">
          <span className="text-xs text-slate-500">
            {contract?.tipo_contrato === 'Outro' && contract?.tipo_contrato_outro?.trim()
              ? `Outro (${contract.tipo_contrato_outro.trim()})`
              : contract?.tipo_contrato || 'Contrato'}{' '}
            · Foro da Comarca de São Paulo / SP
          </span>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
