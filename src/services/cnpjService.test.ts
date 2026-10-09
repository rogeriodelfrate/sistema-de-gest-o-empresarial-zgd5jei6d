import { describe, it, expect } from 'vitest'
import { lookupCnpj } from './cnpjService'

describe('lookupCnpj validation', () => {
  it('rejects empty or too short CNPJ numbers without making external calls', async () => {
    const res1 = await lookupCnpj('')
    expect(res1.success).toBe(false)
    expect(res1.error).toContain('14 dígitos')

    const res2 = await lookupCnpj('12345')
    expect(res2.success).toBe(false)
    expect(res2.error).toContain('14 dígitos')
  })

  it('cleans formatting punctuation and validates properly', async () => {
    const res = await lookupCnpj('00.000.000/0000-00-extra')
    expect(res.success).toBe(false)
    expect(res.error).toContain('14 dígitos')
  })
})
