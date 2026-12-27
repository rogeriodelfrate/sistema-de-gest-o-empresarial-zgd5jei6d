/// <reference path="../pb_data/types.d.ts" />
// APLICAÇÃO EM LOTE dos códigos nacionais lc116_codigo6 nos serviços (products
// tipo='Serviço') — DECISÃO VERBATIM DO USUÁRIO (rodada 27/12).
//
// Regras seguidas à risca:
//   • 1 único update por registro, com os valores exatos decididos.
//   • GRUPOS 1-5 (tupla fiscal idêntica): aplica o código APENAS onde
//     lc116_codigo6 está VAZIO — preserva SVC-0012 (07.03.01), SVC-0013
//     (07.03.02) e SVC-0421 (14.01.01) já decididos antes. Idempotente.
//   • LINHA 11: SVC-523 — corrigir lc116 '14.0614.06' → '14.06' e código 14.06.01.
//   • LINHA 12: SVC-0405 — lc116_codigo6='01.05.01' (lc116 '1.05' permanece
//     como está: decisão não pediu correção dele).
//   • INDIVIDUAIS: códigos exatos (+ codigo_municipal onde decidido).
//   • EXCLUIR DO SISTEMA = status='Inativo' (SEM exclusão física — há vínculos
//     com orçamentos/notas): SVC-527 e os 5 itens das linhas 6-10.
//   • NÃO tocar em REC-171 / REC-170-SRV / invoice_items / qualquer fatura.
//   • Os demais "sem grupo" (47) permanecem intocados (usuário fará em outra rodada).
//   • SEM derivação/sugestão de código (NFS-047) — só os valores decididos.

