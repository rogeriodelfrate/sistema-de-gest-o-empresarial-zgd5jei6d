import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { SupplierModel } from '@/types/erp'
import { formatCPFCNPJ, formatCEP, formatPhone } from '@/lib/formatters'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import {
  Plus,
  Search,
  Truck,
  Building2,
  Phone,
  Mail,
  Edit2,
  Trash2,
  Loader2,
  MapPin,
  Navigation,
} from 'lucide-react'
import { lookupCnpj } from '@/services/cnpjService'
import { geocodeAddress } from '@/services/geolocationService'
import { captureCurrentCoordinates } from '@/services/timeClockService'

export default function SuppliersList() {
  const [suppliers, setSuppliers] = useState<SupplierModel[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingSupplier, setEditingSupplier] = useState<SupplierModel | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [fetchingCNPJ, setFetchingCNPJ] = useState(false)
  const [fetchingGeo, setFetchingGeo] = useState(false)
  const [capturingGps, setCapturingGps] = useState(false)
  const { toast } = useToast()

  const [formData, setFormData] = useState({
    nome_razao: '',
    nome_fantasia: '',
    tipo: 'PJ' as 'PJ' | 'PF',
    categoria: 'Produtos' as 'Produtos' | 'Serviços' | 'Ambos',
    documento: '',
    inscricao_estadual: '',
    email: '',
    telefone: '',
    contato_nome: '',
    cep: '',
    logradouro: '',
    numero: '',
    complemento: '',
    bairro: '',
    cidade: '',
    uf: 'SP',
    observacoes: '',
    status: 'Ativo' as 'Ativo' | 'Inativo',
    latitude: undefined as number | undefined,
    longitude: undefined as number | undefined,
  })

  const loadSuppliers = async () => {
    try {
      setLoading(true)
      const res = await pb.collection('suppliers').getFullList<SupplierModel>({
        sort: 'nome_razao',
      })
      setSuppliers(res)
    } catch (err) {
      console.error(err)
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar fornecedores.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadSuppliers()
  }, [])

  const handleOpenDialog = (supp?: SupplierModel) => {
    if (supp) {
      setEditingSupplier(supp)
      setFormData({
        nome_razao: supp.nome_razao || '',
        nome_fantasia: supp.nome_fantasia || '',
        tipo: supp.tipo || 'PJ',
        categoria: supp.categoria || 'Produtos',
        documento: supp.documento || '',
        inscricao_estadual: supp.inscricao_estadual || '',
        email: supp.email || '',
        telefone: supp.telefone || '',
        contato_nome: supp.contato_nome || '',
        cep: supp.cep || '',
        logradouro: supp.logradouro || '',
        numero: supp.numero || '',
        complemento: supp.complemento || '',
        bairro: supp.bairro || '',
        cidade: supp.cidade || '',
        uf: supp.uf || 'SP',
        observacoes: supp.observacoes || '',
        status: supp.status || 'Ativo',
        latitude: typeof supp.latitude === 'number' ? supp.latitude : undefined,
        longitude: typeof supp.longitude === 'number' ? supp.longitude : undefined,
      })
    } else {
      setEditingSupplier(null)
      setFormData({
        nome_razao: '',
        nome_fantasia: '',
        tipo: 'PJ',
        categoria: 'Produtos',
        documento: '',
        inscricao_estadual: '',
        email: '',
        telefone: '',
        contato_nome: '',
        cep: '',
        logradouro: '',
        numero: '',
        complemento: '',
        bairro: '',
        cidade: '',
        uf: 'SP',
        observacoes: '',
        status: 'Ativo',
        latitude: undefined,
        longitude: undefined,
      })
    }
    setDialogOpen(true)
  }

  // Geocodificação automática via OpenStreetMap / Nominatim
  const triggerGeocoding = async (paramsOverride?: {
    logradouro?: string
    numero?: string
    bairro?: string
    cidade?: string
    uf?: string
    cep?: string
  }) => {
    const params = paramsOverride || {
      logradouro: formData.logradouro,
      numero: formData.numero,
      bairro: formData.bairro,
      cidade: formData.cidade,
      uf: formData.uf,
      cep: formData.cep,
    }

    if (!params.logradouro && !params.cep && !params.cidade) {
      return
    }

    setFetchingGeo(true)
    try {
      const geo = await geocodeAddress(params)
      if (geo) {
        setFormData((prev) => ({
          ...prev,
          latitude: geo.latitude,
          longitude: geo.longitude,
        }))
        toast({
          title: 'Coordenadas obtidas',
          description: `Lat: ${geo.latitude.toFixed(5)}, Lon: ${geo.longitude.toFixed(5)}`,
        })
      }
    } catch (err) {
      console.warn('Geocodificação fornecedor falhou:', err)
    } finally {
      setFetchingGeo(false)
    }
  }

  // Captura manual de coordenadas pelo GPS do aparelho
  const handleCaptureGps = async () => {
    setCapturingGps(true)
    try {
      const res = await captureCurrentCoordinates()
      if (res.withoutGeo || res.latitude == null || res.longitude == null) {
        toast({
          title: 'Não foi possível capturar GPS',
          description: res.error || 'Verifique as permissões de localização no navegador.',
          variant: 'destructive',
        })
      } else {
        setFormData((prev) => ({
          ...prev,
          latitude: res.latitude,
          longitude: res.longitude,
        }))
        toast({
          title: 'GPS capturado com sucesso!',
          description: `Lat: ${res.latitude.toFixed(5)}, Lon: ${res.longitude.toFixed(5)} (±${Math.round(res.accuracy || 0)}m)`,
        })
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao capturar GPS',
        description: err?.message || 'Falha ao acessar sensores de localização.',
        variant: 'destructive',
      })
    } finally {
      setCapturingGps(false)
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.nome_razao.trim()) {
      toast({
        title: 'Atenção',
        description: 'Nome/Razão Social é obrigatório.',
        variant: 'destructive',
      })
      return
    }

    try {
      if (editingSupplier) {
        await pb.collection('suppliers').update(editingSupplier.id, formData)
        toast({ title: 'Fornecedor atualizado com sucesso!' })
      } else {
        await pb.collection('suppliers').create(formData)
        toast({ title: 'Fornecedor cadastrado com sucesso!' })
      }
      setDialogOpen(false)
      loadSuppliers()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar', description: err?.message, variant: 'destructive' })
    }
  }

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('suppliers').delete(deleteId)
      toast({ title: 'Fornecedor excluído com sucesso.' })
      setDeleteId(null)
      loadSuppliers()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  const filtered = suppliers.filter(
    (s) =>
      s.nome_razao?.toLowerCase().includes(search.toLowerCase()) ||
      s.nome_fantasia?.toLowerCase().includes(search.toLowerCase()) ||
      s.documento?.includes(search),
  )

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Truck className="h-5 w-5 text-blue-900" /> Cadastro de Fornecedores (Item 15)
          </h2>
          <p className="text-xs text-slate-500">
            Fornecedores de produtos, equipamentos, materiais e prestadores de serviços
            terceirizados.
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => handleOpenDialog()}
          className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs"
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Fornecedor
        </Button>
      </div>

      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4">
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Buscar por razão social, fantasia ou CNPJ..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 text-xs h-9"
            />
          </div>
        </CardContent>
      </Card>

      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Fornecedor / Razão</th>
                  <th className="px-4 py-3">Categoria</th>
                  <th className="px-4 py-3">CNPJ / CPF</th>
                  <th className="px-4 py-3">Contato & Cidade</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{s.nome_razao}</div>
                      {s.nome_fantasia && (
                        <div className="text-[11px] text-slate-500">{s.nome_fantasia}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline" className="text-slate-700 bg-slate-50">
                        {s.categoria || 'Produtos'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">
                      {formatCPFCNPJ(s.documento || '')}
                    </td>
                    <td className="px-4 py-3 text-slate-600 space-y-0.5">
                      {s.contato_nome && (
                        <div>
                          Contato: <strong>{s.contato_nome}</strong>
                        </div>
                      )}
                      {s.telefone && <div>Tel: {formatPhone(s.telefone)}</div>}
                      {s.cidade && (
                        <div className="text-[11px] text-slate-400">
                          {s.cidade}/{s.uf}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge
                        className={
                          s.status === 'Ativo'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                        }
                      >
                        {s.status || 'Ativo'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleOpenDialog(s)}
                        className="h-8 w-8 text-slate-600 hover:text-blue-900"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleteId(s.id)}
                        className="h-8 w-8 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
                {!loading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Nenhum fornecedor encontrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Dialog Formulário de Fornecedor */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {editingSupplier ? 'Editar Fornecedor' : 'Novo Fornecedor'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Razão Social / Nome *
                </Label>
                <Input
                  value={formData.nome_razao}
                  onChange={(e) => setFormData({ ...formData, nome_razao: e.target.value })}
                  placeholder="Ex: Intelbras Distribuidora Ltda"
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nome Fantasia</Label>
                <Input
                  value={formData.nome_fantasia}
                  onChange={(e) => setFormData({ ...formData, nome_fantasia: e.target.value })}
                  placeholder="Ex: Intelbras SP"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Categoria de Fornecimento
                </Label>
                <Select
                  value={formData.categoria}
                  onValueChange={(val: 'Produtos' | 'Serviços' | 'Ambos') =>
                    setFormData({ ...formData, categoria: val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Produtos">Produtos / Peças</SelectItem>
                    <SelectItem value="Serviços">Serviços / Terceirizados</SelectItem>
                    <SelectItem value="Ambos">Ambos (Produtos & Serviços)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">CNPJ / CPF</Label>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    disabled={fetchingCNPJ}
                    onClick={async () => {
                      const cleanCnpj = formData.documento.replace(/\D/g, '')
                      if (cleanCnpj.length !== 14) {
                        toast({
                          title: 'CNPJ inválido ou incompleto',
                          description: `O documento digitado possui ${cleanCnpj.length} dígitos. Informe os 14 dígitos numéricos do CNPJ para buscar.`,
                          variant: 'destructive',
                        })
                        return
                      }
                      setFetchingCNPJ(true)
                      try {
                        const res = await lookupCnpj(cleanCnpj, formData.cep)
                        if (res.success && res.data) {
                          const d = res.data
                          const newLog = d.logradouro || formData.logradouro
                          const newNum = d.numero || formData.numero
                          const newBai = d.bairro || formData.bairro
                          const newCid = d.municipio || formData.cidade
                          const newUf = d.uf || formData.uf
                          const newCep = d.cep ? formatCEP(d.cep) : formData.cep

                          setFormData((prev) => ({
                            ...prev,
                            nome_razao: d.razao_social || prev.nome_razao,
                            nome_fantasia: d.nome_fantasia || prev.nome_fantasia,
                            cidade: newCid,
                            uf: newUf,
                            cep: newCep,
                            logradouro: newLog,
                            numero: newNum,
                            complemento: d.complemento || prev.complemento,
                            bairro: newBai,
                            email: d.email || prev.email,
                            telefone: d.telefone ? formatPhone(d.telefone) : prev.telefone,
                            contato_nome: d.contato_nome || prev.contato_nome,
                            inscricao_estadual: d.inscricao_estadual || prev.inscricao_estadual,
                          }))

                          triggerGeocoding({
                            logradouro: newLog,
                            numero: newNum,
                            bairro: newBai,
                            cidade: newCid,
                            uf: newUf,
                            cep: newCep,
                          })

                          toast({
                            title: `CNPJ localizado (${res.provider})`,
                            description: d.razao_social
                              ? `${d.razao_social}${d.codigo_municipio_ibge ? ` (IBGE: ${d.codigo_municipio_ibge})` : ''}`
                              : 'Dados preenchidos com sucesso.',
                          })
                        } else {
                          toast({
                            title: 'CNPJ não encontrado',
                            description:
                              res.error || 'Não foi possível localizar este CNPJ na base pública.',
                            variant: 'destructive',
                          })
                        }
                      } catch (err: any) {
                        toast({
                          title: 'Falha na consulta',
                          description: err?.message || 'Erro ao conectar aos serviços cadastrais.',
                          variant: 'destructive',
                        })
                      } finally {
                        setFetchingCNPJ(false)
                      }
                    }}
                    className="h-auto p-0 text-[11px] text-blue-700 hover:text-blue-900 font-semibold"
                  >
                    {fetchingCNPJ ? (
                      <span className="flex items-center gap-1">
                        <Loader2 className="h-3 w-3 animate-spin" /> Consultando...
                      </span>
                    ) : (
                      '🔍 Buscar CNPJ'
                    )}
                  </Button>
                </div>
                <Input
                  value={formData.documento}
                  onChange={(e) =>
                    setFormData({ ...formData, documento: formatCPFCNPJ(e.target.value) })
                  }
                  placeholder="00.000.000/0000-00"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Nome do Contato / Vendedor
                </Label>
                <Input
                  value={formData.contato_nome}
                  onChange={(e) => setFormData({ ...formData, contato_nome: e.target.value })}
                  placeholder="Ex: Juliana Vendas"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Telefone / WhatsApp</Label>
                <Input
                  value={formData.telefone}
                  onChange={(e) =>
                    setFormData({ ...formData, telefone: formatPhone(e.target.value) })
                  }
                  placeholder="(00) 00000-0000"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">E-mail</Label>
                <Input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="comercial@fornecedor.com.br"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">CEP</Label>
                </div>
                <Input
                  value={formData.cep}
                  onChange={(e) => setFormData({ ...formData, cep: formatCEP(e.target.value) })}
                  onBlur={async () => {
                    const clean = formData.cep.replace(/\D/g, '')
                    if (clean.length === 8) {
                      let resolvedLogradouro = formData.logradouro
                      let resolvedBairro = formData.bairro
                      let resolvedCidade = formData.cidade
                      let resolvedUf = formData.uf

                      try {
                        let got = false
                        try {
                          const r = await fetch(`https://brasilapi.com.br/api/cep/v2/${clean}`)
                          if (r.ok) {
                            const data = await r.json()
                            const ibge =
                              data.ibge?.city ||
                              data.city_ibge_code ||
                              (typeof data.ibge === 'string' ? data.ibge : '') ||
                              ''
                            resolvedLogradouro = data.street || resolvedLogradouro
                            resolvedBairro = data.neighborhood || resolvedBairro
                            resolvedCidade = data.city || resolvedCidade
                            resolvedUf = data.state || resolvedUf

                            setFormData((prev) => ({
                              ...prev,
                              logradouro: resolvedLogradouro,
                              bairro: resolvedBairro,
                              cidade: resolvedCidade,
                              uf: resolvedUf,
                            }))
                            got = true
                            toast({
                              title: 'CEP localizado',
                              description: `${data.city} - ${data.state}${ibge ? ` (IBGE: ${ibge})` : ''}`,
                            })
                          }
                        } catch {
                          /* intentionally ignored */
                        }

                        if (!got) {
                          const r = await fetch(`https://viacep.com.br/ws/${clean}/json/`)
                          if (r.ok) {
                            const data = await r.json()
                            if (!data.erro) {
                              resolvedLogradouro = data.logradouro || resolvedLogradouro
                              resolvedBairro = data.bairro || resolvedBairro
                              resolvedCidade = data.localidade || resolvedCidade
                              resolvedUf = data.uf || resolvedUf

                              setFormData((prev) => ({
                                ...prev,
                                logradouro: resolvedLogradouro,
                                bairro: resolvedBairro,
                                cidade: resolvedCidade,
                                uf: resolvedUf,
                              }))
                              toast({
                                title: 'CEP localizado',
                                description: `${data.localidade} - ${data.uf}${data.ibge ? ` (IBGE: ${data.ibge})` : ''}`,
                              })
                            }
                          }
                        }

                        triggerGeocoding({
                          logradouro: resolvedLogradouro,
                          numero: formData.numero,
                          bairro: resolvedBairro,
                          cidade: resolvedCidade,
                          uf: resolvedUf,
                          cep: clean,
                        })
                      } catch (err) {
                        console.error(err)
                      }
                    }
                  }}
                  placeholder="00000-000"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Logradouro / Rua</Label>
                <Input
                  value={formData.logradouro}
                  onChange={(e) => setFormData({ ...formData, logradouro: e.target.value })}
                  placeholder="Ex: Av. Paulista"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Número</Label>
                <Input
                  value={formData.numero}
                  onChange={(e) => setFormData({ ...formData, numero: e.target.value })}
                  placeholder="1000"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Complemento</Label>
                <Input
                  value={formData.complemento}
                  onChange={(e) => setFormData({ ...formData, complemento: e.target.value })}
                  placeholder="Sala 12, Galpão B"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Bairro</Label>
                <Input
                  value={formData.bairro}
                  onChange={(e) => setFormData({ ...formData, bairro: e.target.value })}
                  placeholder="Centro"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Cidade</Label>
                <Input
                  value={formData.cidade}
                  onChange={(e) => setFormData({ ...formData, cidade: e.target.value })}
                  placeholder="São Paulo"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Estado (UF)</Label>
                <Input
                  value={formData.uf}
                  onChange={(e) => setFormData({ ...formData, uf: e.target.value.toUpperCase() })}
                  maxLength={2}
                  placeholder="SP"
                  className="h-9 text-xs"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Observações / Condições Comerciais
                </Label>
                <Textarea
                  value={formData.observacoes}
                  onChange={(e) => setFormData({ ...formData, observacoes: e.target.value })}
                  placeholder="Prazo padrão de faturamento (28 dias), chave PIX, limites..."
                  className="text-xs min-h-[60px]"
                />
              </div>

              {/* Bloco de Coordenadas Geográficas / Apuração de Ponto */}
              <div className="sm:col-span-2 p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-blue-900" />
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">
                        Coordenadas Geográficas (GPS / Endereço Conhecido)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Permite ao sistema reconhecer automaticamente visitas ou retiradas de
                        mercadorias no fornecedor.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => triggerGeocoding()}
                      disabled={fetchingGeo}
                      className="h-8 text-xs text-slate-700 border-slate-300"
                    >
                      {fetchingGeo ? (
                        <Loader2 className="h-3 w-3 animate-spin mr-1 text-blue-900" />
                      ) : (
                        <MapPin className="h-3 w-3 mr-1 text-blue-900" />
                      )}
                      Geocodificar
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleCaptureGps}
                      disabled={capturingGps}
                      className="h-8 text-xs text-blue-900 border-blue-300 hover:bg-blue-50 font-semibold"
                    >
                      {capturingGps ? (
                        <Loader2 className="h-3 w-3 animate-spin mr-1 text-blue-900" />
                      ) : (
                        <Navigation className="h-3 w-3 mr-1 text-blue-900" />
                      )}
                      Capturar GPS Atual
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-600">Latitude</Label>
                    <Input
                      type="number"
                      step="any"
                      value={formData.latitude != null ? formData.latitude : ''}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          latitude: e.target.value !== '' ? parseFloat(e.target.value) : undefined,
                        })
                      }
                      placeholder="Ex: -23.561684"
                      className="h-8 text-xs font-mono bg-white"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-600">Longitude</Label>
                    <Input
                      type="number"
                      step="any"
                      value={formData.longitude != null ? formData.longitude : ''}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          longitude: e.target.value !== '' ? parseFloat(e.target.value) : undefined,
                        })
                      }
                      placeholder="Ex: -46.655981"
                      className="h-8 text-xs font-mono bg-white"
                    />
                  </div>
                </div>

                {formData.latitude != null && formData.longitude != null && (
                  <div className="text-[11px] text-blue-900 bg-blue-50 p-2 rounded border border-blue-200 flex items-center justify-between">
                    <span>
                      ✓ Coordenadas vinculadas:{' '}
                      <strong>
                        {formData.latitude.toFixed(6)}, {formData.longitude.toFixed(6)}
                      </strong>
                    </span>
                    <a
                      href={`https://www.google.com/maps?q=${formData.latitude},${formData.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="underline font-semibold hover:text-blue-950 ml-2"
                    >
                      Ver no Google Maps ↗
                    </a>
                  </div>
                )}
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button type="submit" className="bg-blue-900 hover:bg-blue-950 text-white text-xs">
                Salvar Fornecedor
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-600">Deseja remover este fornecedor do cadastro?</p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
