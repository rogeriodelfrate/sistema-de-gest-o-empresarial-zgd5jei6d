import React, { useState } from 'react'
import {
  Building2,
  Users,
  UserCheck,
  ShieldCheck,
  MapPin,
  Phone,
  Mail,
  FileText,
  Plus,
  ArrowLeft,
  Power,
  RotateCcw,
  Sparkles,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { PartnerCompanyModel, PartnerEmployeeModel, PartnerDocumentModel } from '@/types/erp'
import {
  savePartnerEmployee,
  inactivatePartnerEmployee,
  reactivatePartnerEmployee,
  evaluatePartnerDocValidity,
} from '@/services/partnerService'
import { formatCPFCNPJ, formatCEP, formatPhone } from '@/lib/formatters'
import { useToast } from '@/hooks/use-toast'
import { PartnerDocumentsModal } from './PartnerDocumentsModal'

interface PartnerCompanyDetailProps {
  company: PartnerCompanyModel
  employees: PartnerEmployeeModel[]
  documents: PartnerDocumentModel[]
  canManage: boolean
  isResponsavelUser: boolean
  onBack: () => void
  onRefresh: () => void
  onEditCompany?: () => void
}

export function PartnerCompanyDetail({
  company,
  employees,
  documents,
  canManage,
  isResponsavelUser,
  onBack,
  onRefresh,
  onEditCompany,
}: PartnerCompanyDetailProps) {
  const { toast } = useToast()

  // Se o usuário pode gerenciar os colaboradores da empresa (Admin/Gestor ou o próprio responsável da parceira)
  const canManageEmployees = canManage || isResponsavelUser

  // Modal de inclusão de colaborador enxuto: nome completo + função apenas
  const [employeeDialogOpen, setEmployeeDialogOpen] = useState(false)
  const [empNome, setEmpNome] = useState('')
  const [empFuncao, setEmpFuncao] = useState('')
  const [empTelefone, setEmpTelefone] = useState('')
  const [savingEmp, setSavingEmp] = useState(false)

  // Modal de documentos e NRs
  const [docsModalOpen, setDocsModalOpen] = useState(false)
  const [selectedColabForDocs, setSelectedColabForDocs] = useState<PartnerEmployeeModel | null>(
    null,
  )
  const [isResponsavelDocs, setIsResponsavelDocs] = useState(false)

  // Ações de salvar colaborador enxuto
  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!empNome.trim() || !empFuncao.trim()) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Informe o nome completo e a função/especialidade do colaborador.',
        variant: 'destructive',
      })
      return
    }

    setSavingEmp(true)
    try {
      await savePartnerEmployee({
        empresa: company.id,
        nome_completo: empNome.trim(),
        funcao: empFuncao.trim(),
        telefone: empTelefone.trim() || undefined,
        status: 'Ativo',
      })

      toast({
        title: 'Colaborador incluído!',
        description: `${empNome.trim()} adicionado à equipe com sucesso.`,
      })

      setEmpNome('')
      setEmpFuncao('')
      setEmpTelefone('')
      setEmployeeDialogOpen(false)
      onRefresh()
    } catch (err: any) {
      console.error('Erro ao salvar colaborador da parceira:', err)
      toast({
        title: 'Erro ao incluir colaborador',
        description: err?.message || 'Falha ao salvar colaborador.',
        variant: 'destructive',
      })
    } finally {
      setSavingEmp(false)
    }
  }

  // Ação de inativar colaborador (NUNCA EXCLUIR para preservar histórico)
  const handleInactivate = async (emp: PartnerEmployeeModel) => {
    if (
      !window.confirm(
        `Deseja realmente inativar o colaborador "${emp.nome_completo}"? O histórico de ordens de serviço e documentos continuará preservado.`,
      )
    ) {
      return
    }

    try {
      await inactivatePartnerEmployee(emp.id)
      toast({
        title: 'Colaborador inativado',
        description: `${emp.nome_completo} agora está inativo. Você poderá reativá-lo a qualquer momento.`,
      })
      onRefresh()
    } catch (err: any) {
      toast({
        title: 'Erro ao inativar',
        description: err?.message || 'Falha ao inativar colaborador.',
        variant: 'destructive',
      })
    }
  }

  // Ação de reativar colaborador inativo
  const handleReactivate = async (emp: PartnerEmployeeModel) => {
    try {
      await reactivatePartnerEmployee(emp.id)
      toast({
        title: 'Colaborador reativado!',
        description: `${emp.nome_completo} está ativo novamente na equipe da empresa.`,
      })
      onRefresh()
    } catch (err: any) {
      toast({
        title: 'Erro ao reativar',
        description: err?.message || 'Falha ao reativar colaborador.',
        variant: 'destructive',
      })
    }
  }

  // Documentos do responsável
  const respDocs = documents.filter((d) => d.is_responsavel)

  // Estatísticas de colaboradores
  const ativos = employees.filter((e) => e.status !== 'Inativo')
  const inativos = employees.filter((e) => e.status === 'Inativo')

  // Abrir modal de documentos do responsável
  const handleOpenRespDocs = () => {
    setSelectedColabForDocs(null)
    setIsResponsavelDocs(true)
    setDocsModalOpen(true)
  }

  // Abrir modal de documentos do colaborador
  const handleOpenColabDocs = (colab: PartnerEmployeeModel) => {
    setSelectedColabForDocs(colab)
    setIsResponsavelDocs(false)
    setDocsModalOpen(true)
  }

  // Documentos filtrados para o modal ativo
  const modalDocs = isResponsavelDocs
    ? respDocs
    : selectedColabForDocs
      ? documents.filter((d) => d.colaborador === selectedColabForDocs.id)
      : []

  // Documentos vencidos ou vencendo na parceira
  const docsAlertSummary = documents.reduce(
    (acc, d) => {
      const v = evaluatePartnerDocValidity(d.data_validade)
      if (v.isVencido) acc.vencidos++
      else if (v.isVencendo30) acc.vencendo++
      return acc
    },
    { vencidos: 0, vencendo: 0 },
  )

  return (
    <div className="space-y-6">
      {/* Barra de navegação e volta */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onBack}
            className="h-9 gap-1.5 text-xs text-slate-700 font-semibold border-slate-200 hover:bg-slate-100"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Voltar à lista de parceiros</span>
          </Button>

          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight flex items-center gap-2">
              <span>{company.nome_fantasia || company.razao_social}</span>
              <Badge
                className={
                  company.status === 'Inativo'
                    ? 'bg-slate-200 text-slate-700 text-[10px]'
                    : 'bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px]'
                }
              >
                {company.status || 'Ativo'}
              </Badge>
            </h2>
            <p className="text-xs text-slate-500 font-mono">CNPJ: {formatCPFCNPJ(company.cnpj)}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canManage && onEditCompany && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onEditCompany}
              className="text-xs font-semibold"
            >
              Editar Dados da Empresa
            </Button>
          )}

          {canManageEmployees && (
            <Button
              type="button"
              onClick={() => setEmployeeDialogOpen(true)}
              size="sm"
              className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Incluir Colaborador
            </Button>
          )}
        </div>
      </div>

      {/* Grid: Card da Empresa e Card do Responsável */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Card 1: Dados da Empresa Parceira */}
        <Card className="lg:col-span-2 border-slate-200 shadow-2xs bg-white">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="h-4 w-4 text-teal-700" />
                Dados Cadastrais da Empresa Parceira
              </CardTitle>
              <Badge variant="outline" className="text-[10px]">
                Terceirizada
              </Badge>
            </div>
            <CardDescription className="text-xs text-slate-500">
              Informações formais e endereço completo para prestação de serviços.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-0 text-xs text-slate-700">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
              <div>
                <span className="text-[10px] text-slate-400 block font-semibold uppercase">
                  Razão Social
                </span>
                <strong className="text-slate-900">{company.razao_social}</strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block font-semibold uppercase">
                  Nome Fantasia
                </span>
                <span className="text-slate-800">{company.nome_fantasia || '—'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block font-semibold uppercase">
                  CNPJ
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {formatCPFCNPJ(company.cnpj)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block font-semibold uppercase">
                  Telefone da Empresa
                </span>
                <span className="text-slate-800 flex items-center gap-1">
                  <Phone className="h-3 w-3 text-slate-400" />
                  {formatPhone(company.telefone || company.responsavel_telefone || '') || '—'}
                </span>
              </div>
            </div>

            {/* Endereço completo */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-1">
              <span className="text-[10px] text-slate-400 block font-semibold uppercase flex items-center gap-1">
                <MapPin className="h-3 w-3 text-teal-600" />
                Endereço Completo
              </span>
              <p className="text-slate-800 font-medium">
                {company.logradouro
                  ? `${company.logradouro}, ${company.numero || 'S/N'}${
                      company.complemento ? ` (${company.complemento})` : ''
                    } — ${company.bairro || ''}, ${company.cidade || ''} - ${company.uf || ''}`
                  : 'Endereço não informado'}
              </p>
              {company.cep && (
                <p className="text-[11px] text-slate-500 font-mono">
                  CEP: {formatCEP(company.cep)}
                </p>
              )}
            </div>

            {company.observacoes && (
              <p className="text-[11px] text-slate-500 italic bg-amber-50/60 p-2.5 rounded-lg border border-amber-200/50">
                Observações: {company.observacoes}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Card 2: Responsável Legal & Acesso */}
        <Card className="border-teal-200/80 shadow-2xs bg-gradient-to-br from-teal-50/50 via-white to-slate-50">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-bold text-teal-950 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-teal-700" />
                Responsável Legal
              </CardTitle>
              <Badge className="bg-teal-700 text-white text-[10px]">Gestor Técnico</Badge>
            </div>
            <CardDescription className="text-xs text-slate-500">
              Acesso a Ordens de Serviço, orçamentos e gestão da equipe.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-0 text-xs">
            <div className="p-3 bg-white rounded-xl border border-teal-100 space-y-1.5 shadow-2xs">
              <div>
                <span className="text-[10px] text-slate-400 block font-semibold uppercase">
                  Nome do Responsável
                </span>
                <strong className="text-slate-900 text-sm">{company.responsavel_nome}</strong>
              </div>

              {company.responsavel_telefone && (
                <div className="flex items-center gap-1.5 text-slate-700">
                  <Phone className="h-3 w-3 text-teal-600" />
                  <span>{formatPhone(company.responsavel_telefone)}</span>
                </div>
              )}

              {company.responsavel_email && (
                <div className="flex items-center gap-1.5 text-slate-700 truncate">
                  <Mail className="h-3 w-3 text-teal-600" />
                  <span className="truncate">{company.responsavel_email}</span>
                </div>
              )}
            </div>

            {/* Espaço para Documentos e NRs do Responsável */}
            <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-slate-600 uppercase block">
                    Documentos / NRs do Responsável
                  </span>
                  <span className="text-xs font-semibold text-teal-800">
                    {respDocs.length} documento(s) cadastrado(s)
                  </span>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpenRespDocs}
                className="w-full h-8 text-xs font-semibold text-teal-900 border-teal-300 hover:bg-teal-50"
              >
                <FileText className="h-3.5 w-3.5 mr-1.5 text-teal-700" />
                Documentos &amp; NRs do Responsável
              </Button>
            </div>

            {/* Status de alertas gerais */}
            {(docsAlertSummary.vencidos > 0 || docsAlertSummary.vencendo > 0) && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-0.5">
                <span className="font-bold block">Alertas de NRs na empresa:</span>
                {docsAlertSummary.vencidos > 0 && (
                  <span className="text-rose-700 font-semibold block">
                    • {docsAlertSummary.vencidos} certificado(s) vencido(s)
                  </span>
                )}
                {docsAlertSummary.vencendo > 0 && (
                  <span className="text-amber-800 block">
                    • {docsAlertSummary.vencendo} certificado(s) vencem em menos de 30 dias
                  </span>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ============================================================ */}
      {/* LISTA DE COLABORADORES DA EMPRESA PARCEIRA                   */}
      {/* ============================================================ */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white p-4 rounded-xl border border-slate-200">
          <div>
            <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
              <Users className="h-5 w-5 text-teal-700" />
              Equipe de Colaboradores &amp; Técnicos Contratados
            </h3>
            <p className="text-xs text-slate-500">
              Colaboradores que executam serviços de campo pela empresa parceira com controle de
              NRs.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Badge variant="outline" className="text-xs">
              Ativos: <strong className="ml-1 text-emerald-700">{ativos.length}</strong>
            </Badge>
            {inativos.length > 0 && (
              <Badge variant="outline" className="text-xs text-slate-500">
                Inativos: <strong className="ml-1">{inativos.length}</strong>
              </Badge>
            )}

            {canManageEmployees && (
              <Button
                type="button"
                onClick={() => setEmployeeDialogOpen(true)}
                size="sm"
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Incluir Colaborador
              </Button>
            )}
          </div>
        </div>

        {employees.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-xl border border-dashed border-slate-200 space-y-3">
            <UserCheck className="h-12 w-12 text-slate-300 mx-auto" />
            <h4 className="text-sm font-bold text-slate-700">
              Nenhum colaborador cadastrado para esta parceira
            </h4>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              {canManageEmployees
                ? 'Cadastre os técnicos da empresa parceira (apenas Nome Completo e Função). Cada colaborador terá seu prontuário com upload de certificados e NRs.'
                : 'Esta empresa parceira ainda não possui técnicos ou colaboradores vinculados.'}
            </p>
            {canManageEmployees && (
              <Button
                type="button"
                onClick={() => setEmployeeDialogOpen(true)}
                size="sm"
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Cadastrar Primeiro Colaborador
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {employees.map((colab) => {
              const isAtivo = colab.status !== 'Inativo'
              const colabDocs = documents.filter((d) => d.colaborador === colab.id)
              const colabVencidos = colabDocs.filter(
                (d) => evaluatePartnerDocValidity(d.data_validade).isVencido,
              ).length
              const colabVencendo = colabDocs.filter(
                (d) => evaluatePartnerDocValidity(d.data_validade).isVencendo30,
              ).length

              return (
                <div
                  key={colab.id}
                  className={`p-4 rounded-xl border transition-all flex flex-col justify-between ${
                    !isAtivo
                      ? 'bg-slate-50/80 border-slate-200 opacity-75'
                      : 'bg-white border-slate-200 hover:border-teal-300 shadow-2xs hover:shadow-xs'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4
                          className={`text-sm font-black truncate ${
                            isAtivo ? 'text-slate-900' : 'text-slate-500 line-through'
                          }`}
                        >
                          {colab.nome_completo}
                        </h4>
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-teal-50 text-teal-800 border-teal-200 mt-1 font-semibold"
                        >
                          {colab.funcao}
                        </Badge>
                      </div>

                      <Badge
                        className={`text-[10px] shrink-0 font-bold ${
                          isAtivo
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {colab.status || 'Ativo'}
                      </Badge>
                    </div>

                    {colab.telefone && (
                      <p className="text-xs text-slate-600 flex items-center gap-1.5">
                        <Phone className="h-3 w-3 text-slate-400" />
                        {formatPhone(colab.telefone)}
                      </p>
                    )}

                    {/* Resumo de documentos e NRs */}
                    <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">Documentos / NRs:</span>
                        <strong className="font-mono text-slate-900">
                          {colabDocs.length} cadastrado(s)
                        </strong>
                      </div>

                      {colabVencidos > 0 && (
                        <span className="text-[10px] text-rose-700 font-bold block">
                          ⚠ {colabVencidos} documento(s) vencido(s)
                        </span>
                      )}
                      {colabVencendo > 0 && (
                        <span className="text-[10px] text-amber-700 font-semibold block">
                          ⏱ {colabVencendo} vencendo em 30d
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Ações do colaborador */}
                  <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenColabDocs(colab)}
                      className="flex-1 h-8 text-xs font-semibold text-teal-900 border-teal-200 hover:bg-teal-50"
                    >
                      <FileText className="h-3.5 w-3.5 mr-1 text-teal-700" />
                      Documentos &amp; NRs
                    </Button>

                    {/* Botões Inativar / Reativar (NUNCA excluir) */}
                    {canManageEmployees && (
                      <>
                        {isAtivo ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleInactivate(colab)}
                            className="h-8 px-2 text-xs text-slate-500 hover:text-amber-700 hover:bg-amber-50"
                            title="Inativar colaborador (preserva histórico de OSs e documentos)"
                          >
                            <Power className="h-3.5 w-3.5 mr-1 text-amber-600" />
                            Inativar
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleReactivate(colab)}
                            className="h-8 px-2 text-xs text-emerald-800 border-emerald-300 hover:bg-emerald-50"
                            title="Reativar colaborador na equipe da empresa"
                          >
                            <RotateCcw className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                            Reativar
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* DIÁLOGO ENXUTO: INCLUIR COLABORADOR                          */}
      {/* Regra do usuário: nome completo + função apenas             */}
      {/* ============================================================ */}
      <Dialog open={employeeDialogOpen} onOpenChange={setEmployeeDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-teal-600" />
              Novo Colaborador da Empresa Parceira
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Formulário enxuto: preencha apenas os dados operacionais essenciais para emissão de OS
              e controle de NRs.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveEmployee} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome Completo *</Label>
              <Input
                type="text"
                required
                placeholder="Ex: Carlos Eduardo dos Santos"
                value={empNome}
                onChange={(e) => setEmpNome(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Função / Especialidade *
              </Label>
              <Input
                type="text"
                required
                placeholder="Ex: Técnico em CFTV, Eletricista, Alpinista Industrial"
                value={empFuncao}
                onChange={(e) => setEmpFuncao(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Telefone / WhatsApp (opcional)
              </Label>
              <Input
                type="text"
                placeholder="Ex: (11) 98765-4321"
                value={empTelefone}
                onChange={(e) => setEmpTelefone(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="bg-teal-50 p-3 rounded-lg border border-teal-200/80 text-[11px] text-teal-900 space-y-1">
              <div className="flex items-center gap-1 font-bold">
                <Sparkles className="h-3.5 w-3.5 text-teal-700" />
                Regra simplificada de cadastro
              </div>
              <p className="text-slate-600">
                Não é exigida data de admissão, e-mail ou dados CLT supérfluos. Os certificados e
                NRs podem ser anexados na ficha individual do colaborador a seguir.
              </p>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEmployeeDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={savingEmp}
                size="sm"
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
              >
                {savingEmp ? 'Salvando...' : 'Salvar Colaborador'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ============================================================ */}
      {/* MODAL DE DOCUMENTOS E NRs                                    */}
      {/* ============================================================ */}
      <PartnerDocumentsModal
        open={docsModalOpen}
        onOpenChange={setDocsModalOpen}
        company={company}
        employee={selectedColabForDocs}
        isResponsavel={isResponsavelDocs}
        documents={modalDocs}
        canManage={canManageEmployees}
        onDocumentsChanged={onRefresh}
      />
    </div>
  )
}
