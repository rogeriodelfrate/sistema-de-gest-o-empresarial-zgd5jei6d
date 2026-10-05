import React, { useRef } from 'react'
import {
  CustomerModel,
  QuoteModel,
  QuoteItemModel,
  ProposalModel,
  ContractModel,
  CompanySettingsModel,
  DocTemplateModel,
} from '@/types/erp'
import { formatCurrency, formatDate, formatCPFCNPJ, formatPhone } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { SafeProductImage } from '@/components/products/SafeProductImage'
import {
  Printer,
  ArrowLeft,
  ShieldCheck,
  CreditCard,
  CheckCircle2,
  Building2,
  Mail,
  Phone,
  MapPin,
  Calendar,
  Clock,
  UserCheck,
  Award,
  Sparkles,
} from 'lucide-react'

export interface RDDocumentLayoutProps {
  type: 'orcamento' | 'proposta' | 'contrato'
  documentNumber: string
  title: string
  client: CustomerModel | null
  items?: QuoteItemModel[]
  quote?: QuoteModel | null
  proposal?: ProposalModel | null
  contract?: ContractModel | null
  company: CompanySettingsModel | null
  template?: DocTemplateModel | null
  includeCover?: boolean
  coverModel?: string
  customNotes?: string
  customWarranty?: string
  customPayment?: string
  onBack?: () => void
}

