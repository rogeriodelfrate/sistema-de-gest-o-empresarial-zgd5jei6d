import React, { useRef } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Printer, CheckCircle, Receipt, Building2 } from 'lucide-react'
import { InvoiceModel, CompanySettingsModel } from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { resolveCompanyLogoUrl, handleCompanyLogoError } from '@/lib/companyLogo'

interface InvoiceReceiptModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  invoice: InvoiceModel | null
  parentInvoice?: InvoiceModel | null
  proposalNumber?: string
  osNumber?: string
  paymentMethod?: string
  companySettings?: CompanySettingsModel | null
}

export const InvoiceReceiptModal: React.FC<InvoiceReceiptModalProps> = ({
  open,
  onOpenChange,
  invoice,
  parentInvoice,
  proposalNumber,
  osNumber,
  paymentMethod,
  companySettings,
}) => {
  const printRef = useRef<HTMLDivElement>(null)

  if (!invoice) return null

  const handlePrint = () => {
    window.print()
  }

  // Meio de pagamento resolvido
  const resolvedPaymentMethod =
    paymentMethod ||
    (invoice as any).forma_pagamento ||
    (invoice as any).meio_pagamento ||
    (invoice.historico_status &&
      invoice.historico_status
        .find((h: any) => h.motivo && h.motivo.includes('Meio:'))
        ?.motivo?.split('Meio:')[1]
        ?.trim()) ||
    'Não especificado'

  // Data do pagamento
  const resolvedPaymentDate =
    invoice.data_pagamento_servico ||
    invoice.data_pagamento_produto ||
    (invoice as any).data_pagamento ||
    invoice.updated?.slice(0, 10) ||
    new Date().toISOString().slice(0, 10)

  // Número da nota fiscal
  const resolvedNotaFiscal =
    invoice.numero_nfe_oficial ||
    invoice.numero_rps ||
    invoice.numero_provedor ||
    parentInvoice?.numero_provedor ||
    parentInvoice?.numero_nfe_oficial ||
    parentInvoice?.numero ||
    '-'

  // Parcela
  const parcelaNum = (invoice as any).parcela_numero || 1
  const parcelasTotal = (invoice as any).parcelas_total || 1

  // Proposta ou OS
  const resolvedProposal =
    proposalNumber ||
    invoice.expand?.link_proposta?.numero ||
    parentInvoice?.expand?.link_proposta?.numero ||
    invoice.observacoes?.match(/Proposta\s*([0-9/]+)/i)?.[1] ||
    parentInvoice?.observacoes?.match(/Proposta\s*([0-9/]+)/i)?.[1] ||
    ''

  const resolvedOs =
    osNumber ||
    (invoice.link_os ? 'OS vinculada' : '') ||
    (parentInvoice?.link_os ? 'OS vinculada' : '') ||
    invoice.observacoes?.match(/OS-?([0-9]+)/i)?.[0] ||
    parentInvoice?.observacoes?.match(/OS-?([0-9]+)/i)?.[0] ||
    ''

  const clienteNome = invoice.expand?.cliente?.nome_razao || 'Cliente não identificado'
  const clienteDoc = invoice.expand?.cliente?.documento || ''
  const clienteEndereco = [
    invoice.expand?.cliente?.logradouro,
    invoice.expand?.cliente?.numero,
    invoice.expand?.cliente?.bairro,
    invoice.expand?.cliente?.cidade
      ? `${invoice.expand.cliente.cidade} - ${invoice.expand.cliente.uf}`
      : '',
  ]
    .filter(Boolean)
    .join(', ')

  const companyName = companySettings?.nome || 'RD ENGENHARIA E AUTOMAÇÃO'
  const companyCnpj = companySettings?.cnpj || '00.000.000/0001-00'
  const companyPhone = companySettings?.telefone || ''
  const companyEmail = companySettings?.email_contato || ''
  const companyAddress = companySettings?.endereco || 'São Paulo - SP'
  const logoUrl = resolveCompanyLogoUrl(companySettings?.logo_url)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto p-0 print:p-0 print:border-0 print:shadow-none print:max-w-none print:w-full">
        <DialogHeader className="p-4 bg-slate-50 border-b border-slate-200 print:hidden flex flex-row items-center justify-between">
          <DialogTitle className="flex items-center gap-2 text-slate-900 text-sm font-bold">
            <Receipt className="h-5 w-5 text-teal-700" />
            Recibo de Pagamento — {invoice.numero}
          </DialogTitle>
          <Button
            size="sm"
            onClick={handlePrint}
            className="bg-teal-700 hover:bg-teal-800 text-white font-semibold text-xs"
          >
            <Printer className="h-4 w-4 mr-1.5" />
            Imprimir / Salvar PDF
          </Button>
        </DialogHeader>

        {/* ÁREA DO RECIBO IMPRESSO */}
        <div
          ref={printRef}
          className="p-6 sm:p-8 space-y-6 bg-white text-slate-800 text-xs font-sans print:p-6 print:m-0"
        >
          {/* CABEÇALHO */}
          <div className="flex items-center justify-between border-b-2 border-teal-800 pb-4">
            <div className="flex items-center gap-3">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={companyName}
                  onError={handleCompanyLogoError}
                  className="h-12 w-auto max-w-[140px] object-contain"
                />
              ) : (
                <div className="h-10 w-10 bg-teal-800 text-white flex items-center justify-center rounded">
                  <Building2 className="h-6 w-6" />
                </div>
              )}
              <div>
                <div className="font-extrabold text-sm text-teal-950 uppercase tracking-wide">
                  {companyName}
                </div>
                <div className="text-[11px] text-slate-500">
                  CNPJ: {companyCnpj} {companyPhone ? `• Tel: ${companyPhone}` : ''}
                </div>
                <div className="text-[10px] text-slate-400">{companyAddress}</div>
              </div>
            </div>

            <div className="text-right">
              <span className="inline-block bg-teal-50 border border-teal-200 text-teal-900 font-mono font-bold text-sm px-2.5 py-1 rounded">
                RECIBO Nº {invoice.numero.replace('REC-', '')}
              </span>
              <div className="text-[11px] text-slate-500 mt-1">
                Data: <strong>{formatDate(resolvedPaymentDate)}</strong>
              </div>
            </div>
          </div>

          {/* DESTAQUE DO VALOR */}
          <div className="bg-emerald-50/80 border border-emerald-200 rounded-lg p-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle className="h-5 w-5 text-emerald-700" />
              <div>
                <div className="text-[11px] text-emerald-800 font-semibold uppercase tracking-wider">
                  Recebimento Efetivado
                </div>
                <div className="text-xs text-emerald-900">
                  Comprovante de quitação e validação de pagamento
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-slate-500 font-semibold">Valor Recebido</div>
              <div className="font-mono text-2xl font-black text-emerald-900">
                {formatCurrency(invoice.valor || 0)}
              </div>
            </div>
          </div>

          {/* DADOS DO CLIENTE / PAGADOR */}
          <div className="border border-slate-200 rounded-lg p-3.5 space-y-1.5 bg-slate-50/50">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Recebemos de (Cliente / Tomador):
            </div>
            <div className="font-bold text-slate-900 text-sm">{clienteNome}</div>
            {clienteDoc && (
              <div className="text-[11px] text-slate-600 font-mono">
                CPF / CNPJ: <strong>{clienteDoc}</strong>
              </div>
            )}
            {clienteEndereco && (
              <div className="text-[11px] text-slate-500">Endereço: {clienteEndereco}</div>
            )}
          </div>

          {/* DETALHAMENTO DA OPERAÇÃO (EXIGIDO NO ITEM 2) */}
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="bg-slate-100 px-3.5 py-2 font-bold text-slate-800 text-[11px] uppercase tracking-wider border-b border-slate-200">
              Discriminação do Recebimento
            </div>
            <div className="p-3.5 grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                  Nº da Parcela
                </span>
                <span className="font-bold text-slate-900 font-mono text-xs">
                  {parcelasTotal > 1
                    ? `Parcela ${parcelaNum} de ${parcelasTotal}`
                    : 'Parcela Única'}
                </span>
              </div>

              <div>
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                  Meio de Pagamento
                </span>
                <span className="font-bold text-slate-900 text-xs">{resolvedPaymentMethod}</span>
              </div>

              <div>
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                  Data da Quitação
                </span>
                <span className="font-bold text-slate-900 text-xs">
                  {formatDate(resolvedPaymentDate)}
                </span>
              </div>

              <div>
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                  Número da Proposta
                </span>
                <span className="font-bold text-slate-900 text-xs font-mono">
                  {resolvedProposal ? `Proposta ${resolvedProposal}` : 'Não aplicável'}
                </span>
              </div>

              <div>
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                  Ordem de Serviço (OS)
                </span>
                <span className="font-bold text-slate-900 text-xs font-mono">
                  {resolvedOs || 'Não aplicável'}
                </span>
              </div>

              <div>
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                  Nota Fiscal Vinculada
                </span>
                <span
                  className="font-bold text-slate-900 text-xs font-mono truncate block"
                  title={resolvedNotaFiscal}
                >
                  {resolvedNotaFiscal}
                </span>
              </div>
            </div>
          </div>

          {/* OBSERVAÇÕES OU DECLARAÇÃO */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-600 text-[11px] leading-relaxed">
            <p>
              Declaramos para os devidos fins que recebemos do tomador acima qualificado a
              importância descrita neste recibo, referente aos serviços e/ou materiais acordados na
              proposta comercial, dando plena e rasa quitação exclusivamente para a parcela aqui
              discriminada.
            </p>
            {invoice.observacoes && (
              <p className="mt-2 pt-2 border-t border-slate-200 text-slate-500 italic">
                Ref: {invoice.observacoes}
              </p>
            )}
          </div>

          {/* ASSINATURA E RODAPÉ */}
          <div className="pt-6 border-t border-slate-200 flex flex-col items-center justify-center text-center">
            <div className="w-64 border-b border-slate-400 pb-1 mb-1"></div>
            <div className="font-bold text-slate-900 text-xs">{companyName}</div>
            <div className="text-[10px] text-slate-500">Departamento Financeiro</div>
          </div>
        </div>

        <DialogFooter className="p-4 bg-slate-50 border-t border-slate-200 print:hidden flex justify-between">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
          <Button
            size="sm"
            onClick={handlePrint}
            className="bg-teal-700 hover:bg-teal-800 text-white font-semibold text-xs"
          >
            <Printer className="h-4 w-4 mr-1.5" />
            Imprimir / Salvar PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
export default InvoiceReceiptModal
