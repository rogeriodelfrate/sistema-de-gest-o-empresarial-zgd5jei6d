// Testes do parser do QR de NFC-e ( Rodada 1 de 3 )
import { describe, it, expect } from 'vitest'
import { parseQrNfce, extrairChave44 } from './qrcode'

const CHAVE_NFCE = '65261200000000000000000000000000000000001234'
const CHAVE_NFE = '55261200000000000000000000000000000000001234'

describe('extrairChave44', () => {
  it('aceita chave de NFC-e (modelo 65) com 44 dígitos', () => {
    expect(extrairChave44(`https://x/NFCe/Consulta?p=${CHAVE_NFCE}`)).toBe(CHAVE_NFCE)
  })
  it('rejeita chave de NF-e (modelo 55) — fora do escopo', () => {
    expect(extrairChave44(CHAVE_NFE)).toBeNull()
  })
  it('rejeita texto sem 44 dígitos', () => {
    expect(extrairChave44('https://exemplo.com')).toBeNull()
  })
})

describe('parseQrNfce', () => {
  it('extrai chave, CNPJ, data e valor do QR completo', () => {
    const payload = `https://dfe-portal.svrs.rs.gov.br/NFCe/Consulta?p=${CHAVE_NFCE}|2|1|12.50|cnpj=12345678000199|dEmi=2026-12-04`
    const res = parseQrNfce(payload)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') {
      expect(res.dados.chave).toBe(CHAVE_NFCE)
      expect(res.dados.cnpj).toBe('12345678000199')
      expect(res.dados.dataEmissao).toBe('2026-12-04')
      expect(res.dados.valorTotal).toBe(12.5)
    }
  })

  it('usa vTPag quando presente; vNF como alternativa', () => {
    const res = parseQrNfce(`?p=${CHAVE_NFCE}&vTPag=100.00&vNF=99.90`)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') expect(res.dados.valorTotal).toBe(100)
  })

  it('CNPJ ausente no QR vem das posições 2..15 da chave', () => {
    const res = parseQrNfce(`?p=${CHAVE_NFCE}`)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') expect(res.dados.cnpj).toBe(CHAVE_NFCE.slice(2, 16))
  })

  it('campos ausentes ficam vazios/null — nunca inventa valor', () => {
    const res = parseQrNfce(`?p=${CHAVE_NFCE}`)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') {
      expect(res.dados.dataEmissao).toBe('')
      expect(res.dados.valorTotal).toBeNull()
      expect(res.dados.cnpj).toBe(CHAVE_NFCE.slice(2, 16))
    }
  })

  it('QR sem chave NFC-e vira tipo outro (não NFC-e)', () => {
    const res = parseQrNfce('https://qualquer-link.com')
    expect(res.tipo).toBe('outro')
  })

  it('texto vazio vira tipo nenhum', () => {
    expect(parseQrNfce('').tipo).toBe('nenhum')
    expect(parseQrNfce('   ').tipo).toBe('nenhum')
  })
})
