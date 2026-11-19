/**
 * Campo assinatura_contador_url em company_settings (Carta de Isenção, v0.0.700).
 *
 * A Carta de Isenção (.docx) tem DOIS blocos de assinatura: o do EMISSOR
 * (R.D.E. — já resolvido por assinatura_url) e o do CONTADOR (NOBRIL
 * ASSESSORIA CONTÁBIL / ALCEMIR LUIZ CONTESINI). A linha do contador hoje sai
 * VAZIA porque não existe fonte para a imagem dele. Esta migration cria o
 * campo de texto assinatura_contador_url (mesmo padrão do assinatura_url,
 * migration 0010): caminho de asset estático (/…) ou URL externa; "none"
 * oculta; vazio = comportamento atual (linha vazia). IDEMPOTENTE — reexecutar
 * não duplica o campo nem sobrescreve valor já preenchido pelo usuário.
 * NUNCA preencher automaticamente com o carimbo (carimbo.pdf-68567.jpg,
 * foto com fundo cinza) nem qualquer imagem de fundo cinza.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('company_settings')
    if (!col.fields.getByName('assinatura_contador_url')) {
      col.fields.add(new TextField({ name: 'assinatura_contador_url' }))
      app.save(col)
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('company_settings')
    if (col.fields.getByName('assinatura_contador_url')) {
      col.fields.removeByName('assinatura_contador_url')
      app.save(col)
    }
  },
)
