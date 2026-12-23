// pocketbase/migrations/10000000000001_backfill_faturas_os_aptas_emitir.js
// Correção das faturas legadas geradas a partir de OS (fix NFS-048).
//
// CONTEXTO (incidente): o gerador improvisado do form da OS criava a fatura SEM o
// lado fiscal — status_servico/status_produto vazios, valor_servicos=0 e itens sem
// lc116/codigo_municipal/cnae/cfop. Resultado: a fatura não tem nenhum bloco
// emitível (no espelho v0.0.1156, item sem lc116/codigo_municipal é classificado
// como produto, e com valor_servicos=0 o bloco NF-e sai com total 0, conferência
// quebrada). O gerador oficial (createInvoiceFromOS, serviceOrderInvoiceService.ts)
// já grava o lado fiscal corretamente; esta migration corrige as faturas legadas
// que nasceram pelo caminho antigo.
//
// CRITÉRIO (idempotente por construção): fatura com
//   link_os != '' && status = 'Rascunho' && status_servico = '' &&
//   status_produto = '' && numero_nfse = '' && numero_nfe_oficial = ''
// Para cada uma:
//   - status_servico = 'Pendente' (select que ACEITA 'Pendente', ao contrário de
//     invoices.status — memória do projeto);
//   - valor_servicos = valor − valor_frete (itens desta roda são todos serviço,
//     sem frete nestas faturas);
//   - itens da fatura SEM lc116: copiar lc116/codigo_municipal/cnae/cfop do
//     cadastro do produto vinculado (itens que JÁ têm lc116 ficam intactos, e
//     produtos com cfop vazio não recebem cfop inventado).
//
// NADA é apagado; re-executar não muda nada (a condição exclui as corrigidas).
// Callback migrate() recebe `app` (não $app) — convenção deste projeto.

migrate(
  (app) => {
    const faturas = app.findRecordsByFilter(
      'invoices',
      "link_os != '' && status = 'Rascunho' && status_servico = '' && status_produto = '' && numero_nfse = '' && numero_nfe_oficial = ''",
      'created',
      500,
      0,
    )

    let faturasCorrigidas = 0
    let itensCorrigidos = 0

    for (let i = 0; i < faturas.length; i++) {
      const fatura = faturas[i]

      // --- Itens: copiar fiscal do cadastro do produto onde falta ---
      let itens = []
      try {
        itens = app.findRecordsByFilter(
          'invoice_items',
          'fatura = {:id}',
          'created',
          500,
          0,
          { id: fatura.id },
        )
      } catch (errItens) {
        itens = []
      }

      for (let k = 0; k < itens.length; k++) {
        const item = itens[k]
        if (String(item.get('lc116') || '').trim() !== '') continue
        const produtoId = String(item.get('produto') || '').trim()
        if (!produtoId) continue

        let produto = null
        try {
          produto = app.findRecordById('products', produtoId)
        } catch (errProd) {
          continue
        }
        if (!produto) continue

        const lc116 = String(produto.get('lc116') || '').trim()
        const codigoMunicipal = String(produto.get('codigo_municipal') || '').trim()
        const cnae = String(produto.get('cnae') || '').trim()
        const cfop = String(produto.get('cfop') || '').trim()

        if (!lc116 && !codigoMunicipal && !cfop && !cnae) continue

        item.set('lc116', lc116)
        item.set('codigo_municipal', codigoMunicipal)
        item.set('cnae', cnae)
        // CFOP só quando o cadastro tem um (não inventar 5.933/1.933).
        item.set('cfop', cfop)
        app.save(item)
        itensCorrigidos++
      }

      // --- Cabeçalho: lado fiscal de serviço ---
      const valor = Number(fatura.get('valor')) || 0
      const valorFrete = Number(fatura.get('valor_frete')) || 0
      fatura.set('status_servico', 'Pendente')
      fatura.set('valor_servicos', Math.round((valor - valorFrete) * 100) / 100)
      app.save(fatura)
      faturasCorrigidas++

      console.log(
        '[backfill-faturas-os] fatura ' +
          String(fatura.get('numero')) +
          ' (' + fatura.id + ') corrigida: status_servico=Pendente, valor_servicos=' +
          (Math.round((valor - valorFrete) * 100) / 100) +
          ', itens corrigidos nesta fatura até aqui: ' + itensCorrigidos,
      )
    }

    console.log(
      '[backfill-faturas-os] fim: ' + faturasCorrigidas + ' fatura(s), ' +
        itensCorrigidos + ' item(ns) corrigido(s)',
    )
  },
  (app) => {
    // down: no-op deliberado — os dados são do domínio do usuário (faturas reais);
    // reverter significaria recriar o defeito.
  },
)
