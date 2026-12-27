// TRIAGEM LC 116 — LOTE FINAL dos 47 serviços "sem grupo" (decisões FINAIS do usuário, verbatim).
// Sucessora idempotente de 10000000000009 (v0.0.1202, migration TRAVADA — este arquivo é novo).
//
// Decisões:
//  A) 37 serviços recebem lc116_codigo6 (+ codigo_municipal nas regras 14.06.01→07285 e 14.01.01→07498).
//     SVC-0409: usuário digitou "01.07..01" (ponto duplicado) — grava-se o valor correto 01.07.01.
//  B) SVC-0370: lc116_codigo6 = 03.05.01 + renomeação EXPLÍCITA do usuário para
//     "Cessão de Andaimes, Plataformas Elevatórias".
//  C) 9 serviços: status='Inativo' (exclusão LÓGICA — registro e vínculos com orçamentos/notas preservados).
//  D) SVC-0410 (Deslocamento): NÃO é exclusão — marcado nao_faturavel=true (campo já existente no
//     schema, default false); permanece ativo no cadastro e é ignorado na montagem de NFS-e/fatura
//     (guard aplicado nos hooks de montagem/emissão, não aqui).
// Sem derivação/sugestão de código (NFS-047): só valores decididos pelo usuário.
// Aplicação idempotente: lc116_codigo6/codigo_municipal só quando vazios (não sobrescreve decisão
// anterior, ex. SVC-0421=14.01.01); status só muda de Ativo→Inativo.
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('products')
    const LOG_TAG = 'triagem_lc116_final'

    function log(tag, message) {
      console.log('[' + tag + '] ' + message)
      try {
        const col = app.findCollectionByNameOrId('_tmp_migration_log')
        const rec = new Record(col)
        rec.set('tag', tag)
        rec.set('message', message)
        app.save(rec)
      } catch (_) {
        // log best-effort: nunca bloqueia a migration
      }
    }

    function aplicarFiscal(codigo, lc116Codigo6, municipal) {
      let rec = null
      try {
        rec = app.findFirstRecordByFilter(collection, 'codigo = {:c}', { c: codigo })
      } catch (_) {
        rec = null
      }
      if (!rec) {
        log(LOG_TAG, 'NAO_ENCONTRADO ' + codigo + ' — não improvisado, reportar')
        return { encontrou: false, mudou: false }
      }
      let mudou = false
      const atual = rec.get('lc116_codigo6') || ''
      if (!atual) {
        rec.set('lc116_codigo6', lc116Codigo6)
        mudou = true
      } else if (atual !== lc116Codigo6) {
        log(
          LOG_TAG,
          'PRESERVADO ' + codigo + ' já tinha lc116_codigo6=' + atual + ' (decisão anterior vence)',
        )
      }
      if (municipal) {
        const munAtual = rec.get('codigo_municipal') || ''
        if (!munAtual) {
          rec.set('codigo_municipal', municipal)
          mudou = true
        } else if (munAtual !== municipal) {
          log(LOG_TAG, 'PRESERVADO ' + codigo + ' já tinha codigo_municipal=' + munAtual)
        }
      }
      if (mudou) app.save(rec)
      return { encontrou: true, mudou: mudou }
    }

    function inativar(codigo) {
      let rec = null
      try {
        rec = app.findFirstRecordByFilter(collection, 'codigo = {:c}', { c: codigo })
      } catch (_) {
        rec = null
      }
      if (!rec) {
        log(LOG_TAG, 'NAO_ENCONTRADO ' + codigo + ' — não improvisado, reportar')
        return { encontrou: false, mudou: false }
      }
      if (rec.get('status') === 'Ativo') {
        rec.set('status', 'Inativo')
        app.save(rec)
        return { encontrou: true, mudou: true }
      }
      return { encontrou: true, mudou: false }
    }

    let resumo = {}

    // ---- A) Código nacional (+ municipal quando indicado) ----
    const grupos = [
      // [codigos[], lc116_codigo6, codigo_municipal|null]
      [
        [
          'SVC-0074',
          'SVC-0243',
          'SVC-0244',
          'SVC-0245',
          'SVC-0246',
          'SVC-0247',
          'SVC-0248',
          'SVC-0249',
          'SVC-0250',
          'SVC-0251',
          'SVC-0252',
          'SVC-0253',
          'SVC-0254',
          'SVC-0255',
          'SVC-0256',
          'SVC-0257',
          'SVC-0384',
          'SVC-0385',
          'SVC-0402',
          'SVC-0413',
          'SVC-0414',
          'SVC-0415',
          'SVC-0416',
          'SVC-0420',
        ],
        '14.06.01',
        '07285',
      ],
      [['SVC-0258', 'SVC-0259', 'SVC-0261', 'SVC-0404'], '01.05.01', null],
      [['SVC-0061'], '01.03.01', null],
      [['SVC-0400', 'SVC-0411'], '14.01.01', '07498'],
      [['SVC-0401'], '07.03.01', null],
      [['SVC-0409'], '01.07.01', null], // normalizado de "01.07..01" (typo do usuário, relatado)
      [['SVC-0412'], '08.02.01', null],
      [['SVC-0417', 'SVC-0418'], '17.05.01', null],
      [['SVC-0370'], '03.05.01', null],
    ]
    let aplicados = 0
    let naoEncontrados = []
    for (let g = 0; g < grupos.length; g++) {
      const codigos = grupos[g][0]
      for (let i = 0; i < codigos.length; i++) {
        const r = aplicarFiscal(codigos[i], grupos[g][1], grupos[g][2])
        if (!r.encontrou) naoEncontrados.push(codigos[i])
        else if (r.mudou) {
          aplicados++
          resumo[grupos[g][1]] = (resumo[grupos[g][1]] || 0) + 1
        }
      }
    }

    // ---- B) SVC-0370: renomeação EXPLÍCITA do usuário ----
    try {
      const rec370 = app.findFirstRecordByFilter(collection, 'codigo = {:c}', { c: 'SVC-0370' })
      const nomeNovo = 'Cessão de Andaimes, Plataformas Elevatórias'
      if (rec370.get('nome') !== nomeNovo) {
        rec370.set('nome', nomeNovo)
        app.save(rec370)
        log(LOG_TAG, 'SVC-0370 renomeado para "' + nomeNovo + '"')
      }
    } catch (e) {
      log(LOG_TAG, 'NAO_ENCONTRADO SVC-0370 p/ renomear — reportar')
      if (naoEncontrados.indexOf('SVC-0370') === -1) naoEncontrados.push('SVC-0370')
    }

    // ---- C) Exclusão lógica (status='Inativo', vínculos preservados) ----
    const inativarLista = [
      'SVC-0062',
      'SVC-0260',
      'SVC-0282',
      'SVC-0381',
      'SVC-0382',
      'SVC-0383',
      'SVC-0386',
      'SVC-0398',
      'SVC-0419',
    ]
    let inativados = 0
    for (let i = 0; i < inativarLista.length; i++) {
      const r = inativar(inativarLista[i])
      if (!r.encontrou && naoEncontrados.indexOf(inativarLista[i]) === -1)
        naoEncontrados.push(inativarLista[i])
      else if (r.mudou) inativados++
    }

    // ---- D) SVC-0410: não faturável (NÃO é exclusão) ----
    try {
      const rec410 = app.findFirstRecordByFilter(collection, 'codigo = {:c}', { c: 'SVC-0410' })
      if (!rec410.get('nao_faturavel')) {
        rec410.set('nao_faturavel', true)
        app.save(rec410)
        log(LOG_TAG, 'SVC-0410 marcado nao_faturavel=true (segue Ativo no cadastro)')
      }
    } catch (e) {
      log(LOG_TAG, 'NAO_ENCONTRADO SVC-0410 — reportar')
      if (naoEncontrados.indexOf('SVC-0410') === -1) naoEncontrados.push('SVC-0410')
    }

    // ---- Verificação interna: serviços Ativos tipo Serviço sem lc116_codigo6 ----
    // (fora SVC-0410, que é não faturável — régua da triagem não se aplica a ele)
    let restantes = 0
    try {
      const recs = app.findRecordsByFilter(
        collection,
        "tipo = 'Serviço' && status = 'Ativo' && lc116_codigo6 = '' && nao_faturavel != true",
        '-codigo',
        500,
        0,
      )
      restantes = recs.length
      for (let i = 0; i < recs.length; i++) {
        log(
          LOG_TAG,
          'RESTANTE_SEM_CODIGO ' + recs[i].get('codigo') + ' (' + recs[i].get('nome') + ')',
        )
      }
    } catch (e) {
      log(LOG_TAG, 'FALHA_VERIFICACAO_INTERNA ' + e)
    }

    log(
      LOG_TAG,
      'RESUMO aplicados=' +
        aplicados +
        ' inativados=' +
        inativados +
        ' restantes_sem_codigo=' +
        restantes +
        ' nao_encontrados=[' +
        naoEncontrados.join(',') +
        ']',
    )
    if (naoEncontrados.length > 0) {
      // registrado para auditoria; a migration NÃO falha para não deixar o lote pela metade
      // em estado parcial — os códigos ausentes são reportados no resumo acima.
      console.warn('[' + LOG_TAG + '] códigos não encontrados: ' + naoEncontrados.join(','))
    }
  },
  (app) => {
    // Down: revertência best-effort apenas dos valores EXATAMENTE aplicados aqui.
    const collection = app.findCollectionByNameOrId('products')
    const mapa = {
      'SVC-0074': '14.06.01',
      'SVC-0243': '14.06.01',
      'SVC-0244': '14.06.01',
      'SVC-0245': '14.06.01',
      'SVC-0246': '14.06.01',
      'SVC-0247': '14.06.01',
      'SVC-0248': '14.06.01',
      'SVC-0249': '14.06.01',
      'SVC-0250': '14.06.01',
      'SVC-0251': '14.06.01',
      'SVC-0252': '14.06.01',
      'SVC-0253': '14.06.01',
      'SVC-0254': '14.06.01',
      'SVC-0255': '14.06.01',
      'SVC-0256': '14.06.01',
      'SVC-0257': '14.06.01',
      'SVC-0384': '14.06.01',
      'SVC-0385': '14.06.01',
      'SVC-0402': '14.06.01',
      'SVC-0413': '14.06.01',
      'SVC-0414': '14.06.01',
      'SVC-0415': '14.06.01',
      'SVC-0416': '14.06.01',
      'SVC-0420': '14.06.01',
      'SVC-0258': '01.05.01',
      'SVC-0259': '01.05.01',
      'SVC-0261': '01.05.01',
      'SVC-0404': '01.05.01',
      'SVC-0061': '01.03.01',
      'SVC-0400': '14.01.01',
      'SVC-0411': '14.01.01',
      'SVC-0401': '07.03.01',
      'SVC-0409': '01.07.01',
      'SVC-0412': '08.02.01',
      'SVC-0417': '17.05.01',
      'SVC-0418': '17.05.01',
      'SVC-0370': '03.05.01',
    }
    Object.keys(mapa).forEach((codigo) => {
      try {
        const rec = app.findFirstRecordByFilter(collection, 'codigo = {:c}', { c: codigo })
        if (rec && rec.get('lc116_codigo6') === mapa[codigo]) {
          rec.set('lc116_codigo6', '')
          app.save(rec)
        }
      } catch (_) {}
    })
    ;[
      'SVC-0062',
      'SVC-0260',
      'SVC-0282',
      'SVC-0381',
      'SVC-0382',
      'SVC-0383',
      'SVC-0386',
      'SVC-0398',
      'SVC-0419',
    ].forEach((codigo) => {
      try {
        const rec = app.findFirstRecordByFilter(collection, 'codigo = {:c}', { c: codigo })
        if (rec && rec.get('status') === 'Inativo') {
          rec.set('status', 'Ativo')
          app.save(rec)
        }
      } catch (_) {}
    })
    try {
      const rec410 = app.findFirstRecordByFilter(collection, 'codigo = {:c}', { c: 'SVC-0410' })
      if (rec410 && rec410.get('nao_faturavel')) {
        rec410.set('nao_faturavel', false)
        app.save(rec410)
      }
    } catch (_) {}
  },
)
