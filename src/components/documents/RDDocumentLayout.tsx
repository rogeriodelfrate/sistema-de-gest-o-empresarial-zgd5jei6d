import React, { useRef } from 'react'
import { rdLogoUrl } from '@/assets/logo'
import {
  CustomerModel,
  QuoteModel,
  QuoteItemModel,
  ProposalModel,
  ContractModel,
  CompanySettingsModel,
  DocTemplateModel,
  calculateLocacaoPricing,
} from '@/types/erp'
import { formatCurrency, formatDate, formatCPFCNPJ, formatPhone, formatCEP } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { SafeProductImage } from '@/components/products/SafeProductImage'
import { Printer, ArrowLeft, Mail, Phone, Globe, Instagram, Facebook, Calendar } from 'lucide-react'

export interface RDDocumentLayoutProps {
  type?: 'orcamento' | 'proposta' | 'contrato'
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
  selectedMeiosPagamento?: string[]
  formaPagamentoTipo?: string
  formaPagamentoDetalhe?: string
  contatoAosCuidados?: string
  onBack?: () => void
}

export default function RDDocumentLayout({
  documentNumber,
  title,
  client,
  items = [],
  quote,
  proposal,
  company,
  template,
  customNotes,
  customWarranty,
  customPayment,
  selectedMeiosPagamento,
  formaPagamentoTipo,
  formaPagamentoDetalhe,
  contatoAosCuidados,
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
  const totalGeral = proposal?.valor || totalProdutos + totalServicos || 0

  // Identificação e Dados Completos da Empresa
  const empresaRazao = company?.nome || 'R. D. E. DE ALMEIDA ENGENHARIA & SEGURANCA'
  const empresaFantasia = 'RD Engenharia e Segurança'
  const empresaCnpj = company?.cnpj || '34.324.237/0001-40'
  const empresaEndereco =
    company?.endereco ||
    'Rua Rosa-de-Jerico, 250, A - Jardim Pedro José Nunes, São Paulo-SP - CEP 08061-060'
  const empresaTelefone = company?.telefone || '+55 (11) 2638-3215'
  const empresaWhatsapp = '+55 (11) 98389-4561'
  const empresaEmail = company?.email_contato || 'rogerio.delfrate@rd-engseg.com'
  const empresaSlogan = company?.slogan || 'Experiência em segurança'
  const empresaLogo = company?.logo_url?.trim() || rdLogoUrl
  const empresaSite = 'rd-engseg.com'
  const empresaRedes = '@rdengseg'
  const chavePix = company?.chave_pix || '34.324.237/0001-40'
  const dadosBancarios =
    company?.dados_bancarios ||
    'Banco: Itaú | Agência: 0765 | Conta: 38017-5 | Tipo de conta: Corrente | Titular da conta (CPF/CNPJ): 34.324.237/0001-40'

  const responsavelNome =
    company?.responsavel_tecnico || template?.responsavel_nome || 'Rogério Delfrate'
  const responsavelCrea =
    company?.crea_responsavel || template?.responsavel_crea || 'CREASP - 5061347568'

  // Data de Emissão Formatada
  const rawDate = quote?.data_emissao || proposal?.data || new Date().toISOString()
  const dataEmissaoFormatada = formatDate(rawDate)

  // Aos cuidados de
  const aosCuidadosNome =
    contatoAosCuidados ||
    proposal?.contato_aos_cuidados ||
    quote?.contato_aos_cuidados ||
    client?.contato_nome ||
    ''

  // Descrição do Projeto / Informações Básicas / Observações
  const descricaoProjeto =
    title || proposal?.descricao || quote?.ambiente || 'Ampliação do sistema de CFTV'

  const observacoesTexto =
    customNotes ||
    proposal?.observacoes_padrao_texto ||
    quote?.observacoes ||
    template?.observacoes_gerais ||
    company?.texto_padrao_observacoes ||
    ''

  // Meios de Pagamento Selecionados
  const meiosResolvidos = selectedMeiosPagamento ||
    proposal?.meios_pagamento ||
    quote?.meios_pagamento || ['Boleto', 'Transferência Bancária']

  // Forma de Pagamento e Detalhe
  const formaTipoResolvida =
    formaPagamentoTipo ||
    proposal?.forma_pagamento_tipo ||
    quote?.forma_pagamento_tipo ||
    '50% Sinal + 50% ao Término'

  const formaDetalheResolvido =
    formaPagamentoDetalhe ||
    proposal?.forma_pagamento_detalhe ||
    quote?.forma_pagamento_detalhe ||
    ''

  // Montagem do texto legível das Condições de Pagamento
  const renderCondicoesPagamento = () => {
    if (formaTipoResolvida === 'À Vista') {
      return 'À Vista (Pagamento na conclusão e entrega dos serviços).'
    }
    if (formaTipoResolvida === 'Faturado _____ dias') {
      const dias = formaDetalheResolvido || '30'
      return `Faturado para ${dias} dias após aprovação/emissão.`
    }
    if (formaTipoResolvida === 'Parcelas _____') {
      const parcelas = formaDetalheResolvido || '3x'
      return `Parcelado em ${parcelas} com vencimentos a cada 30 dias.`
    }
    if (formaTipoResolvida === '50% Sinal + 50% ao Término') {
      return '50% de sinal no aceite e 50% na conclusão e entrega dos serviços.'
    }
    if (formaTipoResolvida.startsWith('Sinal') || formaTipoResolvida.includes('Sinal')) {
      return formaDetalheResolvido
        ? `${formaTipoResolvida} — ${formaDetalheResolvido}`
        : 'Sinal de 40% e o valor restante em 3 parcelas (vencimento das parcelas a 30, 60 e 90 dias do sinal).'
    }
    if (formaTipoResolvida.startsWith('Locação') || formaTipoResolvida.includes('Locação')) {
      const meses = parseInt(formaDetalheResolvido || '36', 10)
      const loc = calculateLocacaoPricing({
        custoMateriais: totalProdutos,
        markup: 1.35,
        valorServicos: totalServicos,
        mesesContrato: meses,
      })
      return `Locação de Equipamentos por ${meses} meses.\nTaxa de Implantação: ${formatCurrency(
        loc.taxaImplantacao,
      )} (no início dos serviços)\nMensalidade de Locação: ${formatCurrency(
        loc.mensalidadeLocacao,
      )}/mês (amortização dos equipamentos até ${loc.mesesAmortizacao} meses).`
    }
    return (
      customPayment ||
      proposal?.condicoes_pagamento_texto ||
      'Conforme negociação comercial prévia.'
    )
  }

  // Garantia
  const garantiaTexto =
    customWarranty ||
    proposal?.condicoes_garantia_texto ||
    template?.condicoes_garantia ||
    company?.texto_padrao_garantia ||
    '12 meses para equipamentos contra defeitos de fabricação e 90 dias para mão de obra.'

  return (
    <div className="bg-slate-100 min-h-screen py-4 sm:py-6 px-2 sm:px-4 text-slate-800">
      {/* Barra de Ações (oculta na impressão) */}
      <div className="max-w-4xl mx-auto mb-4 flex items-center justify-between print:hidden">
        <div className="flex items-center gap-2">
          {onBack && (
            <Button variant="outline" size="sm" onClick={onBack} className="text-xs h-8 bg-white">
              <ArrowLeft className="mr-1 h-3.5 w-3.5" /> Voltar
            </Button>
          )}
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900">Proposta Comercial</h2>
            <span className="font-mono text-slate-700 bg-slate-200 px-2 py-0.5 rounded text-xs font-semibold">
              {documentNumber}
            </span>
          </div>
        </div>

        <Button
          size="sm"
          onClick={handlePrint}
          className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold h-8 shadow-sm"
        >
          <Printer className="mr-1.5 h-3.5 w-3.5" /> Imprimir / Salvar PDF
        </Button>
      </div>

      {/* DOCUMENTO (Estilo A4 Fiel ao Modelo PDF) */}
      <div
        ref={printRef}
        className="max-w-4xl mx-auto bg-white text-slate-900 shadow-xl border border-slate-200 rounded-xs p-6 sm:p-12 print:p-0 print:border-0 print:shadow-none print:max-w-none print:m-0"
        style={{
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
          color: '#111827',
          lineHeight: '1.45',
        }}
      >
        {/* ======================================================== */}
        {/* 1. CABEÇALHO DO DOCUMENTO                                */}
        {/* Conforme o usuário: SEM os dados da empresa no cabeçalho;*/}
        {/* logo pequena no canto esquerdo, estilo comercial compacto*/}
        {/* ======================================================== */}
        <div className="border-b border-slate-300 pb-4 mb-5">
          <div className="flex items-center justify-between gap-4">
            {/* Logo pequena no canto esquerdo (proporcional, ~40-48px de altura) */}
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 sm:h-14 sm:w-14 flex items-center justify-center shrink-0">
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
                <span className="text-[11px] font-black tracking-widest text-slate-800 uppercase block">
                  PROPOSTA COMERCIAL
                </span>
                <span className="text-[10px] text-slate-500 font-medium">
                  RD Engenharia e Segurança
                </span>
              </div>
            </div>

            {/* Data no canto superior direito com ícone de calendário */}
            <div className="flex items-center gap-1.5 text-xs text-slate-700 font-medium">
              <Calendar className="h-3.5 w-3.5 text-slate-500" />
              <span>{dataEmissaoFormatada}</span>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 2. NÚMERO DA PROPOSTA E ASSUNTO                          */}
        {/* "Logo abaixo o número da proposta e o assunto"           */}
        {/* ======================================================== */}
        <div className="mb-5">
          <div className="bg-slate-100 px-3 py-1.5 rounded-xs border-l-4 border-slate-900 inline-block w-full">
            <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
              Proposta comercial {documentNumber}
            </h1>
            <p className="text-xs sm:text-sm font-semibold text-slate-700 mt-0.5">
              {descricaoProjeto}
            </p>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 3. DADOS DO CLIENTE E AOS CUIDADOS DE                    */}
        {/* "Abaixo, os dados do cliente, com o nome do contato no   */}
        {/* final. E coloque somente: 'Aos cuidados de' e o nome.   */}
        {/* Nada mais."                                              */}
        {/* ======================================================== */}
        <div className="mb-6 text-xs text-slate-800 leading-relaxed border-b border-slate-200 pb-4">
          <div className="font-bold text-slate-900 text-sm">
            Cliente: {client?.nome_razao || 'Cliente não selecionado'}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1 mt-1">
            <div>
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
                  {client.uf ? `-${client.uf}` : ''}
                </div>
              )}
              {client?.cep && <div>CEP {formatCEP(client.cep)}</div>}
            </div>

            <div className="space-y-0.5">
              {client?.email && (
                <div className="flex items-center gap-1 text-slate-700">
                  <Mail className="h-3 w-3 text-slate-500 shrink-0" />
                  <span>{client.email}</span>
                </div>
              )}
              {client?.telefone && (
                <div className="flex items-center gap-1 text-slate-700">
                  <Phone className="h-3 w-3 text-slate-500 shrink-0" />
                  <span>{formatPhone(client.telefone)}</span>
                </div>
              )}
              {client?.documento && (
                <div className="text-slate-600">CNPJ/CPF: {formatCPFCNPJ(client.documento)}</div>
              )}
            </div>
          </div>

          {/* Somente "Aos cuidados de: [Nome]" conforme instrução literal */}
          {aosCuidadosNome && (
            <div className="mt-2 pt-2 border-t border-slate-100 font-medium text-slate-900">
              <span>Aos cuidados de: </span>
              <strong>{aosCuidadosNome}</strong>
            </div>
          )}
        </div>

        {/* ======================================================== */}
        {/* 4. DESCRIÇÃO DO PROJETO / INFORMAÇÕES BÁSICAS             */}
        {/* "Aí, na sequência, a descrição do projeto"               */}
        {/* ======================================================== */}
        {(observacoesTexto || proposal?.descricao) && (
          <div className="mb-6 space-y-1 page-break-inside-avoid">
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-900 border-b border-slate-300 pb-1">
              Informações básicas
            </h2>
            <div className="pt-1 text-xs text-slate-700 space-y-1">
              <div className="font-bold text-slate-800">Observações</div>
              <div className="whitespace-pre-line leading-relaxed pl-1 text-[11px] sm:text-xs text-slate-700">
                {observacoesTexto || proposal?.descricao}
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* 5. VALORES: TABELA DE SERVIÇOS                           */}
        {/* ======================================================== */}
        {servicos.length > 0 && (
          <div className="mb-6 space-y-2 page-break-inside-avoid">
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-900 border-b border-slate-300 pb-1">
              Serviços
            </h2>
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600 font-semibold text-[11px]">
                  <th className="py-1.5 font-bold text-slate-900">Descrição</th>
                  <th className="py-1.5 text-right w-20 font-bold text-slate-900">Qtd.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {servicos.map((s, idx) => (
                  <tr key={s.id || idx}>
                    <td className="py-1.5 text-slate-800 font-medium">
                      {s.nome_item || s.expand?.produto?.nome || 'Serviço'}
                      {s.ambiente && (
                        <span className="block text-[10px] text-slate-500">
                          Local: {s.ambiente}
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 text-right font-mono text-slate-800 whitespace-nowrap">
                      {s.quantidade || 1}{' '}
                      <span className="text-[10px] text-slate-500">
                        {s.expand?.produto?.unidade_medida || 'un'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ======================================================== */}
        {/* 6. VALORES: TABELA DE PRODUTOS                           */}
        {/* ======================================================== */}
        {produtos.length > 0 && (
          <div className="mb-6 space-y-2 page-break-inside-avoid">
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-900 border-b border-slate-300 pb-1">
              Produtos
            </h2>
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600 font-semibold text-[11px]">
                  <th className="py-1.5 font-bold text-slate-900">Descrição</th>
                  <th className="py-1.5 text-center w-16 font-bold text-slate-900">Unidade</th>
                  <th className="py-1.5 text-right w-24 font-bold text-slate-900">
                    Preço unitário
                  </th>
                  <th className="py-1.5 text-center w-14 font-bold text-slate-900">Qtd.</th>
                  <th className="py-1.5 text-right w-24 font-bold text-slate-900">Preço</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {produtos.map((p, idx) => (
                  <tr key={p.id || idx}>
                    <td className="py-2 text-slate-800">
                      <div className="font-semibold text-slate-900">
                        {p.nome_item || p.expand?.produto?.nome || 'Equipamento'}
                      </div>
                      {p.expand?.produto?.ncm && (
                        <div className="text-[10px] text-slate-500">NCM {p.expand.produto.ncm}</div>
                      )}
                      {p.expand?.produto?.fabricante && (
                        <div className="text-[10px] text-slate-500">
                          Marca: {p.expand.produto.fabricante}
                        </div>
                      )}
                      {p.ambiente && (
                        <div className="text-[10px] text-slate-400">Local: {p.ambiente}</div>
                      )}
                    </td>
                    <td className="py-2 text-center text-slate-600">
                      {p.expand?.produto?.unidade_medida || 'Pç'}
                    </td>
                    <td className="py-2 text-right font-mono text-slate-700">
                      {formatCurrency(p.preco_unitario)}
                    </td>
                    <td className="py-2 text-center font-mono font-semibold text-slate-800">
                      {p.quantidade || 1}
                    </td>
                    <td className="py-2 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                      {formatCurrency(p.subtotal || p.preco_unitario)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ======================================================== */}
        {/* 7. QUADRO DE TOTAIS (Serviços, Produtos, Total)          */}
        {/* ======================================================== */}
        <div className="mb-6 flex justify-end page-break-inside-avoid">
          <div className="w-full sm:w-72 border border-slate-300 divide-y divide-slate-200 text-xs bg-slate-50/50">
            {servicos.length > 0 && (
              <div className="flex justify-between px-3 py-1.5">
                <span className="font-semibold text-slate-700">Serviços</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatCurrency(totalServicos)}
                </span>
              </div>
            )}
            {produtos.length > 0 && (
              <div className="flex justify-between px-3 py-1.5">
                <span className="font-semibold text-slate-700">Produtos</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatCurrency(totalProdutos)}
                </span>
              </div>
            )}
            <div className="flex justify-between px-3 py-2 bg-slate-200/80 font-black text-slate-900 text-sm">
              <span>Total</span>
              <span className="font-mono">{formatCurrency(totalGeral)}</span>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 8. CONDIÇÕES COMERCIAIS: PAGAMENTO                       */}
        {/* "Abaixo, Condições Comerciais, em que são inseridos      */}
        {/* os meios e formas de pagamento. São dois espaços         */}
        {/* diferentes."                                             */}
        {/* ======================================================== */}
        <div className="mb-6 space-y-3 page-break-inside-avoid border-t border-slate-300 pt-4">
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-900">Pagamento</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {/* SEÇÃO 1: MEIOS DE PAGAMENTO */}
            <div className="bg-slate-50 p-3 rounded-xs border border-slate-200 space-y-1">
              <div className="font-bold text-slate-900 text-xs uppercase tracking-tight">
                Meios de pagamento
              </div>
              <p className="text-slate-700 leading-relaxed font-medium">
                {meiosResolvidos.length > 0
                  ? meiosResolvidos.join(' ou ') + '.'
                  : 'Boleto ou transferência bancária.'}
              </p>
            </div>

            {/* DADOS BANCÁRIOS / PIX */}
            <div className="bg-slate-50 p-3 rounded-xs border border-slate-200 space-y-1">
              <div className="font-bold text-slate-900 text-xs uppercase tracking-tight">
                Dados bancários
              </div>
              <p className="text-slate-700 leading-relaxed whitespace-pre-line font-mono text-[11px]">
                {dadosBancarios}
              </p>
              {chavePix && (
                <div className="text-[11px] text-slate-600 pt-1">
                  Chave PIX: <strong className="font-mono">{chavePix}</strong>
                </div>
              )}
            </div>
          </div>

          {/* SEÇÃO 2: FORMAS / CONDIÇÕES DE PAGAMENTO */}
          <div className="bg-slate-50 p-3 rounded-xs border border-slate-200 space-y-1">
            <div className="font-bold text-slate-900 text-xs uppercase tracking-tight">
              Condições de pagamento
            </div>
            <p className="text-slate-800 leading-relaxed whitespace-pre-line font-medium text-xs">
              {renderCondicoesPagamento()}
            </p>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 9. GARANTIA                                              */}
        {/* ======================================================== */}
        <div className="mb-6 space-y-1 page-break-inside-avoid">
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-900">Garantia</h2>
          <div className="bg-slate-50 p-3 rounded-xs border border-slate-200 space-y-1 text-xs">
            <div className="font-bold text-slate-800">Período de garantia</div>
            <p className="text-slate-700 whitespace-pre-line leading-relaxed">{garantiaTexto}</p>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 10. ASSINATURAS E ACEITE                                 */}
        {/* ======================================================== */}
        <div className="pt-8 mb-8 border-t border-slate-300 page-break-inside-avoid">
          <p className="text-center text-xs italic text-slate-600 mb-2">
            Agradecemos a confiança, e fazemos valer
          </p>
          <p className="text-center text-xs font-medium text-slate-800 mb-8">
            São Paulo, {dataEmissaoFormatada}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 text-center text-xs pt-4">
            <div className="space-y-1">
              <div className="border-b border-slate-400 w-4/5 mx-auto pb-6" />
              <div className="font-bold text-slate-900">{empresaFantasia}</div>
              <div className="text-slate-800">{responsavelNome}</div>
              <div className="text-[11px] text-slate-600 font-mono">{responsavelCrea}</div>
            </div>

            <div className="space-y-1">
              <div className="border-b border-slate-400 w-4/5 mx-auto pb-6" />
              <div className="font-bold text-slate-900">
                {client?.nome_razao || 'Cliente Destinatário'}
              </div>
              {aosCuidadosNome && <div className="text-slate-700">{aosCuidadosNome}</div>}
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 11. RODAPÉ DE CADA PÁGINA (DADOS COMPLETOS DA EMPRESA)   */}
        {/* Nome, CNPJ, endereço, e-mails, telefones, redes sociais, */}
        {/* slogan "Experiência em segurança"                         */}
        {/* ======================================================== */}
        <div className="border-t-2 border-slate-300 pt-4 mt-8 text-slate-700 text-[10px] sm:text-[11px] page-break-inside-avoid">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            {/* Lado Esquerdo: Razão social, CNPJ e endereço */}
            <div className="space-y-0.5">
              <div className="font-bold text-slate-900 uppercase tracking-tight text-[11px]">
                {empresaRazao}
              </div>
              <div>
                CNPJ: <span className="font-mono">{empresaCnpj}</span>
              </div>
              <div className="text-slate-600 leading-tight">{empresaEndereco}</div>
              <div className="text-slate-600 italic pt-1">{empresaSlogan}</div>
            </div>

            {/* Lado Direito: Contatos e redes sociais */}
            <div className="sm:text-right space-y-0.5">
              <div className="flex items-center sm:justify-end gap-1.5">
                <Mail className="h-3 w-3 text-slate-500" />
                <span>{empresaEmail}</span>
              </div>
              <div className="flex items-center sm:justify-end gap-1.5">
                <Phone className="h-3 w-3 text-slate-500" />
                <span>
                  {empresaWhatsapp} / {empresaTelefone}
                </span>
              </div>
              <div className="flex items-center sm:justify-end gap-2 pt-1 text-slate-600">
                <span className="flex items-center gap-1">
                  <Instagram className="h-3 w-3" /> {empresaRedes}
                </span>
                <span className="flex items-center gap-1">
                  <Facebook className="h-3 w-3" /> rdengseg
                </span>
                <span className="flex items-center gap-1">
                  <Globe className="h-3 w-3" /> {empresaSite}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
