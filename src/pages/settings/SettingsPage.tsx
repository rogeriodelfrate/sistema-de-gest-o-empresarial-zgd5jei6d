import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { rdLogoUrl } from '@/assets/logo'
import { rdAssinaturaUrl } from '@/assets/assinatura'
import { CompanySettingsModel, UserRole } from '@/types/erp'
import { formatCPFCNPJ, formatPhone } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import FiscalModule from '@/pages/fiscal/FiscalModule'
import {
  Settings,
  Building,
  Users,
  Receipt,
  UserPlus,
  Edit2,
  KeyRound,
  Save,
  Loader2,
  Trash2,
  CreditCard,
  PenTool,
} from 'lucide-react'

interface UserItem {
  id: string
  name: string
  email: string
  role: UserRole
  roleId?: string
}

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState('geral')
  const { user: currentUser, role: currentRole, hasPermission } = useAuth()
  const { toast } = useToast()

  // Company Settings
  const [companySettings, setCompanySettings] = useState<CompanySettingsModel | null>(null)
  const [companyForm, setCompanyForm] = useState({
    nome: 'RD ENGENHARIA E SEGURANÇA',
    cnpj: '34.324.237/0001-40',
    ie: '126.453.909.116',
    endereco: 'São Paulo - SP',
    email_contato: 'contato@rdengenharia.com.br',
    telefone: '(11) 4002-8922',
    slogan: 'Engenharia Elétrica, CFTV e Controle de Acesso',
    responsavel_tecnico: 'Rogerio Del Frate',
    crea_responsavel: 'CREA-SP 5062839210',
    chave_pix: '34.324.237/0001-40',
    dados_bancarios: 'Banco Itaú Ag 1234 C/C 56789-0',
    logo_url: '',
    assinatura_url: '',
    texto_padrao_proposta: '',
    texto_padrao_garantia: '',
    texto_padrao_pagamento: '',
    texto_padrao_observacoes: '',
    meios_pagamento_disponiveis: [
      'Transferência Bancária',
      'Boleto',
      'Cartão de Crédito',
      'Cartão de Débito',
      'Pix',
      'Dinheiro',
      'Link de Pagamento',
    ] as string[],
  })
  const [newMeioText, setNewMeioText] = useState('')
  const [savingCompany, setSavingCompany] = useState(false)

  // Users Management
  const [users, setUsers] = useState<UserItem[]>([])
  const [loadingUsers, setLoadingUsers] = useState(false)
  const [userModalOpen, setUserModalOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<UserItem | null>(null)
  const [submittingUser, setSubmittingUser] = useState(false)

  const [userFormData, setUserFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'Operador' as UserRole,
  })

  // Carregar dados gerais da empresa
  const loadCompanyData = async () => {
    try {
      const res = await pb.collection('company_settings').getFullList<CompanySettingsModel>({
        filter: 'singleton_key = "only"',
      })
      if (res.length > 0) {
        setCompanySettings(res[0])
        setCompanyForm({
          nome: res[0].nome || 'RD ENGENHARIA E SEGURANÇA',
          cnpj: formatCPFCNPJ(res[0].cnpj || '34.324.237/0001-40'),
          ie: res[0].ie || '126.453.909.116',
          endereco: res[0].endereco || 'São Paulo - SP',
          email_contato: res[0].email_contato || 'contato@rd-engseg.com',
          telefone: res[0].telefone || '(11) 2638-3215',
          slogan:
            res[0].slogan || 'Engenharia Elétrica, CFTV, Controle de Acesso e Segurança Eletrônica',
          responsavel_tecnico: res[0].responsavel_tecnico || 'Rogério Del Frate',
          crea_responsavel: res[0].crea_responsavel || 'CREA-SP 5069874521',
          chave_pix: res[0].chave_pix || '34.324.237/0001-40',
          dados_bancarios: res[0].dados_bancarios || 'Banco Santander (033) Ag 3412 CC 13004521-9',
          logo_url: res[0].logo_url || rdLogoUrl,
          assinatura_url: res[0].assinatura_url || rdAssinaturaUrl,
          texto_padrao_proposta: res[0].texto_padrao_proposta || '',
          texto_padrao_garantia: res[0].texto_padrao_garantia || '',
          texto_padrao_pagamento: res[0].texto_padrao_pagamento || '',
          texto_padrao_observacoes: res[0].texto_padrao_observacoes || '',
          meios_pagamento_disponiveis:
            Array.isArray(res[0].meios_pagamento_disponiveis) &&
            res[0].meios_pagamento_disponiveis.length > 0
              ? res[0].meios_pagamento_disponiveis
              : [
                  'Transferência Bancária',
                  'Boleto',
                  'Cartão de Crédito',
                  'Cartão de Débito',
                  'Pix',
                  'Dinheiro',
                  'Link de Pagamento',
                ],
        })
      }
    } catch (err) {
      console.error(err)
    }
  }

  // Carregar usuários e seus papéis
  const loadUsersData = async () => {
    setLoadingUsers(true)
    try {
      const [usersRes, rolesRes] = await Promise.all([
        pb.collection('users').getFullList(),
        pb.collection('user_roles').getFullList(),
      ])

      const mapped: UserItem[] = usersRes.map((u: any) => {
        const r = rolesRes.find((roleRec: any) => roleRec.user === u.id)
        return {
          id: u.id,
          name: u.name || '',
          email: u.email || '',
          role:
            (r?.role as UserRole) ||
            (u.email === 'rogeriodelfrate@gmail.com' ? 'Admin' : 'Operador'),
          roleId: r?.id,
        }
      })
      setUsers(mapped)
    } catch (err) {
      console.error(err)
    } finally {
      setLoadingUsers(false)
    }
  }

  useEffect(() => {
    loadCompanyData()
    loadUsersData()
  }, [])

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingCompany(true)
    try {
      if (companySettings?.id) {
        await pb.collection('company_settings').update(companySettings.id, companyForm)
      } else {
        await pb.collection('company_settings').create({
          singleton_key: 'only',
          ...companyForm,
        })
      }
      toast({ title: 'Dados da empresa salvos com sucesso!' })
      loadCompanyData()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar', description: err?.message, variant: 'destructive' })
    } finally {
      setSavingCompany(false)
    }
  }

  const handleOpenCreateUser = () => {
    setEditingUser(null)
    setUserFormData({
      name: '',
      email: '',
      password: '',
      role: 'Operador',
    })
    setUserModalOpen(true)
  }

  const handleOpenEditUser = (u: UserItem) => {
    setEditingUser(u)
    setUserFormData({
      name: u.name,
      email: u.email,
      password: '',
      role: u.role,
    })
    setUserModalOpen(true)
  }

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmittingUser(true)

    try {
      if (editingUser) {
        // Atualizar usuário
        await pb.collection('users').update(editingUser.id, {
          name: userFormData.name,
          email: userFormData.email,
        })

        // Atualizar papel
        if (editingUser.roleId) {
          await pb.collection('user_roles').update(editingUser.roleId, {
            role: userFormData.role,
          })
        } else {
          await pb.collection('user_roles').create({
            user: editingUser.id,
            role: userFormData.role,
          })
        }
        toast({ title: 'Usuário atualizado com sucesso!' })
      } else {
        // Criar novo usuário
        const newUser = await pb.collection('users').create({
          name: userFormData.name,
          email: userFormData.email,
          password: userFormData.password || 'Mudar@123',
          passwordConfirm: userFormData.password || 'Mudar@123',
        })

        // Criar papel
        await pb.collection('user_roles').create({
          user: newUser.id,
          role: userFormData.role,
        })
        toast({ title: 'Novo usuário criado com sucesso!' })
      }

      setUserModalOpen(false)
      loadUsersData()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar usuário', description: err?.message, variant: 'destructive' })
    } finally {
      setSubmittingUser(false)
    }
  }

  const handleSendResetEmail = async (email: string) => {
    try {
      await pb.collection('users').requestPasswordReset(email)
      toast({
        title: 'E-mail enviado',
        description: `Link de redefinição de senha enviado para ${email}.`,
      })
    } catch (err: any) {
      toast({ title: 'Erro', description: err?.message, variant: 'destructive' })
    }
  }

  const getRoleBadge = (role: UserRole) => {
    switch (role) {
      case 'Admin':
        return (
          <Badge className="bg-teal-100 text-teal-800 border-teal-200">Admin (Acesso Total)</Badge>
        )
      case 'Financeiro':
        return <Badge className="bg-blue-100 text-blue-800 border-blue-200">Financeiro</Badge>
      case 'Operador':
        return <Badge className="bg-amber-100 text-amber-800 border-amber-200">Operador</Badge>
      default:
        return <Badge className="bg-slate-100 text-slate-700">Consultor (Leitura)</Badge>
    }
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          Configurações do Sistema
        </h2>
        <p className="text-xs text-slate-500">
          Gerencie os dados cadastrais da empresa, equipe e permissões de acesso, além dos
          parâmetros fiscais.
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="bg-slate-100 p-1 border border-slate-200">
          <TabsTrigger value="geral" className="text-xs flex items-center gap-1.5">
            <Building className="h-3.5 w-3.5" /> Dados da Empresa
          </TabsTrigger>
          <TabsTrigger value="usuarios" className="text-xs flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" /> Usuários & Permissões
          </TabsTrigger>
          <TabsTrigger value="fiscal" className="text-xs flex items-center gap-1.5">
            <Receipt className="h-3.5 w-3.5" /> Parâmetros Fiscais
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: DADOS DA EMPRESA */}
        <TabsContent value="geral" className="space-y-6">
          <form onSubmit={handleSaveCompany} className="space-y-6">
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="pb-3 border-b border-slate-100">
                <CardTitle className="text-sm font-semibold text-slate-900">
                  Identificação da Empresa (Single-Tenant)
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Estes dados serão apresentados nos orçamentos, contratos e impressões do sistema.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Nome / Razão Social *
                  </Label>
                  <Input
                    value={companyForm.nome}
                    onChange={(e) => setCompanyForm({ ...companyForm, nome: e.target.value })}
                    required
                    className="h-9 text-xs font-medium"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">CNPJ</Label>
                  <Input
                    value={companyForm.cnpj}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, cnpj: formatCPFCNPJ(e.target.value) })
                    }
                    className="h-9 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Inscrição Estadual (IE)
                  </Label>
                  <Input
                    value={companyForm.ie}
                    onChange={(e) => setCompanyForm({ ...companyForm, ie: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Telefone / WhatsApp
                  </Label>
                  <Input
                    value={companyForm.telefone}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, telefone: formatPhone(e.target.value) })
                    }
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    E-mail Principal de Contato
                  </Label>
                  <Input
                    type="email"
                    value={companyForm.email_contato}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, email_contato: e.target.value })
                    }
                    className="h-9 text-xs"
                  />
                </div>

                <div className="md:col-span-2 space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Endereço Comercial Completo
                  </Label>
                  <Input
                    value={companyForm.endereco}
                    onChange={(e) => setCompanyForm({ ...companyForm, endereco: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Slogan / Especialidade da Empresa
                  </Label>
                  <Input
                    value={companyForm.slogan}
                    onChange={(e) => setCompanyForm({ ...companyForm, slogan: e.target.value })}
                    placeholder="Engenharia Elétrica, CFTV e Controle de Acesso"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Responsável Técnico & CREA
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      value={companyForm.responsavel_tecnico}
                      onChange={(e) =>
                        setCompanyForm({ ...companyForm, responsavel_tecnico: e.target.value })
                      }
                      placeholder="Nome do Responsável"
                      className="h-9 text-xs"
                    />
                    <Input
                      value={companyForm.crea_responsavel}
                      onChange={(e) =>
                        setCompanyForm({ ...companyForm, crea_responsavel: e.target.value })
                      }
                      placeholder="CREA-SP..."
                      className="h-9 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Chave PIX Oficial</Label>
                  <Input
                    value={companyForm.chave_pix}
                    onChange={(e) => setCompanyForm({ ...companyForm, chave_pix: e.target.value })}
                    placeholder="CNPJ ou e-mail"
                    className="h-9 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Dados Bancários / Agência / Conta
                  </Label>
                  <Input
                    value={companyForm.dados_bancarios}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, dados_bancarios: e.target.value })
                    }
                    placeholder="Banco Santander Ag 3412 C/C..."
                    className="h-9 text-xs"
                  />
                </div>

                {/* Meios de Pagamento Disponíveis nas Propostas */}
                <div className="md:col-span-2 space-y-2.5 p-3.5 bg-slate-50 rounded-lg border border-slate-200 shadow-xs">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <CreditCard className="h-4 w-4 text-teal-700" /> Meios de Pagamento
                      Pré-configurados (Proposta)
                    </Label>
                    <span className="text-[10px] text-slate-500">
                      Disponíveis para múltipla seleção nas propostas
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {companyForm.meios_pagamento_disponiveis.map((meio, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 bg-white border border-slate-300 text-slate-800 text-xs px-2.5 py-1 rounded-md shadow-2xs"
                      >
                        <span>{meio}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setCompanyForm((prev) => ({
                              ...prev,
                              meios_pagamento_disponiveis: prev.meios_pagamento_disponiveis.filter(
                                (_, i) => i !== idx,
                              ),
                            }))
                          }}
                          className="text-slate-400 hover:text-rose-600 ml-1"
                        >
                          &times;
                        </button>
                      </span>
                    ))}
                  </div>

                  <div className="flex gap-2 pt-1">
                    <Input
                      value={newMeioText}
                      onChange={(e) => setNewMeioText(e.target.value)}
                      placeholder="Adicionar novo meio de pagamento (ex: Cheque, TED, Depósito)..."
                      className="h-8 text-xs bg-white max-w-md"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          if (newMeioText.trim()) {
                            setCompanyForm((prev) => ({
                              ...prev,
                              meios_pagamento_disponiveis: [
                                ...prev.meios_pagamento_disponiveis,
                                newMeioText.trim(),
                              ],
                            }))
                            setNewMeioText('')
                          }
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (newMeioText.trim()) {
                          setCompanyForm((prev) => ({
                            ...prev,
                            meios_pagamento_disponiveis: [
                              ...prev.meios_pagamento_disponiveis,
                              newMeioText.trim(),
                            ],
                          }))
                          setNewMeioText('')
                        }
                      }}
                      className="text-xs h-8"
                    >
                      + Adicionar Meio
                    </Button>
                  </div>
                </div>

                {/* Logo da Empresa para Documentos (Item 8) */}
                <div className="md:col-span-2 space-y-2.5 p-3.5 bg-slate-50 rounded-lg border border-slate-200 shadow-xs">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Building className="h-4 w-4 text-teal-700" /> Logotipo Oficial da Empresa
                      (Documentos & Propostas RD)
                    </Label>
                    <span className="text-[10px] text-slate-500">
                      Asset oficial pré-configurado
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                    <div className="flex-1 w-full space-y-1">
                      <Input
                        value={companyForm.logo_url}
                        onChange={(e) =>
                          setCompanyForm({ ...companyForm, logo_url: e.target.value })
                        }
                        placeholder="Caminho do asset (/assets/logo-rd.png) ou URL externa"
                        className="h-9 text-xs flex-1 bg-white"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setCompanyForm({ ...companyForm, logo_url: rdLogoUrl })}
                          className="text-[11px] text-teal-700 hover:text-teal-900 font-semibold underline cursor-pointer"
                        >
                          Restaurar Logotipo Oficial RD Padrão
                        </button>
                      </div>
                    </div>
                    {/* Container com fundo branco arredondado para visualização fiel */}
                    <div className="h-16 w-28 bg-white rounded-lg border border-slate-200 shadow-xs p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                      <img
                        src={companyForm.logo_url || rdLogoUrl}
                        alt="Logo RD Engenharia & Segurança"
                        className="max-h-full max-w-full object-contain"
                        onError={(e) => {
                          ;(e.currentTarget as HTMLImageElement).src = rdLogoUrl
                        }}
                      />
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    O logotipo oficial da RD Engenharia &amp; Segurança (circular com engrenagem,
                    raio e cadeado) aparece no cabeçalho executivo de todas as propostas comerciais,
                    orçamentos, contratos e na barra lateral de navegação do sistema.
                  </p>
                </div>

                {/* Assinatura Manuscrita Oficial da Empresa */}
                <div className="md:col-span-2 space-y-2.5 p-3.5 bg-slate-50 rounded-lg border border-slate-200 shadow-xs">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <PenTool className="h-4 w-4 text-blue-800" /> Assinatura Manuscrita Oficial
                      (Propostas, Contratos & Ordens de Serviço)
                    </Label>
                    <span className="text-[10px] text-slate-500">
                      Asset extraído com fundo transparente
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                    <div className="flex-1 w-full space-y-1">
                      <Input
                        value={companyForm.assinatura_url}
                        onChange={(e) =>
                          setCompanyForm({ ...companyForm, assinatura_url: e.target.value })
                        }
                        placeholder="Caminho do asset (/assinatura-rd.png) ou URL externa"
                        className="h-9 text-xs flex-1 bg-white"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setCompanyForm({ ...companyForm, assinatura_url: rdAssinaturaUrl })
                          }
                          className="text-[11px] text-blue-700 hover:text-blue-900 font-semibold underline cursor-pointer"
                        >
                          Restaurar Assinatura Manuscrita Padrão
                        </button>
                      </div>
                    </div>
                    {/* Container com fundo branco e linha pontilhada simulando a assinatura */}
                    <div className="h-16 w-40 bg-white rounded-lg border border-slate-200 shadow-xs p-1.5 flex flex-col items-center justify-center shrink-0 overflow-hidden relative">
                      {companyForm.assinatura_url && companyForm.assinatura_url !== 'none' ? (
                        <>
                          <img
                            src={companyForm.assinatura_url || rdAssinaturaUrl}
                            alt="Assinatura Manuscrita Oficial RD"
                            className="max-h-11 max-w-full object-contain z-10 relative"
                            onError={(e) => {
                              ;(e.currentTarget as HTMLImageElement).src = rdAssinaturaUrl
                            }}
                          />
                          <div className="w-4/5 border-b border-slate-300 absolute bottom-2" />
                        </>
                      ) : (
                        <span className="text-[10px] text-slate-400 italic">Sem assinatura</span>
                      )}
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    A assinatura manuscrita oficial é impressa com fundo transparente sobre a linha
                    do responsável no bloco de assinaturas das propostas comerciais e das ordens de
                    serviço.
                  </p>
                </div>

                {/* Textos Padrão Configuráveis (Item 1) */}
                <div className="md:col-span-2 space-y-1.5 pt-2 border-t">
                  <Label className="text-xs font-bold text-blue-950 uppercase">
                    Textos Padrão para Propostas e Contratos RD (Item 1)
                  </Label>
                </div>

                <div className="md:col-span-2 space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Condições Padrão de Garantia
                  </Label>
                  <Textarea
                    value={companyForm.texto_padrao_garantia}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, texto_padrao_garantia: e.target.value })
                    }
                    placeholder="Garantia de 12 meses..."
                    className="text-xs min-h-[60px]"
                  />
                </div>

                <div className="md:col-span-2 space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Formas Padrão de Pagamento
                  </Label>
                  <Textarea
                    value={companyForm.texto_padrao_pagamento}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, texto_padrao_pagamento: e.target.value })
                    }
                    placeholder="Sinal de 50% e 2 parcelas..."
                    className="text-xs min-h-[60px]"
                  />
                </div>

                <div className="md:col-span-2 space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Observações Gerais (Diárias R$ 650, Km R$ 1,51 etc)
                  </Label>
                  <Textarea
                    value={companyForm.texto_padrao_observacoes}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, texto_padrao_observacoes: e.target.value })
                    }
                    placeholder="Condições de fornecimento, infraestrutura, diária de equipe..."
                    className="text-xs min-h-[80px]"
                  />
                </div>
              </CardContent>
            </Card>

            <div className="flex justify-end">
              <Button
                type="submit"
                disabled={savingCompany}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
              >
                {savingCompany ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="mr-1.5 h-3.5 w-3.5" />
                )}
                Salvar Dados da Empresa
              </Button>
            </div>
          </form>
        </TabsContent>

        {/* TAB 2: USUÁRIOS E PERMISSÕES */}
        <TabsContent value="usuarios" className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Membros da Equipe</h3>
              <p className="text-xs text-slate-500">
                Cadastre novos operadores, administradores ou consultores com níveis de acesso
                granulares.
              </p>
            </div>
            {hasPermission('usuarios', 'create') && (
              <Button
                size="sm"
                onClick={handleOpenCreateUser}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
              >
                <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Adicionar Usuário
              </Button>
            )}
          </div>

          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Nome</th>
                      <th className="px-4 py-3">E-mail</th>
                      <th className="px-4 py-3 text-center">Nível de Acesso</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-3.5 font-medium text-slate-900">
                          {u.name || 'Sem nome'}
                          {u.id === currentUser?.id && (
                            <span className="text-[10px] text-teal-700 ml-2 font-normal">
                              (Você)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 font-mono">{u.email}</td>
                        <td className="px-4 py-3.5 text-center">{getRoleBadge(u.role)}</td>
                        <td className="px-4 py-3.5 text-right space-x-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleSendResetEmail(u.email)}
                            title="Enviar e-mail para redefinição de senha"
                            className="h-7 text-xs text-slate-500 hover:text-slate-800"
                          >
                            <KeyRound className="h-3 w-3 mr-1" /> Resetar Senha
                          </Button>
                          {hasPermission('usuarios', 'update') && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleOpenEditUser(u)}
                              className="h-8 w-8 text-slate-600 hover:text-teal-700"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: CONFIGURAÇÃO FISCAL (REUSO DO COMPONENTE FISCAL) */}
        <TabsContent value="fiscal" className="space-y-6">
          <FiscalModule />
        </TabsContent>
      </Tabs>

      {/* User Create/Edit Dialog */}
      <Dialog open={userModalOpen} onOpenChange={setUserModalOpen}>
        <DialogContent className="max-w-md">
          <form onSubmit={handleSaveUser}>
            <DialogHeader>
              <DialogTitle>
                {editingUser ? 'Editar Usuário & Papel' : 'Cadastrar Novo Usuário'}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Nome Completo *</Label>
                <Input
                  value={userFormData.name}
                  onChange={(e) => setUserFormData({ ...userFormData, name: e.target.value })}
                  placeholder="Ex: Ana Paula"
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">E-mail de Login *</Label>
                <Input
                  type="email"
                  value={userFormData.email}
                  onChange={(e) => setUserFormData({ ...userFormData, email: e.target.value })}
                  placeholder="ana@empresa.com.br"
                  required
                  className="h-9 text-xs"
                />
              </div>

              {!editingUser && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Senha Inicial</Label>
                  <Input
                    type="password"
                    value={userFormData.password}
                    onChange={(e) => setUserFormData({ ...userFormData, password: e.target.value })}
                    placeholder="Mínimo 8 caracteres"
                    className="h-9 text-xs"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Nível de Acesso (Papel)
                </Label>
                <Select
                  value={userFormData.role}
                  onValueChange={(val: UserRole) => setUserFormData({ ...userFormData, role: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Admin">Admin (Acesso Total & Gestão de Usuários)</SelectItem>
                    <SelectItem value="Financeiro">
                      Financeiro (Faturas, Despesas, Fiscal, Vendas)
                    </SelectItem>
                    <SelectItem value="Operador">
                      Operador (Orçamentos, Ordens de Serviço, Estoque)
                    </SelectItem>
                    <SelectItem value="Consultor">Consultor (Somente Visualização)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setUserModalOpen(false)}>
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={submittingUser}
                className="bg-teal-700 hover:bg-teal-800 text-white"
              >
                {submittingUser ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar Usuário'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
