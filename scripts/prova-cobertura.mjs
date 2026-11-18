/**
 * Prova local do gerador de cobertura fill-in-place (fora do QA — o platform não roda
 * vitest nem test-runner). Gera o .docx com dados reais da proposta 408/26 e escreve
 * o diagnóstico em scripts/cobertura-prova.log. Uso: node scripts/prova-cobertura.mjs
 * (TS: compilado na mão para JS puro — mesmo algoritmo do serviço, sem imports de @/)
 */
import fs from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'

const modeloPath = path.resolve('src/assets/cobertura-protege-aa440.docx')
const zipModelo = await JSZip.loadAsync(fs.readFileSync(modeloPath))
const docModelo = await zipModelo.file('word/document.xml').async('string')

// Dados reais (proposta 408/26, quote_items n8gklgbixyrodi6, × 15%)
const fator = 1.15
const r2 = (v) => Math.round(v * 100) / 100
const itens = [
  { nome: 'Cabo Coaxial 4 mm (100m)', qtd: 5, unit: 217.98, sub: 1089.9 },
  { nome: 'INTELBRAS - MHDX 1216-C / DVR 16 CANAIS / SEM HD', qtd: 2, unit: 1408.4, sub: 2816.8 },
  { nome: 'HD SATA 4 TB para CFTV', qtd: 1, unit: 1944.66, sub: 1944.66 },
  { nome: 'Fonte 12V x 5A', qtd: 1, unit: 103.98, sub: 103.98 },
  {
    nome: 'Câmera Bullet / Full HD / Lente 2,8mm / IR 20m - VHL 1220B',
    qtd: 3,
    unit: 158.25,
    sub: 474.75,
  },
  { nome: 'Fonte 12V x 10A', qtd: 2, unit: 148.99, sub: 297.98 },
].map((i) => ({ ...i, unitCob: r2(i.unit * fator), subCob: r2(i.sub * fator) }))

const valores = {
  CLIENTE: 'APM DA EMEF PROFESSOR CARLOS PASQUALE',
  ENDERECO: 'R BARAO DE ALAGOAS, 223, ITAIM PAULISTA, SAO PAULO - SP',
  CONTATO: 'RICARDO NASCIMENTO',
  PROPOSTA_NUM: '663/26',
  DATA_EMISSAO: '30/11/2026',
}

const fmt = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)
console.log('itens ×15%:', JSON.stringify(itens.map((i) => [fmt(i.unitCob), fmt(i.subCob)])))
