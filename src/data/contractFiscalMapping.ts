import { ContractTipo } from '@/types/erp'

export interface ContractFiscalMapping {
  documento_fiscal_tipo: 'nfe' | 'nfse'
  documento_fiscal_nome: string
  lc116_padrao?: string
  lc116_descricao?: string
  codigo_municipal_sp?: string
  motivo_tributario: string
}

export const CONTRACT_FISCAL_MAP: Record<ContractTipo, ContractFiscalMapping> = {
  Misto: {
    documento_fiscal_tipo: 'nfe',
    documento_fiscal_nome:
      'NF-e de Produtos + NFS-e de Serviços (Faturamento Separado por Componente)',
    lc116_padrao: '14.06',
    lc116_descricao: 'Instalação e montagem de aparelhos, máquinas e equipamentos em geral',
    motivo_tributario:
      'Contrato misto exige desmembramento por componente: mercadorias/locação via NF-e (ICMS, não incide ISS — Súmula Vinculante 31/STF) e serviços de instalação/manutenção via NFS-e (ISS), conforme a natureza de cada componente do contrato.',
  },
  'Locação de Equipamentos': {
    documento_fiscal_tipo: 'nfe',
    documento_fiscal_nome:
      'NF-e (Remessa/Faturamento de Locação de Bens Móveis - Não incide ISS / Súmula Vinculante 31 STF)',
    motivo_tributario:
      'Locação de bens móveis é não incidência de ISS (Súmula Vinculante 31/STF). Operação faturada via NF-e ou fatura comercial com remessa/locação.',
  },
  'Monitoramento de Alarmes e Imagens': {
    documento_fiscal_tipo: 'nfse',
    documento_fiscal_nome: 'NFS-e (Nota Fiscal Paulistana de Serviços)',
    lc116_padrao: '11.02',
    lc116_descricao: 'Vigilância, segurança ou monitoramento de bens, pessoas e semoventes',
    motivo_tributario:
      'Prestação contínua de serviço de vigilância eletrônica e monitoramento remoto de sinais/CFTV (subitem 11.02 da LC 116/2003).',
  },
  'Portaria Remota': {
    documento_fiscal_tipo: 'nfse',
    documento_fiscal_nome: 'NFS-e (Nota Fiscal Paulistana de Serviços)',
    lc116_padrao: '11.02',
    lc116_descricao: 'Vigilância, segurança ou monitoramento de bens, pessoas e semoventes',
    motivo_tributario:
      'Serviço de controle de acesso, portaria virtual e monitoramento remoto de condomínios/edifícios (subitem 11.02 da LC 116/2003).',
  },
  'Manutenção Corretiva e Preventiva': {
    documento_fiscal_tipo: 'nfse',
    documento_fiscal_nome: 'NFS-e (Nota Fiscal Paulistana de Serviços)',
    lc116_padrao: '14.01',
    lc116_descricao:
      'Lubrificação, limpeza, lustração, revisão, carga e recarga, conserto, restauração, blindagem, manutenção e conservação de máquinas, veículos, aparelhos, equipamentos',
    codigo_municipal_sp: '07498',
    motivo_tributario:
      'Serviço técnico continuado de conservação, reparo e manutenção preventiva/corretiva de sistemas de segurança (subitem 14.01 da LC 116 / Código 07498 PMSP).',
  },
  'Alocação de Mão de Obra': {
    documento_fiscal_tipo: 'nfse',
    documento_fiscal_nome: 'NFS-e (Nota Fiscal Paulistana de Serviços)',
    lc116_padrao: '17.05',
    lc116_descricao:
      'Fornecimento de mão-de-obra, mesmo em caráter temporário, inclusive de empregados ou trabalhadores, avulsos ou temporários',
    motivo_tributario:
      'Fornecimento e alocação de profissionais técnicos/operacionais dedicados às dependências da contratante (subitem 17.05 da LC 116/2003).',
  },
  'Fornecimento de Software': {
    documento_fiscal_tipo: 'nfse',
    documento_fiscal_nome: 'NFS-e (Nota Fiscal Paulistana de Serviços)',
    lc116_padrao: '1.05',
    lc116_descricao: 'Licenciamento ou cessão de direito de uso de programas de computação',
    motivo_tributario:
      'Disponibilização, cessão de direito de uso, licença ou assinatura de software (subitem 1.05 da LC 116/2003).',
  },
  'Venda com Serviços': {
    documento_fiscal_tipo: 'nfe',
    documento_fiscal_nome: 'NF-e de Produtos + NFS-e de Serviços (Faturamento Separado)',
    lc116_padrao: '14.06',
    lc116_descricao: 'Instalação e montagem de aparelhos, máquinas e equipamentos em geral',
    motivo_tributario:
      'Contratos mistos exigem desmembramento: mercadorias via NF-e (ICMS) e serviços de instalação via NFS-e (ISS).',
  },
  Outro: {
    documento_fiscal_tipo: 'nfse',
    documento_fiscal_nome: 'NFS-e de Serviços (Padrão)',
    lc116_padrao: '14.01',
    lc116_descricao: 'Manutenção e prestação de serviços técnicos',
    motivo_tributario:
      'Classificação padrão conservadora como NFS-e de serviços, permitida edição pelo usuário.',
  },
}
