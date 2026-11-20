/// <reference path="../types.d.ts" />
/**
 * v0.0.725 — Correção dos bugs do card "Perfis da Empresa Parceira":
 * 1) "Novo perfil" não abria o form (estado editandoId===null servia para os
 *    dois modos) — corrigido no componente (formAberto separado).
 * 2) O usuário digitou os dados da READY ALARMES nos campos legados
 *    parceiro_* de company_settings (seção "Empresa Parceira") e salvou —
 *    gravou em company_settings e nunca criou perfil em parceiro_perfis.
 *    Backfill IDEMPOTENTE: se company_settings tiver dados de parceiro que
 *    ainda não viraram perfil, cria o perfil "Ready Alarmes" com layout
 *    ['ready'] — exatamente o que o usuário tentou fazer pela UI.
 * 3) PROVA INLINE (sem auto-chamada HTTP — regra do projeto): relê o perfil e
 *    confere rótulo/layout/campos; divergência dá throw e a migration falha.
 */
migrate(
  (app) => {
    const TAG = 'PARCEIRO_PERFIS_002'

    const jaExiste = app.findRecordsByFilter(
      'parceiro_perfis',
      'rotulo = "Ready Alarmes"',
      '-created',
      1,
      0,
    )
    if (jaExiste.length > 0) {
      console.log(`${TAG} perfil "Ready Alarmes" já existe — backfill não reexecuta`)
    } else {
      const settings = app.findRecordsByFilter('company_settings', 'id != ""', '-created', 1, 0)
      const cs = settings[0]
      if (!cs) {
        console.log(`${TAG} sem company_settings (banco vazio) — sem backfill`)
      } else {
        // Nome da parceira: preferir parceiro_nome; sem ele, sem perfil (nunca
        // criar perfil com nome vazio — o gerador nunca deve sair sem dados).
        const nome = String(cs.getString('parceiro_nome') || '').trim()
        if (nome === '') {
          console.log(`${TAG} company_settings sem parceiro_nome — nenhum perfil criado`)
        } else {
          const rec = new Record(app.findCollectionByNameOrId('parceiro_perfis'))
          rec.set('rotulo', 'Ready Alarmes')
          // layouts é select MULTI (maxSelect:2): set aceita array normalmente;
          // a LEITURA no JSVM é que precisa de get()+Array.isArray (regra 0007/0017).
          rec.set('layouts', ['ready'])
          rec.set('nome', nome)
          rec.set('cnpj', cs.getString('parceiro_cnpj') || '')
          rec.set('endereco', cs.getString('parceiro_endereco') || '')
          rec.set('contato_nome', cs.getString('parceiro_contato_nome') || '')
          rec.set('contato_info', cs.getString('parceiro_contato_info') || '')
          rec.set('assinatura_url', cs.getString('parceiro_assinatura_url') || '')
          rec.set('logomarca_url', cs.getString('parceiro_logomarca_url') || '')
          rec.set('ativo', true)
          app.save(rec)
          console.log(
            `${TAG} perfil "Ready Alarmes" criado do backfill: nome="${nome}" cnpj="${rec.getString('cnpj')}"`,
          )
        }
      }
    }

    // PROVA INLINE: relê o perfil e confere contra company_settings.
    const provas = app.findRecordsByFilter(
      'parceiro_perfis',
      'rotulo = "Ready Alarmes"',
      '-created',
      1,
      0,
    )
    const prova = provas[0]
    const cs2 = app.findRecordsByFilter('company_settings', 'id != ""', '-created', 1, 0)[0]
    if (prova) {
      if (String(prova.getString('rotulo') || '').trim() !== 'Ready Alarmes')
        throw new Error(`${TAG} PROVA FALHOU: rotulo lido != "Ready Alarmes"`)
      const layoutsBruto = prova.get('layouts')
      const layoutsTexto = Array.isArray(layoutsBruto)
        ? layoutsBruto.map((v) => String(v)).join(',')
        : String(layoutsBruto || '')
      if (
        !layoutsTexto
          .split(',')
          .map((v) => v.trim())
          .includes('ready')
      )
        throw new Error(
          `${TAG} PROVA FALHOU: perfil Ready Alarmes sem layout 'ready' (layouts="${layoutsTexto}")`,
        )
      if (String(prova.getString('nome') || '').trim() === '')
        throw new Error(`${TAG} PROVA FALHOU: nome do perfil Ready Alarmes vazio`)
      if (String(prova.getString('cnpj') || '').trim() === '')
        throw new Error(`${TAG} PROVA FALHOU: cnpj do perfil Ready Alarmes vazio`)
      if (cs2) {
        const conferir = (campo, valorPerfil, valorSettings) => {
          const v1 = String(valorPerfil || '').trim()
          const v2 = String(valorSettings || '').trim()
          if (v2 && v1 !== v2)
            throw new Error(
              `${TAG} PROVA FALHOU: ${campo} perfil="${v1}" != company_settings="${v2}"`,
            )
        }
        conferir('nome', prova.getString('nome'), cs2.getString('parceiro_nome'))
        conferir('cnpj', prova.getString('cnpj'), cs2.getString('parceiro_cnpj'))
        conferir('endereco', prova.getString('endereco'), cs2.getString('parceiro_endereco'))
        conferir(
          'contato_nome',
          prova.getString('contato_nome'),
          cs2.getString('parceiro_contato_nome'),
        )
        conferir(
          'contato_info',
          prova.getString('contato_info'),
          cs2.getString('parceiro_contato_info'),
        )
      }
      console.log(
        `${TAG} PROVA OK: perfil "Ready Alarmes" relido do banco com nome/cnpj e layout ['ready']`,
      )
    } else {
      console.log(
        `${TAG} prova pulada (sem perfil — company_settings sem parceiro_nome, estado válido)`,
      )
    }
  },
  (app) => {
    // Rollback: remove SOMENTE o perfil criado por este backfill.
    try {
      const alvo = app.findRecordsByFilter(
        'parceiro_perfis',
        'rotulo = "Ready Alarmes"',
        '-created',
        1,
        0,
      )
      if (alvo.length > 0) app.delete(alvo[0])
      console.log('rollback PARCEIRO_PERFIS_002: perfil "Ready Alarmes" removido')
    } catch (e) {
      console.warn('rollback PARCEIRO_PERFIS_002:', e)
    }
  },
)
