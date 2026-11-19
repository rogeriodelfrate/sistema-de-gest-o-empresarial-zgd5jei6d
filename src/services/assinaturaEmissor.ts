/**
 * Assinatura oficial do emissor — MESMA FONTE das propostas/OS.
 *
 * Fonte da verdade (o que já funciona nas propostas, v0.0.179):
 *   1. company_settings.assinatura_url — se "none", oculta; se preenchida, usa;
 *   2. fallback: asset oficial /assinatura-rd.png (PNG com FUNDO TRANSPARENTE,
 *      o "Asset extraído com fundo transparente" do painel de configurações).
 *
 * O asset antigo src/assets/carimbo.pdf-68567.jpg é o CARIMBO digitalizado
 * (foto com fundo cinza, CNPJ + endereço carimbados) — era ele que aparecia
 * errado na Carta de Isenção. Ele continua existindo para o fallback de erro
 * de runtime dos layouts de tela, mas NUNCA mais entra no .docx gerado.
 */

/** Asset oficial limpo das propostas (public/assinatura-rd.png, fundo transparente). */
export const ASSINATURA_PADRAO_URL = '/assinatura-rd.png'

/**
 * Asset padrão da assinatura do CONTADOR na Carta de Isenção
 * (public/assinatura-contador.png — PNG de alta resolução fornecido pelo
 * usuário, v0.0.704; fundo branco/transparente). A cadeia do contador continua
 * SEM fallback automático: se o campo estiver preenchido, usa o cadastrado;
 * vazio/'none' → o gerador usa ESTE asset padrão; 'none' explícito sempre oculta.
 */
export const ASSINATURA_CONTADOR_PADRAO_URL = '/assinatura-contador.png'

/** Tamanho da assinatura no .docx — mesmo recorte do RDDocumentLayout (200×75 px). */
export const ASSINATURA_DOCX_W_PX = 200
export const ASSINATURA_DOCX_H_PX = 75

export interface ResolvedorAssinaturaEntrada {
  /** assinatura_url crua de company_settings (pode ser undefined/'none'/''). */
  assinaturaUrl?: string | null
}

/**
 * Resolve QUAL imagem de assinatura usar, com a MESMA cadeia do
 * RDDocumentLayout/ServiceOrderDocumentLayout (mesma fonte das propostas):
 * "none" → null (oculta); preenchida → ela; vazia → asset padrão.
 */
export function resolverAssinaturaEmissor({
  assinaturaUrl,
}: ResolvedorAssinaturaEntrada): string | null {
  const trimmed = assinaturaUrl?.trim() || ''
  if (trimmed === 'none') return null
  return trimmed || ASSINATURA_PADRAO_URL
}

/**
 * Assinatura do CONTADOR (bloco NOBILIS da Carta de Isenção, v0.0.700/704).
 * Diferente do emissor: SEM fallback automático para o carimbo — 'none' oculta
 * e NUNCA usa o carimbo (carimbo.pdf-68567.jpg, fundo cinza). v0.0.704: com o
 * campo vazio, usa o ASSET PADRÃO (assinatura do Alexandre, /assinatura-contador.png)
 * para que a carta saia correta já no próximo download.
 */
export function resolverAssinaturaContador({
  assinaturaContadorUrl,
}: {
  assinaturaContadorUrl?: string | null
}): string | null {
  const trimmed = assinaturaContadorUrl?.trim() || ''
  if (trimmed === 'none') return null
  return trimmed || ASSINATURA_CONTADOR_PADRAO_URL
}
