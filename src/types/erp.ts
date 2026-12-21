import { RecordModel } from 'pocketbase'

export interface UserModel extends RecordModel {
  email: string
  name?: string
  avatar?: string
  role?: string
}

export interface ClientAddressModel extends RecordModel {
  cliente: string
  nome_unidade: string
  cep?: string
  logradouro?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: string
  codigo_municipio_ibge?: string
  latitude?: number
  longitude?: number
  e_principal?: boolean
  observacoes?: string
  contato_nome?: string
  contato_telefone?: string
  expand?: {
    cliente?: CustomerModel
  }
}

export type CustomerClassification =
  | 'Pessoa Física'
  | 'Pessoa Jurídica'
  | 'Órgão Público'
  | 'Órgão Público sem Retenção'
  | 'Indústria'
  | 'Parceria Comercial'
  | 'Comissão Especial'
  | 'Comissão Básica'
  | 'Comissão Executivo'

export const CUSTOMER_CLASSIFICATION_OPTIONS: Array<{
  value: CustomerClassification
  label: string
  description?: string
}> = [
  { value: 'Pessoa Jurídica', label: 'Pessoa Jurídica' },
  { value: 'Órgão Público', label: 'Órgão Público' },
  { value: 'Órgão Público sem Retenção', label: 'Órgão Público sem Retenção' },
  { value: 'Pessoa Física', label: 'Pessoa Física' },
  { value: 'Indústria', label: 'Indústria' },
  { value: 'Parceria Comercial', label: 'Parceria Comercial' },
  { value: 'Comissão Especial', label: 'Comissão Especial' },
  { value: 'Comissão Básica', label: 'Comissão Básica' },
  { value: 'Comissão Executivo', label: 'Comissão Executivo' },
]

export type CustomerStatus = 'Ativo' | 'Inativo' | 'Lead' | 'Negociação'

export type CustomerTipoContribuinteIcms = 'contribuinte' | 'isento' | 'nao_contribuinte'

export type CustomerRegimeTributarioTomador =
  | 'empresa_lucro_real'
  | 'empresa_presumido'
  | 'simples'
  | 'orgao_publico'
  | 'orgao_publico_sem_retencao'
  | 'nao_aplicavel'

export interface CustomerModel extends RecordModel {
  nome_razao: string
  nome_fantasia?: string
  tipo: 'PF' | 'PJ'
  classificacao?: CustomerClassification
  documento: string
  inscricao_estadual?: string
  inscricao_municipal?: string
  email?: string
  telefone?: string
  telefone_secundario?: string
  website?: string
  observacoes?: string
  cep?: string
  logradouro?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: string
  pais?: string
  nota_email?: string
  nota_email_2?: string
  nota_email_3?: string
  nota_email_4?: string
  nota_email_5?: string
  sem_ie?: boolean
  tipo_contribuinte_icms?: CustomerTipoContribuinteIcms
  regime_tributario_tomador?: CustomerRegimeTributarioTomador
  status?: CustomerStatus
  vendedor_responsavel?: string
  /** Vínculo real MATRIZ/FILIAL: id do cliente matriz (preenchido só na filial). */
  cliente_matriz?: string
  contato_nome?: string // Item 3
  codigo_municipio_ibge?: string // Item 5
  latitude?: number
  longitude?: number
  enderecos?: ClientAddressModel[]
  expand?: {
    vendedor_responsavel?: UserModel
    [key: string]: any
  }
}

export type CommissionStatusType = 'APROVADA' | 'REPROVADA' | 'PROGRAMADA' | 'PAGA'

export interface CommissionStatusControlModel extends RecordModel {
  chave_registro: string
  mes_ano: string
  vendedor_id: string
  vendedor_nome?: string
  proposta_id?: string
  proposta_numero?: string
  cliente_nome?: string
  tipo_comissao?: string
  valor_base?: number
  percentual?: number
  valor_comissao: number
  status: CommissionStatusType
  data_programada?: string
  data_pagamento?: string
  observacoes?: string
  atualizado_por_nome?: string
  expense_id?: string
}

export interface ClientInventoryItemModel extends RecordModel {
  cliente: string
  descricao: string
  numero_serie?: string
  data_instalacao?: string
  pre_existente?: boolean
  local_instalacao?: string
  observacoes?: string
  gerado_internamente?: boolean
  expand?: {
    cliente?: CustomerModel
  }
}

export interface ProductGroupModel extends RecordModel {
  nome: string
  cor?: string
}

export interface ProductBrandModel extends RecordModel {
  nome: string
  descricao?: string
  ativo?: boolean
}

export interface ProductManufacturerModel extends RecordModel {
  nome: string
  descricao?: string
  ativo?: boolean
}

export interface UnitModel extends RecordModel {
  nome: string
  sigla?: string
  ativo?: boolean
  ordem?: number
}

export interface SystemModel extends RecordModel {
  nome: string
  descricao?: string
  cor?: string
  ativo?: boolean
  ordem?: number
}

export interface EnvironmentModel extends RecordModel {
  nome: string
  descricao?: string
  tipo?: string
  ordem?: number
}

export interface ProductSubgroupModel extends RecordModel {
  nome: string
  grupo?: string
  descricao?: string
  cor?: string
  system_id?: string
  expand?: {
    grupo?: ProductGroupModel
    system_id?: SystemModel
  }
}

export interface SupplierModel extends RecordModel {
  nome_razao: string
  nome_fantasia?: string
  tipo?: 'PJ' | 'PF'
  categoria?: 'Produtos' | 'Serviços' | 'Ambos'
  documento?: string
  inscricao_estadual?: string
  email?: string
  telefone?: string
  contato_nome?: string
  cidade?: string
  uf?: string
  cep?: string
  logradouro?: string
  numero?: string
  complemento?: string
  bairro?: string
  observacoes?: string
  status?: 'Ativo' | 'Inativo'
  latitude?: number
  longitude?: number
}

export interface ProductModel extends RecordModel {
  codigo: string
  nome: string
  tipo: 'Produto' | 'Serviço'
  grupo?: string
  descricao?: string
  unidade_medida?: string
  preco_venda: number
  custo_unitario?: number
  estoque_minimo?: number
  status?: 'Ativo' | 'Inativo'
  ncm?: string
  cfop?: string
  codigo_emissao?: string
  lc116?: string
  lc116_codigo6?: string // Código de serviço 6 dígitos NFS-e Nacional (ex: 07.03.01)
  cnae?: string
  codigo_municipal?: string
  aliquota_icms?: number
  aliquota_ipi?: number
  sujeito_a_st?: boolean // Item 1778000003: Sujeito à Substituição Tributária (ICMS-ST)
  estados_st?: string[] // Estados onde o produto possui regime de ST
  cest?: string // Convênio ICMS 142/2018 — Código Especificador da Substituição Tributária (7 dígitos)
  // Novos campos:
  markup?: number // Item 6
  marca?: string // Marca do produto (Intelbras, Hikvision, etc.)
  fabricante?: string // Fabricante/Razão social (Intelbras S.A., etc.)
  fornecedor_padrao?: string // Item 8
  ultimo_preco_pago?: number // Item 8
  foto_url?: string // Item 23
  subgrupo?: string // Item 13
  grupos_secundarios?: string[] // Item 14
  desconto_maximo?: number // Item 23
  unidade_comercial?: string // ex: /Pç, /m, /br, /CX, /UN
  nao_faturavel?: boolean // Item interno / não faturável (excluído de classificação e emissão fiscal)
  nao_movimentar_estoque?: boolean // Memória de itens: não movimentar / não dar entrada no estoque
  recorrente?: boolean // v0.0.624 — Serviço recorrente: cobrança mensal em proposta/contrato
  valor_locacao_mensal?: number | null // v0.0.636 — Valor mensal de locação (serviços de locação; opcional, null = sem valor fixo)
  // Bloco 1: Tempo de execução e equipe de serviços
  tempo_execucao_horas?: number // Horas decimais (ex: 1.5 = 1h30min)
  estrutura_execucao?:
    | '1 técnico'
    | '1 técnico + 1 auxiliar'
    | '2 técnicos'
    | '1 técnico + 2 auxiliares'
    | '2 técnicos + 2 auxiliares'
    | '1 engenheiro'
    | '1 engenheiro + 1 técnico'
    | '1 engenheiro + 2 técnicos + 2 auxiliares'
  custo_materiais?: number
  custo_mao_de_obra?: number
  expand?: {
    grupo?: ProductGroupModel
  }
}

export interface PriceTableModel extends RecordModel {
  nome: string
  descricao?: string
  tipo_ajuste?: 'Acrescimo' | 'Desconto' | 'Fixo'
  percentual_ajuste?: number
  percentual_servicos?: number
  percentual_produtos?: number
  classificacao_cliente?: string
  ordem?: number
  padrao?: boolean
  itens_custom?: Record<string, number>
  status?: 'Ativa' | 'Inativa'
}

export interface PricingComponent {
  id: string
  nome: string
  percentual: number
  habilitado: boolean
  ordem: number
  tipo?: 'imposto' | 'taxa_adm' | 'comissao' | 'margem' | 'outro'
  incide_departamentos?: boolean // Toggle: aplicar custos de departamentos (pessoal/operacional) neste componente
}

export interface SimplesFaixa {
  faixa: number
  limite_superior: number
  aliquota: number // percentual nominal, ex: 4.0
  deducao: number // valor em R$, ex: 5940.00
}

export interface PricingSettingsModel extends RecordModel {
  singleton_key: string
  componentes: PricingComponent[] // compatibilidade geral
  componentes_produtos?: PricingComponent[] // Cadeia percentual específica de PRODUTOS
  componentes_servicos?: PricingComponent[] // Cadeia percentual específica de SERVIÇOS
  taxa_administrativa_oficial?: number
  custo_pessoal_anual?: number
  custo_pessoal_produtos_anual?: number // Folha de pessoal que afeta produtos (apenas administrativo)
  custo_pessoal_servicos_anual?: number // Folha de pessoal que afeta serviços (técnico + administrativo)
  custo_operacional_anual?: number
  custo_materiais_anual?: number
  meta_faturamento_anual?: number
  taxa_adm_sugerida_calculada?: number
  // Bloco 1: Parâmetros de mão de obra de serviços
  salario_ref_tecnico?: number
  salario_ref_auxiliar?: number
  salario_ref_engenheiro?: number
  encargos_medios_folha_percentual?: number // Default: 70%
  // Bloco 3: Simples Nacional faixas e cálculo
  simples_faixas_produtos?: SimplesFaixa[]
  simples_faixas_servicos?: SimplesFaixa[]
  simples_rbt12_atual?: number
  simples_faixa_aplicada_produtos?: string
  simples_faixa_aplicada_servicos?: string
  simples_aliquota_produtos?: number
  simples_aliquota_servicos?: number
  simples_ultimo_calculo?: string
  simples_mes_vigente?: string
  simples_recalculo_automatico?: boolean
  // v0.0.624 — Locação: índices por prazo da fórmula PL=(PV×índice)/(Prazo/2)
  locacao_indices?: Record<string, number> | string
}

export const LOCACAO_PRAZOS: number[] = [12, 24, 36, 48, 60]

// Defaults da tabela de índices (usuário pode editar em Configurações → Precificação)
export const LOCACAO_INDICES_PADRAO: Record<number, number> = {
  12: 1.25,
  24: 1.35,
  36: 1.65,
  48: 1.95,
  60: 2.45,
}

// PL = (PV × índice) / (Prazo/2). PV = preço de venda do produto.
export function calcularPrecoLocacao(
  precoVenda: number,
  prazoMeses: number,
  indice: number,
): number {
  const parcelas = Math.max(1, Math.floor(Number(prazoMeses) / 2))
  return Number(((Number(precoVenda) * Number(indice)) / parcelas).toFixed(2))
}

