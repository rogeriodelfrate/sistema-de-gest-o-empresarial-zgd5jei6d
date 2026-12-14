import React, { useState, useEffect } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { formatCPFCNPJ, formatCEP, formatPhone } from '@/lib/formatters'
import {
  CustomerClassification,
  CUSTOMER_CLASSIFICATION_OPTIONS,
  CustomerStatus,
  CustomerTipoContribuinteIcms,
  CustomerRegimeTributarioTomador,
  UserModel,
} from '@/types/erp'
import { lookupCnpj } from '@/services/cnpjService'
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
import { ArrowLeft, Save, Loader2, Search, MapPin, Navigation, RefreshCw } from 'lucide-react'
import { geocodeAddress } from '@/services/geolocationService'
import { captureCurrentCoordinates } from '@/services/timeClockService'
import { CepSmartInput } from '@/components/common/CepSmartInput'
import { CepAddressResult } from '@/services/cepService'
import {
  listClientAddresses,
  syncClientAddresses,
  ClientAddressInput,
} from '@/services/clientAddressService'
import {
  Plus,
  Trash2,
  Building,
  Star,
  Check,
  AlertCircle,
  Boxes,
  UserCheck,
  Mail,
} from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { MapPinAdjuster } from '@/components/common/MapPinAdjuster'
import { getErrorMessage, extractFieldErrors, FieldErrors } from '@/lib/pocketbase/errors'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ClientInventoryTab } from '@/components/customers/ClientInventoryTab'
import { escolherUnidadePrincipal, dedupeUnidades } from './unidadePrincipal'
import { useAuth } from '@/contexts/AuthContext'
import {
  filtrarCandidatosMatriz,
  validarVinculoMatriz,
  nomeExibicaoCliente,
} from '@/services/clienteMatrizFilialService'
import type { CustomerModel } from '@/types/erp'
import { Building2, Network, X } from 'lucide-react'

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
  const { hasPermission } = useAuth()
  const canEditCustomer = hasPermission('customers_update') || hasPermission('admin')

  const [activeFormTab, setActiveFormTab] = useState<'dados' | 'inventario'>('dados')

  const [loading, setLoading] = useState(false)
  const [fetchingCEP, setFetchingCEP] = useState(false)
  const [fetchingGeo, setFetchingGeo] = useState(false)
  const [capturingGps, setCapturingGps] = useState(false)
  const [fetchingCNPJ, setFetchingCNPJ] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})

  // Múltiplas Unidades / Endereços
  const [nomeUnidadePrincipal, setNomeUnidadePrincipal] = useState('Matriz / Principal')
  // Id da linha client_addresses da unidade principal (para o sync ATUALIZAR
  // em vez de criar duplicata a cada salvar — causa real das 3 linhas FM Anhanguera)
  const [unidadePrincipalId, setUnidadePrincipalId] = useState<string | null>(null)
  const [temMultiplasUnidades, setTemMultiplasUnidades] = useState(false)
  const [unidadesExtras, setUnidadesExtras] = useState<ClientAddressInput[]>([])

  // Ajustar pin (fonte da coordenada = usuário, sem geocodificação)
  const [pinTarget, setPinTarget] = useState<
    { kind: 'cliente' } | { kind: 'unidade'; idx: number } | null
  >(null)
  const [savingPin, setSavingPin] = useState(false)

  const applyPinToState = (lat: number, lng: number) => {
    if (pinTarget?.kind === 'cliente') {
      setFormData((prev) => ({ ...prev, latitude: lat, longitude: lng }))
    } else if (pinTarget?.kind === 'unidade') {
      const idx = pinTarget.idx
      setUnidadesExtras((prev) =>
        prev.map((u, i) => (i === idx ? { ...u, latitude: lat, longitude: lng } : u)),
      )
    }
    setPinTarget(null)
  }

  /**
   * Persiste a coordenada do pin direto no registro (sem geocodificação).
   * Para unidade extra com id: grava já em client_addresses (updateRecord).
   * Para o cliente (e unidade nova sem id): grava no estado local — a
   * coordenada persiste ao clicar em "Salvar Cadastro", fluxo já validado.
   */
  const persistPin = async (lat: number, lng: number) => {
    const target = pinTarget
    if (!target) return
    setSavingPin(true)
    try {
      if (target.kind === 'unidade') {
        const unidade = unidadesExtras[target.idx]
        if (unidade?.id) {
          await pb
            .collection('client_addresses')
            .update(unidade.id, { latitude: lat, longitude: lng })
          setUnidadesExtras((prev) =>
            prev.map((u, i) => (i === target.idx ? { ...u, latitude: lat, longitude: lng } : u)),
          )
        } else {
          applyPinToState(lat, lng)
          setSavingPin(false)
          toast({ title: 'Pin ajustado', description: 'Salve o cadastro para gravar a unidade.' })
          return
        }
      } else {
        if (isEditing && id) {
          await pb.collection('customers').update(id, { latitude: lat, longitude: lng })
          // Endereço único: a unidade principal (client_addresses) é a fonte da
          // coordenada para navegação e cruzamento de ponto. Sem este update,
          // o pin ajustado só chegava ao client_addresses via sync do submit —
          // e cadastros com 1 endereço ficavam sem o efeito imediato que as
          // unidades extras (2+ endereços) já tinham. O pin do usuário é a
          // fonte: geocodificação nunca sobrescreve (regra v0.0.816 mantida).
          // Fallback de robustez: se o load não resolveu o id da unidade
          // principal (falha transitória na listagem), busca na hora — o pin
          // ajustado NUNCA pode chegar só ao customers e deixar a unidade
          // (fonte da coordenada para navegação) para trás.
          let alvoUnidadeId = unidadePrincipalId
          if (!alvoUnidadeId) {
            try {
              const alvo = escolherUnidadePrincipal(await listClientAddresses(id))
              alvoUnidadeId = alvo?.id || null
            } catch {
              alvoUnidadeId = null
            }
          }
          if (alvoUnidadeId) {
            await pb
              .collection('client_addresses')
              .update(alvoUnidadeId, { latitude: lat, longitude: lng })
          }
        }
        applyPinToState(lat, lng)
        if (!isEditing) {
          setSavingPin(false)
          toast({ title: 'Pin ajustado', description: 'Salve o cadastro para gravar o cliente.' })
          return
        }
      }
      setSavingPin(false)
      toast({ title: 'Coordenada gravada', description: 'Pin ajustado com sucesso.' })
    } catch (err: any) {
      console.error('Erro ao gravar pin:', err)
      setSavingPin(false)
      toast({
        title: 'Erro ao gravar pin',
        description: getErrorMessage(err) || 'Não foi possível gravar a coordenada.',
        variant: 'destructive',
      })
    }
  }

  const [vendedores, setVendedores] = useState<UserModel[]>([])
  const [vendedoresLoading, setVendedoresLoading] = useState(false)
  const [vendedoresError, setVendedoresError] = useState<string | null>(null)
  const [fallbackVendedor, setFallbackVendedor] = useState<{ id: string; name: string } | null>(
    null,
  )

  const [formData, setFormData] = useState({
    nome_razao: '',
    nome_fantasia: '',
    tipo: 'PJ' as 'PF' | 'PJ',
    classificacao: 'Pessoa Jurídica' as CustomerClassification,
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
    nota_email_2: '',
    nota_email_3: '',
    nota_email_4: '',
    nota_email_5: '',
    sem_ie: false,
    tipo_contribuinte_icms: 'nao_contribuinte' as CustomerTipoContribuinteIcms,
    regime_tributario_tomador: 'nao_aplicavel' as CustomerRegimeTributarioTomador,
    status: 'Ativo' as CustomerStatus,
    vendedor_responsavel: '',
    contato_nome: '',
    codigo_municipio_ibge: '',
    latitude: undefined as number | undefined,
    longitude: undefined as number | undefined,
  })

  // ----- Vínculo MATRIZ / FILIAL (vínculo real: relation cliente_matriz) -----
  const [clienteMatrizId, setClienteMatrizId] = useState<string>('')
  const [matrizSelecionada, setMatrizSelecionada] = useState<CustomerModel | null>(null)
  const [todosClientes, setTodosClientes] = useState<CustomerModel[]>([])
  const [filiaisDoCliente, setFiliaisDoCliente] = useState<CustomerModel[]>([])
  const [buscaMatriz, setBuscaMatriz] = useState('')
  const [matrizDropdownAberto, setMatrizDropdownAberto] = useState(false)
  const [erroMatriz, setErroMatriz] = useState<string | null>(null)

  // Carregamento resiliente da lista de vendedores com retry automático (1 tentativa extra)
  const carregarVendedores = async () => {
    setVendedoresLoading(true)
    setVendedoresError(null)

    const fetchUsers = () => pb.collection('users').getFullList<UserModel>({ sort: 'name' })

    try {
      const uList = await fetchUsers()
      setVendedores(uList)
      setVendedoresError(null)
      return uList
    } catch (primeiroErro) {
      console.warn(
        'Primeira tentativa de carregar vendedores falhou, tentando novamente...',
        primeiroErro,
      )
      try {
        const uListRetry = await fetchUsers()
        setVendedores(uListRetry)
        setVendedoresError(null)
        return uListRetry
      } catch (segundoErro: any) {
        console.error('Falha persistente ao carregar lista de vendedores:', segundoErro)
        const msg = 'Não foi possível carregar a lista de vendedores. Verifique sua conexão.'
        setVendedoresError(msg)
        return []
      }
    } finally {
      setVendedoresLoading(false)
    }
  }

  useEffect(() => {
    let isMounted = true

    const loadAll = async () => {
      // 1. Dispara busca da lista de vendedores de forma garantida
      const vendedoresPromise = carregarVendedores()

      if (id) {
        try {
          // 2. Carrega o cliente com expand: 'vendedor_responsavel' e endereços em paralelo
          const [rec, addresses, uList] = await Promise.all([
            pb.collection('customers').getOne(id, { expand: 'vendedor_responsavel' }),
            listClientAddresses(id),
            vendedoresPromise,
          ])

          if (!isMounted) return

          // Fallback para vendedor gravado: se houver expand ou id gravado
          const savedVendedorId = (rec as any).vendedor_responsavel || ''
          const expandedVendedor = (rec as any).expand?.vendedor_responsavel

          if (savedVendedorId) {
            const vendedorEncontradoNaLista = (uList || []).find((v) => v.id === savedVendedorId)
            if (!vendedorEncontradoNaLista) {
              const fallbackNome =
                expandedVendedor?.name ||
                expandedVendedor?.email ||
                `Vendedor (${savedVendedorId.slice(0, 8)}...)`
              setFallbackVendedor({
                id: savedVendedorId,
                name: fallbackNome,
              })
            } else {
              setFallbackVendedor(null)
            }
          } else {
            setFallbackVendedor(null)
          }

          // Unidade principal: preferir a marcada como principal; em caso de
          // DUPLICIDADE (mesma unidade geocodificada + ajustada manualmente),
          // o registro com coordenada ajustada manualmente vence (PEÇA 2d).
          const principal = escolherUnidadePrincipal(dedupeUnidades(addresses))
          if (principal) {
            // Preserva o id da unidade principal existente: o sync do submit
            // deve ATUALIZAR a linha em vez de criar duplicata a cada save.
            setUnidadePrincipalId(principal.id || null)
            setNomeUnidadePrincipal(principal.nome_unidade || 'Matriz / Principal')

            if (addresses.length > 1) {
              setTemMultiplasUnidades(true)
              const extras = addresses.filter((a) => a.id !== principal.id)
              setUnidadesExtras(
                extras.map((ex) => ({
                  id: ex.id,
                  cliente: ex.cliente,
                  nome_unidade: ex.nome_unidade,
                  cep: ex.cep || '',
                  logradouro: ex.logradouro || '',
                  numero: ex.numero || '',
                  complemento: ex.complemento || '',
                  bairro: ex.bairro || '',
                  cidade: ex.cidade || '',
                  uf: ex.uf || 'SP',
                  codigo_municipio_ibge: ex.codigo_municipio_ibge || '',
                  latitude: ex.latitude,
                  longitude: ex.longitude,
                  e_principal: false,
                  observacoes: ex.observacoes || '',
                  contato_nome: ex.contato_nome || '',
                  contato_telefone: ex.contato_telefone || '',
                })),
              )
            } else {
              setTemMultiplasUnidades(false)
              setUnidadesExtras([])
            }
          }

          // Pin ajustado vence: se o customers não tem coordenada, usa a da
          // unidade principal (client_addresses) em vez de re-geocodificar.
          setFormData({
            nome_razao: rec.nome_razao || '',
            nome_fantasia: rec.nome_fantasia || '',
            tipo: rec.tipo || 'PJ',
            classificacao: (rec.classificacao ||
              (rec.tipo === 'PF' ? 'Pessoa Física' : 'Pessoa Jurídica')) as CustomerClassification,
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
            nota_email_2: rec.nota_email_2 || '',
            nota_email_3: rec.nota_email_3 || '',
            nota_email_4: rec.nota_email_4 || '',
            nota_email_5: rec.nota_email_5 || '',
            sem_ie: Boolean(rec.sem_ie),
            tipo_contribuinte_icms: (rec.tipo_contribuinte_icms ||
              (rec.sem_ie
                ? 'nao_contribuinte'
                : rec.inscricao_estadual
                  ? 'contribuinte'
                  : 'nao_contribuinte')) as CustomerTipoContribuinteIcms,
            regime_tributario_tomador: (rec.regime_tributario_tomador ||
              'nao_aplicavel') as CustomerRegimeTributarioTomador,
            status: (rec.status || 'Ativo') as CustomerStatus,
            vendedor_responsavel: savedVendedorId,
            contato_nome: rec.contato_nome || '',
            codigo_municipio_ibge: rec.codigo_municipio_ibge || '',
            // Pin ajustado vence: se o customers não tem coordenada, usa a da
            // unidade principal (client_addresses) em vez de re-geocodificar.
            latitude:
              typeof rec.latitude === 'number'
                ? rec.latitude
                : typeof principal?.latitude === 'number'
                  ? principal.latitude
                  : undefined,
            longitude:
              typeof rec.longitude === 'number'
                ? rec.longitude
                : typeof principal?.longitude === 'number'
                  ? principal.longitude
                  : undefined,
          })

          // Vínculo MATRIZ/FILIAL: matriz gravada + filiais deste cliente
          const savedMatrizId = ((rec as any).cliente_matriz || '') as string
          setClienteMatrizId(savedMatrizId)
          try {
            const todos = await pb.collection('customers').getFullList<CustomerModel>({
              sort: 'nome_razao',
              filter: `cliente_matriz = "${id}" || id = "${savedMatrizId}" || cliente_matriz = ""`,
              fields:
                'id,nome_razao,nome_fantasia,documento,cidade,uf,status,cliente_matriz,tipo,classificacao',
            })
            if (!isMounted) return
            setTodosClientes(todos)
            const matriz = savedMatrizId ? todos.find((c) => c.id === savedMatrizId) || null : null
            setMatrizSelecionada(matriz)
          } catch (errClientes) {
            console.warn('Falha ao carregar candidatos matriz/filiais:', errClientes)
            try {
              const fallback = await pb.collection('customers').getOne<CustomerModel>(savedMatrizId)
              if (isMounted) setMatrizSelecionada(fallback)
            } catch {
              /* intentionally ignored */
            }
          }
          try {
            const filiais = await pb.collection('customers').getFullList<CustomerModel>({
              sort: 'nome_razao',
              filter: `cliente_matriz = "${id}"`,
              fields:
                'id,nome_razao,nome_fantasia,documento,cidade,uf,status,cliente_matriz,tipo,classificacao',
            })
            if (isMounted) setFiliaisDoCliente(filiais)
          } catch (errFiliais) {
            console.warn('Falha ao carregar filiais do cliente:', errFiliais)
          }
        } catch (err) {
          console.error(err)
          if (isMounted) {
            toast({
              title: 'Erro',
              description: 'Erro ao carregar cliente.',
              variant: 'destructive',
            })
          }
        }
      } else {
        // Novo cadastro: aguarda vendedores
        await vendedoresPromise
        // Vínculo MATRIZ/FILIAL: lista completa de candidatos a matriz
        try {
          const todos = await pb.collection('customers').getFullList<CustomerModel>({
            sort: 'nome_razao',
            fields:
              'id,nome_razao,nome_fantasia,documento,cidade,uf,status,cliente_matriz,tipo,classificacao',
          })
          if (isMounted) setTodosClientes(todos)
        } catch (errClientes) {
          console.warn('Falha ao carregar candidatos a matriz:', errClientes)
        }
      }
    }

    loadAll()

    return () => {
      isMounted = false
    }
  }, [id])

  // Item 4: Busca resiliente por CNPJ com múltiplos provedores em cascata
  const handleSearchCNPJ = async () => {
    const cleanCnpj = formData.documento.replace(/\D/g, '')
    if (cleanCnpj.length !== 14) {
      toast({
        title: 'CNPJ inválido ou incompleto',
        description: `O CNPJ digitado contém ${cleanCnpj.length} dígitos. Informe os 14 dígitos numéricos para efetuar a busca cadastral.`,
        variant: 'destructive',
      })
      return
    }

    setFetchingCNPJ(true)
    try {
      const result = await lookupCnpj(cleanCnpj, formData.cep)

      if (result.success && result.data) {
        const d = result.data
        const resolvedCep = d.cep ? formatCEP(d.cep) : formData.cep
        const resolvedLogr = d.logradouro || formData.logradouro
        const resolvedNum = d.numero || formData.numero
        const resolvedBairro = d.bairro || formData.bairro
        const resolvedCid = d.municipio || formData.cidade
        const resolvedUf = d.uf || formData.uf

        setFormData((prev) => ({
          ...prev,
          nome_razao: d.razao_social || prev.nome_razao,
          nome_fantasia: d.nome_fantasia || prev.nome_fantasia,
          logradouro: resolvedLogr,
          numero: resolvedNum,
          complemento: d.complemento || prev.complemento,
          bairro: resolvedBairro,
          cidade: resolvedCid,
          uf: resolvedUf,
          cep: resolvedCep,
          codigo_municipio_ibge: d.codigo_municipio_ibge || prev.codigo_municipio_ibge,
          email: d.email || prev.email,
          telefone: d.telefone ? formatPhone(d.telefone) : prev.telefone,
          contato_nome: d.contato_nome || prev.contato_nome,
          inscricao_estadual: d.inscricao_estadual || prev.inscricao_estadual,
        }))

        // Dispara geocodificação automática das coordenadas ao obter dados por CNPJ
        triggerGeocoding({
          logradouro: resolvedLogr,
          numero: resolvedNum,
          bairro: resolvedBairro,
          cidade: resolvedCid,
          uf: resolvedUf,
          cep: resolvedCep,
        })

        toast({
          title: `CNPJ localizado (${result.provider})`,
          description: d.razao_social
            ? `${d.razao_social}${d.municipio ? ` — ${d.municipio}/${d.uf}` : ''}`
            : 'Dados cadastrais preenchidos com sucesso.',
        })
      } else {
        toast({
          title: 'CNPJ não encontrado',
          description:
            result.error ||
            'Não foi possível encontrar a empresa informada. Verifique os dígitos ou preencha os dados manualmente.',
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      console.error('Erro ao buscar CNPJ:', err)
      toast({
        title: 'Falha na consulta do CNPJ',
        description:
          err?.message ||
          'Não foi possível conectar aos serviços cadastrais. Preencha os campos manualmente.',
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
      let resolvedLogradouro = formData.logradouro
      let resolvedBairro = formData.bairro
      let resolvedCidade = formData.cidade
      let resolvedUf = formData.uf

      try {
        let gotData = false
        // 1. Tenta BrasilAPI v2 (traz código IBGE em data.ibge.city ou data.city_ibge_code)
        try {
          const resB = await fetch(`https://brasilapi.com.br/api/cep/v2/${cleanCep}`)
          if (resB.ok) {
            const dataB = await resB.json()
            const ibgeFromCep =
              dataB.ibge?.city ||
              dataB.city_ibge_code ||
              (typeof dataB.ibge === 'string' ? dataB.ibge : '') ||
              ''
            resolvedLogradouro = dataB.street || resolvedLogradouro
            resolvedBairro = dataB.neighborhood || resolvedBairro
            resolvedCidade = dataB.city || resolvedCidade
            resolvedUf = dataB.state || resolvedUf

            setFormData((prev) => ({
              ...prev,
              logradouro: resolvedLogradouro,
              bairro: resolvedBairro,
              cidade: resolvedCidade,
              uf: resolvedUf,
              codigo_municipio_ibge: ibgeFromCep ? String(ibgeFromCep) : prev.codigo_municipio_ibge,
            }))
            gotData = true
            toast({
              title: 'CEP localizado',
              description: `${dataB.city} - ${dataB.state} (IBGE: ${ibgeFromCep || 'N/D'})`,
            })
          }
        } catch {
          /* intentionally ignored */
        }

        // 2. Fallback ViaCEP
        if (!gotData) {
          const res = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`)
          if (res.ok) {
            const data = await res.json()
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
                codigo_municipio_ibge: data.ibge ? String(data.ibge) : prev.codigo_municipio_ibge,
              }))
              gotData = true
              toast({
                title: 'CEP localizado',
                description: `${data.localidade} - ${data.uf} (IBGE: ${data.ibge || 'N/D'})`,
              })
            }
          }
        }

        // Dispara geocodificação automática das coordenadas se tiver rua ou CEP.
        // Guarda estrutural: triggerGeocoding NUNCA sobrescreve coordenada já
        // presente (pin ajustado vence) — nada a fazer aqui além de delegar.
        if (gotData || cleanCep) {
          triggerGeocoding({
            logradouro: resolvedLogradouro,
            numero: formData.numero,
            bairro: resolvedBairro,
            cidade: resolvedCidade,
            uf: resolvedUf,
            cep: cleanCep,
          })
        }
      } catch (err) {
        console.error('CEP error:', err)
      } finally {
        setFetchingCEP(false)
      }
    }
  }

  // Geocodificação automática via OpenStreetMap / Nominatim.
  // REGRA ESTRUTURAL: o pin ajustado manualmente pelo usuário é a fonte da
  // coordenada — geocodificação automática (busca de CNPJ/CEP) NUNCA sobrescreve
  // uma coordenada já presente (force=true apenas no botão explícito).
  const triggerGeocoding = async (
    paramsOverride?: {
      logradouro?: string
      numero?: string
      bairro?: string
      cidade?: string
      uf?: string
      cep?: string
    },
    opts?: { force?: boolean },
  ) => {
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
        setFormData((prev) => {
          const jaTemCoordenada =
            typeof prev.latitude === 'number' &&
            !isNaN(prev.latitude) &&
            typeof prev.longitude === 'number' &&
            !isNaN(prev.longitude)
          if (jaTemCoordenada && !opts?.force) return prev
          return {
            ...prev,
            latitude: geo.latitude,
            longitude: geo.longitude,
          }
        })
        toast({
          title: 'Coordenadas obtidas',
          description: `Lat: ${geo.latitude.toFixed(5)}, Lon: ${geo.longitude.toFixed(5)}`,
        })
      }
    } catch (err) {
      console.warn('Geocodificação cliente falhou:', err)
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    setFieldErrors({})

    const cleanNomeRazao = (formData.nome_razao || '').trim()
    const cleanDocumento = (formData.documento || '').trim()

    if (!cleanNomeRazao) {
      const msg = 'O Nome / Razão Social é obrigatório.'
      setFormError(msg)
      setFieldErrors({ nome_razao: 'Preenchimento obrigatório' })
      toast({
        title: 'Campo obrigatório',
        description: msg,
        variant: 'destructive',
      })
      return
    }

    if (!cleanDocumento) {
      const msg = formData.tipo === 'PJ' ? 'O CNPJ é obrigatório.' : 'O CPF é obrigatório.'
      setFormError(msg)
      setFieldErrors({ documento: 'Preenchimento obrigatório' })
      toast({
        title: 'Campo obrigatório',
        description: msg,
        variant: 'destructive',
      })
      return
    }

    // Validação de formato de e-mail nos campos de envio de nota fiscal (campos vazios são permitidos)
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    const notaEmailFields: Array<{
      key: 'nota_email' | 'nota_email_2' | 'nota_email_3' | 'nota_email_4' | 'nota_email_5'
      label: string
    }> = [
      { key: 'nota_email', label: 'E-mail de envio 1 (Principal)' },
      { key: 'nota_email_2', label: 'E-mail de envio 2' },
      { key: 'nota_email_3', label: 'E-mail de envio 3' },
      { key: 'nota_email_4', label: 'E-mail de envio 4' },
      { key: 'nota_email_5', label: 'E-mail de envio 5' },
    ]

    for (const f of notaEmailFields) {
      const val = (formData[f.key] || '').trim()
      if (val && !emailRegex.test(val)) {
        const msg = `O ${f.label} "${val}" possui um formato inválido de e-mail. Corrija ou deixe em branco.`
        setFormError(msg)
        setFieldErrors({ [f.key]: 'Formato de e-mail inválido' })
        toast({
          title: 'E-mail inválido',
          description: msg,
          variant: 'destructive',
        })
        return
      }
    }

    // Validação MATRIZ/FILIAL (espelha a regra do hook server-side)
    const erroVinculo = validarVinculoMatriz(clienteMatrizId || null, id || null, todosClientes)
    if (erroVinculo) {
      setErroMatriz(erroVinculo)
      setFormError(erroVinculo)
      toast({ title: 'Vínculo inválido', description: erroVinculo, variant: 'destructive' })
      return
    }

    setLoading(true)
    try {
      // 1. Se o endereço possui cidade/logradouro ou CEP mas não tem coordenadas GPS válidas (ou 0,0),
      // executa geocodificação preventiva automática antes de salvar (mesmo mecanismo de geolocationService)
      let currentLat =
        typeof formData.latitude === 'number' &&
        !isNaN(formData.latitude) &&
        formData.latitude !== 0
          ? formData.latitude
          : undefined
      let currentLon =
        typeof formData.longitude === 'number' &&
        !isNaN(formData.longitude) &&
        formData.longitude !== 0
          ? formData.longitude
          : undefined

      if (
        (currentLat == null || currentLon == null) &&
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
            currentLon = autoGeo.longitude
            setFormData((prev) => ({
              ...prev,
              latitude: autoGeo.latitude,
              longitude: autoGeo.longitude,
            }))
          }
        } catch (geoErr) {
          console.warn('Geocodificação pré-salvamento ignorada com segurança:', geoErr)
        }
      }

      // 2. Montar payload estritamente limpo e tipado para a collection customers
      const payload: Record<string, any> = {
        nome_razao: cleanNomeRazao,
        nome_fantasia: (formData.nome_fantasia || '').trim(),
        tipo: formData.classificacao === 'Pessoa Física' ? 'PF' : 'PJ',
        classificacao: formData.classificacao,
        documento: cleanDocumento,
        inscricao_estadual: (formData.inscricao_estadual || '').trim(),
        inscricao_municipal: (formData.inscricao_municipal || '').trim(),
        email: (formData.email || '').trim(),
        telefone: (formData.telefone || '').trim(),
        telefone_secundario: (formData.telefone_secundario || '').trim(),
        website: (formData.website || '').trim(),
        observacoes: (formData.observacoes || '').trim(),
        cep: (formData.cep || '').trim(),
        logradouro: (formData.logradouro || '').trim(),
        numero: (formData.numero || '').trim(),
        complemento: (formData.complemento || '').trim(),
        bairro: (formData.bairro || '').trim(),
        cidade: (formData.cidade || '').trim(),
        uf: (formData.uf || 'SP').trim(),
        pais: (formData.pais || 'Brasil').trim(),
        nota_email: (formData.nota_email || '').trim(),
        nota_email_2: (formData.nota_email_2 || '').trim(),
        nota_email_3: (formData.nota_email_3 || '').trim(),
        nota_email_4: (formData.nota_email_4 || '').trim(),
        nota_email_5: (formData.nota_email_5 || '').trim(),
        sem_ie: Boolean(formData.sem_ie),
        tipo_contribuinte_icms: formData.tipo_contribuinte_icms || 'nao_contribuinte',
        regime_tributario_tomador: formData.regime_tributario_tomador || 'nao_aplicavel',
        status: formData.status || 'Ativo',
        vendedor_responsavel: formData.vendedor_responsavel || undefined,
        contato_nome: (formData.contato_nome || '').trim(),
        codigo_municipio_ibge: (formData.codigo_municipio_ibge || '').trim(),
        // Vínculo real MATRIZ/FILIAL: relation em branco limpa o vínculo
        cliente_matriz: clienteMatrizId || '',
      }

      // Envia latitude e longitude apenas se forem números válidos
      if (typeof currentLat === 'number' && !isNaN(currentLat)) {
        payload.latitude = currentLat
      }
      if (typeof currentLon === 'number' && !isNaN(currentLon)) {
        payload.longitude = currentLon
      }

      let savedCustomerId = id
      if (isEditing && id) {
        await pb.collection('customers').update(id, payload)
        toast({ title: 'Cliente atualizado', description: 'Dados cadastrais salvos com sucesso.' })
      } else {
        const created = await pb.collection('customers').create(payload)
        savedCustomerId = created.id
        toast({
          title: 'Cliente cadastrado',
          description: 'Registro criado com sucesso no sistema.',
        })
      }

      // 3. Sincronizar unidades/endereços vinculados (client_addresses)
      if (savedCustomerId) {
        try {
          const addressesToSync: ClientAddressInput[] = [
            {
              // Id preservado do load: atualiza a linha principal em vez de
              // criar duplicata a cada salvamento (correção estrutural)
              id: unidadePrincipalId || undefined,
              cliente: savedCustomerId,
              nome_unidade: nomeUnidadePrincipal.trim() || 'Matriz / Principal',
              cep: payload.cep,
              logradouro: payload.logradouro,
              numero: payload.numero,
              complemento: payload.complemento,
              bairro: payload.bairro,
              cidade: payload.cidade,
              uf: payload.uf,
              codigo_municipio_ibge: payload.codigo_municipio_ibge,
              latitude: currentLat,
              longitude: currentLon,
              e_principal: true,
              contato_nome: payload.contato_nome,
              contato_telefone: payload.telefone,
            },
          ]

          if (temMultiplasUnidades) {
            for (const u of unidadesExtras) {
              if (u.nome_unidade && u.nome_unidade.trim()) {
                addressesToSync.push({
                  ...u,
                  cliente: savedCustomerId,
                  e_principal: false,
                })
              }
            }
          }

          await syncClientAddresses(savedCustomerId, addressesToSync)
        } catch (syncErr: any) {
          console.error('Aviso: falha ao sincronizar unidades vinculadas:', syncErr)
          toast({
            title: 'Aviso sobre Unidades',
            description:
              'Os dados do cliente foram salvos, mas houve uma oscilação ao registrar a unidade vinculada: ' +
              getErrorMessage(syncErr),
            variant: 'destructive',
          })
        }
      }

      navigate('/clientes')
    } catch (err: any) {
      console.error('Erro ao salvar cliente:', err)
      const extracted = extractFieldErrors(err)
      setFieldErrors(extracted)
      const friendlyMsg =
        getErrorMessage(err) || 'Falha ao salvar cliente. Verifique os dados informados.'
      setFormError(friendlyMsg)
      toast({
        title: 'Erro ao salvar cliente',
        description: friendlyMsg,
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

      {formError && (
        <Alert variant="destructive" className="border-red-300 bg-red-50 text-red-900">
          <AlertCircle className="h-4 w-4 text-red-600" />
          <AlertDescription className="text-xs font-medium ml-2">{formError}</AlertDescription>
        </Alert>
      )}

      {/* Navegação por Abas (Dados Cadastrais vs Inventário de Equipamentos) */}
      {isEditing && (
        <Tabs
          value={activeFormTab}
          onValueChange={(v) => setActiveFormTab(v as 'dados' | 'inventario')}
          className="w-full"
        >
          <TabsList className="grid w-full sm:w-auto grid-cols-2 bg-slate-100 p-1 border border-slate-200">
            <TabsTrigger value="dados" className="text-xs font-semibold gap-1.5">
              <UserCheck className="h-3.5 w-3.5" /> Dados Cadastrais &amp; Fiscais
            </TabsTrigger>
            <TabsTrigger value="inventario" className="text-xs font-semibold gap-1.5">
              <Boxes className="h-3.5 w-3.5" /> Inventário de Equipamentos
            </TabsTrigger>
          </TabsList>

          <TabsContent value="inventario" className="mt-4">
            <ClientInventoryTab
              clienteId={id!}
              clienteNome={formData.nome_fantasia || formData.nome_razao || 'Cliente'}
              readOnly={!canEditCustomer}
            />
          </TabsContent>
        </Tabs>
      )}

      {(!isEditing || activeFormTab === 'dados') && (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Seção 1: Identificação */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900">
                1. Identificação do Cliente
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              {/* SUBSTITUIÇÃO DOS BOTÕES PF/PJ PELA CAIXA DE SELEÇÃO EXATA DE CLASSIFICAÇÃO */}
              <div className="p-3 bg-blue-50/50 border border-blue-200 rounded-lg space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <Label
                      htmlFor="classificacao-select"
                      className="text-xs font-bold text-blue-950 flex items-center gap-2"
                    >
                      Classificação do Cliente &amp; Tabela de Preço *
                    </Label>
                    <p className="text-[11px] text-blue-800">
                      Define a tabela comercial de preços padrão para propostas geradas para este
                      cliente.
                    </p>
                  </div>
                  <div className="w-full sm:w-72">
                    <select
                      id="classificacao-select"
                      value={formData.classificacao}
                      onChange={(e) => {
                        const val = e.target.value as CustomerClassification
                        const derivedTipo = val === 'Pessoa Física' ? 'PF' : 'PJ'
                        let autoRegime = formData.regime_tributario_tomador
                        if (val === 'Órgão Público sem Retenção') {
                          autoRegime = 'orgao_publico_sem_retencao'
                        } else if (
                          val === 'Órgão Público' &&
                          autoRegime !== 'orgao_publico_sem_retencao'
                        ) {
                          autoRegime = 'orgao_publico'
                        }
                        setFormData({
                          ...formData,
                          classificacao: val,
                          tipo: derivedTipo,
                          regime_tributario_tomador: autoRegime,
                        })
                      }}
                      className="w-full h-9 rounded-md border border-blue-300 bg-white px-3 py-1 text-xs font-semibold text-slate-900 shadow-xs focus:outline-hidden focus:ring-2 focus:ring-blue-600"
                    >
                      {CUSTOMER_CLASSIFICATION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    {formData.tipo === 'PJ' ? 'Razão Social *' : 'Nome Completo *'}
                  </Label>
                  <Input
                    value={formData.nome_razao}
                    onChange={(e) => {
                      setFormData({ ...formData, nome_razao: e.target.value })
                      if (fieldErrors.nome_razao) {
                        setFieldErrors((prev) => {
                          const copy = { ...prev }
                          delete copy.nome_razao
                          return copy
                        })
                      }
                    }}
                    placeholder={
                      formData.tipo === 'PJ'
                        ? 'Ex: Indústria e Comércio Ltda'
                        : 'Ex: Carlos Alberto'
                    }
                    required
                    className={`h-9 text-xs ${fieldErrors.nome_razao ? 'border-red-500 focus-visible:ring-red-400' : ''}`}
                  />
                  {fieldErrors.nome_razao && (
                    <p className="text-[11px] text-red-600 font-medium">{fieldErrors.nome_razao}</p>
                  )}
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
                    onChange={(e) => {
                      setFormData({ ...formData, documento: formatCPFCNPJ(e.target.value) })
                      if (fieldErrors.documento) {
                        setFieldErrors((prev) => {
                          const copy = { ...prev }
                          delete copy.documento
                          return copy
                        })
                      }
                    }}
                    placeholder={formData.tipo === 'PJ' ? '00.000.000/0000-00' : '000.000.000-00'}
                    required
                    className={`h-9 text-xs font-mono ${fieldErrors.documento ? 'border-red-500 focus-visible:ring-red-400' : ''}`}
                  />
                  {fieldErrors.documento && (
                    <p className="text-[11px] text-red-600 font-medium">{fieldErrors.documento}</p>
                  )}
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
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-slate-700">Status Cadastral</Label>
                    <span className="text-[10px] text-slate-500 font-medium">
                      {formData.status === 'Lead' || formData.status === 'Negociação'
                        ? '⚡ Novo Negócio'
                        : formData.status === 'Ativo'
                          ? '★ Cliente da Base'
                          : 'Inativo'}
                    </span>
                  </div>
                  <Select
                    value={formData.status}
                    onValueChange={(val: CustomerStatus) =>
                      setFormData({ ...formData, status: val })
                    }
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Lead">Lead (Contato Inicial)</SelectItem>
                      <SelectItem value="Negociação">Negociação (Em Andamento)</SelectItem>
                      <SelectItem value="Ativo">Ativo (Cliente da Base)</SelectItem>
                      <SelectItem value="Inativo">Inativo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Item 3: Campo VENDEDOR RESPONSÁVEL visível e editável a qualquer momento */}
                <div className="space-y-1.5 bg-emerald-50/50 p-3 rounded-md border border-emerald-200">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                      Vendedor Responsável (Comissão e Carteira)
                    </Label>
                    <div className="flex items-center gap-2">
                      {vendedoresLoading && (
                        <span className="text-[10px] text-emerald-700 flex items-center gap-1">
                          <Loader2 className="h-3 w-3 animate-spin text-emerald-600" />
                          Carregando...
                        </span>
                      )}
                      <span className="text-[10px] text-emerald-800 font-medium">
                        Titular da Carteira
                      </span>
                    </div>
                  </div>

                  {vendedoresError && (
                    <div className="flex items-center justify-between bg-amber-50 border border-amber-300 rounded p-2 text-[11px] text-amber-900">
                      <span>{vendedoresError}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={carregarVendedores}
                        disabled={vendedoresLoading}
                        className="h-6 text-[10px] text-amber-900 hover:bg-amber-100 px-2"
                      >
                        <RefreshCw
                          className={`h-3 w-3 mr-1 ${vendedoresLoading ? 'animate-spin' : ''}`}
                        />
                        Tentar novamente
                      </Button>
                    </div>
                  )}

                  <Select
                    value={formData.vendedor_responsavel || 'none'}
                    onValueChange={(val) => {
                      setFormData({
                        ...formData,
                        vendedor_responsavel: val === 'none' ? '' : val,
                      })
                      // Se selecionar outro vendedor da lista ou nenhum, limpa o fallback temporário se não coincidir
                      if (fallbackVendedor && val !== fallbackVendedor.id) {
                        // mantém o fallback se ainda precisar
                      }
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs bg-white border-emerald-300">
                      <SelectValue placeholder="Selecione o vendedor responsável..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Nenhum vendedor atribuído</SelectItem>

                      {/* Fallback extra se o vendedor salvo não estiver na lista uList */}
                      {fallbackVendedor &&
                        formData.vendedor_responsavel === fallbackVendedor.id &&
                        !vendedores.some((v) => v.id === fallbackVendedor.id) && (
                          <SelectItem key={fallbackVendedor.id} value={fallbackVendedor.id}>
                            {fallbackVendedor.name} (Atual)
                          </SelectItem>
                        )}

                      {vendedores.map((v) => (
                        <SelectItem key={v.id} value={v.id}>
                          {v.name || v.email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[10px] text-emerald-800">
                    Ao definir o vendedor do cliente, o cálculo de comissões passará a creditar a
                    este vendedor diretamente.
                  </p>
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
                  type="text"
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

          {/* Seção: Vínculo Matriz / Filial (vínculo real gravado no banco) */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Building2 className="h-4 w-4 text-indigo-700" />
                Vínculo com Matriz
              </CardTitle>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Este cliente é uma filial? Vincule-o à sua matriz. Deixe em branco para um cliente
                comum (pode atuar como matriz de outros). A relação de um nível: matriz → filiais.
              </p>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <div className="space-y-1.5 relative">
                <Label htmlFor="cliente-matriz" className="text-xs font-semibold text-slate-700">
                  Cliente Matriz (opcional)
                </Label>
                {matrizSelecionada && !matrizDropdownAberto ? (
                  <div className="flex items-center gap-2">
                    <div className="flex-1 flex items-center gap-2 min-h-[48px] lg:min-h-0 lg:h-9 px-3 rounded-xl lg:rounded-md border border-slate-200 bg-white">
                      <Building2 className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                      <span className="text-sm lg:text-xs truncate">
                        {nomeExibicaoCliente(matrizSelecionada)}
                        {matrizSelecionada.documento ? ` — ${matrizSelecionada.documento}` : ''}
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 text-slate-500 shrink-0"
                      aria-label="Remover vínculo com a matriz"
                      onClick={() => {
                        setClienteMatrizId('')
                        setMatrizSelecionada(null)
                        setErroMatriz(null)
                      }}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <Input
                    id="cliente-matriz"
                    value={buscaMatriz}
                    onChange={(e) => {
                      setBuscaMatriz(e.target.value)
                      setMatrizDropdownAberto(true)
                    }}
                    onFocus={() => setMatrizDropdownAberto(true)}
                    onBlur={() => window.setTimeout(() => setMatrizDropdownAberto(false), 150)}
                    placeholder="Digite o nome da matriz…"
                    autoComplete="off"
                    className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs rounded-xl lg:rounded-md"
                  />
                )}
                {matrizDropdownAberto && (
                  <div className="absolute z-30 w-full mt-1 rounded-md border border-slate-200 bg-white shadow-lg max-h-56 overflow-auto">
                    {filtrarCandidatosMatriz(todosClientes, id).length === 0 && (
                      <div className="px-3 py-2 text-xs text-slate-500">
                        Nenhum cliente disponível como matriz.
                      </div>
                    )}
                    {filtrarCandidatosMatriz(todosClientes, id)
                      .filter((c) => {
                        if (!buscaMatriz.trim()) return true
                        const t = buscaMatriz.toLowerCase()
                        return (
                          c.nome_razao?.toLowerCase().includes(t) ||
                          c.nome_fantasia?.toLowerCase().includes(t) ||
                          c.documento?.includes(buscaMatriz.replace(/\D/g, ''))
                        )
                      })
                      .slice(0, 30)
                      .map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 focus:bg-slate-50 focus:outline-none border-b border-slate-50 last:border-0"
                          onMouseDown={() => {
                            setClienteMatrizId(c.id)
                            setMatrizSelecionada(c)
                            setBuscaMatriz('')
                            setMatrizDropdownAberto(false)
                            setErroMatriz(null)
                          }}
                        >
                          <span className="block truncate text-xs font-medium text-slate-800">
                            {nomeExibicaoCliente(c)}
                          </span>
                          <span className="block text-[10px] text-slate-500">
                            {[c.documento, c.cidade && `${c.cidade}/${c.uf}`]
                              .filter(Boolean)
                              .join(' — ')}
                          </span>
                        </button>
                      ))}
                  </div>
                )}
                {erroMatriz && (
                  <p className="text-[11px] font-medium text-red-600" role="alert">
                    {erroMatriz}
                  </p>
                )}
              </div>

              {isEditing && filiaisDoCliente.length > 0 && (
                <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <Network className="h-3.5 w-3.5 text-indigo-700" />
                    <span className="text-xs font-bold text-indigo-900">
                      Filiais deste cliente ({filiaisDoCliente.length})
                    </span>
                  </div>
                  <ul className="space-y-1">
                    {filiaisDoCliente.map((f) => (
                      <li
                        key={f.id}
                        className="flex items-center justify-between gap-2 text-xs text-slate-700"
                      >
                        <span className="truncate">
                          {nomeExibicaoCliente(f)}
                          {f.documento ? ` — ${f.documento}` : ''}
                        </span>
                        <Link
                          to={`/clientes/${f.id}`}
                          className="text-[11px] font-medium text-indigo-700 hover:underline shrink-0"
                        >
                          Abrir
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {!isEditing && (
                <p className="text-[11px] text-slate-500">
                  Para vincular filiais a este cliente, salve-o primeiro e abra o cadastro de cada
                  filial vinculando-a a ele. A listagem de clientes mostra a relação completa.
                </p>
              )}
            </CardContent>
          </Card>

          {/* Seção 3: Endereços e Unidades */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Building className="h-4 w-4 text-teal-700" />
                  3. Endereço Principal e Unidades (Obras / Filiais)
                </CardTitle>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  O endereço principal é a sede/cobrança (usado nas faturas e propostas). Obras e
                  filiais adicionais podem ser cadastradas abaixo e selecionadas na OS.
                </p>
              </div>
              <div className="flex items-center gap-3 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200 self-start sm:self-auto">
                <Label
                  htmlFor="toggle-multiplas-unidades"
                  className="text-xs font-medium text-slate-700 cursor-pointer"
                >
                  Informar mais unidades / obras?
                </Label>
                <Switch
                  id="toggle-multiplas-unidades"
                  checked={temMultiplasUnidades}
                  onCheckedChange={(checked) => {
                    setTemMultiplasUnidades(checked)
                    if (checked && unidadesExtras.length === 0) {
                      setUnidadesExtras([
                        {
                          cliente: id || '',
                          nome_unidade: 'Obra 01',
                          cep: '',
                          logradouro: '',
                          numero: '',
                          complemento: '',
                          bairro: '',
                          cidade: '',
                          uf: 'SP',
                          codigo_municipio_ibge: '',
                          e_principal: false,
                        },
                      ])
                    }
                  }}
                />
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-6">
              {/* Bloco Unidade Principal */}
              <div className="p-4 rounded-lg border-2 border-teal-200 bg-teal-50/20 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-teal-100 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-800 bg-teal-100 px-2.5 py-1 rounded-full">
                      <Star className="h-3.5 w-3.5 fill-teal-600 text-teal-600" />
                      Unidade Principal (Cobrança / Sede)
                    </span>
                  </div>
                  <div className="w-full sm:w-72">
                    <Label className="text-sm lg:text-[11px] font-semibold text-slate-700">
                      Nome da Unidade Principal
                    </Label>
                    <Input
                      value={nomeUnidadePrincipal}
                      onChange={(e) => setNomeUnidadePrincipal(e.target.value)}
                      placeholder="Ex: Matriz / Sede"
                      className="min-h-[48px] lg:min-h-0 lg:h-8 text-base lg:text-xs bg-white mt-1 rounded-xl lg:rounded-md"
                    />
                  </div>{' '}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <CepSmartInput
                      value={formData.cep}
                      onChange={(cep) => setFormData((prev) => ({ ...prev, cep }))}
                      inputClassName="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs rounded-xl lg:rounded-md"
                      buttonClassName="min-h-[48px] lg:min-h-0 lg:h-9 px-3.5 text-sm lg:text-xs rounded-xl lg:rounded-md"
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
                          codigo_municipio_ibge:
                            resolved.codigo_municipio_ibge || prev.codigo_municipio_ibge,
                          latitude:
                            prev.latitude == null
                              ? (resolved.latitude ?? prev.latitude)
                              : prev.latitude,
                          longitude:
                            prev.longitude == null
                              ? (resolved.longitude ?? prev.longitude)
                              : prev.longitude,
                        }))
                      }}
                      showStatusBanner={false}
                    />
                  </div>

                  <div className="md:col-span-2 space-y-1.5">
                    <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                      Logradouro / Rua
                    </Label>
                    <Input
                      value={formData.logradouro}
                      onChange={(e) => setFormData({ ...formData, logradouro: e.target.value })}
                      placeholder="Ex: Av. Paulista"
                      className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                      Número
                    </Label>
                    <Input
                      value={formData.numero}
                      onChange={(e) => setFormData({ ...formData, numero: e.target.value })}
                      placeholder="1000"
                      className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                      Complemento
                    </Label>
                    <Input
                      value={formData.complemento}
                      onChange={(e) => setFormData({ ...formData, complemento: e.target.value })}
                      placeholder="Sala 12, Bloco B"
                      className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                      Bairro
                    </Label>
                    <Input
                      value={formData.bairro}
                      onChange={(e) => setFormData({ ...formData, bairro: e.target.value })}
                      placeholder="Centro"
                      className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                      Cidade
                    </Label>
                    <Input
                      value={formData.cidade}
                      onChange={(e) => setFormData({ ...formData, cidade: e.target.value })}
                      placeholder="São Paulo"
                      className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                      Estado (UF)
                    </Label>
                    <Select
                      value={formData.uf}
                      onValueChange={(val) => setFormData({ ...formData, uf: val })}
                    >
                      <SelectTrigger className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md">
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
                    <Label className="text-sm lg:text-xs font-semibold text-slate-700">País</Label>
                    <Input
                      value={formData.pais}
                      onChange={(e) => setFormData({ ...formData, pais: e.target.value })}
                      className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                      Código do Município (IBGE)
                    </Label>
                    <Input
                      value={formData.codigo_municipio_ibge}
                      onChange={(e) =>
                        setFormData({ ...formData, codigo_municipio_ibge: e.target.value })
                      }
                      placeholder="Preenchido auto pelo CEP (Ex: 3550308)"
                      className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs font-mono bg-white rounded-xl lg:rounded-md"
                    />
                  </div>
                  {/* Coordenadas GPS da Unidade Principal */}
                  <div className="md:col-span-3 p-3.5 bg-white border border-teal-200 rounded-lg space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 text-teal-700" />
                        <div>
                          <h4 className="text-xs font-bold text-slate-900">
                            Coordenadas GPS desta Unidade Principal
                          </h4>
                          <p className="text-[11px] text-slate-500">
                            Georreferenciamento para cruzamento de ponto de técnicos na sede.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => triggerGeocoding(undefined, { force: true })}
                          disabled={fetchingGeo}
                          className="h-8 text-xs text-slate-700 border-slate-300"
                        >
                          {fetchingGeo ? (
                            <Loader2 className="h-3 w-3 animate-spin mr-1 text-teal-600" />
                          ) : (
                            <MapPin className="h-3 w-3 mr-1 text-teal-600" />
                          )}
                          Geocodificar Endereço
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleCaptureGps}
                          disabled={capturingGps}
                          className="h-8 text-xs text-teal-800 border-teal-300 hover:bg-teal-50 font-semibold"
                        >
                          {capturingGps ? (
                            <Loader2 className="h-3 w-3 animate-spin mr-1 text-teal-700" />
                          ) : (
                            <Navigation className="h-3 w-3 mr-1 text-teal-700" />
                          )}
                          Capturar GPS do Aparelho
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setPinTarget({ kind: 'cliente' })}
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
                              latitude:
                                e.target.value !== '' ? parseFloat(e.target.value) : undefined,
                            })
                          }
                          placeholder="Ex: -23.561684"
                          className="h-8 text-xs font-mono bg-slate-50"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold text-slate-600">
                          Longitude
                        </Label>
                        <Input
                          type="number"
                          step="any"
                          value={formData.longitude != null ? formData.longitude : ''}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              longitude:
                                e.target.value !== '' ? parseFloat(e.target.value) : undefined,
                            })
                          }
                          placeholder="Ex: -46.655981"
                          className="h-8 text-xs font-mono bg-slate-50"
                        />
                      </div>
                    </div>

                    {formData.latitude != null && formData.longitude != null && (
                      <div className="text-[11px] text-teal-800 bg-teal-50 p-2 rounded border border-teal-200 flex items-center justify-between">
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
                          className="underline font-semibold hover:text-teal-950 ml-2"
                        >
                          Ver no Google Maps ↗
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Lista de Unidades Extras (Obras / Filiais) */}
              {temMultiplasUnidades && (
                <div className="space-y-4 pt-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2">
                      <Building className="h-4 w-4 text-blue-600" />
                      <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                        Unidades Adicionais / Obras vinculadas ao CNPJ ({unidadesExtras.length})
                      </h3>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setUnidadesExtras((prev) => [
                          ...prev,
                          {
                            cliente: id || '',
                            nome_unidade: `Obra ${String(prev.length + 1).padStart(2, '0')}`,
                            cep: '',
                            logradouro: '',
                            numero: '',
                            complemento: '',
                            bairro: '',
                            cidade: '',
                            uf: 'SP',
                            codigo_municipio_ibge: '',
                            e_principal: false,
                            contato_nome: '',
                            contato_telefone: '',
                          },
                        ])
                      }}
                      className="min-h-[48px] lg:min-h-0 lg:h-8 text-sm lg:text-xs text-blue-700 border-blue-200 hover:bg-blue-50 font-medium px-4"
                    >
                      <Plus className="h-4 w-4 lg:h-3.5 lg:w-3.5 mr-1.5" />
                      Adicionar Outra Unidade / Obra
                    </Button>
                  </div>

                  {unidadesExtras.length === 0 ? (
                    <div className="text-center py-6 px-4 border border-dashed border-slate-300 rounded-lg bg-slate-50 text-xs text-slate-500">
                      Nenhuma unidade extra adicionada. Clique no botão acima para incluir uma obra
                      ou filial.
                    </div>
                  ) : (
                    unidadesExtras.map((unidade, idx) => (
                      <div
                        key={idx}
                        className="p-4 sm:p-5 rounded-xl lg:rounded-lg border border-slate-200 bg-slate-50/70 space-y-4 shadow-sm"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
                          <div className="flex items-start sm:items-center gap-2.5 flex-1 w-full">
                            <span className="text-sm lg:text-xs font-bold text-slate-500 w-8 pt-3 sm:pt-0 shrink-0">
                              #{idx + 1}
                            </span>
                            <div className="flex-1 w-full space-y-1">
                              <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                                Nome da Unidade / Obra *
                              </Label>
                              <Input
                                value={unidade.nome_unidade}
                                onChange={(e) => {
                                  const val = e.target.value
                                  setUnidadesExtras((prev) =>
                                    prev.map((u, i) =>
                                      i === idx ? { ...u, nome_unidade: val } : u,
                                    ),
                                  )
                                }}
                                placeholder="Ex: Obra Jardim Paulista, Filial Santos..."
                                className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md w-full"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-2 sm:pt-0 w-full sm:w-auto justify-end">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                // Promove esta unidade extra a Unidade Principal
                                const target = unidadesExtras[idx]
                                // Os dados atuais da principal passam a ser uma unidade extra
                                const antigaPrincipal = {
                                  cliente: id || '',
                                  nome_unidade: nomeUnidadePrincipal || 'Unidade Anterior',
                                  cep: formData.cep,
                                  logradouro: formData.logradouro,
                                  numero: formData.numero,
                                  complemento: formData.complemento,
                                  bairro: formData.bairro,
                                  cidade: formData.cidade,
                                  uf: formData.uf,
                                  codigo_municipio_ibge: formData.codigo_municipio_ibge,
                                  latitude: formData.latitude,
                                  longitude: formData.longitude,
                                  e_principal: false,
                                  contato_nome: formData.contato_nome,
                                  contato_telefone: formData.telefone,
                                }

                                // Atualiza formData com o endereço da nova principal
                                setFormData((prev) => ({
                                  ...prev,
                                  cep: target.cep || '',
                                  logradouro: target.logradouro || '',
                                  numero: target.numero || '',
                                  complemento: target.complemento || '',
                                  bairro: target.bairro || '',
                                  cidade: target.cidade || '',
                                  uf: target.uf || 'SP',
                                  codigo_municipio_ibge: target.codigo_municipio_ibge || '',
                                  latitude: target.latitude,
                                  longitude: target.longitude,
                                }))
                                setNomeUnidadePrincipal(target.nome_unidade || 'Matriz')

                                // Substitui no array de extras a unidade promovida pela antiga principal
                                setUnidadesExtras((prev) => {
                                  const newExtras = [...prev]
                                  newExtras[idx] = antigaPrincipal
                                  return newExtras
                                })

                                toast({
                                  title: 'Unidade Principal alterada',
                                  description: `"${target.nome_unidade}" agora é a unidade principal de cobrança/sede deste cliente.`,
                                })
                              }}
                              className="min-h-[48px] lg:min-h-0 lg:h-8 text-sm lg:text-xs text-amber-700 border-amber-300 hover:bg-amber-50 px-3.5"
                              title="Tornar esta unidade a Principal (sede/cobrança)"
                            >
                              <Star className="h-4 w-4 lg:h-3.5 lg:w-3.5 mr-1.5 text-amber-600" />
                              Tornar Principal
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setUnidadesExtras((prev) => prev.filter((_, i) => i !== idx))
                              }}
                              className="min-h-[48px] lg:min-h-0 lg:h-8 text-sm lg:text-xs text-red-600 hover:text-red-700 hover:bg-red-50 px-3.5"
                            >
                              <Trash2 className="h-4 w-4 lg:h-3.5 lg:w-3.5 mr-1.5" />
                              Remover Unidade
                            </Button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          <div className="space-y-1.5">
                            <CepSmartInput
                              value={unidade.cep || ''}
                              onChange={(newCep) => {
                                setUnidadesExtras((prev) =>
                                  prev.map((u, i) => (i === idx ? { ...u, cep: newCep } : u)),
                                )
                              }}
                              inputClassName="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs rounded-xl lg:rounded-md"
                              buttonClassName="min-h-[48px] lg:min-h-0 lg:h-9 px-3.5 text-sm lg:text-xs rounded-xl lg:rounded-md"
                              currentAddress={{
                                logradouro: unidade.logradouro,
                                numero: unidade.numero,
                                bairro: unidade.bairro,
                                cidade: unidade.cidade,
                                uf: unidade.uf,
                              }}
                              onAddressResolved={(resolved: CepAddressResult) => {
                                setUnidadesExtras((prev) =>
                                  prev.map((u, i) =>
                                    i === idx
                                      ? {
                                          ...u,
                                          cep: resolved.cep || u.cep,
                                          logradouro: resolved.logradouro || u.logradouro,
                                          bairro: resolved.bairro || u.bairro,
                                          cidade: resolved.cidade || u.cidade,
                                          uf: resolved.uf || u.uf,
                                          codigo_municipio_ibge:
                                            resolved.codigo_municipio_ibge ||
                                            u.codigo_municipio_ibge,
                                          // Pin ajustado vence: só preenche se ainda não há coordenada
                                          latitude:
                                            u.latitude == null
                                              ? (resolved.latitude ?? u.latitude)
                                              : u.latitude,
                                          longitude:
                                            u.longitude == null
                                              ? (resolved.longitude ?? u.longitude)
                                              : u.longitude,
                                        }
                                      : u,
                                  ),
                                )
                              }}
                              showStatusBanner={false}
                            />
                          </div>

                          <div className="md:col-span-2 space-y-1.5">
                            <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                              Logradouro / Rua
                            </Label>
                            <Input
                              value={unidade.logradouro || ''}
                              onChange={(e) => {
                                const val = e.target.value
                                setUnidadesExtras((prev) =>
                                  prev.map((u, i) => (i === idx ? { ...u, logradouro: val } : u)),
                                )
                              }}
                              placeholder="Ex: Av. Brigadeiro Faria Lima"
                              className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                              Número
                            </Label>
                            <Input
                              value={unidade.numero || ''}
                              onChange={(e) => {
                                const val = e.target.value
                                setUnidadesExtras((prev) =>
                                  prev.map((u, i) => (i === idx ? { ...u, numero: val } : u)),
                                )
                              }}
                              placeholder="500"
                              className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                              Complemento
                            </Label>
                            <Input
                              value={unidade.complemento || ''}
                              onChange={(e) => {
                                const val = e.target.value
                                setUnidadesExtras((prev) =>
                                  prev.map((u, i) => (i === idx ? { ...u, complemento: val } : u)),
                                )
                              }}
                              placeholder="Torre A, Canteiro de Obras"
                              className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                              Bairro
                            </Label>
                            <Input
                              value={unidade.bairro || ''}
                              onChange={(e) => {
                                const val = e.target.value
                                setUnidadesExtras((prev) =>
                                  prev.map((u, i) => (i === idx ? { ...u, bairro: val } : u)),
                                )
                              }}
                              placeholder="Itaim Bibi"
                              className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                              Cidade
                            </Label>
                            <Input
                              value={unidade.cidade || ''}
                              onChange={(e) => {
                                const val = e.target.value
                                setUnidadesExtras((prev) =>
                                  prev.map((u, i) => (i === idx ? { ...u, cidade: val } : u)),
                                )
                              }}
                              placeholder="São Paulo"
                              className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                              Estado (UF)
                            </Label>
                            <Select
                              value={unidade.uf || 'SP'}
                              onValueChange={(val) => {
                                setUnidadesExtras((prev) =>
                                  prev.map((u, i) => (i === idx ? { ...u, uf: val } : u)),
                                )
                              }}
                            >
                              <SelectTrigger className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md">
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
                            <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                              Responsável / Contato Local
                            </Label>
                            <Input
                              value={unidade.contato_nome || ''}
                              onChange={(e) => {
                                const val = e.target.value
                                setUnidadesExtras((prev) =>
                                  prev.map((u, i) => (i === idx ? { ...u, contato_nome: val } : u)),
                                )
                              }}
                              placeholder="Ex: Eng. Roberto"
                              className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-sm lg:text-xs font-semibold text-slate-700">
                              Telefone da Unidade
                            </Label>
                            <Input
                              value={unidade.contato_telefone || ''}
                              onChange={(e) => {
                                const val = formatPhone(e.target.value)
                                setUnidadesExtras((prev) =>
                                  prev.map((u, i) =>
                                    i === idx ? { ...u, contato_telefone: val } : u,
                                  ),
                                )
                              }}
                              placeholder="(00) 90000-0000"
                              className="min-h-[48px] lg:min-h-0 lg:h-9 text-base lg:text-xs bg-white rounded-xl lg:rounded-md"
                            />
                          </div>

                          {/* Coordenadas GPS da Unidade Extra */}
                          <div className="md:col-span-3 p-3.5 bg-white border border-slate-200 rounded-xl lg:rounded-lg space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2">
                                <MapPin className="h-4 w-4 text-blue-600" />
                                <div>
                                  <h4 className="text-sm lg:text-xs font-bold text-slate-800">
                                    GPS / Coordenadas desta Obra
                                  </h4>
                                  <p className="text-xs lg:text-[11px] text-slate-500">
                                    Permite ao espelho de ponto reconhecer batidas feitas nesta
                                    obra.
                                  </p>
                                </div>
                              </div>

                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setPinTarget({ kind: 'unidade', idx })}
                                disabled={savingPin}
                                className="min-h-[48px] lg:min-h-0 lg:h-7 text-sm lg:text-xs text-red-700 border-red-300 hover:bg-red-50 px-4"
                              >
                                <MapPin className="h-4 w-4 lg:h-3 lg:w-3 mr-1 text-red-600" />
                                Ajustar pin
                              </Button>

                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={async () => {
                                  const geo = await geocodeAddress({
                                    logradouro: unidade.logradouro,
                                    numero: unidade.numero,
                                    bairro: unidade.bairro,
                                    cidade: unidade.cidade,
                                    uf: unidade.uf,
                                    cep: unidade.cep,
                                  })
                                  if (geo) {
                                    setUnidadesExtras((prev) =>
                                      prev.map((u, i) =>
                                        i === idx
                                          ? {
                                              ...u,
                                              latitude: geo.latitude,
                                              longitude: geo.longitude,
                                            }
                                          : u,
                                      ),
                                    )
                                    toast({
                                      title: 'Coordenadas da unidade obtidas',
                                      description: `Lat: ${geo.latitude.toFixed(5)}, Lon: ${geo.longitude.toFixed(5)}`,
                                    })
                                  } else {
                                    toast({
                                      title: 'Endereço não localizado',
                                      description:
                                        'Verifique os dados da obra para geocodificação.',
                                      variant: 'destructive',
                                    })
                                  }
                                }}
                                className="min-h-[48px] lg:min-h-0 lg:h-7 text-sm lg:text-xs text-slate-700 px-4"
                              >
                                <MapPin className="h-4 w-4 lg:h-3 lg:w-3 mr-1 text-blue-600" />
                                Geocodificar Obra
                              </Button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                              <div className="space-y-1">
                                <Label className="text-xs lg:text-[11px] font-semibold text-slate-600">
                                  Latitude
                                </Label>
                                <Input
                                  type="number"
                                  step="any"
                                  value={unidade.latitude != null ? unidade.latitude : ''}
                                  onChange={(e) => {
                                    const val =
                                      e.target.value !== '' ? parseFloat(e.target.value) : undefined
                                    setUnidadesExtras((prev) =>
                                      prev.map((u, i) => (i === idx ? { ...u, latitude: val } : u)),
                                    )
                                  }}
                                  placeholder="Ex: -23.561684"
                                  className="min-h-[48px] lg:min-h-0 lg:h-8 text-base lg:text-xs font-mono bg-slate-50 rounded-xl lg:rounded-md"
                                />
                              </div>

                              <div className="space-y-1">
                                <Label className="text-xs lg:text-[11px] font-semibold text-slate-600">
                                  Longitude
                                </Label>
                                <Input
                                  type="number"
                                  step="any"
                                  value={unidade.longitude != null ? unidade.longitude : ''}
                                  onChange={(e) => {
                                    const val =
                                      e.target.value !== '' ? parseFloat(e.target.value) : undefined
                                    setUnidadesExtras((prev) =>
                                      prev.map((u, i) =>
                                        i === idx ? { ...u, longitude: val } : u,
                                      ),
                                    )
                                  }}
                                  placeholder="Ex: -46.655981"
                                  className="min-h-[48px] lg:min-h-0 lg:h-8 text-base lg:text-xs font-mono bg-slate-50 rounded-xl lg:rounded-md"
                                />
                              </div>
                            </div>

                            {unidade.latitude != null && unidade.longitude != null && (
                              <div className="text-xs lg:text-[11px] text-blue-800 bg-blue-50 p-2.5 rounded-lg border border-blue-200 flex flex-wrap items-center justify-between gap-2">
                                <span>
                                  ✓ Obra georreferenciada:{' '}
                                  <strong>
                                    {unidade.latitude.toFixed(6)}, {unidade.longitude.toFixed(6)}
                                  </strong>
                                </span>
                                <a
                                  href={`https://www.google.com/maps?q=${unidade.latitude},${unidade.longitude}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="underline font-semibold hover:text-blue-950 ml-2"
                                >
                                  Ver no Maps ↗
                                </a>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Seção 4: Fiscal (cliente) */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div>
                  <CardTitle className="text-sm font-semibold text-slate-900">
                    4. Critérios Fiscais e E-mails de Envio de Notas
                  </CardTitle>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Configure os destinatários de DANFE / XML e os enquadramentos tributários do
                    cliente.
                  </p>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              {/* Bloco de 5 campos de e-mail para envio de notas fiscais simultâneas */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 text-teal-700" />
                      E-mails para Envio de Notas Fiscais (até 5 destinatários simultâneos)
                    </Label>
                    <p className="text-[11px] text-slate-600 leading-snug">
                      Ao emitir ou reenviar uma nota (NFS-e ou NF-e), o sistema dispara para todos
                      os e-mails preenchidos abaixo (o principal em <strong>Para</strong> e os
                      demais em <strong>Cópia (Cc)</strong>). Campos em branco são ignorados.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1.5 md:col-span-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-800">
                        E-mail de envio 1 (Principal)
                      </Label>
                      <span className="text-[10px] text-teal-700 font-semibold bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                        Destinatário Direto ("Para")
                      </span>
                    </div>
                    <Input
                      type="text"
                      value={formData.nota_email}
                      onChange={(e) => {
                        setFormData({ ...formData, nota_email: e.target.value })
                        if (fieldErrors.nota_email) {
                          setFieldErrors((prev) => {
                            const c = { ...prev }
                            delete c.nota_email
                            return c
                          })
                        }
                      }}
                      placeholder="nfe@empresa.com.br"
                      className={`h-9 text-xs bg-white ${fieldErrors.nota_email ? 'border-red-500 focus-visible:ring-red-400' : ''}`}
                    />
                    {fieldErrors.nota_email && (
                      <p className="text-[11px] text-red-600 font-medium">
                        {fieldErrors.nota_email}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-700">
                        E-mail de envio 2 (Cópia / Fiscal)
                      </Label>
                      <span className="text-[10px] text-slate-500 font-medium">Opcional</span>
                    </div>
                    <Input
                      type="text"
                      value={formData.nota_email_2}
                      onChange={(e) => {
                        setFormData({ ...formData, nota_email_2: e.target.value })
                        if (fieldErrors.nota_email_2) {
                          setFieldErrors((prev) => {
                            const c = { ...prev }
                            delete c.nota_email_2
                            return c
                          })
                        }
                      }}
                      placeholder="contabilidade@empresa.com.br"
                      className={`h-9 text-xs bg-white ${fieldErrors.nota_email_2 ? 'border-red-500 focus-visible:ring-red-400' : ''}`}
                    />
                    {fieldErrors.nota_email_2 && (
                      <p className="text-[11px] text-red-600 font-medium">
                        {fieldErrors.nota_email_2}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-700">
                        E-mail de envio 3 (Cópia / Financeiro)
                      </Label>
                      <span className="text-[10px] text-slate-500 font-medium">Opcional</span>
                    </div>
                    <Input
                      type="text"
                      value={formData.nota_email_3}
                      onChange={(e) => {
                        setFormData({ ...formData, nota_email_3: e.target.value })
                        if (fieldErrors.nota_email_3) {
                          setFieldErrors((prev) => {
                            const c = { ...prev }
                            delete c.nota_email_3
                            return c
                          })
                        }
                      }}
                      placeholder="financeiro@empresa.com.br"
                      className={`h-9 text-xs bg-white ${fieldErrors.nota_email_3 ? 'border-red-500 focus-visible:ring-red-400' : ''}`}
                    />
                    {fieldErrors.nota_email_3 && (
                      <p className="text-[11px] text-red-600 font-medium">
                        {fieldErrors.nota_email_3}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-700">
                        E-mail de envio 4 (Cópia / Gerência)
                      </Label>
                      <span className="text-[10px] text-slate-500 font-medium">Opcional</span>
                    </div>
                    <Input
                      type="text"
                      value={formData.nota_email_4}
                      onChange={(e) => {
                        setFormData({ ...formData, nota_email_4: e.target.value })
                        if (fieldErrors.nota_email_4) {
                          setFieldErrors((prev) => {
                            const c = { ...prev }
                            delete c.nota_email_4
                            return c
                          })
                        }
                      }}
                      placeholder="gerente@empresa.com.br"
                      className={`h-9 text-xs bg-white ${fieldErrors.nota_email_4 ? 'border-red-500 focus-visible:ring-red-400' : ''}`}
                    />
                    {fieldErrors.nota_email_4 && (
                      <p className="text-[11px] text-red-600 font-medium">
                        {fieldErrors.nota_email_4}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-700">
                        E-mail de envio 5 (Cópia / Compras)
                      </Label>
                      <span className="text-[10px] text-slate-500 font-medium">Opcional</span>
                    </div>
                    <Input
                      type="text"
                      value={formData.nota_email_5}
                      onChange={(e) => {
                        setFormData({ ...formData, nota_email_5: e.target.value })
                        if (fieldErrors.nota_email_5) {
                          setFieldErrors((prev) => {
                            const c = { ...prev }
                            delete c.nota_email_5
                            return c
                          })
                        }
                      }}
                      placeholder="compras@empresa.com.br"
                      className={`h-9 text-xs bg-white ${fieldErrors.nota_email_5 ? 'border-red-500 focus-visible:ring-red-400' : ''}`}
                    />
                    {fieldErrors.nota_email_5 && (
                      <p className="text-[11px] text-red-600 font-medium">
                        {fieldErrors.nota_email_5}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center space-x-2 pt-2">
                <Checkbox
                  id="sem_ie"
                  checked={formData.sem_ie}
                  onCheckedChange={(checked) => {
                    const isChecked = Boolean(checked)
                    setFormData((prev) => ({
                      ...prev,
                      sem_ie: isChecked,
                      tipo_contribuinte_icms: isChecked
                        ? 'nao_contribuinte'
                        : prev.tipo_contribuinte_icms,
                    }))
                  }}
                />
                <Label
                  htmlFor="sem_ie"
                  className="text-xs font-normal text-slate-700 cursor-pointer"
                >
                  Cliente sem Inscrição Estadual (não-contribuinte ou isento de ICMS)
                </Label>
              </div>

              {/* Novos campos fiscais do tomador/cliente */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-slate-700">
                      Tipo de contribuinte (ICMS)
                    </Label>
                    <span className="text-[10px] text-slate-500 font-medium">
                      Operações com mercadorias
                    </span>
                  </div>
                  <Select
                    value={formData.tipo_contribuinte_icms}
                    onValueChange={(val: CustomerTipoContribuinteIcms) =>
                      setFormData({ ...formData, tipo_contribuinte_icms: val })
                    }
                  >
                    <SelectTrigger className="h-9 text-xs bg-white">
                      <SelectValue placeholder="Selecione o tipo de contribuinte..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="contribuinte">
                        Contribuinte (possui IE e recolhe ICMS)
                      </SelectItem>
                      <SelectItem value="isento">
                        Isento de ICMS (tem cadastro estadual dispensado)
                      </SelectItem>
                      <SelectItem value="nao_contribuinte">
                        Não contribuinte (consumidor final)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-[10px] text-slate-500">
                    Consumidor final (não contribuinte) com entrega em outra UF aciona cálculo
                    automático de DIFAL na NF-e de materiais.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-slate-700">
                      Regime tributário do tomador
                    </Label>
                    <span className="text-[10px] text-slate-500 font-medium">
                      Tributação do cliente
                    </span>
                  </div>
                  <Select
                    value={formData.regime_tributario_tomador}
                    onValueChange={(val: CustomerRegimeTributarioTomador) =>
                      setFormData({ ...formData, regime_tributario_tomador: val })
                    }
                  >
                    <SelectTrigger className="h-9 text-xs bg-white">
                      <SelectValue placeholder="Selecione o regime tributário..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="empresa_lucro_real">Empresa - Lucro Real</SelectItem>
                      <SelectItem value="empresa_presumido">Empresa - Lucro Presumido</SelectItem>
                      <SelectItem value="simples">Simples Nacional / MEI</SelectItem>
                      <SelectItem value="orgao_publico">
                        Órgão Público (Com Retenção de ISS/Tributos)
                      </SelectItem>
                      <SelectItem value="orgao_publico_sem_retencao">
                        Órgão Público sem Retenção (Carta de Isenção Automática)
                      </SelectItem>
                      <SelectItem value="nao_aplicavel">
                        Não aplicável (Pessoa Física / Outros)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-[10px] text-slate-500">
                    Órgão Público comum mantém retenção automática de ISS. Órgão Público sem
                    Retenção emite NFS-e sem retenção e gera automaticamente a Carta de Isenção
                    oficial.
                  </p>
                </div>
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
      )}

      {/* Ajustar pin — modal do mapa interativo (coordenada = pin do usuário) */}
      {pinTarget && (
        <MapPinAdjuster
          open
          title={
            pinTarget.kind === 'cliente'
              ? 'Ajustar pin — Endereço Principal'
              : 'Ajustar pin — Unidade / Obra'
          }
          initialLat={
            pinTarget.kind === 'cliente'
              ? (formData.latitude ?? null)
              : (unidadesExtras[pinTarget.idx]?.latitude ?? null)
          }
          initialLng={
            pinTarget.kind === 'cliente'
              ? (formData.longitude ?? null)
              : (unidadesExtras[pinTarget.idx]?.longitude ?? null)
          }
          onConfirm={persistPin}
          onClose={() => setPinTarget(null)}
        />
      )}
    </div>
  )
}
