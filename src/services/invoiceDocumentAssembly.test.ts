import { describe, it, expect } from 'vitest'
import {
  calcDescBlocoProposta,
  calcDescontoCabecalho,
  calcularBlocosProposta,
  buildFilhaServicoNfse,
} from './invoiceDocumentAssembly'

describe('calcDescBlocoProposta', () => {
  it('percentual incide sobre o cheio do bloco', () => {
    expect(calcDescBlocoProposta(1000, 10, 'percentual')).toBe(100)
  })
  it('valor absoluto', () => {
    expect(calcDescBlocoProposta(1000, 250, 'valor')).toBe(250)
  })
  it('nunca negativo nem maior que o cheio', () => {
    expect(calcDescBlocoProposta(100, 5000, 'valor')).toBe(100)
    expect(calcDescBlocoProposta(100, -20, 'valor')).toBe(0)
    expect(calcDescBlocoProposta(0, 50, 'percentual')).toBe(0)
  })
})

describe('calcDescontoCabecalho', () => {
  it('desconto total = cheio − final', () => {
    expect(calcDescontoCabecalho(1000, 900)).toBe(100)
  })
  it('nunca negativo nem maior que o cheio', () => {
    expect(calcDescontoCabecalho(100, 150)).toBe(0)
    expect(calcDescontoCabecalho(100, -50)).toBe(100)
  })
  it('final = cheio − desconto (modelo do cabeçalho)', () => {
    const cheio = 11196.69
    const desc = calcDescontoCabecalho(cheio, 10000)
    expect(cheio - desc).toBeCloseTo(10000, 2)
  })
})

describe('calcularBlocosProposta', () => {
  const input = {
    isOrigemProposta: true,
    cheioProdutos: 500,
    cheioServicos: 400,
    valorFrete: 100,
    descPropostaTotal: 40,
    descPropostaServicos: 40,
    totalItens: 1000,
    custoTotal: 300,
  }
  it('mistos: cheio prod inclui frete, desconto por bloco, líquidos coerentes', () => {
    const b = calcularBlocosProposta(input)
    expect(b.cheioProdProposta).toBe(600)
    expect(b.descServAplic).toBe(40)
    expect(b.descProdAplic).toBe(0)
    expect(b.liqServ).toBe(360)
    expect(b.liqProd).toBe(600)
    expect(b.isMistaProp).toBe(true)
    expect(b.temDescontoProposta).toBe(true)
    expect(b.valorLiquidoProposta).toBe(600)
  })
  it('só serviço: valor líquido é o do bloco serviço', () => {
    const b = calcularBlocosProposta({ ...input, cheioProdutos: 0, valorFrete: 0 })
    expect(b.liqServ).toBe(360)
    expect(b.isMistaProp).toBe(false)
    expect(b.valorLiquidoProposta).toBe(360)
  })
  it('desconto da proposta limitado ao cheio do bloco', () => {
    const b = calcularBlocosProposta({
      ...input,
      descPropostaServicos: 900,
      descPropostaTotal: 900,
    })
    expect(b.descServAplic).toBe(400)
    expect(b.liqServ).toBe(0)
  })
  it('fora de origem proposta: sem desconto aplicado', () => {
    const b = calcularBlocosProposta({ ...input, isOrigemProposta: false })
    expect(b.descServAplic).toBe(0)
    expect(b.liqServ).toBe(400)
    expect(b.liqProd).toBe(600)
  })
})

describe('buildFilhaServicoNfse (modelo de cabeçalho)', () => {
  const ctx = {
    numeroMae: 'REC-161',
    cliente: 'cl1',
    enderecoExecucao: 'e1',
    dataEmissao: '2026-01-01',
    liqServ: 360,
    descServAplic: 40,
    linkProposta: 'p1',
    linkOrcamento: 'q1',
    faturaPai: 'mae1',
    propostaNumero: '436/26',
  }
  it('filha: valor CHEIO no cabeçalho, desconto TOTAL em valor_desconto, Pendente', () => {
    const f = buildFilhaServicoNfse(ctx)
    expect(f.nota_divisao).toBe('desdobrada_servico')
    // cheio = liqServ + descServAplic → 400; desconto total em campo próprio
    expect(f.valor).toBe(400)
    expect(f.valor_servicos).toBe(400)
    expect(f.valor_produtos).toBe(0)
    expect(f.valor_desconto).toBe(40)
    expect((f as Record<string, unknown>).desconto_itens).toBeUndefined()
    expect(f.status_servico).toBe('Pendente')
    expect(f.status).toBe('Rascunho')
    expect(f.fatura_pai).toBe('mae1')
    expect(f.link_proposta).toBe('p1')
    expect(f.link_orcamento).toBe('q1')
    expect(f.provedor).toBe('manual')
    expect(String(f.observacoes)).toContain('436/26')
    expect(String(f.observacoes)).not.toContain('undefined')
    // valor final = cheio − desconto
    expect(Number(f.valor) - Number(f.valor_desconto)).toBe(360)
  })
  it('sem desconto: valor_desconto 0 e valor cheio intacto', () => {
    const f = buildFilhaServicoNfse({ ...ctx, liqServ: 400, descServAplic: 0 })
    expect(f.valor).toBe(400)
    expect(f.valor_desconto).toBe(0)
  })
})
