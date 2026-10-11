/**
 * Utilitário central de resolução e normalização de Logotipo da Empresa para documentos,
 * espelho MTE (Portaria 671/2021), termos de recebimento, orçamentos e layouts institucionais.
 *
 * Garante que:
 * 1. Hashes antigos gerados em builds anteriores pelo Vite para os assets da RD
 *    (como /assets/logo-3d-trasnparente-84129-al3Px8P2.png ou /assets/logo-2d-e6fbd-ByGCcWXp.png)
 *    sejam resolvidos para o asset atual empacotado em rdLogoUrl.
 * 2. URLs de assets enviados para o PocketBase (ex: pb.files.getUrl /api/files/...) sejam
 *    completadas com a URL base do backend se necessário.
 * 3. URLs http/https externas sejam preservadas.
 * 4. Caminhos de assets estáticos da pasta public/ (ex: /pwa-icon.png, /pwa-512.png) sejam preservados.
 * 5. Caso o campo esteja em branco, nulo ou a imagem falhe no navegador, o fallback retorne rdLogoUrl.
 */
import { rdLogoUrl } from '@/assets/logo'

/**
 * Normaliza e resolve o caminho ou URL da imagem do logotipo.
 */
export function resolveCompanyLogoUrl(rawLogoUrl?: string | null): string {
  if (!rawLogoUrl || typeof rawLogoUrl !== 'string') {
    return rdLogoUrl
  }

  const trimmed = rawLogoUrl.trim()
  if (!trimmed || trimmed === 'none') {
    return rdLogoUrl
  }

  // 1. Caso aponte para qualquer hash ou variação dos assets internos oficiais de logo da RD
  // Ex: /assets/logo-3d-trasnparente-84129-al3Px8P2.png, /assets/logo-3d-trasnparente-84129.png,
  //     /assets/logo-2d-e6fbd-ByGCcWXp.png, /assets/logo-2d-e6fbd.png, /assets/logo-rd.png
  if (
    trimmed.includes('logo-3d') ||
    trimmed.includes('trasnparente') ||
    trimmed.includes('transparente') ||
    trimmed.includes('logo-2d') ||
    trimmed.includes('logo-rd')
  ) {
    return rdLogoUrl
  }

  // 2. URLs absolutas externas completas (http:// ou https://) ou data URIs
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed
  }

  // 3. Caso seja arquivo gravado na pasta de arquivos do PocketBase (/api/files/...)
  if (trimmed.startsWith('/api/files/')) {
    const pbBase = (import.meta.env.VITE_POCKETBASE_URL || '').replace(/\/$/, '')
    return `${pbBase}${trimmed}`
  }

  // 4. Arquivos servidos da raiz pública ou assets com caminhos relativos válidos
  return trimmed
}

/**
 * Handler de erro para elementos <img /> exibindo o logotipo da empresa.
 * Se houver erro de carregamento (404 por hash expirado ou URL offline),
 * força o src para o asset oficial do bundle.
 */
export function handleCompanyLogoError(e: React.SyntheticEvent<HTMLImageElement, Event>): void {
  const target = e.currentTarget
  if (target.src !== rdLogoUrl) {
    target.src = rdLogoUrl
  }
}
