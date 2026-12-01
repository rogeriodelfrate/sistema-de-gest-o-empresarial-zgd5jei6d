import React, { useEffect, useMemo, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { InvoiceModel } from '@/types/erp'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Loader2, RefreshCw, Search, ExternalLink } from 'lucide-react'

interface ResultadoConsulta {
  status: string
  mensagem: string
  url: string
}

// Rastreio de Notas: lista as notas que já têm número no provedor e consulta
// a situação atual na Focus (mesmo endpoint da listagem de faturas).
export function FiscalRastreioSection() {
  const [notas, setNotas] = useState<InvoiceModel[]>([])
  const [loading, setLoading] = useState(true)
  const [erroCarga, setErroCarga] = useState('')
  const [busca, setBusca] = useState('')
  const [consultandoId, setConsultandoId] = useState<string | null>(null)
  const [resultados, setResultados] = useState<Record<string, ResultadoConsulta>>({})

  useEffect(() => {
    let ativo = true
    pb.collection('invoices')
      .getList<InvoiceModel>(1, 100, {
        filter: 'numero_provedor != ""',
        sort: '-created',
      })
      .then((res) => {
        if (ativo) setNotas(res.items)
      })
      .catch((err) => {
        console.error('[FiscalRastreioSection] Erro ao carregar notas:', err)
        if (ativo) setErroCarga('Não foi possível carregar as notas com protocolo do provedor.')
      })
      .finally(() => {
        if (ativo) setLoading(false)
      })
    return () => {
      ativo = false
    }
  }, [])

  const notasFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    if (!termo) return notas
    return notas.filter(
      (n) =>
        (n.numero || '').toLowerCase().includes(termo) ||
        (n.numero_provedor || '').toLowerCase().includes(termo),
    )
  }, [notas, busca])

  const consultar = async (inv: InvoiceModel) => {
    const ref = inv.numero_provedor ? inv.numero_provedor.split(';')[0] : inv.numero || inv.id
    setConsultandoId(inv.id)
    try {
      const res = await pb.send(`/backend/v1/fiscal/nfe/${encodeURIComponent(ref)}/consultar`, {
        method: 'GET',
        // Rotas custom com $apis.requireAuth exigem "Bearer <token>" — o token
        // puro do SDK é rejeitado com 401 (padrão v0.0.871/872).
        headers: {
          Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
        },
      })
      if (!res?.ok) throw new Error(res?.error || 'Erro na consulta do provedor.')
      setResultados((prev) => ({
        ...prev,
        [inv.id]: {
          status: res.status || inv.status || '',
          mensagem: res.mensagem_sefaz || 'Situação consultada no provedor.',
          url: res.url_provedor || inv.url_provedor || '',
        },
      }))
    } catch (err: any) {
      setResultados((prev) => ({
        ...prev,
        [inv.id]: {
          status: inv.status || '',
          mensagem: err?.message || 'Falha ao consultar a situação na Focus.',
          url: inv.url_provedor || '',
        },
      }))
    } finally {
      setConsultandoId(null)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Rastreio de Notas</CardTitle>
        <CardDescription>
          Consulte a situação atual de cada nota na Focus NFe e veja o link do DANFE.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Buscar por número da nota ou protocolo"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>

        {erroCarga && (
          <Alert variant="destructive">
            <AlertDescription>{erroCarga}</AlertDescription>
          </Alert>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-8 text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Carregando notas...
          </div>
        ) : notasFiltradas.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Nenhuma nota com protocolo do provedor encontrada.
          </p>
        ) : (
          <div className="divide-y rounded-md border">
            {notasFiltradas.map((inv) => {
              const resultado = resultados[inv.id]
              const consultando = consultandoId === inv.id
              return (
                <div key={inv.id} className="space-y-2 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">Nota {inv.numero || inv.id}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        Protocolo: {inv.numero_provedor} · Provedor: {inv.provedor || 'focus_nfe'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {inv.status && <Badge variant="outline">{inv.status}</Badge>}
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={consultando}
                        onClick={() => consultar(inv)}
                      >
                        {consultando ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <RefreshCw className="mr-2 h-4 w-4" />
                        )}
                        Consultar situação
                      </Button>
                    </div>
                  </div>
                  {resultado && (
                    <div className="rounded-md bg-muted/50 p-2 text-sm">
                      <p>
                        <span className="font-medium">Situação:</span> {resultado.status || '—'}
                      </p>
                      <p className="text-muted-foreground">{resultado.mensagem}</p>
                      {resultado.url && (
                        <a
                          href={resultado.url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-primary underline"
                        >
                          <ExternalLink className="h-3 w-3" /> Abrir DANFE / documento
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
