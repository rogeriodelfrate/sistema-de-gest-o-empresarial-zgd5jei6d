// src/lib/proposalParcelasAuto.test.ts
// Casos de aceitação da regeneração automática do quadro de parcelas do
// ProposalForm (condições comerciais → quadro, vencimentos mensais, centavo
// na última parcela). Espelha os ramos de pocketbase/hooks/bipartite_installments.js.
import { describe, it, expect } from 'vitest'
import {
  buildParcelasConditionsKey,
  parseNParcelasFromDetalhe,
  parseSinalPercentFromDetalhe,
  addMonthsClamped,
  gerarParcelasDaCondicao,
} from './proposalParcelasAuto'

describe('chaves de condição (disparo da regeneração)', () => {
  it('chave de condição muda ao alterar nº de parcelas e sinal', () => {
    const a = buildParcelasConditionsKey({
      formaPagamentoTipo: 'Parcelas _____',
      formaPagamentoDetalhe: '3x',
      dataBase: '2026-02-10',
    })
    const b = buildParcelasConditionsKey({
      formaPagamentoTipo: 'Parcelas _____',
      formaPagamentoDetalhe: '10x',
      dataBase: '2026-02-10',
    })
    const c = buildParcelasConditionsKey({
      formaPagamentoTipo: 'Sinal (30% a 50%) + Parcelas (2 a 5)',
      formaPagamentoDetalhe: 'Sinal de 40% + 3 parcelas mensais',
      dataBase: '2026-02-10',
    })
    expect(a).not.toBe(b)
    expect(a).not.toBe(c)
  })

  it('chave inclui a data base (mudar a base regenera os vencimentos)', () => {
    const a = buildParcelasConditionsKey({
      formaPagamentoTipo: 'Parcelas _____',
      formaPagamentoDetalhe: '3x',
      dataBase: '2026-02-10',
    })
    const b = buildParcelasConditionsKey({
      formaPagamentoTipo: 'Parcelas _____',
      formaPagamentoDetalhe: '3x',
      dataBase: '2026-03-01',
    })
    expect(a).not.toBe(b)
  })
})

describe('parsers da condição', () => {
  it('nº de parcelas: 10x, 3x, "5 vezes", "4 parcelas"', () => {
    expect(parseNParcelasFromDetalhe('10x')).toBe(10)
    expect(parseNParcelasFromDetalhe('3x')).toBe(3)
    expect(parseNParcelasFromDetalhe('5 vezes')).toBe(5)
    expect(parseNParcelasFromDetalhe('4 parcelas')).toBe(4)
    expect(parseNParcelasFromDetalhe('')).toBe(null)
  })

  it('percentual do sinal: 40% e fallback 30', () => {
    expect(parseSinalPercentFromDetalhe('Sinal de 40% + 3 parcelas mensais')).toBe(40)
    expect(parseSinalPercentFromDetalhe('')).toBe(30)
  })
})