export function parseLocacaoIndices(
  raw: Record<string, number> | string | null | undefined,
): Record<number, number> {
  const out: Record<number, number> = { ...LOCACAO_INDICES_PADRAO }
  if (!raw) return out
  let obj: Record<string, unknown> = {}
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw) as Record<string, unknown>
    } catch {
      return out
    }
  } else {
    obj = raw as Record<string, unknown>
  }
  for (const prazo of LOCACAO_PRAZOS) {
    const v = obj[String(prazo)]
    if (v !== undefined && v !== null && Number(v) > 0) {
      out[prazo] = Number(v)
    }
  }
  return out
}

export interface HrProvisionDetailEmployee {
  funcionario_id: string
  funcionario_nome: string
  cargo: string
  tipo_contrato: string
  salario_base: number
  meses_decorridos: number
  provisao_ferias: number
  provisao_13: number
  total: number
}

export interface HrProvisionModel extends RecordModel {
  mes_ano: string // ex: "2026-10"
  data_referencia?: string
  total_funcionarios_ativos: number
  total_folha_mensal: number
  total_provisao_ferias: number
  total_provisao_13: number
  total_geral_provisao: number
  detalhes_funcionarios: HrProvisionDetailEmployee[]
  registrado_por_id?: string
  registrado_por_nome?: string
}

export interface SimplesHistoryModel extends RecordModel {
  mes_competencia: string // ex: "2026-10"
  data_calculo: string
  rbt12: number
  faixa_produtos: string
  aliquota_produtos: number
  faixa_servicos: string
  aliquota_servicos: number
  faturamento_12m_detalhe?: Array<{ mes: string; total: number; qtdNotas: number }>
  origem_calculo: 'cron_mensal' | 'manual_painel' | 'on_demand_view' | string
  itens_recalculados: number
  executado_por?: string
}

export interface CostCenterModel extends RecordModel {
  codigo: string
  nome: string
  tipo?: 'Receita' | 'Despesa' | 'Misto'
  descricao?: string
  orcamento_mensal?: number
  status?: 'Ativo' | 'Inativo'
}

export type VehicleType =
  | 'Hatch'
  | 'Sedan'
  | 'SUV'
  | 'Pickup Cabine Simples'
  | 'Pickup Cabine Dupla'
  | 'Furgão'
  | 'Mini Furgão'
  | 'Van'
  | 'VUC'
  | 'Caminhão'
  | 'Moto'
  // compatibilidade com registros legados
  | 'Carro'
  | 'Utilitário'
  | 'Outro'

export const VEHICLE_TYPE_OPTIONS: Array<{ value: VehicleType; label: string; icon?: string }> = [
  { value: 'Hatch', label: 'Hatch (ex: Sandero, Gol, Onix)' },
  { value: 'Sedan', label: 'Sedan (ex: Logan, Prisma, Corolla)' },
  { value: 'SUV', label: 'SUV / Utilitário Esportivo (ex: Duster, Tracker)' },
  { value: 'Pickup Cabine Simples', label: 'Pickup Cabine Simples (ex: Strada CS, Saveiro)' },
  { value: 'Pickup Cabine Dupla', label: 'Pickup Cabine Dupla (ex: Toro, Hilux, Strada CD)' },
  { value: 'Furgão', label: 'Furgão (ex: Master, Ducato, Boxer)' },
  { value: 'Mini Furgão', label: 'Mini Furgão (ex: Kangoo, Fiorino, Partner)' },
  { value: 'Van', label: 'Van de Passageiros / Mista' },
  { value: 'VUC', label: 'VUC (Veículo Urbano de Carga / Baú Leve)' },
  { value: 'Caminhão', label: 'Caminhão (Toco, Truck, Cavalo Mecânico)' },
  { value: 'Moto', label: 'Moto / Motocicleta' },
]

export type VehicleOwnershipCategory = 'Proprio' | 'Particular' | 'Alugado' | 'Leasing'

export interface VehicleModel extends RecordModel {
  placa: string
  marca_modelo: string
  tipo?: VehicleType
  ano?: number
  combustivel_padrao?: 'Gasolina' | 'Etanol' | 'Diesel' | 'Flex' | 'Elétrico' | 'GNV'
  km_atual?: number
  km_base_odometro?: number
  odometer_reset_date?: string
  status?: 'Disponível' | 'Em Uso' | 'Em Manutenção' | 'Inativo'
  observacoes?: string
  // Propriedade & Vínculo de funcionário
  categoria_propriedade?: VehicleOwnershipCategory
  funcionario_vinculado?: string
  // Seguro do veículo
  tem_seguro?: boolean
  seguradora?: string
  contato_sinistro?: string
  numero_apolice?: string
  validade_apolice?: string // YYYY-MM-DD ou ISO
  ultimo_aviso_apolice_em?: string
  // Sessão de trajeto ativa
  usuario_em_uso?: string
  uso_iniciado_em?: string
  uso_km_inicial?: number
  uso_origem_log_id?: string
  /** v0.0.868 — Peça 2: Troca de óleo e custo por km */
  proxima_troca_oleo_km?: number
  ultima_troca_oleo_km?: number
  ultima_troca_oleo_data?: string
  custo_total_acumulado?: number
  km_total_rodado?: number
  custo_por_km?: number
  expand?: {
    usuario_em_uso?: { id: string; name?: string; email: string; avatar?: string }
    funcionario_vinculado?: EmployeeModel
  }
}

export type VehicleUsageLogType = 'Início de Trajeto' | 'Chegada a Destino' | 'Fim de Trajeto'

export type VehicleAvariaTipo = 'interna' | 'externa' | 'sinistro'

export type SinistroNaturezaTipo =
  | 'colisao'
  | 'roubo_furto'
  | 'avaria_terceiros'
  | 'sinistro_carga'
  | 'outro'

export interface VehicleAvariaPessoaEnvolvida {
  id?: string
  nome: string
  documento: string // RG ou CPF
  cnh?: string
  telefone?: string
}

export interface VehicleAvariaVeiculoEnvolvido {
  id?: string
  modelo: string
  placa: string
}

export interface VehicleAvariaPonto {
  id: string
  x: number // percentual (0 a 100)
  y: number // percentual (0 a 100)
  zona?: string // label da área (ex: "Porta dianteira esquerda", "Capô")
  descricao: string // detalhe informado pelo técnico
  created_at?: string
}

// -------------------------------------------------------------
// LOG DE USO DE VEÍCULO (DIÁRIO DE BORDO)
// -------------------------------------------------------------
export type VehicleDivergenciaMotivoCodigo =
  | 'USO POR OUTRA EQUIPE'
  | 'USO PARTICULAR'
  | 'REMOÇÃO POR GUINCHO'
  | 'ERRO DE APONTAMENTO'
  | 'FALHA DO APLICATIVO'
  | 'ESTACIONAMENTO DISTANTE'
  | 'OUTRO - INDICAR:'

export interface VehicleUsageLogModel extends RecordModel {
  veiculo: string
  usuario: string
  tipo_registro: VehicleUsageLogType
  km: number
  destino?: string
  houve_avaria?: boolean
  tipo_avaria?: VehicleAvariaTipo
  tipo_sinistro?: SinistroNaturezaTipo | string
  avarias_pontos_json?: VehicleAvariaPonto[]
  observacoes_avarias?: string
  fotos_avarias?: string[]
  is_sinistro?: boolean
  avaria_pessoas_envolvidas?: VehicleAvariaPessoaEnvolvida[]
  avaria_veiculos_envolvidos?: VehicleAvariaVeiculoEnvolvido[]
  conserto_realizado?: boolean
  conserto_data?: string
  conserto_descricao?: string
  conserto_custo?: number
  conserto_responsavel?: string
  data_hora: string
  latitude?: number
  longitude?: number
  localizacao_precisao?: number
  sem_geolocalizacao?: boolean
  localizacao_texto?: string
  destino_conhecido_tipo?: string
  destino_conhecido_id?: string
  destino_texto?: string
  destino_latitude?: number
  destino_longitude?: number
  distancia_destino_metros?: number
  justificativa_chegada?:
    | 'MUDANÇA DE TRAJETO'
    | 'INDICAÇÃO INICIAL ERRADA'
    | 'FALHA DO APLICATIVO'
    | 'Outro: especificar'
    | string
  justificativa_texto?: string
  os_vinculada?: string
  os_numero?: string
  km_rodado_segmento?: number
  custo_deslocamento?: number
  tipo_custo_deslocamento?: 'projeto' | 'operacional'
  custo_lancamento_id?: string
  custo_km_utilizado?: number
  dentro_rodizio?: boolean
  destino_dentro_rodizio?: boolean
  rodizio_origem_ciencia?: string
  rodizio_ciencia_data?: string
  ciencia_rodizio?: boolean
  rodizio_popup_ciencia?: boolean
  rodizio_popup_data?: string
  km_manual_motivo?: string
  localizacao?: string
  distancia_metros_divergencia?: number
  divergencia_detectada?: boolean
  divergencia_tipo?: 'local' | 'km' | 'local_e_km' | string
  divergencia_km_anterior?: number
  divergencia_km_informado?: number
  divergencia_local_anterior?: string
  divergencia_local_informado?: string
  divergencia_distancia_metros?: number
  divergencia_motivo_codigo?: VehicleDivergenciaMotivoCodigo
  divergencia_motivo_outro?: string
  divergencia_respondida_em?: string
  expand?: {
    veiculo?: VehicleModel
    usuario?: { id: string; name?: string; email: string; avatar?: string }
    os_vinculada?: ServiceOrderModel
  }
}

// -------------------------------------------------------------
// GESTÃO DE SINISTROS & FICHA DE PROCEDIMENTOS (FROTA)
// -------------------------------------------------------------
export type SinistroSituacaoGeral =
  | 'Aberta'
  | 'Em andamento'
  | 'Em análise'
  | 'Aguardando seguro'
  | 'Resolvida'
  | 'Finalizada'

export type SinistroResponsabilidade =
  | 'Culpa do motorista da empresa'
  | 'Culpa de terceiro'
  | 'Responsabilidade compartilhada'
  | 'Sem culpado determinado'
  | 'Outro (especificado nas observações)'

export type SinistroAcaoStatus = 'Pendente' | 'Em andamento' | 'Concluída'

export interface SinistroChecklistAcao {
  id: string
  descricao: string
  responsavel: string
  prazo: string // YYYY-MM-DD
  status: SinistroAcaoStatus
  data_conclusao?: string // YYYY-MM-DD ou ISO
  observacoes?: string
  obrigatoria?: boolean
}

export type SinistroIndenizacaoTipo = 'a_pagar' | 'a_receber'
export type SinistroIndenizacaoStatus = 'Pendente' | 'Parcial' | 'Quitada' | 'Cancelada'

export interface SinistroIndenizacaoItem {
  id: string
  tipo: SinistroIndenizacaoTipo // 'a_pagar' (a terceiros) ou 'a_receber' (do seguro/terceiro)
  descricao: string
  favorecido_devedor?: string
  valor: number
  status: SinistroIndenizacaoStatus
  data_vencimento?: string
  data_quitacao?: string
  observacoes?: string
}

export type SinistroReparoTipoVeiculo = 'empresa' | 'terceiro'
export type SinistroReparoStatus = 'aguardando_orcamento' | 'em_reparo' | 'concluido' | 'cancelado'

export interface SinistroReparoVeiculoItem {
  id: string
  tipo_veiculo: SinistroReparoTipoVeiculo // veículo da empresa ou de terceiros
  identificacao: string // Placa / Modelo
  oficina?: string
  descricao_reparo: string
  status: SinistroReparoStatus
  valor_estimado?: number
  valor_final?: number
  data_inicio?: string
  data_conclusao?: string
}

export interface SinistroAuditTrailEntry {
  id: string
  data_hora: string
  usuario_id: string
  usuario_nome: string
  acao: string
  detalhes?: string
}

