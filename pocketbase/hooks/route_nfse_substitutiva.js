/**
 * route_nfse_substitutiva.js — NFS-e SUBSTITUTIVA (Padrão Nacional via Focus NFe /v2/nfsen)
 * =========================================================================================
 * Rota NOVA, arquivo NOVO — NÃO toca route_provider_emit.js (corrompido, Part 2 pendente)
 * nem nenhuma função já validada de outros hooks (regra permanente do projeto).
 *
 * Caso de uso: cliente pediu SUBSTITUTIVA porque o texto (discriminação) da nota saiu
 * diferente do combinado. Mesmo tomador, mesmo código de serviço, mesmo valor; só o texto
 * muda. O módulo Fiscal chama esta rota a partir de uma nota de serviço AUTORIZADA.
 *
 * Padrão NFS-e Nacional — substituição de NFS-e:
 *   Na DPS de substituição (tpAtoDPS = 4 — "Substituição de NFS-e"), os campos
 *   cLocIncid / tpImp / ... não mudam; o que identifica a original é a TAG
 *   <subst / chaveAcessoNFS-eSubstituida> — na API Focus o campo plano é
 *   `chave_acesso_nfse_substituida` (igual à documentação de campos de emissão DPS:
 *   https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html, grupo "Substituição
 *   de NFS-e" — subst/chaveAcessoNFS-eSubstituida).
 *   Além disso, o payload da substituição mantém data_hora_evento e **texto de
 *   justificativa** obrigatórios no padrão Nacional, enviados como campos planos
 *   `data_hora_evento_substituicao` e `justificativa_substituicao`.
 *
 * Endpoint público: POST /backend/v1/fiscal/nfse/substitutiva
 *   body: {
 *     invoice_id: string        — id da nota original AUTORIZADA
 *     nova_discriminacao: string— novo texto da discriminação (único campo alterável)
 *     dry_run: bool (opcional)  — monta/valida o payload e NÃO envia à Focus
 *     justificativa: string (opcional) — default "Substituição por erro de digitação"
 *   }
 *   dry_run => { ok, dry_run: true, payload, validacao }  (nunca grava nada)
 *   normal   => { ok, substitutiva: {...}, original: {...} }
 */
/* eslint-disable */
// @ts-nocheck

const SUBST_ROUTE = '/backend/v1/fiscal/nfse/substitutiva'

