// src/services/lgpdTermoService.ts
// Serviço para Gestão e Aceite do Termo de Responsabilidade e Confidencialidade LGPD
// para funcionários de clientes/terceiros com acesso a imagens e dados pessoais

import pb from '@/lib/pocketbase/client'
import { getAuthBearerToken } from '@/lib/authedRequest'

export interface LgpdTermoTemplate {
  id: string
  versao: string
  titulo: string
  conteudo: string
  vigente: boolean
  data_vigencia?: string
  created?: string
  updated?: string
}

export type LgpdTermoEnvioStatus = 'enviado' | 'visualizado' | 'aceito' | 'recusado'

export interface LgpdTermoEnvio {
  id: string
  token: string
  nome_pessoa: string
  email_pessoa: string
  telefone_pessoa?: string
  cliente?: string
  cliente_nome?: string
  cargo_funcao?: string
  status: LgpdTermoEnvioStatus
  versao_termo: string
  titulo_termo?: string
  conteudo_termo?: string
  data_envio?: string
  data_visualizacao?: string
  data_aceite?: string
  motivo_recusa?: string
  ip_visualizacao?: string
  user_agent_visualizacao?: string
  ip_aceite?: string
  user_agent_aceite?: string
  enviado_por?: string
  enviado_por_nome?: string
  canal_envio?: string
  observacoes?: string
  created?: string
  updated?: string
}

export interface CriarOuEnviarTermoPayload {
  nome_pessoa: string
  email_pessoa: string
  telefone_pessoa?: string
  cliente_id?: string
  cliente_nome?: string
  cargo_funcao?: string
  canal_envio?: 'email' | 'whatsapp' | 'ambos'
  enviar_email?: boolean
  observacoes?: string
  app_url?: string
}

export interface CriarOuEnviarTermoResponse {
  ok: boolean
  message: string
  data: {
    id: string
    token: string
    public_url: string
    whatsapp_message: string
    email_enviado: boolean
    email_erro?: string | null
    nome_pessoa: string
    email_pessoa: string
    cliente_nome: string
    versao_termo: string
    status: string
  }
}

export interface PublicTermoData {
  token: string
  nome_pessoa: string
  email_mascarado: string
  cliente_nome?: string
  cargo_funcao?: string
  versao_termo: string
  titulo_termo: string
  conteudo_termo: string
  status: LgpdTermoEnvioStatus
  data_envio?: string
  data_visualizacao?: string
  data_aceite?: string
  motivo_recusa?: string
  empresa: {
    nome: string
    cnpj: string
    logo_url?: string
  }
}

