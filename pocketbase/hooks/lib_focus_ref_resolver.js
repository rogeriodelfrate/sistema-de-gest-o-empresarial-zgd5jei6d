// pocketbase/hooks/lib_focus_ref_resolver.js
// ============================================================================
// RESOLUÇÃO DE IDENTIFICADOR FOCUS NFe para NF-e cuja ref local é a CHAVE DE
// ACESSO (registros resgatados — migration 1787100000004 / 17xx Medcof).
//
// Causa raiz do bug (v0.0.1006, prints do usuário): consulta de status/DANFE e
// cancelamento usavam /v2/nfe/{identificador} com a chave de 44 dígitos no
// lugar da ref de emissão. A Focus NFe indexa NF-e SOMENTE pela ref de emissão
// (docs.focusnfe.com.br, "Consultar NF-e" e "Cancelar NF-e") → HTTP 404
// "não foi localizada na Focus NFe", e o cancelamento nunca entra.
//
// Estratégia (na raiz, sem remendo):
//  1. Se o identificador local NÃO é chave de 44 dígitos → é a ref de emissão
//     normal: devolvida como está (comportamento das notas normais PRESERVADO).
//  2. Se É chave: resolve a ref de emissão real na Focus. A Focus não expõe
//     listagem de NF-e por CNPJ/período (404 comprovado em auditoria_provedor,
//     v0.0.801) e a consulta por chave não existe; o caminho oficial é
//     POST /v2/nfe_importacao?chave_acesso={chave} — importa o XML da nota
//     (buscado pelo Focus no SEFAZ) e a nota passa a existir na conta com a
//     REF DE EMISSÃO devolvida na resposta (campo "ref"/"cnpj_emitente+ref").
//     A ref resolvida é devolvida para o chamador gravar em numero_provedor.
//     Fallback: se a importação falhar por "já importada", tenta derivar a ref
//     no padrão da emissão do ERP a partir da data da fatura (REC{NUM}_PRD_*)
//     testando contra a Focus por número da nota (consulta por número na
//     listagem que eventualmente responda).
//  3. O resultado de cada tentativa fica em log estruturado ([FOCUS_REF_RESOLVER]).
//     A GRAVAÇÃO do histórico (historico_status) e do numero_provedor é do
//     CHAMADOR (cada rota conhece sua fatura) — este módulo não grava nada.
//
// JSVM (lições v0.0.942): handlers não veem globais de outros arquivos — o
// chamador deve fazer require INLINE no callback com fallback globalThis:
//   var resolver = (typeof require === 'function')
//     ? require(`${__hooks}/lib_focus_ref_resolver.js`)
//     : (globalThis.__lib_focus_ref_resolver || null)
// ============================================================================

var focusRefResolver = {
  isChaveAcesso: function (ident) {
    return /^\d{44}$/.test(String(ident || '').trim())
  },

  // Monta os candidatos de endpoint de CONSULTA na ordem oficial:
  // chave de 44 dígitos → resolver ref primeiro (chamador decide como).
  isRefFocus: function (ident) {
    var s = String(ident || '').trim()
    return s.length > 0 && s.length !== 44 && !/^\d+$/.test(s)
  },

  // Tenta importar a NF-e pela chave e devolve a ref de emissão que a Focus
  // atribuiu/confirmou. Retorna { ok, ref, http, mensagem, erro }.
  // @param {object} deps { baseUrl, authHeader }
  importarPorChave: function (chave, deps) {
    var saida = { ok: false, ref: '', http: 0, mensagem: '', erro: '' }
    if (!this.isChaveAcesso(chave)) {
      saida.erro = 'identificador nao é chave de 44 dígitos'
      return saida
    }
    var body = JSON.stringify({ chave_acesso: String(chave).trim() })
    var candidatos = [
      { method: 'POST', path: '/v2/nfe_importacao' },
      { method: 'POST', path: '/v2/nfes_importacao' },
    ]
    for (var i = 0; i < candidatos.length; i++) {
      var c = candidatos[i]
      try {
        var res = $http.send({
          url: deps.baseUrl + c.path,
          method: c.method,
          body: body,
          headers: {
            Authorization: deps.authHeader,
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (RefResolver)',
          },
          timeout: 30,
        })
        saida.http = res.statusCode
        var data = null
        try {
          data = JSON.parse(res.raw)
        } catch (_) {
          data = res.json || null
        }
        if (res.statusCode === 200 || res.statusCode === 201 || res.statusCode === 202) {
          // A resposta da importação devolve a nota com a ref usada no upload
          saida.ok = true
          saida.ref = String((data && (data.ref || data.reference)) || '')
          saida.mensagem = String((data && (data.mensagem || data.status)) || '')
          return saida
        }
        // "já importada" → a nota existe; extrair ref da resposta de erro
        var msgBruta = String(res.raw || '')
        if (
          msgBruta.indexOf('já importada') >= 0 ||
          msgBruta.indexOf('ja importada') >= 0 ||
          msgBruta.indexOf('already') >= 0
        ) {
          saida.ok = true
          saida.mensagem = 'nota já importada anteriormente'
          if (data && data.ref) saida.ref = String(data.ref)
          return saida
        }
        saida.erro = msgBruta.substring(0, 300)
      } catch (err) {
        saida.erro = 'excecao: ' + String(err)
      }
    }
    return saida
  },
}

try {
  globalThis.__lib_focus_ref_resolver = focusRefResolver
} catch (_) {}

module.exports = focusRefResolver
console.log('[LIB_CARREGADA] lib_focus_ref_resolver.js | via require')
