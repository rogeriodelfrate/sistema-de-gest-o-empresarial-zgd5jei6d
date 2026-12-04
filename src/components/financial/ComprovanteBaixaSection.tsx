/**
 * ComprovanteBaixaSection — anexo de foto do comprovante na baixa de
 * recebimento. A foto é comprimida (src/lib/imagem.ts) e gravada como
 * anexo do registro (campo comprovante_foto da invoice); NÃO há leitura
 * por IA — a baixa é preenchida manualmente e confirmada pelo fluxo
 * validado (handleConfirmInvoicePayment).
 */
import { useRef, useState } from 'react'
import { Image as ImageIcon, Camera, Loader2 } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { comprimirImagemParaArquivo } from '@/lib/imagem'
import pb from '@/lib/pocketbase/client'
import { useToast } from '@/hooks/use-toast'

interface ComprovanteBaixaSectionProps {
  invoiceId: string
  hasAttachment: boolean
}

export default function ComprovanteBaixaSection({
  invoiceId,
  hasAttachment,
}: ComprovanteBaixaSectionProps) {
  const { toast } = useToast()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const cameraInputRef = useRef<HTMLInputElement | null>(null)
  const [uploading, setUploading] = useState(false)
  const [anexado, setAnexado] = useState(hasAttachment)

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    setUploading(true)
    try {
      // Compressão padrão do projeto (1600px JPEG) antes do upload do anexo.
      const arquivo = await comprimirImagemParaArquivo(file)
      const formData = new FormData()
      formData.append('comprovante_foto', arquivo)
      await pb.collection('invoices').update(invoiceId, formData)
      setAnexado(true)
      toast({ title: 'Foto anexada ao recebimento!' })
    } catch (err: unknown) {
      toast({
        title: 'Erro ao anexar foto',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive',
      })
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="space-y-2">
      <Label className="text-xs font-semibold text-slate-700">Foto do comprovante (anexo)</Label>
      <p className="text-[11px] text-muted-foreground">
        A foto fica anexada ao recebimento como comprovação — sem leitura automática; preencha os
        dados da baixa manualmente.
      </p>

      {anexado ? (
        <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 flex items-center gap-2">
          <ImageIcon className="h-4 w-4 text-emerald-600" />
          <span className="text-xs font-semibold text-emerald-700">
            Comprovante anexado a este recebimento
          </span>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={uploading}
            onClick={() => cameraInputRef.current?.click()}
            className="flex-1"
          >
            <Camera className="h-4 w-4 mr-1.5" /> Tirar foto
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="flex-1"
          >
            <ImageIcon className="h-4 w-4 mr-1.5" /> Da galeria
          </Button>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFile}
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFile}
        className="hidden"
      />
      {uploading && (
        <p className="text-[11px] text-muted-foreground flex items-center gap-1">
          <Loader2 className="h-3 w-3 animate-spin" /> Enviando foto…
        </p>
      )}
    </div>
  )
}
