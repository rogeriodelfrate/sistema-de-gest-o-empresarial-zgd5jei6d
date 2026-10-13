import { matchProductSearch, extractProductWords } from './productSearch'
import { ProductModel } from '@/types/erp'

// Teste unitário para validação dos casos descritos na tarefa
function runTests() {
  const caboPP: ProductModel = {
    id: '1',
    collectionId: 'products',
    collectionName: 'products',
    codigo: 'PRO-514',
    nome: 'Cabo PP 3x2,50 mm',
    fabricante: 'Santil',
    tipo: 'Produto',
    preco_venda: 13.96,
    custo_unitario: 9.5,
    estoque_minimo: 0,
    status: 'Ativo',
    created: '',
    updated: '',
  }

  const caboPP075: ProductModel = {
    id: '2',
    collectionId: 'products',
    collectionName: 'products',
    codigo: 'PRO-516',
    nome: 'Cabo PP 2x0,75 mm²',
    fabricante: 'Santil',
    tipo: 'Produto',
    preco_venda: 5.5,
    custo_unitario: 3.5,
    estoque_minimo: 0,
    status: 'Ativo',
    created: '',
    updated: '',
  }

  const caboUTP: ProductModel = {
    id: '3',
    collectionId: 'products',
    collectionName: 'products',
    codigo: 'PRO-0022',
    nome: 'Cabo UTP Cat5 CMX',
    fabricante: 'Condutti',
    tipo: 'Produto',
    preco_venda: 4.71,
    custo_unitario: 3.2,
    estoque_minimo: 0,
    status: 'Ativo',
    created: '',
    updated: '',
  }

  const caboUTPPreto: ProductModel = {
    id: '4',
    collectionId: 'products',
    collectionName: 'products',
    codigo: 'PRO-0027',
    nome: 'Cabo UTP Preto Cat6 (m)',
    fabricante: 'FURUKAWA',
    tipo: 'Produto',
    preco_venda: 6.32,
    custo_unitario: 4.3,
    estoque_minimo: 0,
    status: 'Ativo',
    created: '',
    updated: '',
  }

  const dvrIntelbras: ProductModel = {
    id: '5',
    collectionId: 'products',
    collectionName: 'products',
    codigo: 'PRO-0054',
    nome: 'INTELBRAS - DVR 16 Ch MultiHD / 1 HD 4TB incluso / 1080p / H.265+ / 16HD + 8IP (ou 24 IP) / Inteligência de Vídeo - MHDX 3116-C',
    fabricante: 'Intelbras',
    tipo: 'Produto',
    preco_venda: 2867.65,
    custo_unitario: 1950.78,
    estoque_minimo: 0,
    status: 'Ativo',
    created: '',
    updated: '',
  }

  const assertions: Array<{ desc: string; pass: boolean }> = []

  // 1. "cabo pp" -> acha Cabo PP, NUNCA Cabo UTP
  assertions.push({
    desc: '"cabo pp" acha Cabo PP 3x2,50 mm',
    pass: matchProductSearch(caboPP, 'cabo pp') === true,
  })
  assertions.push({
    desc: '"cabo pp" NÃO acha Cabo UTP Cat5 CMX',
    pass: matchProductSearch(caboUTP, 'cabo pp') === false,
  })
  assertions.push({
    desc: '"cabo pp" NÃO acha Cabo UTP Preto',
    pass: matchProductSearch(caboUTPPreto, 'cabo pp') === false,
  })

  // Novos casos de busca tolerante (pedido do usuário):
  // "concre" acha "Concretagem", "piso" acha "Piso Intertravado", "eletrica" acha "Elétrica"
  const servConcretagem: ProductModel = {
    id: 's1',
    collectionId: 'products',
    collectionName: 'products',
    codigo: 'SRV-001',
    nome: 'Concretagem e Fundação',
    tipo: 'Serviço',
    preco_venda: 1500,
    status: 'Ativo',
    created: '',
    updated: '',
  }
  const servPiso: ProductModel = {
    id: 's2',
    collectionId: 'products',
    collectionName: 'products',
    codigo: 'SRV-002',
    nome: 'Instalação de Piso Intertravado',
    tipo: 'Serviço',
    preco_venda: 800,
    status: 'Ativo',
    created: '',
    updated: '',
  }
  const servEletrica: ProductModel = {
    id: 's3',
    collectionId: 'products',
    collectionName: 'products',
    codigo: 'SRV-003',
    nome: 'Manutenção Elétrica Preventiva',
    tipo: 'Serviço',
    preco_venda: 450,
    status: 'Ativo',
    created: '',
    updated: '',
  }

  assertions.push({
    desc: '"concre" acha "Concretagem e Fundação"',
    pass: matchProductSearch(servConcretagem, 'concre') === true,
  })
  assertions.push({
    desc: '"CONCRE" (maiúsculas) acha "Concretagem e Fundação"',
    pass: matchProductSearch(servConcretagem, 'CONCRE') === true,
  })
  assertions.push({
    desc: '"piso" acha "Instalação de Piso Intertravado"',
    pass: matchProductSearch(servPiso, 'piso') === true,
  })
  assertions.push({
    desc: '"intertravado" acha "Instalação de Piso Intertravado"',
    pass: matchProductSearch(servPiso, 'intertravado') === true,
  })
  assertions.push({
    desc: '"eletrica" (sem acento) acha "Manutenção Elétrica Preventiva"',
    pass: matchProductSearch(servEletrica, 'eletrica') === true,
  })
  assertions.push({
    desc: '"Elétrica" (com acento) acha "Manutenção Elétrica Preventiva"',
    pass: matchProductSearch(servEletrica, 'Elétrica') === true,
  })
  assertions.push({
    desc: '"manutencao eletrica" acha "Manutenção Elétrica Preventiva"',
    pass: matchProductSearch(servEletrica, 'manutencao eletrica') === true,
  })

  // 2. "cabo pp 3x2,50mm"
  assertions.push({
    desc: '"cabo pp 3x2,50mm" acha Cabo PP 3x2,50 mm',
    pass: matchProductSearch(caboPP, 'cabo pp 3x2,50mm') === true,
  })
  assertions.push({
    desc: '"cabo pp 3x2.50mm" acha Cabo PP 3x2,50 mm',
    pass: matchProductSearch(caboPP, 'cabo pp 3x2.50mm') === true,
  })
  assertions.push({
    desc: '"cabo pp 3x250mm" acha Cabo PP 3x2,50 mm',
    pass: matchProductSearch(caboPP, 'cabo pp 3x250mm') === true,
  })

  // 3. "pp 0,75"
  assertions.push({
    desc: '"pp 0,75" acha Cabo PP 2x0,75 mm²',
    pass: matchProductSearch(caboPP075, 'pp 0,75') === true,
  })
  assertions.push({
    desc: '"pp 0,75" NÃO acha Cabo PP 3x2,50 mm',
    pass: matchProductSearch(caboPP, 'pp 0,75') === false,
  })

  // 4. "dvr intelbras"
  assertions.push({
    desc: '"dvr intelbras" acha INTELBRAS - DVR 16 Ch...',
    pass: matchProductSearch(dvrIntelbras, 'dvr intelbras') === true,
  })
  assertions.push({
    desc: '"intelbras dvr" (ordem invertida) acha INTELBRAS - DVR 16 Ch...',
    pass: matchProductSearch(dvrIntelbras, 'intelbras dvr') === true,
  })
  assertions.push({
    desc: '"dvr intelb" (prefixo parcial do fabricante) acha',
    pass: matchProductSearch(dvrIntelbras, 'dvr intelb') === true,
  })

  // 5. "2,50"
  assertions.push({
    desc: '"2,50" acha Cabo PP 3x2,50 mm',
    pass: matchProductSearch(caboPP, '2,50') === true,
  })
  assertions.push({
    desc: '"2.50" acha Cabo PP 3x2,50 mm',
    pass: matchProductSearch(caboPP, '2.50') === true,
  })
  assertions.push({
    desc: '"3x2,50" acha Cabo PP 3x2,50 mm',
    pass: matchProductSearch(caboPP, '3x2,50') === true,
  })

  // 6. Busca por código
  assertions.push({
    desc: 'Busca por código "pro-514" acha Cabo PP',
    pass: matchProductSearch(caboPP, 'pro-514') === true,
  })
  assertions.push({
    desc: 'Busca por código parcial "pro-5" acha Cabo PP',
    pass: matchProductSearch(caboPP, 'pro-5') === true,
  })

  // 7. Busca por fabricante
  assertions.push({
    desc: 'Busca por fabricante "santil" acha Cabo PP',
    pass: matchProductSearch(caboPP, 'santil') === true,
  })
  assertions.push({
    desc: 'Busca por fabricante "condutti" acha Cabo UTP',
    pass: matchProductSearch(caboUTP, 'condutti') === true,
  })
  assertions.push({
    desc: 'Busca por fabricante "condutti" NÃO acha Cabo PP',
    pass: matchProductSearch(caboPP, 'condutti') === false,
  })

  // 8. Teste de prefixo vs substring interna (o caso relatado: "pp" dentro de "utp")
  assertions.push({
    desc: '"pp" isolado NÃO acha Cabo UTP',
    pass: matchProductSearch(caboUTP, 'pp') === false,
  })
  assertions.push({
    desc: '"utp" acha Cabo UTP',
    pass: matchProductSearch(caboUTP, 'utp') === true,
  })
  assertions.push({
    desc: '"utp" NÃO acha Cabo PP',
    pass: matchProductSearch(caboPP, 'utp') === false,
  })

  // 9. Teste do caso específico "cabo pp" com e sem espaço em medidas
  assertions.push({
    desc: '"cabo pp" acha Cabo PP mesmo com separadores compactos',
    pass: matchProductSearch(caboPP, 'cabo pp') === true,
  })

  console.log('Words of Cabo PP:', extractProductWords(caboPP.nome))
  console.log('Words of Cabo UTP:', extractProductWords(caboUTP.nome))

  const allPassed = assertions.every((a) => a.pass)
  console.log('All tests passed:', allPassed)
  if (!allPassed) {
    console.error(
      'Failed tests:',
      assertions.filter((a) => !a.pass),
    )
  }

  return allPassed
}

export { runTests }
