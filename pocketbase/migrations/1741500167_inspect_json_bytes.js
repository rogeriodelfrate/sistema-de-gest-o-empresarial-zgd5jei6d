// pocketbase/migrations/1741500167_inspect_json_bytes.js
migrate((app) => {
  const con007 = app.findFirstRecordByData('contracts', 'numero', 'CON-007')
  let rule = app.findFirstRecordByData('combined_rules', 'slug', 'audit_con007_itens')
  if (con007 && rule) {
    const rawVal = con007.get('itens_json')
    const asString = con007.getString('itens_json')
    let parsedCount = 0
    let parsedFromRaw = 0

    try {
      if (typeof asString === 'string' && asString) {
        const p = JSON.parse(asString)
        if (Array.isArray(p)) parsedCount = p.length
      }
    } catch (_) {}

    try {
      // Se rawVal for array de bytes
      if (Array.isArray(rawVal) && typeof rawVal[0] === 'number') {
        const strFromBytes = String.fromCharCode.apply(null, rawVal)
        const p2 = JSON.parse(strFromBytes)
        if (Array.isArray(p2)) parsedFromRaw = p2.length
      }
    } catch (_) {}

    rule.set(
      'observacao_pendente',
      'asStringLen=' +
        asString.length +
        ' parsedFromStr=' +
        parsedCount +
        ' parsedFromBytes=' +
        parsedFromRaw,
    )
    app.save(rule)
  }
})
