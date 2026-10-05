import React, { useRef } from 'react'
import { rdLogoUrl } from '@/assets/logo'
import { rdAssinaturaUrl } from '@/assets/assinatura'
import {
  CustomerModel,
  ServiceOrderModel,
  CompanySettingsModel,
  ServiceOrderNoteModel,
} from '@/types/erp'
import {
  formatCurrency,
  formatDate,
  formatCPFCNPJ,
  formatPhone,
  formatCEP,
  formatDateTime,
} from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import {
  Printer,
  Calendar,
  Building,
  Mail,
  Phone,
  Globe,
  Instagram,
  Facebook,
  UserCheck,
  Wrench,
  Package,
  Clock,
  Car,
  QrCode,
  FileText,
  CheckCircle2,
} from 'lucide-react'

export interface ServiceOrderDocItem {
  id?: string
  produtoId?: string
  tipo?: 'produto' | 'servico'
  nome: string
  quantidade: number
  unidade?: string
  preco?: number
  subtotal?: number
}

export interface ServiceOrderDocumentLayoutProps {
  order: Partial<ServiceOrderModel>
  client: CustomerModel | null
  items: ServiceOrderDocItem[]
  notes?: ServiceOrderNoteModel[]
  company: CompanySettingsModel | null
  responsavelNome?: string
}

