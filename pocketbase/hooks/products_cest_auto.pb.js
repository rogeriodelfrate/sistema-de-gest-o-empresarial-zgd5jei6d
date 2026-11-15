/// <reference path="../pocketbase.d.ts" />

/**
 * Preenchimento automático de CEST + sujeito_a_st (Convênio ICMS 142/2018,
 * Anexos II, XIII e XX) — mesmo enquadramento já aplicado em base pela
 * migration 1765800000004_products_cest_backfill.
 *
 * Sempre que um produto é salvo (criação ou edição) com um NCM enquadrado
 * em anexo do Convênio 142/2018, o sistema grava sozinho:
 *   - cest: código de 7 dígitos no formato "12.004.00"
 *   - sujeito_a_st: true (passível de ST — cláusula 20ª)
 *
 * Regras:
 * 1. CEST/ST gravado manualmente prevalece — se o usuário/contador editou o
 *    campo, o automático NÃO sobrescreve (nem apaga).
 * 2. NCM fora dos anexos NÃO recebe marcação e NUNCA apaga marcação existente.
 * 3. Só atua em tipo = "Produto" (serviços não têm NCM/ICMS-ST).
 * 4. estados_st (ST efetiva por UF) nunca é tocado aqui.
 * 5. NCM normalizado antes de comparar: "8544.20.00" ≡ "85442000" (só dígitos).
 *
 * Como detectamos "edição manual" do CEST: o formulário envia o registro
 * original (cest_original) junto com o payload. Se o valor recebido difere do
 * original, foi digitação humana e prevalece. Se é igual/ausente, o automático
 * decide pelo NCM.
 *
 * IMPORTANTE (scoping): a JSVM do PocketBase executa callbacks em pool separado —
 * helpers e constantes são declarados INLINE dentro de cada callback (o linter
 * do Skip Cloud rejeita qualquer referência de topo dentro de callback).
 */

onRecordCreateRequest((e) => {
  // Mapa NCM (8 dígitos, só números) -> CEST — Convênio ICMS 142/2018
  // (Anexos II/XIII/XX). Mesmo escopo da whitelist da migration 1765800000004.
  var CEST_POR_NCM = {
    85381000: '12.005.00', // 8538.10.00 — quadros de comando / caixas de passagem (Anexo XIII)
    85442000: '12.007.00', // 8544.20.00 — cabo coaxial (Anexo XIII — fios e cabos p/ uso elétrico)
    85444900: '12.007.00', // 8544.49.00 — cabo UTP / outros condutores c/ peças de conexão (Anexo XIII)
    85258913: '21.107.00', // 8525.89.13 — câmeras de televisão / segurança (Anexo XX)
    85311090: '21.114.00', // 8531.10.90 — centrais de alarme p/ proteção contra roubo (Anexo XX)
  }
  // Anexo XIII: posição 8536 inteira → CEST 12.004.00
  var POSICAO_8536_CEST = '12.004.00'

  var body = e.all ? e.all() : e.data || {}
  var tipo = String(body.tipo || '')
  if (tipo === 'Produto') {
    var cestOriginal = String(body.cest_original || '').trim()
    var cestEnviado = String(body.cest || '').trim()

    if (!(cestOriginal && cestEnviado !== cestOriginal)) {
      var ncmDigits = String(body.ncm || '')
        .replace(/\D/g, '')
        .trim()
      var cestAutomatico = CEST_POR_NCM[ncmDigits] || ''
      if (!cestAutomatico && ncmDigits.length === 8 && ncmDigits.substring(0, 4) === '8536') {
        cestAutomatico = POSICAO_8536_CEST
      }
      if (cestAutomatico) {
        body.cest = cestAutomatico
        body.sujeito_a_st = true
      }
      // NCM fora dos anexos: não toca em cest/sujeito_a_st (não cria e não apaga).
    }
    // Usuário digitou CEST manualmente (recebido ≠ original): manual prevalece.
  }

  e.next()
}, 'products')

onRecordUpdateRequest((e) => {
  var CEST_POR_NCM = {
    85381000: '12.005.00',
    85442000: '12.007.00',
    85444900: '12.007.00',
    85258913: '21.107.00',
    85311090: '21.114.00',
  }
  var POSICAO_8536_CEST = '12.004.00'

  var body = e.all ? e.all() : e.data || {}
  var tipo = String(body.tipo || '')
  if (tipo === 'Produto') {
    var cestOriginal = String(body.cest_original || '').trim()
    var cestEnviado = String(body.cest || '').trim()

    if (!(cestOriginal && cestEnviado !== cestOriginal)) {
      var ncmDigits = String(body.ncm || '')
        .replace(/\D/g, '')
        .trim()
      var cestAutomatico = CEST_POR_NCM[ncmDigits] || ''
      if (!cestAutomatico && ncmDigits.length === 8 && ncmDigits.substring(0, 4) === '8536') {
        cestAutomatico = POSICAO_8536_CEST
      }
      if (cestAutomatico) {
        body.cest = cestAutomatico
        body.sujeito_a_st = true
      }
    }
  }

  e.next()
}, 'products')
