// Envia a OS por e-mail (PDF anexado) pela conta Gmail do próprio usuário logado.
// O envio roda no hook backend (pocketbase/hooks/route_service_orders_share.js) via
// capabilities do conector Gmail (modo "users' own": cada usuário conecta a SUA conta).
import pb from '@/lib/pocketbase/client'
import { listConnectors, type ConnectorState } from '@/lib/skipConnectors'
import { generateServiceOrderPdfBlob } from '@/services/serviceOrderPdfExport'
import { serviceOrderFileName } from '@/services/serviceOrderShare'
import type { ServiceOrderModel } from '@/types/erp'

const GMAIL_TOOLKIT = 'gmail'

export interface ServiceOrderEmailDraft {
  to: string
  subject: string
  body: string
}

export const GMAIL_CONNECT_HELP =
  'Para enviar por e-mail, conecte sua conta Gmail. O envio sai do SEU e-mail, com o PDF da OS anexado.'

export function buildEmailDraft(
  order: ServiceOrderModel,
  companyName?: string,
): ServiceOrderEmailDraft {
  const numero = order.numero || 'S/N'
  const empresa = companyName || 'RD Engenharia e Segurança'
  const clienteNome = order.expand?.cliente?.nome_razao || ''
  return {
    to: '',
    subject: `Ordem de Serviço ${numero} — ${empresa}`,
    body: [
      clienteNome ? `Olá, ${clienteNome}.` : 'Olá.',
      '',
      `Segue em anexo o PDF da Ordem de Serviço nº ${numero}.`,
      '',
      'Qualquer dúvida, estamos à disposição.',
      '',
      empresa,
    ].join('\n'),
  }
}

/** Estado da conexão Gmail deste usuário (só o que a UI precisa). */
export async function getGmailConnectionState(): Promise<ConnectorState | null> {
  const connectors = await listConnectors()
  return connectors.find((c) => c.toolkit === GMAIL_TOOLKIT) ?? null
}

export interface SendServiceOrderEmailInput {
  order: ServiceOrderModel
  to: string
  subject: string
  body: string
  showPrices?: boolean
}

export interface SendServiceOrderEmailResult {
  ok: boolean
  messageId?: string
  threadId?: string
}

/**
 * Gera o PDF (serviço oficial) e envia pelo Gmail do usuário conectado, via hook backend.
 * O token do conector fica no servidor — o browser nunca vê credenciais.
 */
export async function sendServiceOrderEmail(
  input: SendServiceOrderEmailInput,
): Promise<SendServiceOrderEmailResult> {
  const { order, to, subject, body, showPrices } = input
  if (!to.trim()) throw new Error('Informe o e-mail do destinatário.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim())) {
    throw new Error('E-mail do destinatário inválido.')
  }

  const blob = await generateServiceOrderPdfBlob(order, { showPrices })
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result || '')
      const commaIdx = dataUrl.indexOf(',')
      resolve(commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '')
    }
    reader.onerror = () => reject(reader.error ?? new Error('Falha ao ler o PDF'))
    reader.readAsDataURL(blob)
  })

  const res: unknown = await pb.send('/api/os/share/email', {
    method: 'POST',
    body: {
      os_id: order.id,
      to: to.trim(),
      subject,
      body,
      file_name: serviceOrderFileName(order, showPrices),
      pdf_base64: base64,
    },
  })

  if (
    typeof res !== 'object' ||
    res === null ||
    typeof (res as { ok?: unknown }).ok !== 'boolean'
  ) {
    throw new Error('Resposta inesperada do servidor ao enviar o e-mail.')
  }
  const out = res as { ok: boolean; messageId?: string; threadId?: string }
  if (!out.ok) throw new Error('O servidor não confirmou o envio do e-mail.')
  return { ok: out.ok, messageId: out.messageId, threadId: out.threadId }
}
