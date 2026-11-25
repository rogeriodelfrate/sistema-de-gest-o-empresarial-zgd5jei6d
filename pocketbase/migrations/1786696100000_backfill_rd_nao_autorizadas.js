/// <reference path="../pb_data/types.d.ts" />
// ============================================================================
// 1786696100000_backfill_rd_nao_autorizadas.js
// BACKFILL IDEMPOTENTE — registra no ERP (inbound_invoices) as 3 NFS-e da RD
// Engenharia (Curitiba) que ficavam invisíveis (pendência "Cadastro Item 12"):
//   24696 = CANCELADA no provedor (probe http=200, nº retornado 7, RPS 18)
//   24699 = erro_autorizacao E0008 (nunca autorizada) -> status "Rejeitada"
//   24694 = 404 / não localizada pela referência -> status "Nao Localizada"
// O status REAL vem da coleção auditoria_provedor (registro marcador
// 'leitura_status_rd_detalhe', fallback 'rd_curitiba_24699_24696_24694_246701')
// — NÃO consulta o provedor de novo e NÃO inventa status: nota sem dado na
// auditoria é pulada (registrada em log).
// Idempotência: dedupe por numero_nota + tipo_documento='nfse' (sem ref/chave
// no ERP, segue o padrão marcador do projeto). Re-executar só atualiza o
// status, nunca duplica.
// Não toca na emissão, no envio automático (ENVIO_AUTOMATICO_DESATIVADO=true)
// nem no mapeamento fiscal.
// ============================================================================
migrate(
  (app) => {
    const logs = []
    const marcadores = ['leitura_status_rd_detalhe', 'rd_curitiba_24699_24696_24694_246701']
    let aud = null
    let marcadorUsado = ''
    for (let mi = 0; mi < marcadores.length; mi++) {
      try {
        aud = app.findFirstRecordByFilter(
          'auditoria_provedor',
          "marcador = '" + marcadores[mi] + "'",
        )
        if (aud) {
          marcadorUsado = marcadores[mi]
          break
        }
      } catch (_) {
        aud = null
      }
    }

    // Status real por numero_esperado, lido do payload da auditoria
    const statusPorNota = {}
    if (aud) {
      try {
        const payload = JSON.parse(aud.getString('payload_json') || '{}')
        const notas = Array.isArray(payload.notas) ? payload.notas : []
        for (let i = 0; i < notas.length; i++) {
          const n = notas[i]
          const numero = String(n.numero_esperado || '')
          if (!numero) continue
          const st = String(n.status_provedor || '')
          const http = String(n.http || '')
          let statusErp = ''
          let situacao = ''
          if (st.indexOf('cancelad') >= 0) {
            statusErp = 'Cancelada'
            situacao = 'cancelado'
          } else if (st.indexOf('erro_autorizacao') >= 0 || st.indexOf('rejeitad') >= 0) {
            statusErp = 'Rejeitada'
            situacao = 'erro_autorizacao'
          } else if (http === '404' || !st || st === '(sem status)') {
            statusErp = 'Nao Localizada'
            situacao = 'nao_localizada'
          }
          if (statusErp) {
            statusPorNota[numero] = {
              statusErp: statusErp,
              situacao: situacao,
              http: http,
              statusProvedor: st,
              ref: String(n.ref || ''),
              dataEmissao: String(n.data_emissao || '').slice(0, 10),
              valor: parseFloat(n.valor_liquido || n.valor || '0') || 0,
              erros: Array.isArray(n.erros) ? n.erros.join(', ') : '',
              mensagem: String(n.mensagem_sefaz || ''),
              numeroRps: String(n.numero_rps || ''),
            }
          }
        }
      } catch (errParse) {
        logs.push('ERRO parse payload auditoria: ' + String(errParse))
      }
    } else {
      logs.push('auditoria_provedor sem registro dos marcadores conhecidos — nada a fazer')
    }

    // Garante que o campo status aceite "Rejeitada"/"Nao Localizada" (se select)
    try {
      const colInb = app.findCollectionByNameOrId('inbound_invoices')
      const fStatus = colInb.fields.getByName('status')
      if (fStatus && fStatus.type() === 'select') {
        const atuais = fStatus.get('values') || []
        const desejados = ['Rejeitada', 'Nao Localizada']
        let mudou = false
        for (let d = 0; d < desejados.length; d++) {
          if (atuais.indexOf(desejados[d]) < 0) {
            atuais.push(desejados[d])
            mudou = true
          }
        }
        if (mudou) {
          fStatus.set('values', atuais)
          app.save(colInb)
        }
      }
    } catch (errCol) {
      logs.push('nota: campo status não é select ou opção já ok: ' + String(errCol))
    }

    // CNPJ emitente (as notas são emissão própria da RD)
    let cnpjEmit = ''
    try {
      const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fs) cnpjEmit = (fs.getString('empresa_cnpj') || '').replace(/\D+/g, '')
    } catch (_) {}

    // Dedupe: chave_acesso sintética (nota nunca teve chave no ERP) + busca por
    // numero_nota+tipo_documento para re-execuções seguras.
    const alvos = ['24696', '24699', '24694']
    for (let a = 0; a < alvos.length; a++) {
      const numero = alvos[a]
      const dado = statusPorNota[numero]
      if (!dado) {
        logs.push(numero + ': SEM status real na auditoria — pulado (nada inventado)')
        continue
      }
      let existente = null
      try {
        existente = app.findFirstRecordByFilter(
          'inbound_invoices',
          "numero_nota = '" + numero + "' && tipo_documento = 'nfse'",
        )
      } catch (_) {
        existente = null
      }
      if (!existente && dado.ref) {
        try {
          existente = app.findFirstRecordByData(
            'inbound_invoices',
            'chave_acesso',
            'NAUT-' + numero,
          )
        } catch (_) {
          existente = null
        }
      }
      try {
        if (existente) {
          if (existente.getString('status') !== dado.statusErp) {
            existente.set('status', dado.statusErp)
            existente.set('situacao_provedor', dado.situacao)
            app.save(existente)
            logs.push(numero + ': existente ATUALIZADO status=' + dado.statusErp)
          } else {
            logs.push(numero + ': já registrado com status=' + dado.statusErp + ' (idempotente)')
          }
          continue
        }
        const col = app.findCollectionByNameOrId('inbound_invoices')
        const rec = new Record(col)
        rec.set('chave_acesso', 'NAUT-' + numero)
        rec.set('numero_nota', numero)
        rec.set('serie', '1')
        rec.set('tipo_documento', 'nfse')
        rec.set('emitente_cnpj', cnpjEmit)
        rec.set('destinatario_cnpj', cnpjEmit)
        rec.set('status', dado.statusErp)
        rec.set('situacao_provedor', dado.situacao)
        rec.set('origem', 'Backfill auditoria provedor (nao autorizadas)')
        rec.set('data_entrada', new Date().toISOString().slice(0, 10))
        if (dado.dataEmissao) rec.set('data_emissao', dado.dataEmissao)
        if (dado.valor) {
          rec.set('valor_total', dado.valor)
          rec.set('valor_produtos', dado.valor)
        }
        rec.set('dispensa_estoque_servico', true)
        const obs =
          'Nota NUNCA autorizada/registrada no ERP (pendência Cadastro Item 12). ' +
          'Status real do provedor (auditoria_provedor/' +
          marcadorUsado +
          '): status=' +
          dado.statusProvedor +
          ' http=' +
          dado.http +
          (dado.numeroRps ? ' rps=' + dado.numeroRps : '') +
          (dado.erros ? ' erros=' + dado.erros : '') +
          (dado.mensagem ? ' msg=' + dado.mensagem : '') +
          (dado.ref ? ' ref=' + dado.ref : '')
        rec.set('observacoes', obs)
        rec.set(
          'status_automacao',
          'Backfill 1786696100000 — status real lido da auditoria do provedor',
        )
        app.save(rec)
        logs.push(numero + ': CRIADO status=' + dado.statusErp)
      } catch (errRec) {
        logs.push(numero + ': ERRO gravando ' + dado.statusErp + ': ' + String(errRec))
      }
    }

    console.log('[BACKFILL_RD_NAO_AUTORIZADAS] ' + logs.join(' | '))
  },
  (app) => {
    // rollback: remove apenas os registros criados por esta migration (chave
    // sintética conhecida 'NAUT-<numero>') — nada além disso é apagado.
    const alvosNome = ['24696', '24699', '24694']
    for (let a = 0; a < alvosNome.length; a++) {
      try {
        const rec = app.findFirstRecordByData(
          'inbound_invoices',
          'chave_acesso',
          'NAUT-' + alvosNome[a],
        )
        if (rec) app.delete(rec)
      } catch (_) {}
    }
  },
)
