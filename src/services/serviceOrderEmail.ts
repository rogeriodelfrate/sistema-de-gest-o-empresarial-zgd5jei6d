// Envio da OS por e-mail (PDF anexado) pelo Gmail do PRÓPRIO usuário logado
// (conector "users' own"). O PDF vem do gerador oficial (serviceOrderPdfExport).
// O envio roda direto no browser via /api/skip/connectors/execute (lib oficial),
// que autentica com o token do usuário logado — não há hook próprio aqui.
import { execute, listConnectors, type ConnectorState } from '@/lib/skipConnectors'
import { buildServiceOrderPdfFile } from '@/services/serviceOrderShare'
import type { ServiceOrderModel } from '@/types/erp'
import type { ServiceOrderDocItem } from '@/components/documents/ServiceOrderDocumentLayout'

const GMAIL_TOOLKIT = 'gmail'
const GMAIL_SEND_TOOL = 'GMAIL_SEND_EMAIL'

export interface ServiceOrderPdfShareOptions {
  client?: CustomerModel | null
  items?: ServiceOrderDocItem[]
  showPrices?: boolean
}

export interface ServiceOrderEmailDraft {
  to: string
  subject: string
  body: string
}

export const GMAIL_CONNECT_HELP =
  'O e-mail sai da SUA conta Gmail (você conecta no primeiro uso), com o PDF da OS anexado.'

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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/**
 * Monta o parâmetro attachment do GMAIL_SEND_EMAIL. O formato documentado é
 * OBJECT|ARRAY; Composio aceita referência {name, mimetype, s3key}, arquivo
 * cru {name, mimetype, base64|content} ou URL. Enviamos em 3 variantes
 * cobrindo as formas conhecidas — o provedor usa a que reconhecer.
 */
function buildAttachmentVariants(fileName: string, base64: string): Record<string, unknown>[] {
  return [
    { name: fileName, mimetype: 'application/pdf', content: base64 },
    { name: fileName, mimetype: 'application/pdf', base64: base64 },
    fileName,
  ]
}

export interface SendServiceOrderEmailInput {
  order: ServiceOrderModel
  to: string
  subject: string
  body: string
  showPrices?: boolean
  client?: CustomerModel | null
  items?: ServiceOrderDocItem[]
}

export interface SendServiceOrderEmailResult {
  ok: boolean
}

/**
 * Gera o PDF (serviço oficial) e envia pelo Gmail do usuário conectado,
 * via conector users' own (execute — token do próprio usuário logado).
 */
export async function sendServiceOrderEmail(
  input: SendServiceOrderEmailInput,
): Promise<SendServiceOrderEmailResult> {
  const { order, to, subject, body, showPrices, client, items } = input
  const destino = to.trim()
  if (!destino) throw new Error('Informe o e-mail do destinatário.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destino)) {
    throw new Error('E-mail do destinatário inválido.')
  }

  const file = await buildServiceOrderPdfFile(order, { client, items, showPrices })
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result || '')
      const commaIdx = dataUrl.indexOf(',')
      resolve(commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '')
    }
    reader.onerror = () => reject(reader.error ?? new Error('Falha ao ler o PDF'))
    reader.readAsDataURL(file)
  })
  if (!base64) throw new Error('PDF da OS gerado vazio — tente novamente.')

  // recipient_email = destinatário principal; extra_recipients cobre o caso de
  // o usuário digitar mais de um e-mail separado por vírgula.
  const extras = destino
    .split(',')
    .map((d) => d.trim())
    .filter((d) => d.length > 0 && d !== destino)

  const res = await execute(GMAIL_SEND_TOOL, {
    recipient_email: destino,
    ...(extras.length > 0 ? { extra_recipients: extras } : {}),
    subject,
    body,
    is_html: false,
    attachment: buildAttachmentVariants(file.name, base64),
  })

  if (!res.successful) {
    throw new Error(res.error || 'Falha no envio pelo Gmail (conector).')
  }
  return { ok: true }
}
