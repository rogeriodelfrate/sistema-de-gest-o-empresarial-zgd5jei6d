// Configurações › DP › Tabelas Legais (Fase 2 do DP).
// Edição das tabelas INSS/IRRF/FGTS com vigência — coleção folha_tabela_legal
// (migration 1786695118022). Extensão modular: nada do SettingsPage validado é
// reescrito, a aba apenas é importada lá.

import { useCallback, useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import {
  criarTabelaLegal,
  listarTabelasLegais,
  salvarTabelaLegal,
  type FaixaTabela,
  type FolhaTabelaLegal,
} from '@/services/folhaCalculoService'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

type TipoTabela = 'inss' | 'irrf' | 'fgts'

const rotuloTipo: Record<TipoTabela, string> = {
  inss: 'INSS',
  irrf: 'IRRF',
  fgts: 'FGTS',
}

const TabelasLegaisTab = () => {
  const { toast } = useToast()
  const [tabelas, setTabelas] = useState<FolhaTabelaLegal[]>([])
  const [carregando, setCarregando] = useState(true)
  const [editando, setEditando] = useState<FolhaTabelaLegal | null>(null)
  const [novaFaixaJson, setNovaFaixaJson] = useState('')
  const [novaVigencia, setNovaVigencia] = useState('')
  const [criando, setCriando] = useState<TipoTabela | null>(null)
  const [novoValorFgts, setNovoValorFgts] = useState(8)
  const [salvando, setSalvando] = useState(false)

  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      setTabelas(await listarTabelasLegais())
    } catch (err) {
      console.error('Erro ao carregar tabelas legais:', err)
      toast({ title: 'Erro ao carregar tabelas legais', variant: 'destructive' })
    } finally {
      setCarregando(false)
    }
  }, [toast])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const inicioMesAtual = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`

  const abrirNova = (tipo: TipoTabela) => {
    setCriando(tipo)
    setNovaVigencia(inicioMesAtual)
    setNovaFaixaJson('')
    setNovoValorFgts(8)
  }

  const salvarNova = async () => {
    if (!criando) return
    try {
      const parsed: unknown = criando === 'fgts' ? [] : JSON.parse(novaFaixaJson)
      if (criando !== 'fgts' && (!Array.isArray(parsed) || parsed.length === 0))
        throw new Error('não é uma lista de faixas')
      await criarTabelaLegal({
        tabela: criando,
        vigencia_inicio: novaVigencia,
        vigencia_fim: '',
        faixas_json: JSON.stringify(parsed),
        valor: criando === 'fgts' ? novoValorFgts : 0,
        descricao: `${rotuloTipo[criando]} — nova vigência`,
        ativo: true,
      })
      toast({ title: `${rotuloTipo[criando]} criado com vigência ${novaVigencia}` })
      setCriando(null)
      await carregar()
    } catch (err) {
      toast({
        title: 'JSON inválido',
        description:
          err instanceof Error
            ? err.message
            : 'Use um array de faixas [{"ate":..., "aliquota":..., "deducao":...}]',
        variant: 'destructive',
      })
    }
  }

  const salvarEdicao = async () => {
    if (!editando) return
    setSalvando(true)
    try {
      const parsed: unknown = JSON.parse(editando.faixas_json)
      if (!Array.isArray(parsed) || parsed.length === 0)
        throw new Error('não é uma lista de faixas')
      await salvarTabelaLegal(editando.id, {
        vigencia_inicio: editando.vigencia_inicio,
        vigencia_fim: editando.vigencia_fim,
        faixas_json: JSON.stringify(parsed),
        valor: Number(editando.valor) || 0,
        ativo: editando.ativo,
      })
      toast({ title: 'Tabela salva' })
      setEditando(null)
      await carregar()
    } catch (err) {
      toast({
        title: 'Erro ao salvar',
        description: err instanceof Error ? err.message : 'JSON de faixas inválido',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const descreverFaixas = (faixasJson: string): string => {
    try {
      const parsed: unknown = JSON.parse(faixasJson)
      if (!Array.isArray(parsed)) return '—'
      const faixas = parsed as FaixaTabela[]
      return faixas
        .map((f) =>
          f.acima !== undefined
            ? `acima de ${(f.acima ?? 0).toFixed(2)}: ${(f.aliquota * 100).toFixed(1)}%`
            : `até ${(f.ate ?? 0).toFixed(2)}: ${(f.aliquota * 100).toFixed(1)}%`,
        )
        .join(' · ')
    } catch {
      return '—'
    }
  }

  if (carregando) {
    return <p className="p-4 text-sm text-muted-foreground">Carregando tabelas legais…</p>
  }

  const porTipo = (tipo: TipoTabela) =>
    tabelas
      .filter((t) => t.tabela === tipo)
      .sort((a, b) => b.vigencia_inicio.localeCompare(a.vigencia_inicio))

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Tabelas usadas pelo motor de cálculo da folha. Cada nova vigência é um novo registro — o
        cálculo usa a vigência mais recente iniciada até a competência. Nunca edite a faixa de uma
        vigência já usada: crie uma nova.
      </p>
      {(['inss', 'irrf', 'fgts'] as TipoTabela[]).map((tipo) => (
        <Card key={tipo}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-base">{rotuloTipo[tipo]}</CardTitle>
            <Button size="sm" variant="outline" onClick={() => abrirNova(tipo)}>
              Nova vigência
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {porTipo(tipo).length === 0 && (
              <p className="text-sm text-muted-foreground">Nenhuma vigência cadastrada.</p>
            )}
            {porTipo(tipo).map((t) => (
              <div
                key={t.id}
                className="flex flex-col gap-1 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">
                      Vigência a partir de {t.vigencia_inicio}
                    </span>
                    {t.ativo ? (
                      <Badge variant="default">ativa</Badge>
                    ) : (
                      <Badge variant="secondary">inativa</Badge>
                    )}
                    {t.vigencia_fim && <Badge variant="outline">até {t.vigencia_fim}</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {tipo === 'fgts' ? `Alíquota: ${t.valor}%` : descreverFaixas(t.faixas_json)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditando({ ...t })
                    setNovaFaixaJson('')
                  }}
                >
                  Editar
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      ))}

      {/* ---- dialog de edição ---- */}
      <Dialog open={!!editando} onOpenChange={(open) => !open && setEditando(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Editar {editando ? rotuloTipo[editando.tabela as TipoTabela] : ''} — vigência{' '}
              {editando?.vigencia_inicio}
            </DialogTitle>
            <DialogDescription>
              Faixas em JSON: array de {'{'}"ate"|"acima", "aliquota", "deducao"{'}'} — alíquota em
              decimal (0.075 = 7,5%).
            </DialogDescription>
          </DialogHeader>
          {editando && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="vig-inicio">Início da vigência</Label>
                  <Input
                    id="vig-inicio"
                    type="date"
                    value={editando.vigencia_inicio}
                    onChange={(e) => setEditando({ ...editando, vigencia_inicio: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="vig-fim">Fim (opcional)</Label>
                  <Input
                    id="vig-fim"
                    type="date"
                    value={editando.vigencia_fim}
                    onChange={(e) => setEditando({ ...editando, vigencia_fim: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="faixas-json">Faixas (JSON)</Label>
                <Textarea
                  id="faixas-json"
                  rows={8}
                  className="font-mono text-xs"
                  value={editando.faixas_json}
                  onChange={(e) => setEditando({ ...editando, faixas_json: e.target.value })}
                />
              </div>
              {editando.tabela === 'fgts' && (
                <div className="space-y-1">
                  <Label htmlFor="fgts-valor">Alíquota FGTS (%)</Label>
                  <Input
                    id="fgts-valor"
                    type="number"
                    step="0.5"
                    value={editando.valor}
                    onChange={(e) => setEditando({ ...editando, valor: Number(e.target.value) })}
                  />
                </div>
              )}
              <div className="flex items-center gap-2">
                <Switch
                  id="tabela-ativa"
                  checked={editando.ativo}
                  onCheckedChange={(v) => setEditando({ ...editando, ativo: v })}
                />
                <Label htmlFor="tabela-ativa">Ativa (usada pelo cálculo)</Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditando(null)}>
              Cancelar
            </Button>
            <Button onClick={() => void salvarEdicao()} disabled={salvando}>
              {salvando ? 'Salvando…' : 'Salvar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---- dialog de nova vigência ---- */}
      <Dialog open={!!criando} onOpenChange={(open) => !open && setCriando(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Nova vigência — {criando ? rotuloTipo[criando] : ''}</DialogTitle>
            <DialogDescription>
              A vigência mais recente iniciada até a competência é a usada pelo cálculo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="nova-vig">Início da vigência</Label>
              <Input
                id="nova-vig"
                type="date"
                value={novaVigencia}
                onChange={(e) => setNovaVigencia(e.target.value)}
              />
            </div>
            {criando === 'fgts' ? (
              <div className="space-y-1">
                <Label htmlFor="novo-fgts">Alíquota (%)</Label>
                <Input
                  id="novo-fgts"
                  type="number"
                  step="0.5"
                  value={novoValorFgts}
                  onChange={(e) => setNovoValorFgts(Number(e.target.value) || 0)}
                />
              </div>
            ) : (
              <div className="space-y-1">
                <Label htmlFor="novo-json">Faixas (JSON)</Label>
                <Textarea
                  id="novo-json"
                  rows={8}
                  className="font-mono text-xs"
                  placeholder='[{"ate": 1412.00, "aliquota": 0.075, "deducao": 0}, …]'
                  value={novaFaixaJson}
                  onChange={(e) => setNovaFaixaJson(e.target.value)}
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCriando(null)}>
              Cancelar
            </Button>
            <Button onClick={() => void salvarNova()}>Criar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default TabelasLegaisTab