describe('vencimentos mensais com dia preso', () => {
  it('31/01 + 1 mês = 28/02, + 2 meses = 31/03 (clamp do dia)', () => {
    expect(addMonthsClamped('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonthsClamped('2026-01-31', 2)).toBe('2026-03-31')
  })
})

describe('gerarParcelasDaCondicao (o quadro que aparece na tela)', () => {
  const TOTAL = 117911.13

  it('Parcelas 10x: 10 linhas mensais iguais, centavo na última', () => {
    const rows = gerarParcelasDaCondicao({
      formaPagamentoTipo: 'Parcelas _____',
      formaPagamentoDetalhe: '10x',
      valorTotal: TOTAL,
      dataBase: '2026-02-10',
    })
    expect(rows).toHaveLength(10)
    expect(rows[0].numero).toBe(1)
    expect(rows[0].vencimento).toBe('2026-03-10') // 1ª parcela: 1 mês após a base
    expect(rows[9].vencimento).toBe('2026-12-10')
    const soma = Math.round(rows.reduce((s, r) => s + r.valor, 0) * 100) / 100
    expect(soma).toBe(TOTAL)
    // todas iguais exceto a última (centavo)
    expect(rows[0].valor).toBe(rows[1].valor)
    expect(rows[9].valor).toBeCloseTo(rows[0].valor, 1)
  })

  it('mudar de 3x para 10x regenera o nº de linhas (requisito 1)', () => {
    const antes = gerarParcelasDaCondicao({
      formaPagamentoTipo: 'Parcelas _____',
      formaPagamentoDetalhe: '3x',
      valorTotal: 3000,
      dataBase: '2026-02-10',
    })
    const depois = gerarParcelasDaCondicao({
      formaPagamentoTipo: 'Parcelas _____',
      formaPagamentoDetalhe: '10x',
      valorTotal: 3000,
      dataBase: '2026-02-10',
    })
    expect(antes).toHaveLength(3)
    expect(depois).toHaveLength(10)
  })

  it('Sinal + parcelas: 1ª linha = sinal na data base, saldo em N parcelas mensais (requisito 2)', () => {
    const rows = gerarParcelasDaCondicao({
      formaPagamentoTipo: 'Sinal (30% a 50%) + Parcelas (2 a 5)',
      formaPagamentoDetalhe: 'Sinal de 40% + 3 parcelas mensais',
      valorTotal: 10000,
      dataBase: '2026-02-10',
    })
    expect(rows).toHaveLength(4)
    expect(rows[0].numero).toBe(1)
    expect(rows[0].valor).toBe(4000) // sinal 40%
    expect(rows[0].vencimento).toBe('2026-02-10') // sinal na data base
    expect(rows[1].valor).toBe(2000) // saldo 6000 / 3
    expect(rows[1].vencimento).toBe('2026-03-10')
    expect(rows[3].vencimento).toBe('2026-05-10')
    const soma = Math.round(rows.reduce((s, r) => s + r.valor, 0) * 100) / 100
    expect(soma).toBe(10000)
  })

  it('mudar o percentual do sinal regenera os valores (requisito 2)', () => {
    const antes = gerarParcelasDaCondicao({
      formaPagamentoTipo: 'Sinal (30% a 50%) + Parcelas (2 a 5)',
      formaPagamentoDetalhe: 'Sinal de 30% + 3 parcelas mensais',
      valorTotal: 10000,
      dataBase: '2026-02-10',
    })
    const depois = gerarParcelasDaCondicao({
      formaPagamentoTipo: 'Sinal (30% a 50%) + Parcelas (2 a 5)',
      formaPagamentoDetalhe: 'Sinal de 50% + 3 parcelas mensais',
      valorTotal: 10000,
      dataBase: '2026-02-10',
    })
    expect(antes[0].valor).toBe(3000)
    expect(depois[0].valor).toBe(5000)
  })

  it('50% Sinal + 50% ao Término: 2 linhas de 50%', () => {
    const rows = gerarParcelasDaCondicao({
      formaPagamentoTipo: '50% Sinal + 50% ao Término',
      formaPagamentoDetalhe: '',
      valorTotal: 10000,
      dataBase: '2026-02-10',
    })
    expect(rows).toHaveLength(2)
    expect(rows[0].valor).toBe(5000)
    expect(rows[1].valor).toBe(5000)
    expect(rows[1].vencimento).toBe('2026-03-10')
  })

  it('À Vista: quadro permanece vazio (comportamento atual preservado)', () => {
    const rows = gerarParcelasDaCondicao({
      formaPagamentoTipo: 'À Vista',
      formaPagamentoDetalhe: '',
      valorTotal: 10000,
      dataBase: '2026-02-10',
    })
    expect(rows).toEqual([])
  })

  it('mudar a data base regenera os vencimentos a partir dela (requisito 3)', () => {
    const antes = gerarParcelasDaCondicao({
      formaPagamentoTipo: 'Parcelas _____',
      formaPagamentoDetalhe: '3x',
      valorTotal: 3000,
      dataBase: '2026-02-10',
    })
    const depois = gerarParcelasDaCondicao({
      formaPagamentoTipo: 'Parcelas _____',
      formaPagamentoDetalhe: '3x',
      valorTotal: 3000,
      dataBase: '2026-04-15',
    })
    expect(antes[0].vencimento).toBe('2026-03-10')
    expect(depois[0].vencimento).toBe('2026-05-15')
  })

  it('total zerado: quadro vazio (nada inventado antes de digitar valores)', () => {
    const rows = gerarParcelasDaCondicao({
      formaPagamentoTipo: 'Parcelas _____',
      formaPagamentoDetalhe: '10x',
      valorTotal: 0,
      dataBase: '2026-02-10',
    })
    expect(rows).toEqual([])
  })
})
