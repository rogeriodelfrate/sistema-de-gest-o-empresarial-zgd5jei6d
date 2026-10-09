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
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HelpCircle,
  Loader2,
  FileText,
  Info,
} from 'lucide-react'
import {
  importFiscalClassification,
  ImportClassificationResult,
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
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { toast } = useToast()

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0])
      setResult(null)
    }
  }

  const handleProcessImport = async () => {
    if (!file) return

    setLoading(true)
    try {
      const text = await file.text()
      const res = await importFiscalClassification(text, file.name)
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

  const handleClose = () => {
    setFile(null)
    setResult(null)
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
            <div className="border border-slate-200 rounded-lg overflow-hidden max-h-60 overflow-y-auto">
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
