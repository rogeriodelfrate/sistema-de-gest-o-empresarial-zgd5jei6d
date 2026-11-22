// pocketbase/hooks/collection_fiscal_nota_envios.js
// Coleção fiscal_nota_envios: registro de prova de cada envio de nota
// (canal, destinatário, sucesso/erro, timestamp). Criada por migration.
migrate(
  (db) => {
    const collection = new Collection({
      name: 'fiscal_nota_envios',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'invoice_id', type: 'text', required: true },
        { name: 'numero_fatura', type: 'text' },
        { name: 'numero_provedor', type: 'text' },
        { name: 'tipo_nota', type: 'select', values: ['servico', 'produto'] },
        { name: 'canal', type: 'select', values: ['email', 'whatsapp'], required: true },
        { name: 'destinatario', type: 'text', required: true },
        { name: 'nome_arquivo', type: 'text' },
        { name: 'tamanho_pdf', type: 'number' },
        { name: 'sucesso', type: 'bool', required: true },
        { name: 'erro', type: 'text' },
        { name: 'enviado_por', type: 'text' },
      ],
    })
    db.save(collection)
  },
  (db) => {
    const collection = db.findCollectionByNameOrId('fiscal_nota_envios')
    db.delete(collection)
  },
)
