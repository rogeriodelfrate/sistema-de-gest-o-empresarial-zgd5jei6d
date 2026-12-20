import { describe, it, expect } from 'vitest'
import {
  calcDescBlocoProposta,
  distribuirDescontoPorBloco,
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

describe('distribuirDescontoPorBloco', () => {
  const mk = (
    nome: string,
    subtotal: number,
  ): { nome: string; subtotal: number; valor_desconto: number } => ({
    nome,
    subtotal,
    valor_desconto: 0,
  })
  const classificar = (it: { nome: string; subtotal: number; valor_desconto?: number }) => ({
    lado: (it.nome.startsWith('S') ? 'servico' : 'produto') as 'servico' | 'produto',
    subtotal: it.subtotal,
  })

  it('rateio proporcional com resíduo no último item do bloco', () => {
    const itens = [mk('Produto A', 600), mk('Serv A', 400), mk('Produto B', 400)]
    const r = distribuirDescontoPorBloco(itens, classificar, 40, 400, 60, 1000)
    expect(r[0].valor_desconto).toBe(36) // 60 * 600/1000
    expect(r[2].valor_desconto).toBe(24) // último do bloco: resíduo
    expect(r[1].valor_desconto).toBe(40) // bloco serviço: item único
  })
  it('resíduo de arredondamento absorvido no último do bloco', () => {
    const itens = [mk('Serv A', 333.33), mk('Serv B', 333.33), mk('Serv C', 333.34)]
    const r = distribuirDescontoPorBloco(itens, classificar, 10, 1000, 0, 0)
    const soma = r.reduce((a, i) => a + (i.valor_desconto || 0), 0)
    expect(Math.round(soma * 100) / 100).toBe(10)
  })
  it('sem desconto no bloco, itens intocados', () => {
    const itens = [mk('Produto A', 600), mk('Serv A', 400)]
    const r = distribuirDescontoPorBloco(itens, classificar, 0, 400, 0, 1000)
    expect(r.every((i) => (i.valor_desconto || 0) === 0)).toBe(true)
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

describe('buildFilhaServicoNfse', () => {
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
  it('filha: NFS-e líquida, Pendente, vinculada à mãe e à proposta', () => {
    const f = buildFilhaServicoNfse(ctx)
    expect(f.nota_divisao).toBe('desdobrada_servico')
    expect(f.valor).toBe(360)
    expect(f.valor_servicos).toBe(360)
    expect(f.valor_produtos).toBe(0)
    expect(f.desconto_itens).toBe(40)
    expect(f.status_servico).toBe('Pendente')
    expect(f.status).toBe('Rascunho')
    expect(f.fatura_pai).toBe('mae1')
    expect(f.link_proposta).toBe('p1')
    expect(f.link_orcamento).toBe('q1')
    expect(f.provedor).toBe('manual')
    expect(String(f.observacoes)).toContain('436/26')
    expect(String(f.observacoes)).not.toContain('undefined')
  })
})
