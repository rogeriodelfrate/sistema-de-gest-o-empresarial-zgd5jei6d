import pb from '@/lib/pocketbase/client'
import { SupplierModel } from '@/types/erp'
import { formatCPFCNPJ } from '@/lib/formatters'

export interface SupplierFromXmlData {
  nome: string
  cnpjCpf: string
  ie?: string
  fantasia?: string
  logradouro?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: string
  cep?: string
  telefone?: string
  email?: string
}

export interface EnsureSupplierResult {
  supplier: SupplierModel
  isNew: boolean
}

/**
 * Garante que o fornecedor existe no cadastro.
 * Se já existir por CNPJ/CPF (com ou sem máscara), reaproveita e vincula sem duplicar.
 * Se não existir, cadastra com os dados extraídos do XML ou informados na nota.
 */
export async function ensureSupplierFromNfe(
  data: SupplierFromXmlData,
): Promise<EnsureSupplierResult> {
  const rawDoc = (data.cnpjCpf || '').replace(/\D/g, '')
  const formattedDoc = data.cnpjCpf ? formatCPFCNPJ(data.cnpjCpf) : ''
  const nomeRazao = (data.nome || 'Fornecedor sem Razão Social').trim()

  // 1. Tentar buscar fornecedor existente por documento (CNPJ ou CPF limpo ou formatado)
  if (rawDoc) {
    try {
      const existing = await pb
        .collection('suppliers')
        .getFirstListItem<SupplierModel>(`documento = "${rawDoc}" || documento = "${formattedDoc}"`)
      if (existing) {
        // Se já existe e faltam dados que temos agora no XML (ex: IE ou endereço), atualiza de forma incremental
        const patch: Partial<SupplierModel> = {}
        if (!existing.inscricao_estadual && data.ie) patch.inscricao_estadual = data.ie
        if (!existing.logradouro && data.logradouro) patch.logradouro = data.logradouro
        if (!existing.numero && data.numero) patch.numero = data.numero
        if (!existing.bairro && data.bairro) patch.bairro = data.bairro
        if (!existing.cidade && data.cidade) patch.cidade = data.cidade
        if (!existing.uf && data.uf) patch.uf = data.uf
        if (!existing.cep && data.cep) patch.cep = data.cep
        if (!existing.telefone && data.telefone) patch.telefone = data.telefone
        if (!existing.email && data.email) patch.email = data.email
        if (!existing.nome_fantasia && data.fantasia) patch.nome_fantasia = data.fantasia

        if (Object.keys(patch).length > 0) {
          const updated = await pb.collection('suppliers').update<SupplierModel>(existing.id, patch)
          return { supplier: updated, isNew: false }
        }
        return { supplier: existing, isNew: false }
      }
    } catch {
      // Nenhum fornecedor encontrado pelo documento, segue para criação
    }
  }

  // 2. Se não encontrou por documento, tenta buscar por nome/razão social exata
  if (nomeRazao) {
    try {
      const existingByName = await pb
        .collection('suppliers')
        .getFirstListItem<SupplierModel>(`nome_razao = "${nomeRazao.replace(/"/g, '\\"')}"`)
      if (existingByName) {
        // Se tinha mesmo nome e agora veio com CNPJ/IE, complementa
        const patch: Partial<SupplierModel> = {}
        if (!existingByName.documento && (formattedDoc || rawDoc)) {
          patch.documento = formattedDoc || rawDoc
        }
        if (!existingByName.inscricao_estadual && data.ie) {
          patch.inscricao_estadual = data.ie
        }
        if (Object.keys(patch).length > 0) {
          const updated = await pb
            .collection('suppliers')
            .update<SupplierModel>(existingByName.id, patch)
          return { supplier: updated, isNew: false }
        }
        return { supplier: existingByName, isNew: false }
      }
    } catch {
      // não encontrado por nome
    }
  }

  // 3. Criar novo fornecedor automaticamente
  const tipoDoc = rawDoc.length === 11 ? 'PF' : 'PJ'
  const newPayload: Partial<SupplierModel> = {
    nome_razao: nomeRazao,
    nome_fantasia: (data.fantasia || nomeRazao).trim(),
    tipo: tipoDoc,
    categoria: 'Produtos',
    documento: formattedDoc || rawDoc || '',
    inscricao_estadual: data.ie || '',
    email: data.email || '',
    telefone: data.telefone || '',
    logradouro: data.logradouro || '',
    numero: data.numero || '',
    complemento: data.complemento || '',
    bairro: data.bairro || '',
    cidade: data.cidade || '',
    uf: data.uf || '',
    cep: data.cep || '',
    status: 'Ativo',
    observacoes: 'Cadastrado automaticamente na confirmação de entrada de nota fiscal de compra.',
  }

  const created = await pb.collection('suppliers').create<SupplierModel>(newPayload)
  return { supplier: created, isNew: true }
}
