/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  // Limpar os recebíveis temporários REC-0030 a REC-0035 para manter EXATAMENTE e SOMENTE os 6 recebíveis REC-0024 a REC-0029
  const idsToDelete = [
    '51uu8k7c2tw9n02',
    'zwt8jwn5rjzo4uj',
    '5a5p3949n2t0r1a',
    'rts9i1h42d59300',
    '002s30h16z4f2d3',
    '23i53m5q1m96l10',
  ]

  for (let i = 0; i < idsToDelete.length; i++) {
    try {
      const rec = app.findRecordById('invoices', idsToDelete[i])
      if (rec) app.delete(rec)
    } catch (_) {}
  }

  // Garantir que link_proposta da mãe e dos 6 recebíveis aponte para upu45xsh0g2n9t2 (proposta 264/26)
  const propId = 'upu45xsh0g2n9t2'
  const target6 = [
    'rx4cdu8ocm03zuu',
    'qmaaq4dxy8hifnj',
    'iopfizo4v7oe64o',
    'cu0ag1cty97rvkz',
    'nmmjl66rir6q4tl',
    'z00mgqatv59roqh',
  ]
  for (let j = 0; j < target6.length; j++) {
    try {
      const r = app.findRecordById('invoices', target6[j])
      if (r) {
        r.set('link_proposta', propId)
        app.save(r)
      }
    } catch (_) {}
  }

  try {
    const mother = app.findRecordById('invoices', 'ybw94m5ype6pj1m')
    if (mother) {
      mother.set('link_proposta', propId)
      app.save(mother)
    }
  } catch (_) {}
})
