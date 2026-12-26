// pocketbase/hooks/route_nfse_substitutiva_v2.js
// POST /backend/v1/fiscal/nfse/substitutiva — NFS-e SUBSTITUTIVA (Padrão Nacional, tpAtoDPS=4).
// Substitui route_nfse_substitutiva.js (excluído — corrompido, erro de sintaxe linha 90).
// Comportamento de produção reproduzido: pré-gravação do rascunho (status='Rascunho' +
// status_servico='Pendente') antes do envio; TRAVA RPS via lib_rps_faixa_guard.js (require
// inline com fallback globalThis — handlers JSVM não veem globais de outros arquivos);
// reserva de RPS antes do $http.send com retry E0014/EDOC141 (número queimado) até 3x
// (mínimo 1630); polling de consulta quando o provedor fica "processando".
// Restrições JSVM: sem spread, sem optional chaining.
routerAdd(
  'POST',
  '/backend/v1/fiscal/nfse/substitutiva',
  (e) => {
    var negar = function (status, msg, extra) {
      var corpo = { ok: false, error: msg }
      if (extra) for (var k in extra) corpo[k] = extra[k]
      return e.json(status, corpo)
    }
    try {
      // ---------- 1. Body + validação da nota original ----------
      var body = (e.requestInfo() && e.requestInfo().body) || {}
      var invoiceId = String(body.invoice_id || '').trim()
      var novaDiscriminacao = String(body.nova_discriminacao || '').trim()
      var justificativa = String(body.justificativa || '').trim()
      if (!invoiceId) return negar(400, 'invoice_id é obrigatório.')
      if (!justificativa) return negar(400, 'Justificativa da substituição é obrigatória.')
      var invoice = $app.findRecordById('invoices', invoiceId)
      if (!invoice) return negar(404, 'Nota original não encontrada.')
      if (invoice.getBool('substituida'))
        return negar(400, 'Nota original já foi substituída — não é possível substituir novamente.')
      if ((invoice.getString('status_servico') || '') !== 'Autorizada')
        return negar(
          400,
          'Somente NFS-e AUTORIZADA pode ser substituída (status atual: ' +
            (invoice.getString('status_servico') || 'vazio') +
            ').',
        )
      var valorTotal = invoice.getFloat('valor') || invoice.getFloat('valor_servicos') || 0
      if (!(valorTotal > 0)) return negar(400, 'Nota original sem valor válido.')
      var clienteId = (invoice.getString('cliente') || '').trim()
      var cliente = null
      try {
        cliente = $app.findRecordById('customers', clienteId)
      } catch (_) {
        cliente = null
      }
      if (!cliente) return negar(400, 'Cliente da nota original não encontrado no cadastro.')
      var refOriginal = (
        invoice.getString('numero_provedor') ||
        invoice.getString('numero') ||
        invoiceId
      ).trim()
      var numeroOriginalNota = (invoice.getString('numero') || invoice.id).trim()

      // ---------- 2. Itens da original (códigos fiscais + descrição) ----------
      var itensOrig = []
      try {
        itensOrig = $app.findRecordsByFilter(
          'invoice_items',
          'fatura = "' + invoice.id + '"',
          '-created',
          50,
          0,
        )
      } catch (_) {
        itensOrig = []
      }
      var itemListaServico = (invoice.getString('item_lista_servico') || '').trim()
      var codigoLc116 = '',
        codTrib6Item = '',
        codigoNbs = '',
        textoItens = ''
      var temRet = false,
        temSemRet = false
      var SUBITENS_RETEM = [
        '3.05',
        '7.02',
        '7.04',
        '7.05',
        '7.09',
        '7.10',
        '7.12',
        '7.16',
        '7.17',
        '7.19',
        '11.02',
        '17.05',
        '17.10',
      ]
      var retemLc = function (c) {
        var dv = String(c || '').replace(/\D/g, '')
        if (!dv) return false
        for (var r = 0; r < SUBITENS_RETEM.length; r++) {
          var sd = SUBITENS_RETEM[r].replace(/\D/g, '')
          if (dv.length >= 3 && (dv === sd || dv.indexOf(sd) === 0)) return true
        }
        return false
      }
      for (var i0 = 0; i0 < itensOrig.length; i0++) {
        var it0 = itensOrig[i0]
        if (!codigoLc116) codigoLc116 = (it0.getString('lc116') || '').trim()
        if (!codTrib6Item) codTrib6Item = (it0.getString('lc116_codigo6') || '').trim()
        if (!codigoNbs) codigoNbs = (it0.getString('codigo_nbs') || '').trim()
        if (!itemListaServico) itemListaServico = (it0.getString('codigo_municipal') || '').trim()
        if (retemLc((it0.getString('lc116') || '').trim())) temRet = true
        else temSemRet = true
        var nomeD = (it0.getString('nome_item') || it0.getString('descricao') || '').trim()
        if (!nomeD) continue
        var qtdD = it0.getFloat('quantidade') || 1
        var subD = it0.getFloat('subtotal') || 0
        var uniD = it0.getFloat('preco_unitario') || 0
        var valTxtD =
          uniD > 0 && qtdD > 1
            ? '(R$ ' +
              uniD.toFixed(2).replace('.', ',') +
              ' cada — R$ ' +
              subD.toFixed(2).replace('.', ',') +
              ' no total)'
            : '(R$ ' + subD.toFixed(2).replace('.', ',') + ')'
        textoItens =
          (textoItens ? textoItens + '; ' : '') + String(qtdD) + 'x ' + nomeD + ' ' + valTxtD
      }
      // Descrição: itens + local de execução + nova discriminacao + frase de referência
      var localExec = ''
      try {
        var endId = (invoice.getString('endereco_execucao') || '').trim()
        if (endId) {
          var endRec = $app.findRecordById('client_addresses', endId)
          if (endRec)
            localExec = String(
              endRec.getString('titulo') ||
                endRec.getString('nome') ||
                endRec.getString('descricao') ||
                endRec.getString('apelido') ||
                '',
            ).trim()
        }
      } catch (_) {}
      var descricaoFinal = textoItens
        ? textoItens + (localExec ? ' — Local da execução: ' + localExec : '')
        : (invoice.getString('observacoes') || '').trim()
      if (novaDiscriminacao)
        descricaoFinal = descricaoFinal
          ? descricaoFinal + ' | ' + novaDiscriminacao
          : novaDiscriminacao
      try {
        var numOf = (invoice.getString('numero_nfse') || '').trim()
        var rawEm = String(invoice.getString('data_emissao') || invoice.getString('created') || '')
        var dataEmissaoBr = rawEm ? rawEm.substring(0, 10).split('-').reverse().join('/') : ''
        var dataCancelBr = ''
        var rawHist = invoice.getString('historico_status') || ''
        if (rawHist) {
          var histArr = JSON.parse(rawHist)
          if (Array.isArray(histArr)) {
            for (var h = 0; h < histArr.length; h++) {
              var novoSt = String((histArr[h] && histArr[h].novo_status) || '')
              if (novoSt === 'Cancelada' || novoSt === 'Cancelado') {
                var dh = String((histArr[h] && histArr[h].data) || '')
                if (dh) dataCancelBr = dh.substring(0, 10).split('-').reverse().join('/')
                break
              }
            }
          }
        }
        if (numOf && dataEmissaoBr) {
          var frase =
            'NFS-e substitutiva da NFS-e nº ' +
            numOf +
            ', emitida em ' +
            dataEmissaoBr +
            (dataCancelBr ? ' e cancelada em ' + dataCancelBr : '') +
            '. '
          if (descricaoFinal.toLowerCase().indexOf('nfs-e substitutiva') !== 0)
            descricaoFinal = frase + descricaoFinal
        }
      } catch (_) {}
      if (!descricaoFinal) descricaoFinal = 'Substituição da NFS-e ' + numeroOriginalNota + '.'
      descricaoFinal = descricaoFinal.substring(0, 2000)

      // ---------- 3. Config fiscal + emitente + tomador ----------
      var fs = $app.findFirstRecordByFilter('fiscal_settings')
      if (!fs) return negar(500, 'fiscal_settings não configurado (singleton ausente).')
      var cs = null
      try {
        cs = $app.findFirstRecordByFilter('company_settings')
      } catch (_) {
        cs = null
      }
      var cnpjEmitente = (fs.getString('empresa_cnpj') || '').replace(/\D/g, '')
      if (!cnpjEmitente) return negar(500, 'CNPJ do emitente ausente em fiscal_settings.')
      var imEmitente = (
        fs.getString('empresa_im') ||
        (cs ? cs.getString('im') : '') ||
        '554433'
      ).trim()
      var codigoMunPrestador =
        (fs.getString('empresa_codigo_municipio_ibge') || '3550308').replace(/\D/g, '').trim() ||
        '3550308'
      var razaoTomador = String(
        cliente.getString('nome_razao') ||
          cliente.getString('razao_social') ||
          cliente.getString('nome') ||
          cliente.getString('nome_fantasia') ||
          '',
      ).trim()
      var docTomador = String(
        cliente.getString('documento') ||
          cliente.getString('cnpj') ||
          cliente.getString('cpf') ||
          '',
      ).replace(/\D/g, '')
      if (!razaoTomador || (docTomador.length !== 11 && docTomador.length !== 14))
        return negar(
          400,
          'Cliente da nota original sem razão social ou CPF/CNPJ válido no cadastro — corrija o cadastro antes de emitir a substitutiva.',
        )
      var tomadorEndereco = {
        cep: String(cliente.getString('cep') || '').replace(/\D/g, ''),
        logradouro: String(cliente.getString('logradouro') || '').trim(),
        numero: String(cliente.getString('numero') || '').trim(),
        complemento: String(cliente.getString('complemento') || '').trim(),
        bairro: String(cliente.getString('bairro') || '').trim(),
        codigo_municipio: String(cliente.getString('codigo_municipio_ibge') || '')
          .replace(/\D/g, '')
          .trim(),
      }
      var codMunTomador = (tomadorEndereco.codigo_municipio || '3550308').trim()
      // Data/hora de Brasília — FONTE ÚNICA lib_data_brasilia.js (v0.0.1181):
      // este arquivo NÃO mantém mais fórmula própria. require INLINE no callback
      // com fallback globalThis (padrão provado v0.0.942). Sem a lib, lança erro —
      // a emissão é abortada ANTES do POST (nunca transmitir sem a fonte canônica;
      // evita rejeição [E0008] "data de emissão posterior ao processamento").
      // FIX v0.0.1186 (REC-171, aborto "lib indisponível"): (1) o catch do
      // require LOGA a causa real ([LIB_CARREGADA][FALHA]); (2) FALLBACK
      // EMBUTIDO — se a lib NÃO carregar E o globalThis estiver nulo, a
      // emissão SEGUE com a fórmula canônica PROVADA (v0.0.1128/1159) embutida
      // aqui: instante − 3h montado campo a campo em UTC com offset -03:00
      // (NUNCA instante UTC re-rotulado), e guarda drift ±2 min equivalente.
      // MARGEM v0.0.1191 (idêntica à lib_data_brasilia.js): corrida de relógios
      // com a SEFAZ — dhEmi montada no instante exato do envio chega segundos
      // "no futuro" e é rejeitada [E0008] (REC-171, 26/12 12:15 e 12:43 UTC).
      // Todo instante é recuado DHEMI_MARGEM_SEGURANCA_MINUTOS antes do −3h/offset -03:00.
      var DHEMI_MARGEM_SEGURANCA_MINUTOS = 5
      // Janela da guarda: margem (5) + 1 min — nunca bloqueia a nota pela própria margem.
      var DHEMI_GUARDA_PASTA_MINUTOS = 6
      var getSaoPauloIsoDateTimeFallbackSubst = function () {
        var p2FbSubst = function (n) {
          return String(n).length < 2 ? '0' + String(n) : String(n)
        }
        var dFbSubst = new Date(
          Date.now() - DHEMI_MARGEM_SEGURANCA_MINUTOS * 60 * 1000 - 3 * 60 * 60 * 1000,
        )
        return (
          dFbSubst.getUTCFullYear() +
          '-' +
          p2FbSubst(dFbSubst.getUTCMonth() + 1) +
          '-' +
          p2FbSubst(dFbSubst.getUTCDate()) +
          'T' +
          p2FbSubst(dFbSubst.getUTCHours()) +
          ':' +
          p2FbSubst(dFbSubst.getUTCMinutes()) +
          ':' +
          p2FbSubst(dFbSubst.getUTCSeconds()) +
          '-03:00'
        )
      }
      var assertDhEmiBrasiliaFallbackSubst = function (isoEmissao, caminho) {
        // FIX v0.0.1186b: `new Date('...-03:00')` JÁ embute o offset no parse —
        // comparar contra Date.now() é o drift real (now-3h somava +3h fantasma).
        // JANELA v0.0.1191: até 6 min no passado (margem 5 + 1) e NUNCA no futuro —
        // a guarda não bloqueia a nota por causa da própria margem de segurança.
        var enviadoFbSubst = new Date(String(isoEmissao))
        var agoraEnvioFbSubst = Date.now()
        var driftFbSubst = enviadoFbSubst.getTime() - agoraEnvioFbSubst
        if (!(driftFbSubst > -DHEMI_GUARDA_PASTA_MINUTOS * 60 * 1000 && driftFbSubst < 120000)) {
          throw new Error(
            'GUARDA [PROVA_DHEMI][GUARDA] (' +
              caminho +
              '): dhEmi fora da janela de segurança (fallback embutido) — transmissão bloqueada antes do POST (E0008).',
          )
        }
        console.log(
          '[PROVA_DHEMI] (' +
            caminho +
            ') agora_do_envio=' +
            new Date(agoraEnvioFbSubst).toISOString() +
            ' dhEmi_da_DPS=' +
            String(isoEmissao) +
            ' margem_aplicada_ms=' +
            String(agoraEnvioFbSubst - enviadoFbSubst.getTime()) +
            ' (fuso de Brasília real, fórmula embutida — fallback da lib, margem ' +
            String(DHEMI_MARGEM_SEGURANCA_MINUTOS) +
            ' min)',
        )
        return true
      }
      var resolveLibDataBrasiliaSubst = function () {
        try {
          // PRIMÁRIO (v0.0.1184): template literal INLINE — ÚNICO formato que o
          // loader do JSVM reconhece (concatenação retorna GoError Invalid module).
          // Fallback: globalThis.
          const libDbSubst = require(`${__hooks}/lib_data_brasilia.js`)
          console.log('[LIB_CARREGADA] lib_data_brasilia.js (route_nfse_substitutiva_v2)')
          return libDbSubst
        } catch (errLdbSubst) {
          // FIX v0.0.1186: a causa real da falha agora é LOGADA — nunca mais
          // erro engolido em silêncio (era assim que ninguém diagnosticava).
          console.error('[LIB_CARREGADA][FALHA] lib_data_brasilia.js: ' + String(errLdbSubst))
          var gFbSubst = typeof globalThis !== 'undefined' ? globalThis.__libDataBrasilia : null
          if (gFbSubst) return gFbSubst
          // FALLBACK EMBUTIDO: lib falhou e globalThis nulo → fórmula provada local
          console.warn(
            '[PROVA_DHEMI][FALLBACK] usando fórmula embutida (lib não carregou: ' +
              String(errLdbSubst) +
              ')',
          )
          return {
            getSaoPauloIsoDateTime: getSaoPauloIsoDateTimeFallbackSubst,
            assertDhEmiBrasilia: assertDhEmiBrasiliaFallbackSubst,
            __fallbackEmbutido: true,
          }
        }
      }
      var assertDhEmiBrasiliaCaminhoSubst = function (isoEmissao, caminho) {
        var libDhemiSubst = resolveLibDataBrasiliaSubst()
        // v0.0.1186: com o fallback embutido, lib indisponível NÃO aborta mais —
        // a guarda drift ±2 min roda na fórmula equivalente local.
        if (!libDhemiSubst || typeof libDhemiSubst.assertDhEmiBrasilia !== 'function') {
          assertDhEmiBrasiliaFallbackSubst(isoEmissao, caminho)
          return
        }
        if (!libDhemiSubst.assertDhEmiBrasilia(isoEmissao, caminho)) {
          throw new Error(
            'GUARDA [PROVA_DHEMI][GUARDA] (' +
              caminho +
              '): dhEmi fora do instante real de Brasília — transmissão bloqueada antes do POST (E0008).',
          )
        }
      }
      var libDhemiSubst0 = resolveLibDataBrasiliaSubst()
      // v0.0.1186: com o fallback embutido, NÃO aborta mais por lib ausente —
      // guarda defensiva mantida (nunca deve disparar).
      if (!libDhemiSubst0 || typeof libDhemiSubst0.getSaoPauloIsoDateTime !== 'function') {
        throw new Error(
          'GUARDA [PROVA_DHEMI][GUARDA]: lib_data_brasilia.js indisponível nesta VM e fallback embutido falhou — emissão da substitutiva abortada antes do POST.',
        )
      }
      var isoEmissao = libDhemiSubst0.getSaoPauloIsoDateTime()
      var dataCompetencia = isoEmissao.slice(0, 10)
      // FIX E0008 (v0.0.1181): prova + GUARDA drift ±2 min antes do POST —
      // instante de Brasília real com offset -03:00, NUNCA instante UTC
      // re-rotulado (adiantava 3h e a SEFAZ rejeitava [E0008] "data de emissão
      // posterior ao processamento").
      assertDhEmiBrasiliaCaminhoSubst(
        isoEmissao,
        'substitutiva v2 (route_nfse_substitutiva /v2/nfsen)',
      )
      console.log(
        '[PROVA_DHEMI] (substitutiva v2) dhEmi da DPS enviada: ' +
          isoEmissao +
          ' (fuso de Brasília real, fonte única lib_data_brasilia.js)',
      )
      // cIndOp (6 dígitos oficiais) e cTribNacional (6 dígitos) — regra canônica inline
      var lcClean = String(codigoLc116 || '').replace(/\D/g, '')
      var cIndOp = '100301'
      if (lcClean.indexOf('0305') === 0 || lcClean.indexOf('305') === 0) cIndOp = '010103'
      else if (lcClean.indexOf('1401') === 0 || lcClean.indexOf('1406') === 0) cIndOp = '140101'
      else if (lcClean.indexOf('0105') === 0 || lcClean.indexOf('105') === 0) cIndOp = '010501'
      else if (lcClean.indexOf('1701') === 0) cIndOp = '170201'
      // FIX cTribNac (v0.0.1178, alinhado ao caminho manual): o código nacional
      // NUNCA é derivado/inventado do grupo LC 116. ACHADO PROVADO NO BANCO: a
      // NFS-047 NUNCA foi transmitida (rascunho, provedor=manual); a nota
      // autorizada do mesmo tipo é a NFS-045 (REC045_SRV_mwwch82c, Salvador
      // 25/11) com cTribNac COM o código oficial de 6 dígitos (14.01.01). E a
      // recusa real da REC-171 (25/12 16:45, erro_validacao_schema 44:0
      // "xDescServ: This element is not expected") provou que "presente e
      // VAZIO" no JSON é INSUFICIENTE — a Focus recebe a string vazia e NÃO
      // escreve <cTribNac> no XML. Sem código oficial de 6 dígitos
      // (lc116_codigo6), a emissão é BLOQUEADA pela guarda antes do POST.
      var codTribNacionalIss = String(codTrib6Item || '').replace(/\D/g, '')
      if (!codTribNacionalIss || codTribNacionalIss.length !== 6) {
        console.log(
          '[PROVA_E0312] (substitutiva) cadastro sem codigo nacional oficial de 6 digitos (lc116_codigo6="' +
            String(codTrib6Item || '') +
            '") — emissao sera BLOQUEADA pela guarda pre-transmissao (vazio nao escreve <cTribNac> no XML; recusa 44:0 xDescServ da REC-171). Nunca derivado do grupo LC 116.',
        )
        codTribNacionalIss = ''
      }
      if (!codigoNbs) codigoNbs = '101061300'
      if (!itemListaServico) itemListaServico = '07498'

      // ---------- 4. Retenção de ISS (PJ + LC 116 sujeito a retenção; órgãos públicos) ----------
      var isPj = docTomador.length === 14
      var regL = String(cliente.getString('regime_tributario_tomador') || '').toLowerCase()
      var clsL = String(cliente.getString('classificacao') || '').toLowerCase()
      var isOrgaoSem =
        regL.indexOf('orgao_publico_sem_retencao') !== -1 ||
        clsL.indexOf('órgão público sem retenção') !== -1 ||
        clsL.indexOf('orgao publico sem retencao') !== -1
      var isOrgaoCom =
        !isOrgaoSem &&
        (regL.indexOf('orgao_publico') !== -1 ||
          clsL.indexOf('órgão público') !== -1 ||
          clsL.indexOf('orgao publico') !== -1)
      if (isPj && temRet && temSemRet)
        return negar(
          400,
          'Emissão mista bloqueada: itens com retenção obrigatória de ISS e itens sem retenção não podem ser faturados na mesma NFS-e (substitutiva herda os itens da original).',
        )
      var deveReter = false,
        tipoRetencao = 1
      if (isOrgaoCom) {
        deveReter = true
        tipoRetencao = 2
      } else if (!isOrgaoSem && isPj && temRet) {
        deveReter = true
        tipoRetencao = 2
      }
      if (!deveReter) {
        var tr = invoice.getInt('tipo_retencao_iss') || 0
        if (tr === 2 || tr === 3) {
          deveReter = true
          tipoRetencao = tr
        }
      }
      // Alíquota ISS (Simples Anexo III via RBT12; piso 2%, teto 5%)
      var aliquotaIss = 2.0
      try {
        var TABELA = [
          { limite: 180000.0, nominal: 0.06, deducao: 0.0, pctIss: 33.5 },
          { limite: 360000.0, nominal: 0.112, deducao: 9360.0, pctIss: 32.0 },
          { limite: 720000.0, nominal: 0.135, deducao: 17640.0, pctIss: 32.5 },
          { limite: 1800000.0, nominal: 0.16, deducao: 35640.0, pctIss: 32.5 },
          { limite: 3600000.0, nominal: 0.21, deducao: 125640.0, pctIss: 33.5 },
          { limite: 4800000.0, nominal: 0.33, deducao: 648000.0, pctIss: 0.0 },
        ]
        var rbt12 = 0
        var lanc = $app.findRecordsByFilter(
          'accounting_invoices',
          'valor_total > 0',
          '-competencia',
          500,
          0,
        )
        for (var l = 0; l < lanc.length; l++) rbt12 += lanc[l].getFloat('valor_total') || 0
        var faixa = TABELA[TABELA.length - 1]
        for (var f = 0; f < TABELA.length; f++) {
          if (rbt12 <= TABELA[f].limite) {
            faixa = TABELA[f]
            break
          }
        }
        var aliqEfetiva = faixa.nominal
        if (rbt12 > 180000.0 && faixa.deducao > 0 && rbt12 > 0)
          aliqEfetiva = (rbt12 * faixa.nominal - faixa.deducao) / rbt12
        if (aliqEfetiva < 0.06) aliqEfetiva = 0.06
        var aliqIssCalc = aliqEfetiva * (faixa.pctIss / 100)
        if (aliqIssCalc < 0.02) aliqIssCalc = 0.02
        if (aliqIssCalc > 0.05) aliqIssCalc = 0.05
        if (aliqIssCalc > 0) aliquotaIss = Number((aliqIssCalc * 100).toFixed(2))
      } catch (errRbt) {
        console.warn(
          '[NFSE_SUBST_V2] RBT12 indisponível, usando alíquota padrão: ' +
            String(errRbt && errRbt.message ? errRbt.message : errRbt),
        )
      }
      var cTribMun3 = ''
      try {
        var cleanTrib = String(
          fs.getString('codigo_tributacao_municipal') ||
            (cs ? cs.getString('codigo_tributacao_municipal') : '') ||
            '',
        ).replace(/\D/g, '')
        if (cleanTrib && cleanTrib !== '001' && cleanTrib !== '1')
          cTribMun3 = cleanTrib.length === 3 ? cleanTrib : ('000' + cleanTrib).slice(-3)
      } catch (_) {}

      // ---------- 5. Numeração RPS: contador + piso local + TRAVA DE FAIXA + reserva ----------
      // Reserva ANTES do envio (nunca reutiliza número, mesmo de nota cancelada/rejeitada).
      var carregarGuard = function () {
        var g = null
        try {
          // PRIMÁRIO (v0.0.1184): template literal INLINE (padrão provado v0.0.942).
          g = require(`${__hooks}/lib_rps_faixa_guard.js`)
          console.log('[LIB_CARREGADA] lib_rps_faixa_guard.js (route_nfse_substitutiva_v2)')
        } catch (errReqGuard) {
          g = null
        }
        if (!g && typeof globalThis !== 'undefined') g = globalThis.__rpsFaixaGuard
        return g
      }
      var reservarRps = function (minimo) {
        var fsR = $app.findFirstRecordByFilter('fiscal_settings')
        var candidato = (fsR ? fsR.getInt('proximo_numero_nfse') : 0) || 1
        var fonte = 'contador fiscal_settings'
        try {
          var maxLocal = 0
          var recs = $app.findRecordsByFilter('invoices', "numero_rps != ''", '-created', 200, 0)
          for (var i = 0; i < recs.length; i++) {
            var v = parseInt(recs[i].getString('numero_rps'), 10)
            if (!isNaN(v) && v > maxLocal) maxLocal = v
          }
          if (maxLocal >= candidato) {
            candidato = maxLocal + 1
            fonte = 'piso local (maior numero_rps gravado em invoices) + 1'
          }
        } catch (errPiso) {
          console.error(
            '[NFSE_SUBST_V2][RPS] falha no piso local: ' +
              String(errPiso && errPiso.message ? errPiso.message : errPiso),
          )
        }
        if (minimo && candidato < minimo) candidato = minimo
        var g = carregarGuard()
        try {
          if (g && g.aplicarTravaFaixaRps) {
            var resG = g.aplicarTravaFaixaRps($app, candidato)
            if (resG && resG.numero > 0 && resG.numero !== candidato) {
              candidato = resG.numero
              fonte = 'trava de faixa (lib_rps_faixa_guard): salto para 1700'
            }
          }
        } catch (errGuard) {
          console.warn(
            '[RPS_FAIXA_GUARD] (substitutiva_v2) falha nao-bloqueante: ' +
              String(errGuard && errGuard.message ? errGuard.message : errGuard),
          )
        }
        try {
          if (fsR) {
            // GUARDA NUMERAÇÃO (v0.0.1124): reserva atômica é escrita automática no
            // contador — só AVANÇA (ajuste manual vence; log PROVA_NUMERACAO_).
            // Bloqueada: transmite com o valor vigente do contador.
            var guardResSub = null
            try {
              // PRIMÁRIO (v0.0.1184): template literal INLINE (padrão provado v0.0.942).
              guardResSub = require(`${__hooks}/lib_numeracao_guard.js`)
              console.log(
                '[LIB_CARREGADA] lib_numeracao_guard.js (route_nfse_substitutiva_v2/reserva)',
              )
            } catch (errGuardResSub) {
              guardResSub = typeof globalThis !== 'undefined' ? globalThis.__numeracaoGuard : null
            }
            if (guardResSub && guardResSub.protegerEscritaProximoNumeroNfse) {
              var resGuardResSub = guardResSub.protegerEscritaProximoNumeroNfse(
                $app,
                fsR,
                candidato + 1,
                'route_nfse_substitutiva_v2/reserva_RPS',
                'reserva atomica de RPS ' + candidato + ' para transmissao da substitutiva',
              )
              if (resGuardResSub && resGuardResSub.valor) {
                candidato = resGuardResSub.valor - 1
              }
            }
          }
        } catch (errReserva) {
          console.error(
            '[NFSE_SUBST_V2][RPS] falha ao persistir reserva: ' +
              String(errReserva && errReserva.message ? errReserva.message : errReserva),
          )
        }
        console.log(
          '[NFSE_SUBST_V2][RPS] RPS ' +
            candidato +
            ', fonte: ' +
            fonte +
            ' — RESERVADO antes do envio',
        )
        return candidato
      }
      var serieRps = fs.getInt('serie_nfse') || 1
      var proxRps = reservarRps(0)

      // ---------- 6. Payload plano Focus /v2/nfsen (mesma forma da emissão normal) ----------
      var refSubst = 'SUBST-' + (invoice.getString('numero') || invoice.id) + '-' + Date.now()
      var pctTribSN =
        Math.round(
          (fs.getFloat('aliquota_simples') || (cs ? cs.getFloat('aliquota_simples') : 0) || 2.0) *
            100,
        ) / 100
      var payload = {
        data_emissao: isoEmissao,
        data_competencia: dataCompetencia,
        serie_dps: String(serieRps),
        numero_dps: String(proxRps),
        numero_rps: String(proxRps),
        serie_rps: String(serieRps),
        emitente_dps: 1,
        natureza_operacao: '4',
        codigo_opcao_simples_nacional: '3',
        optante_simples_nacional: '3',
        regime_especial_tributacao: 0,
        regime_tributario_simples_nacional: 1,
        reg_ap_trib_sn: 1,
        incentivador_cultural: false,
        codigo_indicador_operacao: cIndOp,
        codigo_municipio_emissora: parseInt(codigoMunPrestador, 10) || 3550308,
        cnpj_prestador: cnpjEmitente,
        inscricao_municipal_prestador: imEmitente || '554433',
        razao_social_tomador: razaoTomador,
        codigo_municipio_tomador: parseInt(codMunTomador, 10) || 3550308,
        cep_tomador: tomadorEndereco.cep || '',
        logradouro_tomador: tomadorEndereco.logradouro || '',
        numero_tomador: tomadorEndereco.numero || '',
        complemento_tomador: tomadorEndereco.complemento || '',
        bairro_tomador: tomadorEndereco.bairro || '',
        telefone_tomador: String(cliente.getString('telefone') || '').trim(),
        email_tomador: '',
        codigo_municipio_prestacao: parseInt(codMunTomador, 10) || 3550308,
        codigo_tributacao_nacional_iss: codTribNacionalIss,
        codigo_nbs: codigoNbs,
        valor_servico: valorTotal,
        valor_servicos: valorTotal,
        tributacao_iss: 1,
        tipo_retencao_iss: tipoRetencao,
        iss_retido: deveReter,
        item_lista_servico: itemListaServico || '',
        indicador_destinatario: 0,
        descricao_servico: descricaoFinal,
        finalidade_emissao: '0',
        consumidor_final: 0,
        situacao_tributaria_pis_cofins: '01',
        percentual_total_tributos_simples_nacional: pctTribSN,
        chave_acesso_nfse_substituida: (invoice.getString('chave_acesso_nfse') || '').trim(),
        data_hora_evento_substituicao: isoEmissao,
        justificativa_substituicao: justificativa.substring(0, 255),
      }
      if (cTribMun3) payload.codigo_tributacao_municipal_iss = cTribMun3
      if (docTomador.length === 11) payload.cpf_tomador = docTomador
      else payload.cnpj_tomador = docTomador
      if (deveReter) {
        payload.percentual_aliquota_relativa_municipio = aliquotaIss
        payload.aliquota_iss_retida = aliquotaIss
        payload.base_calculo_iss_retida = valorTotal
        payload.valor_iss_retido = parseFloat(((valorTotal * aliquotaIss) / 100).toFixed(2))
        payload.valor_iss = payload.valor_iss_retido
      }
      // Sanitização (E0592/E0160): nenhuma estrutura aninhada
      payload.servico = undefined
      payload.valores = undefined
      payload.trib = undefined
      payload.totTrib = undefined
      payload.totTribSN = undefined
      payload.indTotTrib = undefined

      // ---------- 7. Pré-gravação do rascunho (status='Rascunho' + status_servico='Pendente') ----------
      var proxNumero = 0
      try {
        var recsNum = $app.findRecordsByFilter('invoices', 'numero ~ "REC-"', '-created', 200, 0)
        for (var n = 0; n < recsNum.length; n++) {
          var m = String(recsNum[n].getString('numero') || '').match(/REC-0*(\d+)/)
          if (m && parseInt(m[1], 10) > proxNumero) proxNumero = parseInt(m[1], 10)
        }
      } catch (_) {}
      var novoNumero = 'REC-' + (proxNumero + 1)
      var usuarioId = (e.auth && e.auth.id) || ''
      var usuarioNome =
        (e.auth && (e.auth.getString('name') || e.auth.getString('email'))) || 'Substitutiva'
      var pushHist = function (rec, anterior, novo, motivo) {
        var hist = []
        try {
          var raw = rec.getString('historico_status')
          if (raw) {
            var arr = JSON.parse(raw)
            if (Array.isArray(arr)) hist = arr
          }
        } catch (_) {}
        hist.unshift({
          data: new Date().toISOString(),
          usuario: usuarioId,
          usuario_nome: usuarioNome,
          status_anterior: anterior || '',
          novo_status: novo || '',
          motivo: motivo || '',
        })
        rec.set('historico_status', JSON.stringify(hist.slice(0, 30)))
      }
      var atualizarFaturaSubst = function (id, status, statusServico, motivo) {
        var fat = $app.findRecordById('invoices', id)
        var anterior = fat.getString('status_servico')
        fat.set('status', status)
        fat.set('status_servico', statusServico)
        if (motivo) fat.set('observacoes', motivo)
        pushHist(fat, anterior, statusServico, motivo)
        $app.save(fat)
      }
      var fatura = new Record($app.findCollectionByNameOrId('invoices'))
      fatura.set('numero', novoNumero)
      fatura.set('status', 'Rascunho')
      fatura.set('status_servico', 'Pendente')
      fatura.set('tipo', invoice.getString('tipo') || 'servico')
      fatura.set('cliente', clienteId)
      fatura.set('valor', valorTotal)
      fatura.set('valor_servicos', invoice.getFloat('valor_servicos') || 0)
      fatura.set('valor_produtos', invoice.getFloat('valor_produtos') || 0)
      fatura.set('data_emissao', invoice.getString('data_emissao') || '')
      fatura.set('data_vencimento', invoice.getString('data_vencimento') || '')
      fatura.set('link_proposta', invoice.getString('link_proposta') || '')
      fatura.set('link_orcamento', invoice.getString('link_orcamento') || '')
      fatura.set('contrato_id', invoice.getString('contrato_id') || '')
      fatura.set('substitutiva', true)
      fatura.set('substituindo_id', invoice.id)
      fatura.set('provedor', 'focus_nfe')
      fatura.set('numero_rps', String(proxRps))
      fatura.set('serie_rps', String(serieRps))
      fatura.set('numero_provedor', refSubst)
      fatura.set('discriminacao', descricaoFinal)
      fatura.set(
        'observacoes',
        'Pré-gravação do rascunho da NFS-e substitutiva de ' +
          refOriginal +
          ' (tpAtoDPS=4) — Justificativa: ' +
          justificativa,
      )
      pushHist(
        fatura,
        '',
        'Pendente',
        'Pré-gravação do rascunho da NFS-e substitutiva de ' + refOriginal + ' (tpAtoDPS=4).',
      )
      $app.save(fatura)
      try {
        for (var ii = 0; ii < itensOrig.length; ii++) {
          var itO = itensOrig[ii]
          var itN = new Record($app.findCollectionByNameOrId('invoice_items'))
          itN.set('fatura', fatura.id)
          itN.set('nome_item', itO.getString('nome_item') || itO.getString('descricao') || '')
          itN.set('descricao', itO.getString('descricao') || itO.getString('nome_item') || '')
          itN.set('quantidade', itO.getFloat('quantidade') || 1)
          itN.set('preco_unitario', itO.getFloat('preco_unitario') || 0)
          itN.set('subtotal', itO.getFloat('subtotal') || 0)
          itN.set('valor_desconto', itO.getFloat('valor_desconto') || 0)
          itN.set('codigo_municipal', itO.getString('codigo_municipal') || '')
          itN.set('lc116', itO.getString('lc116') || '')
          itN.set('lc116_codigo6', itO.getString('lc116_codigo6') || '')
          itN.set('codigo_nbs', itO.getString('codigo_nbs') || '')
          itN.set('cnae', itO.getString('cnae') || '')
          $app.save(itN)
        }
      } catch (errItens) {
        console.error(
          '[NFSE_SUBST_V2][ITENS] falha ao copiar itens: ' +
            String(errItens && errItens.message ? errItens.message : errItens),
        )
      }
      console.log(
        '[NFSE_SUBST_V2][PRE_GRAVACAO] fatura ' +
          novoNumero +
          ' (id ' +
          fatura.id +
          ') status=Rascunho, status_servico=Pendente, RPS ' +
          proxRps,
      )

      // ---------- 8. Envio à Focus NFe + retry E0014/EDOC141 (número queimado) ----------
      var ambiente = String(fs.getString('ambiente') || 'homologacao').toLowerCase()
      var isProducao = ambiente === 'producao' || ambiente === 'produção'
      var baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'
      var token = (
        isProducao
          ? fs.getString('token_producao_focus') || fs.getString('client_id_focus') || ''
          : fs.getString('token_homologacao_focus') || ''
      ).trim()
      if (!token) {
        atualizarFaturaSubst(
          fatura.id,
          'Cancelada',
          'Erro',
          'Token Focus ausente em fiscal_settings (ambiente ' + ambiente + ').',
        )
        return negar(
          500,
          'Token do provedor fiscal não configurado (ambiente ' +
            ambiente +
            '). Verifique Configurações > Fiscal.',
        )
      }
      // GUARDA [PROVA_E0312] (v0.0.1178) — espelho do fix do caminho manual
      // (route_provider_emit): sem código oficial de 6 dígitos, a Focus não escreve
      // <cTribNac> no XML e a SEFAZ rejeita (erro_validacao_schema 44:0 xDescServ —
      // REC-171). Bloqueia ANTES do provedor; derivação do grupo LC 116 proibida
      // (padrão NFS-047). Candidatos visita técnica: 14.01.01, 14.02.01.
      var __cTribNacSubst = String(payload.codigo_tributacao_nacional_iss || '').trim()
      console.log(
        '[PROVA_E0312] (SUBSTITUTIVA) cTribNac FINAL a transmitir: "' +
          __cTribNacSubst +
          '" (tamanho=' +
          __cTribNacSubst.length +
          ')',
      )
      // EXCEÇÃO SALVADOR (v0.0.1198) — espelho EXATO do caminho manual
      // (route_provider_emit.js, v0.0.1197): realidade provada no banco — a REC-0125
      // foi AUTORIZADA por Salvador em 04/12 com lc116_codigo6 VAZIO + codigo_municipal
      // presente (02798). Quando o município de prestação/incidência é Salvador
      // (IBGE 2927408) e os itens da ORIGINAL têm codigo_municipal, o código vazio
      // PASSA: cTribNac é OMITIDO do payload (padrão da REC-0125 autorizada).
      // NUNCA derivado do grupo LC 116 nem preenchido automaticamente (NFS-047).
      var __ssaMunOkSubst = parseInt(payload.codigo_municipio_prestacao, 10) === 2927408
      var __ssaMunPresenteSubst = false
      if (__ssaMunOkSubst) {
        try {
          for (var iMs = 0; iMs < itensOrig.length; iMs++) {
            var __cmSubst = String(itensOrig[iMs].getString('codigo_municipal') || '').trim()
            if (__cmSubst) {
              __ssaMunPresenteSubst = true
              break
            }
          }
        } catch (errMunSubst) {
          console.warn(
            '[PROVA_E0312_SSA] (SUBSTITUTIVA) falha ao ler codigo_municipal dos itens: ' +
              String(errMunSubst),
          )
        }
      }
      if (
        __ssaMunOkSubst &&
        __ssaMunPresenteSubst &&
        !/^\d{6}$/.test(__cTribNacSubst.replace(/\./g, ''))
      ) {
        delete payload.codigo_tributacao_nacional_iss
        console.log(
          '[PROVA_E0312_SSA] (SUBSTITUTIVA) Salvador (IBGE 2927408) + codigo_municipal presente nos itens: cTribNac OMITIDO do payload (padrão da REC-0125 autorizada) — emissão LIBERADA pela guarda, sem derivação.',
        )
      } else if (!/^\d{6}$/.test(__cTribNacSubst.replace(/\./g, ''))) {
        var msgE0312Subst =
          'E0312 (GUARDA cTribNac, substitutiva): NFS-e Nacional BLOQUEADA antes do provedor — preencha lc116_codigo6 (6 dígitos OFICIAIS da tabela NFS-e Nacional) no cadastro do produto; derivado do grupo LC 116 é proibido (NFS-047). Candidatos visita técnica: 14.01.01, 14.02.01.'
        console.error('[PROVA_E0312] ' + msgE0312Subst)
        atualizarFaturaSubst(
          fatura.id,
          'Cancelada',
          'Erro',
          'Guarda cTribNac E0312 (substitutiva): ' + msgE0312Subst,
        )
        return negar(422, 'Emissão da NFS-e substitutiva bloqueada: ' + msgE0312Subst)
      }

      var authHeader = 'Basic ' + $security.base64Encode(token + ':')
      var enviar = function () {
        return $http.send({
          url: baseUrl + '/v2/nfsen',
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
      }
      var parseResp = function (r) {
        var raw = String((r && r.raw) || '')
        var data = {}
        try {
          data = JSON.parse(raw)
        } catch (_) {
          data = { raw: raw }
        }
        return { raw: raw, data: data }
      }
      var ehNumQueimado = function (r, raw) {
        if (!r) return false
        var lower = String(raw || '').toLowerCase()
        return (
          r.statusCode !== 200 &&
          r.statusCode !== 201 &&
          r.statusCode !== 202 &&
          (raw.indexOf('E0014') >= 0 ||
            raw.indexOf('EDOC141') >= 0 ||
            lower.indexOf('já utilizado') >= 0 ||
            lower.indexOf('ja utilizado') >= 0)
        )
      }
      var res = null,
        parsed = { raw: '', data: {} }
      try {
        res = enviar()
      } catch (errHttp) {
        var msgH = String(errHttp && errHttp.message ? errHttp.message : errHttp)
        atualizarFaturaSubst(
          fatura.id,
          'Cancelada',
          'Erro',
          'Falha de COMUNICAÇÃO com o provedor (envio não recebido): ' + msgH,
        )
        return e.json(502, { ok: false, error: 'Falha de comunicação com a Focus NFe: ' + msgH })
      }
      parsed = parseResp(res)
      for (var tentE = 0; tentE < 3 && ehNumQueimado(res, parsed.raw); tentE++) {
        var novoRps = reservarRps(1630)
        if (!(novoRps > 1629)) {
          atualizarFaturaSubst(
            fatura.id,
            'Cancelada',
            'Erro',
            'GUARDA PROVA_NUMERACAO: retransmissão E0014 com RPS <= 1629 bloqueada.',
          )
          return negar(
            400,
            'GUARDA PROVA_NUMERACAO: retransmissão E0014 com RPS <= 1629 bloqueada.',
          )
        }
        proxRps = novoRps
        payload.numero_dps = String(novoRps)
        payload.numero_rps = String(novoRps)
        try {
          var invSub = $app.findRecordById('invoices', fatura.id)
          invSub.set('numero_rps', String(novoRps))
          invSub.set('serie_rps', String(serieRps))
          $app.save(invSub)
        } catch (_) {}
        console.log(
          '[NFSE_SUBST_V2][RESERVA] RPS queimado → novo RPS ' +
            novoRps +
            ' (substitutiva, tentativa ' +
            (tentE + 1) +
            '/3)',
        )
        try {
          res = enviar()
        } catch (errHttp2) {
          var msgH2 = String(errHttp2 && errHttp2.message ? errHttp2.message : errHttp2)
          atualizarFaturaSubst(
            fatura.id,
            'Cancelada',
            'Erro',
            'Falha de COMUNICAÇÃO no reenvio E0014: ' + msgH2,
          )
          return e.json(502, {
            ok: false,
            error: 'Falha de comunicação com a Focus NFe (reenvio E0014): ' + msgH2,
          })
        }
        parsed = parseResp(res)
      }
      if (ehNumQueimado(res, parsed.raw)) {
        atualizarFaturaSubst(
          fatura.id,
          'Cancelada',
          'Erro',
          'Conjunto Série/Número/CNPJ já utilizado na Sefaz (EDOC141) mesmo após 3 reservas automáticas (último RPS: ' +
            proxRps +
            ').',
        )
        return negar(
          400,
          'Conjunto Série/Número/CNPJ já utilizado na Sefaz (EDOC141) mesmo após 3 reservas automáticas de novo RPS (último: ' +
            proxRps +
            '). Verifique o contador fiscal em Configurações > Fiscal.',
        )
      }

      // ---------- 9. Estado final: autorizada | rejeitada | processando | cancelada ----------
      var statusProvedor = String((parsed.data && parsed.data.status) || '').toLowerCase()
      var estadoFinal = 'desconhecido'
      if (
        statusProvedor === 'autorizado' ||
        statusProvedor === 'emitido' ||
        statusProvedor === 'aprovado'
      )
        estadoFinal = 'autorizada'
      else if (
        statusProvedor.indexOf('processando') === 0 ||
        statusProvedor === '' ||
        statusProvedor === 'pendente'
      ) {
        var errosPost =
          (parsed.data && (parsed.data.erros || parsed.data.error || parsed.data.mensagem_sefaz)) ||
          ''
        var temErroRealPost = Array.isArray(errosPost)
          ? errosPost.length > 0
          : String(errosPost || '').trim() !== ''
        estadoFinal = temErroRealPost ? 'rejeitada' : 'processando'
      } else estadoFinal = 'rejeitada'
      if (estadoFinal === 'processando') {
        for (var tentC = 1; tentC <= 6; tentC++) {
          var resCons = null
          try {
            resCons = $http.send({
              url: baseUrl + '/v2/nfsen/' + encodeURIComponent(refSubst),
              method: 'GET',
              headers: {
                Authorization: authHeader,
                Accept: 'application/json',
                'User-Agent': 'RD-Gestao-ERP/1.0 (FocusNFe NFS-e Nacional substitutiva consulta)',
              },
              timeout: 15,
            })
          } catch (errCons) {
            resCons = null
          }
          if (resCons && resCons.statusCode === 200) {
            var consData = {}
            try {
              consData = JSON.parse(String(resCons.raw || '{}'))
            } catch (_) {
              consData = {}
            }
            var stC = String(consData.status || '').toLowerCase()
            if (stC === 'autorizado' || stC === 'emitido' || stC === 'aprovado') {
              parsed = { raw: String(resCons.raw || ''), data: consData }
              estadoFinal = 'autorizada'
              break
            }
            if (stC === 'erro_autorizacao' || stC === 'rejeitado' || stC === 'erro') {
              parsed = { raw: String(resCons.raw || ''), data: consData }
              estadoFinal = 'rejeitada'
              break
            }
            if (stC === 'cancelado' || stC === 'cancelada') {
              parsed = { raw: String(resCons.raw || ''), data: consData }
              estadoFinal = 'cancelada'
              break
            }
          }
        }
      }
      // Mensagem de rejeição real (erros[] → mensagem_sefaz → mensagem)
      var mensagemRejeicao = ''
      if (estadoFinal === 'rejeitada') {
        var errosArr = parsed.data.erros,
          detalhes = ''
        if (Array.isArray(errosArr) && errosArr.length > 0) {
          var partes = []
          for (var iEr = 0; iEr < errosArr.length; iEr++) {
            var itEr = errosArr[iEr]
            if (!itEr) continue
            if (typeof itEr === 'string') {
              partes.push(itEr)
              continue
            }
            var codEr = itEr.codigo || itEr.codigo_sefaz || ''
            var msgEr = itEr.mensagem || itEr.message || JSON.stringify(itEr)
            var corrEr = itEr.correcao ? ' (Correção: ' + itEr.correcao + ')' : ''
            partes.push((codEr ? '[' + codEr + '] ' : '') + msgEr + corrEr)
          }
          detalhes = partes.join(' | ')
        } else if (typeof errosArr === 'string' && errosArr.trim() !== '') detalhes = errosArr
        if (!detalhes) {
          var msgSefaz = parsed.data.mensagem_sefaz || parsed.data.mensagem || ''
          detalhes =
            typeof msgSefaz === 'object' ? JSON.stringify(msgSefaz) : String(msgSefaz || '')
        }
        mensagemRejeicao =
          detalhes ||
          (res.statusCode !== 200 && res.statusCode !== 201 && res.statusCode !== 202
            ? 'Focus NFe recusou a substitutiva (HTTP ' + res.statusCode + ').'
            : 'Rejeição no processamento da substitutiva (sem detalhe retornado pelo provedor).')
      }
      if (estadoFinal === 'rejeitada') {
        try {
          pushHist(
            invoice,
            invoice.getString('status_servico'),
            invoice.getString('status_servico'),
            'Tentativa de SUBSTITUTIVA recusada pela Focus: ' +
              (mensagemRejeicao || parsed.raw.substring(0, 500)),
          )
          $app.save(invoice)
        } catch (_) {}
        atualizarFaturaSubst(
          fatura.id,
          'Cancelada',
          'Erro',
          'Substitutiva REJEITADA pela Focus NFe / Prefeitura: ' +
            (mensagemRejeicao || parsed.raw.substring(0, 500)),
        )
        var msgRej = mensagemRejeicao
          ? 'Substitutiva rejeitada pela Focus NFe / Prefeitura: ' + mensagemRejeicao
          : 'Focus NFe recusou a substitutiva (HTTP ' + res.statusCode + ').'
        if (res.statusCode === 401 || res.statusCode === 403)
          msgRej =
            'Falha de autenticação no provedor fiscal (Focus NFe). Verifique o token em Configurações > Fiscal.'
        return e.json(502, { ok: false, estado: 'rejeitada', error: msgRej, detalhes: parsed.data })
      }
      if (estadoFinal === 'cancelada') {
        atualizarFaturaSubst(
          fatura.id,
          'Cancelada',
          'Cancelado',
          'Substitutiva CANCELADA no provedor fiscal (Focus NFe): ' + parsed.raw.substring(0, 500),
        )
        return e.json(502, {
          ok: false,
          estado: 'cancelada',
          error:
            'A nota substitutiva ficou com status CANCELADA no provedor fiscal (Focus NFe). Nenhuma nota foi gravada no ERP.',
          detalhes: parsed.data,
        })
      }
      if (estadoFinal !== 'autorizada') {
        // Pendência explícita: a fatura pré-criada permanece Rascunho (status_servico Pendente)
        // e a consulta em massa do sistema a atualiza sozinha quando a autorização sair.
        var refResp = String(
          (parsed.data && (parsed.data.ref || parsed.data.ref_nfe || parsed.data.numero)) || '',
        ).trim()
        if (refResp && refResp !== refSubst) {
          try {
            var faturaPend = $app.findRecordById('invoices', fatura.id)
            faturaPend.set('numero_provedor', refResp)
            $app.save(faturaPend)
          } catch (_) {}
        }
        return e.json(202, {
          ok: true,
          pendente: true,
          estado: 'processando',
          status: statusProvedor || 'processando_autorizacao',
          error: '',
          mensagem:
            'Substitutiva aceita pelo provedor e em processamento de autorização. A fatura já está gravada no sistema (Rascunho — ainda não autorizada) e o sistema continuará acompanhando automaticamente.',
          ref_focus: refSubst,
          substituta_id: fatura.id,
          url_danfe: '/backend/v1/fiscal/nfe/' + encodeURIComponent(refSubst) + '/danfe',
          detalhes: parsed.data,
        })
      }

      // ---------- 10. Autorizada: atualiza a substitutiva pré-criada e marca a original ----------
      var numNfseOficial = String(
        (parsed.data &&
          (parsed.data.numero || parsed.data.numero_nfse || parsed.data.numero_dps)) ||
          '',
      )
      var chaveAcesso = String(
        (parsed.data && (parsed.data.chave_acesso || parsed.data.chaveAcesso)) || '',
      )
      var urlPdf = String((parsed.data && (parsed.data.pdf || parsed.data.url_pdf)) || '')
      try {
        var novaNota = $app.findRecordById('invoices', fatura.id)
        novaNota.set('status', 'Emitida')
        novaNota.set('status_servico', 'Autorizada')
        novaNota.set('numero_provedor', refSubst)
        if (numNfseOficial) novaNota.set('numero_nfse', numNfseOficial)
        if (chaveAcesso) novaNota.set('chave_acesso_nfse', chaveAcesso)
        if (urlPdf) novaNota.set('url_pdf_provedor', urlPdf)
        pushHist(
          novaNota,
          'Pendente',
          'Autorizada',
          'Substitutiva AUTORIZADA pela Focus em substituição à nota ' +
            numeroOriginalNota +
            ' (ref Focus ' +
            refOriginal +
            '). Justificativa: ' +
            justificativa,
        )
        $app.save(novaNota)
        invoice.set('substituida', true)
        invoice.set('substituida_por_id', novaNota.id)
        pushHist(
          invoice,
          invoice.getString('status_servico'),
          invoice.getString('status_servico') + ' (substituída)',
          'NFS-e SUBSTITUTIVA ' +
            novaNota.getString('numero') +
            ' emitida com o texto corrigido; original marcada como substituída (status fiscal inalterado).',
        )
        $app.save(invoice)
        try {
          var fsAvanco = $app.findFirstRecordByFilter('fiscal_settings')
          if (fsAvanco) {
            // GUARDA NUMERAÇÃO (v0.0.1124): sincronização pós-sucesso é escrita
            // automática no contador — só AVANÇA (ajuste manual vence; log
            // PROVA_NUMERACAO_).
            var guardAvancoSub = null
            try {
              // PRIMÁRIO (v0.0.1184): template literal INLINE (padrão provado v0.0.942).
              guardAvancoSub = require(`${__hooks}/lib_numeracao_guard.js`)
              console.log(
                '[LIB_CARREGADA] lib_numeracao_guard.js (route_nfse_substitutiva_v2/sync)',
              )
            } catch (errGuardAvancoSub) {
              guardAvancoSub =
                typeof globalThis !== 'undefined' ? globalThis.__numeracaoGuard : null
            }
            if (guardAvancoSub && guardAvancoSub.protegerEscritaProximoNumeroNfse) {
              guardAvancoSub.protegerEscritaProximoNumeroNfse(
                $app,
                fsAvanco,
                proxRps + 1,
                'route_nfse_substitutiva_v2/sync_pos_sucesso',
                'sincronizacao pos-autorizacao (DPS ' + proxRps + ' autorizado)',
              )
            }
          }
        } catch (_) {}
        return e.json(200, {
          ok: true,
          substitutiva: {
            id: novaNota.id,
            numero: novaNota.getString('numero'),
            ref_focus: refSubst,
            numero_nfse: numNfseOficial,
            chave_acesso: chaveAcesso,
            url_pdf: urlPdf,
            valor: valorTotal,
          },
          original: { id: invoice.id, numero: numeroOriginalNota },
          detalhes: parsed.data,
        })
      } catch (errPersist) {
        console.error(
          '[NFSE_SUBST_V2][FALHA_ATUALIZACAO] ' +
            String(errPersist && errPersist.message ? errPersist.message : errPersist) +
            ' — ref_focus ' +
            refSubst,
        )
        return e.json(500, {
          ok: false,
          error:
            'Substitutiva AUTORIZADA pela Focus mas falha ao atualizar o registro local: ' +
            String(errPersist && errPersist.message ? errPersist.message : errPersist),
          ref_focus: refSubst,
          detalhes: parsed.data,
        })
      }
    } catch (errFatal) {
      var msgFatal = String(errFatal && errFatal.message ? errFatal.message : errFatal)
      console.error(
        '[NFSE_SUBST_V2][EXCECAO] ' +
          msgFatal +
          ' | stack: ' +
          String(errFatal && errFatal.stack ? errFatal.stack : '').substring(0, 600),
      )
      return e.json(500, { ok: false, error: 'Erro interno do hook de substitutiva: ' + msgFatal })
    }
  },
  $apis.requireAuth(),
)
