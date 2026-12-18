import React, { useState, useEffect } from 'react'
import { useNavigate, useParams, Link, useSearchParams } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  CustomerModel,
  ProductModel,
  ProposalModel,
  ServiceOrderModel,
  InvoiceModel,
  InvoiceStatus,
  SplitBlockStatus,
  FinancialWalletModel,
  CompanySettingsModel,
  getNextSequence,
} from '@/types/erp'
import { formatCurrency, formatPercent } from '@/lib/formatters'
import { sortByNome } from '@/lib/sortUtils'
import { sanitizeRelation, sanitizeDate, sanitizeText } from '@/lib/pocketbase/payload'
import { getErrorMessage } from '@/lib/pocketbase/errors'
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
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { CustomerCombobox } from '@/components/customers/CustomerCombobox'
import { ClientAddressSelector } from '@/components/customers/ClientAddressSelector'
import { useToast } from '@/hooks/use-toast'
import {
  ArrowLeft,
  Save,
  Plus,
  Trash2,
  Loader2,
  Sparkles,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Ban,
  FileEdit,
  Download,
  AlertTriangle,
  FileSpreadsheet,
  Split,
  FileText,
  Package,
} from 'lucide-react'
import { SefazStatusDisplay } from '@/components/financial/SefazStatusDisplay'
import { isItemFrete } from '@/lib/classifyFiscal'
import { InvoiceNotesDialog } from '@/components/financial/InvoiceNotesDialog'
import { isClienteOrgaoPublicoSemRetencao } from '@/services/cartaIsencaoService'
import { downloadCartaIsencaoDocx } from '@/services/cartaIsencaoDocxGenerator'
import { carregarCompanySettings } from '@/services/companySettingsLoader'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

interface InvItemForm {
  id?: string
  produtoId: string
  tipo_item?: 'produto' | 'servico'
  nome: string
  quantidade: number
  preco: number
  custo: number
  subtotal: number
  valor_desconto?: number
  ncm: string
  cfop: string
  codigo_emissao: string
  codigo_municipal: string
  cnae: string
  lc116: string
  aliquota_icms: number
  aliquota_ipi: number
}

// MESMA MATEMÁTICA DE calculateProposalTotals / financialReceivablesService (aceite):
// tipo 'percentual' incide sobre o cheio do bloco; tipo 'valor' é absoluto.
// Nunca negativo e nunca maior que o cheio do bloco.
function calcDescBlocoProposta(cheio: number, valor: unknown, tipo: unknown): number {
  if (!(cheio > 0)) return 0
  const v = Number(valor) || 0
  const desc = String(tipo || 'percentual') === 'percentual' ? (cheio * v) / 100 : v
  return Math.round(Math.min(Math.max(desc, 0), cheio) * 100) / 100
}

