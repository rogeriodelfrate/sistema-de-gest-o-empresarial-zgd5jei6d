// Testes do parser do QR de NFC-e (despesas + abastecimento).
// Correção v0.0.957: o parser antigo exigia chave começando com "65"
// (REGEX /^65\d{42}$/) — mas o modelo 65 fica nas posições 21-22 da chave
// (as duas primeiras são a UF, ex.: 35 = SP). Nenhuma chave real passava.
// Correção v0.0.958 (bug "só puxou o CNPJ"): o payload REAL do SEFAZ-SP traz
// versão com DOIS dígitos ("|02|") e CNPJ PONTUADO — o parser antigo exigia
// versão de 1 dígito e CNPJ sem máscara e descartava valor/data.
// Correção v0.0.959 (bug "leitura traz somente o CNPJ"): o QR de consulta
// pela chave do SEFAZ-SP usa o LEIAUTE v100 com parâmetros nomeados — o
// dhEmi vem em HEXADECIMAL ASCII ("323032362d31322d3036…" = "2026-12-06…"),
// o vNF é nomeado e o CNPJ do emitente não vem pontuado — o parser não
// decodificava o hex nem lia o vNF e sobrava só o CNPJ da chave.
// Chave do print anexado (bug real reportado): 35261243283811006190650010001160361001160433
import { describe, it, expect } from 'vitest'
import { parseQrNfce, extrairChave44, leituraParcial, tipoLeituraQr } from './qrcode'

// UF 35 (SP) + modelo 65 nas posições 21-22 — estrutura REAL de uma NFC-e.
const CHAVE_NFCE = '35261242728534000189650010004179371493243633'
const CHAVE_NFCE_NOVO_EMITENTE = '35261243283811006190650010001160361001160433'
const CHAVE_NFE = '55261242728534000189650010004179371493243633'

// "2026-12-06T11:34:06-03:00" em HEX ASCII — como o dhEmi vai na URL v100.
const DHEMI_HEX_2026_12_06 = '323032362d31322d30365431313a33343a30362d30333a3030'

describe('extrairChave44', () => {
  it('aceita chave REAL de NFC-e: UF+modelo 65 nas posições 21-22', () => {
    expect(extrairChave44(`https://www.nfe.fazenda.sp.gov.br/consulta?p=${CHAVE_NFCE}`)).toBe(
      CHAVE_NFCE,
    )
  })
  it('lê a chave do print do bug (352612…60433)', () => {
    expect(
      extrairChave44(
        `https://www.nfce.fazenda.sp.gov.br/NFCeLeitura?p=${CHAVE_NFCE_NOVO_EMITENTE}`,
      ),
    ).toBe(CHAVE_NFCE_NOVO_EMITENTE)
  })
  it('rejeita chave de NF-e (modelo 55) — fora do escopo', () => {
    expect(extrairChave44(CHAVE_NFE)).toBeNull()
  })
  it('rejeita texto sem 44 dígitos', () => {
    expect(extrairChave44('https://exemplo.com')).toBeNull()
  })
  it('rejeita 44 dígitos cujas posições 21-22 não são "65" (modelo errado)', () => {
    const naoNfce = '35261242728534000189650010004179371493243634'.replace(/65/, '55')
    expect(extrairChave44(naoNfce)).toBeNull()
  })
})

