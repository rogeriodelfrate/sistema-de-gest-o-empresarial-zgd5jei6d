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
import { BotaoAcao } from '@/components/common/BotaoAcao'
import {
  CheckCircle2,
  AlertTriangle,
  Play,
  RotateCw,
  Loader2,
  FileText,
  Send,
  AlertOctagon,
  ShieldCheck,
} from 'lucide-react'
import {
  contractRoutineService,
  ContractValidationItem,
  ContractRoutineExecutionResult,
} from '@/services/contractRoutineService'
import { useToast } from '@/hooks/use-toast'

interface ContractValidationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  contractId: string
  contractNumber?: string
  contractName?: string
  onRoutineExecuted?: () => void
}

export const ContractValidationDialog: React.FC<ContractValidationDialogProps> = ({
  open,
  onOpenChange,
  contractId,
  contractNumber,
  contractName,
  onRoutineExecuted,
}) => {
  const { toast } = useToast()
  const [loadingValidation, setLoadingValidation] = useState(false)
  const [loadingExecution, setLoadingExecution] = useState(false)
  const [validationData, setValidationData] = useState<ContractValidationItem | null>(null)
  const [executionResult, setExecutionResult] = useState<ContractRoutineExecutionResult | null>(
    null,
  )
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const handleValidate = async () => {
    if (!contractId) return
    setLoadingValidation(true)
    setErrorMessage(null)
    setExecutionResult(null)
    try {
      const res = await contractRoutineService.validate(contractId)
      if (res.ok && res.relatorio.length > 0) {
        setValidationData(res.relatorio[0])
      } else {
        setErrorMessage(res.error || 'Não foi possível validar o contrato.')
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Falha na requisição de validação.')
    } finally {
      setLoadingValidation(false)
    }
  }

  React.useEffect(() => {
    if (open && contractId) {
      handleValidate()
    } else {
      setValidationData(null)
      setExecutionResult(null)
      setErrorMessage(null)
    }
  }, [open, contractId])

  const handleExecuteRoutine = async () => {
    if (!contractId) return
    setLoadingExecution(true)
    setErrorMessage(null)
    try {
      const res = await contractRoutineService.runRoutine({
        contratoId: contractId,
        force: true, // Ação explícita de emissão/execução no contrato
      })
      if (res.ok && res.resultados.length > 0) {
        const itemRes = res.resultados[0]
        setExecutionResult(itemRes)
        if (itemRes.status === 'SUCESSO_EMITIDO') {
          toast({
            title: 'Notas Emitidas com Sucesso!',
            description: `Contrato ${contractNumber || itemRes.numero}: Faturas transmitidas via Focus NFe.`,
          })
          if (onRoutineExecuted) onRoutineExecuted()
        } else if (itemRes.status === 'FATURAS_GERADAS') {
          toast({
            title: 'Faturas Geradas em Rascunho',
            description: `Sequência REC- gerada. Verifique as transmissões fiscais.`,
          })
          if (onRoutineExecuted) onRoutineExecuted()
        } else if (itemRes.status === 'JA_EMITIDA') {
          toast({
            title: 'Fatura Já Emitida',
            description: itemRes.motivo || 'Fatura do período já foi emitida anteriormente.',
            variant: 'default',
          })
        } else {
          toast({
            title: 'Atenção na Emissão',
            description: itemRes.motivo || 'Verifique as pendências apontadas.',
            variant: 'destructive',
          })
        }
      } else {
        setErrorMessage(res.error || 'Falha ao processar rotina para este contrato.')
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Erro inesperado ao executar rotina.')
    } finally {
      setLoadingExecution(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-primary" />
            <DialogTitle>Validação e Prontidão para Emissão</DialogTitle>
          </div>
          <DialogDescription>
            Contrato <strong>{contractNumber || '---'}</strong> - {contractName || '---'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {loadingValidation && (
            <div className="flex flex-col items-center justify-center p-8 space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">
                Auditando cadastros fiscais, itens e e-mails do contrato...
              </p>
            </div>
          )}

          {errorMessage && (
            <Alert variant="destructive">
              <AlertOctagon className="h-4 w-4" />
              <AlertTitle>Erro na Validação</AlertTitle>
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}

          {!loadingValidation && validationData && (
            <>
              {/* STATUS CARD */}
              <div
                className={`p-4 rounded-lg border ${
                  validationData.valido
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="flex items-start gap-3">
                  {validationData.valido ? (
                    <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <h4 className="font-semibold text-base flex items-center gap-2">
                      {validationData.valido ? 'Pronto para Envio' : 'Pendências Encontradas'}
                      <Badge
                        variant={validationData.valido ? 'default' : 'destructive'}
                        className={
                          validationData.valido
                            ? 'bg-emerald-600 hover:bg-emerald-700'
                            : 'bg-amber-600 hover:bg-amber-700'
                        }
                      >
                        {validationData.valido
                          ? 'Válido'
                          : `${validationData.pendencias.length} Pendência(s)`}
                      </Badge>
                    </h4>
                    <p className="text-sm mt-1">
                      {validationData.valido
                        ? 'Todos os requisitos fiscais, cadastrais e de itens foram validados com sucesso. A rotina pode gerar a fatura REC- e transmitir a nota fiscal automaticamente via Focus NFe.'
                        : 'Existem requisitos fiscais ou cadastrais pendentes que impedem a emissão correta da nota fiscal:'}
                    </p>
                  </div>
                </div>

                {!validationData.valido && (
                  <ul className="mt-3 space-y-1 pl-9 list-disc text-xs text-amber-800">
                    {validationData.pendencias.map((pend, idx) => (
                      <li key={idx} className="font-medium">
                        {pend}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* DADOS DETALHADOS */}
              <div className="grid grid-cols-2 gap-3 text-sm border rounded-md p-3 bg-muted/20">
                <div>
                  <span className="text-xs text-muted-foreground block">Tomador / Cliente:</span>
                  <span className="font-medium">{validationData.cliente_nome}</span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">
                    {validationData.baseUsada != null && validationData.valorMensal != null
                      ? 'Base de cálculo da emissão:'
                      : 'Valor Mensal:'}
                  </span>
                  <span
                    className={
                      validationData.baseUsada != null && validationData.valorMensal != null
                        ? 'font-medium text-emerald-800'
                        : 'font-medium'
                    }
                  >
                    {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
                      validationData.baseUsada ?? validationData.valor_mensal ?? 0,
                    )}
                  </span>
                  {validationData.baseUsada != null && validationData.valorMensal != null && (
                    <span className="text-[11px] text-muted-foreground block">
                      Valor proporcional — encerrado em {validationData.dataEncerramento || '—'} (
                      {validationData.periodoRateio}); mensal integral{' '}
                      {new Intl.NumberFormat('pt-BR', {
                        style: 'currency',
                        currency: 'BRL',
                      }).format(validationData.valorMensal)}
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">
                    Dia de Emissão / Ref.:
                  </span>
                  <span className="font-medium">
                    Dia {validationData.dia_referencia} de cada mês
                  </span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">Itens na Composição:</span>
                  <span className="font-medium">
                    {validationData.itens_total} item(ns) vinculado(s)
                  </span>
                </div>
              </div>

              {/* CONFERÊNCIA AUTOMÁTICA DE RETENÇÃO DE ISS (Regra LC 116 art. 6º §2º II c/c LC 123 art. 21 §4º) */}
              {validationData.retencao_iss && (
                <div
                  className={`p-3 rounded-lg border text-xs space-y-1 ${
                    validationData.retencao_iss.deveReter
                      ? 'bg-amber-50/70 border-amber-200 text-amber-950 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-200'
                      : 'bg-emerald-50/60 border-emerald-200 text-emerald-950 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span className="font-semibold flex items-center gap-1.5 flex-wrap">
                      <span>Regra Fiscal de Retenção de ISS:</span>
                      <Badge
                        variant="outline"
                        className={
                          validationData.retencao_iss.deveReter
                            ? 'bg-amber-100 text-amber-900 border-amber-300 font-bold'
                            : 'bg-emerald-100 text-emerald-900 border-emerald-300 font-bold'
                        }
                      >
                        {validationData.retencao_iss.deveReter
                          ? `ISS retido pelo tomador — alíquota efetiva ${validationData.retencao_iss.aliquotaEfetivaIss.toFixed(2)}%`
                          : 'Não retida'}
                      </Badge>
                    </span>
                    <span className="text-[11px] font-mono text-muted-foreground">
                      Anexo III: {validationData.retencao_iss.aliquotaSimplesTotal.toFixed(2)}% (ISS{' '}
                      {validationData.retencao_iss.aliquotaEfetivaIss.toFixed(2)}%)
                    </span>
                  </div>
                  <p className="text-[11px] opacity-90 leading-relaxed">
                    {validationData.retencao_iss.motivo}
                  </p>
                </div>
              )}

              {/* RESULTADO DA EXECUÇÃO SE OCORREU */}
              {executionResult && (
                <div className="p-4 rounded-lg border bg-blue-50 border-blue-200 text-blue-950 space-y-2">
                  <div className="flex items-center gap-2">
                    <Send className="w-5 h-5 text-blue-600" />
                    <h5 className="font-semibold text-sm">Resultado da Execução:</h5>
                    <Badge variant="outline" className="border-blue-400 text-blue-800 font-bold">
                      {executionResult.status}
                    </Badge>
                  </div>
                  {executionResult.motivo && (
                    <p className="text-xs text-blue-900">{executionResult.motivo}</p>
                  )}

                  {executionResult.faturas && executionResult.faturas.length > 0 && (
                    <div className="space-y-1 mt-2">
                      <span className="text-xs font-semibold block">Fatura(s) Geradas (REC-):</span>
                      {executionResult.faturas.map((f, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between bg-white/70 p-2 rounded text-xs border border-blue-100"
                        >
                          <span className="font-mono font-bold text-primary">{f.numero}</span>
                          <span>{f.tipoDoc}</span>
                          <span className="font-medium">
                            {new Intl.NumberFormat('pt-BR', {
                              style: 'currency',
                              currency: 'BRL',
                            }).format(f.valor)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {executionResult.emissoes && executionResult.emissoes.length > 0 && (
                    <div className="space-y-1 mt-2">
                      <span className="text-xs font-semibold block">Transmissão Focus NFe:</span>
                      {executionResult.emissoes.map((em, idx) => (
                        <div
                          key={idx}
                          className={`p-2 rounded text-xs border ${
                            em.sucesso
                              ? 'bg-emerald-100/60 border-emerald-300 text-emerald-900'
                              : 'bg-rose-100/60 border-rose-300 text-rose-900'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold">{em.fatura}</span>
                            <span className="font-medium">
                              {em.sucesso ? 'Autorizada / Transmitida' : 'Falha no Envio'}
                            </span>
                          </div>
                          {em.referencia && (
                            <p className="text-[11px] opacity-80 mt-0.5">Ref: {em.referencia}</p>
                          )}
                          {em.erro && (
                            <p className="text-[11px] font-semibold text-rose-700 mt-0.5">
                              {em.erro}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <DialogFooter className="flex flex-col sm:flex-row gap-2 sm:justify-between items-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleValidate}
            disabled={loadingValidation || loadingExecution}
            className="w-full sm:w-auto"
          >
            <RotateCw className="w-4 h-4 mr-1.5" />
            Revalidar
          </Button>

          <div className="flex gap-2 w-full sm:w-auto">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="w-full sm:w-auto"
            >
              Fechar
            </Button>

            {validationData && validationData.valido && (
              <BotaoAcao
                estado={
                  executionResult && executionResult.status === 'SUCESSO_EMITIDO'
                    ? 'executada'
                    : 'disponivel'
                }
                labelDisponivel="Emitir Nota Agora (REC-)"
                labelExecutada="Nota Emitida ✓"
                iconDisponivel={<Play className="w-4 h-4 mr-1.5" />}
                variantDisponivel="default"
                className="bg-emerald-600 hover:bg-emerald-700 text-white w-full sm:w-auto"
                onClick={handleExecuteRoutine}
                loading={loadingExecution}
                disabled={Boolean(executionResult && executionResult.status === 'SUCESSO_EMITIDO')}
              />
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
