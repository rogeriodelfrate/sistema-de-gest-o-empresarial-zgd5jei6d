// Envio de nota fiscal com PDF anexo (e-mail pelo hook; WhatsApp pelo conector
// users' own do usuário logado). Registro de cada envio: coleção fiscal_nota_envios.
import pb from '@/lib/pocketbase/client'
import { getAuthBearerToken } from '@/lib/authedRequest'
import { execute, listConnectors } from '@/lib/skipConnectors'

export type CanalEnvioNota = 'email' | 'whatsapp'

export interface WhatsAppResultado {
  sucesso: boolean
  nomeArquivo?: string
  tamanho?: number
  erro?: string
}

export interface EnviarNotaDetalhe {
  assunto?: string
  nomeArquivo?: string
  tamanho?: number
}

export interface EnviarNotaResponse {
  valido: boolean
  erro?: string
  detalhe?: EnviarNotaDetalhe
}

export interface NotaPdfBase64 {
  valido: boolean
  base64?: string
  nome?: string
  tamanho?: number
  tipo?: string
  erro?: string
}

/** Dispara o envio no hook (e-mail com anexo, ou apenas registro do WhatsApp). */
export const enviarNotaFiscal = async (params: {
  invoiceId: string
  canal: CanalEnvioNota
  /** Compat: destinatário único (concatenado por ', ' no diálogo multi-destinatários). */
  destinatario: string
  /** Lista de destinatários (e-mail do cadastro + digitação livre). Rígida, sem any. */
  destinatarios?: string[]
  whatsappResultado?: WhatsAppResultado
}): Promise<EnviarNotaResponse> => {
  const destinatarios = (params.destinatarios ?? [])
    .map((d) => d.trim())
    .filter((d) => d.length > 0)
  // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
  return await pb.send<EnviarNotaResponse>('/backend/v1/fiscal/enviar-nota', {
    headers: { Authorization: getAuthBearerToken() },
    method: 'POST',
    body: {
      invoice_id: params.invoiceId,
      canal: params.canal,
      destinatario: params.destinatario,
      ...(destinatarios.length > 0 ? { destinatarios } : {}),
      ...(params.whatsappResultado ? { whatsapp_resultado: params.whatsappResultado } : {}),
    },
  })
}

/** Baixa o PDF REAL da nota (mesmos endpoints do Ver DANFE) já em base64. */
export const obterPdfNotaBase64 = async (invoiceId: string): Promise<NotaPdfBase64> => {
  // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
  return await pb.send<NotaPdfBase64>(
    `/backend/v1/fiscal/enviar-nota/pdf-base64?invoice_id=${encodeURIComponent(invoiceId)}`,
    {
      method: 'GET',
      headers: { Authorization: getAuthBearerToken() },
    },
  )
}

export const isWhatsappConectado = async (): Promise<boolean> => {
  const list = await listConnectors()
  return list.some((c) => c.toolkit === 'whatsapp' && c.status === 'connected')
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** Procura phone_number_id na resposta (formato do provedor pode variar). */
const extrairPhoneId = (data: unknown): string => {
  if (Array.isArray(data)) {
    for (const item of data) {
      const id = extrairPhoneId(item)
      if (id) return id
    }
    return ''
  }
  if (!isRecord(data)) return ''
  const candidates = ['phone_number_id', 'phoneNumberId', 'id']
  for (const key of candidates) {
    const value = data[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  if (isRecord(data.data)) return extrairPhoneId(data.data)
  if (Array.isArray(data.data)) return extrairPhoneId(data.data)
  return ''
}

const extrairMediaId = (data: unknown): string => {
  if (!isRecord(data)) return ''
  const candidates = ['media_id', 'id', 'mediaId']
  for (const key of candidates) {
    const value = data[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  if (isRecord(data.data)) return extrairMediaId(data.data)
  return ''
}

export interface EnviarWhatsappResultado {
  sucesso: boolean
  nomeArquivo?: string
  tamanho?: number
  erro?: string
}

/**
 * Envia o PDF da nota como DOCUMENTO no WhatsApp da CONTA DO PRÓPRIO USUÁRIO
 * (conector users' own — nunca a conta do dono do app):
 * 1) PDF real da nota (hook, base64); 2) phone_number_id em runtime;
 * 3) WHATSAPP_UPLOAD_MEDIA; 4) WHATSAPP_SEND_MEDIA_BY_ID; 5) registro no hook.
 */
export const enviarPdfNotaWhatsapp = async (params: {
  invoiceId: string
  numeroFatura: string
  numeroDestino: string
}): Promise<EnviarWhatsappResultado> => {
  const numero = params.numeroDestino.replace(/\D/g, '')
  if (!numero || numero.length < 10) {
    return { sucesso: false, erro: 'Informe o número de destino com DDD (ex.: 11999998888).' }
  }

  const pdf = await obterPdfNotaBase64(params.invoiceId)
  if (!pdf.valido || !pdf.base64 || !pdf.nome) {
    return { sucesso: false, erro: pdf.erro || 'PDF da nota não obtido no backend.' }
  }

  const phonesRes = await execute('WHATSAPP_GET_PHONE_NUMBERS', {})
  if (!phonesRes.successful) {
    return {
      sucesso: false,
      erro: 'Falha ao listar números do seu WhatsApp: ' + (phonesRes.error ?? 'desconhecida'),
    }
  }
  const phoneId = extrairPhoneId(phonesRes.data)
  if (!phoneId) {
    return { sucesso: false, erro: 'Nenhum phone_number_id encontrado na sua conta WhatsApp.' }
  }

  // file_to_upload: base64 é o formato tentado primeiro (não confirmado em prova real).
  const upload = await execute('WHATSAPP_UPLOAD_MEDIA', {
    media_type: 'document',
    file_to_upload: pdf.base64,
    phone_number_id: phoneId,
  })
  if (!upload.successful) {
    return {
      sucesso: false,
      nomeArquivo: pdf.nome,
      tamanho: pdf.tamanho,
      erro: 'Falha ao subir o PDF no WhatsApp: ' + (upload.error ?? 'desconhecida'),
    }
  }
  const mediaId = extrairMediaId(upload.data)
  if (!mediaId) {
    return {
      sucesso: false,
      nomeArquivo: pdf.nome,
      tamanho: pdf.tamanho,
      erro: 'Upload do PDF não retornou media_id.',
    }
  }

  const send = await execute('WHATSAPP_SEND_MEDIA_BY_ID', {
    media_id: mediaId,
    to_number: numero,
    media_type: 'document',
    filename: pdf.nome,
    caption: 'Nota Fiscal ' + params.numeroFatura + ' — RD ENGENHARIA E SEGURANÇA',
    phone_number_id: phoneId,
  })

  const resultado: WhatsAppResultado = {
    sucesso: send.successful,
    nomeArquivo: pdf.nome,
    tamanho: pdf.tamanho,
    erro: send.successful ? undefined : (send.error ?? 'Falha no envio do documento'),
  }
  // Registro em fiscal_nota_envios (o hook não envia nada no canal WhatsApp).
  await enviarNotaFiscal({
    invoiceId: params.invoiceId,
    canal: 'whatsapp',
    destinatario: numero,
    whatsappResultado: resultado,
  })
  return {
    sucesso: resultado.sucesso,
    nomeArquivo: pdf.nome,
    tamanho: pdf.tamanho,
    erro: resultado.erro,
  }
}
