import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Play,
  RotateCw,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  Sparkles,
} from 'lucide-react'
import {
  contractRoutineService,
  ContractRoutineResponse,
  ContractValidationResponse,
} from '@/services/contractRoutineService'
import { useToast } from '@/hooks/use-toast'

interface RunRoutineModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: () => void
}

export const RunRoutineModal: React.FC<RunRoutineModalProps> = ({
  open,
  onOpenChange,
  onSuccess,
}) => {
  const { toast } = useToast()
  const [loading, setLoading] = useState(false)
  const [validating, setValidating] = useState(false)
  const [validationReport, setValidationReport] = useState<ContractValidationResponse | null>(null)
  const [executionResult, setExecutionResult] = useState<ContractRoutineResponse | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const handleAuditAll = async () => {
    setValidating(true)
    setErrorMessage(null)
    try {
      const res = await contractRoutineService.validate()
      setValidationReport(res)
    } catch (err: any) {
      setErrorMessage(err.message || 'Erro ao auditar contratos')
    } finally {
      setValidating(false)
    }
  }

  React.useEffect(() => {
    if (open) {
      handleAuditAll()
    } else {
      setValidationReport(null)
      setExecutionResult(null)
      setErrorMessage(null)
    }
  }, [open])

  const handleRunAll = async () => {
    setLoading(true)
    setErrorMessage(null)
    try {
      const res = await contractRoutineService.runRoutine({
        force: false, // Roda contratos com dia de emissão vencido/hoje
      })
      setExecutionResult(res)
      if (res.ok) {
        toast({
          title: 'Rotina Executada!',
          description: `${res.faturas_criadas} fatura(s) gerada(s) REC-, ${res.faturas_emitidas} transmitida(s).`,
        })
        if (onSuccess) onSuccess()
      } else {
        setErrorMessage(res.error || 'Falha ao processar rotina')
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Erro inesperado')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-primary" />
            <DialogTitle>Rotina de Faturamento e Emissão de Contratos</DialogTitle>
          </div>
          <DialogDescription>
            Varre todos os contratos ativos, valida itens/cadastros fiscais, gera faturas na
            sequência REC- e transmite via Focus NFe.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-hidden space-y-4 py-2">
          {validating && (
            <div className="flex flex-col items-center justify-center p-8 space-y-2">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">Auditando contratos e cadastros...</p>
            </div>
          )}

          {errorMessage && (
            <Alert variant="destructive">
              <AlertOctagon className="h-4 w-4" />
              <AlertTitle>Atenção</AlertTitle>
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}

          {!validating && validationReport && (
            <div className="space-y-3">
              {/* Resumo da Auditoria */}
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 bg-muted/40 rounded-lg border text-center">
                  <span className="text-xs text-muted-foreground block">Contratos Avaliados</span>
                  <span className="text-2xl font-bold">{validationReport.total}</span>
                </div>
                <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200 text-center">
                  <span className="text-xs text-emerald-700 block">Aptos p/ Emissão</span>
                  <span className="text-2xl font-bold text-emerald-700">
                    {validationReport.aptos}
                  </span>
                </div>
                <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 text-center">
                  <span className="text-xs text-amber-700 block">Com Pendências</span>
                  <span className="text-2xl font-bold text-amber-700">
                    {validationReport.com_pendencias}
                  </span>
                </div>
              </div>

              {/* Lista dos Contratos */}
              <span className="text-xs font-semibold text-muted-foreground block">
                Detalhamento dos Contratos Cadastrados:
              </span>
              <ScrollArea className="h-64 rounded-md border p-2">
                <div className="space-y-2">
                  {validationReport.relatorio.map((c) => (
                    <div
                      key={c.id}
                      className={`p-3 rounded text-xs border ${
                        c.valido
                          ? 'bg-emerald-50/50 border-emerald-200'
                          : 'bg-amber-50/50 border-amber-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          {c.valido ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-amber-600" />
                          )}
                          <span className="font-mono font-bold">{c.numero}</span>
                          <span className="font-medium text-foreground">{c.nome}</span>
                        </div>
                        <Badge
                          variant={c.valido ? 'default' : 'secondary'}
                          className={
                            c.valido ? 'bg-emerald-600 text-white' : 'bg-amber-100 text-amber-800'
                          }
                        >
                          {c.valido ? 'Pronto p/ Envio' : `${c.pendencias.length} Pendência(s)`}
                        </Badge>
                      </div>

                      <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>Cliente: {c.cliente_nome}</span>
                        <span>
                          Dia {c.dia_referencia} |{' '}
                          {new Intl.NumberFormat('pt-BR', {
                            style: 'currency',
                            currency: 'BRL',
                          }).format(c.valor_mensal)}
                        </span>
                      </div>

                      {!c.valido && (
                        <ul className="mt-2 pl-4 list-disc space-y-0.5 text-amber-900 font-medium">
                          {c.pendencias.map((p, idx) => (
                            <li key={idx}>{p}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </div>
          )}

          {/* Resultado da Execução */}
          {executionResult && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs space-y-2">
              <div className="flex items-center justify-between font-semibold text-blue-900">
                <span>Resultado do Processamento:</span>
                <span>
                  {executionResult.faturas_criadas} fatura(s) REC- criadas |{' '}
                  {executionResult.faturas_emitidas} nota(s) transmitida(s)
                </span>
              </div>
              <div className="space-y-1">
                {executionResult.resultados.map((r, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between bg-white/80 p-1.5 rounded border border-blue-100"
                  >
                    <span className="font-mono font-bold">{r.numero}</span>
                    <Badge variant="outline">{r.status}</Badge>
                    <span className="text-[11px] truncate max-w-[280px]">
                      {r.motivo || (r.faturas ? r.faturas.map((f) => f.numero).join(', ') : 'OK')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="flex items-center justify-between pt-2 border-t">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAuditAll}
            disabled={validating || loading}
          >
            <RotateCw className="w-4 h-4 mr-1.5" />
            Reauditar
          </Button>

          <div className="flex gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Fechar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleRunAll}
              disabled={validating || loading}
              className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Processando Rotina...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 mr-1.5" />
                  Rodar Rotina de Contratos Agora
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
