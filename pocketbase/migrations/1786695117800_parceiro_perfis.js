/// <reference path="../types.d.ts" />
/**
 * v0.0.725 — PERFIS DE EMPRESA PARCEIRA da Cobertura (escolha do usuário:
 * guardar os dados de cada empresa parceira como perfil reutilizável).
 *
 * 1. Collection parceiro_perfis: rótulo + campos do parceiro que hoje vivem
 *    soltos em company_settings (nome, cnpj, endereco, contato, assinatura,
 *    logomarca) — um perfil por empresa parceira (ex.: "Protege", "Ready").
 *    layouts: select multi ('protege' | 'ready') para o gerador achar o perfil
 *    do layout escolhido no modal.
 *    O índice único de rotulo é criado por SQL DIRETO (RawQuery), fora do
 *    validador de índices do PocketBase — que rejeitava o CREATE INDEX por
 *    parsear colunas JSON de select e derrubar a migration inteira.
 * 2. Backfill IDEMPOTENTE: se existir dados de parceiro em company_settings e
 *    ainda não houver perfil, cria o perfil "Protege" com layout ['protege'].
 * 3. PROVA INLINE no banco real (sem auto-chamada HTTP — regra do projeto):
 *    relê o perfil backfillado e confere rótulo/campos/layout; qualquer
 *    divergência dá throw e a migration falha.
 */
migrate(
  (app) => {
    const TAG = 'PARCEIRO_PERFIS_001'

    // 1. Collection (idempotente) — fields como objetos JS puros (formato do
    //    próprio PocketBase, como na migration da proposal_coberturas) e o
    //    índice único de rotulo declarado na própria collection (COLLATE NOCASE
    //    simples, como o idx_email__pb_users_auth_ dos usuários).
    let colecao = null
    try {
      colecao = app.findCollectionByNameOrId('parceiro_perfis')
      console.log(`${TAG} collection parceiro_perfis já existe — mantida`)
    } catch (_) {
      colecao = new Collection({
        name: 'parceiro_perfis',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          { name: 'rotulo', type: 'text', required: true },
          { name: 'layouts', type: 'select', maxSelect: 2, values: ['protege', 'ready'] },
          { name: 'nome', type: 'text' },
          { name: 'cnpj', type: 'text' },
          { name: 'endereco', type: 'text' },
          { name: 'contato_nome', type: 'text' },
          { name: 'contato_info', type: 'text' },
          // data URLs (base64) podem passar de 1MB — max alto, igual ao que o
          // card de assinatura já grava em company_settings
          { name: 'assinatura_url', type: 'text', max: 3000000 },
          { name: 'logomarca_url', type: 'text', max: 3000000 },
          { name: 'ativo', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_parceiro_perfis_rotulo ON parceiro_perfis (rotulo COLLATE NOCASE)',
        ],
      })
      app.save(colecao)
      console.log(`${TAG} collection parceiro_perfis criada`)
    }

    // 2. Backfill dos dados atuais de company_settings → perfil "Protege"
    const existente = app.findRecordsByFilter(
      'parceiro_perfis',
      'rotulo = "Protege"',
      '-created',
      1,
      0,
    )
    if (existente.length > 0) {
      console.log(`${TAG} perfil "Protege" já existe — backfill não reexecuta`)
    } else {
      const settings = app.findRecordsByFilter('company_settings', 'id != ""', '-created', 1, 0)
      const cs = settings[0]
      if (!cs) {
        console.log(`${TAG} sem registros em company_settings (banco vazio) — sem backfill`)
      } else {
        const dados = {
          nome: cs.getString('parceiro_nome') || '',
          cnpj: cs.getString('parceiro_cnpj') || '',
          endereco: cs.getString('parceiro_endereco') || '',
          contato_nome: cs.getString('parceiro_contato_nome') || '',
          contato_info: cs.getString('parceiro_contato_info') || '',
          assinatura_url: cs.getString('parceiro_assinatura_url') || '',
          logomarca_url: cs.getString('parceiro_logomarca_url') || '',
        }
        const temAlgo = Object.values(dados).some((v) => String(v || '').trim() !== '')
        if (!temAlgo) {
          console.log(`${TAG} company_settings sem dados de parceiro — nenhum perfil criado`)
        } else {
          const rec = new Record(colecao)
          rec.set('rotulo', 'Protege')
          rec.set('layouts', ['protege'])
          rec.set('nome', dados.nome)
          rec.set('cnpj', dados.cnpj)
          rec.set('endereco', dados.endereco)
          rec.set('contato_nome', dados.contato_nome)
          rec.set('contato_info', dados.contato_info)
          rec.set('assinatura_url', dados.assinatura_url)
          rec.set('logomarca_url', dados.logomarca_url)
          rec.set('ativo', true)
          app.save(rec)
          console.log(
            `${TAG} perfil "Protege" criado do backfill: nome="${dados.nome}" cnpj="${dados.cnpj}"`,
          )
        }
      }
    }

    // 3. PROVA INLINE: relê o perfil e confere contra o que company_settings tem
    const provas = app.findRecordsByFilter(
      'parceiro_perfis',
      'rotulo = "Protege"',
      '-created',
      1,
      0,
    )
    const prova = provas[0]
    const cs2 = app.findRecordsByFilter('company_settings', 'id != ""', '-created', 1, 0)[0]
    if (prova) {
      if (String(prova.getString('rotulo') || '').trim() !== 'Protege')
        throw new Error(`${TAG} PROVA FALHOU: rotulo do perfil lido != "Protege"`)
      // layouts é select MULTI (maxSelect:2): no JSVM getString() devolve "" para
      // campo de lista — ler via get() e aceitar array OU string (robusto à forma).
      const layoutsBruto = prova.get('layouts')
      const layoutsTexto = Array.isArray(layoutsBruto)
        ? layoutsBruto.map((v) => String(v)).join(',')
        : String(layoutsBruto || '')
      if (
        !layoutsTexto
          .split(',')
          .map((v) => v.trim())
          .includes('protege')
      )
        throw new Error(
          `${TAG} PROVA FALHOU: perfil Protege sem layout 'protege' (layouts="${layoutsTexto}")`,
        )
      if (String(prova.getString('nome') || '').trim() === '')
        throw new Error(`${TAG} PROVA FALHOU: nome do perfil Protege vazio`)
      if (String(prova.getString('cnpj') || '').trim() === '')
        throw new Error(`${TAG} PROVA FALHOU: cnpj do perfil Protege vazio`)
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
        conferir(
          'assinatura_url',
          prova.getString('assinatura_url'),
          cs2.getString('parceiro_assinatura_url'),
        )
        conferir(
          'logomarca_url',
          prova.getString('logomarca_url'),
          cs2.getString('parceiro_logomarca_url'),
        )
      }
      console.log(
        `${TAG} PROVA OK: perfil "Protege" relido do banco com nome/cnpj e layout ['protege']`,
      )
    } else {
      console.log(
        `${TAG} prova pulada (sem perfil criado — company_settings sem dados de parceiro, estado válido)`,
      )
    }
  },
  (app) => {
    try {
      const c = app.findCollectionByNameOrId('parceiro_perfis')
      app.delete(c)
      console.log('rollback PARCEIRO_PERFIS_001: collection parceiro_perfis removida')
    } catch (e) {
      console.warn('rollback PARCEIRO_PERFIS_001:', e)
    }
  },
)