routerAdd(
  'POST',
  SUBST_ROUTE,
  (e) => {
    const body = e.requestInfo().body || {}
    const invoiceId = String(body.invoice_id || body.nota_id || '').trim()
    const novaDiscriminacao = String(body.nova_discriminacao || '').trim()
    const isDryRun = body.dry_run === true || String(body.dry_run) === 'true'
    const justificativa =
      String(body.justificativa || '').trim() ||
      'Substituicao de NFS-e por divergencia no texto da discriminacao (pedido do tomador).'

    if (!invoiceId) {
      return e.json(400, { ok: false, error: 'Informe invoice_id da nota original.' })
    }
    if (!novaDiscriminacao || novaDiscriminacao.length < 3) {
      return e.json(400, {
        ok: false,
        error: 'Informe a nova discriminação da nota (mínimo 3 caracteres).',
      })
    }
    if (novaDiscriminacao.length > 2000) {
      return e.json(400, {
        ok: false,
        error: 'Nova discriminação excede 2000 caracteres (limite do padrão NFS-e Nacional).',
      })
    }
    if (!e.auth) {
      return e.json(401, { ok: false, error: 'Autenticação obrigatória.' })
    }

    // ---------- 1. Carregar a nota original ----------
    let invoice = null
    try {
      invoice = $app.findRecordById('invoices', invoiceId)
    } catch (_) {
      invoice = null
    }
    if (!invoice) {
      return e.json(404, { ok: false, error: 'Nota original não encontrada: ' + invoiceId })
    }

    const tipoNota = (invoice.getString('tipo') || '').trim()
    const statusServico = (invoice.getString('status_servico') || '').trim().toLowerCase()
    if (tipoNota !== 'servico') {
      return e.json(400, {
        ok: false,
        error:
          'A substitutiva só se aplica a notas de SERVIÇO (NFS-e). Esta nota é do tipo "' +
          tipoNota +
          '".',
      })
    }
    if (statusServico !== 'autorizada') {
      return e.json(400, {
        ok: false,
        error:
          'Só é possível emitir substitutiva de nota de serviço AUTORIZADA. Status atual: "' +
          (invoice.getString('status_servico') || '?') +
          '".',
      })
    }
    if (invoice.getBool('substituida')) {
      return e.json(400, {
        ok: false,
        error:
          'Esta nota já foi substituída por outra NFS-e (id ' +
          invoice.getString('substituida_por_id') +
          ').',
      })
    }

    const refOriginal = (invoice.getString('numero_provedor') || '').trim()
    if (!refOriginal) {
      return e.json(400, {
        ok: false,
        error:
          'Nota original sem numero_provedor (ref Focus) — impossível referenciar na substituição.',
      })
    }

    // Já existe substitutiva em andamento/autorizada para esta original? (idempotência)
    try {
      const existentes = $app.findRecordsByFilter(
        'invoices',
        `substituindo_id = "${invoice.id}"`,
        '-created',
        1,
        0,
      )
      if (existentes && existentes.length > 0 && existentes[0].getBool('substitutiva')) {
        const sub = existentes[0]
        return e.json(409, {
          ok: false,
          error:
            'Já existe substitutiva para esta nota (id ' +
            sub.id +
            ', status ' +
            sub.getString('status_servico') +
            '). Use-a ou cancele-a antes de emitir outra.',
          substitutiva_id: sub.id,
        })
      }
      // Notas "desdobradas" têm refs múltiplas no numero_provedor ("refA;refB") — bloquear,
      // pois a substituição no padrão Nacional referencia UMA chave de acesso só.
      if (refOriginal.indexOf(';') >= 0) {
        return e.json(400, {
          ok: false,
          error:
            'Nota com múltiplas refs no numero_provedor (desdobrada/agrupada por LC 116). Substituição deve ser feita nota a nota, sobre a fatura filha específica.',
        })
      }
    } catch (_) {}

    // ---------- 2. Dados fiscais da original (mesmo tomador, mesmo código, mesmo valor) ----------
    const clienteId = invoice.getString('cliente')
    let cliente = null
    try {
      if (clienteId) cliente = $app.findRecordById('customers', clienteId)
    } catch (_) {}

    const valorTotal = invoice.getFloat('valor_servicos') || invoice.getFloat('valor') || 0
    if (!(valorTotal > 0)) {
      return e.json(400, { ok: false, error: 'Nota original sem valor de serviços válido.' })
    }

    // Código de serviço: prioriza o gravado nos itens da fatura; cai para o campo da fatura
    let itemListaServico = (invoice.getString('item_lista_servico') || '').trim()
    let codigoLc116 = ''
    let cnaeItem = ''
    try {
      const itens = $app.findRecordsByFilter(
        'invoice_items',
        `fatura = "${invoice.id}"`,
        'created',
        50,
        0,
      )
      for (let i = 0; i < itens.length; i++) {
        const it = itens[i]
        const ils = (it.getString('codigo_municipal') || '').trim()
        if (ils && !itemListaServico) itemListaServico = ils
        const lc = (it.getString('lc116') || '').trim()
        if (lc && !codigoLc116) codigoLc116 = lc
        if (!cnaeItem) cnaeItem = (it.getString('cnae') || '').trim()
      }
    } catch (_) {}
    if (!itemListaServico)
      itemListaServico = (invoice.getString('codigo_servico_municipal') || '').trim()

    // ---------- 3. Config fiscal (emitente) + tomador (fonte da verdade: customers) ----------
    const fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    if (!fs) {
      return e.json(500, {
        ok: false,
        error: 'fiscal_settings não configurado (singleton ausente).',
      })
    }
    const cs = $app.findFirstRecordByData('company_settings', 'singleton_key', 'only')

    const cnpjEmitente = (fs.getString('empresa_cnpj') || '').replace(/\D/g, '')
    const imEmitente = (fs.getString('empresa_inscricao_municipal') || '').trim()
    const codigoMunPrestador =
      (fs.getString('empresa_codigo_municipio_ibge') || '3550308').replace(/\D/g, '').trim() ||
      '3550308'

    // Helpers inline (JSVM: top-level functions não são visíveis dentro do callback —
    // Pool separado; tudo definido como closures locais, padrão dos outros hooks).
    const buildTomador = function (cli) {
      if (!cli) return null
      const doc = String(cli.getString('cnpj') || cli.getString('cpf') || '').replace(/\D/g, '')
      const razao = String(cli.getString('razao_social') || cli.getString('nome') || '').trim()
      if (!razao) return null
      if (!doc || (doc.length !== 11 && doc.length !== 14)) return null
      return {
        razao_social: razao,
        documento: doc,
        telefone: String(cli.getString('telefone') || '').trim(),
        endereco: {
          cep: String(cli.getString('cep') || '').replace(/\D/g, ''),
          logradouro: String(cli.getString('logradouro') || '').trim(),
          numero: String(cli.getString('numero') || '').trim(),
          complemento: String(cli.getString('complemento') || '').trim(),
          bairro: String(cli.getString('bairro') || '').trim(),
          codigo_municipio: String(cli.getString('codigo_municipio_ibge') || '')
            .replace(/\D/g, '')
            .trim(),
        },
      }
    }
    const resolveCIndOp = function (codigoLc116, inv) {
      const clean = String(codigoLc116 || '').replace(/\D/g, '')
      if (clean.indexOf('0305') === 0 || clean.indexOf('305') === 0) return '010103'
      if (clean.indexOf('1401') === 0) return '140101'
      if (clean.indexOf('0105') === 0 || clean.indexOf('105') === 0) return '010501'
      try {
        const contratoId = String(inv.getString('contrato_id') || '').trim()
        if (contratoId) {
          const contrato = $app.findRecordById('contracts', contratoId)
          const tipo = String(contrato.getString('tipo_contrato') || '').toLowerCase()
          if (tipo.indexOf('locacao') >= 0 || tipo.indexOf('locação') >= 0) return '010103'
        }
      } catch (_) {}
      return '100301'
    }
    const getSaoPauloIso = function () {
      // JSVM sem Intl confiável; SP = UTC-3 sem DST desde 2019
      const now = new Date()
      return new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 19)
    }

    const tomador = buildTomador(cliente)
    if (!tomador || !tomador.razao_social || !(tomador.documento && tomador.documento.length > 0)) {
      return e.json(400, {
        ok: false,
        error:
          'Cliente da nota original não encontrado ou sem CPF/CNPJ válido no cadastro — corrija o cadastro antes de emitir a substitutiva.',
      })
    }
    const codMunTomador = (
      (cliente ? (cliente.getString('codigo_municipio_ibge') || '').trim() : '') ||
      (tomador.endereco && tomador.endereco.codigo_municipio) ||
      '3550308'
    ).trim()

    // ---------- 5. Retenção de ISS: REPRODUZ o estado da original ----------
    // A original autorizada já carrega o estado de retenção; a substitutiva deve manter
    // o MESMO tratamento fiscal. Usa a lib canônica (mesma usada na emissão) quando
    // resolvível; sem ela, cai no estado explícito da original.
    let deveReter = false
    let tipoRetencao = 1
    let aliquotaIss = 2.0
    try {
      const fnRet =
        typeof __inlineDeterminarRetencaoIss === 'function' ? __inlineDeterminarRetencaoIss : null
      if (fnRet) {
        // Sem itens completos aqui, usa apenas o cliente (regra "fora do município" etc.)
        const analise = fnRet([], cliente)
        deveReter = !!(analise && analise.deveReterIss)
        tipoRetencao = analise && analise.tipoRetencao ? analise.tipoRetencao : 1
        if (analise && Number(analise.aliquotaIss) > 0) aliquotaIss = Number(analise.aliquotaIss)
      }
    } catch (_) {}
    if (!deveReter) {
      // fallback: estado da original (campos gravados na emissão)
      const tr = invoice.getInt('tipo_retencao_iss') || 0
      if (tr === 2 || tr === 3) {
        deveReter = true
        tipoRetencao = tr
      }
    }

    // ---------- 6. Payload plano Focus /v2/nfsen (mesma forma do route_provider_emit) ----------
    const isoEmissao = getSaoPauloIso()
    const dataCompetencia = isoEmissao.slice(0, 10)
    const cIndOp = resolveCIndOp(codigoLc116, invoice)

    const refSubst = 'SUBST-' + (invoice.getString('numero') || invoice.id) + '-' + Date.now()

    // Numeração da DPS: fonte canônica = fiscal_settings (mesma da emissão em
    // route_provider_emit.js). proxRps/serieRps antes disso eram usados sem
    // nunca terem sido definidos (ReferenceError em runtime — JSVM/Goja).
    const proxRps = fs.getInt('proximo_numero_nfse') || 1
    const serieRps = fs.getInt('serie_nfse') || 1

    const payload = {
      data_emissao: isoEmissao,
      data_competencia: dataCompetencia,
      serie_dps: String(serieRps),
      numero_dps: String(proxRps),
      numero_rps: String(proxRps),
      serie_rps: String(serieRps),
      emitente_dps: 1,
      // tpAtoDPS = 4 → SUBSTITUIÇÃO de NFS-e (Padrão Nacional, Anexo B)
      natureza_operacao: '4',
      codigo_opcao_simples_nacional: fs.getInt('codigo_opcao_simples_nacional') || 1,
      optante_simples_nacional: fs.getInt('optante_simples_nacional') || 2,
      regime_especial_tributacao: 0,
      regime_tributario_simples_nacional: fs.getInt('regime_tributario_simples_nacional') || 1,
      reg_ap_trib_sn: fs.getInt('regime_tributario_simples_nacional') || 1,
      incentivador_cultural: false,

      codigo_municipio_emissora: parseInt(codigoMunPrestador, 10) || 3550308,
      cnpj_prestador: cnpjEmitente,
      inscricao_municipal_prestador: imEmitente || '554433',

      razao_social_tomador: tomador.razao_social,
      codigo_municipio_tomador: parseInt(codMunTomador, 10) || 3550308,
      cep_tomador: (tomador.endereco && tomador.endereco.cep) || '',
      logradouro_tomador: (tomador.endereco && tomador.endereco.logradouro) || '',
      numero_tomador: (tomador.endereco && tomador.endereco.numero) || '',
      complemento_tomador: (tomador.endereco && tomador.endereco.complemento) || '',
      bairro_tomador: (tomador.endereco && tomador.endereco.bairro) || '',
      telefone_tomador: tomador.telefone || '',
      // v0.0.840: sem e-mail no payload — o envio é pelo SMTP próprio (nunca o da Focus)
      email_tomador: '',

      codigo_municipio_prestacao: parseInt(codMunTomador, 10) || 3550308,
      codigo_tributacao_nacional_iss:
        (fs.getString('codigo_tributacao_nacional_iss') || '').trim() || '',
      codigo_nbs: '',
      descricao_servico: novaDiscriminacao.substring(0, 2000),
      valor_servico: valorTotal,
      valor_servicos: valorTotal,
      tributacao_iss: 1,
      tipo_retencao_iss: tipoRetencao,
      iss_retido: deveReter,
      item_lista_servico: itemListaServico || '',
      codigo_indicador_operacao: cIndOp,
      indicador_destinatario: 0,

      // ---- SUBSTITUIÇÃO (Padrão Nacional): referência à NFS-e original ----
      // campo plano Focus = chave de acesso da NFS-e substituída (subst/chaveAcessoNFS-eSubstituida)
      chave_acesso_nfse_substituida: (invoice.getString('chave_acesso_nfse') || '').trim() || '',
      data_hora_evento_substituicao: isoEmissao,
      justificativa_substituicao: justificativa.substring(0, 255),
    }

    if (tomador.documento.length === 11) {
      payload.cpf_tomador = tomador.documento
    } else {
      payload.cnpj_tomador = tomador.documento
    }

    if (deveReter) {
      payload.percentual_aliquota_relativa_municipio = aliquotaIss
      payload.aliquota_iss_retida = aliquotaIss
      payload.base_calculo_iss_retida = valorTotal
      payload.valor_iss_retido = parseFloat(((valorTotal * aliquotaIss) / 100).toFixed(2))
      payload.valor_iss = payload.valor_iss_retido
    } else {
      // E0625: sem retenção, NEM percentual_aliquota_relativa_municipio NEM valor_iss vão
      delete payload.percentual_aliquota_relativa_municipio
      delete payload.valor_iss
    }

    // Tributos federais/Reforma Tributária (IBS/CBS) — builder canônico, se disponível
    try {
      const opSimpNacEnum = fs.getInt('optante_simples_nacional') || 2
      if (typeof buildNfseNacionalTributoCampos === 'function') {
        const trib = buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp)
        const keys = Object.keys(trib)
        for (let k = 0; k < keys.length; k++) payload[keys[k]] = trib[keys[k]]
      }
      // Guarda 7220: remove grupo IBS/CBS/totTrib residual e garante payload plano-limpo
      if (typeof removerGrupoTotTribIbsCbsNfseNacional === 'function') {
        removerGrupoTotTribIbsCbsNfseNacional(payload)
      }
      if (typeof sanitizarPayloadNfseNacional === 'function') sanitizarPayloadNfseNacional(payload)
      if (typeof ordenarPayloadNfseNacional === 'function') ordenarPayloadNfseNacional(payload)
      if (typeof validarEstruturaNfseNacional === 'function') {
        const val = validarEstruturaNfseNacional(payload)
        if (!val.valido && val.erros && val.erros.length > 0) {
          return e.json(400, {
            ok: false,
            error:
              'Validação de estrutura NFS-e Nacional falhou: ' +
              val.erros.join('; ') +
              ' — envio à Focus NFe BLOQUEADO localmente.',
            validacao: val,
            payload,
          })
        }
      }
      if (typeof assertPayloadLimpoNfseNacional === 'function') {
        assertPayloadLimpoNfseNacional(payload, invoice, 'route_nfse_substitutiva /v2/nfsen')
      }
    } catch (errGuardas) {
      return e.json(500, {
        ok: false,
        error:
          'Falha nas guardas canônicas do payload NFS-e Nacional: ' +
          String(errGuardas && errGuardas.message ? errGuardas.message : errGuardas),
      })
    }

    // ---------- 7. DRY-RUN: monta e valida, NÃO envia, NÃO grava ----------
    if (isDryRun) {
      return e.json(200, {
        ok: true,
        dry_run: true,
        original: {
          id: invoice.id,
          numero: invoice.getString('numero'),
          ref_focus: refOriginal,
          chave_acesso: invoice.getString('chave_acesso_nfse') || '',
          status_servico: invoice.getString('status_servico'),
          valor_servicos: valorTotal,
          item_lista_servico: itemListaServico,
          lc116: codigoLc116,
        },
        payload,
      })
    }

    // ---------- 8. Envio real à Focus (/v2/nfsen) ----------
    const token = $os.getenv('FOCUS_NFE_TOKEN') || ''
    const ambiente = ($os.getenv('FOCUS_NFE_AMBIENTE') || 'homologacao').toLowerCase()
    const isProducao = ambiente === 'producao' || ambiente === 'produção'
    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const endpoint = '/v2/nfsen?ref=' + encodeURIComponent(refSubst)
    const authHeader = 'Basic ' + token + ':'

    let res
    try {
      res = $http.send({
        url: baseUrl + endpoint,
        method: 'POST',
        body: JSON.stringify(payload),
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'RD-Gestao-ERP/1.0 (FocusNFe NFS-e Nacional substitutiva /v2/nfsen)',
        },
        timeout: 120,
      })
    } catch (errHttp) {
      return e.json(502, {
        ok: false,
        error:
          'Falha de comunicação com a Focus NFe: ' +
          String(errHttp && errHttp.message ? errHttp.message : errHttp),
      })
    }

    const rawResp = String(res.raw || '')
    let dataFocus = {}
    try {
      dataFocus = JSON.parse(rawResp)
    } catch (_) {
      dataFocus = { raw: rawResp }
    }
    const statusProvedor = String(dataFocus.status || '').toLowerCase()
    const autorizado =
      statusProvedor === 'autorizado' ||
      statusProvedor === 'emitido' ||
      statusProvedor === 'aprovado'

    if (res.statusCode !== 200 && res.statusCode !== 201 && res.statusCode !== 202) {
      // Erro da Focus: registrar falha na original e devolver no padrão dos modais
      try {
        const hist = []
        try {
          const rawH = invoice.getString('historico_status')
          if (rawH) hist.push.apply(hist, JSON.parse(rawH))
        } catch (_) {}
        hist.unshift({
          data: new Date().toISOString(),
          usuario: e.auth.id,
          usuario_nome: e.auth.getString('name') || e.auth.getString('email') || 'Substitutiva',
          status_anterior: invoice.getString('status_servico'),
          novo_status: invoice.getString('status_servico'),
          motivo: 'Tentativa de SUBSTITUTIVA recusada pela Focus: ' + rawResp.substring(0, 500),
        })
        invoice.set('historico_status', JSON.stringify(hist.slice(0, 30)))
        $app.save(invoice)
      } catch (_) {}
      return e.json(502, {
        ok: false,
        error: 'Focus NFe recusou a substitutiva (HTTP ' + res.statusCode + ').',
        detalhes: dataFocus,
      })
    }

    if (!autorizado) {
      return e.json(202, {
        ok: false,
        pending: true,
        error:
          'Focus NFe aceitou o envio mas a nota ainda não está autorizada (status: ' +
          (statusProvedor || 'desconhecido') +
          '). Consulte a nota em /v2/nfsen/' +
          refSubst,
        detalhes: dataFocus,
      })
    }

    const numNfseOficial = String(
      (dataFocus && (dataFocus.numero || dataFocus.numero_nfse || dataFocus.numero_dps)) || '',
    )
    const chaveAcessoSubst = String(
      (dataFocus && (dataFocus.chave_acesso || dataFocus.chaveAcesso || '')) || '',
    )
    const urlPdf = String((dataFocus && (dataFocus.pdf || dataFocus.url_pdf || '')) || '')

    // ---------- 9. Gravar a SUBSTITUTIVA como nova fatura filha + marcar original ----------
    try {
      const invoicesCol = $app.findCollectionByNameOrId('invoices')
      const novaNota = new Record(invoicesCol)
      novaNota.set('numero', (invoice.getString('numero') || '') + '-SUBST')
      novaNota.set('cliente', invoice.getString('cliente'))
      novaNota.set('data_emissao', new Date().toISOString().slice(0, 10))
      novaNota.set('data_vencimento', invoice.getString('data_vencimento'))
      novaNota.set('carteira', invoice.getString('carteira'))
      novaNota.set('link_os', invoice.getString('link_os'))
      novaNota.set('link_proposta', invoice.getString('link_proposta'))
      novaNota.set('link_orcamento', invoice.getString('link_orcamento'))
      novaNota.set('contrato_id', invoice.getString('contrato_id'))
      novaNota.set('endereco_execucao', invoice.getString('endereco_execucao'))
      novaNota.set('fatura_pai', invoice.id)
      novaNota.set('nota_divisao', 'substitutiva')
      novaNota.set('tipo', 'servico')
      novaNota.set('valor', valorTotal)
      novaNota.set('valor_produtos', 0)
      novaNota.set('valor_servicos', valorTotal)
      novaNota.set('observacoes', novaDiscriminacao.substring(0, 2000))
      novaNota.set('provedor', 'focus_nfe')
      novaNota.set('numero_provedor', refSubst)
      novaNota.set(
        'url_provedor',
        '/backend/v1/fiscal/nfe/' + encodeURIComponent(refSubst) + '/danfe',
      )
      novaNota.set('status', 'Emitida')
      novaNota.set('status_servico', 'Autorizada')
      novaNota.set('numero_rps', String(proxRps))
      novaNota.set('serie_rps', String(serieRps))
      if (numNfseOficial) novaNota.set('numero_nfse', numNfseOficial)
      if (chaveAcessoSubst) novaNota.set('chave_acesso_nfse', chaveAcessoSubst)
      if (urlPdf) novaNota.set('url_pdf_provedor', urlPdf)
      novaNota.set('substituindo_id', invoice.id)
      novaNota.set('substitutiva', true)
      novaNota.set('lancamento_financeiro_auto', false)
      novaNota.set(
        'financeiro_status_detalhe',
        'NFS-e SUBSTITUTIVA da ' +
          (invoice.getString('numero') || invoice.id) +
          ' — mesmo valor e mesmo código de serviço, apenas o texto da discriminação mudou. Sem novo lançamento financeiro (receita já lançada pela original).',
      )
      novaNota.set(
        'historico_status',
        JSON.stringify([
          {
            data: new Date().toISOString(),
            usuario: e.auth.id,
            usuario_nome: e.auth.getString('name') || e.auth.getString('email') || 'Substitutiva',
            status_anterior: '—',
            novo_status: 'Autorizada',
            motivo:
              'Substitutiva emitida em substituição à nota ' +
              (invoice.getString('numero') || invoice.id) +
              ' (ref Focus ' +
              refOriginal +
              '). Justificativa: ' +
              justificativa,
          },
        ]),
      )

      $app.save(novaNota)

      // Marca a ORIGINAL como substituída (sem alterar seu status fiscal)
      invoice.set('substituida', true)
      invoice.set('substituida_por_id', novaNota.id)
      let histOrig = []
      try {
        const rawO = invoice.getString('historico_status')
        if (rawO) histOrig = JSON.parse(rawO)
      } catch (_) {}
      histOrig.unshift({
        data: new Date().toISOString(),
        usuario: e.auth.id,
        usuario_nome: e.auth.getString('name') || e.auth.getString('email') || 'Substitutiva',
        status_anterior: invoice.getString('status_servico'),
        novo_status: invoice.getString('status_servico') + ' (substituída)',
        motivo:
          'NFS-e SUBSTITUTIVA ' +
          novaNota.getString('numero') +
          ' emitida com o texto corrigido; original marcada como substituída (status fiscal inalterado).',
      })
      invoice.set('historico_status', JSON.stringify(histOrig.slice(0, 30)))
      $app.save(invoice)

      // Avança o contador de RPS usado
      try {
        const fsAvanco = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
        if (fsAvanco) {
          fsAvanco.set('proximo_numero_nfse', proxRps + 1)
          $app.save(fsAvanco)
        }
      } catch (_) {}

      // Copia os itens da original para a substitutiva (mesmos códigos)
      try {
        const itensCol = $app.findCollectionByNameOrId('invoice_items')
        const itens = $app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${invoice.id}"`,
          'created',
          50,
          0,
        )
        for (let i = 0; i < itens.length; i++) {
          const src = itens[i]
          const novoItem = new Record(itensCol)
          novoItem.set('fatura', novaNota.id)
          novoItem.set('nome_item', src.getString('nome_item'))
          novoItem.set('quantidade', src.getFloat('quantidade'))
          novoItem.set('preco_unitario', src.getFloat('preco_unitario'))
          novoItem.set('subtotal', src.getFloat('subtotal'))
          novoItem.set('codigo_emissao', src.getString('codigo_emissao'))
          novoItem.set('codigo_municipal', src.getString('codigo_municipal'))
          novoItem.set('cnae', src.getString('cnae'))
          novoItem.set('lc116', src.getString('lc116'))
          novoItem.set('lc116_codigo6', src.getString('lc116_codigo6'))
          $app.save(novoItem)
        }
      } catch (_) {}

      return e.json(200, {
        ok: true,
        substitutiva: {
          id: novaNota.id,
          numero: novaNota.getString('numero'),
          ref_focus: refSubst,
          numero_nfse: numNfseOficial,
          chave_acesso: chaveAcessoSubst,
          url_pdf: urlPdf,
          valor: valorTotal,
        },
        original: { id: invoice.id, numero: invoice.getString('numero') },
        dataFocus,
      })
    } catch (errPersist) {
      return e.json(500, {
        ok: false,
        error:
          'Substitutiva AUTORIZADA pela Focus mas falha ao gravar o registro local: ' +
          String(errPersist && errPersist.message ? errPersist.message : errPersist),
        ref_focus: refSubst,
        dataFocus,
      })
    }
  },
  // Middlewares: exige autenticação (mesmo padrão das rotas fiscais existentes)
  $apis.requireAuth(),
)
