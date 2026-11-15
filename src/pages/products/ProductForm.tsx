import { useState, useEffect } from 'react'
import { useNavigate, useParams, Link, useSearchParams } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  ProductGroupModel,
  ProductSubgroupModel,
  UnitModel,
  SupplierModel,
  PriceTableModel,
  PricingSettingsModel,
  getNextSequence,
} from '@/types/erp'
import {
  getPricingSettings,
  calculateOfficialPrice,
  calculateResultingMarkup,
  calculateTotalMarkupRate,
  getComponentsForType,
  getLaborRateReferences,
  calculateServiceLaborCost,
  decimalHoursToTimeString,
  timeStringToDecimalHours,
  ESTRUTURA_EXECUCAO_OPCOES,
  LaborRateReference,
  EstruturaExecucaoTipo,
} from '@/services/pricingService'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useToast } from '@/hooks/use-toast'
import {
  ArrowLeft,
  Save,
  Loader2,
  Info,
  Calculator,
  Image as ImageIcon,
  AlertCircle,
  Package,
  Wrench,
  CheckCircle2,
} from 'lucide-react'
import { extractFieldErrors, getErrorMessage } from '@/lib/pocketbase/errors'
import { sortByNome } from '@/lib/sortUtils'
import { formatPercent } from '@/lib/formatters'
import { COMMON_CFOPS } from '@/lib/fiscalData'
import { SafeProductImage } from '@/components/products/SafeProductImage'
import { NcmCombobox } from '@/components/products/NcmCombobox'
import { Lc116Combobox } from '@/components/products/Lc116Combobox'
import { SerialNumberInput } from '@/components/common/SerialNumberInput'
import { NfseNacionalCombobox } from '@/components/products/NfseNacionalCombobox'
import { calcularCestAutomatico } from '@/lib/cestAuto'

const UNIDADES_PRODUTO = ['UN', 'Pç', 'CX', 'M', 'BR', 'KG', 'M²', 'L', 'PAR']
const UNIDADES_SERVICO = ['H', 'SERVIÇO', 'DIA', 'MÊS', 'UN', 'M²', 'PONTOS']