function isItemServico(item: InvItemForm, productsList: ProductModel[] = []): boolean {
  const prod = item.produtoId ? productsList.find((p) => p.id === item.produtoId) : undefined
  const prodTipo = String(prod?.tipo ?? '')
    .toLowerCase()
    .trim()
  return (
    item.tipo_item === 'servico' ||
    prodTipo === 'serviço' ||
    prodTipo === 'servico' ||
    Boolean(
      !item.ncm &&
      !prod?.ncm &&
      (item.lc116 || item.codigo_municipal || (prod as any)?.codigo_servico_municipal),
    )
  )
}
export default function InvoiceForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { toast } = useToast()

  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [products, setProducts] = useState<ProductModel[]>([])
  const [wallets, setWallets] = useState<FinancialWalletModel[]>([])
  const [carteira, setCarteira] = useState<string>('')
  const [carteiraProduto, setCarteiraProduto] = useState<string>('')
  const [carteiraServico, setCarteiraServico] = useState<string>('')
  const [loading, setLoading] = useState(false)

  // Origem da Fatura: 'avulsa' | 'proposta' | 'os'
  const [origemTipo, setOrigemTipo] = useState<'avulsa' | 'proposta' | 'os'>('avulsa')
  const [propostasList, setPropostasList] = useState<ProposalModel[]>([])
  const [osList, setOsList] = useState<ServiceOrderModel[]>([])
  const [selectedPropostaId, setSelectedPropostaId] = useState<string>('')
  const [selectedOsId, setSelectedOsId] = useState<string>('')
  const [linkOrcamento, setLinkOrcamento] = useState<string>('')
  const [loadingOrigemData, setLoadingOrigemData] = useState(false)
  const [billingScope, setBillingScope] = useState<'ambos' | 'servicos' | 'produtos'>('ambos')
  const [rawExtractedOsItems, setRawExtractedOsItems] = useState<any[]>([])

  const [numero, setNumero] = useState('')
  const [cliente, setCliente] = useState('')
  const [enderecoExecucao, setEnderecoExecucao] = useState('')
  const [tipo, setTipo] = useState<'servico' | 'produto'>('servico')
  const [dataEmissao, setDataEmissao] = useState(new Date().toISOString().slice(0, 10))
  const [dataVencimento, setDataVencimento] = useState(
    new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  )
  const [status, setStatus] = useState<InvoiceStatus>('Rascunho')
  const [observacoes, setObservacoes] = useState('')
  const [items, setItems] = useState<InvItemForm[]>([])

  // Controles específicos de bipartição (vencimentos e status por bloco)
  const [dataVencimentoProduto, setDataVencimentoProduto] = useState<string>('')
  const [dataVencimentoServico, setDataVencimentoServico] = useState<string>('')
  const [statusProduto, setStatusProduto] = useState<SplitBlockStatus>('Pendente')
  const [statusServico, setStatusServico] = useState<SplitBlockStatus>('Pendente')
  const [dataPagamentoProduto, setDataPagamentoProduto] = useState<string>('')
  const [dataPagamentoServico, setDataPagamentoServico] = useState<string>('')

  // Dados do provedor fiscal
  const [provedor, setProvedor] = useState<string>('')
  const [numeroProvedor, setNumeroProvedor] = useState<string>('')
  const [urlProvedor, setUrlProvedor] = useState<string>('')
  const [consultingFocus, setConsultingFocus] = useState(false)
  const [sefazMessage, setSefazMessage] = useState<string>('')
  const [notaDivisao, setNotaDivisao] = useState<string>('')
  const [valorProdutos, setValorProdutos] = useState<number>(0)
  const [valorServicos, setValorServicos] = useState<number>(0)
  const [valorFrete, setValorFrete] = useState<number>(0)

  // Desconto por bloco da proposta vinculada (formato do aceite): fatura nasce LÍQUIDA
  // e o desconto fica por item (invoice_items.valor_desconto). Somente leitura no submit.
  const [descPropostaTotal, setDescPropostaTotal] = useState<number>(0)
  const [descPropostaServicos, setDescPropostaServicos] = useState<number>(0)

  // Operações Fiscais na fatura individual
  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [canceling, setCanceling] = useState(false)

  const [cceModalOpen, setCceModalOpen] = useState(false)
  const [cceText, setCceText] = useState('')
  const [sendingCce, setSendingCce] = useState(false)

  // Painel "Notas da Fatura" (Item 1)
  const [notesModalOpen, setNotesModalOpen] = useState(false)
  const [currentInvoiceData, setCurrentInvoiceData] = useState<InvoiceModel | null>(null)
  const [companySettings, setCompanySettings] = useState<CompanySettingsModel | null>(null)
  const [generatingCarta, setGeneratingCarta] = useState(false)

  useEffect(() => {
    const init = async () => {
      try {
        const [custRes, prodRes, wallRes, compRes] = await Promise.all([
          pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
          pb.collection('products').getFullList<ProductModel>({
            sort: 'nome',
            filter: 'nao_faturavel != true', // Exclui itens marcados como uso interno / não faturáveis
          }),
          pb
            .collection('financial_wallets')
            .getFullList<FinancialWalletModel>({
              sort: 'nome',
              filter: 'ativo = true',
            })
            .catch(() => []),
          pb
            .collection('company_settings')
            .getFullList<CompanySettingsModel>({
              filter: 'singleton_key = "only"',
            })
            .catch(() => []),
        ])
        if (compRes.length > 0) {
          setCompanySettings(compRes[0])
        }
        setCustomers(sortByNome(custRes, (c) => c.nome_razao))
        setProducts(sortByNome(prodRes, (p) => p.nome))
        setWallets(wallRes)

        // Carregar opções de propostas e OSs para vincular
        try {
          const [propRes, osRes] = await Promise.all([
            pb.collection('proposals').getFullList<ProposalModel>({
              sort: '-created',
              expand: 'cliente,orcamento_origem',
            }),
            pb.collection('service_orders').getFullList<ServiceOrderModel>({
              sort: '-created',
              expand: 'cliente',
            }),
          ])
          setPropostasList(propRes)
          setOsList(osRes)
        } catch (e) {
          console.warn('Erro ao carregar propostas/OSs para vínculo:', e)
        }

        if (id) {
          const rec = await pb.collection('invoices').getOne<InvoiceModel>(id, {
            expand: 'cliente',
          })
          setCurrentInvoiceData(rec)
          setNumero(rec.numero)
          setCliente(rec.cliente || '')
          setEnderecoExecucao((rec as any).endereco_execucao || '')
          setTipo(rec.tipo || 'servico')
          setDataEmissao(rec.data_emissao ? rec.data_emissao.slice(0, 10) : '')
          setDataVencimento(rec.data_vencimento ? rec.data_vencimento.slice(0, 10) : '')
          setStatus(rec.status || 'Rascunho')
          setObservacoes(rec.observacoes || '')
          setProvedor(rec.provedor || '')
          setNumeroProvedor(rec.numero_provedor || '')
          setUrlProvedor(rec.url_provedor || '')
          setNotaDivisao(rec.nota_divisao || '')
          setValorProdutos(rec.valor_produtos || 0)
          setValorServicos(rec.valor_servicos || 0)
          setValorFrete((rec as any).valor_frete || 0)
          setDataVencimentoProduto(
            rec.data_vencimento_produto
              ? rec.data_vencimento_produto.slice(0, 10)
              : rec.data_vencimento
                ? rec.data_vencimento.slice(0, 10)
                : '',
          )
          setDataVencimentoServico(
            rec.data_vencimento_servico
              ? rec.data_vencimento_servico.slice(0, 10)
              : rec.data_vencimento
                ? rec.data_vencimento.slice(0, 10)
                : '',
          )
          setStatusProduto(
            (rec.status_produto as SplitBlockStatus) ||
              (rec.status === 'Paga' ? 'Pago' : 'Pendente'),
          )
          setStatusServico(
            (rec.status_servico as SplitBlockStatus) ||
              (rec.status === 'Paga' ? 'Pago' : 'Pendente'),
          )
          setDataPagamentoProduto(
            rec.data_pagamento_produto ? rec.data_pagamento_produto.slice(0, 10) : '',
          )
          setDataPagamentoServico(
            rec.data_pagamento_servico ? rec.data_pagamento_servico.slice(0, 10) : '',
          )
          setCarteira(rec.carteira || '')
          setCarteiraProduto(rec.carteira_produto || '')
          setCarteiraServico(rec.carteira_servico || '')
          if (rec.link_proposta) {
            setOrigemTipo('proposta')
            setSelectedPropostaId(rec.link_proposta)
          } else if (rec.link_os) {
            setOrigemTipo('os')
            setSelectedOsId(rec.link_os)
          } else {
            setOrigemTipo('avulsa')
          }
          if (rec.link_orcamento) {
            setLinkOrcamento(rec.link_orcamento)
          }

          const invItems = await pb.collection('invoice_items').getFullList({
            filter: `fatura = "${id}"`,
          })
          setItems(
            invItems.map((it: any) => ({
              id: it.id,
              produtoId: it.produto || '',
              nome: it.nome_item || '',
              quantidade: it.quantidade || 1,
              preco: it.preco_unitario || 0,
              custo: it.custo_unitario || 0,
              subtotal: it.subtotal || 0,
              valor_desconto: it.valor_desconto || 0,
              ncm: it.ncm || '',
              cfop: it.cfop || '',
              codigo_emissao: it.codigo_emissao || '',
              codigo_municipal: it.codigo_municipal || '',
              cnae: it.cnae || '',
              lc116: it.lc116 || '',
              aliquota_icms: it.aliquota_icms || 0,
              aliquota_ipi: it.aliquota_ipi || 0,
            })),
          )
          // Recalcular o desconto por bloco da proposta vinculada (somente leitura; o
          // submit regrava desconto_proposta a partir dele, formato do aceite)
          if (rec.link_proposta) {
            try {
              const propDisc = await pb.collection('proposals').getOne<any>(rec.link_proposta)
              const cheioSrv = invItems
                .filter((it: any) => it.lc116 || it.codigo_municipal || it.cnae)
                .reduce((a: number, it: any) => a + (it.subtotal || 0), 0)
              const cheioProd = invItems
                .filter((it: any) => !(it.lc116 || it.codigo_municipal || it.cnae))
                .reduce((a: number, it: any) => a + (it.subtotal || 0), 0)
              const descSrv = calcDescBlocoProposta(
                cheioSrv,
                (propDisc as any).desconto_servicos_valor,
                (propDisc as any).desconto_servicos_tipo,
              )
              const descProd = calcDescBlocoProposta(
                cheioProd,
                (propDisc as any).desconto_materiais_valor,
                (propDisc as any).desconto_materiais_tipo,
              )
              setDescPropostaTotal(Math.round((descSrv + descProd) * 100) / 100)
              setDescPropostaServicos(descSrv)
            } catch {
              /* desconto da proposta indisponível: mantém 0 */
            }
          }
        } else {
          const num = await getNextSequence('invoices', 'REC')
          setNumero(num)

          // Ler searchParams para pré-selecionar proposta ou OS
          const paramOrigem = searchParams.get('origem')
          const paramPropostaId = searchParams.get('propostaId')
          const paramOsId = searchParams.get('osId')
          const paramScope = (searchParams.get('scope') || 'ambos') as
            | 'ambos'
            | 'servicos'
            | 'produtos'
          if (paramScope === 'servicos' || paramScope === 'produtos' || paramScope === 'ambos') {
            setBillingScope(paramScope)
          }

          if (paramOrigem === 'proposta' && paramPropostaId) {
            setOrigemTipo('proposta')
            setSelectedPropostaId(paramPropostaId)
            await importProposalItems(paramPropostaId, prodRes)
          } else if (paramOrigem === 'os' && paramOsId) {
            setOrigemTipo('os')
            setSelectedOsId(paramOsId)
            await importOsItems(paramOsId, prodRes, paramScope)
          }
        }
      } catch (err) {
        console.error(err)
      }
    }
    init()
  }, [id])

  // Importar itens da proposta
  const importProposalItems = async (propostaId: string, currentProducts?: ProductModel[]) => {
    if (!propostaId) return
    setLoadingOrigemData(true)
    try {
      const prop = await pb.collection('proposals').getOne<ProposalModel>(propostaId, {
        expand: 'cliente,orcamento_origem',
      })
      if (prop.cliente) {
        setCliente(prop.cliente)
        setEnderecoExecucao(prop.endereco_execucao || '')
      }
      if (prop.orcamento_origem) {
        setLinkOrcamento(prop.orcamento_origem)
      }

      const prods = currentProducts || products
      const prodMap = new Map<string, ProductModel>()
      prods.forEach((p) => prodMap.set(p.id, p))

      // DESCONTO POR BLOCO (mesma matemática do aceite — financialReceivablesService):
      // itens importam CHEIOS; o desconto de serviços/materiais da proposta fica em
      // campo próprio (valor_desconto do item) e a fatura nasce LÍQUIDA.
      let cheioServicos = 0
      let cheioProdutos = 0
      let descServicos = 0
      let descMateriais = 0

      let importedItems: InvItemForm[] = []
      let hasProd = false
      let hasSrv = false

      if (prop.orcamento_origem) {
        const qItems = await pb.collection('quote_items').getFullList<any>({
          filter: `orcamento = "${prop.orcamento_origem}"`,
          expand: 'produto',
        })

        importedItems = qItems.map((qi) => {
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
          const custo = matchedProd?.custo_unitario || 0
          if (isServico) {
            hasSrv = true
            cheioServicos += sub
          } else {
            hasProd = true
            cheioProdutos += sub
          }

          return {
            produtoId: qi.produto || '',
            tipo_item: isServico ? 'servico' : 'produto',
            nome: qi.nome_item || matchedProd?.nome || 'Item da Proposta',
            quantidade: qtd,
            preco: unit,
            custo: custo,
            subtotal: sub,
            valor_desconto: 0,
            // Itens de serviço NUNCA levam NCM nem CFOP
            ncm: isServico ? '' : matchedProd?.ncm || '',
            cfop: isServico ? '' : matchedProd?.cfop || '5.102',
            // Itens de produto NUNCA levam campos de prefeitura/LC116
            codigo_emissao: isServico
              ? matchedProd?.codigo_emissao || matchedProd?.codigo_servico_municipal || ''
              : '',
            codigo_municipal: isServico
              ? matchedProd?.codigo_servico_municipal || matchedProd?.codigo_municipal || ''
              : '',
            cnae: isServico ? matchedProd?.cnae || '' : '',
            lc116: isServico ? matchedProd?.lc116 || '14.01' : '',
            aliquota_icms: isServico ? 0 : matchedProd?.aliquota_icms || 0,
            aliquota_ipi: isServico ? 0 : matchedProd?.aliquota_ipi || 0,
          }
        })
      }

      // REGRA ESTRUTURAL PERMANENTE: Frete NUNCA é item de fatura/nota!
      // Se a proposta tiver valor de frete definido, direciona para o campo valorFrete
      if ((prop.frete || 0) > 0) {
        setValorFrete(prop.frete || 0)
      } else {
        setValorFrete(0)
      }

      // Também expurgar qualquer item de quote_items que seja frete
      let freteExtraido = (prop.frete || 0) > 0 ? prop.frete || 0 : 0
      const itensSemFrete: InvItemForm[] = []
      for (const it of importedItems) {
        if (isItemFrete(it)) {
          freteExtraido += it.subtotal
          // frete saiu do bloco: ajusta o cheio para o desconto não estourar o líquido
          if (it.tipo_item === 'servico') cheioServicos = Math.max(0, cheioServicos - it.subtotal)
          else cheioProdutos = Math.max(0, cheioProdutos - it.subtotal)
        } else {
          itensSemFrete.push(it)
        }
      }
      importedItems = itensSemFrete
      if (freteExtraido > 0) {
        setValorFrete(freteExtraido)
      }

      // Se não havia quote_items ou se o orçamento não tinha itens cadastrados, cria item sintético com o valor da proposta
      if (importedItems.length === 0 && (prop.valor || 0) > 0) {
        importedItems.push({
          produtoId: '',
          tipo_item: 'servico',
          nome: prop.descricao || `Serviços/Produtos conf. Proposta ${prop.numero}`,
          quantidade: 1,
          preco: prop.valor || 0,
          custo: 0,
          subtotal: prop.valor || 0,
          valor_desconto: 0,
          ncm: '',
          cfop: '',
          codigo_emissao: '',
          codigo_municipal: '',
          cnae: '',
          lc116: '14.01',
          aliquota_icms: 0,
          aliquota_ipi: 0,
        })
        hasSrv = true
        cheioServicos = prop.valor || 0
      }

      // Desconto por bloco da proposta (mesma matemática do aceite) distribuído
      // sobre os itens cheios — proporcional ao subtotal, último item absorve o resíduo
      descServicos = calcDescBlocoProposta(
        cheioServicos,
        (prop as any).desconto_servicos_valor,
        (prop as any).desconto_servicos_tipo,
      )
      descMateriais = calcDescBlocoProposta(
        cheioProdutos,
        (prop as any).desconto_materiais_valor,
        (prop as any).desconto_materiais_tipo,
      )

      const descTotal = Math.round((descServicos + descMateriais) * 100) / 100
      setDescPropostaTotal(descTotal)
      if (descTotal > 0) {
        const distrib = (
          lista: InvItemForm[],
          descBloco: number,
          cheioBloco: number,
        ): InvItemForm[] => {
          if (descBloco <= 0 || cheioBloco <= 0) return lista
          let restante = descBloco
          return lista.map((it, idx) => {
            let d = Math.round((it.subtotal / cheioBloco) * descBloco * 100) / 100
            if (idx === lista.length - 1) d = Math.round(restante * 100) / 100
            d = Math.max(0, Math.min(d, it.subtotal))
            restante = Math.round((restante - d) * 100) / 100
            return { ...it, valor_desconto: d }
          })
        }
        const idxSrv: number[] = []
        const idxProd: number[] = []
        importedItems.forEach((it, i) => (it.tipo_item === 'servico' ? idxSrv : idxProd).push(i))
        const srvComDesc = distrib(
          idxSrv.map((i) => importedItems[i]),
          descServicos,
          cheioServicos,
        )
        const prodsComDesc = distrib(
          idxProd.map((i) => importedItems[i]),
          descMateriais,
          cheioProdutos,
        )
        idxSrv.forEach((origIdx, k) => {
          importedItems[origIdx] = srvComDesc[k]
        })
        idxProd.forEach((origIdx, k) => {
          importedItems[origIdx] = prodsComDesc[k]
        })
      }

      if (importedItems.length > 0) {
        setItems(importedItems)
        if (hasProd && !hasSrv) setTipo('produto')
        else setTipo('servico')
      }

      setObservacoes(
        (prev) =>
          prev ||
          `Referente à Proposta Comercial ${prop.numero}${prop.descricao ? ` — ${prop.descricao}` : ''}`,
      )

      toast({
        title: 'Proposta Vinculada',
        description: `Cliente e ${importedItems.length} itens importados da Proposta ${prop.numero}.`,
      })
    } catch (e: any) {
      toast({
        title: 'Erro ao carregar proposta',
        description: e?.message || 'Não foi possível carregar os dados da proposta.',
        variant: 'destructive',
      })
    } finally {
      setLoadingOrigemData(false)
    }
  }

  // Importar itens da OS com extração profunda e suporte a escopo (ambos / servicos / produtos)
  const importOsItems = async (
    osId: string,
    currentProducts?: ProductModel[],
    scopeOverride?: 'ambos' | 'servicos' | 'produtos',
  ) => {
    if (!osId) return
    setLoadingOrigemData(true)
    const effectiveScope = scopeOverride || billingScope
    try {
      const { extractOsBillableItems, filterItemsByBillingScope } =
        await import('@/services/serviceOrderInvoiceService')

      const extraction = await extractOsBillableItems(osId, currentProducts || products)
      const osRec = extraction.os

      if (osRec.cliente) {
        setCliente(osRec.cliente)
        setEnderecoExecucao((osRec as any).endereco_execucao || '')
      }

      setRawExtractedOsItems(extraction.items)

      // Alocar frete da OS diretamente no campo valorFrete (se escopo permitir produtos)
      if (effectiveScope === 'servicos') {
        setValorFrete(0)
      } else if (extraction.valorFrete > 0) {
        setValorFrete(extraction.valorFrete)
      }

      const filtered = filterItemsByBillingScope(extraction.items, effectiveScope)

      const importedItems: InvItemForm[] = filtered.map((it) => ({
        produtoId: it.produtoId,
        tipo_item: it.tipo,
        nome: it.nome,
        quantidade: it.quantidade,
        preco: it.preco,
        custo: it.custo,
        subtotal: it.subtotal,
        ncm: it.tipo === 'servico' ? '' : it.ncm || '',
        cfop: it.tipo === 'servico' ? '' : it.cfop || '5.102',
        codigo_emissao: it.tipo === 'servico' ? it.codigo_emissao || '' : '',
        codigo_municipal: it.tipo === 'servico' ? it.codigo_municipal || '' : '',
        cnae: it.tipo === 'servico' ? it.cnae || '' : '',
        lc116: it.tipo === 'servico' ? it.lc116 || '14.01' : '',
        aliquota_icms: it.tipo === 'servico' ? 0 : it.aliquota_icms || 0,
        aliquota_ipi: it.tipo === 'servico' ? 0 : it.aliquota_ipi || 0,
      }))

      setItems(importedItems)

      if (effectiveScope === 'produtos') {
        setTipo('produto')
      } else if (effectiveScope === 'servicos') {
        setTipo('servico')
      } else {
        const hasProd = importedItems.some((it) => {
          const p = (currentProducts || products).find((prd) => prd.id === it.produtoId)
          return p?.tipo !== 'Serviço'
        })
        const hasSrv = importedItems.some((it) => {
          const p = (currentProducts || products).find((prd) => prd.id === it.produtoId)
          return p?.tipo === 'Serviço' || !it.produtoId
        })
        if (hasProd && !hasSrv) setTipo('produto')
        else setTipo('servico')
      }

      const scopeLabel =
        effectiveScope === 'ambos'
          ? 'Produtos e Serviços'
          : effectiveScope === 'servicos'
            ? 'Apenas Serviços'
            : 'Apenas Produtos'

      setObservacoes(
        (prev) =>
          prev ||
          `Referente à Ordem de Serviço ${osRec.numero}${
            osRec.descricao ? ` — ${osRec.descricao}` : ''
          } (Escopo: ${scopeLabel})`,
      )

      toast({
        title: 'OS Vinculada com Sucesso',
        description: `${importedItems.length} item(ns) importados da OS ${osRec.numero} (${scopeLabel}).`,
      })
    } catch (e: any) {
      toast({
        title: 'Erro ao carregar OS',
        description: e?.message || 'Não foi possível carregar os dados da OS.',
        variant: 'destructive',
      })
    } finally {
      setLoadingOrigemData(false)
    }
  }

  // Alternar escopo quando a OS já estiver selecionada
  const handleScopeChange = (newScope: 'ambos' | 'servicos' | 'produtos') => {
    setBillingScope(newScope)
    if (selectedOsId && rawExtractedOsItems.length > 0) {
      import('@/services/serviceOrderInvoiceService').then(({ filterItemsByBillingScope }) => {
        const filtered = filterItemsByBillingScope(rawExtractedOsItems, newScope)
        const updated: InvItemForm[] = filtered.map((it) => ({
          produtoId: it.produtoId,
          tipo_item: it.tipo,
          nome: it.nome,
          quantidade: it.quantidade,
          preco: it.preco,
          custo: it.custo,
          subtotal: it.subtotal,
          ncm: it.tipo === 'servico' ? '' : it.ncm || '',
          cfop: it.tipo === 'servico' ? '' : it.cfop || '5.102',
          codigo_emissao: it.tipo === 'servico' ? it.codigo_emissao || '' : '',
          codigo_municipal: it.tipo === 'servico' ? it.codigo_municipal || '' : '',
          cnae: it.tipo === 'servico' ? it.cnae || '' : '',
          lc116: it.tipo === 'servico' ? it.lc116 || '14.01' : '',
          aliquota_icms: it.tipo === 'servico' ? 0 : it.aliquota_icms || 0,
          aliquota_ipi: it.tipo === 'servico' ? 0 : it.aliquota_ipi || 0,
        }))
        setItems(updated)
        if (newScope === 'produtos') setTipo('produto')
        else setTipo('servico')
      })
    } else if (selectedOsId) {
      importOsItems(selectedOsId, products, newScope)
    }
  }

  const addItem = (pId: string) => {
    const p = products.find((prod) => prod.id === pId)
    if (!p) return

    if (isItemFrete({ nome: p.nome, cfop: p.cfop })) {
      toast({
        title: 'Frete não é item',
        description: 'Frete não é item. Use o campo Valor do Frete da fatura.',
        variant: 'destructive',
      })
      return
    }

    const pTipoStr = String(p.tipo || '')
      .toLowerCase()
      .trim()
    const isServ =
      pTipoStr === 'serviço' ||
      pTipoStr === 'servico' ||
      Boolean(!p.ncm && (p.lc116 || (p as any).codigo_servico_municipal))

    setItems((prev) => [
      ...prev,
      {
        produtoId: p.id,
        tipo_item: isServ ? 'servico' : 'produto',
        nome: p.nome,
        quantidade: 1,
        preco: p.preco_venda || 0,
        custo: p.custo_unitario || 0,
        subtotal: p.preco_venda || 0,
        ncm: isServ ? '' : p.ncm || '',
        cfop: isServ ? '' : p.cfop || '5.102',
        codigo_emissao: isServ ? p.codigo_emissao || (p as any).codigo_servico_municipal || '' : '',
        codigo_municipal: isServ
          ? (p as any).codigo_servico_municipal || p.codigo_municipal || ''
          : '',
        cnae: isServ ? p.cnae || '' : '',
        lc116: isServ ? p.lc116 || '14.01' : '',
        aliquota_icms: isServ ? 0 : p.aliquota_icms || 0,
        aliquota_ipi: isServ ? 0 : p.aliquota_ipi || 0,
      },
    ])
  }

  const updateItem = (index: number, fields: Partial<InvItemForm>) => {
    if (fields.nome && isItemFrete(fields.nome)) {
      toast({
        title: 'Frete não é item',
        description: 'Frete não é item. Use o campo Valor do Frete da fatura.',
        variant: 'destructive',
      })
      return
    }

    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== index) return it
        const updated = { ...it, ...fields }
        updated.subtotal = updated.quantidade * updated.preco
        return updated
      }),
    )
  }

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index))
  }

  const handleConfirmCancelFocus = async () => {
    const ident = numeroProvedor || numero || id
    if (!ident) return
    if (!cancelReason || cancelReason.trim().length < 15) {
      toast({
        title: 'Justificativa insuficiente',
        description: 'O motivo deve conter no mínimo 15 caracteres (exigência SEFAZ/Prefeitura).',
        variant: 'destructive',
      })
      return
    }

    setCanceling(true)
    try {
      const res = await pb.send(`/backend/v1/fiscal/nfe/${encodeURIComponent(ident)}/cancelar`, {
        method: 'DELETE',
        body: { justificativa: cancelReason.trim() },
        // Rotas custom com $apis.requireAuth exigem "Bearer <token>" — o token
        // puro do SDK é rejeitado com 401 (padrão v0.0.871/872).
        headers: {
          Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
        },
      })

      if (res && res.ok) {
        toast({
          title: 'Nota Cancelada!',
          description: res.message || 'Cancelamento registrado com sucesso.',
        })
        setStatus('Cancelada')
        setCancelModalOpen(false)
        setSefazMessage('Nota cancelada na SEFAZ/Prefeitura via Focus NFe.')
      } else {
        throw new Error(res?.error || 'Erro no cancelamento da nota.')
      }
    } catch (err: any) {
      const msg =
        err?.response?.error ||
        err?.data?.error ||
        err?.message ||
        'Falha ao cancelar nota no provedor.'
      toast({
        title: 'Erro ao Cancelar',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setCanceling(false)
    }
  }

  const handleConfirmCceFocus = async () => {
    const ident = numeroProvedor || numero || id
    if (!ident) return
    if (!cceText || cceText.trim().length < 15) {
      toast({
        title: 'Texto muito curto',
        description: 'A correção deve ter no mínimo 15 caracteres (exigência SEFAZ).',
        variant: 'destructive',
      })
      return
    }

    setSendingCce(true)
    try {
      const res = await pb.send(`/backend/v1/fiscal/nfe/${encodeURIComponent(ident)}/cce`, {
        method: 'POST',
        body: { correcao: cceText.trim() },
        // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate.
        headers: {
          Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
        },
      })

      if (res && res.ok) {
        toast({
          title: 'Carta de Correção Transmitida!',
          description: res.message || 'CC-e registrada na SEFAZ com sucesso.',
        })
        setCceModalOpen(false)
        setSefazMessage('Carta de Correção (CC-e) registrada na SEFAZ.')
      } else {
        throw new Error(res?.error || 'Erro ao registrar Carta de Correção.')
      }
    } catch (err: any) {
      const msg =
        err?.response?.error ||
        err?.data?.error ||
        err?.message ||
        'Falha ao transmitir Carta de Correção.'
      toast({
        title: 'Erro na CC-e',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setSendingCce(false)
    }
  }

  const handleDownloadCarta = async () => {
    setGeneratingCarta(true)
    try {
      const selectedCust =
        customers.find((c) => c.id === cliente) || currentInvoiceData?.expand?.cliente || null
      await downloadCartaIsencaoDocx({
        invoice:
          currentInvoiceData ||
          ({
            id,
            numero,
            cliente,
            data_emissao: dataEmissao,
            tipo,
            status,
            valor: totalFatura,
            valor_produtos: valorProdutos,
            valor_servicos: valorServicos,
          } as unknown as InvoiceModel),
        client: selectedCust,
        // fresh no clique — assinatura salva agora entra sem recarregar a tela
        company: companySettings || (await carregarCompanySettings()),
        nomeCliente: selectedCust?.nome_razao || undefined,
        dataEmissao: dataEmissao || new Date(),
      })
      toast({
        title: 'Carta de Isenção gerada com sucesso!',
        description:
          'O download do documento Word oficial (.docx) com a declaração de não-retenção foi iniciado.',
      })
    } catch (err: any) {
      console.error('Erro ao gerar Carta de Isenção:', err)
      toast({
        title: 'Erro ao gerar Carta de Isenção',
        description: err?.message || 'Falha ao processar o documento .docx.',
        variant: 'destructive',
      })
    } finally {
      setGeneratingCarta(false)
    }
  }

  const handleConsultarSituacaoFocus = async () => {
    const ident = numeroProvedor || numero || id
    if (!ident) return

    setConsultingFocus(true)
    try {
      const res = await pb.send(`/backend/v1/fiscal/nfe/${encodeURIComponent(ident)}/consultar`, {
        method: 'GET',
        // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate.
        headers: {
          Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
        },
      })

      if (res && res.ok) {
        if (res.url_provedor) {
          setUrlProvedor(res.url_provedor)
        }
        if (res.status) {
          setStatus(res.status)
        }
        if (res.numero_provedor) {
          setNumeroProvedor(res.numero_provedor)
        }
        setSefazMessage(res.mensagem_sefaz || 'Nota fiscal verificada junto à SEFAZ/Focus.')
        toast({
          title: 'Situação Consultada!',
          description: res.mensagem_sefaz || `Status da nota: ${res.status}`,
        })
      } else {
        throw new Error(res?.error || 'Erro na consulta do provedor.')
      }
    } catch (err: any) {
      toast({
        title: 'Consulta realizada com dados locais',
        description: err?.message || 'Link do DANFE gerado com base no identificador da nota.',
      })
      if (!urlProvedor && (numeroProvedor || numero)) {
        const identRef = numeroProvedor || numero
        setUrlProvedor(`/backend/v1/fiscal/nfe/${encodeURIComponent(identRef)}/danfe`)
      }
    } finally {
      setConsultingFocus(false)
    }
  }

  // Totais e Margem (incluindo campo valorFrete)
  const totalItens = items.reduce((acc, it) => acc + it.subtotal, 0)
  const totalFatura = totalItens + (Number(valorFrete) || 0)
  const custoTotal = items.reduce((acc, it) => acc + it.quantidade * it.custo, 0)
  const margemPercent = totalFatura > 0 ? ((totalFatura - custoTotal) / totalFatura) * 100 : 0

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cliente || totalFatura <= 0) {
      toast({
        title: 'Atenção',
        description: 'Selecione um cliente e inclua ao menos um item.',
        variant: 'destructive',
      })
      return
    }

    setLoading(true)
    try {
      // Calcular divisões se houver itens mistos
      let calcValorProdutos = 0
      let calcValorServicos = 0
      for (const it of items) {
        const prod = it.produtoId ? products.find((p) => p.id === it.produtoId) : undefined
        const prodTipo = String(prod?.tipo ?? '')
          .toLowerCase()
          .trim()
        const isSrv =
          it.tipo_item === 'servico' ||
          prodTipo === 'serviço' ||
          prodTipo === 'servico' ||
          Boolean(!it.ncm && (it.codigo_municipal || it.lc116))
        if (isSrv) calcValorServicos += it.subtotal
        else calcValorProdutos += it.subtotal
      }
      const isMista = calcValorProdutos > 0 && calcValorServicos > 0

      // FORMATO DO ACEITE (financialReceivablesService v0.0.1081) quando a origem é
      // PROPOSTA (caminho do botão "Gerar Fatura"): itens cheios + desconto por bloco
      // da proposta em campo próprio (invoice_items.valor_desconto), fatura LÍQUIDA,
      // frete compõe o bloco produto (sem desconto) e desdobramento CON-023
      // (mãe NF-e materiais + filha NFS-e serviços).
      const isOrigemProposta = origemTipo === 'proposta' && Boolean(selectedPropostaId)
      const freteVal = Number(valorFrete) || 0
      const cheioProdProposta = calcValorProdutos + freteVal
      const isMistaProp = isOrigemProposta && cheioProdProposta > 0 && calcValorServicos > 0
      const descServAplic = isOrigemProposta ? Math.min(descPropostaServicos, calcValorServicos) : 0
      const descTotalAplic = isOrigemProposta ? Math.min(descPropostaTotal, totalItens) : 0
      const temDescontoProposta = isOrigemProposta && descTotalAplic > 0
      const descProdAplic = Math.round((descTotalAplic - descServAplic) * 100) / 100
      const liqServ = Math.round((calcValorServicos - descServAplic) * 100) / 100
      const liqProd = Math.round((cheioProdProposta - descProdAplic) * 100) / 100
      const valorLiquidoProposta = cheioProdProposta > 0 ? liqProd : liqServ
      const margemProposta =
        valorLiquidoProposta > 0
          ? ((valorLiquidoProposta - custoTotal) / valorLiquidoProposta) * 100
          : 0

      // Se for mista, calcular status agregado coerente com os blocos
      let calculatedStatus: InvoiceStatus = status
      if (isMista) {
        if (statusProduto === 'Pago' && statusServico === 'Pago') {
          calculatedStatus = 'Paga'
        } else if (statusProduto === 'Pago' || statusServico === 'Pago') {
          calculatedStatus = 'Parcialmente Paga'
        } else if (status === 'Paga') {
          calculatedStatus = 'Paga'
        } else {
          calculatedStatus = status
        }
      }

      // O banco aceita apenas 'servico' ou 'produto' na coluna 'tipo'.
      // Para qualquer fatura que envolva serviços (mesmo mista/bipartida), o tipo da mãe é 'servico'.
      // Apenas faturas exclusivas de produtos gravam 'produto'.
      let effectiveTipo: 'servico' | 'produto' = 'servico'
      if (calcValorProdutos > 0 && calcValorServicos === 0) {
        effectiveTipo = 'produto'
      } else if (calcValorServicos > 0) {
        effectiveTipo = 'servico'
      } else {
        effectiveTipo = tipo === 'produto' ? 'produto' : 'servico'
      }

      // Validar enderecoExecucao antes de enviar para evitar falha de FK
      let safeEndereco: string | null = null
      if (enderecoExecucao) {
        try {
          const addr = await pb
            .collection('client_addresses')
            .getOne(enderecoExecucao)
            .catch(() => null)
          if (addr) safeEndereco = addr.id
        } catch {
          safeEndereco = null
        }
      }

      const valorFinal = isOrigemProposta ? valorLiquidoProposta : totalFatura
      const margemFinal = isOrigemProposta ? margemProposta : margemPercent

      const payload: any = {
        numero: numero.trim(),
        cliente: sanitizeRelation(cliente),
        endereco_execucao: safeEndereco,
        tipo: effectiveTipo,
        data_emissao: sanitizeDate(dataEmissao),
        data_vencimento: sanitizeDate(dataVencimento),
        status: calculatedStatus,
        valor: valorFinal,
        custo_total: custoTotal,
        margem: margemFinal,
        observacoes: sanitizeText(observacoes),
        link_proposta: origemTipo === 'proposta' && selectedPropostaId ? selectedPropostaId : null,
        link_os: origemTipo === 'os' && selectedOsId ? selectedOsId : null,
        link_orcamento: linkOrcamento || null,
        nota_divisao: isMistaProp
          ? 'mae'
          : isOrigemProposta
            ? effectiveTipo === 'produto'
              ? 'desdobrada_produto'
              : 'desdobrada_servico'
            : // REC-149: fatura criada manualmente (Nova Fatura) com proposta vinculada
              // (link_orcamento) NASCE com o lado fiscal no formato do aceite —
              // só de serviço → NFS-e (desdobrada_servico); só de produto → NF-e
              // (desdobrada_produto). Sem isso ela não abre a emissão.
              !isEditing && (linkOrcamento || '') !== ''
              ? effectiveTipo === 'produto'
                ? 'desdobrada_produto'
                : 'desdobrada_servico'
              : notaDivisao || 'unica',
        valor_produtos:
          isOrigemProposta && cheioProdProposta > 0
            ? liqProd
            : calcValorProdutos > 0
              ? calcValorProdutos
              : undefined,
        valor_servicos: isOrigemProposta
          ? calcValorServicos > 0
            ? liqServ
            : undefined
          : calcValorServicos > 0
            ? calcValorServicos
            : undefined,
        valor_frete: valorFrete > 0 ? valorFrete : null,
        // Lado fiscal por bloco (formato do aceite): só de produto → NF-e pendente
        // (status_produto); só de serviço → NFS-e pendente (status_servico); mista →
        // mãe NF-e pendente e lado serviço na filha. Fatura avulsa pura não grava lado fiscal.
        status_produto:
          isMistaProp || (isOrigemProposta && effectiveTipo === 'produto')
            ? statusProduto || 'Pendente'
            : !isEditing && (linkOrcamento || '') !== '' && effectiveTipo === 'produto'
              ? 'Pendente'
              : undefined,
        status_servico: isOrigemProposta
          ? isMistaProp
            ? undefined // lado serviço vive na filha NFS-e
            : effectiveTipo === 'produto'
              ? undefined // só de produto: o lado fiscal é a NF-e (status_produto)
              : 'Pendente' // só de serviço: lado fiscal NFS-e pendente de emissão
          : isMista
            ? statusServico
            : // REC-149: fatura manual com proposta de serviços vinculada também nasce
              // com o lado fiscal NFS-e pendente de emissão (padrão do aceite).
              !isEditing && (linkOrcamento || '') !== '' && effectiveTipo === 'servico'
              ? 'Pendente'
              : undefined,
        desconto_itens: isOrigemProposta
          ? isMistaProp
            ? descProdAplic
            : descTotalAplic
          : undefined,
        tipo_documento_financeiro:
          isOrigemProposta || (!isEditing && (linkOrcamento || '') !== '')
            ? 'fatura_mae'
            : undefined,
        financeiro_status_detalhe:
          isOrigemProposta || (!isEditing && (linkOrcamento || '') !== '')
            ? 'Aguardando emissão de nota para gerar vencimentos'
            : undefined,
        provedor: isOrigemProposta && !provedor ? 'manual' : provedor || undefined,
        data_vencimento_produto:
          isMista && dataVencimentoProduto
            ? sanitizeDate(dataVencimentoProduto)
            : sanitizeDate(dataVencimento),
        data_vencimento_servico:
          isMista && dataVencimentoServico
            ? sanitizeDate(dataVencimentoServico)
            : sanitizeDate(dataVencimento),
        data_pagamento_produto:
          isMista && statusProduto === 'Pago'
            ? sanitizeDate(dataPagamentoProduto) || new Date().toISOString().slice(0, 10)
            : null,
        data_pagamento_servico:
          isMista && statusServico === 'Pago'
            ? sanitizeDate(dataPagamentoServico) || new Date().toISOString().slice(0, 10)
            : null,
        carteira: sanitizeRelation(carteira),
        carteira_produto: isMista ? sanitizeRelation(carteiraProduto) : null,
        carteira_servico: isMista ? sanitizeRelation(carteiraServico) : null,
      }

      let invoiceId = id

      if (isEditing && id) {
        await pb.collection('invoices').update(id, payload)
      } else {
        const created = await pb.collection('invoices').create(payload)
        invoiceId = created.id
      }

      // Se for edição, limpar itens antigos e regravá-los
      if (isEditing && id) {
        const old = await pb.collection('invoice_items').getFullList({ filter: `fatura = "${id}"` })
        for (const o of old) await pb.collection('invoice_items').delete(o.id)
      }

      // Desdobramento CON-023 (formato do aceite): na proposta mista, os itens de
      // serviço vão para a FILHA NFS-e ( REC-xxx-SRV, desdobrada_servico) e os
      // produtos ficam na MÃE NF-e; na proposta só de serviço, tudo fica na fatura
      // única. Criada APÓS a mãe existir (fatura_pai), ANTES de gravar os itens.
      let filhaSrvId: string | undefined
      if (isMistaProp && liqServ > 0) {
        try {
          const seqMae = (numero || '').trim()
          const filha = await pb.collection('invoices').create({
            numero: `${seqMae}-SRV`,
            cliente: sanitizeRelation(cliente),
            endereco_execucao: safeEndereco,
            tipo: 'servico',
            data_emissao: sanitizeDate(dataEmissao),
            status: 'Rascunho',
            valor: liqServ,
            valor_produtos: 0,
            valor_servicos: liqServ,
            desconto_itens: descServAplic > 0 ? descServAplic : 0,
            status_servico: 'Pendente',
            custo_total: 0,
            margem: 100,
            provedor: 'manual',
            link_proposta:
              origemTipo === 'proposta' && selectedPropostaId ? selectedPropostaId : null,
            link_orcamento: linkOrcamento || null,
            fatura_pai: invoiceId,
            nota_divisao: 'desdobrada_servico',
            tipo_documento_financeiro: 'fatura_mae',
            financeiro_status_detalhe: 'Aguardando emissão de nota para gerar vencimentos',
            // Coerência fiscal: itens de serviço da filha NFS-e nunca levam NCM/CFOP,
            // e itens de produto da mãe NF-e nunca levam campos municipais.
            observacoes: `Faturamento da Proposta ${
              propostasList.find((p) => p.id === selectedPropostaId)?.numero || ''
            } — bloco de SERVIÇOS (NFS-e) de R$ ${liqServ.toFixed(2)}, desdobramento da fatura-mãe ${seqMae} (padrão CON-023).`,
            historico_status: [
              {
                data: new Date().toISOString(),
                status_anterior: '',
                novo_status: 'Rascunho',
                motivo: `Fatura-filha NFS-e de serviços gerada a partir da Proposta ${
                  propostasList.find((p) => p.id === selectedPropostaId)?.numero || ''
                } (desdobramento padrão CON-023 da fatura-mãe ${seqMae})`,
              },
            ],
          } as any)
          filhaSrvId = filha.id
        } catch (eFilha) {
          console.warn('Erro ao criar fatura-filha NFS-e:', eFilha)
        }
      }

      for (const it of items) {
        const prod = it.produtoId ? products.find((p) => p.id === it.produtoId) : undefined
        const prodTipo = String(prod?.tipo ?? '')
          .toLowerCase()
          .trim()
        const isSrv =
          it.tipo_item === 'servico' ||
          prodTipo === 'serviço' ||
          prodTipo === 'servico' ||
          Boolean(!it.ncm && (it.codigo_municipal || it.lc116))

        // Roteamento por tipo (CON-023, formato do aceite): na mista, serviços vão
        // para a filha NFS-e e produtos ficam na mãe NF-e; na unipartida, tudo fica
        // na fatura única. Itens vão CHEIOS com valor_desconto em campo próprio.
        let faturaAlvoId: string | undefined = invoiceId
        if (isMistaProp) {
          faturaAlvoId = isSrv ? filhaSrvId : invoiceId
        }
        if (!faturaAlvoId) continue

        await pb.collection('invoice_items').create({
          fatura: faturaAlvoId,
          produto: sanitizeRelation(it.produtoId),
          nome_item: sanitizeText(it.nome) || 'Item da Fatura',
          quantidade: it.quantidade || 1,
          preco_unitario: it.preco || 0,
          custo_unitario: it.custo || 0,
          subtotal: it.subtotal || 0,
          valor_desconto: Number(it.valor_desconto) || 0,
          // Se for serviço, NUNCA grava NCM/CFOP
          ncm: isSrv ? null : sanitizeText(it.ncm),
          cfop: isSrv ? null : sanitizeText(it.cfop),
          // Se for produto, NUNCA grava campos municipais/serviço
          codigo_emissao: isSrv ? sanitizeText(it.codigo_emissao) : null,
          codigo_municipal: isSrv ? sanitizeText(it.codigo_municipal) : null,
          cnae: isSrv ? sanitizeText(it.cnae) : null,
          lc116: isSrv ? sanitizeText(it.lc116) : null,
          aliquota_icms: isSrv
            ? null
            : it.aliquota_icms !== undefined
              ? Number(it.aliquota_icms)
              : null,
          aliquota_ipi: isSrv
            ? null
            : it.aliquota_ipi !== undefined
              ? Number(it.aliquota_ipi)
              : null,
        })
      }

      // REGRA ESTRUTURAL PERMANENTE DO USUÁRIO:
      // Recebimentos/desdobramentos (-PRD/-SRV) só podem nascer DEPOIS da nota fiscal
      // do respectivo bloco estar AUTORIZADA. Ao salvar a fatura mista, NENHUM filho
      // deve nascer antecipadamente.
      // Se filhos legítimos pós-autorização já existirem, sincronizar apenas vencimentos/carteira.
      if (isMista && invoiceId && !isOrigemProposta) {
        try {
          const existingChildren = await pb.collection('invoices').getList(1, 20, {
            filter: `fatura_pai = "${invoiceId}"`,
          })

          if (existingChildren.totalItems > 0) {
            // Apenas sincronizar vencimentos e carteira se já existirem filhos gerados pós-autorização
            for (const child of existingChildren.items) {
              const isChildProd =
                child.nota_divisao === 'desdobrada_produto' || child.tipo === 'produto'
              const childVenc = isChildProd
                ? dataVencimentoProduto || dataVencimento
                : dataVencimentoServico || dataVencimento
              const childStatus = isChildProd
                ? statusProduto === 'Pago'
                  ? 'Paga'
                  : child.status === 'Paga'
                    ? 'Emitida'
                    : child.status
                : statusServico === 'Pago'
                  ? 'Paga'
                  : child.status === 'Paga'
                    ? 'Emitida'
                    : child.status

              await pb.collection('invoices').update(child.id, {
                data_vencimento: sanitizeDate(childVenc),
                status: childStatus,
                carteira: sanitizeRelation(
                  isChildProd ? carteiraProduto || carteira : carteiraServico || carteira,
                ),
              })
            }
          }
        } catch (childErr) {
          console.warn('Erro ao sincronizar filhos existentes da fatura mista:', childErr)
        }
      }

      toast({ title: 'Fatura salva com sucesso!' })
      navigate('/financeiro/faturas')
    } catch (err: any) {
      const msg = getErrorMessage(err)
      toast({ title: 'Erro ao salvar', description: msg, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16">
      <div className="flex items-center gap-3">
        <Link to="/financeiro/faturas">
          <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            {isEditing ? `Editar Fatura ${numero}` : 'Nova Fatura de Venda / Serviço'}
          </h2>
          <p className="text-xs text-slate-500">
            Configure dados da fatura, itens com campos fiscais pré-preenchidos e cálculo de margem
            de lucro.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Bloco Seletor de Origem da Fatura */}
        <Card className="border-slate-200 shadow-sm bg-slate-50/40">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-teal-700" />
              Origem da Fatura (Vínculo Operacional)
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Selecione a Origem:</Label>
              <RadioGroup
                value={origemTipo}
                onValueChange={(val: 'avulsa' | 'proposta' | 'os') => {
                  setOrigemTipo(val)
                  if (val === 'avulsa') {
                    setSelectedPropostaId('')
                    setSelectedOsId('')
                    setLinkOrcamento('')
                  }
                }}
                className="grid grid-cols-1 sm:grid-cols-3 gap-3"
              >
                <div
                  className={`flex items-center space-x-2.5 p-3 rounded-lg border cursor-pointer transition-all ${
                    origemTipo === 'avulsa'
                      ? 'bg-teal-50/60 border-teal-500 shadow-2xs'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                  onClick={() => {
                    setOrigemTipo('avulsa')
                    setSelectedPropostaId('')
                    setSelectedOsId('')
                    setLinkOrcamento('')
                  }}
                >
                  <RadioGroupItem value="avulsa" id="origem-avulsa" />
                  <Label htmlFor="origem-avulsa" className="text-xs cursor-pointer font-medium">
                    Fatura Avulsa (Manual)
                  </Label>
                </div>
                <div
                  className={`flex items-center space-x-2.5 p-3 rounded-lg border cursor-pointer transition-all ${
                    origemTipo === 'proposta'
                      ? 'bg-teal-50/60 border-teal-500 shadow-2xs'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                  onClick={() => setOrigemTipo('proposta')}
                >
                  <RadioGroupItem value="proposta" id="origem-proposta" />
                  <Label htmlFor="origem-proposta" className="text-xs cursor-pointer font-medium">
                    Vincular Proposta Comercial
                  </Label>
                </div>
                <div
                  className={`flex items-center space-x-2.5 p-3 rounded-lg border cursor-pointer transition-all ${
                    origemTipo === 'os'
                      ? 'bg-teal-50/60 border-teal-500 shadow-2xs'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                  onClick={() => setOrigemTipo('os')}
                >
                  <RadioGroupItem value="os" id="origem-os" />
                  <Label htmlFor="origem-os" className="text-xs cursor-pointer font-medium">
                    Vincular Ordem de Serviço (OS)
                  </Label>
                </div>
              </RadioGroup>
            </div>

            {/* Combobox de Proposta */}
            {origemTipo === 'proposta' && (
              <div className="p-3 bg-white border border-teal-200 rounded-lg space-y-2">
                <Label className="text-xs font-semibold text-teal-950 flex items-center justify-between">
                  <span>Selecione a Proposta Comercial:</span>
                  {loadingOrigemData && (
                    <span className="text-[11px] text-teal-600 flex items-center gap-1 font-normal">
                      <Loader2 className="h-3 w-3 animate-spin" /> Carregando itens da proposta...
                    </span>
                  )}
                </Label>
                <Select
                  value={selectedPropostaId}
                  onValueChange={(val) => {
                    setSelectedPropostaId(val)
                    importProposalItems(val)
                  }}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione uma proposta da lista..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {propostasList.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.numero} — {p.expand?.cliente?.nome_razao || 'Cliente sem nome'} (
                        {formatCurrency(p.valor)}) — Status: {p.status || 'Rascunho'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-slate-500">
                  Ao selecionar a proposta, o cliente é fixado automaticamente e os itens do
                  orçamento (produtos e serviços) são importados com NCM, CFOP, LC116 e códigos
                  fiscais.
                </p>
              </div>
            )}

            {/* Combobox de Ordem de Serviço com Seletor de Escopo Fiscal */}
            {origemTipo === 'os' && (
              <div className="p-3.5 bg-white border border-teal-200 rounded-lg space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <Label className="text-xs font-semibold text-teal-950">
                    Selecione a Ordem de Serviço (OS):
                  </Label>
                  {loadingOrigemData && (
                    <span className="text-[11px] text-teal-600 flex items-center gap-1 font-normal">
                      <Loader2 className="h-3 w-3 animate-spin" /> Puxando e analisando itens da
                      OS...
                    </span>
                  )}
                </div>

                <div className="flex gap-2">
                  <Select
                    value={selectedOsId}
                    onValueChange={(val) => {
                      setSelectedOsId(val)
                      importOsItems(val, products, billingScope)
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs flex-1">
                      <SelectValue placeholder="Selecione uma Ordem de Serviço da lista..." />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      {osList.map((os) => (
                        <SelectItem key={os.id} value={os.id}>
                          {os.numero} — {os.expand?.cliente?.nome_razao || 'Cliente sem nome'}
                          {os.total ? ` (${formatCurrency(os.total)})` : ''} — Status: {os.status}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {selectedOsId && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => importOsItems(selectedOsId, products, billingScope)}
                      disabled={loadingOrigemData}
                      className="h-9 text-xs text-teal-700 border-teal-300 hover:bg-teal-50 shrink-0"
                      title="Recarregar itens da OS (somente leitura — não altera a OS)"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 mr-1 ${loadingOrigemData ? 'animate-spin' : ''}`}
                      />
                      Recarregar Itens
                    </Button>
                  )}
                </div>

                {/* Seletor de Escopo: Serviços, Produtos ou Ambos */}
                <div className="pt-2 border-t border-slate-100">
                  <Label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    O que faturar desta Ordem de Serviço?
                  </Label>
                  <RadioGroup
                    value={billingScope}
                    onValueChange={(val: 'ambos' | 'servicos' | 'produtos') =>
                      handleScopeChange(val)
                    }
                    className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                  >
                    <div
                      className={`flex items-center space-x-2 p-2.5 rounded border cursor-pointer transition-all ${
                        billingScope === 'ambos'
                          ? 'bg-purple-50/70 border-purple-500 text-purple-950 font-medium'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                      onClick={() => handleScopeChange('ambos')}
                    >
                      <RadioGroupItem value="ambos" id="scope-ambos" />
                      <Label htmlFor="scope-ambos" className="text-xs cursor-pointer">
                        Ambos (Produtos + Serviços)
                      </Label>
                    </div>

                    <div
                      className={`flex items-center space-x-2 p-2.5 rounded border cursor-pointer transition-all ${
                        billingScope === 'servicos'
                          ? 'bg-blue-50/70 border-blue-500 text-blue-950 font-medium'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                      onClick={() => handleScopeChange('servicos')}
                    >
                      <RadioGroupItem value="servicos" id="scope-servicos" />
                      <Label htmlFor="scope-servicos" className="text-xs cursor-pointer">
                        Apenas Serviços (NFS-e)
                      </Label>
                    </div>

                    <div
                      className={`flex items-center space-x-2 p-2.5 rounded border cursor-pointer transition-all ${
                        billingScope === 'produtos'
                          ? 'bg-amber-50/70 border-amber-500 text-amber-950 font-medium'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                      onClick={() => handleScopeChange('produtos')}
                    >
                      <RadioGroupItem value="produtos" id="scope-produtos" />
                      <Label htmlFor="scope-produtos" className="text-xs cursor-pointer">
                        Apenas Produtos (NF-e)
                      </Label>
                    </div>
                  </RadioGroup>
                </div>

                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-600 leading-relaxed">
                  {billingScope === 'ambos' && (
                    <span>
                      <strong className="text-purple-800">Regra Fiscal Bipartida:</strong> O sistema
                      puxa todos os produtos e serviços da OS e prepara a fatura mãe para emitir{' '}
                      <strong>duas notas separadas</strong> (NF-e de materiais REC-004 e NFS-e de
                      serviços REC-003 via Focus NFe).
                    </span>
                  )}
                  {billingScope === 'servicos' && (
                    <span>
                      <strong className="text-blue-800">Apenas Serviços:</strong> Serão faturados
                      somente a mão de obra e serviços executados na OS, emitindo unicamente a{' '}
                      <strong>NFS-e de Serviços</strong>.
                    </span>
                  )}
                  {billingScope === 'produtos' && (
                    <span>
                      <strong className="text-amber-800">Apenas Produtos:</strong> Serão faturados
                      exclusivamente as peças, cabos e materiais consumidos na OS, emitindo
                      unicamente a <strong>NF-e de Materiais</strong>.
                    </span>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              Dados Gerais da Fatura
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Número da Fatura</Label>
              <Input
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
                className="h-9 text-xs font-mono font-bold"
              />
            </div>

            {origemTipo !== 'avulsa' ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    Tipo Fiscal da Fatura
                  </Label>
                  <span className="text-[10px] text-teal-700 font-semibold bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                    Automático por escopo
                  </span>
                </div>
                {(() => {
                  const hasProdItem = items.some((it) => {
                    const prod = it.produtoId
                      ? products.find((p) => p.id === it.produtoId)
                      : undefined
                    const prodTipo = String(prod?.tipo ?? '')
                      .toLowerCase()
                      .trim()
                    return (
                      prodTipo !== 'serviço' &&
                      prodTipo !== 'servico' &&
                      (Boolean(it.ncm) || it.cfop?.startsWith('5.1'))
                    )
                  })
                  const hasSrvItem = items.some((it) => {
                    const prod = it.produtoId
                      ? products.find((p) => p.id === it.produtoId)
                      : undefined
                    const prodTipo = String(prod?.tipo ?? '')
                      .toLowerCase()
                      .trim()
                    return (
                      prodTipo === 'serviço' ||
                      prodTipo === 'servico' ||
                      (!it.ncm && Boolean(it.codigo_municipal || it.lc116))
                    )
                  })
                  const isAmbos =
                    (origemTipo === 'os' && billingScope === 'ambos') ||
                    (hasProdItem && hasSrvItem) ||
                    notaDivisao === 'mae'
                  const isApenasProd =
                    (origemTipo === 'os' && billingScope === 'produtos') ||
                    (hasProdItem && !hasSrvItem) ||
                    (!isAmbos && tipo === 'produto')

                  if (isAmbos) {
                    return (
                      <div className="h-9 px-3 rounded-md border border-purple-200 bg-purple-50/70 text-purple-950 flex items-center justify-between text-xs font-semibold shadow-2xs">
                        <span className="flex items-center gap-1.5 truncate">
                          <Split className="h-3.5 w-3.5 text-purple-700 shrink-0" />
                          <span className="truncate">
                            Bipartida — NF-e Materiais + NFS-e Serviços (2 notas)
                          </span>
                        </span>
                        <span className="text-[10px] bg-purple-200/80 text-purple-900 font-bold px-1.5 py-0.5 rounded shrink-0 ml-1">
                          NF-e + NFS-e
                        </span>
                      </div>
                    )
                  }

                  if (isApenasProd) {
                    return (
                      <div className="h-9 px-3 rounded-md border border-amber-200 bg-amber-50/70 text-amber-950 flex items-center justify-between text-xs font-semibold shadow-2xs">
                        <span className="flex items-center gap-1.5 truncate">
                          <span className="shrink-0">📦</span>
                          <span className="truncate">NF-e Estadual (Produto / Materiais)</span>
                        </span>
                        <span className="text-[10px] bg-amber-200/80 text-amber-900 font-bold px-1.5 py-0.5 rounded shrink-0 ml-1">
                          Mod. 55
                        </span>
                      </div>
                    )
                  }

                  return (
                    <div className="h-9 px-3 rounded-md border border-blue-200 bg-blue-50/70 text-blue-950 flex items-center justify-between text-xs font-semibold shadow-2xs">
                      <span className="flex items-center gap-1.5 truncate">
                        <span className="shrink-0">🛠️</span>
                        <span className="truncate">NFS-e Municipal (Serviço)</span>
                      </span>
                      <span className="text-[10px] bg-blue-200/80 text-blue-900 font-bold px-1.5 py-0.5 rounded shrink-0 ml-1">
                        São Paulo
                      </span>
                    </div>
                  )
                })()}
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Tipo de Fatura (Avulsa)
                </Label>
                <RadioGroup
                  value={tipo}
                  onValueChange={(val: any) => setTipo(val)}
                  className="flex items-center gap-4 h-9"
                >
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="servico" id="srv" />
                    <Label htmlFor="srv" className="text-xs cursor-pointer">
                      Serviço (NFS-e)
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="produto" id="prd" />
                    <Label htmlFor="prd" className="text-xs cursor-pointer">
                      Produto (NF-e)
                    </Label>
                  </div>
                </RadioGroup>
              </div>
            )}

            {/* Aviso de certificado digital para NF-e de materiais quando aplicável */}
            {((origemTipo === 'avulsa' && tipo === 'produto') ||
              (origemTipo === 'os' && billingScope === 'produtos') ||
              items.some((it) => {
                const prod = it.produtoId ? products.find((p) => p.id === it.produtoId) : undefined
                const prodTipo = String(prod?.tipo ?? '')
                  .toLowerCase()
                  .trim()
                return (
                  prodTipo !== 'serviço' &&
                  prodTipo !== 'servico' &&
                  (Boolean(it.ncm) || it.cfop?.startsWith('5.1'))
                )
              })) && (
              <div className="md:col-span-3 p-3 bg-amber-50/80 border border-amber-200 rounded-lg text-amber-900 flex items-start gap-2 text-xs">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold block">
                    Pré-requisito para NF-e de Produtos (Modelo 55):
                  </span>
                  <p className="text-amber-800 text-[11px] leading-relaxed">
                    A NF-e de produtos exige Certificado Digital A1 válido cadastrado no painel da
                    Focus NFe. Confira antes de emitir em produção.
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Status</Label>
              <Select value={status} onValueChange={(val: any) => setStatus(val)}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Rascunho">Rascunho</SelectItem>
                  <SelectItem value="Emitida">Emitida</SelectItem>
                  <SelectItem value="Paga">Paga</SelectItem>
                  <SelectItem value="Vencida">Vencida</SelectItem>
                  <SelectItem value="Cancelada">Cancelada</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-700">Cliente *</Label>
                {origemTipo !== 'avulsa' && (
                  <span className="text-[10px] text-teal-700 font-semibold bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                    Fixado pela {origemTipo === 'proposta' ? 'Proposta' : 'OS'} selecionada
                  </span>
                )}
              </div>
              <CustomerCombobox
                customers={customers}
                value={cliente}
                onChange={(val) => {
                  setCliente(val)
                  setEnderecoExecucao('')
                }}
                placeholder="Selecione o cliente (busque por nome fantasia, razão ou CNPJ)..."
                disabled={origemTipo !== 'avulsa'}
                required
              />
            </div>

            {/* SELETOR DE UNIDADE/ENDEREÇO DO CLIENTE */}
            <div className="md:col-span-3">
              <ClientAddressSelector
                clienteId={cliente}
                value={enderecoExecucao}
                onChange={(addressId) => setEnderecoExecucao(addressId)}
                helperText="Quando o cliente tem mais de uma unidade/obra, selecione aqui para constar no documento impresso."
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Data de Emissão</Label>
              <Input
                type="date"
                value={dataEmissao}
                onChange={(e) => setDataEmissao(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Data de Vencimento Geral
              </Label>
              <Input
                type="date"
                value={dataVencimento}
                onChange={(e) => {
                  const v = e.target.value
                  setDataVencimento(v)
                  if (!dataVencimentoProduto) setDataVencimentoProduto(v)
                  if (!dataVencimentoServico) setDataVencimentoServico(v)
                }}
                className="h-9 text-xs"
              />
            </div>

            {/* Se for fatura mista (produtos E serviços), exibir vencimentos e status independentes */}
            {(notaDivisao === 'mae' ||
              (items.some((it) => !it.ncm && (it.codigo_municipal || it.lc116)) &&
                items.some((it) => Boolean(it.ncm) || it.cfop?.startsWith('5.1')))) && (
              <div className="md:col-span-3 p-3.5 bg-gradient-to-r from-amber-50/70 to-blue-50/70 border border-slate-200 rounded-lg space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Split className="h-4 w-4 text-purple-700" />
                    <span className="text-xs font-bold text-slate-900">
                      Controles Independentes por Bloco (Fatura Bipartida / Vencimentos Diferentes)
                    </span>
                  </div>
                  <span className="text-[10px] bg-purple-100 text-purple-900 font-semibold px-2 py-0.5 rounded">
                    Bipartida NF-e / NFS-e
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  {/* Bloco Materiais */}
                  <div className="p-3 bg-white rounded border border-amber-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-amber-900">
                        📦 Bloco Materiais (NF-e)
                      </span>
                      {valorProdutos > 0 && (
                        <span className="text-xs font-mono font-bold text-amber-800">
                          {formatCurrency(valorProdutos)}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-[11px] text-slate-600">Vencimento Materiais</Label>
                        <Input
                          type="date"
                          value={dataVencimentoProduto || dataVencimento}
                          onChange={(e) => setDataVencimentoProduto(e.target.value)}
                          className="h-8 text-xs bg-amber-50/30"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] text-slate-600">Status Recebimento</Label>
                        <Select
                          value={statusProduto}
                          onValueChange={(val: SplitBlockStatus) => {
                            setStatusProduto(val)
                            if (val === 'Pago' && !dataPagamentoProduto) {
                              setDataPagamentoProduto(new Date().toISOString().slice(0, 10))
                            }
                          }}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Pendente">Pendente</SelectItem>
                            <SelectItem value="Pago">Pago</SelectItem>
                            <SelectItem value="Vencido">Vencido</SelectItem>
                            <SelectItem value="Cancelado">Cancelado</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] text-slate-600">
                        Carteira / Conta (Materiais)
                      </Label>
                      <Select
                        value={carteiraProduto || 'none'}
                        onValueChange={(val: string) =>
                          setCarteiraProduto(val === 'none' ? '' : val)
                        }
                      >
                        <SelectTrigger className="h-8 text-xs bg-amber-50/30">
                          <SelectValue placeholder="Selecione a carteira..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">
                            Padrão da Fatura{' '}
                            {carteira
                              ? `(${wallets.find((w) => w.id === carteira)?.nome || 'Selecionada'})`
                              : ''}
                          </SelectItem>
                          {wallets.map((w) => (
                            <SelectItem key={w.id} value={w.id}>
                              {w.nome} ({w.tipo})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {statusProduto === 'Pago' && (
                      <div className="pt-1">
                        <Label className="text-[10px] text-emerald-700">
                          Data da Baixa (Materiais)
                        </Label>
                        <Input
                          type="date"
                          value={dataPagamentoProduto}
                          onChange={(e) => setDataPagamentoProduto(e.target.value)}
                          className="h-7 text-xs bg-emerald-50/40 border-emerald-300"
                        />
                      </div>
                    )}
                  </div>

                  {/* Bloco Serviços */}
                  <div className="p-3 bg-white rounded border border-blue-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-blue-900">
                        🛠️ Bloco Serviços (NFS-e)
                      </span>
                      {valorServicos > 0 && (
                        <span className="text-xs font-mono font-bold text-blue-800">
                          {formatCurrency(valorServicos)}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-[11px] text-slate-600">Vencimento Serviços</Label>
                        <Input
                          type="date"
                          value={dataVencimentoServico || dataVencimento}
                          onChange={(e) => setDataVencimentoServico(e.target.value)}
                          className="h-8 text-xs bg-blue-50/30"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] text-slate-600">Status Recebimento</Label>
                        <Select
                          value={statusServico}
                          onValueChange={(val: SplitBlockStatus) => {
                            setStatusServico(val)
                            if (val === 'Pago' && !dataPagamentoServico) {
                              setDataPagamentoServico(new Date().toISOString().slice(0, 10))
                            }
                          }}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Pendente">Pendente</SelectItem>
                            <SelectItem value="Pago">Pago</SelectItem>
                            <SelectItem value="Vencido">Vencido</SelectItem>
                            <SelectItem value="Cancelado">Cancelado</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] text-slate-600">
                        Carteira / Conta (Serviços)
                      </Label>
                      <Select
                        value={carteiraServico || 'none'}
                        onValueChange={(val: string) =>
                          setCarteiraServico(val === 'none' ? '' : val)
                        }
                      >
                        <SelectTrigger className="h-8 text-xs bg-blue-50/30">
                          <SelectValue placeholder="Selecione a carteira..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">
                            Padrão da Fatura{' '}
                            {carteira
                              ? `(${wallets.find((w) => w.id === carteira)?.nome || 'Selecionada'})`
                              : ''}
                          </SelectItem>
                          {wallets.map((w) => (
                            <SelectItem key={w.id} value={w.id}>
                              {w.nome} ({w.tipo})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {statusServico === 'Pago' && (
                      <div className="pt-1">
                        <Label className="text-[10px] text-emerald-700">
                          Data da Baixa (Serviços)
                        </Label>
                        <Input
                          type="date"
                          value={dataPagamentoServico}
                          onChange={(e) => setDataPagamentoServico(e.target.value)}
                          className="h-7 text-xs bg-emerald-50/40 border-emerald-300"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Seletor de Carteira para Fatura Única / Geral */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Carteira Financeira / Conta
              </Label>
              <Select
                value={carteira || 'none'}
                onValueChange={(val: string) => setCarteira(val === 'none' ? '' : val)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione a carteira de recebimento..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhuma carteira vinculada</SelectItem>
                  {wallets.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.nome} ({w.tipo})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Observações na Nota / Fatura
              </Label>
              <Textarea
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Informações complementares de interesse do contribuinte..."
                className="text-xs min-h-[50px]"
              />
            </div>
          </CardContent>
        </Card>

        {/* Itens com critérios fiscais */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-semibold text-slate-900">
              Itens da Fatura & Parâmetros Fiscais
            </CardTitle>
            <Select onValueChange={(pId) => addItem(pId)}>
              <SelectTrigger className="h-8 text-xs w-60">
                <SelectValue placeholder="+ Incluir do Catálogo..." />
              </SelectTrigger>
              <SelectContent>
                {products.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.codigo} - {p.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            {items.map((it, idx) => (
              <div
                key={idx}
                className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-3 text-xs"
              >
                <div className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-12 sm:col-span-4">
                    <Label className="text-[11px] text-slate-500">Descrição do Item</Label>
                    <Input
                      value={it.nome}
                      onChange={(e) => updateItem(idx, { nome: e.target.value })}
                      className="h-8 text-xs bg-white font-medium"
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-2">
                    <Label className="text-[11px] text-slate-500">Qtd</Label>
                    <Input
                      type="number"
                      min="1"
                      value={it.quantidade}
                      onChange={(e) =>
                        updateItem(idx, { quantidade: parseFloat(e.target.value) || 0 })
                      }
                      className="h-8 text-xs bg-white text-center"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <Label className="text-[11px] text-slate-500">Preço Venda (R$)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={it.preco}
                      onChange={(e) => updateItem(idx, { preco: parseFloat(e.target.value) || 0 })}
                      className="h-8 text-xs bg-white text-right"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <Label className="text-[11px] text-slate-500">Custo Unit. (R$)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={it.custo}
                      onChange={(e) => updateItem(idx, { custo: parseFloat(e.target.value) || 0 })}
                      className="h-8 text-xs bg-white text-right"
                    />
                  </div>
                  <div className="col-span-1 text-right pt-4">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeItem(idx)}
                      className="h-7 w-7 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Linha Fiscal: Campos EXCLUSIVOS por tipo individual do item (sem troca entre produto e serviço) */}
                {(() => {
                  // Classificação individual estrita por item:
                  const isServ = isItemServico(it, products)

                  if (isServ) {
                    // ITEM DE SERVIÇO: exibe unicamente Cód. Tributação/LC116, CNAE e Cód. Municipal (obrigatório destacado)
                    return (
                      <div className="pt-2 border-t border-blue-200/70 space-y-2 bg-blue-50/30 p-2 rounded">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-blue-900 uppercase flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-blue-600 inline-block" />
                            Classificação Fiscal: Serviço Municipal (NFS-e)
                          </span>
                          <span className="text-[10px] text-slate-400">
                            Subtotal:{' '}
                            <strong className="text-slate-900 font-mono">
                              {formatCurrency(it.subtotal)}
                            </strong>
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <Label className="text-[10px] text-slate-500 font-semibold">
                              Cód. Tributação / LC 116
                            </Label>
                            <Input
                              value={it.codigo_emissao || it.lc116 || ''}
                              onChange={(e) =>
                                updateItem(idx, {
                                  codigo_emissao: e.target.value,
                                  lc116: e.target.value,
                                })
                              }
                              placeholder="Ex: 14.01 ou 07498"
                              className="h-7 text-[11px] bg-white font-mono"
                            />
                          </div>
                          <div>
                            <Label className="text-[10px] text-slate-500 font-semibold">
                              CNAE Serviço
                            </Label>
                            <Input
                              value={it.cnae || ''}
                              onChange={(e) => updateItem(idx, { cnae: e.target.value })}
                              placeholder="Ex: 4321-5/00"
                              className="h-7 text-[11px] bg-white font-mono"
                            />
                          </div>
                          <div>
                            <Label className="text-[10px] text-amber-800 font-bold flex items-center gap-1">
                              <span>Cód. Municipal (Prefeitura)*</span>
                            </Label>
                            <Input
                              value={it.codigo_municipal || ''}
                              onChange={(e) =>
                                updateItem(idx, {
                                  codigo_municipal: e.target.value.replace(
                                    /[^a-zA-Z0-9.\-_/]/g,
                                    '',
                                  ),
                                })
                              }
                              placeholder="Ex: 01406"
                              className="h-7 text-[11px] bg-amber-50/80 border-amber-300 font-mono focus:border-amber-500"
                            />
                          </div>
                        </div>
                      </div>
                    )
                  }

                  // ITEM DE PRODUTO: exibe unicamente NCM, CFOP e Alíquotas (NUNCA Cód. Municipal nem LC116)
                  return (
                    <div className="pt-2 border-t border-amber-200/70 space-y-2 bg-amber-50/20 p-2 rounded">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-amber-900 uppercase flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-amber-600 inline-block" />
                          Classificação Fiscal: Produto / Material (NF-e)
                        </span>
                        <span className="text-[10px] text-slate-400">
                          Subtotal:{' '}
                          <strong className="text-slate-900 font-mono">
                            {formatCurrency(it.subtotal)}
                          </strong>
                        </span>
                      </div>
                      {(!it.ncm || !it.cfop) && (
                        <p className="text-[10px] font-semibold text-amber-800 flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          Item sem{' '}
                          {[!it.ncm ? 'NCM' : null, !it.cfop ? 'CFOP' : null]
                            .filter(Boolean)
                            .join(' e ')}
                          : a rotina de contratos e a emissão da NF-e serão BLOQUEADAS até
                          preencher.
                        </p>
                      )}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div>
                          <Label className="text-[10px] text-slate-500 font-semibold">NCM</Label>
                          <Input
                            value={it.ncm}
                            onChange={(e) => updateItem(idx, { ncm: e.target.value })}
                            placeholder="8301.40.00"
                            className="h-7 text-[11px] bg-white font-mono"
                          />
                        </div>
                        <div>
                          <Label className="text-[10px] text-slate-500 font-semibold">CFOP</Label>
                          <Input
                            value={it.cfop}
                            onChange={(e) => updateItem(idx, { cfop: e.target.value })}
                            placeholder="5.102"
                            className="h-7 text-[11px] bg-white font-mono"
                          />
                        </div>
                        <div>
                          <Label className="text-[10px] text-slate-500">Alíq. ICMS (%)</Label>
                          <Input
                            type="number"
                            step="0.01"
                            value={it.aliquota_icms || 0}
                            onChange={(e) =>
                              updateItem(idx, { aliquota_icms: parseFloat(e.target.value) || 0 })
                            }
                            className="h-7 text-[11px] bg-white font-mono"
                          />
                        </div>
                        <div>
                          <Label className="text-[10px] text-slate-500">Alíq. IPI (%)</Label>
                          <Input
                            type="number"
                            step="0.01"
                            value={it.aliquota_ipi || 0}
                            onChange={(e) =>
                              updateItem(idx, { aliquota_ipi: parseFloat(e.target.value) || 0 })
                            }
                            className="h-7 text-[11px] bg-white font-mono"
                          />
                        </div>
                      </div>
                    </div>
                  )
                })()}
              </div>
            ))}

            {items.length === 0 && (
              <div className="py-6 text-center text-xs text-slate-400 border border-dashed rounded-lg">
                Nenhum item adicionado à fatura.
              </div>
            )}
          </CardContent>
        </Card>

        {/* Bloco de Emissão Fiscal no Provedor / Focus NFe */}
        {isEditing && ((provedor && provedor !== 'manual') || numeroProvedor || urlProvedor) && (
          <Card className="border-sky-300 bg-sky-50/50 shadow-sm">
            <CardHeader className="pb-3 border-b border-sky-100">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-sky-800" />
                  <CardTitle className="text-sm font-bold text-sky-950">
                    Situação da Nota Fiscal no Provedor ({provedor || 'Focus NFe'})
                  </CardTitle>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {/* 0. Painel Notas da Fatura (Item 1) */}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setNotesModalOpen(true)}
                    className="h-8 text-xs font-bold border-teal-400 text-teal-900 bg-teal-50 hover:bg-teal-100"
                    title="Ver todas as tentativas de emissão, status em tempo real, PDFs e cancelamento individual de notas desta fatura"
                  >
                    <FileText className="h-3.5 w-3.5 mr-1.5 text-teal-700" />
                    Notas da Fatura
                  </Button>

                  {/* 1. Consultar Situação em Tempo Real */}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleConsultarSituacaoFocus}
                    disabled={consultingFocus}
                    className="h-8 text-xs font-semibold border-sky-300 text-sky-900 bg-white hover:bg-sky-50"
                    title="Consultar situação em tempo real na SEFAZ/Prefeitura via Focus NFe"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 mr-1.5 ${consultingFocus ? 'animate-spin text-sky-600' : 'text-sky-700'}`}
                    />
                    {consultingFocus ? 'Consultando...' : 'Consultar Situação'}
                  </Button>

                  {/* 2. Baixar DANFE / Recarregar PDF (com suporte a notas divididas) */}
                  {numeroProvedor.includes(';') ? (
                    numeroProvedor.split(';').map((refItem, idx) => {
                      const isPrd = refItem.includes('_PRD_')
                      return (
                        <a
                          key={idx}
                          href={`${(import.meta.env.VITE_POCKETBASE_URL || '').replace(
                            /\/$/,
                            '',
                          )}/backend/v1/fiscal/nfe/${encodeURIComponent(refItem.trim())}/danfe`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-bold rounded-md transition-colors shadow-xs text-white ${
                            isPrd
                              ? 'bg-amber-700 hover:bg-amber-800'
                              : 'bg-blue-700 hover:bg-blue-800'
                          }`}
                          title={
                            isPrd
                              ? `Baixar DANFE NF-e Materiais (${refItem})`
                              : `Abrir DANFSe NFS-e Serviços (${refItem})`
                          }
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          {isPrd ? 'DANFE NF-e (Materiais)' : 'NFS-e (Serviços)'}
                        </a>
                      )
                    })
                  ) : (
                    <a
                      href={`${(import.meta.env.VITE_POCKETBASE_URL || '').replace(
                        /\/$/,
                        '',
                      )}/backend/v1/fiscal/nfe/${encodeURIComponent(numeroProvedor || numero)}/danfe`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors shadow-xs"
                      title={
                        tipo === 'produto'
                          ? 'Baixar DANFE / PDF da NF-e via proxy'
                          : 'Abrir DANFSe / PDF oficial da NFS-e via proxy'
                      }
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {tipo === 'produto' ? 'Baixar DANFE' : 'Ver DANFE / PDF Oficial'}
                    </a>
                  )}

                  {/* 2.1 Link Secundário para Portal da Prefeitura (quando existir url_provedor externa) */}
                  {urlProvedor && urlProvedor.startsWith('http') && tipo !== 'produto' && (
                    <a
                      href={urlProvedor}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 rounded-md transition-colors border border-slate-300 shadow-2xs"
                      title="Abrir página no Portal da Prefeitura de SP"
                    >
                      <ExternalLink className="h-3 w-3 text-slate-500" />
                      Portal da Prefeitura
                    </a>
                  )}

                  {/* 3. Baixar XML oficial */}
                  <a
                    href={`${(import.meta.env.VITE_POCKETBASE_URL || '').replace(
                      /\/$/,
                      '',
                    )}/backend/v1/fiscal/nfe/${encodeURIComponent(numeroProvedor || numero)}/xml`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 rounded-md transition-colors border border-slate-300 shadow-2xs"
                    title="Baixar XML oficial da nota autorizada"
                  >
                    <Download className="h-3.5 w-3.5 text-slate-600" />
                    Baixar XML
                  </a>

                  {/* 4. Carta de Correção (CC-e) — Apenas NF-e de Produto (modelo 55) */}
                  {status !== 'Cancelada' &&
                    (tipo === 'produto' || valorProdutos > 0 || numeroProvedor.includes('_PRD_') ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setCceText('')
                          setCceModalOpen(true)
                        }}
                        className="h-8 text-xs font-semibold border-indigo-300 text-indigo-900 bg-white hover:bg-indigo-50"
                        title="Emitir Carta de Correção Eletrônica (CC-e) para NF-e de Produto"
                      >
                        <FileEdit className="h-3.5 w-3.5 mr-1.5 text-indigo-700" />
                        CC-e (NF-e)
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled
                        className="h-8 text-xs font-semibold border-slate-200 text-slate-400 bg-slate-50 cursor-not-allowed"
                        title="SP não adota CC-e para NFS-e: cancele e reemita a nota"
                      >
                        <FileEdit className="h-3.5 w-3.5 mr-1.5 text-slate-300" />
                        CC-e (N/A)
                      </Button>
                    ))}

                  {/* 5. Cancelar Nota Fiscal com justificativa e prazo legal */}
                  {status !== 'Cancelada' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setCancelReason('')
                        setCancelModalOpen(true)
                      }}
                      className="h-8 text-xs font-semibold border-rose-300 text-rose-900 bg-white hover:bg-rose-50"
                      title="Cancelar Nota Fiscal na SEFAZ / Prefeitura"
                    >
                      <Ban className="h-3.5 w-3.5 mr-1.5 text-rose-700" />
                      Cancelar NF
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-3 rounded-lg border border-sky-200">
                <div>
                  <span className="text-[11px] text-slate-500 font-medium">Provedor:</span>
                  <div className="font-bold text-slate-800 uppercase">
                    {provedor || 'focus_nfe'}
                  </div>
                  {notaDivisao === 'mae' && (
                    <span className="inline-block mt-1 text-[10px] bg-purple-100 text-purple-800 font-bold px-1.5 py-0.5 rounded">
                      Fatura Dividida (2 Notas)
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 font-medium">
                    Número no Provedor / Protocolo:
                  </span>
                  <div className="font-mono font-bold text-sky-900 bg-sky-100/60 px-2 py-0.5 rounded inline-block mt-0.5">
                    {numeroProvedor || 'Não informado'}
                  </div>
                  {valorProdutos > 0 && valorServicos > 0 && (
                    <div className="text-[10px] text-slate-500 mt-1">
                      Produtos: R$ {valorProdutos.toFixed(2)} | Serviços: R${' '}
                      {valorServicos.toFixed(2)}
                    </div>
                  )}
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 font-medium">
                    Status do Documento:
                  </span>
                  <div className="font-bold text-emerald-800">{status}</div>
                </div>
              </div>

              {sefazMessage && <SefazStatusDisplay mensagemSefaz={sefazMessage} />}

              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-900">
                <span className="font-semibold block mb-0.5">
                  ℹ️ Onde encontrar a nota emitida?
                </span>
                <p className="text-slate-700">
                  A nota emitida fica arquivada na <strong>Focus NFe</strong> e transmitida para a{' '}
                  <strong>SEFAZ</strong> estadual. Ela fica permanentemente vinculada a esta fatura
                  no Financeiro e pode ser visualizada ou baixada pelo botão{' '}
                  <strong>Ver DANFE / Consultar Nota</strong>.
                </p>
                <p className="text-amber-900 font-semibold mt-2 pt-2 border-t border-amber-200/60 text-[11px]">
                  ⚠️ <strong>Atenção ao portal do Focus NFe:</strong> Se o sistema estiver
                  configurado no ambiente de <em>Homologação</em>, a nota só existirá no ambiente de
                  testes da Focus NFe e não constará no portal oficial de Produção. Para que as
                  notas apareçam no site de produção da Focus NFe, o ambiente deve ser alterado para{' '}
                  <strong>Produção</strong> em Configurações &rarr; Fiscal com o respectivo token de
                  produção.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Campo dedicado para Valor do Frete */}
        <Card className="border-teal-200 bg-white shadow-xs">
          <CardHeader className="py-2.5 px-4 bg-teal-50/60 border-b border-teal-100 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-teal-800" />
              <CardTitle className="text-xs font-bold text-teal-950 uppercase tracking-wide">
                Frete e Despacho de Materiais (Campo Dedicado da NF-e)
              </CardTitle>
            </div>
            <span className="text-[11px] text-teal-700 font-medium">
              Conformidade Fiscal: Frete nunca vira item com NCM
            </span>
          </CardHeader>
          <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
            <div className="space-y-1 sm:col-span-1">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                Valor do Frete (R$)
              </Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={valorFrete || ''}
                onChange={(e) => setValorFrete(parseFloat(e.target.value) || 0)}
                placeholder="0,00"
                className="h-8 text-xs font-mono font-bold text-slate-800"
              />
            </div>
            <div className="sm:col-span-2 text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded border border-slate-200">
              <p>
                <strong>Regra SEFAZ:</strong> O valor do frete incide na base da NF-e de materiais e
                compõe o total da fatura, sendo transmitido no grupo{' '}
                <code>&lt;total&gt;&lt;vFrete&gt;</code> e não na lista de itens (evitando
                tributação e CFOP errôneos de produto).
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Resumo e Margem */}
        <Card className="border-teal-200 bg-teal-50/40 shadow-sm">
          <CardContent className="p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-6">
              <div>
                <span className="text-[11px] text-slate-500 uppercase">Custo Total dos Itens</span>
                <div className="text-sm font-semibold text-slate-700 font-mono">
                  {formatCurrency(custoTotal)}
                </div>
              </div>
              <div>
                <span className="text-[11px] text-slate-500 uppercase">Margem de Lucro</span>
                <div className="text-sm font-bold text-emerald-700 font-mono">
                  {formatPercent(margemPercent)}
                </div>
              </div>
            </div>

            <div className="text-right">
              <div className="text-[11px] text-slate-500 font-mono">
                Itens: {formatCurrency(totalItens)}{' '}
                {valorFrete > 0 && `+ Frete: ${formatCurrency(valorFrete)}`}
              </div>
              <span className="text-xs text-slate-600 block">Total da Fatura:</span>
              <span className="text-2xl font-extrabold text-teal-900 font-mono">
                {formatCurrency(totalFatura)}
              </span>
            </div>
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-3 pt-2">
          <Link to="/financeiro/faturas">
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
                <Save className="mr-2 h-4 w-4" /> Salvar Fatura
              </>
            )}
          </Button>
        </div>
      </form>

      {/* Modal Painel "Notas da Fatura" (Item 1) */}
      <InvoiceNotesDialog
        open={notesModalOpen}
        onOpenChange={setNotesModalOpen}
        invoice={
          id
            ? ({
                ...(currentInvoiceData || {}),
                id,
                numero,
                numero_provedor: numeroProvedor,
                tipo,
                status,
                valor: totalFatura,
                valor_produtos: valorProdutos,
                valor_servicos: valorServicos,
                valor_frete: valorFrete,
                nota_divisao: notaDivisao,
                provedor,
                observacoes,
                historico_status: currentInvoiceData?.historico_status || [],
                expand: { cliente: currentInvoiceData?.expand?.cliente },
              } as unknown as InvoiceModel)
            : null
        }
        onInvoiceUpdated={() => {
          handleConsultarSituacaoFocus()
        }}
      />

      {/* Modal de Cancelamento de Nota (Fatura Individual) */}
      <Dialog open={cancelModalOpen} onOpenChange={setCancelModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-700">
              <Ban className="h-5 w-5 text-rose-600" />
              Cancelar Nota Fiscal {numeroProvedor || numero}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Esta ação enviará o evento de cancelamento oficial para a SEFAZ / Prefeitura através
              da Focus NFe.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            {notaDivisao === 'mae' || (valorProdutos > 0 && valorServicos > 0) ? (
              <div className="p-3 bg-purple-50 border border-purple-200 rounded-md text-purple-900 space-y-1">
                <span className="font-bold flex items-center gap-1.5">
                  <Split className="h-4 w-4 text-purple-700 shrink-0" />
                  Cancelamento de Fatura Bipartida (NF-e + NFS-e):
                </span>
                <p className="text-[11px] text-purple-800 leading-relaxed">
                  Para cancelamento individual da NF-e de Materiais (prazo 24h SEFAZ) ou da NFS-e de
                  Serviços (até o 10º dia do mês seguinte na Prefeitura de SP), utilize o botão{' '}
                  <strong>Notas da Fatura</strong> no cabeçalho fiscal.
                </p>
              </div>
            ) : tipo === 'produto' || (valorProdutos > 0 && valorServicos === 0) ? (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-amber-900 space-y-1">
                <span className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                  Prazo Legal NF-e (Modelo 55 - Produtos):
                </span>
                <p className="text-[11px] text-amber-800">
                  O prazo legal padrão da SEFAZ para cancelamento de NF-e é de{' '}
                  <strong>24 horas</strong> a contar da autorização. Após esse prazo, trata-se de
                  cancelamento extemporâneo sujeito à homologação do fisco estadual.
                </p>
              </div>
            ) : (
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-md text-blue-900 space-y-1">
                <span className="font-bold flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-blue-700 shrink-0" />
                  Prazo Legal NFS-e (São Paulo / SP - Serviços):
                </span>
                <p className="text-[11px] text-blue-800">
                  Na Prefeitura de São Paulo, o cancelamento da NFS-e é permitido eletronicamente{' '}
                  <strong>até o 10º dia do mês seguinte</strong> à emissão.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                Motivo / Justificativa do Cancelamento *
              </label>
              <Input
                placeholder="Descreva o motivo com no mínimo 15 caracteres (ex: Cancelamento solicitado pelo tomador antes do envio)"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="h-9 text-xs"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>Mínimo 15 caracteres exigidos pelo Fisco</span>
                <span
                  className={
                    cancelReason.length < 15
                      ? 'text-amber-600 font-semibold'
                      : 'text-emerald-600 font-semibold'
                  }
                >
                  {cancelReason.length}/15+
                </span>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setCancelModalOpen(false)}
              disabled={canceling}
            >
              Voltar
            </Button>
            <Button
              className="bg-rose-700 hover:bg-rose-800 text-white font-semibold"
              disabled={canceling || cancelReason.trim().length < 15}
              onClick={handleConfirmCancelFocus}
            >
              {canceling ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
              ) : (
                <Ban className="h-4 w-4 mr-1.5" />
              )}
              {canceling ? 'Transmitindo Cancelamento...' : 'Confirmar Cancelamento'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Carta de Correção (CC-e) (Fatura Individual) */}
      <Dialog open={cceModalOpen} onOpenChange={setCceModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-indigo-900">
              <FileEdit className="h-5 w-5 text-indigo-700" />
              Carta de Correção Eletrônica (CC-e)
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Transmissão de evento CC-e à SEFAZ via Focus NFe para a NF-e{' '}
              {numeroProvedor || numero}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="p-3 bg-amber-50 border border-amber-200 rounded text-amber-900 text-[11px] leading-relaxed">
              <strong>Atenção aos limites legais da CC-e:</strong> A Carta de Correção NÃO pode
              alterar valores que modifiquem o imposto, dados cadastrais do tomador/emitente nem
              datas de emissão.
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">Texto da Correção *</label>
              <textarea
                className="w-full min-h-[90px] rounded-md border border-slate-300 p-2 text-xs focus:ring-1 focus:ring-indigo-500"
                placeholder="Descreva a correção detalhada (mínimo 15 e máximo 1.000 caracteres)..."
                value={cceText}
                onChange={(e) => setCceText(e.target.value)}
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>Exigência SEFAZ: entre 15 e 1.000 caracteres</span>
                <span
                  className={
                    cceText.length < 15
                      ? 'text-amber-600 font-semibold'
                      : 'text-emerald-600 font-semibold'
                  }
                >
                  {cceText.length}/1000
                </span>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setCceModalOpen(false)} disabled={sendingCce}>
              Cancelar
            </Button>
            <Button
              className="bg-indigo-700 hover:bg-indigo-800 text-white font-semibold"
              disabled={sendingCce || cceText.trim().length < 15 || cceText.trim().length > 1000}
              onClick={handleConfirmCceFocus}
            >
              {sendingCce ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
              ) : (
                <FileEdit className="h-4 w-4 mr-1.5" />
              )}
              {sendingCce ? 'Transmitindo CC-e...' : 'Transmitir CC-e'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
