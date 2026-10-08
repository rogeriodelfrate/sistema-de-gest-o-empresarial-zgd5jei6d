import { pb } from '@/lib/pocketbase/client'
import { formatCurrency, formatDate, formatPhone, formatCPFCNPJ } from '@/lib/formatters'
import { formatProposalNumberDisplay } from '@/services/proposalNumberService'
import { CustomerModel, ProposalModel, QuoteItemModel, CompanySettingsModel } from '@/types/erp'
import { rdLogoUrl } from '@/assets/logo'
import { rdAssinaturaUrl } from '@/assets/assinatura'

/**
 * Escapa strings para texto PDF seguro (ASCII / Latin1)
 */
function sanitizePdfText(str: string): string {
  if (!str) return ''
  return str
    .replace(/[\\()]/g, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
}

/**
 * Construtor nativo de documento PDF vetorial/formatado sem dependências externas.
 * Produz um arquivo PDF padrão válido (versão 1.4) com cabeçalho, tabelas, caixas,
 * metadados timbrados e rodapé oficial da RD Engenharia & Segurança.
 */
class SimplePdfDoc {
  private objects: string[] = []
  private pages: number[] = []

  private addObject(content: string): number {
    this.objects.push(content)
    return this.objects.length
  }

  // Gera o PDF oficial da proposta comercial timbrado
  public build(data: {
    numero: string
    versao: string
    clienteNome: string
    clienteDoc: string
    clienteFone: string
    clienteEmail: string
    clienteEndereco: string
    dataEmissao: string
    validade: string
    vendedorNome: string
    status: string
    descricao: string
    valorTotal: number
    itens: QuoteItemModel[]
    meiosPagamento: string[]
    formaPagamentoTipo: string
    formaPagamentoDetalhe: string
    prazoExecucao: string
    observacoes: string
    garantia: string
    publicUrl: string
  }): Uint8Array {
    const pageWidth = 595.28 // A4 points (pt)
    const pageHeight = 841.89
    const margin = 36 // 0.5 in

    const streamLines: string[] = []

    // Helper de texto
    const addText = (
      x: number,
      y: number,
      text: string,
      size = 9,
      font = '/F1',
      grayLevel = 0.1,
    ) => {
      const sanitized = sanitizePdfText(text)
      streamLines.push(`BT`)
      streamLines.push(`${font} ${size} Tf`)
      streamLines.push(`${grayLevel} g`)
      streamLines.push(`1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm`)
      streamLines.push(`(${sanitized}) Tj`)
      streamLines.push(`ET`)
    }

    // Helper de retângulos coloridos
    const addRect = (
      x: number,
      y: number,
      w: number,
      h: number,
      fillGray?: number,
      strokeGray?: number,
      lineWidth = 0.5,
    ) => {
      streamLines.push(`${lineWidth} w`)
      if (fillGray !== undefined) {
        streamLines.push(`${fillGray} g`)
      }
      if (strokeGray !== undefined) {
        streamLines.push(`${strokeGray} G`)
      }
      const op =
        fillGray !== undefined && strokeGray !== undefined
          ? 'B'
          : fillGray !== undefined
            ? 'f'
            : 'S'
      streamLines.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${op}`)
    }

    // Retângulo azul escuro cabeçalho (topo timbrado RD)
    // Fundo azul petróleo escuro: 0.15 gray
    addRect(margin, pageHeight - margin - 50, pageWidth - margin * 2, 50, 0.12, 0.08)

    // Título no cabeçalho
    addText(margin + 12, pageHeight - margin - 24, 'RD ENGENHARIA & SEGURANCA', 13, '/F2', 1)
    addText(
      margin + 12,
      pageHeight - margin - 38,
      'PROPOSTA COMERCIAL & PROJETO TECNICO',
      8,
      '/F1',
      0.85,
    )

    // Número e versão no canto direito do cabeçalho
    addText(
      pageWidth - margin - 150,
      pageHeight - margin - 22,
      `PROPOSTA: ${data.numero}`,
      11,
      '/F2',
      1,
    )
    addText(
      pageWidth - margin - 150,
      pageHeight - margin - 36,
      `VERSAO: ${data.versao} | ${data.dataEmissao}`,
      8,
      '/F1',
      0.85,
    )

    // Faixa de dados do cliente (cinza claro)
    let curY = pageHeight - margin - 60
    addRect(margin, curY - 55, pageWidth - margin * 2, 55, 0.96, 0.85)

    addText(margin + 10, curY - 14, `CLIENTE: ${data.clienteNome}`, 9, '/F2', 0.1)
    addText(
      margin + 10,
      curY - 26,
      `DOCUMENTO: ${data.clienteDoc || 'Nao informado'} | CONTATO: ${data.clienteFone || '-'}`,
      8,
      '/F1',
      0.3,
    )
    addText(
      margin + 10,
      curY - 38,
      `ENDERECO: ${data.clienteEndereco || 'Conforme cadastro'}`,
      8,
      '/F1',
      0.3,
    )
    addText(
      margin + 10,
      curY - 50,
      `VENDEDOR / RESPONSAVEL: ${data.vendedorNome} | VALIDADE: ${data.validade}`,
      8,
      '/F1',
      0.3,
    )

    curY = curY - 65

    // Título da Tabela de Itens
    addText(margin, curY - 10, 'ITENS E SERVICOS INCLUSOS NA PROPOSTA', 10, '/F2', 0.15)
    curY = curY - 16

    // Cabeçalho da Tabela
    addRect(margin, curY - 16, pageWidth - margin * 2, 16, 0.2, 0.15)
    addText(margin + 6, curY - 12, 'ITEM / DESCRICAO', 8, '/F2', 1)
    addText(margin + 280, curY - 12, 'AMBIENTE', 8, '/F2', 1)
    addText(margin + 360, curY - 12, 'QTD', 8, '/F2', 1)
    addText(margin + 400, curY - 12, 'VL UNIT', 8, '/F2', 1)
    addText(pageWidth - margin - 65, curY - 12, 'SUBTOTAL', 8, '/F2', 1)
    curY = curY - 16

    // Linhas da tabela
    const maxItemsToShow = 14
    const displayItems = data.itens.slice(0, maxItemsToShow)

    displayItems.forEach((it, idx) => {
      const bg = idx % 2 === 0 ? 0.98 : 0.93
      addRect(margin, curY - 15, pageWidth - margin * 2, 15, bg, 0.85)

      const name = it.nome_item || 'Item'
      const amb = it.ambiente || 'Geral'
      const qtd = `${it.quantidade || 1}`
      const unit = formatCurrency(it.preco_unitario || 0)
      const sub = formatCurrency(it.subtotal || 0)

      addText(margin + 6, curY - 11, name.slice(0, 45), 7.5, '/F1', 0.15)
      addText(margin + 280, curY - 11, amb.slice(0, 16), 7.5, '/F1', 0.25)
      addText(margin + 365, curY - 11, qtd, 7.5, '/F1', 0.15)
      addText(margin + 400, curY - 11, unit, 7.5, '/F1', 0.15)
      addText(pageWidth - margin - 65, curY - 11, sub, 7.5, '/F2', 0.15)

      curY = curY - 15
    })

    if (data.itens.length > maxItemsToShow) {
      const rem = data.itens.length - maxItemsToShow
      addRect(margin, curY - 14, pageWidth - margin * 2, 14, 0.95, 0.85)
      addText(
        margin + 6,
        curY - 10,
        `... e mais ${rem} itens detalhados no projeto online`,
        7.5,
        '/F1',
        0.4,
      )
      curY = curY - 14
    }

    // Bloco de Totais
    curY = curY - 6
    addRect(pageWidth - margin - 220, curY - 24, 220, 24, 0.12, 0.08)
    addText(pageWidth - margin - 210, curY - 16, 'VALOR TOTAL:', 9, '/F2', 1)
    addText(pageWidth - margin - 120, curY - 16, formatCurrency(data.valorTotal), 11, '/F2', 1)
    curY = curY - 32

    // Condições Comerciais e Pagamento
    addText(margin, curY - 10, 'CONDICOES COMERCIAIS & FORMA DE PAGAMENTO', 10, '/F2', 0.15)
    curY = curY - 16

    addRect(margin, curY - 50, pageWidth - margin * 2, 50, 0.98, 0.85)
    addText(
      margin + 8,
      curY - 14,
      `Forma de Pagamento: ${data.formaPagamentoTipo || 'Conforme combinado'}`,
      8,
      '/F2',
      0.2,
    )
    if (data.formaPagamentoDetalhe) {
      addText(
        margin + 8,
        curY - 25,
        `Detalhes: ${data.formaPagamentoDetalhe.slice(0, 90)}`,
        7.5,
        '/F1',
        0.3,
      )
    }
    const meiosStr =
      data.meiosPagamento && data.meiosPagamento.length > 0
        ? data.meiosPagamento.join(', ')
        : 'Boleto, Transferencia, Pix'
    addText(margin + 8, curY - 36, `Meios Aceitos: ${meiosStr}`, 7.5, '/F1', 0.3)
    addText(
      margin + 8,
      curY - 47,
      `Prazo de Execucao: ${data.prazoExecucao || 'A combinar'} | Garantia: ${data.garantia || '12 meses'}`,
      7.5,
      '/F1',
      0.3,
    )

    curY = curY - 60

    // Observações Gerais
    if (data.observacoes) {
      addText(margin, curY - 10, 'OBSERVACOES & CONDICOES GERAIS', 9, '/F2', 0.2)
      curY = curY - 14
      addRect(margin, curY - 30, pageWidth - margin * 2, 30, 0.99, 0.88)
      addText(margin + 8, curY - 12, data.observacoes.slice(0, 110), 7.5, '/F1', 0.3)
      if (data.observacoes.length > 110) {
        addText(margin + 8, curY - 22, data.observacoes.slice(110, 220), 7.5, '/F1', 0.3)
      }
      curY = curY - 36
    }

    // Link para aprovação digital
    addRect(margin, margin + 40, pageWidth - margin * 2, 30, 0.94, 0.7)
    addText(margin + 10, margin + 58, 'APROVACAO ONLINE DISPONIVEL (SEM LOGIN):', 8, '/F2', 0.1)
    addText(margin + 10, margin + 46, data.publicUrl.slice(0, 90), 8, '/F1', 0.2)

    // Rodapé Institucional Fixo
    addRect(margin, margin, pageWidth - margin * 2, 32, 0.12, 0.08)
    addText(
      margin + 12,
      margin + 20,
      'RD ENGENHARIA E SEGURANCA - Solucoes Integradas em Tecnologia',
      8,
      '/F2',
      1,
    )
    addText(
      margin + 12,
      margin + 8,
      'Documento gerado automaticamente pelo sistema RD Gestao. Valido como proposta comercial formal.',
      7,
      '/F1',
      0.8,
    )

    // Montar estrutura do PDF físico (ISO 32000-1)
    const contentStream = streamLines.join('\n')
    const streamLen = contentStream.length

    // Objeto 1: Font regular Helvetica
    const f1Obj = this.addObject(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`)
    // Objeto 2: Font bold Helvetica-Bold
    const f2Obj = this.addObject(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>`)

    // Objeto 3: Contents Stream
    const contentsObj = this.addObject(
      `<< /Length ${streamLen} >>\nstream\n${contentStream}\nendstream`,
    )

    // Objeto 4: Resources
    const resourcesObj = this.addObject(`<< /Font << /F1 ${f1Obj} 0 R /F2 ${f2Obj} 0 R >> >>`)

    // Objeto 5: Page
    const pageObj = this.addObject(
      `<< /Type /Page /Parent 7 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents ${contentsObj} 0 R /Resources ${resourcesObj} 0 R >>`,
    )

    // Objeto 6: Pages
    const pagesObj = this.addObject(`<< /Type /Pages /Kids [${pageObj} 0 R] /Count 1 >>`)

    // Objeto 7: Catalog
    const catalogObj = this.addObject(`<< /Type /Catalog /Pages ${pagesObj} 0 R >>`)

    // Construir arquivo final com xref
    let pdfText = `%PDF-1.4\n%\xE2\xE3\xCF\xD3\n`
    const offsets: number[] = [0]

    for (let i = 0; i < this.objects.length; i++) {
      offsets.push(pdfText.length)
      pdfText += `${i + 1} 0 obj\n${this.objects[i]}\nendobj\n`
    }

    const startXref = pdfText.length
    pdfText += `xref\n0 ${this.objects.length + 1}\n0000000000 65535 f \n`
    for (let i = 1; i <= this.objects.length; i++) {
      const off = offsets[i].toString().padStart(10, '0')
      pdfText += `${off} 00000 n \n`
    }

    pdfText += `trailer\n<< /Size ${this.objects.length + 1} /Root ${catalogObj} 0 R >>\nstartxref\n${startXref}\n%%EOF`

    const encoder = new TextEncoder()
    return encoder.encode(pdfText)
  }
}

/**
 * Função pública para gerar o Blob do PDF da proposta comercial timbrada
 */
export async function generateProposalPdfBlob(
  proposalId: string,
  clientOverride?: CustomerModel | null,
): Promise<Blob> {
  const proposal = await pb.collection('proposals').getOne<ProposalModel>(proposalId, {
    expand: 'cliente,orcamento_origem,vendedor',
  })

  let client: CustomerModel | null = clientOverride || proposal.expand?.cliente || null
  if (!client && proposal.cliente) {
    try {
      client = await pb.collection('customers').getOne<CustomerModel>(proposal.cliente)
    } catch {
      /* ignore */
    }
  }

  const quoteId = proposal.orcamento_origem || ''
  let items: QuoteItemModel[] = []
  if (quoteId) {
    try {
      items = await pb.collection('quote_items').getFullList<QuoteItemModel>({
        filter: `orcamento = "${quoteId}"`,
        sort: 'created',
      })
    } catch {
      /* ignore */
    }
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const publicUrl = `${origin}/proposta/${proposal.public_token || proposal.id}`

  const clientName = client?.nome_razao || client?.nome_fantasia || 'Cliente'
  const clientDoc = client?.cpf_cnpj || client?.documento || ''
  const clientPhone = client?.telefone || client?.telefone_secundario || ''
  const clientEmail = client?.email || ''
  const clientAddress = [
    client?.endereco,
    client?.numero,
    client?.bairro,
    client?.cidade,
    client?.uf,
  ]
    .filter(Boolean)
    .join(', ')

  const pdfDoc = new SimplePdfDoc()
  const bytes = pdfDoc.build({
    numero: formatProposalNumberDisplay(proposal.numero),
    versao: proposal.versao || '1.0',
    clienteNome: clientName,
    clienteDoc: clientDoc ? formatCPFCNPJ(clientDoc) : '',
    clienteFone: clientPhone ? formatPhone(clientPhone) : '',
    clienteEmail: clientEmail,
    clienteEndereco: clientAddress,
    dataEmissao: proposal.data ? formatDate(proposal.data) : formatDate(new Date().toISOString()),
    validade: proposal.validade ? formatDate(proposal.validade) : '',
    vendedorNome: proposal.expand?.vendedor?.name || 'Comercial RD',
    status: proposal.status || 'Rascunho',
    descricao: proposal.descricao || 'Proposta Comercial',
    valorTotal: Number(proposal.valor) || 0,
    itens: items,
    meiosPagamento: Array.isArray(proposal.meios_pagamento) ? proposal.meios_pagamento : [],
    formaPagamentoTipo: proposal.forma_pagamento_tipo || 'Conforme combinado',
    formaPagamentoDetalhe: proposal.forma_pagamento_detalhe || '',
    prazoExecucao: proposal.prazo_execucao || '',
    observacoes: proposal.observacoes_padrao_texto || '',
    garantia: proposal.condicoes_garantia_texto || '12 meses para equipamentos e serviços',
    publicUrl,
  })

  // Criar Blob tipado application/pdf
  // Uint8Array buffer slice para isolamento perfeito
  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer
  return new Blob([arrayBuffer], { type: 'application/pdf' })
}
