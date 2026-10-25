import pb from '@/lib/pocketbase/client'

export type CorporateDocumentCategoria = 'crea' | 'empresa' | 'seguranca_trabalho' | 'certidoes'

export interface CorporateDocumentModel {
  id: string
  titulo: string
  categoria: CorporateDocumentCategoria
  subtipo?: string
  data_emissao?: string
  data_validade?: string
  orgao_emissor?: string
  numero_registro?: string
  observacoes?: string
  arquivo?: string
  criado_por?: string
  created: string
  updated: string
  expand?: {
    criado_por?: {
      id: string
      name?: string
      email?: string
    }
  }
}

export const CORPORATE_CATEGORIAS_CONFIG: Record<
  CorporateDocumentCategoria,
  {
    titulo: string
    descricao: string
    subtiposSugeridos: string[]
    badge: string
  }
> = {
  crea: {
    titulo: 'CREA & Responsabilidade Técnica',
    descricao:
      'Anexos cadastrais junto ao conselho regional: ARTs, registro de responsabilidade técnica, anuidade e certidões de regularidade.',
    subtiposSugeridos: [
      'ART (Anotação de Responsabilidade Técnica)',
      'Registro da Empresa no CREA',
      'Certidão de Registro e Quitação (CRQ)',
      'Termo de Responsabilidade Técnica',
      'Comprovante de Pagamento de Anuidade',
      'Outro Anexo CREA',
    ],
    badge: 'CREA',
  },
  empresa: {
    titulo: 'Documentos Societários & Cadastrais',
    descricao:
      'Contrato social, alterações contratuais, cartão CNPJ, Inscrição Estadual, Inscrição Municipal e alvarás.',
    subtiposSugeridos: [
      'Contrato Social Consolidado',
      'Última Alteração Contratual',
      'Cartão CNPJ',
      'Comprovante Inscrição Estadual',
      'Comprovante Inscrição Municipal',
      'Alvará de Funcionamento',
      'Outro Documento da Empresa',
    ],
    badge: 'Societário',
  },
  seguranca_trabalho: {
    titulo: 'Segurança & Medicina do Trabalho',
    descricao:
      'Laudos técnicos, programas de prevenção, NRs, fichas de EPI da empresa, PCMSO, PGR e comunicações.',
    subtiposSugeridos: [
      'PGR (Programa de Gerenciamento de Riscos)',
      'PCMSO (Controle Médico de Saúde Ocupacional)',
      'LTCAT / Laudo de Insalubridade/Periculosidade',
      'Ficha Padrão de Entrega de EPI',
      'Treinamentos e Certificados de NRs',
      'ASO Coletivo / Referencial',
      'Outro Laudo / Documento SST',
    ],
    badge: 'SST / NRs',
  },
  certidoes: {
    titulo: 'Certidões Negativas de Débitos (CNDs)',
    descricao:
      'Certidões de regularidade fiscal e trabalhista: CND Federal (Receita/PGFN), Estadual, Municipal, FGTS (CRF) e CNDT.',
    subtiposSugeridos: [
      'CND Federal (Tributos Federais e Dívida Ativa da União)',
      'CND Estadual (Secretaria da Fazenda)',
      'CND Municipal (Mobiliária / Tributos Municipais)',
      'CRF FGTS (Regularidade do Empregador)',
      'CNDT (Certidão Negativa de Débitos Trabalhistas)',
      'Certidão de Falência e Concordata',
      'Outra Certidão Negativa',
    ],
    badge: 'CNDs',
  },
}

export async function listCorporateDocuments(
  categoria?: CorporateDocumentCategoria,
): Promise<CorporateDocumentModel[]> {
  try {
    const filter = categoria ? `categoria = "${categoria}"` : undefined
    return await pb.collection('corporate_documents').getFullList<CorporateDocumentModel>({
      filter,
      sort: '-created',
      expand: 'criado_por',
    })
  } catch (err) {
    console.warn('Erro ao carregar corporate_documents:', err)
    return []
  }
}

export async function createCorporateDocument(input: {
  titulo: string
  categoria: CorporateDocumentCategoria
  subtipo?: string
  data_emissao?: string
  data_validade?: string
  orgao_emissor?: string
  numero_registro?: string
  observacoes?: string
  arquivoFile?: File | null
  criado_por?: string
}): Promise<CorporateDocumentModel> {
  const fd = new FormData()
  fd.append('titulo', input.titulo.trim())
  fd.append('categoria', input.categoria)
  if (input.subtipo) fd.append('subtipo', input.subtipo.trim())
  if (input.data_emissao) fd.append('data_emissao', input.data_emissao)
  if (input.data_validade) fd.append('data_validade', input.data_validade)
  if (input.orgao_emissor) fd.append('orgao_emissor', input.orgao_emissor.trim())
  if (input.numero_registro) fd.append('numero_registro', input.numero_registro.trim())
  if (input.observacoes) fd.append('observacoes', input.observacoes.trim())
  if (input.criado_por) fd.append('criado_por', input.criado_por)
  if (input.arquivoFile) {
    fd.append('arquivo', input.arquivoFile)
  }

  return await pb.collection('corporate_documents').create<CorporateDocumentModel>(fd)
}

export async function deleteCorporateDocument(id: string): Promise<boolean> {
  try {
    await pb.collection('corporate_documents').delete(id)
    return true
  } catch (err) {
    console.error('Erro ao excluir corporate_documents:', err)
    return false
  }
}

export function resolveCorporateDocUrl(doc: CorporateDocumentModel): string | null {
  if (!doc.arquivo) return null
  return pb.files.getUrl(doc, doc.arquivo)
}