export interface VehicleSinistroProcedureModel extends RecordModel {
  usage_log: string
  veiculo?: string
  tipo_sinistro?: SinistroNaturezaTipo | string
  situacao_geral: SinistroSituacaoGeral
  responsabilidade?: SinistroResponsabilidade
  responsabilidade_detalhe?: string
  numero_bo?: string
  data_bo?: string
  seguradora_acionada?: boolean
  seguradora_nome?: string
  numero_sinistro_seguradora?: string
  data_acionamento_seguro?: string
  acoes_checklist_json?: SinistroChecklistAcao[]
  indenizacoes_json?: SinistroIndenizacaoItem[]
  reparos_veiculos_json?: SinistroReparoVeiculoItem[]
  observacoes_gestao?: string
  finalizado_por?: string
  finalizado_por_nome?: string
  data_finalizacao?: string
  trilha_auditoria_json?: SinistroAuditTrailEntry[]
  expand?: {
    usage_log?: VehicleUsageLogModel
    veiculo?: VehicleModel
    finalizado_por?: UserModel
  }
}

export type VehicleFuelType = 'Gasolina' | 'Etanol' | 'Diesel' | 'GNV' | 'Outro'

export interface VehicleRefuelingModel extends RecordModel {
  veiculo: string
  usuario: string
  km: number
  tipo_combustivel: VehicleFuelType
  valor_total: number
  litros: number
  foto_recibo?: string
  data_hora: string
  posto_combustivel?: string
  observacoes?: string
  /** v0.0.860 — tipo de pagamento: cartao | direto | particular */
  tipo_pagamento?: 'cartao' | 'direto' | 'particular'
  /** v0.0.860 — despesa operacional de origem (pagamento direto) */
  despesa_origem?: string
  /** v0.0.865 — níveis de fluidos verificados no abastecimento */
  nivel_oleo?: 'ok' | 'necessita_completar' | 'critico'
  nivel_radiador?: 'ok' | 'necessita_completar' | 'critico'
  /** v0.0.865 — "Concluído" no pop vermelho do nível crítico */
  fluidos_resolvido?: boolean
  /** v0.0.868 — Peça 2: valores de fluidos e despesa vinculada */
  valor_fluido_radiador?: number
  valor_oleo_motor?: number
  despesa_fluidos_origem?: string
  tipo_pagamento_fluidos?: 'cartao' | 'direto' | 'particular'
  expand?: {
    veiculo?: VehicleModel
    usuario?: { id: string; name?: string; email: string; avatar?: string }
  }
}

export interface VehicleOilChangeModel extends RecordModel {
  veiculo: string
  usuario: string
  data_hora: string
  km_troca: number
  intervalo_km: number
  proxima_troca_km: number
  marca_oleo: string
  tipo_oleo: string
  valor_total?: number
  comprovante?: string
  tipo_pagamento?: 'cartao' | 'direto' | 'particular'
  despesa_origem?: string
  observacoes?: string
  expand?: {
    veiculo?: VehicleModel
    usuario?: { id: string; name?: string; email: string; avatar?: string }
    despesa_origem?: any
  }
}

export interface VehicleExpenseModel extends RecordModel {
  veiculo: string
  tipo:
    | 'Combustível'
    | 'Manutenção Preventiva'
    | 'Manutenção Corretiva'
    | 'Sinistro / Acidente'
    | 'Pedágio'
    | 'IPVA / Seguro / Taxas'
    | 'Outro'
  data: string
  valor: number
  km_registro?: number
  litros?: number
  descricao: string
  fornecedor?: string
  motorista_responsavel?: string
  observacoes?: string
  expand?: {
    veiculo?: VehicleModel
  }
}

export type EmployeeStatus = 'Ativo' | 'Férias' | 'Desligado' | 'Inativo' | 'Afastado'

export type SancaoTipo =
  | 'Advertência Verbal'
  | 'Advertência Escrita'
  | 'Suspensão'
  | 'Demissão sem Justa Causa'
  | 'Demissão com Justa Causa'

export type SancaoStatusAprovacao =
  | 'submetida'
  | 'aprovada'
  | 'reprovada'
  | 'publicada'
  | 'aplicada'

export interface SancaoAdministrativa {
  id: string
  tipo: SancaoTipo
  data: string
  motivo: string
  duracao?: string // ex: "3 dias" para Suspensão
  dias_suspensao?: number
  registrado_em?: string
  // Workflow de aprovação gerencial
  status_aprovacao?: SancaoStatusAprovacao
  submetido_por_id?: string
  submetido_por_nome?: string
  submetido_em?: string
  aprovado_por_id?: string
  aprovado_por_nome?: string
  motivo_aprovacao_reprovacao?: string
  data_decisao_gestor?: string
  publicada_em?: string
  publicada_por_nome?: string
  aviso_conversado_previo?: boolean // Se quem publicou confirmou que já conversou verbalmente com o funcionário
  // Ciência do funcionário
  ciencia_funcionario?: boolean
  data_ciencia?: string
  houve_comunicacao_verbal_previa?: boolean // Resposta obrigatória do funcionário no ato da ciência
}

export interface HistoricoCargo {
  id: string
  data: string // data real de início do novo cargo
  cargo_de: string
  cargo_para: string
  observacao?: string
  atualizado_em?: string // timestamp de quando foi editado/criado
}

export interface FeriasItem {
  id?: string
  periodo_aquisitivo?: string
  periodo_aquisitivo_inicio?: string
  periodo_aquisitivo_fim?: string
  prazo_limite_gozo?: string
  data_inicio: string
  data_fim: string
  dias: number
  abono_pecuniario?: boolean
  dias_abono?: number
  status: 'Programada' | 'Concedida' | 'Cancelada' | 'Em Andamento' | 'Gozada'
  observacoes?: string
  observacao?: string
  ciencia_funcionario?: boolean
  data_ciencia_funcionario?: string
  inativa_contratado?: boolean
}
export type BeneficioTipo = 'VT' | 'VR' | 'Combustível' | 'Ajuda de Custo' | 'Bolsa de Estudo'

export interface BeneficioItem {
  id: string
  tipo?: BeneficioTipo
  nome?: string
  valor?: number
  desconto_percentual?: number
  tipo_desconto?: string
  descricao?: string
  ativo?: boolean
  // Ajuda de Custo:
  finalidade?: string
  // Bolsa de Estudo:
  curso?: string
  duracao?: string
  observacoes?: string
}

export type EmployeeItemCategoria = 'EPI' | 'Ferramenta' | 'Uniforme'
export type ToolEntregaTipo = 'Nova' | 'Reposição'
export type ToolMotivoReposicao = 'Desgaste Natural' | 'Mau Uso' | 'Extravio' | 'Furto'

export interface EmployeeItemModel extends RecordModel {
  funcionario: string
  categoria: EmployeeItemCategoria
  nome_item: string
  ca?: string // Certificado de Aprovação (para EPI)
  data_entrega: string
  data_validade_reposicao?: string // Para EPI e Uniforme
  tipo_entrega?: ToolEntregaTipo
  motivo_reposicao?: ToolMotivoReposicao
  valor_desconto?: number
  observacoes?: string
  ciencia_recebimento?: boolean
  data_ciencia_recebimento?: string
  ciencia_desconto?: boolean
  data_ciencia_desconto?: string
  texto_ciencia_desconto?: string
  expand?: {
    funcionario?: EmployeeModel
  }
}

export interface EmployeeAtestadoModel extends RecordModel {
  funcionario: string
  tipo?: string
  data_emissao: string
  dias_afastamento?: number
  cid?: string
  medico_crm?: string
  motivo?: string
  arquivo?: string // PocketBase file name
  observacoes?: string
  ciencia_gestor?: boolean
  ciencia_gestor_id?: string
  ciencia_gestor_nome?: string
  ciencia_gestor_data?: string
  expand?: {
    funcionario?: EmployeeModel
  }
}

export type EmployeeContractDocumentType =
  | 'Contrato de Trabalho'
  | 'Manual de Procedimentos'
  | 'Termo de Conduta'
  | 'Outro'

export interface EmployeeContractManualModel extends RecordModel {
  funcionario: string
  titulo: string
  tipo: EmployeeContractDocumentType
  versao?: string
  conteudo?: string
  arquivo?: string
  status?: 'pendente_aceite' | 'assinado' | 'arquivado'
  data_publicacao?: string
  aceite_realizado?: boolean
  aceite_data_hora?: string
  aceite_assinatura?: string
  aceite_ip?: string
  origem_upload?: boolean
  observacoes?: string
  criado_por_nome?: string
  expand?: {
    funcionario?: EmployeeModel
  }
}

export type TipoAcordoBancoHoras = 'nenhum' | 'tacito' | 'individual_escrito' | 'acordo_coletivo'

export interface DiaEscalaSemanal {
  trabalha: boolean
  entrada: string // "08:00"
  saida: string // "18:00"
  intervaloMinutos: number // 60
}

export type TipoRegimeEscala =
  | 'semanal_padrao' // Padrão semanal por dia (segunda a sexta, etc.)
  | '12x36_dia' // 12x36 Plantão Dia (07:00 às 19:00, 1h int)
  | '12x36_noite' // 12x36 Plantão Noite (19:00 às 07:00, noturno CLT)
  | '4x3_plantao' // 4x3 12h alternando Dia/Noite por ciclo
  | 'livre' // Terceirizados / sem jornada prevista

export type EscalaSemanal = {
  domingo: DiaEscalaSemanal
  segunda: DiaEscalaSemanal
  terca: DiaEscalaSemanal
  quarta: DiaEscalaSemanal
  quinta: DiaEscalaSemanal
  sexta: DiaEscalaSemanal
  sabado: DiaEscalaSemanal
  // Campos estendidos para regimes de ciclo e terceirizados (sem requerer nova coluna de banco)
  tipo_regime?: TipoRegimeEscala
  data_referencia_ciclo?: string // YYYY-MM-DD da primeira escala/plantão trabalhado
  intervalo_minutos_plantao?: number // padrão 60 min para plantão 12h
}

export interface EmployeeModel extends RecordModel {
  nome: string
  cargo: string
  cpf?: string
  rg?: string
  ctps?: string
  rg_orgao_emissor?: string
  data_nascimento?: string
  estado_civil?:
    | 'Solteiro(a)'
    | 'Casado(a)'
    | 'Divorciado(a)'
    | 'Viúvo(a)'
    | 'União Estável'
    | 'Outro'
  endereco_rua?: string
  endereco_numero?: string
  endereco_complemento?: string
  endereco_bairro?: string
  endereco_cidade?: string
  endereco_uf?: string
  endereco_cep?: string
  latitude?: number
  longitude?: number
  // Dados bancários (sensíveis)
  banco_nome?: string
  banco_agencia?: string
  banco_conta?: string
  banco_tipo_conta?: string
  banco_chave_pix?: string
  // Contato de emergência
  contato_emergencia_nome?: string
  contato_emergencia_parentesco?: string
  contato_emergencia_telefone?: string
  // Ciclo admissão / demissão
  motivo_desligamento?: string
  tipo_demissao?:
    | 'Sem justa causa pelo empregador'
    | 'Com justa causa pelo empregador'
    | 'Pedido de demissão pelo empregado'
    | 'Acordo mútuo (art. 484-A CLT)'
    | 'Término de contrato de experiência/prazo'
    | 'Outro'
  foto?: string
  email?: string
  telefone?: string
  tipo_contrato?: 'CLT' | 'PJ' | 'Estágio' | 'Terceirizado' | 'Contratado'
  cnpj?: string
  nao_provisionar_ferias_13?: boolean
  salario_base?: number
  jornada_semanal?: number
  horario_trabalho?: string
  banco_horas_saldo?: number
  folgas_trabalhadas?: number
  data_admissao?: string
  data_desligamento?: string
  status?: EmployeeStatus | 'Afastado'
  observacoes?: string
  historico_cargos?: HistoricoCargo[]
  sancoes?: SancaoAdministrativa[]
  historico_ferias?: FeriasItem[]
  beneficios?: BeneficioItem[]
  user?: string // vínculo opcional com users
  jornada_entrada_padrao?: string
  jornada_saida_padrao?: string
  jornada_intervalo_minutos?: number
  tipo_acordo_banco_horas?: TipoAcordoBancoHoras
  data_assinatura_acordo?: string
  tolerancia_minutos?: number
  limite_banco_horas_meses?: number
  escala_semanal?: EscalaSemanal
  // Dados CNH (Habilitação)
  cnh_numero?: string
  cnh_categoria?: string
  cnh_validade?: string
  cnh_primeira_habilitacao?: string
  // Departamento vinculado
  departamento?: string
  expand?: {
    departamento?: DepartmentModel
    user?: UserModel
  }
}

