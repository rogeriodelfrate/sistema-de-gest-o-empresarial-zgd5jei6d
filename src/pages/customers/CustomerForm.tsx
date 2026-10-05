import React, { useState, useEffect } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { formatCPFCNPJ, formatCEP, formatPhone } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { ArrowLeft, Save, Loader2, Search } from 'lucide-react'

const UFS = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
  'Outro',
]

export default function CustomerForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()

  const [loading, setLoading] = useState(false)
  const [fetchingCEP, setFetchingCEP] = useState(false)

  const [fetchingCNPJ, setFetchingCNPJ] = useState(false)
  const [formData, setFormData] = useState({
    nome_razao: '',
    nome_fantasia: '',
    tipo: 'PJ' as 'PF' | 'PJ',
    documento: '',
    inscricao_estadual: '',
    inscricao_municipal: '',
    email: '',
    telefone: '',
    telefone_secundario: '',
    website: '',
    observacoes: '',
    cep: '',
    logradouro: '',
    numero: '',
    complemento: '',
    bairro: '',
    cidade: '',
    uf: 'SP',
    pais: 'Brasil',
    nota_email: '',
    sem_ie: false,
    status: 'Ativo' as 'Ativo' | 'Inativo',
    contato_nome: '',
    codigo_municipio_ibge: '',
  })

  useEffect(() => {
    if (id) {
      const load = async () => {
        try {
          const rec = await pb.collection('customers').getOne(id)
          setFormData({
            nome_razao: rec.nome_razao || '',
            nome_fantasia: rec.nome_fantasia || '',
            tipo: rec.tipo || 'PJ',
            documento: rec.documento || '',
            inscricao_estadual: rec.inscricao_estadual || '',
            inscricao_municipal: rec.inscricao_municipal || '',
            email: rec.email || '',
            telefone: rec.telefone || '',
            telefone_secundario: rec.telefone_secundario || '',
            website: rec.website || '',
            observacoes: rec.observacoes || '',
            cep: rec.cep || '',
            logradouro: rec.logradouro || '',
            numero: rec.numero || '',
            complemento: rec.complemento || '',
            bairro: rec.bairro || '',
            cidade: rec.cidade || '',
            uf: rec.uf || 'SP',
            pais: rec.pais || 'Brasil',
            nota_email: rec.nota_email || '',
            sem_ie: Boolean(rec.sem_ie),
            status: rec.status || 'Ativo',
            contato_nome: rec.contato_nome || '',
            codigo_municipio_ibge: rec.codigo_municipio_ibge || '',
          })
        } catch (err) {
          console.error(err)
          toast({ title: 'Erro', description: 'Erro ao carregar cliente.', variant: 'destructive' })
        }
      }
      load()
    }
  }, [id])

  // Item 4: Busca por CNPJ via BrasilAPI com fallback ReceitaWS
  const handleSearchCNPJ = async () => {
    const cleanCnpj = formData.documento.replace(/\D/g, '')
    if (cleanCnpj.length !== 14) {
      toast({
        title: 'CNPJ inválido',
        description: 'Digite os 14 dígitos do CNPJ para buscar.',
        variant: 'destructive',
      })
      return
    }

    setFetchingCNPJ(true)
    try {
      // 1ª tentativa: BrasilAPI
      let success = false
      try {
        const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cleanCnpj}`)
        if (res.ok) {
          const data = await res.json()
          setFormData((prev) => ({
            ...prev,
            nome_razao: data.razao_social || prev.nome_razao,
            nome_fantasia: data.nome_fantasia || prev.nome_fantasia,
            logradouro: data.logradouro || prev.logradouro,
            numero: data.numero || prev.numero,
            complemento: data.complemento || prev.complemento,
            bairro: data.bairro || prev.bairro,
            cidade: data.municipio || prev.cidade,
            uf: data.uf || prev.uf,
            cep: data.cep ? formatCEP(data.cep) : prev.cep,
            codigo_municipio_ibge: data.codigo_municipio_ibge
              ? String(data.codigo_municipio_ibge)
              : prev.codigo_municipio_ibge,
            email: data.email || prev.email,
            telefone: data.ddd_telefone_1 ? formatPhone(data.ddd_telefone_1) : prev.telefone,
            contato_nome:
              data.qsa && data.qsa.length > 0 ? data.qsa[0].nome_socio : prev.contato_nome,
          }))
          toast({
            title: 'CNPJ encontrado (BrasilAPI)',
            description: `${data.razao_social || 'Dados preenchidos'}`,
          })
          success = true
        }
      } catch (e) {
        console.warn('BrasilAPI CNPJ failed, trying ReceitaWS fallback...', e)
      }

      // Fallback: ReceitaWS
      if (!success) {
        const res = await fetch(`https://receitaws.com.br/v1/cnpj/${cleanCnpj}`)
        if (res.ok) {
          const data = await res.json()
          if (data.status === 'OK') {
            setFormData((prev) => ({
              ...prev,
              nome_razao: data.nome || prev.nome_razao,
              nome_fantasia: data.fantasia || prev.nome_fantasia,
              logradouro: data.logradouro || prev.logradouro,
              numero: data.numero || prev.numero,
              complemento: data.complemento || prev.complemento,
              bairro: data.bairro || prev.bairro,
              cidade: data.municipio || prev.cidade,
              uf: data.uf || prev.uf,
              cep: data.cep ? formatCEP(data.cep) : prev.cep,
              email: data.email || prev.email,
              telefone: data.telefone ? formatPhone(data.telefone) : prev.telefone,
              contato_nome: data.qsa && data.qsa.length > 0 ? data.qsa[0].nome : prev.contato_nome,
            }))
            toast({
              title: 'CNPJ encontrado (ReceitaWS)',
              description: `${data.nome || 'Dados preenchidos'}`,
            })
            success = true
          }
        }
      }

      if (!success) {
        toast({
          title: 'CNPJ não encontrado',
          description: 'Verifique o número ou preencha os dados manualmente.',
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      console.error('Erro ao buscar CNPJ:', err)
      toast({
        title: 'Erro na consulta',
        description: 'Não foi possível consultar os dados da Receita no momento.',
        variant: 'destructive',
      })
    } finally {
      setFetchingCNPJ(false)
    }
  }

  // Item 5: Inserir o código do município automático quando buscar pelo CEP via BrasilAPI / ViaCEP
  const handleCEPBlur = async () => {
    const cleanCep = formData.cep.replace(/\D/g, '')
    if (cleanCep.length === 8) {
      setFetchingCEP(true)
      try {
        // Tenta BrasilAPI primeiro pois já traz código IBGE do município
        let gotIbge = false
        try {
          const resB = await fetch(`https://brasilapi.com.br/api/cep/v2/${cleanCep}`)
          if (resB.ok) {
            const dataB = await resB.json()
            setFormData((prev) => ({
              ...prev,
              logradouro: dataB.street || prev.logradouro,
              bairro: dataB.neighborhood || prev.bairro,
              cidade: dataB.city || prev.cidade,
              uf: dataB.state || prev.uf,
              codigo_municipio_ibge: dataB.ibge || prev.codigo_municipio_ibge,
            }))
            gotIbge = true
            toast({
              title: 'CEP localizado com Código IBGE',
              description: `${dataB.city} - ${dataB.state} (IBGE: ${dataB.ibge || 'N/D'})`,
            })
          }
        } catch {
          /* intentionally ignored */
        }

        if (!gotIbge) {
          const res = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`)
          const data = await res.json()
          if (!data.erro) {
            setFormData((prev) => ({
              ...prev,
              logradouro: data.logradouro || prev.logradouro,
              bairro: data.bairro || prev.bairro,
              cidade: data.localidade || prev.cidade,
              uf: data.uf || prev.uf,
              codigo_municipio_ibge: data.ibge || prev.codigo_municipio_ibge,
            }))
            toast({
              title: 'CEP localizado',
              description: `${data.localidade} - ${data.uf} (IBGE: ${data.ibge || 'N/D'})`,
            })
          }
        }
      } catch (err) {
        console.error('CEP error:', err)
      } finally {
        setFetchingCEP(false)
      }
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.nome_razao.trim() || !formData.documento.trim()) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Nome/Razão Social e CPF/CNPJ são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    setLoading(true)
    try {
      if (isEditing && id) {
        await pb.collection('customers').update(id, formData)
        toast({ title: 'Cliente atualizado', description: 'Dados salvos com sucesso.' })
      } else {
        await pb.collection('customers').create(formData)
        toast({ title: 'Cliente cadastrado', description: 'Registro criado com sucesso.' })
      }
      navigate('/clientes')
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao salvar',
        description: err?.message || 'Falha ao salvar cliente.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link to="/clientes">
            <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              {isEditing ? 'Editar Cliente' : 'Novo Cliente'}
            </h2>
            <p className="text-xs text-slate-500">
              Preencha os dados cadastrais, endereço e critérios fiscais.
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Seção 1: Identificação */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              1. Identificação do Cliente
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="flex items-center gap-6">
              <Label className="text-xs font-semibold text-slate-700">Tipo de Pessoa:</Label>
              <RadioGroup
                value={formData.tipo}
                onValueChange={(val: 'PF' | 'PJ') => setFormData({ ...formData, tipo: val })}
                className="flex items-center gap-6"
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="PJ" id="pj" />
                  <Label htmlFor="pj" className="text-xs font-normal cursor-pointer">
                    Pessoa Jurídica (PJ)
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="PF" id="pf" />
                  <Label htmlFor="pf" className="text-xs font-normal cursor-pointer">
                    Pessoa Física (PF)
                  </Label>
                </div>
              </RadioGroup>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  {formData.tipo === 'PJ' ? 'Razão Social *' : 'Nome Completo *'}
                </Label>
                <Input
                  value={formData.nome_razao}
                  onChange={(e) => setFormData({ ...formData, nome_razao: e.target.value })}
                  placeholder={
                    formData.tipo === 'PJ' ? 'Ex: Indústria e Comércio Ltda' : 'Ex: Carlos Alberto'
                  }
                  required
                  className="h-9 text-xs"
                />
              </div>

              {formData.tipo === 'PJ' && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Nome Fantasia</Label>
                  <Input
                    value={formData.nome_fantasia}
                    onChange={(e) => setFormData({ ...formData, nome_fantasia: e.target.value })}
                    placeholder="Ex: Comercial Silva"
                    className="h-9 text-xs"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    {formData.tipo === 'PJ' ? 'CNPJ *' : 'CPF *'}
                  </Label>
                  {formData.tipo === 'PJ' && (
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      onClick={handleSearchCNPJ}
                      disabled={fetchingCNPJ}
                      className="h-auto p-0 text-[11px] text-blue-700 hover:text-blue-900 font-semibold"
                    >
                      {fetchingCNPJ ? (
                        <span className="flex items-center gap-1">
                          <Loader2 className="h-3 w-3 animate-spin" /> Consultando...
                        </span>
                      ) : (
                        '🔍 Buscar dados por CNPJ'
                      )}
                    </Button>
                  )}
                </div>
                <Input
                  value={formData.documento}
                  onChange={(e) =>
                    setFormData({ ...formData, documento: formatCPFCNPJ(e.target.value) })
                  }
                  placeholder={formData.tipo === 'PJ' ? '00.000.000/0000-00' : '000.000.000-00'}
                  required
                  className="h-9 text-xs font-mono"
                />
              </div>

              {/* Item 1: Nome do Contato / Aos cuidados de */}
              <div className="space-y-1.5 md:col-span-2 bg-blue-50/50 p-3 rounded-md border border-blue-100">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
                    Nome do Contato Principal (A/C — Propostas e Orçamentos)
                  </Label>
                  <span className="text-[10px] text-blue-700 font-medium">
                    Aos cuidados de quem encaminhar
                  </span>
                </div>
                <Input
                  value={formData.contato_nome}
                  onChange={(e) => setFormData({ ...formData, contato_nome: e.target.value })}
                  placeholder="Ex: Carlos Oliveira (Síndico / Gerente de Compras / Eng. Responsável)"
                  className="h-9 text-xs bg-white border-blue-200"
                />
                <p className="text-[10px] text-slate-500">
                  Este nome aparecerá com destaque na seção "Aos cuidados de" no cabeçalho das
                  propostas comerciais.
                </p>
              </div>

              {formData.tipo === 'PJ' && (
                <>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-700">
                      Inscrição Estadual (IE)
                    </Label>
                    <Input
                      value={formData.inscricao_estadual}
                      onChange={(e) =>
                        setFormData({ ...formData, inscricao_estadual: e.target.value })
                      }
                      placeholder="Ex: 123.456.789.000"
                      className="h-9 text-xs"
                      disabled={formData.sem_ie}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-700">
                      Inscrição Municipal
                    </Label>
                    <Input
                      value={formData.inscricao_municipal}
                      onChange={(e) =>
                        setFormData({ ...formData, inscricao_municipal: e.target.value })
                      }
                      placeholder="Ex: 987654"
                      className="h-9 text-xs"
                    />
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Status Cadastral</Label>
                <Select
                  value={formData.status}
                  onValueChange={(val: 'Ativo' | 'Inativo') =>
                    setFormData({ ...formData, status: val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Ativo">Ativo</SelectItem>
                    <SelectItem value="Inativo">Inativo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Seção 2: Contato */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              2. Canais de Contato
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">E-mail Comercial</Label>
              <Input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="contato@cliente.com.br"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Telefone Principal</Label>
              <Input
                value={formData.telefone}
                onChange={(e) =>
                  setFormData({ ...formData, telefone: formatPhone(e.target.value) })
                }
                placeholder="(00) 0000-0000"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Telefone Secundário / WhatsApp
              </Label>
              <Input
                value={formData.telefone_secundario}
                onChange={(e) =>
                  setFormData({ ...formData, telefone_secundario: formatPhone(e.target.value) })
                }
                placeholder="(00) 90000-0000"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Website</Label>
              <Input
                value={formData.website}
                onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                placeholder="https://empresa.com.br"
                className="h-9 text-xs"
              />
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Observações Gerais</Label>
              <Textarea
                value={formData.observacoes}
                onChange={(e) => setFormData({ ...formData, observacoes: e.target.value })}
                placeholder="Detalhes adicionais sobre o cliente, preferências de faturamento, prazos..."
                className="text-xs min-h-[70px]"
              />
            </div>
          </CardContent>
        </Card>

        {/* Seção 3: Endereço */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              3. Endereço Completo
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-700">CEP</Label>
                {fetchingCEP && <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-600" />}
              </div>
              <div className="relative">
                <Input
                  value={formData.cep}
                  onChange={(e) => setFormData({ ...formData, cep: formatCEP(e.target.value) })}
                  onBlur={handleCEPBlur}
                  placeholder="00000-000"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Logradouro / Rua</Label>
              <Input
                value={formData.logradouro}
                onChange={(e) => setFormData({ ...formData, logradouro: e.target.value })}
                placeholder="Ex: Av. Paulista"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Número</Label>
              <Input
                value={formData.numero}
                onChange={(e) => setFormData({ ...formData, numero: e.target.value })}
                placeholder="1000"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Complemento</Label>
              <Input
                value={formData.complemento}
                onChange={(e) => setFormData({ ...formData, complemento: e.target.value })}
                placeholder="Sala 12, Bloco B"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Bairro</Label>
              <Input
                value={formData.bairro}
                onChange={(e) => setFormData({ ...formData, bairro: e.target.value })}
                placeholder="Centro"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Cidade</Label>
              <Input
                value={formData.cidade}
                onChange={(e) => setFormData({ ...formData, cidade: e.target.value })}
                placeholder="São Paulo"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Estado (UF)</Label>
              <Select
                value={formData.uf}
                onValueChange={(val) => setFormData({ ...formData, uf: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {UFS.map((uf) => (
                    <SelectItem key={uf} value={uf}>
                      {uf}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">País</Label>
              <Input
                value={formData.pais}
                onChange={(e) => setFormData({ ...formData, pais: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            {/* Item 5: Código do Município IBGE */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Código do Município (IBGE)
              </Label>
              <Input
                value={formData.codigo_municipio_ibge}
                onChange={(e) =>
                  setFormData({ ...formData, codigo_municipio_ibge: e.target.value })
                }
                placeholder="Preenchido auto pelo CEP (Ex: 3550308)"
                className="h-9 text-xs font-mono bg-slate-50"
              />
            </div>
          </CardContent>
        </Card>

        {/* Seção 4: Fiscal (cliente) */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              4. Critérios Fiscais do Cliente
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                E-mail específico para recebimento de Notas Fiscais (DANFE / XML)
              </Label>
              <Input
                type="email"
                value={formData.nota_email}
                onChange={(e) => setFormData({ ...formData, nota_email: e.target.value })}
                placeholder="nfe@empresa.com.br"
                className="h-9 text-xs"
              />
            </div>

            <div className="flex items-center space-x-2 pt-2">
              <Checkbox
                id="sem_ie"
                checked={formData.sem_ie}
                onCheckedChange={(checked) =>
                  setFormData({ ...formData, sem_ie: Boolean(checked) })
                }
              />
              <Label htmlFor="sem_ie" className="text-xs font-normal text-slate-700 cursor-pointer">
                Cliente sem Inscrição Estadual (não-contribuinte ou isento de ICMS)
              </Label>
            </div>
          </CardContent>
        </Card>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-3 pt-4">
          <Link to="/clientes">
            <Button type="button" variant="outline" className="text-xs">
              Cancelar
            </Button>
          </Link>
          <Button
            type="submit"
            disabled={loading}
            className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Salvando...
              </>
            ) : (
              <>
                <Save className="mr-2 h-4 w-4" /> Salvar Cliente
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  )
}
