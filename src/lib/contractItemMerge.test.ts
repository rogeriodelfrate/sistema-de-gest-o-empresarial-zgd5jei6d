import { describe, it, expect } from 'vitest'
import {
  appendContractItemsWithoutDuplicates,
  dedupeLocacaoItemsForDisplay,
  getContractItemDeduplicationKey,
} from './contractItemMerge'
import { ContractItemComposition } from '@/types/erp'

describe('contractItemMerge', () => {
  it('deduplica itens de serviço idênticos somando quantidade', () => {
    const current: ContractItemComposition[] = [
      {
        id: '1',
        tipo_item: 'servico',
        nome: 'Monitoramento 24h',
        quantidade: 1,
        preco: 500,
        subtotal: 500,
        lc116: '14.01',
        codigo_municipal: '07498',
      },
    ]

    const incoming: ContractItemComposition[] = [
      {
        id: '2',
        tipo_item: 'servico',
        nome: 'Monitoramento 24h',
        quantidade: 2,
        preco: 500,
        subtotal: 1000,
        lc116: '14.01',
        codigo_municipal: '07498',
      },
    ]

    const res = appendContractItemsWithoutDuplicates(current, incoming)
    expect(res.mergedItems).toHaveLength(1)
    expect(res.mergedItems[0].quantidade).toBe(3)
    expect(res.mergedItems[0].subtotal).toBe(1500)
    expect(res.updatedCount).toBe(1)
    expect(res.addedCount).toBe(0)
  })

  it('mantém e define flags cobrar_mensalmente e informativo em novos itens', () => {
    const current: ContractItemComposition[] = []
    const incoming: ContractItemComposition[] = [
      {
        id: '1',
        tipo_item: 'produto',
        nome: 'DVR 16 Canais',
        quantidade: 1,
        preco: 800,
        subtotal: 800,
        cobrar_mensalmente: false,
        informativo: true,
      },
    ]

    const res = appendContractItemsWithoutDuplicates(current, incoming)
    expect(res.mergedItems).toHaveLength(1)
    expect(res.mergedItems[0].cobrar_mensalmente).toBe(false)
    expect(res.mergedItems[0].informativo).toBe(true)
  })

  it('adiciona novo item quando descrição ou códigos fiscais forem diferentes', () => {
    const current: ContractItemComposition[] = [
      {
        id: '1',
        tipo_item: 'servico',
        nome: 'Monitoramento 24h',
        quantidade: 1,
        preco: 500,
        subtotal: 500,
        lc116: '14.01',
        codigo_municipal: '07498',
      },
    ]

    const incoming: ContractItemComposition[] = [
      {
        id: '2',
        tipo_item: 'produto',
        nome: 'Câmera IP Bullet',
        quantidade: 4,
        preco: 250,
        subtotal: 1000,
        ncm: '85258019',
        cfop: '5.102',
      },
    ]

    const res = appendContractItemsWithoutDuplicates(current, incoming)
    expect(res.mergedItems).toHaveLength(2)
    expect(res.addedCount).toBe(1)
    expect(res.updatedCount).toBe(0)
  })

  it('deduplica itens de locação duplicados em memória somando qtd/valores (exibição)', () => {
    const duplicados: ContractItemComposition[] = [
      {
        id: 'a',
        tipo_item: 'produto',
        nome: 'Motor WEG 5CV',
        quantidade: 1,
        preco: 300,
        subtotal: 300,
        modalidade_item: 'Locacao',
        valor_mensal_locacao: 300,
      },
      {
        id: 'b',
        tipo_item: 'produto',
        nome: 'Motor WEG 5CV',
        quantidade: 1,
        preco: 300,
        subtotal: 300,
        modalidade_item: 'Locacao',
        valor_mensal_locacao: 300,
      },
      {
        id: 'c',
        tipo_item: 'servico',
        nome: 'Manutenção preventiva',
        quantidade: 1,
        preco: 500,
        subtotal: 500,
        lc116: '14.01',
        codigo_municipal: '07498',
      },
    ]

    const res = dedupeLocacaoItemsForDisplay(duplicados)
    expect(res).toHaveLength(2)
    const motor = res.find((i) => i.nome === 'Motor WEG 5CV')
    expect(motor).toBeDefined()
    expect(motor!.quantidade).toBe(2)
    expect(motor!.valor_mensal_locacao).toBe(600)
    expect(motor!.subtotal).toBe(600)
    // Item de não-locação intocado
    const manut = res.find((i) => i.nome === 'Manutenção preventiva')
    expect(manut!.quantidade).toBe(1)
    expect(manut!.subtotal).toBe(500)
    // Banco não é tocado: registros originais permanecem com 2 linhas
    expect(duplicados).toHaveLength(3)
  })

  it('não altera os itens originais caso a lista de importação seja vazia', () => {
    const current: ContractItemComposition[] = [
      {
        id: '1',
        tipo_item: 'servico',
        nome: 'Manutenção Preventiva',
        quantidade: 1,
        preco: 350,
        subtotal: 350,
      },
    ]
    const res = appendContractItemsWithoutDuplicates(current, [])
    expect(res.mergedItems).toHaveLength(1)
    expect(res.addedCount).toBe(0)
    expect(res.updatedCount).toBe(0)
  })
})
