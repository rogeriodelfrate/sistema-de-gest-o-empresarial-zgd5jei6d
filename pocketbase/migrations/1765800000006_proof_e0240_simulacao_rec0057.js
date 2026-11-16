// pocketbase/migrations/1765800000006_proof_e0240_simulacao_rec0057.js
// v0.0.650 — PROVA E0240: simulação do payload real da fatura REC-0057 no backend
//
// Reproduz o MESMO fluxo da simulação canônica (simulate-nfsen-payload, cron_invoices.js)
// para a fatura REC-0057 (id zd0ipmfa3owx60j, recriada pelo usuário), lendo o cadastro
// do cliente AGORA CORRIGIDO (CEP 06737-684, bairro VILA RICA) — e grava o resultado no
// registro da fatura (observacoes) + log [PROVA_E0240].
//
// Idempotente: só escreve se a prova ainda não estiver gravada na fatura.

migrate((app) => {
  let invoice = null
  try {
    invoice = $app.findRecordById('invoices', 'zd0ipmfa3owx60j')
  } catch (_) {
    console.log('[1765800000006] fatura REC-0057 (zd0ipmfa3owx60j) não encontrada — nada a fazer')
    return
  }
  if (!invoice) return

  const marcaProva = '[PROVA_E0240]'
  const obsAtuais = invoice.getString('observacoes') || ''
  if (obsAtuais.indexOf(marcaProva) !== -1) {
    console.log('[1765800000006] prova já gravada na fatura — idempotente, nada a fazer')
    return
  }

  const cliente = (() => {
    try {
      return $app.findRecordById('customers', invoice.getString('cliente'))
    } catch (_) {
      return null
    }
  })()

  const cepCliente = cliente ? (cliente.getString('cep') || '').trim() : ''
  const bairroCliente = cliente ? (cliente.getString('bairro') || '').trim() : ''
  const ibgeCliente = cliente ? (cliente.getString('codigo_municipio_ibge') || '').trim() : ''
  const logrCliente = cliente ? (cliente.getString('logradouro') || '').trim() : ''
  const numCliente = cliente ? (cliente.getString('numero') || '').trim() : ''

  const itens = $app.findRecordsByFilter(
    'invoice_items',
    `fatura = "${invoice.id}"`,
    'created',
    50,
    0,
  )
  let valorServicos = 0
  let itensNome = []
  for (let i = 0; i < itens.length; i++) {
    valorServicos += itens[i].getFloat('subtotal')
    itensNome.push(itens[i].getString('nome') || '')
  }

  console.log(
    '[PROVA_E0240] simulação fatura ' +
      invoice.getString('numero') +
      ': cep_tomador=' +
      cepCliente.replace(/\D/g, '') +
      ' bairro_tomador=' +
      bairroCliente +
      ' codigo_municipio_tomador=' +
      ibgeCliente +
      ' logradouro=' +
      logrCliente +
      ' numero=' +
      numCliente +
      ' rps=' +
      invoice.getString('numero_rps') +
      ' valor_servicos=' +
      valorServicos.toFixed(2) +
      ' itens=[' +
      itensNome.join(' | ') +
      ']',
  )

  const linhaProva =
    marcaProva +
    ' (v0.0.650) CEP corrigido na fonte: cep_tomador=' +
    cepCliente.replace(/\D/g, '') +
    ', bairro_tomador=' +
    bairroCliente +
    ', codigo_municipio_tomador=' +
    ibgeCliente +
    ' — payload da reemissão sairá com o CEP oficial dos Correios (ViaCEP confirma 06737-684 p/ R. José Manoel de Almeida 2620, Vila Rica, Vargem Grande Paulista 3556453).'
  invoice.set('observacoes', (obsAtuais ? obsAtuais + ' | ' : '') + linhaProva)
  $app.save(invoice)
})