migrate(
  (app) => {
    const TAG = '[LC116_LOTE_USUARIO]'

    const salvar = function (prod, campos, lote) {
      // campos: {campo: valor} — um único save por registro
      for (const campo in campos) {
        prod.set(campo, campos[campo])
      }
      app.save(prod)
      const extras =
        campos.codigo_municipal !== undefined
          ? ' | codigo_municipal=' + String(campos.codigo_municipal)
          : ''
      console.log(
        TAG +
          ' [' +
          lote +
          '] ' +
          String(prod.getString('codigo') || '') +
          ' (' +
          prod.id +
          ') → lc116_codigo6=' +
          String(campos.lc116_codigo6 !== undefined ? campos.lc116_codigo6 : '') +
          extras,
      )
    }

    // ===== LOTES 1-5: grupos por tupla fiscal (só onde lc116_codigo6 vazio) =====
    const grupos = [
      {
        lote: 'G1',
        filtro:
          "tipo='Serviço' && status='Ativo' && lc116='14.06' && codigo_municipal='07285' && cnae='43.21-5-00' && lc116_codigo6=''",
        codigo6: '14.06.01',
        esperado: 277,
      },
      {
        lote: 'G2',
        filtro:
          "tipo='Serviço' && status='Ativo' && lc116='14.01' && codigo_municipal='07498' && cnae='43.21-5-00' && lc116_codigo6=''",
        codigo6: '14.01.01',
        esperado: 35,
      },
      {
        lote: 'G3',
        filtro:
          "tipo='Serviço' && status='Ativo' && lc116='11.02' && codigo_municipal='07870' && cnae='80.20-0-01' && lc116_codigo6=''",
        codigo6: '11.02.01',
        esperado: 16,
      },
      {
        lote: 'G4',
        filtro:
          "tipo='Serviço' && status='Ativo' && lc116='07.03' && codigo_municipal='01694' && cnae='71.12-0-00' && lc116_codigo6=''",
        codigo6: '07.03.02',
        esperado: 5,
      },
      {
        lote: 'G5',
        filtro:
          "tipo='Serviço' && status='Ativo' && lc116='08.02' && codigo_municipal='05762' && cnae='85.99-6-04' && lc116_codigo6=''",
        codigo6: '08.02.01',
        esperado: 2,
      },
    ]

    for (let g = 0; g < grupos.length; g++) {
      const gr = grupos[g]
      let registros = []
      try {
        registros = app.findRecordsByFilter('products', gr.filtro, 'codigo', 1000, 0)
      } catch (eFind) {
        registros = []
        console.error(TAG + ' [' + gr.lote + '] falha ao buscar: ' + String(eFind))
      }
      for (let i = 0; i < registros.length; i++) {
        salvar(registros[i], { lc116_codigo6: gr.codigo6 }, gr.lote)
      }
      console.log(
        TAG +
          ' [' +
          gr.lote +
          '] TOTAL aplicado=' +
          registros.length +
          ' (esperado ' +
          gr.esperado +
          ') → ' +
          gr.codigo6,
      )
    }

    // ===== LINHAS 11 e 12: correções pontuais por código =====
    const pontuais = [
      { lote: 'L11', codigo: 'SVC-523', campos: { lc116: '14.06', lc116_codigo6: '14.06.01' } },
      { lote: 'L12', codigo: 'SVC-0405', campos: { lc116_codigo6: '01.05.01' } },
    ]
    for (let p = 0; p < pontuais.length; p++) {
      const pt = pontuais[p]
      try {
        const rec = app.findFirstRecordByData('products', 'codigo', pt.codigo)
        if (rec) {
          salvar(rec, pt.campos, pt.lote)
        } else {
          console.warn(TAG + ' [' + pt.lote + '] ' + pt.codigo + ' não encontrado (no-op).')
        }
      } catch (ePt) {
        console.error(TAG + ' [' + pt.lote + '] falha em ' + pt.codigo + ': ' + String(ePt))
      }
    }

    // ===== INDIVIDUAIS =====
    const individuais = [
      { lote: 'IND', codigo: 'SVC-0047', campos: { lc116_codigo6: '07.03.01' } },
      { lote: 'IND', codigo: 'SVC-0075', campos: { lc116_codigo6: '01.05.01' } },
      {
        lote: 'IND',
        codigo: 'SVC-0395',
        campos: { lc116_codigo6: '14.06.01', codigo_municipal: '07285' },
      },
      {
        lote: 'IND',
        codigo: 'SVC-0396',
        campos: { lc116_codigo6: '14.01.01', codigo_municipal: '07498' },
      },
      {
        lote: 'IND',
        codigo: 'SVC-0397',
        campos: { lc116_codigo6: '14.01.01', codigo_municipal: '07498' },
      },
      {
        lote: 'IND',
        codigo: 'SVC-0399',
        campos: { lc116_codigo6: '14.06.01', codigo_municipal: '07285' },
      },
      {
        lote: 'IND',
        codigo: 'SVC-0403',
        campos: { lc116_codigo6: '14.06.01', codigo_municipal: '07285' },
      },
    ]
    for (let iv = 0; iv < individuais.length; iv++) {
      const ind = individuais[iv]
      try {
        const rec = app.findFirstRecordByData('products', 'codigo', ind.codigo)
        if (rec) {
          salvar(rec, ind.campos, ind.lote)
        } else {
          console.warn(TAG + ' [' + ind.lote + '] ' + ind.codigo + ' não encontrado (no-op).')
        }
      } catch (eInd) {
        console.error(TAG + ' [' + ind.lote + '] falha em ' + ind.codigo + ': ' + String(eInd))
      }
    }

    // ===== EXCLUIR DO SISTEMA = status 'Inativo' (sem exclusão física) =====
    const inativar = ['SVC-527', 'SVC-0050', 'SVC-0052', 'SVC-0076', 'SVC-532', 'SVC-521']
    let inativados = 0
    for (let ix = 0; ix < inativar.length; ix++) {
      const cod = inativar[ix]
      try {
        const rec = app.findFirstRecordByData('products', 'codigo', cod)
        if (rec) {
          if (rec.getString('status') !== 'Inativo') {
            rec.set('status', 'Inativo')
            app.save(rec)
            inativados++
            console.log(TAG + ' [INATIVAR] ' + cod + ' (' + rec.id + ') → status=Inativo')
          } else {
            console.log(TAG + ' [INATIVAR] ' + cod + ' já estava Inativo (no-op).')
          }
        } else {
          console.warn(TAG + ' [INATIVAR] ' + cod + ' não encontrado (no-op).')
        }
      } catch (eIn) {
        console.error(TAG + ' [INATIVAR] falha em ' + cod + ': ' + String(eIn))
      }
    }
    console.log(TAG + ' [INATIVAR] TOTAL inativados agora=' + inativados + ' (alvo 6)')

    // ===== VERIFICAÇÃO FINAL (leitura) — totais por lote =====
    const checagens = [
      {
        nome: 'G1 tupla 14.06/07285/43.21-5-00 SEM 14.06.01 (Ativo)',
        filtro:
          "tipo='Serviço' && status='Ativo' && lc116='14.06' && codigo_municipal='07285' && cnae='43.21-5-00' && lc116_codigo6 != '14.06.01'",
        esperado: 0,
      },
      {
        nome: 'G2 tupla 14.01/07498/43.21-5-00 SEM 14.01.01 (Ativo)',
        filtro:
          "tipo='Serviço' && status='Ativo' && lc116='14.01' && codigo_municipal='07498' && cnae='43.21-5-00' && lc116_codigo6 != '14.01.01'",
        esperado: 0,
      },
      {
        nome: 'G3 tupla 11.02/07870/80.20-0-01 SEM 11.02.01 (Ativo)',
        filtro:
          "tipo='Serviço' && status='Ativo' && lc116='11.02' && codigo_municipal='07870' && cnae='80.20-0-01' && lc116_codigo6 != '11.02.01'",
        esperado: 0,
      },
      {
        nome: 'G4 tupla 07.03/01694/71.12-0-00 vazios (Ativo)',
        filtro:
          "tipo='Serviço' && status='Ativo' && lc116='07.03' && codigo_municipal='01694' && cnae='71.12-0-00' && lc116_codigo6=''",
        esperado: 0,
      },
      {
        nome: 'G5 tupla 08.02/05762/85.99-6-04 vazios (Ativo)',
        filtro:
          "tipo='Serviço' && status='Ativo' && lc116='08.02' && codigo_municipal='05762' && cnae='85.99-6-04' && lc116_codigo6=''",
        esperado: 0,
      },
      {
        nome: 'Serviços ATIVOS ainda com lc116_codigo6 vazio',
        filtro: "tipo='Serviço' && status='Ativo' && lc116_codigo6=''",
        esperado: 47,
      },
    ]
    for (let c = 0; c < checagens.length; c++) {
      const ch = checagens[c]
      try {
        const rest = app.findRecordsByFilter('products', ch.filtro, 'codigo', 0, 0)
        let nomes = ''
        if (rest.length > 0 && rest.length <= 60) {
          for (let r = 0; r < rest.length; r++) {
            nomes += (r > 0 ? ', ' : '') + String(rest[r].getString('codigo') || '')
          }
        }
        console.log(
          TAG +
            ' [VERIFICA] ' +
            ch.nome +
            ' = ' +
            rest.length +
            ' (esperado ' +
            ch.esperado +
            ')' +
            (nomes ? ' → ' + nomes : ''),
        )
      } catch (eCh) {
        console.error(TAG + ' [VERIFICA] falha ao contar "' + ch.nome + '": ' + String(eCh))
      }
    }
    // Contagens positivas por lote
    const positivos = [
      {
        nome: 'G1 com 14.06.01 (Ativo)',
        filtro:
          "tipo='Serviço' && status='Ativo' && lc116='14.06' && codigo_municipal='07285' && cnae='43.21-5-00' && lc116_codigo6='14.06.01'",
      },
      {
        nome: 'G2 com 14.01.01 (Ativo)',
        filtro:
          "tipo='Serviço' && status='Ativo' && lc116='14.01' && codigo_municipal='07498' && cnae='43.21-5-00' && lc116_codigo6='14.01.01'",
      },
      {
        nome: 'G3 com 11.02.01 (Ativo)',
        filtro:
          "tipo='Serviço' && status='Ativo' && lc116='11.02' && codigo_municipal='07870' && cnae='80.20-0-01' && lc116_codigo6='11.02.01'",
      },
      {
        nome: 'Serviços Ativos com 07.03.02',
        filtro: "tipo='Serviço' && status='Ativo' && lc116_codigo6='07.03.02'",
      },
      {
        nome: 'Serviços Ativos com 08.02.01',
        filtro: "tipo='Serviço' && status='Ativo' && lc116_codigo6='08.02.01'",
      },
    ]
    for (let pv = 0; pv < positivos.length; pv++) {
      const ps = positivos[pv]
      try {
        const achou = app.findRecordsByFilter('products', ps.filtro, 'codigo', 0, 0)
        console.log(TAG + ' [VERIFICA+] ' + ps.nome + ' = ' + achou.length)
      } catch (ePv) {
        console.error(TAG + ' [VERIFICA+] falha em "' + ps.nome + '": ' + String(ePv))
      }
    }

    console.log(
      TAG +
        ' FIM — lote aplicado conforme decisão do usuário; 47 "sem grupo" intocados; faturas/REC-171/REC-170-SRV intocados.',
    )
  },
  (app) => {
    // Rollback: a decisão do usuário é definitiva — nenhum dado revertido aqui.
  },
)
