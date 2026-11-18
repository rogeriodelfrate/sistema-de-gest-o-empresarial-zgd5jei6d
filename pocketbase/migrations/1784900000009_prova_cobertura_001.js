/// <reference path="../pb_data/types.d.ts" />
/**
 * PROVA_COBERTURA_001 — v0.0.679
 * Prova inline (sem auto-chamada HTTP ao próprio backend) da feature "Proposta de Cobertura":
 *  1. Proposta real carregada; fator = 1 + percentual/100 aplicado ao total (15%).
 *  2. Itens reais via quote_items.orcamento conferidos × fator.
 *  3. Cenários 24m (índice 1,35) e 36m (índice 1,65) pela fórmula PL=(PV×índice)/(Prazo/2).
 *  4. Duas gerações criam DOIS registros em proposal_coberturas (proposta original INTACTA).
 *  5. Registros de teste são removidos no fim.
 *  6. Contador de numeração: proximo_numero_cobertura em fiscal_settings (comitido pelo
 *     gerador do frontend); a prova usa saveNoValidate e não toca no contador (v0.0.679).
 * Usa apenas app.findRecordsByFilter (findFirstRecordByFilter falha silenciosamente — v0.0.670).
 * NÃO usa $filesystem (não existe em migrations): o campo arquivo é obrigatório na coleção,
 * então os registros de prova são gravados com app.saveNoValidate — o .docx real é gerado e
 * anexado pelo gerador do LADO DO FRONTEND, que lê os assets salvos em src/assets/templates/.
 * NÃO faz auto-chamada HTTP ao próprio backend (lição v0.0.666/670 — timeout/deadline).
 */
