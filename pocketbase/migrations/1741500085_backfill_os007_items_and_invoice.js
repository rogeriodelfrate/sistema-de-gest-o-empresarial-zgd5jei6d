migrate(
  (app) => {
    // Migração 1741500085 neutralizada para NO-OP permanente.
    // Proteção de dados de OS: nunca alterar lançamentos, itens ou valor total de OS via migração.
    // O usuário gerencia e preenche os itens manualmente na própria OS.
  },
  (app) => {
    // No-op rollback
  },
)
