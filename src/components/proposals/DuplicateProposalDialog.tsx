import React, { useState, useEffect } from 'react'
import { CustomerModel, ProposalModel } from '@/types/erp'
import {
  getNextProposalNumber,
  checkProposalNumberConflict,
} from '@/services/proposalNumberService'
import { duplicateProposal } from '@/services/duplicateProposalService'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Copy, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { sortByNome } from '@/lib/sortUtils'

interface DuplicateProposalDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  proposal: ProposalModel | null
  customers: CustomerModel[]
  onSuccess: (newProposal: ProposalModel) => void
}

export function DuplicateProposalDialog({
  open,
  onOpenChange,
  proposal,
  customers,
  onSuccess,
}: DuplicateProposalDialogProps) {
  const { toast } = useToast()
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('')
  const [newNumber, setNewNumber] = useState<string>('')
  const [loadingNumber, setLoadingNumber] = useState<boolean>(false)
  const [duplicating, setDuplicating] = useState<boolean>(false)
  const [numberConflict, setNumberConflict] = useState<boolean>(false)

  // Quando o diálogo abre ou a proposta muda, inicializa os dados
  useEffect(() => {
    if (open && proposal) {
      setSelectedCustomerId(proposal.cliente || '')
      setLoadingNumber(true)
      setNumberConflict(false)
      getNextProposalNumber()
        .then((num) => {
          setNewNumber(num)
        })
        .finally(() => {
          setLoadingNumber(false)
        })
    }
  }, [open, proposal])

  // Checar conflito caso o usuário edite manualmente o número no modal
  const handleNumberChange = async (val: string) => {
    setNewNumber(val)
    if (!val.trim()) {
      setNumberConflict(false)
      return
    }
    const conflict = await checkProposalNumberConflict(val)
    setNumberConflict(conflict)
  }

  const handleDuplicate = async () => {
    if (!proposal) return
    if (!selectedCustomerId) {
      toast({
        title: 'Selecione o cliente',
        description: 'É necessário selecionar um cliente para a nova proposta.',
        variant: 'destructive',
      })
      return
    }
    if (!newNumber.trim()) {
      toast({
        title: 'Número obrigatório',
        description: 'Informe o número da nova proposta.',
        variant: 'destructive',
      })
      return
    }

    if (numberConflict) {
      toast({
        title: 'Número já em uso',
        description: `O número ${newNumber} já pertence a outra proposta cadastrada. Escolha outro.`,
        variant: 'destructive',
      })
      return
    }

    setDuplicating(true)
    try {
      const result = await duplicateProposal({
        sourceProposalId: proposal.id,
        newClientId: selectedCustomerId,
        customNumber: newNumber.trim(),
      })

      toast({
        title: 'Proposta duplicada com sucesso!',
        description: `Criada proposta ${result.newNumber} (ver 1.0) com status Rascunho.`,
      })

      onOpenChange(false)
      onSuccess(result.proposal)
    } catch (err: any) {
      console.error('Erro ao duplicar proposta:', err)
      toast({
        title: 'Erro ao duplicar proposta',
        description: err?.message || 'Ocorreu uma falha ao gerar a nova proposta.',
        variant: 'destructive',
      })
    } finally {
      setDuplicating(false)
    }
  }

  const sortedCustomers = React.useMemo(
    () => sortByNome(customers, (c) => c.nome_razao),
    [customers],
  )
  const currentCustomer = customers.find((c) => c.id === proposal?.cliente)
  const isSameCustomer = selectedCustomerId === proposal?.cliente

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base text-slate-900">
            <Copy className="h-4 w-4 text-teal-600" />
            Duplicar Proposta Comercial
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Gera um novo documento independente com novo número sequencial automático, versão 1.0 e
            todos os ambientes, itens e configurações copiados.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          {/* Proposta de Origem */}
          <div className="bg-slate-50 p-3 rounded-md border border-slate-200">
            <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
              Documento de Origem
            </span>
            <div className="font-semibold text-slate-900 mt-0.5">
              {proposal?.numero} {proposal?.versao ? `· ver ${proposal.versao}` : ''} —{' '}
              {proposal?.descricao || 'Proposta Padrão'}
            </div>
            <div className="text-slate-600 text-[11px]">
              Cliente atual: {currentCustomer?.nome_razao || 'Não informado'}
            </div>
          </div>

          {/* Seleção do Cliente */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-slate-700">
                Cliente da Nova Proposta *
              </Label>
              {isSameCustomer ? (
                <span className="text-[10px] text-teal-700 font-medium">
                  (Mantendo cliente atual)
                </span>
              ) : (
                <span className="text-[10px] text-amber-700 font-medium">(Cliente alterado)</span>
              )}
            </div>
            <Select value={selectedCustomerId} onValueChange={setSelectedCustomerId}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Selecione o cliente..." />
              </SelectTrigger>
              <SelectContent className="max-h-60">
                {sortedCustomers.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.nome_razao} {c.documento ? `(${c.documento})` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[10px] text-slate-500">
              Você pode manter o mesmo cliente ou selecionar outro para a nova proposta.
            </p>
          </div>

          {/* Novo Número da Proposta */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700">
              Novo Número do Documento *
            </Label>
            <div className="relative">
              <Input
                value={newNumber}
                onChange={(e) => handleNumberChange(e.target.value)}
                placeholder="Ex: PRP-001/26 ou 001/26"
                className="h-9 text-xs font-mono font-bold"
                disabled={loadingNumber}
              />
              {loadingNumber && (
                <Loader2 className="absolute right-3 top-2.5 h-4 w-4 animate-spin text-slate-400" />
              )}
            </div>
            {numberConflict ? (
              <p className="text-[11px] text-rose-600 flex items-center gap-1 font-medium">
                <AlertCircle className="h-3 w-3" /> Este número já está em uso por outra proposta
                neste ano.
              </p>
            ) : (
              <p className="text-[10px] text-slate-500 flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                Sequência automática do ano corrente (reseta a cada virada de ano, ex: 001/27).
              </p>
            )}
          </div>

          <div className="rounded-md bg-amber-50/70 border border-amber-200/80 p-2.5 text-[11px] text-amber-900 leading-relaxed">
            <strong>O que acontece ao duplicar:</strong>
            <ul className="list-disc list-inside mt-1 space-y-0.5 text-amber-800">
              <li>
                Status reinicia como <strong>Rascunho</strong>.
              </li>
              <li>
                Versão reinicia como <strong>1.0</strong>.
              </li>
              <li>Não copia dados financeiros gerados nem aceite de assinaturas.</li>
              <li>Copia todos os ambientes, grupos, serviços e produtos.</li>
            </ul>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={duplicating}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleDuplicate}
            disabled={duplicating || loadingNumber || numberConflict}
            className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
          >
            {duplicating ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Duplicando...
              </>
            ) : (
              <>
                <Copy className="mr-1.5 h-3.5 w-3.5" /> Confirmar Duplicação
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
