// pocketbase/migrations/1741500166_inspect_con007_raw_json.js
migrate((app) => {
  const con007 = app.findFirstRecordByData('contracts', 'numero', 'CON-007')
  const colRules = app.findCollectionByNameOrId('combined_rules')
  if (con007 && colRules) {
    const rawVal = con007.get('itens_json')
    let typeOfRaw = typeof rawVal
    let isArr = Array.isArray(rawVal)
    let length = 0
    let parsedLength = 0
    let sample = ''
    try {
      if (isArr) {
        length = rawVal.length
        sample = JSON.stringify(rawVal.slice(0, 2))
      } else if (typeOfRaw === 'string') {
        const parsed = JSON.parse(rawVal)
        if (Array.isArray(parsed)) parsedLength = parsed.length
        sample = rawVal.substring(0, 100)
      }
    } catch (e) {
      sample = 'Parse error: ' + String(e)
    }

    let rule = app.findFirstRecordByData('combined_rules', 'slug', 'audit_con007_itens')
    if (rule) {
      rule.set(
        'observacao_pendente',
        'type=' +
          typeOfRaw +
          ' isArr=' +
          isArr +
          ' len=' +
          length +
          ' parsedLen=' +
          parsedLength +
          ' sample=' +
          sample,
      )
      app.save(rule)
    }
  }
})
