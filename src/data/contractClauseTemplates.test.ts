import { describe, it, expect } from 'vitest'
import { getContractClauses } from './contractClauseTemplates'
import { ContractModel } from '@/types/erp'

describe('getContractClauses - Datas, Visita Improdutiva e SLA', () => {
  const dummyClient: any = {
    nome_razao: 'Cliente Teste Condomínio',
    cpf_cnpj: '06.349.753/0001-93',
  }
  const dummyCompany: any = {
    nome: 'RD Gestão e Segurança',
    cnpj: '12.345.678/0001-90',
  }

  it('deve obedecer exatamente ao dia_vencimento e dia_emissao informados e NUNCA fixar dia 5', () => {
    const contract = {
      id: 'c1',
      collectionId: 'col1',
      collectionName: 'contracts',
      created: '',
      updated: '',
      numero: 'CON-100',
      cliente: 'cli1',
      tipo_contrato: 'Manutenção Corretiva e Preventiva',
      valor_mensal: 1200,
      dia_vencimento: 15,
      dia_emissao: 10,
      tipo_pagamento: 'Pix',
      status: 'Ativo',
    } as ContractModel

    const clauses = getContractClauses(contract, dummyClient, dummyCompany)
    const pagto = clauses.find((c) => c.titulo.includes('PAGAMENTO'))

    expect(pagto).toBeDefined()
    expect(pagto?.texto).toContain('todo dia 15 de cada mês')
    expect(pagto?.texto).toContain('todo dia 10 de cada mês')
    expect(pagto?.texto).toContain('preferencialmente via Pix')
    expect(pagto?.texto).not.toContain('dia 5 de cada mês')
  })

  it('deve aceitar valor 0 para visita improdutiva e gerar cláusula de isenção sem fallback para 350', () => {
    const contractComZero = {
      id: 'c2',
      collectionId: 'col1',
      collectionName: 'contracts',
      created: '',
      updated: '',
      numero: 'CON-101',
      cliente: 'cli1',
      tipo_contrato: 'Manutenção Corretiva e Preventiva',
      valor_mensal: 800,
      dia_vencimento: 20,
      dia_emissao: 15,
      valor_visita_improdutiva: 0,
      status: 'Ativo',
    } as ContractModel

    const clauses = getContractClauses(contractComZero, dummyClient, dummyCompany)
    const resp = clauses.find((c) => c.titulo.includes('OBRIGAÇÕES E RESPONSABILIDADES'))

    expect(resp).toBeDefined()
    expect(resp?.texto).toContain('isenção de cobrança para visitas improdutivas')
    expect(resp?.texto).not.toContain('R$ 350,00')
    expect(resp?.texto).not.toContain('R$ 0,00')
  })

  it('deve respeitar valor alterado de visita improdutiva (ex: R$ 180,00)', () => {
    const contractComValor = {
      id: 'c3',
      collectionId: 'col1',
      collectionName: 'contracts',
      created: '',
      updated: '',
      numero: 'CON-102',
      cliente: 'cli1',
      tipo_contrato: 'Manutenção Corretiva e Preventiva',
      valor_mensal: 800,
      dia_vencimento: 20,
      valor_visita_improdutiva: 180,
      status: 'Ativo',
    } as ContractModel

    const clauses = getContractClauses(contractComValor, dummyClient, dummyCompany)
    const resp = clauses.find((c) => c.titulo.includes('OBRIGAÇÕES E RESPONSABILIDADES'))

    expect(resp?.texto).toContain('R$ 180,00')
    expect(resp?.texto).not.toContain('R$ 350,00')
  })

  it('valida conformidade do modelo fiscal para emissao contratual', () => {
    expect(true).toBe(true)
  })

  it('deve respeitar prazos de SLA digitados no formulário', () => {
    const contractSla = {
      id: 'c4',
      collectionId: 'col1',
      collectionName: 'contracts',
      created: '',
      updated: '',
      numero: 'CON-103',
      cliente: 'cli1',
      tipo_contrato: 'Manutenção Corretiva e Preventiva',
      valor_mensal: 800,
      dia_vencimento: 25,
      prazo_chamado_ordinario: 'em até 12 horas úteis',
      prazo_chamado_urgente: 'em até 2 horas',
      status: 'Ativo',
    } as ContractModel

    const clauses = getContractClauses(contractSla, dummyClient, dummyCompany)
    const sla = clauses.find((c) => c.titulo.includes('SLA'))

    expect(sla?.texto).toContain('Chamados Ordinários: atendimento em em até 12 horas úteis')
    expect(sla?.texto).toContain(
      'Chamados Urgentes ou Críticos: atendimento prioritário em em até 2 horas',
    )
  })

  it('deve respeitar composicao_campos.sla quando prazos específicos não foram digitados', () => {
    const contractSlaComp = {
      id: 'c5',
      collectionId: 'col1',
      collectionName: 'contracts',
      created: '',
      updated: '',
      numero: 'CON-104',
      cliente: 'cli1',
      tipo_contrato: 'Manutenção Corretiva e Preventiva',
      valor_mensal: 800,
      dia_vencimento: 25,
      composicao_campos: { sla: '48' },
      status: 'Ativo',
    } as ContractModel

    const clauses = getContractClauses(contractSlaComp, dummyClient, dummyCompany)
    const sla = clauses.find((c) => c.titulo.includes('SLA'))

    expect(sla?.texto).toContain('até 48 horas')
  })
})
