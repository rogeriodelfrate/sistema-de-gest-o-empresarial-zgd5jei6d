// pocketbase/hooks/cron_cnh_reminders.js
// Automações de e-mail e rotinas agendadas no PocketBase JSVM (Goja)
// 1) Lembrete mensal de CNH (dia 1º de cada mês às 06:00 UTC)
// 2) Automação diária de alertas por e-mail (às 07:00 UTC):
//    - Alerta de Vencimento de CNH dos Motoristas (vencidas ou vencendo nos próximos 30 dias)
//    - Alerta de Apólices de Seguro da Frota (vencidas ou vencendo nos próximos 30 dias)
// 3) Rota manual POST /backend/v1/automations/run para execução/teste imediato

// ============================================================================
// AGENDAMENTO DIÁRIO: Executa todos os dias às 07:00 UTC (~04:00 BRT)
// ============================================================================
cronAdd('daily_email_alerts_job', '0 7 * * *', () => {
  try {
    const todayStr = new Date().toISOString().slice(0, 10)
    console.log(`[daily_alerts] Iniciando execução diária de alertas para ${todayStr}...`)

    // Helper interno de SMTP
    const getActiveSmtp = () => {
      try {
        const rec = $app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
        if (
          rec &&
          rec.getString('host') &&
          rec.getString('username') &&
          rec.getString('password')
        ) {
          return {
            host: (rec.getString('host') || 'smtp.gmail.com').trim(),
            port: rec.getInt('port') || 587,
            username: (rec.getString('username') || '').trim(),
            password: rec.getString('password') || '',
            security: (rec.getString('security') || 'TLS').toUpperCase(),
            senderName: (rec.getString('sender_name') || 'RD ENGENHARIA E SEGURANÇA').trim(),
            senderEmail: (rec.getString('sender_email') || rec.getString('username') || '').trim(),
            notificationEmails: (rec.getString('notification_emails') || '').trim(),
            active: rec.getBool('active'),
          }
        }
      } catch (_) {}
      return null
    }

    const smtpConfig = getActiveSmtp()

    // Resolver destinatários
    const resolveRecipients = (cfg) => {
      const list = []
      const adminDefault = 'rogerio.delfrate@rd-engseg.com'
      if (cfg && cfg.notificationEmails) {
        const parts = cfg.notificationEmails.split(/[,;\n]+/)
        for (let i = 0; i < parts.length; i++) {
          const email = parts[i].trim()
          if (email && email.includes('@') && !list.includes(email)) {
            list.push(email)
          }
        }
      }
      if (list.length === 0) {
        list.push(adminDefault)
      }
      return list
    }

    const recipients = resolveRecipients(smtpConfig)

    // Envio de email helper
    const sendMail = (sub, html) => {
      if (!smtpConfig) {
        console.warn('[daily_alerts] SMTP não configurado. Não foi possível enviar:', sub)
        return false
      }
      const orig = $app.settings().clone()
      try {
        const appSet = $app.settings()
        appSet.smtp.enabled = true
        appSet.smtp.host = smtpConfig.host
        appSet.smtp.port = smtpConfig.port
        appSet.smtp.username = smtpConfig.username
        appSet.smtp.password = smtpConfig.password
        appSet.smtp.authMethod = 'PLAIN'
        appSet.smtp.tls = smtpConfig.security === 'SSL' || smtpConfig.port === 465
        if (smtpConfig.senderEmail) appSet.meta.senderAddress = smtpConfig.senderEmail
        if (smtpConfig.senderName) appSet.meta.senderName = smtpConfig.senderName

        const mailClient = $app.newMailClient()
        const msg = new MailerMessage({
          from: {
            address: smtpConfig.senderEmail || smtpConfig.username,
            name: smtpConfig.senderName || 'RD ENGENHARIA E SEGURANÇA',
          },
          to: recipients.map((r) => ({ address: r })),
          subject: sub,
          html: html,
        })
        mailClient.send(msg)
        return true
      } catch (err) {
        console.error(`[daily_alerts] Erro ao enviar "${sub}":`, err)
        return false
      } finally {
        $app.settings().merge(orig)
      }
    }

    const maskCnh = (cnh) => {
      if (!cnh) return 'Não informada'
      const clean = String(cnh).trim()
      if (clean.length <= 4) return clean
      return `${clean.substring(0, 3)}•••••${clean.substring(clean.length - 2)}`
    }

    const formatDateBR = (dateStr) => {
      if (!dateStr) return '-'
      const d = dateStr.split('T')[0].split(' ')[0]
      const parts = d.split('-')
      if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`
      return dateStr
    }

    const siteUrl =
      $os.getenv('SITE_URL') || 'https://sistema-de-gestao-empresarial-54858.goskip.app'
    const today = new Date(todayStr + 'T00:00:00Z')
    const limitDate = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000)
    const limitDateStr = limitDate.toISOString().slice(0, 10)

    // 1. Processar CNHs
    try {
      const emps = $app.findRecordsByFilter(
        'employees',
        `status = "Ativo" && cnh_validade != "" && cnh_validade <= "${limitDateStr}"`,
        'cnh_validade',
        500,
        0,
      )

      for (let i = 0; i < emps.length; i++) {
        const emp = emps[i]
        const cnhVal = (emp.getString('cnh_validade') || '').slice(0, 10)
        if (!cnhVal) continue

        const ultimoAviso = (emp.getString('ultimo_aviso_cnh_em') || '').slice(0, 10)
        if (ultimoAviso === todayStr) continue

        const valDate = new Date(cnhVal + 'T00:00:00Z')
        const diffDays = Math.round((valDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))

        let situacao = ''
        let situacaoCor = '#b45309'
        let situacaoBg = '#fef3c7'
        let isVencida = false

        if (diffDays < 0) {
          isVencida = true
          const dias = Math.abs(diffDays)
          situacao = dias === 1 ? 'VENCIDA HÁ 1 DIA' : `VENCIDA HÁ ${dias} DIAS`
          situacaoCor = '#991b1b'
          situacaoBg = '#fee2e2'
        } else if (diffDays === 0) {
          situacao = 'VENCE HOJE'
          situacaoCor = '#991b1b'
          situacaoBg = '#fee2e2'
        } else if (diffDays === 1) {
          situacao = 'VENCE AMANHÃ'
        } else {
          situacao = `VENCE EM ${diffDays} DIAS`
        }

        const empNome = emp.getString('nome') || 'Colaborador'
        const masked = maskCnh(emp.getString('cnh_numero'))
        const sub = isVencida
          ? `[ALERTA CRÍTICO] CNH Vencida — ${empNome} (${masked})`
          : `[AVISO] Vencimento de CNH — ${empNome} (${situacao})`

        const html = `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 10px; background-color: #ffffff;">
            <div style="border-bottom: 2px solid #0d9488; padding-bottom: 12px; margin-bottom: 20px;">
              <h2 style="color: #0f172a; margin: 0; font-size: 18px;">RD ENGENHARIA E SEGURANÇA</h2>
              <p style="margin: 4px 0 0; font-size: 13px; color: #64748b;">Aviso Automático de Vencimento de CNH de Motorista</p>
            </div>
            <div style="background-color: ${situacaoBg}; border: 1px solid ${situacaoCor}; border-radius: 8px; padding: 14px 16px; margin-bottom: 20px;">
              <p style="margin: 0; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; color: ${situacaoCor}; font-weight: bold;">
                Situação da CNH: ${situacao}
              </p>
              <p style="margin: 4px 0 0; font-size: 16px; color: #0f172a; font-weight: bold;">${empNome}</p>
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 24px;">
              <tbody>
                <tr style="border-bottom: 1px solid #f1f5f9;">
                  <td style="padding: 10px 0; color: #64748b; width: 40%;">Cargo:</td>
                  <td style="padding: 10px 0; font-weight: 600; color: #0f172a;">${emp.getString('cargo') || 'Motorista / Técnico'}</td>
                </tr>
                <tr style="border-bottom: 1px solid #f1f5f9;">
                  <td style="padding: 10px 0; color: #64748b;">Nº da CNH:</td>
                  <td style="padding: 10px 0; font-family: monospace; font-weight: 700; color: #0f172a;">${masked}</td>
                </tr>
                <tr style="border-bottom: 1px solid #f1f5f9;">
                  <td style="padding: 10px 0; color: #64748b;">Categoria:</td>
                  <td style="padding: 10px 0; font-weight: 600; color: #0f172a;">${emp.getString('cnh_categoria') || 'Não informada'}</td>
                </tr>
                <tr style="border-bottom: 1px solid #f1f5f9;">
                  <td style="padding: 10px 0; color: #64748b;">Data de Vencimento:</td>
                  <td style="padding: 10px 0; font-weight: 700; color: ${situacaoCor};">${formatDateBR(cnhVal)}</td>
                </tr>
              </tbody>
            </table>
            <div style="text-align: center; margin: 28px 0 20px;">
              <a href="${siteUrl}/funcionarios" style="background-color: #0d9488; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 13px; display: inline-block;">
                Abrir Módulo de Funcionários &amp; CNH
              </a>
            </div>
            <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0 16px;" />
            <p style="font-size: 11px; color: #94a3b8; margin: 0;">
              Mensagem automática gerada pelo Sistema de Gestão Empresarial da RD Engenharia e Segurança.<br/>
              Destinatários: ${recipients.join(', ')}
            </p>
          </div>
        `

        if (sendMail(sub, html)) {
          emp.set('ultimo_aviso_cnh_em', todayStr)
          try {
            $app.save(emp)
          } catch (_) {}
        }
      }
    } catch (errCnh) {
      console.error('[daily_alerts] Erro ao verificar CNHs:', errCnh)
    }

    // 2. Processar Apólices de Seguros da Frota
    try {
      const veics = $app.findRecordsByFilter(
        'vehicles',
        `tem_seguro = true && validade_apolice != "" && validade_apolice <= "${limitDateStr}" && (categoria_propriedade = "" || categoria_propriedade = null || categoria_propriedade != "Particular")`,
        'validade_apolice',
        500,
        0,
      )

      const alertsToNotify = []
      for (let j = 0; j < veics.length; j++) {
        const v = veics[j]
        const valStr = (v.getString('validade_apolice') || '').slice(0, 10)
        if (!valStr) continue

        const ultimoAviso = (v.getString('ultimo_aviso_apolice_em') || '').slice(0, 10)
        if (ultimoAviso === todayStr) continue

        const valDate = new Date(valStr + 'T00:00:00Z')
        const diffDays = Math.round((valDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))

        let situacao = ''
        let isVencida = false
        if (diffDays < 0) {
          isVencida = true
          const dias = Math.abs(diffDays)
          situacao = dias === 1 ? 'Vencida há 1 dia' : `Vencida há ${dias} dias`
        } else if (diffDays === 0) {
          situacao = 'Vence hoje'
        } else if (diffDays === 1) {
          situacao = 'Vence amanhã'
        } else {
          situacao = `Vence em ${diffDays} dias`
        }

        alertsToNotify.push({
          record: v,
          placa: v.getString('placa') || 'SEM PLACA',
          modelo: v.getString('marca_modelo') || 'Veículo',
          seguradora: v.getString('seguradora') || 'Não informada',
          numeroApolice: v.getString('numero_apolice') || 'Não informado',
          validade: formatDateBR(valStr),
          diffDays: diffDays,
          isVencida: isVencida,
          situacao: situacao,
        })
      }

      if (alertsToNotify.length > 0) {
        alertsToNotify.sort((a, b) => a.diffDays - b.diffDays)
        const hasVencida = alertsToNotify.some((a) => a.isVencida)
        const fleetSub = hasVencida
          ? `[ALERTA DE SEGURO] ${alertsToNotify.length} apólice(s) da frota requerem renovação imediata`
          : `[AVISO DE SEGURO] ${alertsToNotify.length} apólice(s) da frota vencendo nos próximos 30 dias`

        let rows = ''
        for (let k = 0; k < alertsToNotify.length; k++) {
          const item = alertsToNotify[k]
          const badgeBg = item.isVencida ? '#fee2e2' : '#fef3c7'
          const badgeColor = item.isVencida ? '#991b1b' : '#b45309'
          rows += `
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="padding: 10px; font-family: monospace; font-weight: 700; color: #1e3a8a;">
                ${item.placa}
                <div style="font-family: sans-serif; font-size: 11px; font-weight: normal; color: #64748b;">${item.modelo}</div>
              </td>
              <td style="padding: 10px; color: #0f172a; font-weight: 600;">
                ${item.seguradora}
                <div style="font-size: 11px; font-weight: normal; color: #64748b;">Apólice: ${item.numeroApolice}</div>
              </td>
              <td style="padding: 10px; color: #475569; font-weight: 600;">${item.validade}</td>
              <td style="padding: 10px; text-align: center;">
                <span style="display: inline-block; background-color: ${badgeBg}; color: ${badgeColor}; padding: 4px 8px; border-radius: 4px; font-size: 11px; font-weight: bold;">
                  ${item.situacao}
                </span>
              </td>
            </tr>
          `
        }

        const fleetHtml = `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 660px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 10px; background-color: #ffffff;">
            <div style="border-bottom: 2px solid #0284c7; padding-bottom: 12px; margin-bottom: 20px;">
              <h2 style="color: #0f172a; margin: 0; font-size: 18px;">RD ENGENHARIA E SEGURANÇA</h2>
              <p style="margin: 4px 0 0; font-size: 13px; color: #64748b;">Alerta de Apólices de Seguro da Frota de Veículos</p>
            </div>
            <div style="background-color: ${hasVencida ? '#fee2e2' : '#fef3c7'}; border: 1px solid ${hasVencida ? '#f87171' : '#fcd34d'}; border-radius: 8px; padding: 14px 16px; margin-bottom: 20px;">
              <p style="margin: 0; font-size: 14px; color: #0f172a; font-weight: bold;">
                ${alertsToNotify.length} veículo(s) com apólice requerendo atenção
              </p>
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 24px;">
              <thead>
                <tr style="background-color: #f8fafc; border-bottom: 2px solid #e2e8f0; text-align: left; color: #475569;">
                  <th style="padding: 8px 10px;">Veículo / Placa</th>
                  <th style="padding: 8px 10px;">Seguradora / Apólice</th>
                  <th style="padding: 8px 10px;">Validade</th>
                  <th style="padding: 8px 10px; text-align: center;">Status</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
            <div style="text-align: center; margin: 28px 0 20px;">
              <a href="${siteUrl}/frota" style="background-color: #0284c7; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 13px; display: inline-block;">
                Acessar Gestão da Frota no Sistema
              </a>
            </div>
            <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0 16px;" />
            <p style="font-size: 11px; color: #94a3b8; margin: 0;">
              Mensagem automática gerada pelo Sistema de Gestão Empresarial da RD Engenharia e Segurança.<br/>
              Destinatários: ${recipients.join(', ')}
            </p>
          </div>
        `

        if (sendMail(fleetSub, fleetHtml)) {
          for (let m = 0; m < alertsToNotify.length; m++) {
            alertsToNotify[m].record.set('ultimo_aviso_apolice_em', todayStr)
            try {
              $app.save(alertsToNotify[m].record)
            } catch (_) {}
          }
        }
      }
    } catch (errFleet) {
      console.error('[daily_alerts] Erro ao verificar apólices da frota:', errFleet)
    }

    // 3. ALERTA DE RODÍZIO SP (avaliado pelo DESTINO do trajeto) — controlado por fleet_settings
    // Sem registro/config em fleet_settings = e-mail de rodízio DESLIGADO (nunca criar default silenciosamente).
    // Nota: o cron roda 07:00 UTC (04:00 SP, fora das janelas 7h-10h/17h-20h), por isso a regra
    // dia+horário da placa é avaliada sobre o data_hora do PRÓPRIO apontamento (últimas 24h).
    const rodizioRes = { ativo: false, totalChecked: 0, alertsFound: 0, emailsSent: 0, motivo: '' }
    try {
      let fsAtivo = false
      let fsDestino = ''
      try {
        const fs = $app.findFirstRecordByData('fleet_settings', 'singleton_key', 'fleet')
        if (fs) {
          fsAtivo = fs.getBool('email_rodizio_ativo')
          fsDestino = (fs.getString('email_rodizio_destino') || '').trim()
        }
      } catch (_) {}

      if (!fsAtivo || !fsDestino || fsDestino.indexOf('@') === -1) {
        rodizioRes.motivo =
          'E-mail de rodízio desativado ou sem destinatário em fleet_settings (email_rodizio_ativo/email_rodizio_destino).'
      } else {
        rodizioRes.ativo = true

        // Fuso de São Paulo (UTC-3, sem horário de verão) e regra de placas (mesma do sistema)
        const SP_OFFSET_MS = 3 * 60 * 60 * 1000
        const DIGITOS_POR_DIA = {
          1: ['1', '2'],
          2: ['3', '4'],
          3: ['5', '6'],
          4: ['7', '8'],
          5: ['9', '0'],
        }
        const NOMES_DIA = {
          0: 'Domingo',
          1: 'Segunda-feira',
          2: 'Terça-feira',
          3: 'Quarta-feira',
          4: 'Quinta-feira',
          5: 'Sexta-feira',
          6: 'Sábado',
        }

        // Avalia o horário (SP) de um apontamento: retorna info se estiver em dia de
        // rodízio E dentro da janela restrita (7h-10h / 17h-20h horário de SP)
        const restricaoNoMomento = (ms) => {
          const sp = new Date(ms - SP_OFFSET_MS)
          const digitos = DIGITOS_POR_DIA[sp.getUTCDay()]
          if (!digitos) return null
          const minutos = sp.getUTCHours() * 60 + sp.getUTCMinutes()
          const emJanela = (minutos >= 420 && minutos < 600) || (minutos >= 1020 && minutos < 1200)
          if (!emJanela) return null
          return { digitos: digitos, diaNome: NOMES_DIA[sp.getUTCDay()] }
        }

        const ultimoDigitoPlaca = (placa) => {
          const clean = String(placa || '')
            .trim()
            .toUpperCase()
          if (!clean) return ''
          const last = clean.charAt(clean.length - 1)
          if (last >= '0' && last <= '9') return last
          const m = clean.match(/\d/g)
          return m && m.length > 0 ? m[m.length - 1] : ''
        }

        const since24h =
          new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19) +
          '.000Z'
        const logsRodizio = $app.findRecordsByFilter(
          'vehicle_usage_logs',
          'destino_dentro_rodizio = true && data_hora >= "' + since24h + '"',
          '-data_hora',
          200,
          0,
        )
        rodizioRes.totalChecked = logsRodizio.length

        const rodizioItems = []
        const veiculosVistos = {}
        for (let r = 0; r < logsRodizio.length; r++) {
          const lg = logsRodizio[r]
          const veicId = lg.getString('veiculo')
          if (!veicId || veiculosVistos[veicId]) continue
          let veic = null
          try {
            veic = $app.findRecordById('vehicles', veicId)
          } catch (_) {
            continue
          }
          if (!veic) continue
          // Veículos categoria Particular são isentos do alerta de rodízio
          if ((veic.getString('categoria_propriedade') || '') === 'Particular') continue
          const dataHoraStr = lg.getString('data_hora')
          const msLog = Date.parse(String(dataHoraStr).replace(' ', 'T'))
          if (isNaN(msLog)) continue
          const rest = restricaoNoMomento(msLog)
          if (!rest) continue
          const placa = veic.getString('placa') || ''
          const digito = ultimoDigitoPlaca(placa)
          if (!digito || rest.digitos.indexOf(digito) === -1) continue
          veiculosVistos[veicId] = true
          const spData = new Date(msLog - SP_OFFSET_MS)
          rodizioItems.push({
            placa: placa,
            modelo: veic.getString('marca_modelo') || 'Veículo',
            destino: lg.getString('destino') || lg.getString('destino_texto') || 'Não informado',
            quando:
              formatDateBR(String(dataHoraStr)) +
              ' às ' +
              spData.toISOString().slice(11, 16) +
              ' (SP)',
            diaNome: rest.diaNome,
          })
        }

        rodizioRes.alertsFound = rodizioItems.length
        if (rodizioItems.length > 0) {
          const rodizioRecipients = []
          const partesRodizio = fsDestino.split(/[,;\n]+/)
          for (let p = 0; p < partesRodizio.length; p++) {
            const email = partesRodizio[p].trim()
            if (email && email.indexOf('@') !== -1 && rodizioRecipients.indexOf(email) === -1) {
              rodizioRecipients.push(email)
            }
          }

          let rowsRodizio = ''
          for (let k = 0; k < rodizioItems.length; k++) {
            const item = rodizioItems[k]
            rowsRodizio += `
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="padding: 10px; font-family: monospace; font-weight: 700; color: #991b1b;">
                ${item.placa}
                <div style="font-family: sans-serif; font-size: 11px; font-weight: normal; color: #64748b;">${item.modelo}</div>
              </td>
              <td style="padding: 10px; color: #0f172a; font-weight: 600;">${item.destino}</td>
              <td style="padding: 10px; color: #475569; font-weight: 600;">${item.quando}</td>
              <td style="padding: 10px; text-align: center;">
                <span style="display: inline-block; background-color: #fee2e2; color: #991b1b; padding: 4px 8px; border-radius: 4px; font-size: 11px; font-weight: bold;">
                  Final ${item.placa ? ultimoDigitoPlaca(item.placa) : '—'} • ${item.diaNome}
                </span>
              </td>
            </tr>
          `
          }

          const rodizioSub = `[ALERTA DE RODÍZIO SP] ${rodizioItems.length} veículo(s) com destino na área de rodízio em horário restrito da placa`
          const rodizioHtml = `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 660px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 10px; background-color: #ffffff;">
            <div style="border-bottom: 2px solid #dc2626; padding-bottom: 12px; margin-bottom: 20px;">
              <h2 style="color: #0f172a; margin: 0; font-size: 18px;">RD ENGENHARIA E SEGURANÇA</h2>
              <p style="margin: 4px 0 0; font-size: 13px; color: #64748b;">Alerta de Rodízio Municipal de SP (Centro Expandido) — avaliado pelo DESTINO do trajeto</p>
            </div>
            <div style="background-color: #fee2e2; border: 1px solid #f87171; border-radius: 8px; padding: 14px 16px; margin-bottom: 20px;">
              <p style="margin: 0; font-size: 14px; color: #0f172a; font-weight: bold;">
                ${rodizioItems.length} veículo(s) registraram destino dentro da área de rodízio durante o dia/horário restrito da placa (últimas 24h)
              </p>
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 24px;">
              <thead>
                <tr style="background-color: #f8fafc; border-bottom: 2px solid #e2e8f0; text-align: left; color: #475569;">
                  <th style="padding: 8px 10px;">Veículo / Placa</th>
                  <th style="padding: 8px 10px;">Destino do trajeto</th>
                  <th style="padding: 8px 10px;">Data / Hora (SP)</th>
                  <th style="padding: 8px 10px; text-align: center;">Regra</th>
                </tr>
              </thead>
              <tbody>${rowsRodizio}</tbody>
            </table>
            <div style="text-align: center; margin: 28px 0 20px;">
              <a href="${siteUrl}/frota" style="background-color: #dc2626; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 13px; display: inline-block;">
                Acessar Gestão da Frota no Sistema
              </a>
            </div>
            <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0 16px;" />
            <p style="font-size: 11px; color: #94a3b8; margin: 0;">
              Mensagem automática gerada pelo Sistema de Gestão Empresarial da RD Engenharia e Segurança.<br/>
              Rodízio municipal SP: dias úteis, 7h–10h e 17h–20h (horário de SP) — Seg 1/2, Ter 3/4, Qua 5/6, Qui 7/8, Sex 9/0.<br/>
              Destinatários: ${rodizioRecipients.join(', ')}
            </p>
          </div>
        `

          const sendRodizioMail = (sub, html) => {
            if (!smtpConfig) return false
            const orig = $app.settings().clone()
            try {
              const appSet = $app.settings()
              appSet.smtp.enabled = true
              appSet.smtp.host = smtpConfig.host
              appSet.smtp.port = smtpConfig.port
              appSet.smtp.username = smtpConfig.username
              appSet.smtp.password = smtpConfig.password
              appSet.smtp.authMethod = 'PLAIN'
              appSet.smtp.tls = smtpConfig.security === 'SSL' || smtpConfig.port === 465
              if (smtpConfig.senderEmail) appSet.meta.senderAddress = smtpConfig.senderEmail
              if (smtpConfig.senderName) appSet.meta.senderName = smtpConfig.senderName

              const mailClient = $app.newMailClient()
              const msg = new MailerMessage({
                from: {
                  address: smtpConfig.senderEmail || smtpConfig.username,
                  name: smtpConfig.senderName || 'RD ENGENHARIA E SEGURANÇA',
                },
                to: rodizioRecipients.map((r) => ({ address: r })),
                subject: sub,
                html: html,
              })
              mailClient.send(msg)
              return true
            } catch (errMail) {
              console.error('[daily_alerts] Erro ao enviar e-mail de rodízio:', errMail)
              return false
            } finally {
              $app.settings().merge(orig)
            }
          }

          if (sendRodizioMail(rodizioSub, rodizioHtml)) {
            rodizioRes.emailsSent++
          }
        }
      }
    } catch (errRodizio) {
      console.error('[daily_alerts] Erro ao verificar rodízio SP:', errRodizio)
    }

    console.log(`[daily_alerts] Ciclo diário concluído com sucesso para ${todayStr}.`)
  } catch (err) {
    console.error('[daily_alerts] Erro fatal no job diário:', err)
  }
})

// ============================================================================
// LEMBRETE MENSAL HISTÓRICO: mantido para o dia 1º às 06:00 UTC
// ============================================================================
cronAdd('cnh_monthly_reminder_job', '0 6 1 * *', () => {
  try {
    const today = new Date()
    const mesRef = today.toISOString().slice(0, 7) // ex: "2026-11"
    const dataExec = today.toISOString().slice(0, 10)

    console.log(`[cron_cnh] Iniciando verificação mensal de CNH para ${mesRef}...`)

    try {
      const existing = $app.findFirstRecordByData('cnh_monthly_reminders', 'mes_referencia', mesRef)
      if (existing) {
        console.log(`[cron_cnh] Lembrete de ${mesRef} já gerado anteriormente. Ignorando.`)
        return
      }
    } catch (_) {}

    const employees = $app.findRecordsByFilter('employees', 'status = "Ativo"', 'nome', 500, 0)
    const dozeMesesAtras = new Date(today.getTime() - 365 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10)

    const multasRecentes = $app.findRecordsByFilter(
      'cnh_fines',
      `data_infracao >= "${dozeMesesAtras}" && status != "cancelada"`,
      'data_infracao',
      1000,
      0,
    )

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
    console.log(`[cron_cnh] Lembrete mensal criado com sucesso para ${mesRef}.`)
  } catch (err) {
    console.error('[cron_cnh] Erro ao executar job de CNH:', err)
  }
})

// ============================================================================
// Rota manual /backend/v1/automations/run: Permite rodar e testar os alertas diários sob demanda
// ============================================================================
routerAdd(
  'POST',
  '/backend/v1/automations/run',
  (e) => {
    try {
      const todayStr = new Date().toISOString().slice(0, 10)
      const siteUrl =
        $os.getenv('SITE_URL') || 'https://sistema-de-gestao-empresarial-54858.goskip.app'
      const today = new Date(todayStr + 'T00:00:00Z')
      const limitDate = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000)
      const limitDateStr = limitDate.toISOString().slice(0, 10)

      let smtpConfig = null
      try {
        const rec = $app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
        if (
          rec &&
          rec.getString('host') &&
          rec.getString('username') &&
          rec.getString('password')
        ) {
          smtpConfig = {
            host: (rec.getString('host') || 'smtp.gmail.com').trim(),
            port: rec.getInt('port') || 587,
            username: (rec.getString('username') || '').trim(),
            password: rec.getString('password') || '',
            security: (rec.getString('security') || 'TLS').toUpperCase(),
            senderName: (rec.getString('sender_name') || 'RD ENGENHARIA E SEGURANÇA').trim(),
            senderEmail: (rec.getString('sender_email') || rec.getString('username') || '').trim(),
            notificationEmails: (rec.getString('notification_emails') || '').trim(),
            active: rec.getBool('active'),
          }
        }
      } catch (_) {}

      const list = []
      const adminDefault = 'rogerio.delfrate@rd-engseg.com'
      if (smtpConfig && smtpConfig.notificationEmails) {
        const parts = smtpConfig.notificationEmails.split(/[,;\n]+/)
        for (let i = 0; i < parts.length; i++) {
          const email = parts[i].trim()
          if (email && email.includes('@') && !list.includes(email)) {
            list.push(email)
          }
        }
      }
      if (list.length === 0) list.push(adminDefault)
      const recipients = list

      const sendMail = (sub, html) => {
        if (!smtpConfig) return false
        const orig = $app.settings().clone()
        try {
          const appSet = $app.settings()
          appSet.smtp.enabled = true
          appSet.smtp.host = smtpConfig.host
          appSet.smtp.port = smtpConfig.port
          appSet.smtp.username = smtpConfig.username
          appSet.smtp.password = smtpConfig.password
          appSet.smtp.authMethod = 'PLAIN'
          appSet.smtp.tls = smtpConfig.security === 'SSL' || smtpConfig.port === 465
          if (smtpConfig.senderEmail) appSet.meta.senderAddress = smtpConfig.senderEmail
          if (smtpConfig.senderName) appSet.meta.senderName = smtpConfig.senderName

          const mailClient = $app.newMailClient()
          const msg = new MailerMessage({
            from: {
              address: smtpConfig.senderEmail || smtpConfig.username,
              name: smtpConfig.senderName || 'RD ENGENHARIA E SEGURANÇA',
            },
            to: recipients.map((r) => ({ address: r })),
            subject: sub,
            html: html,
          })
          mailClient.send(msg)
          return true
        } catch (err) {
          console.error('[automations_run] Erro ao enviar e-mail:', err)
          return false
        } finally {
          $app.settings().merge(orig)
        }
      }

      const maskCnh = (cnh) => {
        if (!cnh) return 'Não informada'
        const clean = String(cnh).trim()
        if (clean.length <= 4) return clean
        return `${clean.substring(0, 3)}•••••${clean.substring(clean.length - 2)}`
      }

      const formatDateBR = (dateStr) => {
        if (!dateStr) return '-'
        const d = dateStr.split('T')[0].split(' ')[0]
        const parts = d.split('-')
        if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`
        return dateStr
      }

      // 1. Processar CNH
      const cnhRes = { totalChecked: 0, alertsFound: 0, emailsSent: 0 }
      const emps = $app.findRecordsByFilter(
        'employees',
        `status = "Ativo" && cnh_validade != "" && cnh_validade <= "${limitDateStr}"`,
        'cnh_validade',
        500,
        0,
      )
      cnhRes.totalChecked = emps.length

      for (let i = 0; i < emps.length; i++) {
        const emp = emps[i]
        const cnhVal = (emp.getString('cnh_validade') || '').slice(0, 10)
        if (!cnhVal) continue

        const valDate = new Date(cnhVal + 'T00:00:00Z')
        const diffDays = Math.round((valDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))

        let situacao = ''
        let situacaoCor = '#b45309'
        let situacaoBg = '#fef3c7'
        let isVencida = false

        if (diffDays < 0) {
          isVencida = true
          const dias = Math.abs(diffDays)
          situacao = dias === 1 ? 'VENCIDA HÁ 1 DIA' : `VENCIDA HÁ ${dias} DIAS`
          situacaoCor = '#991b1b'
          situacaoBg = '#fee2e2'
        } else if (diffDays === 0) {
          situacao = 'VENCE HOJE'
          situacaoCor = '#991b1b'
          situacaoBg = '#fee2e2'
        } else if (diffDays === 1) {
          situacao = 'VENCE AMANHÃ'
        } else {
          situacao = `VENCE EM ${diffDays} DIAS`
        }

        cnhRes.alertsFound++
        const empNome = emp.getString('nome') || 'Colaborador'
        const masked = maskCnh(emp.getString('cnh_numero'))
        const sub = isVencida
          ? `[ALERTA CRÍTICO] CNH Vencida — ${empNome} (${masked})`
          : `[AVISO] Vencimento de CNH — ${empNome} (${situacao})`

        const html = `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 10px; background-color: #ffffff;">
            <div style="border-bottom: 2px solid #0d9488; padding-bottom: 12px; margin-bottom: 20px;">
              <h2 style="color: #0f172a; margin: 0; font-size: 18px;">RD ENGENHARIA E SEGURANÇA</h2>
              <p style="margin: 4px 0 0; font-size: 13px; color: #64748b;">Aviso Automático de Vencimento de CNH de Motorista</p>
            </div>
            <div style="background-color: ${situacaoBg}; border: 1px solid ${situacaoCor}; border-radius: 8px; padding: 14px 16px; margin-bottom: 20px;">
              <p style="margin: 0; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; color: ${situacaoCor}; font-weight: bold;">
                Situação da CNH: ${situacao}
              </p>
              <p style="margin: 4px 0 0; font-size: 16px; color: #0f172a; font-weight: bold;">${empNome}</p>
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 24px;">
              <tbody>
                <tr style="border-bottom: 1px solid #f1f5f9;">
                  <td style="padding: 10px 0; color: #64748b; width: 40%;">Cargo:</td>
                  <td style="padding: 10px 0; font-weight: 600; color: #0f172a;">${emp.getString('cargo') || 'Motorista / Técnico'}</td>
                </tr>
                <tr style="border-bottom: 1px solid #f1f5f9;">
                  <td style="padding: 10px 0; color: #64748b;">Nº da CNH:</td>
                  <td style="padding: 10px 0; font-family: monospace; font-weight: 700; color: #0f172a;">${masked}</td>
                </tr>
                <tr style="border-bottom: 1px solid #f1f5f9;">
                  <td style="padding: 10px 0; color: #64748b;">Categoria:</td>
                  <td style="padding: 10px 0; font-weight: 600; color: #0f172a;">${emp.getString('cnh_categoria') || 'Não informada'}</td>
                </tr>
                <tr style="border-bottom: 1px solid #f1f5f9;">
                  <td style="padding: 10px 0; color: #64748b;">Data de Vencimento:</td>
                  <td style="padding: 10px 0; font-weight: 700; color: ${situacaoCor};">${formatDateBR(cnhVal)}</td>
                </tr>
              </tbody>
            </table>
            <div style="text-align: center; margin: 28px 0 20px;">
              <a href="${siteUrl}/funcionarios" style="background-color: #0d9488; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 13px; display: inline-block;">
                Abrir Módulo de Funcionários &amp; CNH
              </a>
            </div>
            <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0 16px;" />
            <p style="font-size: 11px; color: #94a3b8; margin: 0;">
              Mensagem automática gerada pelo Sistema de Gestão Empresarial da RD Engenharia e Segurança.<br/>
              Destinatários: ${recipients.join(', ')}
            </p>
          </div>
        `

        if (sendMail(sub, html)) {
          cnhRes.emailsSent++
          emp.set('ultimo_aviso_cnh_em', todayStr)
          try {
            $app.save(emp)
          } catch (_) {}
        }
      }

      // 2. Processar Frota
      const fleetRes = { totalChecked: 0, alertsFound: 0, emailsSent: 0 }
      const veics = $app.findRecordsByFilter(
        'vehicles',
        `tem_seguro = true && validade_apolice != "" && validade_apolice <= "${limitDateStr}" && (categoria_propriedade = "" || categoria_propriedade = null || categoria_propriedade != "Particular")`,
        'validade_apolice',
        500,
        0,
      )
      fleetRes.totalChecked = veics.length

      const alertsToNotify = []
      for (let j = 0; j < veics.length; j++) {
        const v = veics[j]
        const valStr = (v.getString('validade_apolice') || '').slice(0, 10)
        if (!valStr) continue

        const valDate = new Date(valStr + 'T00:00:00Z')
        const diffDays = Math.round((valDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))

        let situacao = ''
        let isVencida = false
        if (diffDays < 0) {
          isVencida = true
          const dias = Math.abs(diffDays)
          situacao = dias === 1 ? 'Vencida há 1 dia' : `Vencida há ${dias} dias`
        } else if (diffDays === 0) {
          situacao = 'Vence hoje'
        } else if (diffDays === 1) {
          situacao = 'Vence amanhã'
        } else {
          situacao = `Vence em ${diffDays} dias`
        }

        alertsToNotify.push({
          record: v,
          placa: v.getString('placa') || 'SEM PLACA',
          modelo: v.getString('marca_modelo') || 'Veículo',
          seguradora: v.getString('seguradora') || 'Não informada',
          numeroApolice: v.getString('numero_apolice') || 'Não informado',
          validade: formatDateBR(valStr),
          diffDays: diffDays,
          isVencida: isVencida,
          situacao: situacao,
        })
      }

      fleetRes.alertsFound = alertsToNotify.length
      if (alertsToNotify.length > 0) {
        alertsToNotify.sort((a, b) => a.diffDays - b.diffDays)
        const hasVencida = alertsToNotify.some((a) => a.isVencida)
        const fleetSub = hasVencida
          ? `[ALERTA DE SEGURO] ${alertsToNotify.length} apólice(s) da frota requerem renovação imediata`
          : `[AVISO DE SEGURO] ${alertsToNotify.length} apólice(s) da frota vencendo nos próximos 30 dias`

        let rows = ''
        for (let k = 0; k < alertsToNotify.length; k++) {
          const item = alertsToNotify[k]
          const badgeBg = item.isVencida ? '#fee2e2' : '#fef3c7'
          const badgeColor = item.isVencida ? '#991b1b' : '#b45309'
          rows += `
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="padding: 10px; font-family: monospace; font-weight: 700; color: #1e3a8a;">
                ${item.placa}
                <div style="font-family: sans-serif; font-size: 11px; font-weight: normal; color: #64748b;">${item.modelo}</div>
              </td>
              <td style="padding: 10px; color: #0f172a; font-weight: 600;">
                ${item.seguradora}
                <div style="font-size: 11px; font-weight: normal; color: #64748b;">Apólice: ${item.numeroApolice}</div>
              </td>
              <td style="padding: 10px; color: #475569; font-weight: 600;">${item.validade}</td>
              <td style="padding: 10px; text-align: center;">
                <span style="display: inline-block; background-color: ${badgeBg}; color: ${badgeColor}; padding: 4px 8px; border-radius: 4px; font-size: 11px; font-weight: bold;">
                  ${item.situacao}
                </span>
              </td>
            </tr>
          `
        }

        const fleetHtml = `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 660px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 10px; background-color: #ffffff;">
            <div style="border-bottom: 2px solid #0284c7; padding-bottom: 12px; margin-bottom: 20px;">
              <h2 style="color: #0f172a; margin: 0; font-size: 18px;">RD ENGENHARIA E SEGURANÇA</h2>
              <p style="margin: 4px 0 0; font-size: 13px; color: #64748b;">Alerta de Apólices de Seguro da Frota de Veículos</p>
            </div>
            <div style="background-color: ${hasVencida ? '#fee2e2' : '#fef3c7'}; border: 1px solid ${hasVencida ? '#f87171' : '#fcd34d'}; border-radius: 8px; padding: 14px 16px; margin-bottom: 20px;">
              <p style="margin: 0; font-size: 14px; color: #0f172a; font-weight: bold;">
                ${alertsToNotify.length} veículo(s) com apólice requerendo atenção
              </p>
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 24px;">
              <thead>
                <tr style="background-color: #f8fafc; border-bottom: 2px solid #e2e8f0; text-align: left; color: #475569;">
                  <th style="padding: 8px 10px;">Veículo / Placa</th>
                  <th style="padding: 8px 10px;">Seguradora / Apólice</th>
                  <th style="padding: 8px 10px;">Validade</th>
                  <th style="padding: 8px 10px; text-align: center;">Status</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
            <div style="text-align: center; margin: 28px 0 20px;">
              <a href="${siteUrl}/frota" style="background-color: #0284c7; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 13px; display: inline-block;">
                Acessar Gestão da Frota no Sistema
              </a>
            </div>
            <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0 16px;" />
            <p style="font-size: 11px; color: #94a3b8; margin: 0;">
              Mensagem automática gerada pelo Sistema de Gestão Empresarial da RD Engenharia e Segurança.<br/>
              Destinatários: ${recipients.join(', ')}
            </p>
          </div>
        `

        if (sendMail(fleetSub, fleetHtml)) {
          fleetRes.emailsSent++
          for (let m = 0; m < alertsToNotify.length; m++) {
            alertsToNotify[m].record.set('ultimo_aviso_apolice_em', todayStr)
            try {
              $app.save(alertsToNotify[m].record)
            } catch (_) {}
          }
        }
      }

      // 3. ALERTA DE RODÍZIO SP (avaliado pelo DESTINO do trajeto) — controlado por fleet_settings
      // Sem registro/config em fleet_settings = e-mail de rodízio DESLIGADO (nunca criar default silenciosamente).
      // Regra dia+horário da placa avaliada sobre o data_hora do PRÓPRIO apontamento (últimas 24h),
      // horário de SP (UTC-3): janelas 7h-10h e 17h-20h; Seg 1/2, Ter 3/4, Qua 5/6, Qui 7/8, Sex 9/0.
      const rodizioRes = {
        ativo: false,
        totalChecked: 0,
        alertsFound: 0,
        emailsSent: 0,
        motivo: '',
      }
      try {
        let fsAtivo = false
        let fsDestino = ''
        try {
          const fs = $app.findFirstRecordByData('fleet_settings', 'singleton_key', 'fleet')
          if (fs) {
            fsAtivo = fs.getBool('email_rodizio_ativo')
            fsDestino = (fs.getString('email_rodizio_destino') || '').trim()
          }
        } catch (_) {}

        if (!fsAtivo || !fsDestino || fsDestino.indexOf('@') === -1) {
          rodizioRes.motivo =
            'E-mail de rodízio desativado ou sem destinatário em fleet_settings (email_rodizio_ativo/email_rodizio_destino).'
        } else {
          rodizioRes.ativo = true

          const SP_OFFSET_MS = 3 * 60 * 60 * 1000
          const DIGITOS_POR_DIA = {
            1: ['1', '2'],
            2: ['3', '4'],
            3: ['5', '6'],
            4: ['7', '8'],
            5: ['9', '0'],
          }
          const NOMES_DIA = {
            0: 'Domingo',
            1: 'Segunda-feira',
            2: 'Terça-feira',
            3: 'Quarta-feira',
            4: 'Quinta-feira',
            5: 'Sexta-feira',
            6: 'Sábado',
          }

          const restricaoNoMomento = (ms) => {
            const sp = new Date(ms - SP_OFFSET_MS)
            const digitos = DIGITOS_POR_DIA[sp.getUTCDay()]
            if (!digitos) return null
            const minutos = sp.getUTCHours() * 60 + sp.getUTCMinutes()
            const emJanela =
              (minutos >= 420 && minutos < 600) || (minutos >= 1020 && minutos < 1200)
            if (!emJanela) return null
            return { digitos: digitos, diaNome: NOMES_DIA[sp.getUTCDay()] }
          }

          const ultimoDigitoPlaca = (placa) => {
            const clean = String(placa || '')
              .trim()
              .toUpperCase()
            if (!clean) return ''
            const last = clean.charAt(clean.length - 1)
            if (last >= '0' && last <= '9') return last
            const m = clean.match(/\d/g)
            return m && m.length > 0 ? m[m.length - 1] : ''
          }

          const since24h =
            new Date(Date.now() - 24 * 60 * 60 * 1000)
              .toISOString()
              .replace('T', ' ')
              .slice(0, 19) + '.000Z'
          const logsRodizio = $app.findRecordsByFilter(
            'vehicle_usage_logs',
            'destino_dentro_rodizio = true && data_hora >= "' + since24h + '"',
            '-data_hora',
            200,
            0,
          )
          rodizioRes.totalChecked = logsRodizio.length

          const rodizioItems = []
          const veiculosVistos = {}
          for (let r = 0; r < logsRodizio.length; r++) {
            const lg = logsRodizio[r]
            const veicId = lg.getString('veiculo')
            if (!veicId || veiculosVistos[veicId]) continue
            let veic = null
            try {
              veic = $app.findRecordById('vehicles', veicId)
            } catch (_) {
              continue
            }
            if (!veic) continue
            // Veículos categoria Particular são isentos do alerta de rodízio
            if ((veic.getString('categoria_propriedade') || '') === 'Particular') continue
            const dataHoraStr = lg.getString('data_hora')
            const msLog = Date.parse(String(dataHoraStr).replace(' ', 'T'))
            if (isNaN(msLog)) continue
            const rest = restricaoNoMomento(msLog)
            if (!rest) continue
            const placa = veic.getString('placa') || ''
            const digito = ultimoDigitoPlaca(placa)
            if (!digito || rest.digitos.indexOf(digito) === -1) continue
            veiculosVistos[veicId] = true
            const spData = new Date(msLog - SP_OFFSET_MS)
            rodizioItems.push({
              placa: placa,
              modelo: veic.getString('marca_modelo') || 'Veículo',
              destino: lg.getString('destino') || lg.getString('destino_texto') || 'Não informado',
              quando:
                formatDateBR(String(dataHoraStr)) +
                ' às ' +
                spData.toISOString().slice(11, 16) +
                ' (SP)',
              diaNome: rest.diaNome,
            })
          }

          rodizioRes.alertsFound = rodizioItems.length
          if (rodizioItems.length > 0) {
            const rodizioRecipients = []
            const partesRodizio = fsDestino.split(/[,;\n]+/)
            for (let p = 0; p < partesRodizio.length; p++) {
              const email = partesRodizio[p].trim()
              if (email && email.indexOf('@') !== -1 && rodizioRecipients.indexOf(email) === -1) {
                rodizioRecipients.push(email)
              }
            }

            let rowsRodizio = ''
            for (let k = 0; k < rodizioItems.length; k++) {
              const item = rodizioItems[k]
              rowsRodizio += `
           <tr style="border-bottom: 1px solid #f1f5f9;">
             <td style="padding: 10px; font-family: monospace; font-weight: 700; color: #991b1b;">
               ${item.placa}
               <div style="font-family: sans-serif; font-size: 11px; font-weight: normal; color: #64748b;">${item.modelo}</div>
             </td>
             <td style="padding: 10px; color: #0f172a; font-weight: 600;">${item.destino}</td>
             <td style="padding: 10px; color: #475569; font-weight: 600;">${item.quando}</td>
             <td style="padding: 10px; text-align: center;">
               <span style="display: inline-block; background-color: #fee2e2; color: #991b1b; padding: 4px 8px; border-radius: 4px; font-size: 11px; font-weight: bold;">
                 Final ${item.placa ? ultimoDigitoPlaca(item.placa) : '—'} • ${item.diaNome}
               </span>
             </td>
           </tr>
         `
            }

            const rodizioSub = `[ALERTA DE RODÍZIO SP] ${rodizioItems.length} veículo(s) com destino na área de rodízio em horário restrito da placa`
            const rodizioHtml = `
         <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 660px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 10px; background-color: #ffffff;">
           <div style="border-bottom: 2px solid #dc2626; padding-bottom: 12px; margin-bottom: 20px;">
             <h2 style="color: #0f172a; margin: 0; font-size: 18px;">RD ENGENHARIA E SEGURANÇA</h2>
             <p style="margin: 4px 0 0; font-size: 13px; color: #64748b;">Alerta de Rodízio Municipal de SP (Centro Expandido) — avaliado pelo DESTINO do trajeto</p>
           </div>
           <div style="background-color: #fee2e2; border: 1px solid #f87171; border-radius: 8px; padding: 14px 16px; margin-bottom: 20px;">
             <p style="margin: 0; font-size: 14px; color: #0f172a; font-weight: bold;">
               ${rodizioItems.length} veículo(s) registraram destino dentro da área de rodízio durante o dia/horário restrito da placa (últimas 24h)
             </p>
           </div>
           <table style="width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 24px;">
             <thead>
               <tr style="background-color: #f8fafc; border-bottom: 2px solid #e2e8f0; text-align: left; color: #475569;">
                 <th style="padding: 8px 10px;">Veículo / Placa</th>
                 <th style="padding: 8px 10px;">Destino do trajeto</th>
                 <th style="padding: 8px 10px;">Data / Hora (SP)</th>
                 <th style="padding: 8px 10px; text-align: center;">Regra</th>
               </tr>
             </thead>
             <tbody>${rowsRodizio}</tbody>
           </table>
           <div style="text-align: center; margin: 28px 0 20px;">
             <a href="${siteUrl}/frota" style="background-color: #dc2626; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 13px; display: inline-block;">
               Acessar Gestão da Frota no Sistema
             </a>
           </div>
           <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0 16px;" />
           <p style="font-size: 11px; color: #94a3b8; margin: 0;">
             Mensagem automática gerada pelo Sistema de Gestão Empresarial da RD Engenharia e Segurança.<br/>
             Rodízio municipal SP: dias úteis, 7h–10h e 17h–20h (horário de SP) — Seg 1/2, Ter 3/4, Qua 5/6, Qui 7/8, Sex 9/0.<br/>
             Destinatários: ${rodizioRecipients.join(', ')}
           </p>
         </div>
       `

            const sendRodizioMail = (sub, html) => {
              if (!smtpConfig) return false
              const orig = $app.settings().clone()
              try {
                const appSet = $app.settings()
                appSet.smtp.enabled = true
                appSet.smtp.host = smtpConfig.host
                appSet.smtp.port = smtpConfig.port
                appSet.smtp.username = smtpConfig.username
                appSet.smtp.password = smtpConfig.password
                appSet.smtp.authMethod = 'PLAIN'
                appSet.smtp.tls = smtpConfig.security === 'SSL' || smtpConfig.port === 465
                if (smtpConfig.senderEmail) appSet.meta.senderAddress = smtpConfig.senderEmail
                if (smtpConfig.senderName) appSet.meta.senderName = smtpConfig.senderName

                const mailClient = $app.newMailClient()
                const msg = new MailerMessage({
                  from: {
                    address: smtpConfig.senderEmail || smtpConfig.username,
                    name: smtpConfig.senderName || 'RD ENGENHARIA E SEGURANÇA',
                  },
                  to: rodizioRecipients.map((r) => ({ address: r })),
                  subject: sub,
                  html: html,
                })
                mailClient.send(msg)
                return true
              } catch (errMail) {
                console.error('[automations_run] Erro ao enviar e-mail de rodízio:', errMail)
                return false
              } finally {
                $app.settings().merge(orig)
              }
            }

            if (sendRodizioMail(rodizioSub, rodizioHtml)) {
              rodizioRes.emailsSent++
            }
          }
        }
      } catch (errRodizio) {
        console.error('[automations_run] Erro ao verificar rodízio SP:', errRodizio)
      }

      return e.json(200, {
        ok: true,
        executed_at: new Date().toISOString(),
        date_reference: todayStr,
        recipients: recipients,
        cnh_alerts: cnhRes,
        fleet_insurance_alerts: fleetRes,
        rodizio_alerts: rodizioRes,
      })
    } catch (err) {
      return e.json(500, { ok: false, error: 'Erro ao executar automações: ' + String(err) })
    }
  },
  $apis.requireAuth(),
)
