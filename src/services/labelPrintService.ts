import QRCode from 'qrcode'
import pb from '@/lib/pocketbase/client'

export interface SerialLabelData {
  serialNumber: string
  descricao: string
  clienteNome?: string
  data?: string
  localInstalacao?: string
  geradoInternamente?: boolean
}

/**
 * Gera Data URL (base64 PNG) com o QR Code para uso em etiquetas
 */
export async function generateQrCodeDataUrl(text: string): Promise<string> {
  try {
    return await QRCode.toDataURL(text, {
      width: 256,
      margin: 1,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
  } catch (err) {
    console.warn('Erro ao gerar QRCode data url:', err)
    return ''
  }
}

/**
 * Gera o próximo número de série interno no padrão RDE-AAAA-XXXXXX
 * Exemplo: RDE-2025-000001
 * Consulta registros em client_inventory_items e stock_serial_numbers para garantir unicidade sequencial
 */
export async function generateInternalSerialNumber(): Promise<string> {
  const currentYear = new Date().getFullYear()
  const prefix = `RDE-${currentYear}-`

  try {
    // 1. Verificar maior sufixo em client_inventory_items
    const inventoryItems = await pb.collection('client_inventory_items').getFullList({
      filter: `numero_serie ~ '${prefix}'`,
      fields: 'numero_serie',
    })

    // 2. Verificar em stock_serial_numbers (se houver)
    let stockItems: any[] = []
    try {
      stockItems = await pb.collection('stock_serial_numbers').getFullList({
        filter: `numero_serie ~ '${prefix}'`,
        fields: 'numero_serie',
      })
    } catch (_) {
      stockItems = []
    }

    let maxSeq = 0
    const allSerials = [
      ...inventoryItems.map((i) => i.numero_serie),
      ...stockItems.map((i) => i.numero_serie),
    ]

    allSerials.forEach((sn) => {
      if (sn && typeof sn === 'string' && sn.startsWith(prefix)) {
        const rest = sn.slice(prefix.length)
        const num = parseInt(rest, 10)
        if (!isNaN(num) && num > maxSeq) {
          maxSeq = num
        }
      }
    })

    const nextSeq = maxSeq + 1
    const seqStr = String(nextSeq).padStart(6, '0')
    return `${prefix}${seqStr}`
  } catch (err) {
    console.warn('Erro ao gerar sequencial interno, gerando com fallback timestamp:', err)
    const randomSuffix = Math.floor(100000 + Math.random() * 900000)
    return `${prefix}${randomSuffix}`
  }
}

/**
 * Abre janela de impressão do navegador com layout padrão de etiqueta patrimonial
 * Tamanho otimizado para impressoras térmicas (ex: Argox, Zebra, Brother) e papel comum (A4/etiquetas)
 */
export async function printEquipmentLabel(data: SerialLabelData): Promise<void> {
  const qrDataUrl = await generateQrCodeDataUrl(data.serialNumber)
  const printWindow = window.open('', '_blank', 'width=550,height=450')

  if (!printWindow) {
    alert('Por favor, autorize a abertura de popups para imprimir a etiqueta.')
    return
  }

  const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Etiqueta de Patrimônio - ${data.serialNumber}</title>
  <style>
    @page {
      size: 80mm 50mm;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    }
    body {
      background: #ffffff;
      padding: 6px;
      display: flex;
      justify-content: center;
      align-items: center;
      height: 100vh;
    }
    .label-card {
      width: 76mm;
      height: 46mm;
      border: 1.5px solid #0f172a;
      border-radius: 4px;
      padding: 6px 8px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #fff;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1.5px solid #0f172a;
      padding-bottom: 3px;
    }
    .brand-title {
      font-size: 11px;
      font-weight: 900;
      letter-spacing: 0.5px;
      color: #0f172a;
      text-transform: uppercase;
    }
    .badge-internal {
      font-size: 8px;
      font-weight: bold;
      background: #0f172a;
      color: #fff;
      padding: 1px 4px;
      border-radius: 2px;
    }
    .body-content {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 4px 0;
      flex: 1;
    }
    .qr-container {
      width: 72px;
      height: 72px;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .qr-container img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
    .info-container {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      overflow: hidden;
    }
    .serial-box {
      background: #f1f5f9;
      border: 1px dashed #475569;
      border-radius: 3px;
      padding: 2px 4px;
      margin-bottom: 3px;
    }
    .serial-title {
      font-size: 7.5px;
      color: #475569;
      text-transform: uppercase;
      font-weight: bold;
      display: block;
    }
    .serial-code {
      font-size: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-weight: 800;
      color: #0f172a;
      letter-spacing: 0.5px;
      word-break: break-all;
    }
    .desc-text {
      font-size: 9px;
      font-weight: 700;
      color: #1e293b;
      line-height: 1.2;
      max-height: 22px;
      overflow: hidden;
      text-overflow: ellipsis;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    .client-text {
      font-size: 8px;
      color: #334155;
      margin-top: 2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-top: 1px solid #cbd5e1;
      padding-top: 2px;
      font-size: 7.5px;
      color: #64748b;
    }
    @media print {
      body {
        padding: 0;
        height: auto;
      }
      .label-card {
        border: 1.5px solid #000;
      }
    }
  </style>
</head>
<body>
  <div class="label-card">
    <div class="header">
      <span class="brand-title">RD ENGENHARIA & SEGURANÇA</span>
      ${
        data.geradoInternamente
          ? '<span class="badge-internal">PATRIMÔNIO INTERNO</span>'
          : '<span class="badge-internal">EQUIPAMENTO</span>'
      }
    </div>
    <div class="body-content">
      <div class="qr-container">
        <img src="${qrDataUrl}" alt="QR Code Serial" />
      </div>
      <div class="info-container">
        <div class="serial-box">
          <span class="serial-title">Nº DE SÉRIE / PATRIMÔNIO</span>
          <span class="serial-code">${data.serialNumber}</span>
        </div>
        <div class="desc-text" title="${data.descricao}">${data.descricao}</div>
        ${
          data.clienteNome
            ? `<div class="client-text"><strong>Cliente:</strong> ${data.clienteNome}</div>`
            : ''
        }
        ${
          data.localInstalacao
            ? `<div class="client-text"><strong>Local:</strong> ${data.localInstalacao}</div>`
            : ''
        }
      </div>
    </div>
    <div class="footer">
      <span>Data: ${data.data || new Date().toLocaleDateString('pt-BR')}</span>
      <span>Sistema RD Mini-ERP</span>
    </div>
  </div>
  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 300);
    };
  </script>
</body>
</html>
`

  printWindow.document.open()
  printWindow.document.write(html)
  printWindow.document.close()
}
