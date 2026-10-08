import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  incrementVersion,
  formatProposalCode,
  parseProposalNumber,
  extractProposalNumber,
  formatProposalNumber,
  formatProposalNumberDisplay,
  calculateNextProposalNumber,
  getNextProposalNumber,
  checkProposalNumberConflict,
  getCurrentYearSuffix,
} from './proposalNumberService'
import pb from '@/lib/pocketbase/client'

describe('proposalNumberService', () => {
  describe('getCurrentYearSuffix', () => {
    it('should return two-digit year', () => {
      expect(getCurrentYearSuffix(new Date('2026-05-10T12:00:00Z'))).toBe('26')
      expect(getCurrentYearSuffix(new Date('2027-01-01T00:00:00Z'))).toBe('27')
      expect(getCurrentYearSuffix(new Date('2030-12-31T23:59:59Z'))).toBe('30')
    })
  })

  describe('incrementVersion', () => {
    it('should increment 1.0 to 1.1', () => {
      expect(incrementVersion('1.0')).toBe('1.1')
    })

    it('should increment 1.1 to 1.2', () => {
      expect(incrementVersion('1.1')).toBe('1.2')
    })

    it('should handle version with prefix "ver 1.0"', () => {
      expect(incrementVersion('ver 1.0')).toBe('1.1')
      expect(incrementVersion('v1.2')).toBe('1.3')
    })

    it('should fallback to 1.1 on null/empty/undefined', () => {
      expect(incrementVersion(null)).toBe('1.1')
      expect(incrementVersion(undefined)).toBe('1.1')
      expect(incrementVersion('')).toBe('1.1')
    })

    it('should handle major-only version like "1" or "2"', () => {
      expect(incrementVersion('1')).toBe('1.2')
    })
  })

  describe('formatProposalCode', () => {
    it('should return number with year suffix when version is 1.0 or empty', () => {
      expect(formatProposalCode('PRP-001/26', '1.0')).toBe('PRP-001/26')
      expect(formatProposalCode('001/27', '')).toBe('001/27')
      expect(formatProposalCode('PRP-258/26', null)).toBe('PRP-258/26')
    })

    it('should format legacy numbers appending year suffix', () => {
      const year = getCurrentYearSuffix()
      expect(formatProposalCode('PRP-001', '1.0')).toBe(`PRP-001/${year}`)
      expect(formatProposalCode('392', '1.0')).toBe(`392/${year}`)
    })

    it('should format correctly when version is 1.1 or higher', () => {
      expect(formatProposalCode('PRP-001/26', '1.1')).toBe('PRP-001/26 · ver 1.1')
      expect(formatProposalCode('PRO-124/26', '1.2')).toBe('PRO-124/26 · ver 1.2')
      expect(formatProposalCode('001/27', '1.1')).toBe('001/27 · ver 1.1')
    })
  })

  describe('parseProposalNumber', () => {
    it('should parse NNN/AA format with and without prefix', () => {
      expect(parseProposalNumber('001/27')).toEqual({
        raw: '001/27',
        prefix: '',
        seq: 1,
        year: 27,
        yearSuffix: '27',
        hasYearSuffix: true,
      })

      expect(parseProposalNumber('392/26')).toEqual({
        raw: '392/26',
        prefix: '',
        seq: 392,
        year: 26,
        yearSuffix: '26',
        hasYearSuffix: true,
      })

      expect(parseProposalNumber('PRP-258/26')).toEqual({
        raw: 'PRP-258/26',
        prefix: 'PRP',
        seq: 258,
        year: 26,
        yearSuffix: '26',
        hasYearSuffix: true,
      })

      expect(parseProposalNumber('PRO-124/26')).toEqual({
        raw: 'PRO-124/26',
        prefix: 'PRO',
        seq: 124,
        year: 26,
        yearSuffix: '26',
        hasYearSuffix: true,
      })
    })

    it('should tolerate legacy formats without year suffix using defaultYear', () => {
      expect(parseProposalNumber('PRP-001', 26)).toEqual({
        raw: 'PRP-001',
        prefix: 'PRP',
        seq: 1,
        year: 26,
        yearSuffix: '26',
        hasYearSuffix: false,
      })

      expect(parseProposalNumber('130', 26)).toEqual({
        raw: '130',
        prefix: '',
        seq: 130,
        year: 26,
        yearSuffix: '26',
        hasYearSuffix: false,
      })
    })

    it('should return null for empty or invalid input', () => {
      expect(parseProposalNumber('')).toBeNull()
      expect(parseProposalNumber(null)).toBeNull()
      expect(parseProposalNumber(undefined)).toBeNull()
    })
  })

  describe('formatProposalNumberDisplay', () => {
    it('should return numbers already with slash as-is', () => {
      expect(formatProposalNumberDisplay('001/26', '26')).toBe('001/26')
      expect(formatProposalNumberDisplay('PRP-258/26', '26')).toBe('PRP-258/26')
      expect(formatProposalNumberDisplay('000259/26', '26')).toBe('000259/26')
    })

    it('should append fallback year suffix to legacy numbers without slash', () => {
      expect(formatProposalNumberDisplay('PRP-000000260', '26')).toBe('PRP-000000260/26')
      expect(formatProposalNumberDisplay('392', '26')).toBe('392/26')
      expect(formatProposalNumberDisplay('PRP-001', '26')).toBe('PRP-001/26')
    })

    it('should return 001/AA on empty or null', () => {
      expect(formatProposalNumberDisplay('', '26')).toBe('001/26')
      expect(formatProposalNumberDisplay(null, '26')).toBe('001/26')
    })
  })

  describe('extractProposalNumber', () => {
    it('should extract integer correctly from various formats', () => {
      expect(extractProposalNumber('PRP-001/26')).toBe(1)
      expect(extractProposalNumber('PRO-124/26')).toBe(124)
      expect(extractProposalNumber('392/26')).toBe(392)
      expect(extractProposalNumber('001/27')).toBe(1)
      expect(extractProposalNumber('PRP-001')).toBe(1)
      expect(extractProposalNumber('130')).toBe(130)
      expect(extractProposalNumber('')).toBe(0)
      expect(extractProposalNumber(null)).toBe(0)
    })
  })

  describe('calculateNextProposalNumber', () => {
    const date2026 = new Date('2026-10-07T12:00:00Z')
    const date2027 = new Date('2027-01-01T10:00:00Z')

    it('should reset counter to 001/27 when changing to year 2027 with no 2027 proposals', () => {
      const existing = ['PRP-258/26', 'PRP-000259/26', 'PRP-000000260']
      const next2027 = calculateNextProposalNumber(existing, { referenceDate: date2027 })
      expect(next2027).toBe('001/27')
    })

    it('should increment within the current year 2026', () => {
      const existing = ['258/26', '259/26', '260']
      const next2026 = calculateNextProposalNumber(existing, { referenceDate: date2026 })
      expect(next2026).toBe('261/26')
    })

    it('should return 001/26 if database has no proposals for 2026', () => {
      expect(calculateNextProposalNumber([], { referenceDate: date2026 })).toBe('001/26')
    })

    it('should ignore proposals from past years when in 2027', () => {
      const existing = ['001/26', '002/26', '999/26']
      expect(calculateNextProposalNumber(existing, { referenceDate: date2027 })).toBe('001/27')

      const existing2027 = ['001/26', '999/26', '001/27', '002/27']
      expect(calculateNextProposalNumber(existing2027, { referenceDate: date2027 })).toBe('003/27')
    })

    it('treats legacy numbers without slash as current year', () => {
      expect(calculateNextProposalNumber(['PRO-392'], { referenceDate: date2026 })).toBe('393/26')
      expect(calculateNextProposalNumber(['PRO-392'], { referenceDate: date2027 })).toBe('393/27')
    })
  })

  describe('getNextProposalNumber & year reset', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('should calculate next number within the same year based on highest used', async () => {
      const getFullListMock = vi.fn().mockResolvedValue([
        { numero: 'PRP-258/26' },
        { numero: 'PRP-000259/26' },
        { numero: 'PRP-001/25' }, // outro ano anterior
      ])
      vi.spyOn(pb, 'collection').mockReturnValue({
        getFullList: getFullListMock,
      } as any)

      const next = await getNextProposalNumber('', '26')
      expect(getFullListMock).toHaveBeenCalledWith(
        expect.objectContaining({
          filter: 'status != "Descartada"',
        }),
      )
      // Maior de 2026 é 259 -> próximo é 260
      expect(next).toBe('260/26')
    })

    it('should ignore discarded proposals when filtering in getNextProposalNumber', async () => {
      const getFullListMock = vi.fn().mockImplementation((options: any) => {
        // Simular comportamento de filtro do PocketBase: status != "Descartada"
        const all = [
          { numero: '258/26', status: 'Enviada' },
          { numero: '259/26', status: 'Descartada' },
        ]
        const filtered = options?.filter?.includes('status != "Descartada"')
          ? all.filter((p) => p.status !== 'Descartada')
          : all
        return Promise.resolve(filtered)
      })

      vi.spyOn(pb, 'collection').mockReturnValue({
        getFullList: getFullListMock,
      } as any)

      // Com a 259 descartada ignorada pelo filtro, o maior ativo é 258 -> próximo deve ser 259
      const next = await getNextProposalNumber('', '26')
      expect(next).toBe('259/26')
    })

    it('should reset sequence to 001/27 when turning year to 2027', async () => {
      vi.spyOn(pb, 'collection').mockReturnValue({
        getFullList: vi
          .fn()
          .mockResolvedValue([
            { numero: 'PRP-258/26' },
            { numero: 'PRP-259/26' },
            { numero: '392/26' },
          ]),
      } as any)

      // Testando explicitamente o ano 27
      const next27 = await getNextProposalNumber('', '27')
      expect(next27).toBe('001/27')
    })

    it('should continue from manually edited higher number in the same year', async () => {
      vi.spyOn(pb, 'collection').mockReturnValue({
        getFullList: vi.fn().mockResolvedValue([
          { numero: '001/26' },
          { numero: '392/26' }, // usuário editou para 392
        ]),
      } as any)

      const next = await getNextProposalNumber('', '26')
      expect(next).toBe('393/26')
    })
  })

  describe('checkProposalNumberConflict', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('should detect duplicate in the same year', async () => {
      vi.spyOn(pb, 'collection').mockReturnValue({
        getFullList: vi.fn().mockResolvedValue([{ id: '1', numero: '258/26' }]),
      } as any)

      const conflict = await checkProposalNumberConflict('258/26')
      expect(conflict).toBe(true)
    })

    it('should not conflict with same sequence in a different year', async () => {
      vi.spyOn(pb, 'collection').mockReturnValue({
        getFullList: vi.fn().mockResolvedValue([{ id: '1', numero: '001/26' }]),
      } as any)

      // 001/27 não conflita com 001/26
      const conflict = await checkProposalNumberConflict(
        '001/27',
        undefined,
        new Date('2027-01-01'),
      )
      expect(conflict).toBe(false)
    })
  })
})