// -------------------------------------------------------------
// MODELOS DE DEPARTAMENTOS, METAS, COMISSÕES E COMPRAS
// -------------------------------------------------------------
export interface DepartmentModel extends RecordModel {
  nome: string
  codigo?: string
  descricao?: string
  responsavel?: string
  cor?: string
  ativo?: boolean
  expand?: {
    responsavel?: UserModel
  }
}

export interface SalesGoalModel extends RecordModel {
  ano: number
  mes?: number // 0 = anual, 1..12 = mensal
  consultor?: string
  meta_valor: number
  meta_quantidade?: number
  observacoes?: string
  expand?: {
    consultor?: UserModel
  }
}

export interface SalesCommissionModel extends RecordModel {
  consultor: string
  percentual_padrao: number
  percentual_servicos?: number
  percentual_produtos?: number
  percentual_recorrente?: number
  ativo?: boolean
  observacoes?: string
  expand?: {
    consultor?: UserModel
  }
}

export type PurchaseOrderStatus =
  | 'Rascunho'
  | 'Aguardando Aprovação'
  | 'Aprovado'
  | 'Aprovado com Ressalva'
  | 'Reprovado'
  | 'Recebido'
  | 'Cancelado'

export interface PurchaseOrderItem {
  id?: string
  descricao: string
  quantidade: number
  valor_unitario: number
  subtotal: number
  observacao?: string
}

export interface PurchaseOrderModel extends RecordModel {
  numero: string
  titulo: string
  solicitante: string
  fornecedor?: string
  fornecedor_nome?: string
  valor_total: number
  status: PurchaseOrderStatus
  itens_json?: PurchaseOrderItem[]
  justificativa_solicitacao?: string
  parecer_gestor?: string
  aprovado_por?: string
  data_aprovacao?: string
  previsao_entrega?: string
  ordem_servico?: string
  proposta?: string
  observacoes?: string
  expand?: {
    solicitante?: UserModel
    fornecedor?: SupplierModel
    aprovado_por?: UserModel
    ordem_servico?: ServiceOrderModel
    proposta?: ProposalModel
  }
}

// -------------------------------------------------------------
// MODELOS DE MULTAS E PONTUAÇÃO CNH
// -------------------------------------------------------------
export type CnhFineSeverity = 'Leve' | 'Média' | 'Grave' | 'Gravíssima'

export type CnhFineStatus =
  | 'notificada'
  | 'aguardando_indicacao'
  | 'indicado'
  | 'sem_indicacao_dobrada'
  | 'em_defesa'
  | 'paga'
  | 'cancelada'

export type CnhFineDecision = 'nenhuma' | 'indicar_condutor' | 'assumir_sem_indicacao'

export interface CnhFineModel extends RecordModel {
  funcionario: string
  veiculo?: string
  veiculo_placa?: string
  veiculo_modelo?: string
  veiculo_empresa?: boolean
  numero_auto: string
  data_infracao: string
  hora_infracao?: string
  data_notificacao?: string
  orgao_autuador: string
  descricao_infracao: string
  codigo_infracao?: string
  gravidade: CnhFineSeverity
  pontos: number
  valor_original?: number
  valor_final?: number
  prazo_indicacao_condutor?: string
  prazo_defesa?: string
  status: CnhFineStatus
  decisao_tipo?: CnhFineDecision
  condutor_indicado_nome?: string
  condutor_indicado_cpf?: string
  condutor_indicado_cnh?: string
  condutor_indicado_cnh_categoria?: string
  condutor_indicado_cnh_validade?: string
  multa_dobrada?: boolean
  ciencia_registrada?: boolean
  ciencia_data?: string
  ciencia_horario?: string
  ciencia_usuario_nome?: string
  ciencia_texto_concordancia?: string
  ciencia_ip?: string
  anexo_notificacao?: string
  data_pagamento?: string
  valor_pago?: number
  comprovante_pagamento?: string
  despesa_financeiro_id?: string
  observacoes?: string
  expand?: {
    funcionario?: EmployeeModel
    veiculo?: VehicleModel
  }
}

export interface CnhMonthlyReminderModel extends RecordModel {
  mes_referencia: string
  dia_execucao?: number
  data_execucao: string
  total_colaboradores_habilitados?: number
  total_pontos_acumulados_geral?: number
  colaboradores_alerta_json?: Array<{
    funcionario_id: string
    funcionario_nome: string
    cnh_numero: string
    cnh_categoria: string
    pontos: number
    limite_pontos: number
    percentual_atingido: number
    gravissimas: number
    status_alerta: 'critico' | 'atencao' | 'informativo'
  }>
  mensagem: string
  visualizado?: boolean
  visualizado_em?: string
  visualizado_por_nome?: string
}

// -------------------------------------------------------------
// MODELOS DE PARCEIRAS / TERCEIRIZADOS (ÁREA DE COLABORADORES)
// -------------------------------------------------------------
export interface PartnerCompanyModel extends RecordModel {
  razao_social: string
  nome_fantasia?: string
  cnpj: string
  responsavel_nome: string
  responsavel_telefone?: string
  responsavel_email?: string
  responsavel_user?: string
  telefone?: string
  email?: string
  cep?: string
  logradouro?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: string
  status?: 'Ativo' | 'Inativo'
  observacoes?: string
  expand?: {
    responsavel_user?: UserModel
  }
}

export interface PartnerEmployeeModel extends RecordModel {
  empresa: string
  nome_completo: string
  funcao: string
  telefone?: string
  status?: 'Ativo' | 'Inativo'
  observacoes?: string
  expand?: {
    empresa?: PartnerCompanyModel
  }
}

export type PartnerDocumentType =
  | 'NR-35'
  | 'NR-10'
  | 'NR-18'
  | 'NR-06'
  | 'ASO'
  | 'CNH'
  | 'Ficha de Integração'
  | 'Outros'

export interface PartnerDocumentModel extends RecordModel {
  empresa: string
  colaborador?: string
  is_responsavel?: boolean
  tipo_documento: PartnerDocumentType
  titulo: string
  numero_certificado?: string
  data_emissao?: string
  data_validade?: string
  arquivo?: string
  observacoes?: string
  expand?: {
    empresa?: PartnerCompanyModel
    colaborador?: PartnerEmployeeModel
  }
}

// -------------------------------------------------------------
// MODELOS DO MÓDULO DP / RH
// -------------------------------------------------------------
export interface EmployeeDocumentModel extends RecordModel {
  funcionario: string
  tipo_documento: string // RG, CPF, CNH, ASO, CTPS, Comprovante Residência, Outro
  titulo: string
  numero_registro?: string
  data_emissao?: string
  data_validade?: string
  arquivo?: string
  observacoes?: string
  expand?: {
    funcionario?: EmployeeModel
  }
}

export interface RhBenefitCatalogModel extends RecordModel {
  nome: string
  codigo?: string
  categoria?:
    | 'Alimentação / Refeição'
    | 'Transporte'
    | 'Saúde & Odonto'
    | 'Educação'
    | 'Auxílio / Custo'
    | 'Seguro / Previdência'
    | 'Outros'
  fornecedor_operadora?: string
  valor_padrao?: number
  percentual_desconto_clt?: number
  descricao?: string
  ativo?: boolean
}

export interface RhJobPositionModel extends RecordModel {
  titulo: string
  departamento?: string
  departamento_id?: string
  nivel?: string
  cbo?: string
  ordem?: number
  salario_piso?: number
  salario_medio?: number
  salario_teto?: number
  remuneracao_variavel?: string
  status_faixa?: 'sugerida' | 'oficial'
  descricao_perfil?: string
  requisitos_qualificacao?: string
  competencias_esperadas?: string
  ativo?: boolean
}

export type TalentStatus =
  | 'Novo'
  | 'Triagem'
  | 'Entrevista'
  | 'Banco de Reserva'
  | 'Contratado'
  | 'Desqualificado'

export interface RhTalentPoolModel extends RecordModel {
  nome_completo: string
  email: string
  telefone?: string
  cidade_uf?: string
  cargo_interesse: string
  pretensao_salarial?: number
  status?: TalentStatus
  resumo_experiencia?: string
  linkedin_portfolio?: string
  curriculo_arquivo?: string
  observacoes_rh?: string
  origem?: string
}

export interface ReviewCriterion {
  criterio: string
  nota: number
  comentario?: string
}

export interface RhPerformanceReviewModel extends RecordModel {
  funcionario: string
  ciclo_periodo: string
  data_avaliacao: string
  avaliador_nome?: string
  status?: 'Rascunho' | 'Concluída' | 'Cancelada'
  nota_geral?: number
  criterios_json?: ReviewCriterion[]
  pontos_fortes?: string
  pontos_melhoria?: string
  plano_desenvolvimento_pdi?: string
  comentarios_gerais?: string
  ciencia_colaborador?: boolean
  data_ciencia_colaborador?: string
  expand?: {
    funcionario?: EmployeeModel
  }
}

export interface EmployeeAccidentModel extends RecordModel {
  funcionario: string
  data_acidente: string
  hora_acidente?: string
  local_acidente?: string
  tipo_acidente?:
    | 'Típico (no local de trabalho)'
    | 'Trajeto (ida/volta do trabalho)'
    | 'Doença Ocupacional'
  gravidade?: 'Leve (sem afastamento)' | 'Moderada (afastamento temporário)' | 'Grave' | 'Fatal'
  houve_afastamento?: boolean
  dias_afastamento?: number
  descricao_ocorrencia: string
  parte_corpo_atingida?: string
  agente_causador?: string
  houve_cat?: boolean
  numero_cat?: string
  data_emissao_cat?: string
  arquivo_cat?: string
  medidas_preventivas_adotadas?: string
  expand?: {
    funcionario?: EmployeeModel
  }
}

export interface EmployeeCourseModel extends RecordModel {
  funcionario: string
  nome_curso: string
  instituicao?: string
  data_conclusao: string
  data_validade?: string
  carga_horaria?: number
  numero_certificado?: string
  status?: 'Válido' | 'Vencido' | 'Reciclagem Pendente'
  observacoes?: string
  expand?: {
    funcionario?: EmployeeModel
  }
}

export interface SerialNumberModel extends RecordModel {
  numero_serie: string
  produto?: string
  descricao_equipamento?: string
  cliente?: string
  ordem_servico?: string
  local_instalacao?: string
  data_instalacao?: string
  garantia_meses?: number
  data_fim_garantia?: string
  status?:
    | 'Estoque'
    | 'Instalado'
    | 'Em Garantia'
    | 'Garantia Expirada'
    | 'Em Manutenção'
    | 'Descartado'
  observacoes?: string
  expand?: {
    produto?: ProductModel
    cliente?: CustomerModel
  }
}

export interface InboundInvoiceItemDesmembramento {
  ativo: boolean
  fator_conversao: number // ex: 100 para rolo de 100m, 50 para pacote de 50un
  unidade_destino: string // ex: "m" ou "un" ou "Metro"
  quantidade_final: number // quantidade original * fator
}

export interface InboundInvoiceItem {
  codigo: string
  descricao: string
  nome_personalizado?: string // Nome editado pelo usuário antes de dar entrada
  produto_id?: string // ID do produto do catálogo vinculado
  produto_codigo?: string // Código do produto no catálogo
  produto_nome?: string // Nome oficial do produto no catálogo
  vinculo_automatico?: boolean // Se foi casado automaticamente com link pré-existente
  link_id?: string // ID do registro na collection nfe_item_links se houver
  ncm?: string
  cfop?: string
  unidade?: string
  quantidade: number
  preco_unitario: number
  subtotal: number
  movimentar_estoque?: boolean
  desmembramento?: InboundInvoiceItemDesmembramento
}

