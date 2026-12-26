// pocketbase/hooks/lib_pre_flight_check.js
// ROTINA DE VERIFICAÇÃO PRÉ-EMISSÃO (Cerbera) — v0.0.931.
// Uma única função de pre-flight para TODAS as rotas de emissão fiscal
// (route_provider_emit, route_nfse_substitutiva, route_fiscal_operations,
// cron_invoices). Recebe a nota pronta e devolve { ok, problemas[] }.
// Se problemas não vazio ⇒ a rota devolve HTTP 400 com a lista em português e
// NADA é transmitido ao provedor (Focus NFe). Não altera numeração, rateio,
// retry nem a lógica de transmissão — é um GATE antes do envio.
//
// MECANISMO DE CARGA (v0.0.1185 — correção estrutural da varredura completa):
// globalThis sozinho NUNCA carrega na VM do callback (top-level de lib que
// ninguém exige não roda neste escopo — prova v0.0.585 e v0.0.1182: os 5 pontos
// de consumo rodavam com "[PRE_FLIGHT] lib não carregada nesta VM — ignorado").
// O ÚNICO formato provado (v0.0.942/v0.0.1182) é o consumidor fazer
// require(`${__hooks}/lib_pre_flight_check.js`) INLINE dentro do callback —
// então a lib EXPORTA por module.exports (chaves preFlightEmissao/validaCpf/
// validaCnpj) e mantém globalThis como fallback.
//
// JSVM: só concatenação de strings e literais — SEM spread em object literal,
// SEM template literal no corpo da rotina.
var __preFlightEmissao = function (ctx) {
  var problemas = []
  var log = []

  function pfLog(linha) {
    var msg = '[PRE_FLIGHT] ' + linha
    log.push(msg)
    console.log(msg)
  }
  function pfProblema(linha) {
    problemas.push(linha)
    console.warn('[PRE_FLIGHT] PROBLEMA: ' + linha)
  }
  function num2(v) {
    return (Math.round((Number(v) || 0) * 100) / 100).toFixed(2)
  }
  function soDigitos(v) {
    return String(v || '').replace(/\D/g, '')
  }

  if (!ctx || typeof ctx !== 'object') {
    return { ok: false, problemas: ['Pré-verificação: contexto da nota não informado.'], log: log }
  }

  var tipoNota = String(ctx.tipoNota || '').toLowerCase()
  var rotulo = ctx.rotulo || (tipoNota === 'nfe' ? 'NF-e (materiais)' : 'NFS-e (serviços)')
  pfLog(
    'INÍCIO | nota=' +
      rotulo +
      ' | rota=' +
      String(ctx.rota || '-') +
      ' | fatura=' +
      String(ctx.faturaNumero || '-'),
  )

  // =========================================================================
  // CHECK 1 — Consistência de valores
  // =========================================================================
  var itens = Array.isArray(ctx.itens) ? ctx.itens : []
  var somaItens = 0
  for (var i1 = 0; i1 < itens.length; i1++) {
    somaItens += Number(itens[i1] && itens[i1].subtotal) || 0
  }
  somaItens = Math.round(somaItens * 100) / 100
  var freteNota = Math.round((Number(ctx.freteNota) || 0) * 100) / 100
  var totalNota = Math.round((Number(ctx.totalNota) || 0) * 100) / 100
  var totalEsperadoNota = Math.round((somaItens + (tipoNota === 'nfe' ? freteNota : 0)) * 100) / 100
  if (Math.abs(totalEsperadoNota - totalNota) > 0.011) {
    pfProblema(
      rotulo +
        ': soma dos itens (R$ ' +
        num2(somaItens) +
        ') + frete (R$ ' +
        num2(freteNota) +
        ') diverge do total que seria transmitido (R$ ' +
        num2(totalNota) +
        ').',
    )
  } else {
    pfLog(
      'CHECK 1a OK | soma itens=' +
        num2(somaItens) +
        ' frete=' +
        num2(freteNota) +
        ' totalNota=' +
        num2(totalNota),
    )
  }
  // Bipartida: cada metade deve conter só itens do seu tipo.
  for (var i1b = 0; i1b < itens.length; i1b++) {
    var itT = itens[i1b] || {}
    var nomeT = String(itT.item || itT.nome || 'Item ' + (i1b + 1))
    var temNcmT = soDigitos(itT.ncm).length > 0
    var temCodServT = Boolean(
      String(itT.lc116 || '').trim() || String(itT.codigo_municipal || '').trim(),
    )
    if (tipoNota === 'nfe' && temCodServT && !temNcmT) {
      pfProblema(
        rotulo +
          ': item "' +
          nomeT +
          '" é de SERVIÇO (LC 116/código municipal) mas caiu na nota de PRODUTOS — bipartida trocada.',
      )
    }
    if (tipoNota === 'nfse' && temNcmT && !temCodServT) {
      pfProblema(
        rotulo +
          ': item "' +
          nomeT +
          '" tem NCM (PRODUTO) mas caiu na nota de SERVIÇOS — bipartida trocada.',
      )
    }
  }
  // Total da fatura inteira x soma das notas desta emissão (quando informado).
  var valorFatura = Number(ctx.valorFatura) || 0
  var descontoFatura = Number(ctx.descontoFatura) || 0
  if (valorFatura > 0 && tipoNota === 'nfse' && ctx.faturaInteira === true) {
    var esperadoFat = Math.round((valorFatura - descontoFatura) * 100) / 100
    if (Math.abs(esperadoFat - totalNota) > 0.011) {
      pfProblema(
        rotulo +
          ': soma dos itens (R$ ' +
          num2(somaItens) +
          ') é diferente do total da fatura (R$ ' +
          num2(valorFatura) +
          (descontoFatura > 0 ? ' menos desconto R$ ' + num2(descontoFatura) : '') +
          '). Corrija os valores na fatura antes de emitir.',
      )
    } else {
      pfLog('CHECK 1b OK | total fatura=' + num2(valorFatura) + ' confere com itens da nota')
    }
  }

  // =========================================================================
  // CHECK 2 — Campos obrigatórios do tomador
  // =========================================================================
  var tomador = ctx.tomador || null
  if (!tomador) {
    pfProblema(rotulo + ': fatura sem cliente/tomador vinculado — impossível emitir.')
  } else {
    var nomeTom = String(tomador.nome || tomador.nome_razao || '').trim()
    if (!nomeTom) {
      pfProblema(rotulo + ': tomador sem nome/razão social no cadastro.')
    }
    var docTom = soDigitos(tomador.documento)
    if (docTom.length === 11) {
      if (!__pfValidaCpfIIFE(docTom)) {
        pfProblema(
          rotulo +
            ': CPF do tomador "' +
            nomeTom +
            '" inválido (dígitos verificadores não conferem).',
        )
      } else {
        pfLog('CHECK 2 OK | CPF do tomador válido')
      }
    } else if (docTom.length === 14) {
      if (!__pfValidaCpfIIFE.cnpj(docTom)) {
        pfProblema(
          rotulo +
            ': CNPJ do tomador "' +
            nomeTom +
            '" inválido (dígitos verificadores não conferem).',
        )
      } else {
        pfLog('CHECK 2 OK | CNPJ do tomador válido')
      }
      // Tomador empresa: inscrição estadual quando exigido
      if (ctx.exigeIe === true && !soDigitos(tomador.inscricao_estadual)) {
        pfProblema(
          rotulo +
            ': tomador "' +
            nomeTom +
            '" é empresa contribuinte de ICMS e está SEM Inscrição Estadual no cadastro.',
        )
      }
    } else {
      pfProblema(
        rotulo +
          ': CPF/CNPJ do tomador "' +
          nomeTom +
          '" inválido ou ausente no cadastro ("' +
          String(tomador.documento || 'vazio') +
          '").',
      )
    }
    // Endereço completo na NF-e
    if (ctx.exigeEnderecoCompleto === true) {
      var faltandoEnd = []
      if (!String(tomador.logradouro || '').trim()) faltandoEnd.push('logradouro')
      if (!String(tomador.numero || '').trim()) faltandoEnd.push('número')
      if (!String(tomador.bairro || '').trim()) faltandoEnd.push('bairro')
      if (
        !String(tomador.municipio || tomador.codigo_municipio || '').trim() &&
        !soDigitos(tomador.codigo_ibge)
      )
        faltandoEnd.push('município')
      if (!String(tomador.uf || '').trim()) faltandoEnd.push('UF')
      if (soDigitos(tomador.cep).length !== 8) faltandoEnd.push('CEP (8 dígitos)')
      if (faltandoEnd.length > 0) {
        pfProblema(
          rotulo +
            ': endereço do tomador incompleto para NF-e — falta: ' +
            faltandoEnd.join(', ') +
            '.',
        )
      } else {
        pfLog('CHECK 2 OK | endereço do tomador completo (NF-e)')
      }
      if (soDigitos(tomador.codigo_ibge) && soDigitos(tomador.codigo_ibge).length !== 7) {
        pfProblema(
          rotulo +
            ': código IBGE do município do tomador deve ter 7 dígitos (tem ' +
            soDigitos(tomador.codigo_ibge).length +
            ').',
        )
      }
    }
  }

  // =========================================================================
  // CHECK 3 — Campos fiscais por item (NCM 8 dígitos, CFOP 4 dígitos, código municipal)
  // =========================================================================
  var ItensIsentosNcm = ['5949', '6949', '5658', '6558'] // locação; frete 5353/6353 tratado abaixo
  for (var i3 = 0; i3 < itens.length; i3++) {
    var it = itens[i3] || {}
    var nomeIt = String(it.item || it.nome || 'Item ' + (i3 + 1))
    var rotItem = 'Item ' + (i3 + 1) + ' ("' + nomeIt + '")'
    var ncmIt = soDigitos(it.ncm)
    var cfopIt = soDigitos(it.cfop)
    var lcIt = String(it.lc116 || '').trim()
    var codMunIt = String(it.codigo_municipal || '').trim()
    var nomeLower = nomeIt.toLowerCase()
    var isFrete =
      cfopIt.indexOf('5353') === 0 ||
      cfopIt.indexOf('6353') === 0 ||
      nomeLower.indexOf('frete') >= 0

    if (tipoNota === 'nfe') {
      if (isFrete) {
        pfLog('CHECK 3 OK | ' + rotItem + ' é frete (vai ao campo próprio, NCM não exigido)')
      } else if (ItensIsentosNcm.indexOf(cfopIt) !== -1) {
        pfLog('CHECK 3 OK | ' + rotItem + ' é locação (CFOP ' + cfopIt + ', NCM não se aplica)')
      } else {
        if (!ncmIt || ncmIt.length !== 8) {
          pfProblema(
            rotItem +
              ': NCM ausente ou inválido (' +
              (ncmIt ? ncmIt.length + ' dígitos' : 'vazio') +
              ') — a SEFAZ exige 8 dígitos.',
          )
        } else {
          pfLog('CHECK 3 OK | ' + rotItem + ' NCM=' + ncmIt)
        }
      }
      if (isFrete) {
        pfLog('CHECK 3 OK | ' + rotItem + ' CFOP de frete=' + cfopIt)
      } else if (!cfopIt || cfopIt.length !== 4) {
        pfProblema(
          rotItem +
            ': CFOP ausente ou inválido (' +
            (cfopIt || 'vazio') +
            ') — a SEFAZ exige 4 dígitos.',
        )
      } else {
        pfLog('CHECK 3 OK | ' + rotItem + ' CFOP=' + cfopIt)
      }
    } else {
      // NFS-e
      if (!codMunIt && !lcIt) {
        pfProblema(rotItem + ': código municipal do serviço ausente (necessário na NFS-e).')
      } else {
        pfLog(
          'CHECK 3 OK | ' +
            rotItem +
            ' cod_municipal=' +
            (codMunIt || '(vazio)') +
            ' lc116=' +
            (lcIt || '(vazio)'),
        )
      }
    }
  }

  // =========================================================================
  // CHECK 4 — CON-023: rateio deve gerar as 2 notas sem perder itens
  // =========================================================================
  if (ctx.gruposServico && Array.isArray(ctx.gruposServico)) {
    var somaGrupos = 0
    var itensNosGrupos = 0
    for (var g4 = 0; g4 < ctx.gruposServico.length; g4++) {
      var grp4 = ctx.gruposServico[g4] || {}
      somaGrupos += Number(grp4.total) || 0
      itensNosGrupos += Array.isArray(grp4.itens)
        ? grp4.itens.length
        : Number(grp4.quantidadeItens) || 0
    }
    somaGrupos = Math.round(somaGrupos * 100) / 100
    if (Math.abs(somaGrupos - totalNota) > 0.02 * ctx.gruposServico.length + 0.01) {
      pfProblema(
        rotulo +
          ': rateio LC 116 — soma dos grupos de serviço (R$ ' +
          num2(somaGrupos) +
          ') diverge do total de serviços (R$ ' +
          num2(totalNota) +
          ') — o split perderia itens.',
      )
    } else {
      pfLog(
        'CHECK 4 OK | rateio LC 116 conciliado: ' +
          ctx.gruposServico.length +
          ' grupo(s), soma=' +
          num2(somaGrupos),
      )
    }
    if (Number(ctx.itensServicoFatura) > 0 && itensNosGrupos !== Number(ctx.itensServicoFatura)) {
      pfProblema(
        rotulo +
          ': rateio LC 116 — a fatura tem ' +
          ctx.itensServicoFatura +
          ' item(ns) de serviço mas os grupos cobrem ' +
          itensNosGrupos +
          ' — item perdido no split.',
      )
    } else if (Number(ctx.itensServicoFatura) > 0) {
      pfLog(
        'CHECK 4 OK | todos os ' +
          ctx.itensServicoFatura +
          ' item(ns) de serviço estão em algum grupo do rateio',
      )
    }
  }

  // =========================================================================
  // CHECK 5 — Retenção de ISS (art. 3º LC 116 / LC 123 art. 21 §4º)
  // =========================================================================
  var ret = ctx.retencao || null
  if (tipoNota === 'nfse') {
    if (ret) {
      if (ret.itensMistosConflitantes === true) {
        pfProblema(
          rotulo +
            ': emissão mista bloqueada — itens COM retenção obrigatória de ISS (' +
            String(ret.itensComRetencaoNomes || []).join(', ') +
            ') e itens SEM retenção (' +
            String(ret.itensSemRetencaoNomes || []).join(', ') +
            ') na MESMA nota. Separe em notas distintas.',
        )
      } else {
        pfLog('CHECK 5 OK | retenção de ISS: ' + String(ret.motivo || 'sem retenção'))
      }
      if (ret.deveReter === true) {
        var valRet = Number(ret.valorRetido) || 0
        var baseRet = Number(ret.baseCalculo) || 0
        if (ctx.tipoRetencaoManual > 0 && valRet <= 0) {
          pfProblema(
            rotulo +
              ': retenção de ISS marcada como RETIDA mas o valor retido está zerado — confira base/alíquota antes de emitir.',
          )
        } else {
          pfLog(
            'CHECK 5 OK | valor retido de ISS=' + num2(valRet) + ' (base=' + num2(baseRet) + ')',
          )
        }
      }
    } else {
      pfLog('CHECK 5 OK | retenção de ISS não aplicável a esta nota')
    }
  }

  // =========================================================================
  // CHECK 6 — Emitente: CNPJ configurado + token do ambiente correto
  // =========================================================================
  var emitente = ctx.emitente || null
  if (!emitente) {
    pfProblema(rotulo + ': configuração fiscal do emitente (fiscal_settings) não encontrada.')
  } else {
    var cnpjEm = soDigitos(emitente.cnpj)
    if (cnpjEm.length !== 14 || !__pfValidaCpfIIFE.cnpj(cnpjEm)) {
      pfProblema(
        rotulo +
          ': CNPJ do EMITENTE inválido ou ausente em Configurações > Fiscal ("' +
          String(emitente.cnpj || 'vazio') +
          '").',
      )
    } else {
      pfLog('CHECK 6 OK | CNPJ emitente válido')
    }
    var amb = String(emitente.ambiente || '').toLowerCase()
    var token = String(emitente.token || '').trim()
    if (!token) {
      pfProblema(
        rotulo +
          ': token do provedor NÃO configurado para o ambiente de ' +
          (amb === 'producao'
            ? 'PRODUÇÃO (token_producao_focus)'
            : 'HOMOLOGAÇÃO (token_homologacao_focus)') +
          '. Configure em Configurações > Fiscal.',
      )
    } else {
      pfLog('CHECK 6 OK | token do ambiente ' + amb + ' presente')
    }
  }

  // =========================================================================
  // CHECK 7 — NFS-e SUBSTITUTIVA: frase de referência idempotente presente na
  // descrição final ("NFS-e substitutiva da NFS-e nº X, emitida em ...").
  // Filosofia da rota (v0.0.888): SEM dados da original, a frase é omitida e a
  // emissão segue — então aqui a ausência do número é só log. Mas se o número
  // EXISTE e a frase NÃO está na descrição (ou aparece DUPLICADA — idempotência
  // violada), a substitutiva sai sem o vínculo com a nota cancelada ⇒ bloqueia.
  // =========================================================================
  var refSubst7 = ctx.checkReferenciaSubstitutiva || null
  if (refSubst7) {
    var descSubst7 = String(refSubst7.descricao || '')
    var numOrig7 = soDigitos(refSubst7.numeroOriginal)
    if (!descSubst7.trim()) {
      if (numOrig7) {
        pfProblema(
          rotulo +
            ': descrição da NFS-e substitutiva vazia — a frase de referência "NFS-e substitutiva da NFS-e nº ' +
            numOrig7 +
            '" não está presente.',
        )
      } else {
        pfLog('CHECK 7 OK | descrição vazia e sem número da original — nada a validar')
      }
    } else if (!numOrig7) {
      pfLog(
        'CHECK 7 OK | nota original sem número gravado — frase de referência omitida por design (emissão liberada)',
      )
    } else {
      var frase7 = 'nfs-e substitutiva da nfs-e nº ' + numOrig7
      var descLow7 = descSubst7.toLowerCase()
      var ocorrencias7 = 0
      var pos7 = descLow7.indexOf(frase7)
      while (pos7 >= 0) {
        ocorrencias7++
        pos7 = descLow7.indexOf(frase7, pos7 + frase7.length)
      }
      if (ocorrencias7 === 0) {
        pfProblema(
          rotulo +
            ': frase de referência "NFS-e substitutiva da NFS-e nº ' +
            numOrig7 +
            '" AUSENTE na descrição final — a nota sairia sem vínculo com a NFS-e cancelada.',
        )
      } else if (ocorrencias7 > 1) {
        pfProblema(
          rotulo +
            ': frase de referência da NFS-e nº ' +
            numOrig7 +
            ' aparece ' +
            ocorrencias7 +
            ' vezes na descrição — idempotência violada (frase duplicada).',
        )
      } else {
        pfLog(
          'CHECK 7 OK | frase de referência presente e idempotente (1 ocorrência) para a NFS-e nº ' +
            numOrig7,
        )
      }
    }
  }

  if (problemas.length === 0) {
    console.log(
      '[PRE_FLIGHT][OK] nota=' + rotulo + ' | todos os checks passaram — emissão liberada',
    )
  } else {
    console.warn(
      '[PRE_FLIGHT] BLOQUEIO: nota=' +
        rotulo +
        ' | ' +
        problemas.length +
        ' problema(s) — NADA será transmitido ao provedor',
    )
  }

  return { ok: problemas.length === 0, problemas: problemas, log: log }
}

