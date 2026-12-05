import React, { useEffect, useMemo, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { Loader2, RefreshCw, Search, ShieldAlert, Clock } from 'lucide-react'

// Fatura travada antes da transmissão. A trava de soma fail-fast grava em
// historico_status a entrada { status_anterior: 'BLOQUEADO_SOMA_DIVERGENTE', ... }
// (o campo `status` do invoices só aceita o select fiscal — o status de bloqueio
// é registrado como "status de origem" no log de mudanças). Outras travas do
// pré-voo gravam o motivo em financeiro_status_detalhe / status_servico='Erro'.
interface EntradaBloqueio {
  data: string
  status_anterior: string
  novo_status?: string
  motivo?: string
  situacao_provedor?: string
}

interface FaturaTravada {
  id: string
  numero: string
  status: string
  contrato_id: string
  cliente: string
  valor: number
  valor_servicos: number
  valor_produtos: number
  updated: string
  created: string
  financeiro_status_detalhe: string
  observacoes: string
  historico_status: EntradaBloqueio[] | string | null
  status_servico?: string
  status_produto?: string
  expand?: {
    cliente?: { id: string; nome?: string; razao_social?: string }
    contrato_id?: { id: string; numero?: string; nome?: string; objeto?: string }
  }
}

const STATUS_BLOQUEIO = 'BLOQUEADO_SOMA_DIVERGENTE'

// Extrai as entradas de bloqueio persistidas no historico_status da fatura.
export function extrairBloqueios(fat: FaturaTravada): EntradaBloqueio[] {
  let arr: EntradaBloqueio[] = []
  if (Array.isArray(fat.historico_status)) arr = fat.historico_status as EntradaBloqueio[]
  else if (typeof fat.historico_status === 'string' && fat.historico_status.trim()) {
    try {
      const parsed = JSON.parse(fat.historico_status)
      if (Array.isArray(parsed)) arr = parsed as EntradaBloqueio[]
    } catch (_) {
      // histórico corrompido — ignora
    }
  }
  return arr.filter((e) => e && String(e.status_anterior || '') === STATUS_BLOQUEIO)
}

// Se a fatura está travada agora: bloqueio no histórico OU pendência de
// pré-voo registrada (status Erro + motivo detalhado), como na rotina do cron.
export function faturaEstaTravada(fat: FaturaTravada): boolean {
  if (extrairBloqueios(fat).length > 0) return true
  const motivo = String(fat.financeiro_status_detalhe || '')
  if (!motivo) return false
  const emErro =
    String(fat.status_servico || '') === 'Erro' || String(fat.status_produto || '') === 'Erro'
  return emErro && motivo.indexOf('Verificação pré-emissão') !== -1
}

// Motivo legível da trava, na ordem de prioridade em que o sistema grava.
export function motivoTravamento(fat: FaturaTravada): { tipo: string; texto: string } {
  const bloqueios = extrairBloqueios(fat)
  if (bloqueios.length > 0) {
    const b = bloqueios[0]
    return {
      tipo: STATUS_BLOQUEIO,
      texto: b.motivo || 'Soma das notas diverge do valor mensal do contrato.',
    }
  }
  return {
    tipo: 'PRE_FLIGHT',
    texto:
      String(fat.financeiro_status_detalhe || '').replace(
        /^Verificação pré-emissão[^:]*:\s*/,
        '',
      ) || 'Bloqueio na verificação pré-emissão.',
  }
}

export function EmissaoTravadasSection() {
  const [faturas, setFaturas] = useState<FaturaTravada[]>([])
  const [loading, setLoading] = useState(true)
  const [erroCarga, setErroCarga] = useState('')
  const [busca, setBusca] = useState('')

  const carregar = () => {
    setLoading(true)
    let ativo = true
    pb.collection('invoices')
      .getFullList<FaturaTravada>({
        filter:
          '(status = "Rascunho" || status = "Emitida" || status = "Vencida") && (status_servico = "Erro" || status_produto = "Erro" || financeiro_status_detalhe ~ "Verificação pré-emissão")',
        sort: '-updated',
        expand: 'cliente,contrato_id',
      })
      .then((res) => {
        if (ativo)
          setFaturas((res as unknown as FaturaTravada[]).filter((f) => faturaEstaTravada(f)))
      })
      .catch((err) => {
        console.error('[EmissaoTravadas] erro ao carregar:', err)
        if (ativo) setErroCarga('Não foi possível carregar as emissões travadas.')
      })
      .finally(() => {
        if (ativo) setLoading(false)
      })
    return () => {
      ativo = false
    }
  }

  useEffect(() => {
    const cleanup = carregar()
    return cleanup
  }, [])

  const faturasFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    if (!termo) return faturas
    return faturas.filter((f) => {
      const cliente = f.expand?.cliente?.nome || f.expand?.cliente?.razao_social || ''
      const contrato = f.expand?.contrato_id?.numero || ''
      return (
        (f.numero || '').toLowerCase().includes(termo) ||
        cliente.toLowerCase().includes(termo) ||
        contrato.toLowerCase().includes(termo)
      )
    })
  }, [faturas, busca])

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-amber-600" /> Emissões travadas
        </CardTitle>
        <CardDescription>
          Emissões bloqueadas antes de qualquer transmissão ao provedor — trava de soma divergente
          (BLOQUEADO_SOMA_DIVERGENTE) ou verificação pré-emissão falha. Leitura apenas: nenhum
          desbloqueio por aqui.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Buscar por fatura, cliente ou contrato"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
          <Button variant="outline" size="sm" onClick={carregar} disabled={loading}>
            {loading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="mr-2 h-4 w-4" />
            )}
            Atualizar
          </Button>
        </div>

        {erroCarga && (
          <Alert variant="destructive">
            <AlertDescription>{erroCarga}</AlertDescription>
          </Alert>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-8 text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Carregando emissões travadas...
          </div>
        ) : faturasFiltradas.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Nenhuma emissão travada no momento. 👍
          </p>
        ) : (
          <div className="divide-y rounded-md border">
            {faturasFiltradas.map((fat) => {
              const motivo = motivoTravamento(fat)
              const bloqueios = extrairBloqueios(fat)
              const clienteNome =
                fat.expand?.cliente?.nome || fat.expand?.cliente?.razao_social || '—'
              const contratoNum = fat.expand?.contrato_id?.numero || ''
              const valorComposicao = [fat.valor_servicos, fat.valor_produtos]
                .filter((v) => Number(v) > 0)
                .map((v) => formatCurrency(Number(v)))
                .join(' + ')
              return (
                <div key={fat.id} className="space-y-2 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">
                        Fatura {fat.numero || fat.id}
                        {contratoNum && (
                          <span className="ml-2 text-xs text-muted-foreground">
                            contrato {contratoNum}
                          </span>
                        )}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        Cliente: {clienteNome} · {formatCurrency(Number(fat.valor || 0))}
                        {valorComposicao ? ` (${valorComposicao})` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant="outline"
                        className="border-amber-300 bg-amber-50 text-amber-800"
                      >
                        {motivo.tipo}
                      </Badge>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {formatDate(fat.updated || fat.created)}
                      </span>
                    </div>
                  </div>
                  <div className="rounded-md border border-amber-200 bg-amber-50/60 p-2 text-sm">
                    <p className="font-medium text-amber-900">Motivo do bloqueio</p>
                    <p className="whitespace-pre-wrap text-amber-900/90">{motivo.texto}</p>
                    {bloqueios.length > 1 && (
                      <p className="mt-1 text-xs text-amber-800">
                        + {bloqueios.length - 1} bloqueio(s) anterior(es) no histórico desta fatura.
                      </p>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