export default function RDDocumentLayout({
  type,
  documentNumber,
  title,
  client,
  items = [],
  quote,
  proposal,
  contract,
  company,
  template,
  customNotes,
  customWarranty,
  customPayment,
  onBack,
}: RDDocumentLayoutProps) {
  const printRef = useRef<HTMLDivElement>(null)

  const handlePrint = () => {
    window.print()
  }

  // Separar itens por produtos e serviços
  const produtos = items.filter(
    (i) => i.tipo_item === 'produto' || i.expand?.produto?.tipo === 'Produto',
  )
  const servicos = items.filter(
    (i) => i.tipo_item === 'servico' || i.expand?.produto?.tipo === 'Serviço',
  )

  const totalProdutos = produtos.reduce((acc, it) => acc + (it.subtotal || 0), 0)
  const totalServicos = servicos.reduce((acc, it) => acc + (it.subtotal || 0), 0)
  const totalGeral = proposal?.valor || totalProdutos + totalServicos || contract?.valor_mensal || 0

  // Textos configuráveis e oficiais RD
  const textoProposta =
    template?.conteudo_texto ||
    company?.texto_padrao_proposta ||
    'Apresentamos a presente proposta técnica e comercial para fornecimento de equipamentos de alta tecnologia e implantação de soluções de engenharia eletrônica, segurança e automação predial, conforme vistoria e levantamento detalhado das necessidades de vossa infraestrutura.'

  const textoGarantia =
    customWarranty ||
    proposal?.condicoes_garantia_texto ||
    template?.condicoes_garantia ||
    company?.texto_padrao_garantia ||
    '• Garantia total de 12 (doze) meses para equipamentos novos contra quaisquer defeitos de fabricação.\n• Garantia de 90 (noventa) dias para mão de obra de instalação e calibração técnica dos sistemas.\n• Suporte técnico e atendimento corretivo em até 24 horas úteis em caso de chamados emergenciais.'

  const textoPagamento =
    customPayment ||
    proposal?.condicoes_pagamento_texto ||
    template?.formas_pagamento ||
    company?.texto_padrao_pagamento ||
    '• Opção Padrão: 50% de entrada no aceite formal e o saldo remanescente em 2 parcelas (30 e 60 dias) via Boleto Bancário faturado ou PIX empresarial.\n• Faturamento direto para condomínios e pessoas jurídicas após aprovação cadastral.'

  const textoObservacoes =
    customNotes ||
    proposal?.observacoes_padrao_texto ||
    quote?.observacoes ||
    template?.observacoes_gerais ||
    company?.texto_padrao_observacoes ||
    '1. A infraestrutura elétrica civil (pontos 110/220V devidamente aterrados e tubulações principais) deve ser providenciada previamente pelo cliente contratante.\n2. Todo o descarte de materiais antigos e embalagens será realizado em conformidade com normas ambientais.\n3. Períodos improdutivos sem aviso prévio de 24 horas incorrem em diária técnica de R$ 650,00.\n4. Deslocamentos extraordinários calculados à razão de R$ 1,51/km rodado.'

  const responsavelNome =
    template?.responsavel_nome || company?.responsavel_tecnico || 'Rogerio Del Frate'

  const responsavelCrea =
    template?.responsavel_crea || company?.crea_responsavel || 'CREA-SP 5062839210'

  const dataHojeExtenso = new Intl.DateTimeFormat('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date())

  // Identificação da Empresa
  const empresaNome = company?.nome || 'RD ENGENHARIA E SEGURANÇA'
  const empresaCnpj = company?.cnpj || '34.324.237/0001-40'
  const empresaIE = company?.ie || '126.453.909.116'
  const empresaEndereco =
    company?.endereco || 'Rua Antônio de Souza Campos, 22 sala 3 - Vila Matilde - São Paulo/SP'
  const empresaTelefone = company?.telefone || '(11) 4002-8922'
  const empresaEmail = company?.email_contato || 'contato@rdengenharia.com.br'
  const empresaSlogan =
    company?.slogan || 'Engenharia Elétrica, CFTV, Controle de Acesso e Segurança Eletrônica'
  const empresaLogo = company?.logo_url?.trim() || ''

  return (
    <div className="bg-slate-200/70 min-h-screen py-4 sm:py-8 px-2 sm:px-4 text-slate-800">
      {/* Action Bar (oculta na impressão) */}
      <div className="max-w-4xl mx-auto mb-4 flex items-center justify-between print:hidden">
        <div className="flex items-center gap-2">
          {onBack && (
            <Button variant="outline" size="sm" onClick={onBack} className="text-xs h-8">
              <ArrowLeft className="mr-1 h-3.5 w-3.5" /> Voltar
            </Button>
          )}
          <div>
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <span>Proposta Comercial RD</span>
              <span className="font-mono text-blue-900 bg-blue-50 px-2 py-0.5 rounded text-[11px] border border-blue-200">
                {documentNumber}
              </span>
            </h2>
            <p className="text-[10px] text-slate-500 hidden sm:block">
              Identidade visual corporativa de alto padrão (impressão e mobile)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={handlePrint}
            className="bg-blue-950 hover:bg-blue-900 text-white text-xs font-semibold h-8 shadow-sm"
          >
            <Printer className="mr-1.5 h-3.5 w-3.5" /> Imprimir / Salvar PDF
          </Button>
        </div>
      </div>

      {/* DOCUMENT SHEET (Formato A4 Executivo) */}
      <div
        ref={printRef}
        className="max-w-4xl mx-auto bg-white text-slate-900 shadow-2xl border border-slate-300 rounded-sm overflow-hidden print:border-0 print:shadow-none print:max-w-none print:m-0 print:rounded-none"
        style={{ minHeight: '297mm' }}
      >
        {/* ======================================================== */}
        {/* CABEÇALHO CORPORATIVO RD COM FAIXA AZUL INSTITUCIONAL    */}
        {/* ======================================================== */}
        <div className="bg-gradient-to-r from-blue-950 via-slate-900 to-blue-900 text-white p-6 sm:p-8 relative border-b-4 border-amber-500">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            {/* Logo e Nome da Empresa */}
            <div className="flex items-center gap-4">
              {empresaLogo ? (
                <div className="h-16 w-28 sm:h-20 sm:w-36 bg-white/95 rounded-lg p-2 flex items-center justify-center shrink-0 shadow-md">
                  <img
                    src={empresaLogo}
                    alt={empresaNome}
                    className="max-h-full max-w-full object-contain"
                    onError={(e) => {
                      ;(e.target as HTMLElement).style.display = 'none'
                    }}
                  />
                </div>
              ) : (
                <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-xl bg-gradient-to-br from-blue-900 to-slate-950 border-2 border-amber-400 text-white flex flex-col items-center justify-center font-black shadow-lg shrink-0">
                  <span className="text-2xl sm:text-3xl leading-none tracking-tight">RD</span>
                  <span className="text-[7px] sm:text-[8px] font-bold tracking-widest text-amber-400 uppercase">
                    ENGENHARIA
                  </span>
                </div>
              )}

              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white leading-tight">
                    {empresaNome}
                  </h1>
                </div>
                <p className="text-xs text-blue-200 font-medium">{empresaSlogan}</p>
                <div className="text-[11px] text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-1">
                  <span>
                    CNPJ: <strong className="font-mono text-white">{empresaCnpj}</strong>
                  </span>
                  <span>
                    IE: <strong className="font-mono text-white">{empresaIE}</strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Caixa do Tipo de Documento e Número */}
            <div className="sm:text-right shrink-0 bg-white/10 sm:bg-transparent backdrop-blur-xs p-3 sm:p-0 rounded-lg sm:rounded-none w-full sm:w-auto">
              <div className="inline-block px-3 py-1 bg-amber-500 text-blue-950 font-black text-xs rounded uppercase tracking-wider shadow-xs">
                {type === 'orcamento'
                  ? 'Orçamento Técnico'
                  : type === 'proposta'
                    ? 'Proposta Comercial'
                    : 'Contrato de Prestação'}
              </div>
              <div className="text-xl sm:text-2xl font-black text-white font-mono mt-1 tracking-tight">
                {documentNumber}
              </div>
              <div className="text-[11px] text-blue-200 mt-0.5 flex sm:justify-end items-center gap-1.5">
                <Calendar className="h-3 w-3" />
                <span>
                  Emissão:{' '}
                  {formatDate(quote?.data_emissao || proposal?.data || new Date().toISOString())}
                </span>
              </div>
              {proposal?.validade && (
                <div className="text-[10px] text-amber-300 font-medium flex sm:justify-end items-center gap-1">
                  <Clock className="h-2.5 w-2.5" />
                  <span>Validade: {formatDate(proposal.validade)}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* CORPO DO DOCUMENTO                                       */}
        {/* ======================================================== */}
        <div className="p-6 sm:p-10 space-y-6">
          {/* BLOCO: CLIENTE DESTINATÁRIO & AOS CUIDADOS DE */}
          <div className="rounded-xl border border-slate-200 overflow-hidden shadow-xs bg-white">
            <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-blue-900" /> Dados do Cliente Destinatário
              </span>
              <span className="text-[10px] text-slate-500 font-medium">Cadastro Oficial</span>
            </div>

            <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="md:col-span-2 space-y-0.5">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  Razão Social / Nome da Empresa
                </span>
                <span className="text-sm font-bold text-slate-900 block">
                  {client?.nome_razao || 'Condomínio Residencial ou Empresa'}
                </span>
                {client?.nome_fantasia && (
                  <span className="text-[11px] text-slate-500 block">
                    Nome Fantasia: {client.nome_fantasia}
                  </span>
                )}
              </div>

              {/* AOS CUIDADOS DE (Item 1) */}
              <div className="bg-blue-50/80 p-2.5 rounded-lg border border-blue-100 space-y-0.5">
                <span className="text-[10px] uppercase font-black text-blue-900 flex items-center gap-1">
                  <UserCheck className="h-3 w-3 text-blue-700" /> Aos Cuidados de (Contato):
                </span>
                <span className="text-xs font-bold text-blue-950 block">
                  {client?.contato_nome || client?.telefone || 'A/C Diretoria / Administração'}
                </span>
                <span className="text-[10px] text-blue-700">Encaminhamento da Proposta</span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  CNPJ / CPF
                </span>
                <span className="font-mono text-slate-800 font-semibold">
                  {formatCPFCNPJ(client?.documento || '') || '-'}
                </span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  Telefone / WhatsApp
                </span>
                <span className="text-slate-800 font-medium">
                  {formatPhone(client?.telefone || '') || '-'}
                </span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">E-mail</span>
                <span className="text-slate-800">{client?.email || '-'}</span>
              </div>

              <div className="md:col-span-3 pt-1 border-t border-slate-100 flex items-start gap-1 text-[11px] text-slate-600">
                <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  {client?.logradouro
                    ? `${client.logradouro}, ${client.numero || 's/n'}${client.complemento ? ` - ${client.complemento}` : ''} - ${client.bairro || ''}, ${client.cidade || ''}/${client.uf || ''} - CEP ${client.cep || ''}`
                    : 'Endereço registrado na ordem de serviço'}
                </span>
              </div>
            </div>
          </div>

          {/* APRESENTAÇÃO DO PROJETO / ESCOPO */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="h-5 w-1 bg-amber-500 rounded-full" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                Objeto da Proposta & Apresentação
              </h3>
            </div>
            <div className="p-3.5 bg-slate-50/80 rounded-lg border border-slate-200 text-xs text-slate-700 leading-relaxed">
              <div className="font-bold text-blue-950 mb-1 text-sm">
                {title || proposal?.descricao || quote?.ambiente || 'Implantação de Soluções RD'}
              </div>
              <p className="whitespace-pre-line">{textoProposta}</p>
            </div>
          </div>

          {/* TABELA 1: SERVIÇOS & MÃO DE OBRA */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-5 w-1 bg-blue-900 rounded-full" />
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-blue-900" /> 1. Relação de Serviços &
                  Mão de Obra Técnica
                </h3>
              </div>
              <span className="text-xs font-bold text-blue-950 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 font-mono">
                Subtotal: {formatCurrency(totalServicos)}
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg shadow-xs">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-900 text-white font-semibold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="px-3 py-2.5 w-10 text-center">#</th>
                    <th className="px-3 py-2.5">Descrição do Serviço Especializado</th>
                    <th className="px-3 py-2.5 text-right w-28">Preço Unit.</th>
                    <th className="px-3 py-2.5 text-center w-24">Qtd. / Unid</th>
                    <th className="px-3 py-2.5 text-right w-28">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {servicos.map((s, idx) => (
                    <tr
                      key={s.id || idx}
                      className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50 hover:bg-blue-50/30'}
                    >
                      <td className="px-3 py-2.5 font-mono text-slate-400 text-center text-[11px]">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-800">
                        {s.nome_item || s.expand?.produto?.nome || 'Serviço Técnico Especializado'}
                        {s.ambiente && (
                          <span className="block text-[10px] text-slate-400">
                            Ambiente / Local: {s.ambiente}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                        {formatCurrency(s.preco_unitario)}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono">
                        {s.quantidade || 1}{' '}
                        <span className="text-[10px] text-slate-500">
                          {s.expand?.produto?.unidade_medida || 'UN'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900">
                        {formatCurrency(s.subtotal || s.preco_unitario)}
                      </td>
                    </tr>
                  ))}
                  {servicos.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-slate-400 text-xs bg-white">
                        Nenhum item de serviço discriminado nesta proposta.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* TABELA 2: PRODUTOS & MATERIAIS COM FOTOS */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-5 w-1 bg-blue-900 rounded-full" />
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-blue-900" /> 2. Relação de Equipamentos
                  & Materiais
                </h3>
              </div>
              <span className="text-xs font-bold text-blue-950 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 font-mono">
                Subtotal: {formatCurrency(totalProdutos)}
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg shadow-xs">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-900 text-white font-semibold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="px-2 py-2.5 w-12 text-center">Foto</th>
                    <th className="px-3 py-2.5">Descrição do Equipamento / Marca</th>
                    <th className="px-3 py-2.5 text-right w-28">Preço Unit.</th>
                    <th className="px-3 py-2.5 text-center w-24">Qtd. / Unid</th>
                    <th className="px-3 py-2.5 text-right w-28">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {produtos.map((p, idx) => (
                    <tr
                      key={p.id || idx}
                      className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50 hover:bg-blue-50/30'}
                    >
                      <td className="px-2 py-2 text-center">
                        <SafeProductImage
                          src={p.expand?.produto?.foto_url}
                          alt={p.nome_item || p.expand?.produto?.nome}
                          className="h-10 w-10 rounded border border-slate-200 object-cover mx-auto"
                          fallbackClassName="h-10 w-10 rounded bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto"
                          iconSize="sm"
                        />
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-800">
                        <div>{p.nome_item || p.expand?.produto?.nome || 'Equipamento'}</div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5">
                          {p.expand?.produto?.fabricante && (
                            <span className="font-semibold text-blue-900">
                              Marca: {p.expand.produto.fabricante}
                            </span>
                          )}
                          {p.expand?.produto?.codigo && <span>Cód: {p.expand.produto.codigo}</span>}
                          {p.ambiente && <span>Local: {p.ambiente}</span>}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                        {formatCurrency(p.preco_unitario)}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono">
                        {p.quantidade || 1}{' '}
                        <span className="text-[10px] text-slate-500">
                          {p.expand?.produto?.unidade_medida || 'Pç'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900">
                        {formatCurrency(p.subtotal || p.preco_unitario)}
                      </td>
                    </tr>
                  ))}
                  {produtos.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-slate-400 text-xs bg-white">
                        Nenhum equipamento físico discriminado nesta proposta.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* QUADRO DE TOTAIS EM DESTAQUE COM GRADIENTE E CONTRASTE */}
          <div className="rounded-xl border-2 border-blue-950 bg-gradient-to-br from-blue-950 via-slate-900 to-blue-900 text-white p-5 sm:p-6 shadow-md">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1.5 text-xs text-blue-200">
                <div className="flex items-center gap-2">
                  <span className="text-white/70">Subtotal Serviços:</span>
                  <strong className="text-white font-mono">{formatCurrency(totalServicos)}</strong>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-white/70">Subtotal Materiais / Equipamentos:</span>
                  <strong className="text-white font-mono">{formatCurrency(totalProdutos)}</strong>
                </div>
                {proposal?.modalidade === 'Locação' && (
                  <div className="text-amber-300 font-semibold text-xs flex items-center gap-1 mt-1">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      Modalidade Contratual: Locação Mensal por {proposal.meses_locacao || 36} meses
                    </span>
                  </div>
                )}
              </div>

              <div className="sm:text-right w-full sm:w-auto pt-3 sm:pt-0 border-t sm:border-t-0 border-white/10">
                <span className="text-[10px] font-bold tracking-widest text-amber-400 uppercase block">
                  Investimento Total da Proposta
                </span>
                <span className="text-3xl sm:text-4xl font-black text-white font-mono tracking-tight">
                  {formatCurrency(totalGeral)}
                </span>
                <span className="text-[10px] text-blue-200 block mt-0.5">
                  Moeda corrente brasileira (BRL)
                </span>
              </div>
            </div>
          </div>

          {/* CONDIÇÕES DE PAGAMENTO & DADOS BANCÁRIOS */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="h-5 w-1 bg-blue-900 rounded-full" />
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                <CreditCard className="h-3.5 w-3.5 text-blue-900" /> 3. Condições Comerciais,
                Pagamento & Dados Bancários
              </h3>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-700 space-y-3">
              <p className="whitespace-pre-line font-medium leading-relaxed">{textoPagamento}</p>
              <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-white p-3 rounded-lg border border-slate-100">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    Chave PIX Oficial (CNPJ)
                  </span>
                  <span className="font-mono text-blue-950 font-black text-sm">
                    {company?.chave_pix || empresaCnpj}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    Dados Bancários
                  </span>
                  <span className="font-semibold text-slate-800">
                    {company?.dados_bancarios || 'Banco Itaú Ag 1234 C/C 56789-0'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* TERMO DE GARANTIA */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="h-5 w-1 bg-blue-900 rounded-full" />
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-blue-900" /> 4. Termo de Garantia & Suporte
                Técnico
              </h3>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-700">
              <p className="whitespace-pre-line leading-relaxed">{textoGarantia}</p>
            </div>
          </div>

          {/* OBSERVAÇÕES E CONDIÇÕES GERAIS */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="h-5 w-1 bg-blue-900 rounded-full" />
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
                5. Condições Gerais de Fornecimento & Diretrizes Técnicas
              </h3>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-700">
              <p className="whitespace-pre-line leading-relaxed">{textoObservacoes}</p>
            </div>
          </div>

          {/* BLOCO DE ASSINATURAS E ACEITE */}
          <div className="pt-8 border-t-2 border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-8 text-center text-xs">
            <div className="space-y-2 p-4 rounded-xl bg-slate-50 border border-slate-100">
              <div className="border-b border-slate-400 w-4/5 mx-auto pb-6" />
              <div className="font-bold text-slate-900 text-sm">{responsavelNome}</div>
              <div className="text-blue-900 font-mono text-[11px] font-semibold">
                {responsavelCrea}
              </div>
              <div className="text-[10px] text-slate-500 uppercase">{empresaNome}</div>
            </div>

            <div className="space-y-2 p-4 rounded-xl bg-slate-50 border border-slate-100">
              <div className="border-b border-slate-400 w-4/5 mx-auto pb-6" />
              <div className="font-bold text-slate-900 text-sm">De Acordo / Aceite da Proposta</div>
              <div className="text-slate-700 font-semibold text-[11px]">
                {client?.contato_nome || client?.nome_razao || 'Representante Legal'}
              </div>
              <div className="text-[10px] text-slate-400 font-mono">
                Data do Aceite: ____/____/________
              </div>
            </div>
          </div>

          {/* RODAPÉ ELEGANTE INSTITUCIONAL */}
          <div className="pt-6 border-t border-slate-200 text-center space-y-1">
            <div className="text-xs font-bold text-blue-950 uppercase tracking-wide">
              {empresaNome}
            </div>
            <div className="text-[10px] text-slate-500 flex flex-wrap justify-center gap-x-3">
              <span>{empresaEndereco}</span>
              <span>• Tel: {empresaTelefone}</span>
              <span>• E-mail: {empresaEmail}</span>
            </div>
            <div className="text-[9px] text-slate-400 pt-1">
              Documento emitido eletronicamente via Mini-ERP — Versão Oficial RD Engenharia e
              Segurança
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
