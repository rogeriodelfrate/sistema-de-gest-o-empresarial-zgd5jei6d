import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  saveProposalVersionSnapshot,
  listProposalVersions,
  getProposalVersionById,
  restoreProposalVersion,
  archiveOldAndAdvanceNewVersion,
  discardProposalVersion,
  listSiblingProposalVersions,
} from './proposalVersionService'
import pb from '@/lib/pocketbase/client'

describe('proposalVersionService', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('saveProposalVersionSnapshot', () => {
    it('creates new snapshot record if one does not exist for this proposal and version', async () => {
      const getFirstListItemMock = vi.fn().mockRejectedValue(new Error('Not found'))
      const createMock = vi.fn().mockResolvedValue({
        id: 'snapshot-1',
        proposta: 'prop-1',
        versao: '1.0',
        numero: '001/26',
      })

      vi.spyOn(pb, 'collection').mockReturnValue({
        getFirstListItem: getFirstListItemMock,
        create: createMock,
      } as any)

      const result = await saveProposalVersionSnapshot({
        proposalId: 'prop-1',
        version: '1.0',
        proposalNumber: '001/26',
        proposalData: { valor: 1000 },
        items: [{ nome: 'Item 1' }],
        totalValue: 1000,
        userId: 'user-1',
      })

      expect(getFirstListItemMock).toHaveBeenCalledWith('proposta = "prop-1" && versao = "1.0"')
      expect(createMock).toHaveBeenCalled()
      expect(result.id).toBe('snapshot-1')
    })

    it('updates snapshot record if one already exists for this proposal and version', async () => {
      const getFirstListItemMock = vi.fn().mockResolvedValue({ id: 'existing-snapshot-id' })
      const updateMock = vi.fn().mockResolvedValue({
        id: 'existing-snapshot-id',
        proposta: 'prop-1',
        versao: '1.0',
        numero: '001/26',
      })

      vi.spyOn(pb, 'collection').mockReturnValue({
        getFirstListItem: getFirstListItemMock,
        update: updateMock,
      } as any)

      const result = await saveProposalVersionSnapshot({
        proposalId: 'prop-1',
        version: '1.0',
        proposalNumber: '001/26',
        proposalData: { valor: 1200 },
        items: [{ nome: 'Item 1 Atualizado' }],
        totalValue: 1200,
      })

      expect(updateMock).toHaveBeenCalledWith(
        'existing-snapshot-id',
        expect.objectContaining({
          versao: '1.0',
          numero: '001/26',
          valor_total: 1200,
        }),
      )
      expect(result.id).toBe('existing-snapshot-id')
    })
  })

  describe('archiveOldAndAdvanceNewVersion', () => {
    it('keeps original proposal intact and creates independent new proposal and quote', async () => {
      const createdQuote = { id: 'quote-new-123', numero: '260/26', versao: '1.1' }
      const createdItem = { id: 'qi-1' }
      const createdProposal = {
        id: 'prop-new-456',
        numero: '260/26',
        versao: '1.1',
        valor: 2500,
        status: 'Rascunho',
      }

      const pbCollectionsMap: Record<string, any> = {
        proposal_versions: {
          getFirstListItem: vi.fn().mockRejectedValue(new Error('Not found')),
          create: vi.fn().mockResolvedValue({ id: 'snapshot-rec' }),
        },
        quotes: {
          create: vi.fn().mockResolvedValue(createdQuote),
        },
        quote_items: {
          create: vi.fn().mockResolvedValue(createdItem),
        },
        proposals: {
          create: vi.fn().mockResolvedValue(createdProposal),
        },
      }

      vi.spyOn(pb, 'collection').mockImplementation((colName: string) => {
        return (
          pbCollectionsMap[colName] || {
            create: vi.fn().mockResolvedValue({}),
          }
        )
      })

      const result = await archiveOldAndAdvanceNewVersion({
        proposalId: 'prop-orig-1',
        proposalNumber: '260/26',
        currentVersion: '1.0',
        nextVersion: '1.1',
        oldProposalData: {
          cliente: 'cust-1',
          descricao: 'Projeto CFTV',
          valor: 2000,
        },
        oldItems: [{ nome: 'Câmera antiga' }],
        oldTotalValue: 2000,
        newFormData: {
          cliente: 'cust-1',
          descricao: 'Projeto CFTV Variação 1.1',
          data: '2026-10-08',
          validade: '2026-10-23',
          status: 'Rascunho',
        },
        newEnvironments: [
          {
            nome: 'Portaria',
            systems: [
              {
                sistemaNome: 'CFTV',
                items: [
                  {
                    nome: 'Câmera IP Nova',
                    quantidade: 2,
                    preco: 500,
                    desconto: 0,
                    subtotal: 1000,
                    tipo: 'produto',
                  },
                ],
              },
            ],
          },
        ],
        newTotalGeral: 2500,
        userId: 'user-rogerio',
      })

      expect(result.archivedVersion).toBe('1.0')
      expect(result.newVersion).toBe('1.1')
      expect(result.proposal.id).toBe('prop-new-456')
      expect(result.quoteId).toBe('quote-new-123')

      // Quotes: criada com numero mantido e nova versao
      expect(pbCollectionsMap.quotes.create).toHaveBeenCalledWith(
        expect.objectContaining({
          numero: '260/26',
          versao: '1.1',
          cliente: 'cust-1',
        }),
      )

      // Proposals: nova proposta autônoma criada com numero mantido e versao 1.1
      expect(pbCollectionsMap.proposals.create).toHaveBeenCalledWith(
        expect.objectContaining({
          numero: '260/26',
          versao: '1.1',
          proposta_pai: 'prop-orig-1',
          orcamento_origem: 'quote-new-123',
          valor: 2500,
        }),
        expect.any(Object),
      )
    })
  })

  describe('discardProposalVersion', () => {
    it('updates status to Descartada instead of deleting record', async () => {
      const updateMock = vi.fn().mockResolvedValue({
        id: 'prop-to-discard',
        status: 'Descartada',
      })

      vi.spyOn(pb, 'collection').mockReturnValue({
        update: updateMock,
      } as any)

      const result = await discardProposalVersion('prop-to-discard')
      expect(updateMock).toHaveBeenCalledWith('prop-to-discard', {
        status: 'Descartada',
      })
      expect(result.status).toBe('Descartada')
    })
  })

  describe('listSiblingProposalVersions', () => {
    it('queries proposals by number excluding Descartada by default', async () => {
      const getFullListMock = vi.fn().mockResolvedValue([
        { id: '1', numero: '262/26', versao: '1.1', status: 'Rascunho' },
        { id: '2', numero: '262/26', versao: '1.0', status: 'Rascunho' },
      ])

      vi.spyOn(pb, 'collection').mockReturnValue({
        getFullList: getFullListMock,
      } as any)

      const siblings = await listSiblingProposalVersions('262/26', false)
      expect(getFullListMock).toHaveBeenCalledWith(
        expect.objectContaining({
          filter: 'numero = "262/26" && status != "Descartada"',
          sort: '-created',
        }),
      )
      expect(siblings).toHaveLength(2)
    })

    it('queries proposals including Descartada when requested', async () => {
      const getFullListMock = vi.fn().mockResolvedValue([
        { id: '1', numero: '262/26', versao: '1.1', status: 'Rascunho' },
        { id: '2', numero: '262/26', versao: '1.0', status: 'Descartada' },
      ])

      vi.spyOn(pb, 'collection').mockReturnValue({
        getFullList: getFullListMock,
      } as any)

      const siblings = await listSiblingProposalVersions('262/26', true)
      expect(getFullListMock).toHaveBeenCalledWith(
        expect.objectContaining({
          filter: 'numero = "262/26"',
          sort: '-created',
        }),
      )
      expect(siblings).toHaveLength(2)
    })
  })
})
