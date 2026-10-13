import React, { useState, useEffect } from 'react'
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
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Loader2, Plus, UserCheck, DollarSign, Cpu, FileText } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import { EmployeeModel } from '@/types/erp'
import { createServiceQuoteRequest } from '@/services/serviceQuoteService'
import { compareStringsPtBr } from '@/lib/sortUtils'

interface SolicitarOrcamentoModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: () => void
}

export const SolicitarOrcamentoModal: React.FC<SolicitarOrcamentoModalProps> = ({
  open,
  onOpenChange,
  onSuccess,
}) => {
  const { toast } = useToast()
  const { user } = useAuth()

  const [loadingTecnicos, setLoadingTecnicos] = useState(false)
  const [saving, setSaving] = useState(false)
  const [tecnicosContratados, setTecnicosContratados] = useState<EmployeeModel[]>([])

  // Formulário
  const [descricaoEscopo, setDescricaoEscopo] = useState('')
  const [quantidadeEquipamentos, setQuantidadeEquipamentos] = useState<number | ''>(1)
  const [valorServico, setValorServico] = useState<number | ''>('')
  const [tecnicoSelecionadoId, setTecnicoSelecionadoId] = useState('')
  const [observacoes, setObservacoes] = useState('')

  useEffect(() => {
    if (!open) return

    // Buscar técnicos com vínculo "Contratado" e ordenar em ordem alfabética pt-BR
    const fetchTecnicos = async () => {
      try {
        setLoadingTecnicos(true)
        const list = await pb.collection('employees').getFullList<EmployeeModel>({
          filter: 'tipo_contrato = "Contratado" && ativo = true',
          sort: 'nome',
          requestKey: null,
        })
        const sorted = [...list].sort((a, b) => compareStringsPtBr(a.nome, b.nome))
        setTecnicosContratados(sorted)
        if (sorted.length > 0 && !tecnicoSelecionadoId) {
          setTecnicoSelecionadoId(sorted[0].id)
        }
      } catch (err) {
        console.warn('[SolicitarOrcamentoModal] Erro ao carregar técnicos contratados:', err)
        // Fallback: buscar sem filtro de ativo se a lista estiver vazia
        try {
          const allList = await pb.collection('employees').getFullList<EmployeeModel>({
            filter: 'tipo_contrato = "Contratado"',
            sort: 'nome',
            requestKey: null,
          })
          const sorted = [...allList].sort((a, b) => compareStringsPtBr(a.nome, b.nome))
          setTecnicosContratados(sorted)
          if (sorted.length > 0 && !tecnicoSelecionadoId) {
            setTecnicoSelecionadoId(sorted[0].id)
          }
        } catch {
          /* intentionally ignored */
        }
      } finally {
        setLoadingTecnicos(false)
      }
    }

    fetchTecnicos()
  }, [open, tecnicoSelecionadoId])

  const handleReset = () => {
    setDescricaoEscopo('')
    setQuantidadeEquipamentos(1)
    setValorServico('')
    setObservacoes('')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!user) {
      toast({
        title: 'Sessão inválida',
        description: 'Faça login novamente para continuar.',
        variant: 'destructive',
      })
      return
    }

    if (!descricaoEscopo.trim()) {
      toast({
        title: 'Campo obrigatório',
        description: 'Informe a descrição do escopo do serviço.',
        variant: 'destructive',
      })
      return
    }

    const qtd = Number(quantidadeEquipamentos)
    if (!qtd || qtd <= 0) {
      toast({
        title: 'Quantidade inválida',
        description: 'Informe ao menos 1 equipamento.',
        variant: 'destructive',
      })
      return
    }

    const val = Number(valorServico)
    if (isNaN(val) || val <= 0) {
      toast({
        title: 'Valor proposto obrigatório',
        description: 'Informe o valor proposto para o serviço.',
        variant: 'destructive',
      })
      return
    }

    if (!tecnicoSelecionadoId) {
      toast({
        title: 'Técnico obrigatório',
        description: 'Selecione o técnico contratado para receber a solicitação.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSaving(true)
      const created = await createServiceQuoteRequest({
        descricao_escopo: descricaoEscopo,
        quantidade_equipamentos: qtd,
        valor_proposto: val,
        tecnico_contratado_id: tecnicoSelecionadoId,
        solicitado_por_user_id: user.id,
        solicitado_por_nome: user.name || user.email || 'Gestão',
        observacoes,
      })

      toast({
        title: 'Solicitação de orçamento criada!',
        description: `Orçamento ${created.numero} enviado ao técnico contratado com sucesso.`,
      })

      handleReset()
      onOpenChange(false)
      if (onSuccess) onSuccess()
    } catch (err: any) {
      console.error('[SolicitarOrcamentoModal] Erro ao criar:', err)
      toast({
        title: 'Erro ao solicitar orçamento',
        description: err?.message || 'Falha ao registrar solicitação.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-lg bg-teal-100 text-teal-800 flex items-center justify-center shrink-0">
              <Plus className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                Solicitar Orçamento de Serviço
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Envie o escopo e o valor proposto para negociação com um técnico contratado.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          {/* Técnico Contratado */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <UserCheck className="h-3.5 w-3.5 text-teal-700" />
              Técnico Contratado *
            </Label>
            {loadingTecnicos ? (
              <div className="flex items-center gap-2 text-xs text-slate-500 h-9 px-3 border rounded-md">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Carregando técnicos contratados...
              </div>
            ) : tecnicosContratados.length === 0 ? (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-800">
                Nenhum funcionário com vínculo <strong>Contratado</strong> encontrado no cadastro de
                funcionários. Cadastre um técnico contratado antes de solicitar orçamentos.
              </div>
            ) : (
              <select
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs focus:outline-none focus:ring-2 focus:ring-teal-600"
                value={tecnicoSelecionadoId}
                onChange={(e) => setTecnicoSelecionadoId(e.target.value)}
                required
              >
                {tecnicosContratados.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome} {t.documento ? `(${t.documento})` : ''} —{' '}
                    {t.funcao || 'Técnico Contratado'}
                  </option>
                ))}
              </select>
            )}
            <p className="text-[11px] text-slate-400">
              Lista em ordem alfabética apenas com funcionários de vínculo &quot;Contratado&quot;.
            </p>
          </div>

          {/* Descrição do escopo do serviço */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-teal-700" />
              Descrição do Escopo do Serviço *
            </Label>
            <Textarea
              placeholder="Descreva detalhadamente o serviço a ser executado, local, requisitos e condições técnicas..."
              rows={4}
              value={descricaoEscopo}
              onChange={(e) => setDescricaoEscopo(e.target.value)}
              className="text-xs resize-y"
              required
            />
          </div>

          {/* Quantidade de Equipamentos e Valor Proposto */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5 text-teal-700" />
                Quantidade de Equipamentos *
              </Label>
              <Input
                type="number"
                min={1}
                step={1}
                value={quantidadeEquipamentos}
                onChange={(e) =>
                  setQuantidadeEquipamentos(e.target.value ? parseInt(e.target.value, 10) : '')
                }
                className="h-9 text-xs"
                required
              />
              <span className="text-[11px] text-slate-400">Unidades de equipamentos no escopo</span>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <DollarSign className="h-3.5 w-3.5 text-teal-700" />
                Valor do Serviço Proposto (R$) *
              </Label>
              <Input
                type="number"
                min={0}
                step={0.01}
                placeholder="Ex: 450,00"
                value={valorServico}
                onChange={(e) => setValorServico(e.target.value ? parseFloat(e.target.value) : '')}
                className="h-9 text-xs"
                required
              />
              <span className="text-[11px] text-slate-400">
                Valor inicial sugerido pela gestão para o atendimento
              </span>
            </div>
          </div>

          {/* Observações adicionais (opcional) */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700">
              Observações Adicionais (opcional)
            </Label>
            <Input
              placeholder="Ex: prazo de execução, horário de acesso, restrições..."
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <DialogFooter className="gap-2 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              className="bg-teal-700 hover:bg-teal-800 text-white font-semibold gap-1.5"
              disabled={saving || tecnicosContratados.length === 0}
            >
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Enviando...
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" />
                  Enviar Solicitação ao Técnico
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
