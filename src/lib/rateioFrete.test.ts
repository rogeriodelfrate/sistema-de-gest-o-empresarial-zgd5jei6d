import { describe, it, expect } from 'vitest'
import {
  ratearFreteItensNfe,
  validarCoerenciaFreteNfe,
  round2,
  type ItemComValor,
} from './rateioFrete'

describe('Rateio canônico de frete da NF-e (NT 2013/005 / Rejeição 535)', () => {
  it('rateia proporcionalmente R$ 950,00 nos 12 itens da REC-020 e fecha exatamente R$ 950,00', () => {
    // 12 itens reais de materiais da fatura REC-020
    const itensRec020: ItemComValor[] = [
      { nome_item: 'Catraca Esquerdo', subtotal: 11617.65 },
      { nome_item: 'Catraca Meio', subtotal: 18117.65 },
      { nome_item: 'Catraca Direito', subtotal: 11617.65 },
      { nome_item: 'Bloqueio Acrílico 65cm', subtotal: 1955.88 },
      { nome_item: 'Bloqueio Acrílico 90cm', subtotal: 2117.64 },
      { nome_item: 'Facial 50.000', subtotal: 7470.6 },
      { nome_item: 'Switch 8P Fast', subtotal: 191.18 },
      { nome_item: 'Cabo Paralelo 2x150mm', subtotal: 636.0 },
      { nome_item: 'Filtro de linha 4 tomadas', subtotal: 108.24 },
      { nome_item: 'Fonte 12V x 5A', subtotal: 195.0 },
      { nome_item: 'Suporte de catraca', subtotal: 2171.44 },
      { nome_item: 'Cabo UTP Cat5 CMX', subtotal: 750.0 },
    ]

    const totalProdutos = itensRec020.reduce((acc, it) => acc + (it.subtotal || 0), 0)
    expect(round2(totalProdutos)).toBe(56948.93)

    const freteTotal = 950.0
    const itensRateados = ratearFreteItensNfe(freteTotal, itensRec020)

    expect(itensRateados).toHaveLength(12)

    // Todos os itens devem ter valor_frete >= 0
    itensRateados.forEach((it) => {
      expect(it.valor_frete).toBeGreaterThanOrEqual(0)
    })

    // Soma exata dos fretes dos 12 itens
    const somaFretes = round2(itensRateados.reduce((acc, it) => acc + (it.valor_frete || 0), 0))

    expect(somaFretes).toBe(950.0)

    // Guarda de coerência
    const coerencia = validarCoerenciaFreteNfe(freteTotal, itensRateados)
    expect(coerencia.valido).toBe(true)
    expect(coerencia.diferenca).toBe(0)
    expect(coerencia.somaItens).toBe(950.0)
    expect(coerencia.freteTotal).toBe(950.0)
    expect(coerencia.mensagem).toBeNull()
  })

  it('guarda de coerência rejeita quando a soma difere mais que R$ 0,01', () => {
    const itensIncoerentes: ItemComValor[] = [
      { subtotal: 100, valor_frete: 10.0 },
      { subtotal: 100, valor_frete: 10.0 },
    ]
    // frete total da nota é 50, mas a soma dos itens é 20
    const coerencia = validarCoerenciaFreteNfe(50.0, itensIncoerentes)
    expect(coerencia.valido).toBe(false)
    expect(coerencia.diferenca).toBe(30.0)
    expect(coerencia.mensagem).toContain('Rejeição 535 SEFAZ')
  })

  it('tolerância de até R$ 0,01 é aceita pela SEFAZ', () => {
    const itensCom1CentavoDiff: ItemComValor[] = [{ subtotal: 100, valor_frete: 49.99 }]
    const coerencia = validarCoerenciaFreteNfe(50.0, itensCom1CentavoDiff)
    expect(coerencia.valido).toBe(true)
    expect(coerencia.diferenca).toBe(0.01)
  })

  it('frete zerado não altera itens e é válido', () => {
    const itens: ItemComValor[] = [{ subtotal: 100 }, { subtotal: 200 }]
    const rateados = ratearFreteItensNfe(0, itens)
    expect(rateados[0].valor_frete).toBe(0)
    expect(rateados[1].valor_frete).toBe(0)
    const coerencia = validarCoerenciaFreteNfe(0, rateados)
    expect(coerencia.valido).toBe(true)
  })
})
