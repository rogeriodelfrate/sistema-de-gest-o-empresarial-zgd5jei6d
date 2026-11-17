// pocketbase/migrations/1765800000022_add_misto_to_contracts_tipo.js
// v0.0.661 — Bug: "Erro ao salvar / Failed to create record." ao gravar contrato.
// Causa raiz: o formulário (ContractForm, recurso Contrato Misto v0.0.628) oferece o valor
// "Misto" no select tipo_contrato, mas o select da coleção contracts não possui esse valor
// — o PocketBase recusa o create/update com 400 genérico. Esta migration adiciona "Misto"
// aos valores permitidos do campo (estrutural, vale para todos os contratos).

migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('contracts')
    const field = collection.fields.getByName('tipo_contrato')
    if (!field.values.includes('Misto')) {
      field.values.push('Misto')
    }
    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('contracts')
    const field = collection.fields.getByName('tipo_contrato')
    field.values = field.values.filter((v) => v !== 'Misto')
    app.save(collection)
  },
)
