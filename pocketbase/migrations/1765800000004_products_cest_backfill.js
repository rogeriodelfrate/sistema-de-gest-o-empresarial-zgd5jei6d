// pocketbase/migrations/1765800000004_products_cest_backfill.js
// v0.0.6xx — Campo CEST + backfill idempotente (Convênio ICMS 142/2018, Anexos II, XIII e XX)
//
// 1. Adiciona o campo texto "cest" à collection products (idempotente: só cria se não existir).
// 2. Backfill dos produtos existentes conforme enquadramento NCM:
//    - 8536 (posição toda: 85361000, 85369090, ...)  -> CEST 12.004.00, sujeito_a_st = true
//      (Anexo XIII — aparelhos de conexão/proteção até 1000V)
//    - 85381000 (quadros de comando / caixas de passagem) -> CEST 12.005.00, sujeito_a_st = true
//      (Anexo XIII — partes de aparelhos 8535/8536)
//    - 85442000 e 85444900 (cabos coaxial / UTP)     -> CEST 12.007.00, sujeito_a_st = true
//      (Anexo XIII — fios e cabos p/ uso elétrico, exceto automotivo)
//    - 85258913 (câmeras de segurança)               -> CEST 21.107.00, sujeito_a_st = true
//      (Anexo XX — câmeras de televisão, NCM 8525.89.1)
//    - 85311090 (centrais de alarme)                 -> CEST 21.114.00, sujeito_a_st = true
//      (Anexo XX — aparelhos de alarme p/ proteção contra roubo, exceto automotivo)
//
// Regras respeitadas:
//  - Idempotente: só grava em registros que se encaixam e ainda não estão marcados;
//    rodar 2x produz o mesmo resultado. Nunca exclui nem cria registros.
//  - NCM com vazio/não listado (8504.40.21, 85269200, 85437099, ...) permanece intocado.
//  - "Sujeito à ST" = passível de ST (obriga CEST na NF-e, cláusula 20ª). A ST efetiva por
//    UF é campo do usuário (estados_st), que NÃO é tocado aqui.
//  - NCM normalizado antes de comparar: "8544.49.00" ≡ "85444900" (só dígitos).

migrate((app) => {
  const col = app.findCollectionByNameOrId('products')
  if (!col.fields.getByName('cest')) {
    col.fields.add(new TextField({ name: 'cest' }))
    app.save(col)
  }

  // Mapa NCM (7-8 dígitos, só números) -> CEST
  const cestPorNcm = {
    85381000: '12.005.00',
    85442000: '12.007.00',
    85444900: '12.007.00',
    85258913: '21.107.00',
    85311090: '21.114.00',
  }

  // Varredura paginada (lotes de 500) para garantir 100% da base
  let atualizados = 0
  let offset = 0
  const pageSize = 500
  for (;;) {
    const page = app.findRecordsByFilter(
      'products',
      'tipo = "Produto"',
      'created',
      pageSize,
      offset,
    )
    if (!page || page.length === 0) break
    for (let i = 0; i < page.length; i++) {
      const p = page[i]
      const ncmRaw = (p.getString('ncm') || '').trim()
      if (!ncmRaw) continue // sem NCM não há enquadramento (ex.: VBOX 1100)
      const ncmDigits = ncmRaw.replace(/\D/g, '')
      if (!ncmDigits) continue

      let cest = cestPorNcm[ncmDigits] || ''
      // Posição 8536 inteira (85361000, 85362000, ..., 85369090 etc.)
      if (!cest && ncmDigits.length === 8 && ncmDigits.substring(0, 4) === '8536') {
        cest = '12.004.00'
      }
      if (!cest) continue // NCM não listado nos anexos: intocado

      // Idempotência: já gravado exatamente igual -> não salva de novo
      const cestAtual = (p.getString('cest') || '').trim()
      if (cestAtual === cest && p.getBool('sujeito_a_st')) continue

      p.set('cest', cest)
      p.set('sujeito_a_st', true)
      app.save(p)
      atualizados++
    }
    if (page.length < pageSize) break
    offset += pageSize
  }
  console.log('[1765800000004] CEST backfill concluído — produtos atualizados: ' + atualizados)
})
