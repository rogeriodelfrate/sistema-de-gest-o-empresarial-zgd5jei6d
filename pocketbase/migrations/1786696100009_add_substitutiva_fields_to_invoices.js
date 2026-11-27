// Migração 1786696100009 — Campos da NFS-e Substitutiva (Padrão Nacional, tpAtoDPS=4).
//
// A rota backend route_nfse_substitutiva.js (POST /backend/v1/fiscal/nfse/substitutiva,
// JÁ DEPLOYADA e intocada nesta rodada) grava nesta coleção:
//   - substitutiva: bool (nota emitida como substitutiva)
//   - substituindo_id: relation → invoices (nota ORIGINAL que está sendo substituída)
//   - substituida: bool (nota ORIGINAL já substituída)
//   - substituida_por_id: relation → invoices (nota SUBSTITUTA que a substituiu)
//   - chave_acesso_nfse: text (chave de acesso de 44 dígitos do DPS)
//   - numero_nfse: text (número da NFS-e no provedor)
//   - url_pdf_provedor: text (link do PDF no provedor)
//   - item_lista_servico: text (código LC 116 do item)
//   - tipo_retencao_iss: text (retenção de ISS)
//   - e usa nota_divisao = 'substitutiva' → opção adicionada ao select.
//
// Idempotente: só adiciona o que não existir.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('invoices')
    const fields = col.fields
    const names = []
    for (let i = 0; i < fields.length; i++) names.push(fields[i].name)

    function add(field) {
      if (!names.includes(field.name)) {
        col.fields.add(field)
        names.push(field.name)
      }
    }

    add(new BoolField({ name: 'substitutiva' }))
    add(
      new RelationField({
        name: 'substituindo_id',
        collectionId: col.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    )
    add(new BoolField({ name: 'substituida' }))
    add(
      new RelationField({
        name: 'substituida_por_id',
        collectionId: col.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    )
    add(new TextField({ name: 'chave_acesso_nfse' }))
    add(new TextField({ name: 'numero_nfse' }))
    add(new TextField({ name: 'url_pdf_provedor' }))
    add(new TextField({ name: 'item_lista_servico' }))
    add(new TextField({ name: 'tipo_retencao_iss' }))

    // nota_divisao ganha a opção 'substitutiva'
    const div = col.fields.getByName('nota_divisao')
    if (div && Array.isArray(div.values) && !div.values.includes('substitutiva')) {
      div.values.push('substitutiva')
    }

    col.addIndex('idx_invoices_substituindo_id', false, 'substituindo_id', '')
    col.addIndex('idx_invoices_substituida_por_id', false, 'substituida_por_id', '')

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('invoices')
    for (const name of [
      'substitutiva',
      'substituindo_id',
      'substituida',
      'substituida_por_id',
      'chave_acesso_nfse',
      'numero_nfse',
      'url_pdf_provedor',
      'item_lista_servico',
      'tipo_retencao_iss',
    ]) {
      if (col.fields.getByName(name)) col.fields.removeByName(name)
    }
    const div = col.fields.getByName('nota_divisao')
    if (div && Array.isArray(div.values)) {
      div.values = div.values.filter((v) => v !== 'substitutiva')
    }
    try {
      col.removeIndex('idx_invoices_substituindo_id')
      col.removeIndex('idx_invoices_substituida_por_id')
    } catch (_) {}
    app.save(col)
  },
)
