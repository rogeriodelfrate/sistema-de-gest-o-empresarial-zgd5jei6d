import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Eye, EyeOff, Loader2, AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react'
import { rdLogoUrl } from '@/assets/logo'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const { login } = useAuth()
  const navigate = useNavigate()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      await login(email, password)
      navigate('/dashboard')
    } catch (err: any) {
      console.error('Falha no login:', err)
      const msg = err?.message || 'Email ou senha inválidos. Por favor verifique suas credenciais.'
      setError(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen bg-slate-900">
      {/* Left Banner (Desktop) */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between bg-gradient-to-br from-slate-950 via-teal-950 to-slate-900 p-12 text-white border-r border-slate-800">
        <div className="flex items-center gap-3.5">
          <div className="h-12 w-12 rounded-xl bg-white p-1 flex items-center justify-center shadow-lg shadow-black/40 border border-slate-700/80 overflow-hidden shrink-0">
            <img
              src={rdLogoUrl}
              alt="Logo RD Engenharia & Segurança"
              className="max-h-full max-w-full object-contain"
            />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white">
              RD Engenharia &amp; Segurança
            </h2>
            <p className="text-xs text-teal-400 font-medium">Sistema de Gestão Integrada</p>
          </div>
        </div>

        <div className="space-y-6 max-w-md">
          <h1 className="text-3xl font-extrabold tracking-tight leading-tight">
            Gestão integrada para empresas que prezam por precisão e agilidade.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Orçamentos por ambiente/sistema, emissão fiscal preparada, controle de estoque rigoroso,
            ordens de serviço com apontamento e faturamento recorrente automatizado.
          </p>

          <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-800/80 text-xs">
            <div className="flex items-center gap-2 text-slate-300">
              <CheckCircle2 className="h-4 w-4 text-amber-400" />
              <span>Orçamentos por Ambientes</span>
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <CheckCircle2 className="h-4 w-4 text-amber-400" />
              <span>Notas Fiscais Integradas</span>
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <CheckCircle2 className="h-4 w-4 text-amber-400" />
              <span>Controle Fino de Margem</span>
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <CheckCircle2 className="h-4 w-4 text-amber-400" />
              <span>Faturamento Recorrente</span>
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-500">
          Acesso corporativo seguro com autenticação protegida.
        </div>
      </div>

      {/* Right Login Form */}
      <div className="flex w-full lg:w-1/2 items-center justify-center p-6 bg-slate-50">
        <Card className="w-full max-w-md border-slate-200 shadow-xl bg-white">
          <CardHeader className="space-y-1 pb-4">
            <div className="flex items-center gap-2.5 lg:hidden mb-2">
              <div className="h-10 w-10 rounded-lg bg-white p-1 flex items-center justify-center border border-slate-200 shadow-xs overflow-hidden shrink-0">
                <img
                  src={rdLogoUrl}
                  alt="Logo RD Engenharia & Segurança"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="flex flex-col">
                <span className="font-bold text-slate-900 text-sm leading-tight">
                  RD Engenharia &amp; Segurança
                </span>
                <span className="text-[10px] text-slate-500 font-medium">Sistema de Gestão</span>
              </div>
            </div>
            <CardTitle className="text-2xl font-bold tracking-tight text-slate-900">
              Bem-vindo de volta
            </CardTitle>
            <CardDescription className="text-slate-500 text-xs">
              Informe seu e-mail e senha cadastrados para acessar o sistema.
            </CardDescription>
          </CardHeader>

          <form onSubmit={handleSubmit}>
            <CardContent className="space-y-4">
              {error && (
                <Alert variant="destructive" className="py-2.5">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription className="text-xs">{error}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-xs font-semibold text-slate-700">
                  E-mail corporativo
                </Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="nome@empresa.com.br"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="h-10 text-sm"
                  autoComplete="email"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password" className="text-xs font-semibold text-slate-700">
                    Senha
                  </Label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline"
                  >
                    Esqueci minha senha
                  </Link>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="h-10 pr-10 text-sm"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </div>
            </CardContent>

            <CardFooter className="flex flex-col gap-3 pt-2">
              <Button
                type="submit"
                disabled={loading}
                className="w-full h-10 bg-teal-700 hover:bg-teal-800 text-white font-medium shadow transition-all duration-150"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Entrando...
                  </>
                ) : (
                  'Entrar'
                )}
              </Button>

              <div className="text-center text-xs text-slate-500">
                Novo por aqui?{' '}
                <Link to="/register" className="font-semibold text-teal-700 hover:underline">
                  Criar conta
                </Link>
              </div>

              {/* LINK PUBLICO CANAL DO TITULAR LGPD */}
              <div className="pt-2 border-t border-slate-100 text-center">
                <Link
                  to="/lgpd"
                  className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-teal-800 transition-colors"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
                  <span>Exercer seus direitos LGPD (Canal do Titular)</span>
                </Link>
              </div>
            </CardFooter>
          </form>
        </Card>
      </div>
    </div>
  )
}
