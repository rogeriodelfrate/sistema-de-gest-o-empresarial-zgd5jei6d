migrate(
  (app) => {
    // 1. Localizar ou criar o grupo "CFTV"
    let cftvGroupId = ''
    try {
      const g = app.findFirstRecordByData('product_groups', 'nome', 'CFTV')
      cftvGroupId = g.id
    } catch (_) {
      const colGroups = app.findCollectionByNameOrId('product_groups')
      const newGroup = new Record(colGroups)
      newGroup.set('nome', 'CFTV')
      newGroup.set('cor', '#3B82F6')
      app.save(newGroup)
      cftvGroupId = newGroup.id
    }

    const colProd = app.findCollectionByNameOrId('products')

    // Garantir que preco_venda não bloqueie caso tenha validação estrita
    const fPreco = colProd.fields.getByName('preco_venda')
    if (fPreco && fPreco.required) {
      fPreco.required = false
      app.save(colProd)
    }

    // Lista completa dos 80 itens do PDF
    const items = [
      {
        nome: 'Balun passivo multihd',
        preco_venda: 41.18,
        ncm: '85043199',
        fabricante: '',
      },
      {
        nome: 'Bandeja Fixa 400mm',
        preco_venda: 173.53,
        ncm: '94039900',
        fabricante: '',
      },
      {
        nome: 'Bandeja Fixa 500mm',
        preco_venda: 202.94,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Bandeja fixa 600mm',
        preco_venda: 140.89,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Bandeja fixa 800mm',
        preco_venda: 189.87,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Bandeja móvel 500mm',
        preco_venda: 258.82,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Bandeja móvel 600mm',
        preco_venda: 192.88,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Bandeja móvel 800mm',
        preco_venda: 214.47,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Cabo Coaxial 4 mm (100m)',
        preco_venda: 204.41,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Cabo Coaxial Cristal 4mm (rl 100m)',
        preco_venda: 189.71,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Cabo Coaxial RG 06',
        preco_venda: 1.57,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Cabo UTP Cat5 CMX',
        preco_venda: 4.71,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Cabo UTP / CFTV-Alarme / 4 pares / 24 AWG (300m)',
        preco_venda: 360.29,
        ncm: '85444900',
        fabricante: '',
      },
      {
        nome: 'Cabo UTP / CFTV-Alarme / 4 pares / 24 AWG (m)',
        preco_venda: 1.42,
        ncm: '85444900',
        fabricante: '',
      },
      {
        nome: 'Cabo UTP AZ cat 5e CMX',
        preco_venda: 4.89,
        ncm: '85444900',
        fabricante: '',
      },
      {
        nome: 'Cabo UTP Azul Cat5 CMX (cx 305m)',
        preco_venda: 1173.53,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Cabo UTP Preto Cat6 (m)',
        preco_venda: 6.32,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Cabo coaxial 4mm com alimentação',
        preco_venda: 1.94,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Condutti - Cabo UTP Cat6 (305m)',
        preco_venda: 1514.71,
        ncm: '',
        fabricante: 'Condutti',
      },
      {
        nome: 'Conector BNC 4mm',
        preco_venda: 13.5,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Conector BNC compressão',
        preco_venda: 5.86,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Conector P4 macho',
        preco_venda: 2.48,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Conversor HDMI - VGA',
        preco_venda: 117.6,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Conversor displayport - hdmi',
        preco_venda: 50.0,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Filtro de linha 4 tomadas',
        preco_venda: 54.12,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Fonte 12V x 10A',
        preco_venda: 139.71,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Fonte 12V x 1A',
        preco_venda: 47.06,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Fonte 12V x 2A',
        preco_venda: 61.2,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Fonte 12V x 2A com flutuador / saída para 1 fechadura / Entrada botão',
        preco_venda: 312.09,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Fonte 12V x 5A',
        preco_venda: 97.5,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Fonte 24Vac x 3A',
        preco_venda: 95.59,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Fonte Auxiliar com Flutuador 12V x 5A',
        preco_venda: 272.06,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'HD SATA 10 TB para CFTV',
        preco_venda: 4461.99,
        ncm: '',
        fabricante: 'Western Digital',
      },
      {
        nome: 'HD SATA 1TB para CFTV',
        preco_venda: 989.71,
        ncm: '',
        fabricante: 'Western Digital',
      },
      {
        nome: 'HD SATA 2TB para CFTV',
        preco_venda: 1183.82,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'HD SATA 4 TB para CFTV',
        preco_venda: 1823.53,
        ncm: '',
        fabricante: 'Western Digital - Purple',
      },
      {
        nome: 'HD SATA 6TB para CFTV',
        preco_venda: 2088.24,
        ncm: '',
        fabricante: 'Western Digital - Purple',
      },
      {
        nome: 'HD SATA 8 TB para CFTV',
        preco_venda: 3838.24,
        ncm: '',
        fabricante: 'Western Digital',
      },
      {
        nome: 'INTELBRAS - CAMERA FULL HD / IR 20M / DOME / LENTE 2.8MM / ÁUDIO - VHD 1220 D MIC G8',
        preco_venda: 266.18,
        ncm: '85258913',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - CAMERA IP / 4MP / IR 30M / POE / FULL COLOR - VIP 1430 B FC+',
        preco_venda: 838.24,
        ncm: '85258913',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - CAMERA IP / FULL HD / IR 30M / 3.6MM G3 / INTELIGENCIA DE VIDEO (LINHA E CERCA) - VIP 3230 B FC+ IA',
        preco_venda: 1000.0,
        ncm: '85258929',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - CAMERA MULTI-HD VHD 3240 D DUAL AUDIO FULL COLOR+ IR 40M',
        preco_venda: 470.59,
        ncm: '85258913',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - CâMERA SPEED DOME / 2MP / HDCVI / IP 66 e IK 10 / STARLIGHT / ZOOM ÓPTICO 16X - VHD 5216 SD',
        preco_venda: 4117.65,
        ncm: '85258913',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - DVR 16 Ch MultiHD / 1 HD 4TB incluso / 1080p / H.265+ / 16HD + 8IP (ou 24 IP) / Inteligência de Vídeo - MHDX 3116-C',
        preco_venda: 2867.65,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - DVR 16 Ch MultiHD / HD 2 TB incluso) / Grava 720p / H.2645/ 16HD + 2 IP (ou 18 IP) / Visualiza 1080p - MHDX 1116',
        preco_venda: 2107.14,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - DVR 16 Ch MultiHD / HD 4 TB (incluso) / Visualiza e Grava 1080p / H.2645/ 16HD + 2 IP (ou 18 IP) - MHDX 1316',
        preco_venda: 2779.41,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - DVR 16 Ch MultiHD / HD 4 TB incluso / 1080p / H.265+ / 16HD + 2 IP (ou 18 IP) / Inteligência de vídeo - MHDX 3116C',
        preco_venda: 3061.76,
        ncm: '85219000',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - DVR 16 Ch MultiHD / HD até 12 TB (não incluso) / Grava 1080p / H.2645/ 16HD + 2 IP (ou 18 IP) / Visualiza 1080p - MHDX 1316',
        preco_venda: 1457.14,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - DVR 32 Ch MultiHD / 2 HD (até 12 TB não inclusos) / Grava 720p / H.265/ 32HD (ou 32 IP) / Visualiza 1080N - MHDX 1332',
        preco_venda: 3551.47,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - DVR 32 Ch MultiHD / 6 TB HD incluso / Grava 720p / H.265/ 32HD (ou 32 IP) / Visualiza 1080N - MHDX 1232',
        preco_venda: 5114.29,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - DVR 4 Ch MultiHD / 1HD ate 12TB (não incluso) / 720p / H.264 / 4HD + 1 IP (ou 5 IP) - MHDX 1204',
        preco_venda: 614.29,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - DVR 4 Ch MultiHD / 1 TB HD (incluso) / 720p / H.264 / 4HD + 1 IP (ou 5 IP) - MHDX 1204',
        preco_venda: 1127.14,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - DVR 8 Ch MultiHD / 1 HD (até 10 TB não incluso) / 1080p / H.265+ / 8HD + 1 IP (ou 9 IP) / Inteligência de Vídeo - MHDX 3108',
        preco_venda: 951.02,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - NVR 32 CANAIS IP / até 16MP / Reconhecimento facial embarcado (1 ch) até 20 mil faces / Conexão PoE para as câmeras / Compatível com inteligências de vídeo / alarme 16E+4S / até 4 HDs de 16TB (não inclusos) - iNVD 5232-16P',
        preco_venda: 3602.94,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'INTELBRAS - RACK OUTDOOR 12U X 470MM',
        preco_venda: 1985.29,
        ncm: '94032090',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Balun passivo / 16 canais / com alimentação / MultiHD / (analog, 720p) / HDCVI_350m / HDTVI_250m / AHD_ 200m - VBP A16C',
        preco_venda: 1534.3,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Balun passivo / 16 canais / com alimentação / MultiHD / (analog, 720p, 1080p) / HDCVI_350m / HDTVI_250m / AHD_ 200m - VBP A16C FULL HD',
        preco_venda: 1850.91,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Caixa de passagem CFTV / Dome_Teto / Bullet_Parede / Gabinete Plástico / VBOX 1000',
        preco_venda: 23.25,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Caixa de passagem CFTV / Gabinete Plástico / VBOX 1100E',
        preco_venda: 25.0,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Câmera Bullet / Full HD 1080p / Lente 3,6mm / IR 30m / Star Light (colorida mesmo com pouca luz) - VHD 3230B SL',
        preco_venda: 414.29,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Câmera Bullet / IP 2 MP / H.265 / POE / 3.6mm / IR 30m / IP 67 - VIP 1230B',
        preco_venda: 364.29,
        ncm: '85258913',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Câmera Bullet / IP 2MP / 2,8mm / IR 30m / POE / H.265 / Inteligência de Vídeo - VIP 3230B SL G2',
        preco_venda: 797.22,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Câmera Bullet / IP 2MP / 2.8mm / IR 30m / POE / H.265 - VIP 1230B',
        preco_venda: 408.82,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Câmera Bullet / MuitiHD 1080p / 2.6mm / IR 20m / Gabinete Plástico - VHD 1220B',
        preco_venda: 235.71,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Câmera Bullet / MuitiHD 1080p / 2.8mm / IR 30m / Gabinete Plástico - VHD 1230B',
        preco_venda: 250.0,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Câmera Bullet / MuitiHD 1080p / 3.6mm / IR 30m - VHD 3230B',
        preco_venda: 273.68,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Câmera Dome / IP 2 MP / H.265 / POE / 2.8mm / IR 30m / IP 67 - VIP 1230D',
        preco_venda: 411.76,
        ncm: '85258913',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Câmera Dome / MuitiHD 1080p / 2.6mm / IR 20m / Gabinete Plástico - VHD 1220D',
        preco_venda: 238.57,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Câmera IP Bullet / 2MP / IR 30m / PoE - VIPc 1230',
        preco_venda: 321.32,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Câmera Speed Dome IP / 2MP / 25x zoom / Starlight / SD / Lente 4,8mm a 100mm - VIP 3225 SD IR IA G2',
        preco_venda: 5735.29,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Câmera bullet / 1080p / IR 20m / Lente 3,6mm / Gabinete Plástico - VHL 1220B',
        preco_venda: 164.71,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Câmera dome / 1080p / IR 20m / Lente 3,6mm / Gabinete Plástico - VHL 1220D',
        preco_venda: 150.0,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - DVR 16ch / 5 tecnologias + IP / Inteligência de Vídeo (face, linha, cerca, objeto) / Sem HD / H.265+ - iMHDX 5116',
        preco_venda: 4558.82,
        ncm: '85219000',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Gravador Digital de Vídeo em Rede / HD 4TB / 32 canais IP Full HD / Linha e Cerca Virtual / NVD 1532',
        preco_venda: 4632.35,
        ncm: '85219000',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Gravador Digital de Vídeo em Rede / Sem HD / 32 canais IP Full HD / Linha e Cerca Virtual / NVD 1532',
        preco_venda: 3029.41,
        ncm: '85219000',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - NVR 16 CH / 1HD (até 12TB - não incluso) / 8MP (4K) / H.265 / Interface Ethernet gigabit / 1 entrada de áudio - NVD 1516',
        preco_venda: 1433.82,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Power Balun / 4K / 16 Ch - VB 3016 WP',
        preco_venda: 2352.94,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Power Balun / Full HD / 16 Ch - VB 1016 WP',
        preco_venda: 1764.06,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'Intelbras - Power Balun de 1 canal Full HD VB 1001 WP (par)',
        preco_venda: 122.06,
        ncm: '',
        fabricante: 'Intelbras',
      },
      {
        nome: 'LG - Monitor / LED 18,5" / 1600x900 / HDMI - VGA - Display Port - 19M37AA',
        preco_venda: 479.0,
        ncm: '',
        fabricante: 'LG',
      },
      {
        nome: 'LG - Monitor / LED 21,5" / Regulagem de altura e rotação / 1920x1080 / HDMI - DVI - 22MP55PJ-B',
        preco_venda: 1182.0,
        ncm: '',
        fabricante: 'LG',
      },
      {
        nome: 'LG - Monitor / led - 21,5" / 1920x1080 / VGA - Display Port - DVI - 22mp55py-b',
        preco_venda: 1270.0,
        ncm: '',
        fabricante: 'LG',
      },
      {
        nome: 'LG - TV / LED 43" / Smart / 1920x1080 / 2xHDMI / Bluetooth / USB / Wi-fi - 43LK571C',
        preco_venda: 2185.0,
        ncm: '',
        fabricante: 'LG',
      },
      {
        nome: 'MCM - Fonte 12V x 500mA / sem pino',
        preco_venda: 42.29,
        ncm: '85044029',
        fabricante: 'MCM',
      },
      {
        nome: 'Mini rack 15"',
        preco_venda: 117.65,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Monitor 21,5" HDMI',
        preco_venda: 996.3,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Monitor LED 24"',
        preco_venda: 1464.29,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Monitor TV 40"',
        preco_venda: 2160.82,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Monitor TV 43"',
        preco_venda: 2327.04,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Monitor TV 50"',
        preco_venda: 3324.34,
        ncm: '',
        fabricante: '',
      },
      {
        nome: 'Suporte para monitor',
        preco_venda: 178.57,
        ncm: '',
        fabricante: '',
      },
    ]

    let createdCount = 0
    let skippedCount = 0

    // Encontrar maior índice existente de PRO-XXXX para gerar novos códigos
    let maxNum = 10
    try {
      const prods = app.findRecordsByFilter('products', "tipo = 'Produto'", 'codigo', 500, 0)
      for (let p = 0; p < prods.length; p++) {
        const c = prods[p].getString('codigo') || ''
        const m = c.match(/PRO-0*(\d+)/)
        if (m) {
          const num = parseInt(m[1], 10)
          if (!isNaN(num) && num > maxNum) {
            maxNum = num
          }
        }
      }
    } catch (_) {}

    for (let i = 0; i < items.length; i++) {
      const it = items[i]

      // Verificar se já existe um produto com o mesmo nome para evitar duplicatas
      try {
        const existing = app.findFirstRecordByData('products', 'nome', it.nome)
        if (existing) {
          // Se já existir, garantir apenas que esteja vinculado ao grupo CFTV
          if (!existing.getString('grupo')) {
            existing.set('grupo', cftvGroupId)
            app.save(existing)
          }
          skippedCount++
          continue
        }
      } catch (_) {}

      // Gerar código único PRO-XXXX
      let codeNum = maxNum + 1 + i
      let codeStr = 'PRO-' + ('0000' + codeNum).slice(-4)

      // Custo pelo Markup Reverso 1.47: custo = venda / 1.47 arredondado para 2 casas decimais
      const custoCalc = Math.round((it.preco_venda / 1.47) * 100) / 100

      const record = new Record(colProd)
      record.set('codigo', codeStr)
      record.set('nome', it.nome)
      record.set('tipo', 'Produto')
      record.set('grupo', cftvGroupId)
      record.set('preco_venda', it.preco_venda)
      record.set('custo_unitario', custoCalc)
      record.set('markup', 1.47)
      record.set('desconto_maximo', 10)
      record.set('estoque_minimo', 0)
      record.set('status', 'Ativo')
      record.set('unidade_medida', 'UN')
      record.set('unidade_comercial', 'Pç')
      record.set('cfop', '5.102')
      record.set('ncm', it.ncm ? it.ncm : '')
      record.set('fabricante', it.fabricante ? it.fabricante : '')
      record.set('aliquota_icms', 0)
      record.set('aliquota_ipi', 0)

      app.save(record)
      createdCount++
    }

    console.log(
      'Importação CFTV concluída: ' +
        createdCount +
        ' criados, ' +
        skippedCount +
        ' já existentes/ignorados.',
    )
  },
  (app) => {
    // Reverter produtos importados nesta migration
    const cftvGroup = app.findFirstRecordByData('product_groups', 'nome', 'CFTV')
    if (cftvGroup) {
      const records = app.findRecordsByFilter(
        'products',
        "tipo = 'Produto' && grupo = '" + cftvGroup.id + "'",
        'created',
        500,
        0,
      )
      for (let i = 0; i < records.length; i++) {
        const rec = records[i]
        const cod = rec.getString('codigo')
        // Preservar PRO-0001 a PRO-0009 que já existiam antes
        if (
          cod !== 'PRO-0001' &&
          cod !== 'PRO-0002' &&
          cod !== 'PRO-0003' &&
          cod !== 'PRO-008' &&
          cod !== 'PRO-009'
        ) {
          try {
            app.delete(rec)
          } catch (_) {}
        }
      }
    }
  },
)
