import React, { useRef, useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Printer, CheckCircle, Receipt, Building2, Phone, Mail } from 'lucide-react'
import { InvoiceModel, CompanySettingsModel, ServiceOrderModel } from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { resolveCompanyLogoUrl, handleCompanyLogoError } from '@/lib/companyLogo'
import { rdAssinaturaUrl } from '@/assets/assinatura'
import pb from '@/lib/pocketbase/client'
import { lerDetalhe, detalheTemDiferenca } from '@/services/pagamentoDetalheService'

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
  const [loadedOs, setLoadedOs] = useState<ServiceOrderModel | null>(null)

  // Detalhamento do pagamento (v0.0.981): composição quando houve diferença
  const detalhe = lerDetalhe(invoice)
  const temDiferenca = detalhe ? detalheTemDiferenca(detalhe) : false
  // v0.0.1117: sem detalhamento, o recebido é o LÍQUIDO (cheio −
  // invoices.valor_desconto do cabeçalho, fonte verdadeira) — mesmo valor
  // usado na baixa. Sem desconto: idêntico ao cheio de antes.
  const cheio = invoice?.valor || 0
  const dCab = Number((invoice as any)?.valor_desconto ?? 0)
  const liquidoCabecalho =
    Number.isFinite(dCab) && dCab > 0
      ? Math.round((cheio - Math.min(dCab, cheio)) * 100) / 100
      : cheio
  const valorRecebido = detalhe && temDiferenca ? detalhe.valor_efetivo : liquidoCabecalho
  const linhasComposicao: Array<{ rotulo: string; valor: number; sinal: '+' | '-' }> = []
  if (detalhe && temDiferenca) {
    const { multa, juros_mora, outras_taxas } = detalhe.acrescimos
    const { retencao_imposto, descontos } = detalhe.retencoes
    if (multa > 0) linhasComposicao.push({ rotulo: 'Multa', valor: multa, sinal: '+' })
    if (juros_mora > 0)
      linhasComposicao.push({ rotulo: 'Juros / mora', valor: juros_mora, sinal: '+' })
    if (outras_taxas > 0)
      linhasComposicao.push({ rotulo: 'Outras taxas', valor: outras_taxas, sinal: '+' })
    if (retencao_imposto > 0)
      linhasComposicao.push({
        rotulo: 'Retenção de imposto (ISS/INSS/IR)',
        valor: retencao_imposto,
        sinal: '-',
      })
    if (descontos > 0)
      linhasComposicao.push({ rotulo: 'Descontos concedidos', valor: descontos, sinal: '-' })
  }

  // Carregar dados da OS vinculada caso exista link_os
  useEffect(() => {
    if (!open || !invoice) {
      setLoadedOs(null)
      return
    }

    const osId = invoice.link_os || parentInvoice?.link_os
    // Se o expand já trouxe a OS completa com numero e descricao
    const expandOs = (invoice.expand?.link_os || parentInvoice?.expand?.link_os) as any
    if (expandOs && expandOs.numero && (expandOs.descricao || expandOs.relatorio_atividade)) {
      setLoadedOs(expandOs)
      return
    }

    if (osId) {
      pb.collection('service_orders')
        .getOne<ServiceOrderModel>(osId)
        .then((rec) => setLoadedOs(rec))
        .catch((err) => {
          console.warn('Falha ao carregar OS vinculada para recibo:', err)
        })
    } else {
      setLoadedOs(null)
    }
  }, [open, invoice, parentInvoice])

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

  // Proposta resolvida com número real
  const resolvedProposal =
    proposalNumber ||
    invoice.expand?.link_proposta?.numero ||
    parentInvoice?.expand?.link_proposta?.numero ||
    invoice.observacoes?.match(/Proposta\s*([0-9/]+)/i)?.[1] ||
    parentInvoice?.observacoes?.match(/Proposta\s*([0-9/]+)/i)?.[1] ||
    ''

  // Resolução rigorosa da Ordem de Serviço (Item 2a: número e título reais da OS)
  const extractOsFromText = (text?: string) => {
    if (!text) return null
    // Captura "OS-027 — Troca painel de automação" ou "OS-027"
    const mLong = text.match(/(OS-?[0-9]+)\s*[-—–]\s*([^\n\r,.;()]+)/i)
    if (mLong) {
      return `${mLong[1]} — ${mLong[2].trim()}`
    }
    const mShort = text.match(/(OS-?[0-9]+)/i)
    if (mShort) {
      return mShort[1]
    }
    return null
  }

  let resolvedOsDisplay = ''
  if (osNumber) {
    resolvedOsDisplay = osNumber
  } else if (loadedOs) {
    const num = loadedOs.numero || 'OS'
    const titulo = loadedOs.descricao || loadedOs.relatorio_atividade || ''
    resolvedOsDisplay = titulo ? `${num} — ${titulo}` : num
  } else if (invoice.expand?.link_os) {
    const exp = invoice.expand.link_os as any
    const num = exp.numero || 'OS'
    const titulo = exp.descricao || exp.relatorio_atividade || ''
    resolvedOsDisplay = titulo ? `${num} — ${titulo}` : num
  } else if (parentInvoice?.expand?.link_os) {
    const exp = parentInvoice.expand.link_os as any
    const num = exp.numero || 'OS'
    const titulo = exp.descricao || exp.relatorio_atividade || ''
    resolvedOsDisplay = titulo ? `${num} — ${titulo}` : num
  } else {
    // Tenta extrair das observações da própria fatura ou da fatura mãe
    const fromInvObs = extractOsFromText(invoice.observacoes)
    const fromParentObs = extractOsFromText(parentInvoice?.observacoes)
    if (fromInvObs) {
      resolvedOsDisplay = fromInvObs
    } else if (fromParentObs) {
      resolvedOsDisplay = fromParentObs
    } else if (invoice.link_os || parentInvoice?.link_os) {
      resolvedOsDisplay = 'OS vinculada'
    }
  }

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

  const companyName = companySettings?.nome?.trim() || 'RD ENGENHARIA E SEGURANÇA LTDA'
  const companyFantasia = 'RD Engenharia e Automação'
  const companyCnpj = companySettings?.cnpj?.trim() || '34.324.237/0001-40'
  const companyPhone = companySettings?.telefone?.trim() || '(11) 98765-4321'
  const companyEmail = companySettings?.email_contato?.trim() || 'contato@rdengseg.com'
  const companyAddress = companySettings?.endereco?.trim() || 'São Paulo - SP'
  const logoUrl = resolveCompanyLogoUrl(companySettings?.logo_url)
  const assinaturaOficial =
    companySettings?.assinatura_url?.trim() === 'none'
      ? ''
      : companySettings?.assinatura_url?.trim() || rdAssinaturaUrl
  const responsavelNome = companySettings?.responsavel_tecnico || 'Rogério Del Frate'
  const responsavelCrea = companySettings?.crea_responsavel || 'CREASP - 5061347568'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-print-container="true"
        className="max-w-2xl max-h-[92vh] overflow-y-auto p-0 print:p-0 print:border-0 print:shadow-none print:max-w-none print:w-full print:h-auto print:max-h-none print:bg-white"
      >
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
          className="p-6 sm:p-8 space-y-5 bg-white text-slate-800 text-xs font-sans print:p-6 print:m-0"
          style={{
            breakInside: 'avoid',
            pageBreakInside: 'avoid',
          }}
        >
          {/* CABEÇALHO PADRÃO DOCUMENTOS RD */}
          <div className="flex items-center justify-between border-b-2 border-teal-800 pb-4">
            <div className="flex items-center gap-3.5">
              <img
                src={logoUrl}
                alt={companyName}
                onError={handleCompanyLogoError}
                className="h-14 w-auto max-w-[150px] object-contain select-none"
              />
              <div>
                <div className="font-extrabold text-sm text-teal-950 uppercase tracking-wide">
                  {companyName}
                </div>
                <div className="text-[11px] text-teal-800 font-semibold">{companyFantasia}</div>
                <div className="text-[11px] text-slate-500">
                  CNPJ: <span className="font-mono">{companyCnpj}</span>
                  {companyPhone ? ` • Tel: ${companyPhone}` : ''}
                </div>
              </div>
            </div>

            <div className="text-right">
              <span className="inline-block bg-teal-50 border border-teal-300 text-teal-950 font-mono font-black text-sm px-3 py-1 rounded shadow-2xs">
                RECIBO Nº {invoice.numero.replace('REC-', '')}
              </span>
              <div className="text-[11px] text-slate-500 mt-1">
                Data de Emissão: <strong>{formatDate(resolvedPaymentDate)}</strong>
              </div>
            </div>
          </div>

          {/* DESTAQUE DO VALOR */}
          <div className="bg-emerald-50/90 border border-emerald-300 rounded-lg p-4 flex items-center justify-between shadow-2xs">
            <div className="flex items-center gap-2.5">
              <CheckCircle className="h-6 w-6 text-emerald-700 shrink-0" />
              <div>
                <div className="text-[11px] text-emerald-900 font-bold uppercase tracking-wider">
                  Recebimento Efetivado
                </div>
                <div className="text-xs text-emerald-800">
                  Comprovante de quitação e liquidação financeira
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-slate-500 font-semibold">Valor Recebido</div>
              <div className="font-mono text-2xl font-black text-emerald-950">
                {formatCurrency(valorRecebido)}
              </div>
            </div>
          </div>

          {/* COMPOSIÇÃO DO RECEBIMENTO — só quando houver diferença da emissão */}
          {temDiferenca && detalhe && linhasComposicao.length > 0 && (
            <div
              className="border border-slate-200 rounded-lg overflow-hidden"
              style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
            >
              <div className="bg-slate-100/90 px-3.5 py-2 font-bold text-slate-800 text-[11px] uppercase tracking-wider border-b border-slate-200">
                Composição do Valor Recebido
              </div>
              <div className="p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">Valor da emissão (documento fiscal)</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatCurrency(detalhe.valor_emissao)}
                  </span>
                </div>
                {linhasComposicao.map((l) => (
                  <div key={l.rotulo} className="flex items-center justify-between text-xs">
                    <span className="text-slate-600">
                      ({l.sinal}) {l.rotulo}
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {l.sinal === '+' ? '' : '−'}
                      {formatCurrency(l.valor)}
                    </span>
                  </div>
                ))}
                <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200">
                  <span className="font-bold text-slate-800">Valor efetivamente recebido</span>
                  <span className="font-mono font-black text-emerald-800">
                    {formatCurrency(detalhe.valor_efetivo)}
                  </span>
                </div>
                {detalhe.observacoes && (
                  <p className="pt-1.5 text-[11px] text-slate-500 italic">
                    Obs. do pagamento: {detalhe.observacoes}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* DADOS DO CLIENTE / TOMADOR */}
          <div className="border border-slate-200 rounded-lg p-3.5 space-y-1 bg-slate-50/60">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Recebemos de (Tomador / Cliente):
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

          {/* DISCRIMINAÇÃO DO RECEBIMENTO */}
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="bg-slate-100/90 px-3.5 py-2 font-bold text-slate-800 text-[11px] uppercase tracking-wider border-b border-slate-200">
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

              <div className="sm:col-span-2">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                  Ordem de Serviço (OS)
                </span>
                <span
                  className="font-bold text-slate-900 text-xs font-mono break-words block"
                  title={resolvedOsDisplay || 'Não aplicável'}
                >
                  {resolvedOsDisplay || 'Não aplicável'}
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

          {/* TERMO DE QUITAÇÃO */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-600 text-[11px] leading-relaxed">
            <p>
              Declaramos para os devidos fins que recebemos do tomador acima qualificado a
              importância de {formatCurrency(valorRecebido)}, referente aos serviços e/ou materiais
              acordados na proposta comercial ou ordem de serviço, dando plena e rasa quitação
              exclusivamente para a parcela aqui discriminada.
            </p>
            {invoice.observacoes && (
              <p className="mt-2 pt-2 border-t border-slate-200 text-slate-500 italic">
                Ref: {invoice.observacoes}
              </p>
            )}
          </div>

          {/* ASSINATURA DIGITAL CORPORATIVA RD (MESMA DAS PROPOSTAS) */}
          <div
            className="pt-4 border-t border-slate-200 flex flex-col items-center justify-center text-center"
            style={{
              breakInside: 'avoid',
              pageBreakInside: 'avoid',
            }}
          >
            <div className="relative w-64 h-20 flex flex-col justify-end">
              {assinaturaOficial ? (
                <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none pb-1">
                  <img
                    src={assinaturaOficial}
                    alt="Assinatura Corporativa RD"
                    className="max-w-[200px] max-h-[75px] object-contain select-none transform -rotate-1 drop-shadow-2xs"
                    onError={(e) => {
                      ;(e.currentTarget as HTMLImageElement).src = rdAssinaturaUrl
                    }}
                  />
                </div>
              ) : null}
              <div className="border-b-2 border-slate-400 w-full relative z-10" />
            </div>
            <div className="font-extrabold text-teal-950 text-xs uppercase tracking-tight pt-1">
              {companyName}
            </div>
            <div className="font-semibold text-slate-800 text-[11px]">{responsavelNome}</div>
            <div className="text-[10px] text-slate-500 font-mono">{responsavelCrea}</div>
          </div>

          {/* RODAPÉ INSTITUCIONAL CORPORATIVO RD (MESMO PADRÃO DAS PROPOSTAS) */}
          <div
            data-page-footer="true"
            className="document-page-footer mt-4 pt-2.5 border-t border-slate-300 text-slate-600 text-[9px] leading-tight select-none"
            style={{
              breakInside: 'avoid',
              pageBreakInside: 'avoid',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <div className="flex items-center flex-wrap gap-x-1.5 text-slate-700">
                <span className="font-bold text-slate-800 uppercase tracking-tight">
                  {companyName}
                </span>
                <span className="text-slate-400">•</span>
                <span className="font-medium text-slate-600">
                  CNPJ: <span className="font-mono">{companyCnpj}</span>
                </span>
              </div>

              <div className="flex items-center flex-wrap gap-x-2 text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-2.5 w-2.5 text-slate-500 shrink-0" />
                  <span>{companyPhone}</span>
                </span>
                {companyEmail && (
                  <>
                    <span className="text-slate-400">•</span>
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-2.5 w-2.5 text-slate-500 shrink-0" />
                      <span>{companyEmail}</span>
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-slate-500 border-t border-slate-100 pt-1">
              <span className="text-[8.5px]">{companyAddress}</span>
              <span className="text-[8.5px] font-mono text-slate-400">
                Documento emitido eletronicamente via Sistema ERP RD
              </span>
            </div>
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
