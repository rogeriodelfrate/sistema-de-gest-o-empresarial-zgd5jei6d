import { describe, expect, it } from 'vitest'
import { ehChaveProva, filtrarResiduosProva } from '@/lib/observacoesProvaFilter'

// Bug 276/26 (Epic Condomínio Clube): resíduos de provas antigas gravados como JSON
// em company_settings.texto_padrao_observacoes apareciam na seção "Observações Gerais
// & Condições de Execução" da prévia de impressão. O filtro é a defesa permanente.

describe('observacoesProvaFilter', () => {
  it('campo inteiro é JSON só de provas → vazio', () => {
    const sujo = JSON.stringify({
      prova_cron_lc116_locacao: JSON.stringify({ valido: true, escopo: 'cron v0.0.737/738' }),
      prova_avista_7dias: JSON.stringify({ valido: true, quando: '2026-11-21T19:09:23.126Z' }),
    })
    expect(filtrarResiduosProva(sujo)).toBe('')
  })

  it('JSON de prova é preservado quando há chave legítima ao lado', () => {
    const sujo = JSON.stringify({
      prova_modulo_fiscal_reg: '{"valido":true}',
      garantia: 'Garantia total de 12 meses',
    })
    const saida = filtrarResiduosProva(sujo)
    expect(saida).not.toContain('prova_modulo_fiscal_reg')
    expect(saida).toContain('garantia')
    expect(saida).toContain('Garantia total de 12 meses')
  })

  it('texto livre com bloco {"prova_...":...} embutido remove só o bloco', () => {
    const texto =
      'Observações da empresa.\n{"prova_email_nfse_template_838":{"valido":true,"erros":[]}}\nPrazos: conforme cronograma.'
    const saida = filtrarResiduosProva(texto)
    expect(saida).not.toContain('prova_email_nfse_template_838')
    expect(saida).toContain('Observações da empresa.')
    expect(saida).toContain('Prazos: conforme cronograma.')
  })

  it('texto legítimo do usuário passa intocado', () => {
    const legitimo =
      'Garantia: 12 meses para equipamentos.\nEntregáveis: nota fiscal, ART, manuais e treinamento.'
    expect(filtrarResiduosProva(legitimo)).toBe(legitimo)
  })

  it('vazio/nulo retorna vazio', () => {
    expect(filtrarResiduosProva('')).toBe('')
    expect(filtrarResiduosProva(null)).toBe('')
  })

  it('ehChaveProva cobre os padrões das provas antigas', () => {
    expect(ehChaveProva('prova_cron_lc116_locacao')).toBe(true)
    expect(ehChaveProva('prova_avista_7dias')).toBe(true)
    expect(ehChaveProva('residuos_finais')).toBe(true)
    expect(ehChaveProva('falhas')).toBe(true)
    expect(ehChaveProva('garantia')).toBe(false)
    expect(ehChaveProva('condicoes_comerciais')).toBe(false)
  })
})
