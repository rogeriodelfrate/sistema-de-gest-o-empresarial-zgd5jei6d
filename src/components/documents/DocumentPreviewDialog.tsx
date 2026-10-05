import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import {
  CustomerModel,
  QuoteModel,
  QuoteItemModel,
  ProposalModel,
  ContractModel,
  CompanySettingsModel,
  DocTemplateModel,
} from '@/types/erp'
import RDDocumentLayout from './RDDocumentLayout'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Loader2, Printer, Eye, Layers } from 'lucide-react'

interface DocumentPreviewDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  type: 'orcamento' | 'proposta' | 'contrato'
  documentNumber: string
  title: string
  client: CustomerModel | null
  items?: QuoteItemModel[]
  quote?: QuoteModel | null
  proposal?: ProposalModel | null
  contract?: ContractModel | null
  customNotes?: string
  customWarranty?: string
  customPayment?: string
}

export default function DocumentPreviewDialog({
  open,
  onOpenChange,
  type,
  documentNumber,
  title,
  client,
  items = [],
  quote,
  proposal,
  contract,
  customNotes,
  customWarranty,
  customPayment,
}: DocumentPreviewDialogProps) {
  const [loading, setLoading] = useState(false)
  const [company, setCompany] = useState<CompanySettingsModel | null>(null)
  const [templates, setTemplates] = useState<DocTemplateModel[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('')
  const [includeCover, setIncludeCover] = useState(true)
  const [selectedCoverModel, setSelectedCoverModel] = useState<string>('Classica RD Azul')

  useEffect(() => {
    if (open) {
      const load = async () => {
        setLoading(true)
        try {
          const [compRes, tmplRes] = await Promise.all([
            pb.collection('company_settings').getFullList<CompanySettingsModel>({
              filter: 'singleton_key = "only"',
            }),
            pb.collection('doc_templates').getFullList<DocTemplateModel>({
              sort: '-created',
            }),
          ])

          if (compRes.length > 0) setCompany(compRes[0])
          setTemplates(tmplRes)
          const defaultTmpl = tmplRes.find((t) => t.ativo_padrao) || tmplRes[0]
          if (defaultTmpl) {
            setSelectedTemplateId(defaultTmpl.id)
            if (defaultTmpl.modelo_capa) setSelectedCoverModel(defaultTmpl.modelo_capa)
          }
        } catch (err) {
          console.error('Erro ao carregar configurações de documento:', err)
        } finally {
          setLoading(false)
        }
      }
      load()
    }
  }, [open])

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) || null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl h-[92vh] flex flex-col p-0 gap-0 overflow-hidden bg-slate-100">
        <DialogHeader className="p-4 bg-white border-b border-slate-200 flex-shrink-0 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <Eye className="h-5 w-5 text-blue-900" />
            <DialogTitle className="text-sm font-bold text-slate-900">
              Prévia de Impressão RD: {documentNumber}
            </DialogTitle>
          </div>

          <div className="flex items-center gap-4">
            {/* Opção Capa (Item 2) */}
            <div className="flex items-center gap-2 text-xs">
              <Switch id="includeCover" checked={includeCover} onCheckedChange={setIncludeCover} />
              <Label htmlFor="includeCover" className="cursor-pointer text-slate-700 font-medium">
                Incluir Capa
              </Label>
            </div>

            {includeCover && (
              <Select value={selectedCoverModel} onValueChange={setSelectedCoverModel}>
                <SelectTrigger className="h-8 text-xs w-48 bg-slate-50">
                  <SelectValue placeholder="Modelo de Capa..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Classica RD Azul">Clássica RD Azul</SelectItem>
                  <SelectItem value="Moderna Minimalista">Moderna Minimalista</SelectItem>
                  <SelectItem value="Corporativa Escura">Corporativa Escura</SelectItem>
                  <SelectItem value="Clean Simples">Clean Simples</SelectItem>
                </SelectContent>
              </Select>
            )}

            <Button
              size="sm"
              onClick={() => window.print()}
              className="bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold h-8"
            >
              <Printer className="mr-1.5 h-3.5 w-3.5" /> Imprimir
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="h-96 flex flex-col items-center justify-center text-xs text-slate-500 gap-2">
              <Loader2 className="h-6 w-6 animate-spin text-blue-900" />
              <span>Preparando visualização RD...</span>
            </div>
          ) : (
            <RDDocumentLayout
              type={type}
              documentNumber={documentNumber}
              title={title}
              client={client}
              items={items}
              quote={quote}
              proposal={proposal}
              contract={contract}
              company={company}
              template={selectedTemplate}
              includeCover={includeCover}
              coverModel={selectedCoverModel}
              customNotes={customNotes}
              customWarranty={customWarranty}
              customPayment={customPayment}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
