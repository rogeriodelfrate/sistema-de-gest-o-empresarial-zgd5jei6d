import React, { useRef } from 'react'
import { rdLogoUrl } from '@/assets/logo'
import { rdAssinaturaUrl } from '@/assets/assinatura'
import { resolveCompanyLogoUrl, handleCompanyLogoError } from '@/lib/companyLogo'
import { resolveServiceOrderFileUrl } from '@/services/serviceOrderFiles'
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
  Camera,
  MapPin,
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
  canSeePrices?: boolean
  executionAddress?: any
}

export default function ServiceOrderDocumentLayout({
  order,
  client,
  items = [],
  notes = [],
  company,
  responsavelNome,
  canSeePrices = true,
  executionAddress,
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
  const empresaLogo = resolveCompanyLogoUrl(company?.logo_url)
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
                    onError={handleCompanyLogoError}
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

          {/* Dados do Cliente e Endereço de Execução da Unidade */}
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

              {/* Local de Execução da Atividade (Unidade Selecionada ou Sede) */}
              <div className="mt-2 p-2.5 rounded bg-amber-50/50 border border-amber-200">
                <div className="text-[10px] font-bold uppercase text-amber-900 flex items-center gap-1">
                  <MapPin className="h-3 w-3 text-amber-600" />
                  Local de Execução:{' '}
                  <span className="text-slate-900">
                    {executionAddress?.nome_unidade || 'Unidade Principal / Matriz'}
                  </span>
                </div>
                <div className="text-slate-700 text-[11px] pt-1 leading-relaxed">
                  {(() => {
                    const addrToUse = executionAddress || client
                    if (!addrToUse) return <span>Endereço não informado</span>
                    return (
                      <>
                        {addrToUse.logradouro ? (
                          <div>
                            {addrToUse.logradouro}
                            {addrToUse.numero ? `, ${addrToUse.numero}` : ''}
                            {addrToUse.complemento ? ` - ${addrToUse.complemento}` : ''}
                          </div>
                        ) : null}
                        {(addrToUse.bairro || addrToUse.cidade || addrToUse.uf) && (
                          <div>
                            {addrToUse.bairro ? `${addrToUse.bairro}, ` : ''}
                            {addrToUse.cidade || ''}
                            {addrToUse.uf ? ` - ${addrToUse.uf}` : ''}
                          </div>
                        )}
                        {addrToUse.cep && <div>CEP: {formatCEP(addrToUse.cep)}</div>}
                      </>
                    )
                  })()}
                </div>
              </div>
            </div>

            <div className="space-y-1.5 md:border-l md:border-slate-200 md:pl-4 text-slate-700">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Contato no Local
              </div>
              {(executionAddress?.contato_nome || client?.contato_nome) && (
                <div className="flex items-center gap-2">
                  <span className="text-slate-500">Responsável:</span>
                  <span className="font-semibold text-slate-900">
                    {executionAddress?.contato_nome || client?.contato_nome}
                  </span>
                </div>
              )}
              {(executionAddress?.contato_telefone || client?.telefone) && (
                <div className="flex items-center gap-2">
                  <Phone className="h-3.5 w-3.5 text-blue-900 shrink-0" />
                  <span className="font-medium">
                    {formatPhone(executionAddress?.contato_telefone || client?.telefone || '')}
                  </span>
                </div>
              )}
              {client?.email && (
                <div className="flex items-center gap-2">
                  <Mail className="h-3.5 w-3.5 text-blue-900 shrink-0" />
                  <span className="font-medium">{client.email}</span>
                </div>
              )}
              {client?.logradouro &&
                executionAddress?.nome_unidade &&
                executionAddress.nome_unidade !== 'Matriz / Principal' && (
                  <div className="pt-2 text-[10px] text-slate-400 border-t border-slate-100">
                    <span className="font-semibold">Sede / Faturamento:</span> {client.cidade}/
                    {client.uf}
                  </div>
                )}
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 3. PARÂMETROS DE EXECUÇÃO EM CAMPO & CRONOGRAMA PREVISTO */}
        {/* ======================================================== */}
        <div className="mb-6 rounded-lg border border-slate-200 bg-white p-4 shadow-2xs page-break-inside-avoid">
          <div className="flex items-center gap-1.5 pb-2 mb-3 border-b border-slate-100">
            <Clock className="h-4 w-4 text-blue-900" />
            <h2 className="text-xs font-black uppercase tracking-wider text-blue-950">
              Cronograma Previsto & Execução Técnica em Campo
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs mb-3">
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
                Data de Abertura
              </span>
              <span className="font-semibold text-slate-900 block mt-0.5">{dataAberturaFmt}</span>
            </div>

            <div className="p-2.5 rounded bg-slate-50 border border-slate-100">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">
                Previsão de Início
              </span>
              <span className="font-mono font-semibold text-slate-900 block mt-0.5">
                {order.data_inicio_prevista
                  ? `${formatDate(order.data_inicio_prevista)} ${order.horario_inicio_previsto || ''}`
                  : 'Não agendado'}
              </span>
            </div>

            <div className="p-2.5 rounded bg-slate-50 border border-slate-100">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">
                Previsão de Conclusão
              </span>
              <span className="font-mono font-semibold text-slate-900 block mt-0.5">
                {order.data_conclusao_prevista
                  ? `${formatDate(order.data_conclusao_prevista)} ${order.horario_conclusao_previsto || ''}`
                  : 'Não agendado'}
              </span>
            </div>
          </div>

          {/* Execução Real e Status de Conclusão */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2 border-t border-slate-100">
            <div className="p-2 rounded bg-emerald-50/50 border border-emerald-100">
              <span className="text-[10px] text-emerald-800 font-bold uppercase block">
                Início Real Gravado
              </span>
              <span className="font-mono font-semibold text-emerald-950 block mt-0.5">
                {order.data_inicio_real
                  ? `${formatDate(order.data_inicio_real)}${order.hora_inicio_real || order.hora_inicio ? ` às ${order.hora_inicio_real || order.hora_inicio}` : ''}`
                  : order.hora_inicio_real || order.hora_inicio
                    ? `${order.hora_inicio_real || order.hora_inicio}`
                    : '-'}
              </span>
            </div>

            <div className="p-2 rounded bg-blue-50/50 border border-blue-100">
              <span className="text-[10px] text-blue-800 font-bold uppercase block">
                Término Real Gravado
              </span>
              <span className="font-mono font-semibold text-blue-950 block mt-0.5">
                {(() => {
                  const horaFim = order.hora_fim_real || order.hora_fim || ''
                  const dataFim = order.data_fim_real || order.data_conclusao || ''
                  if (dataFim && horaFim) {
                    return `${formatDate(dataFim)} às ${horaFim}`
                  }
                  if (dataFim) {
                    return formatDate(dataFim)
                  }
                  if (horaFim) {
                    return `às ${horaFim}`
                  }
                  return dataConclusaoFmt
                })()}
              </span>
            </div>

            <div className="p-2 rounded bg-slate-50 border border-slate-100">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">
                Status de Conclusão
              </span>
              <span className="font-bold text-slate-900 block mt-0.5">
                {order.status_conclusao || order.status || 'Em Aberto'}
              </span>
            </div>

            <div className="p-2 rounded bg-slate-50 border border-slate-100">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">
                Prioridade
              </span>
              <span className="font-bold text-blue-950 block mt-0.5">
                {order.prioridade || 'Média'}
              </span>
            </div>
          </div>

          {order.pendencias_descricao && (
            <div className="mt-3 p-2.5 rounded bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <strong>Pendências registradas:</strong> {order.pendencias_descricao}
            </div>
          )}

          {order.numero_serie_instalado && (
            <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-700">
              <QrCode className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              <span>
                Equipamentos/Séries:{' '}
                <strong className="font-mono">{order.numero_serie_instalado}</strong>
              </span>
            </div>
          )}
        </div>
        {/* ======================================================== */}
        {/* 4. MOTIVO DA ABERTURA, OBSERVAÇÕES & RELATÓRIO TÉCNICO   */}
        {/* ======================================================== */}
        <div className="mb-6 rounded-lg border border-slate-200 bg-white shadow-2xs overflow-hidden page-break-inside-avoid">
          <div className="bg-slate-100/80 px-4 py-2 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Wrench className="h-3.5 w-3.5 text-blue-950" />
              <h2 className="text-xs font-black uppercase tracking-wider text-blue-950">
                Motivo da Abertura & Relatório da Atividade
              </h2>
            </div>
            {order.motivo_abertura && (
              <span className="text-[11px] font-bold text-blue-950 bg-blue-100/80 border border-blue-200 px-2.5 py-0.5 rounded">
                Motivo: {order.motivo_abertura}{' '}
                {order.motivo_abertura === 'Outro' && order.motivo_abertura_outro
                  ? `(${order.motivo_abertura_outro})`
                  : ''}
              </span>
            )}
          </div>
          <div className="p-4 space-y-3 text-xs text-slate-700 leading-relaxed">
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                Descrição da Demanda
              </span>
              <div className="p-2.5 rounded bg-slate-50 border border-slate-100">
                {order.descricao || 'Atendimento técnico de inspeção, instalação e manutenção.'}
              </div>
            </div>

            {order.observacoes_motivo && (
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                  Observações Relativas ao Motivo
                </span>
                <div className="p-2.5 rounded bg-slate-50 border border-slate-100 whitespace-pre-line">
                  {order.observacoes_motivo}
                </div>
              </div>
            )}

            {order.relatorio_atividade && (
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-blue-950 block mb-1">
                  Relatório da Atividade Executada
                </span>
                <div className="p-3 rounded bg-blue-50/30 border border-blue-100 whitespace-pre-line border-l-4 border-l-blue-900 font-medium">
                  {order.relatorio_atividade}
                </div>
              </div>
            )}

            {order.observacoes && (
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-blue-950 block mb-1">
                  Observações Gerais
                </span>
                <div className="p-3 rounded bg-slate-50 border border-slate-200 whitespace-pre-line text-slate-800">
                  {order.observacoes}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ======================================================== */}
        {/* RETIRADA E INSTALAÇÃO DE ITENS COM NÚMERO DE SÉRIE       */}
        {/* ======================================================== */}
        {Array.isArray(order.itens_serie_json) && order.itens_serie_json.length > 0 && (
          <div className="mb-6 rounded-lg border border-slate-200 shadow-2xs overflow-hidden page-break-inside-avoid">
            <div className="bg-slate-100/90 text-blue-950 px-4 py-2 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2">
                <QrCode className="h-4 w-4 text-amber-600" />
                <h3 className="text-xs font-black uppercase tracking-wider text-blue-950">
                  Retirada e Instalação de Itens com Número de Série
                </h3>
              </div>
              <span className="text-[10px] text-slate-500 font-semibold uppercase">
                {order.itens_serie_json.length} movimentação(ões)
              </span>
            </div>
            <div className="p-3 bg-white divide-y divide-slate-100">
              {order.itens_serie_json.map((s, idx) => (
                <div key={s.id || idx} className="py-2 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                        s.tipo === 'saida'
                          ? 'bg-blue-50 text-blue-800 border-blue-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {s.tipo === 'saida' ? 'Instalação (Saída)' : 'Retirada (Entrada)'}
                    </span>
                    <span className="font-bold text-slate-900">{s.item}</span>
                  </div>
                  <span className="font-mono text-slate-700 bg-slate-50 px-2 py-0.5 rounded border border-slate-200 font-semibold text-[11px]">
                    S/N: {s.numero_serie}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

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
                  {canSeePrices && (
                    <>
                      <th className="py-2.5 px-3 text-right w-28 text-slate-900">Valor Unit.</th>
                      <th className="py-2.5 px-3.5 text-right w-28 text-slate-900">Subtotal</th>
                    </>
                  )}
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
                      {canSeePrices && (
                        <>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                            {p.preco ? formatCurrency(p.preco) : '-'}
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-mono font-bold text-blue-950">
                            {p.subtotal ? formatCurrency(p.subtotal) : '-'}
                          </td>
                        </>
                      )}
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={canSeePrices ? 5 : 3}
                      className="py-4 px-3.5 text-center text-slate-400 italic"
                    >
                      Nenhum material adicional alocado nesta ordem.
                    </td>
                  </tr>
                )}
              </tbody>
              {canSeePrices && totalMateriais > 0 && (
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
        {/* 7. QUADRO DE VALOR TOTAL (VISÍVEL SOMENTE SE canSeePrices) */}
        {/* ======================================================== */}
        {canSeePrices && totalGeral > 0 && (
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
        {/* FOTOS DA OS (GALERIA ATÉ 5 FOTOS COM FALLBACK LEGADO)     */}
        {/* ======================================================== */}
        {(() => {
          // Extrair galeria de fotos ou criar fallback a partir da foto única legada
          const galeria =
            Array.isArray(order.fotos_galeria_json) && order.fotos_galeria_json.length > 0
              ? order.fotos_galeria_json
              : []

          const resolvedFotoLegada = resolveServiceOrderFileUrl(
            order,
            order.foto_arquivo || order.foto_url || '',
          )

          const fotosParaExibir =
            galeria.length > 0
              ? galeria
                  .map((g: any) => ({
                    url: resolveServiceOrderFileUrl(order, g.arquivo || g.url || ''),
                    timestamp: g.timestamp,
                    gps_texto: g.gps_texto,
                    legenda: typeof g.legenda === 'string' ? g.legenda : '',
                  }))
                  .filter((g) => Boolean(g.url))
              : resolvedFotoLegada
                ? [
                    {
                      url: resolvedFotoLegada,
                      timestamp: order.foto_timestamp,
                      gps_texto: order.foto_gps_texto,
                    },
                  ]
                : []

          if (fotosParaExibir.length === 0) return null

          return (
            <div
              className="mb-6 rounded-lg border border-slate-200 bg-white p-4 shadow-2xs page-break-inside-avoid print:block print:border-slate-300"
              style={{
                breakInside: 'avoid',
                pageBreakInside: 'avoid',
                WebkitPrintColorAdjust: 'exact',
                printColorAdjust: 'exact',
              }}
            >
              <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-100">
                <div className="flex items-center gap-1.5">
                  <Camera className="h-4 w-4 text-blue-900" />
                  <h2 className="text-xs font-black uppercase tracking-wider text-blue-950">
                    Registro Fotográfico da Instalação / Atendimento ({fotosParaExibir.length}{' '}
                    {fotosParaExibir.length === 1 ? 'foto' : 'fotos'})
                  </h2>
                </div>
              </div>

              {/* Grid responsivo 2 colunas com breakInside avoid para documento e impressão */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 print:grid-cols-2 print:gap-3">
                {fotosParaExibir.map((f, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col rounded border border-slate-200 bg-slate-50/50 p-2.5 space-y-2 print:border-slate-300 print:bg-white print:p-2"
                    style={{
                      breakInside: 'avoid',
                      pageBreakInside: 'avoid',
                      WebkitPrintColorAdjust: 'exact',
                      printColorAdjust: 'exact',
                    }}
                  >
                    <div className="w-full h-44 rounded overflow-hidden bg-slate-900 border border-slate-200 flex items-center justify-center print:h-40 print:border-slate-300 print:bg-white">
                      <img
                        src={f.url}
                        alt={`Foto ${idx + 1} da execução`}
                        className="w-full h-full object-contain max-h-44 print:max-h-40 print:object-contain print:block"
                        style={{
                          WebkitPrintColorAdjust: 'exact',
                          printColorAdjust: 'exact',
                        }}
                      />
                    </div>
                    <div className="text-[11px] text-slate-600 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-800">Foto #{idx + 1}</span>
                        {f.timestamp && (
                          <span className="font-mono text-[10px] text-slate-500">
                            {f.timestamp}
                          </span>
                        )}
                      </div>
                      {f.gps_texto && (
                        <div
                          className="flex items-start gap-1 text-[10px] text-teal-800 bg-teal-50/80 p-1.5 rounded border border-teal-200 print:bg-teal-50 print:border-teal-300"
                          style={{
                            WebkitPrintColorAdjust: 'exact',
                            printColorAdjust: 'exact',
                          }}
                        >
                          <MapPin className="h-3 w-3 text-teal-600 shrink-0 mt-0.5" />
                          <span className="font-mono break-all">{f.gps_texto}</span>
                        </div>
                      )}
                      {f.legenda && (
                        <div
                          className="text-[11px] text-slate-800 bg-blue-50/70 border border-blue-200 rounded p-1.5 leading-snug print:bg-blue-50 print:border-blue-300"
                          style={{
                            WebkitPrintColorAdjust: 'exact',
                            printColorAdjust: 'exact',
                          }}
                        >
                          <span className="font-semibold">Legenda: </span>
                          <span className="break-words">{f.legenda}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        })()}

        {/* ======================================================== */}
        {/* 9. ASSINATURAS E TERMO DE ACEITE TÉCNICO                 */}
        {/* ======================================================== */}
        <div
          className="pt-6 mb-8 border-t border-slate-200 page-break-inside-avoid print:block"
          style={{
            breakInside: 'avoid',
            pageBreakInside: 'avoid',
            WebkitPrintColorAdjust: 'exact',
            printColorAdjust: 'exact',
          }}
        >
          <p className="text-center text-xs italic text-slate-500 mb-1">
            "Atesto a execução e entrega técnica dos serviços e materiais acima discriminados."
          </p>
          <p className="text-center text-xs font-bold text-slate-800 mb-8">
            São Paulo - SP,{' '}
            {dataConclusaoFmt !== 'Em execução' ? dataConclusaoFmt : dataAberturaFmt}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 text-center text-xs pt-2">
            {/* LADO DO TÉCNICO: Se assinado na tela, exibe a assinatura desenhada pelo técnico. Se não, fica em branco para assinar de caneta */}
            <div className="space-y-1">
              <div
                className="relative w-4/5 mx-auto h-24 flex flex-col justify-end print:h-24 print:block"
                style={{
                  breakInside: 'avoid',
                  pageBreakInside: 'avoid',
                  WebkitPrintColorAdjust: 'exact',
                  printColorAdjust: 'exact',
                }}
              >
                {(() => {
                  const resolvedAssinaturaTecnico = resolveServiceOrderFileUrl(
                    order,
                    order.assinatura_tecnico_arquivo || order.assinatura_tecnico || '',
                  )
                  if (!resolvedAssinaturaTecnico) return null
                  return (
                    <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none pb-1 print:z-20 print:flex">
                      <img
                        src={resolvedAssinaturaTecnico}
                        alt="Assinatura na Tela do Técnico Responsável"
                        className="max-w-[220px] max-h-[85px] object-contain select-none print:max-h-[85px] print:block print:opacity-100"
                        style={{
                          WebkitPrintColorAdjust: 'exact',
                          printColorAdjust: 'exact',
                        }}
                      />
                    </div>
                  )
                })()}
                <div className="border-b-2 border-slate-400 w-full relative z-10" />
              </div>
              <div className="font-black text-blue-950 text-xs uppercase tracking-tight pt-1">
                {responsavelNome || 'Técnico Responsável RD'}
              </div>
              <div className="text-slate-600 text-[11px]">{empresaRazao}</div>
              {order.assinatura_tecnico_data && (
                <div className="text-[10px] text-slate-400 font-mono">
                  Assinado digitalmente em: {order.assinatura_tecnico_data}
                </div>
              )}
            </div>

            {/* LADO DO CLIENTE: Se assinado na tela, exibe a assinatura do cliente. Se não, fica em branco com linha tracejada */}
            <div className="space-y-1">
              <div
                className="relative w-4/5 mx-auto h-24 flex flex-col justify-end print:h-24 print:block"
                style={{
                  breakInside: 'avoid',
                  pageBreakInside: 'avoid',
                  WebkitPrintColorAdjust: 'exact',
                  printColorAdjust: 'exact',
                }}
              >
                {(() => {
                  const resolvedAssinaturaCliente = resolveServiceOrderFileUrl(
                    order,
                    order.assinatura_cliente_arquivo || order.assinatura_cliente || '',
                  )
                  if (!resolvedAssinaturaCliente) return null
                  return (
                    <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none pb-1 print:z-20 print:flex">
                      <img
                        src={resolvedAssinaturaCliente}
                        alt="Assinatura na Tela do Aceite do Cliente"
                        className="max-w-[220px] max-h-[85px] object-contain select-none print:max-h-[85px] print:block print:opacity-100"
                        style={{
                          WebkitPrintColorAdjust: 'exact',
                          printColorAdjust: 'exact',
                        }}
                      />
                    </div>
                  )
                })()}
                <div className="border-b-2 border-slate-400 w-full relative z-10" />
              </div>
              <div className="font-black text-slate-900 text-xs pt-1">
                {order.assinatura_cliente_nome || client?.nome_razao || 'Aceite do Cliente'}
              </div>
              <div className="text-slate-600 text-[11px]">
                {order.assinatura_cliente_nome
                  ? 'Conclusão da Atividade'
                  : 'Responsável / Solicitante'}
              </div>
              {order.assinatura_cliente_data ? (
                <div className="text-[10px] text-slate-400 font-mono">
                  Assinado em: {order.assinatura_cliente_data}
                </div>
              ) : (
                <div className="text-[10px] text-slate-400">
                  Data do Recebimento: _____/_____/202___
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 10. RODAPÉ INSTITUCIONAL RD (DADOS OFICIAIS DA EMPRESA)   */}
        {/* Bloco NORMAL no fluxo do documento, ao final do conteúdo */}
        {/* (renderiza com 100% de confiabilidade em qualquer         */}
        {/* navegador desktop e mobile/Android, sem position: fixed). */}
        {/* Protegido com break-inside: avoid para não quebrar.       */}
        {/* ======================================================== */}
        <div
          data-page-footer="true"
          className="document-page-footer mt-8 pt-3 border-t border-slate-300 text-slate-600 text-[9px] leading-tight select-none print:block print:static print:opacity-100 print:visible print:mt-6 print:pt-2.5"
          style={{
            breakInside: 'avoid',
            pageBreakInside: 'avoid',
            WebkitPrintColorAdjust: 'exact',
            printColorAdjust: 'exact',
            position: 'static',
          }}
        >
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