export interface NfeItemLinkModel extends RecordModel {
  supplier_cnpj?: string
  supplier_product_code?: string
  supplier_description?: string
  supplier_description_normalized?: string
  ncm?: string
  product: string
  custom_name?: string
  expand?: {
    product?: ProductModel
  }
}

export interface InboundInvoiceModel extends RecordModel {
  chave_acesso: string
  numero_nota: string
  serie?: string
  emitente_nome: string
  emitente_cnpj: string
  destinatario_cnpj?: string
  data_emissao?: string
  data_entrada?: string
  valor_total: number
  valor_produtos?: number
  status?:
    | 'Importada'
    | 'Manifestada'
    | 'Processada com Estoque'
    | 'Processada sem Estoque'
    | 'Cancelada'
  status_conferencia?: 'pendente' | 'em_conferencia' | 'conferida' | 'com_divergencia'
  conferido_por?: string
  data_conferencia?: string
  origem?: 'Upload XML Manual' | 'DF-e Automático Contra Empresa' | 'Digitação Manual'
  xml_raw?: string
  itens_json?: InboundInvoiceItem[]
  nao_movimentar_estoque?: boolean
  observacoes?: string
  manifestacao_tipo?: string
  manifestacao_status?: string
  manifestacao_data?: string
  manifestacao_protocolo?: string
  manifestacao_motivo?: string
  tipo_documento?: 'nfe' | 'nfse' | 'cte'
  url_danfe?: string
  data_cancelamento_provedor?: string
  situacao_provedor?: string
  financeiro_auto_gerado?: boolean
  dispensa_estoque_servico?: boolean
  pagamento_status?: 'pendente' | 'programado' | 'pago'
  pagamento_pago_em?: string
  pagamento_parcelas_json?: Array<{
    numero: number
    vencimento: string
    valor: number
    pago?: boolean
    observacao?: string
  }>
  carteira_pagamento?: string
  pagamento_observacoes?: string
  regras_aplicadas_json?: {
    manifestacao_automatica?: boolean
    entrada_financeiro_automatica?: boolean
    entrada_estoque_automatica?: boolean
    todos_itens_cadastrados?: boolean
    itens_sem_estoque_flag?: string[]
    detalhes?: string
  }
  status_automacao?:
    | 'Manifestada automaticamente'
    | 'Entrada financeira gerada'
    | 'Entrada no estoque gerada'
    | 'Entrada completa gerada'
    | 'Aguardando conferência manual'
    | 'Processamento manual'
    | 'Pendente'
  audit_log_json?: {
    data: string
    usuario: string
    acao: string
    detalhe: string
  }[]
}

export interface AutomationSettings {
  auto_manifestacao_nfe: boolean
  auto_entrada_financeiro: boolean
  auto_entrada_estoque: boolean
  ultimos_resultados_automacao_json?: {
    ultima_execucao?: string
    notas_processadas?: number
    notas_manifestadas?: number
    entradas_financeiras?: number
    entradas_estoque?: number
    aguardando_manual?: number
    status?: string
    mensagem?: string
  }
}

export interface DocTemplateModel extends RecordModel {
  nome: string
  tipo: 'Capa' | 'Proposta RD' | 'Contrato' | 'Garantia' | 'Pagamento' | 'Observações Padrão'
  modelo_capa?: 'Classica RD Azul' | 'Moderna Minimalista' | 'Corporativa Escura' | 'Clean Simples'
  titulo_padrao?: string
  subtitulo_padrao?: string
  conteudo_texto?: string
  condicoes_garantia?: string
  formas_pagamento?: string
  observacoes_gerais?: string
  responsavel_nome?: string
  responsavel_crea?: string
  ativo_padrao?: boolean
}

export interface StockLocationModel extends RecordModel {
  nome: string
  tipo: 'central' | 'veiculo' | 'tecnico' | 'deposito' | 'outro'
  responsavel_tecnico?: string
  veiculo_placa?: string
  veiculo_modelo?: string
  descricao?: string
  ativo?: boolean
  minimos_config?: Record<string, number> // map produtoId -> saldo_minimo
  expand?: {
    responsavel_tecnico?: { id: string; name?: string; email: string }
  }
}

export interface MaterialRequestItem {
  produtoId: string
  nome: string
  quantidade: number
  unidade?: string
  atendido?: boolean
  quantidade_atendida?: number
}

export interface MaterialRequestModel extends RecordModel {
  numero?: string
  ordem_servico?: string
  proposta?: string
  tecnico?: string
  localizacao_destino?: string
  status: 'Pendente' | 'Atendida' | 'Cancelada' | 'Atendida Parcial'
  itens_solicitados?: MaterialRequestItem[]
  observacoes?: string
  atendido_por?: string
  data_atendimento?: string
  expand?: {
    ordem_servico?: ServiceOrderModel
    proposta?: ProposalModel
    tecnico?: UserModel
    localizacao_destino?: StockLocationModel
    atendido_por?: UserModel
  }
}

export interface StockDeliveryItem {
  id: string
  produtoId: string
  codigo?: string
  nome: string
  unidade: string
  categoria?: 'Material' | 'Ferramenta' | 'Uniforme' | 'EPI' | 'Geral'
  quantidade_enviada: number
  quantidade_recebida: number
  confirmado: boolean
  divergencia: boolean
  divergencia_motivo?: string
  negado?: boolean
  motivo_negacao?: string
  data_confirmacao?: string
  movimento_saida_id?: string
  movimento_entrada_id?: string
}

export interface StockDeliveryModel extends RecordModel {
  numero?: string
  tecnico: string
  localizacao_origem: string
  localizacao_destino: string
  ordem_servico?: string
  proposta?: string
  tipo_origem?: 'proposta_os' | 'transferencia_manual' | 'avulso'
  status: 'pendente' | 'confirmado_parcial' | 'confirmado_total' | 'cancelado' | 'negado'
  itens: StockDeliveryItem[]
  observacoes?: string
  enviado_por?: string
  data_envio?: string
  data_conclusao_termo?: string
  termo_assinado_por_nome?: string
  termo_hash?: string
  expand?: {
    tecnico?: UserModel
    localizacao_origem?: StockLocationModel
    localizacao_destino?: StockLocationModel
    ordem_servico?: ServiceOrderModel
    proposta?: ProposalModel
    enviado_por?: UserModel
  }
}
export interface StockMovementModel extends RecordModel {
  produto: string
  tipo: 'entrada' | 'saida'
  quantidade: number
  motivo: 'venda' | 'compra' | 'ajuste' | 'perda' | 'os' | 'producao' | 'transferencia'
  data: string
  observacoes?: string
  usuario?: string
  localizacao_origem?: string
  localizacao_destino?: string
  expand?: {
    produto?: ProductModel
    usuario?: { name?: string; email?: string }
    localizacao_origem?: StockLocationModel
    localizacao_destino?: StockLocationModel
  }
}

export interface QuoteItemModel extends RecordModel {
  orcamento: string
  ambiente?: string
  grupo_nome?: string
  produto?: string
  nome_item?: string
  quantidade?: number
  preco_unitario: number
  desconto_percentual?: number
  subtotal?: number
  tipo_item?: 'produto' | 'servico'
  sistema_id?: string
  sistema_nome?: string
  expand?: {
    produto?: ProductModel
    sistema_id?: SystemModel
  }
}

export interface QuoteModel extends RecordModel {
  numero: string
  versao?: string
  historico_versoes?: ProposalVersionSnapshot[]
  cliente: string
  endereco_execucao?: string
  ambiente?: string
  data_emissao?: string
  validade?: string
  status?: 'Rascunho' | 'Enviado' | 'Aprovado' | 'Recusado' | 'Convertido' | 'Expirado'
  observacoes?: string
  modalidade?: 'Venda' | 'Locação'
  modalidade_recorrente?: 'Locação' | 'Manutenção' | 'Monitoramento' | 'Portaria Remota' | 'Outra'
  meses_locacao?: number
  taxa_implantacao?: number
  desconto_geral?: number
  desconto_servicos_valor?: number
  desconto_servicos_tipo?: 'percentual' | 'valor'
  desconto_materiais_valor?: number
  desconto_materiais_tipo?: 'percentual' | 'valor'
  meios_pagamento?: string[]
  forma_pagamento_tipo?: string
  forma_pagamento_detalhe?: string
  contato_aos_cuidados?: string
  prazo_execucao?: string
  prazos_agrupamento?: 'ambiente' | 'sistema'
  prazos_por_grupo?: Array<{ nome: string; prazo: string; dias?: number }>
  tempo_estimado_horas?: number
  tempo_estimado_editado?: boolean
  tempo_estimado_manual_horas?: number
  estrutura_equipe_sugerida?: string
  estrutura_equipe_manual?: string
  ocultar_valores_servicos?: boolean
  expand?: {
    cliente?: CustomerModel
    endereco_execucao?: ClientAddressModel
    'quote_items(orcamento)'?: QuoteItemModel[]
  }
}

export type ProposalStatus =
  | 'Rascunho'
  | 'Enviada'
  | 'Aceita'
  | 'Em Andamento'
  | 'Concluída'
  | 'Rejeitada'
  | 'Contrato Gerado'
  | 'Descartada'

export type StatusAprovacaoCondicoes =
  | 'nenhuma'
  | 'pendente'
  | 'aprovada'
  | 'reprovada'
  | 'aprovado'
  | 'reprovado'
  | 'negociacao'
  | 'contraproposta'

export interface ProposalVersionSnapshot {
  versao: string
  data_alteracao: string
  usuario?: string
  usuario_nome?: string
  descricao_resumo?: string
  valor?: number
  numero?: string
}

export interface ProposalVersionRecord extends RecordModel {
  proposta: string
  versao: string
  numero: string
  snapshot_proposta: any
  snapshot_itens: any[]
  valor_total?: number
  criado_por?: string
  observacao_versao?: string
  expand?: {
    proposta?: ProposalModel
    criado_por?: { id: string; name?: string; email: string }
  }
}

export interface ProposalEmailHistoryItem {
  data_envio: string
  destinatario: string
  assunto: string
  enviado_por?: string
  sucesso: boolean
  erro?: string | null
}

