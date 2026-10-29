import pb from './src/lib/pocketbase/client'

async function run() {
  console.log('--- TESTE REAL: SIMULAÇÃO DO FLUXO DO FORM ---')
  const customerId = 'zrqfm0f4t9tq4cn' // One Assesores

  // 1. Simulação do getOne com expand: 'vendedor_responsavel'
  const rec = await pb.collection('customers').getOne(customerId, {
    expand: 'vendedor_responsavel',
  })
  console.log('Customer recuperado:', {
    id: rec.id,
    nome_fantasia: rec.nome_fantasia,
    vendedor_responsavel: (rec as any).vendedor_responsavel,
    expand_vendedor: (rec as any).expand?.vendedor_responsavel
      ? {
          id: (rec as any).expand.vendedor_responsavel.id,
          name: (rec as any).expand.vendedor_responsavel.name,
          email: (rec as any).expand.vendedor_responsavel.email,
        }
      : null,
  })

  // 2. Busca de usuários para a lista
  const users = await pb.collection('users').getFullList({ sort: 'name' })
  console.log('Total de vendedores disponíveis:', users.length)
  const matched = users.find((u) => u.id === (rec as any).vendedor_responsavel)
  console.log(
    'Vendedor na lista correspondente ao gravado:',
    matched?.name || 'Não encontrado na lista',
  )

  // 3. Atualizar com outro vendedor ou reafirmar o mesmo e reler
  console.log('--- TESTE DE UPDATE E PERSISTÊNCIA ---')
  const updatedRec = await pb.collection('customers').update(customerId, {
    vendedor_responsavel: '6cd3d9zq9oeyurx',
  })
  console.log(
    'Update executado com sucesso. vendedor_responsavel retornado:',
    updatedRec.vendedor_responsavel,
  )

  // Releitura do banco
  const reread = await pb.collection('customers').getOne(customerId, {
    expand: 'vendedor_responsavel',
  })
  console.log('Releitura do banco confirmada:', {
    id: reread.id,
    vendedor_responsavel: reread.vendedor_responsavel,
    vendedor_nome: (reread as any).expand?.vendedor_responsavel?.name,
  })
}

run().catch((err) => {
  console.error('Erro no teste:', err)
  process.exit(1)
})
