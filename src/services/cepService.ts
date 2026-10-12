/**
 * Serviço de busca inteligente de CEP com geocodificação automática de coordenadas.
 *
 * Fluxo assistivo e não-bloqueante:
 * 1. Ao receber um CEP (8 dígitos): consulta BrasilAPI v2 (com código IBGE) e fallback ViaCEP.
 * 2. Em seguida, dispara automaticamente a geocodificação via OpenStreetMap / Nominatim
 *    para obter latitude e longitude precisas.
 * 3. Permite preenchimento manual a qualquer momento sem sobrescrever campos já editados
 *    quando a API retornar vazio.
 */

import { geocodeAddress, GeocodeCoordinatesResult } from './geolocationService'

export interface CepAddressResult {
  cep: string
  cleanCep: string
  logradouro: string
  bairro: string
  cidade: string
  uf: string
  codigo_municipio_ibge?: string
  complemento?: string
  latitude?: number
  longitude?: number
  displayName?: string
  origemProvedor: 'BrasilAPI' | 'ViaCEP' | 'Manual'
  sucessoEndereco: boolean
  sucessoCoordenadas: boolean
  mensagem?: string
}

export interface LookupCepOptions {
  logradouroAtual?: string
  numeroAtual?: string
  bairroAtual?: string
  cidadeAtual?: string
  ufAtual?: string
  skipGeocoding?: boolean
}

/**
 * Consulta CEP em cascata (BrasilAPI -> ViaCEP) e em seguida geocodifica as coordenadas.
 */
export async function lookupCepAndCoordinates(
  rawCep: string,
  options?: LookupCepOptions,
): Promise<CepAddressResult> {
  const cleanCep = (rawCep || '').replace(/\D/g, '')

  if (cleanCep.length !== 8) {
    return {
      cep: rawCep,
      cleanCep,
      logradouro: options?.logradouroAtual || '',
      bairro: options?.bairroAtual || '',
      cidade: options?.cidadeAtual || '',
      uf: options?.ufAtual || '',
      origemProvedor: 'Manual',
      sucessoEndereco: false,
      sucessoCoordenadas: false,
      mensagem: 'CEP incompleto (deve conter 8 dígitos).',
    }
  }

  let resolvedLogradouro = options?.logradouroAtual || ''
  let resolvedBairro = options?.bairroAtual || ''
  let resolvedCidade = options?.cidadeAtual || ''
  let resolvedUf = options?.ufAtual || ''
  let resolvedIbge = ''
  let provedor: 'BrasilAPI' | 'ViaCEP' | 'Manual' = 'Manual'
  let sucessoEndereco = false

  // 1. Tentar BrasilAPI v2 (retorna ibge e coordenadas aproximadas em alguns casos)
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 5000)

    const resB = await fetch(`https://brasilapi.com.br/api/cep/v2/${cleanCep}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
    clearTimeout(timeoutId)

    if (resB.ok) {
      const dataB = await resB.json()
      if (dataB && !dataB.errors && (dataB.street || dataB.city)) {
        resolvedLogradouro = dataB.street || resolvedLogradouro
        resolvedBairro = dataB.neighborhood || resolvedBairro
        resolvedCidade = dataB.city || resolvedCidade
        resolvedUf = (dataB.state || resolvedUf).toUpperCase()

        const ibge =
          dataB.ibge?.city ||
          dataB.city_ibge_code ||
          (typeof dataB.ibge === 'string' ? dataB.ibge : '') ||
          ''
        if (ibge) resolvedIbge = String(ibge)

        provedor = 'BrasilAPI'
        sucessoEndereco = true
      }
    }
  } catch (err) {
    // Silencioso para fallback
  }

  // 2. Fallback ViaCEP
  if (!sucessoEndereco) {
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 5000)

      const resV = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      })
      clearTimeout(timeoutId)

      if (resV.ok) {
        const dataV = await resV.json()
        if (dataV && !dataV.erro) {
          resolvedLogradouro = dataV.logradouro || resolvedLogradouro
          resolvedBairro = dataV.bairro || resolvedBairro
          resolvedCidade = dataV.localidade || resolvedCidade
          resolvedUf = (dataV.uf || resolvedUf).toUpperCase()
          if (dataV.ibge) resolvedIbge = String(dataV.ibge)

          provedor = 'ViaCEP'
          sucessoEndereco = true
        }
      }
    } catch (err) {
      // Silencioso
    }
  }

  // 3. Geocodificação automática de coordenadas (OpenStreetMap / Nominatim)
  let geoResult: GeocodeCoordinatesResult | null = null
  let sucessoCoordenadas = false

  if (!options?.skipGeocoding) {
    try {
      geoResult = await geocodeAddress({
        logradouro: resolvedLogradouro,
        numero: options?.numeroAtual,
        bairro: resolvedBairro,
        cidade: resolvedCidade,
        uf: resolvedUf,
        cep: cleanCep,
      })

      if (
        geoResult &&
        typeof geoResult.latitude === 'number' &&
        typeof geoResult.longitude === 'number'
      ) {
        sucessoCoordenadas = true
      }
    } catch (err) {
      console.warn('Geocodificação por CEP falhou ou expirou:', err)
    }
  }

  const formattedCep = cleanCep.replace(/^(\d{5})(\d{3})$/, '$1-$2')

  return {
    cep: formattedCep,
    cleanCep,
    logradouro: resolvedLogradouro,
    bairro: resolvedBairro,
    cidade: resolvedCidade,
    uf: resolvedUf,
    codigo_municipio_ibge: resolvedIbge || undefined,
    latitude: geoResult?.latitude,
    longitude: geoResult?.longitude,
    displayName: geoResult?.displayName,
    origemProvedor: provedor,
    sucessoEndereco,
    sucessoCoordenadas,
    mensagem: sucessoEndereco
      ? `Endereço localizado via ${provedor}${sucessoCoordenadas ? ' com coordenadas de GPS' : ''}.`
      : 'CEP não encontrado nas bases oficiais. O preenchimento manual está disponível.',
  }
}
