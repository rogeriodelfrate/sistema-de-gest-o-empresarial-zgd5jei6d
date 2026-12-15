import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * Provas da rodada de fechamento v0.0.1041 — frete demonstrativo no quadro de
 * valores e remoção da linha da modalidade (forma_pagamento_tipo) das condições
 * comerciais. Proposta de teste: 436/26 (frete 2.300,00; total 126.343,00 — o
 * frete NÃO soma ao total, pois proposal.valor já o inclui).
 */

const rdLayoutPath = path.resolve('src/components/documents/RDDocumentLayout.tsx')
const rdLayout = fs.readFileSync(rdLayoutPath, 'utf8')
const publicPage = fs.readFileSync(
  path.resolve('src/pages/proposals/PublicProposalApprovalPage.tsx'),
  'utf8',
)
const hook = fs.readFileSync(path.resolve('pocketbase/hooks/route_public_proposals.js'), 'utf8')

describe('Rodada v0.0.1041 — frete demonstrativo e condições sem modalidade bruta', () => {
  it('RDDocumentLayout: linha de Frete é demonstrativa (freteValorResolvido > 0, sem somar ao total)', () => {
    expect(rdLayout).toContain('const freteValorResolvido = Number(proposal?.frete) || 0')
    expect(rdLayout).toContain('freteValorResolvido > 0 &&')
    // O total do quadro NÃO soma frete: valor_total_derived já é proposal.valor.
    expect(rdLayout).not.toMatch(/totalGeral\s*\+\s*freteValorResolvido/)
    expect(rdLayout).not.toMatch(/freteValorResolvido\s*\+\s*totalGeral/)
  })

  it('RDDocumentLayout: bloco de Condições Comerciais mostra somente a forma escolhida (condicaoInfo)', () => {
    const blocoIdx = rdLayout.indexOf('CONDIÇÕES COMERCIAIS')
    expect(blocoIdx).toBeGreaterThan(-1)
    const bloco = rdLayout.slice(blocoIdx, blocoIdx + 12000)

    // Não pode haver exibição bruta da modalidade (forma_pagamento_tipo) no bloco.
    expect(bloco).not.toContain('forma_pagamento_tipo')
    // A forma contratada sai de condicaoInfo (título + descrição derivados).
    expect(bloco).toContain('condicaoInfo.titulo')
    expect(bloco).toContain('condicaoInfo.descricao')
  })

  it('Página pública: mesma regra — frete demonstrativo e só a forma escolhida', () => {
    expect(publicPage).toContain('Number(frete) > 0 &&')
    expect(publicPage).toContain('forma_pagamento_detalhe')
    const blocoCondIdx = publicPage.indexOf('forma_pagamento_detalhe &&')
    expect(blocoCondIdx).toBeGreaterThan(-1)
    // Depois da forma escolhida não pode reaparecer a modalidade bruta.
    const depois = publicPage.slice(blocoCondIdx, blocoCondIdx + 2000)
    expect(depois).not.toContain('{forma_pagamento_tipo}')
  })

  it('Hook da rota pública expõe o campo frete', () => {
    expect(hook).toContain("frete: proposal.getFloat('frete') || 0,")
  })

  it('PDF do WhatsApp (proposalPdfExport.ts) intocado nesta rodada (regra do usuário)', () => {
    // O import da página pública é o único vínculo novo permitido; o export do
    // PDF do WhatsApp não pode ter recebido o frete demonstrativo.
    const pdfExport = fs.readFileSync(path.resolve('src/services/proposalPdfExport.ts'), 'utf8')
    expect(pdfExport).not.toContain('freteValorResolvido')
    expect(pdfExport).not.toMatch(/freteValorResolvido\s*\+\s*totalGeral/)
  })
})
