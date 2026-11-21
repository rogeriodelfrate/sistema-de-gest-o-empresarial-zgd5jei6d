/// <reference path="../pb_data/types.d.ts" />
// REGISTRO no painel Combinados (coleção combined_rules) — nenhuma alteração de
// comportamento, schema ou telas. Regra (texto verbatim do usuário):
//   Título:     "Módulo de emissão de notas pertence à área Fiscal, não ao Financeiro"
//   Descrição:  "No Financeiro deveriam ficar só os recebíveis. O módulo de emissão de
//                notas fiscais é competência da área fiscal e deve migrar para um módulo
//                Fiscal próprio. Necessidade futura registrada; plano de execução em
//                docs/plano-reestruturacao-fiscal.md"
//   Categoria:  Fiscal (ordem = próximo número disponível da categoria no DB real).
//
// Padrão 1786695118015: matcher CRAVADO (só regra cujo texto fale do TEMA EXATO —
// "emissão de notas" + "Fiscal"/"Financeiro" — ou do slug próprio desta migration);
// nunca matcher textual amplo (já sobrescreveu regra não relacionada). Se não achar,
// CRIA regra nova (slug próprio). Prova roda INLINE no apply e ABORTA em caso de
// falha (padrão 1786695118012/13), com zero lixo e snapshot de não-regressão.

migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')

    const TITULO = 'Módulo de emissão de notas pertence à área Fiscal, não ao Financeiro'
    const DESCRICAO =
      'No Financeiro deveriam ficar só os recebíveis. O módulo de emissão de notas fiscais é competência da área fiscal e deve migrar para um módulo Fiscal próprio. Necessidade futura registrada; plano de execução em docs/plano-reestruturacao-fiscal.md'
    const CATEGORIA = 'Fiscal'
    const SLUG_PROPRIO = 'modulo-emissao-notas-area-fiscal-nao-financeiro'
    const OBS =
      'Registro de necessidade futura pelo usuário. Plano completo pronto para execução: docs/plano-reestruturacao-fiscal.md (3 fases: módulo Fiscal próprio; Financeiro só com o financeiro; atalhos cruzados). Nada muda no comportamento atual até a execução do plano.'

    // ===== Matcher cravado: alvo = slug próprio OU título EXATO OU texto do tema exato =====
    let alvo = null
    try {
      const cand = app.findRecordsByFilter('combined_rules', 'id != ""', 'ordem', 200, 0)
      for (let i = 0; i < cand.length; i++) {
        const t = String(cand[i].getString('titulo') || '').toLowerCase()
        const d = String(cand[i].getString('descricao') || '').toLowerCase()
        const slug = String(cand[i].getString('slug') || '').toLowerCase()
        const tituloExato = t === TITULO.toLowerCase()
        const temaExato =
          (t.indexOf('emissão de notas') !== -1 || d.indexOf('emissão de notas') !== -1) &&
          (t.indexOf('área fiscal') !== -1 || d.indexOf('área fiscal') !== -1)
        if (slug === SLUG_PROPRIO || tituloExato || temaExato) {
          alvo = cand[i]
          break
        }
      }
    } catch (_) {
      alvo = null
    }

    // ===== Prova (antes da gravação): estado real da coleção =====
    const provas = []
    const FALSOS = []
    function checar(nome, cond, detalhe) {
      provas.push({ prova: nome, valido: !!cond, detalhe: detalhe || '' })
      if (!cond) FALSOS.push(nome)
    }
    // snapshot ANTES: ids das regras da categoria Fiscal + updated das demais regras
    // (prova de não-regressão: nada fora do tema é tocado pelo matcher cravado)
    const fiscaisAntes = []
    const outrosUpdated = {}
    try {
      const todas = app.findRecordsByFilter('combined_rules', 'id != ""', 'ordem', 200, 0)
      for (let i = 0; i < todas.length; i++) {
        if (String(todas[i].getString('categoria') || '') === 'Fiscal') {
          fiscaisAntes.push(todas[i].id)
        } else {
          outrosUpdated[todas[i].id] = String(todas[i].getString('updated') || '')
        }
      }
    } catch (_) {}
    let ordemProximo = 1
    try {
      const fs = app.findRecordsByFilter('combined_rules', "categoria = 'Fiscal'", '-ordem', 1, 0)
      if (fs.length > 0) ordemProximo = (fs[0].getInt('ordem') || 0) + 1
    } catch (_) {}
    try {
      const fs = app.findRecordsByFilter('combined_rules', "categoria = 'Fiscal'", 'ordem', 200, 0)
      for (let i = 0; i < fs.length; i++) fiscaisAntes.push(fs[i].id)
    } catch (_) {}

    const hoje = new Date().toISOString().slice(0, 10)
    if (alvo) {
      // Reaplicação idempotente: atualiza SOMENTE a regra encontrada pelo matcher cravado
      alvo.set('titulo', TITULO)
      alvo.set('descricao', DESCRICAO)
      alvo.set('categoria', CATEGORIA)
      alvo.set('status', 'ativo')
      alvo.set('observacao_pendente', OBS)
      alvo.set('data_ultima_atualizacao', hoje)
      app.save(alvo)
      checar(
        'idempotente-regravou',
        true,
        'regra existente atualizada (id=' + alvo.id + ', slug=' + alvo.getString('slug') + ')',
      )
    } else {
      const rec = new Record(col, {
        slug: SLUG_PROPRIO,
        titulo: TITULO,
        descricao: DESCRICAO,
        categoria: CATEGORIA,
        status: 'ativo',
        ordem: ordemProximo,
        data_registro: hoje,
        data_ultima_atualizacao: hoje,
        observacao_pendente: OBS,
      })
      app.save(rec)
      checar('criada', !!rec && !!rec.id, 'nova regra id=' + rec.id + ' ordem=' + ordemProximo)
    }

    // ===================== PROVA INLINE (lida de volta do DB real) =====================
    // JSVM: findFirstRecordByFilter com sort vazio falha/capturado → usar
    // findFirstRecordByData (padrão da prova 1786695118013)
    let lida = null
    try {
      lida = app.findFirstRecordByData('combined_rules', 'slug', SLUG_PROPRIO)
    } catch (_) {
      lida = null
    }
    checar('regra-existe-pos-apply', !!lida, 'não localizada por slug após a gravação')
    if (lida) {
      checar(
        'titulo-exato',
        String(lida.getString('titulo') || '') === TITULO,
        'lido="' + lida.getString('titulo') + '"',
      )
      checar(
        'descricao-verbatim',
        String(lida.getString('descricao') || '') === DESCRICAO,
        'lido="' + String(lida.getString('descricao') || '').slice(0, 120) + '…"',
      )
      checar(
        'categoria-fiscal',
        String(lida.getString('categoria') || '') === 'Fiscal',
        'lido="' + lida.getString('categoria') + '"',
      )
      checar('status-ativo', String(lida.getString('status') || '') === 'ativo', '')
      checar(
        'ordem-unico-fiscal',
        (lida.getInt('ordem') || 0) === ordemProximo &&
          (() => {
            // nenhuma OUTRA regra da categoria Fiscal compartilha a mesma ordem
            const iguais = app.findRecordsByFilter(
              'combined_rules',
              'categoria = "Fiscal" && ordem = ' + (lida.getInt('ordem') || 0),
              '',
              200,
              0,
            )
            const ids = {}
            let duplicados = 0
            for (let i = 0; i < iguais.length; i++) {
              if (iguais[i].id !== lida.id && !ids[iguais[i].id]) {
                ids[iguais[i].id] = true
                duplicados++
              }
            }
            return duplicados === 0
          })(),
        'ordem=' + (lida.getInt('ordem') || 0),
      )
    }
    // Não-regressão: nenhuma regra da categoria Fiscal foi excluída ou trocou de categoria
    try {
      const fiscaisDepois = app.findRecordsByFilter(
        'combined_rules',
        "categoria = 'Fiscal'",
        'ordem',
        200,
        0,
      )
      const idsDepois = {}
      let ausentes = 0
      for (let i = 0; i < fiscaisDepois.length; i++) idsDepois[fiscaisDepois[i].id] = true
      for (let j = 0; j < fiscaisAntes.length; j++) {
        if (!idsDepois[fiscaisAntes[j]]) ausentes++
      }
      checar(
        'nao-regressao-fiscais',
        ausentes === 0,
        ausentes === 0
          ? fiscaisAntes.length +
              ' regras da categoria Fiscal antes, ' +
              fiscaisDepois.length +
              ' depois'
          : ausentes + ' regra(s) da categoria Fiscal deixaram de estar na categoria',
      )
      // nenhuma regra FORA da categoria Fiscal foi tocada (matcher cravado não toca vizinhas)
      let colaterais = 0
      try {
        const todasDepois = app.findRecordsByFilter('combined_rules', 'id != ""', 'ordem', 200, 0)
        for (let i = 0; i < todasDepois.length; i++) {
          const id = todasDepois[i].id
          if (
            String(todasDepois[i].getString('categoria') || '') !== 'Fiscal' &&
            outrosUpdated[id] !== undefined &&
            String(todasDepois[i].getString('updated') || '') !== outrosUpdated[id]
          ) {
            colaterais++
          }
        }
      } catch (_) {}
      checar(
        'matcher-cravado-sem-colaterais',
        colaterais === 0,
        colaterais === 0
          ? 'nenhuma regra fora do tema teve seu campo updated alterado'
          : colaterais + ' regra(s) fora do tema foram modificadas',
      )
    } catch (errNr) {
      checar('nao-regressao-fiscais', false, String(errNr))
    }

    // ===================== ABORTA em caso de falha (padrão 8012/13) =====================
    if (FALSOS.length > 0) {
      throw new Error(
        '[PROVA_MODULO_FISCAL] FALHOU: ' +
          FALSOS.join(', ') +
          ' — migration abortada (regra NÃO registrada de forma confiável)',
      )
    }

    // Persistir o resultado da prova (mesma casa das provas 8012/13) — não re-executa
    try {
      const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      if (cs) {
        let obs = {}
        try {
          const raw = cs.getString('texto_padrao_observacoes')
          if (raw && raw.trim() !== '') {
            const parsed = JSON.parse(raw)
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obs = parsed
          }
        } catch (_) {}
        obs['prova_modulo_fiscal_reg'] = JSON.stringify({
          valido: true,
          quando: new Date().toISOString(),
          mig: '1786695118016',
          slug: SLUG_PROPRIO,
          ordem: ordemProximo,
          provas: provas.map(function (p) {
            return p.prova + (p.valido ? '' : ' [FALHA: ' + p.detalhe + ']')
          }),
        })
        cs.set('texto_padrao_observacoes', JSON.stringify(obs))
        app.save(cs)
      }
    } catch (_) {}
  },
  (app) => {
    // down: idempotente — remove apenas a regra criada por esta migration (pelo slug)
    try {
      const rec = app.findFirstRecordByFilter(
        'combined_rules',
        'slug = "modulo-emissao-notas-area-fiscal-nao-financeiro"',
        '',
        1,
        0,
      )
      if (rec) app.delete(rec)
    } catch (_) {}
  },
)
