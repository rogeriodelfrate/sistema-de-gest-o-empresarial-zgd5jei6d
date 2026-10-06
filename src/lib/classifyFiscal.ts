import { PDF_SERVICES } from './pdfServicesData'

// Helper para classificar as regras fiscais do usuário:
// 1. Itens cujo nome começa ou contém "Instalação" ou "Montagem" (case-insensitive / acentos tratados)
//    -> codigo_emissao: "07498", lc116: "14.06", cnae: "43.21-5-00"
// 2. Serviços que constarem como "Reparo", "Conserto", "Retrofit" ou similar (correção/restauração, ex: "Conserto leitor biométrico", "Reparo placa de controle", "Retrifit de rede", "Reforma de quadro elétrico", "Revisão do sistema")
//    -> codigo_emissao: "07285", lc116: "14.06", cnae: "43.21-5-00"
// 3. Os demais serviços: sem indicação fiscal (código vazio, LC vazia, CNAE vazio)

export function classifyFiscal(nome: string): {
  codigo_emissao: string
  lc116: string
  cnae: string
  rule: 1 | 2 | 3
} {
  const normalized = nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

  // Regra 1: "Instalacao" ou "Montagem"
  if (normalized.includes('instalacao') || normalized.includes('montagem')) {
    return {
      codigo_emissao: '07498',
      lc116: '14.06',
      cnae: '43.21-5-00',
      rule: 1,
    }
  }

  // Regra 2: "Reparo", "Conserto", "Retrofit" / "Retrifit", "Reforma", "Revisao"
  if (
    normalized.includes('reparo') ||
    normalized.includes('conserto') ||
    normalized.includes('retrofit') ||
    normalized.includes('retrifit') ||
    normalized.includes('reforma') ||
    normalized.includes('revisao')
  ) {
    return {
      codigo_emissao: '07285',
      lc116: '14.06',
      cnae: '43.21-5-00',
      rule: 2,
    }
  }

  // Regra 3: Demais serviços
  return {
    codigo_emissao: '',
    lc116: '',
    cnae: '',
    rule: 3,
  }
}

// Gera o array de dados para a migration PocketBase
export function generateMigrationData() {
  return PDF_SERVICES.map((item, idx) => {
    const fiscal = classifyFiscal(item.nome)
    const seq = String(idx + 9).padStart(4, '0') // inicia em SVC-0009
    return {
      codigo: `SVC-${seq}`,
      nome: item.nome,
      tipo: 'Serviço',
      preco_venda: item.preco,
      custo_unitario: 0,
      estoque_minimo: 0,
      status: 'Ativo',
      unidade_medida: 'SERVIÇO',
      cfop: '5.933',
      codigo_emissao: fiscal.codigo_emissao,
      lc116: fiscal.lc116,
      cnae: fiscal.cnae,
      rule: fiscal.rule,
    }
  })
}
