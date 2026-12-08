import { describe, expect, it } from 'vitest'
import { chaveNumericaNota, ordenarNotasPorNumeroCrescente } from './accountingService'
import type { ProcessedInvoiceItem } from './accountingService'

function item(partial: Partial<ProcessedInvoiceItem>): ProcessedInvoiceItem {
  return {
    id: 'x',
    invoice_id: '',
    numero: '',
    tipo: 'servico',
    clienteNome: 'Cliente',
    valor: 100,
    dataEmissao: '2026-11-05',
    status: 'Emitida',
    origem: 'sistema',
    ...partial,
  } as ProcessedInvoiceItem
}

describe('chaveNumericaNota', () => {
  it('extrai o número final como inteiro (001→1, 010→10, 33→33)', () => {
    expect(chaveNumericaNota('001')).toBe(1)
    expect(chaveNumericaNota('010')).toBe(10)
    expect(chaveNumericaNota('33')).toBe(33)
    expect(chaveNumericaNota('REC-008')).toBe(8)
  })

  it('coloca números ausentes/não numéricos por último', () => {
    expect(chaveNumericaNota('')).toBe(Number.MAX_SAFE_INTEGER)
    expect(chaveNumericaNota('S/N')).toBe(Number.MAX_SAFE_INTEGER)
  })
})

describe('ordenarNotasPorNumeroCrescente — pasta mensal de Contabilidade', () => {
  it('ordena numericamente do menor para o maior (001, 002, 010, 033...)', () => {
    const lista = [
      item({ numero: '033' }),
      item({ numero: '001' }),
      item({ numero: '10' }),
      item({ numero: '002' }),
      item({ numero: '9' }),
    ]
    const ordem = ordenarNotasPorNumeroCrescente(lista).map((i) => chaveNumericaNota(i.numero))
    expect(ordem).toEqual([1, 2, 9, 10, 33])
  })

  it('não ordena alfabeticamente (10 vem depois de 9; 33 depois de 010)', () => {
    const lista = [item({ numero: '10' }), item({ numero: '9' }), item({ numero: '010' })]
    const resultado = ordenarNotasPorNumeroCrescente(lista)
    expect(resultado[0].numero).toBe('9')
    expect(resultado[1].numero).toBe('010')
    expect(resultado[2].numero).toBe('10')
  })

  it('usa o mesmo critério numérico para NF-e de produto (inclui prefixo/sufixo)', () => {
    const lista = [
      item({ numero: 'REC-120', tipo: 'produto' }),
      item({ numero: '000032', tipo: 'produto' }),
      item({ numero: '7', tipo: 'produto' }),
    ]
    const resultado = ordenarNotasPorNumeroCrescente(lista)
    expect(resultado.map((i) => i.numero)).toEqual(['7', '000032', 'REC-120'])
  })

  it('mantém serviço e produto na MESMA sequência numérica', () => {
    const lista = [
      item({ numero: '033', tipo: 'servico' }),
      item({ numero: '5', tipo: 'produto' }),
      item({ numero: '002', tipo: 'servico' }),
      item({ numero: '34', tipo: 'produto' }),
    ]
    const resultado = ordenarNotasPorNumeroCrescente(lista)
    expect(resultado.map((i) => i.numero)).toEqual(['002', '5', '033', '34'])
  })

  it('não muda a ordem de uma lista já ordenada (estável em empates)', () => {
    const lista = [
      item({ numero: '002', dataEmissao: '2026-11-20', origem: 'manual' }),
      item({ numero: '002', dataEmissao: '2026-11-20', origem: 'sistema' }),
      item({ numero: '033', dataEmissao: '2026-11-03', origem: 'sistema' }),
    ]
    const resultado = ordenarNotasPorNumeroCrescente(lista)
    expect(resultado[0].origem).toBe('sistema')
    expect(resultado[1].origem).toBe('manual')
    expect(resultado[2].numero).toBe('033')
  })

  it('não muta o array original', () => {
    const lista = [item({ numero: '10' }), item({ numero: '9' })]
    ordenarNotasPorNumeroCrescente(lista)
    expect(lista.map((i) => i.numero)).toEqual(['10', '9'])
  })

  it('ordena com a forma real da pasta de novembro (006, 010, 33, 34, 35...)', () => {
    const lista = [
      item({ numero: '35', tipo: 'produto' }),
      item({ numero: '010', tipo: 'servico' }),
      item({ numero: '006', tipo: 'servico' }),
      item({ numero: '33', tipo: 'servico' }),
      item({ numero: '34', tipo: 'produto' }),
    ]
    const resultado = ordenarNotasPorNumeroCrescente(lista)
    expect(resultado.map((i) => i.numero)).toEqual(['006', '010', '33', '34', '35'])
  })
})
