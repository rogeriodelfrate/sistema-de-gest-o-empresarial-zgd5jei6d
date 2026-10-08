import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  saveProposalVersionSnapshot,
  listProposalVersions,
  getProposalVersionById,
  restoreProposalVersion,
  archiveOldAndAdvanceNewVersion,
  createProposalVariationEndpoint,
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
          update: vi.fn(), // Nunca deve ser chamado!
        },
      }

      vi.spyOn(pb, 'collection').mockImplementation((colName: string) => {
        return pbCollectionsMap[colName]
      })

      // Chamada sem edições na tela (newEnvironments vazio)
      const result = await archiveOldAndAdvanceNewVersion({
        proposalId: 'prop-original-1',
        proposalNumber: '262/26',
        currentVersion: '1.0',
        nextVersion: '1.1',
        oldProposalData: {
          cliente: 'cust-1',
          descricao: 'TAG Veicular',
          valor: 1200,
          orcamento_origem: 'quote-orig-1',
        },
        oldItems: [],
        oldTotalValue: 1200,
        newFormData: {
          cliente: 'cust-1',
          descricao: 'TAG Veicular',
        },
        newEnvironments: [], // Sem edições
        newTotalGeral: 0,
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
      expect(result.archivedVersion).toBe('1.0')
      expect(result.newVersion).toBe('1.1')
    })

    it('(b) Nova Variação com edições parciais → itens da tela prevalecem', async () => {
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

    it('(c) falha de cópia → erro propagado visível, nada sobrescrito', async () => {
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
          getFullList: vi.fn().mockResolvedValue([]),
        },
        quotes: {
          create: vi.fn().mockResolvedValue({ id: 'quote-fail' }),
          delete: vi.fn().mockResolvedValue({}),
          getOne: vi.fn().mockResolvedValue({ id: 'quote-orig' }),
          getFullList: vi.fn().mockResolvedValue([]),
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
          update: vi.fn(), // Nunca pode ser chamado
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

  describe('createProposalVariationEndpoint', () => {
    it('calls pb.send with correct path and method without touching original record', async () => {
      const pbSendMock = vi.spyOn(pb, 'send').mockResolvedValue({
        ok: true,
        message: 'Variação criada',
        proposal: {
          id: 'prop-new-var',
          numero: '392/26',
          versao: '1.1',
          orcamento_origem: 'quote-new-var',
        },
        next_version: '1.1',
        original_version: '1.0',
        items_copied: 5,
      })

      const res = await createProposalVariationEndpoint('prop-orig-123')

      expect(pbSendMock).toHaveBeenCalledWith('/backend/v1/rd/propostas/prop-orig-123/variacao', {
        method: 'POST',
      })
      expect(res.ok).toBe(true)
      expect(res.proposal.id).toBe('prop-new-var')
      expect(res.next_version).toBe('1.1')
    })

    it('throws error when proposalId is empty', async () => {
      await expect(createProposalVariationEndpoint('')).rejects.toThrow(
        'ID da proposta é obrigatório para gerar variação.',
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
