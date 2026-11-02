import { describe, it, expect } from 'vitest'
import {
  appendContractItemsWithoutDuplicates,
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
