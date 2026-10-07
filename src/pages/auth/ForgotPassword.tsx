import React, { useState } from 'react'
import { Link } from 'react-router-dom'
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
import { Loader2, AlertCircle, CheckCircle2, ArrowLeft } from 'lucide-react'
import { rdLogoUrl } from '@/assets/logo'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      await pb.collection('users').requestPasswordReset(email)
      setSubmitted(true)
    } catch (err: any) {
      console.error('Falha na recuperação:', err)
      setError(err?.message || 'Erro ao solicitar recuperação de senha.')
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
            Recuperação de Senha
          </CardTitle>
          <CardDescription className="text-slate-500 text-xs">
            Informe seu e-mail cadastrado para receber as instruções de redefinição.
          </CardDescription>
        </CardHeader>

        {submitted ? (
          <CardContent className="space-y-4 py-4">
            <div className="flex items-center gap-3 p-4 bg-emerald-50 rounded-lg border border-emerald-200 text-emerald-800 text-xs">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
              <span>
                Se o e-mail <strong>{email}</strong> estiver cadastrado em nosso sistema, um link
                para redefinir sua senha foi enviado. Verifique também sua caixa de spam.
              </span>
            </div>
            <Link to="/login" className="block w-full">
              <Button variant="outline" className="w-full text-xs">
                <ArrowLeft className="mr-2 h-4 w-4" /> Voltar ao Login
              </Button>
            </Link>
          </CardContent>
        ) : (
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
                  E-mail cadastrado
                </Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="nome@empresa.com.br"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="h-10 text-sm"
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
                    Enviando...
                  </>
                ) : (
                  'Enviar instruções'
                )}
              </Button>

              <div className="text-center text-xs">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-teal-700"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Voltar para o Login
                </Link>
              </div>
            </CardFooter>
          </form>
        )}
      </Card>
    </div>
  )
}
