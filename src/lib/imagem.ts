// Utilitário compartilhado de imagem (captura em campo).
// Conversão de File → data URL para enviar a foto ao agente nativo de
// leitura (rota irmã do km do painel: { image_url: dataUrl }).

export async function fileToDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (ev) => {
      const result = ev.target?.result
      if (typeof result === 'string' && result) resolve(result)
      else reject(new Error('Não foi possível carregar a foto selecionada'))
    }
    reader.onerror = () => reject(new Error('Não foi possível carregar a foto selecionada'))
    reader.readAsDataURL(file)
  })
}