export interface ProposalModel extends RecordModel {
  numero: string
  versao?: string
  historico_versoes?: ProposalVersionSnapshot[]
  historico_envios_email?: ProposalEmailHistoryItem[]
  proposta_pai?: string
  cliente?: string
  endereco_execucao?: string
  public_token?: string
  respondido_em?: string
  motivo_recusa?: string
  cliente_ip?: string
  descricao?: string
  valor?: number
  data?: string
  validade?: string
  status?: ProposalStatus
  orcamento_origem?: string
  modalidade?: 'Venda' | 'Locação'
  meses_locacao?: number
  taxa_implantacao?: number
  indice_reajuste?: string
  modelo_capa?: string
  condicoes_pagamento_texto?: string
  condicoes_garantia_texto?: string
  observacoes_padrao_texto?: string
  meios_pagamento?: string[]
  forma_pagamento_tipo?: string
  forma_pagamento_detalhe?: string
  contato_aos_cuidados?: string
  prazo_execucao?: string
  prazos_agrupamento?: 'ambiente' | 'sistema'
  prazos_por_grupo?: Array<{ nome: string; prazo: string; dias?: number }>
  ocultar_valores_servicos?: boolean
  vendedor?: string
  desconto_servicos_valor?: number
  desconto_servicos_tipo?: 'percentual' | 'valor'
  desconto_materiais_valor?: number
  desconto_materiais_tipo?: 'percentual' | 'valor'
  frete?: number
  parcelas_json?: Array<{ numero: number; vencimento: string; valor: number }>
  // Blocos 2 e 3: Tabela aplicada, override e pendência de aprovação
  tabela_preco_id?: string
  tabela_preco_nome?: string
  ajuste_servicos_percentual?: number
  ajuste_produtos_percentual?: number
  condicoes_override?: boolean
  status_aprovacao_condicoes?: StatusAprovacaoCondicoes
  solicitante_aprovacao_id?: string
  solicitante_aprovacao_nome?: string
  data_solicitacao_aprovacao?: string
  detalhes_solicitacao_condicoes?: {
    tabela_anterior_nome?: string
    tabela_solicitada_nome?: string
    tabela_solicitada_id?: string
    ajuste_servicos_solicitado?: number
    ajuste_produtos_solicitado?: number
    motivo_solicitacao?: string
  }
  aprovador_id?: string
  aprovador_nome?: string
  aprovador_email?: string
  origem_aprovacao?: string
  trilha_aprovacao?: any[]
  data_decisao_aprovacao?: string
  parecer_aprovacao?: string
  contraproposta_json?: {
    gestor_id?: string
    gestor_nome?: string
    data?: string
    tabela_id?: string
    tabela_nome?: string
    ajuste_servicos_percentual?: number
    ajuste_produtos_percentual?: number
    observacao?: string
    status?: string
    data_resposta?: string
    nova_justificativa?: string
    tabela_contraproposta_id?: string
    tabela_contraproposta_nome?: string
    ajuste_servicos_contraproposta?: number
    ajuste_produtos_contraproposta?: number
    observacao_gestor?: string
    data_contraproposta?: string
  }
  expand?: {
    cliente?: CustomerModel
    endereco_execucao?: ClientAddressModel
    orcamento_origem?: QuoteModel
    proposta_pai?: ProposalModel
    vendedor?: { id: string; name?: string; email: string }
  }
}

export type ContractTipo =
  | 'Misto'
  | 'Locação de Equipamentos'
  | 'Monitoramento de Alarmes e Imagens'
  | 'Portaria Remota'
  | 'Manutenção Corretiva e Preventiva'
  | 'Alocação de Mão de Obra'
  | 'Fornecimento de Software'
  | 'Venda com Serviços'
  | 'Outro'

export interface ContractRescisaoDados {
  data_rescisao: string
  motivo?: string
  saldo_devedor_total: number
  percentual_multa: number // 50%
  multa_valor: number
  forma_cobranca: 'unica' | 'parcelada'
  numero_parcelas: number
  parcelas?: Array<{
    numero: number
    valor: number
    vencimento: string
    fatura_id?: string
  }>
  faturas_geradas_ids?: string[]
  registrado_em: string
  registrado_por_nome?: string
}

export interface ContractModel extends RecordModel {
  numero: string
  nome?: string
  cliente: string
  endereco_execucao?: string
  valor_mensal: number
  data_inicio?: string
  data_fim?: string
  recorrente?: boolean
  automatico?: boolean
  intervalo?: 'Mensal' | 'Quinzenal' | 'Semanal'
  dia_referencia?: number
  status?: 'Ativo' | 'Pausado' | 'Encerrado' | 'Cancelado'
  proposta_id?: string
  descricao?: string
  modalidade?: 'Venda' | 'Locação'
  meses_locacao?: number
  taxa_implantacao?: number
  indice_reajuste?: 'IPCA' | 'IGP-M' | 'INPC' | 'Fixo' | 'Outro'
  periodo_reajuste?: 'Anual' | 'Semestral' | 'Bienal' | 'Nenhum'
  centro_custo?: string
  vendedor?: string
  // Novos campos: tipos, composição, vinculação e fiscal
  // v0.0.625 — Contrato Misto: componentes (principal único + adicionais) gravados em componentes_json
  tipo_contrato?: ContractTipo
  tipo_contrato_outro?: string
  componentes_json?: ContractComponenteConfig[] | string // Contrato Misto
  // Itens de PRODUTO: faturamento único (Venda) × mensalidade (Locação)
  valor_locacao_mensal?: number
  equipamentos_instalados?: boolean
  contrato_atrelado_proposta?: boolean
  custo_materiais?: number
  incluir_servicos_locacao?: boolean
  markup?: number
  composicao_tipo?: 'proposta' | 'manual'
  composicao_campos?: Record<string, any>
  documento_fiscal_tipo?: 'nfe' | 'nfse'
  lc116_codigo?: string
  // Cláusulas e condições financeiras/operacionais (Frente 2)
  tipo_pagamento?: 'Boleto Bancário' | 'Pix' | 'Transferência Bancária' | 'Outro'
  dia_vencimento?: number
  dia_emissao?: number
  valor_visita_improdutiva?: number
  prazo_chamado_ordinario?: string
  prazo_chamado_urgente?: string
  rescisao_dados?: ContractRescisaoDados
  data_rescisao?: string
  multa_rescisoria_valor?: number
  dias_semana?: string[]
  clausulas_personalizadas?: Record<string, string>
  itens_json?: ContractItemComposition[] | string
  expand?: {
    cliente?: CustomerModel
    endereco_execucao?: ClientAddressModel
    proposta_id?: ProposalModel
    vendedor?: { id: string; name?: string; email: string }
  }
}

export interface ContractComponenteConfig {
  tipo: string
  papel: 'principal' | 'adicional'
}

export interface ContractItemComposition {
  id?: string
  produtoId?: string
  tipo_item: 'produto' | 'servico'
  nome: string
  quantidade: number
  preco: number
  subtotal: number
  // Cobrança recorrente vs informativo
  cobrar_mensalmente?: boolean
  informativo?: boolean
  // v0.0.624 — Itens de PRODUTO: modalidade Venda (faturamento único) × Locação (mensalidade)
  modalidade_item?: 'Venda' | 'Locacao'
  valor_mensal_locacao?: number
  // Códigos fiscais
  ncm?: string
  cfop?: string
  codigo_municipal?: string
  lc116?: string
  cnae?: string
}

export interface ServiceOrderNoteModel extends RecordModel {
  os: string
  texto: string
  criado_por?: string
  expand?: {
    criado_por?: { name?: string; email?: string }
  }
}

export interface ServiceOrderItemModel extends RecordModel {
  os: string
  produto?: string
  tipo_item?: 'produto' | 'servico'
  nome_item?: string
  quantidade?: number
  preco_unitario?: number
  subtotal?: number
  expand?: {
    produto?: ProductModel
  }
}

export type OSPausaMotivo =
  | 'Refeição'
  | 'Buscar/Receber Material'
  | 'Fim de Expediente'
  | 'Atendimento Emergencial'
  | 'Interrupção'

export interface OSPausaRegistro {
  id?: string
  motivo: OSPausaMotivo
  inicio: string // Hora ou Data/Hora de início da pausa
  fim?: string // Hora ou Data/Hora de término da pausa
  cliente_id?: string // Seleção de cliente cadastrado para Atendimento Emergencial
  cliente_nome?: string // Nome do cliente selecionado ou livre digitação caso não cadastrado
  descricao_interrupcao?: string // Descrição obrigatória/editável para motivo Interrupção
  observacao?: string
}

export type OSMotivoAbertura =
  | 'Manutenção Corretiva'
  | 'Manutenção Preventiva'
  | 'Instalação'
  | 'Vistoria'
  | 'Outro'

export type OSMovimentoSerieTipo = 'entrada' | 'saida'

export interface OSItemNumeroSerie {
  id: string
  item: string
  tipo: OSMovimentoSerieTipo // 'entrada' | 'saida'
  numero_serie: string
  observacao?: string
}

export type OSStatusConclusao = 'Concluído sem pendências'

export interface ServiceOrderModel extends RecordModel {
  numero: string
  cliente?: string
  descricao?: string
  responsavel?: string
  prioridade?: 'Baixa' | 'Media' | 'Alta' | 'Urgente'
  status?: 'Aberta' | 'Em Andamento' | 'Aguardando Pecas' | 'Pendente' | 'Concluida' | 'Cancelada'
  data_abertura?: string
  data_conclusao?: string
  total?: number
  hora_inicio?: string
  hora_fim?: string
  foto_url?: string
  foto_arquivo?: string
  pausas_json?: OSPausaRegistro[]
  veiculo_utilizado?: string
  numero_serie_instalado?: string
  // 1. Datas e horários previstos
  data_inicio_prevista?: string
  horario_inicio_previsto?: string
  data_conclusao_prevista?: string
  horario_conclusao_previsto?: string
  // 2. Execução com botões e registro automático
  data_inicio_real?: string
  hora_inicio_real?: string
  data_fim_real?: string
  hora_fim_real?: string
  // 3. Motivo, Observações e Relatório
  motivo_abertura?: OSMotivoAbertura
  motivo_abertura_outro?: string
  observacoes_motivo?: string
  observacoes?: string
  relatorio_atividade?: string
  // 4. Itens com número de série entradas/saídas
  itens_serie_json?: OSItemNumeroSerie[]
  // 5. Materiais utilizados (cache/json)
  materiais_utilizados_json?: any[]
  // 6. Conclusão da atividade e pendências
  status_conclusao?: OSStatusConclusao
  pendencias_descricao?: string
  proposta_origem?: string
  custo_atendimento?: number
  foto_gps_latitude?: number
  foto_gps_longitude?: number
  foto_gps_precisao?: number
  foto_gps_texto?: string
  foto_timestamp?: string
  assinatura_tecnico?: string
  assinatura_tecnico_arquivo?: string
  assinatura_tecnico_data?: string
  assinatura_cliente?: string
  assinatura_cliente_arquivo?: string
  assinatura_cliente_nome?: string
  assinatura_cliente_data?: string
  endereco_execucao?: string
  fotos_galeria_json?: Array<{
    url: string
    arquivo?: string
    timestamp?: string
    gps_texto?: string
    legenda?: string
    latitude?: number
    longitude?: number
  }>
  expand?: {
    cliente?: CustomerModel
    endereco_execucao?: ClientAddressModel
    responsavel?: { name?: string; email?: string }
    proposta_origem?: ProposalModel
  }
}

export interface InvoiceItemModel extends RecordModel {
  fatura: string
  produto?: string
  nome_item?: string
  quantidade?: number
  preco_unitario?: number
  subtotal?: number
  custo_unitario?: number
  ncm?: string
  cfop?: string
  codigo_emissao?: string
  codigo_municipal?: string
  cnae?: string
  lc116?: string
  aliquota_icms?: number
  aliquota_ipi?: number
}

export interface StatusChangeLog {
  data: string
  usuario?: string
  usuario_nome?: string
  status_anterior: string
  novo_status: string
  motivo?: string
  tem_erro?: boolean
  tipo_evento?: 'erro' | 'aviso' | 'transicao' | string
  etapa_falha?: string
}

export type InvoiceStatus =
  | 'Rascunho'
  | 'Emitida'
  | 'Parcialmente Paga'
  | 'Paga'
  | 'Vencida'
  | 'Cancelada'

export type SplitBlockStatus =
  | 'Pendente'
  | 'Pago'
  | 'Vencido'
  | 'Cancelado'
  | 'Autorizada'
  | 'autorizada'
  | 'Erro'
  | 'NaoEmitida'

// Composição do recebimento/pagamento registrada na baixa da fatura
// (v0.0.981 — contas a receber; contas a pagar numa rodada própria).
// A soma é SEMPRE calculada: emissão + acréscimos − retenções.
export interface PagamentoDetalhe {
  versao: number
  registrado_em: string
  registrado_por: string
  registrado_por_nome: string
  valor_emissao: number
  acrescimos: {
    multa: number
    juros_mora: number
    outras_taxas: number
  }
  retencoes: {
    retencao_imposto: number
    descontos: number
  }
  valor_efetivo: number
  observacoes: string
}

