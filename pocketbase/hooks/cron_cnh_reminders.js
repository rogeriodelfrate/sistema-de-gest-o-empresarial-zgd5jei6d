// pocketbase/hooks/cron_cnh_reminders.js
// Lembrete mensal para Admin/Gestor conferir a pontuação das CNHs no Detran
// Como o Detran não possui API pública nem permite scraping (exige gov.br),
// o sistema gera no dia 1º de cada mês um lembrete e sumário de pontos dos colaboradores.

cronAdd('cnh_monthly_reminder_job', '0 6 1 * *', () => {
  try {
    const today = new Date()
    const mesRef = today.toISOString().slice(0, 7) // ex: "2026-11"
    const dataExec = today.toISOString().slice(0, 10)

    console.log(`[cron_cnh] Iniciando verificação mensal de CNH para ${mesRef}...`)

    // Verificar se já gerou o lembrete deste mês
    try {
      const existing = $app.findFirstRecordByData('cnh_monthly_reminders', 'mes_referencia', mesRef)
      if (existing) {
        console.log(`[cron_cnh] Lembrete de ${mesRef} já gerado anteriormente. Ignorando.`)
        return
      }
    } catch (_) {
      // Nenhum registro encontrado, pode prosseguir
    }

    // Buscar funcionários ativos
    const employees = $app.findRecordsByFilter('employees', 'status = "Ativo"', 'nome', 500, 0)

    // Data de corte de 12 meses atrás para cálculo da pontuação ativa da CNH
    const dozeMesesAtras = new Date(today.getTime() - 365 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10)

    // Buscar todas as multas dos últimos 12 meses não canceladas
    const multasRecentes = $app.findRecordsByFilter(
      'cnh_fines',
      `data_infracao >= "${dozeMesesAtras}" && status != "cancelada"`,
      'data_infracao',
      1000,
      0,
    )

    // Mapear pontos acumulados por funcionário nos últimos 12 meses
    const pontosPorFuncionario = {}
    const gravissimasPorFuncionario = {}

    for (let i = 0; i < multasRecentes.length; i++) {
      const m = multasRecentes[i]
      const funcId = m.getString('funcionario')
      const pts = m.getInt('pontos') || 0
      const grav = m.getString('gravidade') || ''

      pontosPorFuncionario[funcId] = (pontosPorFuncionario[funcId] || 0) + pts
      if (grav === 'Gravíssima') {
        gravissimasPorFuncionario[funcId] = (gravissimasPorFuncionario[funcId] || 0) + 1
      }
    }

    let totalHabilitados = 0
    let totalPontosGeral = 0
    const alertas = []

    for (let i = 0; i < employees.length; i++) {
      const emp = employees[i]
      const cnhNum = emp.getString('cnh_numero') || ''
      if (cnhNum) {
        totalHabilitados++
      }

      const pts = pontosPorFuncionario[emp.id] || 0
      const numGrav = gravissimasPorFuncionario[emp.id] || 0
      totalPontosGeral += pts

      // Limite de pontos conforme CTB Art. 261:
      // - 40 pontos para condutor que não conste infração gravíssima
      // - 30 pontos com 1 infração gravíssima
      // - 20 pontos com 2 ou mais infrações gravíssimas
      let limite = 40
      if (numGrav >= 2) limite = 20
      else if (numGrav === 1) limite = 30

      const percentual = limite > 0 ? (pts / limite) * 100 : 0
      const alertaCritico = pts >= limite
      const alertaAtencao = pts >= limite * 0.7 && pts > 0

      if (alertaCritico || alertaAtencao || pts > 0) {
        alertas.push({
          funcionario_id: emp.id,
          funcionario_nome: emp.getString('nome'),
          cnh_numero: cnhNum,
          cnh_categoria: emp.getString('cnh_categoria') || '',
          pontos: pts,
          limite_pontos: limite,
          percentual_atingido: Math.round(percentual),
          gravissimas: numGrav,
          status_alerta: alertaCritico ? 'critico' : alertaAtencao ? 'atencao' : 'informativo',
        })
      }
    }

    // Criar o registro do lembrete mensal
    const remindersCol = $app.findCollectionByNameOrId('cnh_monthly_reminders')
    const reminder = new Record(remindersCol)
    reminder.set('mes_referencia', mesRef)
    reminder.set('dia_execucao', today.getDate())
    reminder.set('data_execucao', dataExec)
    reminder.set('total_colaboradores_habilitados', totalHabilitados)
    reminder.set('total_pontos_acumulados_geral', totalPontosGeral)
    reminder.set('colaboradores_alerta_json', JSON.stringify(alertas))
    reminder.set(
      'mensagem',
      `Lembrete Mensal (${mesRef}): Realize a conferência manual da pontuação das CNHs dos colaboradores no portal do Detran/gov.br. ${alertas.length} colaborador(es) com pontuação acumulada na empresa.`,
    )
    reminder.set('visualizado', false)

    $app.save(reminder)

    console.log(
      `[cron_cnh] Lembrete mensal criado com sucesso para ${mesRef}: ${alertas.length} em alerta.`,
    )
  } catch (err) {
    console.error('[cron_cnh] Erro ao executar job de CNH:', err)
  }
})
