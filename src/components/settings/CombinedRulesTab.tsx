import React, { useState, useEffect, useMemo } from 'react'
import {
  ShieldCheck,
  AlertTriangle,
  Clock,
  Sparkles,
  Edit2,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Calendar,
  Layers,
  Info,
  RefreshCw,
  Plus,
  Save,
  Lock,
} from 'lucide-react'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import { CombinedRuleModel, CombinedRuleStatus } from '@/types/erp'
import {
  getCombinedRules,
  updateCombinedRule,
  createCombinedRule,
  upsertCombinedRuleBySlug,
  syncCoreCombinedRules,
} from '@/services/combinedRulesService'
import { formatDate } from '@/lib/formatters'

export function CombinedRulesTab() {
  const { isAdmin } = useAuth()
  const { toast } = useToast()

  const [rules, setRules] = useState<CombinedRuleModel[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'todos' | CombinedRuleStatus>('todos')
  const [categoriaFilter, setCategoriaFilter] = useState<string>('todas')

  // Modal de edição (apenas Admin pode editar)
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<CombinedRuleModel | null>(null)
  const [isNewRule, setIsNewRule] = useState(false)
  const [saving, setSaving] = useState(false)

  // Form de edição
  const [formTitulo, setFormTitulo] = useState('')
  const [formDescricao, setFormDescricao] = useState('')
  const [formStatus, setFormStatus] = useState<CombinedRuleStatus>('ativo')
  const [formObservacao, setFormObservacao] = useState('')
  const [formCategoria, setFormCategoria] = useState('')
  const [formOrdem, setFormOrdem] = useState<number>(0)

  // Garantir as regras permanentes de forma automática e idempotente
  const ensurePermanentRules = async () => {
    try {
      // 1. Sincronizar regras centrais e novas regras fiscais/financeiras
      await syncCoreCombinedRules()

      // 2. Regras operacionais históricas mantidas
      await upsertCombinedRuleBySlug('frota-avarias-sinistros-anexos-documentos', {
        titulo:
          'Avarias e sinistros comportam anexos de documentos (BO, orçamentos, vistoria, laudos, comprovantes)',
        descricao:
          'Avarias e sinistros comportam anexos de documentos (BO, orçamentos de reparo e peças, relatórios de vistoria/perícia, laudos da seguradora e comprovantes de pagamento/indenização) com suporte a PDF, imagens e Word até 20MB por arquivo, visualização na linha do tempo da viatura (diário de bordo) e gestão na Ficha do Sinistro.',
        status: 'ativo',
        categoria: 'Frota & Veículos',
        observacao_pendente:
          'Indicador de anexos exibido no diário de bordo (VehicleTimelineView) e no Relatório de Pendências de Sinistros (SinistroPendenciasCard), com links diretos para download e visualização segura via PocketBase.',
        ordem: 21,
      })
      await upsertCombinedRuleBySlug('fluxo-completo-sinistro-camera-galeria-status', {
        titulo:
          'Fluxo de Sinistro: Registro direto via Câmera ao Vivo ou Galeria, Anexos múltiplos até 20MB e ciclo Aberta → Em análise → Resolvida',
        descricao:
          'Padronização operacional de sinistros e avarias da frota: permite registro direto no painel Frota (gestão) ou pelo condutor no Diário de Bordo Mobile Hub. O registro suporta captura fotográfica instantânea pela câmera do dispositivo OU upload da galeria, múltiplos anexos (JPG, PNG, WEBP, PDF, DOCX até 20MB) com pré-visualização, miniatura em tela cheia na Ficha de Procedimentos e exclusão restrita a gestores. O ciclo evolutivo de status segue o fluxo Aberta → Em análise (ou Em andamento/Aguardando seguro) → Resolvida/Finalizada com data de resolução, observação final e auditoria detalhada que alimenta em tempo real o painel de pendências.',
        status: 'ativo',
        categoria: 'Frota & Veículos',
        observacao_pendente:
          'Integrado em RegisterSinistroModal, SinistroProcedureModal, DiarioBordoMobileHub e SinistroPendenciasCard, respeitando rigorosamente a matriz de permissões vigente.',
        ordem: 27,
      })
      await upsertCombinedRuleBySlug('redesenho-mobile-ergonomia-propostas', {
        titulo:
          'Redesenho mobile: mudança de ergonomia apenas — estrutura, formato da proposta impressa e telas desktop preservados',
        descricao:
          'Ajuste de ergonomia mobile-first no celular (PWA): substituição de tabelas largas por cards verticais em coluna única com alvos de toque grandes (mínimo 44-48px), inputs/selects com altura confortável, steppers e botão de ação principal fixo no rodapé. A estrutura e formato atuais do sistema permanecem exatamente como estão, telas de desktop (≥1024px) permanecem intactas, a proposta impressa/PDF não é alterada e campos fiscais/NCM não poluem a visualização comercial mobile de itens.',
        status: 'ativo',
        categoria: 'Ergonomia & Mobile',
        observacao_pendente:
          'Aplicado no módulo de Propostas & Orçamentos (listagem e formulário de elaboração) com componentes utilitários reutilizáveis documentados no código para futura extensão aos demais módulos (clientes, OS, estoque, frota).',
        ordem: 22,
      })
      await upsertCombinedRuleBySlug('tela-inicial-mobile-menu-inteiro', {
        titulo:
          'Tela inicial no celular: Menu em tela cheia com botões largos, barra superior com logo oficial e sem gaveta de meia tela inicial (SUPERADA por redesenho em blocos)',
        descricao:
          'No celular (< 1024px), a primeira tela era composta por botões alfabéticos lineares. Regra original de listagem linear substituída pela v0.0.355 com organização de módulos em blocos temáticos (Administrativo, Comercial, Operacional) e hub dedicado de Diário de Bordo.',
        status: 'suspenso',
        categoria: 'Ergonomia & Mobile',
        observacao_pendente:
          'Substituída em conformidade com os desenhos à mão oficiais do usuário (v0.0.355): tela inicial reduzida e limpa com blocos expansíveis em cards e hub do Diário de Bordo.',
        ordem: 23,
      })
      await upsertCombinedRuleBySlug('redesenho-mobile-menu-blocos-v00355', {
        titulo:
          'Redesenho mobile v0.0.355: Tela inicial em blocos (Administrativo, Comercial, Operacional) e Hub Diário de Bordo',
        descricao:
          'Tela inicial do celular (<1024px) fiel aos desenhos do usuário: menos botões visíveis, sem rolagem longa. 7 itens principais na primeira tela (Dashboard, Administrativo, Comercial, Operacional, Clientes, LGPD & Privacidade, Configurações) com rodapé fixo (Assistente IA, Conclusões & Áudio, Sobre o Sistema). Blocos abrem páginas dedicadas em grade de cards (ex.: Administrativo com Fiscal, Financeiro, DP/RH e Documentos; Comercial com Propostas, Contratos, Produtos, Serviços, Tabelas de Preço, Projetos; Operacional com Veículos/Frota, Ordens de Serviço, Estoque, Fornecedores, etc.). O Diário de Bordo ganha tela hub com 4 botões grandes empilhados (Iniciar Trajeto, Registrar Chegada, Finalizar Trajeto, Abastecer). Desktop (≥1024px) 100% intocado.',
        status: 'ativo',
        categoria: 'Ergonomia & Mobile',
        observacao_pendente:
          'Desenvolvido fielmente aos 3 desenhos do usuário ("PAGINA INICIAL", "Estrutura Nova", "AJUSTE DIARIO DE BORDO"). A regra antiga de ordenação linear do menu foi superada por esta com registro automático no painel.',
        ordem: 26,
      })
      await upsertCombinedRuleBySlug('redesenho-mobile-ergonomia-ordens-servico', {
        titulo:
          'Redesenho mobile: ergonomia mobile-first no módulo de Ordens de Serviço (OS) com cards verticais e preservação de regras operacionais',
        descricao:
          'Extensão do padrão ergonômico mobile aprovado para o módulo de Ordens de Serviço (OS): na visão móvel (<1024px), substituição de tabelas horizontais por cards verticais em coluna única com alvos de toque grandes (≥44px), botão de ação principal fixo no rodapé (Nova OS / Salvar), formulário com inputs e selects de altura confortável (h-11 no mobile / evita zoom no iOS) e steppers ergonômicos de quantidade. Desktop (≥1024px) 100% intacto, layout impresso/PDF preservado com logo oficial, sem exibição fiscal/NCM em visualizações comerciais mobile, e faturamento a partir de OS estritamente somente leitura.',
        status: 'ativo',
        categoria: 'Ergonomia & Mobile',
        observacao_pendente:
          'Aplicado no módulo de Ordens de Serviço (OS) nas telas ServiceOrdersList e ServiceOrderForm, mantendo todos os fluxos de fotos ao vivo/galeria, assinaturas na tela, apontamentos, negociação de orçamentos e faturamento intactos.',
        ordem: 24,
      })
      await upsertCombinedRuleBySlug('gps-chegada-trajeto-e-ponto-leitura-fresca', {
        titulo:
          'GPS: chegada de trajeto e ponto usam leitura fresca; leitura imprecisa é recusada/avisada com botão Reobter localização',
        descricao:
          'Correção de falso positivo de divergência GPS na chegada de trajeto e apontamento de ponto: o sistema nunca reaproveita posição em cache da sessão, exigindo leitura fresca com precisão ≤ 50m (coleta contínua de até 10-15s para estabilização de satélites). Caso a leitura permaneça imprecisa (> 50m), é exibido aviso claro de precisão insuficiente e um botão grande (48px+) para reobter a localização sem limpar campos digitados, permitindo registrar apenas com leitura válida ou confirmação explícita do usuário. A checagem de 500m na saída e o modal de 5 motivos com campo OUTRO livre permanecem inalterados, com isenção total para veículo Particular.',
        status: 'ativo',
        categoria: 'Frota & Veículos',
        observacao_pendente:
          'Implementado no geolocationService (getFreshPosition), VehicleUsageLogDialog e timeClockService, eliminando divergências falsas causadas por cache de GPS do navegador/PWA.',
        ordem: 25,
      })
      await upsertCombinedRuleBySlug('fornecedores-layout-mobile-2col-tipo-fornecimento-livre', {
        titulo:
          'Módulo Fornecedores: layout mobile em 2 colunas, Tipo de Fornecimento livre no rodapé do cartão',
        descricao:
          'No módulo Fornecedores (acessado via celular/bloco Operacional): 1) Layout mobile reorganizado em grade de 2 colunas com cartões escuros amplos (alvos >=48px, sem transbordo horizontal); 2) Rodapé de cada cartão exibe o Tipo de Fornecimento do fornecedor (ou "Tipo não informado" se vazio), em substituição ao contato/telefone anterior; 3) O campo no formulário e detalhes passa a ser denominado "TIPO DE FORNECIMENTO" e configurado como digitação livre (texto aberto), permitindo descrever fabricantes e produtos atendidos (ex.: Lâmpadas LED, reatores, luminárias). Desktop (>=1024px) permanece em formato tabular.',
        status: 'ativo',
        categoria: 'Ergonomia & Mobile',
        observacao_pendente:
          'Ativo em SuppliersList.tsx (grade grid-cols-2 no celular, rodapé com tipo de fornecimento, rótulo Tipo de Fornecimento e input de texto livre) e migração 1741500121.',
        ordem: 34,
      })
    } catch (err) {
      console.warn('Erro ao sincronizar regras permanentes:', err)
    }
  }

  const loadData = async () => {
    setLoading(true)
    try {
      await ensurePermanentRules()
      const data = await getCombinedRules()
      setRules(data)
    } catch (error) {
      toast({
        title: 'Erro ao carregar combinados',
        description: 'Não foi possível carregar as regras e combinados do sistema.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Lista de categorias únicas para filtro
  const categorias = useMemo(() => {
    const set = new Set<string>()
    rules.forEach((r) => {
      if (r.categoria) set.add(r.categoria)
    })
    return Array.from(set).sort()
  }, [rules])

  // Contagens por status
  const counts = useMemo(() => {
    const total = rules.length
    const ativos = rules.filter((r) => r.status === 'ativo').length
    const provisorios = rules.filter((r) => r.status === 'provisorio').length
    const suspensos = rules.filter((r) => r.status === 'suspenso').length
    return { total, ativos, provisorios, suspensos }
  }, [rules])

  // Regras filtradas
  const filteredRules = useMemo(() => {
    return rules.filter((r) => {
      if (statusFilter !== 'todos' && r.status !== statusFilter) return false
      if (categoriaFilter !== 'todas' && r.categoria !== categoriaFilter) return false
      if (search.trim()) {
        const q = search.toLowerCase()
        const matchTitulo = r.titulo.toLowerCase().includes(q)
        const matchDesc = r.descricao.toLowerCase().includes(q)
        const matchObs = (r.observacao_pendente || '').toLowerCase().includes(q)
        const matchCat = (r.categoria || '').toLowerCase().includes(q)
        if (!matchTitulo && !matchDesc && !matchObs && !matchCat) return false
      }
      return true
    })
  }, [rules, statusFilter, categoriaFilter, search])

  const handleOpenEdit = (rule: CombinedRuleModel) => {
    if (!isAdmin) {
      toast({
        title: 'Acesso restrito',
        description: 'Apenas o Administrador pode editar status ou observações dos combinados.',
        variant: 'destructive',
      })
      return
    }
    setEditingRule(rule)
    setIsNewRule(false)
    setFormTitulo(rule.titulo)
    setFormDescricao(rule.descricao)
    setFormStatus(rule.status)
    setFormObservacao(rule.observacao_pendente || '')
    setFormCategoria(rule.categoria || 'Geral')
    setFormOrdem(rule.ordem || 0)
    setEditModalOpen(true)
  }

  const handleOpenCreate = () => {
    if (!isAdmin) {
      toast({
        title: 'Acesso restrito',
        description: 'Apenas o Administrador pode cadastrar novos combinados.',
        variant: 'destructive',
      })
      return
    }
    setEditingRule(null)
    setIsNewRule(true)
    setFormTitulo('')
    setFormDescricao('')
    setFormStatus('ativo')
    setFormObservacao('')
    setFormCategoria('Geral')
    setFormOrdem(rules.length + 1)
    setEditModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formTitulo.trim() || !formDescricao.trim()) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Preencha o título e a descrição legível do combinado.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      if (isNewRule) {
        await createCombinedRule({
          titulo: formTitulo.trim(),
          descricao: formDescricao.trim(),
          status: formStatus,
          observacao_pendente: formObservacao.trim() || undefined,
          categoria: formCategoria.trim() || undefined,
          ordem: Number(formOrdem) || rules.length + 1,
        })
        toast({
          title: 'Combinado registrado',
          description: 'A nova regra foi cadastrada com sucesso e está visível no painel.',
        })
      } else if (editingRule) {
        await updateCombinedRule(editingRule.id, {
          titulo: formTitulo.trim(),
          descricao: formDescricao.trim(),
          status: formStatus,
          observacao_pendente: formObservacao.trim() || undefined,
          categoria: formCategoria.trim() || undefined,
          ordem: Number(formOrdem) || editingRule.ordem,
        })
        toast({
          title: 'Combinado atualizado',
          description: 'O status e as observações foram atualizados com sucesso.',
        })
      }
      setEditModalOpen(false)
      loadData()
    } catch (error: any) {
      toast({
        title: 'Erro ao salvar',
        description: error?.message || 'Não foi possível salvar o combinado.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const renderStatusBadge = (status: CombinedRuleStatus) => {
    switch (status) {
      case 'ativo':
        return (
          <Badge className="bg-emerald-500 hover:bg-emerald-600 text-white border-none text-[11px] font-semibold gap-1 px-2.5 py-0.5 shadow-xs">
            <CheckCircle2 className="h-3 w-3" />
            ATIVO
          </Badge>
        )
      case 'provisorio':
        return (
          <Badge className="bg-amber-500 hover:bg-amber-600 text-white border-none text-[11px] font-semibold gap-1 px-2.5 py-0.5 shadow-xs">
            <AlertCircle className="h-3 w-3" />
            PROVISÓRIO
          </Badge>
        )
      case 'suspenso':
        return (
          <Badge className="bg-rose-600 hover:bg-rose-700 text-white border-none text-[11px] font-semibold gap-1 px-2.5 py-0.5 shadow-xs">
            <XCircle className="h-3 w-3" />
            SUSPENSO
          </Badge>
        )
      default:
        return null
    }
  }

  return (
    <div className="space-y-6">
      {/* AVISO DESTACADO PERMANENTE — REGRA DO USUÁRIO ITEM 2 */}
      <div className="relative overflow-hidden rounded-xl border-2 border-amber-300 bg-gradient-to-r from-amber-50 via-amber-100/70 to-yellow-50 p-4 sm:p-5 shadow-sm">
        <div className="flex items-start gap-3 sm:gap-4">
          <div className="rounded-xl bg-amber-500/20 p-2 text-amber-800 shrink-0 border border-amber-400/40">
            <Sparkles className="h-6 w-6 text-amber-700 animate-pulse" />
          </div>
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded-md bg-amber-200 text-amber-900 border border-amber-300">
                Regra Permanente do Usuário
              </span>
              <span className="text-xs text-amber-900/70 font-medium">
                Governança &amp; Alimentação Contínua
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-bold text-amber-950 leading-snug">
              &ldquo;A cada alteração ou nova regra combinada, o painel deve ser realimentado
              AUTOMATICAMENTE — sem necessidade de perguntar ao usuário.&rdquo;
            </h3>
            <p className="text-xs sm:text-sm text-amber-900/90 leading-relaxed pt-0.5">
              Este painel não é uma lista estática. Ele registra de forma permanente todos os
              acordos, diretrizes operacionais e decisões fiscais ou de negócios combinadas com o
              usuário. A cada nova regra ou ajuste acordado, o sistema atualiza este repositório
              imediatamente como parte integrante de cada entrega.
            </p>
          </div>
        </div>
      </div>

      {/* CABEÇALHO DO PAINEL COM METAS E AÇÕES */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardHeader className="pb-4 border-b border-slate-100">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-teal-600" />
                Painel de Combinados &amp; Regras de Negócio
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 mt-1">
                Visualização oficial de todos os acordos, status operacional e pendências
                associadas.
              </CardDescription>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={loadData}
                disabled={loading}
                className="h-8 text-xs gap-1.5 border-slate-300 text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-teal-600' : ''}`}
                />
                Atualizar
              </Button>

              {isAdmin && (
                <Button
                  type="button"
                  size="sm"
                  onClick={handleOpenCreate}
                  className="h-8 text-xs bg-teal-700 hover:bg-teal-800 text-white gap-1.5 shadow-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Novo Combinado
                </Button>
              )}
            </div>
          </div>

          {/* CARDS RESUMO / CONTADORES */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
            <button
              type="button"
              onClick={() => setStatusFilter('todos')}
              className={`p-3 rounded-xl border text-left transition-all ${
                statusFilter === 'todos'
                  ? 'border-teal-500 bg-teal-50/70 shadow-xs ring-1 ring-teal-500'
                  : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/60'
              }`}
            >
              <div className="text-[11px] font-medium text-slate-600">Total de Combinados</div>
              <div className="text-xl font-bold text-slate-900 mt-0.5">{counts.total}</div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('ativo')}
              className={`p-3 rounded-xl border text-left transition-all ${
                statusFilter === 'ativo'
                  ? 'border-emerald-500 bg-emerald-50/70 shadow-xs ring-1 ring-emerald-500'
                  : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/60'
              }`}
            >
              <div className="text-[11px] font-medium text-emerald-800 flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Ativos
              </div>
              <div className="text-xl font-bold text-emerald-900 mt-0.5">{counts.ativos}</div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('provisorio')}
              className={`p-3 rounded-xl border text-left transition-all ${
                statusFilter === 'provisorio'
                  ? 'border-amber-500 bg-amber-50/70 shadow-xs ring-1 ring-amber-500'
                  : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/60'
              }`}
            >
              <div className="text-[11px] font-medium text-amber-800 flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                Provisórios
              </div>
              <div className="text-xl font-bold text-amber-900 mt-0.5">{counts.provisorios}</div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('suspenso')}
              className={`p-3 rounded-xl border text-left transition-all ${
                statusFilter === 'suspenso'
                  ? 'border-rose-500 bg-rose-50/70 shadow-xs ring-1 ring-rose-500'
                  : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/60'
              }`}
            >
              <div className="text-[11px] font-medium text-rose-800 flex items-center gap-1.5">
                <XCircle className="h-3.5 w-3.5 text-rose-600" />
                Suspensos / Contingência
              </div>
              <div className="text-xl font-bold text-rose-900 mt-0.5">{counts.suspensos}</div>
            </button>
          </div>
        </CardHeader>

        {/* BARRA DE FILTROS & BUSCA */}
        <CardContent className="pt-4 pb-2 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
            <div className="relative flex-1">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="Buscar por título, texto da regra, categoria ou pendência..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-9 text-xs bg-slate-50/50 border-slate-300"
              />
            </div>

            <div className="flex gap-2 items-center">
              <div className="w-40 shrink-0">
                <Select value={categoriaFilter} onValueChange={(val) => setCategoriaFilter(val)}>
                  <SelectTrigger className="h-9 text-xs border-slate-300 bg-slate-50/50">
                    <Layers className="h-3.5 w-3.5 mr-1.5 text-slate-500" />
                    <SelectValue placeholder="Categoria" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todas">Todas as categorias</SelectItem>
                    {categorias.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="w-36 shrink-0">
                <Select value={statusFilter} onValueChange={(val: any) => setStatusFilter(val)}>
                  <SelectTrigger className="h-9 text-xs border-slate-300 bg-slate-50/50">
                    <Filter className="h-3.5 w-3.5 mr-1.5 text-slate-500" />
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos status</SelectItem>
                    <SelectItem value="ativo">Ativo</SelectItem>
                    <SelectItem value="provisorio">Provisório</SelectItem>
                    <SelectItem value="suspenso">Suspenso</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {(search || statusFilter !== 'todos' || categoriaFilter !== 'todas') && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch('')
                    setStatusFilter('todos')
                    setCategoriaFilter('todas')
                  }}
                  className="h-9 text-xs text-slate-500 hover:text-slate-800"
                >
                  Limpar
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* LISTAGEM DOS COMBINADOS */}
      {loading ? (
        <div className="p-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
          <RefreshCw className="h-6 w-6 animate-spin text-teal-600" />
          <span>Carregando combinados e regras acordadas...</span>
        </div>
      ) : filteredRules.length === 0 ? (
        <Card className="border-dashed border-slate-300 p-8 text-center bg-slate-50/50">
          <Info className="h-8 w-8 text-slate-400 mx-auto mb-2" />
          <h4 className="text-sm font-semibold text-slate-800">Nenhum combinado encontrado</h4>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Não há regras ou acordos correspondentes aos filtros selecionados.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredRules.map((rule, idx) => {
            const isSuspenso = rule.status === 'suspenso'
            const isProvisorio = rule.status === 'provisorio'

            return (
              <Card
                key={rule.id}
                className={`border transition-all shadow-xs hover:shadow-sm ${
                  isSuspenso
                    ? 'border-rose-200 bg-rose-50/30'
                    : isProvisorio
                      ? 'border-amber-200 bg-amber-50/20'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <CardContent className="p-4 sm:p-5">
                  <div className="flex flex-col gap-3">
                    {/* Linha superior: Ordem, Categoria, Título e Badge de Status */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 flex-1 min-w-0">
                        <span className="shrink-0 flex items-center justify-center h-6 w-6 rounded-full bg-slate-100 text-slate-700 text-xs font-mono font-bold border border-slate-200 mt-0.5">
                          {rule.ordem ?? idx + 1}
                        </span>

                        <div className="space-y-1 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            {rule.categoria && (
                              <Badge
                                variant="outline"
                                className="text-[10px] uppercase font-bold tracking-wider px-2 py-0 border-slate-300 bg-slate-50 text-slate-700"
                              >
                                {rule.categoria}
                              </Badge>
                            )}
                            <h4 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                              {rule.titulo}
                            </h4>
                          </div>

                          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed pt-1">
                            {rule.descricao}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 sm:self-start shrink-0 pt-1 sm:pt-0">
                        {renderStatusBadge(rule.status)}
                        {isAdmin && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenEdit(rule)}
                            className="h-7 w-7 p-0 text-slate-400 hover:text-slate-800 hover:bg-slate-100"
                            title="Editar status ou observação (Admin)"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Bloco de Observação / Pendência associada quando houver */}
                    {rule.observacao_pendente && (
                      <div
                        className={`mt-1 p-3 rounded-lg border text-xs leading-relaxed flex items-start gap-2.5 ${
                          isSuspenso
                            ? 'bg-rose-100/70 border-rose-300 text-rose-950'
                            : isProvisorio
                              ? 'bg-amber-100/60 border-amber-300 text-amber-950'
                              : 'bg-slate-100/80 border-slate-200 text-slate-800'
                        }`}
                      >
                        {isSuspenso ? (
                          <AlertTriangle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" />
                        ) : isProvisorio ? (
                          <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                        ) : (
                          <Info className="h-4 w-4 text-slate-600 shrink-0 mt-0.5" />
                        )}
                        <div className="flex-1 min-w-0">
                          <span className="font-semibold block text-[11px] uppercase tracking-wide">
                            {isSuspenso
                              ? 'Contingência / Decisão Pendente:'
                              : isProvisorio
                                ? 'Pendência Associada / Roadmap:'
                                : 'Observação Operacional:'}
                          </span>
                          <span className="mt-0.5 block">{rule.observacao_pendente}</span>
                        </div>
                      </div>
                    )}

                    {/* Rodapé do Card: Datas de Registro e Última Atualização */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 font-mono">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="h-3 w-3 text-slate-400" />
                        <span>
                          Registrado:{' '}
                          {rule.data_registro ? formatDate(rule.data_registro) : 'Original'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3 w-3 text-slate-400" />
                        <span>
                          Última atualização:{' '}
                          {rule.data_ultima_atualizacao
                            ? formatDate(rule.data_ultima_atualizacao)
                            : formatDate(rule.updated)}
                        </span>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* MODAL DE EDIÇÃO / CRIAÇÃO — RESTRITO A ADMIN (O USUÁRIO É O DONO DAS REGRAS) */}
      <Dialog open={editModalOpen} onOpenChange={setEditModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Lock className="h-4 w-4 text-teal-600" />
              {isNewRule ? 'Cadastrar Novo Combinado' : 'Editar Combinado & Regra'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {isAdmin
                ? 'Você possui permissão de Administrador para atualizar o status e observações deste combinado.'
                : 'Apenas Administradores podem alterar os combinados oficiais.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Título do Acordo *</Label>
              <Input
                value={formTitulo}
                onChange={(e) => setFormTitulo(e.target.value)}
                required
                placeholder="Ex: Faturamento a partir de OS é somente leitura"
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5 sm:col-span-1">
                <Label className="text-xs font-semibold text-slate-700">Status *</Label>
                <Select
                  value={formStatus}
                  onValueChange={(val: CombinedRuleStatus) => setFormStatus(val)}
                >
                  <SelectTrigger className="h-9 text-xs font-semibold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ativo" className="text-emerald-700 font-semibold">
                      ATIVO
                    </SelectItem>
                    <SelectItem value="provisorio" className="text-amber-700 font-semibold">
                      PROVISÓRIO
                    </SelectItem>
                    <SelectItem value="suspenso" className="text-rose-700 font-semibold">
                      SUSPENSO
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 sm:col-span-1">
                <Label className="text-xs font-semibold text-slate-700">Categoria</Label>
                <Input
                  value={formCategoria}
                  onChange={(e) => setFormCategoria(e.target.value)}
                  placeholder="Ex: Fiscal, Estoque, etc."
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-1">
                <Label className="text-xs font-semibold text-slate-700">Ordem Exibição</Label>
                <Input
                  type="number"
                  value={formOrdem}
                  onChange={(e) => setFormOrdem(Number(e.target.value))}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Descrição Legível da Regra *
              </Label>
              <Textarea
                value={formDescricao}
                onChange={(e) => setFormDescricao(e.target.value)}
                required
                rows={3}
                placeholder="Explicação clara do funcionamento acordado..."
                className="text-xs leading-relaxed"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Observação / Pendência Associada
              </Label>
              <Textarea
                value={formObservacao}
                onChange={(e) => setFormObservacao(e.target.value)}
                rows={2}
                placeholder="Ex: Opções de contingência pendentes de decisão do usuário..."
                className="text-xs leading-relaxed"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEditModalOpen(false)}
                disabled={saving}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={saving}
                className="text-xs bg-teal-700 hover:bg-teal-800 text-white gap-1.5"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Salvando...' : 'Salvar Alterações'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