// Validadores de dígito verificador (CPF/CNPJ) — definidos na IIFE antes da
// função principal (hoisting var) e publicados em globalThis como fallback.
var __pfValidaCpfIIFE = function (cpf) {
  var c = String(cpf || '').replace(/\D/g, '')
  if (c.length !== 11) return false
  if (
    c === '00000000000' ||
    c === '11111111111' ||
    c === '22222222222' ||
    c === '33333333333' ||
    c === '44444444444' ||
    c === '55555555555' ||
    c === '66666666666' ||
    c === '77777777777' ||
    c === '88888888888' ||
    c === '99999999999'
  )
    return false
  var soma = 0
  for (var i = 0; i < 9; i++) soma += parseInt(c.charAt(i), 10) * (10 - i)
  var dv1 = (soma * 10) % 11
  if (dv1 === 10) dv1 = 0
  if (dv1 !== parseInt(c.charAt(9), 10)) return false
  soma = 0
  for (var j = 0; j < 10; j++) soma += parseInt(c.charAt(j), 10) * (11 - j)
  var dv2 = (soma * 10) % 11
  if (dv2 === 10) dv2 = 0
  if (dv2 !== parseInt(c.charAt(10), 10)) return false
  return true
}

globalThis.__pfValidaCnpj = function (cnpj) {
  var c = String(cnpj || '').replace(/\D/g, '')
  if (c.length !== 14) return false
  var todosIguais = true
  for (var t = 1; t < 14; t++) {
    if (c.charAt(t) !== c.charAt(0)) {
      todosIguais = false
      break
    }
  }
  if (todosIguais) return false
  var calc = function (base, pesosLen) {
    var soma = 0
    var pos = pesosLen - 7
    for (var i = 0; i < base.length; i++) {
      soma += parseInt(base.charAt(i), 10) * pos
      pos--
      if (pos < 2) pos = 9
    }
    var resto = soma % 11
    return resto < 2 ? 0 : 11 - resto
  }
  var dv1 = calc(c.substring(0, 12), 5)
  if (dv1 !== parseInt(c.charAt(12), 10)) return false
  var dv2 = calc(c.substring(0, 13), 6)
  if (dv2 !== parseInt(c.charAt(13), 10)) return false
  return true
}
__pfValidaCpfIIFE.cnpj = function (cnpj) {
  var c = String(cnpj || '').replace(/\D/g, '')
  if (c.length !== 14) return false
  var todosIguais = true
  for (var t = 1; t < 14; t++) {
    if (c.charAt(t) !== c.charAt(0)) {
      todosIguais = false
      break
    }
  }
  if (todosIguais) return false
  var calc = function (base, pesosLen) {
    var soma = 0
    var pos = pesosLen - 7
    for (var i = 0; i < base.length; i++) {
      soma += parseInt(base.charAt(i), 10) * pos
      pos--
      if (pos < 2) pos = 9
    }
    var resto = soma % 11
    return resto < 2 ? 0 : 11 - resto
  }
  var dv1 = calc(c.substring(0, 12), 5)
  if (dv1 !== parseInt(c.charAt(12), 10)) return false
  var dv2 = calc(c.substring(0, 13), 6)
  if (dv2 !== parseInt(c.charAt(13), 10)) return false
  return true
}
__pfValidaCpfIIFE.cpf = __pfValidaCpfIIFE

// Exportação (formato provado v0.0.942/v0.0.1182): require inline no callback
// do consumidor + module.exports aqui; globalThis segue como fallback.
module.exports = {
  preFlightEmissao: __preFlightEmissao,
  validaCpf: __pfValidaCpfIIFE.cpf,
  validaCnpj: __pfValidaCpfIIFE.cnpj,
}
globalThis.__preFlightEmissao = __preFlightEmissao
globalThis.__pfValidaCpf = __pfValidaCpfIIFE.cpf
globalThis.__pfValidaCnpj = __pfValidaCpfIIFE.cnpj
console.log('[LIB_CARREGADA] lib_pre_flight_check.js | ' + String(__hooks || ''))