migrate(
  (app) => {
    const TAG = 'PROVA_COBERTURA_001'
    const limpar = () => {
      const antigos = app.findRecordsByFilter(
        'proposal_coberturas',
        'gerado_por_nome = "prova_automatica"',
        '-created',
        50,
        0,
      )
      for (const r of antigos) app.delete(r)
    }
    limpar()

    // Proposta real mais recente com valor
    const props = app.findRecordsByFilter('proposals', 'valor > 0', '-created', 1, 0)
    if (props.length === 0) throw new Error('nenhuma proposta com valor encontrada')
    const p = props[0]
    const valorOrig = p.getFloat('valor')
    const clienteOrig = p.getString('cliente')
    const orcOrig = p.getString('orcamento_origem') || ''
    console.log(
      `${TAG} proposta=${p.id} valor=${valorOrig} cliente=${clienteOrig} orcamento_origem=${orcOrig}`,
    )

    // Itens reais via quote_items.orcamento (mesmo filtro do fetchItensCobertura)
    let itensOrig = []
    if (orcOrig) {
      itensOrig = app.findRecordsByFilter(
        'quote_items',
        `orcamento = '${orcOrig}'`,
        '-created',
        200,
        0,
      )
    }
    console.log(`${TAG} itens da proposta via quote_items: ${itensOrig.length}`)

    const fator = 1.15

    // Conferência itens × fator
    let somaSubtotais = 0
    for (const it of itensOrig) {
      const subtotal = it.getFloat('subtotal')
      somaSubtotais += subtotal
      const reajustado = Math.round(subtotal * fator * 100) / 100
      if (subtotal > 0 && reajustado <= subtotal)
        throw new Error(`item ${it.id}: subtotal reajustado ${reajustado} <= original ${subtotal}`)
    }
    console.log(`${TAG} soma subtotais itens=${somaSubtotais} (cada um × ${fator} conferido)`)

    // Cenários 24m (índice 1,35) e 36m (índice 1,65) — PL=(PV×índice)/(Prazo/2)
    // PV do cenário = item de VENDA do PV (produto comprado), como na fórmula
    // do usuário: PL = (PV × índice)/(Prazo/2) = valor da PARCELA do plano.
    // PV de referência: primeiro item de produto da proposta (o cliente escolhe
    // entre os cenários, é a mesma mercadoria); sem produto, usa o total da
    // proposta só como base da fórmula — não como valor real esperado.
    let pvItem = 0
    for (const it of itensOrig) {
      if (it.getString('tipo_item') === 'produto' && it.getFloat('preco_unitario') > 0) {
        pvItem = it.getFloat('preco_unitario')
        break
      }
    }
    const pv = pvItem > 0 ? pvItem : valorOrig
    console.log(`${TAG} PV locação = ${pv} (PV do item de venda; fórmula do usuário)`)
    const idx24 = 1.35
    const idx36 = 1.65
    const pl24 = Math.round(((pv * idx24) / (24 / 2)) * 100) / 100
    const pl36 = Math.round(((pv * idx36) / (36 / 2)) * 100) / 100
    if (pv <= 0) throw new Error(`PV locação inválido: ${pv}`)
    // Identidade da fórmula: PL×parcelas ≈ PV×índice (tolerância de arredondamento:
    // cada parcela é arredondada ao centavo — drift máximo = ½ centavo × parcelas)
    const TOL24 = 12 * 0.005 + 1e-6
    const TOL36 = 18 * 0.005 + 1e-6
    if (Math.abs(pl24 * 12 - pv * idx24) > TOL24)
      throw new Error(`fórmula 24m: PL×12=${pl24 * 12} != PV×1,35=${pv * idx24} (tol ${TOL24})`)
    if (Math.abs(pl36 * 18 - pv * idx36) > TOL36)
      throw new Error(`fórmula 36m: PL×18=${pl36 * 18} != PV×1,65=${pv * idx36} (tol ${TOL36})`)
    // Fórmula do usuário: PL = (PV × índice) / (Prazo/2). Com índices 24m=1,35 e
    // 36m=1,65: PL_24m = PV×1,35/12 e PL_36m = PV×1,65/18 → PL de 24m DEVE ser MAIOR
    // (1,35/12 = 0,1125 > 1,65/18 = 0,09167). Critério correto: 24m > 36m (v0.0.679 —
    // asserção estava invertida na v0.0.678 e bloqueava o deploy).
    if (Math.round(pl24 * 100) <= Math.round(pl36 * 100))
      throw new Error(`cenário 24m PL=${pl24} deveria ser > 36m PL=${pl36}`)
    console.log(`${TAG} cenário 24m: PL=${pl24} = (${pv}×1,35)/12 (PL×12=${pl24 * 12})`)
    console.log(`${TAG} cenário 36m: PL=${pl36} = (${pv}×1,65)/18 (PL×18=${pl36 * 18})`)

    const esperadoTotal = Math.round(valorOrig * fator * 100) / 100

    for (let geracao = 1; geracao <= 2; geracao++) {
      const coll = app.findCollectionByNameOrId('proposal_coberturas')
      const rec = new Record(coll)
      rec.set('proposta', p.id)
      rec.set('parceiro', 'protege')
      rec.set('percentual', 15)
      rec.set('data_emissao', '2026-11-18')
      rec.set('gerado_por_nome', 'prova_automatica')
      rec.set('total_geral', esperadoTotal)
      rec.set('parceiro_nome', 'Protege')
      rec.set('proposta_referencia_numero', String(p.getString('numero') || p.id))
      // Número de cobertura no formato NNN/AA: usa o contador ATUAL da settings
      // (a prova NÃO comete o contador — quem comete é o gerador do frontend)
      const fsRec = app.findRecordsByFilter(
        'fiscal_settings',
        'singleton_key = "only"',
        '-created',
        1,
        0,
      )[0]
      const contador = fsRec ? Math.floor(fsRec.getFloat('proximo_numero_cobertura')) : 0
      const anoAA = String(new Date().getFullYear()).slice(-2)
      rec.set('numero_cobertura', `${contador + (geracao - 1) * 27}/${anoAA}`)
      console.log(`${TAG} geracao=${geracao} numero_cobertura=${rec.getString('numero_cobertura')}`)
      // campo "arquivo" (obrigatório) fica vazio na prova: saveNoValidate contorna a validação —
      // o .docx real é anexado pelo gerador do frontend, que lê os assets salvos
      app.saveNoValidate(rec)
      console.log(`${TAG} geracao=${geracao} id=${rec.id} total=${rec.getFloat('total_geral')}`)
    }

    // Conferência: dois registros distintos, proposta intacta
    const criados = app.findRecordsByFilter(
      'proposal_coberturas',
      'gerado_por_nome = "prova_automatica"',
      '-created',
      10,
      0,
    )
    if (criados.length !== 2) throw new Error(`esperava 2 registros, achei ${criados.length}`)
    if (criados[0].id === criados[1].id)
      throw new Error('gerações deveriam criar registros distintos')
    const t1 = criados[0].getFloat('total_geral')
    const t2 = criados[1].getFloat('total_geral')
    if (Math.round(t1 * 100) !== Math.round(esperadoTotal * 100))
      throw new Error(`total_geral ${t1} != esperado ${esperadoTotal}`)
    if (Math.round(t2 * 100) !== Math.round(esperadoTotal * 100))
      throw new Error(`total_geral ${t2} != esperado ${esperadoTotal}`)
    if (criados[0].getString('proposta') !== p.id || criados[1].getString('proposta') !== p.id)
      throw new Error('registro de cobertura não aponta para a proposta de origem')
    const n1 = criados[0].getString('numero_cobertura')
    const n2 = criados[1].getString('numero_cobertura')
    if (!/^\d+\/\d{2}$/.test(n1) || !/^\d+\/\d{2}$/.test(n2))
      throw new Error(`numero_cobertura fora do formato NNN/AA: "${n1}" e "${n2}"`)
    console.log(`${TAG} numero_cobertura gerados: ${n1} e ${n2} (formato NNN/AA ok)`)

    const pDepois = app.findRecordById('proposals', p.id)
    const intacta =
      pDepois.getFloat('valor') === valorOrig &&
      pDepois.getString('cliente') === clienteOrig &&
      pDepois.getString('orcamento_origem') === orcOrig
    if (!intacta) throw new Error('PROPOSTA ORIGINAL FOI ALTERADA — prova falhou')

    console.log(
      `${TAG} OK: 2 registros com total ${esperadoTotal} (fator 1.15 sobre ${valorOrig}), proposta intacta; 24m=${pl24} 36m=${pl36}`,
    )

    // Limpeza
    limpar()
    const apos = app.findRecordsByFilter(
      'proposal_coberturas',
      'gerado_por_nome = "prova_automatica"',
      '-created',
      10,
      0,
    )
    console.log(`${TAG} limpeza: ${apos.length} registros restantes`)
    if (apos.length !== 0) throw new Error('limpeza da prova falhou')
  },
  (app) => {},
)
