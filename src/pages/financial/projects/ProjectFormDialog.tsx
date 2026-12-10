import React, { useState, useEffect, useRef } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  ProjectModel,
  ProjectStatus,
  CustomerModel,
  ProposalModel,
  ServiceOrderModel,
  UserModel,
} from '@/types/erp'
import { createProject, updateProject } from '@/services/projectCostService'
import pb from '@/lib/pocketbase/client'
import { calcularCustoEstimadoDeProposta, CustoEstimadoResult } from '@/lib/custoEstimadoObra'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import { Building2, Loader2, Calendar, DollarSign, UserCheck, FileText, Wrench } from 'lucide-react'
import { CustomerPickerInline } from '@/components/customers/CustomerPickerInline'
import { ClientAddressSelector } from '@/components/customers/ClientAddressSelector'

interface ProjectFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectToEdit?: ProjectModel | null
  onSaved: (project: ProjectModel) => void
}

export function ProjectFormDialog({
  open,
  onOpenChange,
  projectToEdit,
  onSaved,
}: ProjectFormDialogProps) {
  const { user } = useAuth()
  const { toast } = useToast()

  const [saving, setSaving] = useState(false)
  const [nome, setNome] = useState('')
  const [codigo, setCodigo] = useState('')
  const [descricao, setDescricao] = useState('')
  const [cliente, setCliente] = useState('')
  const [enderecoExecucao, setEnderecoExecucao] = useState('')
  const [status, setStatus] = useState<ProjectStatus>('planejamento')
  const [dataInicioPrevista, setDataInicioPrevista] = useState('')
  const [dataFimPrevista, setDataFimPrevista] = useState('')
  const [dataInicioReal, setDataInicioReal] = useState('')
  const [dataFimReal, setDataFimReal] = useState('')
  const [orcamentoPrevisto, setOrcamentoPrevisto] = useState<number | ''>('')
  const [valorContratado, setValorContratado] = useState<number | ''>('')
  const [propostaId, setPropostaId] = useState('')
  const [ordemServicoId, setOrdemServicoId] = useState('')
  const [responsavelId, setResponsavelId] = useState('')
  const [observacoes, setObservacoes] = useState('')

  // Custo estimado automático (snapshot do markup vigente NO MOMENTO da criação).
  // Preenchido ao vincular uma proposta com orçamento de origem; é SNAPSHOT:
  // depois de criada a obra, mudar markup na precificação NÃO altera o custo.
  const [custoEstimadoAuto, setCustoEstimadoAuto] = useState<CustoEstimadoResult | null>(null)
  const orcamentoPrevistoManualRef = useRef(false)
  const pedidoCustoEstimadoRef = useRef(0)

  // Listas para seleção
  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [proposals, setProposals] = useState<ProposalModel[]>([])
  const [serviceOrders, setServiceOrders] = useState<ServiceOrderModel[]>([])
  const [users, setUsers] = useState<UserModel[]>([])

  useEffect(() => {
    if (!open) return

    const loadOptions = async () => {
      // Cada lista carrega de forma independente: um erro em proposta/OS/usuário
      // NÃO pode deixar o dropdown de clientes vazio (defeito relatado pelo
      // usuário — o combobox abria sem nenhuma opção).
      const [custSettled, propSettled, osSettled, userSettled] = await Promise.allSettled([
        pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
        pb.collection('proposals').getList<ProposalModel>(1, 50, {
          sort: '-created',
          filter: 'status != "Descartada"',
        }),
        pb.collection('service_orders').getList<ServiceOrderModel>(1, 50, {
          sort: '-created',
          filter: 'status != "Cancelada"',
        }),
        pb.collection('users').getFullList<UserModel>({ sort: 'name' }),
      ])

      if (custSettled.status === 'fulfilled') {
        setCustomers(custSettled.value)
      } else {
        console.warn('Erro ao carregar clientes do projeto:', custSettled.reason)
        toast({
          title: 'Erro ao carregar clientes',
          description: 'A lista de clientes não carregou. Feche e reabra o formulário.',
          variant: 'destructive',
        })
      }
      if (propSettled.status === 'fulfilled') setProposals(propSettled.value.items)
      else console.warn('Erro ao carregar propostas do projeto:', propSettled.reason)
      if (osSettled.status === 'fulfilled') setServiceOrders(osSettled.value.items)
      else console.warn('Erro ao carregar OS do projeto:', osSettled.reason)
      if (userSettled.status === 'fulfilled') setUsers(userSettled.value)
      else console.warn('Erro ao carregar usuários do projeto:', userSettled.reason)
    }
    loadOptions()

    if (projectToEdit) {
      setNome(projectToEdit.nome || '')
      setCodigo(projectToEdit.codigo || '')
      setDescricao(projectToEdit.descricao || '')
      setCliente(projectToEdit.cliente || '')
      setEnderecoExecucao((projectToEdit as any).endereco_execucao || '')
      setStatus(projectToEdit.status || 'planejamento')
      setDataInicioPrevista(
        projectToEdit.data_inicio_prevista ? projectToEdit.data_inicio_prevista.slice(0, 10) : '',
      )
      setDataFimPrevista(
        projectToEdit.data_fim_prevista ? projectToEdit.data_fim_prevista.slice(0, 10) : '',
      )
      setDataInicioReal(
        projectToEdit.data_inicio_real ? projectToEdit.data_inicio_real.slice(0, 10) : '',
      )
      setDataFimReal(projectToEdit.data_fim_real ? projectToEdit.data_fim_real.slice(0, 10) : '')
      setOrcamentoPrevisto(projectToEdit.orcamento_previsto ?? '')
      setValorContratado(projectToEdit.valor_contratado ?? '')
      setPropostaId(projectToEdit.proposta || '')
      setOrdemServicoId(projectToEdit.ordem_servico || '')
      setResponsavelId(projectToEdit.responsavel || '')
      setObservacoes(projectToEdit.observacoes || '')
    } else {
      setNome('')
      setCodigo('')
      setDescricao('')
      setCliente('')
      setEnderecoExecucao('')
      setStatus('planejamento')
      setDataInicioPrevista(new Date().toISOString().slice(0, 10))
      setDataFimPrevista('')
      setDataInicioReal('')
      setDataFimReal('')
      setOrcamentoPrevisto('')
      setValorContratado('')
      setPropostaId('')
      setOrdemServicoId('')
      setResponsavelId(user?.id || '')
      setObservacoes('')
      setCustoEstimadoAuto(null)
      orcamentoPrevistoManualRef.current = false
      pedidoCustoEstimadoRef.current = 0
    }
  }, [open, projectToEdit, user])

  // Ao selecionar uma proposta, auto-preencher cliente e valor contratado se vazios
  const handleSelectProposal = (selectedId: string) => {
    setPropostaId(selectedId)
    setCustoEstimadoAuto(null)
    if (!selectedId) return
    const matched = proposals.find((p) => p.id === selectedId)
    if (matched) {
      if (!cliente && matched.cliente) {
        setCliente(matched.cliente)
        if (matched.endereco_execucao) setEnderecoExecucao(matched.endereco_execucao)
      }
      if (valorContratado === '' && matched.valor) setValorContratado(matched.valor)
      if (!nome && matched.descricao) setNome(matched.descricao)
    }

    // Custo estimado automático: Σ (total do item ÷ markup vigente da precificação).
    // Nunca trava o salvamento; só pré-preenche quando o campo não foi digitado.
    const pedido = ++pedidoCustoEstimadoRef.current
    calcularCustoEstimadoDeProposta(selectedId)
      .then((res) => {
        if (pedido !== pedidoCustoEstimadoRef.current || !res) return
        setCustoEstimadoAuto(res)
        // Sobrescreve sem risco: só roda quando o campo NÃO foi digitado à mão
        // (valor atual, se existir, é auto-preenchimento de proposta anterior).
        if (!orcamentoPrevistoManualRef.current) {
          setOrcamentoPrevisto(res.custoTotal)
        }
      })
      .catch((err) => console.warn('Erro ao calcular custo estimado da proposta:', err))
  }

  // Ao selecionar OS, auto-preencher cliente
  const handleSelectServiceOrder = (selectedId: string) => {
    setOrdemServicoId(selectedId)
    if (!selectedId) return
    const matched = serviceOrders.find((os) => os.id === selectedId)
    if (matched) {
      if (!cliente && matched.cliente) {
        setCliente(matched.cliente)
        if ((matched as any).endereco_execucao)
          setEnderecoExecucao((matched as any).endereco_execucao)
      }
      if (!nome && matched.descricao) setNome(matched.descricao)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!nome.trim()) {
      toast({
        title: 'Nome do Projeto Obrigatório',
        description: 'Informe um nome descritivo para o projeto ou obra.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      const payload: Partial<ProjectModel> = {
        nome: nome.trim(),
        codigo: codigo.trim() || undefined,
        descricao: descricao.trim(),
        cliente: cliente || undefined,
        endereco_execucao: enderecoExecucao || undefined,
        status,
        data_inicio_prevista: dataInicioPrevista || undefined,
        data_fim_prevista: dataFimPrevista || undefined,
        data_inicio_real: dataInicioReal || undefined,
        data_fim_real: dataFimReal || undefined,
        orcamento_previsto: orcamentoPrevisto === '' ? 0 : Number(orcamentoPrevisto),
        valor_contratado: valorContratado === '' ? 0 : Number(valorContratado),
        proposta: propostaId || undefined,
        ordem_servico: ordemServicoId || undefined,
        responsavel: responsavelId || undefined,
        observacoes: observacoes.trim(),
      }

      // Snapshot do custo estimado no momento da CRIAÇÃO: desdobramento por
      // produtos e serviços conforme markups vigentes. Só entra quando o valor
      // não foi digitado manualmente. Em EDIÇÃO não recalcula (snapshot).
      if (!projectToEdit && custoEstimadoAuto && !orcamentoPrevistoManualRef.current) {
        payload.orcamento_materiais_previsto = custoEstimadoAuto.custoProdutos
        payload.orcamento_mo_previsto = custoEstimadoAuto.custoServicos
        payload.orcamento_previsto = custoEstimadoAuto.custoTotal
      }

      let saved: ProjectModel
      if (projectToEdit) {
        saved = await updateProject(projectToEdit.id, payload)
        toast({ title: 'Projeto atualizado com sucesso!' })
      } else {
        saved = await createProject(payload, user?.id)
        toast({ title: 'Projeto criado com sucesso!' })
      }

      onSaved(saved)
      onOpenChange(false)
    } catch (err: any) {
      console.error('Erro ao salvar projeto:', err)
      toast({
        title: 'Erro ao salvar projeto',
        description: err?.message || 'Verifique os campos e tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-teal-50 text-teal-700 rounded-lg">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">
                {projectToEdit ? 'Editar Projeto / Obra' : 'Novo Projeto / Obra'}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Defina o escopo, orçamento de expectativa de custo e valor contratado do projeto.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2 text-xs">
          {/* Identificação Principal */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="font-semibold text-slate-700">Nome do Projeto / Obra *</label>
              <Input
                placeholder="Ex.: Instalação CFTV Condomínio Solar das Flores"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                className="h-9 text-xs"
                required
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Código / ID</label>
              <Input
                placeholder="Auto (ex.: PRJ-001)"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Cliente</label>
              {/* CustomerPickerInline DIRETO (sem portal): o caminho desktop do
                  CustomerCombobox abre a lista via createPortal fora do DialogContent,
                  e o RemoveScroll + FocusScope do Dialog Radix congelam rolagem e
                  digitação da modal inteira (print do usuário: dropdown com 57
                  clientes capturando o toque da tela). O picker inline vive no fluxo
                  DOM do formulário, sem portal e sem conflito de foco, e funciona
                  igual em celular e desktop dentro desta modal. O CustomerCombobox
                  compartilhado fica INTOCADO para as outras telas. */}
              <CustomerPickerInline
                customers={customers}
                value={cliente}
                onChange={(val) => {
                  setCliente(val)
                  setEnderecoExecucao('')
                }}
                placeholder="Selecione o Cliente (opcional)..."
                clearLabel="Nenhum cliente"
              />
            </div>

            {/* SELETOR DE UNIDADE / ENDEREÇO DA OBRA */}
            <div className="sm:col-span-2">
              <ClientAddressSelector
                clienteId={cliente}
                value={enderecoExecucao}
                onChange={(addressId) => setEnderecoExecucao(addressId)}
                helperText="Quando o cliente tem mais de uma unidade/obra, selecione aqui para constar no documento impresso."
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Status do Projeto *</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
              >
                <option value="planejamento">Planejamento</option>
                <option value="em_andamento">Em Andamento</option>
                <option value="concluido">Concluído (recebe apontamentos de garantia)</option>
                <option value="cancelado">Cancelado</option>
              </select>
            </div>
          </div>

          {/* Vínculos Opcionais com Proposta e Ordem de Serviço */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-teal-600" />
                Vínculo com Propostas &amp; Ordens de Serviço
              </span>
              <span className="text-[10px] text-slate-400">Opcional</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-slate-600 font-medium">Proposta Comercial Vinculada</label>
                <select
                  value={propostaId}
                  onChange={(e) => handleSelectProposal(e.target.value)}
                  className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                >
                  <option value="">Nenhuma proposta vinculada</option>
                  {proposals.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.numero} - {p.descricao || 'Sem descrição'} (R${' '}
                      {(p.valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-slate-600 font-medium">
                  Ordem de Serviço (OS) Vinculada
                </label>
                <select
                  value={ordemServicoId}
                  onChange={(e) => handleSelectServiceOrder(e.target.value)}
                  className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                >
                  <option value="">Nenhuma OS vinculada</option>
                  {serviceOrders.map((os) => (
                    <option key={os.id} value={os.id}>
                      OS #{os.numero} - {os.descricao || 'Sem descrição'}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Valores Financeiros: Expectativa (Orçamento Previsto) vs Receita Contratada */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 flex items-center gap-1">
                <DollarSign className="h-3.5 w-3.5 text-amber-600" />
                Orçamento de Custo Previsto (Expectativa R$)
              </label>
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="0,00"
                value={orcamentoPrevisto}
                onChange={(e) => {
                  // Digitação manual vence: trava o auto-preenchimento e o
                  // snapshot automático do custo estimado.
                  orcamentoPrevistoManualRef.current = true
                  setOrcamentoPrevisto(e.target.value === '' ? '' : Number(e.target.value))
                }}
                className="h-9 text-xs font-mono font-bold"
              />
              <span className="text-[10px] text-slate-400">
                Teto de gastos esperado para materiais, frete e mão de obra.
              </span>
              {custoEstimadoAuto && (
                <span className="block text-[10px] text-teal-700">
                  Calculado da proposta vinculada: materiais{' '}
                  {custoEstimadoAuto.custoProdutos.toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  })}{' '}
                  + mão de obra{' '}
                  {custoEstimadoAuto.custoServicos.toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  })}
                  {custoEstimadoAuto.itensSemMarkup > 0
                    ? ` (${custoEstimadoAuto.itensSemMarkup} sem markup entraram pelo próprio valor)`
                    : ''}
                  .
                </span>
              )}
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700 flex items-center gap-1">
                <DollarSign className="h-3.5 w-3.5 text-emerald-600" />
                Valor Contratado / Receita Total (R$)
              </label>
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="0,00"
                value={valorContratado}
                onChange={(e) =>
                  setValorContratado(e.target.value === '' ? '' : Number(e.target.value))
                }
                className="h-9 text-xs font-mono font-bold"
              />
              <span className="text-[10px] text-slate-400">
                Preço cobrado do cliente para cálculo de margem e resultado individual.
              </span>
            </div>
          </div>

          {/* Prazos Previstos e Reais */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md space-y-2">
              <span className="font-medium text-slate-700 text-[11px] flex items-center gap-1">
                <Calendar className="h-3 w-3 text-slate-500" /> Prazos Previstos
              </span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-500">Início Previsto</label>
                  <Input
                    type="date"
                    value={dataInicioPrevista}
                    onChange={(e) => setDataInicioPrevista(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-500">Término Previsto</label>
                  <Input
                    type="date"
                    value={dataFimPrevista}
                    onChange={(e) => setDataFimPrevista(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md space-y-2">
              <span className="font-medium text-slate-700 text-[11px] flex items-center gap-1">
                <Calendar className="h-3 w-3 text-slate-500" /> Execução Real
              </span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-500">Início Real</label>
                  <Input
                    type="date"
                    value={dataInicioReal}
                    onChange={(e) => setDataInicioReal(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-500">Término Real</label>
                  <Input
                    type="date"
                    value={dataFimReal}
                    onChange={(e) => setDataFimReal(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Responsável & Observações */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">
                Responsável / Gestor do Projeto
              </label>
              <select
                value={responsavelId}
                onChange={(e) => setResponsavelId(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
              >
                <option value="">Selecione o gestor...</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name || u.email}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Descrição Sintética</label>
              <Input
                placeholder="Breve descrição dos objetivos ou escopo"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-semibold text-slate-700">
              Observações &amp; Condições Gerais
            </label>
            <textarea
              rows={2}
              placeholder="Anotações internas, premissas de custo, escopo de atendimento em garantia etc."
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white p-2.5 text-xs"
            />
          </div>

          <DialogFooter className="pt-2 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="bg-teal-700 hover:bg-teal-800 text-white font-medium"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
              {projectToEdit ? 'Salvar Alterações' : 'Criar Projeto'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
