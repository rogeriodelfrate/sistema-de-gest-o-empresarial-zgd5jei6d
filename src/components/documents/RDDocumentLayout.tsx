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
import { formatCurrency, formatDate, formatCPFCNPJ } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import {
  Printer,
  Download,
  ArrowLeft,
  ShieldCheck,
  CreditCard,
  FileCheck,
  CheckCircle2,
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
  coverModel?: string // 'Classica RD Azul' | 'Moderna Minimalista' | 'Corporativa Escura' | 'Clean Simples'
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
  includeCover = true,
  coverModel = 'Classica RD Azul',
  customNotes,
  customWarranty,
  customPayment,
  onBack,
}: RDDocumentLayoutProps) {
  const printRef = useRef<HTMLDivElement>(null)

  const handlePrint = () => {
    window.print()
  }

  // Filtrar serviços e produtos
  const produtos = items.filter(
    (i) => i.tipo_item === 'produto' || i.expand?.produto?.tipo === 'Produto',
  )
  const servicos = items.filter(
    (i) => i.tipo_item === 'servico' || i.expand?.produto?.tipo === 'Serviço',
  )

  const totalProdutos = produtos.reduce((acc, it) => acc + (it.subtotal || 0), 0)
  const totalServicos = servicos.reduce((acc, it) => acc + (it.subtotal || 0), 0)
  const totalGeral = proposal?.valor || totalProdutos + totalServicos || contract?.valor_mensal || 0

  // Textos configuráveis
  const textoProposta =
    template?.conteudo_texto ||
    company?.texto_padrao_proposta ||
    'Apresentamos a presente proposta técnica e comercial para fornecimento e implantação dos sistemas discriminados a seguir, conforme levantamento técnico das necessidades.'

  const textoGarantia =
    customWarranty ||
    proposal?.condicoes_garantia_texto ||
    template?.condicoes_garantia ||
    company?.texto_padrao_garantia ||
    'Garantia total de 12 (doze) meses para equipamentos e serviços prestados contra defeitos de fabricação ou vícios de instalação, contados a partir da entrega técnica da obra.'

  const textoPagamento =
    customPayment ||
    proposal?.condicoes_pagamento_texto ||
    template?.formas_pagamento ||
    company?.texto_padrao_pagamento ||
    'Sinal de 50% no aceite e o restante em 2 parcelas a 30 e 60 dias via Boleto ou PIX.'

  const textoObservacoes =
    customNotes ||
    proposal?.observacoes_padrao_texto ||
    quote?.observacoes ||
    template?.observacoes_gerais ||
    company?.texto_padrao_observacoes ||
    'Condições gerais de fornecimento: \n1. Fornecimento de energia elétrica e ponto de água por conta do cliente.\n2. Períodos improdutivos sem aviso prévio de 24h incorrem em diária técnica de R$ 650,00.\n3. Deslocamentos extraordinários calculados à razão de R$ 1,51/km rodado.'

  const responsavelNome =
    template?.responsavel_nome || company?.responsavel_tecnico || 'Rogério Del Frate'

  const responsavelCrea =
    template?.responsavel_crea || company?.crea_responsavel || 'CREA-SP 5069874521'

  // Data atual formatada por extenso
  const dataHojeExtenso = new Intl.DateTimeFormat('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date())

  return (
    <div className="bg-slate-100 min-h-screen py-6 px-3 sm:px-6">
      {/* Action Bar (oculta na impressão) */}
      <div className="max-w-4xl mx-auto mb-6 flex items-center justify-between print:hidden">
        <div className="flex items-center gap-3">
          {onBack && (
            <Button variant="outline" size="sm" onClick={onBack} className="text-xs">
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Voltar
            </Button>
          )}
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Visualização de Documento RD — {documentNumber}
            </h2>
            <p className="text-[11px] text-slate-500">
              Layout oficial com identidade visual RD Engenharia & Segurança
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={handlePrint}
            className="bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold shadow-sm"
          >
            <Printer className="mr-1.5 h-3.5 w-3.5" /> Imprimir / Salvar PDF
          </Button>
        </div>
      </div>

      {/* DOCUMENT SHEET (Padrão A4) */}
      <div
        ref={printRef}
        className="max-w-4xl mx-auto bg-white text-slate-900 shadow-xl border border-slate-200 print:border-0 print:shadow-none print:max-w-none print:m-0"
        style={{ minHeight: '297mm' }}
      >
        {/* ======================================================== */}
        {/* 1. CAPA SELECIONÁVEL (Item 2)                            */}
        {/* ======================================================== */}
        {includeCover && (
          <div className="page-break relative p-12 flex flex-col justify-between min-h-[280mm] border-b-4 border-blue-900 bg-gradient-to-br from-slate-50 via-white to-blue-50/40">
            {/* Top decorative stripe */}
            <div className="absolute top-0 left-0 right-0 h-3 bg-gradient-to-r from-blue-900 via-sky-600 to-amber-500" />

            {/* Header com Logo e Nome da Empresa */}
            <div className="pt-6">
              <div className="flex items-center justify-between pb-6 border-b border-slate-200">
                <div className="flex items-center gap-4">
                  <div className="h-16 w-16 rounded-lg bg-blue-900 text-white flex flex-col items-center justify-center font-black shadow-md">
                    <span className="text-2xl leading-none tracking-tighter">RD</span>
                    <span className="text-[8px] font-medium tracking-widest text-amber-400">
                      ENG & SEG
                    </span>
                  </div>
                  <div>
                    <h1 className="text-xl font-black text-blue-950 tracking-tight">
                      {company?.nome || 'RD ENGENHARIA E SEGURANÇA'}
                    </h1>
                    <p className="text-xs text-slate-600 font-medium">
                      {company?.slogan ||
                        'Engenharia Elétrica, CFTV, Controle de Acesso e Segurança Eletrônica'}
                    </p>
                    <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                      CNPJ: {company?.cnpj || '34.324.237/0001-40'} | IE:{' '}
                      {company?.ie || '126.453.909.116'}
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <div className="inline-block px-3 py-1 bg-blue-900 text-white text-xs font-bold rounded-sm uppercase tracking-wider">
                    {type === 'orcamento'
                      ? 'Orçamento Técnico'
                      : type === 'proposta'
                        ? 'Proposta Comercial'
                        : 'Contrato de Prestação'}
                  </div>
                  <div className="text-sm font-black text-blue-900 font-mono mt-1">
                    Nº {documentNumber}
                  </div>
                </div>
              </div>
            </div>

            {/* Miolo da Capa: Título do Projeto e Cliente */}
            <div className="my-auto py-12 space-y-8">
              <div className="space-y-3">
                <div className="text-xs font-bold text-amber-600 uppercase tracking-widest flex items-center gap-1.5">
                  <FileCheck className="h-4 w-4" /> Projeto Técnico Executivo
                </div>
                <h2 className="text-3xl sm:text-4xl font-extrabold text-blue-950 leading-tight">
                  {title ||
                    quote?.ambiente ||
                    'Implantação de CFTV, Controle de Acesso e Infraestrutura'}
                </h2>
                <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">{textoProposta}</p>
              </div>

              {/* Box de Dados do Cliente na Capa */}
              <div className="p-6 bg-slate-50 border-l-4 border-blue-900 rounded-r-md space-y-3 shadow-xs">
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Cliente Destinatário:
                </div>
                <div className="text-lg font-bold text-slate-900">
                  {client?.nome_razao || 'Condomínio Cliente'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600">
                  <div>
                    <span className="font-semibold text-slate-700">CNPJ/CPF:</span>{' '}
                    <span className="font-mono">{formatCPFCNPJ(client?.documento || '')}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Contato:</span>{' '}
                    <span>{client?.contato_nome || client?.telefone || '-'}</span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="font-semibold text-slate-700">Local da Obra/Endereço:</span>{' '}
                    <span>
                      {client?.logradouro
                        ? `${client.logradouro}, ${client.numero || 's/n'} - ${client.bairro || ''}, ${client.cidade || ''}/${client.uf || ''}`
                        : 'Conforme levantamento técnico'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer da Capa */}
            <div className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-2">
              <div>São Paulo, {dataHojeExtenso}</div>
              <div className="text-right">
                <span className="font-semibold text-slate-800">{responsavelNome}</span>
                <span className="mx-2 text-slate-300">|</span>
                <span className="font-mono text-slate-600">{responsavelCrea}</span>
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* 2. CORPO DO DOCUMENTO (PROPOSTA / ORÇAMENTO RD)           */}
        {/* ======================================================== */}
        <div className="p-8 sm:p-12 space-y-8">
          {/* Header da Página Interna */}
          <div className="flex items-start justify-between pb-4 border-b-2 border-blue-900">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded bg-blue-900 text-white flex flex-col items-center justify-center font-black">
                <span className="text-lg leading-none">RD</span>
                <span className="text-[6px] tracking-widest text-amber-400">ENG</span>
              </div>
              <div>
                <h3 className="text-sm font-black text-blue-950 uppercase">
                  {company?.nome || 'RD ENGENHARIA E SEGURANÇA'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {company?.endereco ||
                    'Rua Antônio de Souza Campos, 22 sala 3 - Vila Matilde - SP'}
                </p>
                <p className="text-[10px] text-slate-400 font-mono">
                  Tel: {company?.telefone || '(11) 2638-3215'} | E-mail:{' '}
                  {company?.email_contato || 'contato@rd-engseg.com'}
                </p>
              </div>
            </div>

            <div className="text-right">
              <div className="text-xs font-bold text-blue-900 font-mono">{documentNumber}</div>
              <div className="text-[11px] text-slate-500">
                Data:{' '}
                {formatDate(quote?.data_emissao || proposal?.data || new Date().toISOString())}
              </div>
              {quote?.validade && (
                <div className="text-[10px] text-amber-700 font-medium">
                  Validade: {formatDate(quote.validade)}
                </div>
              )}
            </div>
          </div>

          {/* Dados do Cliente */}
          <div className="bg-slate-50 p-4 rounded border border-slate-200">
            <h4 className="text-xs font-bold text-blue-950 uppercase tracking-wider mb-2 border-b border-slate-200 pb-1">
              Dados do Cliente / Solicitante
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-xs">
              <div>
                <span className="font-semibold text-slate-700">Razão Social:</span>{' '}
                <span className="text-slate-900 font-medium">{client?.nome_razao || '-'}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-700">CNPJ / CPF:</span>{' '}
                <span className="font-mono text-slate-900">
                  {formatCPFCNPJ(client?.documento || '')}
                </span>
              </div>
              <div>
                <span className="font-semibold text-slate-700">Contato:</span>{' '}
                <span className="text-slate-900">
                  {client?.contato_nome || client?.telefone || '-'}
                </span>
              </div>
              <div>
                <span className="font-semibold text-slate-700">E-mail:</span>{' '}
                <span className="text-slate-900">{client?.email || '-'}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-700">Telefone:</span>{' '}
                <span className="text-slate-900">{client?.telefone || '-'}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-700">Endereço:</span>{' '}
                <span className="text-slate-900">
                  {client?.logradouro
                    ? `${client.logradouro}, ${client.numero || ''} - ${client.cidade || ''}/${client.uf || ''}`
                    : '-'}
                </span>
              </div>
            </div>
          </div>

          {/* TABELA 1: SERVIÇOS (SEPARADA CONFORME ITEM A) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between border-b border-blue-900 pb-1">
              <h4 className="text-xs font-black text-blue-950 uppercase tracking-wider flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-blue-900" /> 1. Relação de Serviços & Mão
                de Obra Técnica
              </h4>
              <span className="text-xs font-bold text-blue-900">
                Subtotal Serviços: {formatCurrency(totalServicos)}
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded">
              <table className="w-full text-xs text-left">
                <thead className="bg-blue-950 text-white font-semibold">
                  <tr>
                    <th className="px-3 py-2 w-10">Item</th>
                    <th className="px-3 py-2">Descrição dos Serviços</th>
                    <th className="px-3 py-2 text-right w-28">Preço Unit.</th>
                    <th className="px-3 py-2 text-center w-24">Qtd. / Unid</th>
                    <th className="px-3 py-2 text-right w-28">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {servicos.map((s, idx) => (
                    <tr key={s.id || idx} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2 font-mono text-slate-400 text-center">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-800">
                        {s.nome_item || s.expand?.produto?.nome || 'Serviço Técnico Especializado'}
                        {s.ambiente && (
                          <span className="block text-[10px] text-slate-400">
                            Local: {s.ambiente}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-700">
                        {formatCurrency(s.preco_unitario)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono">
                        {s.quantidade || 1}{' '}
                        {s.expand?.produto?.unidade_comercial ||
                          s.expand?.produto?.unidade_medida ||
                          'UN'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                        {formatCurrency(s.subtotal || s.preco_unitario)}
                      </td>
                    </tr>
                  ))}
                  {servicos.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-slate-400 text-xs">
                        Nenhum item de serviço cadastrado nesta proposta.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* TABELA 2: PRODUTOS / MATERIAIS (SEPARADA CONFORME ITEM A) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between border-b border-blue-900 pb-1">
              <h4 className="text-xs font-black text-blue-950 uppercase tracking-wider flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-blue-900" /> 2. Relação de Materiais &
                Equipamentos
              </h4>
              <span className="text-xs font-bold text-blue-900">
                Subtotal Materiais: {formatCurrency(totalProdutos)}
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded">
              <table className="w-full text-xs text-left">
                <thead className="bg-blue-950 text-white font-semibold">
                  <tr>
                    <th className="px-3 py-2 w-10">Item</th>
                    <th className="px-3 py-2">Descrição dos Equipamentos / Peças</th>
                    <th className="px-3 py-2 text-right w-28">Preço Unit.</th>
                    <th className="px-3 py-2 text-center w-24">Qtd. / Unid</th>
                    <th className="px-3 py-2 text-right w-28">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {produtos.map((p, idx) => (
                    <tr key={p.id || idx} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2 font-mono text-slate-400 text-center">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-800">
                        {p.nome_item || p.expand?.produto?.nome || 'Material / Equipamento'}
                        {p.ambiente && (
                          <span className="block text-[10px] text-slate-400">
                            Local: {p.ambiente}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-700">
                        {formatCurrency(p.preco_unitario)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono">
                        {p.quantidade || 1}{' '}
                        {p.expand?.produto?.unidade_comercial ||
                          p.expand?.produto?.unidade_medida ||
                          'Pç'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                        {formatCurrency(p.subtotal || p.preco_unitario)}
                      </td>
                    </tr>
                  ))}
                  {produtos.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-slate-400 text-xs">
                        Nenhum equipamento físico discriminado nesta proposta.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* QUADRO DE TOTAIS SEPARADOS (Serviços, Produtos, Total Geral) */}
          <div className="bg-blue-50/60 p-4 rounded border border-blue-200 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="space-y-1 text-xs text-slate-600">
              <div>
                Subtotal de Serviços: <strong>{formatCurrency(totalServicos)}</strong>
              </div>
              <div>
                Subtotal de Materiais / Equipamentos:{' '}
                <strong>{formatCurrency(totalProdutos)}</strong>
              </div>
              {proposal?.modalidade === 'Locação' && (
                <div className="text-amber-800 font-semibold">
                  Modalidade Locação: Contrato de {proposal.meses_locacao || 36} meses
                </div>
              )}
            </div>

            <div className="text-right">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Valor Total da Proposta
              </span>
              <span className="text-2xl font-black text-blue-950 font-mono">
                {formatCurrency(totalGeral)}
              </span>
            </div>
          </div>

          {/* SEÇÃO 3: FORMAS DE PAGAMENTO & DADOS BANCÁRIOS (Item A) */}
          <div className="space-y-2 border-t pt-4">
            <h4 className="text-xs font-black text-blue-950 uppercase tracking-wider flex items-center gap-1.5">
              <CreditCard className="h-3.5 w-3.5 text-blue-900" /> 3. Condições de Pagamento & Dados
              Bancários
            </h4>
            <div className="p-4 bg-slate-50 rounded border border-slate-200 text-xs text-slate-700 space-y-2">
              <p className="whitespace-pre-line font-medium leading-relaxed">{textoPagamento}</p>
              <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="font-semibold text-slate-800">Chave PIX:</span>{' '}
                  <span className="font-mono text-blue-900 font-bold">
                    {company?.chave_pix || '34.324.237/0001-40'}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-800">Dados Bancários:</span>{' '}
                  <span>
                    {company?.dados_bancarios ||
                      'Banco Santander (033) Agência 3412 C/C 13004521-9'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* SEÇÃO 4: GARANTIA (Item A) */}
          <div className="space-y-2 border-t pt-4">
            <h4 className="text-xs font-black text-blue-950 uppercase tracking-wider flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-blue-900" /> 4. Termo de Garantia
            </h4>
            <div className="p-4 bg-slate-50 rounded border border-slate-200 text-xs text-slate-700">
              <p className="whitespace-pre-line leading-relaxed">{textoGarantia}</p>
            </div>
          </div>

          {/* SEÇÃO 5: INFORMAÇÕES ADICIONAIS & OBSERVAÇÕES PADRÃO (Item A: R$ 650,00 diária, R$ 1,51/km) */}
          <div className="space-y-2 border-t pt-4">
            <h4 className="text-xs font-black text-blue-950 uppercase tracking-wider">
              5. Informações Adicionais & Condições Gerais de Fornecimento
            </h4>
            <div className="p-4 bg-slate-50 rounded border border-slate-200 text-xs text-slate-700">
              <p className="whitespace-pre-line leading-relaxed">{textoObservacoes}</p>
            </div>
          </div>

          {/* ASSINATURA E RESPONSÁVEL TÉCNICO (CREA) */}
          <div className="pt-12 border-t-2 border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-12 text-center text-xs">
            <div className="space-y-2">
              <div className="border-b border-slate-400 w-3/4 mx-auto pb-1" />
              <div className="font-bold text-slate-900">{responsavelNome}</div>
              <div className="text-slate-500 font-mono text-[11px]">{responsavelCrea}</div>
              <div className="text-[10px] text-blue-900 font-semibold uppercase">
                {company?.nome || 'RD ENGENHARIA E SEGURANÇA'}
              </div>
            </div>

            <div className="space-y-2">
              <div className="border-b border-slate-400 w-3/4 mx-auto pb-1" />
              <div className="font-bold text-slate-900">De Acordo do Cliente / Contratante</div>
              <div className="text-slate-500 text-[11px]">
                {client?.nome_razao || 'Representante Legal'}
              </div>
              <div className="text-[10px] text-slate-400">Data do Aceite: ____/____/________</div>
            </div>
          </div>

          {/* Rodapé da Proposta */}
          <div className="text-center text-[10px] text-slate-400 pt-6">
            Documento emitido eletronicamente pelo Sistema de Gestão Empresarial — RD Engenharia e
            Segurança
          </div>
        </div>
      </div>
    </div>
  )
}
