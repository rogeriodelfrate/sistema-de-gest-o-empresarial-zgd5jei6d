/**
 * Construção de deep links de navegação (Waze / Google Maps) para endereços
 * de execução de Ordens de Serviço. Usado apenas na aba de OS da listagem.
 */
import { ClientAddressModel, CustomerModel } from '@/types/erp'

export type MapsProvider = 'waze' | 'google'

/**
 * Monta o endereço em uma única linha a partir de um endereço de unidade
 * (client_addresses) ou dos campos de endereço do próprio cliente.
 */
export function buildOsAddressLine(
  endereco: ClientAddressModel | null | undefined,
  cliente: CustomerModel | null | undefined,
): string {
  if (endereco) {
    const parts = [
      [endereco.logradouro, endereco.numero].filter(Boolean).join(', '),
      endereco.complemento,
      endereco.bairro,
      endereco.cidade
        ? endereco.uf
          ? `${endereco.cidade} - ${endereco.uf}`
          : endereco.cidade
        : '',
      endereco.cep ? `CEP ${endereco.cep}` : '',
    ].filter(Boolean)
    if (parts.length > 0) return parts.join(', ')
  }
  if (cliente) {
    const parts = [
      [cliente.logradouro, cliente.numero].filter(Boolean).join(', '),
      cliente.complemento,
      cliente.bairro,
      cliente.cidade ? (cliente.uf ? `${cliente.cidade} - ${cliente.uf}` : cliente.cidade) : '',
    ].filter(Boolean)
    if (parts.length > 0) return parts.join(', ')
  }
  return ''
}

function encodeQuery(texto: string): string {
  return encodeURIComponent(texto).replace(/%20/g, '+')
}

/**
 * Deep link universal: em celular com o app instalado o sistema oferece/abre
 * o aplicativo nativo; sem o app, cai no site (navegador).
 */
export function buildNavigationUrl(provider: MapsProvider, texto: string): string {
  const q = encodeQuery(texto)
  if (provider === 'waze') {
    return `https://waze.com/ul?q=${q}&navigate=yes`
  }
  return `https://www.google.com/maps/search/?api=1&query=${q}`
}
