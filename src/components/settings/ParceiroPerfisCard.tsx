import { useEffect, useState } from 'react'
import { Building2, Loader2, Pencil, Plus, Save, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { SignatureUploadField } from '@/components/settings/SignatureUploadField'
import {
  PARCEIRO_PERFIL_VAZIO,
  type ParceiroPerfil,
  type ParceiroPerfilForm,
} from '@/services/parceiroPerfis'

/**
 * v0.0.725 — PERFIS DE EMPRESA PARCEIRA da Cobertura (Configurações).
 * Um perfil por empresa parceira (ex.: "Protege", "Ready Alarmes"), cada um com
 * nome, CNPJ, endereço, contato, logomarca e assinatura próprios. Cada perfil
 * marca para quais layouts serve ('protege' | 'ready'); o modal de Cobertura
 * lê automaticamente o perfil do layout escolhido.
 */

const LAYOUTS: { id: 'protege' | 'ready'; nome: string }[] = [
  { id: 'protege', nome: 'Protege' },
  { id: 'ready', nome: 'Ready Alarmes' },
]

function paraForm(p: ParceiroPerfil): ParceiroPerfilForm {
  return {
    rotulo: p.rotulo,
    layouts: [...p.layouts],
    nome: p.nome,
    cnpj: p.cnpj,
    endereco: p.endereco,
    contato_nome: p.contato_nome,
    contato_info: p.contato_info,
    assinatura_url: p.assinatura_url,
    logomarca_url: p.logomarca_url,
  }
}

export function ParceiroPerfisCard() {
  const { toast } = useToast()
  const [perfis, setPerfis] = useState<ParceiroPerfil[]>([])
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)
  /** id em edição; formAberto=true + id null = criação — estados separados: um
   * "editandoId === null" só servia para os dois e escondia o form de criação
   * (bug v0.0.725: botão "Novo perfil" não fazia nada). */
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [formAberto, setFormAberto] = useState(false)
  const [form, setForm] = useState<ParceiroPerfilForm>({ ...PARCEIRO_PERFIL_VAZIO })

  const carregar = async () => {
    setCarregando(true)
    try {
      const res = await pb
        .collection('parceiro_perfis')
        .getList<ParceiroPerfil>(1, 50, { sort: '-created' })
      setPerfis(res.items)
    } catch (err) {
      console.error('Erro ao carregar perfis de parceiro:', err)
      toast({ title: 'Erro ao carregar perfis', variant: 'destructive' })
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    void carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const abrirNovo = () => {
    setEditandoId(null)
    setForm({ ...PARCEIRO_PERFIL_VAZIO, layouts: ['protege'] })
    setFormAberto(true)
  }

  const abrirEdicao = (p: ParceiroPerfil) => {
    setEditandoId(p.id)
    setForm(paraForm(p))
    setFormAberto(true)
  }

  const cancelar = () => {
    setEditandoId(null)
    setForm({ ...PARCEIRO_PERFIL_VAZIO })
    setFormAberto(false)
  }

  const toggleLayout = (id: 'protege' | 'ready') => {
    setForm((f) => ({
      ...f,
      layouts: f.layouts.includes(id) ? f.layouts.filter((l) => l !== id) : [...f.layouts, id],
    }))
  }

  const salvar = async () => {
    if (!form.rotulo.trim()) {
      toast({ title: 'Informe o rótulo do perfil (ex.: Protege)', variant: 'destructive' })
      return
    }
    if (form.layouts.length === 0) {
      toast({
        title: 'Marque pelo menos um layout',
        description: 'O gerador usa o perfil marcado para o layout escolhido no modal.',
        variant: 'destructive',
      })
      return
    }
    setSalvando(true)
    try {
      const payload: ParceiroPerfilForm = {
        ...form,
        rotulo: form.rotulo.trim(),
        ativo: true,
      }
      if (editandoId) {
        await pb.collection('parceiro_perfis').update(editandoId, payload)
      } else {
        await pb.collection('parceiro_perfis').create(payload)
      }
      toast({ title: editandoId ? 'Perfil atualizado' : 'Perfil criado' })
      cancelar()
      await carregar()
    } catch (err: unknown) {
      console.error('Erro ao salvar perfil de parceiro:', err)
      const msg = err instanceof Error ? err.message : ''
      const resp = (err as { response?: { message?: string } }).response
      const detalhe =
        resp?.message ||
        (/rotulo/i.test(msg) ? 'Rótulo já usado por outro perfil (deve ser único).' : msg)
      toast({
        title: 'Erro ao salvar perfil',
        description: detalhe || 'Confira os campos e tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const excluir = async (p: ParceiroPerfil) => {
    // O perfil "Protege" veio do backfill da migration 1786695117800 (dados
    // reais em uso pelos documentos gerados) — exclusão exige confirmação
    // explícita digitando o rótulo.
    const ehProtege = p.rotulo.trim().toLowerCase() === 'protege'
    const msg = ehProtege
      ? `O perfil "Protege" tem dados reais usados nos documentos gerados. Para excluir, digite o rótulo do perfil:`
      : `Excluir o perfil "${p.rotulo}"?`
    if (ehProtege) {
      const resposta = window.prompt(msg)
      if (resposta === null) return
      if (resposta.trim() !== p.rotulo.trim()) {
        toast({
          title: 'Exclusão cancelada',
          description: 'O texto digitado não corresponde ao rótulo do perfil.',
          variant: 'destructive',
        })
        return
      }
    } else if (!window.confirm(msg)) {
      return
    }
    try {
      await pb.collection('parceiro_perfis').delete(p.id)
      if (editandoId === p.id) cancelar()
      await carregar()
      toast({ title: 'Perfil excluído' })
    } catch (err) {
      console.error('Erro ao excluir perfil:', err)
      toast({ title: 'Erro ao excluir perfil', variant: 'destructive' })
    }
  }

  /** Editando → dados do perfil; criando → form vazio. Antes do formAberto o
   * render dependia só de editandoId, que é null nos dois casos. */
  const mostrarForm = formAberto

  return (
    <div className="md:col-span-2 space-y-2.5 p-3.5 bg-slate-50 rounded-lg border border-slate-200 shadow-xs">
      <div className="flex items-center justify-between">
        <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
          <Building2 className="h-4 w-4 text-blue-800" /> Perfis de Empresa Parceira — Cobertura
        </Label>
        {editandoId === null && !formAberto && (
          <Button type="button" variant="outline" size="sm" onClick={abrirNovo}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Novo perfil
          </Button>
        )}
      </div>
      <p className="text-[10px] text-slate-500">
        Um perfil por empresa parceira (ex.: Protege, Ready Alarmes). No modal de Cobertura, cada
        layout usa automaticamente o perfil marcado para ele.
      </p>

      {carregando ? (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando perfis…
        </div>
      ) : (
        <div className="space-y-1.5">
          {perfis.length === 0 && editandoId === null && (
            <p className="text-xs text-slate-500">
              Nenhum perfil cadastrado. Cadastre um perfil por empresa parceira antes de gerar
              coberturas.
            </p>
          )}
          {perfis.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-1.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-900 truncate">{p.rotulo}</span>
                  {p.layouts.map((l) => (
                    <Badge key={l} variant="secondary" className="text-[10px] px-1 py-0">
                      {LAYOUTS.find((x) => x.id === l)?.nome ?? l}
                    </Badge>
                  ))}
                </div>
                <span className="text-[10px] text-slate-500 truncate block">
                  {p.nome || '—'} {p.cnpj ? `· ${p.cnpj}` : ''}{' '}
                  {p.contato_nome ? `· ${p.contato_nome}` : ''}
                </span>
              </div>
              <div className="flex gap-1 shrink-0">
                <Button type="button" variant="ghost" size="sm" onClick={() => abrirEdicao(p)}>
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => excluir(p)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {mostrarForm && (
        <div className="space-y-2.5 rounded-lg border border-blue-200 bg-white p-3">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-bold text-slate-900">
              {editandoId ? 'Editar perfil' : 'Novo perfil'}
            </Label>
            <Button type="button" variant="ghost" size="sm" onClick={cancelar}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Rótulo do perfil</Label>
              <Input
                value={form.rotulo}
                onChange={(e) => setForm({ ...form, rotulo: e.target.value })}
                placeholder='Ex.: "Protege" ou "Ready Alarmes"'
                className="h-9 text-xs bg-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Layouts que usam</Label>
              <div className="flex gap-2 pt-1">
                {LAYOUTS.map((l) => (
                  <label
                    key={l.id}
                    className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={form.layouts.includes(l.id)}
                      onChange={() => toggleLayout(l.id)}
                      className="h-3.5 w-3.5"
                    />
                    {l.nome}
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome / Razão Social</Label>
              <Input
                value={form.nome}
                onChange={(e) => setForm({ ...form, nome: e.target.value })}
                placeholder="Ex.: PROTEGE SEGURANÇA ELETRÔNICA LTDA"
                className="h-9 text-xs bg-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">CNPJ</Label>
              <Input
                value={form.cnpj}
                onChange={(e) => setForm({ ...form, cnpj: e.target.value })}
                placeholder="Ex.: 67.837.138/0001-10"
                className="h-9 text-xs bg-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Endereço</Label>
              <Input
                value={form.endereco}
                onChange={(e) => setForm({ ...form, endereco: e.target.value })}
                placeholder="Ex.: Rua Visconde de Ouro Preto, 72 - São Paulo SP"
                className="h-9 text-xs bg-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome do contato</Label>
              <Input
                value={form.contato_nome}
                onChange={(e) => setForm({ ...form, contato_nome: e.target.value })}
                placeholder="Ex.: Paulo Roberto"
                className="h-9 text-xs bg-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Contato (cargo/telefone/e-mail)
              </Label>
              <Input
                value={form.contato_info}
                onChange={(e) => setForm({ ...form, contato_info: e.target.value })}
                placeholder="Ex.: Depto Comercial · pauloo@protege.com.br"
                className="h-9 text-xs bg-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Assinatura</Label>
              <SignatureUploadField
                value={form.assinatura_url}
                onChange={(dataUrl) => setForm({ ...form, assinatura_url: dataUrl })}
                buttonLabel="Subir assinatura…"
                replaceLabel="Trocar assinatura"
                allowClear
                clearLabel="Remover assinatura"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Logomarca</Label>
              <SignatureUploadField
                value={form.logomarca_url}
                onChange={(dataUrl) => setForm({ ...form, logomarca_url: dataUrl })}
                buttonLabel="Subir logomarca…"
                replaceLabel="Trocar logomarca"
                allowClear
                clearLabel="Remover logomarca"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={cancelar}
              disabled={salvando}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={salvar}
              disabled={salvando}
              className="bg-teal-700 hover:bg-teal-800 text-white"
            >
              {salvando ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="mr-1.5 h-3.5 w-3.5" />
              )}
              Salvar perfil
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