export const lgpdTermoService = {
  // Retorna o template de termo vigente
  async getTemplateVigente(): Promise<LgpdTermoTemplate | null> {
    try {
      const records = await pb.collection('lgpd_termo_templates').getList<LgpdTermoTemplate>(1, 1, {
        filter: 'vigente = true',
        sort: '-created',
      })
      if (records.items.length > 0) return records.items[0]
      const fallback = await pb
        .collection('lgpd_termo_templates')
        .getList<LgpdTermoTemplate>(1, 1, {
          sort: '-created',
        })
      return fallback.items[0] || null
    } catch (err) {
      console.error('Erro ao buscar template de termo LGPD:', err)
      return null
    }
  },

  // Atualiza ou salva nova versão do template do termo
  async salvarTemplate(payload: {
    titulo: string
    conteudo: string
    versao?: string
  }): Promise<LgpdTermoTemplate> {
    const vigente = await this.getTemplateVigente()
    if (vigente) {
      // Atualiza o existente mantendo a vigência
      const updated = await pb
        .collection('lgpd_termo_templates')
        .update<LgpdTermoTemplate>(vigente.id, {
          titulo: payload.titulo,
          conteudo: payload.conteudo,
          versao: payload.versao || vigente.versao || '1.0',
          vigente: true,
        })
      return updated
    }

    const created = await pb.collection('lgpd_termo_templates').create<LgpdTermoTemplate>({
      titulo: payload.titulo,
      conteudo: payload.conteudo,
      versao: payload.versao || '1.0',
      vigente: true,
      data_vigencia: new Date().toISOString().split('T')[0],
    })
    return created
  },

  // Lista os termos enviados/aceitos com filtros opcionais
  async listEnvios(params?: {
    search?: string
    status?: string
    clienteId?: string
    page?: number
    perPage?: number
  }): Promise<{ items: LgpdTermoEnvio[]; totalItems: number }> {
    const filters: string[] = []
    if (params?.status && params.status !== 'todos') {
      filters.push(`status = "${params.status}"`)
    }
    if (params?.clienteId) {
      filters.push(`cliente = "${params.clienteId}"`)
    }
    if (params?.search) {
      const s = params.search.replace(/"/g, '\\"')
      filters.push(`(nome_pessoa ~ "${s}" || email_pessoa ~ "${s}" || cliente_nome ~ "${s}")`)
    }

    const res = await pb
      .collection('lgpd_termo_envios')
      .getList<LgpdTermoEnvio>(params?.page || 1, params?.perPage || 50, {
        filter: filters.length > 0 ? filters.join(' && ') : '',
        sort: '-data_envio,-created',
      })

    return { items: res.items, totalItems: res.totalItems }
  },

  // Cria e opcionalmente envia por e-mail chamando a rota de backend
  async criarOuEnviarTermo(
    payload: CriarOuEnviarTermoPayload,
  ): Promise<CriarOuEnviarTermoResponse> {
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const body = {
      ...payload,
      app_url: payload.app_url || origin,
    }

    const res = await pb.send<CriarOuEnviarTermoResponse>(
      '/backend/v1/rd/lgpd/termo/criar-ou-enviar',
      {
        method: 'POST',
        // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
        headers: { Authorization: getAuthBearerToken() },
        body,
      },
    )

    return res
  },

  // Reenvia e-mail para um termo existente
  async reenviarEmail(envioId: string): Promise<{ ok: boolean; message: string }> {
    const envio = await pb.collection('lgpd_termo_envios').getOne<LgpdTermoEnvio>(envioId)
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const publicUrl = `${origin}/termo-lgpd/${envio.token}`

    // Chamamos a rota de criação informando enviar_email com dados da pessoa
    return this.criarOuEnviarTermo({
      nome_pessoa: envio.nome_pessoa,
      email_pessoa: envio.email_pessoa,
      telefone_pessoa: envio.telefone_pessoa,
      cliente_id: envio.cliente,
      cliente_nome: envio.cliente_nome,
      cargo_funcao: envio.cargo_funcao,
      canal_envio: 'email',
      enviar_email: true,
      observacoes: 'Reenvio de termo pendente',
      app_url: origin,
    }).then((res) => ({
      ok: res.ok,
      message: res.data.email_enviado
        ? 'E-mail reenviado com sucesso!'
        : 'Termo gerado, mas verifique o SMTP de e-mail.',
    }))
  },

  // Gera o link wa.me pronto para compartilhamento via WhatsApp
  buildWhatsAppLink(envio: {
    nome_pessoa: string
    telefone_pessoa?: string
    cliente_nome?: string
    token: string
  }): string {
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const publicUrl = `${origin}/termo-lgpd/${envio.token}`
    const rawPhone = (envio.telefone_pessoa || '').replace(/\D/g, '')

    // Formata número com DDI 55 se não tiver
    let phoneParam = ''
    if (rawPhone.length >= 10) {
      phoneParam = rawPhone.startsWith('55') ? rawPhone : `55${rawPhone}`
    }

    const msg =
      `Olá, *${envio.nome_pessoa}*!\n\n` +
      `A *RD Engenharia e Segurança* solicita formalmente a leitura e assinatura do *Termo de Responsabilidade e Confidencialidade LGPD* (acesso a imagens e dados pessoais no âmbito das ordens de serviço executadas para ${
        envio.cliente_nome ? `*${envio.cliente_nome}*` : 'seu condomínio/empresa'
      }).\n\n` +
      `O processo é 100% digital e rápido. Acesse o link abaixo para ler e validar com código enviado ao seu e-mail:\n` +
      `${publicUrl}\n\n` +
      `Atenciosamente,\nRD Engenharia e Segurança`

    const encoded = encodeURIComponent(msg)
    if (phoneParam) {
      return `https://wa.me/${phoneParam}?text=${encoded}`
    }
    return `https://wa.me/?text=${encoded}`
  },

  // ROTAS PÚBLICAS (chamadas na página /termo-lgpd/:token)

  // 1. Carrega dados do termo público e registra visualização
  async getPublicTermo(token: string): Promise<PublicTermoData> {
    const res = await pb.send<{ ok: boolean; data: PublicTermoData }>(
      `/backend/v1/rd/public/lgpd-termo/${token}`,
      {
        method: 'GET',
      },
    )
    return res.data
  },

  // 2. Dispara solicitação de código OTP de 6 dígitos para o e-mail
  async solicitarCodigoOtp(
    token: string,
    email?: string,
  ): Promise<{ ok: boolean; message: string; sessao_token: string; email_mascarado: string }> {
    const res = await pb.send<{
      ok: boolean
      message: string
      sessao_token: string
      email_mascarado: string
    }>(`/backend/v1/rd/public/lgpd-termo/${token}/solicitar-codigo`, {
      method: 'POST',
      body: { email: email?.trim().toLowerCase() },
    })
    return res
  },

  // 3. Valida código OTP digitado
  async validarCodigoOtp(
    token: string,
    codigo: string,
    sessaoToken: string,
  ): Promise<{ ok: boolean; message: string; sessao_token: string }> {
    const res = await pb.send<{ ok: boolean; message: string; sessao_token: string }>(
      `/backend/v1/rd/public/lgpd-termo/${token}/validar-codigo`,
      {
        method: 'POST',
        body: { codigo, sessao_token: sessaoToken },
      },
    )
    return res
  },

  // 4. Registra aceite (ou recusa) do termo
  async responderTermo(
    token: string,
    payload: {
      acao: 'aceitar' | 'recusar'
      nome_completo: string
      codigo?: string
      sessao_token?: string
      motivo_recusa?: string
    },
  ): Promise<{ ok: boolean; message: string; data: Partial<LgpdTermoEnvio> }> {
    const res = await pb.send<{ ok: boolean; message: string; data: Partial<LgpdTermoEnvio> }>(
      `/backend/v1/rd/public/lgpd-termo/${token}/responder`,
      {
        method: 'POST',
        body: payload,
      },
    )
    return res
  },
}