export default function ProductForm() {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()

  // Determinar tipo inicial pelo query param ou default Produto
  const paramTipo = searchParams.get('tipo')
  const initialTipo: 'Produto' | 'Serviço' =
    paramTipo === 'servico' || paramTipo === 'Serviço' ? 'Serviço' : 'Produto'

  const [itemType, setItemType] = useState<'Produto' | 'Serviço'>(initialTipo)

  const [groups, setGroups] = useState<ProductGroupModel[]>([])
  const [subgroups, setSubgroups] = useState<ProductSubgroupModel[]>([])
  const [units, setUnits] = useState<UnitModel[]>([])
  const [suppliers, setSuppliers] = useState<SupplierModel[]>([])
  const [priceTables, setPriceTables] = useState<PriceTableModel[]>([])
  const [brands, setBrands] = useState<string[]>([])
  const [manufacturers, setManufacturers] = useState<string[]>([])
  const [companyCnaes, setCompanyCnaes] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  // Configuração global de precificação oficial (Bloco 1)
  const [pricingSettings, setPricingSettings] = useState<PricingSettingsModel | null>(null)
  const [laborRates, setLaborRates] = useState<LaborRateReference | null>(null)

  // Bloco 1: tempo de execução em string (H:MM) para exibição/edição
  const [tempoExecucaoInput, setTempoExecucaoInput] = useState<string>('01:00')

  const [formData, setFormData] = useState({
    codigo: '',
    nome: '',
    tipo: initialTipo as 'Produto' | 'Serviço',
    grupo: '',
    subgrupo: '',
    grupos_secundarios: [] as string[],
    descricao: '',
    unidade_medida: initialTipo === 'Serviço' ? 'H' : 'UN',
    unidade_comercial: initialTipo === 'Serviço' ? 'H' : 'Pç',
    preco_venda: 0,
    custo_unitario: 0,
    // Bloco 1: Campos de tempo de execução e estrutura de equipe para serviços
    tempo_execucao_horas: 1.0,
    estrutura_execucao: '1 técnico' as EstruturaExecucaoTipo,
    custo_materiais: 0,
    custo_mao_de_obra: 0,
    markup: 1.5,
    desconto_maximo: 10,
    marca: '',
    fabricante: '',
    fornecedor_padrao: '',
    ultimo_preco_pago: 0,
    foto_url: '',
    estoque_minimo: 0,
    status: 'Ativo' as 'Ativo' | 'Inativo',
    ncm: '',
    cfop: initialTipo === 'Serviço' ? '5.933' : '5.102',
    codigo_emissao: '',
    lc116: '',
    lc116_codigo6: '',
    cnae: '',
    codigo_municipal: '',
    nao_faturavel: false,
    nao_movimentar_estoque: initialTipo === 'Serviço',
    recorrente: false,
    valor_locacao_mensal: '' as string | number,
    aliquota_icms: 0,
    aliquota_ipi: 0,
    sujeito_a_st: false,
    estados_st: [] as string[],
    cest: '',
    // Preenchimento automático CEST/ST: valor carregado do banco (referência de
    // "não editado manualmente"); não é campo de formulário, só de transporte.
    cest_original: '',
  })

  // Recalcula CEST + ST automaticamente sempre que o NCM muda (Conv. 142/2018).
  // Respeita CEST digitado manualmente (lib cestAuto.ts; backend reforça no save).
  const handleNcmChange = (val: string) => {
    setFormData((prev) => {
      const resultado = calcularCestAutomatico(
        { ...prev, ncm: val, tipo: 'Produto' },
        prev.cest_original,
      )
      return { ...prev, ncm: val, cest: resultado.cest, sujeito_a_st: resultado.sujeito_a_st }
    })
  }

  // Carregar grupos, subgrupos, unidades, fornecedores e dados se for edição
  useEffect(() => {
    const init = async () => {
      try {
        const [
          groupsRes,
          subRes,
          unitsRes,
          suppRes,
          ptRes,
          prodsRes,
          brandsColRes,
          mfsColRes,
          fiscalRes,
          compRes,
          prSett,
        ] = await Promise.all([
          pb.collection('product_groups').getFullList<ProductGroupModel>({ sort: 'nome' }),
          pb.collection('product_subgroups').getFullList<ProductSubgroupModel>({ sort: 'nome' }),
          pb
            .collection('units')
            .getFullList<UnitModel>({ sort: 'ordem,nome' })
            .catch(() => []),
          pb.collection('suppliers').getFullList<SupplierModel>({ sort: 'nome_razao' }),
          pb.collection('price_tables').getFullList<PriceTableModel>({ sort: 'nome' }),
          pb
            .collection('products')
            .getFullList({ fields: 'marca,fabricante' })
            .catch(() => []),
          pb
            .collection('product_brands')
            .getFullList({ sort: 'nome' })
            .catch(() => []),
          pb
            .collection('product_manufacturers')
            .getFullList({ sort: 'nome' })
            .catch(() => []),
          pb
            .collection('fiscal_settings')
            .getFullList({ filter: 'singleton_key = "only"' })
            .catch(() => []),
          pb
            .collection('company_settings')
            .getFullList({ filter: 'singleton_key = "only"' })
            .catch(() => []),
          getPricingSettings().catch(() => null),
        ])
        setGroups(sortByNome(groupsRes, (g) => g.nome))
        setSubgroups(sortByNome(subRes, (sg) => sg.nome))
        setUnits(unitsRes)
        setSuppliers(sortByNome(suppRes, (s) => s.nome_fantasia || s.nome_razao))
        setPriceTables(ptRes)
        if (prSett) setPricingSettings(prSett)

        // Derivar salários de referência de técnico e auxiliar
        const labor = await getLaborRateReferences(prSett)
        setLaborRates(labor)

        // Carregar CNAEs configurados na empresa
        const foundCnaes: string[] = []
        if (fiscalRes.length > 0) {
          const fs = fiscalRes[0] as any
          if (fs.cnae_principal) foundCnaes.push(fs.cnae_principal)
          if (Array.isArray(fs.cnaes_secundarios)) {
            fs.cnaes_secundarios.forEach((c: string) => {
              if (c && !foundCnaes.includes(c)) foundCnaes.push(c)
            })
          }
        }
        if (compRes.length > 0) {
          const cs = compRes[0] as any
          if (Array.isArray(cs.cnaes)) {
            cs.cnaes.forEach((c: string) => {
              if (c && !foundCnaes.includes(c)) foundCnaes.push(c)
            })
          }
        }
        setCompanyCnaes(foundCnaes)

        // 1. Extrair Marcas da coleção product_brands + produtos existentes
        const existingBrands = new Set<string>()
        brandsColRes.forEach((b: any) => {
          if (b.nome && b.nome.trim()) existingBrands.add(b.nome.trim())
        })
        prodsRes.forEach((p: any) => {
          if (p.marca && p.marca.trim()) existingBrands.add(p.marca.trim())
        })
        if (existingBrands.size === 0) {
          ;[
            'Intelbras',
            'Hikvision',
            'Dahua',
            'Linear-HCS',
            'Control iD',
            'PPA',
            'Garen',
            'Nice',
            'Furukawa',
          ].forEach((b) => existingBrands.add(b))
        }
        setBrands(Array.from(existingBrands).sort((a, b) => a.localeCompare(b, 'pt-BR')))

        // 2. Extrair Fabricantes da coleção product_manufacturers + produtos existentes
        const existingMfs = new Set<string>()
        mfsColRes.forEach((m: any) => {
          if (m.nome && m.nome.trim()) existingMfs.add(m.nome.trim())
        })
        prodsRes.forEach((p: any) => {
          if (p.fabricante && p.fabricante.trim()) existingMfs.add(p.fabricante.trim())
        })
        if (existingMfs.size === 0) {
          ;[
            'Intelbras S.A.',
            'Hangzhou Hikvision Digital Technology',
            'Control iD Indústria e Comércio',
            'Motores PPA',
            'Furukawa Electric LatAm',
          ].forEach((m) => existingMfs.add(m))
        }
        setManufacturers(Array.from(existingMfs).sort((a, b) => a.localeCompare(b, 'pt-BR')))

        if (id) {
          const rec = await pb.collection('products').getOne(id)
          const recTipo = (rec.tipo === 'Serviço' ? 'Serviço' : 'Produto') as 'Produto' | 'Serviço'
          setItemType(recTipo)

          const tempoHoras = Number(rec.tempo_execucao_horas) || 1.0
          setTempoExecucaoInput(decimalHoursToTimeString(tempoHoras))

          setFormData({
            codigo: rec.codigo || '',
            nome: rec.nome || '',
            tipo: recTipo,
            grupo: rec.grupo || '',
            subgrupo: rec.subgrupo || '',
            grupos_secundarios: rec.grupos_secundarios || [],
            descricao: rec.descricao || '',
            unidade_medida: rec.unidade_medida || (recTipo === 'Serviço' ? 'H' : 'UN'),
            unidade_comercial: rec.unidade_comercial || (recTipo === 'Serviço' ? 'H' : 'Pç'),
            preco_venda: rec.preco_venda || 0,
            custo_unitario: rec.custo_unitario || 0,
            tempo_execucao_horas: tempoHoras,
            estrutura_execucao: (rec.estrutura_execucao || '1 técnico') as EstruturaExecucaoTipo,
            custo_materiais: Number(rec.custo_materiais) || 0,
            custo_mao_de_obra: Number(rec.custo_mao_de_obra) || 0,
            markup: rec.markup || 1.5,
            desconto_maximo: rec.desconto_maximo || 10,
            marca: rec.marca || '',
            fabricante: rec.fabricante || '',
            fornecedor_padrao: rec.fornecedor_padrao || '',
            ultimo_preco_pago: rec.ultimo_preco_pago || 0,
            foto_url: rec.foto_url || '',
            estoque_minimo: rec.estoque_minimo || 0,
            status: rec.status || 'Ativo',
            ncm: rec.ncm || '',
            cfop: rec.cfop || (recTipo === 'Serviço' ? '5.933' : '5.102'),
            codigo_emissao: rec.codigo_emissao || '',
            lc116: rec.lc116 || '',
            lc116_codigo6: rec.lc116_codigo6 || '',
            cnae: rec.cnae || '',
            codigo_municipal: rec.codigo_municipal || '',
            nao_faturavel: Boolean(rec.nao_faturavel),
            nao_movimentar_estoque:
              recTipo === 'Serviço' ? true : Boolean(rec.nao_movimentar_estoque),
            recorrente:
              rec.recorrente === undefined || rec.recorrente === null
                ? recTipo === 'Serviço'
                : Boolean(rec.recorrente),
            valor_locacao_mensal:
              rec.valor_locacao_mensal === undefined ||
              rec.valor_locacao_mensal === null ||
              (typeof rec.valor_locacao_mensal === 'string' && rec.valor_locacao_mensal === '')
                ? ''
                : Number(rec.valor_locacao_mensal),
            aliquota_icms: rec.aliquota_icms || 0,
            aliquota_ipi: rec.aliquota_ipi || 0,
            sujeito_a_st: Boolean(rec.sujeito_a_st),
            estados_st: Array.isArray(rec.estados_st) ? rec.estados_st : [],
            cest: rec.cest || '',
            // Preenchimento automático CEST/ST: valor carregado do banco,
            // marcador de "não editado manualmente" (lib cestAuto.ts).
            cest_original: rec.cest || '',
          })
        } else {
          // Gerar código sequencial automático conforme o tipo inicial
          const prefix = initialTipo === 'Serviço' ? 'SVC' : 'PRO'
          const code = await getNextSequence('products', prefix)
          setFormData((prev) => ({
            ...prev,
            tipo: initialTipo,
            codigo: code,
            unidade_medida: initialTipo === 'Serviço' ? 'H' : 'UN',
            cfop: initialTipo === 'Serviço' ? '5.933' : '5.102',
            nao_movimentar_estoque: initialTipo === 'Serviço',
          }))
        }
      } catch (err) {
        console.error(err)
      }
    }
    init()
  }, [id, initialTipo])

  // Componentes e percentual total da cadeia oficial conforme o tipo (Produto vs Serviço)
  const isServico = itemType === 'Serviço'
  const compsAtivos = getComponentsForType(pricingSettings, itemType)
  const totalPercentualOficial = calculateTotalMarkupRate(compsAtivos)

  // Bloco 1: Cálculo em tempo real do custo da equipe de serviço
  const laborCalc = calculateServiceLaborCost({
    tempoHoras: formData.tempo_execucao_horas,
    estrutura: formData.estrutura_execucao,
    custoHoraTecnico: laborRates?.custoHoraTecnico || 0,
    custoHoraAuxiliar: laborRates?.custoHoraAuxiliar || 0,
    custoHoraEngenheiro: laborRates?.custoHoraEngenheiro || 0,
  })

  // Recalcula o custo total do serviço (mão de obra + materiais) e alimenta o preço de venda oficial
  const handleRecalculateServiceCostAndPrice = (
    tempoHoras: number,
    estrutura: EstruturaExecucaoTipo,
    materiais: number,
  ) => {
    const cLabor = calculateServiceLaborCost({
      tempoHoras,
      estrutura,
      custoHoraTecnico: laborRates?.custoHoraTecnico || 0,
      custoHoraAuxiliar: laborRates?.custoHoraAuxiliar || 0,
      custoHoraEngenheiro: laborRates?.custoHoraEngenheiro || 0,
    })

    const custoTotal = Number((cLabor.custoTotalMaoDeObra + (Number(materiais) || 0)).toFixed(2))
    const calc = calculateOfficialPrice(custoTotal, compsAtivos)

    setFormData((prev) => ({
      ...prev,
      tempo_execucao_horas: tempoHoras,
      estrutura_execucao: estrutura,
      custo_materiais: materiais,
      custo_mao_de_obra: cLabor.custoTotalMaoDeObra,
      custo_unitario: custoTotal,
      preco_venda: calc.precoSugerido,
      markup: calc.markupResultante,
    }))
  }

  // Aplica o cálculo oficial de precificação a partir do custo com a fórmula PV = PC / [(100 - %)/100]
  const handleRecalculateOfficialPrice = (custo: number) => {
    const calc = calculateOfficialPrice(custo, compsAtivos)
    if (calc.isBlocked) {
      toast({
        title: 'Cadeia de precificação inválida',
        description: calc.warningMessage || 'A soma dos percentuais é maior ou igual a 100%.',
        variant: 'destructive',
      })
      return
    }
    setFormData((prev) => ({
      ...prev,
      custo_unitario: custo,
      preco_venda: calc.precoSugerido,
      markup: calc.markupResultante,
    }))
  }

  // Markup resultante como dado de saída / operação comercial
  const markupResultante = calculateResultingMarkup(formData.preco_venda, formData.custo_unitario)

  // Margem de lucro computada: (Venda - Custo) / Venda
  const margemPercent =
    formData.preco_venda > 0
      ? ((formData.preco_venda - formData.custo_unitario) / formData.preco_venda) * 100
      : 0

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    setFieldErrors({})

    if (!formData.nome.trim() || !formData.codigo.trim()) {
      const msg = `Código e ${isServico ? 'Descrição do Serviço' : 'Nome do Produto'} são obrigatórios.`
      setFormError(msg)
      toast({
        title: 'Campos Obrigatórios',
        description: msg,
        variant: 'destructive',
      })
      return
    }

    if (formData.preco_venda <= 0) {
      const msg = 'O Preço de Venda deve ser maior que zero (R$ 0,00).'
      setFormError(msg)
      toast({
        title: 'Preço Inválido',
        description: msg,
        variant: 'destructive',
      })
      return
    }

    setLoading(true)
    try {
      // Monta payload limpo e devidamente sanitizado de acordo com o tipo
      const payload: Record<string, any> = {
        codigo: formData.codigo.trim(),
        nome: formData.nome.trim(),
        tipo: itemType,
        grupo: formData.grupo?.trim() ? formData.grupo : null,
        subgrupo: formData.subgrupo?.trim() || '',
        grupos_secundarios: Array.isArray(formData.grupos_secundarios)
          ? formData.grupos_secundarios.filter((g) => g && g !== formData.grupo)
          : [],
        descricao: formData.descricao?.trim() || '',
        unidade_medida: formData.unidade_medida?.trim() || (isServico ? 'SERVIÇO' : 'UN'),
        unidade_comercial: formData.unidade_comercial?.trim() || (isServico ? 'H' : 'Pç'),
        preco_venda: Number(formData.preco_venda) || 0,
        custo_unitario: Number(formData.custo_unitario) || 0,
        markup: Number(formData.markup) || 1,
        desconto_maximo: Number(formData.desconto_maximo) || 0,
        status: formData.status || 'Ativo',
      }

      if (isServico) {
        // SERVIÇOS: campos específicos, NÃO movimenta estoque
        payload.nao_movimentar_estoque = true
        payload.estoque_minimo = 0
        payload.marca = ''
        payload.fabricante = ''
        payload.fornecedor_padrao = ''
        payload.ultimo_preco_pago = 0
        payload.foto_url = formData.foto_url?.trim() || ''
        payload.ncm = ''
        // CFOP fixado em 5.933 para operações internas (SP); no banco de serviços preserva 5.933
        payload.cfop = formData.cfop?.trim() || '5.933'
        payload.codigo_emissao = formData.codigo_emissao?.trim() || ''
        payload.lc116 = formData.lc116?.trim() || ''
        payload.lc116_codigo6 = formData.lc116_codigo6?.trim() || ''
        payload.cnae = formData.cnae?.trim() || ''
        payload.codigo_municipal = formData.codigo_municipal?.trim() || ''
        payload.nao_faturavel = Boolean(formData.nao_faturavel)
        // v0.0.624 — Flag "Recorrente": serviço cobrado mensalmente em propostas/contratos
        payload.recorrente = Boolean(formData.recorrente)
        // v0.0.636 — Valor mensal de locação (opcional; vazio = null para não gravar 0)
        if (
          formData.valor_locacao_mensal === '' ||
          formData.valor_locacao_mensal === null ||
          formData.valor_locacao_mensal === undefined ||
          Number(formData.valor_locacao_mensal) <= 0
        ) {
          payload.valor_locacao_mensal = null
        } else {
          payload.valor_locacao_mensal = Number(formData.valor_locacao_mensal)
        }
        // Serviços são tributados exclusivamente via ISS (LC 116/CNAE/Código Municipal); ICMS e IPI não se aplicam (alíquotas zeradas)
        payload.aliquota_icms = 0
        payload.aliquota_ipi = 0
        // Bloco 1: Tempo de execução e equipe de serviços
        payload.tempo_execucao_horas = Number(formData.tempo_execucao_horas) || 0
        payload.estrutura_execucao = formData.estrutura_execucao || '1 técnico'
        payload.custo_materiais = Number(formData.custo_materiais) || 0
        payload.custo_mao_de_obra =
          Number(formData.custo_mao_de_obra) || laborCalc.custoTotalMaoDeObra
      } else {
        // PRODUTOS: campos físicos e fiscais de NF-e
        payload.marca = formData.marca?.trim() || ''
        payload.fabricante = formData.fabricante?.trim() || ''
        payload.fornecedor_padrao = formData.fornecedor_padrao?.trim() || ''
        payload.ultimo_preco_pago = Number(formData.ultimo_preco_pago) || 0
        payload.foto_url = formData.foto_url?.trim() || ''
        payload.estoque_minimo = Number(formData.estoque_minimo) || 0
        payload.nao_movimentar_estoque = Boolean(formData.nao_movimentar_estoque)
        payload.ncm = formData.ncm?.trim() || ''
        payload.cfop = formData.cfop?.trim() || '5.102'
        payload.codigo_emissao = formData.codigo_emissao?.trim() || '' // Código EAN / Barras
        payload.lc116 = ''
        payload.lc116_codigo6 = ''
        payload.cnae = ''
        payload.codigo_municipal = ''
        payload.nao_faturavel = false
        payload.aliquota_icms = Number(formData.aliquota_icms) || 0
        payload.aliquota_ipi = Number(formData.aliquota_ipi) || 0
        // Preenchimento automático CEST/ST (lib cestAuto.ts, refletido também no hook)
        const resultadoCest = calcularCestAutomatico(
          { ...formData, tipo: 'Produto' },
          formData.cest_original,
        )
        payload.sujeito_a_st = resultadoCest.sujeito_a_st
        payload.estados_st = Array.isArray(formData.estados_st) ? formData.estados_st : []
        payload.cest = resultadoCest.cest
        // Marcador de "valor carregado do banco": o hook usa para distinguir
        // digitação manual de preenchimento automático (nunca persistido).
        payload.cest_original = formData.cest_original || ''
      }

      if (isEditing && id) {
        await pb.collection('products').update(id, payload)
        toast({ title: `${isServico ? 'Serviço' : 'Produto'} atualizado com sucesso!` })
      } else {
        try {
          await pb.collection('products').create(payload)
        } catch (createErr: any) {
          const fErrors = extractFieldErrors(createErr)
          if (
            fErrors.codigo ||
            createErr?.message?.includes('codigo') ||
            createErr?.message?.includes('UNIQUE')
          ) {
            const nextCode = await getNextSequence('products', isServico ? 'SVC' : 'PRO')
            payload.codigo = nextCode
            setFormData((prev) => ({ ...prev, codigo: nextCode }))
            await pb.collection('products').create(payload)
          } else {
            throw createErr
          }
        }
        toast({ title: `${isServico ? 'Serviço' : 'Produto'} cadastrado com sucesso!` })
      }

      // Redireciona de volta para a aba correspondente
      navigate(`/produtos-servicos?tab=${isServico ? 'servicos' : 'produtos'}`)
    } catch (err: any) {
      console.error('Erro ao salvar produto/serviço:', err)
      const extracted = extractFieldErrors(err)
      setFieldErrors(extracted)
      const errorMsg = getErrorMessage(err)
      setFormError(errorMsg)
      toast({
        title: 'Não foi possível salvar',
        description: errorMsg || 'Verifique os dados preenchidos no formulário.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Top Header */}
      <div className="flex items-center gap-3">
        <Link to={`/produtos-servicos?tab=${isServico ? 'servicos' : 'produtos'}`}>
          <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                isServico
                  ? 'bg-purple-100 text-purple-800 border border-purple-200'
                  : 'bg-teal-100 text-teal-800 border border-teal-200'
              }`}
            >
              {isServico ? (
                <>
                  <Wrench className="h-3.5 w-3.5" /> Cadastro de Serviço
                </>
              ) : (
                <>
                  <Package className="h-3.5 w-3.5" /> Cadastro de Produto Físico
                </>
              )}
            </span>
          </div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 mt-1">
            {isEditing
              ? isServico
                ? 'Editar Serviço'
                : 'Editar Produto'
              : isServico
                ? 'Novo Serviço Prestado'
                : 'Novo Produto Físico'}
          </h2>
          <p className="text-xs text-slate-500">
            {isServico
              ? 'Formulário focado em descrição técnica, precificação por hora/etapa e campos fiscais de NFS-e (LC 116 / Municipal).'
              : 'Formulário com código de fábrica, fornecedor padrão, controle de estoque mínimo e tributação SEFAZ (NF-e).'}
          </p>
        </div>
      </div>

      {formError && (
        <Alert variant="destructive" className="bg-rose-50 border-rose-300 text-rose-900">
          <AlertCircle className="h-4 w-4 text-rose-600" />
          <AlertDescription className="text-xs">
            <span className="font-bold mr-1">Erro ao salvar:</span>
            {formError}
          </AlertDescription>
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* ============================================================ */}
        {/* SEÇÃO 1: IDENTIFICAÇÃO ESPECÍFICA                            */}
        {/* ============================================================ */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              {isServico ? (
                <>
                  <Wrench className="h-4 w-4 text-purple-700" /> 1. Identificação do Serviço
                </>
              ) : (
                <>
                  <Package className="h-4 w-4 text-teal-700" /> 1. Identificação Geral do Produto
                </>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  {isServico ? 'Código do Serviço *' : 'Código do Produto *'}
                </Label>
                <Input
                  value={formData.codigo}
                  onChange={(e) => setFormData({ ...formData, codigo: e.target.value })}
                  placeholder={isServico ? 'Ex: SVC-0001' : 'Ex: PRO-0001'}
                  required
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="md:col-span-2 space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  {isServico
                    ? 'Descrição / Nome do Serviço *'
                    : 'Nome do Produto / Descrição Principal *'}
                </Label>
                <Input
                  value={formData.nome}
                  onChange={(e) => setFormData({ ...formData, nome: e.target.value })}
                  placeholder={
                    isServico
                      ? 'Ex: Manutenção Preventiva de Sistema de CFTV e Câmeras'
                      : 'Ex: Câmera Dome IP 2MP Full HD PoE'
                  }
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Grupo Principal</Label>
                <Select
                  value={formData.grupo || 'none'}
                  onValueChange={(val) =>
                    setFormData({ ...formData, grupo: val === 'none' ? '' : val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione um grupo..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum Grupo</SelectItem>
                    {groups.map((g) => (
                      <SelectItem key={g.id} value={g.id || 'none'}>
                        {g.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {fieldErrors.grupo && (
                  <p className="text-[10px] text-rose-600 font-medium">{fieldErrors.grupo}</p>
                )}
              </div>

              {/* Grupos Secundários */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    Grupos Secundários (Opcional)
                  </Label>
                  <span className="text-[10px] text-slate-400">Classificação adicional</span>
                </div>
                <div className="flex flex-wrap gap-1 p-1.5 bg-slate-50 border border-slate-200 rounded-md min-h-[36px] max-h-24 overflow-y-auto">
                  {groups
                    .filter((g) => g.id !== formData.grupo)
                    .map((g) => {
                      const isSelected = formData.grupos_secundarios.includes(g.id)
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setFormData((prev) => ({
                              ...prev,
                              grupos_secundarios: isSelected
                                ? prev.grupos_secundarios.filter((id) => id !== g.id)
                                : [...prev.grupos_secundarios, g.id],
                            }))
                          }}
                          className={`text-[11px] px-2 py-0.5 rounded-full border transition-colors flex items-center gap-1 ${
                            isSelected
                              ? 'bg-teal-700 text-white border-teal-700 font-semibold'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: g.cor || '#0F766E' }}
                          />
                          {g.nome}
                        </button>
                      )
                    })}
                  {groups.filter((g) => g.id !== formData.grupo).length === 0 && (
                    <span className="text-[11px] text-slate-400 p-1">
                      Nenhum outro grupo cadastrado
                    </span>
                  )}
                </div>
              </div>

              {/* Subgrupo */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Subgrupo</Label>
                <Select
                  value={formData.subgrupo || 'none'}
                  onValueChange={(val) =>
                    setFormData({ ...formData, subgrupo: val === 'none' ? '' : val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione um subgrupo..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem Subgrupo</SelectItem>
                    {subgroups.map((sg) => (
                      <SelectItem key={sg.id} value={sg.nome}>
                        {sg.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Unidade de Medida */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">Unidade de Medida</Label>
                  <Link
                    to="/produtos-servicos/grupos?tab=units"
                    target="_blank"
                    className="text-[10px] text-teal-700 hover:underline"
                  >
                    Gerenciar
                  </Link>
                </div>
                <Select
                  value={formData.unidade_medida}
                  onValueChange={(val) => setFormData({ ...formData, unidade_medida: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {/* Unidades do banco */}
                    {units.map((u) => {
                      const display = u.sigla ? `${u.nome} (${u.sigla})` : u.nome
                      const val = u.sigla || u.nome
                      return (
                        <SelectItem key={u.id} value={val}>
                          {display}
                        </SelectItem>
                      )
                    })}
                    {/* Fallback de unidades específicas para Produto vs Serviço */}
                    {(isServico ? UNIDADES_SERVICO : UNIDADES_PRODUTO).map((u) => (
                      <SelectItem key={`fallback-${u}`} value={u}>
                        {u}
                      </SelectItem>
                    ))}
                    {formData.unidade_medida &&
                      !UNIDADES_PRODUTO.includes(formData.unidade_medida) &&
                      !UNIDADES_SERVICO.includes(formData.unidade_medida) && (
                        <SelectItem value={formData.unidade_medida}>
                          {formData.unidade_medida} (Atual)
                        </SelectItem>
                      )}
                  </SelectContent>
                </Select>
              </div>

              {/* Status */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Status</Label>
                <Select
                  value={formData.status}
                  onValueChange={(val: 'Ativo' | 'Inativo') =>
                    setFormData({ ...formData, status: val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Ativo">Ativo</SelectItem>
                    <SelectItem value="Inativo">Inativo</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Descrição Detalhada */}
              <div className="md:col-span-3 space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  {isServico
                    ? 'Escopo / Descrição Técnica Detalhada do Serviço'
                    : 'Descrição Técnica do Produto / Especificações'}
                </Label>
                <Textarea
                  value={formData.descricao}
                  onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                  placeholder={
                    isServico
                      ? 'Descreva o escopo de atendimento, etapas incluídas, ferramentas, responsabilidades e cronograma típico...'
                      : 'Especificações, dimensões, consumo elétrico, material, marca, normas técnicas aplicáveis...'
                  }
                  className="text-xs min-h-[70px]"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ============================================================ */}
        {/* SEÇÃO 2: FORMAÇÃO DE PREÇO (Cálculo Oficial Global)         */}
        {/* ============================================================ */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-blue-900" />
              <CardTitle className="text-sm font-semibold text-slate-900">
                2. Formação de Preço (Cálculo Oficial do Sistema)
              </CardTitle>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500">
                Cadeia de {isServico ? 'Serviços' : 'Produtos'}:{' '}
                <strong className="text-blue-950 font-mono">
                  +{totalPercentualOficial.toFixed(2)}%
                </strong>
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleRecalculateOfficialPrice(formData.custo_unitario)}
                className="h-7 text-[11px] text-blue-900 border-blue-200 hover:bg-blue-50"
                title="Recalcular este item individualmente pela fórmula oficial"
              >
                Recalcular Preço Oficial
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            {totalPercentualOficial >= 100 && (
              <div className="p-3 bg-rose-50 border border-rose-300 rounded text-xs text-rose-900 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                <span>
                  A soma dos percentuais da cadeia de {isServico ? 'Serviços' : 'Produtos'} é ≥ 100%
                  ({totalPercentualOficial.toFixed(2)}%). Acesse Configurações → Precificação para
                  ajustar os componentes.
                </span>
              </div>
            )}

            {/* BLOCO 1: PAINEL DE CUSTO DE SERVIÇO POR TEMPO E EQUIPE */}
            {isServico && (
              <div className="p-4 bg-purple-50/50 border border-purple-200 rounded-lg space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-purple-200/60 pb-3">
                  <div>
                    <h4 className="text-xs font-bold text-purple-950 flex items-center gap-1.5">
                      <Wrench className="h-3.5 w-3.5 text-purple-700" /> Composição de Equipe &
                      Tempo de Execução
                    </h4>
                    <p className="text-[11px] text-purple-700">
                      Calcula o custo da mão de obra multiplicando o tempo em horas pela equipe
                      alocada, baseado nos salários de referência e encargos médios (
                      {laborRates?.encargosPercentual || 70}%).
                    </p>
                  </div>
                  <div className="text-[10px] text-purple-900 bg-purple-100/80 px-2.5 py-1 rounded font-mono shrink-0">
                    Base: 220h/mês CLT | Encargos: +{laborRates?.encargosPercentual || 70}%
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {/* Tempo de Execução (horas:minutos) */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-800">
                      Tempo de execução (horas) *
                    </Label>
                    <div className="space-y-1">
                      <Input
                        type="text"
                        placeholder="Ex: 1:30"
                        value={tempoExecucaoInput}
                        onChange={(e) => {
                          const val = e.target.value
                          setTempoExecucaoInput(val)
                          const dec = timeStringToDecimalHours(val)
                          handleRecalculateServiceCostAndPrice(
                            dec,
                            formData.estrutura_execucao,
                            formData.custo_materiais,
                          )
                        }}
                        className="h-9 text-xs font-mono font-medium bg-white"
                      />
                      <span className="text-[10px] text-slate-500">
                        Persistido: {formData.tempo_execucao_horas.toFixed(2)}h decimais
                      </span>
                    </div>
                  </div>

                  {/* Estrutura Necessária */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-800">
                      Estrutura necessária para execução *
                    </Label>
                    <Select
                      value={formData.estrutura_execucao}
                      onValueChange={(val: EstruturaExecucaoTipo) => {
                        handleRecalculateServiceCostAndPrice(
                          formData.tempo_execucao_horas,
                          val,
                          formData.custo_materiais,
                        )
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs bg-white">
                        <SelectValue placeholder="Selecione a equipe..." />
                      </SelectTrigger>
                      <SelectContent>
                        {ESTRUTURA_EXECUCAO_OPCOES.map((opt) => (
                          <SelectItem key={opt} value={opt} className="text-xs">
                            {opt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <span className="text-[10px] text-slate-500">
                      {[
                        laborCalc.engenheiros > 0 ? `${laborCalc.engenheiros} eng.` : null,
                        laborCalc.tecnicos > 0 ? `${laborCalc.tecnicos} téc.` : null,
                        laborCalc.auxiliares > 0 ? `${laborCalc.auxiliares} aux.` : null,
                      ]
                        .filter(Boolean)
                        .join(' + ') || `${laborCalc.tecnicos} técnico(s)`}
                    </span>
                  </div>

                  {/* Insumos / Materiais do Serviço */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-800">
                      Insumos / Materiais do Serviço (R$)
                    </Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={formData.custo_materiais || ''}
                      onChange={(e) => {
                        const mat = parseFloat(e.target.value) || 0
                        handleRecalculateServiceCostAndPrice(
                          formData.tempo_execucao_horas,
                          formData.estrutura_execucao,
                          mat,
                        )
                      }}
                      placeholder="0,00"
                      className="h-9 text-xs bg-white"
                    />
                    <span className="text-[10px] text-slate-500">
                      Materiais de consumo ou peças agregadas
                    </span>
                  </div>
                </div>

                {/* Breakdown de custos da equipe e materiais */}
                <div className="p-3 bg-white rounded-md border border-purple-200/80 text-xs space-y-2">
                  <div className="font-semibold text-purple-950 flex items-center justify-between text-[11px]">
                    <span>Breakdown do Custo de Serviço:</span>
                    <span className="text-purple-700 font-normal">
                      Custo Equipe/Hora: R$ {laborCalc.custoHoraEquipe.toFixed(2)}/h
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-slate-100">
                    <div className="p-2 bg-slate-50 rounded border border-slate-200/60">
                      <div className="text-[10px] text-slate-500">Custo Materiais</div>
                      <div className="text-xs font-bold text-slate-800">
                        R$ {Number(formData.custo_materiais || 0).toFixed(2)}
                      </div>
                    </div>

                    <div className="p-2 bg-purple-50/70 rounded border border-purple-200/70">
                      <div className="text-[10px] text-purple-700">Custo Mão de Obra</div>
                      <div className="text-xs font-bold text-purple-900">
                        R$ {laborCalc.custoTotalMaoDeObra.toFixed(2)}
                      </div>
                      <div className="text-[9px] text-purple-600">
                        {formData.tempo_execucao_horas.toFixed(2)}h × R${' '}
                        {laborCalc.custoHoraEquipe.toFixed(2)}
                      </div>
                    </div>

                    <div className="p-2 bg-blue-50/70 rounded border border-blue-200/70">
                      <div className="text-[10px] text-blue-700">Custo Total (PC)</div>
                      <div className="text-xs font-bold text-blue-950">
                        R$ {formData.custo_unitario.toFixed(2)}
                      </div>
                    </div>

                    <div className="p-2 bg-emerald-50/70 rounded border border-emerald-200/70">
                      <div className="text-[10px] text-emerald-700">Preço Venda Calculado (PV)</div>
                      <div className="text-xs font-bold text-emerald-900">
                        R$ {formData.preco_venda.toFixed(2)}
                      </div>
                      <div className="text-[9px] text-emerald-700">
                        Markup: {markupResultante.toFixed(4)}x
                      </div>
                    </div>
                  </div>

                  {/* Detalhe dos salários de referência adotados */}
                  {laborRates && (
                    <div className="text-[10px] text-slate-500 flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
                      {laborCalc.engenheiros > 0 && (
                        <span className="text-purple-900 font-semibold bg-purple-100/70 px-1.5 py-0.5 rounded">
                          • Engenheiro: R$ {laborRates.salarioEngenheiro.toFixed(2)}/mês (R${' '}
                          {laborRates.custoHoraEngenheiro.toFixed(2)}/h) —{' '}
                          {laborRates.origemEngenheiro === 'funcionarios'
                            ? 'média coord. técnicos'
                            : laborRates.origemEngenheiro === 'cargos_rh'
                              ? 'tabela de cargos RH'
                              : 'ref. configuração'}
                        </span>
                      )}
                      <span>
                        • Técnico: R$ {laborRates.salarioTecnico.toFixed(2)}/mês (R${' '}
                        {laborRates.custoHoraTecnico.toFixed(2)}/h) —{' '}
                        {laborRates.origemTecnico === 'funcionarios'
                          ? 'menor salário ativo'
                          : 'ref. configuração'}
                      </span>
                      <span>
                        • Auxiliar: R$ {laborRates.salarioAuxiliar.toFixed(2)}/mês (R${' '}
                        {laborRates.custoHoraAuxiliar.toFixed(2)}/h) —{' '}
                        {laborRates.origemAuxiliar === 'funcionarios'
                          ? 'maior salário ativo'
                          : 'ref. configuração'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 items-end">
              {/* CUSTO DO ITEM */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  {isServico ? 'Custo Total do Serviço (PC)' : 'Custo de Aquisição / Unitário (R$)'}
                </Label>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  value={formData.custo_unitario || ''}
                  onChange={(e) => {
                    const c = parseFloat(e.target.value) || 0
                    if (!isEditing || formData.preco_venda === 0) {
                      // Novo item: deriva preço sugerido automaticamente
                      handleRecalculateOfficialPrice(c)
                    } else {
                      // Item existente sendo editado: preserva preço até usuário clicar ou alterar
                      const mk = c > 0 ? Number((formData.preco_venda / c).toFixed(4)) : 1
                      setFormData((prev) => ({ ...prev, custo_unitario: c, markup: mk }))
                    }
                  }}
                  placeholder="0,00"
                  className="h-9 text-xs"
                />
              </div>

              {/* COMPOSIÇÃO OFICIAL APLICADA (SOMENTE LEITURA) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    Cadeia {isServico ? 'Serviços' : 'Produtos'}
                  </Label>
                  <span className="text-[10px] text-slate-400">Configuração Global</span>
                </div>
                <div className="h-9 flex items-center justify-between px-3 bg-slate-100 rounded-md border border-slate-200 text-xs font-mono text-slate-700">
                  <span>Total %:</span>
                  <span className="font-bold text-blue-900">
                    +{totalPercentualOficial.toFixed(2)}%
                  </span>
                </div>
              </div>

              {/* PREÇO DE VENDA FINAL */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-900">
                  Preço de Venda (R$) *
                </Label>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  value={formData.preco_venda || ''}
                  onChange={(e) => {
                    const p = parseFloat(e.target.value) || 0
                    const mk =
                      formData.custo_unitario > 0
                        ? Number((p / formData.custo_unitario).toFixed(4))
                        : 1
                    setFormData({ ...formData, preco_venda: p, markup: mk })
                  }}
                  placeholder="0,00"
                  required
                  className="h-9 text-xs font-bold text-slate-900 bg-blue-50/40"
                />
              </div>

              {/* MARKUP RESULTANTE DA OPERAÇÃO COMERCIAL (RESULTADO, NÃO ENTRADA) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">Markup Resultante</Label>
                  <span className="text-[10px] text-slate-400">Dado de saída</span>
                </div>
                <div className="h-9 flex items-center justify-between px-3 bg-blue-50/60 rounded-md border border-blue-200 text-xs font-mono font-bold text-blue-950">
                  <span>Preço / Custo:</span>
                  <span>{markupResultante > 0 ? `${markupResultante.toFixed(4)}x` : '—'}</span>
                </div>
              </div>
            </div>

            {/* Quadro resumo da composição oficial aplicada */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-slate-500">Margem Bruta Efetiva:</span>{' '}
                <strong
                  className={
                    margemPercent >= 30
                      ? 'text-emerald-700'
                      : margemPercent > 0
                        ? 'text-amber-700'
                        : 'text-rose-700'
                  }
                >
                  {formatPercent(margemPercent)}
                </strong>
                <span className="text-slate-400 ml-1.5">
                  (Lucro Bruto: R$ {(formData.preco_venda - formData.custo_unitario).toFixed(2)})
                </span>
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                Fórmula: PV = PC / [(100 - {totalPercentualOficial.toFixed(2)}) / 100] | Markup
                Resultante: {markupResultante.toFixed(4)}x
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ============================================================ */}
        {/* SEÇÃO 3: PRODUTO - FORNECEDOR, FABRICANTE E FOTO             */}
        {/* ============================================================ */}
        {!isServico && (
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900">
                3. Fornecedor, Fabricante & Foto
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Fabricante */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">Fabricante / Marca</Label>
                  <span className="text-[10px] text-slate-400">Selecione ou digite</span>
                </div>
                <div className="space-y-1">
                  <Input
                    value={formData.fabricante}
                    onChange={(e) => setFormData({ ...formData, fabricante: e.target.value })}
                    placeholder="Ex: Intelbras, Hikvision, Condutti..."
                    className="h-9 text-xs"
                  />
                  <Select
                    value={
                      manufacturers.includes(formData.fabricante) ? formData.fabricante : 'none'
                    }
                    onValueChange={(val) => {
                      if (val !== 'none') setFormData({ ...formData, fabricante: val })
                    }}
                  >
                    <SelectTrigger className="h-7 text-[11px] bg-slate-50 text-slate-600">
                      <SelectValue placeholder="Ou selecione fabricante cadastrado..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Selecione da lista de marcas...</SelectItem>
                      {manufacturers.map((m) => (
                        <SelectItem key={m} value={m} className="text-xs">
                          {m}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Fornecedor Padrão */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Fornecedor Padrão</Label>
                <Select
                  value={formData.fornecedor_padrao || 'none'}
                  onValueChange={(val) =>
                    setFormData({ ...formData, fornecedor_padrao: val === 'none' ? '' : val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione o fornecedor..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum / Não informado</SelectItem>
                    {suppliers.map((s) => (
                      <SelectItem key={s.id} value={s.nome_razao}>
                        {s.nome_fantasia || s.nome_razao}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Último Preço Pago */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Último Preço Pago (R$)
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={formData.ultimo_preco_pago || ''}
                  onChange={(e) =>
                    setFormData({ ...formData, ultimo_preco_pago: parseFloat(e.target.value) || 0 })
                  }
                  placeholder="0,00"
                  className="h-9 text-xs"
                />
              </div>

              {/* Foto por URL */}
              <div className="md:col-span-3 space-y-2 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                    <ImageIcon className="h-4 w-4 text-teal-700" /> Foto do Produto (Link de Imagem
                    na Internet)
                  </Label>
                  <span className="text-[10px] text-slate-500">
                    Aceita http:// ou https:// (JPG, PNG, WebP)
                  </span>
                </div>
                <div className="flex gap-3 items-center">
                  <Input
                    value={formData.foto_url}
                    onChange={(e) => setFormData({ ...formData, foto_url: e.target.value })}
                    placeholder="https://exemplo.com/fotos/camera-ip.jpg"
                    className="h-9 text-xs flex-1 bg-white"
                  />
                  {formData.foto_url && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setFormData({ ...formData, foto_url: '' })}
                      className="text-xs text-slate-500 hover:text-rose-600"
                    >
                      Remover
                    </Button>
                  )}
                  <div className="shrink-0">
                    <SafeProductImage
                      src={formData.foto_url}
                      alt={formData.nome || 'Prévia da foto'}
                      className="h-14 w-14 rounded-md border-2 border-teal-600/40 object-cover shadow-xs"
                      fallbackClassName="h-14 w-14 rounded-md bg-white border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 text-[9px]"
                      iconSize="md"
                    />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ============================================================ */}
        {/* SEÇÃO 4: PRODUTO - ESTOQUE MÍNIMO E PARÂMETROS               */}
        {/* ============================================================ */}
        {!isServico && (
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900">
                4. Parâmetros de Estoque Físico
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Estoque Mínimo de Segurança (Qtd)
                  </Label>
                  <Input
                    type="number"
                    min="0"
                    value={formData.estoque_minimo || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, estoque_minimo: parseInt(e.target.value) || 0 })
                    }
                    placeholder="0"
                    className="h-9 text-xs"
                  />
                  <span className="text-[11px] text-slate-400">
                    O painel de estoque emitirá alertas quando o saldo for inferior a este valor.
                  </span>
                </div>
              </div>

              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg flex items-center justify-between gap-3">
                <div>
                  <Label
                    htmlFor="nao_movimentar_estoque_toggle"
                    className="text-xs font-bold text-amber-900 cursor-pointer"
                  >
                    Não movimentar estoque / Não dar entrada no estoque
                  </Label>
                  <p className="text-[11px] text-amber-700">
                    Itens com esta marcação são ignorados na contabilidade física de estoque nas
                    entradas automáticas de NF-e (mantendo o financeiro) e virão pré-desmarcados na
                    conferência manual. Útil para materiais de consumo imediato, taxas de frete ou
                    insumos não estocáveis.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="nao_movimentar_estoque_toggle"
                    checked={formData.nao_movimentar_estoque}
                    onChange={(e) =>
                      setFormData({ ...formData, nao_movimentar_estoque: e.target.checked })
                    }
                    className="h-4 w-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                  />
                  <Label
                    htmlFor="nao_movimentar_estoque_toggle"
                    className="text-xs font-semibold text-amber-900 cursor-pointer whitespace-nowrap"
                  >
                    {formData.nao_movimentar_estoque
                      ? 'Sem entrada em estoque'
                      : 'Movimenta normalmente'}
                  </Label>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ============================================================ */}
        {/* SEÇÃO 5: FISCAL (NF-e para Produtos | NFS-e para Serviços)   */}
        {/* ============================================================ */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              {isServico
                ? '3. Tributação do Serviço / NFS-e'
                : '5. Critérios Fiscais (NF-e / Mercadorias)'}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <Alert
              className={
                isServico
                  ? 'bg-purple-50/70 border-purple-200 text-purple-900 text-xs py-2'
                  : 'bg-teal-50/70 border-teal-200 text-teal-800 text-xs py-2'
              }
            >
              <Info className="h-4 w-4 text-teal-700" />
              <AlertDescription>
                {isServico
                  ? 'Configuração tributária do serviço para emissão de NFS-e municipal (Prefeitura e Portal GOV / LC 116).'
                  : 'Campos fiscais para circulação de mercadorias e emissão de NF-e via SEFAZ.'}
              </AlertDescription>
            </Alert>

            {isServico ? (
              /* SEÇÃO TRIBUTAÇÃO DO SERVIÇO / NFS-E */
              <div className="space-y-4">
                <div className="p-3 bg-purple-50/70 border border-purple-200 rounded-lg flex items-center justify-between gap-3">
                  <div>
                    <Label
                      htmlFor="nao_faturavel_toggle"
                      className="text-xs font-bold text-purple-900 cursor-pointer"
                    >
                      Marcar como Não Faturável (Uso Interno)
                    </Label>
                    <p className="text-[11px] text-purple-700">
                      Itens como Salário do Funcionário, Provisão de Férias, Vale Transporte e
                      Reembolsos são de custo interno da empresa e não devem ser faturados nem
                      exigem códigos fiscais de NFS-e.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="nao_faturavel_toggle"
                      checked={formData.nao_faturavel}
                      onChange={(e) =>
                        setFormData({ ...formData, nao_faturavel: e.target.checked })
                      }
                      className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500 cursor-pointer"
                    />
                    <Label
                      htmlFor="nao_faturavel_toggle"
                      className="text-xs font-semibold text-purple-900 cursor-pointer"
                    >
                      {formData.nao_faturavel ? 'Uso interno ativo' : 'Faturável normal'}
                    </Label>
                  </div>
                </div>

                {/* v0.0.624 — Flag Recorrente: serviço de cobrança mensal */}
                <div className="p-3 bg-teal-50/70 border border-teal-200 rounded-lg flex items-center justify-between gap-3">
                  <div>
                    <Label
                      htmlFor="recorrente_toggle"
                      className="text-xs font-bold text-teal-900 cursor-pointer"
                    >
                      Serviço Recorrente (cobrança mensal)
                    </Label>
                    <p className="text-[11px] text-teal-700">
                      Todo serviço recorrente que entrar em proposta ou contrato é tratado pelo
                      sistema como cobrança mensal (mensalidade), e não como execução única.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="recorrente_toggle"
                      checked={Boolean(formData.recorrente)}
                      onChange={(e) => setFormData({ ...formData, recorrente: e.target.checked })}
                      className="h-4 w-4 rounded text-teal-600 focus:ring-teal-500 cursor-pointer"
                    />
                    <Label
                      htmlFor="recorrente_toggle"
                      className="text-xs font-semibold text-teal-900 cursor-pointer whitespace-nowrap"
                    >
                      {formData.recorrente ? 'Mensal recorrente' : 'Cobrança única'}
                    </Label>
                  </div>
                </div>

                {/* v0.0.636 — Valor mensal de locação (serviços de locação de bens móveis) */}
                <div className="p-3 bg-teal-50/40 border border-teal-200 rounded-lg grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
                  <div className="md:col-span-1">
                    <Label
                      htmlFor="valor_locacao_mensal"
                      className="text-xs font-bold text-teal-900"
                    >
                      Valor mensal de locação (R$)
                    </Label>
                    <p className="text-[11px] text-teal-700">
                      Preencha somente se este serviço for locação de bem/equipamento cobrado
                      mensalmente. Vazio = sem valor fixo. Aparece nos cenários de locação da
                      proposta/contrato.
                    </p>
                  </div>
                  <div className="md:col-span-2 relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-teal-700 font-semibold">
                      R$
                    </span>
                    <Input
                      id="valor_locacao_mensal"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={
                        formData.valor_locacao_mensal === ''
                          ? ''
                          : Number(formData.valor_locacao_mensal)
                      }
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          valor_locacao_mensal: e.target.value === '' ? '' : Number(e.target.value),
                        })
                      }
                      placeholder="Ex: 1500,00 (deixe vazio se não se aplica)"
                      className="pl-9 bg-white border-teal-300 focus:ring-teal-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Código de Serviço (6 dígitos) - Tabela NFS-e Nacional */}
                  <div className="space-y-1.5 md:col-span-2 bg-purple-50/40 p-3 rounded-md border border-purple-200">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-bold text-purple-950 flex items-center gap-1.5">
                        <span>Código de serviço (6 dígitos) — NFS-e Nacional</span>
                        <span className="bg-purple-200 text-purple-800 text-[10px] px-1.5 py-0.2 rounded font-semibold">
                          Receita Federal
                        </span>
                      </Label>
                      <span className="text-[10px] text-purple-700 font-medium">
                        Padrão Nacional (ex: 07.03.01, 07.03.02, 14.01.01)
                      </span>
                    </div>
                    <NfseNacionalCombobox
                      value={formData.lc116_codigo6}
                      onChange={(val, opt) => {
                        const newFields: any = { lc116_codigo6: val }
                        // Auto-preencher o campo de 4 dígitos da LC 116 quando vazio ou compatível
                        if (opt && opt.lc116_4) {
                          if (
                            !formData.lc116 ||
                            formData.lc116 === '07.03' ||
                            formData.lc116.startsWith(opt.lc116_4.substring(0, 2))
                          ) {
                            newFields.lc116 = opt.lc116_4
                          }
                          if (
                            !formData.codigo_emissao ||
                            formData.codigo_emissao === '07.03' ||
                            formData.codigo_emissao.startsWith(opt.lc116_4.substring(0, 2))
                          ) {
                            newFields.codigo_emissao = opt.lc116_4
                          }
                        } else if (val && val.includes('.')) {
                          const parts = val.split('.')
                          if (parts.length >= 2) {
                            const lc4 = `${parts[0]}.${parts[1]}`
                            if (!formData.lc116) newFields.lc116 = lc4
                            if (!formData.codigo_emissao) newFields.codigo_emissao = lc4
                          }
                        }
                        setFormData((prev) => ({ ...prev, ...newFields }))
                      }}
                      placeholder="Ex: 07.03.01, 07.03.02 ou busque por planos diretores, anteprojetos..."
                    />
                    <p className="text-[11px] text-purple-800">
                      Tabela oficial de desdobramento da NFS-e Nacional em 3 blocos. Ao selecionar,
                      preenche automaticamente o subitem da LC 116 de 4 dígitos (ex: 07.03).
                    </p>
                  </div>

                  {/* Código de Serviço LC 116 / Portal GOV */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-900">
                        Código de Serviço LC 116 (Portal GOV) *
                      </Label>
                      <span className="text-[10px] text-teal-700 font-medium">
                        LC 116/2003 • Seleção ou digitação
                      </span>
                    </div>
                    <Lc116Combobox
                      value={formData.codigo_emissao}
                      onChange={(val, opt) => {
                        const newFields: any = { codigo_emissao: val }
                        if (opt && opt.itemLc && !formData.lc116) {
                          newFields.lc116 = opt.itemLc
                        }
                        setFormData((prev) => ({ ...prev, ...newFields }))
                      }}
                      onSelectOption={(opt) => {
                        setFormData((prev) => ({
                          ...prev,
                          codigo_emissao: opt.code,
                          lc116: opt.itemLc || prev.lc116,
                        }))
                      }}
                      placeholder="Ex: 07498, 07285, 14.06 ou busque por descrição..."
                    />
                    <p className="text-[10px] text-slate-500">
                      Código de serviço utilizado para transmissão nacional / portal GOV (ex: 07498,
                      07285 ou subitem LC).
                    </p>
                  </div>

                  {/* Item LC 116 */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-900">
                        Item LC 116 (Subitem Complementar 4 dígitos)
                      </Label>
                      <span className="text-[10px] text-slate-400 font-mono">
                        Ex: 07.03 ou 14.01
                      </span>
                    </div>
                    <Input
                      value={formData.lc116}
                      onChange={(e) => setFormData({ ...formData, lc116: e.target.value })}
                      placeholder="Ex: 07.03"
                      className="h-9 text-xs font-mono font-medium"
                    />
                    <p className="text-[10px] text-slate-500">
                      Alíquota ou enquadramento na Lei Complementar 116/2003 para retenção e
                      apuração de ISS (4 dígitos).
                    </p>
                  </div>

                  {/* Código Municipal */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-900">
                        Código de Serviço Municipal (Prefeitura)
                      </Label>
                      <span className="text-[10px] text-amber-700 font-medium">
                        Tabela do Município
                      </span>
                    </div>
                    <Input
                      value={formData.codigo_municipal}
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/[^a-zA-Z0-9.\-_/]/g, '')
                        setFormData({ ...formData, codigo_municipal: cleaned })
                      }}
                      placeholder="Ex: 01406, 1406, 04321 ou código municipal específico"
                      className="h-9 text-xs font-mono font-semibold text-slate-900 bg-amber-50/30 border-amber-200 focus:border-amber-400"
                    />
                    <p className="text-[10px] text-slate-500">
                      Código exigido pela prefeitura do município emissor (cada município possui
                      tabela própria).
                    </p>
                  </div>

                  {/* CNAE Fiscal */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-900">CNAE Fiscal</Label>
                      {companyCnaes.length > 0 && (
                        <span className="text-[10px] text-teal-700">
                          {companyCnaes.length} CNAE(s) da empresa
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Input
                        value={formData.cnae}
                        onChange={(e) => setFormData({ ...formData, cnae: e.target.value })}
                        placeholder="Ex: 43.21-5-00"
                        className="h-9 text-xs font-mono"
                      />

                      {companyCnaes.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span className="text-[10px] text-slate-400 mr-1">CNAEs da empresa:</span>
                          {companyCnaes.map((c) => {
                            const cnaeCode = c.split(' - ')[0].trim()
                            const isSelected = formData.cnae === cnaeCode
                            return (
                              <button
                                key={c}
                                type="button"
                                onClick={() => setFormData({ ...formData, cnae: cnaeCode })}
                                className={`text-[10px] px-2 py-0.5 rounded border font-mono transition-colors ${
                                  isSelected
                                    ? 'bg-teal-700 text-white border-teal-700 font-bold'
                                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                                title={c}
                              >
                                {cnaeCode}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* CFOP Somente Leitura para Serviços */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold text-slate-700">
                          CFOP (Prestação de Serviço)
                        </Label>
                        <span className="text-[10px] text-purple-700 font-medium bg-purple-100 px-2 py-0.5 rounded">
                          Fixo / Somente Leitura
                        </span>
                      </div>
                      <Input
                        value={formData.cfop || '5.933'}
                        readOnly
                        disabled
                        className="h-9 text-xs font-mono font-bold bg-slate-100 text-slate-700 border-slate-300 cursor-not-allowed"
                      />
                      <p className="text-[11px] text-slate-600">
                        <span className="font-semibold text-purple-900">5.933</span> para prestação
                        dentro do estado (SP). O CFOP{' '}
                        <span className="font-semibold text-purple-900">6.933</span> é aplicado
                        automaticamente na emissão da nota quando o cliente/tomador for de outro
                        estado.
                      </p>
                    </div>

                    {/* Nota de enquadramento tributário do ISS */}
                    <div className="space-y-1.5 bg-purple-50/60 p-3 rounded-md border border-purple-200">
                      <Label className="text-xs font-semibold text-purple-950 flex items-center gap-1.5">
                        <Info className="h-3.5 w-3.5 text-purple-700" />
                        Tributação Municipal (ISS)
                      </Label>
                      <p className="text-[11px] text-purple-800 leading-relaxed">
                        Serviços são tributados exclusivamente pelo ISSQN municipal através do
                        código da LC 116, CNAE fiscal e código municipal de serviço.
                      </p>
                      <p className="text-[10px] text-purple-700 font-medium">
                        Campos de mercadoria (ICMS, IPI, CST/CSOSN, NCM) não se aplicam a prestação
                        de serviços.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* SEÇÃO FISCAL DE PRODUTOS / NF-E SEFAZ */
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-slate-700">NCM (8 dígitos)</Label>
                    <span className="text-[10px] text-slate-400">Digite ou selecione</span>
                  </div>
                  <NcmCombobox
                    value={formData.ncm}
                    onChange={handleNcmChange}
                    placeholder="0000.00.00"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">CFOP Padrão</Label>
                  <Select
                    value={formData.cfop}
                    onValueChange={(val) => setFormData({ ...formData, cfop: val })}
                  >
                    <SelectTrigger className="h-9 text-xs font-mono">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COMMON_CFOPS.filter((c) => c.type === 'saida').map((c) => (
                        <SelectItem key={c.code} value={c.code} className="text-xs">
                          <span className="font-mono font-bold mr-1.5">{c.code}</span> -{' '}
                          {c.description}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Código de Barras / EAN
                  </Label>
                  <SerialNumberInput
                    value={formData.codigo_emissao}
                    onChange={(val) => setFormData({ ...formData, codigo_emissao: val })}
                    placeholder="Ex: 7890000000000"
                    title="Código de Barras / EAN"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Alíquota ICMS (%)</Label>
                  <Input
                    type="number"
                    step="0.1"
                    min="0"
                    value={formData.aliquota_icms || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, aliquota_icms: parseFloat(e.target.value) || 0 })
                    }
                    placeholder="Ex: 18"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Alíquota IPI (%)</Label>
                  <Input
                    type="number"
                    step="0.1"
                    min="0"
                    value={formData.aliquota_ipi || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, aliquota_ipi: parseFloat(e.target.value) || 0 })
                    }
                    placeholder="Ex: 5"
                    className="h-9 text-xs"
                  />
                </div>

                {/* Substituição Tributária (ICMS-ST) */}
                <div className="md:col-span-3 border-t border-slate-200/80 pt-3 mt-1">
                  <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 space-y-2">
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        id="sujeito_a_st"
                        checked={formData.sujeito_a_st}
                        onChange={(e) =>
                          setFormData({ ...formData, sujeito_a_st: e.target.checked })
                        }
                        className="mt-0.5 h-4 w-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500 cursor-pointer"
                      />
                      <div className="space-y-0.5">
                        <Label
                          htmlFor="sujeito_a_st"
                          className="text-xs font-semibold text-amber-950 cursor-pointer flex items-center gap-1.5"
                        >
                          Produto sujeito à Substituição Tributária (ICMS-ST)
                          {formData.sujeito_a_st && (
                            <span className="inline-flex items-center px-1.5 py-0.2 text-[10px] font-bold rounded bg-amber-200 text-amber-900">
                              ST ATIVA
                            </span>
                          )}
                        </Label>
                        <p className="text-[11px] text-amber-800 leading-relaxed">
                          Em remessas interestaduais (CFOP 6xxx), o sistema exige a
                          comprovação/gravação do recolhimento do ICMS-ST antes de transmitir a
                          NF-e.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* CEST (Convênio ICMS 142/2018) — 7 dígitos */}
                <div className="md:col-span-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-700">CEST (7 dígitos)</Label>
                    <Input
                      value={formData.cest}
                      onChange={(e) => setFormData({ ...formData, cest: e.target.value })}
                      placeholder="Ex: 12.004.00"
                      autoComplete="off"
                      className="h-9 text-xs font-mono"
                      maxLength={9}
                      title="Código Especificador da Substituição Tributária — Convênio ICMS 142/2018"
                    />
                    <p className="text-[10px] text-slate-500 leading-relaxed">
                      Preenchido quando o produto é passível de ST (cláusula 20ª do Convênio ICMS
                      142/2018). A ST efetiva por UF é gerida em <em>estados de ST</em>, fora daqui.
                      Se o NCM estiver nos anexos do Convênio, o CEST e o "sujeito à ST" são
                      preenchidos automaticamente (CEST digitado manualmente prevalece).
                    </p>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Link to={`/produtos-servicos?tab=${isServico ? 'servicos' : 'produtos'}`}>
            <Button type="button" variant="outline" className="text-xs">
              Cancelar
            </Button>
          </Link>
          <Button
            type="submit"
            disabled={loading}
            className={`${
              isServico ? 'bg-purple-700 hover:bg-purple-800' : 'bg-teal-700 hover:bg-teal-800'
            } text-white text-xs font-medium px-5`}
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Salvando...
              </>
            ) : (
              <>
                <Save className="mr-2 h-4 w-4" />{' '}
                {isEditing
                  ? `Salvar Alterações do ${isServico ? 'Serviço' : 'Produto'}`
                  : `Cadastrar ${isServico ? 'Serviço' : 'Produto'}`}
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  )
}