export default function ServiceOrderDocumentLayout({
  order,
  client,
  items = [],
  notes = [],
  company,
  responsavelNome,
}: ServiceOrderDocumentLayoutProps) {
  const printRef = useRef<HTMLDivElement>(null)

  const handlePrint = () => {
    window.print()
  }

  // Separar itens e materiais
  const produtos = items.filter((i) => i.tipo === 'produto')
  const servicos = items.filter((i) => i.tipo !== 'produto')

  const totalMateriais = produtos.reduce((acc, it) => acc + (it.subtotal || 0), 0)
  const totalServicos = servicos.reduce((acc, it) => acc + (it.subtotal || 0), 0)
  const totalGeral = order.total ?? totalMateriais + totalServicos

  // Identificação e Dados Completos da Empresa (RD ENGENHARIA E SEGURANÇA LTDA)
  const empresaRazao = company?.nome || 'RD ENGENHARIA E SEGURANÇA LTDA'
  const empresaFantasia = 'RD Engenharia e Segurança'
  const empresaCnpj = company?.cnpj || '34.324.237/0001-40'
  const empresaEndereco =
    company?.endereco ||
    'Rua Rosa-de-Jerico, 250, A - Jardim Pedro José Nunes, São Paulo-SP - CEP 08061-060'
  const empresaTelefone = company?.telefone || '11 2638-3215'
  const empresaWhatsapp = company?.telefone || '11 2638-3215'
  const empresaEmail = company?.email_contato || 'rogerio.delfrate@rd-engseg.com'
  const empresaSlogan = company?.slogan || 'Experiência em segurança'
  const empresaLogo = company?.logo_url?.trim() || rdLogoUrl
  // Assinatura oficial: se explicitamente vazia string "none" oculta; caso contrário usa o configurado na empresa ou fallback no asset oficial rdAssinaturaUrl
  const empresaAssinatura =
    company?.assinatura_url?.trim() === 'none'
      ? ''
      : company?.assinatura_url?.trim() || rdAssinaturaUrl
  const empresaSite = 'rd-engseg.com'
  const empresaRedes = '@rdengseg'

  const dataAberturaFmt = order.data_abertura
    ? formatDate(order.data_abertura)
    : formatDate(new Date().toISOString())
  const dataConclusaoFmt = order.data_conclusao ? formatDate(order.data_conclusao) : 'Em execução'

  return (
    <div className="bg-slate-200/70 min-h-screen py-4 sm:py-8 px-2 sm:px-4 text-slate-800 font-sans print:bg-white print:min-h-0 print:p-0">
      {/* Botão Superior para Imprimir (oculto na impressão) */}
      <div className="max-w-4xl mx-auto mb-4 flex items-center justify-between print:hidden">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Documento do Cliente:
          </span>
          <span className="font-mono text-blue-950 bg-blue-100/80 border border-blue-200/80 px-2.5 py-0.5 rounded text-xs font-bold">
            {order.numero || 'OS-NOVA'}
          </span>
        </div>

        <Button
          size="sm"
          onClick={handlePrint}
          className="bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold h-8 shadow-sm transition-all"
        >
          <Printer className="mr-1.5 h-3.5 w-3.5" /> Imprimir / Salvar PDF
        </Button>
      </div>

      {/* DOCUMENTO PRINCIPAL (A4 Corporativo RD) */}
      <div
        ref={printRef}
        className="max-w-4xl mx-auto bg-white text-slate-900 shadow-xl border border-slate-200/80 rounded-sm p-6 sm:p-10 print:p-0 print:border-0 print:shadow-none print:max-w-none print:m-0"
        style={{
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
          color: '#0f172a',
          lineHeight: '1.45',
        }}
      >
        {/* ======================================================== */}
        {/* 1. CABEÇALHO INSTITUCIONAL AZUL CORPORATIVO + ÂMBAR      */}
        {/* ======================================================== */}
        <div className="rounded-lg overflow-hidden border border-blue-950/20 shadow-sm mb-6 print:rounded-none print:shadow-none print:border-b print:border-t-0 print:border-l-0 print:border-r-0 print:border-blue-950">
          <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-slate-900 text-white px-5 sm:px-6 py-4 relative">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600" />

            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-1">
              <div className="flex items-center gap-3.5">
                <div className="h-11 w-11 sm:h-12 sm:w-12 bg-white rounded-md p-1 shadow-xs flex items-center justify-center shrink-0">
                  <img
                    src={empresaLogo}
                    alt="RD Engenharia e Segurança"
                    className="max-h-full max-w-full object-contain"
                    onError={(e) => {
                      ;(e.currentTarget as HTMLImageElement).src = rdLogoUrl
                    }}
                  />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] sm:text-[11px] font-black tracking-widest text-amber-400 uppercase">
                      RD ENGENHARIA E SEGURANÇA
                    </span>
                    <span className="hidden sm:inline-block h-1 w-1 rounded-full bg-amber-400" />
                    <span className="hidden sm:inline-block text-[10px] text-blue-200 font-medium">
                      {empresaSlogan}
                    </span>
                  </div>
                  <h1 className="text-base sm:text-lg font-black tracking-tight text-white uppercase mt-0.5">
                    ORDEM DE SERVIÇO TÉCNICA
                  </h1>
                </div>
              </div>

              <div className="flex sm:flex-col items-end justify-between sm:justify-center w-full sm:w-auto border-t sm:border-t-0 border-blue-800/60 pt-2 sm:pt-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-blue-200 uppercase font-semibold">Nº:</span>
                  <span className="font-mono text-xs sm:text-sm font-black text-amber-400 bg-blue-950/80 px-2 py-0.5 rounded border border-blue-800">
                    {order.numero || 'OS-NOVA'}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-blue-100 font-medium mt-1">
                  <div className="flex items-center gap-1">
                    <Calendar className="h-3 w-3 text-amber-400" />
                    <span>Abertura: {dataAberturaFmt}</span>
                  </div>
                  <span className="text-blue-300 text-[10px]">
                    • Status: <strong>{order.status || 'Aberta'}</strong>
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-slate-50 border-t border-slate-200 px-5 sm:px-6 py-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-blue-950 bg-blue-100/70 border border-blue-200 px-2 py-0.5 rounded">
                Finalidade
              </span>
              <span className="text-xs sm:text-sm font-bold text-slate-900 tracking-tight">
                {order.descricao || 'Atendimento Técnico em Campo'}
              </span>
            </div>
            <span className="hidden md:inline-block text-[10px] text-slate-500 font-medium">
              Engenharia & Soluções em Segurança Eletrônica
            </span>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 2. DADOS DO CLIENTE & CONTATOS                           */}
        {/* ======================================================== */}
        <div className="mb-6 rounded-lg border border-slate-200 bg-gradient-to-b from-white to-slate-50/50 p-4 sm:p-5 shadow-2xs page-break-inside-avoid">
          <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-200">
            <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-blue-950">
              <UserCheck className="h-3.5 w-3.5 text-amber-500" />
              <span>Cliente / Local de Atendimento</span>
            </div>
            {client?.documento && (
              <span className="text-[11px] font-mono font-semibold text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded">
                CNPJ/CPF: {formatCPFCNPJ(client.documento)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1">
              <div className="text-sm font-black text-slate-900 leading-tight">
                {client?.nome_razao || 'Cliente não informado'}
              </div>
              {client?.nome_fantasia && client.nome_fantasia !== client.nome_razao && (
                <div className="text-xs font-semibold text-slate-600">
                  Nome Fantasia: {client.nome_fantasia}
                </div>
              )}
              <div className="text-slate-600 leading-relaxed text-[11px] pt-1">
                {client?.logradouro ? (
                  <div>
                    {client.logradouro}
                    {client.numero ? `, ${client.numero}` : ''}
                    {client.complemento ? ` - ${client.complemento}` : ''}
                  </div>
                ) : null}
                {(client?.bairro || client?.cidade || client?.uf) && (
                  <div>
                    {client.bairro ? `${client.bairro}, ` : ''}
                    {client.cidade || ''}
                    {client.uf ? ` - ${client.uf}` : ''}
                  </div>
                )}
                {client?.cep && <div>CEP: {formatCEP(client.cep)}</div>}
              </div>
            </div>

            <div className="space-y-1.5 md:border-l md:border-slate-200 md:pl-4 text-slate-700">
              {client?.contato_nome && (
                <div className="flex items-center gap-2">
                  <span className="text-slate-500">Contato:</span>
                  <span className="font-semibold text-slate-900">{client.contato_nome}</span>
                </div>
              )}
              {client?.telefone && (
                <div className="flex items-center gap-2">
                  <Phone className="h-3.5 w-3.5 text-blue-900 shrink-0" />
                  <span className="font-medium">{formatPhone(client.telefone)}</span>
                </div>
              )}
              {client?.email && (
                <div className="flex items-center gap-2">
                  <Mail className="h-3.5 w-3.5 text-blue-900 shrink-0" />
                  <span className="font-medium">{client.email}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 3. PARÂMETROS DE EXECUÇÃO EM CAMPO (PERÍODO / HORÁRIOS)   */}
        {/* ======================================================== */}
        <div className="mb-6 rounded-lg border border-slate-200 bg-white p-4 shadow-2xs page-break-inside-avoid">
          <div className="flex items-center gap-1.5 pb-2 mb-3 border-b border-slate-100">
            <Clock className="h-4 w-4 text-blue-900" />
            <h2 className="text-xs font-black uppercase tracking-wider text-blue-950">
              Dados de Execução Técnica & Cronograma
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-2.5 rounded bg-slate-50 border border-slate-100">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">
                Responsável Técnico
              </span>
              <span className="font-bold text-slate-900 block mt-0.5">
                {responsavelNome || 'Equipe Técnica RD'}
              </span>
            </div>

            <div className="p-2.5 rounded bg-slate-50 border border-slate-100">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">
                Período / Datas
              </span>
              <span className="font-semibold text-slate-900 block mt-0.5">
                {dataAberturaFmt} até {dataConclusaoFmt}
              </span>
            </div>

            <div className="p-2.5 rounded bg-slate-50 border border-slate-100">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">
                Horário da Atividade
              </span>
              <span className="font-mono font-semibold text-slate-900 block mt-0.5">
                {order.hora_inicio || '08:30'} às {order.hora_fim || '17:30'}
              </span>
            </div>

            <div className="p-2.5 rounded bg-slate-50 border border-slate-100">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">
                Prioridade do Atendimento
              </span>
              <span className="font-bold text-blue-950 block mt-0.5">
                {order.prioridade || 'Média'}
              </span>
            </div>
          </div>

          {(order.veiculo_utilizado || order.numero_serie_instalado) && (
            <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {order.veiculo_utilizado && (
                <div className="flex items-center gap-2 text-slate-700">
                  <Car className="h-3.5 w-3.5 text-blue-900 shrink-0" />
                  <span>
                    Veículo alocado: <strong>{order.veiculo_utilizado}</strong>
                  </span>
                </div>
              )}
              {order.numero_serie_instalado && (
                <div className="flex items-center gap-2 text-slate-700">
                  <QrCode className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  <span>
                    Nº de Série / Equipamento:{' '}
                    <strong className="font-mono">{order.numero_serie_instalado}</strong>
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ======================================================== */}
        {/* 4. ESCOPO DO SERVIÇO EXECUTADO                            */}
        {/* ======================================================== */}
        <div className="mb-6 rounded-lg border border-slate-200 bg-white shadow-2xs overflow-hidden page-break-inside-avoid">
          <div className="bg-slate-100/80 px-4 py-2 border-b border-slate-200 flex items-center gap-2">
            <Wrench className="h-3.5 w-3.5 text-blue-950" />
            <h2 className="text-xs font-black uppercase tracking-wider text-blue-950">
              Descrição do Serviço & Parecer Técnico
            </h2>
          </div>
          <div className="p-4 border-l-4 border-blue-900 bg-gradient-to-r from-blue-50/20 to-white text-xs text-slate-700 leading-relaxed whitespace-pre-line">
            {order.descricao || 'Atendimento técnico de inspeção, instalação e manutenção.'}
          </div>
        </div>

        {/* ======================================================== */}
        {/* 5. TABELA DE MATERIAIS / PEÇAS PREVISTAS OU UTILIZADAS   */}
        {/* ======================================================== */}
        <div className="mb-6 rounded-lg border border-slate-200 shadow-2xs overflow-hidden page-break-inside-avoid">
          <div className="bg-gradient-to-r from-blue-950 to-blue-900 text-white px-4 py-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-amber-400" />
              <h3 className="text-xs font-black uppercase tracking-wider text-white">
                Materiais, Peças & Componentes Utilizados
              </h3>
            </div>
            <span className="text-[10px] text-blue-200 font-semibold uppercase">
              {produtos.length} {produtos.length === 1 ? 'item' : 'itens'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 font-bold text-[11px]">
                  <th className="py-2.5 px-3.5 text-slate-900">Item / Material</th>
                  <th className="py-2.5 px-3 text-center w-24 text-slate-900">Unidade</th>
                  <th className="py-2.5 px-3 text-center w-20 text-slate-900">Qtd.</th>
                  <th className="py-2.5 px-3 text-right w-28 text-slate-900">Valor Unit.</th>
                  <th className="py-2.5 px-3.5 text-right w-28 text-slate-900">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {produtos.length > 0 ? (
                  produtos.map((p, idx) => (
                    <tr key={p.id || idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                      <td className="py-2.5 px-3.5 font-bold text-slate-900">{p.nome}</td>
                      <td className="py-2.5 px-3 text-center text-slate-600 font-medium">
                        {p.unidade || 'UN'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-900">
                        {p.quantidade}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {p.preco ? formatCurrency(p.preco) : '-'}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-blue-950">
                        {p.subtotal ? formatCurrency(p.subtotal) : '-'}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="py-4 px-3.5 text-center text-slate-400 italic">
                      Nenhum material adicional alocado nesta ordem.
                    </td>
                  </tr>
                )}
              </tbody>
              {totalMateriais > 0 && (
                <tfoot>
                  <tr className="bg-slate-100/90 border-t border-slate-200 font-bold text-xs">
                    <td colSpan={4} className="py-2 px-3.5 text-right text-slate-700 uppercase">
                      Subtotal Materiais:
                    </td>
                    <td className="py-2 px-3.5 text-right font-mono text-blue-950 font-black">
                      {formatCurrency(totalMateriais)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 6. TABELA DE SERVIÇOS TÉCNICOS                            */}
        {/* ======================================================== */}
        {servicos.length > 0 && (
          <div className="mb-6 rounded-lg border border-slate-200 shadow-2xs overflow-hidden page-break-inside-avoid">
            <div className="bg-gradient-to-r from-blue-950 to-blue-900 text-white px-4 py-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-amber-400" />
                <h3 className="text-xs font-black uppercase tracking-wider text-white">
                  Mão de Obra Técnica & Serviços Executados
                </h3>
              </div>
              <span className="text-[10px] text-blue-200 font-semibold uppercase">
                {servicos.length} {servicos.length === 1 ? 'item' : 'itens'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 font-bold text-[11px]">
                    <th className="py-2.5 px-3.5 text-slate-900">Serviço Técnico</th>
                    <th className="py-2.5 px-3 text-center w-24 text-slate-900">Unidade</th>
                    <th className="py-2.5 px-3 text-center w-20 text-slate-900">Qtd.</th>
                    <th className="py-2.5 px-3 text-right w-28 text-slate-900">Valor Unit.</th>
                    <th className="py-2.5 px-3.5 text-right w-28 text-slate-900">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {servicos.map((s, idx) => (
                    <tr key={s.id || idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                      <td className="py-2.5 px-3.5 font-bold text-slate-900">{s.nome}</td>
                      <td className="py-2.5 px-3 text-center text-slate-600 font-medium">
                        {s.unidade || 'SV'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-900">
                        {s.quantidade}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {s.preco ? formatCurrency(s.preco) : '-'}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-blue-950">
                        {s.subtotal ? formatCurrency(s.subtotal) : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                {totalServicos > 0 && (
                  <tfoot>
                    <tr className="bg-slate-100/90 border-t border-slate-200 font-bold text-xs">
                      <td colSpan={4} className="py-2 px-3.5 text-right text-slate-700 uppercase">
                        Subtotal Serviços:
                      </td>
                      <td className="py-2 px-3.5 text-right font-mono text-blue-950 font-black">
                        {formatCurrency(totalServicos)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* 7. QUADRO DE VALOR TOTAL (SE HOUVER COBRANÇA)            */}
        {/* ======================================================== */}
        {totalGeral > 0 && (
          <div className="mb-6 flex justify-end page-break-inside-avoid">
            <div className="w-full sm:w-80 rounded-lg overflow-hidden border border-blue-950/20 shadow-sm bg-white">
              <div className="bg-gradient-to-r from-blue-950 to-blue-900 text-white px-4 py-3 flex items-center justify-between border-t-2 border-amber-400">
                <div>
                  <span className="text-xs font-black uppercase tracking-wider text-amber-400 block">
                    VALOR TOTAL DA OS
                  </span>
                  <span className="text-[10px] text-blue-200 font-normal">
                    Serviços e materiais inclusos
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-lg sm:text-xl font-black font-mono text-white tracking-tight">
                    {formatCurrency(totalGeral)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* 8. APONTAMENTOS TÉCNICOS REGISTRADOS                      */}
        {/* ======================================================== */}
        {notes.length > 0 && (
          <div className="mb-6 rounded-lg border border-slate-200 bg-white p-4 shadow-2xs page-break-inside-avoid">
            <div className="flex items-center gap-1.5 pb-2 mb-2 border-b border-slate-100">
              <FileText className="h-4 w-4 text-blue-900" />
              <h2 className="text-xs font-black uppercase tracking-wider text-blue-950">
                Observações de Campo & Apontamentos Técnicos
              </h2>
            </div>
            <div className="space-y-2 text-xs">
              {notes.map((n, idx) => (
                <div
                  key={n.id || idx}
                  className="p-2.5 rounded bg-slate-50 border border-slate-100"
                >
                  <div className="flex justify-between text-[10px] text-slate-500 mb-0.5">
                    <span className="font-semibold text-slate-700">
                      {n.expand?.criado_por?.name || 'Técnico Responsável'}
                    </span>
                    <span>{n.created ? formatDateTime(n.created) : ''}</span>
                  </div>
                  <p className="text-slate-700 whitespace-pre-wrap">{n.texto}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* 8.1. OBSERVAÇÕES GERAIS E CONDIÇÕES DA EMPRESA           */}
        {/* ======================================================== */}
        {company?.texto_padrao_observacoes && (
          <div className="mb-6 rounded-lg border border-slate-200 bg-white shadow-2xs overflow-hidden page-break-inside-avoid">
            <div className="bg-gradient-to-r from-blue-950 to-blue-900 text-white px-4 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                <FileText className="h-3.5 w-3.5 text-amber-400" />
                <h2 className="text-xs font-black uppercase tracking-wider text-white">
                  Observações Gerais & Condições de Execução
                </h2>
              </div>
              <span className="text-[10px] text-blue-200 font-medium">
                RD Engenharia e Segurança
              </span>
            </div>
            <div className="p-4 border-l-4 border-amber-500 bg-gradient-to-r from-amber-50/20 via-white to-white">
              <div className="text-xs text-slate-800 whitespace-pre-line leading-relaxed font-normal">
                {company.texto_padrao_observacoes}
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* 9. ASSINATURAS E TERMO DE ACEITE TÉCNICO                 */}
        {/* ======================================================== */}
        <div className="pt-6 mb-8 border-t border-slate-200 page-break-inside-avoid">
          <p className="text-center text-xs italic text-slate-500 mb-1">
            "Atesto a execução e entrega técnica dos serviços e materiais acima discriminados."
          </p>
          <p className="text-center text-xs font-bold text-slate-800 mb-8">
            São Paulo - SP,{' '}
            {dataConclusaoFmt !== 'Em execução' ? dataConclusaoFmt : dataAberturaFmt}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 text-center text-xs pt-2">
            <div className="space-y-1">
              {/* Linha com assinatura manuscrita opcional renderizada sobreposta/acima */}
              <div
                className="relative w-4/5 mx-auto h-20 flex flex-col justify-end print:h-20"
                style={{
                  breakInside: 'avoid',
                  pageBreakInside: 'avoid',
                  WebkitPrintColorAdjust: 'exact',
                  printColorAdjust: 'exact',
                }}
              >
                {empresaAssinatura ? (
                  <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none pb-1 print:z-20">
                    <img
                      src={empresaAssinatura}
                      alt="Assinatura Manuscrita do Responsável Técnico"
                      className="max-w-[200px] max-h-[75px] object-contain select-none transform -rotate-1 drop-shadow-2xs print:max-h-[75px] print:block print:opacity-100"
                      style={{
                        WebkitPrintColorAdjust: 'exact',
                        printColorAdjust: 'exact',
                      }}
                      onError={(e) => {
                        ;(e.currentTarget as HTMLImageElement).src = rdAssinaturaUrl
                      }}
                    />
                  </div>
                ) : null}
                <div className="border-b-2 border-slate-400 w-full relative z-10" />
              </div>
              <div className="font-black text-blue-950 text-xs uppercase tracking-tight pt-1">
                {responsavelNome || 'Técnico Responsável RD'}
              </div>
              <div className="text-slate-600 text-[11px]">{empresaRazao}</div>
            </div>

            <div className="space-y-1">
              <div className="relative w-4/5 mx-auto h-20 flex flex-col justify-end">
                <div className="border-b-2 border-slate-400 w-full" />
              </div>
              <div className="font-black text-slate-900 text-xs pt-1">
                {client?.nome_razao || 'Aceite do Cliente'}
              </div>
              <div className="text-slate-600 text-[11px]">Responsável / Solicitante</div>
              <div className="text-[10px] text-slate-400">
                Data do Recebimento: _____/_____/202___
              </div>
            </div>
          </div>
        </div>

        {/* Espaçador de final de documento na tela para não colar no rodapé */}
        <div className="print-doc-bottom-spacer print:h-3" />

        {/* ======================================================== */}
        {/* 10. RODAPÉ INSTITUCIONAL RD (COMPACTO, NEUTRO, TODAS AS PÁGINAS) */}
        {/* Em 1 a 2 linhas, sem cor laranja/âmbar, dados essenciais: */}
        {/* Razão social, CNPJ, Contatos, Endereço resumido, Web/Redes */}
        {/* ======================================================== */}
        <div className="document-page-footer mt-8 pt-2.5 border-t border-slate-300 text-slate-600 text-[9px] leading-tight select-none">
          {/* Linha 1: Razão Social, CNPJ, Telefone/WhatsApp e E-mail */}
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
            <div className="flex items-center flex-wrap gap-x-1.5 text-slate-700">
              <span className="font-bold text-slate-800 uppercase tracking-tight">
                {empresaRazao}
              </span>
              <span className="text-slate-400">•</span>
              <span className="font-medium text-slate-600">
                CNPJ: <span className="font-mono">{empresaCnpj}</span>
              </span>
            </div>

            <div className="flex items-center flex-wrap gap-x-2 text-slate-600">
              <span className="inline-flex items-center gap-1">
                <Phone className="h-2.5 w-2.5 text-slate-500 shrink-0" />
                <span>{empresaWhatsapp || empresaTelefone}</span>
              </span>
              {empresaEmail && (
                <>
                  <span className="text-slate-400">•</span>
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-2.5 w-2.5 text-slate-500 shrink-0" />
                    <span>{empresaEmail}</span>
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Linha 2: Endereço resumido, Site e Redes sociais (tudo em tons neutros, sem laranja) */}
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-slate-500 border-t border-slate-100 pt-1">
            <span className="truncate max-w-[550px] text-[8.5px]">{empresaEndereco}</span>
            <div className="flex items-center gap-2 text-[8.5px] text-slate-500 shrink-0">
              {empresaSite && <span>{empresaSite}</span>}
              {empresaRedes && (
                <>
                  <span className="text-slate-300">•</span>
                  <span>{empresaRedes}</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
