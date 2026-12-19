/// <reference path="../pb_data/types.d.ts" />
/**
 * Migration 1787100000060 — PISO DE NUMERAÇÃO RPS = 94 (Portal Nacional da NFS-e)
 *
 * CONTEXTO PROVADO (dez/2026): o Portal Nacional da NFS-e iniciou em nov/2026 e
 * ZEROU a sequência de RPS no provedor. O maior RPS AUTORIZADO no Portal
 * Nacional é 93 (REC-0156; 91 e 92 também autorizados). A faixa antiga
 * 1600–1699 (sequência pré-portal) está QUEIMADA no provedor — o contador
 * fiscal_settings.proximo_numero_nfse ficou em 1723 (piso antigo ~1629/1630
 * herdado das migrações v0.0.596) e a emissão tentava 1683 ("RPS já usado").
 *
 * Esta migration grava proximo_numero_nfse = 94 quando o contador ainda aponta
 * para a sequência antiga (>= 1600). IDEMPOTENTE: se o contador já estiver na
 * sequência do Portal (< 1600), NÃO toca em nada (protege emissões que já
 * avançaram de 94 em diante). Logs de início/fim/estado (lição v0.0.1078:
 * migrations silenciosas custam rework; record.set() em campo inexistente
 * descarta em silêncio — proximo_numero_nfse existe e já é usado por todos os
 * caminhos de emissão, comprovado no schema e no banco).
 *
 * NÃO TOCA em último_numero_nfse_autorizado / ultimo_numero_nfse_oficial
 * (histórico da sequência antiga) nem em qualquer outro campo.
 */
migrate(
  (app) => {
    console.log('[migra 060 PISO_RPS] INÍCIO — piso de numeração RPS para 94 (Portal Nacional)')

    var fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (errFind) {
      console.error(
        '[migra 060 PISO_RPS] ABORTO: fiscal_settings não encontrada: ' +
          String(errFind && errFind.message ? errFind.message : errFind),
      )
      return
    }
    if (!fs) {
      console.log(
        '[migra 060 PISO_RPS] ABORTO: fiscal_settings ausente (base vazia) — nada a fazer',
      )
      return
    }

    var atual = 0
    try {
      atual = fs.getInt('proximo_numero_nfse') || 0
    } catch (errCampo) {
      console.error(
        '[migra 060 PISO_RPS] ABORTO: campo proximo_numero_nfse não existe em fiscal_settings: ' +
          String(errCampo && errFind.message ? errCampo.message : errCampo),
      )
      return
    }

    console.log('[migra 060 PISO_RPS] contador atual proximo_numero_nfse=' + atual)

    // IDEMPOTÊNCIA: só grava quando o contador ainda aponta para a faixa antiga
    // queimada (>= 1600). Se já estiver na sequência do Portal (< 1600) — seja
    // porque a migration já rodou, seja porque emissões reais avançaram de 94 —
    // não mexe em nada.
    if (atual < 1600) {
      console.log(
        '[migra 060 PISO_RPS] FIM (idempotente): contador=' +
          atual +
          ' já está na sequência do Portal Nacional (< 1600) — nada alterado',
      )
      return
    }

    var PISO_NOVO = 94
    fs.set('proximo_numero_nfse', PISO_NOVO)
    app.save(fs)

    var lido = 0
    try {
      lido =
        app
          .findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
          .getInt('proximo_numero_nfse') || 0
    } catch (_) {}
    console.log(
      '[migra 060 PISO_RPS] FIM — proximo_numero_nfse ' +
        atual +
        ' → ' +
        lido +
        ' (esperado ' +
        PISO_NOVO +
        ')' +
        (lido === PISO_NOVO ? ' — CONFIRMADO' : ' — ATENÇÃO: leitura difere do esperado'),
    )
  },
  (app) => {
    // Revert: no-op (correção de dado puntual de configuração, não de estrutura)
  },
)
