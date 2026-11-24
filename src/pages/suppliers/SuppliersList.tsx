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
  ChevronRight,
} from 'lucide-react'
import { lookupCnpj } from '@/services/cnpjService'
import { geocodeAddress } from '@/services/geolocationService'
import { captureCurrentCoordinates } from '@/services/timeClockService'
import { CepSmartInput } from '@/components/common/CepSmartInput'
import { CepAddressResult } from '@/services/cepService'
import { useAuth } from '@/contexts/AuthContext'
import { sortByNome } from '@/lib/sortUtils'
import { MapPinAdjuster } from '@/components/common/MapPinAdjuster'

export default function SuppliersList() {
  const { hasPermission } = useAuth()
  const [suppliers, setSuppliers] = useState<SupplierModel[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingSupplier, setEditingSupplier] = useState<SupplierModel | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [fetchingCNPJ, setFetchingCNPJ] = useState(false)
  const [fetchingGeo, setFetchingGeo] = useState(false)
  const [capturingGps, setCapturingGps] = useState(false)
  const [pinOpen, setPinOpen] = useState(false)
  const [savingPin, setSavingPin] = useState(false)
  const { toast } = useToast()

  const [formData, setFormData] = useState({
    nome_razao: '',
    nome_fantasia: '',
    tipo: 'PJ' as 'PJ' | 'PF',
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
      setSuppliers(sortByNome(res, (s) => s.nome_razao))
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

  // Ajustar pin: grava a coordenada marcada direto no registro do fornecedor
  const persistPin = async (lat: number, lng: number) => {
    if (!editingSupplier?.id) {
      setFormData((prev) => ({ ...prev, latitude: lat, longitude: lng }))
      toast({ title: 'Pin ajustado', description: 'Salve o cadastro para gravar o fornecedor.' })
      return
    }
    setSavingPin(true)
    try {
      await pb.collection('suppliers').update(editingSupplier.id, { latitude: lat, longitude: lng })
      setFormData((prev) => ({ ...prev, latitude: lat, longitude: lng }))
      setSuppliers((prev) =>
        prev.map((s) =>
          s.id === editingSupplier.id ? { ...s, latitude: lat, longitude: lng } : s,
        ),
      )
      toast({ title: 'Coordenada gravada', description: 'Pin ajustado com sucesso.' })
    } catch (err: any) {
      console.error('Erro ao gravar pin do fornecedor:', err)
      toast({
        title: 'Erro ao gravar pin',
        description: err?.message || 'Não foi possível gravar a coordenada.',
        variant: 'destructive',
      })
    } finally {
      setSavingPin(false)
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
      let currentLat =
        typeof formData.latitude === 'number' &&
        !isNaN(formData.latitude) &&
        formData.latitude !== 0
          ? formData.latitude
          : undefined
      let currentLng =
        typeof formData.longitude === 'number' &&
        !isNaN(formData.longitude) &&
        formData.longitude !== 0
          ? formData.longitude
          : undefined

      // Se não possui coordenadas válidas e tem dados de endereço, geocodifica automaticamente antes de salvar
      if (
        (currentLat == null || currentLng == null) &&
        (formData.logradouro || formData.cep || formData.cidade)
      ) {
        try {
          const autoGeo = await geocodeAddress({
            logradouro: formData.logradouro,
            numero: formData.numero,
            bairro: formData.bairro,
            cidade: formData.cidade || 'São Paulo',
            uf: formData.uf || 'SP',
            cep: formData.cep,
          })
          if (autoGeo && typeof autoGeo.latitude === 'number' && autoGeo.latitude !== 0) {
            currentLat = autoGeo.latitude
            currentLng = autoGeo.longitude
          }
        } catch (geoErr) {
          console.warn('Geocodificação automática de fornecedor falhou:', geoErr)
        }
      }

      const payload = {
        ...formData,
        latitude: currentLat ?? null,
        longitude: currentLng ?? null,
      }

      if (editingSupplier) {
        await pb.collection('suppliers').update(editingSupplier.id, payload)
        toast({ title: 'Fornecedor atualizado com sucesso!' })
      } else {
        await pb.collection('suppliers').create(payload)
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

  const filtered = sortByNome(
    suppliers.filter(
      (s) =>
        s.nome_razao?.toLowerCase().includes(search.toLowerCase()) ||
        s.nome_fantasia?.toLowerCase().includes(search.toLowerCase()) ||
        s.documento?.includes(search) ||
        (s.categoria && s.categoria.toLowerCase().includes(search.toLowerCase())),
    ),
    (s) => s.nome_razao,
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

        {hasPermission('fornecedores', 'incluir') && (
          <Button
            size="sm"
            onClick={() => handleOpenDialog()}
            className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Fornecedor
          </Button>
        )}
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

      {/* Visão Mobile (<1024px): Cards em linha inteira (flex-col, ~12px gap) com tipografia ampliada e alvo grande */}
      <div className="lg:hidden">
        <div className="flex flex-col gap-3">
          {filtered.map((s) => {
            const enderecoFormatado = [s.logradouro, s.numero, s.bairro, s.cidade, s.uf]
              .filter(Boolean)
              .join(', ')
            const tipoFornecimentoTexto = s.categoria?.trim() || 'Tipo não informado'
            const temTipo = Boolean(s.categoria?.trim())
            const nomePrincipal = s.nome_fantasia || s.nome_razao
            const razaoSecundaria =
              s.nome_fantasia && s.nome_razao && s.nome_fantasia !== s.nome_razao
                ? s.nome_razao
                : null

            return (
              <button
                type="button"
                key={`mobile-supplier-${s.id}`}
                onClick={() => handleOpenDialog(s)}
                className="w-full text-left p-4 rounded-xl border border-slate-700/80 bg-slate-800/90 hover:bg-slate-800 active:scale-[0.99] text-white flex flex-col gap-3 shadow-md transition-all cursor-pointer focus:outline-hidden focus:ring-2 focus:ring-teal-500/50"
              >
                {/* Cabeçalho do card: Ícone + Nome Principal + Badge Categoria + Seta */}
                <div className="flex items-start justify-between gap-3 w-full">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="h-11 w-11 rounded-xl bg-teal-500/15 border border-teal-500/30 text-teal-300 flex items-center justify-center shrink-0 mt-0.5">
                      <Truck className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3
                        className="text-base font-bold text-white tracking-tight leading-snug line-clamp-2"
                        title={nomePrincipal}
                      >
                        {nomePrincipal}
                      </h3>
                      {razaoSecundaria && (
                        <p
                          className="text-xs text-slate-400 truncate mt-0.5"
                          title={razaoSecundaria}
                        >
                          {razaoSecundaria}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                    <Badge
                      variant="outline"
                      className="text-xs px-2.5 py-0.5 border-teal-500/40 text-teal-300 bg-teal-950/40 max-w-[140px] truncate"
                      title={tipoFornecimentoTexto}
                    >
                      {tipoFornecimentoTexto}
                    </Badge>
                    <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                  </div>
                </div>

                {/* Dados secundários: Endereço + Documento/Contato */}
                <div className="space-y-1.5 text-sm text-slate-300">
                  <p
                    className="text-sm text-slate-300 font-normal line-clamp-2 leading-snug"
                    title={
                      enderecoFormatado ||
                      (s.cidade ? `${s.cidade}/${s.uf}` : 'Endereço não informado')
                    }
                  >
                    <span className="text-slate-400 font-medium">Endereço: </span>
                    {enderecoFormatado ||
                      (s.cidade ? `${s.cidade}/${s.uf}` : 'Endereço não informado')}
                  </p>

                  {(s.documento || s.telefone || s.contato_nome) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 pt-0.5">
                      {s.documento && (
                        <span className="font-mono text-slate-300">
                          {formatCPFCNPJ(s.documento)}
                        </span>
                      )}
                      {s.contato_nome && (
                        <span>
                          Contato: <strong className="text-slate-200">{s.contato_nome}</strong>
                        </span>
                      )}
                      {s.telefone && <span>Tel: {formatPhone(s.telefone)}</span>}
                    </div>
                  )}
                </div>

                {/* Rodapé do card: Tipo de Fornecimento */}
                <div className="pt-2.5 border-t border-slate-700/70 w-full min-w-0 flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-400 uppercase tracking-wider font-semibold">
                    Tipo de Fornecimento:
                  </span>
                  <span
                    className={`text-sm leading-tight truncate text-right font-medium flex-1 ${
                      temTipo ? 'text-teal-300 font-semibold' : 'text-slate-400 italic'
                    }`}
                    title={tipoFornecimentoTexto}
                  >
                    {tipoFornecimentoTexto}
                  </span>
                </div>
              </button>
            )
          })}
        </div>

        {!loading && filtered.length === 0 && (
          <Card className="border-dashed border-slate-300 p-8 text-center bg-slate-50/50 mt-2">
            <Truck className="h-8 w-8 text-slate-300 mx-auto mb-2" />
            <h4 className="text-sm font-semibold text-slate-700">Nenhum fornecedor encontrado</h4>
          </Card>
        )}
      </div>

      {/* Visão Desktop (≥1024px): Tabela intocada */}
      <Card className="border-slate-200 shadow-sm hidden lg:block">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Fornecedor / Razão</th>
                  <th className="px-4 py-3">Tipo de Fornecimento</th>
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
                      {hasPermission('fornecedores', 'editar') && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleOpenDialog(s)}
                          className="h-8 w-8 text-slate-600 hover:text-blue-900"
                          title="Editar fornecedor"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {hasPermission('fornecedores', 'excluir') && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteId(s.id)}
                          className="h-8 w-8 text-slate-400 hover:text-rose-600"
                          title="Excluir fornecedor"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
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
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    TIPO DE FORNECIMENTO
                  </Label>
                  <span className="text-[10px] text-slate-400">Digitação livre</span>
                </div>
                <Input
                  value={formData.categoria}
                  onChange={(e) => setFormData({ ...formData, categoria: e.target.value })}
                  placeholder="Ex: Lâmpadas LED, reatores, luminárias, câmeras..."
                  className="h-9 text-xs"
                />
                <p className="text-[10px] text-slate-500 leading-tight">
                  Descreva os fabricantes, peças e tipos de produtos atendidos por este fornecedor.
                </p>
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
                <CepSmartInput
                  value={formData.cep}
                  onChange={(cep) => setFormData((prev) => ({ ...prev, cep }))}
                  currentAddress={{
                    logradouro: formData.logradouro,
                    numero: formData.numero,
                    bairro: formData.bairro,
                    cidade: formData.cidade,
                    uf: formData.uf,
                  }}
                  onAddressResolved={(resolved: CepAddressResult) => {
                    setFormData((prev) => ({
                      ...prev,
                      cep: resolved.cep || prev.cep,
                      logradouro: resolved.logradouro || prev.logradouro,
                      bairro: resolved.bairro || prev.bairro,
                      cidade: resolved.cidade || prev.cidade,
                      uf: resolved.uf || prev.uf,
                      latitude: resolved.latitude ?? prev.latitude,
                      longitude: resolved.longitude ?? prev.longitude,
                    }))
                  }}
                  showStatusBanner={false}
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

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPinOpen(true)}
                      disabled={savingPin}
                      className="h-8 text-xs text-red-700 border-red-300 hover:bg-red-50 font-semibold"
                    >
                      <MapPin className="h-3 w-3 mr-1 text-red-600" />
                      Ajustar pin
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

      {/* Ajustar pin — mapa interativo (coordenada = pin do usuário) */}
      <MapPinAdjuster
        open={pinOpen}
        title="Ajustar pin — Fornecedor"
        initialLat={formData.latitude ?? null}
        initialLng={formData.longitude ?? null}
        onConfirm={persistPin}
        onClose={() => setPinOpen(false)}
      />
    </div>
  )
}
