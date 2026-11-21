// src/lib/contractReajuste.test.ts
// Prova do módulo de reajuste: cálculo (competência mês-1 / cobrança mês+1), aviso com texto
// exato, varredura de elegibilidade — contra DADOS REAIS do banco (CON-022, CON-024).
import { describe, it, expect } from 'vitest'
import {
  calcularReajuste,
  gerarAvisoReajuste,
  listarElegiveis,
  MESES_PT,
  __internals,
} from './contractReajuste'
import type { ContratoReajusteInput, IndiceValor } from './contractReajuste'

// Dados reais lidos do banco (db_query 2026-11): CON-022 manutenção, CON-024 software.
const CON022: ContratoReajusteInput = {
  id: '3ir8qp64noo9zfz',
  numero: 'CON-022',
  indice_reajuste: 'IGP-M',
  periodo_reajuste: 'Anual',
  data_inicio: '2026-01-01T00:00:00.000Z',
  data_fim: '2026-12-31T00:00:00.000Z',
  valor_mensal: 750,
  status: 'Ativo',
}

const CON024: ContratoReajusteInput = {
  id: 'a5vrb3xgygzkmrh',
  numero: 'CON-024',
  indice_reajuste: 'IGP-M',
  periodo_reajuste: 'Anual',
  data_inicio: '2026-01-01T00:00:00.000Z',
  data_fim: '2026-12-31T00:00:00.000Z',
  valor_mensal: 329.8,
  status: 'Ativo',
}

const IGP_M: IndiceValor = { indice: 'IGP-M', percentual: 5.43 }

describe('calcularReajuste — competência e cobrança', () => {
  it('CON-022 real: IGP-M 5,43% sobre R$ 750 → R$ 790,73; competência jan/2027; cobrança fev/2027', () => {
    // Data-base dez/2026 = último mês de vigência (data_fim 31/12/2026): aviso dispara.
    const res = calcularReajuste(CON022, {
      indice_valor: IGP_M,
      hoje: new Date('2026-12-05T12:00:00Z'),
    })
    expect(res.valido).toBe(true)
    expect(res.erros).toEqual([])
    expect(res.valor_atual).toBe(750)
    expect(res.percentual).toBe(5.43)
    expect(res.valor_reajustado).toBe(790.73)
    expect(res.diferenca_mensal).toBe(40.73)
    expect(res.ultimo_mes_vigencia).toBe('2026-12')
    expect(res.competencia_primeiro_mes).toBe('2027-01')
    expect(res.mes_cobranca).toBe('2027-02')
    expect(res.mes_cobranca_label).toBe('fevereiro de 2027')
    expect(res.ultimo_mes_vigencia_label).toBe('dezembro de 2026')
    expect(res.aviso).not.toBeNull()
  })

  it('data-base nov/2026 (real): reajuste de CON-022 ainda é competência jan/2027 → cobrança fev/2027', () => {
    const res = calcularReajuste(CON022, {
      indice_valor: IGP_M,
      hoje: new Date('2026-11-20T12:00:00Z'),
    })
    expect(res.valido).toBe(true)
    expect(res.valor_reajustado).toBe(790.73)
    expect(res.competencia_primeiro_mes).toBe('2027-01')
    expect(res.mes_cobranca).toBe('2027-02')
    expect(res.aviso).toBeNull() // aviso só no último mês de vigência (dez/2026)
  })

  it('CON-024 real: IGP-M 5,43% sobre R$ 329,80 → R$ 347,71 (arredondamento canônico por contrato)', () => {
    const res = calcularReajuste(CON024, { indice_valor: IGP_M })
    expect(res.valido).toBe(true)
    expect(res.valor_reajustado).toBe(347.71)
    expect(res.diferenca_mensal).toBe(17.91)
  })

  it('vigência até jan/2027: competência fev/2027, cobrança mar/2027 (competência = mês seguinte à vigência)', () => {
    const res = calcularReajuste(
      { ...CON022, data_fim: '2027-01-31T00:00:00.000Z' },
      { indice_valor: IGP_M },
    )
    expect(res.competencia_primeiro_mes).toBe('2027-02')
    expect(res.mes_cobranca).toBe('2027-03')
  })

  it('periodicidade Semestral com a mesma data_fim: ancora também no fim da vigência', () => {
    const res = calcularReajuste(
      { ...CON022, periodo_reajuste: 'Semestral' },
      { indice_valor: IGP_M },
    )
    expect(res.valido).toBe(true)
    expect(res.competencia_primeiro_mes).toBe('2027-01')
    expect(res.mes_cobranca).toBe('2027-02')
  })

  it('índice Fixo sem percentual configurado: reajuste inválido (não aplica 0%)', () => {
    const res = calcularReajuste(CON022, { indice_valor: { indice: 'Fixo', percentual: null } })
    expect(res.valido).toBe(false)
    expect(res.erros.join(' ')).toContain('Fixo')
  })

  it('periodo_reajuste Nenhum: não reajusta', () => {
    const res = calcularReajuste({ ...CON022, periodo_reajuste: 'Nenhum' }, { indice_valor: IGP_M })
    expect(res.valido).toBe(false)
    expect(res.erros.join(' ')).toContain('Nenhum')
  })

  it('sem data de fim: inválido (não há último mês de vigência para ancorar o reajuste)', () => {
    const res = calcularReajuste({ ...CON022, data_fim: undefined }, { indice_valor: IGP_M })
    expect(res.valido).toBe(false)
    expect(res.erros.join(' ')).toContain('data_fim')
  })

  it('valor_mensal zero ou negativo: inválido', () => {
    const res = calcularReajuste({ ...CON022, valor_mensal: 0 }, { indice_valor: IGP_M })
    expect(res.valido).toBe(false)
  })
})

