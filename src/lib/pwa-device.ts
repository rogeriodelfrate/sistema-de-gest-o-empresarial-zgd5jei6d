export type BrowserType =
  | 'chrome'
  | 'edge'
  | 'safari'
  | 'firefox'
  | 'opera'
  | 'samsung'
  | 'brave'
  | 'other'
export type PlatformType = 'ios' | 'android' | 'windows' | 'mac' | 'linux' | 'other'

export interface DeviceBrowserInfo {
  browser: BrowserType
  browserName: string
  platform: PlatformType
  platformName: string
  isMobile: boolean
  isIOS: boolean
  isAndroid: boolean
  isDesktop: boolean
  supportsNativePrompt: boolean
  canInstallPwa: boolean
}

/**
 * Detecta navegador, sistema operacional e capacidades PWA a partir do userAgent e ambiente.
 */
export function detectDeviceAndBrowser(
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  platformStr = typeof navigator !== 'undefined' ? navigator.platform || '' : '',
  maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0,
): DeviceBrowserInfo {
  const ua = userAgent.toLowerCase()

  // Plataforma / OS
  const isIOS = /iphone|ipad|ipod/.test(ua) || (platformStr === 'MacIntel' && maxTouchPoints > 1)
  const isAndroid = /android/.test(ua)
  const isWindows = /windows|win32|win64/.test(ua)
  const isMac = !isIOS && (/macintosh|mac os x/.test(ua) || platformStr.startsWith('Mac'))
  const isLinux = !isAndroid && /linux/.test(ua)

  let platform: PlatformType = 'other'
  let platformName = 'Dispositivo'
  if (isIOS) {
    platform = 'ios'
    platformName =
      /ipad/.test(ua) || (platformStr === 'MacIntel' && maxTouchPoints > 1)
        ? 'iPadOS'
        : 'iOS (iPhone)'
  } else if (isAndroid) {
    platform = 'android'
    platformName = 'Android'
  } else if (isWindows) {
    platform = 'windows'
    platformName = 'Windows'
  } else if (isMac) {
    platform = 'mac'
    platformName = 'macOS'
  } else if (isLinux) {
    platform = 'linux'
    platformName = 'Linux'
  }

  const isMobile = isIOS || isAndroid || /mobile|tablet|phone/.test(ua)
  const isDesktop = !isMobile

  // Navegador
  let browser: BrowserType = 'other'
  let browserName = 'Navegador'

  // Ordem de checagem importa: Edge/Samsung/Opera/Brave contêm "Chrome" no UA
  if (/edg\/|edge\//.test(ua)) {
    browser = 'edge'
    browserName = 'Microsoft Edge'
  } else if (/samsungbrowser/.test(ua)) {
    browser = 'samsung'
    browserName = 'Samsung Internet'
  } else if (/opr\/|opera/.test(ua)) {
    browser = 'opera'
    browserName = 'Opera'
  } else if (/brave/.test(ua)) {
    browser = 'brave'
    browserName = 'Brave'
  } else if (/firefox|fxios/.test(ua)) {
    browser = 'firefox'
    browserName = 'Mozilla Firefox'
  } else if (isIOS && !/crios|fxios|edgios|opios/.test(ua) && /safari/.test(ua)) {
    // Safari nativo no iOS
    browser = 'safari'
    browserName = 'Safari'
  } else if (!isIOS && /safari/.test(ua) && !/chrome|chromium|android/.test(ua)) {
    // Safari no macOS
    browser = 'safari'
    browserName = 'Safari'
  } else if (/chrome|crios/.test(ua)) {
    browser = 'chrome'
    browserName = 'Google Chrome'
  }

  // Capacidade PWA conhecida
  // Firefox desktop não suporta PWA nativo (removeu suporte desktop SSBs)
  const isFirefoxDesktop = browser === 'firefox' && isDesktop
  const canInstallPwa = !isFirefoxDesktop

  // Suporte a beforeinstallprompt nativo (Chromium-based engines)
  const supportsNativePrompt =
    (browser === 'chrome' ||
      browser === 'edge' ||
      browser === 'samsung' ||
      browser === 'opera' ||
      browser === 'brave') &&
    !isIOS

  return {
    browser,
    browserName,
    platform,
    platformName,
    isMobile,
    isIOS,
    isAndroid,
    isDesktop,
    supportsNativePrompt,
    canInstallPwa,
  }
}