describe('parseQrNfce', () => {
  it('LEIAUTE v100 de consulta pela chave (URL nomeada): dhEmi hex + vNF + cDest', () => {
    const payload =
      `https://www.nfce.fazenda.sp.gov.br/ConsultaAutenticidade?chNFe=${CHAVE_NFCE_NOVO_EMITENTE}` +
      `&nVersao=100&tpAmb=1&cDest=12345678901234` +
      `&dhEmi=${DHEMI_HEX_2026_12_06}&vNF=245.90&vICMS=0.00&digVal=abc123&sigQRCode=xyz`
    const res = parseQrNfce(payload)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') {
      expect(res.dados.chave).toBe(CHAVE_NFCE_NOVO_EMITENTE)
      expect(res.dados.valorTotal).toBe(245.9)
      expect(res.dados.dataEmissao).toBe('2026-12-06')
      // cDest é o CNPJ do CONSUMIDOR — o emitente vem da chave.
      expect(res.dados.cnpj).toBe(CHAVE_NFCE_NOVO_EMITENTE.slice(6, 20))
      expect(res.dados.cnpj).toBe('43283811006190')
      expect(tipoLeituraQr(res.dados)).toBe('completo')
      expect(leituraParcial(res.dados)).toBe(false)
    }
  })

  it('leiaute v100 com dhEmi hex SEM hora (só data) também é lido', () => {
    const payload =
      `?chNFe=${CHAVE_NFCE}&nVersao=100&tpAmb=1` +
      `&dhEmi=323032362d31322d3036&vNF=60.90&vICMS=12.75`
    const res = parseQrNfce(payload)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') {
      expect(res.dados.valorTotal).toBe(60.9)
      expect(res.dados.dataEmissao).toBe('2026-12-06')
    }
  })

  it('payload REAL do print (SEFAZ-SP, posicional): versão 02 e CNPJ pontuado — valor 166,17 e 06/12/2026', () => {
    const payload =
      'https://www.nfce.fazenda.sp.gov.br/NFCeLeitura?p=35261242728534000189650010004179371493243633|02|1|166.17|20261206113406|42.728.534/0001-89'
    const res = parseQrNfce(payload)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') {
      expect(res.dados.chave).toBe('35261242728534000189650010004179371493243633')
      expect(res.dados.valorTotal).toBe(166.17)
      expect(res.dados.dataEmissao).toBe('2026-12-06')
      expect(res.dados.cnpj).toBe('42728534000189')
      expect(tipoLeituraQr(res.dados)).toBe('completo')
    }
  })

  it('QR v3 off-line (NT 2025.001): chave|3|tpAmb|dia|vNF|tp_idDest|cDest|assinatura', () => {
    const payload = `https://nfce.fazenda.sp.gov.br/consulta?p=${CHAVE_NFCE}|3|1|06|245.90|1|12345678901234|assinaturaB64`
    const res = parseQrNfce(payload)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') {
      expect(res.dados.chave).toBe(CHAVE_NFCE)
      expect(res.dados.valorTotal).toBe(245.9)
      expect(res.dados.cnpj).toBe('12345678901234')
      expect(tipoLeituraQr(res.dados)).toBe('sem-data')
      expect(leituraParcial(res.dados)).toBe(true)
    }
  })

  it('QR v3 ON-LINE (chave|3|tpAmb): sem valor/data — leitura parcial APENAS-CHAVE', () => {
    const res = parseQrNfce(`https://nfce.fazenda.sp.gov.br/consulta?p=${CHAVE_NFCE}|3|1`)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') {
      expect(res.dados.valorTotal).toBeNull()
      expect(res.dados.dataEmissao).toBe('')
      expect(tipoLeituraQr(res.dados)).toBe('apenas-chave')
      expect(leituraParcial(res.dados)).toBe(true)
    }
  })

  it('leiaute v2/v3 posicional com versão de 1 dígito e CNPJ sem máscara', () => {
    const payload =
      'https://www.nfe.fazenda.sp.gov.br/NFCe/consulta?p=35261242728534000189650010004179371493243633|2|1|166.17|20261206113406|42728534000189|'
    const res = parseQrNfce(payload)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') {
      expect(res.dados.chave).toBe('35261242728534000189650010004179371493243633')
      expect(res.dados.valorTotal).toBe(166.17)
      expect(res.dados.dataEmissao).toBe('2026-12-06')
      expect(res.dados.cnpj).toBe('42728534000189')
    }
  })

  it('QR só com a chave (sem pipes): leitura PARCIAL — valor/data vazios, nada inventado', () => {
    const res = parseQrNfce(`https://www.nfce.fazenda.sp.gov.br/NFCeLeitura?p=${CHAVE_NFCE}`)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') {
      expect(res.dados.cnpj).toBe('42728534000189')
      expect(res.dados.valorTotal).toBeNull()
      expect(res.dados.dataEmissao).toBe('')
      expect(tipoLeituraQr(res.dados)).toBe('apenas-chave')
      expect(leituraParcial(res.dados)).toBe(true)
    }
  })

  it('leiaute v1/URL: ?p=chave&vTPag=…&dEmi=…', () => {
    const res = parseQrNfce(`?p=${CHAVE_NFCE}&vTPag=100.00&dEmi=2026-12-06`)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') {
      expect(res.dados.valorTotal).toBe(100)
      expect(res.dados.dataEmissao).toBe('2026-12-06')
    }
  })

  it('usa vTPag quando presente; vNF como alternativa', () => {
    const res = parseQrNfce(`?p=${CHAVE_NFCE}&vTPag=100.00&vNF=99.90`)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') expect(res.dados.valorTotal).toBe(100)
  })

  it('CNPJ ausente no QR vem das posições 7..20 da chave (após UF+AAMM)', () => {
    const res = parseQrNfce(`?p=${CHAVE_NFCE}`)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') expect(res.dados.cnpj).toBe(CHAVE_NFCE.slice(6, 20))
  })

  it('campos ausentes ficam vazios/null — nunca inventa valor', () => {
    const res = parseQrNfce(`?p=${CHAVE_NFCE}`)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') {
      expect(res.dados.dataEmissao).toBe('')
      expect(res.dados.valorTotal).toBeNull()
    }
  })

  it('nDen/nNF nunca é tratado como valor', () => {
    const res = parseQrNfce(`?p=${CHAVE_NFCE}&nDen=417937&nNF=417937`)
    expect(res.tipo).toBe('nfce')
    if (res.tipo === 'nfce') expect(res.dados.valorTotal).toBeNull()
  })

  it('QR sem chave NFC-e vira tipo outro (não NFC-e)', () => {
    const res = parseQrNfce('https://qualquer-link.com')
    expect(res.tipo).toBe('outro')
  })

  it('texto vazio vira tipo nenhum', () => {
    expect(parseQrNfce('').tipo).toBe('nenhum')
    expect(parseQrNfce('   ').tipo).toBe('nenhum')
  })
})
