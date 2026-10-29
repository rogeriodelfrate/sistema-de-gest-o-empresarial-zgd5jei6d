import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

describe('Rodapé de Impressão da Proposta Comercial e Documentos', () => {
  it('garante que src/main.css NÃO usa position: fixed no rodapé de impressão e sim position: static', () => {
    const mainCss = fs.readFileSync(path.resolve('src/main.css'), 'utf8')
    const footerSelectorIdx = mainCss.indexOf('.document-page-footer')
    expect(footerSelectorIdx).toBeGreaterThan(-1)

    const footerBlockEnd = mainCss.indexOf('}', footerSelectorIdx)
    const footerCssBlock = mainCss.slice(footerSelectorIdx, footerBlockEnd + 1)

    // Causa raiz do bug: position: fixed em @media print é descartado/desenhado fora da página pelo Chrome Android
    expect(footerCssBlock).not.toContain('position: fixed')
    expect(footerCssBlock).toContain('position: static')
    expect(footerCssBlock).toContain('break-inside: avoid')
  })

  it('garante que RDDocumentLayout possui bloco de rodapé com dados da empresa no fluxo normal', () => {
    const rdLayout = fs.readFileSync(
      path.resolve('src/components/documents/RDDocumentLayout.tsx'),
      'utf8',
    )

    // O container deve possuir o atributo data-page-footer="true" e classes print:static print:block
    expect(rdLayout).toContain('data-page-footer="true"')
    expect(rdLayout).toContain('document-page-footer')
    expect(rdLayout).toContain('print:static')
    expect(rdLayout).toContain("breakInside: 'avoid'")

    // Dados oficiais da empresa no rodapé
    expect(rdLayout).toContain('empresaRazao')
    expect(rdLayout).toContain('empresaCnpj')
    expect(rdLayout).toContain('empresaTelefone')
    expect(rdLayout).toContain('empresaEmail')
    expect(rdLayout).toContain('empresaEndereco')
  })

  it('garante que ServiceOrderDocumentLayout segue o mesmo padrão de fluxo normal', () => {
    const soLayout = fs.readFileSync(
      path.resolve('src/components/documents/ServiceOrderDocumentLayout.tsx'),
      'utf8',
    )

    expect(soLayout).toContain('data-page-footer="true"')
    expect(soLayout).toContain('document-page-footer')
    expect(soLayout).toContain('print:static')
    expect(soLayout).toContain("breakInside: 'avoid'")
  })

  it('garante que seções críticas de propostas (fases, quadro de valores, prazos) estão intactas', () => {
    const rdLayout = fs.readFileSync(
      path.resolve('src/components/documents/RDDocumentLayout.tsx'),
      'utf8',
    )

    expect(rdLayout).toContain('QUADRO DE TOTAIS EM DESTAQUE')
    expect(rdLayout).toContain('CONDIÇÕES COMERCIAIS')
    expect(rdLayout).toContain('PROPOSTA COMERCIAL')
    expect(rdLayout).toContain('Custo Total da Fase')
    expect(rdLayout).toContain('Soma de todas as fases')
  })
})
