/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1. Campos em employees: nao_provisionar_ferias_13 e cnpj
    try {
      const empCol = app.findCollectionByNameOrId('employees')
      let changed = false
      if (!empCol.fields.getByName('nao_provisionar_ferias_13')) {
        empCol.fields.add(new BoolField({ name: 'nao_provisionar_ferias_13' }))
        changed = true
      }
      if (!empCol.fields.getByName('cnpj')) {
        empCol.fields.add(new TextField({ name: 'cnpj' }))
        changed = true
      }
      if (changed) {
        app.save(empCol)
      }
    } catch (err) {
      console.log('Aviso ao atualizar collection employees:', err)
    }

    // 2. Tratar funcionário Eduardo Rochescky (excluir ou inativar)
    try {
      const eduardoList = app.findRecordsByFilter(
        'employees',
        "nome ~ 'Eduardo' && nome ~ 'Roch'",
        '',
        10,
        0,
      )
      for (const edu of eduardoList) {
        try {
          app.delete(edu)
          console.log('Funcionário Eduardo Rochescky excluído com sucesso:', edu.id)
        } catch (delErr) {
          // Se tiver vínculos relacionais com chave estrangeira estrita, marcar como inativo
          edu.set('status', 'Inativo')
          edu.set('observacoes', (edu.get('observacoes') || '') + ' [Inativado a pedido do gestor]')
          app.save(edu)
          console.log('Funcionário Eduardo Rochescky inativado com sucesso:', edu.id)
        }
      }
    } catch (err) {
      console.log('Aviso ao processar Eduardo Rochescky:', err)
    }

    // 3. Flag de não provisionar férias/13º no funcionário Rogério Delfrate
    try {
      const rogerioList = app.findRecordsByFilter(
        'employees',
        "nome ~ 'Delfrate' || nome ~ 'Rogério'",
        '',
        5,
        0,
      )
      for (const rog of rogerioList) {
        rog.set('nao_provisionar_ferias_13', true)
        app.save(rog)
        console.log('Flag nao_provisionar_ferias_13 aplicada a Rogério Delfrate:', rog.id)
      }
    } catch (err) {
      console.log('Aviso ao aplicar flag em Rogério Delfrate:', err)
    }

    // 4. Inserir cargo Gerente Comercial se não existir em rh_job_positions
    try {
      let rhPositionsCol = null
      try {
        rhPositionsCol = app.findCollectionByNameOrId('rh_job_positions')
      } catch (_) {}

      if (rhPositionsCol) {
        const existing = app.findRecordsByFilter(
          'rh_job_positions',
          "titulo ~ 'Gerente Comercial'",
          '',
          1,
          0,
        )
        if (existing.length === 0) {
          const rec = new Record(rhPositionsCol)
          rec.set('titulo', 'Gerente Comercial')
          rec.set('departamento', 'Comercial')
          rec.set('nivel', 'Gerência')
          rec.set('cbo', '1423-05')
          rec.set('ordem', 10)
          rec.set('salario_piso', 5000)
          rec.set('salario_medio', 8500)
          rec.set('salario_teto', 15000)
          rec.set('remuneracao_variavel', 'Comissão sobre vendas e override de equipe')
          rec.set('status_faixa', 'oficial')
          rec.set(
            'descricao_perfil',
            'Gestão de equipe comercial e negociações corporativas de novos negócios e contratos',
          )
          rec.set('ativo', true)
          app.save(rec)
          console.log('Cargo Gerente Comercial inserido com sucesso em rh_job_positions')
        }
      }
    } catch (err) {
      console.log('Aviso ao inserir cargo Gerente Comercial:', err)
    }

    // 5. Coleção de controle de status das comissões: commission_status_control
    let commStatusCol = null
    try {
      commStatusCol = app.findCollectionByNameOrId('commission_status_control')
    } catch (_) {}

    if (!commStatusCol) {
      commStatusCol = new Collection({
        name: 'commission_status_control',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'chave_registro', type: 'text', required: true }, // ex: "2026-10_userId_propostaId"
          { name: 'mes_ano', type: 'text', required: true }, // ex: "2026-10"
          { name: 'vendedor_id', type: 'text', required: true },
          { name: 'vendedor_nome', type: 'text' },
          { name: 'proposta_id', type: 'text' },
          { name: 'proposta_numero', type: 'text' },
          { name: 'cliente_nome', type: 'text' },
          { name: 'tipo_comissao', type: 'text' }, // 'venda' | 'override' | 'geral'
          { name: 'valor_base', type: 'number' },
          { name: 'percentual', type: 'number' },
          { name: 'valor_comissao', type: 'number', required: true },
          {
            name: 'status',
            type: 'select',
            required: true,
            values: ['APROVADA', 'REPROVADA', 'PROGRAMADA', 'PAGA'],
            maxSelect: 1,
          },
          { name: 'data_programada', type: 'date' },
          { name: 'data_pagamento', type: 'date' },
          { name: 'observacoes', type: 'text' },
          { name: 'atualizado_por_nome', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_comm_status_chave ON commission_status_control (chave_registro)',
          'CREATE INDEX idx_comm_status_mes ON commission_status_control (mes_ano)',
          'CREATE INDEX idx_comm_status_vendedor ON commission_status_control (vendedor_id)',
        ],
      })
      app.save(commStatusCol)
    }

    // 6. Coleção de inventário do cliente: client_inventory_items
    let clientInvCol = null
    try {
      clientInvCol = app.findCollectionByNameOrId('client_inventory_items')
    } catch (_) {}

    if (!clientInvCol) {
      clientInvCol = new Collection({
        name: 'client_inventory_items',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'cliente', type: 'text', required: true }, // id do cliente
          { name: 'descricao', type: 'text', required: true },
          { name: 'numero_serie', type: 'text' },
          { name: 'data_instalacao', type: 'date' },
          { name: 'pre_existente', type: 'bool' }, // Sem garantia
          { name: 'local_instalacao', type: 'text' },
          { name: 'observacoes', type: 'text' },
          { name: 'gerado_internamente', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_client_inv_cliente ON client_inventory_items (cliente)',
          'CREATE INDEX idx_client_inv_serie ON client_inventory_items (numero_serie)',
        ],
      })
      app.save(clientInvCol)
    }

    // 7. Sincronizar status local de notas REC-005 para Cancelada se existirem
    try {
      const rec005List = app.findRecordsByFilter(
        'invoices',
        "numero ~ 'REC-005' || fatura_pai = 'j6kd90fxjtky4ir'",
        '',
        10,
        0,
      )
      for (const inv of rec005List) {
        inv.set('status', 'Cancelada')
        inv.set('situacao_provedor', 'cancelado')
        inv.set(
          'observacoes',
          (inv.get('observacoes') || '') +
            ' [Cancelamento confirmado direto na prefeitura/Focus NFe]',
        )
        app.save(inv)
      }
    } catch (err) {
      console.log('Aviso ao sincronizar REC-005:', err)
    }
  },
  (app) => {
    // rollback opcional
  },
)
