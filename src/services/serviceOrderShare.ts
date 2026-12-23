// Compartilhamento de PDF da OS: usa o gerador oficial (serviceOrderPdfExport)
// e abre o compartilhamento nativo do celular; fallback = download.
import { generateServiceOrderPdfBlob } from '@/services/serviceOrderPdfExport'
import { formatCurrency } from '@/lib/formatters'
import type { CustomerModel, ServiceOrderModel } from '@/types/erp'
import type { ServiceOrderDocItem } from '@/components/documents/ServiceOrderDocumentLayout'

export interface ServiceOrderPdfShareOptions {
  client?: CustomerModel | null
  items?: ServiceOrderDocItem[]
  showPrices?: boolean
}

export function serviceOrderFileName(order: ServiceOrderModel, showPrices?: boolean): string {
  const safeNum = (order.numero || 'OS').replace(/[^a-zA-Z0-9_-]/g, '_')
  return `OS_RD_${safeNum}${showPrices ? '_ComValores' : '_SemValores'}.pdf`
}

/** Gera o PDF da OS (serviço oficial, sem recalcular nada) e devolve o File pronto para anexar. */
export async function buildServiceOrderPdfFile(
  order: ServiceOrderModel,
  options?: ServiceOrderPdfShareOptions,
): Promise<File> {
  const blob = await generateServiceOrderPdfBlob(order, {
    client: options?.client,
    items: options?.items,
    showPrices: options?.showPrices,
  })
  return new File([blob], serviceOrderFileName(order, options?.showPrices), {
    type: 'application/pdf',
  })
}

/**
 * Compartilhamento nativo (o usuário escolhe o contato — WhatsApp, etc.).
 * Navegadores sem share de arquivos caem para o download direto.
 */
export async function shareServiceOrderPdf(
  order: ServiceOrderModel,
  options?: ServiceOrderPdfShareOptions,
): Promise<{ shared: boolean; downloaded: boolean }> {
  const file = await buildServiceOrderPdfFile(order, options)

  if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function') {
    try {
      if (navigator.canShare({ files: [file] }) && typeof navigator.share === 'function') {
        await navigator.share({
          files: [file],
          title: `Ordem de Serviço ${order.numero || ''}`.trim(),
        })
        return { shared: true, downloaded: false }
      }
    } catch (err) {
      // AbortError = usuário fechou o compartilhador; não é erro.
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { shared: false, downloaded: false }
      }
      // Outras falhas de share caem para o download abaixo.
    }
  }

  await downloadBlob(file)
  return { shared: false, downloaded: true }
}

async function downloadBlob(file: File): Promise<void> {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export interface ServiceOrderWhatsAppTextOptions {
  showPrices?: boolean
}

/**
 * Mensagem pronta de WhatsApp para a OS: texto amigável + link do app.
 * Mesma regra dos demais canais: valores só quando showPrices está ligado.
 */
export function buildServiceOrderWhatsAppMessage(
  order: ServiceOrderModel,
  client?: CustomerModel | null,
  options?: ServiceOrderWhatsAppTextOptions,
): string {
  const numero = order.numero || 'OS'
  const nomeCliente = client?.nome_razao || client?.nome_fantasia || ''
  const servico = order.descricao?.trim() || 'Atendimento técnico em campo'
  const status = order.status || 'Aberta'

  const linhas: string[] = []
  linhas.push(`Olá${nomeCliente ? `, ${nomeCliente}` : ''}!`)
  linhas.push('')
  linhas.push(`Segue a Ordem de Serviço nº ${numero} — RD Engenharia e Segurança.`)
  linhas.push(`Serviço: ${servico}`)
  linhas.push(`Status: ${status}`)
  if (options?.showPrices && typeof order.valor_total === 'number' && order.valor_total > 0) {
    linhas.push(`Valor total: ${formatCurrency(order.valor_total)}`)
  }
  linhas.push('')
  linhas.push(`Veja os detalhes completos no link: ${buildServiceOrderLink(order)}`)
  linhas.push('')
  linhas.push('Qualquer dúvida, estamos à disposição.')
  return linhas.join('\n')
}

/** Link público do app para abrir a OS (usado na mensagem de WhatsApp). */
export function buildServiceOrderLink(order: ServiceOrderModel): string {
  const origem = typeof window !== 'undefined' ? window.location.origin : ''
  return `${origem}/ordens-servico/${order.id}/editar`
}

/** Link wa.me (WhatsApp) com mensagem pronta, sem número fixado — o usuário escolhe o contato. */
export function buildServiceOrderWaMeLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}
