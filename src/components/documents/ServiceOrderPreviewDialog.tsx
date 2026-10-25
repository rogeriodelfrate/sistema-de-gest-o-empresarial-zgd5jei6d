import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import {
  CustomerModel,
  ServiceOrderModel,
  CompanySettingsModel,
  ServiceOrderNoteModel,
} from '@/types/erp'
import ServiceOrderDocumentLayout, { ServiceOrderDocItem } from './ServiceOrderDocumentLayout'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Loader2, Printer, Eye } from 'lucide-react'

export interface ServiceOrderPreviewDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  order: Partial<ServiceOrderModel>
  client: CustomerModel | null
  items?: ServiceOrderDocItem[]
  notes?: ServiceOrderNoteModel[]
  responsavelNome?: string
  canSeePrices?: boolean
  executionAddress?: any
  loading?: boolean
}

export default function ServiceOrderPreviewDialog({
  open,
  onOpenChange,
  order,
  client,
  items = [],
  notes = [],
  responsavelNome,
  canSeePrices = true,
  executionAddress,
  loading: externalLoading,
}: ServiceOrderPreviewDialogProps) {
  const [internalLoading, setInternalLoading] = useState(false)
  const [company, setCompany] = useState<CompanySettingsModel | null>(null)

  useEffect(() => {
    if (open) {
      const load = async () => {
        setInternalLoading(true)
        try {
          const compRes = await pb
            .collection('company_settings')
            .getFullList<CompanySettingsModel>({
              filter: 'singleton_key = "only"',
              $autoCancel: false,
              requestKey: null,
            })
          if (compRes.length > 0) setCompany(compRes[0])
        } catch (err) {
          console.error('Erro ao carregar configurações da empresa para OS:', err)
        } finally {
          setInternalLoading(false)
        }
      }
      load()
    }
  }, [open])

  const isLoading = Boolean(externalLoading || internalLoading)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-print-container="true"
        className="max-w-5xl h-[92vh] flex flex-col p-0 gap-0 overflow-hidden bg-slate-100 print:h-auto print:max-h-none print:bg-white print:overflow-visible print:p-0"
      >
        <DialogHeader className="p-4 bg-white border-b border-slate-200 flex-shrink-0 flex flex-row items-center justify-between print:hidden">
          <div className="flex items-center gap-2">
            <Eye className="h-5 w-5 text-blue-900" />
            <DialogTitle className="text-sm font-bold text-slate-900">
              Documento OS do Cliente: {order.numero || 'OS'}
            </DialogTitle>
          </div>

          <div className="flex items-center gap-4">
            <Button
              size="sm"
              onClick={() => window.print()}
              className="bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold h-8"
            >
              <Printer className="mr-1.5 h-3.5 w-3.5" /> Imprimir / PDF
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 print:p-0 print:overflow-visible print:h-auto">
          {isLoading ? (
            <div className="h-96 flex flex-col items-center justify-center text-xs text-slate-500 gap-2">
              <Loader2 className="h-6 w-6 animate-spin text-blue-900" />
              <span>Carregando itens da OS...</span>
            </div>
          ) : (
            <ServiceOrderDocumentLayout
              order={order}
              client={client}
              items={items}
              notes={notes}
              company={company}
              responsavelNome={responsavelNome}
              canSeePrices={canSeePrices}
              executionAddress={executionAddress}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