export interface InvoiceModel extends RecordModel {
  numero: string
  cliente: string
  endereco_execucao?: string
  tipo: 'servico' | 'produto'
  data_emissao?: string
  data_vencimento?: string
  status?: InvoiceStatus
  valor?: number
  numero_rps?: string
  serie_rps?: string
  numero_nfe_oficial?: string
  serie_nfe_oficial?: string
  numero_nfe?: string
  numero_nfse?: string
  numeracao_avancada_info?: string
  custo_total?: number
  margem?: number
  provedor?: 'nuvem_fiscal' | 'focus_nfe' | 'enotas' | 'manual'
  numero_provedor?: string
  url_provedor?: string
  contrato_id?: string
  link_os?: string
  link_orcamento?: string
  link_proposta?: string
  observacoes?: string
  historico_status?: StatusChangeLog[]
  fatura_pai?: string
  nota_divisao?: 'unica' | 'desdobrada_produto' | 'desdobrada_servico' | 'mae'
  tipo_documento_financeiro?: 'nota_fiscal' | 'recebivel' | 'fatura_mae'
  lancamento_financeiro_auto?: boolean
  financeiro_status_detalhe?: string
  financeiro_lancamento_id?: string
  pagamento_status?: 'pendente' | 'programado' | 'pago'
  pagamento_data?: string
  pagamento_carteira?: string
  pagamento_observacoes?: string
  pagamento_parcelas_json?: Array<{
    numero?: number
    vencimento: string
    valor: number
    pago?: boolean
    observacao?: string
  }>
  // Detalhamento do pagamento (v0.0.981, contas a receber): composição da
  // baixa gravada pelo modal "Marcar como Paga" — invoice.valor NUNCA muda.
  pagamento_detalhe_json?: PagamentoDetalhe
  pagamento_detalhe_por?: string
  pagamento_detalhe_em?: string
  pagamento_detalhe_expand?: any
  valor_frete?: number
  valor_desconto?: number
  valor_produtos?: number
  valor_servicos?: number
  status_produto?: SplitBlockStatus | string
  status_servico?: SplitBlockStatus | string
  data_vencimento_produto?: string
  data_vencimento_servico?: string
  data_pagamento_produto?: string
  data_pagamento_servico?: string
  carteira?: string
  carteira_produto?: string
  carteira_servico?: string
  comprovante_foto?: string
  st_confirmado?: boolean
  st_data_recolhimento?: string
  st_guia_numero?: string
  st_observacoes?: string
  expand?: {
    cliente?: CustomerModel
    endereco_execucao?: ClientAddressModel
    link_proposta?: ProposalModel
    link_os?: ServiceOrderModel
    fatura_pai?: InvoiceModel
    carteira?: FinancialWalletModel
    carteira_produto?: FinancialWalletModel
    carteira_servico?: FinancialWalletModel
    contrato_id?: ContractModel
  }
}

export interface ExpenseModel extends RecordModel {
  descricao: string
  categoria:
    | 'Compras'
    | 'Salários'
    | 'Marketing'
    | 'Aluguel'
    | 'Utilidades'
    | 'Impostos'
    | 'Transporte'
    | 'Software'
    | 'Outros'
  valor: number
  data?: string
  status?: 'Paga' | 'Pendente'
  forma_pagamento?: 'Pix' | 'Cartao' | 'Boleto' | 'Transferencia' | 'Dinheiro'
  observacoes?: string
  centro_custo?: string
  link_nota_entrada?: string
  numero_nota?: string
  fornecedor?: string
  historico_status?: StatusChangeLog[]
  carteira?: string
  pagamento_detalhe_json?: any
  pagamento_detalhe_por?: string
  pagamento_detalhe_em?: string
  expand?: {
    link_nota_entrada?: InboundInvoiceModel
    carteira?: FinancialWalletModel
  }
}

export interface FinancialWalletModel extends RecordModel {
  nome: string
  tipo: 'Conta Bancária' | 'Caixa Físico' | 'PIX' | 'Outro'
  banco?: string
  agencia?: string
  conta?: string
  saldo_inicial?: number
  ativo: boolean
  observacoes?: string
}

export interface FiscalSettingsModel extends RecordModel {
  singleton_key: string
  empresa_razao_social?: string
  empresa_cnpj?: string
  empresa_ie?: string
  empresa_im?: string
  regime_tributario?: 'Simples Nacional' | 'Lucro Presumido' | 'Lucro Real' | 'MEI'
  aliquota_padrao_icms?: number
  aliquota_padrao_ipi?: number
  provedor?: 'nuvem_fiscal' | 'focus_nfe' | 'enotas' | 'nenhum'
  ambiente?: 'producao' | 'homologacao'
  token_nuvem_fiscal?: string
  token_homologacao_focus?: string
  token_producao_focus?: string
  client_id_focus?: string
  client_secret_focus?: string
  token_enotas?: string
  conectado?: boolean
  auto_manifestacao_nfe?: boolean
  auto_entrada_financeiro?: boolean
  auto_entrada_estoque?: boolean
  ultimos_resultados_automacao_json?: any
  motivo_conexao?: string
  simples_anexo?: string
  simples_aliquota_efetiva?: number
  simples_faixa_rbt12?: number
  cnae_principal?: string
  cnaes_secundarios?: string[]
  serie_nfse?: string
  proximo_numero_nfse?: number
  ultimo_numero_nfse_autorizado?: number
  ultimo_numero_nfse_oficial?: number
  serie_nfe?: string
  proximo_numero_nfe?: number
  ultimo_numero_nfe_autorizado?: number
  verificacao_automatica_numeracao?: boolean
  focus_account_token?: string
  codigo_tributacao_municipal?: string
  numeracao_ajuste_manual?: boolean
  numeracao_ajuste_manual_em?: string
  c_class_trib_nf?: string
  codigo_classificacao_tributaria_federal?: string
}

export type UserRole = 'Admin' | 'Financeiro' | 'Operador' | 'Consultor'

