import React, { useState, useEffect } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  CustomerModel,
  ProposalModel,
  CostCenterModel,
  getNextSequence,
  calculateLocacaoPricing,
  ContractTipo,
  ContractItemComposition,
  ProductModel,
} from '@/types/erp'
import { ContractItemsCompositionCard } from '@/components/contracts/ContractItemsCompositionCard'
import { ContractValidationDialog } from '@/components/contracts/ContractValidationDialog'
import { ProposalImportMode } from '@/components/contracts/ImportProposalItemsModal'
import {
  appendContractItemsWithoutDuplicates,
  dedupeLocacaoItemsForDisplay,
} from '@/lib/contractItemMerge'
import { formatCurrency } from '@/lib/formatters'
import { traduzirErroPocketbase } from '@/lib/contractValidationError'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import {
  ArrowLeft,
  Save,
  Loader2,
  Zap,
  Calculator,
  PieChart,
  FileText,
  Building2,
  ShieldCheck,
  Wrench,
  Users,
  Layers,
  FileCode2,
  Receipt,
} from 'lucide-react'
import { DADOS_BANCARIOS_NOTA_RESUMIDO } from '@/lib/observacoesNota'
import { CustomerCombobox } from '@/components/customers/CustomerCombobox'
import { ClientAddressSelector } from '@/components/customers/ClientAddressSelector'
import { CONTRACT_FISCAL_MAP } from '@/data/contractFiscalMapping'

// v0.0.628 — DTO rígido dos componentes do contrato Misto (persistido em contracts.componentes_json)
interface ContratoComponenteMisto {
  papel: 'principal' | 'adicional'
  tipo: ContractTipo
  descricao: string
  valor_mensal: number
}

