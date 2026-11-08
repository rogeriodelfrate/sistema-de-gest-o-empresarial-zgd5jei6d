import { describe, it, expect } from 'vitest'
import { isItemFrete } from './classifyFiscal'

describe('isItemFrete - Detecção e Expurgamento Estrutural de Frete', () => {
  it('detecta frete com o nome real da proposta 264/26', () => {
    const nomeProposta264 = 'Frete e Despacho de Materiais — Proposta 264/26'
    expect(isItemFrete(nomeProposta264)).toBe(true)
    expect(isItemFrete({ nome: nomeProposta264, cfop: '5.353' })).toBe(true)
  })

  it('detecta itens com CFOP 5.353 ou 6.353 como frete', () => {
    expect(isItemFrete({ nome: 'Transporte de Carga', cfop: '5.353' })).toBe(true)
    expect(isItemFrete({ nome: 'Despacho Rápido', cfop: '6.353' })).toBe(true)
  })

  it('não confunde materiais ou serviços normais com frete', () => {
    expect(isItemFrete('Câmera IP Dome 4MP')).toBe(false)
    expect(isItemFrete('Instalação e Configuração de Câmeras')).toBe(false)
    expect(isItemFrete({ nome: 'Fechadura Eletroímã', cfop: '5.102' })).toBe(false)
  })

  it('simula proposta 264/26: isolamento de frete R$ 950 para valor_frete', () => {
    // Itens reais simulando a proposta 264/26
    const itensProposta = [
      {
        produtoId: 'prod_1',
        nome: 'Fechadura Solenoide Fail-Safe',
        quantidade: 2,
        preco: 450,
        subtotal: 900,
        ncm: '8301.40.00',
        cfop: '5.102',
      },
      {
        produtoId: 'prod_2',
        nome: 'Serviço de Instalação e Comissionamento',
        quantidade: 1,
        preco: 1200,
        subtotal: 1200,
        ncm: '',
        cfop: '',
      },
      {
        produtoId: '',
        nome: 'Frete e Despacho de Materiais — Proposta 264/26',
        quantidade: 1,
        preco: 950,
        subtotal: 950,
        ncm: '8301.40.00',
        cfop: '5.353',
      },
    ]

    let valorFrete = 0
    const itensFiltrados: typeof itensProposta = []

    for (const item of itensProposta) {
      if (isItemFrete(item)) {
        valorFrete += item.subtotal
      } else {
        itensFiltrados.push(item)
      }
    }

    // Validações da regra permanente
    expect(valorFrete).toBe(950)
    expect(itensFiltrados.length).toBe(2)
    expect(itensFiltrados.some((it) => isItemFrete(it))).toBe(false)
    expect(itensFiltrados.some((it) => it.nome.toLowerCase().includes('frete'))).toBe(false)
    expect(itensFiltrados.reduce((acc, it) => acc + it.subtotal, 0)).toBe(2100)
    expect(itensFiltrados.reduce((acc, it) => acc + it.subtotal, 0) + valorFrete).toBe(3050)
  })
})
