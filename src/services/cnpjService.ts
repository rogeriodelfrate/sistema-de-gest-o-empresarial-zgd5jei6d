import pb from '@/lib/pocketbase/client'
import { getAuthBearerToken } from '@/lib/authedRequest'
import { formatCEP, formatPhone } from '@/lib/formatters'

export interface CnpjLookupResult {
  razao_social: string
  nome_fantasia: string
  logradouro: string
  numero: string
  complemento: string
  bairro: string
  municipio: string
  uf: string
  cep: string
  codigo_municipio_ibge: string
  email: string
  telefone: string
  contato_nome: string
  situacao_cadastral?: string
  inscricao_estadual?: string
}

export interface CnpjSearchResult {
  success: boolean
  provider: string
  data?: CnpjLookupResult
  error?: string
}

/**
 * Consulta código IBGE do município via BrasilAPI CEP v2 ou ViaCEP
 */
export async function lookupIbgeByCep(rawCep: string): Promise<string> {
  const cleanCep = (rawCep || '').replace(/\D/g, '')
  if (cleanCep.length !== 8) return ''

  // 1. Tentar BrasilAPI CEP v2
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 4000)
    const res = await fetch(`https://brasilapi.com.br/api/cep/v2/${cleanCep}`, {
      signal: controller.signal,
    })
    clearTimeout(timer)
    if (res.ok) {
      const data = await res.json()
      if (data?.ibge?.city) return String(data.ibge.city)
      if (data?.city_ibge_code) return String(data.city_ibge_code)
      if (typeof data?.ibge === 'string' && data.ibge) return data.ibge
    }
  } catch {
    /* intentionally ignored */
  }

  // 2. Fallback ViaCEP
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 4000)
    const res = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`, {
      signal: controller.signal,
    })
    clearTimeout(timer)
    if (res.ok) {
      const data = await res.json()
      if (!data.erro && data.ibge) return String(data.ibge)
    }
  } catch {
    /* intentionally ignored */
  }

  return ''
}

/**
 * Helper para garantir que o código IBGE esteja preenchido no resultado
 */
async function enrichIbgeIfMissing(
  data: CnpjLookupResult,
  fallbackCep?: string,
): Promise<CnpjLookupResult> {
  const hasIbge =
    data.codigo_municipio_ibge &&
    data.codigo_municipio_ibge !== '0' &&
    data.codigo_municipio_ibge.trim() !== ''

  if (!hasIbge) {
    const targetCep = data.cep || fallbackCep || ''
    const ibgeCode = await lookupIbgeByCep(targetCep)
    if (ibgeCode) {
      data.codigo_municipio_ibge = ibgeCode
    }
  }
  return data
}

/**
 * Consulta pública de CNPJ com resiliência máxima:
 * 1. Tenta endpoint seguro do backend Skip Cloud (/backend/v1/cnpj/:cnpj) que corre no servidor (sem bloqueio de CORS).
 * 2. Se o backend estiver indisponível, faz fallback direto no browser para múltiplos provedores:
 *    - BrasilAPI (https://brasilapi.com.br/api/cnpj/v1/)
 *    - Minha Receita (https://minhareceita.org/)
 *    - CNPJ.ws Pública (https://publica.cnpj.ws/cnpj/)
 *    - ReceitaWS (https://receitaws.com.br/v1/cnpj/)
 * 3. Garante que o código IBGE do município seja obtido (via provedor de CNPJ ou fallback por CEP).
 */
export async function lookupCnpj(rawCnpj: string, fallbackCep?: string): Promise<CnpjSearchResult> {
  const cleanCnpj = (rawCnpj || '').replace(/\D/g, '')

  if (cleanCnpj.length !== 14) {
    return {
      success: false,
      provider: 'Validação',
      error: 'CNPJ deve conter exatamente 14 dígitos numéricos.',
    }
  }

  // 1. Tentar backend Skip Cloud
  try {
    const backendRes = await pb.send<{
      ok: boolean
      provedor?: string
      dados?: CnpjLookupResult
      error?: string
    }>(`/backend/v1/cnpj/${cleanCnpj}`, {
      // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
      method: 'GET',
      requestKey: null,
      headers: { Authorization: getAuthBearerToken() },
    })

    if (backendRes && backendRes.ok && backendRes.dados) {
      const enriched = await enrichIbgeIfMissing(backendRes.dados, fallbackCep)
      return {
        success: true,
        provider: backendRes.provedor || 'Backend Skip Cloud',
        data: enriched,
      }
    }
  } catch (backendErr: any) {
    console.warn(
      'Busca de CNPJ via backend não concluiu ou não autorizada, aplicando fallback direto...',
      backendErr?.message || backendErr,
    )
  }

  // 2. Provedor direto 1: BrasilAPI (CORS habilitado)
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 6000)
    const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cleanCnpj}`, {
      signal: controller.signal,
    })
    clearTimeout(timer)

    if (res.ok) {
      const data = await res.json()
      if (data && (data.razao_social || data.nome_fantasia)) {
        const parsed: CnpjLookupResult = {
          razao_social: data.razao_social || '',
          nome_fantasia: data.nome_fantasia || '',
          logradouro: data.logradouro || '',
          numero: data.numero || '',
          complemento: data.complemento || '',
          bairro: data.bairro || '',
          municipio: data.municipio || '',
          uf: data.uf || '',
          cep: data.cep ? formatCEP(data.cep) : '',
          codigo_municipio_ibge: data.codigo_municipio_ibge
            ? String(data.codigo_municipio_ibge)
            : '',
          email: data.email || '',
          telefone: data.ddd_telefone_1 ? formatPhone(data.ddd_telefone_1) : '',
          contato_nome:
            data.qsa && data.qsa.length > 0 && data.qsa[0].nome_socio ? data.qsa[0].nome_socio : '',
          situacao_cadastral: data.descricao_situacao_cadastral || '',
        }
        const enriched = await enrichIbgeIfMissing(parsed, fallbackCep)
        return {
          success: true,
          provider: 'BrasilAPI',
          data: enriched,
        }
      }
    } else if (res.status === 404) {
      return {
        success: false,
        provider: 'BrasilAPI',
        error: 'CNPJ não encontrado na base pública da Receita Federal.',
      }
    }
  } catch (errB: any) {
    console.warn('Fallback BrasilAPI direto falhou:', errB?.message || errB)
  }

  // 3. Provedor direto 2: Minha Receita (CORS habilitado)
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 6000)
    const res = await fetch(`https://minhareceita.org/${cleanCnpj}`, {
      signal: controller.signal,
    })
    clearTimeout(timer)

    if (res.ok) {
      const data = await res.json()
      if (data && (data.razao_social || data.nome_fantasia)) {
        const parsed: CnpjLookupResult = {
          razao_social: data.razao_social || '',
          nome_fantasia: data.nome_fantasia || '',
          logradouro: data.logradouro || '',
          numero: data.numero || '',
          complemento: data.complemento || '',
          bairro: data.bairro || '',
          municipio: data.municipio || '',
          uf: data.uf || '',
          cep: data.cep ? formatCEP(data.cep) : '',
          codigo_municipio_ibge: data.codigo_ibge_municipio
            ? String(data.codigo_ibge_municipio)
            : '',
          email: data.email || '',
          telefone: data.ddd_telefone_1 ? formatPhone(data.ddd_telefone_1) : '',
          contato_nome:
            data.qsa && data.qsa.length > 0 && data.qsa[0].nome_socio ? data.qsa[0].nome_socio : '',
          situacao_cadastral: data.descricao_situacao_cadastral || '',
        }
        const enriched = await enrichIbgeIfMissing(parsed, fallbackCep)
        return {
          success: true,
          provider: 'Minha Receita',
          data: enriched,
        }
      }
    } else if (res.status === 404) {
      return {
        success: false,
        provider: 'Minha Receita',
        error: 'CNPJ não encontrado na base de dados.',
      }
    }
  } catch (errM: any) {
    console.warn('Fallback Minha Receita direto falhou:', errM?.message || errM)
  }

  // 4. Provedor direto 3: CNPJ.ws Pública (CORS habilitado)
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 6000)
    const res = await fetch(`https://publica.cnpj.ws/cnpj/${cleanCnpj}`, {
      signal: controller.signal,
    })
    clearTimeout(timer)

    if (res.ok) {
      const data = await res.json()
      const est = data.estabelecimento || {}
      const parsed: CnpjLookupResult = {
        razao_social: data.razao_social || '',
        nome_fantasia: est.nome_fantasia || '',
        logradouro: (est.tipo_logradouro ? est.tipo_logradouro + ' ' : '') + (est.logradouro || ''),
        numero: est.numero || '',
        complemento: est.complemento || '',
        bairro: est.bairro || '',
        municipio: est.cidade?.nome || '',
        uf: est.estado?.sigla || '',
        cep: est.cep ? formatCEP(est.cep) : '',
        codigo_municipio_ibge: est.cidade?.ibge_id ? String(est.cidade.ibge_id) : '',
        email: est.email || '',
        telefone: est.telefone1 ? formatPhone((est.ddd1 || '') + est.telefone1) : '',
        contato_nome:
          data.socios && data.socios.length > 0 && data.socios[0].nome ? data.socios[0].nome : '',
        situacao_cadastral: est.situacao_cadastral || '',
        inscricao_estadual:
          est.inscricoes_estaduais && est.inscricoes_estaduais.length > 0
            ? est.inscricoes_estaduais[0].inscricao_estadual
            : '',
      }
      const enriched = await enrichIbgeIfMissing(parsed, fallbackCep)
      return {
        success: true,
        provider: 'CNPJ.ws',
        data: enriched,
      }
    }
  } catch (errC: any) {
    console.warn('Fallback CNPJ.ws direto falhou:', errC?.message || errC)
  }

  // 5. Provedor direto 4: ReceitaWS (tentativa com fallback)
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 6000)
    const res = await fetch(`https://receitaws.com.br/v1/cnpj/${cleanCnpj}`, {
      signal: controller.signal,
    })
    clearTimeout(timer)

    if (res.ok) {
      const data = await res.json()
      if (data.status === 'OK') {
        const parsed: CnpjLookupResult = {
          razao_social: data.nome || '',
          nome_fantasia: data.fantasia || '',
          logradouro: data.logradouro || '',
          numero: data.numero || '',
          complemento: data.complemento || '',
          bairro: data.bairro || '',
          municipio: data.municipio || '',
          uf: data.uf || '',
          cep: data.cep ? formatCEP(data.cep) : '',
          codigo_municipio_ibge: data.ibge ? String(data.ibge) : '',
          email: data.email || '',
          telefone: data.telefone ? formatPhone(data.telefone) : '',
          contato_nome: data.qsa && data.qsa.length > 0 && data.qsa[0].nome ? data.qsa[0].nome : '',
          situacao_cadastral: data.situacao || '',
        }
        const enriched = await enrichIbgeIfMissing(parsed, fallbackCep)
        return {
          success: true,
          provider: 'ReceitaWS',
          data: enriched,
        }
      }
    }
  } catch (errR: any) {
    console.warn('Fallback ReceitaWS direto falhou:', errR?.message || errR)
  }

  return {
    success: false,
    provider: 'Todos os provedores',
    error:
      'Não foi possível consultar os dados da Receita Federal no momento. Verifique se o CNPJ está correto ou preencha as informações manualmente.',
  }
}
