/// <reference path="../pb_data/types.d.ts" />
//
// Lançamento de Despesas em campo (módulo Operacional / Diário de Bordo).
// Cria a coleção `expense_entries` — despesas lançadas por funcionários em
// campo pelo celular. Reutiliza o motor de leitura de comprovantes da Fase 2
// (agente nativo 'leitor-comprovantes'): a foto do cupom/nota vai como
// image_url na mensagem multimodal e o JSON da leitura é cacheado em
// leitura_json (mesmo padrão de invoices.comprovante_leitura_json).
//
// Coleção própria (não reutiliza `expenses` do Financeiro: forma/modelo de
// dados diferente — aqui tem vínculo OS/Operacional/Administrativo/Outro,
// foto e cache de leitura; lá é despesa contábil administrativa).
migrate(
  (app) => {
    if (app.hasTable('expense_entries')) return

    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const soCol = app.findCollectionByNameOrId('service_orders')

    const col = new Collection({
      name: 'expense_entries',
      type: 'base',
      listRule: '@request.auth.id != ""',
      viewRule: '@request.auth.id != ""',
      createRule: '@request.auth.id != "" && @request.body.usuario = @request.auth.id',
      updateRule: '@request.auth.id != "" && usuario = @request.auth.id',
      deleteRule: null,
      fields: [
        {
          name: 'usuario',
          type: 'relation',
          required: true,
          collectionId: usersCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'categoria',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: [
            'Materiais',
            'Serviços',
            'Estacionamento',
            'Hospedagem',
            'Pedágio',
            'Refeição',
            'Reparos',
            'Táxi/Uber',
            'Frete',
            'Outros',
          ],
        },
        { name: 'descricao', type: 'text', required: true },
        { name: 'valor', type: 'number', required: true },
        { name: 'data', type: 'date', required: true },
        // vínculo: os_id | operacional | administrativo | outro
        {
          name: 'vinculo_tipo',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['os_id', 'operacional', 'administrativo', 'outro'],
        },
        {
          name: 'ordem_servico',
          type: 'relation',
          collectionId: soCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'vinculo_outro_texto', type: 'text' },
        // foto do cupom/nota (opcional) + cache da leitura do agente
        {
          name: 'comprovante_foto',
          type: 'file',
          maxSelect: 1,
          maxSize: 10485760,
          mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
        },
        { name: 'comprovante_leitura_json', type: 'text' },
        // status: lançada | conferida | aprovada | rejeitada
        {
          name: 'status',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['lancada', 'conferida', 'aprovada', 'rejeitada'],
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_expense_entries_usuario ON expense_entries (usuario)',
        'CREATE INDEX idx_expense_entries_data ON expense_entries (data)',
      ],
    })
    app.save(col)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('expense_entries')
      app.delete(col)
    } catch (_) {}
  },
)
