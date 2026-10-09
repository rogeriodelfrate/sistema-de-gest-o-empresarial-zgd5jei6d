import React, { useState, useRef } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  Upload,
  FileSpreadsheet,
  AlertTriangle,
  Loader2,
  Info,
  Trash2,
  Building2,
  Check,
  CheckCircle2,
} from 'lucide-react'
import {
  importFiscalClassification,
  ImportClassificationResult,
  processUnclassifiedItems,
  ProcessUnclassifiedActionSummary,
  EXPECTED_HEADERS_DESCRIPTION,
} from '@/services/fiscalImportExportService'
import { useToast } from '@/hooks/use-toast'

interface ImportFiscalDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void
}

export function ImportFiscalDialog({ open, onOpenChange, onSuccess }: ImportFiscalDialogProps) {
  const [file, setFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<ImportClassificationResult | null>(null)
  const [processingAction, setProcessingAction] = useState(false)
  const [actionSummary, setActionSummary] = useState<ProcessUnclassifiedActionSummary | null>(null)
  const [showConfirmDelete, setShowConfirmDelete] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { toast } = useToast()

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0])
      setResult(null)
      setActionSummary(null)
      setShowConfirmDelete(false)
    }
  }

  const handleProcessImport = async () => {
    if (!file) return

    setLoading(true)
    try {
      const res = await importFiscalClassification(file)
      setResult(res)

      if (res.updatedCount > 0 || res.markedNonBillableCount > 0) {
        toast({
          title: 'Classificação fiscal atualizada!',
          description: `${res.updatedCount} serviços atualizados, ${res.markedNonBillableCount} marcados como uso interno.`,
        })
        onSuccess()
      } else {
        toast({
          title: 'Importação concluída',
          description: 'Nenhum registro foi alterado (verifique o relatório na tela).',
        })
      }
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao importar planilha',
        description: err?.message || 'Falha ao processar o arquivo.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  const handleExecuteUnclassifiedAction = async (action: 'delete' | 'mark_non_billable') => {
    if (!result || result.unclassifiedItems.length === 0) return

    setProcessingAction(true)
    try {
      const summary = await processUnclassifiedItems(result.unclassifiedItems, action)
      setActionSummary(summary)
      setShowConfirmDelete(false)

      if (action === 'delete') {
        toast({
          title: 'Ação executada com sucesso',
          description: `${summary.deletedCount} excluídos, ${summary.preservedBecauseReferencedCount} convertidos para uso interno por estarem em orçamentos/OS.`,
        })
      } else {
        toast({
          title: 'Itens atualizados',
          description: `${summary.markedNonBillableCount} serviços marcados como uso interno.`,
        })
      }

      onSuccess()
    } catch (err: any) {
      toast({
        title: 'Erro ao processar ação',
        description: err?.message || 'Falha na operação.',
        variant: 'destructive',
      })
    } finally {
      setProcessingAction(false)
    }
  }

  const handleClose = () => {
    setFile(null)
    setResult(null)
    setActionSummary(null)
    setShowConfirmDelete(false)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? handleClose() : onOpenChange(true))}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-teal-50 text-teal-700">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">
                Importar Classificação Fiscal de Serviços
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Faça o upload da planilha XLSX ou CSV preenchida com os códigos fiscais municipais e
                LC 116.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {!result ? (
          <div className="space-y-4 py-2">
            {/* Instruções */}
            <Alert className="bg-slate-50 border-slate-200 text-xs">
              <Info className="h-4 w-4 text-teal-700" />
              <AlertTitle className="font-semibold text-slate-800 text-xs">
                Regras de Correspondência
              </AlertTitle>
              <AlertDescription className="text-slate-600 space-y-1 mt-1 text-[11px]">
                <p>
                  • <strong>Correspondência:</strong> Feita pela coluna <code>Código</code> (ex:
                  SVC-0009).
                </p>
                <p>
                  • <strong>Células vazias:</strong> Não apagam valores já existentes no catálogo.
                </p>
                <p>
                  • <strong>Não Faturável / Uso Interno:</strong> Se preencher "NÃO FATURÁVEL" ou
                  "uso interno" no Código LC ou preencher "SIM" na coluna Não Faturável, o serviço
                  será marcado como <em>Uso interno</em> e excluído de exigências fiscais.
                </p>
                <p>
                  • <strong>Formato:</strong> Aceita arquivos CSV (delimitados por ponto-e-vírgula{' '}
                  <code>;</code> com UTF-8) ou XML de planilha.
                </p>
              </AlertDescription>
            </Alert>

            {/* Dropzone / Upload Input */}
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-slate-300 hover:border-teal-500 rounded-xl p-6 text-center cursor-pointer transition-colors bg-slate-50/50 hover:bg-teal-50/20"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls,.xml,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={handleFileChange}
                className="hidden"
              />
              <Upload className="h-8 w-8 text-teal-600 mx-auto mb-2" />
              {file ? (
                <div>
                  <p className="text-xs font-semibold text-slate-800">{file.name}</p>
                  <p className="text-[10px] text-slate-500">
                    {(file.size / 1024).toFixed(1)} KB — Clique para trocar de arquivo
                  </p>
                </div>
              ) : (
                <div>
                  <p className="text-xs font-semibold text-slate-700">
                    Selecione o arquivo da sua máquina
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Suporta planilha devolvida em .CSV ou .XLSX
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Relatório Detalhado de Importação */
          <div className="space-y-4 py-2">
            {result.processedSheetName && (
              <div className="text-[11px] text-slate-500 flex items-center gap-1.5 bg-slate-50 p-2 rounded border border-slate-200">
                <FileSpreadsheet className="h-3.5 w-3.5 text-teal-600" />
                <span>
                  Aba processada:{' '}
                  <strong className="text-slate-800 font-medium">
                    {result.processedSheetName}
                  </strong>{' '}
                  ({result.totalProcessed} itens analisados)
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 text-center">
                <div className="text-xl font-bold text-emerald-800">{result.updatedCount}</div>
                <div className="text-[10px] font-medium text-emerald-700">Atualizados</div>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-center">
                <div className="text-xl font-bold text-amber-800">
                  {result.markedNonBillableCount}
                </div>
                <div className="text-[10px] font-medium text-amber-700">Uso Interno</div>
              </div>
              <div className="bg-slate-100 border border-slate-200 rounded-lg p-2.5 text-center">
                <div className="text-xl font-bold text-slate-700">{result.ignoredCount}</div>
                <div className="text-[10px] font-medium text-slate-600">Sem Alteração</div>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-lg p-2.5 text-center">
                <div className="text-xl font-bold text-rose-800">{result.notFoundCodes.length}</div>
                <div className="text-[10px] font-medium text-rose-700">Não Encontrados</div>
              </div>
            </div>

            {/* SEÇÃO NOVA: Itens Não Classificados e Ações Solicitadas pelo Usuário */}
            {result.unclassifiedItems.length > 0 && !actionSummary && (
              <div className="bg-amber-50/90 border border-amber-300 rounded-xl p-3.5 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-bold text-amber-950">
                      Itens sem classificação na planilha ({result.unclassifiedItems.length})
                    </h4>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      Estes serviços vieram sem Código LC e sem Código Municipal preenchidos.
                      Escolha o que fazer com eles:
                    </p>
                  </div>
                </div>

                {/* Lista colapsável / prévia dos itens não classificados */}
                <div className="bg-white rounded-md border border-amber-200 max-h-36 overflow-y-auto text-[11px] divide-y divide-amber-100">
                  {result.unclassifiedItems.map((item) => (
                    <div key={item.id} className="p-2 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900">
                          {item.codigo}
                        </span>
                        <span className="text-slate-700">{item.nome}</span>
                      </div>
                      {item.grupoNome && (
                        <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                          {item.grupoNome}
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {!showConfirmDelete ? (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={processingAction}
                      onClick={() => handleExecuteUnclassifiedAction('mark_non_billable')}
                      className="text-xs border-purple-300 text-purple-900 bg-purple-50 hover:bg-purple-100 h-8"
                    >
                      <Building2 className="mr-1.5 h-3.5 w-3.5 text-purple-700" />
                      Marcar todos como Uso Interno
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={processingAction}
                      onClick={() => setShowConfirmDelete(true)}
                      className="text-xs bg-rose-700 hover:bg-rose-800 text-white h-8"
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                      Excluir itens do catálogo...
                    </Button>
                  </div>
                ) : (
                  <div className="bg-rose-50 border border-rose-300 rounded-lg p-3 space-y-2">
                    <p className="text-xs font-semibold text-rose-900">
                      Confirmar exclusão de {result.unclassifiedItems.length} itens?
                    </p>
                    <p className="text-[11px] text-rose-700 leading-relaxed">
                      A exclusão de itens do catálogo é definitiva. Se algum item estiver vinculado
                      a orçamentos, propostas ou ordens de serviço existentes, ele{' '}
                      <strong>NÃO será excluído</strong> para preservar seu histórico — em vez
                      disso, será automaticamente convertido para{' '}
                      <em>Uso interno (não faturável)</em>.
                    </p>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={processingAction}
                        onClick={() => setShowConfirmDelete(false)}
                        className="text-xs h-7"
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={processingAction}
                        onClick={() => handleExecuteUnclassifiedAction('delete')}
                        className="bg-rose-700 hover:bg-rose-800 text-white text-xs h-7"
                      >
                        {processingAction ? (
                          <>
                            <Loader2 className="mr-1.5 h-3 w-3 animate-spin" /> Excluindo...
                          </>
                        ) : (
                          'Sim, excluir definitivamente'
                        )}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Resumo da Ação em Itens Não Classificados executada */}
            {actionSummary && (
              <Alert className="bg-teal-50 border-teal-300 text-teal-900 text-xs">
                <CheckCircle2 className="h-4 w-4 text-teal-600" />
                <AlertTitle className="font-bold text-xs">
                  Ação em itens não classificados concluída
                </AlertTitle>
                <AlertDescription className="text-[11px] mt-1 space-y-1">
                  <p>• {actionSummary.deletedCount} item(ns) excluído(s) definitivamente.</p>
                  {actionSummary.preservedBecauseReferencedCount > 0 && (
                    <p className="text-amber-800 font-medium">
                      • {actionSummary.preservedBecauseReferencedCount} item(ns) preservado(s) e
                      convertido(s) para uso interno por estarem referenciados em orçamentos,
                      propostas ou ordens de serviço.
                    </p>
                  )}
                  {actionSummary.markedNonBillableCount > 0 && (
                    <p>
                      • {actionSummary.markedNonBillableCount} item(ns) marcado(s) como uso interno.
                    </p>
                  )}
                </AlertDescription>
              </Alert>
            )}

            {/* Lista de Não Encontrados */}
            {result.notFoundCodes.length > 0 && (
              <Alert
                variant="destructive"
                className="bg-rose-50 border-rose-300 text-rose-900 py-2 text-xs"
              >
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                <AlertTitle className="font-semibold text-xs">
                  Códigos não encontrados no catálogo ({result.notFoundCodes.length}):
                </AlertTitle>
                <AlertDescription className="text-[11px] mt-1 font-mono break-words">
                  {result.notFoundCodes.join(', ')}
                </AlertDescription>
              </Alert>
            )}

            {/* Lista com o resumo dos itens processados */}
            <div className="border border-slate-200 rounded-lg overflow-hidden max-h-56 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Código</th>
                    <th className="px-3 py-2">Descrição</th>
                    <th className="px-3 py-2 text-center">Resultado</th>
                    <th className="px-3 py-2">Alterações aplicadas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.details.map((d, i) => (
                    <tr key={i} className="hover:bg-slate-50/50">
                      <td className="px-3 py-2 font-mono font-medium text-slate-800">{d.codigo}</td>
                      <td
                        className="px-3 py-2 text-slate-600 truncate max-w-[200px]"
                        title={d.nome}
                      >
                        {d.nome || '-'}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {d.action === 'updated' && (
                          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200">
                            Atualizado
                          </Badge>
                        )}
                        {d.action === 'marked_non_billable' && (
                          <Badge className="bg-amber-100 text-amber-800 border-amber-200">
                            Uso interno
                          </Badge>
                        )}
                        {d.action === 'not_found' && (
                          <Badge className="bg-rose-100 text-rose-800 border-rose-200">
                            Não encontrado
                          </Badge>
                        )}
                        {d.action === 'skipped' && (
                          <Badge variant="outline" className="text-slate-500 border-slate-200">
                            Células vazias
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-2 text-[11px] font-mono text-slate-500">
                        {d.changes
                          ? Object.entries(d.changes)
                              .map(([k, v]) => `${k}: ${v}`)
                              .join(' | ')
                          : 'Nenhuma'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t border-slate-100">
          {!result ? (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={loading}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={!file || loading}
                onClick={handleProcessImport}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Processando...
                  </>
                ) : (
                  <>
                    <Upload className="mr-1.5 h-3.5 w-3.5" /> Importar e Aplicar
                  </>
                )}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              onClick={handleClose}
              className="bg-teal-700 hover:bg-teal-800 text-white text-xs"
            >
              Fechar Relatório
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
