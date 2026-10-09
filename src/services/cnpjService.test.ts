import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { lookupCnpj, lookupIbgeByCep } from './cnpjService'
import pb from '@/lib/pocketbase/client'

describe('lookupCnpj validation and IBGE resolution', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('rejects empty or too short CNPJ numbers without making external calls', async () => {
    const res1 = await lookupCnpj('')
    expect(res1.success).toBe(false)
    expect(res1.error).toContain('14 dígitos')

    const res2 = await lookupCnpj('12345')
    expect(res2.success).toBe(false)
    expect(res2.error).toContain('14 dígitos')
  })

  it('cleans formatting punctuation and validates properly', async () => {
    const res = await lookupCnpj('00.000.000/0000-00-extra')
    expect(res.success).toBe(false)
    expect(res.error).toContain('14 dígitos')
  })

  it('resolves IBGE code from lookupIbgeByCep when BrasilAPI returns ibge object', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async (url: any) => {
      if (String(url).includes('brasilapi.com.br/api/cep/v2/01311902')) {
        return {
          ok: true,
          json: async () => ({
            cep: '01311902',
            state: 'SP',
            city: 'São Paulo',
            ibge: { city: '3550308', state: '35' },
          }),
        } as any
      }
      return { ok: false } as any
    })

    const ibge = await lookupIbgeByCep('01311-902')
    expect(ibge).toBe('3550308')
  })

  it('fills empty IBGE code using fallback CEP when backend returns missing IBGE', async () => {
    vi.spyOn(pb, 'send').mockResolvedValueOnce({
      ok: true,
      provedor: 'MinhaReceita',
      dados: {
        razao_social: 'EMPRESA TESTE LTDA',
        nome_fantasia: 'TESTE',
        logradouro: 'RUA TESTE',
        numero: '100',
        complemento: '',
        bairro: 'CENTRO',
        municipio: 'SAO PAULO',
        uf: 'SP',
        cep: '',
        codigo_municipio_ibge: '',
        email: 'teste@empresa.com.br',
        telefone: '11999999999',
        contato_nome: '',
      },
    })

    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async (url: any) => {
      if (String(url).includes('brasilapi.com.br/api/cep/v2/01311902')) {
        return {
          ok: true,
          json: async () => ({
            cep: '01311902',
            state: 'SP',
            city: 'São Paulo',
            ibge: { city: '3550308', state: '35' },
          }),
        } as any
      }
      return { ok: false } as any
    })

    const result = await lookupCnpj('12.345.678/0001-95', '01311-902')
    expect(result.success).toBe(true)
    expect(result.data?.codigo_municipio_ibge).toBe('3550308')
  })

  it('keeps existing IBGE code if returned by backend', async () => {
    vi.spyOn(pb, 'send').mockResolvedValueOnce({
      ok: true,
      provedor: 'BrasilAPI',
      dados: {
        razao_social: 'EMPRESA TESTE LTDA',
        nome_fantasia: 'TESTE',
        logradouro: 'RUA TESTE',
        numero: '100',
        complemento: '',
        bairro: 'CENTRO',
        municipio: 'SAO PAULO',
        uf: 'SP',
        cep: '01311-902',
        codigo_municipio_ibge: '3550308',
        email: 'teste@empresa.com.br',
        telefone: '11999999999',
        contato_nome: '',
      },
    })

    const result = await lookupCnpj('12.345.678/0001-95')
    expect(result.success).toBe(true)
    expect(result.data?.codigo_municipio_ibge).toBe('3550308')
  })
})
