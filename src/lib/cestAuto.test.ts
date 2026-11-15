// src/lib/cestAuto.test.ts
// Casos de aceitação do preenchimento automático de CEST/ST (Convênio 142/2018).
import { describe, it, expect } from 'vitest'
import { calcularCestAutomatico, normalizarNcm, resolverCestPorNcm } from './cestAuto'

describe('normalizarNcm / resolverCestPorNcm', () => {
  it('normaliza NCM com pontuação ("8544.20.00" → "85442000")', () => {
    expect(normalizarNcm('8544.20.00')).toBe('85442000')
  })

  it('8544.20.00 (em anexo) resolve CEST 12.007.00', () => {
    expect(resolverCestPorNcm('85442000')).toBe('12.007.00')
    expect(resolverCestPorNcm('8544.20.00')).toBe('12.007.00')
  })

  it('8536.xxx (posição inteira do Anexo XIII) resolve CEST 12.004.00', () => {
    expect(resolverCestPorNcm('85361000')).toBe('12.004.00')
    expect(resolverCestPorNcm('8536.90.90')).toBe('12.004.00')
  })

  it('9403.20.90 (fora dos anexos) resolve "" ', () => {
    expect(resolverCestPorNcm('94032090')).toBe('')
  })
})

describe('calcularCestAutomatico (mesma lógica do hook products_cest_auto.pb.js)', () => {
  it('CASO 1 — produto novo com NCM em anexo: grava CEST + ST sozinho, sem digitar nada', () => {
    const res = calcularCestAutomatico(
      { tipo: 'Produto', ncm: '8544.20.00', cest: '', sujeito_a_st: false },
      '',
    )
    expect(res.cest).toBe('12.007.00')
    expect(res.sujeito_a_st).toBe(true)
  })

  it('CASO 2 — NCM fora dos anexos: não marca e mantém marcação existente (nunca apaga)', () => {
    const semMarcacao = calcularCestAutomatico(
      { tipo: 'Produto', ncm: '9403.20.90', cest: '', sujeito_a_st: false },
      '',
    )
    expect(semMarcacao.cest).toBe('')
    expect(semMarcacao.sujeito_a_st).toBe(false)

    const comMarcacao = calcularCestAutomatico(
      { tipo: 'Produto', ncm: '9403.20.90', cest: '12.007.00', sujeito_a_st: true },
      '12.007.00',
    )
    expect(comMarcacao.cest).toBe('12.007.00')
    expect(comMarcacao.sujeito_a_st).toBe(true)
  })

  it('CASO 3 — CEST digitado manualmente prevalece e não é sobrescrito', () => {
    const res = calcularCestAutomatico(
      { tipo: 'Produto', ncm: '8544.20.00', cest: '99.999.99', sujeito_a_st: false },
      '12.007.00',
    )
    expect(res.cest).toBe('99.999.99')
    expect(res.sujeito_a_st).toBe(false)
  })

  it('CEST igual ao original (só re-salvou o formulário): automático reaplica', () => {
    const res = calcularCestAutomatico(
      { tipo: 'Produto', ncm: '8525.89.13', cest: '21.107.00', sujeito_a_st: true },
      '21.107.00',
    )
    expect(res.cest).toBe('21.107.00')
    expect(res.sujeito_a_st).toBe(true)
  })

  it('Serviço: nunca marca ST (tipo ≠ Produto)', () => {
    const res = calcularCestAutomatico(
      { tipo: 'Serviço', ncm: '', cest: '', sujeito_a_st: false },
      '',
    )
    expect(res.cest).toBe('')
    expect(res.sujeito_a_st).toBe(false)
  })
})
