import React, { useRef, useState, useEffect } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { StockDeliveryModel, CompanySettingsModel } from '@/types/erp'
import { formatDate, formatDateTime } from '@/lib/formatters'
import { rdLogoUrl } from '@/assets/logo'
import { rdAssinaturaUrl } from '@/assets/assinatura'
import { resolveCompanyLogoUrl, handleCompanyLogoError } from '@/lib/companyLogo'
import pb from '@/lib/pocketbase/client'
import {
  Printer,
  Download,
  CheckCircle,
  AlertTriangle,
  ShieldCheck,
  Truck,
  PackageCheck,
} from 'lucide-react'

interface StockDeliveryReceiptDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  delivery: StockDeliveryModel | null
}

export const StockDeliveryReceiptDialog: React.FC<StockDeliveryReceiptDialogProps> = ({
  open,
  onOpenChange,
  delivery,
}) => {
  const printRef = useRef<HTMLDivElement>(null)
  const [company, setCompany] = useState<CompanySettingsModel | null>(null)

  useEffect(() => {
    if (open) {
      pb.collection('company_settings')
        .getFirstListItem<CompanySettingsModel>('singleton_key = "only"')
        .then((res) => setCompany(res))
        .catch(async () => {
          // Se singleton_key = "only" não vier diretamente com getFirstListItem, tenta getList
          try {
            const list = await pb.collection('company_settings').getList<CompanySettingsModel>(1, 1)
            if (list.items.length > 0) {
              setCompany(list.items[0])
              return
            }
          } catch {
            // Continua para o fallback
          }

          // Fallback padrão da empresa
          setCompany({
            id: 'only',
            singleton_key: 'only',
            nome: 'RD ENGENHARIA E SEGURANÇA',
            cnpj: '34.324.237/0001-40',
            ie: '126.453.909.116',
            endereco:
              'Rua Antônio de Souza Campos, 22 - Sala 03, Vila Matilde - São Paulo/SP - CEP: 03511-010',
            email_contato: 'contato@rd-engseg.com',
            telefone: '11 2638-3215',
            responsavel_tecnico: 'Rogério Delfrate',
            crea_responsavel: 'CREA-SP 5069874521',
            assinatura_url: rdAssinaturaUrl,
            logo_url: rdLogoUrl,
          } as CompanySettingsModel)
        })
    }
  }, [open])

  if (!delivery) return null

  const handlePrint = () => {
    window.print()
  }

  const itens = delivery.itens || []
  const allConfirmed = itens.every((i) => i.confirmado)
  const hasDivergence = itens.some((i) => i.divergencia)
  const totalEnviado = itens.reduce((acc, i) => acc + (Number(i.quantidade_enviada) || 0), 0)
  const totalRecebido = itens.reduce((acc, i) => acc + (Number(i.quantidade_recebida) || 0), 0)

  const tecnicoNome =
    delivery.expand?.tecnico?.name ||
    delivery.expand?.tecnico?.email ||
    delivery.termo_assinado_por_nome ||
    'Técnico Responsável'

  const tecnicoEmail = delivery.expand?.tecnico?.email || ''
  const origemNome = delivery.expand?.localizacao_origem?.nome || 'Estoque Central'
  const destinoNome = delivery.expand?.localizacao_destino?.nome || 'Carro / Veículo do Técnico'
  const osNumero = delivery.expand?.ordem_servico?.numero || ''
  const propostaNumero = delivery.expand?.proposta?.numero || ''
  const dataTermo = delivery.data_conclusao_termo
    ? formatDateTime(delivery.data_conclusao_termo)
    : formatDateTime(delivery.updated || delivery.created)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-0">
        {/* Barra superior de ações (oculta na impressão) */}
        <div className="sticky top-0 z-20 bg-slate-900 text-white px-6 py-3.5 flex items-center justify-between border-b border-slate-800 print:hidden">
          <div className="flex items-center gap-2">
            <PackageCheck className="h-5 w-5 text-teal-400" />
            <div>
              <span className="font-bold text-sm block">
                Termo de Recebimento de Materiais e Equipamentos
              </span>
              <span className="text-xs text-slate-400 font-mono">
                {delivery.numero || delivery.id} • {tecnicoNome}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={handlePrint}
              className="h-8 text-xs bg-slate-800 hover:bg-slate-700 text-white border-slate-700 font-medium"
            >
              <Printer className="h-3.5 w-3.5 mr-1.5 text-teal-400" />
              Imprimir / Salvar PDF
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              className="h-8 text-xs text-slate-300 hover:text-white hover:bg-slate-800"
            >
              Fechar
            </Button>
          </div>
        </div>

        {/* DOCUMENTO OFICIAL PARA VISUALIZAÇÃO E IMPRESSÃO */}
        <div
          ref={printRef}
          className="p-8 sm:p-10 bg-white text-slate-900 print:p-0 print:m-0 font-sans text-xs leading-normal"
          style={{ minHeight: '297mm' }}
        >
          {/* CABEÇALHO DO TERMO */}
          <div className="border-b-2 border-slate-900 pb-4 mb-6">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src={resolveCompanyLogoUrl(company?.logo_url)}
                  alt="Logo da Empresa"
                  crossOrigin={
                    company?.logo_url?.trim()?.startsWith('http') ? 'anonymous' : undefined
                  }
                  className="h-12 w-auto object-contain"
                  onError={handleCompanyLogoError}
                />
                <div>
                  <h1 className="font-black text-sm uppercase tracking-tight text-slate-950">
                    {company?.nome || 'RD ENGENHARIA E SEGURANÇA'}
                  </h1>
                  <p className="text-[10px] text-slate-500 font-mono">
                    CNPJ: {company?.cnpj || '34.324.237/0001-40'} • IE:{' '}
                    {company?.ie || '126.453.909.116'}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {company?.endereco || 'São Paulo - SP'} • {company?.telefone || '11 2638-3215'}
                  </p>
                </div>
              </div>

              <div className="text-right">
                <span className="inline-block px-2.5 py-1 bg-slate-900 text-white font-mono font-bold text-xs rounded">
                  TERMO DE RECEBIMENTO
                </span>
                <p className="text-[11px] font-mono font-bold text-slate-700 mt-1">
                  Nº {delivery.numero || delivery.id}
                </p>
                <p className="text-[10px] text-slate-400">
                  Emissão: {formatDate(delivery.data_envio || delivery.created)}
                </p>
              </div>
            </div>
          </div>

          {/* DADOS DA TRANSFERÊNCIA E TÉCNICO DESTINATÁRIO */}
          <div className="grid grid-cols-2 gap-3 mb-6 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                Técnico Responsável (Recebedor):
              </span>
              <span className="font-bold text-sm text-slate-900 block mt-0.5">{tecnicoNome}</span>
              <span className="text-[11px] text-slate-600 block">{tecnicoEmail}</span>
            </div>

            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                Origem &amp; Destino do Estoque:
              </span>
              <span className="text-[11px] text-slate-800 block mt-0.5">
                <strong>Origem:</strong> {origemNome}
              </span>
              <span className="text-[11px] text-teal-800 font-semibold block">
                <strong>Destino (Carro):</strong> {destinoNome}
              </span>
            </div>

            <div className="col-span-2 pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between text-[11px] text-slate-600">
              <div className="flex items-center gap-4">
                {osNumero && (
                  <span>
                    Ordem de Serviço Vinculada:{' '}
                    <strong className="text-slate-900 font-mono">{osNumero}</strong>
                  </span>
                )}
                {propostaNumero && (
                  <span>
                    Proposta Comercial:{' '}
                    <strong className="text-slate-900 font-mono">{propostaNumero}</strong>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <span>Status da Confirmação:</span>
                <Badge
                  className={`text-[10px] ${
                    delivery.status === 'confirmado_total'
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : delivery.status === 'confirmado_parcial'
                        ? 'bg-amber-100 text-amber-800 border-amber-300'
                        : 'bg-blue-100 text-blue-800 border-blue-300'
                  }`}
                >
                  {delivery.status === 'confirmado_total'
                    ? 'Recebimento Total Confirmado'
                    : delivery.status === 'confirmado_parcial'
                      ? 'Recebimento com Divergências'
                      : 'Pendente de Confirmação'}
                </Badge>
              </div>
            </div>
          </div>

          {/* DECLARAÇÃO INSTITUCIONAL DO TERMO */}
          <div className="mb-4 bg-slate-100/70 p-3 rounded border border-slate-300 text-[11px] text-slate-700 leading-relaxed italic">
            "Pelo presente Termo de Recebimento e Responsabilidade, o técnico acima qualificado
            atesta a conferência e o recebimento <strong>item a item</strong> de todos os produtos,
            ferramentas, materiais de instalação, uniformes e Equipamentos de Proteção Individual
            (EPIs) discriminados abaixo, responsabilizando-se pela sua guarda, correta aplicação e
            zelo nas dependências da obra e no veículo da empresa."
          </div>

          {/* TABELA DE ITENS DISCRIMINADOS ITEM A ITEM */}
          <div className="mb-6">
            <h3 className="font-bold text-xs uppercase text-slate-800 border-b border-slate-300 pb-1 mb-2 flex items-center justify-between">
              <span>Relação Integral de Itens Transferidos</span>
              <span className="text-[10px] font-normal text-slate-500">
                {itens.length} item(ns) discriminados
              </span>
            </h3>

            <table className="w-full text-left border-collapse border border-slate-200">
              <thead>
                <tr className="bg-slate-100 text-slate-700 text-[10px] uppercase">
                  <th className="p-2 border border-slate-200 w-10 text-center">#</th>
                  <th className="p-2 border border-slate-200 w-24">Categoria</th>
                  <th className="p-2 border border-slate-200">Item / Descrição</th>
                  <th className="p-2 border border-slate-200 w-14 text-center">Unid.</th>
                  <th className="p-2 border border-slate-200 w-16 text-right">Qtd Env.</th>
                  <th className="p-2 border border-slate-200 w-16 text-right">Qtd Rec.</th>
                  <th className="p-2 border border-slate-200 w-28 text-center">Conferência</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-[11px]">
                {itens.map((item, idx) => (
                  <tr key={item.id || idx} className={item.divergencia ? 'bg-amber-50/50' : ''}>
                    <td className="p-2 border border-slate-200 text-center font-mono text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="p-2 border border-slate-200">
                      <span className="inline-block px-1.5 py-0.2 rounded text-[9.5px] font-semibold bg-slate-200 text-slate-800">
                        {item.categoria || 'Material'}
                      </span>
                    </td>
                    <td className="p-2 border border-slate-200">
                      <div className="font-semibold text-slate-900">{item.nome}</div>
                      {item.codigo && (
                        <span className="text-[9.5px] font-mono text-slate-400">
                          Cód: {item.codigo}
                        </span>
                      )}
                      {item.negado && item.motivo_negacao && (
                        <div className="text-[10px] text-rose-700 font-medium mt-0.5">
                          🚫 Item Negado / Recusado: {item.motivo_negacao}
                        </div>
                      )}
                      {item.divergencia && item.divergencia_motivo && (
                        <div className="text-[10px] text-amber-700 font-medium mt-0.5">
                          ⚠️ Divergência: {item.divergencia_motivo}
                        </div>
                      )}
                    </td>
                    <td className="p-2 border border-slate-200 text-center font-mono">
                      {item.unidade || 'UN'}
                    </td>
                    <td className="p-2 border border-slate-200 text-right font-mono font-bold text-slate-700">
                      {item.quantidade_enviada}
                    </td>
                    <td className="p-2 border border-slate-200 text-right font-mono font-bold text-slate-900">
                      {item.negado ? (
                        <span className="text-rose-700">0 (Negado)</span>
                      ) : item.confirmado ? (
                        item.quantidade_recebida
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="p-2 border border-slate-200 text-center">
                      {item.negado ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                          Recusado em{' '}
                          {item.data_confirmacao
                            ? formatDate(item.data_confirmacao)
                            : formatDate(delivery.updated)}
                        </span>
                      ) : item.confirmado ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                          <CheckCircle className="h-3 w-3" />
                          Recebido em{' '}
                          {item.data_confirmacao
                            ? formatDate(item.data_confirmacao)
                            : formatDate(delivery.updated)}
                        </span>
                      ) : (
                        <span className="text-[10px] text-amber-600 font-semibold">
                          Aguardando confirmação
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold text-slate-900 text-[11px]">
                  <td colSpan={4} className="p-2 border border-slate-200 text-right uppercase">
                    Totais Gerais:
                  </td>
                  <td className="p-2 border border-slate-200 text-right font-mono">
                    {totalEnviado}
                  </td>
                  <td className="p-2 border border-slate-200 text-right font-mono text-emerald-800">
                    {totalRecebido}
                  </td>
                  <td className="p-2 border border-slate-200 text-center text-[10px] font-normal text-slate-500">
                    {allConfirmed ? '100% conferido' : 'Conferência pendente'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* OBSERVAÇÕES */}
          {delivery.observacoes && (
            <div className="mb-6 p-2.5 bg-slate-50 border border-slate-200 rounded text-[11px]">
              <span className="font-bold text-slate-700 block mb-0.5">Observações da Entrega:</span>
              <p className="text-slate-600">{delivery.observacoes}</p>
            </div>
          )}

          {/* ASSINATURA ELETRÔNICA DO TÉCNICO E DA EMPRESA */}
          <div className="mt-8 pt-4 border-t-2 border-slate-300 page-break-inside-avoid">
            <div className="flex items-center justify-between text-xs mb-8">
              <span className="font-semibold text-slate-700">
                Data do Termo e Confirmação Eletrônica: <strong>{dataTermo}</strong>
              </span>
              <div className="flex items-center gap-1 text-slate-500 text-[10px] font-mono">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                Hash de Autenticidade: {delivery.termo_hash || `TR-${delivery.id}`}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-10 text-center">
              {/* Assinatura do Técnico */}
              <div className="space-y-1">
                <div className="border-b-2 border-slate-800 w-4/5 mx-auto pb-1 min-h-[40px] flex items-end justify-center font-bold font-mono text-teal-900 text-sm">
                  [CONFIRMAÇÃO ELETRÔNICA ITEM A ITEM]
                </div>
                <div className="font-bold text-slate-950 uppercase pt-1">{tecnicoNome}</div>
                <div className="text-[10px] text-slate-500">
                  Técnico Responsável pelo Recebimento
                </div>
                <div className="text-[9px] text-emerald-700 font-medium">
                  Confirmado via sistema em {dataTermo}
                </div>
              </div>

              {/* Responsável pelo Almoxarifado / Matriz */}
              <div className="space-y-1">
                <div className="border-b-2 border-slate-800 w-4/5 mx-auto pb-1 min-h-[40px] flex items-end justify-center">
                  <img
                    src={company?.assinatura_url || rdAssinaturaUrl}
                    alt="Assinatura"
                    className="max-h-12 object-contain"
                    onError={(e) => {
                      ;(e.currentTarget as HTMLImageElement).src = rdAssinaturaUrl
                    }}
                  />
                </div>
                <div className="font-bold text-slate-950 uppercase pt-1">
                  {company?.responsavel_tecnico || 'Rogério Delfrate'}
                </div>
                <div className="text-[10px] text-slate-500">
                  {company?.crea_responsavel || 'CREA-SP 5069999999'} •{' '}
                  {company?.nome || 'RD TELECOM'}
                </div>
                <div className="text-[9px] text-slate-400">Expedição Estoque Central</div>
              </div>
            </div>
          </div>

          {/* RODAPÉ DO DOCUMENTO */}
          <div className="mt-12 pt-3 border-t border-slate-200 text-center text-[9px] text-slate-400">
            Documento gerado automaticamente pelo ERP RD Telecom • Sistema de Gestão Empresarial
            v0.0.93 • Validade jurídica de comprovação de entrega e recebimento de ferramentas,
            materiais, uniformes e EPIs.
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
