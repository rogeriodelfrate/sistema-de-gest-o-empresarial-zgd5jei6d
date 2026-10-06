import { describe, it, expect } from 'vitest'
import {
  incrementVersion,
  formatProposalCode,
  extractProposalNumber,
} from './proposalNumberService'

describe('proposalNumberService', () => {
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
    it('should return number alone when version is 1.0 or empty', () => {
      expect(formatProposalCode('PRP-001', '1.0')).toBe('PRP-001')
      expect(formatProposalCode('PRP-001', '')).toBe('PRP-001')
      expect(formatProposalCode('PRP-001', null)).toBe('PRP-001')
    })

    it('should format correctly when version is 1.1 or higher', () => {
      expect(formatProposalCode('PRP-001', '1.1')).toBe('PRP-001 · ver 1.1')
      expect(formatProposalCode('PRO-124', '1.2')).toBe('PRO-124 · ver 1.2')
    })
  })

  describe('extractProposalNumber', () => {
    it('should extract integer correctly from various formats', () => {
      expect(extractProposalNumber('PRP-001')).toBe(1)
      expect(extractProposalNumber('PRO-124')).toBe(124)
      expect(extractProposalNumber('130')).toBe(130)
      expect(extractProposalNumber('PROP-050')).toBe(50)
      expect(extractProposalNumber('')).toBe(0)
      expect(extractProposalNumber(null)).toBe(0)
    })
  })
})
