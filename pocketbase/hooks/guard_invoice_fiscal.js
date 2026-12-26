// pocketbase/hooks/guard_invoice_fiscal.js
//
// GUARDA NA GRAVAÇÃO (E0008, v0.0.1168) — regra estrutural permanente:
// NENHUMA fatura de serviço nasce sem os campos fiscais do bloco, venha do
// caminho que vier (form de fatura, botão "Faturar a partir da OS", importação,
// API). Em vez de consertar caminho por caminho (padrão que o usuário proíbe),
// a normalização vive NO MONTADOR CENTRAL (lib_invoice_document_assembly.js,
// completarFiscalFatura) e roda AQUI em onRecordCreate de invoices.
//
// Comportamento:
//  - Completa os campos a partir do cadastro do produto/serviço (nunca inventa);
//  - Loga explicitamente cada campo preenchido — nunca deixa passar em silêncio;
//  - Intocável se a fatura já tem número de nota (autorizada);
//  - Itens de serviço nunca recebem NCM/CFOP; produtos nunca recebem campos
//    municipais (regra do frontend, espelhada no montador).
//
// JSVM: require INLINE no callback com fallback globalThis (padrão provado
// v0.0.942) — handlers não veem globais de outros arquivos.
//
// ATENÇÃO: o hook roda também para creates vindos do frontend e de rotas —
// por isso ele NÃO grava em silêncio: cada preenchimento é logado com
// [GUARDA_FISCAL], e a fatura segue o fluxo normal (campos completados, não
// bloqueados) — a regra é normalizar na estrutura, não travar a operação.

onRecordCreate((e) => {
  try {
    const fatura = e.record

    // Sempre passa pelo montador central — FONTE ÚNICA da regra fiscal.
    let asm = null
    try {
      asm = require(`${__hooks}/lib_invoice_document_assembly.js`)
      console.log('[LIB_CARREGADA] lib_invoice_document_assembly.js (guard_invoice_fiscal)')
    } catch (_) {
      asm = null
    }
    if (!asm && typeof globalThis !== 'undefined' && globalThis.__libInvoiceDocumentAssembly) {
      asm = globalThis.__libInvoiceDocumentAssembly
    }
    if (!asm || typeof asm.completarFiscalFatura !== 'function') {
      console.warn(
        '[GUARDA_FISCAL] Montador central indisponível — fatura ' +
          String(fatura.get('numero') || fatura.id) +
          ' gravada SEM normalização (verificar lib_invoice_document_assembly.js)',
      )
      e.next()
      return
    }

    const res = asm.completarFiscalFatura($app, fatura)
    if (res && (res.alterados.length > 0 || res.itensAlterados > 0)) {
      console.log(
        '[GUARDA_FISCAL] fatura ' +
          String(fatura.get('numero') || fatura.id) +
          ' (' +
          fatura.id +
          ') normalizada na criação: ' +
          (res.alterados.length > 0 ? res.alterados.join(', ') : 'cabeçalho ok') +
          '; itens completados: ' +
          res.itensAlterados,
      )
    }
    // Campos completados seguem no record (e.record já mutado) — e.next() grava.
    e.next()
  } catch (err) {
    console.error('[GUARDA_FISCAL] Erro inesperado — deixando a gravação seguir:', err)
    e.next()
  }
}, 'invoices')
