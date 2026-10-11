import React, { useState, useEffect } from 'react'
import {
  Users2,
  Plus,
  Trash2,
  ExternalLink,
  Mail,
  Phone,
  MapPin,
  DollarSign,
  FileText,
  Search,
  Globe,
  Filter,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { RhTalentPoolModel, TalentStatus } from '@/types/erp'
import { formatCurrency, formatPhone } from '@/lib/formatters'

const STATUS_LIST: TalentStatus[] = [
  'Novo',
  'Triagem',
  'Entrevista',
  'Banco de Reserva',
  'Contratado',
  'Desqualificado',
]

interface RhTalentosTabProps {
  canManage: boolean
}

export function RhTalentosTab({ canManage }: RhTalentosTabProps) {
  const { toast } = useToast()
  const [talents, setTalents] = useState<RhTalentPoolModel[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('todos')
  const [showAddModal, setShowAddModal] = useState(false)
  const [saving, setSaving] = useState(false)

  // Form states
  const [nomeCompleto, setNomeCompleto] = useState('')
  const [email, setEmail] = useState('')
  const [telefone, setTelefone] = useState('')
  const [cidadeUf, setCidadeUf] = useState('')
  const [cargoInteresse, setCargoInteresse] = useState('')
  const [pretensaoSalarial, setPretensaoSalarial] = useState('')
  const [status, setStatus] = useState<TalentStatus>('Novo')
  const [resumoExperiencia, setResumoExperiencia] = useState('')
  const [linkedinPortfolio, setLinkedinPortfolio] = useState('')
  const [observacoesRh, setObservacoesRh] = useState('')
  const [origem, setOrigem] = useState('Cadastro Interno')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)

  const loadTalents = async () => {
    setLoading(true)
    try {
      const records = await pb.collection('rh_talent_pool').getFullList<RhTalentPoolModel>({
        sort: '-created',
      })
      setTalents(records)
    } catch (err) {
      console.error('Erro ao carregar banco de talentos:', err)
      toast({
        title: 'Erro ao carregar talentos',
        description: 'Não foi possível carregar os currículos.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadTalents()
  }, [])

  const handleSaveTalent = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!nomeCompleto.trim() || !email.trim() || !cargoInteresse.trim()) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Nome, e-mail e cargo de interesse são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      const formData = new FormData()
      formData.append('nome_completo', nomeCompleto.trim())
      formData.append('email', email.trim().toLowerCase())
      formData.append('cargo_interesse', cargoInteresse.trim())
      formData.append('status', status)
      formData.append('origem', origem)
      if (telefone) formData.append('telefone', telefone.trim())
      if (cidadeUf) formData.append('cidade_uf', cidadeUf.trim())
      if (pretensaoSalarial) formData.append('pretensao_salarial', pretensaoSalarial)
      if (resumoExperiencia) formData.append('resumo_experiencia', resumoExperiencia.trim())
      if (linkedinPortfolio) formData.append('linkedin_portfolio', linkedinPortfolio.trim())
      if (observacoesRh) formData.append('observacoes_rh', observacoesRh.trim())
      if (selectedFile) formData.append('curriculo_arquivo', selectedFile)

      await pb.collection('rh_talent_pool').create(formData)

      toast({
        title: 'Candidato cadastrado',
        description: 'Talento adicionado ao banco de currículos com sucesso.',
      })

      // Reset
      setNomeCompleto('')
      setEmail('')
      setTelefone('')
      setCidadeUf('')
      setCargoInteresse('')
      setPretensaoSalarial('')
      setStatus('Novo')
      setResumoExperiencia('')
      setLinkedinPortfolio('')
      setObservacoesRh('')
      setSelectedFile(null)
      setShowAddModal(false)
      loadTalents()
    } catch (err) {
      console.error('Erro ao cadastrar talento:', err)
      toast({
        title: 'Erro ao salvar candidato',
        description: 'Houve uma falha ao gravar os dados do candidato.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleUpdateStatus = async (talentId: string, newStatus: TalentStatus) => {
    try {
      await pb.collection('rh_talent_pool').update(talentId, { status: newStatus })
      setTalents((prev) => prev.map((t) => (t.id === talentId ? { ...t, status: newStatus } : t)))
      toast({
        title: 'Status atualizado',
        description: `Candidato movido para ${newStatus}.`,
      })
    } catch (err) {
      console.error('Erro ao atualizar status:', err)
    }
  }

  const handleDeleteTalent = async (id: string) => {
    if (!confirm('Deseja excluir este candidato do banco de talentos?')) return
    try {
      await pb.collection('rh_talent_pool').delete(id)
      toast({
        title: 'Candidato removido',
        description: 'Registro excluído do banco de talentos.',
      })
      loadTalents()
    } catch (err) {
      console.error('Erro ao deletar talento:', err)
    }
  }

  const getFileUrl = (t: RhTalentPoolModel) => {
    if (!t.curriculo_arquivo) return null
    return pb.files.getURL(t, t.curriculo_arquivo)
  }

  const filteredTalents = talents.filter((t) => {
    const matchesSearch =
      !search.trim() ||
      t.nome_completo.toLowerCase().includes(search.toLowerCase()) ||
      t.cargo_interesse.toLowerCase().includes(search.toLowerCase()) ||
      t.email.toLowerCase().includes(search.toLowerCase()) ||
      (t.cidade_uf && t.cidade_uf.toLowerCase().includes(search.toLowerCase()))

    const matchesStatus = statusFilter === 'todos' || t.status === statusFilter

    return matchesSearch && matchesStatus
  })

  return (
    <div className="space-y-4">
      {/* Banner explicativo sobre a futura integração com o site da empresa */}
      <div className="p-3 bg-teal-50 border border-teal-200 rounded-xl flex items-center justify-between gap-3 text-xs text-teal-900">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-teal-700 shrink-0" />
          <span>
            <strong>Pronto para integração:</strong> Este banco de talentos receberá currículos
            diretamente do formulário Trabalhe Conosco do novo site da RD Engenharia (em
            desenvolvimento). Por enquanto, você pode cadastrar e gerenciar localmente.
          </span>
        </div>
      </div>

      {/* Topo com ações e filtros */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              type="text"
              placeholder="Buscar por nome, cargo desejado, cidade..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="w-48">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Status da Triagem" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os Status</SelectItem>
                {STATUS_LIST.map((st) => (
                  <SelectItem key={st} value={st}>
                    {st}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {canManage && (
          <Button
            type="button"
            onClick={() => setShowAddModal(true)}
            size="sm"
            className="h-9 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold shrink-0"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Cadastrar Candidato
          </Button>
        )}
      </div>

      {/* Grid de Talentos */}
      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500 bg-white rounded-xl border border-slate-200">
          Carregando banco de talentos...
        </div>
      ) : filteredTalents.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-xl border border-slate-200 space-y-2">
          <Users2 className="h-10 w-10 text-slate-300 mx-auto" />
          <h4 className="text-sm font-semibold text-slate-700">Nenhum candidato encontrado</h4>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Cadastre currículos de candidatos para vagas de técnicos de CFTV, instaladores,
            comerciais ou equipe administrativa.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTalents.map((t) => {
            const cvUrl = getFileUrl(t)

            return (
              <div
                key={t.id}
                className="p-4 rounded-xl border border-slate-200 bg-white shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between space-y-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">{t.nome_completo}</h4>
                      <p className="text-xs font-semibold text-teal-800">{t.cargo_interesse}</p>
                      {t.origem && (
                        <span className="text-[10px] text-slate-400">Origem: {t.origem}</span>
                      )}
                    </div>

                    <Select
                      value={t.status || 'Novo'}
                      onValueChange={(val: TalentStatus) => handleUpdateStatus(t.id, val)}
                      disabled={!canManage}
                    >
                      <SelectTrigger className="h-7 text-[10px] w-28 bg-slate-50">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STATUS_LIST.map((st) => (
                          <SelectItem key={st} value={st}>
                            {st}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="text-[11px] text-slate-600 space-y-1">
                    <div className="flex items-center gap-1.5 truncate">
                      <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                      <a
                        href={`mailto:${t.email}`}
                        className="truncate hover:underline text-teal-800"
                      >
                        {t.email}
                      </a>
                    </div>

                    {t.telefone && (
                      <div className="flex items-center gap-1.5">
                        <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                        <span>{formatPhone(t.telefone)}</span>
                      </div>
                    )}

                    {t.cidade_uf && (
                      <div className="flex items-center gap-1.5">
                        <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
                        <span>{t.cidade_uf}</span>
                      </div>
                    )}

                    {t.pretensao_salarial ? (
                      <div className="flex items-center gap-1.5 font-mono text-teal-900 font-semibold">
                        <DollarSign className="h-3 w-3 text-teal-600 shrink-0" />
                        <span>Pretensão: {formatCurrency(t.pretensao_salarial)}</span>
                      </div>
                    ) : null}
                  </div>

                  {t.resumo_experiencia && (
                    <div className="text-xs text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-100 max-h-20 overflow-y-auto">
                      {t.resumo_experiencia}
                    </div>
                  )}

                  {t.linkedin_portfolio && (
                    <div className="pt-1">
                      <a
                        href={t.linkedin_portfolio}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-blue-600 hover:underline flex items-center gap-1"
                      >
                        <ExternalLink className="h-3 w-3" />
                        LinkedIn / Portfólio
                      </a>
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  {cvUrl ? (
                    <Button
                      variant="outline"
                      size="sm"
                      asChild
                      className="h-8 px-2.5 text-xs text-teal-800 border-teal-200 hover:bg-teal-50"
                    >
                      <a href={cvUrl} target="_blank" rel="noopener noreferrer">
                        <FileText className="h-3.5 w-3.5 mr-1" />
                        Abrir Currículo
                      </a>
                    </Button>
                  ) : (
                    <span className="text-[11px] text-slate-400 italic">Sem anexo de CV</span>
                  )}

                  {canManage && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeleteTalent(t.id)}
                      className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600"
                      title="Excluir candidato"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal de Cadastro de Candidato */}
      <Dialog open={showAddModal} onOpenChange={setShowAddModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Users2 className="h-5 w-5 text-teal-600" />
              Novo Candidato / Talento
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Cadastre manualmente ou receba currículos para o processo seletivo da empresa.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveTalent} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome Completo *</Label>
              <Input
                value={nomeCompleto}
                onChange={(e) => setNomeCompleto(e.target.value)}
                placeholder="Ex: Carlos Eduardo de Oliveira"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">E-mail *</Label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="carlos@exemplo.com"
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Telefone / WhatsApp</Label>
                <Input
                  value={telefone}
                  onChange={(e) => setTelefone(e.target.value)}
                  placeholder="(11) 99999-9999"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Cidade / UF</Label>
                <Input
                  value={cidadeUf}
                  onChange={(e) => setCidadeUf(e.target.value)}
                  placeholder="Ex: São Paulo - SP"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Cargo de Interesse *</Label>
                <Input
                  value={cargoInteresse}
                  onChange={(e) => setCargoInteresse(e.target.value)}
                  placeholder="Ex: Técnico de CFTV Pleno"
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Pretensão Salarial (R$)
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  value={pretensaoSalarial}
                  onChange={(e) => setPretensaoSalarial(e.target.value)}
                  placeholder="3000.00"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Status Inicial</Label>
                <Select value={status} onValueChange={(val: TalentStatus) => setStatus(val)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUS_LIST.map((st) => (
                      <SelectItem key={st} value={st}>
                        {st}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Link do LinkedIn ou Portfólio
                </Label>
                <Input
                  value={linkedinPortfolio}
                  onChange={(e) => setLinkedinPortfolio(e.target.value)}
                  placeholder="https://linkedin.com/in/..."
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Resumo de Experiência e Habilidades
                </Label>
                <Textarea
                  rows={2}
                  value={resumoExperiencia}
                  onChange={(e) => setResumoExperiencia(e.target.value)}
                  placeholder="Instalação de alarmes, cabeamento estruturado, configuração de roteadores..."
                  className="text-xs"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Anexo do Currículo (PDF ou DOCX)
                </Label>
                <Input
                  type="file"
                  accept="application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="h-9 text-xs file:text-xs"
                />
              </div>
            </div>

            <DialogFooter className="pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowAddModal(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving}
                size="sm"
                className="text-xs bg-teal-700 hover:bg-teal-800 text-white font-semibold"
              >
                {saving ? 'Gravando...' : 'Salvar Candidato'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