export default function ContractForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()

  // v0.0.617 — Guarda fiscal: snapshot dos campos fiscais como estavam no banco ao abrir
  // a edição. Campos ausentes no banco ficam com null e NÃO são regravados com default.
  // Só é regravado o campo que o usuário alterou visivelmente no formulário.
  const fiscalGuardFields = [
    'tipo_contrato',
    'tipo_contrato_outro',
    'valor_locacao_mensal',
    'equipamentos_instalados',
    'equipamentos_ja_instalados',
    'incluir_nfe_remessa',
    'incluir_servicos_locacao',
    'documento_fiscal_tipo',
    'lc116_codigo',
    'valor_mensal',
    'dia_emissao',
    'dia_vencimento',
    'dia_referencia',
    'componentes_json',
    'tipo_locacao',
  ] as const
  const [fiscalSnapshot, setFiscalSnapshot] = useState<Record<string, unknown> | null>(null)
  const [fiscalDirty, setFiscalDirty] = useState<Record<string, boolean>>({})

  // Marcar campo fiscal como alterado visivelmente pelo usuário
  const marcarFiscalDirty = (campo: string) => {
    setFiscalDirty((prev) => ({ ...prev, [campo]: true }))
  }

  // Carregar snapshot do banco na edição (só campos que REALMENTE existem no registro)
  const carregarSnapshotFiscal = (rec: Record<string, unknown>) => {
    const snap: Record<string, unknown> = {}
    for (const f of fiscalGuardFields) {
      snap[f] = rec[f] !== undefined && rec[f] !== null ? rec[f] : null
    }
    // snapshot também do itens_json (classificação fiscal dos itens)
    const rawItens = rec.itens_json
    if (rawItens !== undefined && rawItens !== null) {
      snap.itens_json = typeof rawItens === 'string' ? rawItens : JSON.stringify(rawItens)
    } else {
      snap.itens_json = null
    }
    setFiscalSnapshot(snap)
    setFiscalDirty({})
  }

  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [proposals, setProposals] = useState<ProposalModel[]>([])
  const [costCenters, setCostCenters] = useState<CostCenterModel[]>([])
  const [productsList, setProductsList] = useState<ProductModel[]>([])
  const [contractItems, setContractItems] = useState<ContractItemComposition[]>([])
  // v0.0.628 — Componentes do contrato Misto (principal único + adicionais múltiplos)
  const [componentesMisto, setComponentesMisto] = useState<ContratoComponenteMisto[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingProposalItems, setLoadingProposalItems] = useState(false)
  const [validationDialogOpen, setValidationDialogOpen] = useState(false)

  // Itens de cálculo de locação
  const [custoMateriaisCalc, setCustoMateriaisCalc] = useState<number>(10000)
  const [markupCalc, setMarkupCalc] = useState<number>(1.5)
  const [servicosTaxaCalc, setServicosTaxaCalc] = useState<number>(3500)

  const [usersList, setUsersList] = useState<any[]>([])

  const [formData, setFormData] = useState({
    numero: '',
    nome: '',
    cliente: '',
    endereco_execucao: '',
    valor_mensal: 0,
    modalidade: 'Locação' as 'Venda' | 'Locação',
    meses_locacao: 36 as number,
    taxa_implantacao: 0 as number,
    indice_reajuste: 'IPCA' as 'IPCA' | 'IGP-M' | 'INPC' | 'Fixo' | 'Outro',
    periodo_reajuste: 'Anual' as 'Anual' | 'Semestral' | 'Bienal' | 'Nenhum',
    centro_custo: '',
    data_inicio: new Date().toISOString().slice(0, 10),
    data_fim: '',
    recorrente: true,
    automatico: false,
    intervalo: 'Mensal' as 'Mensal' | 'Quinzenal' | 'Semanal',
    dia_referencia: 5,
    status: 'Ativo' as 'Ativo' | 'Pausado' | 'Encerrado' | 'Cancelado',
    proposta_id: '',
    descricao: '',
    vendedor: '',
    // Novos campos do pedido
    tipo_contrato: 'Locação de Equipamentos' as ContractTipo,
    tipo_contrato_outro: '',
    contrato_atrelado_proposta: false,
    custo_materiais: 0,
    incluir_servicos_locacao: false,
    markup: 1.5,
    composicao_tipo: 'manual' as 'proposta' | 'manual',
    composicao_campos: {} as Record<string, any>,
    documento_fiscal_tipo: 'nfe' as 'nfe' | 'nfse',
    lc116_codigo: '',
    // FRENTE 2: Cláusulas contratuais e condições financeiras
    tipo_pagamento: 'Boleto Bancário' as
      | 'Boleto Bancário'
      | 'Pix'
      | 'Transferência Bancária'
      | 'Outro',
    dia_vencimento: '' as number | string,
    dia_emissao: '' as number | string,
    valor_visita_improdutiva: '' as number | string,
    prazo_chamado_ordinario: 'até 24 horas úteis',
    prazo_chamado_urgente: 'até 4 horas',
    dias_semana: ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta'] as string[],
    observacoes_nota: '',
  })

  useEffect(() => {
    const init = async () => {
      try {
        const [custRes, propRes, ccRes, prodsRes, usersRes, rolesRes] = await Promise.all([
          pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
          pb.collection('proposals').getFullList<ProposalModel>({ sort: '-created' }),
          pb.collection('cost_centers').getFullList<CostCenterModel>({ sort: 'codigo' }),
          pb.collection('products').getFullList<ProductModel>({ sort: 'nome' }),
          pb.collection('users').getFullList(),
          pb.collection('user_roles').getFullList(),
        ])
        setCustomers(custRes)
        setProposals(propRes)
        setCostCenters(ccRes)
        setProductsList(prodsRes)

        const consultores = usersRes.filter((u: any) => {
          const r = rolesRes.find((roleRec: any) => roleRec.user === u.id)
          const roles = Array.isArray(r?.roles) ? r.roles : []
          return (
            u.email === 'rogeriodelfrate@gmail.com' ||
            r?.role === 'Admin' ||
            r?.nivel_acesso === 'Consultor Comercial' ||
            r?.nivel_acesso === 'Administrador' ||
            roles.includes('Consultor Comercial') ||
            roles.includes('Administrador')
          )
        })
        setUsersList(consultores.length > 0 ? consultores : usersRes)

        if (id) {
          const rec = await pb.collection('contracts').getOne(id)
          const tipo = (rec.tipo_contrato as ContractTipo) || 'Locação de Equipamentos'
          const fiscalDefault = CONTRACT_FISCAL_MAP[tipo] || CONTRACT_FISCAL_MAP['Outro']

          // v0.0.617 — Snapshot fiscal do banco (só campos que REALMENTE existem no registro)
          carregarSnapshotFiscal(rec as unknown as Record<string, unknown>)

          const custoMat = rec.custo_materiais ?? 0
          const mk = rec.markup || 1.5
          const taxaImp = rec.taxa_implantacao || 0

          setCustoMateriaisCalc(custoMat)
          setMarkupCalc(mk)
          setServicosTaxaCalc(taxaImp)

          // Carregar itens_json persistidos no contrato
          let parsedItens: ContractItemComposition[] = []
          try {
            const rawItens = (rec as any).itens_json
            if (rawItens) {
              let rawArr: any[] = []
              if (Array.isArray(rawItens)) {
                rawArr = rawItens
              } else if (typeof rawItens === 'string' && rawItens.trim() !== '') {
                rawArr = JSON.parse(rawItens)
              }
              if (Array.isArray(rawArr)) {
                parsedItens = rawArr.map((it: any) => {
                  // Se o flag não existir no item antigo:
                  // De acordo com cron_invoices: cobrar_mensalmente === true || (cobrar_mensalmente === undefined && informativo !== true)
                  // Mas se for item informativo explícito ou importado antigo com informativo=true
                  const isCobrar =
                    it.cobrar_mensalmente === true ||
                    (it.cobrar_mensalmente === undefined && it.informativo !== true)
                  return {
                    ...it,
                    cobrar_mensalmente: isCobrar,
                    informativo: !isCobrar,
                  }
                })
              }
            }
          } catch (eParse) {
            console.warn('[ContractForm] Falha ao ler itens_json:', eParse)
          }
          setContractItems(parsedItens)

          // v0.0.628 — Carregar componentes_json (contrato Misto), sem defaults silenciosos
          let parsedComponentes: ContratoComponenteMisto[] = []
          try {
            const rawComp = (rec as Record<string, unknown>).componentes_json
            if (rawComp !== undefined && rawComp !== null) {
              const arr = typeof rawComp === 'string' ? JSON.parse(rawComp) : rawComp
              if (Array.isArray(arr)) parsedComponentes = arr as ContratoComponenteMisto[]
            }
          } catch (eComp) {
            console.warn('[ContractForm] Falha ao ler componentes_json:', eComp)
          }
          setComponentesMisto(parsedComponentes)

          setFormData({
            numero: rec.numero,
            nome: rec.nome || '',
            cliente: rec.cliente || '',
            endereco_execucao: (rec as any).endereco_execucao || '',
            valor_mensal: rec.valor_mensal || 0,
            data_inicio: rec.data_inicio ? rec.data_inicio.slice(0, 10) : '',
            data_fim: rec.data_fim ? rec.data_fim.slice(0, 10) : '',
            recorrente: Boolean(rec.recorrente),
            automatico: Boolean(rec.automatico),
            intervalo: rec.intervalo || 'Mensal',
            dia_referencia: rec.dia_referencia || 5,
            status: rec.status || 'Ativo',
            proposta_id: rec.proposta_id || '',
            modalidade:
              rec.modalidade || (tipo === 'Locação de Equipamentos' ? 'Locação' : 'Venda'),
            meses_locacao: rec.meses_locacao || 36,
            taxa_implantacao: taxaImp,
            indice_reajuste: rec.indice_reajuste || 'IPCA',
            periodo_reajuste: rec.periodo_reajuste || 'Anual',
            centro_custo: rec.centro_custo || '',
            descricao: rec.descricao || '',
            vendedor: rec.vendedor || '',
            tipo_contrato: tipo,
            tipo_contrato_outro: (rec as any).tipo_contrato_outro || '',
            contrato_atrelado_proposta: Boolean(rec.contrato_atrelado_proposta),
            custo_materiais: custoMat,
            incluir_servicos_locacao: Boolean(rec.incluir_servicos_locacao),
            markup: mk,
            composicao_tipo: rec.composicao_tipo || 'manual',
            composicao_campos: rec.composicao_campos || {},
            documento_fiscal_tipo: rec.documento_fiscal_tipo || fiscalDefault.documento_fiscal_tipo,
            lc116_codigo: rec.lc116_codigo || fiscalDefault.lc116_padrao || '',
            tipo_pagamento: rec.tipo_pagamento || 'Boleto Bancário',
            dia_vencimento:
              rec.dia_vencimento !== undefined && rec.dia_vencimento !== null
                ? rec.dia_vencimento
                : rec.dia_referencia !== undefined && rec.dia_referencia !== null
                  ? rec.dia_referencia
                  : '',
            dia_emissao:
              (rec as any).dia_emissao !== undefined && (rec as any).dia_emissao !== null
                ? (rec as any).dia_emissao
                : rec.dia_referencia !== undefined && rec.dia_referencia !== null
                  ? rec.dia_referencia
                  : '',
            valor_visita_improdutiva:
              rec.valor_visita_improdutiva !== undefined && rec.valor_visita_improdutiva !== null
                ? rec.valor_visita_improdutiva
                : '',
            prazo_chamado_ordinario:
              rec.prazo_chamado_ordinario ||
              (rec.composicao_campos?.sla
                ? `até ${rec.composicao_campos.sla} horas`
                : 'até 24 horas úteis'),
            prazo_chamado_urgente: rec.prazo_chamado_urgente || 'até 4 horas',
            dias_semana: Array.isArray(rec.dias_semana)
              ? rec.dias_semana
              : ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta'],
            observacoes_nota: (rec as any).observacoes_nota || '',
          })
        } else {
          const num = await getNextSequence('contracts', 'CON')
          setFormData((prev) => ({ ...prev, numero: num }))
        }
      } catch (err) {
        console.error(err)
      }
    }
    init()
  }, [id])

  // Quando o tipo de contrato muda, sincronizar sugestão fiscal e modalidade
  const handleTipoContratoChange = (tipo: ContractTipo) => {
    const fiscal = CONTRACT_FISCAL_MAP[tipo] || CONTRACT_FISCAL_MAP['Outro']
    const isLocacao = tipo === 'Locação de Equipamentos'
    setFormData((prev) => ({
      ...prev,
      tipo_contrato: tipo,
      modalidade: isLocacao ? 'Locação' : 'Venda',
      documento_fiscal_tipo: fiscal.documento_fiscal_tipo,
      lc116_codigo: fiscal.lc116_padrao || '',
      nome: prev.nome ? prev.nome : `Contrato de ${tipo}`,
    }))
    // v0.0.617 — usuário mexeu no tipo: campos fiscais derivados tornam-se editáveis
    setFiscalDirty((prev) => ({
      ...prev,
      tipo_contrato: true,
      documento_fiscal_tipo: true,
      lc116_codigo: true,
    }))
    // v0.0.628 — Ao entrar em Misto, preparar componente principal inicial (visível ao usuário,
    // nunca silencioso). Ao sair de Misto, componentes_json NÃO é regravado (guarda).
    if (tipo === 'Misto') {
      setComponentesMisto((prev) =>
        prev.length > 0
          ? prev
          : [
              {
                papel: 'principal',
                tipo: 'Locação de Equipamentos',
                descricao: '',
                valor_mensal: 0,
              },
            ],
      )
      marcarFiscalDirty('componentes_json')
    }
  }

  // NOVA REGRA DE CÁLCULO DA LOCAÇÃO:
  // "Pegar sempre os valores de venda (produtos e/ou serviços) e considerar como o custo na locação.
  // Daí, aplicar o markup e fazer o cálculo da amortização até metade do contrato."
  // Se incluir serviços na locação: base de custo da locação = valor de venda dos produtos + valor de venda dos serviços;
  // Se não incluir serviços na locação: base de custo da locação = valor de venda dos produtos, e o valor dos serviços fica como taxa de implantação única.
  // Amortização: até metade do contrato (meses / 2).
  const handleRecalculateLocacao = (
    baseCustoVenda: number,
    mk: number,
    servVenda: number,
    meses: number,
    incluirServicos: boolean,
  ) => {
    const parcelasAmortizacao = Math.max(1, Math.floor(meses / 2))
    const baseTotal = incluirServicos ? baseCustoVenda + servVenda : baseCustoVenda
    const valorComMarkup = baseTotal * mk
    const mensalidade = parcelasAmortizacao > 0 ? valorComMarkup / parcelasAmortizacao : 0
    const taxaImplantacao = incluirServicos ? 0 : servVenda

    setFormData((prev) => ({
      ...prev,
      custo_materiais: baseCustoVenda,
      markup: mk,
      taxa_implantacao: Number(taxaImplantacao.toFixed(2)),
      meses_locacao: meses,
      valor_mensal: Number(mensalidade.toFixed(2)),
      incluir_servicos_locacao: incluirServicos,
    }))
    // v0.0.617 — recalculo manual acionado pelo usuário torna campos derivados editáveis
    setFiscalDirty((prev) => ({
      ...prev,
      valor_mensal: true,
      incluir_servicos_locacao: true,
      custo_materiais: true,
      markup: true,
    }))
  }

  // v0.0.628 — A proposta vinculada é APENAS um anexo do contrato.
  // NENHUM valor ou item é puxado/recalculado automaticamente ao vincular.
  // A importação de itens continua disponível APENAS via botão explícito
  // (handleImportProposalItemsAsComposition), nunca silenciosa.
  const handleSelectProposta = (propostaId: string) => {
    setFormData((prev) => ({ ...prev, proposta_id: propostaId }))
    if (propostaId) {
      toast({
        title: 'Proposta vinculada como anexo',
        description:
          'Nenhum valor foi alterado. Use o botão de importação para trazer itens da proposta de forma explícita.',
      })
    }
  }

  // Ação explícita: "Importar itens da proposta" preenchendo as linhas com seus códigos fiscais
  // Suporta dois modos: 'replace' (substitui os itens atuais com confirmação) ou 'append' (acrescenta evitando duplicidade)
  const handleImportProposalItemsAsComposition = async (mode: ProposalImportMode = 'append') => {
    const pId = formData.proposta_id
    if (!pId) {
      toast({
        title: 'Selecione uma proposta',
        description: 'Vincule uma proposta ao contrato para importar suas linhas.',
        variant: 'destructive',
      })
      return
    }

    setLoadingProposalItems(true)
    try {
      const prop = await pb.collection('proposals').getOne<ProposalModel>(pId, {
        expand: 'orcamento_origem',
        $autoCancel: false,
      })

      const prodMap = new Map<string, ProductModel>()
      productsList.forEach((p) => prodMap.set(p.id, p))

      const imported: ContractItemComposition[] = []

      if (prop.orcamento_origem) {
        const qItems = await pb.collection('quote_items').getFullList<any>({
          filter: `orcamento = "${prop.orcamento_origem}"`,
          expand: 'produto',
          $autoCancel: false,
        })

        qItems.forEach((qi, qIdx) => {
          const matchedProd =
            qi.expand?.produto || (qi.produto ? prodMap.get(qi.produto) : undefined)
          const matchedTipo = String(matchedProd?.tipo ?? '')
            .toLowerCase()
            .trim()
          const isServico =
            qi.tipo_item === 'servico' ||
            matchedTipo === 'serviço' ||
            matchedTipo === 'servico' ||
            Boolean(
              !matchedProd?.ncm &&
              (matchedProd?.lc116 || (matchedProd as any)?.codigo_servico_municipal),
            )

          const qtd = Number(qi.quantidade) || 1
          const unit = Number(qi.preco_unitario) || 0
          const sub = Number(qi.subtotal) || qtd * unit

          imported.push({
            id: 'prop_item_' + qIdx + '_' + Date.now().toString(36),
            produtoId: qi.produto || '',
            tipo_item: isServico ? 'servico' : 'produto',
            nome: qi.nome_item || matchedProd?.nome || 'Item da Proposta',
            quantidade: qtd,
            preco: unit,
            subtotal: sub,
            // Itens importados da proposta são INFORMATIVOS por padrão
            cobrar_mensalmente: false,
            informativo: true,
            ncm: isServico ? '' : matchedProd?.ncm || '',
            cfop: isServico ? '' : matchedProd?.cfop || '5.102',
            codigo_municipal: isServico
              ? (matchedProd as any)?.codigo_servico_municipal ||
                matchedProd?.codigo_municipal ||
                '07498'
              : '',
            lc116: isServico ? matchedProd?.lc116 || formData.lc116_codigo || '14.01' : '',
            cnae: isServico ? matchedProd?.cnae || '' : '',
          })
        })
      }

      // Se a proposta não tinha quote_items mas tem valor, gerar linha sintética com o serviço
      if (imported.length === 0 && Number(prop.valor) > 0) {
        imported.push({
          id: 'prop_item_synt_' + Date.now().toString(36),
          tipo_item: formData.documento_fiscal_tipo === 'nfe' ? 'produto' : 'servico',
          nome: prop.descricao || `Serviços/Equipamentos ref. Proposta ${prop.numero}`,
          quantidade: 1,
          preco: Number(prop.valor),
          subtotal: Number(prop.valor),
          // Informativo por padrão ao importar
          cobrar_mensalmente: false,
          informativo: true,
          ncm: formData.documento_fiscal_tipo === 'nfe' ? '85258019' : '',
          cfop: formData.documento_fiscal_tipo === 'nfe' ? '5.102' : '',
          codigo_municipal: formData.documento_fiscal_tipo === 'nfse' ? '07498' : '',
          lc116: formData.documento_fiscal_tipo === 'nfse' ? formData.lc116_codigo || '14.01' : '',
          cnae: '',
        })
      }

      if (imported.length > 0) {
        if (mode === 'replace') {
          // Substituir todos os itens atuais
          setContractItems(imported)
          marcarFiscalDirty('itens_json')
          toast({
            title: 'Itens Substituídos com Sucesso!',
            description: `${imported.length} linha(s) da proposta ${prop.numero} inseridas no contrato.`,
          })
        } else {
          // Acrescentar aos itens existentes evitando duplicação
          const mergeResult = appendContractItemsWithoutDuplicates(contractItems, imported)
          setContractItems(mergeResult.mergedItems)
          marcarFiscalDirty('itens_json')

          const msgPartes: string[] = []
          if (mergeResult.addedCount > 0) {
            msgPartes.push(`${mergeResult.addedCount} nova(s) linha(s) adicionada(s)`)
          }
          if (mergeResult.updatedCount > 0) {
            msgPartes.push(
              `${mergeResult.updatedCount} item(ns) idêntico(s) teve quantidade somada`,
            )
          }
          if (msgPartes.length === 0) {
            msgPartes.push('Todos os itens já estavam presentes')
          }

          toast({
            title: 'Itens Acrescentados da Proposta!',
            description: `${msgPartes.join(', ')}. Total agora: ${mergeResult.mergedItems.length} item(ns).`,
          })
        }
      } else {
        toast({
          title: 'Aviso',
          description: 'A proposta vinculada não possui itens cadastrados no orçamento.',
        })
      }
    } catch (eImp: any) {
      console.error('[ContractForm] Erro ao importar linhas da proposta:', eImp)
      toast({
        title: 'Falha ao importar itens',
        description: eImp?.message || 'Não foi possível carregar os itens da proposta.',
        variant: 'destructive',
      })
    } finally {
      setLoadingProposalItems(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.cliente || formData.valor_mensal <= 0) {
      toast({
        title: 'Atenção',
        description: 'Cliente e Valor Mensal são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    setLoading(true)
    try {
      const payload = {
        ...formData,
        endereco_execucao: formData.endereco_execucao || null,
        data_fim: formData.data_fim || null,
        proposta_id: formData.proposta_id || null,
        vendedor: formData.vendedor || null,
        tipo_contrato_outro:
          formData.tipo_contrato === 'Outro' ? (formData.tipo_contrato_outro || '').trim() : '',
        dia_vencimento:
          formData.dia_vencimento !== '' &&
          formData.dia_vencimento !== null &&
          formData.dia_vencimento !== undefined
            ? Number(formData.dia_vencimento)
            : null,
        dia_emissao:
          formData.dia_emissao !== '' &&
          formData.dia_emissao !== null &&
          formData.dia_emissao !== undefined
            ? Number(formData.dia_emissao)
            : formData.dia_referencia
              ? Number(formData.dia_referencia)
              : null,
        dia_referencia:
          formData.dia_emissao !== '' &&
          formData.dia_emissao !== null &&
          formData.dia_emissao !== undefined
            ? Number(formData.dia_emissao)
            : formData.dia_referencia ||
              (formData.dia_vencimento !== '' ? Number(formData.dia_vencimento) : 5),
        valor_visita_improdutiva:
          formData.valor_visita_improdutiva !== '' &&
          formData.valor_visita_improdutiva !== null &&
          formData.valor_visita_improdutiva !== undefined
            ? Number(formData.valor_visita_improdutiva)
            : null,
        prazo_chamado_ordinario: formData.prazo_chamado_ordinario?.trim() || 'até 24 horas úteis',
        prazo_chamado_urgente: formData.prazo_chamado_urgente?.trim() || 'até 4 horas',
        custo_materiais: custoMateriaisCalc,
        markup: markupCalc,
        taxa_implantacao: formData.taxa_implantacao,
        meses_locacao: formData.meses_locacao,
        dias_semana: formData.dias_semana || [],
        // v0.0.628 — componentes_json SOMENTE quando o tipo é Misto (nunca default silencioso);
        // em edição, a guarda fiscal preserva o valor do banco quando o usuário não mexeu.
        ...(formData.tipo_contrato === 'Misto'
          ? { componentes_json: JSON.stringify(componentesMisto) }
          : {}),
        itens_json: (() => {
          // Sanitização rigorosa ao salvar:
          // Remover linhas que estejam completamente vazias (sem nome E sem tipo E sem códigos fiscais E sem quantidade/valor).
          // NUNCA remover linha que tenha algum conteúdo.
          // Garantir que os flags cobrar_mensalmente e informativo estão SEMPRE explícitos em todas as linhas.
          const cleaned = contractItems
            .filter((it) => {
              if (!it) return false
              const rawNome = String(it.nome || '').trim()
              const isPlaceholderName =
                !rawNome ||
                /^item\s*\d+$/i.test(rawNome) ||
                rawNome.toLowerCase() === 'novo item' ||
                rawNome.toLowerCase() === 'item'

              const prodId = String(it.produtoId || (it as any).produto || '').trim()
              const hasFiscal = Boolean(
                String(it.ncm || '').trim() ||
                String(it.cfop || '').trim() ||
                String(it.lc116 || '').trim() ||
                String(it.codigo_municipal || '').trim() ||
                String(it.cnae || '').trim(),
              )
              const qtd = Number(it.quantidade) || 0
              const preco = Number(it.preco) || 0
              const hasValue = qtd > 0 && preco > 0

              // Descartar se for placeholder sem produtoId, sem fiscal e sem valor
              if (isPlaceholderName && !prodId && !hasFiscal && !hasValue) {
                return false
              }

              return true
            })
            .map((it) => {
              const cobrar = it.cobrar_mensalmente !== false && it.informativo !== true
              return {
                ...it,
                cobrar_mensalmente: cobrar,
                informativo: !cobrar,
              }
            })
          return cleaned.length > 0 ? cleaned : null
        })(),
      }

      if (isEditing && id) {
        // v0.0.617 — Guarda fiscal: em edição, NÃO regravar campo fiscal com valor
        // vazio/default quando o banco já tem valor. Só regravar o campo que o
        // usuário alterou visivelmente (fiscalDirty) ou que chegou vazio do banco.
        // Ao CRIAR contrato novo, comportamento atual se mantém (payload completo).
        if (fiscalSnapshot) {
          const fiscalFields: string[] = [...fiscalGuardFields]
          for (const f of fiscalFields) {
            const bancoValor = fiscalSnapshot[f]
            const formValor = (payload as Record<string, unknown>)[f]
            const formVazio =
              formValor === undefined ||
              formValor === null ||
              formValor === '' ||
              (typeof formValor === 'number' && formValor === 0)
            if (bancoValor !== null && !fiscalDirty[f]) {
              if (formVazio || String(formValor) !== String(bancoValor)) {
                ;(payload as Record<string, unknown>)[f] = bancoValor
              }
            }
          }
          // Itens com classificação fiscal: em edição sem mudança visível de itens,
          // preservar o itens_json do banco (não regravar com o array normalizado do form)
          if (!fiscalDirty.itens_json && fiscalSnapshot.itens_json !== null) {
            ;(payload as Record<string, unknown>).itens_json = fiscalSnapshot.itens_json
          }
        }
        await pb.collection('contracts').update(id, payload)
        toast({ title: 'Contrato atualizado com sucesso!' })
      } else {
        await pb.collection('contracts').create(payload)
        toast({ title: 'Contrato cadastrado com sucesso!' })
      }
      navigate('/propostas-contratos/contratos')
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar',
        description: traduzirErroPocketbase(err),
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  // Helper para ícone do tipo de contrato
  const getTipoIcon = (tipo: ContractTipo) => {
    switch (tipo) {
      case 'Locação de Equipamentos':
        return <Layers className="h-4 w-4 text-blue-600" />
      case 'Monitoramento de Alarmes e Imagens':
        return <ShieldCheck className="h-4 w-4 text-emerald-600" />
      case 'Portaria Remota':
        return <Building2 className="h-4 w-4 text-purple-600" />
      case 'Manutenção Corretiva e Preventiva':
        return <Wrench className="h-4 w-4 text-amber-600" />
      case 'Alocação de Mão de Obra':
        return <Users className="h-4 w-4 text-rose-600" />
      case 'Fornecimento de Software':
        return <FileCode2 className="h-4 w-4 text-cyan-600" />
      default:
        return <FileText className="h-4 w-4 text-slate-600" />
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      <div className="flex items-center gap-3">
        <Link to="/propostas-contratos/contratos">
          <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            {isEditing ? `Editar Contrato ${formData.numero}` : 'Novo Contrato'}
          </h2>
          <p className="text-xs text-slate-500">
            Defina o tipo, cliente, vínculo com proposta, composição de valor e modelo jurídico.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* SELEÇÃO DO TIPO DE CONTRATO (ITEM 4 DO PEDIDO) */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <FileCode2 className="h-4 w-4 text-blue-900" />
              <CardTitle className="text-sm font-semibold text-slate-900">
                Tipo de Contrato & Modalidade Operacional
              </CardTitle>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
              {formData.tipo_contrato === 'Outro' && formData.tipo_contrato_outro?.trim()
                ? `Outro (${formData.tipo_contrato_outro.trim()})`
                : formData.tipo_contrato}
            </span>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Selecione o Tipo de Contrato:
              </Label>
              <Select
                value={formData.tipo_contrato}
                onValueChange={(val: any) => handleTipoContratoChange(val)}
              >
                <SelectTrigger className="h-10 text-xs font-medium">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Locação de Equipamentos">
                    📦 Locação de Equipamentos (Cessão de Ativos & Amortização)
                  </SelectItem>
                  <SelectItem value="Monitoramento de Alarmes e Imagens">
                    🚨 Monitoramento de Alarmes e Imagens (CFTV 24h)
                  </SelectItem>
                  <SelectItem value="Portaria Remota">
                    🏢 Portaria Remota (Controle de Acesso Virtual 24h)
                  </SelectItem>
                  <SelectItem value="Manutenção Corretiva e Preventiva">
                    🛠️ Manutenção Corretiva e Preventiva (SLA & Visitas Periódicas)
                  </SelectItem>
                  <SelectItem value="Alocação de Mão de Obra">
                    👥 Alocação de Mão de Obra
                  </SelectItem>
                  <SelectItem value="Fornecimento de Software">
                    💻 Fornecimento de Software (Licenciamento & Suporte SaaS)
                  </SelectItem>
                  <SelectItem value="Venda com Serviços">
                    💼 Venda de Equipamentos com Serviços de Instalação
                  </SelectItem>
                  <SelectItem value="Misto">🔀 Contrato Misto (Principal + Adicionais)</SelectItem>
                  <SelectItem value="Outro">📄 Outro Tipo de Contrato de Prestação</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* CAMPO PARA ESPECIFICAR QUANDO FOR "OUTRO" */}
            {formData.tipo_contrato === 'Outro' && (
              <div className="space-y-1.5 p-3 bg-amber-50/70 border border-amber-200 rounded-lg">
                <Label className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-amber-700" />
                  Especifique o Tipo de Contrato: *
                </Label>
                <Input
                  value={formData.tipo_contrato_outro}
                  onChange={(e) => {
                    setFormData((prev) => ({ ...prev, tipo_contrato_outro: e.target.value }))
                    marcarFiscalDirty('tipo_contrato_outro')
                  }}
                  placeholder="Ex: Consultoria em Segurança Eletrônica, Treinamento Operacional, etc."
                  className="h-9 text-xs bg-white border-amber-300 focus:border-amber-500 font-medium"
                  required
                />
                <p className="text-[11px] text-amber-800">
                  Esta especificação será salva no contrato e exibida no cabeçalho do documento, na
                  listagem e na minuta impressa.
                </p>
              </div>
            )}

            {/* v0.0.628 — TIPO MISTO: COMPONENTES EM CAIXAS DE SELEÇÃO (principal único + adicionais) */}
            {formData.tipo_contrato === 'Misto' && (
              <div className="space-y-2 p-3 bg-violet-50/70 border border-violet-200 rounded-lg">
                <div className="flex items-center gap-2">
                  <Layers className="h-3.5 w-3.5 text-violet-700" />
                  <Label className="text-xs font-bold text-violet-900">
                    Componentes do Contrato Misto
                  </Label>
                </div>
                <p className="text-[11px] text-violet-800">
                  Marque os componentes que fazem parte do contrato. O <strong>Principal</strong> é
                  único; os demais entram como <strong>Adicionais</strong>. A descrição do contrato
                  (abaixo) e as condições se aplicam a todos os componentes e fazem parte da minuta.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(
                    [
                      'Locação de Equipamentos',
                      'Monitoramento de Alarmes e Imagens',
                      'Portaria Remota',
                      'Manutenção Corretiva e Preventiva',
                      'Alocação de Mão de Obra',
                      'Fornecimento de Software',
                      'Venda com Serviços',
                    ] as ContractTipo[]
                  ).map((t) => {
                    const comp = componentesMisto.find((c) => c.tipo === t)
                    return (
                      <div
                        key={t}
                        className={`flex items-center justify-between gap-2 p-2 rounded-md border text-xs ${
                          comp ? 'bg-white border-violet-300' : 'bg-white/60 border-slate-200'
                        }`}
                      >
                        <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                          <Checkbox
                            checked={Boolean(comp)}
                            onCheckedChange={(checked) => {
                              if (checked) {
                                setComponentesMisto((prev) => {
                                  const novos: ContratoComponenteMisto[] = [
                                    ...prev,
                                    {
                                      papel: 'adicional',
                                      tipo: t,
                                      descricao: '',
                                      valor_mensal: 0,
                                    },
                                  ]
                                  return novos.some((c) => c.papel === 'principal')
                                    ? novos
                                    : novos.map((c, i) =>
                                        i === 0 ? { ...c, papel: 'principal' } : c,
                                      )
                                })
                              } else {
                                setComponentesMisto((prev) => {
                                  const restantes = prev.filter((c) => c.tipo !== t)
                                  if (
                                    restantes.length > 0 &&
                                    !restantes.some((c) => c.papel === 'principal')
                                  ) {
                                    restantes[0] = { ...restantes[0], papel: 'principal' }
                                  }
                                  return restantes
                                })
                              }
                              marcarFiscalDirty('componentes_json')
                            }}
                          />
                          <span className="truncate">{t}</span>
                        </label>
                        {comp && (
                          <label className="flex items-center gap-1 cursor-pointer flex-shrink-0">
                            <input
                              type="radio"
                              name="componente-principal"
                              checked={comp.papel === 'principal'}
                              onChange={() => {
                                setComponentesMisto((prev) =>
                                  prev.map((c) => ({
                                    ...c,
                                    papel:
                                      c.tipo === t
                                        ? ('principal' as const)
                                        : ('adicional' as const),
                                  })),
                                )
                                marcarFiscalDirty('componentes_json')
                              }}
                            />
                            <span className="text-[10px] font-bold text-violet-800">Principal</span>
                          </label>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* BOX COM VINCULAÇÃO FISCAL OBRIGATÓRIA (ITEM 5 DO PEDIDO) */}
            <div className="p-3 bg-slate-50 border rounded-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-800">Documento Fiscal Vinculado:</span>
                  <span
                    className={`font-bold px-2 py-0.5 rounded text-[11px] ${
                      formData.documento_fiscal_tipo === 'nfe'
                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                        : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                    }`}
                  >
                    {formData.documento_fiscal_tipo === 'nfe'
                      ? 'NF-e (Materiais)'
                      : 'NFS-e (Serviços)'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  {CONTRACT_FISCAL_MAP[formData.tipo_contrato]?.motivo_tributario}
                </p>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                {formData.documento_fiscal_tipo === 'nfse' && (
                  <div className="space-y-0.5">
                    <Label className="text-[10px] uppercase font-bold text-slate-500">
                      Código LC 116:
                    </Label>
                    <Input
                      value={formData.lc116_codigo}
                      onChange={(e) => {
                        setFormData({ ...formData, lc116_codigo: e.target.value })
                        marcarFiscalDirty('lc116_codigo')
                      }}
                      placeholder="14.01 / 11.02"
                      className="h-7 w-28 text-xs font-mono font-bold bg-white"
                    />
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* DADOS GERAIS DO CONTRATO */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              Dados do Contrato
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Número do Contrato</Label>
              <Input
                value={formData.numero}
                onChange={(e) => setFormData({ ...formData, numero: e.target.value })}
                className="h-9 text-xs font-mono font-bold"
              />
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Nome do Contrato / Objeto
              </Label>
              <Input
                value={formData.nome}
                onChange={(e) => setFormData({ ...formData, nome: e.target.value })}
                placeholder="Ex: Contrato de Locação e Monitoramento de CFTV"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Cliente *</Label>
              <CustomerCombobox
                customers={customers}
                value={formData.cliente}
                onChange={(val) =>
                  setFormData({ ...formData, cliente: val, endereco_execucao: '' })
                }
                placeholder="Selecione o cliente (busque por nome fantasia, razão ou CNPJ)..."
                required
              />
            </div>

            {/* SELETOR DE UNIDADE/ENDEREÇO DO CLIENTE */}
            <div className="md:col-span-3">
              <ClientAddressSelector
                clienteId={formData.cliente}
                value={formData.endereco_execucao}
                onChange={(addressId) =>
                  setFormData((prev) => ({ ...prev, endereco_execucao: addressId }))
                }
                helperText="Quando o cliente tem mais de uma unidade/obra, selecione aqui para constar no documento impresso."
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Valor Mensal (R$) *</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={formData.valor_mensal || ''}
                onChange={(e) => {
                  setFormData({ ...formData, valor_mensal: parseFloat(e.target.value) || 0 })
                  marcarFiscalDirty('valor_mensal')
                }}
                placeholder="0,00"
                required
                className="h-9 text-xs font-bold text-teal-800"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Data de Início</Label>
              <Input
                type="date"
                value={formData.data_inicio}
                onChange={(e) => setFormData({ ...formData, data_inicio: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Data de Fim (Opcional)</Label>
              <Input
                type="date"
                value={formData.data_fim}
                onChange={(e) => setFormData({ ...formData, data_fim: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Status do Contrato</Label>
              <Select
                value={formData.status}
                onValueChange={(val: any) => setFormData({ ...formData, status: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Ativo">Ativo</SelectItem>
                  <SelectItem value="Pausado">Pausado</SelectItem>
                  <SelectItem value="Encerrado">Encerrado</SelectItem>
                  <SelectItem value="Cancelado">Cancelado</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Índice de Reajuste</Label>
              <Select
                value={formData.indice_reajuste}
                onValueChange={(val: any) => setFormData({ ...formData, indice_reajuste: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="IPCA">IPCA (IBGE)</SelectItem>
                  <SelectItem value="IGP-M">IGP-M (FGV)</SelectItem>
                  <SelectItem value="INPC">INPC</SelectItem>
                  <SelectItem value="Fixo">Fixo / Sem Reajuste</SelectItem>
                  <SelectItem value="Outro">Outro Acordo</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Período de Reajuste</Label>
              <Select
                value={formData.periodo_reajuste}
                onValueChange={(val: any) => setFormData({ ...formData, periodo_reajuste: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Anual">Anual (A cada 12 meses)</SelectItem>
                  <SelectItem value="Semestral">Semestral (A cada 6 meses)</SelectItem>
                  <SelectItem value="Bienal">Bienal (A cada 24 meses)</SelectItem>
                  <SelectItem value="Nenhum">Nenhum</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <PieChart className="h-3.5 w-3.5 text-blue-900" /> Centro de Custo
              </Label>
              <Select
                value={formData.centro_custo || 'none'}
                onValueChange={(val) =>
                  setFormData({ ...formData, centro_custo: val === 'none' ? '' : val })
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o centro de custo..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum Centro de Custo</SelectItem>
                  {costCenters.map((cc) => (
                    <SelectItem key={cc.id} value={cc.nome}>
                      {cc.codigo} - {cc.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Consultor / Vendedor Responsável
              </Label>
              <Select
                value={formData.vendedor || 'none'}
                onValueChange={(val) =>
                  setFormData({ ...formData, vendedor: val === 'none' ? '' : val })
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o vendedor responsável..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum vendedor direto</SelectItem>
                  {usersList.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name || u.email}{' '}
                      {u.email === 'rogeriodelfrate@gmail.com' ? '(Admin/Consultor)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-3 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Descrição / Serviços Inclusos
              </Label>
              <Textarea
                value={formData.descricao}
                onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                placeholder="Detalhes dos atendimentos mensais, cláusulas de reajuste, SLA..."
                className="text-xs min-h-[80px]"
              />
            </div>

            {/* CONFIGURAÇÃO DO ESCOPO: DIAS DA SEMANA E HORÁRIO COMERCIAL */}
            <div className="md:col-span-3 p-3.5 bg-slate-50 border rounded-lg space-y-3">
              <div>
                <Label className="text-xs font-bold text-slate-800">
                  Dias da Semana de Prestação do Serviço (Escopo Operacional)
                </Label>
                <p className="text-[11px] text-slate-500">
                  Marque os dias da semana em que os atendimentos/rotinas do contrato serão
                  realizados:
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5 pt-1">
                {['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'].map(
                  (dia) => {
                    const isChecked = (formData.dias_semana || []).includes(dia)
                    return (
                      <label
                        key={dia}
                        htmlFor={`dia-${dia}`}
                        className={`flex items-center space-x-2 p-2 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-blue-50 border-blue-300 text-blue-900 font-semibold'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <Checkbox
                          id={`dia-${dia}`}
                          checked={isChecked}
                          onCheckedChange={(checked) => {
                            const atuais = new Set(formData.dias_semana || [])
                            if (checked) {
                              atuais.add(dia)
                            } else {
                              atuais.delete(dia)
                            }
                            const ordemDias = [
                              'Segunda',
                              'Terça',
                              'Quarta',
                              'Quinta',
                              'Sexta',
                              'Sábado',
                              'Domingo',
                            ]
                            const ordenados = ordemDias.filter((d) => atuais.has(d))
                            setFormData({ ...formData, dias_semana: ordenados })
                          }}
                        />
                        <span>{dia}</span>
                      </label>
                    )
                  },
                )}
              </div>

              <div className="p-2.5 bg-blue-50/70 border border-blue-200 rounded text-[11px] text-blue-950 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-blue-700 flex-shrink-0" />
                <span>
                  <strong>Observação de Horário Comercial:</strong> Os serviços serão prestados em
                  horário comercial, salvo exceções que deverão ser tratadas previamente entre as
                  partes. (Inserida automaticamente na cláusula de escopo e no PDF do contrato).
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* FRENTE 2 — CLÁUSULAS CONTRATUAIS: VENCIMENTO, PAGAMENTO, SLA & VISITAS IMPRODUTIVAS */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              <CardTitle className="text-sm font-semibold text-slate-900">
                Cláusulas Contratuais, Financeiras & SLA (Regras Contratuais)
              </CardTitle>
            </div>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
              Minuta Jurídica RD
            </span>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Tipo de Pagamento do Contrato *
              </Label>
              <Select
                value={formData.tipo_pagamento}
                onValueChange={(val: any) => setFormData({ ...formData, tipo_pagamento: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Boleto Bancário">Boleto Bancário</SelectItem>
                  <SelectItem value="Pix">Pix</SelectItem>
                  <SelectItem value="Transferência Bancária">Transferência Bancária</SelectItem>
                  <SelectItem value="Outro">Outro Acordo</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Dia de Emissão da Fatura / NF
              </Label>
              <Input
                type="number"
                min="1"
                max="31"
                placeholder="Ex: 1, 10, 15... (opcional)"
                value={formData.dia_emissao === '' ? '' : formData.dia_emissao}
                onChange={(e) => {
                  const val =
                    e.target.value === ''
                      ? ''
                      : Math.max(1, Math.min(31, parseInt(e.target.value) || 1))
                  setFormData({
                    ...formData,
                    dia_emissao: val,
                    dia_referencia: val !== '' ? val : formData.dia_referencia,
                  })
                  marcarFiscalDirty('dia_emissao')
                  marcarFiscalDirty('dia_referencia')
                }}
                className="h-9 text-xs font-bold"
              />
              <span className="text-[11px] text-slate-500">
                Dia do mês em que a nota/fatura é emitida (livre configuração).
              </span>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Dia do Vencimento da Fatura *
              </Label>
              <Input
                type="number"
                min="1"
                max="31"
                placeholder="Ex: 5, 10, 20..."
                value={formData.dia_vencimento === '' ? '' : formData.dia_vencimento}
                onChange={(e) => {
                  const val =
                    e.target.value === ''
                      ? ''
                      : Math.max(1, Math.min(31, parseInt(e.target.value) || 1))
                  setFormData({
                    ...formData,
                    dia_vencimento: val,
                  })
                  marcarFiscalDirty('dia_vencimento')
                }}
                className="h-9 text-xs font-bold text-emerald-900"
                required
              />
              <span className="text-[11px] text-slate-500">
                Dia do mês pactuado para vencimento (obedecerá exatamente ao digitado).
              </span>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Valor Visita Improdutiva (R$)
              </Label>
              <Input
                type="number"
                step="1"
                min="0"
                placeholder="0 = sem cobrança / isenção (ou R$ 350)"
                value={
                  formData.valor_visita_improdutiva === '' ? '' : formData.valor_visita_improdutiva
                }
                onChange={(e) => {
                  const val =
                    e.target.value === '' ? '' : Math.max(0, parseFloat(e.target.value) || 0)
                  setFormData({
                    ...formData,
                    valor_visita_improdutiva: val,
                  })
                }}
                className="h-9 text-xs font-bold text-amber-900"
              />
              <span className="text-[11px] text-slate-500">
                Opcional. Se zerar (0), indica <strong>isenção de cobrança</strong>. Em branco usa
                padrão R$ 350,00.
              </span>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                SLA - Chamados Ordinários
              </Label>
              <Input
                value={formData.prazo_chamado_ordinario}
                onChange={(e) =>
                  setFormData({ ...formData, prazo_chamado_ordinario: e.target.value })
                }
                placeholder="Ex: até 24 horas úteis"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <Label className="text-xs font-semibold text-slate-700">
                SLA - Chamados Urgentes / Críticos
              </Label>
              <Input
                value={formData.prazo_chamado_urgente}
                onChange={(e) =>
                  setFormData({ ...formData, prazo_chamado_urgente: e.target.value })
                }
                placeholder="Ex: até 4 horas"
                className="h-9 text-xs"
              />
            </div>

            <div className="md:col-span-3 p-3 bg-slate-50 border rounded-lg text-xs space-y-1.5 text-slate-600">
              <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Resumo das Cláusulas Automáticas na Impressão/PDF:
              </div>
              <ul className="list-disc pl-5 space-y-1 text-[11px]">
                <li>
                  <strong>Emissão & Vencimento:</strong>{' '}
                  {formData.dia_emissao !== ''
                    ? `Emissão todo dia ${formData.dia_emissao}`
                    : 'Conforme emissão mensal'}{' '}
                  e vencimento todo dia{' '}
                  <strong className="text-emerald-800">
                    {formData.dia_vencimento !== '' ? formData.dia_vencimento : 'pactuado'}
                  </strong>{' '}
                  via {formData.tipo_pagamento}.
                </li>
                <li>
                  <strong>Mora & Justa Causa:</strong> Atrasos &gt; 5 dias podem suspender o
                  serviço; atrasos &gt; 30 dias evoluem para encerramento por justa causa sem
                  prejuízo dos valores devidos.
                </li>
                <li>
                  <strong>SLA & Serviços Externos:</strong> Ordinários (
                  <strong className="text-slate-800">
                    {formData.prazo_chamado_ordinario || 'até 24 horas úteis'}
                  </strong>
                  ) e Urgentes (
                  <strong className="text-slate-800">
                    {formData.prazo_chamado_urgente || 'até 4 horas'}
                  </strong>
                  ). Prazo final de solução dependente de ações/serviços externos (ex: fábrica) até
                  30 dias.
                </li>
                <li>
                  <strong>Visitas Improdutivas:</strong>{' '}
                  {formData.valor_visita_improdutiva !== '' &&
                  Number(formData.valor_visita_improdutiva) === 0 ? (
                    <span className="text-emerald-700 font-bold">
                      Sem cobrança (isento de taxa de visita improdutiva)
                    </span>
                  ) : (
                    <span>
                      {formatCurrency(
                        formData.valor_visita_improdutiva !== ''
                          ? Number(formData.valor_visita_improdutiva)
                          : 350,
                      )}{' '}
                      por impedimento de acesso ou chamado indevido, corrigido por{' '}
                      {formData.indice_reajuste}.
                    </span>
                  )}
                </li>
              </ul>
            </div>
          </CardContent>
        </Card>

        {/* =========================================================================
            ITEM 2 DO PEDIDO: FLUXO DE LOCAÇÃO VINCULADO A PROPOSTA
            "Em relação ao contrato de locação abrir uma pergunta de se ele está atrelado
            a uma proposta. Se uma proposta for indicada ele deverá levantar os custos
            estimados dos materiais constantes da proposta e preencher automaticamente o
            valor do custo de materiais, acrescentando o valor de serviços como taxa de
            implantação. Abrir também uma pergunta sobre incluir os valores de serviço na
            locação. Considerar o valor de venda de serviço mas os custos de materiais e
            colocar no campo de custo de materiais. A regra de amortização continua como está."
           ========================================================================= */}
        {formData.tipo_contrato === 'Locação de Equipamentos' && (
          <Card className="border-blue-300 shadow-sm bg-blue-50/20">
            <CardHeader className="pb-3 border-b border-blue-200 flex flex-row items-center justify-between">
              <div className="flex items-center gap-2">
                <Calculator className="h-4 w-4 text-blue-900" />
                <CardTitle className="text-sm font-semibold text-blue-950">
                  Fluxo de Locação & Vinculação de Proposta (Item 2)
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              {/* PERGUNTA 1: CONTRATO ATRELADO A UMA PROPOSTA? */}
              <div className="p-3.5 bg-white rounded-lg border border-blue-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <Label className="text-xs font-bold text-slate-800">
                      Contrato atrelado a uma proposta?
                    </Label>
                    <p className="text-[11px] text-slate-500">
                      A proposta vinculada serve APENAS como anexo. Nenhum valor ou item é puxado
                      automaticamente — a importação de itens é feita apenas pelo botão explícito.
                    </p>
                  </div>
                  <RadioGroup
                    value={formData.contrato_atrelado_proposta ? 'sim' : 'nao'}
                    onValueChange={(val) => {
                      const isSim = val === 'sim'
                      setFormData((prev) => ({
                        ...prev,
                        contrato_atrelado_proposta: isSim,
                        proposta_id: isSim ? prev.proposta_id : '',
                      }))
                    }}
                    className="flex items-center gap-4"
                  >
                    <div className="flex items-center space-x-1.5">
                      <RadioGroupItem value="sim" id="atrelado-sim" />
                      <Label
                        htmlFor="atrelado-sim"
                        className="text-xs font-semibold cursor-pointer"
                      >
                        Sim
                      </Label>
                    </div>
                    <div className="flex items-center space-x-1.5">
                      <RadioGroupItem value="nao" id="atrelado-nao" />
                      <Label
                        htmlFor="atrelado-nao"
                        className="text-xs font-semibold cursor-pointer"
                      >
                        Não (Manual)
                      </Label>
                    </div>
                  </RadioGroup>
                </div>

                {formData.contrato_atrelado_proposta && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <Label className="text-xs font-semibold text-blue-900 flex items-center gap-1.5">
                      Selecione a Proposta Vinculada:
                      {loadingProposalItems && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                      )}
                    </Label>
                    <Select
                      value={formData.proposta_id}
                      onValueChange={(pId) => handleSelectProposta(pId)}
                    >
                      <SelectTrigger className="h-9 text-xs bg-slate-50">
                        <SelectValue placeholder="Selecione a proposta correspondente..." />
                      </SelectTrigger>
                      <SelectContent>
                        {proposals
                          .filter(
                            (p) =>
                              !formData.cliente ||
                              p.cliente === formData.cliente ||
                              p.status === 'Aceita' ||
                              p.status === 'Em Andamento',
                          )
                          .map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.numero} - {formatCurrency(p.valor || 0)} - {p.status} (
                              {p.descricao?.slice(0, 40) || 'Sem descrição'})
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              {/* PERGUNTA 2: INCLUIR VALORES DE SERVIÇO NA LOCAÇÃO? */}
              <div className="p-3.5 bg-white rounded-lg border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <Label className="text-xs font-bold text-slate-800">
                    Incluir os valores de serviço na locação?
                  </Label>
                  <p className="text-[11px] text-slate-500">
                    <strong>Sim:</strong> Os serviços são diluídos na mensalidade da locação. |{' '}
                    <strong>Não:</strong> Serviços cobrados como Taxa de Implantação única separada.
                  </p>
                </div>

                <RadioGroup
                  value={formData.incluir_servicos_locacao ? 'sim' : 'nao'}
                  onValueChange={(val) => {
                    const inc = val === 'sim'
                    handleRecalculateLocacao(
                      custoMateriaisCalc,
                      markupCalc,
                      servicosTaxaCalc,
                      formData.meses_locacao,
                      inc,
                    )
                  }}
                  className="flex items-center gap-4 flex-shrink-0"
                >
                  <div className="flex items-center space-x-1.5">
                    <RadioGroupItem value="sim" id="inc-serv-sim" />
                    <Label htmlFor="inc-serv-sim" className="text-xs font-semibold cursor-pointer">
                      Sim (Na Mensalidade)
                    </Label>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <RadioGroupItem value="nao" id="inc-serv-nao" />
                    <Label htmlFor="inc-serv-nao" className="text-xs font-semibold cursor-pointer">
                      Não (Taxa Única)
                    </Label>
                  </div>
                </RadioGroup>
              </div>

              {/* CAMPOS DE CÁLCULO E AMORTIZAÇÃO (INALTERADOS) */}
              <div className="space-y-4 bg-white p-4 rounded-lg border border-blue-200 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Prazo do Contrato
                    </Label>
                    <Select
                      value={String(formData.meses_locacao)}
                      onValueChange={(val) => {
                        const m = parseInt(val)
                        handleRecalculateLocacao(
                          custoMateriaisCalc,
                          markupCalc,
                          servicosTaxaCalc,
                          m,
                          formData.incluir_servicos_locacao,
                        )
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="12">12 Meses (Amortiza em 6x)</SelectItem>
                        <SelectItem value="24">24 Meses (Amortiza em 12x)</SelectItem>
                        <SelectItem value="36">36 Meses (Amortiza em 18x)</SelectItem>
                        <SelectItem value="48">48 Meses (Amortiza em 24x)</SelectItem>
                        <SelectItem value="60">60 Meses (Amortiza em 30x)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Base Venda Produtos (R$)
                    </Label>
                    <Input
                      type="number"
                      step="100"
                      value={custoMateriaisCalc}
                      onChange={(e) => {
                        const c = parseFloat(e.target.value) || 0
                        setCustoMateriaisCalc(c)
                        handleRecalculateLocacao(
                          c,
                          markupCalc,
                          servicosTaxaCalc,
                          formData.meses_locacao,
                          formData.incluir_servicos_locacao,
                        )
                      }}
                      className="h-9 text-xs font-bold"
                      title="Valor de venda dos produtos da proposta considerado como custo na locação"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">Markup Aplicado</Label>
                    <Input
                      type="number"
                      step="0.05"
                      value={markupCalc}
                      onChange={(e) => {
                        const mk = parseFloat(e.target.value) || 1
                        setMarkupCalc(mk)
                        handleRecalculateLocacao(
                          custoMateriaisCalc,
                          mk,
                          servicosTaxaCalc,
                          formData.meses_locacao,
                          formData.incluir_servicos_locacao,
                        )
                      }}
                      className="h-9 text-xs font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      {formData.incluir_servicos_locacao
                        ? 'Base Venda Serviços (R$)'
                        : 'Taxa de Implantação / Serviços (R$)'}
                    </Label>
                    <Input
                      type="number"
                      step="100"
                      value={servicosTaxaCalc}
                      onChange={(e) => {
                        const s = parseFloat(e.target.value) || 0
                        setServicosTaxaCalc(s)
                        handleRecalculateLocacao(
                          custoMateriaisCalc,
                          markupCalc,
                          s,
                          formData.meses_locacao,
                          formData.incluir_servicos_locacao,
                        )
                      }}
                      className="h-9 text-xs font-bold"
                      title="Valor de venda dos serviços da proposta"
                    />
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border rounded-lg flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div>
                    <span className="text-slate-500">Base com Markup ({markupCalc}x):</span>{' '}
                    <strong className="text-slate-900">
                      {formatCurrency(
                        (formData.incluir_servicos_locacao
                          ? custoMateriaisCalc + servicosTaxaCalc
                          : custoMateriaisCalc) * markupCalc,
                      )}
                    </strong>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Amortização em {Math.floor(formData.meses_locacao / 2)} parcelas mensais
                      (metade do contrato de {formData.meses_locacao}m)
                      {formData.incluir_servicos_locacao
                        ? ' (produtos e serviços somados no custo e amortizados)'
                        : ` · Serviços como Taxa de Implantação única de ${formatCurrency(formData.taxa_implantacao)}`}
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-[11px] font-bold text-slate-500 block uppercase">
                      Mensalidade de Locação Calculada
                    </span>
                    <span className="text-xl font-black text-blue-950 font-mono">
                      {formatCurrency(formData.valor_mensal)} /mês
                    </span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* =========================================================================
            ITEM 4 DO PEDIDO: COMPOSIÇÃO DE VALOR PARA NOVOS TIPOS DE CONTRATO
            (Monitoramento, Portaria Remota, Manutenção, Alocação de Mão de Obra)
           ========================================================================= */}
        {formData.tipo_contrato !== 'Locação de Equipamentos' && (
          <Card className="border-indigo-200 shadow-sm bg-indigo-50/20">
            <CardHeader className="pb-3 border-b border-indigo-100 flex flex-row items-center justify-between">
              <div className="flex items-center gap-2">
                {getTipoIcon(formData.tipo_contrato)}
                <CardTitle className="text-sm font-semibold text-indigo-950">
                  Composição do Valor:{' '}
                  {formData.tipo_contrato === 'Outro' && formData.tipo_contrato_outro?.trim()
                    ? `Outro (${formData.tipo_contrato_outro.trim()})`
                    : formData.tipo_contrato}{' '}
                  (Item 4)
                </CardTitle>
              </div>

              {/* Escolha: Cálculo por proposta OU livre digitação manual */}
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={formData.composicao_tipo === 'manual' ? 'default' : 'outline'}
                  onClick={() => setFormData({ ...formData, composicao_tipo: 'manual' })}
                  className="h-7 text-xs"
                >
                  Livre Digitação (Manual)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={formData.composicao_tipo === 'proposta' ? 'default' : 'outline'}
                  onClick={() => setFormData({ ...formData, composicao_tipo: 'proposta' })}
                  className="h-7 text-xs bg-indigo-900 text-white"
                >
                  Proposta Vinculada
                </Button>
              </div>
            </CardHeader>

            <CardContent className="pt-4 space-y-4">
              {formData.composicao_tipo === 'proposta' && (
                <div className="p-3 bg-white border border-indigo-200 rounded-lg space-y-2">
                  <Label className="text-xs font-semibold text-slate-700">
                    Selecione a Proposta de Origem:
                  </Label>
                  <Select
                    value={formData.proposta_id}
                    // v0.0.629 — Proposta vinculada = APENAS anexo/referência.
                    // Nenhum campo do contrato (cliente, valor_mensal etc.) é sobrescrito aqui;
                    // a única via de trazer itens é o botão explícito de importação.
                    onValueChange={(pId) => handleSelectProposta(pId)}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Selecione a proposta..." />
                    </SelectTrigger>
                    <SelectContent>
                      {proposals.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.numero} - {formatCurrency(p.valor || 0)} ({p.status})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* CAMPOS ESPECÍFICOS POR TIPO */}
              {formData.tipo_contrato === 'Monitoramento de Alarmes e Imagens' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-3.5 rounded-lg border border-indigo-200 text-xs">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Qtd. Pontos / Câmeras Monitoradas
                    </Label>
                    <Input
                      type="number"
                      placeholder="Ex: 16"
                      defaultValue={formData.composicao_campos?.qtd_cameras || ''}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          composicao_campos: {
                            ...prev.composicao_campos,
                            qtd_cameras: e.target.value,
                          },
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Tipo de Comunicação
                    </Label>
                    <Input
                      placeholder="Ex: IP + GPRS / Chip M2M"
                      defaultValue={formData.composicao_campos?.comunicacao || ''}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          composicao_campos: {
                            ...prev.composicao_campos,
                            comunicacao: e.target.value,
                          },
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Ronda Móvel / Apoio Tático
                    </Label>
                    <Input
                      placeholder="Ex: Inclusa até 2 acionamentos"
                      defaultValue={formData.composicao_campos?.ronda_movel || ''}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          composicao_campos: {
                            ...prev.composicao_campos,
                            ronda_movel: e.target.value,
                          },
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              )}

              {formData.tipo_contrato === 'Portaria Remota' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-3.5 rounded-lg border border-indigo-200 text-xs">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Número de Unidades / Apartamentos
                    </Label>
                    <Input
                      type="number"
                      placeholder="Ex: 48"
                      defaultValue={formData.composicao_campos?.num_unidades || ''}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          composicao_campos: {
                            ...prev.composicao_campos,
                            num_unidades: e.target.value,
                          },
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Qtd. Portões / Eclusas Controladas
                    </Label>
                    <Input
                      type="number"
                      placeholder="Ex: 3"
                      defaultValue={formData.composicao_campos?.num_portões || ''}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          composicao_campos: {
                            ...prev.composicao_campos,
                            num_portões: e.target.value,
                          },
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Nobreak / Gerador Autonomia
                    </Label>
                    <Input
                      placeholder="Ex: Banco de baterias 4h"
                      defaultValue={formData.composicao_campos?.autonomia_energia || ''}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          composicao_campos: {
                            ...prev.composicao_campos,
                            autonomia_energia: e.target.value,
                          },
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              )}

              {formData.tipo_contrato === 'Manutenção Corretiva e Preventiva' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-3.5 rounded-lg border border-indigo-200 text-xs">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Periodicidade Preventiva
                    </Label>
                    <Input
                      placeholder="Ex: Mensal / Bimestral"
                      defaultValue={formData.composicao_campos?.periodicidade_preventiva || ''}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          composicao_campos: {
                            ...prev.composicao_campos,
                            periodicidade_preventiva: e.target.value,
                          },
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      SLA Máximo de Atendimento (Composição)
                    </Label>
                    <Input
                      placeholder="Ex: 4 horas para emergências"
                      value={formData.composicao_campos?.sla || ''}
                      onChange={(e) => {
                        const val = e.target.value
                        setFormData((prev) => ({
                          ...prev,
                          prazo_chamado_urgente: val || prev.prazo_chamado_urgente,
                          composicao_campos: { ...prev.composicao_campos, sla: val },
                        }))
                      }}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Peças de Reposição Inclusas?
                    </Label>
                    <Input
                      placeholder="Ex: Apenas mão de obra / Peças faturadas a parte"
                      defaultValue={formData.composicao_campos?.pecas_inclusas || ''}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          composicao_campos: {
                            ...prev.composicao_campos,
                            pecas_inclusas: e.target.value,
                          },
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              )}

              {formData.tipo_contrato === 'Alocação de Mão de Obra' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-3.5 rounded-lg border border-indigo-200 text-xs">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Qtd. Profissionais / Técnicos
                    </Label>
                    <Input
                      type="number"
                      placeholder="Ex: 2"
                      defaultValue={formData.composicao_campos?.qtd_profissionais || ''}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          composicao_campos: {
                            ...prev.composicao_campos,
                            qtd_profissionais: e.target.value,
                          },
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Carga Horária / Escala
                    </Label>
                    <Input
                      placeholder="Ex: 44h semanais / 12x36"
                      defaultValue={formData.composicao_campos?.escala || ''}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          composicao_campos: { ...prev.composicao_campos, escala: e.target.value },
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Função / Especialidade
                    </Label>
                    <Input
                      placeholder="Ex: Técnico de CFTV / Eletrotécnico"
                      defaultValue={formData.composicao_campos?.funcao || ''}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          composicao_campos: { ...prev.composicao_campos, funcao: e.target.value },
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* COMPOSIÇÃO DE ITENS RECORRENTES (PERSISTÊNCIA EM itens_json) */}
        <ContractItemsCompositionCard
          items={dedupeLocacaoItemsForDisplay(contractItems)}
          onChange={(newItems) => {
            setContractItems(newItems)
            marcarFiscalDirty('itens_json')
          }}
          products={productsList}
          propostaId={formData.proposta_id}
          propostaNumero={proposals.find((p) => p.id === formData.proposta_id)?.numero}
          onImportPropostaItems={handleImportProposalItemsAsComposition}
          loadingImport={loadingProposalItems}
          valorMensalContrato={formData.valor_mensal}
          prazoMeses={formData.meses_locacao}
          onSyncValorMensal={(total) => {
            setFormData((prev) => ({ ...prev, valor_mensal: total }))
            toast({
              title: 'Valor Mensal Sincronizado',
              description: `Valor mensal do contrato atualizado para ${formatCurrency(total)}.`,
            })
          }}
          isLocacao={
            formData.tipo_contrato === 'Locação de Equipamentos' ||
            formData.modalidade === 'Locação' ||
            (formData.tipo_contrato || '').toLowerCase().includes('locaç') ||
            (formData.tipo_contrato || '').toLowerCase().includes('locac')
          }
        />

        {/* OBSERVAÇÕES DA NOTA (anterior à Automação de Recorrência e Faturamento) */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <Receipt className="h-4 w-4 text-slate-700" />
              Observações da Nota
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Texto livre que vai para o rodapé da Descrição do Serviço (NFS-e) ou para os Dados
              Adicionais (NF-e de produto), sempre acompanhado dos dados bancários abaixo.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-2">
            <Textarea
              value={formData.observacoes_nota}
              onChange={(e) => setFormData({ ...formData, observacoes_nota: e.target.value })}
              placeholder="Ex: Informações exigidas pelo cliente no processo interno de recebimento..."
              className="text-xs min-h-[70px] leading-relaxed"
            />
            <p className="text-[10px] text-slate-500 leading-snug">
              Enviado junto do texto fixo:{' '}
              <span className="font-mono">{DADOS_BANCARIOS_NOTA_RESUMIDO}</span>
            </p>
          </CardContent>
        </Card>

        {/* AUTOMAÇÃO DE NOTAS FISCAIS & RECORRÊNCIA */}
        <Card className="border-teal-200 shadow-sm bg-teal-50/20">
          <CardHeader className="pb-3 border-b border-teal-100 flex flex-row items-center gap-2">
            <Zap className="h-4 w-4 text-amber-500" />
            <CardTitle className="text-sm font-semibold text-teal-950">
              Automação de Recorrência & Faturamento
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="flex flex-col sm:flex-row gap-6">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="recorrente"
                  checked={formData.recorrente}
                  onCheckedChange={(checked) =>
                    setFormData({ ...formData, recorrente: Boolean(checked) })
                  }
                />
                <Label htmlFor="recorrente" className="text-xs font-medium cursor-pointer">
                  Contrato Recorrente
                </Label>
              </div>

              <div className="flex items-center space-x-2">
                <Checkbox
                  id="automatico"
                  checked={formData.automatico}
                  onCheckedChange={(checked) =>
                    setFormData({ ...formData, automatico: Boolean(checked) })
                  }
                />
                <Label
                  htmlFor="automatico"
                  className="text-xs font-medium text-teal-900 cursor-pointer"
                >
                  Criar nota fiscal e fatura automaticamente
                </Label>
              </div>
            </div>

            {formData.automatico && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-teal-100">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Intervalo de Cobrança
                  </Label>
                  <Select
                    value={formData.intervalo}
                    onValueChange={(val: any) => setFormData({ ...formData, intervalo: val })}
                  >
                    <SelectTrigger className="h-9 text-xs bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Mensal">Mensal</SelectItem>
                      <SelectItem value="Quinzenal">Quinzenal</SelectItem>
                      <SelectItem value="Semanal">Semanal</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Dia de Referência para Emissão
                  </Label>
                  <Input
                    type="number"
                    min="1"
                    max="31"
                    value={formData.dia_referencia || 1}
                    onChange={(e) =>
                      setFormData({ ...formData, dia_referencia: parseInt(e.target.value) || 1 })
                    }
                    className="h-9 text-xs bg-white"
                  />
                  <span className="text-[11px] text-slate-500">
                    O robô do sistema (cron horário) gerará a fatura/nota automaticamente neste dia.
                  </span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex items-center justify-between gap-3">
          <div>
            {isEditing && id && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setValidationDialogOpen(true)}
                className="text-xs border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 gap-1.5"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Validar Pronto para Emissão
              </Button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <Link to="/propostas-contratos/contratos">
              <Button type="button" variant="outline" className="text-xs">
                Cancelar
              </Button>
            </Link>
            <Button
              type="submit"
              disabled={loading}
              className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Salvando...
                </>
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4" /> Salvar Contrato
                </>
              )}
            </Button>
          </div>
        </div>
      </form>

      {/* Modal de Validação do Contrato */}
      {id && (
        <ContractValidationDialog
          open={validationDialogOpen}
          onOpenChange={setValidationDialogOpen}
          contractId={id}
          contractNumber={formData.numero}
          contractName={formData.nome}
        />
      )}
    </div>
  )
}
