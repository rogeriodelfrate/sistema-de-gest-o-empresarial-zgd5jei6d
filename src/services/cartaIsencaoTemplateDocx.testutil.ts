/**
 * Fixtures de teste para o gerador docx da Carta de Isenção.
 * PNGs INVENTADOS (nunca dados do usuário) — cabeçalho IHDR completo
 * (largura/altura legíveis pelo parser do template).
 */
export const PNG_1PX = Uint8Array.from([
  0x89,
  0x50,
  0x4e,
  0x47,
  0x0d,
  0x0a,
  0x1a,
  0x0a, // assinatura
  0x00,
  0x00,
  0x00,
  0x0d,
  0x49,
  0x48,
  0x44,
  0x52, // len=13 + "IHDR"
  0x00,
  0x00,
  0x00,
  0x01, // largura  = 1
  0x00,
  0x00,
  0x00,
  0x01, // altura   = 1
  0x08,
  0x06,
  0x00,
  0x00,
  0x00, // 8 bits, RGBA
  0x1f,
  0x15,
  0xc4,
  0x89, // CRC
  0x00,
  0x00,
  0x00,
  0x00,
  0x49,
  0x45,
  0x4e,
  0x44, // IEND (vazio, ok para o parser)
])

export const PNG_2PX = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** PNG 1×1 em data URL (para os campos de assinatura/carimbo nos testes). */
export const PNG_1PX_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

/**
 * Data URL PNG GRANDE (>5000 chars) — PNG 1×1 real repetido. Usada para provar
 * que o campo TEXT de 2.000.000 chars aceita data URL grande (mesma prova da
 * migration do carimbo).
 */
export const PNG_GRANDE_DATA_URL =
  'data:image/png;base64,' +
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='.repeat(
    140,
  )

/** Fixtures nomeadas para os campos de mídia da carta. O carimbo precisa ser
 * um PNG REAL decodificável (IHDR + IEND) — o base64 repetido do PNG_GRANDE
 * deixaria lixo após o IEND no word/media (risco de imagem quebrada no Word). */
export const LOCAL_FIXTURES = {
  assinaturaEmissor: PNG_1PX_DATA_URL,
  assinaturaContador: PNG_1PX_DATA_URL,
  carimboContabilidade: PNG_1PX_DATA_URL,
} as const
