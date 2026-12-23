// Compartilhamento de PDF da OS: usa o gerador oficial (serviceOrderPdfExport)
// e abre o compartilhamento nativo do celular; fallback = download.
import { generateServiceOrderPdfBlob } from '@/services/serviceOrderPdfExport'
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