export async function getNextSequence(collection: string, prefix: string): Promise<string> {
  try {
    const { default: pb } = await import('@/lib/pocketbase/client')
    // Coleções que usam 'codigo' em vez de 'numero' (products e projects gravam seus códigos em 'codigo')
    const codeField = collection === 'products' || collection === 'projects' ? 'codigo' : 'numero'
    let records: any[] = []
    try {
      records = await pb.collection(collection).getFullList({
        filter: `${codeField} ~ "${prefix}-"`,
        fields: codeField,
      })
    } catch {
      // Se falhar a query pelo campo principal, tenta sem filtro
      records = []
    }

    let maxNum = 0
    const regex = new RegExp(`^${prefix}-(\\d+)`, 'i')
    records.forEach((r: any) => {
      const valStr = r[codeField] || r.codigo || r.numero
      const match = valStr?.match(regex)
      if (match && match[1]) {
        const val = parseInt(match[1], 10)
        if (!isNaN(val) && val > maxNum) {
          maxNum = val
        }
      }
    })

    if (maxNum > 0) {
      return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`
    }

    // Fallback: se não encontrou com prefixo, tenta contar registros gerais
    const list = await pb
      .collection(collection)
      .getList(1, 1, { sort: '-created' })
      .catch(() => null)
    const count = (list?.totalItems ?? 0) + 1
    return `${prefix}-${String(count).padStart(3, '0')}`
  } catch (_) {
    return `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`
  }
}

export type TimeClockType = 'entrada' | 'intervalo_saida' | 'intervalo_retorno' | 'saida'

export interface TimeClockEntryModel extends RecordModel {
  funcionario: string
  tipo: TimeClockType
  timestamp_servidor: string
  origem: 'app' | 'web' | 'ajuste_manual'
  foto?: string
  latitude?: number
  longitude?: number
  localizacao_precisao?: number
  localizacao_texto?: string
  sem_geolocalizacao?: boolean
  hash_anterior?: string
  hash_registro: string
  ip_origem?: string
  user_agent?: string
  expand?: {
    funcionario?: UserModel
  }
}

export type TimeAdjustmentType = 'inclusao_manual' | 'estorno' | 'correcao_horario'
export type TimeAdjustmentStatus = 'pendente' | 'aprovado' | 'rejeitado'

// Fase 1 do DP (folha): tipos da coleção folha_aprovacoes (migration 1786695118021).
export type DecisaoHoraExtra = 'pagar' | 'banco' | 'sem_decisao'
export type FolhaAprovacaoTipoLancamento = 'hora_extra' | 'falta' | 'aprovacao_mensal'
export type FolhaAprovacaoStatus = 'validado' | 'pendente'

export interface FolhaAprovacaoModel extends RecordModel {
  colaborador: string
  nome_colaborador?: string
  ano: number
  mes: number
  data_referencia?: string
  tipo_lancamento: FolhaAprovacaoTipoLancamento
  minutos?: number
  decisao: DecisaoHoraExtra
  status: FolhaAprovacaoStatus
  justificativa?: string
  observacao?: string
  aprovado_por?: string
  data_aprovacao?: string
  snapshot_json?: string
}

export interface TimeAdjustmentModel extends RecordModel {
  funcionario: string
  registro_original?: string
  tipo_ajuste: TimeAdjustmentType
  tipo_marcacao: TimeClockType
  data_referencia: string
  horario_ajustado: string
  justificativa: string
  status: TimeAdjustmentStatus
  solicitado_por?: string
  aprovado_por?: string
  data_aprovacao?: string
  parecer_gestor?: string
  expand?: {
    funcionario?: UserModel
    registro_original?: TimeClockEntryModel
    solicitado_por?: UserModel
    aprovado_por?: UserModel
  }
}

export type TimeBankMovementType =
  | 'credito'
  | 'debito'
  | 'compensacao_folga'
  | 'ajuste_gestor'
  | 'pagamento_rescisao'
  | 'pagamento_expirado'

export type TimeBankStatusLiquidacao = 'pendente' | 'compensado' | 'a_pagar' | 'pago'

export interface TimeBankMovementModel extends RecordModel {
  funcionario: string
  tipo: TimeBankMovementType
  minutos: number // positivo para crédito/estorno, negativo ou magnitude conforme contexto
  data_referencia: string
  data_limite_compensacao?: string
  saldo_apos_minutos?: number
  status_liquidacao?: TimeBankStatusLiquidacao
  origem_lancamento?: 'apuracao_automatica' | 'manual_gestor' | 'rescisao'
  observacao?: string
  registrado_por?: string
  expand?: {
    funcionario?: UserModel
    registrado_por?: UserModel
  }
}

export type CompanyTipoOperacao = 'Ambos' | 'Produtos' | 'Serviços'

export interface CompanySettingsModel extends RecordModel {
  singleton_key: string
  nome?: string
  logo?: string
  logo_url?: string
  assinatura_url?: string
  /** Assinatura manuscrita do CONTADOR (Carta de Isenção — bloco NOBILIS). */
  assinatura_contador_url?: string
  /** Carimbo da CONTABILIDADE (Carta de Isenção — embutido sobre a linha do contador, v0.0.707). */
  carimbo_contabilidade_url?: string
  /** Dados da EMPRESA PARCEIRA — Coberturas (v0.0.711): endereço/CNPJ/contato e
   * imagens (assinatura e logomarca, data URL PNG) embutidas nos layouts docx. */
  /** Nome/razão social da parceira — vai abaixo da assinatura no .docx (v0.0.723). */
  parceiro_nome?: string
  parceiro_endereco?: string
  parceiro_cnpj?: string
  parceiro_contato_nome?: string
  parceiro_contato_info?: string
  parceiro_assinatura_url?: string
  parceiro_logomarca_url?: string
  cnpj?: string
  ie?: string
  endereco?: string
  latitude?: number
  longitude?: number
  email_contato?: string
  telefone?: string
  slogan?: string
  responsavel_tecnico?: string
  crea_responsavel?: string
  chave_pix?: string
  dados_bancarios?: string
  banco_nome?: string
  agencia?: string
  conta?: string
  favorecido?: string
  texto_padrao_proposta?: string
  texto_padrao_garantia?: string
  texto_padrao_pagamento?: string
  texto_padrao_observacoes?: string
  meios_pagamento_disponiveis?: string[]
  cnaes?: string[]
  tipo_operacao?: CompanyTipoOperacao
  custo_deslocamento_km?: number
  codigo_tributacao_municipal?: string
  c_class_trib_nf?: string
  codigo_classificacao_tributaria_federal?: string
}

// Helper de cálculo de locação conforme Regra do Item 25:
// o custo dos materiais é multiplicado pelo markup, criando o valor de venda
// e esse valor deve ser pago até a metade do tempo do contrato (12, 24, 36, 48 ou 60 meses)
// para calcular a mensalidade, considerando sempre uma taxa de implantação no valor do serviço.
export function calculateLocacaoPricing(params: {
  custoMateriais: number
  markup: number // e.g. 1.5 para 50% de margem ou multiplicador
  valorServicos: number // taxa de implantação
  mesesContrato: number // 12, 24, 36, 48, 60
}) {
  const { custoMateriais, markup, valorServicos, mesesContrato } = params
  const valorVendaMateriais = custoMateriais * (markup > 0 ? markup : 1.35)
  // metade do tempo do contrato:
  const mesesAmortizacao = Math.max(1, Math.floor(mesesContrato / 2))
  const mensalidadeLocacao = valorVendaMateriais / mesesAmortizacao
  const taxaImplantacao = valorServicos

  return {
    valorVendaMateriais,
    mesesAmortizacao,
    mensalidadeLocacao,
    taxaImplantacao,
    totalContrato: mensalidadeLocacao * mesesContrato + taxaImplantacao,
  }
}

// -------------------------------------------------------------
// CONTROLE DE CUSTOS POR PROJETO / OBRA
// -------------------------------------------------------------
export type ProjectStatus = 'planejamento' | 'em_andamento' | 'concluido' | 'cancelado'

export interface ProjectModel extends RecordModel {
  nome: string
  codigo?: string
  descricao?: string
  cliente?: string
  endereco_execucao?: string
  status: 'planejamento' | 'em_andamento' | 'concluido' | 'cancelado'
  data_inicio_prevista?: string
  data_fim_prevista?: string
  data_inicio_real?: string
  data_fim_real?: string
  orcamento_previsto?: number
  orcamento_materiais_previsto?: number
  orcamento_mo_previsto?: number
  prazo_dias_previsto?: number
  valor_contratado?: number
  proposta?: string
  ordem_servico?: string
  responsavel?: string
  observacoes?: string
  origem?: string
  expand?: {
    cliente?: CustomerModel
    endereco_execucao?: ClientAddressModel
    proposta?: ProposalModel
    ordem_servico?: ServiceOrderModel
    responsavel?: { id: string; name?: string; email: string }
  }
}
export type ProjectCostType = 'material_nf' | 'mao_de_obra' | 'outro_direto'

export interface ProjectLaborCrewMember {
  funcionarioId: string
  funcionarioNome: string
  cargo?: string
  tipoContrato?: string
  // Salário base diário apurado ou informado
  salarioMensal: number
  salarioDiario: number
  // Encargos médios diários (ex.: 68% do salário ou valor monetário direto)
  encargosDiarios: number
  percentualEncargos: number
  // Combustível diário ida e volta (casa -> cliente -> casa)
  distanciaKmIdaVolta: number
  consumoKmL: number
  precoLitroCombustivel: number
  combustivelDiario: number
  // Custo diário total = salárioDiário + encargosDiários + combustívelDiário
  custoDiarioTotal: number
  // Dias de atividade (aceita decimais: ex. 2,5 dias)
  dias: number
  // Horas equivalentes (caso queira registrar também em horas fracionadas)
  horas?: number
  // Custo total deste colaborador = custoDiarioTotal * dias
  custoTotalColaborador: number
  // Notas específicas ou rota
  observacoes?: string
}

export interface ProjectCostEntryModel extends RecordModel {
  projeto: string
  tipo: ProjectCostType
  descricao: string
  data: string
  valor: number
  categoria?: string
  // Materiais de NF
  nota_fiscal?: string
  item_nf_codigo?: string
  item_nf_descricao?: string
  quantidade_alocada?: number
  unidade_medida?: string
  valor_unitario?: number
  // Mão de Obra
  funcionario?: string
  unidade_tempo?: 'horas' | 'dias'
  quantidade_tempo?: number
  valor_taxa_tempo?: number
  // Mão de Obra Multi-colaborador & Composição
  equipe_json?: ProjectLaborCrewMember[]
  taxa_encargos_percentual?: number
  custo_combustivel_total?: number
  distancia_km_total?: number
  // Outros e metadados
  registrado_por?: string
  observacoes?: string
  status?: 'ativo' | 'anulado'
  consumo_direto?: boolean
  expand?: {
    projeto?: ProjectModel
    nota_fiscal?: InboundInvoiceModel
    funcionario?: EmployeeModel
    registrado_por?: UserModel
  }
}

// -------------------------------------------------------------
// CONFIGURAÇÕES DE E-MAIL (SMTP GOOGLE / PERSONALIZADO)
// -------------------------------------------------------------
export type EmailSecurityType = 'TLS' | 'SSL' | 'NONE'

export interface EmailSettingsModel extends RecordModel {
  singleton_key: string
  host?: string
  port?: number
  username?: string
  password?: string
  sender_name?: string
  sender_email?: string
  security?: EmailSecurityType
  active?: boolean
  last_test_at?: string
  last_test_status?: string
  last_test_message?: string
}

export interface SmtpStatusResponse {
  ok: boolean
  configured: boolean
  active: boolean
  host: string
  port: number
  username: string
  has_password: boolean
  sender_name: string
  sender_email: string
  notification_emails?: string
  security: EmailSecurityType
  last_test_at?: string
  last_test_status?: string
  last_test_message?: string
  error?: string
}

export interface SmtpSavePayload {
  host?: string
  port?: number
  username?: string
  password?: string
  sender_name?: string
  sender_email?: string
  notification_emails?: string
  security?: EmailSecurityType
  active?: boolean
}

export interface SmtpTestPayload {
  target_email: string
  host?: string
  port?: number
  username?: string
  password?: string
  security?: EmailSecurityType
  sender_name?: string
  sender_email?: string
}

export interface SmtpTestResponse {
  ok: boolean
  message?: string
  error?: string
  raw_error?: string
  target_email?: string
  tested_at?: string
}

// -------------------------------------------------------------
// LGPD & PRIVACIDADE (ITEM 1 E ITEM 2)
// -------------------------------------------------------------
export interface PrivacyPolicyModel extends RecordModel {
  versao: string
  titulo: string
  conteudo: string
  data_vigencia: string
  vigente: boolean
}

export interface CommissionPolicyRules {
  consultor: {
    novo_cliente: number
    base: number
  }
  executivo: {
    novo_cliente: number
    base: number
  }
  gerente: {
    novo_cliente: number
    base: number
    override_equipe: number
    recorrente_override_equipe: number
  }
  desconto_penalidade: {
    por_um_porcento_novo: number
    por_um_porcento_base: number
  }
  max_parcelas: number
}

export interface CommissionPolicyModel extends RecordModel {
  versao: string
  data_vigencia?: string
  ativa?: boolean
  descricao?: string
  regras_json?: CommissionPolicyRules
}

export interface CommissionAcceptanceModel extends RecordModel {
  user: string
  versao_politica: string
  data_aceite: string
  expand?: {
    user?: UserModel
  }
}

export interface PrivacyAcceptanceModel extends RecordModel {
  user: string
  versao_termo: string
  data_aceite: string
  ip_usuario?: string
  user_agent?: string
  expand?: {
    user?: UserModel
  }
}

export type LgpdTitularTipo = 'cliente' | 'funcionario' | 'fornecedor' | 'outro'

export type LgpdCategoriaPedido =
  | 'acesso_dados'
  | 'correcao'
  | 'exclusao'
  | 'portabilidade'
  | 'revogacao_consentimento'
  | 'outra'

export type LgpdRequestStatus = 'aberta' | 'em_analise' | 'atendida' | 'recusada'

export interface LgpdRequestModel extends RecordModel {
  protocolo: string
  nome_titular: string
  tipo_titular: LgpdTitularTipo
  contato: string
  categoria_pedido: LgpdCategoriaPedido
  descricao: string
  data_abertura: string
  prazo_legal: string
  status: LgpdRequestStatus
  resposta?: string
  data_resposta?: string
  responsavel_atendimento?: string
  observacoes_internas?: string
  expand?: {
    responsavel_atendimento?: UserModel
  }
}

export type ServiceQuoteNegotiationStatus =
  | 'pendente_tecnico'
  | 'pendente_gestor'
  | 'aceito'
  | 'recusado'

export type ServiceQuoteAcaoOrigem = 'gestor' | 'tecnico'

export interface ServiceQuoteHistoricoItem {
  rodada: number
  acao: 'criacao' | 'proposta' | 'contraproposta' | 'aceite' | 'recusa'
  autor_tipo: ServiceQuoteAcaoOrigem
  autor_nome: string
  autor_id?: string
  valor: number
  data_hora: string
  mensagem?: string
}

export interface ServiceQuoteRequestModel extends RecordModel {
  numero: string
  descricao_escopo: string
  quantidade_equipamentos: number
  valor_proposto: number
  valor_final?: number
  tecnico_contratado: string
  tecnico_user?: string
  solicitado_por: string
  status: ServiceQuoteNegotiationStatus
  ultima_acao_por: ServiceQuoteAcaoOrigem
  historico_negociacao?: ServiceQuoteHistoricoItem[]
  ordem_servico?: string
  observacoes?: string
  expand?: {
    tecnico_contratado?: EmployeeModel
    tecnico_user?: UserModel
    solicitado_por?: UserModel
    ordem_servico?: ServiceOrderModel
  }
}

export type InAppNotificationTipo =
  | 'orcamento_servico'
  | 'os'
  | 'estoque'
  | 'aviso_geral'
  | 'proposta_aprovada'
  | 'proposta_recusada'
  | 'sancao_pendente_aprovacao'
  | 'sancao_aprovada'
  | 'sancao_reprovada'
  | 'sancao_publicada'
  | 'frota_avaria'
  | 'pedido_compra_aprovacao'

export interface InAppNotificationModel extends RecordModel {
  user?: string
  destinatario_user?: string
  destinatario_employee?: string
  para_gestores?: boolean
  titulo: string
  mensagem: string
  tipo: InAppNotificationTipo
  link?: string
  link_acao?: string
  referencia_id?: string
  lida?: boolean
  data_leitura?: string
  dados_extras?: any
  expand?: {
    destinatario_user?: UserModel
    destinatario_employee?: EmployeeModel
    user?: UserModel
  }
}

export type CombinedRuleStatus = 'ativo' | 'provisorio' | 'suspenso'

export interface CombinedRuleModel extends RecordModel {
  slug?: string
  titulo: string
  descricao: string
  status: CombinedRuleStatus
  data_registro?: string
  data_ultima_atualizacao?: string
  observacao_pendente?: string
  categoria?: string
  ordem?: number
}

export type AccountingInvoiceTipo = 'produto' | 'servico'

export interface AccountingInvoiceModel extends RecordModel {
  data_emissao: string
  competencia: string // YYYY-MM
  tipo: AccountingInvoiceTipo
  numero_nota: string
  valor_total: number
  cliente?: string
  observacao?: string
  origem_lancamento?: 'manual' | 'drive_import' | 'sistema'
  drive_file_id?: string
  drive_file_name?: string
  status_lancamento?: 'ativo' | 'cancelado'
  cancel_motivo?: string
  invoice_id?: string
}

export interface AccountingInvoiceInput {
  data_emissao: string
  competencia: string
  tipo: AccountingInvoiceTipo
  numero_nota: string
  valor_total: number
  cliente?: string
  observacao?: string
  origem_lancamento?: 'manual' | 'drive_import' | 'sistema'
  drive_file_id?: string
  drive_file_name?: string
  status_lancamento?: 'ativo' | 'cancelado'
  invoice_id?: string
}
