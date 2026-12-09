/**
 * 1787100000022 — PARTE 1 do Plano de Contas (eixo "o quê" da contabilidade).
 *
 * Cria a coleção `chart_of_accounts` (espelho do padrão já usado pelo centro de
 * custo em cost_centers: código único, ativo/inativo, nunca excluir) e semeia a
 * estrutura semente validada pelo usuário: 3 níveis (classe → grupo → conta),
 * ~30 contas analíticas, idempotente (rodar de novo não duplica — ida por código).
 *
 * A migração roda em banco vazio em qualquer cópia do projeto: a coleção só é
 * criada se não existir (findCollectionByNameOrId dentro de try) e o seed só
 * grava a conta cujo código ainda não existe.
 */

migrate(
  (app) => {
    // ── 1. Coleção ──────────────────────────────────────────────────────────────
    let collection = null
    try {
      collection = app.findCollectionByNameOrId('chart_of_accounts')
    } catch (_) {
      collection = null
    }

    if (!collection) {
      collection = new Collection({
        name: 'chart_of_accounts',
        type: 'base',
        // Mesmo padrão de acesso do cost_centers: qualquer usuário autenticado
        // lê e escreve; a proteção de tela fica no ProtectedRoute (module financeiro).
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        // Regra do usuário: NUNCA excluir conta (ativa ou com lançamento) —
        // apenas desativar. Nenhuma regra de API permite delete.
        deleteRule: null,
        fields: [
          // Código hierárquico completo, ex. "3.1.01.001". ÚNICO inclusive entre
          // ativas e inativas (regra do usuário).
          { name: 'codigo', type: 'text', required: true },
          { name: 'nome', type: 'text', required: true },
          // Nível na árvore derivado do código: 1 = classe, 2 = grupo, 3 = conta.
          { name: 'nivel', type: 'number', required: true },
          // Analítica = recebe lançamento. Derivada do nível do código: só o
          // último segmento (nível 3) é analítica; sintéticas (1 e 2) não recebem.
          { name: 'is_analitica', type: 'bool', required: true },
          // Ordem de exibição dentro do grupo (editável em tela).
          { name: 'ordem', type: 'number' },
          { name: 'ativo', type: 'bool', required: true },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          // Código único inclusive entre ativas e inativas.
          'CREATE UNIQUE INDEX idx_chart_of_accounts_codigo ON chart_of_accounts (codigo)',
          'CREATE INDEX idx_chart_of_accounts_ativo ON chart_of_accounts (ativo)',
        ],
      })
      app.save(collection)
    } else {
      collection = app.findCollectionByNameOrId('chart_of_accounts')
    }

    // Grupo-pai (autorreferência): só depois de salva é que a coleção tem id
    // para o relation — padrão PocketBase de dois passos. Idempotente: se o
    // campo já existe, nada é recriado.
    if (!collection.fields.getByName('grupo_pai')) {
      collection.fields.add(
        new Field({
          type: 'relation',
          name: 'grupo_pai',
          collectionId: collection.id,
          maxSelect: 1,
        }),
      )
      collection.indexes.push(
        'CREATE INDEX idx_chart_of_accounts_grupo_pai ON chart_of_accounts (grupo_pai)',
      )
      app.save(collection)
    }

    // ── 2. Seed idempotente da estrutura semente ───────────────────────────────
    // Nível 1 = classe; 2 = grupo; 3 = conta analítica (recebe lançamento).
    const SEED = [
      {
        codigo: '2',
        nome: 'RECEITAS',
        children: [
          {
            codigo: '2.1',
            nome: 'Receitas Operacionais',
            children: [
              { codigo: '2.1.01.001', nome: 'Serviços de manutenção' },
              { codigo: '2.1.01.002', nome: 'Locação de equipamentos' },
              { codigo: '2.1.01.003', nome: 'Instalação/implantação' },
              { codigo: '2.1.01.004', nome: 'Outras receitas de serviço' },
            ],
          },
          {
            codigo: '2.2',
            nome: 'Outras Receitas',
            children: [
              { codigo: '2.2.01.001', nome: 'Receitas financeiras' },
              { codigo: '2.2.01.002', nome: 'Recuperação de créditos/devoluções' },
            ],
          },
        ],
      },
      {
        codigo: '3',
        nome: 'DESPESAS',
        children: [
          {
            codigo: '3.1',
            nome: 'Despesas Administrativas',
            children: [
              { codigo: '3.1.01.001', nome: 'Energia elétrica' },
              { codigo: '3.1.01.002', nome: 'Água e esgoto' },
              { codigo: '3.1.01.003', nome: 'Internet e telefonia' },
              { codigo: '3.1.01.004', nome: 'Aluguel' },
              { codigo: '3.1.01.005', nome: 'Condomínio' },
              { codigo: '3.1.01.006', nome: 'Insumos de escritório' },
              { codigo: '3.1.01.007', nome: 'Materiais de limpeza' },
              { codigo: '3.1.01.008', nome: 'Serviços terceirizados (contabilidade, jurídico)' },
            ],
          },
          {
            codigo: '3.2',
            nome: 'Custos de Obras/Projetos',
            children: [
              { codigo: '3.2.01.001', nome: 'Materiais de obra' },
              { codigo: '3.2.01.002', nome: 'Locação de equipamentos (obra)' },
              { codigo: '3.2.01.003', nome: 'Mão de obra terceirizada' },
              { codigo: '3.2.01.004', nome: 'Combustível e frota' },
              { codigo: '3.2.01.005', nome: 'Frete e transporte' },
              { codigo: '3.2.01.006', nome: 'Diárias e viagens' },
            ],
          },
          {
            codigo: '3.3',
            nome: 'Despesas Comerciais',
            children: [
              { codigo: '3.3.01.001', nome: 'Comissões' },
              { codigo: '3.3.01.002', nome: 'Marketing e publicidade' },
            ],
          },
          {
            codigo: '3.4',
            nome: 'Despesas Financeiras e Tributárias',
            children: [
              { codigo: '3.4.01.001', nome: 'Tarifas bancárias' },
              { codigo: '3.4.01.002', nome: 'Juros e multas pagas' },
              { codigo: '3.4.01.003', nome: 'Impostos sobre faturamento (DAS)' },
              { codigo: '3.4.01.004', nome: 'Retenções sofridas (INSS/ISS/IR compensáveis)' },
            ],
          },
          {
            codigo: '3.5',
            nome: 'Despesas com Pessoal',
            children: [
              { codigo: '3.5.01.001', nome: 'Salários' },
              { codigo: '3.5.01.002', nome: 'Encargos trabalhistas' },
              { codigo: '3.5.01.003', nome: 'Benefícios' },
            ],
          },
        ],
      },
    ]

    // Relação grupo_pai é o ID do registro-pai — cria top-down e guarda os ids.
    const idsPorCodigo = {}

    const nivelDoCodigo = (codigo) => codigo.split('.').length

    const seedConta = (node, paiId) => {
      // Idempotência: código já existe (ativa ou inativa) → nunca duplica.
      // findFirstRecordByData LANÇA "sql: no rows in result set" quando não
      // encontra — no primeiro seed isso é o caminho normal, então captura.
      let existente = null
      try {
        existente = app.findFirstRecordByData('chart_of_accounts', 'codigo', node.codigo)
      } catch (_) {
        existente = null
      }
      if (existente) {
        idsPorCodigo[node.codigo] = existente.id
        // Reconcilia o pai (caso um reseed mude a ordem) sem tocar em ativo —
        // desativação feita pelo usuário NUNCA é revertida pelo seed.
        if (paiId && existente.get('grupo_pai') !== paiId) {
          existente.set('grupo_pai', paiId)
          app.save(existente)
        }
        return
      }
      const rec = new Record(collection)
      rec.set('codigo', node.codigo)
      rec.set('nome', node.nome)
      rec.set('nivel', nivelDoCodigo(node.codigo))
      rec.set('grupo_pai', paiId || '')
      rec.set('is_analitica', nivelDoCodigo(node.codigo) === 3)
      rec.set('ordem', 0)
      rec.set('ativo', true)
      app.save(rec)
      idsPorCodigo[node.codigo] = rec.id
    }

    for (const classe of SEED) {
      seedConta(classe, null)
      for (const grupo of classe.children || []) {
        seedConta(grupo, idsPorCodigo[classe.codigo])
        for (const conta of grupo.children || []) {
          seedConta(conta, idsPorCodigo[grupo.codigo])
        }
      }
    }
  },
  (app) => {
    // down: mantém o histórico do usuário — nada é apagado.
  },
)
