import { describe, it, expect } from 'vitest'
import { detectDeviceAndBrowser } from './pwa-device'

describe('pwa-device - detectDeviceAndBrowser', () => {
  it('detects iOS Safari on iPhone correctly', () => {
    const ua =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
    const result = detectDeviceAndBrowser(ua, 'iPhone', 5)

    expect(result.platform).toBe('ios')
    expect(result.browser).toBe('safari')
    expect(result.isMobile).toBe(true)
    expect(result.isIOS).toBe(true)
    expect(result.isDesktop).toBe(false)
    expect(result.supportsNativePrompt).toBe(false) // iOS não dispara beforeinstallprompt
    expect(result.canInstallPwa).toBe(true)
  })

  it('detects iPadOS Safari correctly', () => {
    const ua =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
    const result = detectDeviceAndBrowser(ua, 'MacIntel', 5)

    expect(result.platform).toBe('ios')
    expect(result.browser).toBe('safari')
    expect(result.isIOS).toBe(true)
    expect(result.supportsNativePrompt).toBe(false)
  })

  it('detects Chrome on Windows desktop correctly', () => {
    const ua =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36'
    const result = detectDeviceAndBrowser(ua, 'Win32', 0)

    expect(result.platform).toBe('windows')
    expect(result.browser).toBe('chrome')
    expect(result.isMobile).toBe(false)
    expect(result.isDesktop).toBe(true)
    expect(result.supportsNativePrompt).toBe(true)
    expect(result.canInstallPwa).toBe(true)
  })

  it('detects Microsoft Edge on Windows correctly', () => {
    const ua =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36 Edg/123.0.0.0'
    const result = detectDeviceAndBrowser(ua, 'Win32', 0)

    expect(result.platform).toBe('windows')
    expect(result.browser).toBe('edge')
    expect(result.isDesktop).toBe(true)
    expect(result.supportsNativePrompt).toBe(true)
  })

  it('detects Chrome on Android mobile correctly', () => {
    const ua =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Mobile Safari/537.36'
    const result = detectDeviceAndBrowser(ua, 'Linux armv8l', 5)

    expect(result.platform).toBe('android')
    expect(result.browser).toBe('chrome')
    expect(result.isMobile).toBe(true)
    expect(result.isDesktop).toBe(false)
    expect(result.supportsNativePrompt).toBe(true)
  })

  it('detects Firefox on Desktop correctly and flags absence of native desktop PWA install', () => {
    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:124.0) Gecko/20100101 Firefox/124.0'
    const result = detectDeviceAndBrowser(ua, 'Win32', 0)

    expect(result.platform).toBe('windows')
    expect(result.browser).toBe('firefox')
    expect(result.isDesktop).toBe(true)
    expect(result.supportsNativePrompt).toBe(false)
    expect(result.canInstallPwa).toBe(false)
  })

  it('detects Chrome on macOS desktop correctly', () => {
    const ua =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    const result = detectDeviceAndBrowser(ua, 'MacIntel', 0)

    expect(result.platform).toBe('mac')
    expect(result.browser).toBe('chrome')
    expect(result.isDesktop).toBe(true)
    expect(result.isIOS).toBe(false)
    expect(result.supportsNativePrompt).toBe(true)
  })
})
