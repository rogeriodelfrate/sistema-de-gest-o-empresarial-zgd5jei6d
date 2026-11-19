/**
 * FORMATAÇÃO da Proposta de Cobertura (v0.0.717).
 *
 * v0.0.689 trazia aqui o gerador FILL-IN-PLACE (editava modelos .docx
 * enviados pelo usuário). A partir de v0.0.717 os modelos foram EXCLUÍDOS a
 * pedido do usuário e o layout Protege é gerado do ZERO em
 * coberturaProtegeNativo.ts. Este módulo ficou só com a formatação e os DTOs
 * usados por coberturaDadosProposta.ts — NENHUMA função lê arquivo de modelo.
 *
 * DTOs rígidos (sem any); nenhum caminho volta a ler .docx de modelo.
 */

export interface CoberturaItemEntrada {
  descricao: string
  unidade?: string
  quantidade: number
  preco_unitario: number
  subtotal: number
}

export interface CoberturaDadosEntrada {
  clienteNome: string
  clienteEndereco: string
  clienteContato: string
  propostaRef: string
  numeroProposta: string
  dataEmissao: string
  itens: CoberturaItemEntrada[]
  totalGeral: number
  condicoesPagamento: string
  condicoesForma?: string
  condicoesValidade: string
}

export interface CoberturaDocxResultado {
  blob: Blob
  nomeArquivo: string
}

/** Arredonda para centavos (mesma regra de coberturaDadosProposta). */
export function round2(v: number): number {
  return Math.round(v * 100) / 100
}

/** Data ISO (aaaa-mm-dd) → dd/mm/aaaa; já em dd/mm/aaaa passa direto. */
export function fmtDataEmissao(iso: string): string {
  if (!iso) return ''
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(iso)) return iso
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return iso
  return `${d}/${m}/${y}`
}

/** Monetário pt-BR sem prefixo (ex.: 1.089,90); usado nos valores do documento. */
export function fmtMoeda(v: number): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(round2(v))
}