describe('gerarAvisoReajuste — texto EXATO do usuário', () => {
  it('CON-022: substitui o índice IGP-M e anexa a alíquota buscada automaticamente', () => {
    const aviso = gerarAvisoReajuste(CON022, { indice_valor: IGP_M })
    expect(aviso).not.toBeNull()
    expect(aviso!.indice).toBe('IGP-M')
    expect(aviso!.percentual).toBe(5.43)
    expect(aviso!.texto).toBe(
      'Prezado(a) cliente. Informamos que, de acordo com o ajustado no contrato, no próximo mês faremos o reajuste, pelo índice IGP-M, no percentual de 5,43%.',
    )
    expect(aviso!.texto).not.toContain('(colocar o índice do contrato)')
    const calc = calcularReajuste(CON022, { indice_valor: IGP_M })
    expect(calc.texto_completo).toContain('Competência: janeiro de 2027')
    expect(calc.texto_completo).toContain('Cobrança: fevereiro de 2027')
    expect(calc.texto_completo).toContain('Alíquota aplicada: 5,43%')
    expect(calc.texto_completo).toContain('CON-022')
  })

  it('texto nunca contém o placeholder e sempre contém o índice e a alíquota', () => {
    const aviso = gerarAvisoReajuste(CON024, { indice_valor: IGP_M })
    expect(aviso!.texto).toContain('IGP-M')
    expect(aviso!.texto).toContain('5,43%')
  })
})

describe('listarElegiveis — varredura estrutural (vale para todos, nada hardcoded)', () => {
  const contratos = [
    CON022,
    CON024,
    { ...CON022, id: 'x', numero: 'CON-900', status: 'Encerrado' as const },
    { ...CON022, id: 'y', numero: 'CON-901', periodo_reajuste: 'Nenhum' as const },
  ]

  it('fecha/abre ciclos e filtra status/período', () => {
    const r = listarElegiveis(contratos, {
      hoje: new Date('2026-12-05T12:00:00Z'),
      indice_valor: IGP_M,
    })
    // Dez/2026 é o último mês de vigência de CON-022 e CON-024 (data_fim 31/12) → aviso.
    expect(r.para_reajustar_agora.map((c) => c.numero)).toEqual(['CON-022', 'CON-024'])
    expect(r.para_aviso_agora.map((c) => c.numero)).toEqual(['CON-022', 'CON-024'])
    expect(r.sem_dados_indice).toEqual([])
    // Ciclo completo: 12 meses de vigência (jan..dez) → próximo reajuste = jan/2027.
    expect(r.ciclos[0].meses_vigencia).toBe(12)
    expect(r.ciclos[0].proximo_reajuste).toBe('2027-01')
  })

  it('índice sem percentual cai em sem_dados_indice', () => {
    const r = listarElegiveis(contratos, {
      hoje: new Date('2026-12-05T12:00:00Z'),
      indice_valor: { indice: 'IGP-M', percentual: null },
    })
    expect(r.sem_dados_indice.map((c) => c.numero)).toEqual(['CON-022', 'CON-024'])
  })

  it('aviso somente no último mês de emissão da vigência (não antes, não depois)', () => {
    const antes = listarElegiveis(contratos, {
      hoje: new Date('2026-11-20T12:00:00Z'),
      indice_valor: IGP_M,
    })
    expect(antes.para_aviso_agora).toEqual([])
    const depois = listarElegiveis(contratos, {
      hoje: new Date('2027-01-05T12:00:00Z'),
      indice_valor: IGP_M,
    })
    expect(depois.para_aviso_agora).toEqual([])
  })
})

describe('__internals (unitários)', () => {
  it('arredonda para o centavo com metade para cima', () => {
    expect(__internals.arredondarCentavos(1.005)).toBe(1.01)
    expect(__internals.arredondarCentavos(2.675)).toBe(2.68)
    expect(__internals.arredondarCentavos(790.725)).toBe(790.73)
  })

  it('parsePercentualBr: vírgula decimal, %, espaços', () => {
    expect(__internals.parsePercentualBr('5,43')).toBe(5.43)
    expect(__internals.parsePercentualBr(' 12,5 % ')).toBe(12.5)
    expect(__internals.parsePercentualBr('abc')).toBe(null)
  })

  it('formatarMesPtBr', () => {
    expect(__internals.formatarMesPtBr('2026-01')).toBe('janeiro de 2026')
    expect(MESES_PT[11]).toBe('dezembro')
  })

  it('competenciaDe — UTC em todo o pipeline (sem deslocamento de fuso)', () => {
    const d = __internals.competenciaDe(new Date('2026-02-15T00:30:00Z'))
    expect(d.ano).toBe(2026)
    expect(d.mes).toBe(2)
  })
})
