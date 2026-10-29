import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import {
  CustomerModel,
  QuoteItemModel,
  QuoteModel,
  ProposalModel,
  ContractModel,
  DocTemplateModel,
  CompanySettingsModel,
  ClientAddressModel,
} from '@/types/erp'
import RDDocumentLayout from './RDDocumentLayout'
import { formatProposalNumberDisplay } from '@/services/proposalNumberService'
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
import { Loader2, Printer, Eye, Layers, Mail } from 'lucide-react'
import { ProposalEmailDialog } from '@/components/proposals/ProposalEmailDialog'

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
  selectedMeiosPagamento?: string[]
  formaPagamentoTipo?: string
  formaPagamentoDetalhe?: string
  contatoAosCuidados?: string
  prazoExecucao?: string
  prazosAgrupamento?: 'ambiente' | 'sistema'
  prazosPorGrupo?: Array<{ nome: string; prazo: string; dias?: number }>
  ocultarValoresServicos?: boolean
  enderecoExecucao?: ClientAddressModel | null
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
  selectedMeiosPagamento,
  formaPagamentoTipo,
  formaPagamentoDetalhe,
  contatoAosCuidados,
  prazoExecucao,
  prazosAgrupamento,
  prazosPorGrupo,
  ocultarValoresServicos,
  enderecoExecucao,
}: DocumentPreviewDialogProps) {
  const [loading, setLoading] = useState(false)
  const [company, setCompany] = useState<CompanySettingsModel | null>(null)
  const [templates, setTemplates] = useState<DocTemplateModel[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('')
  const [includeCover, setIncludeCover] = useState(false)
  const [selectedCoverModel, setSelectedCoverModel] = useState<string>('Sem Capa')
  const [emailModalOpen, setEmailModalOpen] = useState(false)
  const [localOcultarServicos, setLocalOcultarServicos] = useState<boolean>(() => {
    return Boolean(
      ocultarValoresServicos ??
      proposal?.ocultar_valores_servicos ??
      quote?.ocultar_valores_servicos ??
      false,
    )
  })

  // Sincroniza quando as props externas mudam
  useEffect(() => {
    const resolved = Boolean(
      ocultarValoresServicos ??
      proposal?.ocultar_valores_servicos ??
      quote?.ocultar_valores_servicos ??
      false,
    )
    setLocalOcultarServicos(resolved)
  }, [ocultarValoresServicos, proposal?.ocultar_valores_servicos, quote?.ocultar_valores_servicos])

  useEffect(() => {
    if (open) {
      const load = async () => {
        setLoading(true)
        try {
          const [compRes, tmplRes] = await Promise.all([
            pb.collection('company_settings').getFullList<CompanySettingsModel>({
              filter: 'singleton_key = "only"',
              $autoCancel: false,
              requestKey: null,
            }),
            pb.collection('doc_templates').getFullList<DocTemplateModel>({
              sort: '-created',
              $autoCancel: false,
              requestKey: null,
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
      <DialogContent
        data-print-container="true"
        className="max-w-5xl h-[92vh] flex flex-col p-0 gap-0 overflow-hidden bg-slate-100 print:h-auto print:max-h-none print:bg-white print:overflow-visible print:p-0"
      >
        <DialogHeader className="p-4 bg-white border-b border-slate-200 flex-shrink-0 flex flex-row items-center justify-between print:hidden">
          <div className="flex items-center gap-2">
            <Eye className="h-5 w-5 text-blue-900" />
            <DialogTitle className="text-sm font-bold text-slate-900">
              Prévia de Impressão RD: {formatProposalNumberDisplay(documentNumber)}
              {proposal?.versao
                ? ` · ver ${proposal.versao}`
                : quote?.versao
                  ? ` · ver ${quote.versao}`
                  : ''}
            </DialogTitle>
          </div>

          <div className="flex items-center gap-3">
            {/* Toggle direto para ocultar/mostrar valores de serviço na proposta impressa / PDF */}
            <div className="flex items-center gap-2 bg-slate-100 hover:bg-slate-200/80 px-2.5 py-1 rounded-md border border-slate-200 transition-colors">
              <Switch
                id="doc-preview-ocultar-servicos"
                checked={localOcultarServicos}
                onCheckedChange={setLocalOcultarServicos}
                className="data-[state=checked]:bg-blue-900 h-4 w-7"
              />
              <Label
                htmlFor="doc-preview-ocultar-servicos"
                className="text-xs font-semibold text-slate-700 cursor-pointer select-none whitespace-nowrap"
                title="Ocultar os preços unitários e subtotais dos serviços na tabela do documento impresso"
              >
                Ocultar valores de serviço
              </Label>
            </div>

            {proposal && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setEmailModalOpen(true)}
                className="border-teal-300 text-teal-800 hover:bg-teal-50 text-xs font-semibold h-8"
                title="Enviar esta proposta por e-mail para o cliente"
              >
                <Mail className="mr-1.5 h-3.5 w-3.5 text-teal-600" /> Enviar por E-mail
              </Button>
            )}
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
          {loading ? (
            <div className="h-96 flex flex-col items-center justify-center text-xs text-slate-500 gap-2">
              <Loader2 className="h-6 w-6 animate-spin text-blue-900" />
              <span>Preparando visualização RD...</span>
            </div>
          ) : (
            <RDDocumentLayout
              type={type}
              documentNumber={formatProposalNumberDisplay(documentNumber)}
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
              selectedMeiosPagamento={selectedMeiosPagamento}
              formaPagamentoTipo={formaPagamentoTipo}
              formaPagamentoDetalhe={formaPagamentoDetalhe}
              contatoAosCuidados={contatoAosCuidados}
              prazoExecucao={prazoExecucao}
              prazosAgrupamento={prazosAgrupamento}
              prazosPorGrupo={prazosPorGrupo}
              ocultarValoresServicos={localOcultarServicos}
              onOcultarValoresServicosChange={setLocalOcultarServicos}
              enderecoExecucao={enderecoExecucao}
            />
          )}
        </div>
      </DialogContent>

      {/* Diálogo de Envio por E-mail integrado */}
      {proposal && (
        <ProposalEmailDialog
          open={emailModalOpen}
          onOpenChange={setEmailModalOpen}
          proposal={proposal}
        />
      )}
    </Dialog>
  )
}
