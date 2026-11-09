/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  // Manter SOMENTE os 6 ids legítimos da REC-020:
  const allowedIds = {
    rx4cdu8ocm03zuu: true, // REC-0024 Mat 1/3
    qmaaq4dxy8hifnj: true, // REC-0025 Srv 1/3
    iopfizo4v7oe64o: true, // REC-0026 Mat 2/3
    cu0ag1cty97rvkz: true, // REC-0027 Srv 2/3
    nmmjl66rir6q4tl: true, // REC-0028 Mat 3/3
    z00mgqatv59roqh: true, // REC-0029 Srv 3/3
  }

  // Deletar qualquer outro recebível que tenha fatura_pai = 'ybw94m5ype6pj1m'
  try {
    const list = app.findRecordsByFilter(
      'invoices',
      'fatura_pai = "ybw94m5ype6pj1m" && tipo_documento_financeiro = "recebivel"',
      '',
      100,
      0,
    )
    for (let i = 0; i < list.length; i++) {
      const rec = list[i]
      if (!allowedIds[rec.id]) {
        try {
          app.delete(rec)
        } catch (_) {}
      }
    }
  } catch (_) {}
})
