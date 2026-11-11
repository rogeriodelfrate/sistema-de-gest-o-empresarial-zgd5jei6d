// src/lib/fiscalGuards.test.ts
import { describe, it, expect } from 'vitest'
import {
  validarCoerenciaIeContribuinteDestinatario,
  validarTotTribSimplesNfseNacional,
} from './fiscalGuards'

describe('validarTotTribSimplesNfseNacional', () => {
  it('aprova payload com pTotTribSN e sem indTotTrib para optante Simples Nacional (E0712)', () => {
    const res = validarTotTribSimplesNfseNacional({
      isSimplesNacional: true,
      percentualTotalTributosSimplesNacional: 2.0,
      indicadorTotalTributacao: undefined,
    })
    expect(res.valido).toBe(true)
    expect(res.inconsistencias).toHaveLength(0)
  })

  it('rejeita payload com indicador_total_tributacao para optante Simples Nacional (E0712)', () => {
    const res = validarTotTribSimplesNfseNacional({
      isSimplesNacional: true,
      percentualTotalTributosSimplesNacional: 2.0,
      indicadorTotalTributacao: 0,
    })
    expect(res.valido).toBe(false)
    expect(res.codigo).toBe('E0712_TOTTRIB_INVALIDO')
    expect(res.erro).toContain('indicador_total_tributacao')
  })

  it('rejeita payload sem percentual_total_tributos_simples_nacional para optante Simples Nacional', () => {
    const res = validarTotTribSimplesNfseNacional({
      isSimplesNacional: true,
      percentualTotalTributosSimplesNacional: null,
      indicadorTotalTributacao: undefined,
    })
    expect(res.valido).toBe(false)
    expect(res.erro).toContain('percentual_total_tributos_simples_nacional')
  })
})

describe('validarCoerenciaIeContribuinteDestinatario', () => {
  it('permite cliente PJ contribuinte com IE válida (caso IRIA pós-correção)', () => {
    const res = validarCoerenciaIeContribuinteDestinatario({
      tipo: 'PJ',
      nome_razao: 'IRIA CONSTRUCOES E REFORMAS LTDA',
      tipo_contribuinte_icms: 'contribuinte',
      inscricao_estadual: '206435029113',
      sem_ie: false,
    })
    expect(res.valido).toBe(true)
    expect(res.inconsistencias).toHaveLength(0)
  })

  it('bloqueia PJ com IE preenchida mas tipo_contribuinte_icms="nao_contribuinte" (bug real da REC-017)', () => {
    const res = validarCoerenciaIeContribuinteDestinatario({
      tipo: 'PJ',
      nome_razao: 'IRIA CONSTRUCOES E REFORMAS LTDA',
      tipo_contribuinte_icms: 'nao_contribuinte',
      inscricao_estadual: '206435029113',
      sem_ie: false,
    })
    expect(res.valido).toBe(false)
    expect(res.codigo).toBe('DIVERGENCIA_IE_NAO_CONTRIBUINTE')
    expect(res.erro).toContain('IRIA CONSTRUCOES E REFORMAS LTDA')
    expect(res.erro).toContain('206435029113')
    expect(res.erro).toContain('NÃO CONTRIBUINTE')
    expect(res.erro).toContain('Corrija o tipo de contribuinte em Clientes')
  })

  it('bloqueia PJ com IE preenchida mas sem_ie=true', () => {
    const res = validarCoerenciaIeContribuinteDestinatario({
      tipo: 'PJ',
      nome_razao: 'Empresa Teste',
      tipo_contribuinte_icms: 'contribuinte',
      inscricao_estadual: '111.016.980.110',
      sem_ie: true,
    })
    expect(res.valido).toBe(false)
    expect(res.codigo).toBe('DIVERGENCIA_IE_NAO_CONTRIBUINTE')
  })

  it('bloqueia PJ contribuinte SEM IE', () => {
    const res = validarCoerenciaIeContribuinteDestinatario({
      tipo: 'PJ',
      nome_razao: 'Cliente Sem IE',
      tipo_contribuinte_icms: 'contribuinte',
      inscricao_estadual: '',
      sem_ie: false,
    })
    expect(res.valido).toBe(false)
    expect(res.codigo).toBe('IE_OBRIGATORIA_CONTRIBUINTE')
    expect(res.erro).toContain('CONTRIBUINTE de ICMS sem Inscrição Estadual')
  })

  it('permite PJ isento com ou sem IE', () => {
    const res1 = validarCoerenciaIeContribuinteDestinatario({
      tipo: 'PJ',
      nome_razao: 'Empresa Isenta',
      tipo_contribuinte_icms: 'isento',
      inscricao_estadual: '',
      sem_ie: true,
    })
    expect(res1.valido).toBe(true)

    const res2 = validarCoerenciaIeContribuinteDestinatario({
      tipo: 'PJ',
      nome_razao: 'Empresa Isenta Com IE',
      tipo_contribuinte_icms: 'isento',
      inscricao_estadual: 'ISENTO',
      sem_ie: false,
    })
    expect(res2.valido).toBe(true)
  })

  it('permite PJ não contribuinte sem IE', () => {
    const res = validarCoerenciaIeContribuinteDestinatario({
      tipo: 'PJ',
      nome_razao: 'Condomínio Brás G1',
      tipo_contribuinte_icms: 'nao_contribuinte',
      inscricao_estadual: '',
      sem_ie: true,
    })
    expect(res.valido).toBe(true)
  })

  it('permite PF sem exigir IE', () => {
    const res = validarCoerenciaIeContribuinteDestinatario({
      tipo: 'PF',
      nome_razao: 'Pessoa Física',
      documento: '123.456.789-00',
      tipo_contribuinte_icms: 'nao_contribuinte',
      inscricao_estadual: '',
    })
    expect(res.valido).toBe(true)
  })
})
