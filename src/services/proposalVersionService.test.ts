import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  saveProposalVersionSnapshot,
  listProposalVersions,
  getProposalVersionById,
  restoreProposalVersion,
  createProposalVariation,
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

  describe('createProposalVariation (SDK 100% no cliente)', () => {
    it('(a) Nova Variação sem edições → nova proposta criada via create com itens copiados do banco e valores recalculados, original intacta com ID próprio', async () => {
      const dbOrigItems = [
        {
          id: 'item-db-1',
          ambiente: 'Entrada',
          grupo_nome: 'CFTV',
          sistema_nome: 'CFTV',
          produto: 'prod-cam-1',
          nome_item: 'Câmera Bullet HD',
          quantidade: 4,
          preco_unitario: 300,
          desconto_percentual: 0,
          subtotal: 1200,
          tipo_item: 'produto',
        },
      ]

      const createdQuote = { id: 'quote-auto-2', numero: '262/26', versao: '1.1' }
      const createdProposal = {
        id: 'prop-sibling-2',
        numero: '262/26',
        versao: '1.1',
        valor: 1200,
        status: 'Rascunho',
      }

      const pbCollectionsMap: Record<string, any> = {
        proposal_versions: {
          getFirstListItem: vi.fn().mockRejectedValue(new Error('Not found')),
          create: vi.fn().mockResolvedValue({ id: 'snapshot-rec-auto' }),
          getFullList: vi.fn().mockResolvedValue([]),
        },
        quotes: {
          create: vi.fn().mockResolvedValue(createdQuote),
          getOne: vi.fn().mockResolvedValue({ id: 'quote-orig-1', cliente: 'cust-1' }),
          getFullList: vi.fn().mockResolvedValue([]),
        },
        quote_items: {
          create: vi
            .fn()
            .mockImplementation((p) => Promise.resolve({ id: 'qi-' + Math.random(), ...p })),
          getFullList: vi.fn().mockResolvedValue(dbOrigItems),
        },
        proposals: {
          create: vi.fn().mockResolvedValue(createdProposal),
          getOne: vi.fn().mockResolvedValue({
            id: 'prop-original-1',
            numero: '262/26',
            versao: '1.0',
            cliente: 'cust-1',
            orcamento_origem: 'quote-orig-1',
            valor: 1200,
          }),
          getFullList: vi.fn().mockResolvedValue([]),
          update: vi.fn(), // Nunca deve ser chamado!
        },
      }

      vi.spyOn(pb, 'collection').mockImplementation((colName: string) => {
        return pbCollectionsMap[colName]
      })

      const result = await createProposalVariation({
        sourceProposalId: 'prop-original-1',
        nextVersion: '1.1',
        userId: 'user-1',
      })

      // Proposta original NUNCA deve sofrer update destrutivo
      expect(pbCollectionsMap.proposals.update).not.toHaveBeenCalled()

      // Nova proposta deve ser criada via create autônomo
      expect(pbCollectionsMap.proposals.create).toHaveBeenCalledTimes(1)
      expect(pbCollectionsMap.proposals.create).toHaveBeenCalledWith(
        expect.objectContaining({
          numero: '262/26',
          versao: '1.1',
          proposta_pai: 'prop-original-1',
          orcamento_origem: 'quote-auto-2',
          valor: 1200,
        }),
        expect.any(Object),
      )

      // Itens criados a partir do banco original
      expect(pbCollectionsMap.quote_items.create).toHaveBeenCalledWith(
        expect.objectContaining({
          orcamento: 'quote-auto-2',
          nome_item: 'Câmera Bullet HD',
          subtotal: 1200,
        }),
      )

      expect(result.proposal.id).toBe('prop-sibling-2')
      expect(result.originalVersion).toBe('1.0')
      expect(result.nextVersion).toBe('1.1')
      expect(result.itemsCount).toBe(1)
      expect(result.totalValue).toBe(1200)
    })

    it('(b) Nova Variação com edições parciais na tela → itens da tela prevalecem', async () => {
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
            valor: 2000,
          }),
          getFullList: vi.fn().mockResolvedValue([]),
          update: vi.fn(),
        },
      }

      vi.spyOn(pb, 'collection').mockImplementation((colName: string) => {
        return pbCollectionsMap[colName]
      })

      const result = await createProposalVariation({
        sourceProposalId: 'prop-orig-1',
        nextVersion: '1.1',
        userId: 'user-rogerio',
        customFormData: {
          descricao: 'Projeto CFTV Variação 1.1',
          data: '2026-10-08',
          validade: '2026-10-23',
          status: 'Rascunho',
        },
        customEnvironments: [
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
        customTotalGeral: 1000,
      })

      expect(result.originalVersion).toBe('1.0')
      expect(result.nextVersion).toBe('1.1')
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
      expect(pbCollectionsMap.proposals.update).not.toHaveBeenCalled()
    })

    it('(b2) Nova Variação com itens diretos no ambiente (sem sistema obrigatório) → itens diretos clonados com sistema_id vazio e grupo Geral', async () => {
      const createdQuote = { id: 'quote-direct-1', numero: '280/26', versao: '1.1' }
      const createdProposal = {
        id: 'prop-direct-1',
        numero: '280/26',
        versao: '1.1',
        valor: 450,
        status: 'Rascunho',
      }

      const pbCollectionsMap: Record<string, any> = {
        proposal_versions: {
          getFirstListItem: vi.fn().mockRejectedValue(new Error('Not found')),
          create: vi.fn().mockResolvedValue({ id: 'snapshot-direct' }),
        },
        quotes: {
          create: vi.fn().mockResolvedValue(createdQuote),
          getOne: vi.fn().mockResolvedValue({ id: 'quote-orig-d', cliente: 'cust-d' }),
        },
        quote_items: {
          create: vi.fn().mockImplementation((p) => Promise.resolve({ id: 'qi-d', ...p })),
          getFullList: vi.fn().mockResolvedValue([]),
        },
        proposals: {
          create: vi.fn().mockResolvedValue(createdProposal),
          getOne: vi.fn().mockResolvedValue({
            id: 'prop-orig-d',
            numero: '280/26',
            versao: '1.0',
            cliente: 'cust-d',
            orcamento_origem: 'quote-orig-d',
            valor: 450,
          }),
          getFullList: vi.fn().mockResolvedValue([]),
          update: vi.fn(),
        },
      }

      vi.spyOn(pb, 'collection').mockImplementation((colName: string) => {
        return pbCollectionsMap[colName]
      })

      const result = await createProposalVariation({
        sourceProposalId: 'prop-orig-d',
        nextVersion: '1.1',
        userId: 'user-direct',
        customFormData: {
          descricao: 'Projeto com Item Direto sem sistema',
          status: 'Rascunho',
        },
        customEnvironments: [
          {
            nome: 'Garagem Subsolo',
            systems: [],
            directItems: [
              {
                nome: 'Luminária Emergência LED',
                quantidade: 3,
                preco: 150,
                desconto: 0,
                subtotal: 450,
                tipo: 'produto',
                sistema_id: '',
                sistema_nome: '',
              },
            ],
          },
        ],
        customTotalGeral: 450,
      })

      expect(result.proposal.id).toBe('prop-direct-1')
      expect(pbCollectionsMap.quote_items.create).toHaveBeenCalledWith(
        expect.objectContaining({
          orcamento: 'quote-direct-1',
          ambiente: 'Garagem Subsolo',
          nome_item: 'Luminária Emergência LED',
          sistema_id: null,
          sistema_nome: '',
          grupo_nome: 'Geral',
          subtotal: 450,
        }),
      )
    })

    it('(c) falha de cópia quando itens vêm vazios e original tinha itens → aborta com erro claro', async () => {
      const pbCollectionsMap: Record<string, any> = {
        proposal_versions: {
          getFirstListItem: vi.fn().mockRejectedValue(new Error('Not found')),
          create: vi.fn().mockResolvedValue({ id: 'snapshot-rec' }),
          getFullList: vi.fn().mockResolvedValue([]),
        },
        quotes: {
          create: vi.fn().mockResolvedValue({ id: 'quote-fail' }),
          delete: vi.fn().mockResolvedValue({}),
          getOne: vi.fn().mockResolvedValue({ id: 'quote-orig' }),
          getFullList: vi.fn().mockResolvedValue([]),
        },
        quote_items: {
          // Simulamos que a busca dos itens da quote falha
          getFullList: vi.fn().mockRejectedValue(new Error('Quote items error')),
          create: vi.fn(),
        },
        proposals: {
          getOne: vi.fn().mockResolvedValue({
            id: 'prop-orig',
            numero: '300/26',
            valor: 500, // tinha valor
            orcamento_origem: 'quote-orig',
          }),
          getFullList: vi.fn().mockResolvedValue([]),
          update: vi.fn(), // Nunca pode ser chamado
        },
      }

      vi.spyOn(pb, 'collection').mockImplementation((colName: string) => {
        return pbCollectionsMap[colName]
      })

      await expect(
        createProposalVariation({
          sourceProposalId: 'prop-orig',
          nextVersion: '1.1',
        }),
      ).rejects.toThrow('Não foi possível copiar os itens da versão anterior')

      // Garantir que a proposta original jamais foi alterada/sobrescrita
      expect(pbCollectionsMap.proposals.update).not.toHaveBeenCalled()
    })
  })

  describe('restoreProposalVersion', () => {
    it('creates a new autonomous proposal and quote without patching the current proposal', async () => {
      const currentProposal: any = {
        id: 'prop-current-id',
        numero: '262/26',
        versao: '1.2',
        cliente: 'cust-1',
        descricao: 'TAG Veicular',
        valor: 5000,
        historico_versoes: [],
      }

      const sourceVersionRecord: any = {
        id: 'ver-rec-1',
        versao: '1.0',
        valor_total: 3000,
        snapshot_proposta: {
          cliente: 'cust-1',
          descricao: 'TAG Veicular v1.0',
          valor: 3000,
        },
        snapshot_itens: [
          {
            nome_item: 'Antena UHF v1',
            quantidade: 2,
            preco_unitario: 1500,
            subtotal: 3000,
          },
        ],
      }

      const createdQuote = { id: 'quote-restored-new', numero: '262/26', versao: '1.3' }
      const createdProposal = {
        id: 'prop-restored-new',
        numero: '262/26',
        versao: '1.3',
        valor: 3000,
      }

      const pbCollectionsMap: Record<string, any> = {
        proposals: {
          create: vi.fn().mockResolvedValue(createdProposal),
          update: vi.fn(), // NUNCA deve ser chamado
          getFullList: vi
            .fn()
            .mockResolvedValue([{ id: 'prop-current-id', numero: '262/26', versao: '1.2' }]),
        },
        quotes: {
          create: vi.fn().mockResolvedValue(createdQuote),
          update: vi.fn(), // NUNCA deve ser chamado
        },
        quote_items: {
          create: vi
            .fn()
            .mockImplementation((p) => Promise.resolve({ id: 'qi-' + Math.random(), ...p })),
        },
        proposal_versions: {
          getFirstListItem: vi.fn().mockRejectedValue(new Error('Not found')),
          create: vi.fn().mockResolvedValue({ id: 'snap-new' }),
        },
      }

      vi.spyOn(pb, 'collection').mockImplementation((colName: string) => {
        return pbCollectionsMap[colName]
      })

      const res = await restoreProposalVersion({
        currentProposal,
        sourceVersionRecord,
        userId: 'user-restore',
        userName: 'Admin',
      })

      // Proposta e Quote atuais NÃO sofrem update
      expect(pbCollectionsMap.proposals.update).not.toHaveBeenCalled()
      expect(pbCollectionsMap.quotes.update).not.toHaveBeenCalled()

      // Nova proposta e quote são criadas
      expect(pbCollectionsMap.proposals.create).toHaveBeenCalledTimes(1)
      expect(pbCollectionsMap.quotes.create).toHaveBeenCalledTimes(1)

      expect(pbCollectionsMap.proposals.create).toHaveBeenCalledWith(
        expect.objectContaining({
          numero: '262/26',
          versao: '1.3',
          proposta_pai: 'prop-current-id',
          orcamento_origem: 'quote-restored-new',
          valor: 3000,
        }),
        expect.any(Object),
      )

      expect(res.newProposal.id).toBe('prop-restored-new')
      expect(res.newVersion).toBe('1.3')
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
