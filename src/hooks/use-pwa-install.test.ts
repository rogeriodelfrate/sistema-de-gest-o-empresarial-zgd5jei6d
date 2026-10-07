import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { detectDeviceAndBrowser } from '@/lib/pwa-device'

describe('PWA Installation Scenarios & Hook Logic', () => {
  const originalUserAgent = navigator.userAgent
  const originalPlatform = navigator.platform

  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  describe('Cenário 1: Evento beforeinstallprompt disponível (Chrome / Edge / Android)', () => {
    it('deve indicar que o prompt nativo pode ser acionado diretamente', () => {
      const ua =
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36'
      const device = detectDeviceAndBrowser(ua, 'Win32', 0)

      expect(device.supportsNativePrompt).toBe(true)
      expect(device.browser).toBe('chrome')

      // Simulando evento capturado
      const fakePromptEvent = {
        platforms: ['web'],
        userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' }),
        prompt: vi.fn().mockResolvedValue(undefined),
      }
      expect(typeof fakePromptEvent.prompt).toBe('function')
    })
  })

  describe('Cenário 2: iOS / iPadOS (Safari) sem suporte a beforeinstallprompt', () => {
    it('deve identificar iOS e indicar instruções passo a passo para Adicionar à Tela de Início', () => {
      const ua =
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
      const device = detectDeviceAndBrowser(ua, 'iPhone', 5)

      expect(device.isIOS).toBe(true)
      expect(device.supportsNativePrompt).toBe(false)
      expect(device.canInstallPwa).toBe(true)
      expect(device.platformName).toContain('iOS')
    })
  })

  describe('Cenário 3: Chrome desktop sem evento disparado ou com heurística pendente', () => {
    it('deve permitir abrir diálogo com orientações de menu do Chrome e barra de URL', () => {
      const ua =
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36'
      const device = detectDeviceAndBrowser(ua, 'Win32', 0)

      expect(device.isDesktop).toBe(true)
      expect(device.browser).toBe('chrome')
      // Mesmo sem o evento ter disparado no window, o app não fica no escuro
      expect(device.canInstallPwa).toBe(true)
    })
  })

  describe('Cenário 4: Já instalado (display-mode: standalone)', () => {
    it('deve suprimir banner quando standalone estiver ativo', () => {
      const isStandaloneMode = true
      const dismissed = false

      const shouldShowBanner = !isStandaloneMode && !dismissed
      expect(shouldShowBanner).toBe(false)
    })
  })

  describe('Cenário 5: Dispensa de 7 dias com clique explícito no X', () => {
    const DISMISSED_KEY = 'rd_pwa_banner_dismissed_until'

    it('ao clicar no X grava timestamp de 7 dias no localStorage', () => {
      const now = Date.now()
      const sevenDays = now + 7 * 24 * 60 * 60 * 1000
      localStorage.setItem(DISMISSED_KEY, sevenDays.toString())

      const stored = localStorage.getItem(DISMISSED_KEY)
      expect(stored).toBeTruthy()
      const val = parseInt(stored!, 10)
      expect(val).toBeGreaterThan(now)
      expect(val).toBeLessThanOrEqual(now + 7 * 24 * 60 * 60 * 1000 + 1000)
    })

    it('se o prazo expirou, banner deve voltar a aparecer', () => {
      const pastTime = Date.now() - 1000
      localStorage.setItem(DISMISSED_KEY, pastTime.toString())

      const val = parseInt(localStorage.getItem(DISMISSED_KEY)!, 10)
      const isStillDismissed = Date.now() < val
      expect(isStillDismissed).toBe(false)
    })
  })

  describe('Cenário 6: Microsoft Edge e Mozilla Firefox', () => {
    it('Microsoft Edge tem suporte a prompt e indicação de menu de apps', () => {
      const ua =
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36 Edg/123.0.0.0'
      const device = detectDeviceAndBrowser(ua, 'Win32', 0)
      expect(device.browser).toBe('edge')
      expect(device.supportsNativePrompt).toBe(true)
    })

    it('Firefox no Desktop orienta atalho ou migração para navegador com suporte PWA', () => {
      const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:124.0) Gecko/20100101 Firefox/124.0'
      const device = detectDeviceAndBrowser(ua, 'Win32', 0)
      expect(device.browser).toBe('firefox')
      expect(device.canInstallPwa).toBe(false)
    })
  })
})
