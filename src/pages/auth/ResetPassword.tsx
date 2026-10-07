import React, { useState } from 'react'
import { Link, useSearchParams, useNavigate } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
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
import { Loader2, AlertCircle, CheckCircle2 } from 'lucide-react'
import { rdLogoUrl } from '@/assets/logo'

export default function ResetPassword() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''

  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)

  const navigate = useNavigate()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!token) {
      setError('Token de recuperação inválido ou expirado.')
      return
    }

    if (password !== passwordConfirm) {
      setError('As senhas não conferem.')
      return
    }

    if (password.length < 8) {
      setError('A senha deve ter pelo menos 8 caracteres.')
      return
    }

    setLoading(true)

    try {
      await pb.collection('users').confirmPasswordReset(token, password, passwordConfirm)
      setSuccess(true)
      setTimeout(() => navigate('/login'), 2500)
    } catch (err: any) {
      console.error('Falha na redefinição:', err)
      setError(err?.message || 'Token expirado ou inválido. Tente solicitar novamente.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen bg-slate-50 items-center justify-center p-6">
      <Card className="w-full max-w-md border-slate-200 shadow-xl bg-white">
        <CardHeader className="space-y-1 pb-4">
          <div className="flex items-center gap-2.5 mb-2">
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
          <CardTitle className="text-xl font-bold tracking-tight text-slate-900">
            Nova Senha
          </CardTitle>
          <CardDescription className="text-slate-500 text-xs">
            Crie uma nova senha segura para sua conta.
          </CardDescription>
        </CardHeader>

        {success ? (
          <CardContent className="space-y-4 py-4">
            <div className="flex items-center gap-3 p-4 bg-emerald-50 rounded-lg border border-emerald-200 text-emerald-800 text-xs">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
              <span>Senha alterada com sucesso! Redirecionando para a tela de login...</span>
            </div>
          </CardContent>
        ) : (
          <form onSubmit={handleSubmit}>
            <CardContent className="space-y-3.5">
              {error && (
                <Alert variant="destructive" className="py-2.5">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription className="text-xs">{error}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="pass" className="text-xs font-semibold text-slate-700">
                  Nova senha
                </Label>
                <Input
                  id="pass"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="h-9 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm" className="text-xs font-semibold text-slate-700">
                  Confirmar nova senha
                </Label>
                <Input
                  id="confirm"
                  type="password"
                  placeholder="••••••••"
                  value={passwordConfirm}
                  onChange={(e) => setPasswordConfirm(e.target.value)}
                  required
                  className="h-9 text-sm"
                />
              </div>
            </CardContent>

            <CardFooter className="flex flex-col gap-3 pt-2">
              <Button
                type="submit"
                disabled={loading}
                className="w-full h-10 bg-teal-700 hover:bg-teal-800 text-white font-medium"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  'Salvar nova senha'
                )}
              </Button>

              <div className="text-center text-xs">
                <Link to="/login" className="font-semibold text-teal-700 hover:underline">
                  Voltar ao Login
                </Link>
              </div>
            </CardFooter>
          </form>
        )}
      </Card>
    </div>
  )
}
