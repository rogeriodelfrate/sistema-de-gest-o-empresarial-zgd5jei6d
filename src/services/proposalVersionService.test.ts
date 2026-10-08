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
    it('uses form items and edited values when form has items', async () => {
      const createdQuote = { id: 'quote-new-123', numero: '260/26', versao: '1.1' }
      const createdItem = { id: 'qi-1' }
      const createdProposal = {
        id: 'prop-new-456',
        numero: '260/26',
        versao: '1.1',
        valor: 1000,
        status: 'Rascunho',
      }

      const pbCollectionsMap: Record<string, any> = {
        proposal_versions: {
          getFirstListItem: vi.fn().mockRejectedValue(new Error('Not found')),
          create: vi.fn().mockResolvedValue({ id: 'snapshot-rec' }),
        },
        quotes: {
          create: vi.fn().mockResolvedValue(createdQuote),
          getOne: vi.fn().mockResolvedValue({ id: 'quote-orig-1', cliente: 'cust-1' }),
        },
        quote_items: {
          create: vi.fn().mockResolvedValue(createdItem),
          getFullList: vi.fn().mockResolvedValue([]),
        },
        proposals: {
          create: vi.fn().mockResolvedValue(createdProposal),
          getOne: vi.fn().mockResolvedValue({
            id: 'prop-orig-1',
            numero: '260/26',
            versao: '1.0',
            cliente: 'cust-1',
            orcamento_origem: 'quote-orig-1',
          }),
        },
      }

      vi.spyOn(pb, 'collection').mockImplementation((colName: string) => {
        return (
          pbCollectionsMap[colName] || {
            create: vi.fn().mockResolvedValue({}),
            getOne: vi.fn().mockResolvedValue({}),
            getFullList: vi.fn().mockResolvedValue([]),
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
        oldItems: [{ nome: 'Câmera antiga', subtotal: 2000 }],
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
        newTotalGeral: 1000,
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

      // Proposals: nova proposta criada com o valor recalculado dos itens (1000)
      expect(pbCollectionsMap.proposals.create).toHaveBeenCalledWith(
        expect.objectContaining({
          numero: '260/26',
          versao: '1.1',
          proposta_pai: 'prop-orig-1',
          orcamento_origem: 'quote-new-123',
          valor: 1000,
        }),
        expect.any(Object),
      )
    })

    it('faithfully copies items from database if form environments state is empty', async () => {
      const dbOrigItems = [
        {
          id: 'item-db-1',
          ambiente: 'Estacionamento',
          grupo_nome: 'Controle de Acesso',
          sistema_nome: 'Controle de Acesso',
          produto: 'prod-123',
          nome_item: 'Antena RFID UHF',
          quantidade: 2,
          preco_unitario: 1500,
          desconto_percentual: 0,
          subtotal: 3000,
          tipo_item: 'produto',
        },
        {
          id: 'item-db-2',
          ambiente: 'Estacionamento',
          grupo_nome: 'Serviços',
          sistema_nome: 'Serviços',
          produto: 'serv-456',
          nome_item: 'Instalação e Configuração',
          quantidade: 1,
          preco_unitario: 800,
          desconto_percentual: 0,
          subtotal: 800,
          tipo_item: 'servico',
        },
      ]

      const createdQuote = { id: 'quote-new-999', numero: '262/26', versao: '1.2' }
      const createdProposal = {
        id: 'prop-new-999',
        numero: '262/26',
        versao: '1.2',
        valor: 3800,
        status: 'Rascunho',
      }

      const pbCollectionsMap: Record<string, any> = {
        proposal_versions: {
          getFirstListItem: vi.fn().mockRejectedValue(new Error('Not found')),
          create: vi.fn().mockResolvedValue({ id: 'snapshot-rec' }),
        },
        quotes: {
          create: vi.fn().mockResolvedValue(createdQuote),
          getOne: vi.fn().mockResolvedValue({
            id: 'quote-orig-db',
            cliente: 'cust-db',
            ambiente: 'Estacionamento',
          }),
        },
        quote_items: {
          create: vi
            .fn()
            .mockImplementation((payload) =>
              Promise.resolve({ id: 'qi-' + Math.random(), ...payload }),
            ),
          getFullList: vi.fn().mockResolvedValue(dbOrigItems),
        },
        proposals: {
          create: vi.fn().mockResolvedValue(createdProposal),
          getOne: vi.fn().mockResolvedValue({
            id: 'prop-orig-db',
            numero: '262/26',
            versao: '1.1',
            cliente: 'cust-db',
            descricao: 'Estacionamento TAG',
            valor: 3800,
            orcamento_origem: 'quote-orig-db',
          }),
        },
      }

      vi.spyOn(pb, 'collection').mockImplementation((colName: string) => {
        return pbCollectionsMap[colName]
      })

      // Form data enviado sem environments ou vazio (como ocorre se a tela ainda não carregou)
      const result = await archiveOldAndAdvanceNewVersion({
        proposalId: 'prop-orig-db',
        proposalNumber: '262/26',
        currentVersion: '1.1',
        nextVersion: '1.2',
        oldProposalData: {},
        oldItems: [],
        oldTotalValue: 0,
        newFormData: {
          cliente: 'cust-db',
        },
        newEnvironments: [], // Vazio!
        newTotalGeral: 0, // Vazio!
        userId: 'user-test',
      })

      expect(result.archivedVersion).toBe('1.1')
      expect(result.newVersion).toBe('1.2')
      expect(result.quoteId).toBe('quote-new-999')

      // Itens devem ter sido criados a partir do banco original
      expect(pbCollectionsMap.quote_items.create).toHaveBeenCalledTimes(2)
      expect(pbCollectionsMap.quote_items.create).toHaveBeenCalledWith(
        expect.objectContaining({
          orcamento: 'quote-new-999',
          nome_item: 'Antena RFID UHF',
          subtotal: 3000,
        }),
      )
      expect(pbCollectionsMap.quote_items.create).toHaveBeenCalledWith(
        expect.objectContaining({
          orcamento: 'quote-new-999',
          nome_item: 'Instalação e Configuração',
          subtotal: 800,
        }),
      )

      // Proposta criada com o valor recalculado do banco (3800), e nunca 0
      expect(pbCollectionsMap.proposals.create).toHaveBeenCalledWith(
        expect.objectContaining({
          numero: '262/26',
          versao: '1.2',
          valor: 3800,
          proposta_pai: 'prop-orig-db',
          orcamento_origem: 'quote-new-999',
        }),
        expect.any(Object),
      )
    })

    it('aborts and throws error if original proposal had items but new version failed to copy any item', async () => {
      const dbOrigItems = [
        {
          id: 'item-db-1',
          nome_item: 'Item existente',
          subtotal: 500,
        },
      ]

      const pbCollectionsMap: Record<string, any> = {
        proposal_versions: {
          getFirstListItem: vi.fn().mockRejectedValue(new Error('Not found')),
          create: vi.fn().mockResolvedValue({ id: 'snapshot-rec' }),
        },
        quotes: {
          create: vi.fn().mockResolvedValue({ id: 'quote-fail' }),
          delete: vi.fn().mockResolvedValue({}),
          getOne: vi.fn().mockResolvedValue({ id: 'quote-orig' }),
        },
        quote_items: {
          // Simulamos que a busca dos itens da quote falha e oldItems é vazio
          getFullList: vi.fn().mockRejectedValue(new Error('Quote items error')),
          create: vi.fn(),
        },
        proposals: {
          getOne: vi.fn().mockResolvedValue({
            id: 'prop-orig',
            numero: '300/26',
            orcamento_origem: 'quote-orig',
          }),
        },
      }

      vi.spyOn(pb, 'collection').mockImplementation((colName: string) => {
        return pbCollectionsMap[colName]
      })

      await expect(
        archiveOldAndAdvanceNewVersion({
          proposalId: 'prop-orig',
          proposalNumber: '300/26',
          currentVersion: '1.0',
          nextVersion: '1.1',
          oldProposalData: {},
          oldItems: dbOrigItems, // Versão original tinha itens
          oldTotalValue: 500,
          newFormData: {},
          newEnvironments: [], // mas novo form veio sem itens
          newTotalGeral: 0,
        }),
      ).rejects.toThrow('Não foi possível copiar os itens da versão anterior')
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
