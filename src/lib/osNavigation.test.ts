import { describe, it, expect } from 'vitest'
import { buildOsAddressLine, buildNavigationUrl } from '@/lib/osNavigation'

const unidade = {
  logradouro: 'Av. Oceânica',
  numero: '1200',
  complemento: 'Bloco B',
  bairro: 'Barra',
  cidade: 'Salvador',
  uf: 'BA',
  cep: '41940-330',
} as any

const cliente = {
  logradouro: 'Rua das Flores',
  numero: '45',
  bairro: 'Centro',
  cidade: 'Feira de Santana',
  uf: 'BA',
} as any

describe('buildOsAddressLine', () => {
  it('usa o endereço da unidade quando presente', () => {
    const linha = buildOsAddressLine(unidade, cliente)
    expect(linha).toContain('Av. Oceânica, 1200')
    expect(linha).toContain('Salvador - BA')
  })

  it('cai no endereço do cliente quando a unidade não tem dados', () => {
    const linha = buildOsAddressLine({ nome_unidade: 'Unidade sem dados' } as any, cliente)
    expect(linha).toContain('Rua das Flores, 45')
    expect(linha).not.toContain('Av. Oceânica')
  })

  it('retorna vazio sem endereço utilizável', () => {
    expect(buildOsAddressLine(null, null)).toBe('')
    expect(buildOsAddressLine(undefined, {} as any)).toBe('')
  })

  it('retorna vazio quando unidade e cliente existem mas não têm campos de endereço', () => {
    // Caso do card: buildOsAddressLine vazio ⇒ o card exibe o aviso
    // "Endereço não informado" no lugar do bloco de endereço.
    const unidadeSemEndereco = { nome_unidade: 'Matriz' } as any
    const clienteSemEndereco = { nome_razao: 'Cliente X' } as any
    expect(buildOsAddressLine(unidadeSemEndereco, clienteSemEndereco)).toBe('')
    expect(buildOsAddressLine({} as any, clienteSemEndereco)).toBe('')
  })

  it('cliente só com campos vazios não gera linha de endereço', () => {
    const clienteVazio = {
      logradouro: '',
      numero: '',
      complemento: '',
      bairro: '',
      cidade: '',
      uf: '',
    } as any
    expect(buildOsAddressLine(null, clienteVazio)).toBe('')
  })

  it('não deixa partes vazias virarem vírgulas soltas', () => {
    const linha = buildOsAddressLine({ logradouro: 'Rua X' } as any, null)
    expect(linha).toBe('Rua X')
    expect(linha).not.toContain(', ,')
  })
})

describe('buildNavigationUrl', () => {
  it('Waze usa o deep link universal ul com navigate=yes', () => {
    const url = buildNavigationUrl('waze', 'Av. Paulista, 1000')
    expect(url).toMatch(/^https:\/\/waze\.com\/ul\?q=/)
    expect(url).toContain('navigate=yes')
    expect(url).not.toContain('%20')
  })

  it('Google Maps usa o endpoint universal de busca', () => {
    const url = buildNavigationUrl('google', 'Av. Paulista, 1000')
    expect(url).toBe(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Av. Paulista, 1000').replace(/%20/g, '+')}`,
    )
  })
})
