import React, { useState } from 'react'
import pb from '@/lib/pocketbase/client'
import {
  EmployeeModel,
  EmployeeItemModel,
  EmployeeItemCategoria,
  ToolEntregaTipo,
  ToolMotivoReposicao,
} from '@/types/erp'
import { formatDate, formatCurrency } from '@/lib/formatters'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import {
  Shield,
  Wrench,
  Shirt,
  Calendar,
  AlertTriangle,
  CheckCircle,
  Plus,
  Trash2,
  FileCheck,
  Clock,
  DollarSign,
} from 'lucide-react'

interface EmployeeItemsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  employee: EmployeeModel | null
  mode: 'epi' | 'tools_uniforms'
  canManage: boolean
  isSelfEmployee: boolean
  items: EmployeeItemModel[]
  onItemUpdated: () => void
}

export const EmployeeItemsDialog: React.FC<EmployeeItemsDialogProps> = ({
  open,
  onOpenChange,
  employee,
  mode,
  canManage,
  isSelfEmployee,
  items,
  onItemUpdated,
}) => {
  const { toast } = useToast()
  const [showAddForm, setShowAddForm] = useState(false)
  const [saving, setSaving] = useState(false)

  // Filtra itens pelo modo do diálogo
  const filteredItems = items.filter((it) => {
    if (mode === 'epi') return it.categoria === 'EPI'
    return it.categoria === 'Ferramenta' || it.categoria === 'Uniforme'
  })

  // Formulário para novo item
  const [categoria, setCategoria] = useState<EmployeeItemCategoria>(
    mode === 'epi' ? 'EPI' : 'Ferramenta',
  )
  const [nomeItem, setNomeItem] = useState('')
  const [ca, setCa] = useState('')
  const [dataEntrega, setDataEntrega] = useState(new Date().toISOString().split('T')[0])
  const [dataValidadeReposicao, setDataValidadeReposicao] = useState('')
  const [tipoEntrega, setTipoEntrega] = useState<ToolEntregaTipo>('Nova')
  const [motivoReposicao, setMotivoReposicao] = useState<ToolMotivoReposicao>('Desgaste Natural')
  const [valorDesconto, setValorDesconto] = useState<string>('')
  const [observacoes, setObservacoes] = useState('')

  const resetForm = () => {
    setCategoria(mode === 'epi' ? 'EPI' : 'Ferramenta')
    setNomeItem('')
    setCa('')
    setDataEntrega(new Date().toISOString().split('T')[0])
    setDataValidadeReposicao('')
    setTipoEntrega('Nova')
    setMotivoReposicao('Desgaste Natural')
    setValorDesconto('')
    setObservacoes('')
    setShowAddForm(false)
  }

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!employee) return

    if (!nomeItem.trim()) {
      toast({
        title: 'Atenção',
        description: 'Informe o nome do item.',
        variant: 'destructive',
      })
      return
    }

    if (categoria === 'EPI' && !ca.trim()) {
      toast({
        title: 'Atenção',
        description: 'O número do CA (Certificado de Aprovação) é obrigatório para EPI.',
        variant: 'destructive',
      })
      return
    }

    if ((categoria === 'EPI' || categoria === 'Uniforme') && !dataValidadeReposicao) {
      toast({
        title: 'Atenção',
        description: 'Informe a data de validade para reposição deste item.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSaving(true)
      const payload: any = {
        funcionario: employee.id,
        categoria,
        nome_item: nomeItem.trim(),
        ca: categoria === 'EPI' ? ca.trim() : null,
        data_entrega: dataEntrega,
        data_validade_reposicao:
          categoria === 'EPI' || categoria === 'Uniforme' ? dataValidadeReposicao || null : null,
        tipo_entrega: categoria === 'Ferramenta' ? tipoEntrega : null,
        motivo_reposicao:
          categoria === 'Ferramenta' && tipoEntrega === 'Reposição' ? motivoReposicao : null,
        valor_desconto:
          categoria === 'Ferramenta' &&
          tipoEntrega === 'Reposição' &&
          (motivoReposicao === 'Mau Uso' || motivoReposicao === 'Extravio') &&
          valorDesconto
            ? parseFloat(valorDesconto) || 0
            : null,
        observacoes: observacoes.trim() || null,
        ciencia_recebimento: false,
        ciencia_desconto: false,
      }

      await pb.collection('employee_items').create(payload)
      toast({
        title: 'Item registrado com sucesso!',
        description: `${nomeItem} entregue a ${employee.nome}.`,
      })
      resetForm()
      onItemUpdated()
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao registrar item',
        description: err?.message || 'Falha ao salvar no servidor.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  // Ações de ciência do funcionário
  const handleConfirmRecebimento = async (item: EmployeeItemModel) => {
    try {
      await pb.collection('employee_items').update(item.id, {
        ciencia_recebimento: true,
        data_ciencia_recebimento: new Date().toISOString(),
      })
      toast({
        title: 'Recebimento confirmado!',
        description: 'Você confirmou o recebimento deste item.',
      })
      onItemUpdated()
    } catch (err: any) {
      toast({
        title: 'Erro ao confirmar',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const handleConfirmCienciaDesconto = async (item: EmployeeItemModel) => {
    const textoPadrao =
      'Declaro ciência e concordância com o desconto em folha de pagamento referente a mau uso/extravio deste material/ferramenta de trabalho, em conformidade com o Artigo 462, § 1º da Consolidação das Leis do Trabalho (CLT) e regulamentações do Ministério do Trabalho.'

    try {
      await pb.collection('employee_items').update(item.id, {
        ciencia_desconto: true,
        data_ciencia_desconto: new Date().toISOString(),
        texto_ciencia_desconto: textoPadrao,
      })
      toast({
        title: 'Ciência registrada com sucesso!',
        description: 'Sua ciência de desconto em folha foi arquivada.',
      })
      onItemUpdated()
    } catch (err: any) {
      toast({
        title: 'Erro ao registrar ciência',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const handleDeleteItem = async (itemId: string) => {
    if (!window.confirm('Tem certeza que deseja remover este item entregue?')) return
    try {
      await pb.collection('employee_items').delete(itemId)
      toast({ title: 'Item removido com sucesso.' })
      onItemUpdated()
    } catch (err: any) {
      toast({
        title: 'Erro ao remover',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const titleText =
    mode === 'epi' ? 'Controle de EPIs Entregues' : 'Controle de Ferramentas & Uniformes'
  const icon =
    mode === 'epi' ? (
      <Shield className="h-5 w-5 text-blue-800" />
    ) : (
      <Wrench className="h-5 w-5 text-amber-700" />
    )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            {icon}
            {titleText} — {employee?.nome}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {mode === 'epi'
              ? 'Registro de Equipamentos de Proteção Individual com CA, data de entrega, controle de validade e alertas de troca.'
              : 'Gestão de ferramentas (novas ou reposições por desgaste/mau uso/extravio/furto) e uniformes com validade.'}
          </DialogDescription>
        </DialogHeader>

        {/* Botão de adicionar novo lançamento (somente para quem pode gerenciar) */}
        {canManage && (
          <div className="flex justify-between items-center border-b border-slate-200 pb-3">
            <span className="text-xs font-semibold text-slate-700">
              Total de itens: {filteredItems.length}
            </span>
            <Button
              type="button"
              size="sm"
              onClick={() => setShowAddForm(!showAddForm)}
              className="h-8 text-xs bg-blue-900 hover:bg-blue-950 text-white"
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              {showAddForm ? 'Fechar Formulário' : 'Entregar Novo Item'}
            </Button>
          </div>
        )}

        {/* Formulário de Entrega */}
        {showAddForm && canManage && (
          <form
            onSubmit={handleSaveItem}
            className="p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-blue-950">
                Registrar Entrega de Item
              </h4>
              <Badge variant="outline" className="text-[10px]">
                {categoria}
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {mode === 'tools_uniforms' && (
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Categoria *</Label>
                  <Select
                    value={categoria}
                    onValueChange={(val: EmployeeItemCategoria) => setCategoria(val)}
                  >
                    <SelectTrigger className="h-8 text-xs bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Ferramenta">Ferramenta</SelectItem>
                      <SelectItem value="Uniforme">Uniforme</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nome do Item *</Label>
                <Input
                  value={nomeItem}
                  onChange={(e) => setNomeItem(e.target.value)}
                  placeholder={
                    categoria === 'EPI'
                      ? 'Ex: Óculos de Proteção, Bota de Segurança...'
                      : categoria === 'Uniforme'
                        ? 'Ex: Camiseta Manga Longa RD, Calça com Faixa Refletiva...'
                        : 'Ex: Parafusadeira DeWalt, Multímetro Digital...'
                  }
                  required
                  className="h-8 text-xs bg-white"
                />
              </div>

              {categoria === 'EPI' && (
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    CA (Certificado de Aprovação) *
                  </Label>
                  <Input
                    value={ca}
                    onChange={(e) => setCa(e.target.value)}
                    placeholder="Ex: 38450"
                    required
                    className="h-8 text-xs bg-white font-mono"
                  />
                  <span className="text-[10px] text-slate-500">
                    Obrigatório conforme NR-6 do Ministério do Trabalho.
                  </span>
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data de Entrega *</Label>
                <Input
                  type="date"
                  value={dataEntrega}
                  onChange={(e) => setDataEntrega(e.target.value)}
                  required
                  className="h-8 text-xs bg-white"
                />
              </div>

              {(categoria === 'EPI' || categoria === 'Uniforme') && (
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Validade para Reposição (Troca Obrigatória) *
                  </Label>
                  <Input
                    type="date"
                    value={dataValidadeReposicao}
                    onChange={(e) => setDataValidadeReposicao(e.target.value)}
                    required
                    className="h-8 text-xs bg-white"
                  />
                  <span className="text-[10px] text-amber-800">
                    Gera alerta visual 30 dias antes do vencimento.
                  </span>
                </div>
              )}

              {categoria === 'Ferramenta' && (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Tipo de Entrega *
                    </Label>
                    <Select
                      value={tipoEntrega}
                      onValueChange={(val: ToolEntregaTipo) => setTipoEntrega(val)}
                    >
                      <SelectTrigger className="h-8 text-xs bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Nova">Nova</SelectItem>
                        <SelectItem value="Reposição">Reposição</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {tipoEntrega === 'Reposição' && (
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Motivo da Reposição *
                      </Label>
                      <Select
                        value={motivoReposicao}
                        onValueChange={(val: ToolMotivoReposicao) => setMotivoReposicao(val)}
                      >
                        <SelectTrigger className="h-8 text-xs bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Desgaste Natural">Desgaste Natural</SelectItem>
                          <SelectItem value="Mau Uso">Mau Uso</SelectItem>
                          <SelectItem value="Extravio">Extravio</SelectItem>
                          <SelectItem value="Furto">Furto</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {tipoEntrega === 'Reposição' &&
                    (motivoReposicao === 'Mau Uso' || motivoReposicao === 'Extravio') && (
                      <div className="space-y-1 sm:col-span-2 p-2.5 bg-rose-50 border border-rose-200 rounded-md">
                        <Label className="text-xs font-semibold text-rose-900 flex items-center gap-1">
                          <DollarSign className="h-3.5 w-3.5 text-rose-600" />
                          Valor a Descontar em Folha (Mau Uso / Extravio)
                        </Label>
                        <Input
                          type="number"
                          step="0.01"
                          placeholder="R$ 0,00"
                          value={valorDesconto}
                          onChange={(e) => setValorDesconto(e.target.value)}
                          className="h-8 text-xs bg-white font-mono"
                        />
                        <p className="text-[10px] text-rose-700 mt-1">
                          Conforme regras da CLT e Ministério do Trabalho, haverá solicitação de
                          ciência específica do colaborador para este desconto.
                        </p>
                      </div>
                    )}
                </>
              )}
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Observações</Label>
              <Textarea
                rows={2}
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Detalhes adicionais, estado do item ou justificativa..."
                className="text-xs bg-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={resetForm}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving}
                size="sm"
                className="text-xs bg-blue-900 hover:bg-blue-950 text-white font-semibold"
              >
                {saving ? 'Registrando...' : 'Confirmar Entrega'}
              </Button>
            </div>
          </form>
        )}

        {/* Listagem de itens entregues */}
        <div className="space-y-3 pt-2">
          {filteredItems.length === 0 ? (
            <div className="text-center py-8 text-slate-400 bg-slate-50 rounded-lg border border-slate-200">
              <Shirt className="h-8 w-8 mx-auto text-slate-300 mb-1" />
              <p className="text-xs font-medium">Nenhum item registrado para este colaborador.</p>
              {canManage && (
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Clique em &quot;Entregar Novo Item&quot; acima para registrar entregas de{' '}
                  {mode === 'epi' ? 'EPIs' : 'Ferramentas ou Uniformes'}.
                </p>
              )}
            </div>
          ) : (
            filteredItems.map((item) => {
              // Cálculo de alerta de troca 30 dias antes da data de validade
              const hasValidade = !!item.data_validade_reposicao
              let isVencido = false
              let isAlerta30Dias = false
              let diasParaVencer = 0

              if (hasValidade && item.data_validade_reposicao) {
                const valDate = new Date(
                  item.data_validade_reposicao.split('T')[0] + 'T00:00:00',
                ).getTime()
                const today = new Date().setHours(0, 0, 0, 0)
                const diffMs = valDate - today
                diasParaVencer = Math.ceil(diffMs / (1000 * 60 * 60 * 24))

                if (diasParaVencer < 0) {
                  isVencido = true
                } else if (diasParaVencer <= 30) {
                  isAlerta30Dias = true
                }
              }

              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-lg border transition-all space-y-2 ${
                    isVencido
                      ? 'bg-rose-50/70 border-rose-300'
                      : isAlerta30Dias
                        ? 'bg-amber-50/70 border-amber-300'
                        : 'bg-white border-slate-200 shadow-2xs'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge
                        variant="outline"
                        className={
                          item.categoria === 'EPI'
                            ? 'bg-blue-50 text-blue-900 border-blue-200 font-semibold'
                            : item.categoria === 'Uniforme'
                              ? 'bg-indigo-50 text-indigo-900 border-indigo-200 font-semibold'
                              : 'bg-amber-50 text-amber-900 border-amber-200 font-semibold'
                        }
                      >
                        {item.categoria}
                      </Badge>
                      <span className="font-bold text-slate-900 text-sm">{item.nome_item}</span>

                      {item.ca && (
                        <span className="text-[11px] font-mono bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200">
                          CA: <strong>{item.ca}</strong>
                        </span>
                      )}

                      {item.tipo_entrega && (
                        <Badge
                          variant="outline"
                          className={
                            item.tipo_entrega === 'Nova'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]'
                              : 'bg-slate-100 text-slate-800 border-slate-200 text-[10px]'
                          }
                        >
                          {item.tipo_entrega}
                          {item.motivo_reposicao ? ` (${item.motivo_reposicao})` : ''}
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {/* Alerta de validade de troca para EPI e Uniforme */}
                      {isVencido ? (
                        <Badge className="bg-rose-600 text-white text-[10px] hover:bg-rose-600 flex items-center gap-1 font-semibold animate-pulse">
                          <AlertTriangle className="h-3 w-3" />
                          Troca Vencida há {Math.abs(diasParaVencer)} dias
                        </Badge>
                      ) : isAlerta30Dias ? (
                        <Badge className="bg-amber-600 text-white text-[10px] hover:bg-amber-600 flex items-center gap-1 font-semibold">
                          <Clock className="h-3 w-3" />
                          Trocar em {diasParaVencer} dias
                        </Badge>
                      ) : hasValidade ? (
                        <span className="text-[10px] text-slate-500 font-medium">
                          Validade regular ({diasParaVencer} dias)
                        </span>
                      ) : null}

                      {canManage && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteItem(item.id)}
                          className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                          title="Remover este registro"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Detalhes de datas e validade */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-600 bg-slate-50/50 p-2 rounded border border-slate-100">
                    <div>
                      <span className="text-slate-400">Data de Entrega: </span>
                      <strong className="text-slate-800 font-mono">
                        {formatDate(item.data_entrega)}
                      </strong>
                    </div>

                    {item.data_validade_reposicao ? (
                      <div>
                        <span className="text-slate-400">Validade para Reposição: </span>
                        <strong
                          className={`font-mono ${
                            isVencido
                              ? 'text-rose-700 underline font-bold'
                              : isAlerta30Dias
                                ? 'text-amber-800 font-bold'
                                : 'text-slate-800'
                          }`}
                        >
                          {formatDate(item.data_validade_reposicao)}
                        </strong>
                      </div>
                    ) : (
                      <div>
                        <span className="text-slate-400">Validade para Reposição: </span>
                        <span className="text-slate-500">Sem data estipulada</span>
                      </div>
                    )}

                    {item.valor_desconto && item.valor_desconto > 0 ? (
                      <div className="sm:col-span-2 text-rose-800 font-medium">
                        <span>Valor previsto para desconto em folha: </span>
                        <strong className="font-mono text-rose-900">
                          {formatCurrency(item.valor_desconto)}
                        </strong>{' '}
                        (Motivo: {item.motivo_reposicao})
                      </div>
                    ) : null}

                    {item.observacoes && (
                      <div className="sm:col-span-2 text-slate-500 italic">
                        Obs: {item.observacoes}
                      </div>
                    )}
                  </div>

                  {/* BLOCO DE CIÊNCIAS DO FUNCIONÁRIO (Item 4) */}
                  <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-slate-100">
                    {/* Confirmação de recebimento */}
                    <div className="flex items-center gap-2 text-xs">
                      {item.ciencia_recebimento ? (
                        <div className="flex items-center gap-1.5 text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                          <CheckCircle className="h-3.5 w-3.5" />
                          <span className="font-semibold text-[11px]">
                            Recebimento confirmado pelo funcionário
                          </span>
                          {item.data_ciencia_recebimento && (
                            <span className="text-[10px] text-slate-500 ml-1">
                              ({formatDate(item.data_ciencia_recebimento)})
                            </span>
                          )}
                        </div>
                      ) : isSelfEmployee ? (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleConfirmRecebimento(item)}
                          className="h-7 text-xs bg-emerald-700 hover:bg-emerald-800 text-white font-medium"
                        >
                          <FileCheck className="h-3 w-3 mr-1" />
                          Confirmar Recebimento Deste Item
                        </Button>
                      ) : (
                        <span className="text-[11px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                          Aguardando confirmação de recebimento do colaborador
                        </span>
                      )}
                    </div>

                    {/* Ciência de desconto em folha nos casos de Mau Uso ou Extravio */}
                    {(item.motivo_reposicao === 'Mau Uso' ||
                      item.motivo_reposicao === 'Extravio') && (
                      <div className="flex items-center gap-2 text-xs">
                        {item.ciencia_desconto ? (
                          <div className="flex items-center gap-1.5 text-rose-800 bg-rose-50 px-2.5 py-1 rounded-md border border-rose-200">
                            <CheckCircle className="h-3.5 w-3.5 text-rose-700" />
                            <span className="font-semibold text-[11px]">
                              Ciência de desconto firmada (Regras Min. Trabalho)
                            </span>
                            {item.data_ciencia_desconto && (
                              <span className="text-[10px] text-slate-500 ml-1">
                                ({formatDate(item.data_ciencia_desconto)})
                              </span>
                            )}
                          </div>
                        ) : isSelfEmployee ? (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleConfirmCienciaDesconto(item)}
                            className="h-7 text-xs bg-rose-700 hover:bg-rose-800 text-white font-medium"
                            title="Dar ciência do desconto em folha conforme Ministério do Trabalho"
                          >
                            <DollarSign className="h-3 w-3 mr-1" />
                            Dar Ciência de Desconto em Folha (Art. 462 CLT)
                          </Button>
                        ) : (
                          <span className="text-[11px] text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                            Pendente de ciência do desconto pelo funcionário
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>

        <DialogFooter className="pt-4 border-t border-slate-100">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
