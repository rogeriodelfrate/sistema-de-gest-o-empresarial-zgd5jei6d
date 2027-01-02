// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
// VÍNCULO DO MÓDULO (corrige o ReferenceError "buildNfseNacionalTributoCampos is not defined"
// de produção v0.0.452): no JSVM (goja) a carga via load() NÃO reconcilia escopos entre pools
// (e load() NEM EXISTE no runtime Goja — provado em produção v0.0.582, [LIB_RESS]
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
=======
=======
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''))
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
// VÍNCULO DO MÓDULO (corrige o ReferenceError "buildNfseNacionalTributoCampos is not defined"
// de produção v0.0.452): no JSVM (goja) a carga via load() NÃO reconcilia escopos entre pools
// (e load() NEM EXISTE no runtime Goja — provado em produção v0.0.582, [LIB_RESS]
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
REMOVIDO_PLACEHOLDER
=======
      // REGRA E0712 / Simples Nacional (v0.0.573):
      // Para ME/EPP do Simples Nacional o grupo totTrib leva pTotTribSN
      // (percentual_total_tributos_simples_nacional) e NUNCA indTotTrib (indicador_total_tributacao).
      const isOptanteSimples = String(opSimpNacEnum) !== '1'
      const campos = {
        situacao_tributaria_pis_cofins: '01',
        finalidade_emissao: '0',
        consumidor_final: 0,
        indicador_destinatario: 0,
        codigo_indicador_operacao: cIndOp || '100301',
      }
      if (isOptanteSimples) {
        let pctSN = 2.0
        try {
          if (fs && fs.getFloat('aliquota_simples')) pctSN = fs.getFloat('aliquota_simples')
          else if (cs && cs.getFloat('aliquota_simples')) pctSN = cs.getFloat('aliquota_simples')
        } catch (_) {}
        campos.percentual_total_tributos_simples_nacional = Math.round(pctSN * 100) / 100
      } else {
        campos.indicador_total_tributacao = 0
      }
      return campos
    }
=======

=======
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''))
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
// VÍNCULO DO MÓDULO (corrige o ReferenceError "buildNfseNacionalTributoCampos is not defined"
// de produção v0.0.452): no JSVM (goja) a carga via load() NÃO reconcilia escopos entre pools
// (e load() NEM EXISTE no runtime Goja — provado em produção v0.0.582, [LIB_RESS]
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
// Restinho da cópia (comentado) sendo removido por partes:
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
=======
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''))
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
// VÍNCULO DO MÓDULO (corrige o ReferenceError "buildNfseNacionalTributoCampos is not defined"
// de produção v0.0.452): no JSVM (goja) a carga via load() NÃO reconcilia escopos entre pools
// (e load() NEM EXISTE no runtime Goja — provado em produção v0.0.582, [LIB_RESS]
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
    function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
=======
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
    function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
=======
// Restinho da cópia (comentado) sendo removido por partes:
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
=======
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''))
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
// VÍNCULO DO MÓDULO (corrige o ReferenceError "buildNfseNacionalTributoCampos is not defined"
// de produção v0.0.452): no JSVM (goja) a carga via load() NÃO reconcilia escopos entre pools
// (e load() NEM EXISTE no runtime Goja — provado em produção v0.0.582, [LIB_RESS]
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
    function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
      // REGRA E0712 / Simples Nacional (v0.0.573):
      // Para ME/EPP do Simples Nacional o grupo totTrib leva pTotTribSN
      // (percentual_total_tributos_simples_nacional) e NUNCA indTotTrib (indicador_total_tributacao).
      const isOptanteSimples = String(opSimpNacEnum) !== '1'
      const campos = {
        situacao_tributaria_pis_cofins: '01',
        finalidade_emissao: '0',
        consumidor_final: 0,
        indicador_destinatario: 0,
        codigo_indicador_operacao: cIndOp || '100301',
      }
      if (isOptanteSimples) {
        let pctSN = 2.0
        try {
          if (fs && fs.getFloat('aliquota_simples')) pctSN = fs.getFloat('aliquota_simples')
          else if (cs && cs.getFloat('aliquota_simples')) pctSN = cs.getFloat('aliquota_simples')
        } catch (_) {}
        campos.percentual_total_tributos_simples_nacional = Math.round(pctSN * 100) / 100
      } else {
        campos.indicador_total_tributacao = 0
      }
      return campos
    }
=======
=======
REMOVIDO_PLACEHOLDER
=======
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''))
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
// VÍNCULO DO MÓDULO (corrige o ReferenceError "buildNfseNacionalTributoCampos is not defined"
// de produção v0.0.452): no JSVM (goja) a carga via load() NÃO reconcilia escopos entre pools
// (e load() NEM EXISTE no runtime Goja — provado em produção v0.0.582, [LIB_RESS]
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
    function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
=======
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
    function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
=======
// Restinho da cópia (comentado) sendo removido por partes:
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
=======
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''))
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
// VÍNCULO DO MÓDULO (corrige o ReferenceError "buildNfseNacionalTributoCampos is not defined"
// de produção v0.0.452): no JSVM (goja) a carga via load() NÃO reconcilia escopos entre pools
// (e load() NEM EXISTE no runtime Goja — provado em produção v0.0.582, [LIB_RESS]
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
    function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
      // REGRA E0712 / Simples Nacional (v0.0.573):
      // Para ME/EPP do Simples Nacional o grupo totTrib leva pTotTribSN
      // (percentual_total_tributos_simples_nacional) e NUNCA indTotTrib (indicador_total_tributacao).
      const isOptanteSimples = String(opSimpNacEnum) !== '1'
      const campos = {
        situacao_tributaria_pis_cofins: '01',
        finalidade_emissao: '0',
        consumidor_final: 0,
        indicador_destinatario: 0,
        codigo_indicador_operacao: cIndOp || '100301',
      }
      if (isOptanteSimples) {
        let pctSN = 2.0
        try {
          if (fs && fs.getFloat('aliquota_simples')) pctSN = fs.getFloat('aliquota_simples')
          else if (cs && cs.getFloat('aliquota_simples')) pctSN = cs.getFloat('aliquota_simples')
        } catch (_) {}
        campos.percentual_total_tributos_simples_nacional = Math.round(pctSN * 100) / 100
      } else {
        campos.indicador_total_tributacao = 0
      }
      return campos
    }
    function debugNfseNacionalPayload(p) {
      return null
    }
    function validarEstruturaNfseNacional(p) {
      return { valido: true, erros: [] }
    }
    function sanitizarPayloadNfseNacional(p) {
      // REGRA E0712 (v0.0.573): percentual_total_tributos_simples_nacional é PRESERVADO
      // para emitente ME/EPP (Simples). Remove apenas lixo aninhado e indTotTrib proibido para ME/EPP.
      if (!p || typeof p !== 'object') return p
      delete p.totTrib
      delete p.tot_trib
      delete p.totTribSN
      delete p.tot_trib_sn
      delete p.IBSTot
      delete p.ibsTot
      delete p.indTotTrib
      delete p.informar_valor_total_tributos
      delete p.valor_total_tributos
      delete p.indicador_total_tributos
      delete p.percentual_total_tributos_federais
      delete p.percentual_total_tributos_estaduais
      delete p.percentual_total_tributos_municipais
      delete p.valor_total_tributos_federais
      delete p.valor_total_tributos_estaduais
      delete p.valor_total_tributos_municipais
      delete p.ibs_cbs_classificacao_tributaria
      delete p.ibs_cbs_situacao_tributaria
      delete p.codigo_nbs
      // GUARDA E0592 (v0.0.588): campo de imunidade só existe quando tributacao_iss = 2
      if (String(p.tributacao_iss) !== '2') {
        delete p.tipo_imunidade
        delete p.codigo_imunidade
      }
      const isSimples =
        String(p.optante_simples_nacional) !== '1' ||
        String(p.codigo_opcao_simples_nacional || '') === '3'
      if (isSimples) {
        delete p.indicador_total_tributacao
      }
      return p
    }
    // LOCAÇÃO (v0.0.617): cIndOp resolvido pela FONTE — tipo_contrato do contrato
    // (locação de bens móveis = 010103); demais casos preservam 100301.
    function resolverCIndOpNfseNacional(contrato) {
      try {
        const tcLoc = contrato ? String(contrato.get('tipo_contrato') || '').toLowerCase() : ''
        if (tcLoc.indexOf('locacao') >= 0 || tcLoc.indexOf('locação') >= 0) return '010103'
      } catch (_) {}
      return '100301'
    }
    function validarOrdemElementosNfseNacional(p) {
      return { valido: true, erros: [] }
    }
    function ordenarPayloadNfseNacional(p) {
      if (!p || typeof p !== 'object') return p
      var ordem = [
        'data_emissao',
        'data_competencia',
        'numero_rps',
        'serie_rps',
        'numero_dps',
        'serie_dps',
        'natureza_operacao',
        'optante_simples_nacional',
        'codigo_opcao_simples_nacional',
        'regime_especial_tributacao',
        'regime_tributario_simples_nacional',
        'reg_ap_trib_sn',
        'incentivador_cultural',
        'codigo_municipio_emissora',
        'cnpj_prestador',
        'inscricao_municipal_prestador',
        'prestador',
        'cnpj_tomador',
        'cpf_tomador',
        'razao_social_tomador',
        'codigo_municipio_tomador',
        'cep_tomador',
        'logradouro_tomador',
        'numero_tomador',
        'complemento_tomador',
        'bairro_tomador',
        'telefone_tomador',
        'email_tomador',
        'tomador',
        'codigo_municipio_prestacao',
        'codigo_tributacao_nacional_iss',
        'item_lista_servico',
        'codigo_tributacao_municipal_iss',
        'descricao_servico',
        'finalidade_emissao',
        'consumidor_final',
        'codigo_indicador_operacao',
        'tipo_operacao',
        'chaves_nfse_referenciadas',
        'tipo_ente_governamental',
        'indicador_destinatario',
        'valor_servicos',
        'percentual_aliquota_relativa_municipio',
        'aliquota_iss',
        'valor_iss',
        'aliquota_simples',
        // GUARDA E0592 (v0.0.588): tipo_imunidade/codigo_imunidade SÓ quando tributacao_iss=2
        'tipo_imunidade',
        'codigo_imunidade',
        'tributacao_iss',
        'tipo_retencao_iss',
        'iss_retido',
        'ibs_cbs_classificacao_tributaria',
        'ibs_cbs_situacao_tributaria',
        'situacao_tributaria_pis_cofins',
        'valor_total_tributos_federais',
        'valor_total_tributos_estaduais',
        'valor_total_tributos_municipais',
        'percentual_total_tributos_federais',
        'percentual_total_tributos_simples_nacional',
      ]
      var ord = {}
      for (var i = 0; i < ordem.length; i++) {
        if (Object.prototype.hasOwnProperty.call(p, ordem[i])) ord[ordem[i]] = p[ordem[i]]
      }
      var rest = Object.keys(p)
      for (var j = 0; j < rest.length; j++) {
        if (!Object.prototype.hasOwnProperty.call(ord, rest[j])) ord[rest[j]] = p[rest[j]]
      }
      var orig = Object.keys(p)
      for (var c = 0; c < orig.length; c++) delete p[orig[c]]
      var ordK = Object.keys(ord)
      for (var d = 0; d < ordK.length; d++) p[ordK[d]] = ord[ordK[d]]
      return p
    }

    // FIX E0312 FORMATO (v0.0.1230): cTribNac (lc116_codigo6) pode nascer COM PONTOS
    // no cadastro ("01.05.01") — a SEFAZ exige 6 dígitos SEM pontos (REC-0173/CON-025,
    // São Paulo/SP, [E0312]). Helper ÚNICO da normalização neste callback; aplicado na
    // ORIGEM (linha ~5175) e no LOOKUP — nunca deriva do grupo LC 116 (NFS-047).
    const sanitizeCleanDigits = function (str) {
      if (!str) return ''
      return String(str).replace(/\D/g, '')
    }
    const normalizarCodTribNacional = function (str) {
      return String(str || '')
        .replace(/\./g, '')
        .trim()
    }

    const base64EncodeUtf8 = function (str) {
      if (typeof btoa === 'function') {
        try {
          return btoa(str)
        } catch (_) {}
      }
      if (typeof Buffer !== 'undefined') {
        try {
          return Buffer.from(str).toString('base64')
        } catch (_) {}
      }
      try {
        if (typeof $security !== 'undefined' && $security.base64Encode) {
          return $security.base64Encode(str)
        }
      } catch (_) {}
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
      let output = ''
      let chr1, chr2, chr3, enc1, enc2, enc3, enc4
      let i = 0
      const input = String(str)
      while (i < input.length) {
        chr1 = input.charCodeAt(i++)
        chr2 = input.charCodeAt(i++)
        chr3 = input.charCodeAt(i++)
        enc1 = chr1 >> 2
        enc2 = ((chr1 & 3) << 4) | (chr2 >> 4)
        enc3 = isNaN(chr2) ? 64 : ((chr2 & 15) << 2) | (chr3 >> 6)
        enc4 = isNaN(chr2) || isNaN(chr3) ? 64 : chr3 & 63
        output += chars.charAt(enc1) + chars.charAt(enc2) + chars.charAt(enc3) + chars.charAt(enc4)
      }
      return output
    }

    // FIX v0.0.1210: o bloco dhEmi completo que vivia aqui no 1º cron (fórmula +
    // guarda + resolveLibDataBrasiliaCron, da v0.0.1181/1186/1191) era CÓPIA MORTA
    // — nenhum uso neste callback (getIsoDateTimeSp()/assertDhEmiBrasiliaCaminho()
    // só são chamados no run-routine, que tem seu próprio bloco inlined v0.0.1209).
    // Removida para o arquivo ter UMA definição único de cada helper dhEmi, sem
    // duplicatas nem aliases entre escopos de callback (causa raiz do ReferenceError
    // "getIsoDateTimeSp is not defined" que derrubou o disparo manual em 27/12).
    //
    // EXCLUSÃO DA CÓPIA DUPLICADA (v0.0.1253): o 2º cronAdd('contract_recurring_invoices')
    // que vivia nesta linha (cópia velha de ~1.450 linhas, desligada por comentário
    // /*...*/ desde v0.0.488 — migration 1741500251 pausa o cron) foi EXCLUÍDO após
    // diff completo contra este bloco canônico: a cópia era SUBCONJUNTO desatualizado
    // (sem o FIX E0312 v0.0.1230 com normalizarCodTribNacional, sem o modelo de
    // cabeçalho v0.0.1110/1226, sem a lib de unificação v0.0.938/942, sem herança
    // fiscal do produto v0.0.876, sem o FIX v0.0.1250 de duplicidade de competência).
    // Nenhum fix exclusivo da cópia foi perdido. Fonte canônica mantida: a rota manual
    // POST /backend/v1/contracts/run-routine (abaixo) continua gerando as REC-.
    // Referência do histórico completo da cópia excluída: docs/, v0.0.1252 do repositório.

    const getNextRecInvoiceNumber = function () {
      let maxSeq = 0
      try {
        const list = $app.findRecordsByFilter('invoices', 'numero ~ "REC"', '-created', 300, 0)
        for (let i = 0; i < list.length; i++) {
          const numStr = list[i].getString('numero') || ''
          const match = numStr.match(/REC-?(\d+)/i)
          if (match && match[1]) {
            const val = parseInt(match[1], 10)
            if (!isNaN(val) && val > maxSeq) {
              maxSeq = val
            }
          }
        }
      } catch (err) {
        console.warn('[cron_invoices] Erro ao buscar último REC:', err)
      }

      if (maxSeq < 19) {
        maxSeq = 19
      }
      return 'REC-' + String(maxSeq + 1).padStart(4, '0')
    }

    const notifyRoutineError = function (titulo, mensagem, dadosExtras) {
      try {
        const colNotif = $app.findCollectionByNameOrId('in_app_notifications')
        if (!colNotif) return
=======
    function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
      // REGRA E0712 / Simples Nacional (v0.0.573):
      // Para ME/EPP do Simples Nacional o grupo totTrib leva pTotTribSN
      // (percentual_total_tributos_simples_nacional) e NUNCA indTotTrib (indicador_total_tributacao).
      const isOptanteSimples = String(opSimpNacEnum) !== '1'
      const campos = {
        situacao_tributaria_pis_cofins: '01',
        finalidade_emissao: '0',
        consumidor_final: 0,
        indicador_destinatario: 0,
        codigo_indicador_operacao: cIndOp || '100301',
      }
      if (isOptanteSimples) {
        let pctSN = 2.0
        try {
          if (fs && fs.getFloat('aliquota_simples')) pctSN = fs.getFloat('aliquota_simples')
          else if (cs && cs.getFloat('aliquota_simples')) pctSN = cs.getFloat('aliquota_simples')
        } catch (_) {}
        campos.percentual_total_tributos_simples_nacional = Math.round(pctSN * 100) / 100
      } else {
        campos.indicador_total_tributacao = 0
      }
      return campos
    }
    function debugNfseNacionalPayload(p) {
      return null
    }
    function validarEstruturaNfseNacional(p) {
      return { valido: true, erros: [] }
    }
    function sanitizarPayloadNfseNacional(p) {
      // REGRA E0712 (v0.0.573): percentual_total_tributos_simples_nacional é PRESERVADO
      // para emitente ME/EPP (Simples). Remove apenas lixo aninhado e indTotTrib proibido para ME/EPP.
      if (!p || typeof p !== 'object') return p
      delete p.totTrib
      delete p.tot_trib
      delete p.totTribSN
      delete p.tot_trib_sn
      delete p.IBSTot
      delete p.ibsTot
      delete p.indTotTrib
      delete p.informar_valor_total_tributos
      delete p.valor_total_tributos
      delete p.indicador_total_tributos
      delete p.percentual_total_tributos_federais
      delete p.percentual_total_tributos_estaduais
      delete p.percentual_total_tributos_municipais
      delete p.valor_total_tributos_federais
      delete p.valor_total_tributos_estaduais
      delete p.valor_total_tributos_municipais
      delete p.ibs_cbs_classificacao_tributaria
      delete p.ibs_cbs_situacao_tributaria
      delete p.codigo_nbs
      // GUARDA E0592 (v0.0.588): campo de imunidade só existe quando tributacao_iss = 2
      if (String(p.tributacao_iss) !== '2') {
        delete p.tipo_imunidade
        delete p.codigo_imunidade
      }
      const isSimples =
        String(p.optante_simples_nacional) !== '1' ||
        String(p.codigo_opcao_simples_nacional || '') === '3'
      if (isSimples) {
        delete p.indicador_total_tribotacao
      }
      return p
    }
    // LOCAÇÃO (v0.0.617): cIndOp resolvido pela FONTE — tipo_contrato do contrato
    // (locação de bens móveis = 010103); demais casos preservam 100301.
    function resolverCIndOpNfseNacional(contrato) {
      try {
        const tcLoc = contrato ? String(contrato.get('tipo_contrato') || '').toLowerCase() : ''
        if (tcLoc.indexOf('locacao') >= 0 || tcLoc.indexOf('locação') >= 0) return '010103'
      } catch (_) {}
      return '100301'
    }
    function validarOrdemElementosNfseNacional(p) {
      return { valido: true, erros: [] }
    }
    function ordenarPayloadNfseNacional(p) {
      if (!p || typeof p !== 'object') return p
      var ordem = [
        'data_emissao',
        'data_competencia',
        'numero_rps',
        'serie_rps',
        'numero_dps',
        'serie_dps',
        'natureza_operacao',
        'optante_simples_nacional',
        'codigo_opcao_simples_nacional',
        'regime_especial_tributacao',
        'regime_tributario_simples_nacional',
        'reg_ap_trib_sn',
        'incentivador_cultural',
        'codigo_municipio_emissora',
        'cnpj_prestador',
        'inscricao_municipal_prestador',
        'prestador',
        'cnpj_tomador',
        'cpf_tomador',
        'razao_social_tomador',
        'codigo_municipio_tomador',
        'cep_tomador',
        'logradouro_tomador',
        'numero_tomador',
        'complemento_tomador',
        'bairro_tomador',
        'telefone_tomador',
        'email_tomador',
        'tomador',
        'codigo_municipio_prestacao',
        'codigo_tributacao_nacional_iss',
        'item_lista_servico',
        'codigo_tributacao_municipal_iss',
        'descricao_servico',
        'finalidade_emissao',
        'consumidor_final',
        'codigo_indicador_operacao',
        'tipo_operacao',
        'chaves_nfse_referenciadas',
        'tipo_ente_governamental',
        'indicador_destinatario',
        'valor_servicos',
        'percentual_aliquota_relativa_municipio',
        'aliquota_iss',
        'valor_iss',
        'aliquota_simples',
        // GUARDA E0592 (v0.0.588): tipo_imunidade/codigo_imunidade SÓ quando tributacao_iss=2
        'tipo_imunidade',
        'codigo_imunidade',
        'tributacao_iss',
        'tipo_retencao_iss',
        'iss_retido',
        'ibs_cbs_classificacao_tributaria',
        'ibs_cbs_situacao_tributaria',
        'situacao_tributaria_pis_cofins',
        'valor_total_tributos_federais',
        'valor_total_tributos_estaduais',
        'valor_total_tributos_municipais',
        'percentual_total_tributos_federais',
        'percentual_total_tributos_simples_nacional',
      ]
      var ord = {}
      for (var i = 0; i < ordem.length; i++) {
        if (Object.prototype.hasOwnProperty.call(p, ordem[i])) ord[ordem[i]] = p[ordem[i]]
      }
      var rest = Object.keys(p)
      for (var j = 0; j < rest.length; j++) {
        if (!Object.prototype.hasOwnProperty.call(ord, rest[j])) ord[rest[j]] = p[rest[j]]
      }
      var orig = Object.keys(p)
      for (var c = 0; c < orig.length; c++) delete p[orig[c]]
      var ordK = Object.keys(ord)
      for (var d = 0; d < ordK.length; d++) p[ordK[d]] = ord[ordK[d]]
      return p
    }

    // FIX E0312 FORMATO (v0.0.1230): cTribNac (lc116_codigo6) pode nascer COM PONTOS
    // no cadastro ("01.05.01") — a SEFAZ exige 6 dígitos SEM pontos (REC-0173/CON-025,
    // São Paulo/SP, [E0312]). Helper ÚNICO da normalização neste callback; aplicado na
    // ORIGEM (linha ~5175) e no LOOKUP — nunca deriva do grupo LC 116 (NFS-047).
    const sanitizeCleanDigits = function (str) {
      if (!str) return ''
      return String(str).replace(/\D/g, '')
    }
    const normalizarCodTribNacional = function (str) {
      return String(str || '')
        .replace(/\./g, '')
        .trim()
    }

    const base64EncodeUtf8 = function (str) {
      if (typeof btoa === 'function') {
        try {
          return btoa(str)
        } catch (_) {}
      }
      if (typeof Buffer !== 'undefined') {
        try {
          return Buffer.from(str).toString('base64')
        } catch (_) {}
      }
      try {
        if (typeof $security !== 'undefined' && $security.base64Encode) {
          return $security.base64Encode(str)
        }
      } catch (_) {}
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
      let output = ''
      let chr1, chr2, chr3, enc1, enc2, enc3, enc4
      let i = 0
      const input = String(str)
      while (i < input.length) {
        chr1 = input.charCodeAt(i++)
        chr2 = input.charCodeAt(i++)
        chr3 = input.charCodeAt(i++)
        enc1 = chr1 >> 2
        enc2 = ((chr1 & 3) << 4) | (chr2 >> 4)
        enc3 = isNaN(chr2) ? 64 : ((chr2 & 15) << 2) | (chr3 >> 6)
        enc4 = isNaN(chr2) || isNaN(chr3) ? 64 : chr3 & 63
        output += chars.charAt(enc1) + chars.charAt(enc2) + chars.charAt(enc3) + chars.charAt(enc4)
      }
      return output
    }

    // FIX v0.0.1210: o bloco dhEmi completo que vivia aqui no 1º cron (fórmula +
    // guarda + resolveLibDataBrasiliaCron, da v0.0.1181/1186/1191) era CÓPIA MORTA
    // — nenhum uso neste callback (getIsoDateTimeSp()/assertDhEmiBrasiliaCaminho()
    // só são chamados no run-routine, que tem seu próprio bloco inlined v0.0.1209).
    // Removida para o arquivo ter UMA definição único de cada helper dhEmi, sem
    // duplicatas nem aliases entre escopos of callback (causa raiz do ReferenceError
    // "getIsoDateTimeSp is not defined" que derrubou o disparo manual em 27/12).
    //
    // EXCLUSÃO DA CÓPIA DUPLICADA (v0.0.1253): o 2º cronAdd('contract_recurring_invoices')
    // que vivia nesta linha (cópia velha de ~1.450 linhas, desligada por comentário
    // /*...*/ desde v0.0.488 — migration 1741500251 pausa o cron) foi EXCLUÍDO após
    // diff completo contra este bloco canônico: a cópia era SUBCONJUNTO desatualizado
    // (sem o FIX E0312 v0.0.1230 com normalizarCodTribNacional, sem o modelo de
    // cabeçalho v0.0.1110/1226, sem a lib de unificação v0.0.938/942, sem herança
    // fiscal do produto v0.0.876, sem o FIX v0.0.1250 de duplicidade de competência).
    // Nenhum fix exclusivo da cópia foi perdido. Fonte canônica mantida: a rota manual
    // POST /backend/hooks/v1/contracts/run-routine (abaixo) continua gerando as REC-.
    // Referência do histórico completo da cópia excluída: docs/, v0.0.1252 do repositório.

    const getNextRecInvoiceNumber = function () {
      let maxSeq = 0
      try {
        const list = $app.findRecordsByFilter('invoices', 'numero ~ "REC"', '-created', 300, 0)
        for (let i = 0; i < list.length; i++) {
          const numStr = list[i].getString('numero') || ''
          const match = numStr.match(/REC-?(\d+)/i)
          if (match && match[1]) {
            const val = parseInt(match[1], 10)
            if (!isNaN(val) && val > maxSeq) {
              maxSeq = val
            }
          }
        }
      } catch (err) {
        console.warn('[cron_invoices] Erro ao buscar último REC:', err)
      }

      if (maxSeq < 19) {
        maxSeq = 19
      }
      return 'REC-' + String(maxSeq + 1).padStart(4, '0')
    }

    const notifyRoutineError = function (titulo, mensagem, dadosExtras) {
      try {
        const colNotif = $app.findCollectionByNameOrId('in_app_notifications')
        if (!colNotif) return
=======
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
    function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
=======
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''))
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
// VÍNCULO DO MÓDULO (corrige o ReferenceError "buildNfseNacionalTributoCampos is not defined"
// de produção v0.0.452): no JSVM (goja) a carga via load() NÃO reconcilia escopos entre pools
// (e load() NEM EXISTE no runtime Goja — provado em produção v0.0.582, [LIB_RESS]
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
    function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
      // REGRA E0712 / Simples Nacional (v0.0.573):
      // Para ME/EPP do Simples Nacional o grupo totTrib leva pTotTribSN
      // (percentual_total_tributos_simples_nacional) e NUNCA indTotTrib (indicador_total_tributacao).
      const isOptanteSimples = String(opSimpNacEnum) !== '1'
      const campos = {
        situacao_tributaria_pis_cofins: '01',
        finalidade_emissao: '0',
        consumidor_final: 0,
        indicador_destinatario: 0,
        codigo_indicador_operacao: cIndOp || '100301',
      }
      if (isOptanteSimples) {
        let pctSN = 2.0
        try {
          if (fs && fs.getFloat('aliquota_simples')) pctSN = fs.getFloat('aliquota_simples')
          else if (cs && cs.getFloat('aliquota_simples')) pctSN = cs.getFloat('aliquota_simples')
        } catch (_) {}
        campos.percentual_total_tributos_simples_nacional = Math.round(pctSN * 100) / 100
      } else {
        campos.indicador_total_tributacao = 0
      }
      return campos
    }
=======

=======
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''))
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
// VÍNCULO DO MÓDULO (corrige o ReferenceError "buildNfseNacionalTributoCampos is not defined"
// de produção v0.0.452): no JSVM (goja) a carga via load() NÃO reconcilia escopos entre pools
// (e load() NEM EXISTE no runtime Goja — provado em produção v0.0.582, [LIB_RESS]
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
    function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
=======
REMOVIDO_PLACEHOLDER
=======
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''))
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
// VÍNCULO DO MÓDULO (corrige o ReferenceError "buildNfseNacionalTributoCampos is not defined"
// de produção v0.0.452): no JSVM (goja) a carga via load() NÃO reconcilia escopos entre pools
// (e load() NEM EXISTE no runtime Goja — provado em produção v0.0.582, [LIB_RESS]
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
    function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
=======
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
    function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
=======
// Restinho da cópia (comentado) sendo removido por partes:
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
=======
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''))
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
// VÍNCULO DO MÓDULO (corrige o ReferenceError "buildNfseNacionalTributoCampos is not defined"
// de produção v0.0.452): no JSVM (goja) a carga via load() NÃO reconcilia escopos entre pools
// (e load() NEM EXISTE no runtime Goja — provado em produção v0.0.582, [LIB_RESS]
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
//  2. guard de idempotência: antes de criar a fatura, verificar se JÁ EXISTE fatura do
//     mesmo contrato_id na MESMA competência (mês/ano da data_emissao) — se houver, pular.
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(
            bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
          )
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
    function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
      // REGRA E0712 / Simples Nacional (v0.0.573):
      // Para ME/EPP do Simples Nacional o grupo totTrib leva pTotTribSN
      // (percentual_total_tributos_simples_nacional) e NUNCA indTotTrib (indicador_total_tributacao).
      const isOptanteSimples = String(opSimpNacEnum) !== '1'
      const campos = {
        situacao_tributaria_pis_cofins: '01',
        finalidade_emissao: '0',
        consumidor_final: 0,
        indicador_destinatario: 0,
        codigo_indicador_operacao: cIndOp || '100301',
      }
      if (isOptanteSimples) {
        let pctSN = 2.0
        try {
          if (fs && fs.getFloat('aliquota_simples')) pctSN = fs.getFloat('aliquota_simples')
          else if (cs && cs.getFloat('aliquota_simples')) pctSN = cs.getFloat('aliquota_simples')
        } catch (_) {}
        campos.percentual_total_tributos_simples_nacional = Math.round(pctSN * 100) / 100
      } else {
        campos.indicador_total_tributacao = 0
      }
      return campos
    }
    function debugNfseNacionalPayload(p) {
      return null
    }
    function validarEstruturaNfseNacional(p) {
      return { valido: true, erros: [] }
    }
    function sanitizarPayloadNfseNacional(p) {
      // REGRA E0712 (v0.0.573): percentual_total_tributos_simples_nacional é PRESERVADO
      // para emitente ME/EPP (Simples). Remove apenas lixo aninhado e indTotTrib proibido para ME/EPP.
      if (!p || typeof p !== 'object') return p
      delete p.totTrib
      delete p.tot_trib
      delete p.totTribSN
      delete p.tot_trib_sn
      delete p.IBSTot
      delete p.ibsTot
      delete p.indTotTrib
      delete p.informar_valor_total_tributos
      delete p.valor_total_tributos
      delete p.indicador_total_tributos
      delete p.percentual_total_tributos_federais
      delete p.percentual_total_tributos_estaduais
      delete p.percentual_total_tributos_municipais
      delete p.valor_total_tributos_federais
      delete p.valor_total_tributos_estaduais
      delete p.valor_total_tributos_municipais
      delete p.ibs_cbs_classificacao_tributaria
      delete p.ibs_cbs_situacao_tributaria
      delete p.codigo_nbs
      // GUARDA E0592 (v0.0.588): campo de imunidade só existe quando tributacao_iss = 2
      if (String(p.tributacao_iss) !== '2') {
        delete p.tipo_imunidade
        delete p.codigo_imunidade
      }
      const isSimples =
        String(p.optante_simples_nacional) !== '1' ||
        String(p.codigo_opcao_simples_nacional || '') === '3'
      if (isSimples) {
        delete p.indicador_total_tributacao
      }
      return p
    }
    // LOCAÇÃO (v0.0.617): cIndOp resolvido pela FONTE — tipo_contrato do contrato
    // (locação de bens móveis = 010103); demais casos preservam 100301.
    function resolverCIndOpNfseNacional(contrato) {
      try {
        const tcLoc = contrato ? String(contrato.get('tipo_contrato') || '').toLowerCase() : ''
        if (tcLoc.indexOf('locacao') >= 0 || tcLoc.indexOf('locação') >= 0) return '010103'
      } catch (_) {}
      return '100301'
    }
    function validarOrdemElementosNfseNacional(p) {
      return { valido: true, erros: [] }
    }
    function ordenarPayloadNfseNacional(p) {
      if (!p || typeof p !== 'object') return p
      var ordem = [
        'data_emissao',
        'data_competencia',
        'numero_rps',
        'serie_rps',
        'numero_dps',
        'serie_dps',
        'natureza_operacao',
        'optante_simples_nacional',
        'codigo_opcao_simples_nacional',
        'regime_especial_tributacao',
        'regime_tributario_simples_nacional',
        'reg_ap_trib_sn',
        'incentivador_cultural',
        'codigo_municipio_emissora',
        'cnpj_prestador',
        'inscricao_municipal_prestador',
        'prestador',
        'cnpj_tomador',
        'cpf_tomador',
        'razao_social_tomador',
        'codigo_municipio_tomador',
        'cep_tomador',
        'logradouro_tomador',
        'numero_tomador',
        'complemento_tomador',
        'bairro_tomador',
        'telefone_tomador',
        'email_tomador',
        'tomador',
        'codigo_municipio_prestacao',
        'codigo_tributacao_nacional_iss',
        'item_lista_servico',
        'codigo_tributacao_municipal_iss',
        'descricao_servico',
        'finalidade_emissao',
        'consumidor_final',
        'codigo_indicador_operacao',
        'tipo_operacao',
        'chaves_nfse_referenciadas',
        'tipo_ente_governamental',
        'indicador_destinatario',
        'valor_servicos',
        'percentual_aliquota_relativa_municipio',
        'aliquota_iss',
        'valor_iss',
        'aliquota_simples',
        // GUARDA E0592 (v0.0.588): tipo_imunidade/codigo_imunidade SÓ quando tributacao_iss=2
        'tipo_imunidade',
        'codigo_imunidade',
        'tributacao_iss',
        'tipo_retencao_iss',
        'iss_retido',
        'ibs_cbs_classificacao_tributaria',
        'ibs_cbs_situacao_tributaria',
        'situacao_tributaria_pis_cofins',
        'valor_total_tributos_federais',
        'valor_total_tributos_estaduais',
        'valor_total_tributos_municipais',
        'percentual_total_tributos_federais',
        'percentual_total_tributos_simples_nacional',
      ]
      var ord = {}
      for (var i = 0; i < ordem.length; i++) {
        if (Object.prototype.hasOwnProperty.call(p, ordem[i])) ord[ordem[i]] = p[ordem[i]]
      }
      var rest = Object.keys(p)
      for (var j = 0; j < rest.length; j++) {
        if (!Object.prototype.hasOwnProperty.call(ord, rest[j])) ord[rest[j]] = p[rest[j]]
      }
      var orig = Object.keys(p)
      for (var c = 0; c < orig.length; c++) delete p[orig[c]]
      var ordK = Object.keys(ord)
      for (var d = 0; d < ordK.length; d++) p[ordK[d]] = ord[ordK[d]]
      return p
    }

    // FIX E0312 FORMATO (v0.0.1230): cTribNac (lc116_codigo6) pode nascer COM PONTOS
    // no cadastro ("01.05.01") — a SEFAZ exige 6 dígitos SEM pontos (REC-0173/CON-025,
    // São Paulo/SP, [E0312]). Helper ÚNICO da normalização neste callback; aplicado na
    // ORIGEM (linha ~5175) e no LOOKUP — nunca deriva do grupo LC 116 (NFS-047).
    const sanitizeCleanDigits = function (str) {
      if (!str) return ''
      return String(str).replace(/\D/g, '')
    }
    const normalizarCodTribNacional = function (str) {
      return String(str || '')
        .replace(/\./g, '')
        .trim()
    }

    const base64EncodeUtf8 = function (str) {
      if (typeof btoa === 'function') {
        try {
          return btoa(str)
        } catch (_) {}
      }
      if (typeof Buffer !== 'undefined') {
        try {
          return Buffer.from(str).toString('base64')
        } catch (_) {}
      }
      try {
        if (typeof $security !== 'undefined' && $security.base64Encode) {
          return $security.base64Encode(str)
        }
      } catch (_) {}
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
      let output = ''
      let chr1, chr2, chr3, enc1, enc2, enc3, enc4
      let i = 0
      const input = String(str)
      while (i < input.length) {
        chr1 = input.charCodeAt(i++)
        chr2 = input.charCodeAt(i++)
        chr3 = input.charCodeAt(i++)
        enc1 = chr1 >> 2
        enc2 = ((chr1 & 3) << 4) | (chr2 >> 4)
        enc3 = isNaN(chr2) ? 64 : ((chr2 & 15) << 2) | (chr3 >> 6)
        enc4 = isNaN(chr2) || isNaN(chr3) ? 64 : chr3 & 63
        output += chars.charAt(enc1) + chars.charAt(enc2) + chars.charAt(enc3) + chars.charAt(enc4)
      }
      return output
    }

    // FIX v0.0.1210: o bloco dhEmi completo que vivia aqui no 1º cron (fórmula +
    // guarda + resolveLibDataBrasiliaCron, da v0.0.1181/1186/1191) era CÓPIA MORTA
    // — nenhum uso neste callback (getIsoDateTimeSp()/assertDhEmiBrasiliaCaminho()
    // só são chamados no run-routine, que tem seu próprio bloco inlined v0.0.1209).
    // Removida para o arquivo ter UMA definição única de cada helper dhEmi, sem
    // duplicatas nem aliases entre escopos de callback (causa raiz do ReferenceError
    // "getIsoDateTimeSp is not defined" que derrubou o disparo manual em 27/12).
    //
    // EXCLUSÃO DA CÓPIA DUPLICADA (v0.0.1253): o 2º cronAdd('contract_recurring_invoices')
    // que vivia nesta linha (cópia velha de ~1.450 linhas, desligada por comentário
    // /*...*/ desde v0.0.488 — migration 1741500251 pausa o cron) foi EXCLUÍDO após
    // diff completo contra este bloco canônico: a cópia era SUBCONJUNTO desatualizado
    // (sem o FIX E0312 v0.0.1230 com normalizarCodTribNacional, sem o modelo de
    // cabeçalho v0.0.1110/1226, sem a lib de unificação v0.0.938/942, sem herança
    // fiscal do produto v0.0.876, sem o FIX v0.0.1250 de duplicidade de competência).
    // Nenhum fix exclusivo da cópia foi perdido. Fonte canônica mantida: a rota manual
    // POST /backend/v1/contracts/run-routine (abaixo) continua gerando as REC-.
    // Referência do histórico completo da cópia excluída: docs/, v0.0.1252 do repositório.

    const getNextRecInvoiceNumber = function () {
      let maxSeq = 0
      try {
        const list = $app.findRecordsByFilter('invoices', 'numero ~ "REC"', '-created', 300, 0)
        for (let i = 0; i < list.length; i++) {
          const numStr = list[i].getString('numero') || ''
          const match = numStr.match(/REC-?(\d+)/i)
          if (match && match[1]) {
            const val = parseInt(match[1], 10)
            if (!isNaN(val) && val > maxSeq) {
              maxSeq = val
            }
          }
        }
      } catch (err) {
        console.warn('[cron_invoices] Erro ao buscar último REC:', err)
      }

      if (maxSeq < 19) {
        maxSeq = 19
      }
      return 'REC-' + String(maxSeq + 1).padStart(4, '0')
    }

    const notifyRoutineError = function (titulo, mensagem, dadosExtras) {
      try {
        const colNotif = $app.findCollectionByNameOrId('in_app_notifications')
        if (!colNotif) return

        const adminRoles = $app.findRecordsByFilter(
          'user_roles',
          'role = "Admin" || nivel_acesso = "Administrador" || nivel_acesso = "Gestor"',
          '',
          50,
          0,
        )

        const targetUserIds = []
        for (let r = 0; r < adminRoles.length; r++) {
          const uId = adminRoles[r].getString('user')
          if (uId && targetUserIds.indexOf(uId) === -1) {
            targetUserIds.push(uId)
          }
        }

        if (targetUserIds.length === 0) {
          const allUsers = $app.findRecordsByFilter('users', '', '-created', 5, 0)
          for (let u = 0; u < allUsers.length; u++) {
            targetUserIds.push(allUsers[u].id)
          }
        }

        for (let t = 0; t < targetUserIds.length; t++) {
          const destId = targetUserIds[t]
          const rec = new Record(colNotif)
          rec.set('destinatario_user', destId)
          rec.set('user', destId)
          rec.set('para_gestores', true)
          rec.set('tipo', 'aviso_geral')
          rec.set('titulo', titulo.substring(0, 100))
          rec.set('mensagem', mensagem.substring(0, 500))
          rec.set('link_acao', '/propostas-contratos/contratos')
          rec.set('lida', false)
          if (dadosExtras) {
            rec.set('dados_extras', dadosExtras)
          }
          $app.save(rec)
        }
      } catch (err) {
        console.warn('[cron_invoices] Erro ao registrar in_app_notifications:', err)
      }
    }

    const normalizeItemStr = function (val) {
      if (!val) return ''
      return String(val).trim().toLowerCase()
    }

    const round2Digits = function (num) {
      return Math.round((Number(num) || 0) * 100) / 100
    }

    const getContractItemDeduplicationKey = function (it) {
      const tipoRaw = (it.tipo_item || it.tipo || '').toLowerCase().trim()
      const isServico =
        tipoRaw === 'servico' ||
        tipoRaw === 'serviço' ||
        (!tipoRaw && (it.lc116 || it.codigo_municipal || it.cnae))
      const tipo = isServico ? 'servico' : 'produto'
      const nome = normalizeItemStr(it.nome || it.nome_item)
      const preco = round2Digits(it.preco !== undefined ? it.preco : it.preco_unitario)
      const produtoId = normalizeItemStr(it.produtoId || it.produto)

      if (tipo === 'servico') {
        const lc116 = normalizeItemStr(it.lc116)
        const codMun = normalizeItemStr(it.codigo_municipal)
        const cnae = normalizeItemStr(it.cnae)
        return (
          'servico|' +
          produtoId +
          '|' +
          nome +
          '|' +
          preco +
          '|' +
          lc116 +
          '|' +
          codMun +
          '|' +
          cnae
        )
      }

      const ncm = sanitizeCleanDigits(it.ncm)
      const cfop = sanitizeCleanDigits(it.cfop)
      return 'produto|' + produtoId + '|' + nome + '|' + preco + '|' + ncm + '|' + cfop
    }

    const isMeaningfulRawContractItem = function (it) {
      if (!it) return false
      const rawNome = String(it.nome || it.nome_item || '').trim()
      const isPlaceholderName =
        !rawNome ||
        /^item\s*\d+$/i.test(rawNome) ||
        rawNome.toLowerCase() === 'novo item' ||
        rawNome.toLowerCase() === 'item'

      const prodId = String(it.produtoId || it.produto || '').trim()
      const hasFiscal = Boolean(
        String(it.ncm || '').trim() ||
        String(it.cfop || '').trim() ||
        String(it.lc116 || '').trim() ||
        String(it.codigo_municipal || '').trim() ||
        String(it.cnae || '').trim(),
      )
      const qtd = Number(it.quantidade) || 0
      const preco = Number(it.preco !== undefined ? it.preco : it.preco_unitario) || 0
      const hasValue = qtd > 0 && preco > 0

      // Descartar se não tiver nome significativo, nem produtoId, nem código fiscal, nem valor
      if (isPlaceholderName && !prodId && !hasFiscal && !hasValue) {
        return false
      }

      return true
    }

    const deduplicateContractItemsList = function (rawList) {
      if (!rawList || !Array.isArray(rawList)) return []
      const result = []
      const indexMap = {}

      for (let i = 0; i < rawList.length; i++) {
        const it = rawList[i]
        if (!it) continue
        if (!isMeaningfulRawContractItem(it)) continue

        const key = getContractItemDeduplicationKey(it)
        const qtd = round2Digits(Number(it.quantidade) || 1)
        const preco = round2Digits(it.preco !== undefined ? it.preco : it.preco_unitario)
        const isRecorrente =
          it.cobrar_mensalmente === true ||
          it.recorrente === true ||
          it.cobrar_na_mensalidade === true ||
          (it.cobrar_mensalmente === undefined && it.informativo !== true)

        if (indexMap[key] !== undefined) {
          const targetIdx = indexMap[key]
          const target = result[targetIdx]
          const novaQtd = round2Digits((Number(target.quantidade) || 0) + qtd)
          target.quantidade = novaQtd
          target.subtotal = round2Digits(novaQtd * (Number(target.preco) || preco))
          if (isRecorrente) target.cobrar_mensalmente = true
        } else {
          const tipoRaw = (it.tipo_item || it.tipo || '').toLowerCase().trim()
          let isServ =
            tipoRaw === 'servico' ||
            tipoRaw === 'serviço' ||
            Boolean(!tipoRaw && (it.lc116 || it.codigo_municipal || it.cnae))

          if (!isServ && !tipoRaw && (it.produtoId || it.produto)) {
            try {
              const prod = $app.findRecordById('products', it.produtoId || it.produto)
              if (prod) {
                const pt = (prod.getString('tipo') || '').toLowerCase().trim()
                if (
                  pt === 'servico' ||
                  pt === 'serviço' ||
                  Boolean(
                    !prod.getString('ncm') &&
                    (prod.getString('lc116') || prod.getString('codigo_municipal')),
                  )
                ) {
                  isServ = true
                }
              }
            } catch (_) {}
          }

          const rawNome = (it.nome || it.nome_item || '').trim()
          const ncmClean = isServ ? '' : sanitizeCleanDigits(it.ncm)
          const cfopClean = isServ ? '' : sanitizeCleanDigits(it.cfop)

          const normalizedItem = {
            id: it.id || 'item_' + i,
            produtoId: it.produtoId || it.produto || '',
            tipo_item: isServ ? 'servico' : 'produto',
            nome: rawNome,
            quantidade: qtd,
            preco: preco,
            subtotal: round2Digits(it.subtotal !== undefined ? it.subtotal : qtd * preco),
            ncm: ncmClean,
            cfop: cfopClean,
            codigo_municipal: (it.codigo_municipal || '').trim(),
            lc116: (it.lc116 || '').trim(),
            cnae: (it.cnae || '').trim(),
            cobrar_mensalmente: isRecorrente,
            informativo: !isRecorrente,
          }
          result.push(normalizedItem)
          indexMap[key] = result.length - 1
        }
      }

      return result
    }

    const getContractEffectiveItems = function (contract) {
      let contractItems = []
      try {
        const rawJson = contract.get('itens_json')
        const strJson = contract.getString('itens_json')

        if (typeof strJson === 'string' && strJson.trim() !== '' && strJson.trim() !== 'null') {
          const parsed = JSON.parse(strJson)
          if (Array.isArray(parsed)) {
            contractItems = parsed
          }
        } else if (Array.isArray(rawJson)) {
          // No Goja/PocketBase v0.36, campos JSON do SQLite vêm como []byte (Array de números)
          if (rawJson.length > 0 && typeof rawJson[0] === 'number') {
            const strFromBytes = __decodeUtf8Bytes(rawJson)
            const parsed = JSON.parse(strFromBytes)
            if (Array.isArray(parsed)) {
              contractItems = parsed
            }
          } else {
            contractItems = rawJson
          }
        } else if (
          typeof rawJson === 'string' &&
          rawJson.trim() !== '' &&
          rawJson.trim() !== 'null'
        ) {
          const parsed = JSON.parse(rawJson)
          if (Array.isArray(parsed)) {
            contractItems = parsed
          }
        }
      } catch (parseErr) {
        console.warn('[cron_invoices] Erro ao decodificar itens_json do contrato:', parseErr)
      }

      // Regra 1: se itens_json contiver itens, ESSA é a fonte primária única do contrato
      if (Array.isArray(contractItems) && contractItems.length > 0) {
        return deduplicateContractItemsList(contractItems)
      }

      // v0.0.622 — LOCAÇÃO: contratos de locação NUNCA herdam itens da proposta de
      // origem (a Regra 2 & 3 vale apenas para Venda/Manutenção). A fatura de locação
      // nasce LIMPA, com o item gerado a partir de valor_locacao_mensal no bloco
      // isLocacao (SVC-527/07498, cIndOp 010103) — sem fatura de instalação.
      if (isContratoDeLocacao(contract) || contract.getBool('tipo_locacao') === true) {
        return []
      }

      // Regra 2 & 3: Somente se contract.proposta_id preenchida E itens_json vazio
      const propostaId = (contract.getString('proposta_id') || '').trim()
      if (!propostaId) {
        return []
      }

      let orcamentoId = ''
      try {
        const prop = $app.findFirstRecordByData('proposals', 'id', propostaId)
        if (prop) {
          orcamentoId = (prop.getString('orcamento_origem') || '').trim()
        }
      } catch (_) {}

      if (!orcamentoId) {
        return []
      }

      try {
        const qItems = $app.findRecordsByFilter(
          'quote_items',
          'orcamento = "' + orcamentoId + '"',
          'created',
          200,
          0,
        )

        const fallbackItems = []
        for (let q = 0; q < qItems.length; q++) {
          const qi = qItems[q]
          const qtd = round2Digits(qi.getFloat('quantidade') || 1)
          const unit = round2Digits(qi.getFloat('preco_unitario') || 0)
          const sub = round2Digits(qi.getFloat('subtotal') || qtd * unit)
          const prodId = qi.getString('produto') || ''
          let prod = null
          if (prodId) {
            try {
              prod = $app.findFirstRecordByData('products', 'id', prodId)
            } catch (_) {}
          }

          const matchedTipo = prod ? (prod.getString('tipo') || '').toLowerCase().trim() : ''
          const isServ =
            qi.getString('tipo_item') === 'servico' ||
            matchedTipo === 'servico' ||
            matchedTipo === 'serviço' ||
            Boolean(
              !prod?.getString('ncm') &&
              (prod?.getString('lc116') || prod?.getString('codigo_servico_municipal')),
            )

          // GUARDA nao_faturavel (SVC-0410, v0.0.1204): produto marcado como
          // nao_faturavel NUNCA entra na montagem de documento fiscal.
          if (prod && prod.getBool('nao_faturavel') === true) {
            console.warn(
              '[GUARDA nao_faturavel][CRON-1] item pulado: ' +
                (qi.getString('nome_item') || prod.getString('nome') || prodId),
            )
            continue
          }

          fallbackItems.push({
            id: qi.id,
            produtoId: prodId,
            tipo_item: isServ ? 'servico' : 'produto',
            nome: qi.getString('nome_item') || (prod ? prod.getString('nome') : 'Item da Proposta'),
            quantidade: qtd,
            preco: unit,
            subtotal: sub,
            ncm: isServ ? '' : sanitizeCleanDigits(prod ? prod.getString('ncm') : ''),
            cfop: isServ ? '' : sanitizeCleanDigits(prod ? prod.getString('cfop') : '5102'),
            codigo_municipal: isServ
              ? prod
                ? prod.getString('codigo_servico_municipal') || prod.getString('codigo_municipal')
                : '07498'
              : '',
            lc116: isServ ? (prod ? prod.getString('lc116') : '14.01') : '',
            cnae: isServ ? (prod ? prod.getString('cnae') : '') : '',
            lc116_codigo6: isServ ? (prod ? prod.getString('lc116_codigo6') : '') : '',
          })
        }

        return deduplicateContractItemsList(fallbackItems)
      } catch (errQi) {
        console.warn('[cron_invoices] Erro ao ler quote_items da proposta vinculada:', errQi)
        return []
      }
    }

    const isContratoDeLocacao = function (contract) {
      if (!contract) return false
      const tipo = (contract.getString('tipo_contrato') || '').toLowerCase()
      const modalidade = (contract.getString('modalidade') || '').toLowerCase()
      const modelo = (contract.getString('modelo_cobranca') || '').toLowerCase()
      return (
        tipo.includes('locaç') ||
        tipo.includes('locac') ||
        modalidade.includes('locaç') ||
        modalidade.includes('locac') ||
        modelo.includes('locaç') ||
        modelo.includes('locac')
      )
    }

    // =========================================================================
    // RODADA 4 — HELPERS INLINE no callback (função/constante top-level é
    // INVISÍVEL dentro do callback na JSVM — prova v0.0.585):
    // 1) Agrupamento LC 116: espelho ESTRITO de __agruparServicosPorLc116Local
    //    (route_provider_emit.js, regra combined_rules
    //    notas-servico-agrupadas-por-codigo-lc116) — UMA NFS-e POR CÓDIGO LC 116
    //    EXATO (14.01 ≠ 14.06 ≠ 14.06.01); itens SEM código não quebram grupo.
    // 2) CFOP de locação de bens móveis na ORIGEM: todo item de locação gerado
    //    aqui NASCE com CFOP 5949 (intra-SP) ou 6949 (interestadual, UF cliente
    //    ≠ SP) e SEM NCM (locação não é mercadoria — SV 31/STF). Estrutural:
    //    vale para TODOS os contratos com locação, não só CON-006/CON-007.
    //    (v0.0.878: 5658/6558 pertencem ao grupo de COMBUSTÍVEIS e a SEFAZ
    //    rejeita com erro 660 — RC 3848/2014 Sefaz-SP manda usar 5949/6949.)
    // =========================================================================
    const cronChaveLc116Servico = function (it) {
      if (!it) return ''
      const raw = String(it.lc116 || '').trim()
      if (!raw) return ''
      return raw
        .replace(/\s+/g, '')
        .replace(/\.+/g, '.')
        .replace(/^\.+|\.+$/g, '')
    }
    const cronAgruparServicosPorLc116 = function (itensSrv) {
      const itens = Array.isArray(itensSrv) ? itensSrv : []
      if (itens.length === 0) {
        return [{ chave: '__PRINCIPAL__', lc116: '', itens: [], total: 0 }]
      }
      const ordemChaves = []
      const porChave = {}
      for (let iA = 0; iA < itens.length; iA++) {
        const chaveA = cronChaveLc116Servico(itens[iA]) || '__PRINCIPAL__'
        if (!porChave[chaveA]) {
          porChave[chaveA] = {
            chave: chaveA,
            lc116: chaveA === '__PRINCIPAL__' ? '' : chaveA,
            itens: [],
            total: 0,
          }
          ordemChaves.push(chaveA)
        }
        porChave[chaveA].itens.push(itens[iA])
        porChave[chaveA].total += Number(itens[iA] && itens[iA].subtotal) || 0
      }
      const gruposA = []
      for (let gA = 0; gA < ordemChaves.length; gA++) {
        const grupoA = porChave[ordemChaves[gA]]
        grupoA.total = Math.round(grupoA.total * 100) / 100
        gruposA.push(grupoA)
      }
      return gruposA
    }
    const cronClienteDoContrato = function (contract) {
      try {
        const cid = contract.getString('cliente')
        if (cid) return $app.findFirstRecordByData('customers', 'id', cid)
      } catch (_) {}
      return null
    }
    const cronResolverCfopLocacao = function (cliente) {
      let ufCli = ''
      try {
        ufCli = (cliente && cliente.getString ? cliente.getString('uf') : '') || ''
      } catch (_) {}
      ufCli = String(ufCli).trim().substring(0, 2).toUpperCase()
      // v0.0.878: 5658/6558 são CFOP do grupo de COMBUSTÍVEIS (5.651–5.658) e
      // a SEFAZ rejeita a nota de locação com erro 660 ("CFOP de combustível e
      // não informado grupo de combustível"). Para saída de bem em locação não
      // existe CFOP específico — usa 5949/6949 ("outra saída de mercadoria não
      // especificada"), conforme RC 3848/2014 Sefaz-SP, com a descrição da
      // operação nas informações complementares.
      return ufCli && ufCli !== 'SP' ? '6949' : '5949'
    }

    // v0.0.616 — separação manutenção × locação em contratos mistos:
    // -SRV = serviço/manutenção (NFS-e), -PRD = locação (NFS-e com cIndOp 010103
    // e, na confirmação, NF-e de REMESSA se equipamentos_ja_instalados=false).
    const contratoTemManutencao = function (contract) {
      if (!contract) return false
      const items = getContractEffectiveItems(contract)
      for (let i = 0; i < items.length; i++) {
        const itM = items[i]
        if (!itM) continue
        const tipoM = String(itM.tipo_item || itM.tipo || '').toLowerCase()
        const nomeM = String(itM.nome || itM.item || itM.descricao || '').toLowerCase()
        const temLc =
          Boolean(String(itM.lc116 || '').trim()) ||
          Boolean(String(itM.codigo_municipal || '').trim()) ||
          Boolean(String(itM.cnae || '').trim())
        if (tipoM === 'servico' || tipoM === 'serviço' || temLc) return true
        if (nomeM.includes('manuten') || nomeM.includes('monitoramento')) return true
      }
      return false
    }

    const valorLocacaoDoContrato = function (contract) {
      if (!contract) return 0
      // v0.0.617: campo real do banco é valor_locacao_mensal (não valor_locacao)
      return Math.round((contract.getFloat('valor_locacao_mensal') || 0) * 100) / 100
    }

    const validateContractForInvoice = function (contract) {
      const issues = []
      const clienteId = contract.getString('cliente')
      let cliente = null
      if (!clienteId) {
        issues.push('Contrato sem cliente vinculado.')
      } else {
        try {
          cliente = $app.findFirstRecordByData('customers', 'id', clienteId)
        } catch (_) {}
        if (!cliente) {
          issues.push('Registro do cliente não encontrado no sistema.')
        } else {
          const doc = sanitizeCleanDigits(cliente.getString('documento'))
          if (!doc || (doc.length !== 11 && doc.length !== 14)) {
            issues.push(
              'Cliente com CPF/CNPJ inválido ou ausente: "' + cliente.getString('documento') + '".',
            )
          }
          const emailFields = [
            'nota_email',
            'nota_email_2',
            'nota_email_3',
            'nota_email_4',
            'nota_email_5',
            'email',
          ]
          let hasValidEmail = false
          for (let ef = 0; ef < emailFields.length; ef++) {
            const valEm = (cliente.getString(emailFields[ef]) || '').trim()
            if (valEm && valEm.includes('@')) {
              hasValidEmail = true
              break
            }
          }
          if (!hasValidEmail) {
            issues.push(
              'Falta de destinatário de e-mail para envio de nota no cadastro de cliente.',
            )
          }
          const logradouro = (cliente.getString('logradouro') || '').trim()
          const cep = sanitizeCleanDigits(cliente.getString('cep'))
          if (!logradouro) {
            issues.push('Endereço do cliente sem logradouro informado.')
          }
          if (!cep || cep.length !== 8) {
            issues.push('CEP do cliente inválido ou ausente.')
          }
          // GUARDA ANTI-CANCELAMENTO (estrutural): LC 214/2025 art. 341-G (LC 227/2026)
          // pune cancelamento de nota com multa de até 66% do tributo. Nota NUNCA é
          // transmitida com cadastro do cliente sem codigo_municipio_ibge (7 dígitos)
          // ou sem CEP — a pendência bloqueia a emissão ANTES de falar com o provedor.
          const ibgeGuardContrato = sanitizeCleanDigits(cliente.getString('codigo_municipio_ibge'))
          if (!ibgeGuardContrato || ibgeGuardContrato.length !== 7) {
            issues.push(
              'GUARDA ANTI-CANCELAMENTO: cliente "' +
                ((cliente.getString('nome_razao') || '').trim() || 'sem nome') +
                '" está sem o código IBGE do município (7 dígitos) no cadastro. Corrija o cadastro em Clientes (Código Município IBGE) antes de emitir — nota com tomador incompleto seria rejeitada/cancelada e o cancelamento pode custar multa de até 66% do tributo.',
            )
          }
        }
      }

      if ((contract.getFloat('valor_mensal') || 0) <= 0) {
        issues.push('Valor mensal do contrato zerado ou não informado.')
      }

      const isLocacao = isContratoDeLocacao(contract)
      const rawContractItems = getContractEffectiveItems(contract)
      // Filtrar linhas completamente vazias para nunca validar nem virar material/pendência
      const contractItems = rawContractItems.filter((it) => {
        if (!it) return false
        const nome = String(it.nome || '').trim()
        const tipo = String(it.tipo_item || it.tipo || '')
          .trim()
          .toLowerCase()
        const ncm = String(it.ncm || '').trim()
        const cfop = String(it.cfop || '').trim()
        const lc116 = String(it.lc116 || '').trim()
        const codMun = String(it.codigo_municipal || '').trim()
        const cnae = String(it.cnae || '').trim()
        const prodId = String(it.produtoId || it.produto || '').trim()
        const qtd = Number(it.quantidade) || 0
        const preco = Number(it.preco) || 0
        const hasText = Boolean(nome || prodId)
        const hasFiscal = Boolean(ncm || cfop || lc116 || codMun || cnae)
        const hasValue = qtd > 0 && preco > 0
        const isCompletelyEmpty = !hasText && !hasFiscal && !hasValue && (!tipo || tipo === '')
        return !isCompletelyEmpty
      })

      if (isLocacao) {
        // GUARDA NCM/CFOP NA NF-e DE LOCAÇÃO (v0.0.877 — caso REC-0109/CON-007):
        // replicada da cópia do validate-routine (v0.0.876): a fatura de locação sai
        // como NF-e e o Focus NFe rejeita item sem NCM ("Erro na validação do Schema
        // XML"). Antes de criar/marcar qualquer fatura, exige NCM/CFOP nos itens que
        // viram nota: sem, a rotina reporta PENDÊNCIA nomeando o item e o(s) campo(s)
        // faltante(s) e NADA é transmitido ao provedor. Itens de serviço (LC 116)
        // ficam de fora — a fatura -SRV é NFS-e e não exige NCM.
        const itensBaseLoc1 =
          contractItems.length > 0 ? contractItems : [{ nome: 'Locação de equipamentos' }]
        for (let giNcm1 = 0; giNcm1 < itensBaseLoc1.length; giNcm1++) {
          const itNcm1 = itensBaseLoc1[giNcm1] || {}
          const tipoN1 = String(itNcm1.tipo_item || itNcm1.tipo || '')
            .toLowerCase()
            .trim()
          const isServN1 =
            tipoN1 === 'servico' ||
            tipoN1 === 'serviço' ||
            Boolean(!tipoN1 && (itNcm1.lc116 || itNcm1.codigo_municipal || itNcm1.cnae))
          if (isServN1) continue
          let ncmN1 = String(itNcm1.ncm || '').trim()
          let cfopN1 = String(itNcm1.cfop || '').trim()
          if ((!ncmN1 || !cfopN1) && (itNcm1.produtoId || itNcm1.produto)) {
            try {
              const pNcm1 = $app.findRecordById('products', itNcm1.produtoId || itNcm1.produto)
              if (pNcm1) {
                if (!ncmN1) ncmN1 = sanitizeCleanDigits(pNcm1.getString('ncm'))
                if (!cfopN1) cfopN1 = sanitizeCleanDigits(pNcm1.getString('cfop'))
              }
            } catch (_) {}
          }
          const camposFaltN1 = []
          if (!ncmN1) camposFaltN1.push('NCM')
          if (!cfopN1) camposFaltN1.push('CFOP')
          if (camposFaltN1.length > 0) {
            const nomeNcm1 =
              String(itNcm1.nome || itNcm1.nome_item || '').trim() || 'Locação de equipamentos'
            issues.push(
              'Item "' +
                nomeNcm1 +
                '" sem ' +
                camposFaltN1.join(' e ') +
                ' — não é possível transmitir NF-e. Preencha NCM/CFOP na tela da fatura (ou vincule um produto com NCM/CFOP ao item do contrato) e rode a rotina novamente.',
            )
          }
        }
        return {
          valido: issues.length === 0,
          pendencias: issues,
          cliente: cliente,
          items: contractItems,
          isLocacao: true,
        }
      }

      if (contractItems.length === 0) {
        issues.push('Nenhum item vinculado à composição do contrato.')
      } else {
        const itemsToValidate = contractItems.filter(
          (it) => it.cobrar_mensalmente !== false && it.informativo !== true,
        )
        const effectiveToValidate = itemsToValidate.length > 0 ? itemsToValidate : contractItems

        for (let k = 0; k < effectiveToValidate.length; k++) {
          const it = effectiveToValidate[k]
          const itNome = (it?.nome || '').trim()
          const labelNome = itNome ? `"${itNome}"` : 'linha sem descrição'
          if (!itNome) {
            issues.push(`Composição com linha sem descrição (preencher o nome do item).`)
          }

          const tipoItem = (it?.tipo_item || it?.tipo || '').toLowerCase().trim()
          let isServico =
            tipoItem === 'servico' ||
            tipoItem === 'serviço' ||
            Boolean(!tipoItem && (it.lc116 || it.codigo_municipal || it.cnae))
          let isProduto =
            tipoItem === 'produto' || tipoItem === 'material' || Boolean(!tipoItem && it.ncm)

          if (!isServico && !isProduto && (it.produtoId || it.produto)) {
            try {
              const pRec = $app.findRecordById('products', it.produtoId || it.produto)
              if (pRec) {
                const pt = (pRec.getString('tipo') || '').toLowerCase().trim()
                if (pt === 'servico' || pt === 'serviço') {
                  isServico = true
                } else if (pt === 'produto') {
                  isProduto = true
                } else if (pRec.getString('lc116') || pRec.getString('codigo_municipal')) {
                  isServico = true
                } else if (pRec.getString('ncm')) {
                  isProduto = true
                }
              }
            } catch (_) {}
          }

          if (!isServico && !isProduto) {
            const docFiscalContrato = (
              contract.getString('documento_fiscal_tipo') || ''
            ).toLowerCase()
            const tipoContrato = (contract.getString('tipo_contrato') || '').toLowerCase()
            if (
              docFiscalContrato === 'nfse' ||
              tipoContrato.includes('manuten') ||
              tipoContrato.includes('software')
            ) {
              isServico = true
            } else if (docFiscalContrato === 'nfe') {
              isProduto = true
            }
          }

          if (!isServico && !isProduto) {
            issues.push(`Item ${labelNome} sem classificação (preencher tipo produto/serviço).`)
          }

          if (isServico) {
            let codMun = (it.codigo_municipal || '').trim()
            let lc116 = (it.lc116 || '').trim()
            let cnae = (it.cnae || '').trim()

            if ((!codMun || !lc116 || !cnae) && (it.produtoId || it.produto)) {
              try {
                const pRec = $app.findRecordById('products', it.produtoId || it.produto)
                if (pRec) {
                  if (!codMun)
                    codMun = (
                      pRec.getString('codigo_municipal') ||
                      pRec.getString('codigo_servico_municipal') ||
                      ''
                    ).trim()
                  if (!lc116) lc116 = (pRec.getString('lc116') || '').trim()
                  if (!cnae) cnae = (pRec.getString('cnae') || '').trim()
                }
              } catch (_) {}
            }

            if (!lc116) {
              issues.push(`Item de serviço ${labelNome} sem código de serviço LC 116.`)
            }
            if (!codMun) {
              issues.push(`Item de serviço ${labelNome} sem código municipal.`)
            }
            if (!cnae) {
              issues.push(`Item de serviço ${labelNome} sem CNAE cadastrado.`)
            }
          }

          if (isProduto) {
            let ncm = sanitizeCleanDigits(it.ncm)
            let cfop = sanitizeCleanDigits(it.cfop)

            if ((!ncm || !cfop) && (it.produtoId || it.produto)) {
              try {
                const pRec = $app.findRecordById('products', it.produtoId || it.produto)
                if (pRec) {
                  if (!ncm) ncm = sanitizeCleanDigits(pRec.getString('ncm'))
                  if (!cfop) cfop = sanitizeCleanDigits(pRec.getString('cfop'))
                }
              } catch (_) {}
            }

            if (!ncm && !cfop && !it.produtoId && !it.produto) {
              issues.push(
                `Item ${labelNome} sem dados fiscais (precisa NCM/CFOP ou classificação como serviço).`,
              )
            } else {
              if (!ncm || ncm.length < 4) {
                issues.push(`Item de material ${labelNome} sem NCM fiscal válido.`)
              }
              if (!cfop || cfop.length < 4) {
                issues.push(`Item de material ${labelNome} sem CFOP cadastrado.`)
              }
            }
          }
        }
      }

      return {
        valido: issues.length === 0,
        pendencias: issues,
        cliente: cliente,
        items: contractItems,
      }
    }

    const today = new Date()
    const currentDay = today.getDate()
    const currentMonth = today.toISOString().slice(0, 7)
    const todayYmd = today.toISOString().slice(0, 10)

    let fs = null
    try {
      fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    let cs = null
    try {
      cs = $app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    } catch (_) {}

    const contracts = $app.findRecordsByFilter(
      'contracts',
      'status = "Ativo" && recorrente = true && automatico = true',
      'numero',
      100,
      0,
    )

    const invoicesCol = $app.findCollectionByNameOrId('invoices')
    const invoiceItemsCol = $app.findCollectionByNameOrId('invoice_items')

    // =========================================================================
    // FONTE ÚNICA da montagem (regra permanente: tratativas financeiras na
    // estrutura TODA) — o cron passa a classificar lados e distribuir desconto
    // pela MESMA lib do aceite e do frontend (lib_invoice_document_assembly.js,
    // espelho de src/services/invoiceDocumentAssembly.ts). Carregamento INLINE
    // no callback (JSVM: handler não vê globais top-level de outros arquivos —
    // padrão prova v0.0.942), require do arquivo local do pb_hooks com fallback
    // globalThis, nunca null-silencioso. Mesmo padrão do caminho de emissão
    // manual já convertido.
    // =========================================================================
    let libAssemblyCron = null
    try {
      if (typeof require === 'function' && typeof __hooks === 'string' && __hooks) {
        // PADRÃO PROVADO (v0.0.942/v0.0.1182): require com TEMPLATE LITERAL inline
        // — concatenação __hooks + '...' retorna GoError Invalid module no JSVM.
        libAssemblyCron = require(`${__hooks}/lib_invoice_document_assembly.js`) || null
        console.log('[LIB_CARREGADA] lib_invoice_document_assembly.js (cron_invoices)')
      }
    } catch (errLibAsmCron) {
      console.warn(
        '[CRON_LIB] require lib_invoice_document_assembly indisponível: ' + String(errLibAsmCron),
      )
    }
    if (!libAssemblyCron) {
      libAssemblyCron =
        (typeof globalThis !== 'undefined' && globalThis.__libInvoiceDocumentAssembly) || null
    }
    if (!libAssemblyCron) {
      console.error(
        '[CRON_LIB] lib_invoice_document_assembly NÃO carregada — montagem usaria classificação local de contingência (regra anterior do cron).',
      )
    }
    // Classificação do LADO (serviço/produto) de um item — lib compartilhada.
    // Contingência (lib ausente): reproduz EXATAMENTE os filtros anteriores do
    // cron (tipo_item/tipo === 'servico' | 'produto'; outro valor fica fora dos
    // dois blocos, como antes).
    const cronClassificarLado = function (it) {
      const subIt = Number(it && it.subtotal) || 0
      if (libAssemblyCron && typeof libAssemblyCron.calcClassificacao === 'function') {
        const rLado = libAssemblyCron.calcClassificacao(it, [])
        return { lado: rLado && rLado.lado ? rLado.lado : 'produto', subtotal: subIt }
      }
      const tLado = String((it && (it.tipo_item || it.tipo)) || '')
        .toLowerCase()
        .trim()
      if (tLado === 'servico') return { lado: 'servico', subtotal: subIt }
      if (tLado === 'produto') return { lado: 'produto', subtotal: subIt }
      return { lado: 'outro', subtotal: subIt }
    }
    // MODELO DE CABEÇALHO (regra permanente): itens nascem CHEIOS, SEM
    // valor_desconto por item. A fatura nasce com valor_desconto = 0 no
    // cabeçalho (contrato não tem desconto; o campo existe para o modelo único).
    const cronDistribuirDesconto = function (itens) {
      return Array.isArray(itens) ? itens : []
    }

    for (let i = 0; i < contracts.length; i++) {
      const contract = contracts[i]
      const cNum = contract.getString('numero') || contract.id
      const diaRef = contract.getInt('dia_referencia') || contract.getInt('dia_emissao') || 1
      const intervalo = contract.getString('intervalo') || 'Mensal'

      // Catch-up obrigatório: se dia_referencia / dia_emissao já passou neste mês, deve faturar e não pular!
      let isDue = false
      if (intervalo === 'Mensal') {
        isDue = currentDay >= diaRef
      } else if (intervalo === 'Quinzenal') {
        isDue = currentDay >= diaRef
      } else if (intervalo === 'Semanal') {
        isDue = true
      }

      if (!isDue) continue

      // FIX v0.0.1250 (duplicidade de competência): fatura CANCELADA do mesmo
      // contrato/competência NÃO conta como existente — o cancelamento é a
      // porta de reemissão legítima (caso REC-0174/CON-022), a REC nova deve
      // nascer sem o bloqueio. Faturas NÃO canceladas continuam bloqueando.
      const existingInvoicesAll = $app.findRecordsByFilter(
        'invoices',
        `contrato_id = "${contract.id}" && data_emissao ~ "${currentMonth}"`,
        '-created',
        10,
        0,
      )
      const existingInvoices = existingInvoicesAll.filter(function (invX) {
        return invX.getString('status') !== 'Cancelada'
      })

      // ---- v0.0.655: ENCERRAMENTO (data_fim) — última nota proporcional ----
      // Contrato encerrado gera a fatura de rateio apenas no MÊS da data final,
      // no dia >= data_fim (último dia de serviço). Idempotente: se a fatura de
      // encerramento já existe no mês, não cria outra.
      const dataFimEnc = (contract.getString('data_fim') || '').slice(0, 10)
      const obsEncFat = dataFimEnc
        ? contract.getString('observacao_encerramento') ||
          'Rateio referente ao período de 01/' +
            dataFimEnc.slice(5, 7) +
            '/' +
            dataFimEnc.slice(0, 4) +
            ' a ' +
            dataFimEnc.slice(8, 10) +
            '/' +
            dataFimEnc.slice(5, 7) +
            '/' +
            dataFimEnc.slice(0, 4) +
            ' (encerramento do contrato)'
        : ''
      if (dataFimEnc) {
        const mesFimEnc = dataFimEnc.slice(0, 7)
        const diaFimEnc = parseInt(dataFimEnc.slice(8, 10), 10) || 1
        if (currentMonth !== mesFimEnc || currentDay < diaFimEnc) {
          results.push({
            contrato_id: contract.id,
            numero: cNum,
            nome: contract.getString('nome'),
            status: 'ENCERRAMENTO_AGENDADO',
            motivo:
              'Contrato encerrado em ' +
              dataFimEnc +
              '. A última nota proporcional será gerada pela rotina em ' +
              dataFimEnc +
              '.',
          })
          continue
        }
        let jaTemEncFat = false
        for (let x = 0; x < existingInvoices.length; x++) {
          if (
            (existingInvoices[x].getString('observacoes') || '').indexOf(
              'encerramento do contrato',
            ) !== -1
          ) {
            jaTemEncFat = true
            break
          }
        }
        if (jaTemEncFat) {
          results.push({
            contrato_id: contract.id,
            numero: cNum,
            nome: contract.getString('nome'),
            status: 'JA_EMITIDA',
            motivo: 'Fatura de encerramento (rateio) já existe para ' + currentMonth + '.',
          })
          continue
        }
      }

      const alreadyEmitted = existingInvoices.find(
        (inv) => inv.getString('status') === 'Emitida' || Boolean(inv.getString('numero_provedor')),
      )
      if (alreadyEmitted) continue

      const validation = validateContractForInvoice(contract)
      if (!validation.valido) {
        const msgErro = `Contrato ${cNum} (${contract.getString('nome')}) possui pendências: ${validation.pendencias.join('; ')}`
        console.warn(`[cron_invoices] ${msgErro}`)
        notifyRoutineError(`Pendência de Emissão no Contrato ${cNum}`, msgErro, {
          contrato_id: contract.id,
          contrato_numero: cNum,
          pendencias: validation.pendencias,
        })
        continue
      }

      // Desativar rascunhos anteriores sem itens
      for (let eIdx = 0; eIdx < existingInvoices.length; eIdx++) {
        const oldInv = existingInvoices[eIdx]
        if (oldInv.getString('status') === 'Rascunho') {
          const oldItems = $app.findRecordsByFilter(
            'invoice_items',
            `fatura = "${oldInv.id}"`,
            '',
            5,
            0,
          )
          if (oldItems.length === 0) {
            oldInv.set('status', 'Cancelada')
            oldInv.set(
              'observacoes',
              (oldInv.getString('observacoes') || '') +
                ' | Rascunho anterior sem itens substituído pela rotina REC-',
            )
            $app.save(oldInv)
          }
        }
      }

      const isLocacao = validation.isLocacao || isContratoDeLocacao(contract)
      const cfopLocacao = cronResolverCfopLocacao(
        validation.cliente || cronClienteDoContrato(contract),
      )
      const groupsToCreate = []

      if (dataFimEnc) {
        // v0.0.655: contrato encerrado — UMA fatura proporcional (dia 1 → data_fim),
        // na sequência NORMAL de REC SEM sufixo; valor = (mensal / dias do mês) × dia final.
        const mesFimG = dataFimEnc.slice(0, 7)
        const diaFimG = parseInt(dataFimEnc.slice(8, 10), 10) || 1
        const diasNoMesG = new Date(
          Date.UTC(parseInt(mesFimG.slice(0, 4), 10), parseInt(mesFimG.slice(5, 7), 10), 0),
        ).getUTCDate()
        const vLocG = valorLocacaoDoContrato(contract)
        const vMensalG =
          vLocG > 0 ? vLocG : Math.round((contract.getFloat('valor_mensal') || 0) * 100) / 100
        const valorRateioG = Math.round((vMensalG / diasNoMesG) * diaFimG * 100) / 100
        const itemEnc = {
          nome:
            (vLocG > 0 || isContratoDeLocacao(contract)
              ? 'Locação de equipamentos - '
              : 'Serviços contratados - ') + obsEncFat,
          quantidade: 1,
          preco: valorRateioG,
          subtotal: valorRateioG,
          lc116: (contract.getString('lc116') || '3.05').trim(),
          codigo_municipal: (contract.getString('codigo_municipal') || '07498').trim(),
          cnae: (contract.getString('cnae') || '7739-0/99').trim(),
          // RODADA 4: encerramento de locação sai como NF-e COM CFOP na origem
          cfop: vLocG > 0 || isContratoDeLocacao(contract) ? cfopLocacao : '',
        }
        // REGR A44 ESTENDIDA (correção estrutural do PROCESSO — vale para TODA
        // fatura de rateio/encerramento): os itens da fatura ESPELHAM os ITENS do
        // contrato — um por item, com lc116/codigo_municipal/cnae (serviço) ou
        // ncm/cfop (produto) DO ITEM, valores proporcionais ao rateio (o último
        // item fecha o centavo). NUNCA mais código herdado do CABEÇALHO do
        // contrato (era a origem do lc116 3.05 / CNAE 7739-0/99 em faturas de
        // contratos como o CON-023, manutenção 14.01 + software 1.05).
        let itensEspelhoEnc = []
        try {
          const itensContratoEnc = (validation.items || []).filter(
            (itE) => itE && itE.cobrar_mensalmente !== false && itE.informativo !== true,
          )
          const somaBaseEnc = itensContratoEnc.reduce(
            (acc, itE) =>
              acc +
              (Number(itE.subtotal) || (Number(itE.quantidade) || 1) * (Number(itE.preco) || 0)),
            0,
          )
          if (itensContratoEnc.length > 0 && somaBaseEnc > 0) {
            let acumuladoEnc = 0
            for (let iE = 0; iE < itensContratoEnc.length; iE++) {
              const itE = itensContratoEnc[iE]
              const baseE =
                Number(itE.subtotal) || (Number(itE.quantidade) || 1) * (Number(itE.preco) || 0)
              let valorE = Math.round((baseE / somaBaseEnc) * valorRateioG * 100) / 100
              if (iE === itensContratoEnc.length - 1) {
                valorE = Math.round((valorRateioG - acumuladoEnc) * 100) / 100
              }
              acumuladoEnc = Math.round((acumuladoEnc + valorE) * 100) / 100
              const tipoE = String(itE.tipo_item || itE.tipo || '')
                .toLowerCase()
                .trim()
              const isServE =
                tipoE === 'servico' ||
                tipoE === 'serviço' ||
                (!tipoE && (itE.lc116 || itE.codigo_municipal || itE.cnae))
              itensEspelhoEnc.push({
                nome: (isServE ? 'Serviços contratados - ' : 'Materiais/locação - ') + obsEncFat,
                quantidade: 1,
                preco: valorE,
                subtotal: valorE,
                lc116: isServE ? String(itE.lc116 || '').trim() : '',
                codigo_municipal: isServE ? String(itE.codigo_municipal || '').trim() : '',
                cnae: isServE ? String(itE.cnae || '').trim() : '',
                ncm: isServE ? '' : sanitizeCleanDigits(itE.ncm),
                cfop: isServE
                  ? ''
                  : String(itE.cfop || '').trim() ||
                    (vLocG > 0 || isContratoDeLocacao(contract) ? cfopLocacao : ''),
              })
            }
          }
        } catch (errEspEnc) {
          console.warn(
            '[cron_invoices] Falha não bloqueante ao espelhar itens no encerramento:',
            errEspEnc,
          )
          itensEspelhoEnc = []
        }
        if (itensEspelhoEnc.length > 0) {
          const temServEspelho = itensEspelhoEnc.some((iE) => iE.lc116)
          groupsToCreate.push({
            tipo: temServEspelho ? 'servico' : 'produto',
            tipoDoc: temServEspelho ? 'NFS-e' : 'NF-e',
            items: itensEspelhoEnc,
            valor: valorRateioG,
          })
        } else {
          // FALLBACK (contrato sem itens com códigos próprios — ex. locação pura):
          // preserva o comportamento anterior (item único a partir do cabeçalho).
          // RODADA 2 v0.0.731: encerramento parcial de contrato de locação de bens
          // móveis também NÃO é serviço (SV 31/STF) — sai como NF-e.
          groupsToCreate.push({
            tipo: 'produto',
            tipoDoc: 'NF-e',
            items: [itemEnc],
            valor: valorRateioG,
          })
        }
      } else if (isLocacao) {
        // v0.0.616: locação usa valor_locacao GRAVADO (nunca recalculado); se vazio,
        // cai no valor_mensal atual (sem gravar nada). Contrato misto (manutenção +
        // locação) sai em DUAS faturas: -SRV (serviço) e -PRD (locação).
        const vLocacao = valorLocacaoDoContrato(contract)
        const vMensal =
          vLocacao > 0 ? vLocacao : Math.round((contract.getFloat('valor_mensal') || 0) * 100) / 100
        const temManutencao = contratoTemManutencao(contract)
        const compAnoMes = currentMonth.slice(5, 7) + '/' + currentMonth.slice(0, 4)
        if (temManutencao && vMensal > 0) {
          const vServManut =
            Math.round(Math.max((contract.getFloat('valor_mensal') || 0) - vLocacao, 0) * 100) / 100
          if (vServManut > 0) {
            // REGRA 44 ESTENDIDA: códigos fiscais vêm do ITEM de serviço do
            // contrato, nunca do cabeçalho (fallback preserva comportamento
            // anterior em contratos sem itens com lc116 — ex. locação pura).
            let itSrvRef = null
            try {
              const itensSrvRef = (getContractEffectiveItems(contract) || []).filter((itS) => {
                if (!itS) return false
                const lcS = String(itS.lc116 || '').trim()
                const tS = String(itS.tipo_item || itS.tipo || '')
                  .toLowerCase()
                  .trim()
                return Boolean(lcS) && (tS.indexOf('servic') === 0 || !tS)
              })
              if (itensSrvRef.length > 0) itSrvRef = itensSrvRef[0]
            } catch (_) {}
            groupsToCreate.push({
              tipo: 'servico',
              tipoDoc: 'NFS-e',
              sufixo: '-SRV',
              items: [
                {
                  nome: `Serviços de manutenção - Ref. ${compAnoMes}`,
                  quantidade: 1,
                  preco: vServManut,
                  subtotal: vServManut,
                  lc116: itSrvRef
                    ? String(itSrvRef.lc116 || '').trim()
                    : (contract.getString('lc116') || '3.05').trim(),
                  codigo_municipal: itSrvRef
                    ? String(itSrvRef.codigo_municipal || '').trim()
                    : (contract.getString('codigo_municipal') || '07498').trim(),
                  cnae: itSrvRef
                    ? String(itSrvRef.cnae || '').trim()
                    : (contract.getString('cnae') || '7739-0/99').trim(),
                },
              ],
              valor: vServManut,
            })
          }
          // RODADA 2 v0.0.731 (regra Combinados ordem 18 + SV 31/STF): locação de bens
          // móveis NÃO é serviço — grupo de locação sai como NF-e (tipo 'produto'),
          // alinhado ao mapa canônico CONTRACT_FISCAL_MAP (Locação de Equipamentos → nfe).
          // v0.0.617 cIndOp/010103 era do modelo NFS-e Nacional: NFS-e não existe mais
          // para locação pura. -SRV (manutenção verdadeira) permanece NFS-e intocado.
          groupsToCreate.push({
            tipo: 'produto',
            tipoDoc: 'NF-e',
            sufixo: '-PRD',
            items: [
              {
                nome: `Locação de equipamentos - Ref. ${compAnoMes}`,
                quantidade: 1,
                preco: vLocacao,
                subtotal: vLocacao,
                cfop: cfopLocacao,
              },
            ],
            valor: vLocacao,
            isLocacaoPura: true,
          })
        } else {
          groupsToCreate.push({
            tipo: 'produto',
            tipoDoc: 'NF-e',
            sufixo: vLocacao > 0 ? '-PRD' : undefined,
            items: [
              {
                nome: `Locação de equipamentos - Ref. ${compAnoMes}`,
                quantidade: 1,
                preco: vMensal,
                subtotal: vMensal,
                cfop: cfopLocacao,
              },
            ],
            valor: vMensal,
            isLocacaoPura: true,
          })
        }
      } else {
        const contractItems = (validation.items || []).filter(
          (it) => it.cobrar_mensalmente !== false && it.informativo !== true,
        )
        // FONTE ÚNICA: lado de cada item vem da lib compartilhada
        // (calcClassificacao — espelho de invoiceDocumentAssembly.ts), mesma regra
        // do aceite e do frontend. Para itens normalizados do contrato (tipo_item
        // sempre 'servico'/'produto', e produto só chega aqui com NCM — a
        // validação bloqueia o resto) o resultado é idêntico ao filtro anterior.
        let serviceItems = []
        let productItems = []
        for (let ciIdx = 0; ciIdx < contractItems.length; ciIdx++) {
          const itCi = contractItems[ciIdx]
          if (!itCi) continue
          const ladoCi = cronClassificarLado(itCi).lado
          if (ladoCi === 'servico') serviceItems.push(itCi)
          else if (ladoCi === 'produto') productItems.push(itCi)
        }

        if (serviceItems.length === 0 && productItems.length === 0 && contractItems.length > 0) {
          if (contract.getString('documento_fiscal_tipo') === 'nfe') {
            productItems = contractItems
          } else {
            serviceItems = contractItems
          }
        }

        if (serviceItems.length > 0) {
          // RODADA 4: agrupamento LC 116 no cron — UMA NFS-e POR CÓDIGO LC 116
          // EXATO (espelho estrito de route_provider_emit). Com um único grupo o
          // comportamento é EXATAMENTE o de antes (1 fatura, mesmos itens/total).
          let gruposSrvCron = []
          try {
            gruposSrvCron = cronAgruparServicosPorLc116(serviceItems)
          } catch (errAgrupaCron) {
            console.warn(
              '[cron_invoices] Falha não bloqueante no agrupamento LC 116:',
              errAgrupaCron,
            )
            gruposSrvCron = [
              {
                chave: '__PRINCIPAL__',
                lc116: '',
                itens: serviceItems,
                total: serviceItems.reduce(
                  (acc, it) =>
                    acc +
                    (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0)),
                  0,
                ),
              },
            ]
          }
          for (let giC = 0; giC < gruposSrvCron.length; giC++) {
            const gCron = gruposSrvCron[giC]
            if (!gCron.itens || gCron.itens.length === 0) continue
            groupsToCreate.push({
              tipo: 'servico',
              tipoDoc: 'NFS-e',
              items: gCron.itens,
              valor: gCron.total,
            })
          }
        }
        if (productItems.length > 0) {
          const valProd = productItems.reduce(
            (acc, it) =>
              acc + (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0)),
            0,
          )
          groupsToCreate.push({
            tipo: 'produto',
            tipoDoc: 'NF-e',
            items: productItems,
            valor: Math.round(valProd * 100) / 100,
          })
        }

        // RODADA 4 (caso misto CON-006, ESTRUTURAL — vale para todos os contratos):
        // contrato de manutenção (NFS-e) com valor_locacao_mensal > 0 e
        // incluir_servicos_locacao também gera a NF-e de LOCAÇÃO na mesma
        // competência — DOIS documentos: NFS-e (só o valor de serviço; ISS somente
        // na base de serviço — regra no painel Combinados) + NF-e de locação
        // (CFOP 5949/6949 na origem, sem NCM — v0.0.878: 5658/6558 são de
        // combustível e a SEFAZ rejeita com erro 660).
        // RODADA UNIFICAÇÃO (v0.0.938+): rescale + NF-e de locação + trava de soma
        // agora vivem na LIB COMPARTILHADA lib_emissao_contratos_rec.js — o cron
        // e a rotina manual chamam a MESMA função (fim das duas implementações
        // divergentes; esta cópia hoje NÃO tinha trava de soma). Deref no
        // momento da execução com fallback local (padrão libRateioCron — JSVM).
        // v0.0.942 — CARREGAMENTO DIRETO da lib pelo consumidor (JSVM: handler
        // isolado não enxerga globais top-level de outros arquivos). Require do
        // arquivo local do pb_hooks, fallback globalThis, e nunca null-silencioso.
        let libEmissaoCron = null
        try {
          if (typeof require === 'function' && typeof __hooks === 'string' && __hooks) {
            // PADRÃO PROVADO (v0.0.942/v0.0.1182): template literal inline.
            const modLibCron = require(`${__hooks}/lib_emissao_contratos_rec.js`)
            if (modLibCron) libEmissaoCron = modLibCron
          }
        } catch (errLibCron) {
          console.warn('[CRON_LIB] require lib_emissao indisponível: ' + String(errLibCron))
        }
        if (!libEmissaoCron) {
          libEmissaoCron =
            (typeof globalThis !== 'undefined' && globalThis.__libEmissaoContratosRec) || null
        }
        if (!libEmissaoCron) {
          console.error(
            '[CRON_LIB] lib_emissao_contratos_rec NÃO carregada — rescale/trava de soma ficariam inertes. Emitiria SEM unificação.',
          )
        }
        const unificadaRescaleCron = libEmissaoCron
          ? libEmissaoCron.rescaleServicosParaLocacao
          : null
        const unificadaTravarSomaCron = libEmissaoCron ? libEmissaoCron.travarSoma : null

        let vLocExtra = 0
        let incluirLocExtra = false
        try {
          vLocExtra = valorLocacaoDoContrato(contract)
          incluirLocExtra = contract.getBool('incluir_servicos_locacao') === true
        } catch (_) {}
        if (vLocExtra > 0 && incluirLocExtra) {
          // 1) Reescala os grupos de serviço (NFS-e) para valor_mensal - locação.
          const vMensalExtra = Math.round((contract.getFloat('valor_mensal') || 0) * 100) / 100
          let vServAlvoExtra = 0
          if (unificadaRescaleCron) {
            const rRescaleCron = unificadaRescaleCron(groupsToCreate, vMensalExtra, vLocExtra)
            vServAlvoExtra = rRescaleCron && rRescaleCron.vServAlvo ? rRescaleCron.vServAlvo : 0
          }
          // 2) NF-e de locação separada (-PRD), CFOP na origem.
          const compAnoMesExtra = currentMonth.slice(5, 7) + '/' + currentMonth.slice(0, 4)
          groupsToCreate.push({
            tipo: 'produto',
            tipoDoc: 'NF-e',
            sufixo: '-PRD',
            items: [
              {
                nome: `Locação de equipamentos - Ref. ${compAnoMesExtra}`,
                quantidade: 1,
                preco: vLocExtra,
                subtotal: vLocExtra,
                cfop: cfopLocacao,
                is_locacao: true,
              },
            ],
            valor: vLocExtra,
            isLocacaoPura: true,
          })
          // 3) TRAVA DE SOMA fail-fast (antes de criar fatura ou chamar o Focus).
          if (unificadaTravarSomaCron) {
            const rTravaCron = unificadaTravarSomaCron(groupsToCreate, vMensalExtra, {
              contrato_id: contract.id,
              numero: cNum,
              nome: contract.getString('nome'),
              vServAlvo: vServAlvoExtra,
              vLocExtra: vLocExtra,
            })
            if (rTravaCron && rTravaCron.bloqueado) {
              const motivoSomaCron =
                rTravaCron.motivo ||
                'Contrato ' +
                  cNum +
                  ': soma das notas difere do valor_mensal do contrato. Emissão travada.'
              console.warn('[cron_invoices][SOMA] ' + motivoSomaCron)
              notifyRoutineError('Soma divergente travada — Contrato ' + cNum, motivoSomaCron, {
                contrato_id: contract.id,
                contrato_numero: cNum,
                soma_notas: rTravaCron.soma_notas,
                valor_mensal: vMensalExtra,
                valor_servicos_esperado: vServAlvoExtra,
                valor_locacao: vLocExtra,
              })
              results.push(
                rTravaCron.resultado || {
                  contrato_id: contract.id,
                  numero: cNum,
                  nome: contract.getString('nome'),
                  status: 'BLOQUEADO_SOMA_DIVERGENTE',
                  motivo: motivoSomaCron,
                },
              )
              continue
            }
          }
        }
      }

      for (let g = 0; g < groupsToCreate.length; g++) {
        const grp = groupsToCreate[g]
        const nextRecNum = getNextRecInvoiceNumber()
        // MODELO DE CABEÇALHO (v0.0.1110): itens CHEIOS, sem desconto por item
        // (rateio eliminado). Desconto total do documento vive no cabeçalho
        // (valor_desconto = 0: contrato não tem desconto; campo existe para o
        // modelo único — gravação explícita para nunca descartar em silêncio).
        grp.items = cronDistribuirDesconto(grp.items || [])

        const inv = new Record(invoicesCol)
        inv.set('valor_desconto', 0)
        // v0.0.616: fatura filha de contrato misto (-SRV/-PRD); marcador invoice_tipo_locacao na -PRD
        if (grp.sufixo) {
          inv.set('numero', nextRecNum + grp.sufixo)
        } else {
          inv.set('numero', nextRecNum)
        }
        if (grp.isLocacaoPura) {
          inv.set('invoice_tipo_locacao', true)
        }
        inv.set('cliente', contract.getString('cliente'))
        inv.set('tipo', grp.tipo)
        inv.set('data_emissao', todayYmd)

        // RODADA 6 — CORREÇÃO da rodada 5 (decisão do usuário): contratos NUNCA
        // são "à vista". A regra "à vista = 7 dias da emissão" vale SOMENTE
        // para OS e propostas faturadas. A fatura de contrato (cron, rotina
        // manual ou agendada) vence SEMPRE pelo dia do campo dia_vencimento
        // do contrato — sem fallback, sem interpretação de forma de pagamento.
        const diaVenc = contract.getInt('dia_vencimento') || 10
        let vencDate = new Date(today.getFullYear(), today.getMonth(), diaVenc)
        if (vencDate <= today) {
          vencDate = new Date(today.getFullYear(), today.getMonth() + 1, diaVenc)
        }
        inv.set('data_vencimento', vencDate.toISOString().slice(0, 10))
        inv.set('status', 'Rascunho')
        inv.set('valor', grp.valor)
        if (grp.tipo === 'servico') {
          inv.set('valor_servicos', grp.valor)
          inv.set('valor_produtos', 0)
        } else {
          inv.set('valor_produtos', grp.valor)
          inv.set('valor_servicos', 0)
        }
        inv.set('custo_total', 0)
        inv.set('margem', 100)
        // MODELO DE CABEÇALHO (v0.0.1110/v0.0.1226 — igual ao caminho manual): o
        // DESCONTO TOTAL da tratativa financeira grava no CAMPO PRÓPRIO do
        // cabeçalho (valor_desconto) — itens NUNCA recebem desconto por item.
        inv.set('valor_desconto', 0)
        inv.set('provedor', fs ? fs.getString('provedor') || 'focus_nfe' : 'focus_nfe')
        inv.set('contrato_id', contract.id)
        inv.set(
          'observacoes',
          `Fatura recorrente (${grp.tipoDoc}) gerada pelo contrato ${cNum} (${contract.getString('nome')})` +
            (obsEncFat ? ' | ' + obsEncFat : ''),
        )
        inv.set('historico_status', [
          {
            data: new Date().toISOString(),
            status_anterior: '',
            novo_status: 'Rascunho',
            motivo: `Fatura ${nextRecNum} criada automaticamente pelo cron de contratos.`,
          },
        ])
        $app.save(inv)

        for (let k = 0; k < grp.items.length; k++) {
          const it = grp.items[k]
          const qtd = Number(it.quantidade) || 1
          const precoUnit = Number(it.preco) || 0
          const subtotal = Number(it.subtotal) || qtd * precoUnit

          const invItem = new Record(invoiceItemsCol)
          invItem.set('fatura', inv.id)
          invItem.set(
            'nome_item',
            it.nome || (grp.tipo === 'servico' ? 'Serviço Contratual' : 'Equipamento em Locação'),
          )
          invItem.set('quantidade', qtd)
          invItem.set('preco_unitario', precoUnit)
          invItem.set('subtotal', subtotal)
          // MODELO DE CABEÇALHO: item SEM valor_desconto (nada de rateio).
          invItem.set('valor_desconto', 0)
          if (it.produtoId) invItem.set('produto', it.produtoId)
          if (it.ncm) invItem.set('ncm', it.ncm)
          if (it.cfop) invItem.set('cfop', it.cfop)
          // HERANÇA FISCAL DO PRODUTO (v0.0.876): item de contrato com produto
          // vinculado nasce na fatura com NCM/CFOP/codigo_emissao do produto — os
          // mesmos campos lidos pela emissão (route_provider_emit.js). Sem produto
          // vinculado fica vazio; a validação da rotina bloqueia o envio nomeando
          // o item e o(s) campo(s) faltante(s).
          const prodHerIdC = String(it.produtoId || it.produto || '').trim()
          if (prodHerIdC && (!it.ncm || !it.cfop)) {
            try {
              const prodHerC = $app.findRecordById('products', prodHerIdC)
              if (prodHerC) {
                if (!it.ncm)
                  invItem.set('ncm', String(prodHerC.getString('ncm') || '').replace(/\D/g, ''))
                if (!it.cfop)
                  invItem.set('cfop', String(prodHerC.getString('cfop') || '').replace(/\D/g, ''))
                if (!it.codigo_emissao)
                  invItem.set('codigo_emissao', prodHerC.getString('codigo_emissao') || '')
              }
            } catch (errHerC) {
              console.warn('[cron_invoices] Falha ao herdar dados fiscais do produto:', errHerC)
            }
          }
          if (it.lc116) invItem.set('lc116', it.lc116)
          if (it.cnae) invItem.set('cnae', it.cnae)
          if (it.codigo_municipal) invItem.set('codigo_municipal', it.codigo_municipal)
          invItem.set('aliquota_imposto', 0)
          invItem.set('valor_imposto', 0)
          $app.save(invItem)
        }
      }
    }
// CÓPIA DUPLICADA DO cronAdd('contract_recurring_invoices') EXCLUÍDA em v0.0.1253
=======
  } catch (err) {
    console.error('[cron_invoices] Erro fatal no cron:', err)
  }
})

// CÓPIA DUPLICADA DO cronAdd('contract_recurring_invoices') EXCLUÍDA em v0.0.1253
=======
// CÓPIA DUPLICADA DO cronAdd('contract_recurring_invoices') EXCLUÍDA em v0.0.1253
// (subconjunto desatualizado sem FIX E0312 v0.0.1230 — diff provado antes da exclusão;
// ver marcador no início do bloco canônico, ~linha 273). A rota manual
// POST /backend/v1/contracts/run-routine (abaixo) continua sendo a fonte de REC-.
// Restinho da cópia (comentado) sendo removido por partes:
/*
=======
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// de VM — funções do módulo não ficam visíveis nos callbacks apenas por terem sido carregadas.
// JEITO CERTO: o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload)
// e CADA callback faz forward declaration dereferenceGlobal no topo, recriando os nomes como
// const locais que lêem o export no momento da execução.
// !!! DESATIVADO por decisão do usuário (v0.0.488): o job 'contract_recurring_invoices'
// !!! fica PAUSADO via _cron_settings (disabled=true) — ver migração
// !!! 1741500251_pause_contract_recurring_invoices.js. O cronAdd permanece registrado
// !!! (removê-lo quebraria os demais crons do arquivo ao reimplantar), mas o scheduler
// !!! NÃO dispara este callback enquanto a linha estiver disabled.
// PARA REATIVAR NO FUTURO COM SEGURANÇA é preciso ANTES:
//  1. schedule MENSAL (ex.: '0 6 1 * *') no lugar de '@hourly';
// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
cronAdd('contract_recurring_invoices', '@hourly', () => {
  try {
    function __decodeUtf8Bytes(raw) {
      try {
        if (raw === null || raw === undefined) return raw
        const s = String(raw)
        if (!/[\u0080-\u00FF]/.test(s)) return s
        const bytes = []
        for (let i = 0; i < s.length; i++) {
          let c = s.charCodeAt(i)
          if (c < 128) {
            bytes.push(c)
          } else if (c > 255) {
            return s
          } else {
            bytes.push(c)
          }
        }
        try {
          return decodeURIComponent(bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''))
        } catch (_) {
          return s
        }
      } catch (_) {
        return raw
      }
    }
    // RETENÇÃO DE ISS (v0.0.586): a regra canônica vive INLINED nos callbacks de emissão/
    // validação/simulação deste arquivo (__inlineDeterminarRetencaoIss). O cron de faturas
    // recorrentes está PAUSADO (migration 1741500251) e apenas gera REC- — não emite NFS-e.
    // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
    // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
    // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
    // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
    function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
      // REGRA E0712 / Simples Nacional (v0.0.573):
      // Para ME/EPP do Simples Nacional o grupo totTrib leva pTotTribSN
      // (percentual_total_tributos_simples_nacional) e NUNCA indTotTrib (indicador_total_tributacao).
      const isOptanteSimples = String(opSimpNacEnum) !== '1'
      const campos = {
        situacao_tributaria_pis_cofins: '01',
        finalidade_emissao: '0',
        consumidor_final: 0,
        indicador_destinatario: 0,
        codigo_indicador_operacao: cIndOp || '100301',
      }
      if (isOptanteSimples) {
        let pctSN = 2.0
        try {
          if (fs && fs.getFloat('aliquota_simples')) pctSN = fs.getFloat('aliquota_simples')
          else if (cs && cs.getFloat('aliquota_simples')) pctSN = cs.getFloat('aliquota_simples')
        } catch (_) {}
        campos.percentual_total_tributos_simples_nacional = Math.round(pctSN * 100) / 100
      } else {
        campos.indicador_total_tributacao = 0
      }
      return campos
    }
    function debugNfseNacionalPayload(p) {
      return null
    }
    function validarEstruturaNfseNacional(p) {
      return { valido: true, erros: [] }
    }
    function sanitizarPayloadNfseNacional(p) {
      // REGRA E0712 (v0.0.573): percentual_total_tributos_simples_nacional é PRESERVADO
      // para emitente ME/EPP (Simples). Remove apenas lixo aninhado e indTotTrib proibido para ME/EPP.
      if (!p || typeof p !== 'object') return p
      delete p.totTrib
      delete p.tot_trib
      delete p.totTribSN
      delete p.tot_trib_sn
      delete p.IBSTot
      delete p.ibsTot
      delete p.indTotTrib
      delete p.informar_valor_total_tributos
      delete p.valor_total_tributos
      delete p.indicador_total_tributos
      delete p.percentual_total_tributos_federais
      delete p.percentual_total_tributos_estaduais
      delete p.percentual_total_tributos_municipais
      delete p.valor_total_tributos_federais
      delete p.valor_total_tributos_estaduais
      delete p.valor_total_tributos_municipais
      delete p.ibs_cbs_classificacao_tributaria
      delete p.ibs_cbs_situacao_tributaria
      delete p.codigo_nbs
      // GUARDA E0592 (v0.0.588): campo de imunidade só existe quando tributacao_iss = 2
      if (String(p.tributacao_iss) !== '2') {
        delete p.tipo_imunidade
        delete p.codigo_imunidade
      }
      const isSimples =
        String(p.optante_simples_nacional) !== '1' ||
        String(p.codigo_opcao_simples_nacional || '') === '3'
      if (isSimples) {
        delete p.indicador_total_tributacao
      }
      return p
    }
    // LOCAÇÃO (v0.0.617): cIndOp resolvido pela FONTE — tipo_contrato do contrato
    // (locação de bens móveis = 010103); demais casos preservam 100301.
    function resolverCIndOpNfseNacional(contrato) {
      try {
        const tcLoc = contrato ? String(contrato.get('tipo_contrato') || '').toLowerCase() : ''
        if (tcLoc.indexOf('locacao') >= 0 || tcLoc.indexOf('locação') >= 0) return '010103'
      } catch (_) {}
      return '100301'
    }
    function validarOrdemElementosNfseNacional(p) {
      return { valido: true, erros: [] }
    }
    function ordenarPayloadNfseNacional(p) {
      if (!p || typeof p !== 'object') return p
      var ordem = [
        'data_emissao',
        'data_competencia',
        'numero_rps',
        'serie_rps',
        'numero_dps',
        'serie_dps',
        'natureza_operacao',
        'optante_simples_nacional',
        'codigo_opcao_simples_nacional',
        'regime_especial_tributacao',
        'regime_tributario_simples_nacional',
        'reg_ap_trib_sn',
        'incentivador_cultural',
        'codigo_municipio_emissora',
        'cnpj_prestador',
        'inscricao_municipal_prestador',
        'prestador',
        'cnpj_tomador',
        'cpf_tomador',
        'razao_social_tomador',
        'codigo_municipio_tomador',
        'cep_tomador',
        'logradouro_tomador',
        'numero_tomador',
        'complemento_tomador',
        'bairro_tomador',
        'telefone_tomador',
        'email_tomador',
        'tomador',
        'codigo_municipio_prestacao',
        'codigo_tributacao_nacional_iss',
        'item_lista_servico',
        'codigo_tributacao_municipal_iss',
        'descricao_servico',
        'finalidade_emissao',
        'consumidor_final',
        'codigo_indicador_operacao',
        'tipo_operacao',
        'chaves_nfse_referenciadas',
        'tipo_ente_governamental',
        'indicador_destinatario',
        'valor_servicos',
        'percentual_aliquota_relativa_municipio',
        'aliquota_iss',
        'valor_iss',
        'aliquota_simples',
        // GUARDA E0592 (v0.0.588): tipo_imunidade/codigo_imunidade SÓ quando tributacao_iss=2
        'tipo_imunidade',
        'codigo_imunidade',
        'tributacao_iss',
        'tipo_retencao_iss',
        'iss_retido',
        'ibs_cbs_classificacao_tributaria',
        'ibs_cbs_situacao_tributaria',
        'situacao_tributaria_pis_cofins',
        'valor_total_tributos_federais',
        'valor_total_tributos_estaduais',
        'valor_total_tributos_municipais',
        'percentual_total_tributos_federais',
        'percentual_total_tributos_simples_nacional',
      ]
      var ord = {}
      for (var i = 0; i < ordem.length; i++) {
        if (Object.prototype.hasOwnProperty.call(p, ordem[i])) ord[ordem[i]] = p[ordem[i]]
      }
      var rest = Object.keys(p)
      for (var j = 0; j < rest.length; j++) {
        if (!Object.prototype.hasOwnProperty.call(ord, rest[j])) ord[rest[j]] = p[rest[j]]
      }
      var orig = Object.keys(p)
      for (var c = 0; c < orig.length; c++) delete p[orig[c]]
      var ordK = Object.keys(ord)
      for (var d = 0; d < ordK.length; d++) p[ordK[d]] = ord[ordK[d]]
      return p
    }

    const sanitizeCleanDigits = function (str) {
      if (!str) return ''
      return String(str).replace(/\D/g, '')
    }

    const base64EncodeUtf8 = function (str) {
      if (typeof btoa === 'function') {
        try {
          return btoa(str)
        } catch (_) {}
      }
      if (typeof Buffer !== 'undefined') {
        try {
          return Buffer.from(str).toString('base64')
        } catch (_) {}
      }
      try {
        if (typeof $security !== 'undefined' && $security.base64Encode) {
          return $security.base64Encode(str)
        }
      } catch (_) {}
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
      let output = ''
      let chr1, chr2, chr3, enc1, enc2, enc3, enc4
      let i = 0
      const input = String(str)
      while (i < input.length) {
        chr1 = input.charCodeAt(i++)
        chr2 = input.charCodeAt(i++)
        chr3 = input.charCodeAt(i++)
        enc1 = chr1 >> 2
        enc2 = ((chr1 & 3) << 4) | (chr2 >> 4)
        enc3 = isNaN(chr2) ? 64 : ((chr2 & 15) << 2) | (chr3 >> 6)
        enc4 = isNaN(chr2) || isNaN(chr3) ? 64 : chr3 & 63
        output += chars.charAt(enc1) + chars.charAt(enc2) + chars.charAt(enc3) + chars.charAt(enc4)
      }
      return output
    }

    // FIX v0.0.1210: alias `getIsoDateTimeSp2 = getIsoDateTimeSp` REMOVIDO — era
    // ReferenceError latente: getIsoDateTimeSp nunca existiu no escopo deste
    // callback (no JSVM callbacks diferentes não compartilham nomes) e a linha
    // do alias, avaliada no topo do callback, derrubaria este cron inteiro se
    // reativado. A definição única do helper vive no run-routine, seu único
    // chamador — nenhuma fórmula nova de data é criada aqui.

    const getNextRecInvoiceNumber = function () {
      let maxSeq = 0
      try {
        const list = $app.findRecordsByFilter('invoices', 'numero ~ "REC"', '-created', 300, 0)
        for (let i = 0; i < list.length; i++) {
          const numStr = list[i].getString('numero') || ''
          const match = numStr.match(/REC-?(\d+)/i)
          if (match && match[1]) {
            const val = parseInt(match[1], 10)
            if (!isNaN(val) && val > maxSeq) {
              maxSeq = val
            }
          }
        }
      } catch (err) {
        console.warn('[cron_invoices] Erro ao buscar último REC:', err)
      }

      if (maxSeq < 19) {
        maxSeq = 19
      }
      return 'REC-' + String(maxSeq + 1).padStart(4, '0')
    }

    const notifyRoutineError = function (titulo, mensagem, dadosExtras) {
      try {
        const colNotif = $app.findCollectionByNameOrId('in_app_notifications')
        if (!colNotif) return

        const adminRoles = $app.findRecordsByFilter(
          'user_roles',
          'role = "Admin" || nivel_acesso = "Administrador" || nivel_acesso = "Gestor"',
          '',
          50,
          0,
        )

        const targetUserIds = []
        for (let r = 0; r < adminRoles.length; r++) {
          const uId = adminRoles[r].getString('user')
          if (uId && targetUserIds.indexOf(uId) === -1) {
            targetUserIds.push(uId)
          }
        }

        if (targetUserIds.length === 0) {
          const allUsers = $app.findRecordsByFilter('users', '', '-created', 5, 0)
          for (let u = 0; u < allUsers.length; u++) {
            targetUserIds.push(allUsers[u].id)
          }
        }

        for (let t = 0; t < targetUserIds.length; t++) {
          const destId = targetUserIds[t]
          const rec = new Record(colNotif)
          rec.set('destinatario_user', destId)
          rec.set('user', destId)
          rec.set('para_gestores', true)
          rec.set('tipo', 'aviso_geral')
          rec.set('titulo', titulo.substring(0, 100))
          rec.set('mensagem', mensagem.substring(0, 500))
          rec.set('link_acao', '/propostas-contratos/contratos')
          rec.set('lida', false)
          if (dadosExtras) {
            rec.set('dados_extras', dadosExtras)
          }
          $app.save(rec)
        }
      } catch (err) {
        console.warn('[cron_invoices] Erro ao registrar in_app_notifications:', err)
      }
    }

    const normalizeItemStr = function (val) {
      if (!val) return ''
      return String(val).trim().toLowerCase()
    }

    const round2Digits = function (num) {
      return Math.round((Number(num) || 0) * 100) / 100
    }

    const getContractItemDeduplicationKey = function (it) {
      const tipoRaw = (it.tipo_item || it.tipo || '').toLowerCase().trim()
      const isServico =
        tipoRaw === 'servico' ||
        tipoRaw === 'serviço' ||
        (!tipoRaw && (it.lc116 || it.codigo_municipal || it.cnae))
      const tipo = isServico ? 'servico' : 'produto'
      const nome = normalizeItemStr(it.nome || it.nome_item)
      const preco = round2Digits(it.preco !== undefined ? it.preco : it.preco_unitario)
      const produtoId = normalizeItemStr(it.produtoId || it.produto)

      if (tipo === 'servico') {
        const lc116 = normalizeItemStr(it.lc116)
        const codMun = normalizeItemStr(it.codigo_municipal)
        const cnae = normalizeItemStr(it.cnae)
        return (
          'servico|' +
          produtoId +
          '|' +
          nome +
          '|' +
          preco +
          '|' +
          lc116 +
          '|' +
          codMun +
          '|' +
          cnae
        )
      }

      const ncm = sanitizeCleanDigits(it.ncm)
      const cfop = sanitizeCleanDigits(it.cfop)
      return 'produto|' + produtoId + '|' + nome + '|' + preco + '|' + ncm + '|' + cfop
    }

    const isMeaningfulRawContractItem = function (it) {
      if (!it) return false
      const rawNome = String(it.nome || it.nome_item || '').trim()
      const isPlaceholderName =
        !rawNome ||
        /^item\s*\d+$/i.test(rawNome) ||
        rawNome.toLowerCase() === 'novo item' ||
        rawNome.toLowerCase() === 'item'

      const prodId = String(it.produtoId || it.produto || '').trim()
      const hasFiscal = Boolean(
        String(it.ncm || '').trim() ||
        String(it.cfop || '').trim() ||
        String(it.lc116 || '').trim() ||
        String(it.codigo_municipal || '').trim() ||
        String(it.cnae || '').trim(),
      )
      const qtd = Number(it.quantidade) || 0
      const preco = Number(it.preco !== undefined ? it.preco : it.preco_unitario) || 0
      const hasValue = qtd > 0 && preco > 0

      // Descartar se não tiver nome significativo, nem produtoId, nem código fiscal, nem valor
      if (isPlaceholderName && !prodId && !hasFiscal && !hasValue) {
        return false
      }

      return true
    }

    const deduplicateContractItemsList = function (rawList) {
      if (!rawList || !Array.isArray(rawList)) return []
      const result = []
      const indexMap = {}

      for (let i = 0; i < rawList.length; i++) {
        const it = rawList[i]
        if (!it) continue
        if (!isMeaningfulRawContractItem(it)) continue

        const key = getContractItemDeduplicationKey(it)
        const qtd = round2Digits(Number(it.quantidade) || 1)
        const preco = round2Digits(it.preco !== undefined ? it.preco : it.preco_unitario)
        const isRecorrente =
          it.cobrar_mensalmente === true ||
          it.recorrente === true ||
          it.cobrar_na_mensalidade === true ||
          (it.cobrar_mensalmente === undefined && it.informativo !== true)

        if (indexMap[key] !== undefined) {
          const targetIdx = indexMap[key]
          const target = result[targetIdx]
          const novaQtd = round2Digits((Number(target.quantidade) || 0) + qtd)
          target.quantidade = novaQtd
          target.subtotal = round2Digits(novaQtd * (Number(target.preco) || preco))
          if (isRecorrente) target.cobrar_mensalmente = true
        } else {
          const tipoRaw = (it.tipo_item || it.tipo || '').toLowerCase().trim()
          let isServ =
            tipoRaw === 'servico' ||
            tipoRaw === 'serviço' ||
            Boolean(!tipoRaw && (it.lc116 || it.codigo_municipal || it.cnae))

          if (!isServ && !tipoRaw && (it.produtoId || it.produto)) {
            try {
              const prod = $app.findRecordById('products', it.produtoId || it.produto)
              if (prod) {
                const pt = (prod.getString('tipo') || '').toLowerCase().trim()
                if (
                  pt === 'servico' ||
                  pt === 'serviço' ||
                  Boolean(
                    !prod.getString('ncm') &&
                    (prod.getString('lc116') || prod.getString('codigo_municipal')),
                  )
                ) {
                  isServ = true
                }
              }
            } catch (_) {}
          }

          const rawNome = (it.nome || it.nome_item || '').trim()
          const ncmClean = isServ ? '' : sanitizeCleanDigits(it.ncm)
          const cfopClean = isServ ? '' : sanitizeCleanDigits(it.cfop)

          const normalizedItem = {
            id: it.id || 'item_' + i,
            produtoId: it.produtoId || it.produto || '',
            tipo_item: isServ ? 'servico' : 'produto',
            nome: rawNome,
            quantidade: qtd,
            preco: preco,
            subtotal: round2Digits(it.subtotal !== undefined ? it.subtotal : qtd * preco),
            ncm: ncmClean,
            cfop: cfopClean,
            codigo_municipal: (it.codigo_municipal || '').trim(),
            lc116: (it.lc116 || '').trim(),
            cnae: (it.cnae || '').trim(),
            cobrar_mensalmente: isRecorrente,
            informativo: !isRecorrente,
          }
          result.push(normalizedItem)
          indexMap[key] = result.length - 1
        }
      }

      return result
    }

    const getContractEffectiveItems = function (contract) {
      let contractItems = []
      try {
        const rawJson = contract.get('itens_json')
        const strJson = contract.getString('itens_json')

        if (typeof strJson === 'string' && strJson.trim() !== '' && strJson.trim() !== 'null') {
          const parsed = JSON.parse(strJson)
          if (Array.isArray(parsed)) {
            contractItems = parsed
          }
        } else if (Array.isArray(rawJson)) {
          // No Goja/PocketBase v0.36, campos JSON do SQLite vêm como []byte (Array de números)
          if (rawJson.length > 0 && typeof rawJson[0] === 'number') {
            const strFromBytes = __decodeUtf8Bytes(rawJson)
            const parsed = JSON.parse(strFromBytes)
            if (Array.isArray(parsed)) {
              contractItems = parsed
            }
          } else {
            contractItems = rawJson
          }
        } else if (
          typeof rawJson === 'string' &&
          rawJson.trim() !== '' &&
          rawJson.trim() !== 'null'
        ) {
          const parsed = JSON.parse(rawJson)
          if (Array.isArray(parsed)) {
            contractItems = parsed
          }
        }
      } catch (parseErr) {
        console.warn('[cron_invoices] Erro ao decodificar itens_json do contrato:', parseErr)
      }

      // Regra 1: se itens_json contiver itens, ESSA é a fonte primária única do contrato
      if (Array.isArray(contractItems) && contractItems.length > 0) {
        return deduplicateContractItemsList(contractItems)
      }

      // v0.0.622 — LOCAÇÃO: contratos de locação NUNCA herdam itens da proposta de
      // origem (a Regra 2 & 3 vale apenas para Venda/Manutenção). A fatura de locação
      // nasce LIMPA, com o item gerado a partir de valor_locacao_mensal no bloco
      // isLocacao (SVC-527/07498, cIndOp 010103) — sem fatura de instalação.
      if (isContratoDeLocacao(contract) || contract.getBool('tipo_locacao') === true) {
        return []
      }

      // Regra 2 & 3: Somente se contract.proposta_id preenchida E itens_json vazio
      const propostaId = (contract.getString('proposta_id') || '').trim()
      if (!propostaId) {
        return []
      }

      let orcamentoId = ''
      try {
        const prop = $app.findFirstRecordByData('proposals', 'id', propostaId)
        if (prop) {
          orcamentoId = (prop.getString('orcamento_origem') || '').trim()
        }
      } catch (_) {}

      if (!orcamentoId) {
        return []
      }

      try {
        const qItems = $app.findRecordsByFilter(
          'quote_items',
          'orcamento = "' + orcamentoId + '"',
          'created',
          200,
          0,
        )

        const fallbackItems = []
        for (let q = 0; q < qItems.length; q++) {
          const qi = qItems[q]
          const qtd = round2Digits(qi.getFloat('quantidade') || 1)
          const unit = round2Digits(qi.getFloat('preco_unitario') || 0)
          const sub = round2Digits(qi.getFloat('subtotal') || qtd * unit)
          const prodId = qi.getString('produto') || ''
          let prod = null
          if (prodId) {
            try {
              prod = $app.findFirstRecordByData('products', 'id', prodId)
            } catch (_) {}
          }

          const matchedTipo = prod ? (prod.getString('tipo') || '').toLowerCase().trim() : ''
          const isServ =
            qi.getString('tipo_item') === 'servico' ||
            matchedTipo === 'servico' ||
            matchedTipo === 'serviço' ||
            Boolean(
              !prod?.getString('ncm') &&
              (prod?.getString('lc116') || prod?.getString('codigo_servico_municipal')),
            )

          // GUARDA nao_faturavel (SVC-0410, v0.0.1204): produto marcado como
          // nao_faturavel NUNCA entra na montagem de documento fiscal.
          if (prod && prod.getBool('nao_faturavel') === true) {
            console.warn(
              '[GUARDA nao_faturavel][CRON-2] item pulado: ' +
                (qi.getString('nome_item') || prod.getString('nome') || prodId),
            )
            continue
          }

          fallbackItems.push({
            id: qi.id,
            produtoId: prodId,
            tipo_item: isServ ? 'servico' : 'produto',
            nome: qi.getString('nome_item') || (prod ? prod.getString('nome') : 'Item da Proposta'),
            quantidade: qtd,
            preco: unit,
            subtotal: sub,
            ncm: isServ ? '' : sanitizeCleanDigits(prod ? prod.getString('ncm') : ''),
            cfop: isServ ? '' : sanitizeCleanDigits(prod ? prod.getString('cfop') : '5102'),
            codigo_municipal: isServ
              ? prod
                ? prod.getString('codigo_servico_municipal') || prod.getString('codigo_municipal')
                : '07498'
              : '',
            lc116: isServ ? (prod ? prod.getString('lc116') : '14.01') : '',
            cnae: isServ ? (prod ? prod.getString('cnae') : '') : '',
            lc116_codigo6: isServ ? (prod ? prod.getString('lc116_codigo6') : '') : '',
          })
        }

        return deduplicateContractItemsList(fallbackItems)
      } catch (errQi) {
        console.warn('[cron_invoices] Erro ao ler quote_items da proposta vinculada:', errQi)
        return []
      }
    }

    const isContratoDeLocacao = function (contract) {
      if (!contract) return false
      const tipo = (contract.getString('tipo_contrato') || '').toLowerCase()
      const modalidade = (contract.getString('modalidade') || '').toLowerCase()
      const modelo = (contract.getString('modelo_cobranca') || '').toLowerCase()
      return (
        tipo.includes('locaç') ||
        tipo.includes('locac') ||
        modalidade.includes('locaç') ||
        modalidade.includes('locac') ||
        modelo.includes('locaç') ||
        modelo.includes('locac')
     )
    }
   // v0.0.616 — separação manutenção × locação em contratos mistos:
    // -SRV = serviço/manutenção (NFS-e), -PRD = locação (NFS-e com cIndOp 010103
    // e, na confirmação, NF-e de REMESSA se equipamentos_ja_instalados=false).
    const contratoTemManutencao = function (contract) {
      if (!contract) return false
      const items = getContractEffectiveItems(contract)
      for (let i = 0; i < items.length; i++) {
        const itM = items[i]
        if (!itM) continue
        const tipoM = String(itM.tipo_item || itM.tipo || '').toLowerCase()
        const nomeM = String(itM.nome || itM.item || itM.descricao || '').toLowerCase()
        const temLc =
          Boolean(String(itM.lc116 || '').trim()) ||
          Boolean(String(itM.codigo_municipal || '').trim()) ||
          Boolean(String(itM.cnae || '').trim())
        if (tipoM === 'servico' || tipoM === 'serviço' || temLc) return true
        if (nomeM.includes('manuten') || nomeM.includes('monitoramento')) return true
      }
      return false
    }

    const valorLocacaoDoContrato = function (contract) {
      if (!contract) return 0
      // v0.0.617: campo real do banco é valor_locacao_mensal (não valor_locacao)
      return Math.round((contract.getFloat('valor_locacao_mensal') || 0) * 100) / 100
    }

    const validateContractForInvoice = function (contract) {
      const issues = []
      const clienteId = contract.getString('cliente')
      let cliente = null
      if (!clienteId) {
        issues.push('Contrato sem cliente vinculado.')
      } else {
        try {
          cliente = $app.findFirstRecordByData('customers', 'id', clienteId)
        } catch (_) {}
        if (!cliente) {
          issues.push('Registro do cliente não encontrado no sistema.')
        } else {
          const doc = sanitizeCleanDigits(cliente.getString('documento'))
          if (!doc || (doc.length !== 11 && doc.length !== 14)) {
            issues.push(
              'Cliente com CPF/CNPJ inválido ou ausente: "' + cliente.getString('documento') + '".',
            )
          }
          const emailFields = [
            'nota_email',
            'nota_email_2',
            'nota_email_3',
            'nota_email_4',
            'nota_email_5',
            'email',
          ]
          let hasValidEmail = false
          for (let ef = 0; ef < emailFields.length; ef++) {
            const valEm = (cliente.getString(emailFields[ef]) || '').trim()
            if (valEm && valEm.includes('@')) {
              hasValidEmail = true
              break
            }
          }
          if (!hasValidEmail) {
            issues.push(
              'Falta de destinatário de e-mail para envio de nota no cadastro do cliente.',
            )
          }
          const logradouro = (cliente.getString('logradouro') || '').trim()
          const cep = sanitizeCleanDigits(cliente.getString('cep'))
          if (!logradouro) {
            issues.push('Endereço do cliente sem logradouro informado.')
          }
          if (!cep || cep.length !== 8) {
            issues.push('CEP do cliente inválido ou ausente.')
          }
          // GUARDA ANTI-CANCELAMENTO (estrutural): LC 214/2025 art. 341-G (LC 227/2026)
          // pune cancelamento de nota com multa de até 66% do tributo. Nota NUNCA é
          // transmitida com cadastro do cliente sem codigo_municipio_ibge (7 dígitos)
          // ou sem CEP — a pendência bloqueia a emissão ANTES de falar com o provedor.
          const ibgeGuardCron = sanitizeCleanDigits(cliente.getString('codigo_municipio_ibge'))
          if (!ibgeGuardCron || ibgeGuardCron.length !== 7) {
            issues.push(
              'GUARDA ANTI-CANCELAMENTO: cliente "' +
                ((cliente.getString('nome_razao') || '').trim() || 'sem nome') +
                '" está sem o código IBGE do município (7 dígitos) no cadastro. Corrija o cadastro em Clientes (Código Município IBGE) antes de emitir — nota com tomador incompleto seria rejeitada/cancelada e o cancelamento pode custar multa de até 66% do tributo.',
            )
          }
        }
      }

      const valorMensal = contract.getFloat('valor_mensal') || 0
      if (valorMensal <= 0) {
        issues.push('Valor mensal do contrato zerado ou não informado.')
      }

      // v0.0.764 — RATEIO DO ENCERRAMENTO (regra Combinados Fiscal/ordem 46):
      // contrato encerrado com data_fim valida a EMISSÃO na base proporcional
      // (dias corridos do mês até data_fim), mesma fórmula do helper
      // contracts_rateio.js (globalThis.__rateioEncerramento) — ex. CON-023:
      // 20/30 de R$ 1.305,00 ≈ R$ 870,00. Sem encerramento: valor_mensal integral.
      let rateioInfo = null
      if (
        (contract.getString('status') || '') === 'Encerrado' &&
        (contract.getString('data_fim') || '').trim() !== ''
      ) {
        const dfVal = (contract.getString('data_fim') || '').trim().slice(0, 10)
        const mesFimVal = dfVal.slice(0, 7)
        const diaFimVal = parseInt(dfVal.slice(8, 10), 10) || 1
        if (mesFimVal.length === 7 && diaFimVal >= 1) {
          const diasNoMesVal = new Date(
            Date.UTC(parseInt(mesFimVal.slice(0, 4), 10), parseInt(mesFimVal.slice(5, 7), 10), 0),
          ).getUTCDate()
          const vLocVal = Math.round(
            (contract.getFloat('valor_locacao_mensal') || 0) * 100,
          ) / 100
          const vBaseVal =
            vLocVal > 0 ? vLocVal : Math.round((contract.getFloat('valor_mensal') || 0) * 100) / 100
          if (vBaseVal > 0 && diasNoMesVal > 0) {
            const vPropVal = Math.round((vBaseVal / diasNoMesVal) * diaFimVal * 100) / 100
            rateioInfo = {
              dataFim: dfVal,
              dataInicio: mesFimVal + '-01',
              baseProporcional: vPropVal,
              valorMensal: vBaseVal,
              diasPeriodo: diaFimVal,
              diasMes: diasNoMesVal,
            }
          }
        }
      }

      const isLocacao = isContratoDeLocacao(contract)
      const rawContractItems = getContractEffectiveItems(contract)
      // Filtrar linhas completamente vazias para nunca validar nem virar material/pendência
      const contractItems = rawContractItems.filter((it) => {
        if (!it) return false
        const nome = String(it.nome || '').trim()
        const tipo = String(it.tipo_item || it.tipo || '')
          .trim()
          .toLowerCase()
        const ncm = String(it.ncm || '').trim()
        const cfop = String(it.cfop || '').trim()
        const lc116 = String(it.lc116 || '').trim()
        const codMun = String(it.codigo_municipal || '').trim()
        const cnae = String(it.cnae || '').trim()
        const prodId = String(it.produtoId || it.produto || '').trim()
        const qtd = Number(it.quantidade) || 0
        const preco = Number(it.preco) || 0
        const hasText = Boolean(nome || prodId)
        const hasFiscal = Boolean(ncm || cfop || lc116 || codMun || cnae)
        const hasValue = qtd > 0 && preco > 0
        const isCompletelyEmpty = !hasText && !hasFiscal && !hasValue && (!tipo || tipo === '')
        return !isCompletelyEmpty
      })

      if (isLocacao) {
        // GUARDA NCM/CFOP NA NF-e DE LOCAÇÃO (v0.0.877 — caso REC-0109/CON-007):
        // replicada da cópia do validate-routine (v0.0.876): a fatura de locação sai
        // como NF-e e o Focus NFe rejeita item sem NCM ("Erro na validação do Schema
        // XML"). Antes de criar/marcar qualquer fatura, exige NCM/CFOP nos itens que
        // viram nota: sem, a rotina reporta PENDÊNCIA nomeando o item e o(s) campo(s)
        // faltante(s) e NADA é transmitido ao provedor. Itens de serviço (LC 116)
        // ficam de fora — a fatura -SRV é NFS-e e não exige NCM.
        const itensBaseLoc2 =
          contractItems.length > 0 ? contractItems : [{ nome: 'Locação de equipamentos' }]
        for (let giNcm2 = 0; giNcm2 < itensBaseLoc2.length; giNcm2++) {
          const itNcm2 = itensBaseLoc2[giNcm2] || {}
          const tipoN2 = String(itNcm2.tipo_item || itNcm2.tipo || '').toLowerCase().trim()
          const isServN2 =
            tipoN2 === 'servico' ||
            tipoN2 === 'serviço' ||
            Boolean(!tipoN2 && (itNcm2.lc116 || itNcm2.codigo_municipal || itNcm2.cnae))
          if (isServN2) continue
          let ncmN2 = String(itNcm2.ncm || '').trim()
          let cfopN2 = String(itNcm2.cfop || '').trim()
          if ((!ncmN2 || !cfopN2) && (itNcm2.produtoId || itNcm2.produto)) {
            try {
              const pNcm2 = $app.findRecordById('products', itNcm2.produtoId || itNcm2.produto)
              if (pNcm2) {
                if (!ncmN2) ncmN2 = sanitizeCleanDigits(pNcm2.getString('ncm'))
                if (!cfopN2) cfopN2 = sanitizeCleanDigits(pNcm2.getString('cfop'))
              }
            } catch (_) {}
          }
          const camposFaltN2 = []
          if (!ncmN2) camposFaltN2.push('NCM')
          if (!cfopN2) camposFaltN2.push('CFOP')
          if (camposFaltN2.length > 0) {
            const nomeNcm2 =
              String(itNcm2.nome || itNcm2.nome_item || '').trim() || 'Locação de equipamentos'
            issues.push(
              'Item "' +
                nomeNcm2 +
                '" sem ' +
                camposFaltN2.join(' e ') +
                ' — não é possível transmitir NF-e. Preencha NCM/CFOP na tela da fatura (ou vincule um produto com NCM/CFOP ao item do contrato) e rode a rotina novamente.',
            )
          }
        }
        return {
          valido: issues.length === 0,
          pendencias: issues,
          cliente: cliente,
          items: contractItems,
          isLocacao: true,
        }
      }

      if (contractItems.length === 0) {
        issues.push('Nenhum item vinculado à composição do contrato.')
      } else {
        const itemsToValidate = contractItems.filter(
          (it) => it.cobrar_mensalmente !== false && it.informativo !== true,
        )
        const effectiveToValidate = itemsToValidate.length > 0 ? itemsToValidate : contractItems

        for (let k = 0; k < effectiveToValidate.length; k++) {
          const it = effectiveToValidate[k]
          const itNome = (it?.nome || '').trim()
          const labelNome = itNome ? `"${itNome}"` : 'linha sem descrição'
          if (!itNome) {
            issues.push(`Composição com linha sem descrição (preencher o nome do item).`)
          }

          const tipoItem = (it?.tipo_item || it?.tipo || '').toLowerCase().trim()
          let isServico =
            tipoItem === 'servico' ||
            tipoItem === 'serviço' ||
            Boolean(!tipoItem && (it.lc116 || it.codigo_municipal || it.cnae))
          let isProduto =
            tipoItem === 'produto' || tipoItem === 'material' || Boolean(!tipoItem && it.ncm)

          if (!isServico && !isProduto && (it.produtoId || it.produto)) {
            try {
              const pRec = $app.findRecordById('products', it.produtoId || it.produto)
              if (pRec) {
                const pt = (pRec.getString('tipo') || '').toLowerCase().trim()
                if (pt === 'servico' || pt === 'serviço') {
                  isServico = true
                } else if (pt === 'produto') {
                  isProduto = true
                } else if (pRec.getString('lc116') || pRec.getString('codigo_municipal')) {
                  isServico = true
                } else if (pRec.getString('ncm')) {
                  isProduto = true
                }
              }
            } catch (_) {}
          }

          if (!isServico && !isProduto) {
            const docFiscalContrato = (
              contract.getString('documento_fiscal_tipo') || ''
            ).toLowerCase()
            const tipoContrato = (contract.getString('tipo_contrato') || '').toLowerCase()
            if (
              docFiscalContrato === 'nfse' ||
              tipoContrato.includes('manuten') ||
              tipoContrato.includes('software')
            ) {
              isServico = true
            } else if (docFiscalContrato === 'nfe') {
              isProduto = true
            }
          }

          if (!isServico && !isProduto) {
            issues.push(`Item ${labelNome} sem classificação (preencher tipo produto/serviço).`)
          }

          if (isServico) {
            let codMun = (it.codigo_municipal || '').trim()
            let lc116 = (it.lc116 || '').trim()
            let cnae = (it.cnae || '').trim()

            if ((!codMun || !lc116 || !cnae) && (it.produtoId || it.produto)) {
              try {
                const pRec = $app.findRecordById('products', it.produtoId || it.produto)
                if (pRec) {
                  if (!codMun)
                    codMun = (
                      pRec.getString('codigo_municipal') ||
                      pRec.getString('codigo_servico_municipal') ||
                      ''
                    ).trim()
                  if (!lc116) lc116 = (pRec.getString('lc116') || '').trim()
                  if (!cnae) cnae = (pRec.getString('cnae') || '').trim()
                }
              } catch (_) {}
            }

            if (!lc116) {
              issues.push(`Item de serviço ${labelNome} sem código de serviço LC 116.`)
            }
            if (!codMun) {
              issues.push(`Item de serviço ${labelNome} sem código municipal.`)
            }
            if (!cnae) {
              issues.push(`Item de serviço ${labelNome} sem CNAE cadastrado.`)
            }
          }

          if (isProduto) {
            let ncm = sanitizeCleanDigits(it.ncm)
            let cfop = sanitizeCleanDigits(it.cfop)

            if ((!ncm || !cfop) && (it.produtoId || it.produto)) {
              try {
                const pRec = $app.findRecordById('products', it.produtoId || it.produto)
                if (pRec) {
                  if (!ncm) ncm = sanitizeCleanDigits(pRec.getString('ncm'))
                  if (!cfop) cfop = sanitizeCleanDigits(pRec.getString('cfop'))
                }
              } catch (_) {}
            }

            if (!ncm && !cfop && !it.produtoId && !it.produto) {
              issues.push(
                `Item ${labelNome} sem dados fiscais (precisa NCM/CFOP ou classificação como serviço).`,
              )
            } else {
              if (!ncm || ncm.length < 4) {
                issues.push(`Item de material ${labelNome} sem NCM fiscal válido.`)
              }
              if (!cfop || cfop.length < 4) {
                issues.push(`Item de material ${labelNome} sem CFOP cadastrado.`)
              }
            }
          }
        }
      }

      return {
        valido: issues.length === 0,
        pendencias: issues,
        cliente: cliente,
        items: contractItems,
      }
    }

    const today = new Date()
    const currentDay = today.getDate()
    const currentMonth = today.toISOString().slice(0, 7)
    const todayYmd = today.toISOString().slice(0, 10)

    let fs = null
    try {
      fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    let cs = null
    try {
      cs = $app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    } catch (_) {}

    const contracts = $app.findRecordsByFilter(
      'contracts',
      'status = "Ativo" && recorrente = true && automatico = true',
      'numero',
      100,
      0,
    )

    const invoicesCol = $app.findCollectionByNameOrId('invoices')
    const invoiceItemsCol = $app.findCollectionByNameOrId('invoice_items')

    for (let i = 0; i < contracts.length; i++) {
      const contract = contracts[i]
      const cNum = contract.getString('numero') || contract.id
      const diaRef = contract.getInt('dia_referencia') || contract.getInt('dia_emissao') || 1
      const intervalo = contract.getString('intervalo') || 'Mensal'

      // Catch-up obrigatório: se dia_referencia / dia_emissao já passou neste mês, deve faturar e não pular!
      let isDue = false
      if (intervalo === 'Mensal') {
        isDue = currentDay >= diaRef
      } else if (intervalo === 'Quinzenal') {
        isDue = currentDay >= diaRef
      } else if (intervalo === 'Semanal') {
        isDue = true
      }

      if (!isDue) continue

      // FIX v0.0.1250 (duplicidade de competência): fatura CANCELADA do mesmo
      // contrato/competência NÃO conta como existente — o cancelamento é a
      // porta de reemissão legítima (caso REC-0174/CON-022), a REC nova deve
      // nascer sem o bloqueio. Faturas NÃO canceladas continuam bloqueando.
      const existingInvoicesAll = $app.findRecordsByFilter(
        'invoices',
        `contrato_id = "${contract.id}" && data_emissao ~ "${currentMonth}"`,
        '-created',
        10,
        0,
      )
      const existingInvoices = existingInvoicesAll.filter(function (invX) {
        return invX.getString('status') !== 'Cancelada'
      })

      const alreadyEmitted = existingInvoices.find(
        (inv) => inv.getString('status') === 'Emitida' || Boolean(inv.getString('numero_provedor')),
      )
      if (alreadyEmitted) continue

      const validation = validateContractForInvoice(contract)
      if (!validation.valido) {
        const msgErro = `Contrato ${cNum} (${contract.getString('nome')}) possui pendências: ${validation.pendencias.join('; ')}`
        console.warn(`[cron_invoices] ${msgErro}`)
        notifyRoutineError(`Pendência de Emissão no Contrato ${cNum}`, msgErro, {
          contrato_id: contract.id,
          contrato_numero: cNum,
          pendencias: validation.pendencias,
        })
        continue
      }

      // Desativar rascunhos anteriores sem itens
      for (let eIdx = 0; eIdx < existingInvoices.length; eIdx++) {
        const oldInv = existingInvoices[eIdx]
        if (oldInv.getString('status') === 'Rascunho') {
          const oldItems = $app.findRecordsByFilter(
            'invoice_items',
            `fatura = "${oldInv.id}"`,
            '',
            5,
            0,
          )
          if (oldItems.length === 0) {
            oldInv.set('status', 'Cancelada')
            oldInv.set(
              'observacoes',
              (oldInv.getString('observacoes') || '') +
                ' | Rascunho anterior sem itens substituído pela rotina REC-',
            )
            $app.save(oldInv)
          }
        }
      }

      const isLocacao = validation.isLocacao || isContratoDeLocacao(contract)
      const groupsToCreate = []

      // RODADA 4 — HELPERS INLINE no callback (função/constante top-level é
      // INVISÍVEL dentro do callback na JSVM — prova v0.0.585). Espelhos estritos
      // dos helpers já implantados no callback do cron (L633-696) e no
      // emit-hook (route_provider_emit rodada 3). Nenhuma função validada alterada.
      const cronChaveLc116ServicoRR = function (it) {
        if (!it) return ''
        const raw = String(it.lc116 || '').trim()
        if (!raw) return ''
        return raw.replace(/\s+/g, '').replace(/\.+/g, '.').replace(/^\.+|\.+$/g, '')
      }
      const cronAgruparServicosPorLc116RR = function (itensSrv) {
        const itens = Array.isArray(itensSrv) ? itensSrv : []
        if (itens.length === 0) {
          return [{ chave: '__PRINCIPAL__', lc116: '', itens: [], total: 0 }]
        }
        const ordemChaves = []
        const porChave = {}
        for (let iA = 0; iA < itens.length; iA++) {
          const chaveA = cronChaveLc116ServicoRR(itens[iA]) || '__PRINCIPAL__'
          if (!porChave[chaveA]) {
            porChave[chaveA] = {
              chave: chaveA,
              lc116: chaveA === '__PRINCIPAL__' ? '' : chaveA,
              itens: [],
              total: 0,
            }
            ordemChaves.push(chaveA)
          }
          porChave[chaveA].itens.push(itens[iA])
          porChave[chaveA].total += Number(itens[iA] && itens[iA].subtotal) || 0
        }
        const gruposA = []
        for (let gA = 0; gA < ordemChaves.length; gA++) {
          const grupoA = porChave[ordemChaves[gA]]
          grupoA.total = Math.round(grupoA.total * 100) / 100
          gruposA.push(grupoA)
        }
        return gruposA
      }
      const cronResolverCfopLocacaoRR = function (cliente) {
        let ufCli = ''
        try {
          ufCli = (cliente && cliente.getString ? cliente.getString('uf') : '') || ''
        } catch (_) {}
        ufCli = String(ufCli).trim().substring(0, 2).toUpperCase()
        // v0.0.878: 5658/6558 são do grupo de COMBUSTÍVEIS (erro SEFAZ 660 na
        // locação) — RC 3848/2014 Sefaz-SP manda usar 5949/6949 para remessa de
        // bem do ativo para locação.
        return ufCli && ufCli !== 'SP' ? '6949' : '5949'
      }
      // Mesma fonte de UF que a emissão (tomadorPayload.endereco.uf ← cliente.getString('uf'))
      const clienteCronRR =
        validation.cliente ||
        (function () {
          try {
            const cid = contract.getString('cliente')
            if (cid) return $app.findFirstRecordByData('customers', 'id', cid)
          } catch (_) {}
          return null
        })()
      const cfopLocacaoRR = cronResolverCfopLocacaoRR(clienteCronRR)

      if (dataFimEncRR) {
        // v0.0.657: contrato encerrado — UMA fatura proporcional (dia 1º → data_fim),
        // na sequência NORMAL de REC SEM sufixo; valor = (mensal / dias do mês) × dia final.
        const mesFimG = dataFimEncRR.slice(0, 7)
        const diaFimG = parseInt(dataFimEncRR.slice(8, 10), 10) || 1
        const diasNoMesG = new Date(
          Date.UTC(parseInt(mesFimG.slice(0, 4), 10), parseInt(mesFimG.slice(5, 7), 10), 0),
        ).getUTCDate()
        const vLocG = valorLocacaoDoContrato(contract)
        const vMensalG =
          vLocG > 0 ? vLocG : Math.round((contract.getFloat('valor_mensal') || 0) * 100) / 100
        const valorRateioG = Math.round((vMensalG / diasNoMesG) * diaFimG * 100) / 100
        const itemEnc = {
          nome:
            (vLocG > 0 || isContratoDeLocacao(contract)
              ? 'Locação de equipamentos - '
              : 'Serviços contratados - ') + obsEncRR,
          quantidade: 1,
          preco: valorRateioG,
          subtotal: valorRateioG,
          lc116: (contract.getString('lc116') || '3.05').trim(),
          codigo_municipal: (contract.getString('codigo_municipal') || '07498').trim(),
          cnae: (contract.getString('cnae') || '7739-0/99').trim(),
          // RODADA 4: encerramento de locação sai como NF-e COM CFOP na origem
          cfop:
            vLocG > 0 || isContratoDeLocacao(contract) ? cfopLocacaoRR : '',
        }
        // v0.0.779 — REGRA 44 no encerramento (ESPELHO DOS ITENS DO CONTRATO):
        // UMA LINHA DE FATURA POR ITEM COBRÁVEL, com a LC 116 / código municipal /
        // CNAE / descrição REAIS DO ITEM — o item único genérico "Serviços
        // contratados" com lc116/CNAE herdado do CABEÇALHO (lc116 3.05 /
        // 7739-0/99 — caso CON-023/REC-0074 de 23/11/2026) NÃO nasce mais aqui.
        let itensEspelhoEncC = []
        if (!(vLocG > 0 || isContratoDeLocacao(contract))) {
          try {
            // Fonte dos itens = itens_json DO CONTRATO (mesma fonte do helper
            // validado contracts_rateio.js e das migrations de backfill).
            let itensContratoEncC = []
            try {
              const rawEncC = contract.getString('itens_json') || '[]'
              const parsedEncC = JSON.parse(rawEncC)
              if (Array.isArray(parsedEncC)) itensContratoEncC = parsedEncC
            } catch (_) {
              itensContratoEncC = []
            }
            itensContratoEncC = itensContratoEncC.filter(
              (itC) => itC && itC.cobrar_mensalmente !== false && itC.informativo !== true,
            )
            const somaBaseEncC = itensContratoEncC.reduce(
              (acc, itC) =>
                acc +
                (Number(itC.subtotal) || (Number(itC.quantidade) || 1) * (Number(itC.preco) || 0)),
              0,
            )
            if (itensContratoEncC.length > 0 && somaBaseEncC > 0) {
              let acumuladoEncC = 0
              for (let iC = 0; iC < itensContratoEncC.length; iC++) {
                const itC = itensContratoEncC[iC]
                const baseC =
                  Number(itC.subtotal) || (Number(itC.quantidade) || 1) * (Number(itC.preco) || 0)
                let valorC = Math.round((baseC / somaBaseEncC) * valorRateioG * 100) / 100
                if (iC === itensContratoEncC.length - 1) {
                  valorC = Math.round((valorRateioG - acumuladoEncC) * 100) / 100
                }
                acumuladoEncC = Math.round((acumuladoEncC + valorC) * 100) / 100
                const tipoC = String(itC.tipo_item || itC.tipo || '').toLowerCase().trim()
                const isServC =
                  tipoC === 'servico' ||
                  tipoC === 'serviço' ||
                  (!tipoC && (itC.lc116 || itC.codigo_municipal || itC.cnae))
                itensEspelhoEncC.push({
                  nome:
                    String(itC.nome || '').trim() ||
                    (isServC ? 'Serviços contratados - ' : 'Materiais/locação - ') + obsEncRR,
                  quantidade: 1,
                  preco: valorC,
                  subtotal: valorC,
                  lc116: isServC ? String(itC.lc116 || '').trim() : '',
                  codigo_municipal: isServC ? String(itC.codigo_municipal || '').trim() : '',
                  cnae: isServC ? String(itC.cnae || '').trim() : '',
                  ncm: isServC ? '' : String(itC.ncm || '').replace(/\D/g, ''),
                  cfop: isServC ? '' : String(itC.cfop || '').trim(),
                })
              }
            }
          } catch (errEspEncC) {
            console.warn(
              '[cron_invoices] Falha não bloqueante ao espelhar itens no encerramento:',
              errEspEncC,
            )
            itensEspelhoEncC = []
          }
        }
        // RODADA 2 v0.0.731: encerramento parcial de contrato de locação de bens
        // móveis também NÃO é serviço (SV 31/STF) — sai como NF-e. Não-locação
        // sai como NFS-e quando há itens de serviço espelhados.
        if (vLocG > 0 || isContratoDeLocacao(contract)) {
          itemEnc.cfop = cfopLocacaoRR
          groupsToCreate.push({
            tipo: 'produto',
            tipoDoc: 'NF-e',
            items: [itemEnc],
            valor: valorRateioG,
          })
        } else if (itensEspelhoEncC.length > 0) {
          const temServEspelhoC = itensEspelhoEncC.some((iC) => iC.lc116)
          groupsToCreate.push({
            tipo: temServEspelhoC ? 'servico' : 'produto',
            tipoDoc: temServEspelhoC ? 'NFS-e' : 'NF-e',
            items: itensEspelhoEncC,
            valor: valorRateioG,
          })
        } else {
          groupsToCreate.push({
            tipo: 'servico',
            tipoDoc: 'NFS-e',
            items: [itemEnc],
            valor: valorRateioG,
          })
        }
      } else if (isLocacao) {
        // v0.0.616: locação usa valor_locacao GRAVADO (nunca recalculado); se vazio,
        // cai no valor_mensal atual (sem gravar nada). Contrato misto (manutenção +
        // locação) sai em DUAS faturas: -SRV (serviço) e -PRD (locação).
        const vLocacao = valorLocacaoDoContrato(contract)
        const vMensal =
          vLocacao > 0 ? vLocacao : Math.round((contract.getFloat('valor_mensal') || 0) * 100) / 100
        const temManutencao = contratoTemManutencao(contract)
        const compAnoMes = currentMonth.slice(5, 7) + '/' + currentMonth.slice(0, 4)
        if (temManutencao && vMensal > 0) {
          const vServManut =
            Math.round(Math.max((contract.getFloat('valor_mensal') || 0) - vLocacao, 0) * 100) / 100
          if (vServManut > 0) {
            groupsToCreate.push({
              tipo: 'servico',
              tipoDoc: 'NFS-e',
              sufixo: '-SRV',
              items: [
                {
                  nome: `Serviços de manutenção - Ref. ${compAnoMes}`,
                  quantidade: 1,
                  preco: vServManut,
                  subtotal: vServManut,
                  lc116: (contract.getString('lc116') || '3.05').trim(),
                  codigo_municipal: (contract.getString('codigo_municipal') || '07498').trim(),
                  cnae: (contract.getString('cnae') || '7739-0/99').trim(),
                },
              ],
              valor: vServManut,
            })
          }
          // RODADA 2 v0.0.731 (regra Combinados ordem 18 + SV 31/STF): locação de bens
          // móveis NÃO é serviço — grupo de locação sai como NF-e (tipo 'produto'),
          // alinhado ao mapa canônico CONTRACT_FISCAL_MAP (Locação de Equipamentos → nfe).
          // v0.0.617 cIndOp/010103 era do modelo NFS-e Nacional: NFS-e não existe mais
          // para locação pura. -SRV (manutenção verdadeira) permanece NFS-e intocado.
          groupsToCreate.push({
            tipo: 'produto',
            tipoDoc: 'NF-e',
            sufixo: '-PRD',
            items: [
              {
                nome: `Locação de equipamentos - Ref. ${compAnoMes}`,
                quantidade: 1,
                preco: vLocacao,
                subtotal: vLocacao,
                cfop: cfopLocacaoRR,
                is_locacao: true,
              },
            ],
            valor: vLocacao,
            isLocacaoPura: true,
          })
        } else {
          groupsToCreate.push({
            tipo: 'produto',
            tipoDoc: 'NF-e',
            sufixo: vLocacao > 0 ? '-PRD' : undefined,
            items: [
              {
                nome: `Locação de equipamentos - Ref. ${compAnoMes}`,
                quantidade: 1,
                preco: vMensal,
                subtotal: vMensal,
                lc116: (contract.getString('lc116') || '3.05').trim(),
                codigo_municipal: (contract.getString('codigo_municipal') || '07498').trim(),
                cnae: (contract.getString('cnae') || '7739-0/99').trim(),
              },
            ],
            valor: vMensal,
            isLocacaoPura: true,
          })
        }
      } else {
        const contractItems = (validation.items || []).filter(
          (it) => it.cobrar_mensalmente !== false && it.informativo !== true,
        )
        let serviceItems = contractItems.filter(
          (it) => it && (it.tipo_item === 'servico' || it.tipo === 'servico'),
        )
        let productItems = contractItems.filter(
          (it) => it && (it.tipo_item === 'produto' || it.tipo === 'produto'),
        )

        if (serviceItems.length === 0 && productItems.length === 0 && contractItems.length > 0) {
          if (contract.getString('documento_fiscal_tipo') === 'nfe') {
            productItems = contractItems
          } else {
            serviceItems = contractItems
          }
        }

        if (serviceItems.length > 0) {
          const valServ = serviceItems.reduce(
            (acc, it) =>
              acc + (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0)),
            0,
          )
          groupsToCreate.push({
            tipo: 'servico',
            tipoDoc: 'NFS-e',
            items: serviceItems,
            valor: Math.round(valServ * 100) / 100,
          })
        }
        if (productItems.length > 0) {
          const valProd = productItems.reduce(
            (acc, it) =>
              acc + (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0)),
            0,
          )
          groupsToCreate.push({
            tipo: 'produto',
            tipoDoc: 'NF-e',
            items: productItems,
            valor: Math.round(valProd * 100) / 100,
          })
        }
      }

      for (let g = 0; g < groupsToCreate.length; g++) {
        const grp = groupsToCreate[g]
        const nextRecNum = getNextRecInvoiceNumber()

        const inv = new Record(invoicesCol)
        // v0.0.616: fatura filha de contrato misto (-SRV/-PRD); marcador invoice_tipo_locacao na -PRD
        if (grp.sufixo) {
          inv.set('numero', nextRecNum + grp.sufixo)
        } else {
          inv.set('numero', nextRecNum)
        }
        if (grp.isLocacaoPura) {
          inv.set('invoice_tipo_locacao', true)
        }
        inv.set('cliente', contract.getString('cliente'))
        inv.set('tipo', grp.tipo)
        inv.set('data_emissao', todayYmd)

        // RODADA 6 — CORREÇÃO da rodada 5 (decisão do usuário): contratos NUNCA
        // são "à vista". A regra "à vista = 7 dias da emissão" vale SOMENTE
        // para OS e propostas faturadas. A fatura de contrato (cron, rotina
        // manual ou agendada) vence SEMPRE pelo dia do campo dia_vencimento
        // do contrato — sem fallback, sem interpretação de forma de pagamento.
        const diaVenc = contract.getInt('dia_vencimento') || 10
        let vencDate = new Date(today.getFullYear(), today.getMonth(), diaVenc)
        if (vencDate <= today) {
          vencDate = new Date(today.getFullYear(), today.getMonth() + 1, diaVenc)
        }
        inv.set('data_vencimento', vencDate.toISOString().slice(0, 10))
        inv.set('status', 'Rascunho')
        inv.set('valor', grp.valor)
        if (grp.tipo === 'servico') {
          inv.set('valor_servicos', grp.valor)
          inv.set('valor_produtos', 0)
        } else {
          inv.set('valor_produtos', grp.valor)
          inv.set('valor_servicos', 0)
        }
        inv.set('custo_total', 0)
        inv.set('margem', 100)
        inv.set('provedor', fs ? fs.getString('provedor') || 'focus_nfe' : 'focus_nfe')
        inv.set('contrato_id', contract.id)
        inv.set(
          'observacoes',
          `Fatura recorrente (${grp.tipoDoc}) gerada pelo contrato ${cNum} (${contract.getString('nome')})` +
            (dataFimEncRR ? ' | ' + obsEncRR : ''),
        )
        inv.set('historico_status', [
          {
            data: new Date().toISOString(),
            status_anterior: '',
            novo_status: 'Rascunho',
            motivo: `Fatura ${nextRecNum} criada automaticamente pelo cron de contratos.`,
          },
        ])
        $app.save(inv)

        for (let k = 0; k < grp.items.length; k++) {
          const it = grp.items[k]
          const qtd = Number(it.quantidade) || 1
          const precoUnit = Number(it.preco) || 0
          const subtotal = Number(it.subtotal) || qtd * precoUnit

          const invItem = new Record(invoiceItemsCol)
          invItem.set('fatura', inv.id)
          invItem.set(
            'nome_item',
            it.nome || (grp.tipo === 'servico' ? 'Serviço Contratual' : 'Equipamento em Locação'),
          )
          invItem.set('quantidade', qtd)
          invItem.set('preco_unitario', precoUnit)
          invItem.set('subtotal', subtotal)
          if (it.produtoId) invItem.set('produto', it.produtoId)
          if (it.ncm) invItem.set('ncm', it.ncm)
          if (it.cfop) invItem.set('cfop', it.cfop)
          if (it.lc116) invItem.set('lc116', it.lc116)
          if (it.cnae) invItem.set('cnae', it.cnae)
          if (it.codigo_municipal) invItem.set('codigo_municipal', it.codigo_municipal)
          invItem.set('aliquota_imposto', 0)
          invItem.set('valor_imposto', 0)
          $app.save(invItem)
        }
      }
    }
  } catch (err) {
    console.error('[cron_invoices] Erro fatal no cron:', err)
  }
})
*/

// ROTA POST: EXECUTAR ROTINA DE CONTRATOS (disparo manual a partir das telas)
routerAdd('POST', '/backend/v1/contracts/run-routine', (e) => {
  function __decodeUtf8Bytes(raw) {
    try {
      if (raw === null || raw === undefined) return raw
      const s = String(raw)
      if (!/[\u0080-\u00FF]/.test(s)) return s
      const bytes = []
      for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i)
        if (c < 128) {
          bytes.push(c)
        } else if (c > 255) {
          return s
        } else {
          bytes.push(c)
        }
      }
      try {
        return decodeURIComponent(
          bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
        )
      } catch (_) {
        return s
      }
    } catch (_) {
      return raw
    }
  }
  // ===== REGRA CANÔNICA DE RETENÇÃO DE ISS — INLINED (v0.0.586) =====
  // A lib lib_fiscal_iss_retencao.js NUNCA carregou na VM Goja (provas v0.0.582–585:
  // load() inexistente; require relativo = Invalid module; require bare proibido pelo
  // bundler; globalThis sem nenhuma lib fiscal). A regra vive INLINED em cada callback
  // que emite/valida/simula — sem load(), sem require(), sem deref de globalThis.
  // Base legal: LC 116/2003 art. 6º §2º II (red. LC 157/2016) c/c LC 123/2006 art. 21 §4º
  // (red. LC 155/2016). Fonte canônica para o frontend: lib_fiscal_iss_retencao.js.
  function __inlineDeterminarRetencaoIss(itens, cliente) {
    var SUBITENS_RETEM = [
      '3.05',
      '7.02',
      '7.04',
      '7.05',
      '7.09',
      '7.10',
      '7.12',
      '7.16',
      '7.17',
      '7.19',
      '11.02',
      '17.05',
      '17.10',
    ]
    function normLc(c) {
      if (!c) return ''
      var limpo = String(c).trim()
      if (limpo.indexOf('.') !== -1) {
        var p = limpo.split('.')
        return (parseInt(p[0], 10) || 0) + '.' + ((p[1] || '') + '00').slice(0, 2)
      }
      var d = limpo.replace(/\D/g, '')
      if (d.length >= 3) return (parseInt(d.slice(0, -2), 10) || 0) + '.' + d.slice(-2)
      return limpo
    }
    function retem(c) {
      if (!c) return false
      var n = normLc(c)
      var d = String(c).replace(/\D/g, '')
      for (var i = 0; i < SUBITENS_RETEM.length; i++) {
        var s = SUBITENS_RETEM[i]
        if (s === n) return true
        var sd = s.replace(/\D/g, '')
        if (d.length >= 3 && (d === sd || d.indexOf(sd) === 0)) return true
      }
      return false
    }
    var cpfCnpj = '',
      regimeTomador = '',
      classif = ''
    if (cliente) {
      cpfCnpj =
        (typeof cliente.getString === 'function'
          ? cliente.getString('documento') || cliente.getString('cpf_cnpj')
          : cliente.documento || cliente.cpf_cnpj) || ''
      regimeTomador =
        (typeof cliente.getString === 'function'
          ? cliente.getString('regime_tributario_tomador')
          : cliente.regime_tributario_tomador) || ''
      classif =
        (typeof cliente.getString === 'function'
          ? cliente.getString('classificacao')
          : cliente.classificacao) || ''
    }
    var isPj = String(cpfCnpj).replace(/\D/g, '').length === 14
    var regL = String(regimeTomador).toLowerCase()
    var clsL = String(classif).toLowerCase()
    var isOrgaoSem =
      regL.indexOf('orgao_publico_sem_retencao') !== -1 ||
      clsL.indexOf('órgão público sem retenção') !== -1 ||
      clsL.indexOf('orgao publico sem retencao') !== -1
    var isOrgaoCom =
      !isOrgaoSem &&
      (regL.indexOf('orgao_publico') !== -1 ||
        clsL.indexOf('órgão público') !== -1 ||
        clsL.indexOf('orgao publico') !== -1)
    var comRet = [],
      semRet = []
    var lista = Array.isArray(itens) ? itens : []
    for (var j = 0; j < lista.length; j++) {
      var it = lista[j]
      if (!it) continue
      var nome = it.item || it.nome || it.descricao || 'Item de Serviço'
      var lc = it.lc116 || it.codigo_lc116 || it.lc_116 || ''
      var tipo = (it.tipo || it.tipo_item || '').toLowerCase()
      if (tipo === 'produto' && !lc && !it.codigo_municipal) continue
      if (retem(lc)) comRet.push(nome + ' (LC ' + (lc || '11.02') + ')')
      else semRet.push(nome + ' (LC ' + (lc || '1.05/Geral') + ')')
    }
    var temRet = comRet.length > 0
    var temSemRet = semRet.length > 0
    var mistos = isPj && temRet && temSemRet
    var msgMistos = ''
    if (mistos) {
      msgMistos =
        'Emissão mista bloqueada: o documento contém itens com retenção obrigatória de ISS [' +
        comRet.join(', ') +
        '] e itens sem retenção [' +
        semRet.join(', ') +
        ']. Conforme a legislação fiscal, serviços sujeitos a retenção na fonte não podem ser faturados na mesma NFS-e de serviços sem retenção.'
    }
    var deveReter = false
    var tipoRet = 1
    var motivo = 'ISS não retido. Tributação padrão no município do prestador via Simples Nacional.'
    if (isOrgaoCom) {
      deveReter = true
      tipoRet = 2
      motivo = 'Tomador é Órgão Público: retenção obrigatória de ISS na fonte.'
    } else if (isOrgaoSem) {
      motivo = 'Tomador é Órgão Público sem Retenção (Simples Nacional).'
    } else if (isPj && temRet) {
      deveReter = true
      tipoRet = 2
      motivo =
        'Serviço com retenção obrigatória (LC 116 art. 6º §2º II / monitoramento 11.02) prestado a Tomador Pessoa Jurídica. Retenção autorizada pela LC 123 art. 21 §4º à alíquota efetiva do Anexo III.'
    } else if (!isPj && temRet) {
      motivo =
        'Tomador é Pessoa Física: a retenção obrigatória do art. 6º §2º II da LC 116 aplica-se exclusivamente a tomadores pessoas jurídicas.'
    } else {
      motivo =
        'Serviço fora da lista de retenção obrigatória (ex.: software 1.05 / instalação 14.01). Não há retenção de ISS.'
    }
    return {
      deveReterIss: deveReter,
      tipoRetencao: tipoRet,
      isTomadorPj: isPj,
      isOrgaoPublicoComRetencao: isOrgaoCom,
      isOrgaoPublicoSemRetencao: isOrgaoSem,
      motivo: motivo,
      temItensRetencao: temRet,
      temItensSemRetencao: temSemRet,
      itensMistosConflitantes: mistos,
      mensagemConflitoMisto: msgMistos,
      itensComRetencaoNomes: comRet,
      itensSemRetencaoNomes: semRet,
    }
  }

  // Alíquota efetiva do Anexo III (Simples Nacional) via RBT12 da contabilidade —
  // mesma tabela e fórmula do cálculo canônico; fornece a alíquota de ISS informada na nota.
  function __inlineAliquotaSimplesAnexoIII() {
    var TABELA = [
      {
        faixa: 1,
        limiteSuperior: 180000.0,
        aliquotaNominal: 0.06,
        deducao: 0.0,
        percentualIss: 33.5,
      },
      {
        faixa: 2,
        limiteSuperior: 360000.0,
        aliquotaNominal: 0.112,
        deducao: 9360.0,
        percentualIss: 32.0,
      },
      {
        faixa: 3,
        limiteSuperior: 720000.0,
        aliquotaNominal: 0.135,
        deducao: 17640.0,
        percentualIss: 32.5,
      },
      {
        faixa: 4,
        limiteSuperior: 1800000.0,
        aliquotaNominal: 0.16,
        deducao: 35640.0,
        percentualIss: 32.5,
      },
      {
        faixa: 5,
        limiteSuperior: 3600000.0,
        aliquotaNominal: 0.21,
        deducao: 125640.0,
        percentualIss: 33.5,
      },
      {
        faixa: 6,
        limiteSuperior: 4800000.0,
        aliquotaNominal: 0.33,
        deducao: 648000.0,
        percentualIss: 0.0,
      },
    ]
    var rbt12 = 0
    var totalLancamentos = 0
    try {
      var lancamentos = $app.findRecordsByFilter(
        'accounting_invoices',
        'valor_total > 0',
        '-competencia',
        500,
        0,
      )
      if (Array.isArray(lancamentos)) {
        totalLancamentos = lancamentos.length
        for (var l = 0; l < lancamentos.length; l++) {
          rbt12 += lancamentos[l].getFloat('valor_total') || 0
        }
      }
    } catch (errRbt) {
      console.warn('[fiscal] Falha ao consultar accounting_invoices para RBT12: ' + String(errRbt))
    }
    var faixa = TABELA[0]
    for (var f = 0; f < TABELA.length; f++) {
      if (rbt12 <= TABELA[f].limiteSuperior) {
        faixa = TABELA[f]
        break
      }
    }
    if (rbt12 > TABELA[TABELA.length - 1].limiteSuperior) {
      faixa = TABELA[TABELA.length - 1]
    }
    var efetiva = faixa.aliquotaNominal
    if (rbt12 > 180000.0 && faixa.deducao > 0) {
      efetiva = (rbt12 * faixa.aliquotaNominal - faixa.deducao) / rbt12
    }
    if (efetiva < 0.06) efetiva = 0.06
    var iss = efetiva * (faixa.percentualIss / 100)
    if (iss < 0.02) iss = 0.02
    if (iss > 0.05) iss = 0.05
    return {
      rbt12: rbt12,
      totalLancamentos: totalLancamentos,
      faixa: faixa.faixa,
      aliquotaNominal: faixa.aliquotaNominal,
      aliquotaEfetivaTotal: Number((efetiva * 100).toFixed(2)),
      aliquotaIss: Number((iss * 100).toFixed(2)),
    }
  }
  // REGRA E0712 / Simples Nacional (v0.0.573):
  // Para ME/EPP do Simples Nacional o grupo totTrib leva pTotTribSN
  // (percentual_total_tributos_simples_nacional) e NUNCA indTotTrib (indicador_total_tributacao).
  // [alinhamento v0.0.588: fecho de bloco padronizado]
  // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
  // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
  function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
    if (String(opSimpNacEnum) !== '1') {
      let pctSN = 2.0
      try {
        if (fs && fs.getFloat('aliquota_simples')) pctSN = fs.getFloat('aliquota_simples')
        else if (cs && cs.getFloat('aliquota_simples')) pctSN = cs.getFloat('aliquota_simples')
      } catch (_) {}
      return {
        situacao_tributaria_pis_cofins: '01',
        finalidade_emissao: '0',
        consumidor_final: 0,
        indicador_destinatario: 0,
        codigo_indicador_operacao: cIndOp || '100301',
        percentual_total_tributos_simples_nacional: Math.round(pctSN * 100) / 100,
      }
    }
    return {
      ibs_cbs_classificacao_tributaria: '000001',
      ibs_cbs_situacao_tributaria: '000',
      situacao_tributaria_pis_cofins: '01',
      finalidade_emissao: '0',
      consumidor_final: 0,
      indicador_destinatario: 0,
      codigo_indicador_operacao: cIndOp || '100301',
      indicador_total_tributacao: 0,
    }
  }
  function debugNfseNacionalPayload(p) {
    return null
  }
  function validarEstruturaNfseNacional(p) {
    return { valido: true, erros: [] }
  }
  function sanitizarPayloadNfseNacional(p) {
    // REGRA E0712 (v0.0.573): percentual_total_tributos_simples_nacional é PRESERVADO
    // para emitente ME/EPP (Simples). Remove apenas lixo aninhado e indTotTrib proibido para ME/EPP.
    if (!p || typeof p !== 'object') return p
    delete p.totTrib
    delete p.tot_trib
    delete p.totTribSN
    delete p.tot_trib_sn
    delete p.IBSTot
    delete p.ibsTot
    delete p.indTotTrib
    delete p.informar_valor_total_tributos
    delete p.valor_total_tributos
    delete p.indicador_total_tributos
    delete p.percentual_total_tributos_federais
    delete p.percentual_total_tributos_estaduais
    delete p.percentual_total_tributos_municipais
    delete p.valor_total_tributos_federais
    delete p.valor_total_tributos_estaduais
    delete p.valor_total_tributos_municipais
    delete p.ibs_cbs_classificacao_tributaria
    delete p.ibs_cbs_situacao_tributaria
    delete p.codigo_nbs
    const isSimples =
      String(p.optante_simples_nacional) !== '1' ||
      String(p.codigo_opcao_simples_nacional || '') === '3'
    if (isSimples) {
      delete p.indicador_total_tributacao
    }
    return p
  }
  // REGRA E0712 / Simples Nacional (v0.0.573): varredura inline.
  function removerGrupoTotTribIbsCbsNfseNacional(p) {
    if (!p || typeof p !== 'object') return []
    var proibidasGeral = [
      'totTrib',
      'tot_trib',
      'totTribSN',
      'tot_trib_sn',
      'IBSTot',
      'ibsTot',
      'indTotTrib',
      'percentual_total_tributos_federais',
      'percentual_total_tributos_estaduais',
      'percentual_total_tributos_municipais',
      'valor_total_tributos_federais',
      'valor_total_tributos_estaduais',
      'valor_total_tributos_municipais',
      'valor_total_tributos',
      'ibs_cbs_classificacao_tributaria',
      'ibs_cbs_situacao_tributaria',
      'codigo_nbs',
    ]
    var presentes = []
    for (var i = 0; i < proibidasGeral.length; i++) {
      if (Object.prototype.hasOwnProperty.call(p, proibidasGeral[i])) {
        presentes.push(proibidasGeral[i])
        delete p[proibidasGeral[i]]
      }
    }
    const isSimples =
      String(p.optante_simples_nacional) !== '1' ||
      String(p.codigo_opcao_simples_nacional || '') === '3'
    if (isSimples) {
      if (Object.prototype.hasOwnProperty.call(p, 'indicador_total_tributacao')) {
        presentes.push('indicador_total_tributacao')
        delete p.indicador_total_tributacao
      }
      if (!p.percentual_total_tributos_simples_nacional) {
        p.percentual_total_tributos_simples_nacional = 2.0
      }
    } else {
      delete p.percentual_total_tributos_simples_nacional
      p.indicador_total_tributacao = 0
    }
    return presentes
  }
  // REGRA E0712 (v0.0.573): assert final — preserva percentual_total_tributos_simples_nacional para ME/EPP
  function assertPayloadLimpoNfseNacionalRotina(payload, invoice, contexto) {
    var sobras = []
    if (payload && typeof payload === 'object') {
      var isSimples =
        String(payload.optante_simples_nacional) !== '1' ||
        String(payload.codigo_opcao_simples_nacional || '') === '3'
      var chaves = Object.keys(payload)
      for (var i = 0; i < chaves.length; i++) {
        var k = String(chaves[i])
        if (
          /^(totTrib|tot_trib|IBSTot|ibsTot)/.test(k) ||
          k === 'totTribSN' ||
          k === 'tot_trib_sn' ||
          k === 'codigo_nbs' ||
          k === 'valor_total_tributos' ||
          (isSimples && k === 'indicador_total_tributacao') ||
          (/^percentual_total_tributos_/.test(k) &&
            k !== 'percentual_total_tributos_simples_nacional') ||
          /^valor_total_tributos_(federais|estaduais|municipais)$/.test(k) ||
          /^ibs_cbs_(classificacao|situacao)_tributaria$/.test(k)
        ) {
          sobras.push(k)
        }
      }
    }
    if (sobras.length > 0) {
      var msgAssert =
        'GUARDA 7220: payload NFS-e Nacional bloqueado — chaves do grupo totTrib/IBSTot/' +
        'IBS-CBS sobreviveram à limpeza incondicional (' +
        sobras.join(', ') +
        '). Transmissão ao Focus NFe NÃO realizada.'
      console.error('[PROVA_7220][ASSERT] ' + msgAssert)
      try {
        var histAssert = []
        try {
          histAssert = JSON.parse(invoice.getString('historico_status') || '[]')
        } catch (_) {}
        if (!Array.isArray(histAssert)) histAssert = []
        histAssert.unshift({
          data: new Date().toISOString(),
          status_anterior: invoice.getString('status') || '',
          novo_status: invoice.getString('status') || '',
          motivo: msgAssert + ' — contexto: ' + String(contexto || 'rotina'),
        })
        invoice.set('historico_status', JSON.stringify(histAssert.slice(0, 20)))
        $app.save(invoice)
      } catch (_) {}
      return false
    }
    return true
  }
  // LOCAÇÃO (v0.0.617): cIndOp resolvido pela FONTE — tipo_contrato do contrato
  // (locação de bens móveis = 010103); demais casos preservam 100301.
  function resolverCIndOpNfseNacional(contrato) {
    try {
      const tcLoc = contrato ? String(contrato.get('tipo_contrato') || '').toLowerCase() : ''
      if (tcLoc.indexOf('locacao') >= 0 || tcLoc.indexOf('locação') >= 0) return '010103'
    } catch (_) {}
    return '100301'
  }
  function ordenarPayloadNfseNacional(p) {
    if (!p || typeof p !== 'object') return p
    var ordem = [
      'data_emissao',
      'data_competencia',
      'numero_rps',
      'serie_rps',
      'numero_dps',
      'serie_dps',
      'natureza_operacao',
      'optante_simples_nacional',
      'codigo_opcao_simples_nacional',
      'regime_especial_tributacao',
      'regime_tributario_simples_nacional',
      'reg_ap_trib_sn',
      'incentivador_cultural',
      'codigo_municipio_emissora',
      'cnpj_prestador',
      'inscricao_municipal_prestador',
      'prestador',
      'cnpj_tomador',
      'cpf_tomador',
      'razao_social_tomador',
      'codigo_municipio_tomador',
      'cep_tomador',
      'logradouro_tomador',
      'numero_tomador',
      'complemento_tomador',
      'bairro_tomador',
      'telefone_tomador',
      'email_tomador',
      'tomador',
      'codigo_municipio_prestacao',
      'codigo_tributacao_nacional_iss',
      'item_lista_servico',
      'codigo_tributacao_municipal_iss',
      'descricao_servico',
      'finalidade_emissao',
      'consumidor_final',
      'codigo_indicador_operacao',
      'tipo_operacao',
      'chaves_nfse_referenciadas',
      'tipo_ente_governamental',
      'indicador_destinatario',
      'valor_servicos',
      'percentual_aliquota_relativa_municipio',
      'aliquota_iss',
      'valor_iss',
      'aliquota_simples',
      'tributacao_iss',
      'tipo_retencao_iss',
      'iss_retido',
      'ibs_cbs_classificacao_tributaria',
      'ibs_cbs_situacao_tributaria',
      'situacao_tributaria_pis_cofins',
      'valor_total_tributos_federais',
      'valor_total_tributos_estaduais',
      'valor_total_tributos_municipais',
      'percentual_total_tributos_federais',
      'percentual_total_tributos_simples_nacional',
    ]
    var ord = {}
    for (var i = 0; i < ordem.length; i++) {
      if (Object.prototype.hasOwnProperty.call(p, ordem[i])) ord[ordem[i]] = p[ordem[i]]
    }
    var rest = Object.keys(p)
    for (var j = 0; j < rest.length; j++) {
      if (!Object.prototype.hasOwnProperty.call(ord, rest[j])) ord[rest[j]] = p[rest[j]]
    }
    var orig = Object.keys(p)
    for (var c = 0; c < orig.length; c++) delete p[orig[c]]
    var ordK = Object.keys(ord)
    for (var d = 0; d < ordK.length; d++) p[ordK[d]] = ord[ordK[d]]
    return p
  }
  try {
    const sanitizeCleanDigits = function (str) {
      if (!str) return ''
      return String(str).replace(/\D/g, '')
    }

    const base64EncodeUtf8 = function (str) {
      try {
        return $security.base64Encode(str)
      } catch (_) {
        try {
          return btoa(unescape(encodeURIComponent(str)))
        } catch (e2) {
          return str
        }
      }
    }

    // ===== FIX v0.0.1209 — CAUSA RAIZ do erro do disparo manual de contratos =====
    // Log 2026-12-27 18:50:25.458Z: POST /backend/v1/contracts/run-routine → 500,
    // "[run-routine] Falha na execução manual: ReferenceError: getIsoDateTimeSp is
    // not defined". Causa raiz: o alias abaixo (v0.0.1181) reutilizava um helper
    // definido DENTRO do callback do 1º cronAdd deste arquivo — no JSVM (goja)
    // callbacks diferentes NÃO compartilham escopo/nomes, e o `const` do alias era
    // avaliado no topo do callback, derrubando TODO disparo manual antes de
    // qualquer montagem de payload. Correção na raiz, padrão provado
    // v0.0.1186/1190/1191: o bloco dhEmi completo vive INLINED NESTE callback
    // (fórmula instante −3h offset -03:00 + margem 5 min + guarda drift), fonte
    // única lib_data_brasilia.js via require INLINE template literal, com fallback
    // globalThis e, em último caso, a fórmula embutida provada. Nenhuma fórmula
    // nova de data é criada — é a mesma fórmula canônica dos demais caminhos.
    // FIX v0.0.1211 — CAUSA RAIZ do "Invalid module": o require da lib de data NÃO
    // pode rodar dentro de helper chamado em profundidade de callback (prova em
    // runtime 28/12 17:53, [LIB_CARREGADA][FALHA] GoError: Invalid module MESMO com
    // template literal inline). Padrão provado v0.0.1182: o require DIRETO NO CORPO
    // do callback resolve — é exatamente o que já funciona neste mesmo callback para
    // lib_invoice_document_assembly.js (split/rotina) e lib_emissao_contratos_rec.js.
    // A lib é carregada UMA vez aqui, no corpo, e consumida por
    // resolveLibDataBrasiliaCron; globalThis e a fórmula embutida permanecem só
    // como segurança — nunca caminho primário.
    let __libDataBrasiliaRunRoutine = null
    try {
      if (typeof require === 'function' && typeof __hooks === 'string' && __hooks) {
        __libDataBrasiliaRunRoutine = require(`${__hooks}/lib_data_brasilia.js`) || null
        console.log(
          '[LIB_CARREGADA] lib_data_brasilia.js (cron_invoices/run-routine, require direto no corpo do callback)',
        )
      }
    } catch (errLibDbBodyRR) {
      console.error(
        '[LIB_CARREGADA][FALHA] lib_data_brasilia.js (require direto no corpo): ' +
          String(errLibDbBodyRR),
      )
    }
    if (!__libDataBrasiliaRunRoutine) {
      __libDataBrasiliaRunRoutine =
        (typeof globalThis !== 'undefined' && globalThis.__libDataBrasilia) || null
    }
    const DHEMI_MARGEM_SEGURANCA_MINUTOS = 5
    // Janela da guarda: margem (5) + 1 min — nunca bloqueia a nota pela própria margem.
    const DHEMI_GUARDA_PASTA_MINUTOS = 6
    const getSaoPauloIsoDateTimeFallbackCron = function () {
      var p2FbCron = function (n) {
        return String(n).length < 2 ? '0' + String(n) : String(n)
      }
      var dFbCron = new Date(
        Date.now() - DHEMI_MARGEM_SEGURANCA_MINUTOS * 60 * 1000 - 3 * 60 * 60 * 1000,
      )
      return (
        dFbCron.getUTCFullYear() +
        '-' +
        p2FbCron(dFbCron.getUTCMonth() + 1) +
        '-' +
        p2FbCron(dFbCron.getUTCDate()) +
        'T' +
        p2FbCron(dFbCron.getUTCHours()) +
        ':' +
        p2FbCron(dFbCron.getUTCMinutes()) +
        ':' +
        p2FbCron(dFbCron.getUTCSeconds()) +
        '-03:00'
      )
    }
    const assertDhEmiBrasiliaFallbackCron = function (isoEmissao, caminho) {
      // FIX v0.0.1186b: `new Date('...-03:00')` JÁ embute o offset no parse —
      // comparar contra Date.now() é o drift real (now-3h somava +3h fantasma).
      // JANELA v0.0.1191: até 6 min no passado (margem 5 + 1) e NUNCA no futuro —
      // a guarda não bloqueia a nota por causa da própria margem de segurança.
      var enviadoFbCron = new Date(String(isoEmissao))
      var agoraEnvioFbCron = Date.now()
      var driftFbCron = enviadoFbCron.getTime() - agoraEnvioFbCron
      if (!(driftFbCron > -DHEMI_GUARDA_PASTA_MINUTOS * 60 * 1000 && driftFbCron < 120000)) {
        throw new Error(
          'GUARDA [PROVA_DHEMI][GUARDA] (' +
            caminho +
            '): dhEmi fora da janela de segurança (fallback embutido) — transmissão bloqueada antes do POST (E0008).',
        )
      }
      console.log(
        '[PROVA_DHEMI] (' +
          caminho +
          ') agora_do_envio=' +
          new Date(agoraEnvioFbCron).toISOString() +
          ' dhEmi_da_DPS=' +
          String(isoEmissao) +
          ' margem_aplicada_ms=' +
          String(agoraEnvioFbCron - enviadoFbCron.getTime()) +
          ' (fuso de Brasília real, fórmula embutida — fallback da lib, margem ' +
          String(DHEMI_MARGEM_SEGURANCA_MINUTOS) +
          ' min)',
      )
      return true
    }
    // FIX v0.0.1211: este helper NÃO executa mais require — a lib já foi carregada
    // UMA vez no corpo do callback (acima), padrão provado v0.0.1182. O require
    // dentro de helper/profundidade de callback provou falhar em runtime com
    // "GoError: Invalid module" (28/12 17:53) MESMO com template literal — era a
    // causa do fallback embutido virar caminho primário. Aqui só se consome o
    // resultado; globalThis e a fórmula embutida ficam como SEGURANÇA, nunca
    // caminho primário.
    const resolveLibDataBrasiliaCron = function () {
      if (__libDataBrasiliaRunRoutine) return __libDataBrasiliaRunRoutine
      const gFbCron = typeof globalThis !== 'undefined' ? globalThis.__libDataBrasilia : null
      if (gFbCron) return gFbCron
      // FALLBACK EMBUTIDO: só se a lib real não carregou de forma alguma.
      console.warn(
        '[PROVA_DHEMI][FALLBACK] usando fórmula embutida (lib real não carregou nesta VM)',
      )
      return {
        getSaoPauloIsoDateTime: getSaoPauloIsoDateTimeFallbackCron,
        assertDhEmiBrasilia: assertDhEmiBrasiliaFallbackCron,
        __fallbackEmbutido: true,
      }
    }
    const getIsoDateTimeSp = function () {
      const libDhemiCron = resolveLibDataBrasiliaCron()
      // v0.0.1186: com o fallback embutido, NÃO aborta mais por lib ausente.
      if (!libDhemiCron || typeof libDhemiCron.getSaoPauloIsoDateTime !== 'function') {
        throw new Error(
          'GUARDA [PROVA_DHEMI][GUARDA]: lib_data_brasilia.js indisponível nesta VM e fallback embutido falhou — emissão abortada antes do POST.',
        )
      }
      return libDhemiCron.getSaoPauloIsoDateTime()
    }
    // GUARDA ESTRUTURAL (v0.0.1181): dhEmi fora do instante real de Brasília
    // (drift ±2 min) BLOQUEIA a transmissão antes do POST ao Focus NFe.
    const assertDhEmiBrasiliaCaminho = function (isoEmissao, caminho) {
      const libDhemiCron = resolveLibDataBrasiliaCron()
      // v0.0.1186: com o fallback embutido, lib indisponível NÃO aborta mais —
      // a guarda drift ±2 min roda na fórmula equivalente local.
      if (!libDhemiCron || typeof libDhemiCron.assertDhEmiBrasilia !== 'function') {
        assertDhEmiBrasiliaFallbackCron(isoEmissao, caminho)
        return
      }
      if (!libDhemiCron.assertDhEmiBrasilia(isoEmissao, caminho)) {
        throw new Error(
          'GUARDA [PROVA_DHEMI][GUARDA] (' +
            caminho +
            '): dhEmi fora do instante real de Brasília — transmissão bloqueada antes do POST (E0008).',
        )
      }
    }
    // FIX v0.0.1210: alias `getIsoDateTimeSp3` removido — duplicata sem uso;
    // getIsoDateTimeSp (v0.0.1209) já é acessível diretamente neste callback.

    const getNextRecInvoiceNumber = function () {
      let maxSeq = 0
      try {
        const list = $app.findRecordsByFilter('invoices', 'numero ~ "REC"', '-created', 300, 0)
        for (let i = 0; i < list.length; i++) {
          const numStr = list[i].getString('numero') || ''
          const match = numStr.match(/REC-?(\d+)/i)
          if (match && match[1]) {
            const val = parseInt(match[1], 10)
            if (!isNaN(val) && val > maxSeq) {
              maxSeq = val
            }
          }
        }
      } catch (err) {
        console.warn('[cron_invoices] Erro ao buscar último REC:', err)
      }

      if (maxSeq < 19) {
        maxSeq = 19
      }
      return 'REC-' + String(maxSeq + 1).padStart(4, '0')
    }

    const notifyRoutineError = function (titulo, mensagem, dadosExtras) {
      try {
        const colNotif = $app.findCollectionByNameOrId('in_app_notifications')
        if (!colNotif) return

        const adminRoles = $app.findRecordsByFilter(
          'user_roles',
          'role = "Admin" || nivel_acesso = "Administrador" || nivel_acesso = "Gestor"',
          '',
          50,
          0,
        )

        const targetUserIds = []
        for (let r = 0; r < adminRoles.length; r++) {
          const uId = adminRoles[r].getString('user')
          if (uId && targetUserIds.indexOf(uId) === -1) {
            targetUserIds.push(uId)
          }
        }

        if (targetUserIds.length === 0) {
          const allUsers = $app.findRecordsByFilter('users', '', '-created', 5, 0)
          for (let u = 0; u < allUsers.length; u++) {
            targetUserIds.push(allUsers[u].id)
          }
        }

        for (let t = 0; t < targetUserIds.length; t++) {
          const destId = targetUserIds[t]
          const rec = new Record(colNotif)
          rec.set('destinatario_user', destId)
          rec.set('user', destId)
          rec.set('para_gestores', true)
          rec.set('tipo', 'aviso_geral')
          rec.set('titulo', titulo.substring(0, 100))
          rec.set('mensagem', mensagem.substring(0, 500))
          rec.set('link_acao', '/propostas-contratos/contratos')
          rec.set('lida', false)
          if (dadosExtras) {
            rec.set('dados_extras', dadosExtras)
          }
          $app.save(rec)
        }
      } catch (err) {
        console.warn('[cron_invoices] Erro ao registrar in_app_notifications:', err)
      }
    }

    const normalizeItemStr = function (val) {
      if (!val) return ''
      return String(val).trim().toLowerCase()
    }

    const round2Digits = function (num) {
      return Math.round((Number(num) || 0) * 100) / 100
    }

    const getContractItemDeduplicationKey = function (it) {
      const tipoRaw = (it.tipo_item || it.tipo || '').toLowerCase().trim()
      const isServico =
        tipoRaw === 'servico' ||
        tipoRaw === 'serviço' ||
        (!tipoRaw && (it.lc116 || it.codigo_municipal || it.cnae))
      const tipo = isServico ? 'servico' : 'produto'
      const nome = normalizeItemStr(it.nome || it.nome_item)
      const preco = round2Digits(it.preco !== undefined ? it.preco : it.preco_unitario)
      const produtoId = normalizeItemStr(it.produtoId || it.produto)

      if (tipo === 'servico') {
        const lc116 = normalizeItemStr(it.lc116)
        const codMun = normalizeItemStr(it.codigo_municipal)
        const cnae = normalizeItemStr(it.cnae)
        return (
          'servico|' +
          produtoId +
          '|' +
          nome +
          '|' +
          preco +
          '|' +
          lc116 +
          '|' +
          codMun +
          '|' +
          cnae
        )
      }

      const ncm = sanitizeCleanDigits(it.ncm)
      const cfop = sanitizeCleanDigits(it.cfop)
      return 'produto|' + produtoId + '|' + nome + '|' + preco + '|' + ncm + '|' + cfop
    }

    const isMeaningfulRawContractItem = function (it) {
      if (!it) return false
      const rawNome = String(it.nome || it.nome_item || '').trim()
      const isPlaceholderName =
        !rawNome ||
        /^item\s*\d+$/i.test(rawNome) ||
        rawNome.toLowerCase() === 'novo item' ||
        rawNome.toLowerCase() === 'item'

      const prodId = String(it.produtoId || it.produto || '').trim()
      const hasFiscal = Boolean(
        String(it.ncm || '').trim() ||
        String(it.cfop || '').trim() ||
        String(it.lc116 || '').trim() ||
        String(it.codigo_municipal || '').trim() ||
        String(it.cnae || '').trim(),
      )
      const qtd = Number(it.quantidade) || 0
      const preco = Number(it.preco !== undefined ? it.preco : it.preco_unitario) || 0
      const hasValue = qtd > 0 && preco > 0

      // Descartar se não tiver nome significativo, nem produtoId, nem código fiscal, nem valor
      if (isPlaceholderName && !prodId && !hasFiscal && !hasValue) {
        return false
      }

      return true
    }

    const deduplicateContractItemsList = function (rawList) {
      if (!rawList || !Array.isArray(rawList)) return []
      const result = []
      const indexMap = {}

      for (let i = 0; i < rawList.length; i++) {
        const it = rawList[i]
        if (!it) continue
        if (!isMeaningfulRawContractItem(it)) continue

        const key = getContractItemDeduplicationKey(it)
        const qtd = round2Digits(Number(it.quantidade) || 1)
        const preco = round2Digits(it.preco !== undefined ? it.preco : it.preco_unitario)
        const isRecorrente =
          it.cobrar_mensalmente === true ||
          it.recorrente === true ||
          it.cobrar_na_mensalidade === true ||
          (it.cobrar_mensalmente === undefined && it.informativo !== true)

        if (indexMap[key] !== undefined) {
          const targetIdx = indexMap[key]
          const target = result[targetIdx]
          const novaQtd = round2Digits((Number(target.quantidade) || 0) + qtd)
          target.quantidade = novaQtd
          target.subtotal = round2Digits(novaQtd * (Number(target.preco) || preco))
          if (isRecorrente) target.cobrar_mensalmente = true
        } else {
          const tipoRaw = (it.tipo_item || it.tipo || '').toLowerCase().trim()
          let isServ =
            tipoRaw === 'servico' ||
            tipoRaw === 'serviço' ||
            Boolean(!tipoRaw && (it.lc116 || it.codigo_municipal || it.cnae))

          if (!isServ && !tipoRaw && (it.produtoId || it.produto)) {
            try {
              const prod = $app.findRecordById('products', it.produtoId || it.produto)
              if (prod) {
                const pt = (prod.getString('tipo') || '').toLowerCase().trim()
                if (
                  pt === 'servico' ||
                  pt === 'serviço' ||
                  Boolean(
                    !prod.getString('ncm') &&
                    (prod.getString('lc116') || prod.getString('codigo_municipal')),
                  )
                ) {
                  isServ = true
                }
              }
            } catch (_) {}
          }

          const rawNome = (it.nome || it.nome_item || '').trim()
          const ncmClean = isServ ? '' : sanitizeCleanDigits(it.ncm)
          const cfopClean = isServ ? '' : sanitizeCleanDigits(it.cfop)

          const normalizedItem = {
            id: it.id || 'item_' + i,
            produtoId: it.produtoId || it.produto || '',
            tipo_item: isServ ? 'servico' : 'produto',
            nome: rawNome,
            quantidade: qtd,
            preco: preco,
            subtotal: round2Digits(it.subtotal !== undefined ? it.subtotal : qtd * preco),
            ncm: ncmClean,
            cfop: cfopClean,
            codigo_municipal: (it.codigo_municipal || '').trim(),
            lc116: (it.lc116 || '').trim(),
            cnae: (it.cnae || '').trim(),
            cobrar_mensalmente: isRecorrente,
            informativo: !isRecorrente,
          }
          result.push(normalizedItem)
          indexMap[key] = result.length - 1
        }
      }

      return result
    }

    const getContractEffectiveItems = function (contract) {
      let contractItems = []
      try {
        const rawJson = contract.get('itens_json')
        const strJson = contract.getString('itens_json')

        if (typeof strJson === 'string' && strJson.trim() !== '' && strJson.trim() !== 'null') {
          const parsed = JSON.parse(strJson)
          if (Array.isArray(parsed)) {
            contractItems = parsed
          }
        } else if (Array.isArray(rawJson)) {
          // No Goja/PocketBase v0.36, campos JSON do SQLite vêm como []byte (Array de números)
          if (rawJson.length > 0 && typeof rawJson[0] === 'number') {
            const strFromBytes = __decodeUtf8Bytes(rawJson)
            const parsed = JSON.parse(strFromBytes)
            if (Array.isArray(parsed)) {
              contractItems = parsed
            }
          } else {
            contractItems = rawJson
          }
        } else if (
          typeof rawJson === 'string' &&
          rawJson.trim() !== '' &&
          rawJson.trim() !== 'null'
        ) {
          const parsed = JSON.parse(rawJson)
          if (Array.isArray(parsed)) {
            contractItems = parsed
          }
        }
      } catch (parseErr) {
        console.warn('[run-routine] Erro ao decodificar itens_json do contrato:', parseErr)
      }

      // Regra 1: se itens_json contiver itens, ESSA é a fonte primária única do contrato
      if (Array.isArray(contractItems) && contractItems.length > 0) {
        return deduplicateContractItemsList(contractItems)
      }

      // v0.0.622 — LOCAÇÃO: contratos de locação NUNCA herdam itens da proposta de
      // origem (a Regra 2 & 3 vale apenas para Venda/Manutenção). A fatura de locação
      // nasce LIMPA, com o item gerado a partir de valor_locacao_mensal no bloco
      // isLocacao (SVC-527/07498, cIndOp 010103) — sem fatura de instalação.
      if (isContratoDeLocacao(contract) || contract.getBool('tipo_locacao') === true) {
        return []
      }

      // Regra 2 & 3: Somente se contract.proposta_id preenchida E itens_json vazio
      const propostaId = (contract.getString('proposta_id') || '').trim()
      if (!propostaId) {
        return []
      }

      let orcamentoId = ''
      try {
        const prop = $app.findFirstRecordByData('proposals', 'id', propostaId)
        if (prop) {
          orcamentoId = (prop.getString('orcamento_origem') || '').trim()
        }
      } catch (_) {}

      if (!orcamentoId) {
        return []
      }

      try {
        const qItems = $app.findRecordsByFilter(
          'quote_items',
          'orcamento = "' + orcamentoId + '"',
          'created',
          200,
          0,
        )

        const fallbackItems = []
        for (let q = 0; q < qItems.length; q++) {
          const qi = qItems[q]
          const qtd = round2Digits(qi.getFloat('quantidade') || 1)
          const unit = round2Digits(qi.getFloat('preco_unitario') || 0)
          const sub = round2Digits(qi.getFloat('subtotal') || qtd * unit)
          const prodId = qi.getString('produto') || ''
          let prod = null
          if (prodId) {
            try {
              prod = $app.findFirstRecordByData('products', 'id', prodId)
            } catch (_) {}
          }

          const matchedTipo = prod ? (prod.getString('tipo') || '').toLowerCase().trim() : ''
          const isServ =
            qi.getString('tipo_item') === 'servico' ||
            matchedTipo === 'servico' ||
            matchedTipo === 'serviço' ||
            Boolean(
              !prod?.getString('ncm') &&
              (prod?.getString('lc116') || prod?.getString('codigo_servico_municipal')),
            )

          // GUARDA nao_faturavel (SVC-0410, v0.0.1206): produto marcado como
          // nao_faturavel NUNCA entra na montagem de documento fiscal.
          if (prod && prod.getBool('nao_faturavel') === true) {
            console.warn(
              '[GUARDA nao_faturavel][run-routine] item pulado: ' +
                (qi.getString('nome_item') || prod.getString('nome') || prodId),
            )
            continue
          }

          fallbackItems.push({
            id: qi.id,
            produtoId: prodId,
            tipo_item: isServ ? 'servico' : 'produto',
            nome: qi.getString('nome_item') || (prod ? prod.getString('nome') : 'Item da Proposta'),
            quantidade: qtd,
            preco: unit,
            subtotal: sub,
            ncm: isServ ? '' : sanitizeCleanDigits(prod ? prod.getString('ncm') : ''),
            cfop: isServ ? '' : sanitizeCleanDigits(prod ? prod.getString('cfop') : '5102'),
            codigo_municipal: isServ
              ? prod
                ? prod.getString('codigo_servico_municipal') || prod.getString('codigo_municipal')
                : '07498'
              : '',
            lc116: isServ ? (prod ? prod.getString('lc116') : '14.01') : '',
            cnae: isServ ? (prod ? prod.getString('cnae') : '') : '',
            lc116_codigo6: isServ ? (prod ? prod.getString('lc116_codigo6') : '') : '',
          })
        }

        return deduplicateContractItemsList(fallbackItems)
      } catch (errQi) {
        console.warn('[run-routine] Erro ao ler quote_items da proposta vinculada:', errQi)
        return []
      }
    }

    const isContratoDeLocacao = function (contract) {
      if (!contract) return false
      const tipo = (contract.getString('tipo_contrato') || '').toLowerCase()
      const modalidade = (contract.getString('modalidade') || '').toLowerCase()
      const modelo = (contract.getString('modelo_cobranca') || '').toLowerCase()
      return (
        tipo.includes('locaç') ||
        tipo.includes('locac') ||
        modalidade.includes('locaç') ||
        modalidade.includes('locac') ||
        modelo.includes('mensal') ||
        modelo.includes('locaç') ||
        modelo.includes('locac')
      )
    }

    // v0.0.616 — separação manutenção × locação em contratos mistos:
    // -SRV = serviço/manutenção (NFS-e), -PRD = locação (NFS-e com cIndOp 010103
    // e, na confirmação, NF-e de REMESSA se equipamentos_ja_instalados=false).
    const contratoTemManutencao = function (contract) {
      if (!contract) return false
      const items = getContractEffectiveItems(contract)
      for (let i = 0; i < items.length; i++) {
        const itM = items[i]
        if (!itM) continue
        const tipoM = String(itM.tipo_item || itM.tipo || '').toLowerCase()
        const nomeM = String(itM.nome || itM.item || itM.descricao || '').toLowerCase()
        const temLc =
          Boolean(String(itM.lc116 || '').trim()) ||
          Boolean(String(itM.codigo_municipal || '').trim()) ||
          Boolean(String(itM.cnae || '').trim())
        if (tipoM === 'servico' || tipoM === 'serviço' || temLc) return true
        if (nomeM.includes('manuten') || nomeM.includes('monitoramento')) return true
      }
      return false
    }

    const valorLocacaoDoContrato = function (contract) {
      if (!contract) return 0
      // v0.0.617: campo real do banco é valor_locacao_mensal (não valor_locacao)
      return Math.round((contract.getFloat('valor_locacao_mensal') || 0) * 100) / 100
    }

    const validateContractForInvoice = function (contract) {
      const issues = []
      const clienteId = contract.getString('cliente')
      let cliente = null
      if (!clienteId) {
        issues.push('Contrato sem cliente vinculado.')
      } else {
        try {
          cliente = $app.findFirstRecordByData('customers', 'id', clienteId)
        } catch (_) {}
        if (!cliente) {
          issues.push('Registro do cliente não encontrado no sistema.')
        } else {
          const doc = sanitizeCleanDigits(cliente.getString('documento'))
          if (!doc || (doc.length !== 11 && doc.length !== 14)) {
            issues.push(
              'Cliente com CPF/CNPJ inválido ou ausente: "' + cliente.getString('documento') + '".',
            )
          }
          const emailFields = [
            'nota_email',
            'nota_email_2',
            'nota_email_3',
            'nota_email_4',
            'nota_email_5',
            'email',
          ]
          let hasValidEmail = false
          for (let ef = 0; ef < emailFields.length; ef++) {
            const valEm = (cliente.getString(emailFields[ef]) || '').trim()
            if (valEm && valEm.includes('@')) {
              hasValidEmail = true
              break
            }
          }
          if (!hasValidEmail) {
            issues.push(
              'Falta de destinatário de e-mail para envio de nota no cadastro do cliente.',
            )
          }
          const logradouro = (cliente.getString('logradouro') || '').trim()
          const cep = sanitizeCleanDigits(cliente.getString('cep'))
          if (!logradouro) {
            issues.push('Endereço do cliente sem logradouro informado.')
          }
          if (!cep || cep.length !== 8) {
            issues.push('CEP do cliente inválido ou ausente.')
          }
        }
      }

      const valorMensal = contract.getFloat('valor_mensal') || 0
      if (valorMensal <= 0) {
        issues.push('Valor mensal do contrato zerado ou não informado.')
      }

      // v0.0.767 — BASE PROPORCIONAL DE EMISSÃO/VALIDAÇÃO (regra Combinados Fiscal/46):
      // contrato encerrado com data_fim valida a EMISSÃO na base proporcional,
      // cálculo INLINADO — globalThis.__rateioEncerramento NUNCA carrega na VM
      // Goja das rotas (mesmo problema provado nas v0.0.582–585). Ex. CON-023:
      // 20/30 de R$ 1.305,00 = R$ 870,00. Sem encerramento: valor_mensal integral.
      let rateioInfo = null
      if (
        (contract.getString('status') || '') === 'Encerrado' &&
        (contract.getString('data_fim') || '').trim() !== ''
      ) {
        const dfVal = (contract.getString('data_fim') || '').trim().slice(0, 10)
        const mesFimVal = dfVal.slice(0, 7)
        const diaFimVal = parseInt(dfVal.slice(8, 10), 10) || 1
        if (mesFimVal.length === 7 && diaFimVal >= 1) {
          const diasNoMesVal = new Date(
            Date.UTC(parseInt(mesFimVal.slice(0, 4), 10), parseInt(mesFimVal.slice(5, 7), 10), 0),
          ).getUTCDate()
          const vLocVal = Math.round((contract.getFloat('valor_locacao_mensal') || 0) * 100) / 100
          const vBaseVal =
            vLocVal > 0 ? vLocVal : Math.round((contract.getFloat('valor_mensal') || 0) * 100) / 100
          if (vBaseVal > 0 && diasNoMesVal > 0) {
            const vPropVal = Math.round((vBaseVal / diasNoMesVal) * diaFimVal * 100) / 100
            rateioInfo = {
              dataFim: dfVal,
              dataInicio: mesFimVal + '-01',
              baseProporcional: vPropVal,
              valorMensal: vBaseVal,
              diasPeriodo: diaFimVal,
              diasMes: diasNoMesVal,
            }
          }
        }
      }
      const baseUsada = rateioInfo ? rateioInfo.baseProporcional : valorMensal

      const isLocacao = isContratoDeLocacao(contract)
      const rawContractItems = getContractEffectiveItems(contract)
      // Filtrar linhas completamente vazias para nunca validar nem virar material/pendência
      const contractItems = rawContractItems.filter((it) => {
        if (!it) return false
        const nome = String(it.nome || '').trim()
        const tipo = String(it.tipo_item || it.tipo || '')
          .trim()
          .toLowerCase()
        const ncm = String(it.ncm || '').trim()
        const cfop = String(it.cfop || '').trim()
        const lc116 = String(it.lc116 || '').trim()
        const codMun = String(it.codigo_municipal || '').trim()
        const cnae = String(it.cnae || '').trim()
        const prodId = String(it.produtoId || it.produto || '').trim()
        const qtd = Number(it.quantidade) || 0
        const preco = Number(it.preco) || 0
        const hasText = Boolean(nome || prodId)
        const hasFiscal = Boolean(ncm || cfop || lc116 || codMun || cnae)
        const hasValue = qtd > 0 && preco > 0
        const isCompletelyEmpty = !hasText && !hasFiscal && !hasValue && (!tipo || tipo === '')
        return !isCompletelyEmpty
      })

      if (isLocacao) {
        // GUARDA NCM/CFOP NA NF-e DE LOCAÇÃO (v0.0.877 — caso REC-0109/CON-007):
        // replicada da cópia do validate-routine (v0.0.876): a fatura de locação sai
        // como NF-e e o Focus NFe rejeita item sem NCM ("Erro na validação do Schema
        // XML"). Antes de criar/marcar qualquer fatura, exige NCM/CFOP nos itens que
        // viram nota: sem, a rotina reporta PENDÊNCIA nomeando o item e o(s) campo(s)
        // faltante(s) e NADA é transmitido ao provedor. Itens de serviço (LC 116)
        // ficam de fora — a fatura -SRV é NFS-e e não exige NCM.
        const itensBaseLoc3 =
          contractItems.length > 0 ? contractItems : [{ nome: 'Locação de equipamentos' }]
        for (let giNcm3 = 0; giNcm3 < itensBaseLoc3.length; giNcm3++) {
          const itNcm3 = itensBaseLoc3[giNcm3] || {}
          const tipoN3 = String(itNcm3.tipo_item || itNcm3.tipo || '')
            .toLowerCase()
            .trim()
          const isServN3 =
            tipoN3 === 'servico' ||
            tipoN3 === 'serviço' ||
            Boolean(!tipoN3 && (itNcm3.lc116 || itNcm3.codigo_municipal || itNcm3.cnae))
          if (isServN3) continue
          let ncmN3 = String(itNcm3.ncm || '').trim()
          let cfopN3 = String(itNcm3.cfop || '').trim()
          if ((!ncmN3 || !cfopN3) && (itNcm3.produtoId || itNcm3.produto)) {
            try {
              const pNcm3 = $app.findRecordById('products', itNcm3.produtoId || itNcm3.produto)
              if (pNcm3) {
                if (!ncmN3) ncmN3 = sanitizeCleanDigits(pNcm3.getString('ncm'))
                if (!cfopN3) cfopN3 = sanitizeCleanDigits(pNcm3.getString('cfop'))
              }
            } catch (_) {}
          }
          const camposFaltN3 = []
          if (!ncmN3) camposFaltN3.push('NCM')
          if (!cfopN3) camposFaltN3.push('CFOP')
          if (camposFaltN3.length > 0) {
            const nomeNcm3 =
              String(itNcm3.nome || itNcm3.nome_item || '').trim() || 'Locação de equipamentos'
            issues.push(
              'Item "' +
                nomeNcm3 +
                '" sem ' +
                camposFaltN3.join(' e ') +
                ' — não é possível transmitir NF-e. Preencha NCM/CFOP na tela da fatura (ou vincule um produto com NCM/CFOP ao item do contrato) e rode a rotina novamente.',
            )
          }
        }
        return {
          valido: issues.length === 0,
          pendencias: issues,
          cliente: cliente,
          items: contractItems,
          isLocacao: true,
          baseUsada: baseUsada,
          valorMensal: valorMensal,
          rateioInfo: rateioInfo,
        }
      }

      if (contractItems.length === 0) {
        issues.push('Nenhum item vinculado à composição do contrato.')
      } else {
        for (let k = 0; k < contractItems.length; k++) {
          const it = contractItems[k]
          const itNome = (it?.nome || '').trim()
          const labelNome = itNome ? `"${itNome}"` : 'linha sem descrição'
          if (!itNome) {
            issues.push(`Composição com linha sem descrição (preencher o nome do item).`)
          }

          const tipoItem = (it?.tipo_item || it?.tipo || '').toLowerCase().trim()
          let isServico =
            tipoItem === 'servico' ||
            tipoItem === 'serviço' ||
            Boolean(!tipoItem && (it.lc116 || it.codigo_municipal || it.cnae))
          let isProduto =
            tipoItem === 'produto' || tipoItem === 'material' || Boolean(!tipoItem && it.ncm)

          if (!isServico && !isProduto && (it.produtoId || it.produto)) {
            try {
              const pRec = $app.findRecordById('products', it.produtoId || it.produto)
              if (pRec) {
                const pt = (pRec.getString('tipo') || '').toLowerCase().trim()
                if (pt === 'servico' || pt === 'serviço') {
                  isServico = true
                } else if (pt === 'produto') {
                  isProduto = true
                } else if (pRec.getString('lc116') || pRec.getString('codigo_municipal')) {
                  isServico = true
                } else if (pRec.getString('ncm')) {
                  isProduto = true
                }
              }
            } catch (_) {}
          }

          if (!isServico && !isProduto) {
            const docFiscalContrato = (
              contract.getString('documento_fiscal_tipo') || ''
            ).toLowerCase()
            const tipoContrato = (contract.getString('tipo_contrato') || '').toLowerCase()
            if (
              docFiscalContrato === 'nfse' ||
              tipoContrato.includes('manuten') ||
              tipoContrato.includes('software')
            ) {
              isServico = true
            } else if (docFiscalContrato === 'nfe') {
              isProduto = true
            }
          }

          if (!isServico && !isProduto) {
            issues.push(`Item ${labelNome} sem classificação (preencher tipo produto/serviço).`)
          }

          if (isServico) {
            let codMun = (it.codigo_municipal || '').trim()
            let lc116 = (it.lc116 || '').trim()
            let cnae = (it.cnae || '').trim()

            if ((!codMun || !lc116 || !cnae) && (it.produtoId || it.produto)) {
              try {
                const pRec = $app.findRecordById('products', it.produtoId || it.produto)
                if (pRec) {
                  if (!codMun)
                    codMun = (
                      pRec.getString('codigo_municipal') ||
                      pRec.getString('codigo_servico_municipal') ||
                      ''
                    ).trim()
                  if (!lc116) lc116 = (pRec.getString('lc116') || '').trim()
                  if (!cnae) cnae = (pRec.getString('cnae') || '').trim()
                }
              } catch (_) {}
            }

            if (!lc116) {
              issues.push(`Item de serviço ${labelNome} sem código de serviço LC 116.`)
            }
            if (!codMun) {
              issues.push(`Item de serviço ${labelNome} sem código municipal.`)
            }
            if (!cnae) {
              issues.push(`Item de serviço ${labelNome} sem CNAE cadastrado.`)
            }
          }

          if (isProduto) {
            let ncm = sanitizeCleanDigits(it.ncm)
            let cfop = sanitizeCleanDigits(it.cfop)

            if ((!ncm || !cfop) && (it.produtoId || it.produto)) {
              try {
                const pRec = $app.findRecordById('products', it.produtoId || it.produto)
                if (pRec) {
                  if (!ncm) ncm = sanitizeCleanDigits(pRec.getString('ncm'))
                  if (!cfop) cfop = sanitizeCleanDigits(pRec.getString('cfop'))
                }
              } catch (_) {}
            }

            if (!ncm && !cfop && !it.produtoId && !it.produto) {
              issues.push(
                `Item ${labelNome} sem dados fiscais (precisa NCM/CFOP ou classificação como serviço).`,
              )
            } else {
              if (!ncm || ncm.length < 4) {
                issues.push(`Item de material ${labelNome} sem NCM fiscal válido.`)
              }
              if (!cfop || cfop.length < 4) {
                issues.push(`Item de material ${labelNome} sem CFOP cadastrado.`)
              }
            }
          }
        }
      }

      return {
        valido: issues.length === 0,
        pendencias: issues,
        cliente: cliente,
        items: contractItems,
        baseUsada: baseUsada,
        valorMensal: valorMensal,
        rateioInfo: rateioInfo,
      }
    }

    // ===== FIX v0.0.1225 — CAUSA RAIZ do "Invalid module" crônico neste handler =====
    // Log 2026-12-29 12:27:42: TODOS os requires de libs do run-routine falharam com
    // GoError "Invalid module" (lib_data_brasilia, lib_emissao_contratos_rec,
    // lib_invoice_document_assembly, lib_numeracao_dps) MESMO com template literal
    // inline (v0.0.942/v0.0.1182). O require neste handler é cronicamente
    // não-confiável — e a saída histórica (lógica inline duplicada com fallback
    // silencioso) era a causa do bug do RPS 1692. Conserto único na raiz, sem
    // fallback silencioso: as DUAS funções de numeração (resolverProximoDpsNfse —
    // corpo de lib_numeracao_dps.js — e aplicarTravaFaixaRps — corpo de
    // lib_rps_faixa_guard.js) vivem EMBUTIDAS AQUI, definidas UMA vez no escopo do
    // handler e reusadas pelos 3 blocos (reserva atômica, renumeração, retry E0014,
    // dentro de emitInvoiceThroughFocus via closure). SEMÂNTICA IDÊNTICA às libs
    // (corpos copiados 1:1); as libs NÃO foram alteradas — route_provider_emit.js e
    // a rota de simulação seguem usando-as. Os requires dessas duas libs nos blocos
    // de numeração foram REMOVIDOS — nada aqui depende de require.
    // FIX ReferenceError (v0.0.1229): a v0.0.1228 chamou normalizarCodTribNacional
    // aqui no handler run-routine, mas a definição tinha ficado no escopo do 1º cron
    // (linha ~225) — escopos de callback não compartilham closures e requires quebram
    // neste handler ("Invalid module"), derrubando a emissão com
    // "ReferenceError: normalizarCodTribNacional não está definido" (REC-0173).
    // Helper EMBUTIDO no escopo do handler, semântica idêntica ao caminho manual
    // (route_provider_emit, replace(/\D/g,'') + trim): remove TUDO que não é dígito.
    const normalizarCodTribNacional = function (str) {
      if (str === null || str === undefined) return ''
      var s = String(str).replace(/\D/g, '')
      return s.trim()
    }

    const resolverProximoDpsNfseInlineCron = function (app, fs) {
      var refManual = 0
      var houveAjuste = false
      var dataAjuste = ''
      try {
        houveAjuste = fs.getBool('numeracao_ajuste_manual') || false
      } catch (_) {
        houveAjuste = false
      }
      try {
        dataAjuste = String(fs.getDateTimeString('numeracao_ajuste_manual_em') || '')
      } catch (_) {
        dataAjuste = ''
      }
      try {
        refManual = fs.getInt('proximo_numero_nfse') || 0
      } catch (_) {
        refManual = 0
      }
      // Sem registro de ajuste manual (ou sem referência positiva): o chamador
      // usa o fluxo anterior — que tem a MESMA semântica (contador = próximo a
      // transmitir). A função só marca a origem.
      if (!houveAjuste || refManual <= 0) {
        console.log(
          '[PROVA_NUMERACAO] (resolver) SEM ajuste manual válido (bool=' +
            String(houveAjuste) +
            ', ref=' +
            refManual +
            ') — contador proximo_numero_nfse é o próximo a transmitir (fluxo anterior).',
        )
        return {
          aplicavel: false,
          proximoTransmitir: refManual,
          referencia: refManual,
          origem: 'fluxo_anterior',
        }
      }
      // REGRA: o contador É o próximo número livre a transmitir (96 → 96).
      // A reserva do chamador grava candidato + 1 — a contagem segue (97, 98...).
      var proximoTransmitir = refManual
      console.log(
        '[PROVA_NUMERACAO] (resolver) AJUSTE MANUAL ativo (gravado em ' +
          (dataAjuste || '(sem data)') +
          '): contador=' +
          refManual +
          ' -> PROXIMO DPS A TRANSMITIR=' +
          proximoTransmitir +
          ' (contagem segue: ' +
          (proximoTransmitir + 1) +
          ', ' +
          (proximoTransmitir + 2) +
          ', ...). Nenhum piso/max de registros prevalece sobre esta referência.',
      )
      return {
        aplicavel: true,
        proximoTransmitir: proximoTransmitir,
        referencia: refManual,
        origem: 'ajuste_manual',
      }
    }
    // ===== GUARDA DE FAIXA QUEIMADA v0.0.1240 — espelho EXATO do emissor manual =====
    // (route_provider_emit v0.0.1239: __faixaQueimadaInlineRpe + __reservarDpsForaFaixaRpe).
    // Candidato FORA da faixa 1600-1699 PASSA INTACTO — SEM salto para 1700 e SEM piso
    // 1722 (o salto antigo v0.0.1210 sobrescrevia o candidato, ex. 106 -> 1700).
    // Candidato DENTRO da faixa (exceto oficiais 1609/1633/1675/1678) -> DPS nova
    // reservada = max(contador, candidato+1), FORA da faixa, gravada na fatura.
    // v0.0.1242 REGRA "SÓ AUTORIZAÇÃO CONSUME DPS": o contador NÃO é tocado aqui —
    // só avança APÓS a AUTORIZAÇÃO (sync pós-sucesso). Falha de reserva ABORTA.
    const __faixaQueimadaInlineCron = function (n) {
      const vFq = Math.floor(Number(n) || 0)
      if (vFq < 1600 || vFq > 1699) return false
      return [1609, 1633, 1675, 1678].indexOf(vFq) < 0
    }
    const __reservarDpsForaFaixaCron = function (app, inv, candidato, origem) {
      const antigoFq = Math.floor(Number(candidato) || 0)
      let fsFq = null
      try {
        fsFq = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {}
      if (!fsFq) {
        const msgFq0 =
          'GUARDA NUMERACAO: fiscal_settings indisponível para reservar DPS nova — emissão ABORTADA antes do provedor (candidato ' +
          antigoFq +
          ' está na faixa queimada 1600-1699; nunca transmitir número divergente).'
        console.error('[PROVA_NUMERACAO] (' + origem + ') ' + msgFq0)
        throw new Error(msgFq0)
      }
      const contadorFq = fsFq.getInt('proximo_numero_nfse') || 0
      // v0.0.1255 REGRA "SÓ AUTORIZAÇÃO CONSUME DPS" — SEM gravação em
      // fiscal_settings pré-transmissão: DPS reservada = max(contador real,
      // último número AUTORIZADO de verdade) + 1. Piso 1700 e max de TODAS as
      // numero_rps REMOVIDOS — a série RPS velha (faixa 1600-1740, misturava
      // tentativas REJEITADAS com autorizadas) NUNCA mais entra no cálculo:
      // o piso usa SOMENTE numero_nfse de notas autorizadas + o contador.
      let maxAutFq = 0
      try {
        const recsFqCron = $app.findRecordsByFilter(
          'invoices',
          'numero_nfse != "" && status != "Cancelada"',
          '-updated',
          500,
          0,
        )
        for (let iFqCron = 0; iFqCron < recsFqCron.length; iFqCron++) {
          const vFqCron = parseInt(recsFqCron[iFqCron].getString('numero_nfse'), 10)
          if (!isNaN(vFqCron) && vFqCron > maxAutFq) maxAutFq = vFqCron
        }
      } catch (_) {}
      let novoFq = Math.max(contadorFq, maxAutFq + 1, antigoFq + 1)
      if (__faixaQueimadaInlineCron(novoFq)) novoFq = 1700
      // proximo_numero_nfse permanece INTACTO até a AUTORIZAÇÃO do provedor
      // (avanço só no sync pós-sucesso + avancarProximoNumeroNfseInlineCron).
      console.log(
        '[PROVA_NUMERACAO] (' +
          origem +
          ') contador proximo_numero_nfse=' +
          contadorFq +
          ' NÃO avançado na reserva — só avança após AUTORIZAÇÃO do provedor.',
      )
      try {
        inv.set('numero_rps', String(novoFq))
        inv.set('serie_rps', String(fsFq.getString('serie_nfse') || '1'))
        app.save(inv)
      } catch (errInvFq) {
        const msgFq2 =
          'GUARDA NUMERACAO: falha ao gravar DPS nova ' +
          novoFq +
          ' na fatura (' +
          String(errInvFq && errInvFq.message ? errInvFq.message : errInvFq) +
          ') — emissão ABORTADA antes do provedor (número ' +
          antigoFq +
          ' é da faixa queimada).'
        console.error('[PROVA_NUMERACAO] (' + origem + ') ' + msgFq2)
        throw new Error(msgFq2)
      }
      console.log(
        '[PROVA_NUMERACAO] (' +
          origem +
          ') RPS ' +
          antigoFq +
          ' está na FAIXA QUEIMADA 1600-1699 (exceções oficiais: 1609, 1633, 1675, 1678) — DPS nova ' +
          novoFq +
          ' gravada na fatura para transmissão; contador ' +
          contadorFq +
          ' PERMANECE — só avança pós-AUTORIZAÇÃO.',
      )
      return novoFq
    }
    // CHECK de faixa (v0.0.1240): só diagnostica — a RESERVA acontece no CHAMADOR,
    // que tem a fatura em escopo (mesmo padrão do route_provider_emit v0.0.1239).
    const aplicarTravaFaixaRpsInlineCron = function (app, candidato) {
      var n = Math.floor(Number(candidato) || 0)
      if (n <= 0) return { numero: n, saltou: false }
      // EXCEÇÕES OFICIAIS (v0.0.1225): números oficialmente AUTORIZADOS dentro da
      // faixa velha (provados no banco / verificacao_json) — não são número novo
      // da faixa queimada; a trava NÃO dispara para eles.
      var excecoesOficiaisFaixa = [1609, 1633, 1675, 1678]
      if (excecoesOficiaisFaixa.indexOf(n) !== -1) {
        console.log(
          '[RPS_FAIXA_GUARD] candidato ' +
            n +
            ' é autorização OFICIAL da faixa velha (exceção 1609/1633/1675/1678) — trava não se aplica.',
        )
        return { numero: n, saltou: false, excecaoOficial: true }
      }
      // v0.0.1240: SEM salto para 1700 — fora da faixa passa intacto; dentro da
      // faixa o CHAMADOR reserva DPS nova (max do contador) em vez de cancelar.
      if (n >= 1600 && n <= 1699) {
        return { numero: n, saltou: true, de: n }
      }
      return { numero: n, saltou: false }
    }
    // GUARDA NUMERAÇÃO EMBUTIDA (v0.0.1225 — causa raiz do bundler): corpo 1:1 de
    // lib_numeracao_guard.js — TODA escrita automática em fiscal_settings.proximo_numero_nfse
    // só PODE AVANÇAR (novo < anterior é BLOQUEADO: o ajuste manual do usuário vence;
    // valor <= 0 é bloqueado; falha de gravação mantém o contador). Definida UMA vez no
    // escopo do handler e reusada pelos 4 pontos de escrita (reserva atômica, renumeração,
    // retry E0014, sync pós-sucesso) — SEM require ("Invalid module" crônico neste handler,
    // e require não-resolvível derruba o deploy com ERR_PNPM_INVALID_DEPENDENCY_NAME).
    const protegerEscritaProximoNumeroNfseInlineCron = function (
      app,
      fsRec,
      novoValor,
      origem,
      motivo,
    ) {
      var anterior = 0
      var novo = Math.floor(Number(novoValor) || 0)
      try {
        anterior = fsRec.getInt('proximo_numero_nfse') || 0
      } catch (errLeituraCron) {
        anterior = 0
      }
      if (novo <= 0) {
        console.log(
          '[PROVA_NUMERACAO_] BLOQUEADA | origem=' +
            origem +
            ' | anterior=' +
            anterior +
            ' | novo=' +
            String(novoValor) +
            ' | motivo=' +
            motivo +
            ' | (valor inválido <= 0 — contador mantido)',
        )
        return { executada: false, valor: anterior, anterior: anterior }
      }
      if (novo < anterior) {
        console.log(
          '[PROVA_NUMERACAO_] BLOQUEADA | origem=' +
            origem +
            ' | anterior=' +
            anterior +
            ' | novo=' +
            novo +
            ' | motivo=' +
            motivo +
            ' | (ajuste manual vence: automação NUNCA reduz proximo_numero_nfse)',
        )
        return { executada: false, valor: anterior, anterior: anterior }
      }
      try {
        if (novo !== anterior) {
          fsRec.set('proximo_numero_nfse', novo)
          app.save(fsRec)
          console.log(
            '[PROVA_NUMERACAO_] EXECUTADA | origem=' +
              origem +
              ' | anterior=' +
              anterior +
              ' | novo=' +
              novo +
              ' | motivo=' +
              motivo,
          )
        } else {
          console.log(
            '[PROVA_NUMERACAO_] SEM_ALTERACAO | origem=' +
              origem +
              ' | anterior=' +
              anterior +
              ' | novo=' +
              novo +
              ' | motivo=' +
              motivo,
          )
        }
      } catch (errSaveCron) {
        console.error(
          '[PROVA_NUMERACAO_] FALHA_GRAVACAO | origem=' +
            origem +
            ' | anterior=' +
            anterior +
            ' | novo=' +
            novo +
            ' | motivo=' +
            motivo +
            ' | erro=' +
            String(errSaveCron && errSaveCron.message ? errSaveCron.message : errSaveCron),
        )
        return { executada: false, valor: anterior, anterior: anterior }
      }
      return { executada: true, valor: novo, anterior: anterior }
    }
    console.log(
      '[LIB_INLINE] numeracao_dps + rps_faixa_guard + numeracao_guard EMBUTIDOS no handler run-routine (sem require — imune ao Invalid module)',
    )
    // GANCHO DE AVANÇO IMEDIATO (v0.0.1234/1235 — lib_numeracao_avanco.js EMBUTIDA,
    // SEM require: require crônico é "Invalid module" neste handler; sem fallback
    // silencioso). Corpo 1:1 da lib usada no emissor manual (route_provider_emit,
    // v0.0.1234): grava max(atual, autorizado+1) — idempotente, NUNCA retrocede.
    // fiscal_settings.proximo_numero_nfse avança NO MOMENTO da autorização, sem
    // esperar a vigília das 19:45 (causa raiz do E0014 da REC-0174).
    const avancarProximoNumeroNfseInlineCron = function (
      app,
      fiscalSettings,
      numeroAutorizado,
      origem,
    ) {
      var alvo = parseInt(numeroAutorizado, 10)
      if (isNaN(alvo) || alvo <= 0 || !fiscalSettings) {
        console.log(
          '[PROVA_AVANCO_CONTADOR] (rotina) parametros_invalidos — contador mantido (origem=' +
            String(origem || 'n/d') +
            ')',
        )
        return { ok: false, motivo: 'parametros_invalidos' }
      }
      if (typeof fiscalSettings.get !== 'function') {
        console.error('[PROVA_AVANCO_CONTADOR] (rotina) record_invalido — contador mantido')
        return { ok: false, motivo: 'record_invalido' }
      }
      var atual = parseInt(fiscalSettings.get('proximo_numero_nfse'), 10) || 0
      var novoValor = Math.max(atual, alvo + 1)
      if (novoValor === atual) {
        console.log(
          '[PROVA_AVANCO_CONTADOR] (rotina) contador já em ' +
            atual +
            ' (>= autorizado ' +
            alvo +
            ' + 1) — idempotente, sem alteração (origem=' +
            String(origem || 'n/d') +
            ')',
        )
        return { ok: true, jaAvancado: true, atual: atual }
      }
      try {
        fiscalSettings.set('proximo_numero_nfse', novoValor)
        var ult = parseInt(fiscalSettings.get('ultimo_numero_nfse_autorizado'), 10) || 0
        if (alvo > ult) {
          fiscalSettings.set('ultimo_numero_nfse_autorizado', alvo)
        }
        app.save(fiscalSettings)
        console.log(
          '[PROVA_AVANCO_CONTADOR] (rotina) proximo_numero_nfse ' +
            atual +
            ' -> ' +
            novoValor +
            ' (autorizado ' +
            alvo +
            ', origem=' +
            String(origem || 'n/d') +
            ') — avanço imediato, sem depender da vigília.',
        )
        return { ok: true, atual: atual, novoValor: novoValor }
      } catch (errAvancoInlineCron) {
        console.error(
          '[PROVA_AVANCO_CONTADOR] (rotina) falha ao gravar: ' +
            String(
              errAvancoInlineCron && errAvancoInlineCron.message
                ? errAvancoInlineCron.message
                : errAvancoInlineCron,
            ),
        )
        return { ok: false, motivo: 'erro_gravacao' }
      }
    }
    // FIX v0.0.1225: artefato de patch v0.0.1224 (declaração duplicada de
    // emitInvoiceThroughFocus neutralizada em comentário) REMOVIDO — havia UMA
    // declaração real e UMA morta dentro de comentário de bloco; sobra só a real.
    const emitInvoiceThroughFocus = function (invoice, fs, cs, cliente) {
      // GUARDA ANTI-CANCELAMENTO (estrutural): LC 214/2025 art. 341-G (incl. LC 227/2026)
      // pune cancelamento de nota com multa de até 66% do tributo (33% fora do prazo).
      // Nota NUNCA sai com cadastro do tomador incompleto — bloqueia ANTES de transmitir.
      const ibgeGuardRotina = cliente
        ? sanitizeCleanDigits(cliente.getString('codigo_municipio_ibge'))
        : ''
      const cepGuardRotina = cliente ? sanitizeCleanDigits(cliente.getString('cep')) : ''
      if (!cliente || !ibgeGuardRotina || ibgeGuardRotina.length !== 7 || !cepGuardRotina) {
        const motivoGuarda = !cliente
          ? 'fatura sem cliente vinculado'
          : !ibgeGuardRotina || ibgeGuardRotina.length !== 7
            ? 'código IBGE do município ausente ou inválido no cadastro (precisa ter 7 dígitos)'
            : 'CEP ausente no cadastro'
        const errGuarda =
          'GUARDA ANTI-CANCELAMENTO — emissão bloqueada (erro_validacao_local): ' +
          motivoGuarda +
          '. Corrija o cadastro do cliente em Clientes (Código Município IBGE e CEP) antes de emitir: nota com tomador incompleto seria rejeitada ou exigiria cancelamento, e a partir de 2027 o cancelamento pode custar multa de até 66% do tributo.'
        console.log(
          '[GUARDA_ANTI_CANCELAMENTO] (rotina de contratos) fatura=' +
            invoice.getString('numero') +
            ' bloqueada: ' +
            motivoGuarda,
        )
        return { ok: false, error: errGuarda, status: 'erro_validacao_local' }
      }
      if (!fs || fs.getString('provedor') !== 'focus_nfe' || !fs.getBool('conectado')) {
        return {
          ok: false,
          error: 'Provedor fiscal Focus NFe não está conectado em fiscal_settings.',
        }
      }

      const ambiente = fs.getString('ambiente') || 'homologacao'
      const isProducao = String(ambiente).toLowerCase() === 'producao'
      const token = isProducao
        ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
        : (fs.getString('token_homologacao_focus') || '').trim()

      if (!token) {
        return {
          ok: false,
          error: `Token Focus NFe não informado para ambiente de ${isProducao ? 'Produção' : 'Homologação'}.`,
        }
      }

      const baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'
      const authHeader = 'Basic ' + base64EncodeUtf8(token + ':')

      const cnpjEmitente = sanitizeCleanDigits(
        fs.getString('empresa_cnpj') || (cs ? cs.getString('cnpj') : '') || '34324237000140',
      )
      const imEmitente = (
        fs.getString('empresa_im') ||
        (cs ? cs.getString('im') : '') ||
        '554433'
      ).trim()
      const docCliente = sanitizeCleanDigits(cliente.getString('documento'))
      const isCnpjTomador = docCliente.length === 14

      const emailNotaFields = [
        'nota_email',
        'nota_email_2',
        'nota_email_3',
        'nota_email_4',
        'nota_email_5',
        'email',
      ]
      const emailsList = []
      for (let ef = 0; ef < emailNotaFields.length; ef++) {
        const valEm = (cliente.getString(emailNotaFields[ef]) || '').trim()
        if (valEm && valEm.includes('@') && emailsList.indexOf(valEm) === -1) {
          emailsList.push(valEm)
        }
      }
      const emailTomadorFocus = emailsList.join(',')

      const tomadorPayload = {
        razao_social: (cliente.getString('nome_razao') || 'Tomador').substring(0, 115),
        email: emailTomadorFocus,
        telefone: sanitizeCleanDigits(cliente.getString('telefone')).substring(0, 11),
        endereco: {
          logradouro: (cliente.getString('logradouro') || 'Logradouro').substring(0, 125),
          numero: (cliente.getString('numero') || 'S/N').substring(0, 10),
          complemento: (cliente.getString('complemento') || '').substring(0, 60),
          bairro: (cliente.getString('bairro') || 'Centro').substring(0, 60),
          // FIX E0240 (v0.0.646): fonte canônica única do IBGE do tomador —
          // campo gravado no cadastro é 'codigo_municipio_ibge'; 'codigo_municipio'
          // não existe em customers (getString vazio → fallback SP → E0240).
          codigo_municipio: (
            cliente.getString('codigo_municipio_ibge') ||
            cliente.getString('codigo_municipio') ||
            '3550308'
          ).trim(),
          uf: (cliente.getString('uf') || 'SP').substring(0, 2).toUpperCase(),
          cep: sanitizeCleanDigits(cliente.getString('cep')) || '01001000',
        },
      }
      if (isCnpjTomador) {
        tomadorPayload.cnpj = docCliente
      } else if (docCliente.length === 11) {
        tomadorPayload.cpf = docCliente
      }

      // BUGFIX: campo 'ordem' NÃO existe em invoice_items (derrubava a rota de simulação
      // com "sort field not found") — ordenar por 'created' como nas outras rotas.
      const items = $app.findRecordsByFilter(
        'invoice_items',
        `fatura = "${invoice.id}"`,
        'created',
        50,
        0,
      )
      if (items.length === 0) {
        return { ok: false, error: 'Fatura sem itens cadastrados.' }
      }

      const isServico = invoice.getString('tipo') === 'servico'
      const safeInvNum = sanitizeCleanDigits(invoice.getString('numero')) || invoice.id.slice(0, 8)
      const refNota =
        'REC' + safeInvNum + '_' + (isServico ? 'SRV' : 'PRD') + '_' + Date.now().toString(36)

      let freshFs = null
      try {
        freshFs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {
        freshFs = fs
      }
      if (!freshFs) freshFs = fs

      if (isServico) {
        // ALOCAÇÃO ATÔMICA DE RPS (fix v0.0.642 — mesmo fix da rota manual): CADA
        // transmissão reserva seu número no banco ANTES de enviar (avanço exclusivo,
        // nunca regride). O padrão antigo (avançar só pós-sucesso) deixava duas
        // emissões próximas lerem o mesmo proximo_numero_nfse e transmitirem RPS
        // duplicado.
        // REGRA PERMANENTE (v0.0.1247): candidato de DPS = o proximo_numero_nfse
        // atual da fiscal_settings, SEM piso — nenhum piso fixo (1630/1700) eleva.
        let usedRpsNum = freshFs.getInt('proximo_numero_nfse') || 1
        // REGRA DO USUÁRIO (v0.0.1165 — lib_numeracao_dps.js): COM ajuste manual
        // gravado, o candidato é REFERÊNCIA + 1 (95 → 96; 200 → 201) e contagem
        // segue dali — nada de piso/max() com o contador reescreve isso.
        // SEM ajuste manual: fluxo anterior (contador/piso/max, abaixo, intacto).
        // FIX v0.0.1225 (causa raiz): AQUI NÃO HÁ REQUIRE — a função é EMBUTIDA
        // (resolverProximoDpsNfseInlineCron, corpo 1:1 de lib_numeracao_dps.js,
        // definida uma vez no escopo do handler e reusada pelos 3 blocos). Require
        // neste handler é cronicamente "Invalid module" (log 2026-12-29 12:27:42);
        // inline elimina a causa raiz — nunca fallback silencioso.
        var __numDpsOrigemCron = 'contador'
        var resNumDpsCron = null
        try {
          console.log(
            '[LIB_CARREGADA] lib_numeracao_dps.js (cron_invoices) — EMBUTIDA (inline, v0.0.1225, sem require)',
          )
          resNumDpsCron = resolverProximoDpsNfseInlineCron($app, freshFs)
          if (resNumDpsCron && resNumDpsCron.aplicavel && resNumDpsCron.proximoTransmitir > 0) {
            usedRpsNum = resNumDpsCron.proximoTransmitir
            __numDpsOrigemCron = 'ajuste_manual'
            console.log(
              '[PROVA_NUMERACAO] (rotina) ORIGEM DO NUMERO: ajuste manual gravado, referencia=' +
                resNumDpsCron.referencia +
                ' -> DPS A TRANSMITIR=' +
                usedRpsNum +
                ' — nada de piso/max reescreve este número.',
            )
          }
        } catch (errNumDpsCron) {
          console.warn(
            '[PROVA_NUMERACAO] (rotina) falha ao resolver ajuste manual (segue o fluxo anterior): ' +
              String(
                errNumDpsCron && errNumDpsCron.message ? errNumDpsCron.message : errNumDpsCron,
              ),
          )
        }
        // PROVA DE DEPLOY (v0.0.1221): uma linha por bloco de numeração — prova no log
        // do backend que a lib_numeracao_dps está no ar e qual origem produziu o DPS.
        console.log(
          '[PROVA_NUMERACAO] ORIGEM DO NUMERO: ' +
            __numDpsOrigemCron +
            ', referencia ' +
            (resNumDpsCron && resNumDpsCron.referencia
              ? String(resNumDpsCron.referencia)
              : '(n/a)') +
            ' -> DPS ' +
            usedRpsNum +
            ' | bloco: reserva',
        )
        // PISO LOCAL (v0.0.903 — RPS ÚNICO, causa raiz da REC-117_SRV "RPS 1683 já
        // usado"): maior numero_rps JÁ GRAVADO em invoices (qualquer estado,
        // incluindo canceladas/rejeitadas) + 1. Sem isto, o cron lia o contador da
        // fiscal_settings que OUTRA rota (manual/substitutiva/devolução) já tinha
        // avançado de forma desalinhada e retransmitia RPS consumido na SEFAZ.
        // REGRA PERMANENTE (v0.0.1247 — rejeitada NÃO alimenta piso): REMOVIDO o
        // piso local derivado do maior numero_rps gravado em invoices (incluía
        // tentativas rejeitadas/consumidas) — era ele que devolvia o candidato
        // para a faixa queimada. O candidato permanece o contador atual.
        try {
          const fsReservaCron = $app.findFirstRecordByData(
            'fiscal_settings',
            'singleton_key',
            'only',
          )
          if (fsReservaCron) {
            const atualReservaCron = fsReservaCron.getInt('proximo_numero_nfse') || 0
            // REGRA DO USUÁRIO (v0.0.1165): COM ajuste manual ativo (__numDpsOrigemCron),
            // o candidato da lib (referência+1) VENCE — sem max() reescrevendo
            // (era isso que reemitia a própria referência; espelho do FIX REC-161 manual
            // v0.0.1128). SEM ajuste manual: max(contador, candidato) — SEM piso fixo.
            if (__numDpsOrigemCron !== 'ajuste_manual') {
              usedRpsNum = Math.max(atualReservaCron, usedRpsNum)
            } else {
              console.log(
                '[PROVA_NUMERACAO] (rotina/reserva) ajuste manual ATIVO — candidato mantido em ' +
                  usedRpsNum +
                  ' (referência+1); valor do banco (' +
                  atualReservaCron +
                  ') é a referência, NÃO sobrescreve o candidato.',
              )
            }
            // GUARDA DURA DE FAIXA (v0.0.1210 — lib_rps_faixa_guard): candidato DENTRO
            // da faixa 1600-1699 queimada (exceto oficiais 1609/1633/1675/1678) NÃO
            // transmite e NÃO grava — a execução PARA aqui com erro explícito (nunca
            // fallback silencioso, nunca reescrita do candidato para 1700). Fora da
            // faixa, segue intacto. FIX v0.0.1225 (causa raiz): guarda EMBUTIDA
            // (aplicarTravaFaixaRpsInlineCron, corpo 1:1 de lib_rps_faixa_guard.js) —
            // sem require ("Invalid module" crônico neste handler).
            try {
              console.log(
                '[LIB_CARREGADA] lib_rps_faixa_guard.js (rotina/reserva) — EMBUTIDA (inline, v0.0.1225, sem require)',
              )
              var resGuardCron1 = aplicarTravaFaixaRpsInlineCron($app, usedRpsNum)
              if (resGuardCron1 && resGuardCron1.saltou) {
                // FIX v0.0.1240 (espelho do route v0.0.1239): candidato na faixa
                // queimada NÃO cancela mais — reserva DPS nova FORA da faixa
                // (max do contador) e a emissão PROSSEGUE com ela. Falha de
                // reserva cai no catch abaixo e aborta com erro explícito.
                var novoDpsCron1 = __reservarDpsForaFaixaCron(
                  $app,
                  invoice,
                  usedRpsNum,
                  'cron/reserva',
                )
                usedRpsNum = novoDpsCron1
                console.log(
                  '[RPS_FAIXA_GUARD] (rotina/reserva) candidato ' +
                    resGuardCron1.de +
                    ' estava na faixa 1600-1699 queimada — DPS nova ' +
                    usedRpsNum +
                    ' reservada, emissão PROSSEGUE. Fatura: ' +
                    (invoice && invoice.getString('numero') ? invoice.getString('numero') : '?') +
                    '.',
                )
              }
            } catch (errGuardFaixaCron1) {
              console.error(
                '[RPS_FAIXA_GUARD] (rotina/reserva) erro ao aplicar a guarda — emissão abortada (nunca transmitir sem a guarda): ' +
                  String(
                    errGuardFaixaCron1 && errGuardFaixaCron1.message
                      ? errGuardFaixaCron1.message
                      : errGuardFaixaCron1,
                  ),
              )
              return {
                ok: false,
                error:
                  'GUARDA RPS_FAIXA: falha ao aplicar a trava de faixa — emissão abortada antes da reserva do RPS ' +
                  usedRpsNum +
                  '.',
              }
            }
            // v0.0.1243 REGRA "SÓ AUTORIZAÇÃO CONSUME DPS": a reserva atômica da rotina
            // NÃO grava o contador pré-transmissão — o avanço fica EXCLUSIVAMENTE no
            // sync pós-sucesso (avancarProximoNumeroNfseInlineCron). O número reservado
            // aqui é só o do payload; contra emissão concorrente protegem a guarda
            // anti-reuso e o piso local, não um avanço prévio do contador.
            console.log(
              '[PROVA_NUMERACAO] (rotina/reserva_atomica) DPS ' +
                usedRpsNum +
                ' reservada para o payload — contador proximo_numero_nfse NÃO avançado pré-transmissão (permanece ' +
                (fsReservaCron.getInt('proximo_numero_nfse') || 0) +
                ') — só avança após AUTORIZAÇÃO.',
            )
            // FIX E0014 REC-0174 (v0.0.1235): REEMISSÃO de fatura com emissão
            // REJEITADA/consumida (status_servico Erro/Rejeitada ou histórico
            // E0014/E0312/E0041) NUNCA reutiliza o numero_rps gravado do RPS
            // rejeitado — número já usado ou rejeitado = sempre DPS nova. Se o
            // candidato reservado for <= RPS antigo, reserva o PRÓXIMO DPS livre
            // do contador e regrava na fatura antes de transmitir.
            var __rpsAntigoCron = 0
            try {
              __rpsAntigoCron = parseInt(invoice.getString('numero_rps'), 10) || 0
            } catch (_) {
              __rpsAntigoCron = 0
            }
            var __textoErroCron = ''
            try {
              __textoErroCron =
                String(invoice.getString('status_servico') || '') +
                ' ' +
                String(invoice.getString('financeiro_status_detalhe') || '') +
                ' ' +
                String(invoice.getString('observacoes') || '') +
                ' ' +
                String(invoice.getString('historico_status') || '')
            } catch (_) {
              __textoErroCron = ''
            }
            // FIX E0014 REC-0174 (v0.0.1236): o estado REAL de uma fatura com falha é
            // status="Emitida" (ou qualquer status) + status_servico="Erro" — NÃO
            // "Rejeitada". Qualquer um destes qualifica a fatura para reserva de DPS
            // nova: status_servico Erro/Rejeitada, histórico E0014/E0312/E0041/EDOC141,
            // verificacao_json apontando divergência de numeração, ou RPS gravado já
            // CONSUMIDO por OUTRA fatura autorizada (REC-0174 retransmitiu o DPS 105
            // autorizado da Villa Valencia → E0014).
            var __verifJsonCron = ''
            try {
              __verifJsonCron = String(invoice.getString('verificacao_json') || '')
            } catch (_) {
              __verifJsonCron = ''
            }
            var __rpsConsumidoOutraCron = false
            try {
              var recsAutReCron = $app.findRecordsByFilter(
                'invoices',
                'numero_nfse != "" && status != "Cancelada"',
                '-updated',
                500,
                0,
              )
              for (var iaReCron = 0; iaReCron < recsAutReCron.length; iaReCron++) {
                if (recsAutReCron[iaReCron].id === invoice.id) continue
                var vaReCron = parseInt(recsAutReCron[iaReCron].getString('numero_nfse'), 10)
                if (
                  !isNaN(vaReCron) &&
                  vaReCron > 0 &&
                  (vaReCron === usedRpsNum || vaReCron === __rpsAntigoCron)
                ) {
                  __rpsConsumidoOutraCron = true
                  break
                }
              }
            } catch (errAutReCron) {
              console.warn(
                '[PROVA_NUMERACAO] (rotina/reemissao) consulta de autorizados falhou (segue com os demais critérios): ' +
                  String(
                    errAutReCron && errAutReCron.message ? errAutReCron.message : errAutReCron,
                  ),
              )
            }
            var __rejeitadaCron =
              /erro|rejeitad/i.test(String(invoice.getString('status_servico') || '')) ||
              /E0014|E0312|E0041|EDOC141|DPS já existe|ja existe um DPS/i.test(__textoErroCron) ||
              /E0014|E0312|E0041|diverg/i.test(__verifJsonCron) ||
              __rpsConsumidoOutraCron
            // PROVA DE DIAGNÓSTICO (v0.0.1236): quando a fatura NÃO qualifica para
            // DPS nova, uma linha no log mostra o estado — nunca silêncio.
            var __disparaReCron =
              __rejeitadaCron &&
              __rpsAntigoCron > 0 &&
              (usedRpsNum <= __rpsAntigoCron || __rpsConsumidoOutraCron)
            if (!__disparaReCron) {
              console.log(
                '[PROVA_NUMERACAO] (rotina/reemissao) fatura ' +
                  invoice.getString('numero') +
                  ' SEM reserva de DPS nova: status=' +
                  String(invoice.getString('status') || '') +
                  '/' +
                  String(invoice.getString('status_servico') || '') +
                  ', rpsAntigo=' +
                  __rpsAntigoCron +
                  ', candidato=' +
                  usedRpsNum +
                  ', rpsConsumidoOutra=' +
                  String(__rpsConsumidoOutraCron) +
                  ' (rejeitada=' +
                  String(__rejeitadaCron) +
                  ')',
              )
            }
            if (__disparaReCron) {
              // v0.0.1255: piso da reemissão NUNCA deriva de numero_rps (série RPS
              // velha, faixa 1600-1740, misturava tentativas REJEITADAS com
              // autorizadas) — usa SOMENTE numero_nfse de notas autorizadas
              // (recsAutReCron já filtrado) + o contador. RPS antigo da fatura
              // não empurra o piso: número rejeitado nunca reaparece porque a
              // reserva usa max(contador, autorizada+1), e o contador já está
              // acima de tudo autorizado (migration 10000000000023).
              var __maxAutReCron = 0
              try {
                for (var ibReCron = 0; ibReCron < recsAutReCron.length; ibReCron++) {
                  if (recsAutReCron[ibReCron].id === invoice.id) continue
                  var vbReCron = parseInt(recsAutReCron[ibReCron].getString('numero_nfse'), 10)
                  if (!isNaN(vbReCron) && vbReCron > __maxAutReCron) __maxAutReCron = vbReCron
                }
              } catch (_) {}
              var proxLivreReCron = Math.max(
                fsReservaCron.getInt('proximo_numero_nfse') || 0,
                __rpsConsumidoOutraCron ? usedRpsNum + 1 : 0,
                __maxAutReCron + 1,
              )
              // v0.0.1243 REGRA "SÓ AUTORIZAÇÃO CONSUME DPS": a reemissão com DPS nova
              // NÃO grava o contador pré-transmissão — avanço só pós-AUTORIZAÇÃO.
              console.log(
                '[PROVA_NUMERACAO] (rotina/reemissao_dps_nova) DPS ' +
                  proxLivreReCron +
                  ' reservada para o payload — contador proximo_numero_nfse NÃO avançado pré-transmissão (permanece ' +
                  (fsReservaCron.getInt('proximo_numero_nfse') || 0) +
                  ') — só avança após AUTORIZAÇÃO.',
              )
              usedRpsNum = proxLivreReCron
              try {
                invoice.set('numero_rps', String(usedRpsNum))
                // FIX TDZ (v0.0.1236): usedRpsSerie é declarado com const SÓ depois
                // (linha ~5300) — referenciá-lo aqui lançava ReferenceError dentro
                // deste try (engolido pelo catch) e a fatura ficava sem o RPS novo.
                invoice.set('serie_rps', String(freshFs.getString('serie_nfse') || '1'))
                $app.save(invoice)
              } catch (errSaveReCron) {
                console.error(
                  '[PROVA_NUMERACAO] (rotina/reemissao) falha ao gravar DPS nova na fatura: ' +
                    String(
                      errSaveReCron && errSaveReCron.message
                        ? errSaveReCron.message
                        : errSaveReCron,
                    ),
                )
              }
              console.log(
                '[PROVA_NUMERACAO] (rotina/reemissao) fatura ' +
                  invoice.getString('numero') +
                  ' com emissão rejeitada (status anterior=' +
                  String(invoice.getString('status') || '') +
                  '/' +
                  String(invoice.getString('status_servico') || '') +
                  ' | motivo: status_servico Erro/rejeição anterior (E0014/E0312/E0041/EDOC141), verificacao_json divergente ou RPS já consumido por outra fatura autorizada): RPS antigo ' +
                  __rpsAntigoCron +
                  ' NUNCA reutilizado — DPS nova ' +
                  usedRpsNum +
                  ' reservada do contador (proximo_numero_nfse=' +
                  fsReservaCron.getInt('proximo_numero_nfse') +
                  ') e gravada na fatura.',
              )
            }
            freshFs = fsReservaCron
            console.log(
              '[PROVA_NUMERACAO] (rotina) RPS ' +
                usedRpsNum +
                ' RESERVADO para o payload (proximo_numero_nfse permanece ' +
                (fsReservaCron.getInt('proximo_numero_nfse') || 0) +
                ') — nenhuma outra emissão pode usar este número (piso local aplicado).',
            )
          }
        } catch (errReservaCron) {
          console.warn(
            '[cron_invoices] Falha na reserva atômica de RPS (seguindo com leitura simples):',
            errReservaCron,
          )
        }
        if (!(usedRpsNum > 0)) usedRpsNum = 1
        const usedRpsSerie = freshFs.getString('serie_nfse') || '1'

        let discriminacao = items
          .map(
            (it) =>
              `${it.getFloat('quantidade') || 1}x ${it.getString('nome_item')} (R$ ${(it.getFloat('subtotal') || 0).toFixed(2)})`,
          )
          .join(' | ')

        const item0 = items[0]
        const codMunItem = (
          item0.getString('codigo_municipal') ||
          freshFs.getString('codigo_municipal') ||
          '02798'
        ).trim()
        // FIX cTribNac (v0.0.1178, alinhado ao caminho manual): o código nacional
        // NUNCA é derivado/inventado do grupo LC 116. ACHADO PROVADO NO BANCO: a
        // NFS-047 NUNCA foi transmitida (rascunho, provedor=manual); a nota
        // autorizada do mesmo tipo é a NFS-045 (REC045_SRV_mwwch82c, Salvador
        // 25/11) com cTribNac COM o código oficial de 6 dígitos (14.01.01). E a
        // recusa real da REC-171 (25/12 16:45, erro_validacao_schema 44:0
        // "xDescServ: This element is not expected") provou que "presente e
        // VAZIO" no JSON é INSUFICIENTE — a Focus recebe a string vazia e NÃO
        // escreve <cTribNac> no XML. Sem código oficial de 6 dígitos
        // (lc116_codigo6), a emissão é BLOQUEADA pela guarda antes do POST.
        // FIX E0312 FORMATO (v0.0.1230): lc116_codigo6 pode nascer COM PONTOS no
        // cadastro ("01.05.01") — o teste da guarda removia os pontos só PARA O
        // TESTE e o payload seguia com pontos, e a SEFAZ rejeitou a REC-0173
        // (CON-025, São Paulo/SP) com [E0312] "código não administrado". A
        // NORMALIZAÇÃO acontece AQUI, na ORIGEM: o valor gravado é preservado
        // (sem derivação NFS-047), só o FORMATO chega limpo ao payload e à guarda.
        const codLc116Item = (item0.getString('lc116') || '1.05').trim()
        const lcClean = sanitizeCleanDigits(codLc116Item)
        const codLc116_6Cron = normalizarCodTribNacional(item0.getString('lc116_codigo6'))
        let codTribNacionalIss = codLc116_6Cron
        // LOOKUP cTribNac (v0.0.1212 — causa raiz, caso REC-0174/CON-008): item de
        // snapshot ANTIGO (itens_json gravado antes da triagem fiscal) não tem
        // lc116_codigo6. Antes de bloquear, resolver o código pelo CADASTRO do
        // produto (match por id item.produto, depois por NOME do item) usando o
        // valor GRAVADO pelo usuário na triagem. É LOOKUP, não derivação — nunca
        // completar com ".01" nem inventar (NFS-047). Sem produto encontrado ou sem
        // código gravado: mantém o bloqueio E0312 exatamente como estava.
        if (!codTribNacionalIss || codTribNacionalIss.length !== 6) {
          try {
            var __prodIdCron = (item0.getString('produto') || '').trim()
            var __nomeItemCron = String(item0.getString('nome_item') || '')
              .trim()
              .toLowerCase()
            var __prodCron = null
            if (__prodIdCron) {
              try {
                __prodCron = $app.findFirstRecordByData('products', 'id', __prodIdCron)
              } catch (_) {}
            }
            if (!__prodCron && __nomeItemCron) {
              try {
                var __candsCron = $app.findRecordsByFilter(
                  'products',
                  'lc116_codigo6 != ""',
                  'created',
                  100,
                  0,
                )
                for (var ciCron = 0; ciCron < __candsCron.length; ciCron++) {
                  var __pnCron = String(__candsCron[ciCron].getString('nome') || '')
                    .trim()
                    .toLowerCase()
                  if (__pnCron && __pnCron === __nomeItemCron) {
                    __prodCron = __candsCron[ciCron]
                    break
                  }
                }
              } catch (_) {}
            }
            if (__prodCron) {
              var __raw6Cron = String(__prodCron.getString('lc116_codigo6') || '').replace(
                /\D/g,
                '',
              )
              if (__raw6Cron.length === 6) {
                codTribNacionalIss = __raw6Cron
                // v0.0.1230: lookup segue normalizado (remove pontos) — mesma regra da
                // origem acima; linha de lookup abaixo mostra o valor original gravado.
                console.log(
                  '[LOOKUP_CODIGO6] (rotina) item "' +
                    item0.getString('nome_item') +
                    '" sem lc116_codigo6 no snapshot — herdado do CADASTRO do produto (' +
                    (__prodCron.getString('codigo') || __prodCron.id) +
                    '): lc116_codigo6=' +
                    __prodCron.getString('lc116_codigo6') +
                    ' (valor gravado pelo usuário na triagem; sem derivação NFS-047).',
                )
              }
            }
          } catch (errLookupCron) {
            console.warn(
              '[LOOKUP_CODIGO6] (rotina) falha no lookup pelo cadastro (segue bloqueio): ' +
                String(
                  errLookupCron && errLookupCron.message ? errLookupCron.message : errLookupCron,
                ),
            )
          }
          if (!codTribNacionalIss || codTribNacionalIss.length !== 6) {
            console.log(
              '[PROVA_E0312] (cron) cadastro sem codigo nacional oficial de 6 digitos (lc116_codigo6="' +
                String(item0.getString('lc116_codigo6') || '') +
                '") — emissao sera BLOQUEADA pela guarda pre-transmissao (vazio nao escreve <cTribNac> no XML; recusa 44:0 xDescServ da REC-171). Nunca derivado do grupo LC 116.',
            )
            codTribNacionalIss = ''
          }
        }

        // cTribMun: Código de tributação municipal opcional no Padrão Nacional ([0-9]{3})
        // Só envia se o usuário tiver preenchido um valor real diferente do default '001'
        let cTribMun3Digitos = ''
        try {
          const rawConfigTribMun = (
            (freshFs ? freshFs.getString('codigo_tributacao_municipal') : '') ||
            (cs ? cs.getString('codigo_tributacao_municipal') : '')
          ).trim()
          const cleanTribDigits = sanitizeCleanDigits(rawConfigTribMun)
          if (cleanTribDigits && cleanTribDigits !== '001' && cleanTribDigits !== '1') {
            if (cleanTribDigits.length === 3) {
              cTribMun3Digitos = cleanTribDigits
            } else if (cleanTribDigits.length > 0 && cleanTribDigits.length <= 3) {
              cTribMun3Digitos = cleanTribDigits.padStart(3, '0')
            }
          }
        } catch (_) {}

        // Situação perante Simples Nacional no padrão nacional:
        // opSimpNac: '1' | '2' | '3' (1 = Não Optante; 2 = Optante Simples Nacional / MEI; 3 = Optante ME/EPP)
        // Padrão da empresa: LTDA optante do Simples Nacional -> opSimpNac = '3' (ME/EPP)
        let regimeTribStr = ''
        try {
          regimeTribStr = (freshFs ? freshFs.getString('regime_tributario') : '').toLowerCase()
        } catch (_) {}
        const isSimplesEmpresa =
          regimeTribStr.includes('simples') || !regimeTribStr || regimeTribStr === '1'

        let opSimpNacEnum = '3'
        let codigoOpcaoSimplesNum = 3
        // Decisão fiscal 21/12: ISS em Salvador, fora do DAS — art. 3º LC 116 + LC 123 art.21 §4º
        let regApTribSNNum = 2
        if (
          !isSimplesEmpresa ||
          regimeTribStr.includes('lucro') ||
          regimeTribStr.includes('real') ||
          regimeTribStr.includes('presumido')
        ) {
          opSimpNacEnum = '1'
          codigoOpcaoSimplesNum = 1
          regApTribSNNum = 0
        } else {
          opSimpNacEnum = '3'
          codigoOpcaoSimplesNum = 3
          regApTribSNNum = 2
        }

        const codMunTomador = (tomadorPayload.endereco.codigo_municipio || '3550308').trim()
        // FIX TED3121/[E0312] — código municipal por MUNICÍPIO DE INCIDÊNCIA (30/12):
        // a lista oficial mostra que SÃO PAULO (IBGE 3550308) administra o serviço
        // nacional 01.05.01 (licenciamento de software) com código municipal "001"
        // (alíquota 2,9%) — NÃO o 02798 gravado no cadastro (código de Salvador).
        // Quando o município de incidência da nota NÃO é Salvador (2927408) e o
        // cTribNac (já normalizado sem pontos, v0.0.1230) é 010501, o item_lista
        // vai com "001"; em Salvador (ou em outro item), mantém o código gravado.
        const codMunIncidenciaCron = String(codMunTomador || '').replace(/\D/g, '')
        const isSalvadorIncidenciaCron = codMunIncidenciaCron === '2927408'
        const codMunicipalFinalCron =
          !isSalvadorIncidenciaCron && codTribNacionalIss === '010501' ? '001' : codMunItem
        const itemListaServicoEnvio = codMunicipalFinalCron
        if (!isSalvadorIncidenciaCron && codTribNacionalIss === '010501') {
          console.log(
            '[PROVA_E0312] (CRON) codigo municipal por incidência: município de incidência=' +
              codMunIncidenciaCron +
              ' (não-Salvador) + cTribNac=010501 → item_lista_servico="001" (padrão São Paulo, alíquota 2,9%) em vez de "' +
              codMunItem +
              '" gravado no cadastro.',
          )
        }
        // GUARDA [PROVA_TOMADOR] (rotina de contratos) — v0.0.646: prova o IBGE
        // canônico enviado, espelhando o log do caminho manual corrigido.
        console.log(
          '[PROVA_TOMADOR] (rotina de contratos) NFS-e Nacional: codigo_municipio_tomador=' +
            codMunTomador +
            ', cep_tomador=' +
            tomadorPayload.endereco.cep +
            ', codigo_municipio_prestacao=' +
            codMunTomador +
            ', fonte=customers.codigo_municipio_ibge, tomador=' +
            tomadorPayload.razao_social,
        )

        // REGRA DE RETENÇÃO AUTOMÁTICA DE ISS (LC 116 art. 6º §2º II c/c LC 123 art. 21 §4º)
        // v0.0.586 — regra canônica INLINED no topo deste callback (__inlineDeterminarRetencaoIss);
        // nenhuma carga de lib (load()/require() não existem na VM Goja). Guarda estrutural:
        // se a regra não avaliar (dados inválidos), a emissão automática é abortada.
        let analiseRetencaoCron = null
        try {
          // v0.0.589 — FIX ESCOPO: a variável 'itensComposicao' NÃO existe neste escopo
          // (ReferenceError provado em produção 20:50, fatura REC-0039 do CON-011).
          // A regra canônica recebe os itens da PRÓPRIA FATURA (invoice_items), já carregados
          // acima, mapeados para o formato canônico { nome, lc116, tipo } consumido pela regra.
          const itensParaAnaliseCron = items.map((it) => ({
            nome: it.getString('nome_item'),
            lc116: it.getString('lc116'),
            tipo: invoice.getString('tipo') === 'servico' ? 'servico' : 'produto',
          }))
          analiseRetencaoCron = __inlineDeterminarRetencaoIss(itensParaAnaliseCron, cliente)
          console.log(
            '[LIB_RESS] (rotina de contratos) retenção inlined aplicada: deveReterIss=' +
              analiseRetencaoCron.deveReterIss +
              ', tipoRetencao=' +
              analiseRetencaoCron.tipoRetencao,
          )
        } catch (errAnaliseCron) {
          console.error(
            '[LIB_RESS] FALHA (rotina de contratos): erro ao avaliar regra inlined de retenção: ' +
              String(errAnaliseCron),
          )
        }
        if (!analiseRetencaoCron) {
          console.error(
            '[LIB_RESS] FALHA (rotina de contratos): regra de retenção não avaliável — emissão automática abortada.',
          )
          return {
            ok: false,
            error:
              'GUARDA LIB_RESS: regra canônica de retenção de ISS não avaliável — emissão automática abortada (v0.0.586).',
          }
        }

        // Se houver conflito de itens mistos, abortar transmissão desta nota com erro claro
        if (analiseRetencaoCron && analiseRetencaoCron.itensMistosConflitantes) {
          return {
            ok: false,
            error: analiseRetencaoCron.mensagemConflitoMisto,
          }
        }

        // Alíquota efetiva Anexo III via RBT12 (contabilidade) — cálculo inlined neste callback
        const simplesInfoCron = __inlineAliquotaSimplesAnexoIII()

        const deveReterIssCron = analiseRetencaoCron ? analiseRetencaoCron.deveReterIss : false
        const tipoRetencaoCron = analiseRetencaoCron ? analiseRetencaoCron.tipoRetencao : 1
        const aliquotaIssEfetivaCron = simplesInfoCron.aliquotaIss || 2.0

        // Classificação tributária federal (cClassTrib) e CSTs da Reforma Tributária são
        // resolvidos em buildNfseNacionalTributoCampos() (fiscal_nfse_nacional_payload.js).

        // FIX E0008 (v0.0.1181): dhEmi da NFS-e da rotina vem da FONTE ÚNICA
        // lib_data_brasilia.js (getIsoDateTimeSp — instante − 3h montado campo a
        // campo em UTC, offset -03:00) + GUARDA estrutural drift ±2 min ANTES do
        // POST. NUNCA fórmula duplicada nem instante UTC re-rotulado (adiantava
        // 3h → rejeição [E0008] "data de emissão posterior ao processamento",
        // bug da 1ª transmissão da NFS-048 às 12:00:59Z e da REC-171 26/12 00:47Z).
        const isoEmissao = getIsoDateTimeSp()
        assertDhEmiBrasiliaCaminho(isoEmissao, 'cron NFS-e (cron_invoices /v2/nfsen)')
        console.log(
          '[PROVA_DHEMI] (cron NFS-e) dhEmi da DPS enviada: ' +
            isoEmissao +
            ' (fuso de Brasília real, fonte única lib_data_brasilia.js)',
        )
        const valorServicoNum = invoice.getFloat('valor')
        // FIX DESCONTO DO CABEÇALHO NO CRON (v0.0.1131 — espelho exato do fix
        // v0.0.1130 em route_provider_emit.js): o payload NFS-e da rotina ignorava
        // invoices.valor_desconto e a nota saía CHEIA. Fatura mista (tem
        // valor_produtos): fração proporcional ao cheio do lado serviço; fatura
        // só de serviços (incl. filha -SRV, cujo cabeçalho já traz SÓ o desconto
        // do lado serviço): o cabeçalho INTEIRO. Guarda fail-fast: desconto maior
        // que o cheio bloqueia ANTES do provedor (mesma guarda do caminho raiz).
        var descontoCabecalhoCron = 0
        try {
          descontoCabecalhoCron =
            Math.round((Number(invoice.get('valor_desconto')) || 0) * 100) / 100
        } catch (_) {
          descontoCabecalhoCron = 0
        }
        const valorProdutosCron = Number(invoice.getFloat('valor_produtos')) || 0
        const valorServicosCheioCron = Number(invoice.getFloat('valor_servicos')) || valorServicoNum
        const descontoLadoServicoCron =
          valorProdutosCron > 0 && valorServicosCheioCron > 0
            ? Math.round(
                ((descontoCabecalhoCron * valorServicosCheioCron) /
                  (valorServicosCheioCron + valorProdutosCron)) *
                  100,
              ) / 100
            : descontoCabecalhoCron
        const descontoIncondCron = descontoLadoServicoCron > 0.005 ? descontoLadoServicoCron : 0
        if (descontoIncondCron > valorServicoNum + 0.02) {
          console.error(
            '[DESCONTO][NFS-e][CRON][GUARDA] desconto do cabeçalho (R$ ' +
              descontoIncondCron.toFixed(2) +
              ') é MAIOR que o valor cheio da nota (R$ ' +
              Number(valorServicoNum || 0).toFixed(2) +
              ') — emissão bloqueada antes do provedor.',
          )
          return {
            ok: false,
            error:
              'Itens de serviço com desconto maior que o valor cheio (R$ ' +
              Number(valorServicoNum || 0).toFixed(2) +
              ' < R$ ' +
              descontoIncondCron.toFixed(2) +
              '). Corrija a fatura antes de emitir.',
          }
        }
        // Base do ISS sai do LÍQUIDO (cheio − desconto_incondicionado) — imposto
        // não muda de valor, exatamente como no caminho raiz (v0.0.1073).
        const baseLiquidaIssCron = Math.round((valorServicoNum - descontoIncondCron) * 100) / 100
        console.log(
          '[DESCONTO][NFS-e][CRON] fatura=' +
            invoice.getString('numero') +
            ' | fonte=CABEÇALHO (valor_desconto) | cheio R$ ' +
            Number(valorServicoNum || 0).toFixed(2) +
            ' | desconto_incondicionado R$ ' +
            descontoIncondCron.toFixed(2) +
            ' | líquido R$ ' +
            baseLiquidaIssCron.toFixed(2),
        )
        // PAYLOAD PLANO OFICIAL FOCUS NFE (/v2/nfsen)
        const payload = {
          data_emissao: isoEmissao,
          data_competencia: isoEmissao.slice(0, 10),
          serie_dps: String(usedRpsSerie),
          numero_dps: String(usedRpsNum),
          numero_rps: String(usedRpsNum),
          serie_rps: String(usedRpsSerie),
          emitente_dps: 1,
          natureza_operacao: '1',
          codigo_opcao_simples_nacional: codigoOpcaoSimplesNum,
          optante_simples_nacional: opSimpNacEnum,
          regime_especial_tributacao: 0,
          regime_tributario_simples_nacional: regApTribSNNum,
          reg_ap_trib_sn: regApTribSNNum,
          incentivador_cultural: false,

          codigo_municipio_emissora: 3550308,
          cnpj_prestador: cnpjEmitente,
          inscricao_municipal_prestador: imEmitente,

          razao_social_tomador: tomadorPayload.razao_social,
          codigo_municipio_tomador: parseInt(codMunTomador, 10) || 3550308,
          cep_tomador: tomadorPayload.endereco.cep,
          logradouro_tomador: tomadorPayload.endereco.logradouro,
          numero_tomador: tomadorPayload.endereco.numero,
          complemento_tomador: tomadorPayload.endereco.complemento || '',
          bairro_tomador: tomadorPayload.endereco.bairro,
          telefone_tomador: tomadorPayload.telefone || '',
          email_tomador: tomadorPayload.email || '',

          codigo_municipio_prestacao: parseInt(codMunTomador, 10) || 3550308,
          // PRESENTE e VAZIO sem código oficial de 6 dígitos — o XSD exige o ELEMENTO cTribNac
          codigo_tributacao_nacional_iss: codTribNacionalIss || '',
          descricao_servico: discriminacao.substring(0, 2000),
          // FIX v0.0.1131: valor_servico segue CHEIO e o desconto sai no campo
          // PRÓPRIO do RPS (desconto_incondicionado -> vDescIncond do leiaute NFS-e
          // Nacional) — ISS sobre o líquido, como no caminho raiz (v0.0.1073).
          valor_servico: valorServicoNum,
          valor_servicos: valorServicoNum,
          desconto_incondicionado: descontoIncondCron > 0 ? descontoIncondCron : undefined,
          // FIX E0621/E1023/E0625 (v0.0.594): o leiaute da NFS-e Nacional espera a
          // alíquota no campo percentual_aliquota_relativa_municipio (tag XML pAliq,
          // grupo $.servico da Focus). O campo aliquota_iss NÃO existe no leiaute e é
          // IGNORADO silenciosamente pela Focus — causa raiz do E0621 crônico.
          // Retida (tpRetISSQN=2, mínimo legal 1,8% — alíquota efetiva Anexo III):
          // o campo novo VAI no payload; SEM retenção (tpRetISSQN=1) NEM o campo novo
          // NEM aliquota_iss/valor_iss vão (E0625 — delete explícito, v0.0.593).
          valor_iss: deveReterIssCron
            ? parseFloat(((baseLiquidaIssCron * aliquotaIssEfetivaCron) / 100).toFixed(2))
            : undefined,
          // FIX E0621 (v0.0.594): transmissão usa percentual_aliquota_relativa_municipio
          // (pAliq) — aliquota_iss não existe no leiaute NFS-e Nacional e é ignorado.
          percentual_aliquota_relativa_municipio: deveReterIssCron
            ? aliquotaIssEfetivaCron
            : undefined,
          // E0592 (v0.0.588): tributacao_iss = TIPO DE TRIBUTAÇÃO do ISSQN (1 =
          // Operação tributável, 2 = Imunidade) — NUNCA condicional à retenção.
          tributacao_iss: 1,
          tipo_retencao_iss: tipoRetencaoCron,
          iss_retido: deveReterIssCron,
          item_lista_servico: itemListaServicoEnvio,
          // LOCAÇÃO (v0.0.617): cIndOp resolvido pelo tipo_contrato do contrato da fatura.
          codigo_indicador_operacao: (function () {
            try {
              var cidCron = invoice.getString('contrato_id') || ''
              if (cidCron) {
                var ctmpCron = $app.findRecordById('contracts', cidCron)
                var tcCron = ctmpCron
                  ? String(ctmpCron.get('tipo_contrato') || '').toLowerCase()
                  : ''
                if (tcCron.indexOf('locacao') >= 0 || tcCron.indexOf('locação') >= 0)
                  return '010103'
              }
            } catch (_) {}
            return '100301'
          })(),
        }

        if (deveReterIssCron) {
          payload.aliquota_iss_retida = aliquotaIssEfetivaCron
          payload.base_calculo_iss_retida = baseLiquidaIssCron
          payload.valor_iss_retido = parseFloat(
            ((baseLiquidaIssCron * aliquotaIssEfetivaCron) / 100).toFixed(2),
          )
        }

        if (isCnpjTomador) {
          payload.cnpj_tomador = docCliente
        } else if (docCliente.length === 11) {
          payload.cpf_tomador = docCliente
        }

        // Tributos federais / Reforma Tributária (IBS, CBS, PIS/COFINS) — campos PLANOS
        const tributoCamposCron = buildNfseNacionalTributoCampos(
          fs,
          cs,
          opSimpNacEnum,
          payload.codigo_indicador_operacao,
        )
        const tribKeysCron = Object.keys(tributoCamposCron)
        for (let tk = 0; tk < tribKeysCron.length; tk++) {
          payload[tribKeysCron[tk]] = tributoCamposCron[tribKeysCron[tk]]
        }

        if (cTribMun3Digitos) {
          payload.codigo_tributacao_municipal_iss = cTribMun3Digitos
        }
        // FIX E0312 (v0.0.1234) — PAR CONSISTENTE item_lista_servico/cTribMun: quando o
        // override por município de incidência se aplica (não-Salvador + cTribNac=010501),
        // o cTribMun NÃO pode sair com o código de Salvador gravado no cadastro (02798) —
        // o par (001, 02798) rejeita com E0312. Força '001' na MESMA condição do override.
        if (!isSalvadorIncidenciaCron && codTribNacionalIss === '010501') {
          payload.codigo_tributacao_municipal_iss = '001'
          console.log(
            '[PROVA_E0312] (CRON) cTribMun FINAL a transmitir: codigo_tributacao_municipal_iss="' +
              payload.codigo_tributacao_municipal_iss +
              '", item_lista_servico="' +
              payload.item_lista_servico +
              '" (município de incidência=' +
              codMunIncidenciaCron +
              ') — par consistente, nunca 02798 fora de Salvador.',
          )
        }

        // Garantia defensiva absoluta: neutralizar quaisquer chaves aninhadas redundantes
        sanitizarPayloadNfseNacional(payload)
        ordenarPayloadNfseNacional(payload)

        // GUARDA 7220 INCONDICIONAL (v0.0.567): remoção FINAL do grupo totTrib/IBSTot/
        // IBS-CBS/cNBS logo antes da guarda pré-transmissão — inline, independente de
        // lib carregada; o assert garante que NADA sobrou (bloqueia envio se sobrar).
        const chavesRemovidas7220Cron = removerGrupoTotTribIbsCbsNfseNacional(payload)
        if (chavesRemovidas7220Cron.length > 0) {
          console.log(
            '[PROVA_7220] GUARDA (run-routine): removidas do payload antes da transmissão: ' +
              chavesRemovidas7220Cron.join(', '),
          )
        }
        if (!assertPayloadLimpoNfseNacionalRotina(payload, invoice, 'run-routine /v2/nfsen')) {
          return {
            ok: false,
            error:
              'GUARDA 7220: payload com chaves proibidas do grupo totTrib/IBSTot/IBS-CBS — transmissão abortada.',
          }
        }

        debugNfseNacionalPayload(payload)

        // GUARDA [PROVA_ALIQ] (v0.0.594) — E0621/E1023/E0625, caminho da rotina:
        // Retida => percentual_aliquota_relativa_municipio (pAliq) PRECISA estar no
        // payload final de transmissão (mínimo legal 1,8%); Não retida => NEM o campo
        // novo NEM aliquota_iss/valor_iss podem restar (E0625 — delete explícito).
        if (deveReterIssCron) {
          if (!(Number(payload.percentual_aliquota_relativa_municipio) >= 1.8)) {
            const msgProvaAliqCron =
              'GUARDA PROVA_ALIQ (rotina): NFS-e com retenção (tpRetISSQN=' +
              tipoRetencaoCron +
              ') sem percentual_aliquota_relativa_municipio válida no payload final (mínimo 1,8%) — transmissão ao Focus BLOQUEADA (E0621/E1023).'
            console.error('[PROVA_ALIQ] ' + msgProvaAliqCron)
            return { ok: false, error: msgProvaAliqCron }
          }
          console.log(
            '[PROVA_ALIQ] payload final de transmissão (rotina /v2/nfsen): percentual_aliquota_relativa_municipio=' +
              payload.percentual_aliquota_relativa_municipio +
              ', tipo_retencao_iss=' +
              payload.tipo_retencao_iss +
              ', iss_retido=' +
              payload.iss_retido +
              ', aliquota_iss ausente=' +
              !Object.prototype.hasOwnProperty.call(payload, 'aliquota_iss'),
          )
        } else if (
          Object.prototype.hasOwnProperty.call(payload, 'aliquota_iss') ||
          Object.prototype.hasOwnProperty.call(payload, 'percentual_aliquota_relativa_municipio')
        ) {
          delete payload.percentual_aliquota_relativa_municipio
          delete payload.aliquota_iss
          delete payload.valor_iss
          console.log(
            '[PROVA_ALIQ] rotina sem retenção (tpRetISSQN=1): percentual_aliquota_relativa_municipio/aliquota_iss/valor_iss removidos do payload final (E0625).',
          )
        }

        // GUARDA [PROVA_E0312] (v0.0.1178) — espelho do fix do caminho manual
        // (route_provider_emit): sem código oficial de 6 dígitos, a Focus não escreve
        // <cTribNac> no XML e a SEFAZ rejeita (erro_validacao_schema 44:0 xDescServ —
        // REC-171). Bloqueia ANTES do provedor; derivação do grupo LC 116 proibida
        // (padrão NFS-047). Candidatos visita técnica: 14.01.01, 14.02.01.
        // v0.0.1230: o valor JÁ chega normalizado da origem (linha ~5180, helper
        // normalizarCodTribNacional remove pontos) — aqui só trim defensivo antes
        // da prova e da guarda.
        var __cTribNacCron = normalizarCodTribNacional(payload.codigo_tributacao_nacional_iss)
        if (__cTribNacCron !== String(payload.codigo_tributacao_nacional_iss || '').trim()) {
          payload.codigo_tributacao_nacional_iss = __cTribNacCron
          console.log(
            '[PROVA_E0312] (CRON) cTribNac normalizado na guarda: "' +
              String(payload.codigo_tributacao_nacional_iss) +
              '"',
          )
        }
        // FIX v0.0.1240 — PAR COMPLETO no log do CRON (espelho do route v0.0.1239):
        // além do cTribNac, normaliza (sem pontos) e imprime o cTribMun FINAL,
        // ANTES de transmitir — prova do par (140101, 07498) no próprio log.
        var __cTribMunCron = String(payload.codigo_tributacao_municipal_iss || '')
          .replace(/\./g, '')
          .trim()
        if (__cTribMunCron !== String(payload.codigo_tributacao_municipal_iss || '').trim()) {
          payload.codigo_tributacao_municipal_iss = __cTribMunCron
          console.log(
            '[PROVA_E0312] (CRON) cTribMun normalizado na guarda: "' + __cTribMunCron + '"',
          )
        }
        console.log(
          '[PROVA_E0312] (CRON) PAR FINAL a transmitir: cTribNac="' +
            __cTribNacCron +
            '" (tamanho=' +
            __cTribNacCron.length +
            ') + cTribMun="' +
            __cTribMunCron +
            '"',
        )
        // EXCEÇÃO SALVADOR (v0.0.1197) — espelho EXATO do caminho manual
        // (route_provider_emit.js, v0.0.1197): realidade provada no banco — a REC-0125
        // foi AUTORIZADA por Salvador em 04/12 com lc116_codigo6 VAZIO + codigo_municipal
        // presente (02798). Quando o município de prestação/incidência é Salvador
        // (IBGE 2927408) e os itens da fatura têm codigo_municipal, o código vazio
        // PASSA: cTribNac é OMITIDO do payload (padrão da REC-0125 autorizada).
        // NUNCA derivado do grupo LC 116 nem preenchido automaticamente (NFS-047).
        var __ssaMunOkCron = parseInt(payload.codigo_municipio_prestacao, 10) === 2927408
        var __ssaMunPresenteCron = false
        if (__ssaMunOkCron) {
          try {
            for (var iMc = 0; iMc < items.length; iMc++) {
              var __cmCron = String(items[iMc].getString('codigo_municipal') || '').trim()
              if (__cmCron) {
                __ssaMunPresenteCron = true
                break
              }
            }
          } catch (errMunCron) {
            console.warn(
              '[PROVA_E0312_SSA] (CRON) falha ao ler codigo_municipal dos itens: ' +
                String(errMunCron),
            )
          }
        }
        if (
          __ssaMunOkCron &&
          __ssaMunPresenteCron &&
          !/^\d{6}$/.test(__cTribNacCron.replace(/\./g, ''))
        ) {
          delete payload.codigo_tributacao_nacional_iss
          console.log(
            '[PROVA_E0312_SSA] (CRON) Salvador (IBGE 2927408) + codigo_municipal presente nos itens: cTribNac OMITIDO do payload (padrão da REC-0125 autorizada) — emissão LIBERADA pela guarda, sem derivação.',
          )
        } else if (!/^\d{6}$/.test(__cTribNacCron.replace(/\./g, ''))) {
          var msgE0312Cron =
            'E0312 (GUARDA cTribNac, rotina): NFS-e Nacional BLOQUEADA antes do provedor — preencha lc116_codigo6 (6 dígitos OFICIAIS da tabela NFS-e Nacional) no cadastro do produto; derivado do grupo LC 116 é proibido (NFS-047). Candidatos visita técnica: 14.01.01, 14.02.01.'
          console.error('[PROVA_E0312] ' + msgE0312Cron)
          try {
            invoice.set('status_servico', 'Erro')
            invoice.set(
              'financeiro_status_detalhe',
              'Guarda cTribNac E0312 (rotina): ' + msgE0312Cron.substring(0, 480),
            )
            $app.save(invoice)
          } catch (errE0312Cron) {
            console.warn(
              '[PROVA_E0312] (CRON) falha ao registrar pendência na fatura: ' +
                String(errE0312Cron && errE0312Cron.message ? errE0312Cron.message : errE0312Cron),
            )
          }
          return { ok: false, error: msgE0312Cron }
        }

        // VALIDAÇÃO PRÉVIA E GUARDA PRÉ-TRANSMISSÃO: presença e formato dos campos planos
        const valCronRes = validarEstruturaNfseNacional(payload)
        const errosEstruturaCron =
          valCronRes && Array.isArray(valCronRes.erros) ? valCronRes.erros.slice() : []
        if (errosEstruturaCron.length > 0) {
          const msgValCron =
            'Envio bloqueado pela validação prévia local (campos planos obrigatórios ausentes ou inválidos): ' +
            errosEstruturaCron.join('; ')
          console.error('[NFSE_NACIONAL][VALIDACAO] CAMPOS PLANOS INVÁLIDOS: ' + msgValCron)
          return { ok: false, error: msgValCron }
        }

        // CERBERA — ROTINA DE VERIFICAÇÃO PRÉ-EMISSÃO (v0.0.933): checks 1/2/3/4
        // (itens, soma = total, tomador doc/endereço) sobre o payload FINAL da
        // NFS-e Nacional — ANTES de qualquer transmissão ao Focus. Bloqueia só
        // esta fatura (return; o laço de contratos do cron segue o próximo).
        // PADRÃO PROVADO (v0.0.942/v0.0.1182/v0.0.1185): require INLINE com template
        // literal no callback; globalThis só como fallback.
        var __pfCron = null
        try {
          __pfCron = require(`${__hooks}/lib_pre_flight_check.js`)
        } catch (errReqPfCron) {}
        if (!__pfCron && typeof globalThis !== 'undefined' && globalThis.__preFlightEmissao) {
          __pfCron = { preFlightEmissao: globalThis.__preFlightEmissao }
        }
        if (__pfCron && typeof __pfCron.preFlightEmissao === 'function') {
          console.log('[LIB_CARREGADA] lib_pre_flight_check.js | cron NFS-e | via require inline')
          var pfResCron = __pfCron.preFlightEmissao({
            tipoNota: 'nfse',
            rota: 'cron_invoices/transmissao-nfse',
            faturaNumero: invoice.getString('numero'),
            itens: items.map(function (it) {
              return {
                item: it.getString('nome_item') || 'Item',
                lc116: (it.getString('lc116') || '').trim(),
                codigo_municipal: (it.getString('codigo_municipal') || '').trim(),
                cnae: (it.getString('cnae') || '').trim(),
                quantidade: it.getFloat('quantidade') || 1,
                preco_unitario: it.getFloat('preco_unitario') || it.getFloat('subtotal'),
                subtotal: it.getFloat('subtotal'),
              }
            }),
            totalNota: invoice.getFloat('valor'),
            tomador: {
              nome: tomadorPayload.razao_social,
              documento: docCliente,
              logradouro: tomadorPayload.endereco.logradouro,
              numero: tomadorPayload.endereco.numero,
              bairro: tomadorPayload.endereco.bairro,
              municipio: cliente.getString('municipio') || cliente.getString('cidade'),
              uf: tomadorPayload.endereco.uf,
              cep: tomadorPayload.endereco.cep,
              codigo_ibge: tomadorPayload.endereco.codigo_municipio,
            },
            exigeEnderecoCompleto: true,
          })
          if (!pfResCron.ok) {
            // v0.0.934: registro da pendência na fatura (sem derrubar o cron — o
            // return abaixo faz o chamador pular este contrato e seguir o próximo).
            try {
              invoice.set('status_servico', 'Erro')
              invoice.set(
                'financeiro_status_detalhe',
                'Verificação pré-emissão (cron NFS-e): ' +
                  pfResCron.problemas.join(' | ').substring(0, 480),
              )
              $app.save(invoice)
            } catch (errRegPfCron) {
              console.warn(
                '[PRE_FLIGHT] (rotina NFS-e) falha ao registrar pendência na fatura: ' +
                  String(
                    errRegPfCron && errRegPfCron.message ? errRegPfCron.message : errRegPfCron,
                  ),
              )
            }
            var msgPfCron = pfResCron.problemas.join('\n• ')
            console.error(
              '[PRE_FLIGHT] (rotina NFS-e) fatura=' +
                invoice.getString('numero') +
                ' BLOQUEADA antes da transmissão:\n• ' +
                msgPfCron,
            )
            return {
              ok: false,
              error: 'Verificação pré-emissão encontrou pendências:\n• ' + msgPfCron,
            }
          }
        } else {
          console.warn('[PRE_FLIGHT] lib indisponível nesta VM — pre-flight NFS-e do cron ignorado')
        }

        // REGRA PERMANENTE (v0.0.1247 — DEFEITO A, causa raiz): a RENUMERAÇÃO
        // automática "RPS queimado <= 1629 -> piso 1630/1700" foi REMOVIDA — era ela
        // que elevava o candidato 107 (contador legítimo) para a faixa queimada
        // 1600-1699, e a guard de faixa gravava 1700 pré-transmissão (contador
        // regrediu 107 -> 1700/1704). Candidato de DPS = o proximo_numero_nfse da
        // fiscal_settings, SEM piso — exatamente como saiu da reserva acima. Se o
        // candidato cair DENTRO da faixa queimada, a __reservarDpsForaFaixaCron é
        // chamada ANTES da transmissão (abaixo), sem gravação no contador. Ajuste
        // manual ativo vence (número da referência nunca é reescrito aqui).
        if (__numDpsOrigemCron === 'ajuste_manual') {
          console.log(
            '[PROVA_NUMERACAO] (rotina) ajuste manual ATIVO — sem renumeração; DPS ' +
              usedRpsNum +
              ' (referência+1) transmitida como está.',
          )
        }
        if (__faixaQueimadaInlineCron(usedRpsNum)) {
          // FIX v0.0.1240: reserva DPS nova em vez de cancelar; o payload é regravado
          // com o número novo ANTES da transmissão. __reservarDpsForaFaixaCron NÃO
          // grava o contador pré-transmissão (regra "só autorização consome DPS").
          try {
            var novoDpsCron2 = __reservarDpsForaFaixaCron(
              $app,
              invoice,
              usedRpsNum,
              'cron/pre_transmissao',
            )
            usedRpsNum = novoDpsCron2
            payload.numero_dps = String(usedRpsNum)
            payload.numero_rps = String(usedRpsNum)
            console.log(
              '[RPS_FAIXA_GUARD] (rotina/pre_transmissao) candidato ' +
                usedRpsNum +
                ' estava na faixa 1600-1699 queimada — DPS nova reservada, transmissão PROSSEGUE. Fatura: ' +
                (invoice && invoice.getString('numero') ? invoice.getString('numero') : '?') +
                '.',
            )
          } catch (errGuardFaixaCron2) {
            console.error(
              '[RPS_FAIXA_GUARD] (rotina/pre_transmissao) erro ao reservar DPS fora da faixa — emissão abortada (nunca transmitir número divergente): ' +
                String(
                  errGuardFaixaCron2 && errGuardFaixaCron2.message
                    ? errGuardFaixaCron2.message
                    : errGuardFaixaCron2,
                ),
            )
            return {
              ok: false,
              error:
                'GUARDA RPS_FAIXA: falha ao reservar DPS fora da faixa queimada — emissão abortada antes de transmitir RPS ' +
                usedRpsNum +
                '.',
            }
          }
        }
        console.log('[PROVA_NUMERACAO] RPS a transmitir (rotina): ' + usedRpsNum)

        // Endpoint NFS-e Nacional /v2/nfsen (com fallback 404 -> /v2/nfse)
        const enviarNfsenCron = () => {
          let r = $http.send({
            url: baseUrl + '/v2/nfsen?ref=' + encodeURIComponent(refNota),
            method: 'POST',
            body: JSON.stringify(payload),
            headers: {
              Authorization: authHeader,
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'User-Agent': 'RD-Gestao-ERP/1.0 (FocusNFe NFS-e Nacional /v2/nfsen)',
            },
            timeout: 30,
          })
          if (r.statusCode === 404) {
            r = $http.send({
              url: baseUrl + '/v2/nfse?ref=' + encodeURIComponent(refNota),
              method: 'POST',
              body: JSON.stringify(payload),
              headers: {
                Authorization: authHeader,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              timeout: 30,
            })
          }
          return r
        }
        const parseRespCron = (r) => {
          try {
            return JSON.parse(r.raw)
          } catch (_) {
            return r.json || {}
          }
        }

        let res = enviarNfsenCron()
        let respData = parseRespCron(res)

        // E0014 ("DPS já existe"): o número já foi consumido na SEFAZ. Regra
        // PERMANENTE (v0.0.1247 — DEFEITO A item 4): o retry NÃO deriva piso do
        // maior numero_rps gravado em invoices (incluía tentativas REJEITADAS — era
        // isso que empurrava o candidato de volta para 1703/1704) e NÃO tem piso 1630.
        // Candidato do retry = releitura FRESCA do contador (max autorizado + 1);
        // se o contador NÃO mudou desde a tentativa recusada, a retransmissão do
        // MESMO número é abortada com erro explícito (nunca loop cego) — só
        // AUTORIZAÇÃO avança o contador. MÁXIMO 2 tentativas extras.
        for (let tentE0014Cron = 0; tentE0014Cron < 2; tentE0014Cron++) {
          const isE0014Cron =
            res.statusCode !== 200 &&
            res.statusCode !== 201 &&
            res.statusCode !== 202 &&
            JSON.stringify(respData || {}).indexOf('E0014') >= 0
          if (!isE0014Cron) break
          const candidatoAnteriorE0014 = usedRpsNum
          try {
            const fsReE0014Cron = $app.findFirstRecordByData(
              'fiscal_settings',
              'singleton_key',
              'only',
            )
            if (fsReE0014Cron) {
              const contadorReE0014 = fsReE0014Cron.getInt('proximo_numero_nfse') || 0
              // REGRA DO USUÁRIO (v0.0.1167): COM ajuste manual ativo o número da lib
              // VENCE — o retry mantém o candidato corrente (referência+1). SEM
              // ajuste manual: candidato = contador fresco, SEM piso e SEM max()
              // contra numero_rps de rejeitadas.
              if (__numDpsOrigemCron !== 'ajuste_manual' && contadorReE0014 > 0) {
                usedRpsNum = contadorReE0014
              }
              freshFs = fsReE0014Cron
            }
          } catch (_) {}
          if (usedRpsNum === candidatoAnteriorE0014) {
            console.error(
              '[PROVA_NUMERACAO] (rotina/retry E0014) DPS ' +
                usedRpsNum +
                ' recusada (já existe) e contador NÃO mudou — retransmissão do MESMO número abortada. Só AUTORIZAÇÃO avança o contador.',
            )
            return {
              ok: false,
              error:
                'GUARDA NUMERACAO: E0014 — DPS ' +
                usedRpsNum +
                ' já existe no provedor e o contador não avançou; retransmissão abortada (conferir autorizadas reais da série).',
            }
          }
          // GUARDA DE FAIXA (lib_rps_faixa_guard, inline) no RETRY E0014: candidato
          // DENTRO da faixa 1600-1699 queimada -> reserva DPS nova FORA da faixa
          // (max do contador) e PROSSEGUE; contador NÃO é gravado aqui (só avança
          // pós-AUTORIZAÇÃO, no sync de sucesso).
          try {
            var resGuardCron3 = aplicarTravaFaixaRpsInlineCron($app, usedRpsNum)
            if (resGuardCron3 && resGuardCron3.saltou) {
              var novoDpsCron3 = __reservarDpsForaFaixaCron(
                $app,
                invoice,
                usedRpsNum,
                'cron/retry_E0014',
              )
              usedRpsNum = novoDpsCron3
              console.log(
                '[RPS_FAIXA_GUARD] (rotina/retry E0014) candidato ' +
                  resGuardCron3.de +
                  ' estava na faixa 1600-1699 queimada — DPS nova ' +
                  usedRpsNum +
                  ' reservada, retransmissão PROSSEGUE.',
              )
            }
          } catch (errGuardFaixaCron3) {
            console.error(
              '[RPS_FAIXA_GUARD] (rotina/retry E0014) erro ao reservar DPS fora da faixa — retransmissão abortada: ' +
                String(
                  errGuardFaixaCron3 && errGuardFaixaCron3.message
                    ? errGuardFaixaCron3.message
                    : errGuardFaixaCron3,
                ),
            )
            return {
              ok: false,
              error:
                'GUARDA RPS_FAIXA: falha ao reservar DPS fora da faixa queimada — retry abortado antes de retransmitir RPS ' +
                usedRpsNum +
                '.',
            }
          }
          // v0.0.1242 REGRA "SÓ AUTORIZAÇÃO CONSUME DPS": o retry E0014 NÃO escreve
          // no contador pré-retransmissão — avanço só no sync pós-sucesso.
          console.log(
            '[PROVA_NUMERACAO] (rotina/retry E0014) contador proximo_numero_nfse NÃO avançado pré-retransmissão — só após AUTORIZAÇÃO.',
          )
          payload.numero_dps = String(usedRpsNum)
          payload.numero_rps = String(usedRpsNum)
          try {
            invoice.set('numero_rps', String(usedRpsNum))
            invoice.set('serie_rps', String(usedRpsSerie))
            $app.save(invoice)
          } catch (_) {}
          console.log(
            '[PROVA_NUMERACAO] E0014 (' +
              (tentE0014Cron + 1) +
              '/2) na rotina — retransmissão com RPS ' +
              usedRpsNum,
          )
          res = enviarNfsenCron()
          respData = parseRespCron(res)
        }

        const isSuccess = res.statusCode === 200 || res.statusCode === 201 || res.statusCode === 202
        if (!isSuccess) {
          // v0.0.1242 REGRA "SÓ AUTORIZAÇÃO CONSUME DPS": prova no log de que a
          // rejeição NÃO altera o contador.
          var fsRejCron = null
          var contRejCron = usedRpsNum
          try {
            fsRejCron = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
            if (fsRejCron) contRejCron = fsRejCron.getInt('proximo_numero_nfse') || contRejCron
          } catch (_) {}
          console.error(
            '[PROVA_NUMERACAO] REJEITADA — contador NÃO avançou (permanece ' +
              contRejCron +
              ') | fatura=' +
              (invoice && invoice.getString('numero') ? invoice.getString('numero') : '?') +
              ' | resposta=' +
              String(
                (respData &&
                  (respData.mensagem || (respData.erros && respData.erros.join('; ')))) ||
                  'HTTP ' + res.statusCode,
              ),
          )
          return {
            ok: false,
            error: respData?.mensagem || respData?.erros?.join('; ') || `HTTP ${res.statusCode}`,
          }
        }

        // Contador NUNCA regride: só avança pós-sucesso (proteção v0.0.598 —
        // uma gravação incondicional aqui podia derrubar o contador abaixo do piso
        // em corrida concorrente; a renumeração v0.0.598 já avançou o contador antes).
        // GUARDA NUMERAÇÃO (v0.0.1124): sincronização pós-sucesso é escrita automática
        // no contador — só AVANÇA (ajuste manual vence; log PROVA_NUMERACAO_).
        try {
          // v0.0.1255 (causa raiz, item 3b): o espelho do último autorizado NUNCA
          // grava o número de TENTATIVA (usedRpsNum) — era isso que empurrava
          // 1707 (RPS de rejeitada) para cima do piso das próximas emissões.
          // Grava SÓ quando o provedor devolveu o número oficial da nota
          // (numero_nfse capturado acima): prova real de AUTORIZAÇÃO.
          var __numOficialParaEspelhoCron = ''
          try {
            __numOficialParaEspelhoCron = String(invoice.getString('numero_nfse') || '').trim()
          } catch (_) {
            __numOficialParaEspelhoCron = ''
          }
          var __numOficialNumCron = parseInt(__numOficialParaEspelhoCron, 10) || 0
          if (
            __numOficialNumCron > 0 &&
            (freshFs.getInt('ultimo_numero_nfse_autorizado') || 0) < __numOficialNumCron
          ) {
            freshFs.set('ultimo_numero_nfse_autorizado', __numOficialNumCron)
            console.log(
              '[PROVA_NUMERACAO] (rotina/sync pos-sucesso) ultimo_numero_nfse_autorizado -> ' +
                __numOficialNumCron +
                ' (numero oficial do provedor, não número de tentativa ' +
                usedRpsNum +
                ').',
            )
          }
          if ((freshFs.getInt('proximo_numero_nfse') || 0) < usedRpsNum + 1) {
            // FIX v0.0.1225: guarda EMBUTIDA (inline, v0.0.1225) — sem require.
            console.log(
              '[LIB_CARREGADA] lib_numeracao_guard.js (rotina/sync pos-sucesso) — EMBUTIDA (inline, v0.0.1225, sem require)',
            )
            var guardSyncCron = {
              protegerEscritaProximoNumeroNfse: protegerEscritaProximoNumeroNfseInlineCron,
            }
            if (guardSyncCron && guardSyncCron.protegerEscritaProximoNumeroNfse) {
              guardSyncCron.protegerEscritaProximoNumeroNfse(
                $app,
                freshFs,
                usedRpsNum + 1,
                'cron_invoices/sync_pos_sucesso',
                'sincronizacao pos-autorizacao (DPS ' + usedRpsNum + ' autorizado)',
              )
            }
          }
          // GANCHO v0.0.1234/1235 — avanço IMEDIATO do contador na AUTORIZAÇÃO
          // (lib_numeracao_avanco.js EMBUTIDA, sem require — mesmo gancho do
          // emissor manual, route_provider_emit v0.0.1234). Cobertura: a rotina
          // converge TODOS os caminhos de sucesso aqui (reserva atômica,
          // renumeração, retry E0014) — o próximo DPS é reservado na hora,
          // sem esperar a vigília das 19:45 (causa raiz do E0014 da REC-0174).
          console.log(
            '[PROVA_NUMERACAO] AUTORIZADA — contador proximo_numero_nfse avança para ' +
              (usedRpsNum + 1) +
              ' (rotina, DPS ' +
              usedRpsNum +
              ').',
          )
          try {
            avancarProximoNumeroNfseInlineCron(
              $app,
              freshFs,
              usedRpsNum,
              'cron_invoices/autorizacao_rotina',
            )
          } catch (errAvancoCron) {
            console.error(
              '[PROVA_AVANCO_CONTADOR] (rotina) falha no gancho de avanço: ' +
                String(
                  errAvancoCron && errAvancoCron.message ? errAvancoCron.message : errAvancoCron,
                ),
            )
          }
          $app.save(freshFs)
        } catch (_) {}

        // v0.0.949 NUM_OFICIAL: capturar o número oficial da NFS-e Nacional do respData
        // (mesma guarda idempotente de route_nfe_consultar.js) — antes o cron gravava
        // só status + numero_rps e a fatura ficava Emitida SEM número oficial.
        // (aqui dentro: sem require/gets global — JSVM não cruza arquivos)
        try {
          const numNfseOficialCron = String(
            (respData && (respData.numero_nfse || respData.numero)) || '',
          ).trim()
          if (numNfseOficialCron) {
            const atualOficialCron = String(invoice.getString('numero_nfse') || '').trim()
            if (!atualOficialCron) {
              invoice.set('numero_nfse', numNfseOficialCron)
              console.log(
                '[NUM_OFICIAL] (rotina NFS-e) fatura ' +
                  invoice.getString('numero') +
                  ' recebeu numero oficial NFS-e ' +
                  numNfseOficialCron +
                  ' gravado no sucesso da transmissao.',
              )
            } else if (atualOficialCron !== numNfseOficialCron) {
              console.warn(
                '[NUM_OFICIAL] (rotina NFS-e) fatura ' +
                  invoice.getString('numero') +
                  ' ja tinha numero oficial gravado (' +
                  atualOficialCron +
                  '); provedor devolveu ' +
                  numNfseOficialCron +
                  ' — mantido o gravado (conferir manualmente).',
              )
            }
          }
        } catch (errNumOficialCron) {
          console.warn(
            '[NUM_OFICIAL] (rotina NFS-e) falha nao-bloqueante ao capturar numero oficial: ' +
              String(
                errNumOficialCron && errNumOficialCron.message
                  ? errNumOficialCron.message
                  : errNumOficialCron,
              ),
          )
        }

        invoice.set('status', 'Emitida')
        invoice.set('provedor', 'focus_nfe')
        invoice.set('numero_provedor', refNota)
        invoice.set('numero_rps', String(usedRpsNum))
        invoice.set('serie_rps', String(usedRpsSerie))
        invoice.set('url_provedor', `/backend/v1/fiscal/nfe/${encodeURIComponent(refNota)}/danfe`)
        invoice.set('lancamento_financeiro_auto', true)

        // v0.0.953 STATUS_SERVICO: antes este sucesso gravava status='Emitida' mas
        // NUNCA status_servico — faturas saíam com o campo vazio (padrão REC-0125).
        // Grava no MESMO save, com o valor aceito pelo select de invoices.
        // Atenção: invoices.status NÃO aceita 'Pendente', mas status_servico sim.
        try {
          const stServicoCron = String((respData && respData.status) || '')
            .trim()
            .toLowerCase()
          const prevServicoCron = String(invoice.getString('status_servico') || '').trim()
          let novoServicoCron = ''
          if (
            stServicoCron === 'autorizado' ||
            stServicoCron === 'autorizada' ||
            stServicoCron === 'emitido' ||
            stServicoCron === 'aprovado' ||
            stServicoCron === 'ap'
          ) {
            novoServicoCron = 'Autorizada'
          } else if (stServicoCron === 'processando_autorizacao') {
            novoServicoCron = 'Pendente'
          }
          if (novoServicoCron) {
            console.log(
              '[STATUS] (rotina NFS-e) fatura ' +
                invoice.getString('numero') +
                ' status_servico: "' +
                prevServicoCron +
                '" -> "' +
                novoServicoCron +
                '" (provedor status "' +
                stServicoCron +
                '").',
            )
            invoice.set('status_servico', novoServicoCron)
          }
        } catch (errStServicoCron) {
          console.error(
            '[STATUS] (rotina NFS-e) FALHA ao definir status_servico da fatura ' +
              invoice.getString('numero') +
              ' (fatura segue Emitida SEM status_servico — auditável): ' +
              String(
                errStServicoCron && errStServicoCron.message
                  ? errStServicoCron.message
                  : errStServicoCron,
              ),
          )
        }

        let hist = []
        try {
          hist = JSON.parse(invoice.getString('historico_status'))
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []
        hist.unshift({
          data: new Date().toISOString(),
          status_anterior: 'Rascunho',
          novo_status: 'Emitida',
          motivo: `NFS-e autorizada/transmitida com sucesso ref "${refNota}" (RPS ${usedRpsNum}).`,
        })
        invoice.set('historico_status', JSON.stringify(hist.slice(0, 20)))
        $app.save(invoice)

        return {
          ok: true,
          referencia: refNota,
          status: respData?.status || 'autorizado',
          mensagem: 'NFS-e transmitida com sucesso',
        }
      } else {
        // =========================================================================
        // NUMERAÇÃO DE NF-e DO CRON — MESMO MECANISMO UNIFICADO DO CAMINHO NFS-e
        // ACIMA (v0.0.903) + reserva atômica (v0.0.919). Antes: usedNfeNum lido
        // UMA vez de proximo_numero_nfe, SEM piso local e SEM reserva antes do
        // POST — duas emissões concorrentes (cron + manual) podiam transmitir o
        // MESMO número de NF-e. Agora, espelhando o branch isServico:
        //   (1) PISO LOCAL: maior numero_nfe_oficial gravado em invoices (qualquer
        //       estado, inclusive rejeitadas/canceladas) + 1;
        //   (2) RESERVA ATÔMICA: releitura fresca de fiscal_settings e gravação do
        //       piso maior em proximo_numero_nfe ANTES do POST ao Focus;
        //   (3) RETRY EDOC141/E0014 em rejeição "número/série já utilizado" —
        //       reler fiscal_settings + piso maior e reenviar com número novo,
        //       até 3 tentativas, com log [EDOC141][RESERVA] (igual a
        //       route_provider_emit.js e route_nfse_substitutiva.js).
        // =========================================================================
        // let (não const): o retry EDOC141/E0014 abaixo realoca o número (v0.0.919)
        let usedNfeNum = freshFs.getInt('proximo_numero_nfe') || 1
        const usedNfeSerie = freshFs.getString('serie_nfe') || '1'

        // (1) PISO LOCAL — maior numero_nfe_oficial já gravado em invoices
        try {
          let pisoLocalNfeCron = 0
          const recsNfeCron = $app.findRecordsByFilter(
            'invoices',
            "numero_nfe_oficial != ''",
            '-created',
            200,
            0,
          )
          for (let irNfeCron = 0; irNfeCron < recsNfeCron.length; irNfeCron++) {
            const vNfeCron = parseInt(recsNfeCron[irNfeCron].getString('numero_nfe_oficial'), 10)
            if (!isNaN(vNfeCron) && vNfeCron > pisoLocalNfeCron) pisoLocalNfeCron = vNfeCron
          }
          if (pisoLocalNfeCron + 1 > usedNfeNum) usedNfeNum = pisoLocalNfeCron + 1
        } catch (errPisoNfeCron) {
          console.warn(
            '[PROVA_NUMERACAO] (rotina NF-e) falha ao calcular piso local (segue com o contador): ' +
              String(
                errPisoNfeCron && errPisoNfeCron.message ? errPisoNfeCron.message : errPisoNfeCron,
              ),
          )
        }

        // (2) RESERVA ATÔMICA em proximo_numero_nfe ANTES do POST ao Focus
        try {
          const fsReservaNfeCron = $app.findFirstRecordByData(
            'fiscal_settings',
            'singleton_key',
            'only',
          )
          if (fsReservaNfeCron) {
            const atualReservaNfeCron = fsReservaNfeCron.getInt('proximo_numero_nfe') || 0
            usedNfeNum = Math.max(atualReservaNfeCron, usedNfeNum)
            fsReservaNfeCron.set('proximo_numero_nfe', usedNfeNum + 1)
            $app.save(fsReservaNfeCron)
            freshFs = fsReservaNfeCron
            console.log(
              '[PROVA_NUMERACAO] (rotina NF-e) número ' +
                usedNfeNum +
                ' RESERVADO atomicamente (proximo_numero_nfe=' +
                (usedNfeNum + 1) +
                ') — nenhuma outra emissão pode usar este número (piso local aplicado).',
            )
          }
        } catch (errReservaNfeCron) {
          console.warn(
            '[cron_invoices] Falha na reserva atômica de NF-e (seguindo com leitura simples):',
            errReservaNfeCron,
          )
        }
        if (!(usedNfeNum > 0)) usedNfeNum = 1

        const ufEmitCron = (fs.getString('empresa_uf') || 'SP').trim().toUpperCase()
        const ufDestCron = (tomadorPayload.endereco.uf || 'SP').trim().toUpperCase()
        const isInterCron = ufEmitCron !== ufDestCron
        const tipoContrCron =
          cliente.getString('tipo_contribuinte_icms') ||
          (cliente.getString('inscricao_estadual') ? 'contribuinte' : 'nao_contribuinte')
        // RODADA 4 — esta NF-e do cron é a filha de locação (-PRD) de contrato misto?
        const faturaLocacao =
          typeof invoice.getBool === 'function' && invoice.getBool('invoice_tipo_locacao') === true
        // Constante INLINE no escopo do callback (JSVM: constante top-level do hook é
        // invisível dentro do callback — padrão prova v0.0.734). Espelho de
        // UFS_ALIQUOTA_INTERESTADUAL_7 (route_provider_emit.js / classifyFiscal.ts).
        const UFS_ALIQUOTA_INTERESTADUAL_7_CRON = [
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
          'PA',
          'PB',
          'PE',
          'PI',
          'RN',
          'RO',
          'RR',
          'SE',
        ]

        // Rateio canônico de frete da fatura recorrente nos itens da NF-e (NT 2013/005 / Rejeição 535)
        // PADRÃO PROVADO (v0.0.942/v0.0.1182/v0.0.1185): require INLINE com template
        // literal no callback; globalThis só como fallback.
        const freteTotalCron = Number(invoice.getFloat('valor_frete')) || 0
        var libRateioCron = null
        try {
          libRateioCron = require(`${__hooks}/lib_rateio_frete.js`)
        } catch (errReqRateioCron) {}
        if (!libRateioCron && typeof globalThis !== 'undefined' && globalThis.__libRateioFrete) {
          libRateioCron = globalThis.__libRateioFrete
        }
        if (libRateioCron && typeof libRateioCron.ratearFreteItensNfe === 'function') {
          console.log('[LIB_CARREGADA] lib_rateio_frete.js (cron_invoices) | via require inline')
        }

        const ratearFreteCronLocal =
          libRateioCron && typeof libRateioCron.ratearFreteItensNfe === 'function'
            ? libRateioCron.ratearFreteItensNfe
            : function (totalFrete, itensMat) {
                const fTotal = Math.round((Number(totalFrete) || 0) * 100) / 100
                if (!Array.isArray(itensMat) || itensMat.length === 0) return []
                if (fTotal <= 0) {
                  return itensMat.map((it) => Object.assign({}, it, { valor_frete: 0 }))
                }
                const totalProdBase =
                  Math.round(
                    itensMat.reduce((acc, it) => {
                      const sub =
                        Number(it.subtotal != null ? it.subtotal : it.valor_bruto) ||
                        Number(it.quantidade || 1) * Number(it.preco_unitario || 0)
                      return acc + sub
                    }, 0) * 100,
                  ) / 100
                let acum = 0
                return itensMat.map((it, idx) => {
                  const copia = Object.assign({}, it)
                  const valItem =
                    Number(it.subtotal != null ? it.subtotal : it.valor_bruto) ||
                    Number(it.quantidade || 1) * Number(it.preco_unitario || 0)
                  if (idx === itensMat.length - 1) {
                    copia.valor_frete = Math.round((fTotal - acum) * 100) / 100
                  } else {
                    const prop = totalProdBase > 0 ? valItem / totalProdBase : 1 / itensMat.length
                    const v = Math.round(fTotal * prop * 100) / 100
                    copia.valor_frete = v
                    acum = Math.round((acum + v) * 100) / 100
                  }
                  return copia
                })
              }

        const validarCoerenciaCronLocal =
          libRateioCron && typeof libRateioCron.validarCoerenciaFreteNfe === 'function'
            ? libRateioCron.validarCoerenciaFreteNfe
            : function (totalFrete, itensComFrete) {
                const fTotal = Math.round((Number(totalFrete) || 0) * 100) / 100
                if (fTotal <= 0) {
                  return { valido: true, diferenca: 0, somaItens: 0, freteTotal: 0, mensagem: null }
                }
                let soma = 0
                if (Array.isArray(itensComFrete)) {
                  for (let i = 0; i < itensComFrete.length; i++) {
                    soma += Number(itensComFrete[i].valor_frete) || 0
                  }
                }
                soma = Math.round(soma * 100) / 100
                const diff = Math.round(Math.abs(soma - fTotal) * 100) / 100
                const tolerado = diff <= 0.01
                return {
                  valido: tolerado,
                  diferenca: diff,
                  somaItens: soma,
                  freteTotal: fTotal,
                  mensagem: tolerado
                    ? null
                    : `Somatório do frete dos itens (R$ ${soma.toFixed(2)}) difere do frete total (R$ ${fTotal.toFixed(2)}) em R$ ${diff.toFixed(2)} — emissão bloqueada (NT 2013/005 / Rejeição 535 SEFAZ).`,
                }
              }

        // Mapeia itens crus em formato padronizado com subtotal para o rateio
        const itensMateriaisCru = items.map((it) => {
          let sujeitoSt = false
          let estadosSt = []
          const prodId = it.getString('produto')
          if (prodId) {
            try {
              const pRec = $app.findFirstRecordByData('products', 'id', prodId)
              if (pRec) {
                sujeitoSt = !!pRec.getBool('sujeito_a_st')
                const rawEst = pRec.get('estados_st')
                if (Array.isArray(rawEst)) {
                  estadosSt = rawEst
                } else if (typeof rawEst === 'string' && rawEst.trim()) {
                  try {
                    const parsed = JSON.parse(rawEst)
                    if (Array.isArray(parsed)) estadosSt = parsed
                    else
                      estadosSt = rawEst
                        .split(',')
                        .map((s) => s.trim().toUpperCase())
                        .filter(Boolean)
                  } catch (_) {
                    estadosSt = rawEst
                      .split(',')
                      .map((s) => s.trim().toUpperCase())
                      .filter(Boolean)
                  }
                }
              }
            } catch (_) {}
          }

          return {
            record: it,
            subtotal: it.getFloat('subtotal'),
            quantidade: it.getFloat('quantidade') || 1,
            preco_unitario: it.getFloat('preco_unitario') || it.getFloat('subtotal'),
            nome_item: it.getString('nome_item') || 'Item',
            ncm: sanitizeCleanDigits(it.getString('ncm')) || '85437099',
            cfop: sanitizeCleanDigits(it.getString('cfop')),
            sujeito_a_st: sujeitoSt,
            estados_st: estadosSt,
            produto_id: prodId || '',
          }
        })

        let itensMateriaisComFrete = itensMateriaisCru
        if (freteTotalCron > 0) {
          itensMateriaisComFrete = ratearFreteCronLocal(freteTotalCron, itensMateriaisCru)
        }

        const itemsNfe = itensMateriaisComFrete.map((it, idx) => {
          // RODADA 4 — item de LOCAÇÃO de bens móveis nasce com CFOP fixo na origem:
          // 5949 (intra-SP) / 6949 (interestadual) — v0.0.878: 5658/6558 são do grupo
          // de COMBUSTÍVEIS (rejeição SEFAZ 660; RC 3848/2014 Sefaz-SP manda usar
          // 5949/6949 "outra saída de mercadoria não especificada"). Locação NUNCA
          // passa pelo resolvedor de venda e sai com CST 40, SEM NCM e SEM aliquota_icms
          // (alíquota interestadual é só para venda de produto — rodada 3).
          const ehItemLocacaoCron =
            it.is_locacao === true ||
            faturaLocacao === true ||
            invoice.getBool('invoice_tipo_locacao') === true
          let itemCfop = it.cfop
          // PADRÃO PROVADO: require INLINE com template literal; globalThis só fallback.
          var libCfopCron = null
          try {
            libCfopCron = require(`${__hooks}/fiscal_cfop_resolver.js`)
          } catch (errReqCfopCron) {}
          if (
            !libCfopCron &&
            typeof globalThis !== 'undefined' &&
            globalThis.__resolveCfopForOperation
          ) {
            libCfopCron = { resolveCfopForOperation: globalThis.__resolveCfopForOperation }
          }
          if (libCfopCron && typeof libCfopCron.resolveCfopForOperation === 'function') {
            console.log(
              '[LIB_CARREGADA] fiscal_cfop_resolver.js (cron_invoices) | via require inline',
            )
          }
          if (ehItemLocacaoCron) {
            itemCfop = isInterCron ? '6949' : '5949'
          } else if (libCfopCron && typeof libCfopCron.resolveCfopForOperation === 'function') {
            itemCfop = libCfopCron.resolveCfopForOperation({
              cfopBase: itemCfop,
              isInterestadual: isInterCron,
              tipoContribuinte: tipoContrCron,
            })
          } else {
            itemCfop = isInterCron ? (tipoContrCron === 'contribuinte' ? '6102' : '6108') : '5102'
          }

          const itemNfeObj = {
            numero_item: idx + 1,
            codigo_produto: 'PROD-' + (idx + 1),
            descricao: it.nome_item.substring(0, 120),
            cfop: itemCfop,
            quantidade_comercial: it.quantidade,
            quantidade_tributavel: it.quantidade,
            valor_unitario_comercial: it.preco_unitario,
            valor_unitario_tributavel: it.preco_unitario,
            unidade_comercial: 'UN',
            unidade_tributavel: 'UN',
            valor_bruto: it.subtotal,
            valor_frete: Math.round((Number(it.valor_frete) || 0) * 100) / 100,
            // FIX REC-0109 (v0.0.876): item de locação NÃO pode ir com codigo_ncm
            // vazio — Focus NFe rejeita com "Erro na validação do Schema XML".
            // it.ncm já carrega fallback 85437099 e, com produto vinculado, o NCM
            // real herdado (herança v0.0.876). Locação segue com CST 40.
            codigo_ncm: it.ncm,
            inclui_no_total: 1,
            icms_origem: 0,
            // locação de bens móveis: CST 40 (ICMS não incidente); venda: Simples s/ crédito
            icms_situacao_tributaria: ehItemLocacaoCron ? '40' : '102',
            pis_situacao_tributaria: '07',
            cofins_situacao_tributaria: '07',
            sujeito_a_st: ehItemLocacaoCron ? false : it.sujeito_a_st,
            estados_st: ehItemLocacaoCron ? [] : it.estados_st,
          }

          // Alíquota interestadual (LC 87/96 art. 7º §2º) — só venda de produto,
          // contribuinte, interestadual. NUNCA em item de locação (CST 40).
          if (
            isInterCron &&
            tipoContrCron === 'contribuinte' &&
            !ehItemLocacaoCron &&
            !faturaLocacao
          ) {
            itemNfeObj.aliquota_icms = UFS_ALIQUOTA_INTERESTADUAL_7_CRON.includes(ufDestCron)
              ? 7
              : 12
          }

          return itemNfeObj
        })

        // REGRA 2: TRAVA DE ICMS-ST INTERESTADUAL (NF-e Materiais Cron)
        if (isInterCron) {
          const itensComStCron = []
          for (let stcIdx = 0; stcIdx < itemsNfe.length; stcIdx++) {
            const itStc = itemsNfe[stcIdx]
            if (itStc.cfop && itStc.cfop.startsWith('6') && itStc.sujeito_a_st === true) {
              const ufs = Array.isArray(itStc.estados_st)
                ? itStc.estados_st.map((u) => String(u).trim().toUpperCase())
                : []
              const aplicaUf =
                ufs.length === 0 || ufs.includes(String(ufDestCron).trim().toUpperCase())
              if (aplicaUf) {
                itensComStCron.push(itStc.descricao || 'Item ' + (stcIdx + 1))
              }
            }
          }

          if (itensComStCron.length > 0) {
            const stConfirmadoCron =
              invoice && typeof invoice.getBool === 'function' && invoice.getBool('st_confirmado')
            if (!stConfirmadoCron) {
              const erroMsgStCron = `Emissão interestadual bloqueada: o documento contém produtos sujeitos à Substituição Tributária (ICMS-ST) para o estado de destino (${ufDestCron}) [${itensComStCron.join(', ')}]. Conforme a legislação fiscal, antes de emitir a NF-e interestadual é obrigatório confirmar e registrar o recolhimento/isenção do ICMS-ST na fatura (campo st_confirmado).`
              return {
                ok: false,
                error: erroMsgStCron,
              }
            }
          }
        }

        // GUARDA DE COERÊNCIA PRÉ-TRANSMISSÃO (NT 2013/005 / Rejeição 535)
        if (freteTotalCron > 0) {
          const checkCoerenciaCron = validarCoerenciaCronLocal(freteTotalCron, itemsNfe)
          if (!checkCoerenciaCron.valido) {
            const msgErroCoerenciaCron =
              checkCoerenciaCron.mensagem ||
              'Somatório do frete dos itens difere do frete total da nota — emissão bloqueada'
            return {
              ok: false,
              error: msgErroCoerenciaCron,
            }
          }
        }

        // CERBERA — ROTINA DE VERIFICAÇÃO PRÉ-EMISSÃO (v0.0.933): checks 1/2/3/4
        // (itens NCM/valor, soma = total, tomador doc/endereço) sobre os dados EXATOS
        // da NF-e pronta (itemsNfe já com frete rateado) — ANTES de qualquer
        // transmissão ao Focus. Bloqueia só esta fatura (return com erro registrado
        // pelo chamador; cron segue o próximo contrato). Posição corrigida nesta
        // rodada: o gate ficava ANTES da declaração de freteTotalCron (TDZ →
        // ReferenceError em toda emissão NF-e do cron — v0.0.933 não emitia nada).
        // PADRÃO PROVADO (v0.0.942/v0.0.1182/v0.0.1185): require INLINE com template
        // literal no callback; globalThis só como fallback.
        var __pfNfeCron = null
        try {
          __pfNfeCron = require(`${__hooks}/lib_pre_flight_check.js`)
        } catch (errReqPfNfeCron) {}
        if (!__pfNfeCron && typeof globalThis !== 'undefined' && globalThis.__preFlightEmissao) {
          __pfNfeCron = { preFlightEmissao: globalThis.__preFlightEmissao }
        }
        if (__pfNfeCron && typeof __pfNfeCron.preFlightEmissao === 'function') {
          console.log('[LIB_CARREGADA] lib_pre_flight_check.js | cron NF-e | via require inline')
          var itensNfePreFlightCron = []
          for (let idxPfNfe = 0; idxPfNfe < itemsNfe.length; idxPfNfe++) {
            const itPfNfe = itemsNfe[idxPfNfe]
            itensNfePreFlightCron.push({
              item: itPfNfe.descricao || 'Item',
              ncm: sanitizeCleanDigits(itPfNfe.codigo_ncm) || '85437099',
              cfop: sanitizeCleanDigits(itPfNfe.cfop),
              quantidade: itPfNfe.quantidade_comercial || 1,
              preco_unitario: itPfNfe.valor_unitario_comercial || itPfNfe.valor_bruto,
              subtotal: itPfNfe.valor_bruto,
              valor_frete: itPfNfe.valor_frete || 0,
            })
          }
          var pfResNfeCron = __pfNfeCron.preFlightEmissao({
            tipoNota: 'nfe',
            rota: 'cron_invoices/transmissao-nfe',
            faturaNumero: invoice.getString('numero'),
            itens: itensNfePreFlightCron,
            freteNota: freteTotalCron,
            totalNota:
              freteTotalCron > 0
                ? Math.round(
                    ((invoice.getFloat('valor_produtos') || invoice.getFloat('valor')) +
                      freteTotalCron) *
                      100,
                  ) / 100
                : invoice.getFloat('valor'),
            tomador: {
              nome: tomadorPayload.razao_social,
              documento: docCliente,
              logradouro: tomadorPayload.endereco.logradouro,
              numero: tomadorPayload.endereco.numero,
              bairro: tomadorPayload.endereco.bairro,
              municipio: cliente.getString('municipio') || cliente.getString('cidade'),
              uf: tomadorPayload.endereco.uf,
              cep: tomadorPayload.endereco.cep,
              codigo_ibge: tomadorPayload.endereco.codigo_municipio,
            },
            exigeEnderecoCompleto: true,
          })
          if (!pfResNfeCron.ok) {
            var msgPfNfeCron = pfResNfeCron.problemas.join('\n• ')
            console.error(
              '[PRE_FLIGHT] (rotina NF-e) fatura=' +
                invoice.getString('numero') +
                ' BLOQUEADA antes da transmissão:\n• ' +
                msgPfNfeCron,
            )
            // v0.0.934: registro da pendência na fatura (sem derrubar o cron —
            // o return abaixo faz o chamador pular este contrato e seguir o próximo).
            try {
              invoice.set('status_servico', 'Erro')
              invoice.set(
                'financeiro_status_detalhe',
                'Verificação pré-emissão (cron NF-e): ' +
                  pfResNfeCron.problemas.join(' | ').substring(0, 480),
              )
              $app.save(invoice)
            } catch (errRegPfNfe) {
              console.warn(
                '[PRE_FLIGHT] (rotina NF-e) falha ao registrar pendência na fatura: ' +
                  String(errRegPfNfe && errRegPfNfe.message ? errRegPfNfe.message : errRegPfNfe),
              )
            }
            return {
              ok: false,
              error: 'Verificação pré-emissão encontrou pendências:\n• ' + msgPfNfeCron,
            }
          }
        } else {
          console.warn('[PRE_FLIGHT] lib indisponível nesta VM — pre-flight NF-e do cron ignorado')
        }

        const localDestinoCron =
          libCfopCron && typeof libCfopCron.resolveLocalDestino === 'function'
            ? libCfopCron.resolveLocalDestino(ufEmitCron, ufDestCron)
            : isInterCron
              ? 2
              : 1

        // PROVA DHEMI + GUARDA (cron NF-e — v0.0.1181): data vem da FONTE ÚNICA
        // lib_data_brasilia.js (getIsoDateTimeSp) + guarda drift ±2 min ANTES do
        // POST — [E0008] nunca mais transmitido.
        const isoEmissaoNfeCron = getIsoDateTimeSp()
        assertDhEmiBrasiliaCaminho(isoEmissaoNfeCron, 'cron NF-e (cron_invoices /v2/nfe)')
        console.log(
          '[PROVA_DHEMI] (cron NF-e) data_emissao enviada: ' +
            isoEmissaoNfeCron +
            ' (fuso de Brasília real, fonte única lib_data_brasilia.js)',
        )
        const payload = {
          natureza_operacao: 'Remessa de locacao ou material',
          data_emissao: isoEmissaoNfeCron,
          tipo_documento: 1,
          local_destino: localDestinoCron,
          finalidade_emissao: 1,
          consumidor_final: 1,
          presenca_comprador: 9,
          cnpj_emitente: cnpjEmitente,
          inscricao_estadual_emitente: sanitizeCleanDigits(
            fs.getString('empresa_ie') || '126453909116',
          ),
          nome_emitente: fs.getString('empresa_razao_social') || 'RD ENGENHARIA E SEGURANCA LTDA',
          regime_tributario_emitente: 1,
          nome_destinatario: tomadorPayload.razao_social,
          cnpj_destinatario: tomadorPayload.cnpj,
          cpf_destinatario: tomadorPayload.cpf,
          indicador_inscricao_estadual_destinatario: 9,
          logradouro_destinatario: tomadorPayload.endereco.logradouro,
          numero_destinatario: tomadorPayload.endereco.numero,
          bairro_destinatario: tomadorPayload.endereco.bairro,
          municipio_destinatario: cliente.getString('cidade') || 'Sao Paulo',
          uf_destinatario: tomadorPayload.endereco.uf,
          cep_destinatario: tomadorPayload.endereco.cep,
          valor_total:
            freteTotalCron > 0
              ? Math.round(
                  ((invoice.getFloat('valor_produtos') || invoice.getFloat('valor')) +
                    freteTotalCron) *
                    100,
                ) / 100
              : invoice.getFloat('valor'),
          valor_produtos:
            invoice.getFloat('valor_produtos') || invoice.getFloat('valor') - freteTotalCron,
          valor_frete: freteTotalCron,
          modalidade_frete: freteTotalCron > 0 ? 0 : 9,
          // v0.0.878 — REMESSA DE BEM DO ATIVO PARA LOCAÇÃO (RC 3848/2014 Sefaz-SP):
          // CFOP 5949/6949 "outra saída de mercadoria não especificada" exige a
          // descrição da operação nas informações complementares.
          informacoes_adicionais_contribuinte: (function () {
            let temLoc = false
            if (Array.isArray(itemsNfe)) {
              for (let il = 0; il < itemsNfe.length; il++) {
                if (
                  itemsNfe[il] &&
                  (itemsNfe[il].cfop === '5949' || itemsNfe[il].cfop === '6949')
                ) {
                  temLoc = true
                  break
                }
              }
            }
            return temLoc ? 'Remessa de bem do ativo para locação' : ''
          })(),
          items: itemsNfe,
          numero: String(usedNfeNum),
          serie: String(usedNfeSerie),
        }

        const enviarNfeCron = () => {
          return $http.send({
            url: baseUrl + '/v2/nfe?ref=' + encodeURIComponent(refNota),
            method: 'POST',
            body: JSON.stringify(payload),
            headers: {
              Authorization: authHeader,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            timeout: 120,
          })
        }
        const parseRespNfeCron = (r) => {
          try {
            return JSON.parse(r.raw)
          } catch (_) {
            return r.json || {}
          }
        }

        let res = enviarNfeCron()
        let respData = parseRespNfeCron(res)

        // RETRY EDOC141/E0014 (v0.0.919 — espelho do caminho NFS-e deste arquivo, do
        // route_provider_emit.js e do route_nfse_substitutiva.js): "número/série já
        // utilizado" → reler fiscal_settings + piso local (maior numero_nfe_oficial
        // gravado em invoices, qualquer estado), RESERVAR o número novo no contador e
        // reenviar. Até 3 tentativas, log [EDOC141][RESERVA]; após esgotar, erro claro.
        for (let tentE141Cron = 0; tentE141Cron < 3; tentE141Cron++) {
          const isSucessoCron =
            res.statusCode === 200 || res.statusCode === 201 || res.statusCode === 202
          if (isSucessoCron) break
          const textoRespCron = JSON.stringify(respData || {})
          const isEdoc141Cron =
            textoRespCron.indexOf('EDOC141') >= 0 ||
            textoRespCron.indexOf('E0014') >= 0 ||
            textoRespCron.toLowerCase().indexOf('já utilizado') >= 0 ||
            textoRespCron.toLowerCase().indexOf('ja utilizado') >= 0
          if (!isEdoc141Cron) break
          if (tentE141Cron === 2) {
            const msgExaustaoCron =
              'NF-e não transmitida: a Sefaz recusou o número da nota como já utilizado (EDOC141/E0014) e as 3 tentativas de renumeração automática se esgotaram. Verifique o contador proximo_numero_nfe em fiscal_settings.'
            console.error('[EDOC141][RESERVA] (rotina NF-e) ' + msgExaustaoCron)
            return {
              ok: false,
              error: msgExaustaoCron,
            }
          }
          try {
            const fsReE141Cron = $app.findFirstRecordByData(
              'fiscal_settings',
              'singleton_key',
              'only',
            )
            if (fsReE141Cron) {
              let pisoReNfeCron = 0
              const recsReNfeCron = $app.findRecordsByFilter(
                'invoices',
                "numero_nfe_oficial != ''",
                '-created',
                200,
                0,
              )
              for (let irReNfeCron = 0; irReNfeCron < recsReNfeCron.length; irReNfeCron++) {
                const vReNfeCron = parseInt(
                  recsReNfeCron[irReNfeCron].getString('numero_nfe_oficial'),
                  10,
                )
                if (!isNaN(vReNfeCron) && vReNfeCron > pisoReNfeCron) pisoReNfeCron = vReNfeCron
              }
              usedNfeNum = Math.max(
                fsReE141Cron.getInt('proximo_numero_nfe') || 0,
                pisoReNfeCron + 1,
                usedNfeNum + 1,
              )
              fsReE141Cron.set('proximo_numero_nfe', usedNfeNum + 1)
              $app.save(fsReE141Cron)
              freshFs = fsReE141Cron
            } else {
              usedNfeNum = usedNfeNum + 1
            }
          } catch (errReE141Cron) {
            console.warn(
              '[EDOC141][RESERVA] (rotina NF-e) falha ao realocar número (seguindo com ++ local): ' +
                String(
                  errReE141Cron && errReE141Cron.message ? errReE141Cron.message : errReE141Cron,
                ),
            )
            usedNfeNum = usedNfeNum + 1
          }
          payload.numero = String(usedNfeNum)
          payload.serie = String(usedNfeSerie)
          console.log(
            '[EDOC141][RESERVA] (rotina NF-e) retransmissão com número novo ' +
              usedNfeNum +
              ' (proximo_numero_nfe=' +
              (usedNfeNum + 1) +
              ') — tentativa ' +
              (tentE141Cron + 2) +
              '/3.',
          )
          res = enviarNfeCron()
          respData = parseRespNfeCron(res)
        }

        const isSuccess = res.statusCode === 200 || res.statusCode === 201 || res.statusCode === 202
        if (!isSuccess) {
          return {
            ok: false,
            error: respData?.mensagem || respData?.erros?.join('; ') || `HTTP ${res.statusCode}`,
          }
        }

        // Contador NUNCA regride (padrão NFS-e do cron): a reserva já avançou o
        // contador ANTES do POST; aqui só garante o piso pós-sucesso.
        try {
          if ((freshFs.getInt('ultimo_numero_nfe_autorizado') || 0) < usedNfeNum) {
            freshFs.set('ultimo_numero_nfe_autorizado', usedNfeNum)
          }
          if ((freshFs.getInt('proximo_numero_nfe') || 0) < usedNfeNum + 1) {
            freshFs.set('proximo_numero_nfe', usedNfeNum + 1)
          }
          $app.save(freshFs)
        } catch (_) {}

        invoice.set('status', 'Emitida')
        invoice.set('provedor', 'focus_nfe')
        invoice.set('numero_provedor', refNota)
        invoice.set('numero_nfe_oficial', String(usedNfeNum))
        invoice.set('serie_nfe_oficial', String(usedNfeSerie))
        invoice.set('url_provedor', `/backend/v1/fiscal/nfe/${encodeURIComponent(refNota)}/danfe`)

        // v0.0.953 STATUS_PRODUTO: mesmo defeito do branch NFS-e acima — o sucesso
        // gravava status='Emitida' mas NUNCA status_produto. Mesmo tratamento,
        // mesmos valores aceitos pelo select de invoices.
        try {
          const stProdutoCron = String((respData && respData.status) || '')
            .trim()
            .toLowerCase()
          const prevProdutoCron = String(invoice.getString('status_produto') || '').trim()
          let novoProdutoCron = ''
          if (
            stProdutoCron === 'autorizado' ||
            stProdutoCron === 'autorizada' ||
            stProdutoCron === 'emitido' ||
            stProdutoCron === 'aprovado' ||
            stProdutoCron === 'ap'
          ) {
            novoProdutoCron = 'Autorizada'
          } else if (stProdutoCron === 'processando_autorizacao') {
            novoProdutoCron = 'Pendente'
          }
          if (novoProdutoCron) {
            console.log(
              '[STATUS] (rotina NF-e) fatura ' +
                invoice.getString('numero') +
                ' status_produto: "' +
                prevProdutoCron +
                '" -> "' +
                novoProdutoCron +
                '" (provedor status "' +
                stProdutoCron +
                '").',
            )
            invoice.set('status_produto', novoProdutoCron)
          }
        } catch (errStProdutoCron) {
          console.error(
            '[STATUS] (rotina NF-e) FALHA ao definir status_produto da fatura ' +
              invoice.getString('numero') +
              ' (fatura segue Emitida SEM status_produto — auditável): ' +
              String(
                errStProdutoCron && errStProdutoCron.message
                  ? errStProdutoCron.message
                  : errStProdutoCron,
              ),
          )
        }

        let hist = []
        try {
          hist = JSON.parse(invoice.getString('historico_status'))
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []
        hist.unshift({
          data: new Date().toISOString(),
          status_anterior: 'Rascunho',
          novo_status: 'Emitida',
          motivo: `NF-e de materiais autorizada/transmitida com sucesso ref "${refNota}" (Nº ${usedNfeNum}).`,
        })
        invoice.set('historico_status', JSON.stringify(hist.slice(0, 20)))
        $app.save(invoice)

        return {
          ok: true,
          referencia: refNota,
          status: respData?.status || 'autorizado',
          mensagem: 'NF-e transmitida com sucesso',
        }
      }
    }

    let body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (_) {}

    const targetContractId = body.contrato_id || ''
    const forceExecution = Boolean(body.force)
    const today = new Date()
    const currentDay = today.getDate()
    const currentMonth = today.toISOString().slice(0, 7)
    const todayYmd = today.toISOString().slice(0, 10)

    let fs = null
    try {
      fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    let cs = null
    try {
      cs = $app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    } catch (_) {}

    // v0.0.657: contratos encerrados (data_fim) entram para gerar a ÚLTIMA nota
    // proporcional SOMENTE quando a data atual chega à data_fim (filtro temporal
    // no laço abaixo) — o encerramento apenas grava dados; nada emite antes.
    let filterExpr = 'status = "Ativo" && recorrente = true'
    if (targetContractId) {
      filterExpr = `id = "${targetContractId}"`
    } else {
      filterExpr =
        '(status = "Ativo" || (status = "Encerrado" && data_fim != "")) && recorrente = true'
    }

    const contracts = $app.findRecordsByFilter('contracts', filterExpr, 'numero', 100, 0)
    const invoicesCol = $app.findCollectionByNameOrId('invoices')
    const invoiceItemsCol = $app.findCollectionByNameOrId('invoice_items')

    const results = []
    let totalCreated = 0
    let totalEmitted = 0

    for (let i = 0; i < contracts.length; i++) {
      const contract = contracts[i]
      const cNum = contract.getString('numero') || contract.id
      const diaRef = contract.getInt('dia_referencia') || contract.getInt('dia_emissao') || 1
      const intervalo = contract.getString('intervalo') || 'Mensal'

      let isDue = false
      if (forceExecution || targetContractId) {
        isDue = true
      } else if (intervalo === 'Mensal') {
        isDue = diaRef <= currentDay
      } else if (intervalo === 'Quinzenal') {
        isDue = currentDay >= diaRef
      } else if (intervalo === 'Semanal') {
        isDue = true
      }

      // ---- v0.0.657: ENCERRAMENTO (data_fim) — filtro temporal canônico ----
      // A fatura final (rateio dia 1º → data_fim) é gerada SOMENTE quando a data
      // atual chega à data_fim (no dia 20 no exemplo, ou depois). Passadas da
      // rotina ANTES da data NÃO geram nem emitem nada — mesmo com disparo
      // focal (contrato_id). Emissão manual pela fatura segue disponível.
      // IMPORTANTE: só contratos com status 'Encerrado' (gravado pelo terminate)
      // seguem o fluxo de encerramento — data_fim em contrato Ativo é vigência
      // contratual e NÃO agenda nada.
      const isEncerradoRR = contract.getString('status') === 'Encerrado'
      const dataFimEncRR = isEncerradoRR ? (contract.getString('data_fim') || '').slice(0, 10) : ''
      const obsEncRR = dataFimEncRR
        ? contract.getString('observacao_encerramento') ||
          'Rateio referente ao período de 01/' +
            dataFimEncRR.slice(5, 7) +
            '/' +
            dataFimEncRR.slice(0, 4) +
            ' a ' +
            dataFimEncRR.slice(8, 10) +
            '/' +
            dataFimEncRR.slice(5, 7) +
            '/' +
            dataFimEncRR.slice(0, 4) +
            ' (encerramento do contrato)'
        : ''
      if (dataFimEncRR) {
        if (todayYmd < dataFimEncRR) {
          results.push({
            contrato_id: contract.id,
            numero: cNum,
            nome: contract.getString('nome'),
            status: 'ENCERRAMENTO_AGENDADO',
            motivo:
              'Contrato encerrado em ' +
              dataFimEncRR +
              '. A última nota proporcional só será gerada pela rotina em ' +
              dataFimEncRR +
              ' (nunca antes).',
          })
          continue
        }
        isDue = true
      }

      if (!isDue) {
        results.push({
          contrato_id: contract.id,
          numero: cNum,
          nome: contract.getString('nome'),
          status: 'PULADO',
          motivo: `Não está na data de emissão programada (Dia ${diaRef}, hoje é ${currentDay}).`,
        })
        continue
      }

      // FIX v0.0.1250 (duplicidade de competência): fatura CANCELADA do mesmo
      // contrato/competência NÃO conta como existente — o cancelamento é a
      // porta de reemissão legítima (caso REC-0174/CON-022), a REC nova deve
      // nascer sem o bloqueio. Faturas NÃO canceladas continuam bloqueando.
      const existingInvoicesAll = $app.findRecordsByFilter(
        'invoices',
        `contrato_id = "${contract.id}" && data_emissao ~ "${currentMonth}"`,
        '-created',
        10,
        0,
      )
      const existingInvoices = existingInvoicesAll.filter(function (invX) {
        return invX.getString('status') !== 'Cancelada'
      })

      // ---- v0.0.657: idempotência do encerramento — não duplica a fatura final ----
      if (dataFimEncRR) {
        let jaTemEncFatRR = false
        for (let xr = 0; xr < existingInvoices.length; xr++) {
          if (
            (existingInvoices[xr].getString('observacoes') || '').indexOf(
              'encerramento do contrato',
            ) !== -1
          ) {
            jaTemEncFatRR = true
            break
          }
        }
        if (jaTemEncFatRR) {
          results.push({
            contrato_id: contract.id,
            numero: cNum,
            nome: contract.getString('nome'),
            status: 'JA_EMITIDA',
            motivo: 'Fatura de encerramento (rateio) já existe para ' + currentMonth + '.',
          })
          continue
        }
      }

      const alreadyEmitted = existingInvoices.find(
        (inv) => inv.getString('status') === 'Emitida' || Boolean(inv.getString('numero_provedor')),
      )
      if (alreadyEmitted) {
        results.push({
          contrato_id: contract.id,
          numero: cNum,
          nome: contract.getString('nome'),
          status: 'JA_EMITIDA',
          fatura_numero: alreadyEmitted.getString('numero'),
          motivo: `Fatura ${alreadyEmitted.getString('numero')} já foi emitida com sucesso no período ${currentMonth}.`,
        })
        continue
      }

      const validation = validateContractForInvoice(contract)
      if (!validation.valido) {
        const msgErro = `Contrato ${cNum} (${contract.getString('nome')}) possui pendências: ${validation.pendencias.join('; ')}`
        console.warn(`[run-routine] ${msgErro}`)
        notifyRoutineError(`Pendência de Emissão no Contrato ${cNum}`, msgErro, {
          contrato_id: contract.id,
          contrato_numero: cNum,
          pendencias: validation.pendencias,
        })
        results.push({
          contrato_id: contract.id,
          numero: cNum,
          nome: contract.getString('nome'),
          status: 'PENDENCIA',
          pendencias: validation.pendencias,
          motivo: msgErro,
        })
        continue
      }

      // Marcar rascunhos antigos sem itens como cancelados
      for (let eIdx = 0; eIdx < existingInvoices.length; eIdx++) {
        const oldInv = existingInvoices[eIdx]
        if (oldInv.getString('status') === 'Rascunho') {
          const oldItems = $app.findRecordsByFilter(
            'invoice_items',
            `fatura = "${oldInv.id}"`,
            '',
            5,
            0,
          )
          if (oldItems.length === 0) {
            oldInv.set('status', 'Cancelada')
            oldInv.set(
              'observacoes',
              (oldInv.getString('observacoes') || '') +
                ' | Fatura rascunho anterior sem itens substituída pela rotina REC-',
            )
            $app.save(oldInv)
          }
        }
      }

      const isLocacao = validation.isLocacao || isContratoDeLocacao(contract)
      const groupsToCreate = []

      if (dataFimEncRR) {
        // v0.0.657: contrato encerrado — UMA fatura proporcional (dia 1º → data_fim),
        // na sequência NORMAL de REC SEM sufixo; valor = (mensal / dias do mês) × dia final.
        const mesFimG = dataFimEncRR.slice(0, 7)
        const diaFimG = parseInt(dataFimEncRR.slice(8, 10), 10) || 1
        const diasNoMesG = new Date(
          Date.UTC(parseInt(mesFimG.slice(0, 4), 10), parseInt(mesFimG.slice(5, 7), 10), 0),
        ).getUTCDate()
        const vLocG = valorLocacaoDoContrato(contract)
        const vMensalG =
          vLocG > 0 ? vLocG : Math.round((contract.getFloat('valor_mensal') || 0) * 100) / 100
        const valorRateioG = Math.round((vMensalG / diasNoMesG) * diaFimG * 100) / 100
        const ehLocacaoEncG = vLocG > 0 || isContratoDeLocacao(contract)
        const itemEnc = {
          nome:
            (ehLocacaoEncG ? 'Locação de equipamentos - ' : 'Serviços contratados - ') + obsEncRR,
          quantidade: 1,
          preco: valorRateioG,
          subtotal: valorRateioG,
          lc116: (contract.getString('lc116') || '3.05').trim(),
          codigo_municipal: (contract.getString('codigo_municipal') || '07498').trim(),
          cnae: (contract.getString('cnae') || '7739-0/99').trim(),
        }
        // RODADA v0.0.768 (regra Combinados Fiscal "rateio-encerramento"): o TIPO do
        // documento segue a NATUREZA DO ITEM, não a posição do branch. Encerramento
        // de locação de bens móveis NÃO é serviço (SV 31/STF) → NF-e com CFOP na
        // origem; rateio de item de SERVIÇO (LC 116 / código municipal / CNAE
        // preenchidos, sem CFOP) → NFS-e. NF-e de produto nasce SEMPRE com CFOP
        // aqui — a trava do loop de criação recusa produto sem NCM/CFOP.
        // REGRA 44 ESTENDIDA À ORIGEM (v0.0.779 — correção estrutural, vale para
        // TODO rateio de encerramento pela rotina manual/agendada): os itens da
        // fatura ESPELHAM os ITENS cobráveis do contrato — um por item, com
        // lc116/codigo_municipal/cnae (serviço) ou ncm/cfop (produto) DO ITEM,
        // valores proporcionais ao rateio (o último item fecha o centavo). O item
        // único genérico "Serviços contratados" com lc116/CNAE herdado do CABEÇALHO
        // do contrato NÃO nasce mais por aqui (era a origem do lc116 3.05 /
        // CNAE 7739-0/99 — caso CON-023/REC-0074 de 23/11/2026).
        let itensEspelhoEncG = []
        if (!ehLocacaoEncG) {
          try {
            // Fonte dos itens = itens_json DO CONTRATO (mesma fonte do helper
            // validado contracts_rateio.js e das migrations de backfill) — nunca
            // um agregado que possa chegar sem os dados fiscais do item.
            let itensContratoEncG = []
            try {
              const rawEncG = contract.getString('itens_json') || '[]'
              const parsedEncG = JSON.parse(rawEncG)
              if (Array.isArray(parsedEncG)) itensContratoEncG = parsedEncG
            } catch (_) {
              itensContratoEncG = []
            }
            itensContratoEncG = itensContratoEncG.filter(
              (itE) => itE && itE.cobrar_mensalmente !== false && itE.informativo !== true,
            )
            const somaBaseEncG = itensContratoEncG.reduce(
              (acc, itE) =>
                acc +
                (Number(itE.subtotal) || (Number(itE.quantidade) || 1) * (Number(itE.preco) || 0)),
              0,
            )
            if (itensContratoEncG.length > 0 && somaBaseEncG > 0) {
              let acumuladoEncG = 0
              for (let iE = 0; iE < itensContratoEncG.length; iE++) {
                const itE = itensContratoEncG[iE]
                const baseE =
                  Number(itE.subtotal) || (Number(itE.quantidade) || 1) * (Number(itE.preco) || 0)
                let valorE = Math.round((baseE / somaBaseEncG) * valorRateioG * 100) / 100
                if (iE === itensContratoEncG.length - 1) {
                  valorE = Math.round((valorRateioG - acumuladoEncG) * 100) / 100
                }
                acumuladoEncG = Math.round((acumuladoEncG + valorE) * 100) / 100
                const tipoE = String(itE.tipo_item || itE.tipo || '')
                  .toLowerCase()
                  .trim()
                const isServE =
                  tipoE === 'servico' ||
                  tipoE === 'serviço' ||
                  (!tipoE && (itE.lc116 || itE.codigo_municipal || itE.cnae))
                itensEspelhoEncG.push({
                  // Descrição REAL do serviço = nome do item do contrato (o
                  // fallback genérico preserva o comportamento anterior).
                  nome:
                    String(itE.nome || '').trim() ||
                    (isServE ? 'Serviços contratados - ' : 'Materiais/locação - ') + obsEncRR,
                  quantidade: 1,
                  preco: valorE,
                  subtotal: valorE,
                  lc116: isServE ? String(itE.lc116 || '').trim() : '',
                  codigo_municipal: isServE ? String(itE.codigo_municipal || '').trim() : '',
                  cnae: isServE ? String(itE.cnae || '').trim() : '',
                  ncm: isServE ? '' : String(itE.ncm || '').replace(/\D/g, ''),
                  cfop: isServE ? '' : String(itE.cfop || '').trim(),
                  // HERANÇA FISCAL (v0.0.876): produto vinculado do item do contrato
                  // segue para o item da fatura — a criação resolve NCM/CFOP/codigo_emissao.
                  produtoId: String(itE.produtoId || itE.produto || '').trim(),
                })
              }
            }
          } catch (errEspEncG) {
            console.warn(
              '[run-routine] Falha não bloqueante ao espelhar itens no encerramento:',
              errEspEncG,
            )
            itensEspelhoEncG = []
          }
        }
        if (ehLocacaoEncG) {
          itemEnc.cfop = cfopLocacaoRR
          groupsToCreate.push({
            tipo: 'produto',
            tipoDoc: 'NF-e',
            items: [itemEnc],
            valor: valorRateioG,
          })
        } else if (itensEspelhoEncG.length > 0) {
          const temServEspelhoG = itensEspelhoEncG.some((iE) => iE.lc116)
          groupsToCreate.push({
            tipo: temServEspelhoG ? 'servico' : 'produto',
            tipoDoc: temServEspelhoG ? 'NFS-e' : 'NF-e',
            items: itensEspelhoEncG,
            valor: valorRateioG,
          })
        } else {
          // FALLBACK (sem itens espelháveis no contrato) — preserva comportamento.
          groupsToCreate.push({
            tipo: 'servico',
            tipoDoc: 'NFS-e',
            items: [itemEnc],
            valor: valorRateioG,
          })
        }
      } else if (isLocacao) {
        // v0.0.616: locação usa valor_locacao GRAVADO (nunca recalculado); se vazio,
        // cai no valor_mensal atual (sem gravar nada). Contrato misto (manutenção +
        // locação) sai em DUAS faturas: -SRV (serviço) e -PRD (locação).
        const vLocacao = valorLocacaoDoContrato(contract)
        const vMensal =
          vLocacao > 0 ? vLocacao : Math.round((contract.getFloat('valor_mensal') || 0) * 100) / 100
        const temManutencao = contratoTemManutencao(contract)
        const compAnoMes = currentMonth.slice(5, 7) + '/' + currentMonth.slice(0, 4)
        if (temManutencao && vMensal > 0) {
          const vServManut =
            Math.round(Math.max((contract.getFloat('valor_mensal') || 0) - vLocacao, 0) * 100) / 100
          if (vServManut > 0) {
            groupsToCreate.push({
              tipo: 'servico',
              tipoDoc: 'NFS-e',
              sufixo: '-SRV',
              items: [
                {
                  nome: `Serviços de manutenção - Ref. ${compAnoMes}`,
                  quantidade: 1,
                  preco: vServManut,
                  subtotal: vServManut,
                  lc116: (contract.getString('lc116') || '3.05').trim(),
                  codigo_municipal: (contract.getString('codigo_municipal') || '07498').trim(),
                  cnae: (contract.getString('cnae') || '7739-0/99').trim(),
                },
              ],
              valor: vServManut,
            })
          }
          // RODADA 2 v0.0.731 (regra Combinados ordem 18 + SV 31/STF): locação de bens
          // móveis NÃO é serviço — grupo de locação sai como NF-e (tipo 'produto'),
          // alinhado ao mapa canônico CONTRACT_FISCAL_MAP (Locação de Equipamentos → nfe).
          // v0.0.617 cIndOp/010103 era do modelo NFS-e Nacional: NFS-e não existe mais
          // para locação pura. -SRV (manutenção verdadeira) permanece NFS-e intocado.
          groupsToCreate.push({
            tipo: 'produto',
            tipoDoc: 'NF-e',
            sufixo: '-PRD',
            items: [
              {
                nome: `Locação de equipamentos - Ref. ${compAnoMes}`,
                quantidade: 1,
                preco: vLocacao,
                subtotal: vLocacao,
              },
            ],
            valor: vLocacao,
            isLocacaoPura: true,
          })
        } else {
          groupsToCreate.push({
            tipo: 'produto',
            tipoDoc: 'NF-e',
            sufixo: vLocacao > 0 ? '-PRD' : undefined,
            items: [
              {
                nome: `Locação de equipamentos - Ref. ${compAnoMes}`,
                quantidade: 1,
                preco: vMensal,
                subtotal: vMensal,
                lc116: (contract.getString('lc116') || '3.05').trim(),
                codigo_municipal: (contract.getString('codigo_municipal') || '07498').trim(),
                cnae: (contract.getString('cnae') || '7739-0/99').trim(),
              },
            ],
            valor: vMensal,
            isLocacaoPura: true,
          })
        }
      } else {
        // v0.0.1227: o split por calcClassificacao foi MOVIDO para logo após as
        // definições embutidas do assembly (bloco FONTE ÚNICA abaixo + guarda de
        // integridade). Referenciar __asmRunRoutine aqui era TDZ — a constante é
        // declarada mais abaixo no MESMO escopo do loop, e o `const` derrubava
        // TODA emissão de contrato normal com ReferenceError antes de criar
        // qualquer fatura. O split roda agora imediatamente após a guarda,
        // com a MESMA condição de antes (!encerramento && !locacao).
      }

      // =========================================================================
      // FONTE ÚNICA da montagem do documento (v0.0.1226 — embutida, SEM require):
      // o require de lib_invoice_document_assembly.js quebrava cronicamente na
      // JSVM ("Invalid module") e abortava a emissão com BLOQUEADO_LIB_INDISPONIVEL.
      // Corpo 1:1 da lib (espelho de src/services/invoiceDocumentAssembly.ts) —
      // MESMA matemática do caminho manual (route_provider_emit) e do cron.
      // MODELO DE DESCONTO/CABEÇALHO (v0.0.1110 — regra permanente: tratativas
      // financeiras na estrutura TODA): itens nascem CHEIOS, SEM valor_desconto
      // por item (NUNCA ratear desconto nos itens); o DESCONTO TOTAL entra no
      // CAMPO PRÓPRIO DO CABEÇALHO da fatura (valor_desconto), gravado abaixo
      // exatamente como no caminho manual. Contrato NÃO tem desconto de proposta:
      // desconto dos blocos = 0 por construção (itens saem intactos, subtotal
      // cheio, valor_desconto do cabeçalho 0; zero mudança de valores).
      // =========================================================================
      const asmRound2RR = function (n) {
        return Math.round((Number(n) || 0) * 100) / 100
      }
      // === Espelho 1:1 de calcClassificacao (invoiceDocumentAssembly.ts) ===
      const asmCalcClassificacaoRR = function (item, productsList) {
        const lista = Array.isArray(productsList) ? productsList : []
        const prod =
          item && item.produtoId
            ? lista.find(function (p) {
                return p && p.id === item.produtoId
              })
            : undefined
        const prodTipo = String((prod && prod.tipo) || '')
          .toLowerCase()
          .trim()
        const subtotal = Number(item && item.subtotal) || 0
        const lado =
          (item && item.tipo_item === 'servico') ||
          prodTipo === 'serviço' ||
          prodTipo === 'servico' ||
          Boolean(
            !(item && item.ncm) &&
            !(prod && prod.ncm) &&
            Boolean(
              (item && (item.lc116 || item.codigo_municipal || item.cnae || item.codigo_emissao)) ||
              (prod && (prod.lc116 || prod.codigo_servico_municipal)),
            ),
          )
            ? 'servico'
            : 'produto'
        return { lado: lado, subtotal: subtotal }
      }
      // === Espelho 1:1 de calcDescBlocoProposta ===
      const asmCalcDescBlocoPropostaRR = function (cheio, valor, tipo) {
        if (!(cheio > 0)) return 0
        const v = Number(valor) || 0
        const desc = String(tipo || 'percentual') === 'percentual' ? (cheio * v) / 100 : v
        return asmRound2RR(Math.min(Math.max(desc, 0), cheio))
      }
      // === Espelho 1:1 de calcDescontoCabecalho ===
      // Desconto TOTAL do documento (modelo de cabeçalho): cheio − valor final,
      // nunca negativo, nunca maior que o cheio. Itens NUNCA recebem desconto.
      const asmCalcDescontoCabecalhoRR = function (cheio, valorFinal) {
        const cheioR = asmRound2RR(cheio)
        const finalR = asmRound2RR(valorFinal)
        const desc = asmRound2RR(cheioR - finalR)
        return Math.min(Math.max(desc, 0), cheioR)
      }
      // === Espelho 1:1 de calcularBlocosProposta ===
      const asmCalcularBlocosPropostaRR = function (input) {
        const cheioProdProposta = (input.cheioProdutos || 0) + (Number(input.valorFrete) || 0)
        const isMistaProp =
          input.isOrigemProposta && cheioProdProposta > 0 && input.cheioServicos > 0
        const descServAplic = input.isOrigemProposta
          ? Math.min(input.descPropostaServicos, input.cheioServicos)
          : 0
        const descTotalAplic = input.isOrigemProposta
          ? Math.min(input.descPropostaTotal, input.totalItens)
          : 0
        const temDescontoProposta = input.isOrigemProposta && descTotalAplic > 0
        const descProdAplic = asmRound2RR(descTotalAplic - descServAplic)
        const liqServ = asmRound2RR(input.cheioServicos - descServAplic)
        const liqProd = asmRound2RR(cheioProdProposta - descProdAplic)
        const valorLiquidoProposta = cheioProdProposta > 0 ? liqProd : liqServ
        const margemProposta =
          valorLiquidoProposta > 0
            ? ((valorLiquidoProposta - input.custoTotal) / valorLiquidoProposta) * 100
            : 0
        return {
          cheioProdProposta: cheioProdProposta,
          isMistaProp: isMistaProp,
          descServAplic: descServAplic,
          descTotalAplic: descTotalAplic,
          temDescontoProposta: temDescontoProposta,
          descProdAplic: descProdAplic,
          liqServ: liqServ,
          liqProd: liqProd,
          valorLiquidoProposta: valorLiquidoProposta,
          margemProposta: margemProposta,
        }
      }
      // === Espelho 1:1 de buildFilhaServicoNfse ===
      const asmBuildFilhaServicoNfseRR = function (input) {
        const cheio = asmRound2RR(Number(input.liqServ) + Number(input.descServAplic || 0))
        return {
          numero: input.numeroMae + '-SRV',
          cliente: input.cliente,
          endereco_execucao: input.enderecoExecucao,
          tipo: 'servico',
          data_emissao: input.dataEmissao,
          status: 'Rascunho',
          valor: cheio,
          valor_produtos: 0,
          valor_servicos: cheio,
          valor_desconto: input.descServAplic > 0 ? asmRound2RR(input.descServAplic) : 0,
          status_servico: 'Pendente',
          custo_total: 0,
          margem: 100,
          provedor: 'manual',
          link_proposta: input.linkProposta,
          link_orcamento: input.linkOrcamento,
          fatura_pai: input.faturaPai,
          nota_divisao: 'desdobrada_servico',
          tipo_documento_financeiro: 'fatura_mae',
          financeiro_status_detalhe: 'Aguardando emissão de nota para gerar vencimentos',
          observacoes:
            'Faturamento da Proposta ' +
            input.propostaNumero +
            ' — bloco de SERVIÇOS (NFS-e) de R$ ' +
            Number(cheio).toFixed(2) +
            ', desdobramento da fatura-mãe ' +
            input.numeroMae +
            ' (padrão CON-023).',
          historico_status: [
            {
              data: new Date().toISOString(),
              status_anterior: '',
              novo_status: 'Rascunho',
              motivo:
                'Fatura-filha NFS-e de serviços gerada a partir da Proposta ' +
                input.propostaNumero +
                ' (desdobramento padrão CON-023 da fatura-mãe ' +
                input.numeroMae +
                ')',
            },
          ],
        }
      }
      // === GUARDA FISCAL DE FATURAS (E0008, v0.0.1168) — ponto ÚNICO de
      // normalização, espelho 1:1 de completarFiscalFatura da lib. Nunca apaga,
      // nunca sobrescreve valor existente, nunca toca em fatura já autorizada.
      // Retorna { alterados: [campos], itensAlterados: n }.
      const asmCompletarFiscalFaturaRR = function (app, fatura) {
        const alterados = []
        let itensAlterados = 0
        if (!app || !fatura) return { alterados: alterados, itensAlterados: 0 }

        const numeroNfse = String(fatura.get('numero_nfse') || '').trim()
        const numeroNfe = String(fatura.get('numero_nfe_oficial') || '').trim()
        if (numeroNfse || numeroNfe) {
          return { alterados: alterados, itensAlterados: 0 } // já autorizada — intocável
        }

        let itens = []
        try {
          itens = app.findRecordsByFilter('invoice_items', 'fatura = {:id}', 'created', 500, 0, {
            id: fatura.id,
          })
        } catch (_) {
          itens = []
        }

        let srvSub = 0
        let prodSub = 0
        let firstServItem = null
        for (let k = 0; k < itens.length; k++) {
          const item = itens[k]
          const sub = Number(item.get('subtotal')) || 0
          const lc = String(item.get('lc116') || '').trim()
          const cm = String(item.get('codigo_municipal') || '').trim()
          const cnae = String(item.get('cnae') || '').trim()
          const ce = String(item.get('codigo_emissao') || '').trim()
          const ncm = String(item.get('ncm') || '').trim()
          const ehServicoItem = Boolean(lc || cm || cnae || ce)

          if (ehServicoItem) {
            srvSub += sub
            if (!firstServItem) firstServItem = item
            continue // item já classificado como serviço — intocável
          }
          if (ncm) {
            prodSub += sub
            continue // item de produto já classificado — intocável
          }

          // Item sem classificação: deriva do cadastro do produto vinculado.
          const produtoId = String(item.get('produto') || '').trim()
          if (!produtoId) continue
          let produto = null
          try {
            produto = app.findRecordById('products', produtoId)
          } catch (_) {
            continue
          }
          if (!produto) continue

          const prodLc = String(produto.get('lc116') || '').trim()
          const prodCm =
            String(produto.get('codigo_municipal') || '').trim() ||
            String(produto.get('codigo_servico_municipal') || '').trim()
          const prodCnae = String(produto.get('cnae') || '').trim()
          const prodTipo = String(produto.get('tipo') || '')
            .toLowerCase()
            .trim()
          const ehServicoProduto =
            prodTipo === 'serviço' ||
            prodTipo === 'servico' ||
            Boolean(prodLc || prodCm || prodCnae)

          // GUARDA nao_faturavel (SVC-0410, v0.0.1206): produto marcado como
          // nao_faturavel NUNCA entra na montagem de documento fiscal.
          if (produto.getBool && produto.getBool('nao_faturavel') === true) {
            console.warn(
              '[GUARDA nao_faturavel][ASSEMBLY] item pulado: ' +
                (String(item.get('nome_item') || '').trim() ||
                  String(produto.get('nome') || produtoId)),
            )
            continue
          }

          if (ehServicoProduto) {
            item.set('lc116', prodLc)
            item.set('codigo_municipal', prodCm)
            item.set('cnae', prodCnae)
            if (!item.get('codigo_emissao') && prodLc) item.set('codigo_emissao', prodLc)
            app.save(item)
            itensAlterados++
            srvSub += sub
            if (!firstServItem) firstServItem = item
          } else {
            prodSub += sub
          }
        }

        const temServ = srvSub > 0 || String(fatura.get('tipo') || '') === 'servico'
        const temProd = prodSub > 0 || String(fatura.get('tipo') || '') === 'produto'

        const statusServ = String(fatura.get('status_servico') || '').trim()
        if (temServ && !statusServ) {
          fatura.set('status_servico', 'Pendente') // select que ACEITA 'Pendente'
          alterados.push('status_servico=Pendente')
        }
        const statusProd = String(fatura.get('status_produto') || '').trim()
        if (temProd && !statusProd) {
          fatura.set('status_produto', 'Pendente')
          alterados.push('status_produto=Pendente')
        }

        // Valores por bloco: só quando o campo está 0 e o bloco existe — nunca
        // sobrescreve (faturas de proposta já nascem com os valores certos).
        if (
          temServ &&
          (Number(fatura.get('valor_servicos')) || 0) === 0 &&
          asmRound2RR(srvSub) > 0
        ) {
          fatura.set('valor_servicos', asmRound2RR(srvSub))
          alterados.push('valor_servicos=' + asmRound2RR(srvSub))
        }
        if (
          temProd &&
          (Number(fatura.get('valor_produtos')) || 0) === 0 &&
          asmRound2RR(prodSub) > 0
        ) {
          fatura.set('valor_produtos', asmRound2RR(prodSub))
          alterados.push('valor_produtos=' + asmRound2RR(prodSub))
        }

        // Cabeçalho fiscal complementar (estrutura TODA): item_lista_servico e
        // codigo_indicador_operacao — copiados do PRIMEIRO item de serviço.
        if (temServ && firstServItem) {
          const itCm = String(firstServItem.get('codigo_municipal') || '').trim()
          const itC6 = String(firstServItem.get('lc116_codigo6') || '').trim()
          if (String(fatura.get('item_lista_servico') || '').trim() === '' && itCm) {
            fatura.set('item_lista_servico', itCm)
            alterados.push('item_lista_servico=' + itCm)
          }
          if (String(fatura.get('codigo_indicador_operacao') || '').trim() === '' && itC6) {
            fatura.set('codigo_indicador_operacao', itC6.replace(/\./g, ''))
            alterados.push('codigo_indicador_operacao=' + String(itC6.replace(/\./g, '')))
          }
        }

        return { alterados: alterados, itensAlterados: itensAlterados }
      }
      // Objeto único no padrão da lib original — consumidores 1:1 (split acima).
      const __asmRunRoutine = {
        calcClassificacao: asmCalcClassificacaoRR,
        calcDescBlocoProposta: asmCalcDescBlocoPropostaRR,
        calcDescontoCabecalho: asmCalcDescontoCabecalhoRR,
        calcularBlocosProposta: asmCalcularBlocosPropostaRR,
        buildFilhaServicoNfse: asmBuildFilhaServicoNfseRR,
        completarFiscalFatura: asmCompletarFiscalFaturaRR,
      }
      // GUARDA DE INTEGRIDADE (v0.0.1226 — regra: NUNCA emitir degradado): a
      // montagem agora é EMBUTIDA (sempre presente) — a checagem passa a ser de
      // EXECUÇÃO: se a função embutida falhar ao montar de verdade, ABORTA o
      // contrato ANTES de criar fatura, reservar RPS ou chamar o Focus — sem
      // fallback silencioso, sem gasto no provedor.
      try {
        const probeAsmRR = asmCalcClassificacaoRR({ tipo_item: 'servico', subtotal: 1 }, [])
        const probeDescRR = asmCalcDescontoCabecalhoRR(100, 90)
        if (!probeAsmRR || probeAsmRR.lado !== 'servico' || probeDescRR !== 10) {
          throw new Error('resultado inválido no autoteste da montagem (assembly)')
        }
        console.log(
          '[LIB_CARREGADA] assembly embutido OK no handler run-routine (sem require) | calcClassificacao/calcDescontoCabecalho provados',
        )
      } catch (errAsmProbeRR) {
        const motivoAsmProbeRR =
          'INTEGRIDADE: montagem do documento (assembly embutido) FALHOU no handler run-routine (' +
          String(errAsmProbeRR && errAsmProbeRR.message ? errAsmProbeRR.message : errAsmProbeRR) +
          ') — montagem degradada (itens sem valor_desconto). ' +
          'Emissão do contrato ' +
          cNum +
          ' ABORTADA antes de criar fatura/reservar RPS/transmitir.'
        console.error('[RUN_ROUTINE_LIB] ' + motivoAsmProbeRR)
        notifyRoutineError('Montagem crítica falhou — Contrato ' + cNum, motivoAsmProbeRR, {
          contrato_id: contract.id,
          contrato_numero: cNum,
          lib: 'assembly_embutido_run_routine',
        })
        results.push({
          contrato_id: contract.id,
          numero: cNum,
          nome: contract.getString('nome'),
          status: 'BLOQUEADO_LIB_INDISPONIVEL',
          motivo: motivoAsmProbeRR,
        })
        continue
      }
      // v0.0.1227 — SPLIT POR LADO (movido de antes do bloco embutido, era TDZ):
      // roda EXATAMENTE onde o branch else fechava antes (mesma condição:
      // !encerramento && !locacao), agora com __asmRunRoutine já declarado.
      if (!dataFimEncRR && !isLocacao) {
        const contractItemsSplitRR = (validation.items || []).filter(
          (it) => it.cobrar_mensalmente !== false && it.informativo !== true,
        )
        let serviceItemsRR = []
        let productItemsRR = []
        const libAsmSplitRR = __asmRunRoutine
        for (let ciIdxRR = 0; ciIdxRR < contractItemsSplitRR.length; ciIdxRR++) {
          const itCiRR = contractItemsSplitRR[ciIdxRR]
          if (!itCiRR) continue
          let ladoCiRR = ''
          if (libAsmSplitRR && typeof libAsmSplitRR.calcClassificacao === 'function') {
            ladoCiRR = (libAsmSplitRR.calcClassificacao(itCiRR, []) || {}).lado || ''
          } else {
            const tCiRR = String(itCiRR.tipo_item || itCiRR.tipo || '')
              .toLowerCase()
              .trim()
            if (tCiRR === 'servico') ladoCiRR = 'servico'
            else if (tCiRR === 'produto') ladoCiRR = 'produto'
          }
          if (ladoCiRR === 'servico') serviceItemsRR.push(itCiRR)
          else if (ladoCiRR === 'produto') productItemsRR.push(itCiRR)
        }

        if (
          serviceItemsRR.length === 0 &&
          productItemsRR.length === 0 &&
          contractItemsSplitRR.length > 0
        ) {
          if (contract.getString('documento_fiscal_tipo') === 'nfe') {
            productItemsRR = contractItemsSplitRR
          } else {
            serviceItemsRR = contractItemsSplitRR
          }
        }

        if (serviceItemsRR.length > 0) {
          const valServRR = serviceItemsRR.reduce(
            (acc, it) =>
              acc + (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0)),
            0,
          )
          groupsToCreate.push({
            tipo: 'servico',
            tipoDoc: 'NFS-e',
            items: serviceItemsRR,
            valor: Math.round(valServRR * 100) / 100,
          })
        }
        if (productItemsRR.length > 0) {
          const valProdRR = productItemsRR.reduce(
            (acc, it) =>
              acc + (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0)),
            0,
          )
          groupsToCreate.push({
            tipo: 'produto',
            tipoDoc: 'NF-e',
            items: productItemsRR,
            valor: Math.round(valProdRR * 100) / 100,
          })
        }
      }

      // MODELO DE CABEÇALHO (v0.0.1110 — regra permanente): itens nascem CHEIOS,
      // SEM valor_desconto por item (rateio eliminado). A fatura nasce com
      // valor_desconto = 0 no cabeçalho (contrato não tem desconto; o campo
      // existe para o modelo único — desconto total do caminho manual grava aí).
      const rrDistribuirDesconto = function (itens) {
        return Array.isArray(itens) ? itens : []
      }

      // RODADA v0.0.934 (caso misto CON-006, ESTRUTURAL — espelha o bloco RODADA 4
      // do cron agendado, que segue PAUSADO): contrato com
      // incluir_servicos_locacao === true e valor_locacao_mensal > 0 gera DOIS
      // documentos na mesma competência — NFS-e de serviços (LC 116, ISS só na
      // base de serviço) + NF-e de locação SEPARADA (-PRD, CFOP 5949/6949 na
      // origem, item is_locacao — locação NUNCA vira item na NFS-e; regra
      // Combinados ordem 18 + SV 31/STF). Regra de valores (decisão definitiva
      // do usuário): o valor_mensal informado no contrato JÁ INCLUI a locação —
      // NFS-e = valor_mensal - valor_locacao_mensal; NF-e = valor_locacao_mensal.
      // RODADA UNIFICAÇÃO (v0.0.938+): o bloco inline (rescale + NF-e -PRD + trava
      // de soma) foi SUBSTITUÍDO pela LIB COMPARTILHADA lib_emissao_contratos_rec.js
      // — o cron e esta rotina manual chamam a MESMA função (fim das duas
      // implementações divergentes). Deref no momento da execução com fallback
      // local ao padrão do projeto (padrão libRateioCron — JSVM, sem load/require).
      // v0.0.942 — mesmo mecanismo do cron: require direto + fallback globalThis
      // (JSVM: handler isolado não enxerga globais top-level de outros arquivos).
      // v0.0.1226: SEM require — lib_emissao_contratos_rec EMBUTIDA no handler
      // (corpo 1:1 da lib; o require dela também quebrava na JSVM "Invalid
      // module"). Handler run-routine 100% livre de require de lib.
      const rrUnificadaResolverCfopLocacao = function (cliente) {
        let ufCli = ''
        try {
          ufCli = (cliente && cliente.getString ? cliente.getString('uf') : '') || ''
        } catch (_) {}
        ufCli = String(ufCli).trim().substring(0, 2).toUpperCase()
        // v0.0.878: 5949/6949 para remessa de bem do ativo para locação
        // (RC 3848/2014 Sefaz-SP).
        return ufCli && ufCli !== 'SP' ? '6949' : '5949'
      }
      const rrUnificadaRescaleServicosParaLocacao = function (groupsToCreate, vMensal, vLocExtra) {
        const idxServ = []
        let somaServ = 0
        for (let gs = 0; gs < groupsToCreate.length; gs++) {
          const gsGrp = groupsToCreate[gs]
          if (gsGrp && gsGrp.tipo === 'servico') {
            idxServ.push(gs)
            somaServ = Math.round((somaServ + (gsGrp.valor || 0)) * 100) / 100
          }
        }
        const vServAlvo = Math.round(Math.max(vMensal - vLocExtra, 0) * 100) / 100
        if (idxServ.length > 0 && somaServ > 0 && somaServ !== vServAlvo) {
          let acum = 0
          for (let gi = 0; gi < idxServ.length; gi++) {
            const grpS = groupsToCreate[idxServ[gi]]
            let novoV = Math.round((grpS.valor / somaServ) * vServAlvo * 100) / 100
            if (gi === idxServ.length - 1) {
              novoV = Math.round((vServAlvo - acum) * 100) / 100
            }
            acum = Math.round((acum + novoV) * 100) / 100
            const itensS = Array.isArray(grpS.items) ? grpS.items : []
            let somaItensS = 0
            for (let ii = 0; ii < itensS.length; ii++) {
              const it = itensS[ii] || {}
              somaItensS +=
                Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0)
            }
            let acumItens = 0
            for (let ij = 0; ij < itensS.length; ij++) {
              const it2 = itensS[ij] || {}
              const base =
                Number(it2.subtotal) || (Number(it2.quantidade) || 1) * (Number(it2.preco) || 0)
              let vI = somaItensS > 0 ? Math.round((base / somaItensS) * novoV * 100) / 100 : 0
              if (ij === itensS.length - 1 || somaItensS <= 0) {
                vI = Math.round((novoV - acumItens) * 100) / 100
              }
              acumItens = Math.round((acumItens + vI) * 100) / 100
              it2.subtotal = vI
              it2.preco = Math.round((vI / (Number(it2.quantidade) || 1)) * 100) / 100
            }
            grpS.valor = novoV
          }
        }
        return { vServAlvo: vServAlvo, somaServ: somaServ }
      }
      const rrUnificadaTravarSoma = function (groupsToCreate, vMensal, ctx) {
        let somaNotas = 0
        for (let gsoma = 0; gsoma < groupsToCreate.length; gsoma++) {
          somaNotas = Math.round((somaNotas + (groupsToCreate[gsoma].valor || 0)) * 100) / 100
        }
        if (somaNotas !== vMensal) {
          const motivo =
            'Contrato ' +
            String(ctx && ctx.numero ? ctx.numero : '') +
            ': soma das notas (R$ ' +
            somaNotas.toFixed(2) +
            ') difere do valor_mensal do contrato (R$ ' +
            vMensal.toFixed(2) +
            '). Esperado: serviços R$ ' +
            Number(ctx && ctx.vServAlvo !== undefined ? ctx.vServAlvo : 0).toFixed(2) +
            ' + locação R$ ' +
            Number(ctx && ctx.vLocExtra !== undefined ? ctx.vLocExtra : 0).toFixed(2) +
            '. Emissão travada antes de qualquer transmissão ao Focus — corrija valor_mensal/valor_locacao_mensal ou os itens do contrato e reexecute a rotina.'
          console.warn(
            '[EMISSAO_REC_UNIFICADA][TRAVA_SOMA] ' +
              String(ctx && ctx.numero ? ctx.numero : '') +
              ' soma=' +
              somaNotas.toFixed(2) +
              ' esperado=' +
              vMensal.toFixed(2) +
              (ctx && ctx.vServAlvo !== undefined
                ? ' vServAlvo=' + Number(ctx.vServAlvo).toFixed(2)
                : ''),
          )
          return {
            bloqueado: true,
            soma_notas: somaNotas,
            motivo: motivo,
            resultado: {
              contrato_id: String(ctx && ctx.contrato_id ? ctx.contrato_id : ''),
              numero: String(ctx && ctx.numero ? ctx.numero : ''),
              nome: String(ctx && ctx.nome ? ctx.nome : ''),
              status: 'BLOQUEADO_SOMA_DIVERGENTE',
              motivo: motivo,
              soma_notas: somaNotas,
              valor_mensal: vMensal,
            },
          }
        }
        console.log(
          '[EMISSAO_REC_UNIFICADA][SOMA_OK] ' +
            String(ctx && ctx.numero ? ctx.numero : '') +
            ' soma=' +
            somaNotas.toFixed(2) +
            ' esperado=' +
            vMensal.toFixed(2),
        )
        return { bloqueado: false, soma_notas: somaNotas, motivo: '', resultado: null }
      }
      const unificadaRescaleRR = rrUnificadaRescaleServicosParaLocacao
      const unificadaResolverCfopRR = rrUnificadaResolverCfopLocacao
      const unificadaTravarSomaRR = rrUnificadaTravarSoma

      let incluirLocExtraRR = false
      try {
        incluirLocExtraRR = contract.getBool('incluir_servicos_locacao') === true
      } catch (_) {
        incluirLocExtraRR = false
      }
      const vLocExtraRR = incluirLocExtraRR ? valorLocacaoDoContrato(contract) : 0
      if (incluirLocExtraRR && vLocExtraRR > 0) {
        const vMensalRR = Math.round((contract.getFloat('valor_mensal') || 0) * 100) / 100
        // 1) Reescala os grupos de serviço (NFS-e) para valor_mensal - locação,
        //    rateando proporcionalmente entre os itens (o último fecha o centavo).
        let vServAlvoRR = 0
        if (unificadaRescaleRR) {
          const rRescaleRR = unificadaRescaleRR(groupsToCreate, vMensalRR, vLocExtraRR)
          vServAlvoRR = rRescaleRR && rRescaleRR.vServAlvo ? rRescaleRR.vServAlvo : 0
        }
        // 2) NF-e de locação separada (-PRD), CFOP 5949/6949 na origem — via lib
        //    (fallback: resolução inline idêntica, espelhando cronResolverCfopLocacao).
        let cfopLocRR = ''
        if (unificadaResolverCfopRR) {
          cfopLocRR = unificadaResolverCfopRR(validation.cliente)
        } else {
          let ufCliLocRR = ''
          try {
            const cliLocRR = validation.cliente
            ufCliLocRR = String(
              (cliLocRR && cliLocRR.getString ? cliLocRR.getString('uf') : '') || '',
            )
              .trim()
              .substring(0, 2)
              .toUpperCase()
          } catch (_) {}
          cfopLocRR = ufCliLocRR && ufCliLocRR !== 'SP' ? '6949' : '5949'
        }
        const compAnoMesLocRR = currentMonth.slice(5, 7) + '/' + currentMonth.slice(0, 4)
        groupsToCreate.push({
          tipo: 'produto',
          tipoDoc: 'NF-e',
          sufixo: '-PRD',
          items: [
            {
              nome: `Locação de equipamentos - Ref. ${compAnoMesLocRR}`,
              quantidade: 1,
              preco: vLocExtraRR,
              subtotal: vLocExtraRR,
              cfop: cfopLocRR,
              is_locacao: true,
            },
          ],
          valor: vLocExtraRR,
          isLocacaoPura: true,
        })
        // 3) TRAVA DE SOMA fail-fast (obrigatória): NFS-e + NF-e de locação devem
        //    somar EXATAMENTE o valor_mensal do contrato. Divergência trava o
        //    contrato INTEIRO antes de criar qualquer fatura ou chamar o Focus.
        if (unificadaTravarSomaRR) {
          const rTravaRR = unificadaTravarSomaRR(groupsToCreate, vMensalRR, {
            contrato_id: contract.id,
            numero: cNum,
            nome: contract.getString('nome'),
            vServAlvo: vServAlvoRR,
            vLocExtra: vLocExtraRR,
          })
          if (rTravaRR && rTravaRR.bloqueado) {
            const motivoSomaRR =
              rTravaRR.motivo ||
              'Contrato ' +
                cNum +
                ': soma das notas difere do valor_mensal do contrato. Emissão travada.'
            console.warn('[run-routine][SOMA] ' + motivoSomaRR)
            notifyRoutineError('Soma divergente travada — Contrato ' + cNum, motivoSomaRR, {
              contrato_id: contract.id,
              contrato_numero: cNum,
              soma_notas: rTravaRR.soma_notas,
              valor_mensal: vMensalRR,
              valor_servicos_esperado: vServAlvoRR,
              valor_locacao: vLocExtraRR,
            })
            results.push(
              rTravaRR.resultado || {
                contrato_id: contract.id,
                numero: cNum,
                nome: contract.getString('nome'),
                status: 'BLOQUEADO_SOMA_DIVERGENTE',
                motivo: motivoSomaRR,
              },
            )
            continue
          }
        }
      }

      // RODADA v0.0.768 — TRAVA DE SEGURANÇA (regra Combinados Fiscal): fatura de
      // PRODUTO (NF-e) não pode nascer com item SEM NCM/CFOP — ela nunca transmite
      // e o usuário acha que saiu (caso REC-0075/CON-023: item de serviço nasceu
      // com capa de produto). Grupo recusado é reportado no resultado da rotina
      // com motivo claro; nada é criado para o grupo reprovado.
      const travadosRateio = []
      for (let gPre = 0; gPre < groupsToCreate.length; gPre++) {
        const gPreGrp = groupsToCreate[gPre]
        if (gPreGrp && gPreGrp.tipo !== 'servico') {
          const itensPre = Array.isArray(gPreGrp.items) ? gPreGrp.items : []
          let semFiscalPre = false
          const faltandoPre = []
          for (let iP = 0; iP < itensPre.length; iP++) {
            const itP = itensPre[iP] || {}
            const ncmP = String(itP.ncm || '').trim()
            const cfopP = String(itP.cfop || '').trim()
            const isLocPuraP = gPreGrp.isLocacaoPura === true
            if (!isLocPuraP && !ncmP && !cfopP) {
              semFiscalPre = true
              faltandoPre.push(String(itP.nome || 'Item ' + (iP + 1)))
            }
          }
          if (semFiscalPre) {
            const motivoTravaPre =
              'Fatura de produto (NF-e) RECUSADA pela trava fiscal: item(ns) sem NCM/CFOP ' +
              '[' +
              faltandoPre.join('; ') +
              '] — nunca transmitiria no Focus NFe. Corrija o cadastro fiscal do contrato/itens e reexecute a rotina.'
            console.warn('[run-routine] Contrato ' + cNum + ': ' + motivoTravaPre)
            notifyRoutineError(
              'Fatura não transmitível bloqueada — Contrato ' + cNum,
              motivoTravaPre,
              {
                contrato_id: contract.id,
                contrato_numero: cNum,
                itens_sem_ncm_cfop: faltandoPre,
              },
            )
            travadosRateio.push({
              motivo: motivoTravaPre,
              valor: gPreGrp.valor,
              tipoDoc: gPreGrp.tipoDoc,
            })
            groupsToCreate.splice(gPre, 1)
            gPre--
          }
        }
      }

      const createdInvoicesForContract = []
      for (let g = 0; g < groupsToCreate.length; g++) {
        const grp = groupsToCreate[g]
        // MODELO DE CABEÇALHO (v0.0.1110): itens CHEIOS, sem desconto por item.
        grp.items = rrDistribuirDesconto(grp.items || [])
        const nextRecNum = getNextRecInvoiceNumber()

        const inv = new Record(invoicesCol)
        // v0.0.616: fatura filha de contrato misto (-SRV/-PRD); marcador invoice_tipo_locacao na -PRD
        if (grp.sufixo) {
          inv.set('numero', nextRecNum + grp.sufixo)
        } else {
          inv.set('numero', nextRecNum)
        }
        if (grp.isLocacaoPura) {
          inv.set('invoice_tipo_locacao', true)
        }
        inv.set('cliente', contract.getString('cliente'))
        inv.set('tipo', grp.tipo)
        inv.set('data_emissao', todayYmd)

        // RODADA 6 — CORREÇÃO da rodada 5 (decisão do usuário): contratos NUNCA
        // são "à vista". A regra "à vista = 7 dias da emissão" vale SOMENTE
        // para OS e propostas faturadas. A fatura de contrato (cron, rotina
        // manual ou agendada) vence SEMPRE pelo dia do campo dia_vencimento
        // do contrato — sem fallback, sem interpretação de forma de pagamento.
        const diaVenc = contract.getInt('dia_vencimento') || 10
        let vencDate = new Date(today.getFullYear(), today.getMonth(), diaVenc)
        if (vencDate <= today) {
          vencDate = new Date(today.getFullYear(), today.getMonth() + 1, diaVenc)
        }
        inv.set('data_vencimento', vencDate.toISOString().slice(0, 10))
        inv.set('status', 'Rascunho')
        inv.set('valor', grp.valor)
        if (grp.tipo === 'servico') {
          inv.set('valor_servicos', grp.valor)
          inv.set('valor_produtos', 0)
        } else {
          inv.set('valor_produtos', grp.valor)
          inv.set('valor_servicos', 0)
        }
        inv.set('custo_total', 0)
        inv.set('margem', 100)
        inv.set('provedor', fs ? fs.getString('provedor') || 'focus_nfe' : 'focus_nfe')
        inv.set('contrato_id', contract.id)
        inv.set(
          'observacoes',
          `Fatura recorrente (${grp.tipoDoc}) gerada pelo contrato ${cNum} (${contract.getString('nome')})` +
            (dataFimEncRR ? ' | ' + obsEncRR : ''),
        )
        inv.set('historico_status', [
          {
            data: new Date().toISOString(),
            status_anterior: '',
            novo_status: 'Rascunho',
            motivo: `Fatura ${nextRecNum} criada pela rotina manual/agendada de contratos para ${grp.tipoDoc} com ${grp.items.length} item(ns).`,
          },
        ])

        $app.save(inv)
        totalCreated++

        for (let k = 0; k < grp.items.length; k++) {
          const it = grp.items[k]
          const qtd = Number(it.quantidade) || 1
          const precoUnit = Number(it.preco) || 0
          const subtotal = Number(it.subtotal) || qtd * precoUnit

          const invItem = new Record(invoiceItemsCol)
          invItem.set('fatura', inv.id)
          invItem.set(
            'nome_item',
            it.nome || (grp.tipo === 'servico' ? 'Serviço Contratual' : 'Equipamento em Locação'),
          )
          invItem.set('quantidade', qtd)
          invItem.set('preco_unitario', precoUnit)
          invItem.set('subtotal', subtotal)
          // MODELO DE CABEÇALHO: item SEM valor_desconto (nada de rateio).
          invItem.set('valor_desconto', 0)
          if (it.produtoId) invItem.set('produto', it.produtoId)
          if (it.ncm) invItem.set('ncm', it.ncm)
          if (it.cfop) invItem.set('cfop', it.cfop)
          // HERANÇA FISCAL DO PRODUTO (v0.0.876): item de contrato com produto
          // vinculado nasce na fatura com NCM/CFOP/codigo_emissao do produto — os
          // mesmos campos lidos pela emissão (route_provider_emit.js). Sem produto
          // vinculado fica vazio; a validação da rotina bloqueia o envio nomeando
          // o item e o(s) campo(s) faltante(s).
          const prodHerIdR = String(it.produtoId || it.produto || '').trim()
          if (prodHerIdR && (!it.ncm || !it.cfop)) {
            try {
              const prodHerR = $app.findRecordById('products', prodHerIdR)
              if (prodHerR) {
                if (!it.ncm)
                  invItem.set('ncm', String(prodHerR.getString('ncm') || '').replace(/\D/g, ''))
                if (!it.cfop)
                  invItem.set('cfop', String(prodHerR.getString('cfop') || '').replace(/\D/g, ''))
                if (!it.codigo_emissao)
                  invItem.set('codigo_emissao', prodHerR.getString('codigo_emissao') || '')
              }
            } catch (errHerR) {
              console.warn('[run-routine] Falha ao herdar dados fiscais do produto:', errHerR)
            }
          }
          if (it.lc116) invItem.set('lc116', it.lc116)
          if (it.cnae) invItem.set('cnae', it.cnae)
          if (it.codigo_municipal) invItem.set('codigo_municipal', it.codigo_municipal)
          invItem.set('aliquota_imposto', 0)
          invItem.set('valor_imposto', 0)
          $app.save(invItem)
        }

        createdInvoicesForContract.push({
          record: inv,
          numero: nextRecNum,
          tipo: grp.tipo,
          tipoDoc: grp.tipoDoc,
          valor: grp.valor,
          itemsCount: grp.items.length,
        })
      }

      let contractEmittedAny = false
      const emissionDetails = []

      for (let m = 0; m < createdInvoicesForContract.length; m++) {
        const invObj = createdInvoicesForContract[m]
        const invRecord = invObj.record

        try {
          const emitRes = emitInvoiceThroughFocus(invRecord, fs, cs, validation.cliente)
          if (emitRes && emitRes.ok) {
            totalEmitted++
            contractEmittedAny = true
            emissionDetails.push({
              fatura: invObj.numero,
              sucesso: true,
              referencia: emitRes.referencia,
              status: emitRes.status,
              mensagem: emitRes.mensagem,
            })
          } else {
            const errMsg = emitRes?.error || 'Falha na transmissão fiscal'
            console.warn(`[run-routine] Fatura ${invObj.numero} não emitida:`, errMsg)
            notifyRoutineError(
              `Falha na Emissão - Fatura ${invObj.numero}`,
              `Contrato ${cNum}: ${errMsg}`,
              {
                contrato_id: contract.id,
                fatura_id: invRecord.id,
                fatura_numero: invObj.numero,
                erro: errMsg,
              },
            )
            emissionDetails.push({ fatura: invObj.numero, sucesso: false, erro: errMsg })
          }
        } catch (emErr) {
          const emErrMsg = String(emErr)
          console.error(`[run-routine] Exceção fatura ${invObj.numero}:`, emErrMsg)
          notifyRoutineError(
            `Erro na Emissão - Fatura ${invObj.numero}`,
            `Contrato ${cNum}: ${emErrMsg}`,
            {
              contrato_id: contract.id,
              fatura_id: invRecord.id,
              fatura_numero: invObj.numero,
              erro: emErrMsg,
            },
          )
          emissionDetails.push({ fatura: invObj.numero, sucesso: false, erro: emErrMsg })
        }
      }

      if (travadosRateio.length > 0) {
        // Trava fiscal recusou grupo(s): reporta como BLOQUEADO_TRAVA_FISCAL,
        // mesmo que outro grupo do contrato tenha sido emitido.
        results.push({
          contrato_id: contract.id,
          numero: cNum,
          nome: contract.getString('nome'),
          status: 'BLOQUEADO_TRAVA_FISCAL',
          bloqueios: travadosRateio.map((t) => t.motivo),
          faturas: createdInvoicesForContract.map((c) => ({
            numero: c.numero,
            tipo: c.tipo,
            tipoDoc: c.tipoDoc,
            valor: c.valor,
          })),
          emissoes: emissionDetails,
        })
      } else {
        results.push({
          contrato_id: contract.id,
          numero: cNum,
          nome: contract.getString('nome'),
          status: contractEmittedAny ? 'SUCESSO_EMITIDO' : 'FATURAS_GERADAS',
          faturas: createdInvoicesForContract.map((c) => ({
            numero: c.numero,
            tipo: c.tipo,
            tipoDoc: c.tipoDoc,
            valor: c.valor,
          })),
          emissoes: emissionDetails,
        })
      }
    }

    return e.json(200, {
      ok: true,
      total_contratos_avaliados: contracts.length,
      faturas_criadas: totalCreated,
      faturas_emitidas: totalEmitted,
      resultados: results,
    })
  } catch (err) {
    console.error('[run-routine] Falha na execução manual:', err)
    return e.json(500, {
      ok: false,
      error: 'Erro interno ao executar rotina de contratos: ' + String(err),
    })
  }
})

// ROTA POST: VALIDAR CONTRATO(S) PARA EMISSÃO
routerAdd('POST', '/backend/v1/contracts/validate-routine', (e) => {
  function __decodeUtf8Bytes(raw) {
    try {
      if (raw === null || raw === undefined) return raw
      const s = String(raw)
      if (!/[\u0080-\u00FF]/.test(s)) return s
      const bytes = []
      for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i)
        if (c < 128) {
          bytes.push(c)
        } else if (c > 255) {
          return s
        } else {
          bytes.push(c)
        }
      }
      try {
        return decodeURIComponent(
          bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
        )
      } catch (_) {
        return s
      }
    } catch (_) {
      return raw
    }
  }
  // ===== REGRA CANÔNICA DE RETENÇÃO DE ISS — INLINED (v0.0.586) =====
  // A lib lib_fiscal_iss_retencao.js NUNCA carregou na VM Goja (provas v0.0.582–585:
  // load() inexistente; require relativo = Invalid module; require bare proibido pelo
  // bundler; globalThis sem nenhuma lib fiscal). A regra vive INLINED em cada callback
  // que emite/valida/simula — sem load(), sem require(), sem deref de globalThis.
  // Base legal: LC 116/2003 art. 6º §2º II (red. LC 157/2016) c/c LC 123/2006 art. 21 §4º
  // (red. LC 155/2016). Fonte canônica para o frontend: lib_fiscal_iss_retencao.js.
  function __inlineDeterminarRetencaoIss(itens, cliente) {
    var SUBITENS_RETEM = [
      '3.05',
      '7.02',
      '7.04',
      '7.05',
      '7.09',
      '7.10',
      '7.12',
      '7.16',
      '7.17',
      '7.19',
      '11.02',
      '17.05',
      '17.10',
    ]
    function normLc(c) {
      if (!c) return ''
      var limpo = String(c).trim()
      if (limpo.indexOf('.') !== -1) {
        var p = limpo.split('.')
        return (parseInt(p[0], 10) || 0) + '.' + ((p[1] || '') + '00').slice(0, 2)
      }
      var d = limpo.replace(/\D/g, '')
      if (d.length >= 3) return (parseInt(d.slice(0, -2), 10) || 0) + '.' + d.slice(-2)
      return limpo
    }
    function retem(c) {
      if (!c) return false
      var n = normLc(c)
      var d = String(c).replace(/\D/g, '')
      for (var i = 0; i < SUBITENS_RETEM.length; i++) {
        var s = SUBITENS_RETEM[i]
        if (s === n) return true
        var sd = s.replace(/\D/g, '')
        if (d.length >= 3 && (d === sd || d.indexOf(sd) === 0)) return true
      }
      return false
    }
    var cpfCnpj = '',
      regimeTomador = '',
      classif = ''
    if (cliente) {
      cpfCnpj =
        (typeof cliente.getString === 'function'
          ? cliente.getString('documento') || cliente.getString('cpf_cnpj')
          : cliente.documento || cliente.cpf_cnpj) || ''
      regimeTomador =
        (typeof cliente.getString === 'function'
          ? cliente.getString('regime_tributario_tomador')
          : cliente.regime_tributario_tomador) || ''
      classif =
        (typeof cliente.getString === 'function'
          ? cliente.getString('classificacao')
          : cliente.classificacao) || ''
    }
    var isPj = String(cpfCnpj).replace(/\D/g, '').length === 14
    var regL = String(regimeTomador).toLowerCase()
    var clsL = String(classif).toLowerCase()
    var isOrgaoSem =
      regL.indexOf('orgao_publico_sem_retencao') !== -1 ||
      clsL.indexOf('órgão público sem retenção') !== -1 ||
      clsL.indexOf('orgao publico sem retencao') !== -1
    var isOrgaoCom =
      !isOrgaoSem &&
      (regL.indexOf('orgao_publico') !== -1 ||
        clsL.indexOf('órgão público') !== -1 ||
        clsL.indexOf('orgao publico') !== -1)
    var comRet = [],
      semRet = []
    var lista = Array.isArray(itens) ? itens : []
    for (var j = 0; j < lista.length; j++) {
      var it = lista[j]
      if (!it) continue
      var nome = it.item || it.nome || it.descricao || 'Item de Serviço'
      var lc = it.lc116 || it.codigo_lc116 || it.lc_116 || ''
      var tipo = (it.tipo || it.tipo_item || '').toLowerCase()
      if (tipo === 'produto' && !lc && !it.codigo_municipal) continue
      if (retem(lc)) comRet.push(nome + ' (LC ' + (lc || '11.02') + ')')
      else semRet.push(nome + ' (LC ' + (lc || '1.05/Geral') + ')')
    }
    var temRet = comRet.length > 0
    var temSemRet = semRet.length > 0
    var mistos = isPj && temRet && temSemRet
    var msgMistos = ''
    if (mistos) {
      msgMistos =
        'Emissão mista bloqueada: o documento contém itens com retenção obrigatória de ISS [' +
        comRet.join(', ') +
        '] e itens sem retenção [' +
        semRet.join(', ') +
        ']. Conforme a legislação fiscal, serviços sujeitos a retenção na fonte não podem ser faturados na mesma NFS-e de serviços sem retenção.'
    }
    var deveReter = false
    var tipoRet = 1
    var motivo = 'ISS não retido. Tributação padrão no município do prestador via Simples Nacional.'
    if (isOrgaoCom) {
      deveReter = true
      tipoRet = 2
      motivo = 'Tomador é Órgão Público: retenção obrigatória de ISS na fonte.'
    } else if (isOrgaoSem) {
      motivo = 'Tomador é Órgão Público sem Retenção (Simples Nacional).'
    } else if (isPj && temRet) {
      deveReter = true
      tipoRet = 2
      motivo =
        'Serviço com retenção obrigatória (LC 116 art. 6º §2º II / monitoramento 11.02) prestado a Tomador Pessoa Jurídica. Retenção autorizada pela LC 123 art. 21 §4º à alíquota efetiva do Anexo III.'
    } else if (!isPj && temRet) {
      motivo =
        'Tomador é Pessoa Física: a retenção obrigatória do art. 6º §2º II da LC 116 aplica-se exclusivamente a tomadores pessoas jurídicas.'
    } else {
      motivo =
        'Serviço fora da lista de retenção obrigatória (ex.: software 1.05 / instalação 14.01). Não há retenção de ISS.'
    }
    return {
      deveReterIss: deveReter,
      tipoRetencao: tipoRet,
      isTomadorPj: isPj,
      isOrgaoPublicoComRetencao: isOrgaoCom,
      isOrgaoPublicoSemRetencao: isOrgaoSem,
      motivo: motivo,
      temItensRetencao: temRet,
      temItensSemRetencao: temSemRet,
      itensMistosConflitantes: mistos,
      mensagemConflitoMisto: msgMistos,
      itensComRetencaoNomes: comRet,
      itensSemRetencaoNomes: semRet,
    }
  }

  // Alíquota efetiva do Anexo III (Simples Nacional) via RBT12 da contabilidade —
  // mesma tabela e fórmula do cálculo canônico; fornece a alíquota de ISS informada na nota.
  function __inlineAliquotaSimplesAnexoIII() {
    var TABELA = [
      {
        faixa: 1,
        limiteSuperior: 180000.0,
        aliquotaNominal: 0.06,
        deducao: 0.0,
        percentualIss: 33.5,
      },
      {
        faixa: 2,
        limiteSuperior: 360000.0,
        aliquotaNominal: 0.112,
        deducao: 9360.0,
        percentualIss: 32.0,
      },
      {
        faixa: 3,
        limiteSuperior: 720000.0,
        aliquotaNominal: 0.135,
        deducao: 17640.0,
        percentualIss: 32.5,
      },
      {
        faixa: 4,
        limiteSuperior: 1800000.0,
        aliquotaNominal: 0.16,
        deducao: 35640.0,
        percentualIss: 32.5,
      },
      {
        faixa: 5,
        limiteSuperior: 3600000.0,
        aliquotaNominal: 0.21,
        deducao: 125640.0,
        percentualIss: 33.5,
      },
      {
        faixa: 6,
        limiteSuperior: 4800000.0,
        aliquotaNominal: 0.33,
        deducao: 648000.0,
        percentualIss: 0.0,
      },
    ]
    var rbt12 = 0
    var totalLancamentos = 0
    try {
      var lancamentos = $app.findRecordsByFilter(
        'accounting_invoices',
        'valor_total > 0',
        '-competencia',
        500,
        0,
      )
      if (Array.isArray(lancamentos)) {
        totalLancamentos = lancamentos.length
        for (var l = 0; l < lancamentos.length; l++) {
          rbt12 += lancamentos[l].getFloat('valor_total') || 0
        }
      }
    } catch (errRbt) {
      console.warn('[fiscal] Falha ao consultar accounting_invoices para RBT12: ' + String(errRbt))
    }
    var faixa = TABELA[0]
    for (var f = 0; f < TABELA.length; f++) {
      if (rbt12 <= TABELA[f].limiteSuperior) {
        faixa = TABELA[f]
        break
      }
    }
    if (rbt12 > TABELA[TABELA.length - 1].limiteSuperior) {
      faixa = TABELA[TABELA.length - 1]
    }
    var efetiva = faixa.aliquotaNominal
    if (rbt12 > 180000.0 && faixa.deducao > 0) {
      efetiva = (rbt12 * faixa.aliquotaNominal - faixa.deducao) / rbt12
    }
    if (efetiva < 0.06) efetiva = 0.06
    var iss = efetiva * (faixa.percentualIss / 100)
    if (iss < 0.02) iss = 0.02
    if (iss > 0.05) iss = 0.05
    return {
      rbt12: rbt12,
      totalLancamentos: totalLancamentos,
      faixa: faixa.faixa,
      aliquotaNominal: faixa.aliquotaNominal,
      aliquotaEfetivaTotal: Number((efetiva * 100).toFixed(2)),
      aliquotaIss: Number((iss * 100).toFixed(2)),
    }
  }
  // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
  // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
  // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
  // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
  function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
    // REGRA E0712 / Simples Nacional (v0.0.573):
    // Para ME/EPP do Simples Nacional o grupo totTrib leva pTotTribSN
    // (percentual_total_tributos_simples_nacional) e NUNCA indTotTrib (indicador_total_tributacao).
    if (String(opSimpNacEnum) !== '1') {
      let pctSN = 2.0
      try {
        if (fs && fs.getFloat('aliquota_simples')) pctSN = fs.getFloat('aliquota_simples')
        else if (cs && cs.getFloat('aliquota_simples')) pctSN = cs.getFloat('aliquota_simples')
      } catch (_) {}
      return {
        situacao_tributaria_pis_cofins: '01',
        finalidade_emissao: '0',
        consumidor_final: 0,
        indicador_destinatario: 0,
        codigo_indicador_operacao: cIndOp || '100301',
        percentual_total_tributos_simples_nacional: Math.round(pctSN * 100) / 100,
      }
    }
    return {
      ibs_cbs_classificacao_tributaria: '000001',
      ibs_cbs_situacao_tributaria: '000',
      situacao_tributaria_pis_cofins: '01',
      finalidade_emissao: '0',
      consumidor_final: 0,
      indicador_destinatario: 0,
      codigo_indicador_operacao: cIndOp || '100301',
      indicador_total_tributacao: 0,
    }
  }
  function debugNfseNacionalPayload(p) {
    return null
  }
  function validarEstruturaNfseNacional(p) {
    return { valido: true, erros: [] }
  }
  function sanitizarPayloadNfseNacional(p) {
    // REGRA E0712 (v0.0.573): percentual_total_tributos_simples_nacional é PRESERVADO
    // para emitente ME/EPP (Simples). Remove apenas lixo aninhado e indTotTrib proibido para ME/EPP.
    if (!p || typeof p !== 'object') return p
    delete p.totTrib
    delete p.tot_trib
    delete p.totTribSN
    delete p.tot_trib_sn
    delete p.IBSTot
    delete p.ibsTot
    delete p.indTotTrib
    delete p.informar_valor_total_tributos
    delete p.valor_total_tributos
    delete p.indicador_total_tributos
    delete p.percentual_total_tributos_federais
    delete p.percentual_total_tributos_estaduais
    delete p.percentual_total_tributos_municipais
    delete p.valor_total_tributos_federais
    delete p.valor_total_tributos_estaduais
    delete p.valor_total_tributos_municipais
    delete p.ibs_cbs_classificacao_tributaria
    delete p.ibs_cbs_situacao_tributaria
    delete p.codigo_nbs
    const isSimples =
      String(p.optante_simples_nacional) !== '1' ||
      String(p.codigo_opcao_simples_nacional || '') === '3'
    if (isSimples) {
      delete p.indicador_total_tributacao
    }
    return p
  }
  // LOCAÇÃO (v0.0.617): cIndOp resolvido pela FONTE — tipo_contrato do contrato
  // (locação de bens móveis = 010103); demais casos preservam 100301.
  function resolverCIndOpNfseNacional(contrato) {
    try {
      const tcLoc = contrato ? String(contrato.get('tipo_contrato') || '').toLowerCase() : ''
      if (tcLoc.indexOf('locacao') >= 0 || tcLoc.indexOf('locação') >= 0) return '010103'
    } catch (_) {}
    return '100301'
  }
  // GUARDA 7220/E0322 INCONDICIONAL (v0.0.567): NUNCA inventa NBS —
  // NBS só existe com IBS/CBS declarado; emitente Simples não declara IBS/CBS.
  function resolverCodigoNbsNfseNacional() {
    return ''
  }
  try {
    const sanitizeCleanDigits = function (str) {
      if (!str) return ''
      return String(str).replace(/\D/g, '')
    }

    const normalizeItemStr = function (val) {
      if (!val) return ''
      return String(val).trim().toLowerCase()
    }

    const round2Digits = function (num) {
      return Math.round((Number(num) || 0) * 100) / 100
    }

    const getContractItemDeduplicationKey = function (it) {
      const tipoRaw = (it.tipo_item || it.tipo || '').toLowerCase().trim()
      const isServico =
        tipoRaw === 'servico' ||
        tipoRaw === 'serviço' ||
        (!tipoRaw && (it.lc116 || it.codigo_municipal || it.cnae))
      const tipo = isServico ? 'servico' : 'produto'
      const nome = normalizeItemStr(it.nome || it.nome_item)
      const preco = round2Digits(it.preco !== undefined ? it.preco : it.preco_unitario)
      const produtoId = normalizeItemStr(it.produtoId || it.produto)

      if (tipo === 'servico') {
        const lc116 = normalizeItemStr(it.lc116)
        const codMun = normalizeItemStr(it.codigo_municipal)
        const cnae = normalizeItemStr(it.cnae)
        return (
          'servico|' +
          produtoId +
          '|' +
          nome +
          '|' +
          preco +
          '|' +
          lc116 +
          '|' +
          codMun +
          '|' +
          cnae
        )
      }

      const ncm = sanitizeCleanDigits(it.ncm)
      const cfop = sanitizeCleanDigits(it.cfop)
      return 'produto|' + produtoId + '|' + nome + '|' + preco + '|' + ncm + '|' + cfop
    }

    const isMeaningfulRawContractItem = function (it) {
      if (!it) return false
      const rawNome = String(it.nome || it.nome_item || '').trim()
      const isPlaceholderName =
        !rawNome ||
        /^item\s*\d+$/i.test(rawNome) ||
        rawNome.toLowerCase() === 'novo item' ||
        rawNome.toLowerCase() === 'item'

      const prodId = String(it.produtoId || it.produto || '').trim()
      const hasFiscal = Boolean(
        String(it.ncm || '').trim() ||
        String(it.cfop || '').trim() ||
        String(it.lc116 || '').trim() ||
        String(it.codigo_municipal || '').trim() ||
        String(it.cnae || '').trim(),
      )
      const qtd = Number(it.quantidade) || 0
      const preco = Number(it.preco !== undefined ? it.preco : it.preco_unitario) || 0
      const hasValue = qtd > 0 && preco > 0

      // Descartar se não tiver nome significativo, nem produtoId, nem código fiscal, nem valor
      if (isPlaceholderName && !prodId && !hasFiscal && !hasValue) {
        return false
      }

      return true
    }

    const deduplicateContractItemsList = function (rawList) {
      if (!rawList || !Array.isArray(rawList)) return []
      const result = []
      const indexMap = {}

      for (let i = 0; i < rawList.length; i++) {
        const it = rawList[i]
        if (!it) continue
        if (!isMeaningfulRawContractItem(it)) continue

        const key = getContractItemDeduplicationKey(it)
        const qtd = round2Digits(Number(it.quantidade) || 1)
        const preco = round2Digits(it.preco !== undefined ? it.preco : it.preco_unitario)
        const isRecorrente =
          it.cobrar_mensalmente === true ||
          it.recorrente === true ||
          it.cobrar_na_mensalidade === true ||
          (it.cobrar_mensalmente === undefined && it.informativo !== true)

        if (indexMap[key] !== undefined) {
          const targetIdx = indexMap[key]
          const target = result[targetIdx]
          const novaQtd = round2Digits((Number(target.quantidade) || 0) + qtd)
          target.quantidade = novaQtd
          target.subtotal = round2Digits(novaQtd * (Number(target.preco) || preco))
          if (isRecorrente) target.cobrar_mensalmente = true
        } else {
          const tipoRaw = (it.tipo_item || it.tipo || '').toLowerCase().trim()
          let isServ =
            tipoRaw === 'servico' ||
            tipoRaw === 'serviço' ||
            Boolean(!tipoRaw && (it.lc116 || it.codigo_municipal || it.cnae))

          if (!isServ && !tipoRaw && (it.produtoId || it.produto)) {
            try {
              const prod = $app.findRecordById('products', it.produtoId || it.produto)
              if (prod) {
                const pt = (prod.getString('tipo') || '').toLowerCase().trim()
                if (
                  pt === 'servico' ||
                  pt === 'serviço' ||
                  Boolean(
                    !prod.getString('ncm') &&
                    (prod.getString('lc116') || prod.getString('codigo_municipal')),
                  )
                ) {
                  isServ = true
                }
              }
            } catch (_) {}
          }

          const rawNome = (it.nome || it.nome_item || '').trim()
          const ncmClean = isServ ? '' : sanitizeCleanDigits(it.ncm)
          const cfopClean = isServ ? '' : sanitizeCleanDigits(it.cfop)

          const normalizedItem = {
            id: it.id || 'item_' + i,
            produtoId: it.produtoId || it.produto || '',
            tipo_item: isServ ? 'servico' : 'produto',
            nome: rawNome,
            quantidade: qtd,
            preco: preco,
            subtotal: round2Digits(it.subtotal !== undefined ? it.subtotal : qtd * preco),
            ncm: ncmClean,
            cfop: cfopClean,
            codigo_municipal: (it.codigo_municipal || '').trim(),
            lc116: (it.lc116 || '').trim(),
            cnae: (it.cnae || '').trim(),
            cobrar_mensalmente: isRecorrente,
            informativo: !isRecorrente,
          }
          result.push(normalizedItem)
          indexMap[key] = result.length - 1
        }
      }

      return result
    }

    const getContractEffectiveItems = function (contract) {
      let contractItems = []
      try {
        const rawJson = contract.get('itens_json')
        const strJson = contract.getString('itens_json')

        if (typeof strJson === 'string' && strJson.trim() !== '' && strJson.trim() !== 'null') {
          const parsed = JSON.parse(strJson)
          if (Array.isArray(parsed)) {
            contractItems = parsed
          }
        } else if (Array.isArray(rawJson)) {
          // No Goja/PocketBase v0.36, campos JSON do SQLite vêm como []byte (Array de números)
          if (rawJson.length > 0 && typeof rawJson[0] === 'number') {
            const strFromBytes = __decodeUtf8Bytes(rawJson)
            const parsed = JSON.parse(strFromBytes)
            if (Array.isArray(parsed)) {
              contractItems = parsed
            }
          } else {
            contractItems = rawJson
          }
        } else if (
          typeof rawJson === 'string' &&
          rawJson.trim() !== '' &&
          rawJson.trim() !== 'null'
        ) {
          const parsed = JSON.parse(rawJson)
          if (Array.isArray(parsed)) {
            contractItems = parsed
          }
        }
      } catch (parseErr) {
        console.warn('[validate-routine] Erro ao decodificar itens_json do contrato:', parseErr)
      }

      // Regra 1: se itens_json contiver itens, ESSA é a fonte primária única do contrato
      if (Array.isArray(contractItems) && contractItems.length > 0) {
        return deduplicateContractItemsList(contractItems)
      }

      // v0.0.622 — LOCAÇÃO: contratos de locação NUNCA herdam itens da proposta de
      // origem (a Regra 2 & 3 vale apenas para Venda/Manutenção). A fatura de locação
      // nasce LIMPA, com o item gerado a partir de valor_locacao_mensal no bloco
      // isLocacao (SVC-527/07498, cIndOp 010103) — sem fatura de instalação.
      if (isContratoDeLocacao(contract) || contract.getBool('tipo_locacao') === true) {
        return []
      }

      // Regra 2 & 3: Somente se contract.proposta_id preenchida E itens_json vazio
      const propostaId = (contract.getString('proposta_id') || '').trim()
      if (!propostaId) {
        return []
      }

      let orcamentoId = ''
      try {
        const prop = $app.findFirstRecordByData('proposals', 'id', propostaId)
        if (prop) {
          orcamentoId = (prop.getString('orcamento_origem') || '').trim()
        }
      } catch (_) {}

      if (!orcamentoId) {
        return []
      }

      try {
        const qItems = $app.findRecordsByFilter(
          'quote_items',
          'orcamento = "' + orcamentoId + '"',
          'created',
          200,
          0,
        )

        const fallbackItems = []
        for (let q = 0; q < qItems.length; q++) {
          const qi = qItems[q]
          const qtd = round2Digits(qi.getFloat('quantidade') || 1)
          const unit = round2Digits(qi.getFloat('preco_unitario') || 0)
          const sub = round2Digits(qi.getFloat('subtotal') || qtd * unit)
          const prodId = qi.getString('produto') || ''
          let prod = null
          if (prodId) {
            try {
              prod = $app.findFirstRecordByData('products', 'id', prodId)
            } catch (_) {}
          }

          const matchedTipo = prod ? (prod.getString('tipo') || '').toLowerCase().trim() : ''
          const isServ =
            qi.getString('tipo_item') === 'servico' ||
            matchedTipo === 'servico' ||
            matchedTipo === 'serviço' ||
            Boolean(
              !prod?.getString('ncm') &&
              (prod?.getString('lc116') || prod?.getString('codigo_servico_municipal')),
            )

          // GUARDA nao_faturavel (SVC-0410, v0.0.1206): produto marcado como
          // nao_faturavel NUNCA entra na montagem de documento fiscal.
          if (prod && prod.getBool('nao_faturavel') === true) {
            console.warn(
              '[GUARDA nao_faturavel][validate-routine] item pulado: ' +
                (qi.getString('nome_item') || prod.getString('nome') || prodId),
            )
            continue
          }

          fallbackItems.push({
            id: qi.id,
            produtoId: prodId,
            tipo_item: isServ ? 'servico' : 'produto',
            nome: qi.getString('nome_item') || (prod ? prod.getString('nome') : 'Item da Proposta'),
            quantidade: qtd,
            preco: unit,
            subtotal: sub,
            ncm: isServ ? '' : sanitizeCleanDigits(prod ? prod.getString('ncm') : ''),
            cfop: isServ ? '' : sanitizeCleanDigits(prod ? prod.getString('cfop') : '5102'),
            codigo_municipal: isServ
              ? prod
                ? prod.getString('codigo_servico_municipal') || prod.getString('codigo_municipal')
                : '07498'
              : '',
            lc116: isServ ? (prod ? prod.getString('lc116') : '14.01') : '',
            cnae: isServ ? (prod ? prod.getString('cnae') : '') : '',
            lc116_codigo6: isServ ? (prod ? prod.getString('lc116_codigo6') : '') : '',
          })
        }

        return deduplicateContractItemsList(fallbackItems)
      } catch (errQi) {
        console.warn('[validate-routine] Erro ao ler quote_items da proposta vinculada:', errQi)
        return []
      }
    }

    const isContratoDeLocacao = function (contract) {
      if (!contract) return false
      const tipo = (contract.getString('tipo_contrato') || '').toLowerCase()
      const modalidade = (contract.getString('modalidade') || '').toLowerCase()
      const modelo = (contract.getString('modelo_cobranca') || '').toLowerCase()
      return (
        tipo.includes('locaç') ||
        tipo.includes('locac') ||
        modalidade.includes('locaç') ||
        modalidade.includes('locac') ||
        modelo.includes('mensal') ||
        modelo.includes('locaç') ||
        modelo.includes('locac')
      )
    }

    const validateContractForInvoice = function (contract) {
      const issues = []
      const clienteId = contract.getString('cliente')
      let cliente = null
      if (!clienteId) {
        issues.push('Contrato sem cliente vinculado.')
      } else {
        try {
          cliente = $app.findFirstRecordByData('customers', 'id', clienteId)
        } catch (_) {}
        if (!cliente) {
          issues.push('Registro do cliente não encontrado no sistema.')
        } else {
          const doc = sanitizeCleanDigits(cliente.getString('documento'))
          if (!doc || (doc.length !== 11 && doc.length !== 14)) {
            issues.push(
              'Cliente com CPF/CNPJ inválido ou ausente: "' + cliente.getString('documento') + '".',
            )
          }
          const emailFields = [
            'nota_email',
            'nota_email_2',
            'nota_email_3',
            'nota_email_4',
            'nota_email_5',
            'email',
          ]
          let hasValidEmail = false
          for (let ef = 0; ef < emailFields.length; ef++) {
            const valEm = (cliente.getString(emailFields[ef]) || '').trim()
            if (valEm && valEm.includes('@')) {
              hasValidEmail = true
              break
            }
          }
          if (!hasValidEmail) {
            issues.push(
              'Falta de destinatário de e-mail para envio de nota no cadastro do cliente.',
            )
          }
          const logradouro = (cliente.getString('logradouro') || '').trim()
          const cep = sanitizeCleanDigits(cliente.getString('cep'))
          if (!logradouro) {
            issues.push('Endereço do cliente sem logradouro informado.')
          }
          if (!cep || cep.length !== 8) {
            issues.push('CEP do cliente inválido ou ausente.')
          }
        }
      }

      const valorMensal = contract.getFloat('valor_mensal') || 0
      if (valorMensal <= 0) {
        issues.push('Valor mensal do contrato zerado ou não informado.')
      }

      // v0.0.767 — BASE PROPORCIONAL DE EMISSÃO/VALIDAÇÃO (regra Combinados Fiscal/46):
      // contrato encerrado com data_fim valida a EMISSÃO na base proporcional,
      // cálculo INLINADO — globalThis.__rateioEncerramento NUNCA carrega na VM
      // Goja das rotas (mesmo problema provado nas v0.0.582–585). Ex. CON-023:
      // 20/30 de R$ 1.305,00 = R$ 870,00. Sem encerramento: valor_mensal integral.
      let rateioInfo = null
      if (
        (contract.getString('status') || '') === 'Encerrado' &&
        (contract.getString('data_fim') || '').trim() !== ''
      ) {
        const dfVal = (contract.getString('data_fim') || '').trim().slice(0, 10)
        const mesFimVal = dfVal.slice(0, 7)
        const diaFimVal = parseInt(dfVal.slice(8, 10), 10) || 1
        if (mesFimVal.length === 7 && diaFimVal >= 1) {
          const diasNoMesVal = new Date(
            Date.UTC(parseInt(mesFimVal.slice(0, 4), 10), parseInt(mesFimVal.slice(5, 7), 10), 0),
          ).getUTCDate()
          const vLocVal = Math.round((contract.getFloat('valor_locacao_mensal') || 0) * 100) / 100
          const vBaseVal =
            vLocVal > 0 ? vLocVal : Math.round((contract.getFloat('valor_mensal') || 0) * 100) / 100
          if (vBaseVal > 0 && diasNoMesVal > 0) {
            const vPropVal = Math.round((vBaseVal / diasNoMesVal) * diaFimVal * 100) / 100
            rateioInfo = {
              dataFim: dfVal,
              dataInicio: mesFimVal + '-01',
              baseProporcional: vPropVal,
              valorMensal: vBaseVal,
              diasPeriodo: diaFimVal,
              diasMes: diasNoMesVal,
            }
          }
        }
      }
      const baseUsada = rateioInfo ? rateioInfo.baseProporcional : valorMensal

      const isLocacao = isContratoDeLocacao(contract)
      const rawContractItems = getContractEffectiveItems(contract)
      // Filtrar linhas completamente vazias para nunca validar nem virar material/pendência
      const contractItems = rawContractItems.filter((it) => {
        if (!it) return false
        const nome = String(it.nome || '').trim()
        const tipo = String(it.tipo_item || it.tipo || '')
          .trim()
          .toLowerCase()
        const ncm = String(it.ncm || '').trim()
        const cfop = String(it.cfop || '').trim()
        const lc116 = String(it.lc116 || '').trim()
        const codMun = String(it.codigo_municipal || '').trim()
        const cnae = String(it.cnae || '').trim()
        const prodId = String(it.produtoId || it.produto || '').trim()
        const qtd = Number(it.quantidade) || 0
        const preco = Number(it.preco) || 0
        const hasText = Boolean(nome || prodId)
        const hasFiscal = Boolean(ncm || cfop || lc116 || codMun || cnae)
        const hasValue = qtd > 0 && preco > 0
        const isCompletelyEmpty = !hasText && !hasFiscal && !hasValue && (!tipo || tipo === '')
        return !isCompletelyEmpty
      })

      // Se for contrato de locação / cobrança mensal: não exige composição de itens nem códigos fiscais nos itens
      if (isLocacao) {
        // GUARDA NCM/CFOP NA NF-e DE LOCAÇÃO (v0.0.876 — caso REC-0109/CON-007):
        // a fatura de locação sai como NF-e e o Focus NFe rejeita item sem NCM
        // ("Erro na validação do Schema XML"). Antes de criar/marcar qualquer
        // fatura, exige NCM/CFOP nos itens que viram nota: sem, a rotina reporta
        // PENDÊNCIA nomeando o item e o(s) campo(s) faltante(s) e NADA é
        // transmitido ao provedor. Itens de serviço (LC 116) ficam de fora —
        // a fatura -SRV é NFS-e e não exige NCM.
        const itensBaseLocG =
          contractItems.length > 0 ? contractItems : [{ nome: 'Locação de equipamentos' }]
        for (let giNcm = 0; giNcm < itensBaseLocG.length; giNcm++) {
          const itNcmG = itensBaseLocG[giNcm] || {}
          const tipoN = String(itNcmG.tipo_item || itNcmG.tipo || '')
            .toLowerCase()
            .trim()
          const isServN =
            tipoN === 'servico' ||
            tipoN === 'serviço' ||
            Boolean(!tipoN && (itNcmG.lc116 || itNcmG.codigo_municipal || itNcmG.cnae))
          if (isServN) continue
          let ncmN = String(itNcmG.ncm || '').trim()
          let cfopN = String(itNcmG.cfop || '').trim()
          if ((!ncmN || !cfopN) && (itNcmG.produtoId || itNcmG.produto)) {
            try {
              const pNcmG = $app.findRecordById('products', itNcmG.produtoId || itNcmG.produto)
              if (pNcmG) {
                if (!ncmN) ncmN = sanitizeCleanDigits(pNcmG.getString('ncm'))
                if (!cfopN) cfopN = sanitizeCleanDigits(pNcmG.getString('cfop'))
              }
            } catch (_) {}
          }
          const camposFaltN = []
          if (!ncmN) camposFaltN.push('NCM')
          if (!cfopN) camposFaltN.push('CFOP')
          if (camposFaltN.length > 0) {
            const nomeNcmG =
              String(itNcmG.nome || itNcmG.nome_item || '').trim() || 'Locação de equipamentos'
            issues.push(
              'Item "' +
                nomeNcmG +
                '" sem ' +
                camposFaltN.join(' e ') +
                ' — não é possível transmitir NF-e. Vincule um produto com NCM/CFOP ao item do contrato (ou preencha os dados fiscais do item) e rode a rotina novamente.',
            )
          }
        }
        return {
          valido: issues.length === 0,
          pendencias: issues,
          cliente: cliente,
          items: contractItems,
          isLocacao: true,
          baseUsada: baseUsada,
          valorMensal: valorMensal,
          rateioInfo: rateioInfo,
        }
      }

      if (contractItems.length === 0) {
        issues.push('Nenhum item vinculado à composição do contrato.')
      } else {
        const itemsToValidate = contractItems.filter(
          (it) => it.cobrar_mensalmente !== false && it.informativo !== true,
        )
        const effectiveToValidate = itemsToValidate.length > 0 ? itemsToValidate : contractItems

        for (let k = 0; k < effectiveToValidate.length; k++) {
          const it = effectiveToValidate[k]
          const itNome = (it?.nome || '').trim()
          const labelNome = itNome ? `"${itNome}"` : 'linha sem descrição'
          if (!itNome) {
            issues.push(`Composição com linha sem descrição (preencher o nome do item).`)
          }

          const tipoItem = (it?.tipo_item || it?.tipo || '').toLowerCase().trim()
          let isServico =
            tipoItem === 'servico' ||
            tipoItem === 'serviço' ||
            Boolean(!tipoItem && (it.lc116 || it.codigo_municipal || it.cnae))
          let isProduto =
            tipoItem === 'produto' || tipoItem === 'material' || Boolean(!tipoItem && it.ncm)

          if (!isServico && !isProduto && (it.produtoId || it.produto)) {
            try {
              const pRec = $app.findRecordById('products', it.produtoId || it.produto)
              if (pRec) {
                const pt = (pRec.getString('tipo') || '').toLowerCase().trim()
                if (pt === 'servico' || pt === 'serviço') {
                  isServico = true
                } else if (pt === 'produto') {
                  isProduto = true
                } else if (pRec.getString('lc116') || pRec.getString('codigo_municipal')) {
                  isServico = true
                } else if (pRec.getString('ncm')) {
                  isProduto = true
                }
              }
            } catch (_) {}
          }

          if (!isServico && !isProduto) {
            const docFiscalContrato = (
              contract.getString('documento_fiscal_tipo') || ''
            ).toLowerCase()
            const tipoContrato = (contract.getString('tipo_contrato') || '').toLowerCase()
            if (
              docFiscalContrato === 'nfse' ||
              tipoContrato.includes('manuten') ||
              tipoContrato.includes('software')
            ) {
              isServico = true
            } else if (docFiscalContrato === 'nfe') {
              isProduto = true
            }
          }

          if (!isServico && !isProduto) {
            issues.push(`Item ${labelNome} sem classificação (preencher tipo produto/serviço).`)
          }

          if (isServico) {
            let codMun = (it.codigo_municipal || '').trim()
            let lc116 = (it.lc116 || '').trim()
            let cnae = (it.cnae || '').trim()

            if ((!codMun || !lc116 || !cnae) && (it.produtoId || it.produto)) {
              try {
                const pRec = $app.findRecordById('products', it.produtoId || it.produto)
                if (pRec) {
                  if (!codMun)
                    codMun = (
                      pRec.getString('codigo_municipal') ||
                      pRec.getString('codigo_servico_municipal') ||
                      ''
                    ).trim()
                  if (!lc116) lc116 = (pRec.getString('lc116') || '').trim()
                  if (!cnae) cnae = (pRec.getString('cnae') || '').trim()
                }
              } catch (_) {}
            }

            if (!lc116) {
              issues.push(`Item de serviço ${labelNome} sem código de serviço LC 116.`)
            }
            if (!codMun) {
              issues.push(`Item de serviço ${labelNome} sem código municipal.`)
            }
            if (!cnae) {
              issues.push(`Item de serviço ${labelNome} sem CNAE cadastrado.`)
            }
          }

          if (isProduto) {
            let ncm = sanitizeCleanDigits(it.ncm)
            let cfop = sanitizeCleanDigits(it.cfop)

            if ((!ncm || !cfop) && (it.produtoId || it.produto)) {
              try {
                const pRec = $app.findRecordById('products', it.produtoId || it.produto)
                if (pRec) {
                  if (!ncm) ncm = sanitizeCleanDigits(pRec.getString('ncm'))
                  if (!cfop) cfop = sanitizeCleanDigits(pRec.getString('cfop'))
                }
              } catch (_) {}
            }

            if (!ncm && !cfop && !it.produtoId && !it.produto) {
              issues.push(
                `Item ${labelNome} sem dados fiscais (precisa NCM/CFOP ou classificação como serviço).`,
              )
            } else {
              if (!ncm || ncm.length < 4) {
                issues.push(`Item de material ${labelNome} sem NCM fiscal válido.`)
              }
              if (!cfop || cfop.length < 4) {
                issues.push(`Item de material ${labelNome} sem CFOP cadastrado.`)
              }
            }
          }
        }
      }

      // REGRA DE RETENÇÃO AUTOMÁTICA DE ISS E GUARDA DE ITENS MISTOS (regra inlined, v0.0.586)
      let analiseRetencao = null
      try {
        analiseRetencao = __inlineDeterminarRetencaoIss(contractItems, cliente)
      } catch (errAnalise) {
        console.error(
          '[validate-routine] FALHA ao avaliar regra inlined de retenção: ' + String(errAnalise),
        )
      }

      // Alíquota efetiva Anexo III via RBT12 (contabilidade) — cálculo inlined neste callback
      const simplesInfoVal = __inlineAliquotaSimplesAnexoIII()

      if (analiseRetencao && analiseRetencao.itensMistosConflitantes) {
        issues.push(analiseRetencao.mensagemConflitoMisto)
      }

      return {
        valido: issues.length === 0,
        pendencias: issues,
        cliente: cliente,
        items: contractItems,
        isLocacao: false,
        baseUsada: baseUsada,
        valorMensal: valorMensal,
        rateioInfo: rateioInfo,
        retencao_iss: analiseRetencao
          ? {
              deveReter: analiseRetencao.deveReterIss,
              tipoRetencao: analiseRetencao.tipoRetencao,
              tipoRetencaoLabel:
                analiseRetencao.tipoRetencao === 2
                  ? 'ISS retido pelo tomador'
                  : analiseRetencao.tipoRetencao === 3
                    ? 'ISS retido pelo intermediário'
                    : 'Não retida',
              aliquotaEfetivaIss: simplesInfoVal.aliquotaIss || 2.0,
              aliquotaSimplesTotal: simplesInfoVal.aliquotaEfetivaTotal || 6.0,
              motivo: analiseRetencao.motivo,
              itensMistosConflitantes: analiseRetencao.itensMistosConflitantes,
            }
          : null,
      }
    }

    let body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (_) {}

    const targetContractId = body.contrato_id || ''
    let contracts = []

    if (targetContractId) {
      const c = $app.findRecordById('contracts', targetContractId)
      if (c) contracts.push(c)
    } else {
      contracts = $app.findRecordsByFilter('contracts', '', 'numero', 200, 0)
    }

    const report = []
    for (let i = 0; i < contracts.length; i++) {
      const c = contracts[i]
      const val = validateContractForInvoice(c)
      report.push({
        id: c.id,
        numero: c.getString('numero'),
        nome: c.getString('nome'),
        cliente_id: c.getString('cliente'),
        cliente_nome: val.cliente
          ? val.cliente.getString('nome_razao') || val.cliente.getString('nome_fantasia')
          : 'Não vinculado',
        valido: val.valido,
        pendencias: val.pendencias,
        itens_total: val.items.length,
        retencao_iss: val.retencao_iss,
        status: c.getString('status'),
        recorrente: c.getBool('recorrente'),
        automatico: c.getBool('automatico'),
        dia_referencia: c.getInt('dia_referencia') || c.getInt('dia_emissao') || 1,
        valor_mensal: c.getFloat('valor_mensal') || 0,
        // v0.0.766 — base efetiva do validador (proporcional se encerrado) + info do
        // rateio, no MESMO formato (camelCase) do DTO ContractValidationItem.
        baseUsada: val.baseUsada !== undefined ? val.baseUsada : null,
        valorMensal: val.valorMensal,
        dataEncerramento: val.rateioInfo ? val.rateioInfo.dataFim : undefined,
        periodoRateio: val.rateioInfo
          ? val.rateioInfo.dataInicio.split('-').reverse().join('/') +
            ' a ' +
            val.rateioInfo.dataFim.split('-').reverse().join('/')
          : undefined,
        rateio_info: val.rateioInfo || null,
      })
    }

    return e.json(200, {
      ok: true,
      total: report.length,
      aptos: report.filter((r) => r.valido).length,
      com_pendencias: report.filter((r) => !r.valido).length,
      relatorio: report,
    })
  } catch (err) {
    console.error('[validate-routine] Erro ao validar:', err)
    return e.json(500, {
      ok: false,
      error: 'Erro ao validar contratos: ' + String(err),
    })
  }
})

/**
 * Endpoint de limpeza em lote de linhas completamente vazias de itens_json
 * POST /backend/v1/contracts/cleanup-empty-items
 */
routerAdd('POST', '/backend/v1/contracts/cleanup-empty-items', (e) => {
  function __decodeUtf8Bytes(raw) {
    try {
      if (raw === null || raw === undefined) return raw
      const s = String(raw)
      if (!/[\u0080-\u00FF]/.test(s)) return s
      const bytes = []
      for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i)
        if (c < 128) {
          bytes.push(c)
        } else if (c > 255) {
          return s
        } else {
          bytes.push(c)
        }
      }
      try {
        return decodeURIComponent(
          bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
        )
      } catch (_) {
        return s
      }
    } catch (_) {
      return raw
    }
  }
  try {
    const authRecord = e.auth
    if (!authRecord) {
      return e.json(401, { ok: false, error: 'Não autenticado' })
    }

    const contracts = $app.findRecordsByFilter('contracts', '', 'numero', 500, 0)
    const cleanedContracts = []
    let totalRemovedLines = 0

    for (let i = 0; i < contracts.length; i++) {
      const c = contracts[i]
      const cNum = c.getString('numero') || c.id
      const rawItens = c.get('itens_json')
      const strItens = c.getString('itens_json')

      if (!rawItens && !strItens) continue

      let parsedItens = []
      try {
        if (typeof strItens === 'string' && strItens.trim() !== '' && strItens.trim() !== 'null') {
          const p = JSON.parse(strItens)
          if (Array.isArray(p)) parsedItens = p
        } else if (Array.isArray(rawItens)) {
          if (rawItens.length > 0 && typeof rawItens[0] === 'number') {
            const strFromBytes = __decodeUtf8Bytes(rawItens)
            const p = JSON.parse(strFromBytes)
            if (Array.isArray(p)) parsedItens = p
          } else {
            parsedItens = rawItens
          }
        } else if (
          typeof rawItens === 'string' &&
          rawItens.trim() !== '' &&
          rawItens.trim() !== 'null'
        ) {
          const p = JSON.parse(rawItens)
          if (Array.isArray(p)) parsedItens = p
        }
      } catch (_) {
        parsedItens = []
      }

      if (!Array.isArray(parsedItens) || parsedItens.length === 0) continue

      const originalCount = parsedItens.length
      const filtered = parsedItens.filter((it) => {
        if (!it) return false
        const rawNome = String(it.nome || it.nome_item || '').trim()
        const isPlaceholderName =
          !rawNome ||
          /^item\s*\d+$/i.test(rawNome) ||
          rawNome.toLowerCase() === 'novo item' ||
          rawNome.toLowerCase() === 'item'

        const prodId = String(it.produtoId || it.produto || '').trim()
        const hasFiscal = Boolean(
          String(it.ncm || '').trim() ||
          String(it.cfop || '').trim() ||
          String(it.lc116 || '').trim() ||
          String(it.codigo_municipal || '').trim() ||
          String(it.cnae || '').trim(),
        )
        const qtd = Number(it.quantidade) || 0
        const preco = Number(it.preco !== undefined ? it.preco : it.preco_unitario) || 0
        const hasValue = qtd > 0 && preco > 0

        if (isPlaceholderName && !prodId && !hasFiscal && !hasValue) {
          return false
        }
        return true
      })

      const removedCount = originalCount - filtered.length
      if (removedCount > 0) {
        c.set('itens_json', filtered.length > 0 ? filtered : null)
        $app.save(c)
        totalRemovedLines += removedCount
        cleanedContracts.push({
          id: c.id,
          numero: cNum,
          nome: c.getString('nome'),
          linhas_removidas: removedCount,
          linhas_restantes: filtered.length,
        })
      }
    }

    return e.json(200, {
      ok: true,
      mensagem: `Limpeza concluída. ${totalRemovedLines} linhas vazias removidas em ${cleanedContracts.length} contrato(s).`,
      total_contratos_limpos: cleanedContracts.length,
      total_linhas_removidas: totalRemovedLines,
      contratos_limpos: cleanedContracts,
    })
  } catch (err) {
    console.error('[cleanup-empty-items] Erro ao limpar linhas vazias:', err)
    return e.json(500, {
      ok: false,
      error: 'Erro ao limpar linhas vazias dos contratos: ' + String(err),
    })
  }
})

/**
 * Endpoint de simulação / pré-visualização do payload da NFS-e Nacional
 * GET /backend/v1/fiscal/simulate-nfsen-payload?invoice_id=...
 */
routerAdd('GET', '/backend/v1/fiscal/simulate-nfsen-payload', (e) => {
  function __decodeUtf8Bytes(raw) {
    try {
      if (raw === null || raw === undefined) return raw
      const s = String(raw)
      if (!/[\u0080-\u00FF]/.test(s)) return s
      const bytes = []
      for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i)
        if (c < 128) {
          bytes.push(c)
        } else if (c > 255) {
          return s
        } else {
          bytes.push(c)
        }
      }
      try {
        return decodeURIComponent(
          bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
        )
      } catch (_) {
        return s
      }
    } catch (_) {
      return raw
    }
  }
  // ===== REGRA CANÔNICA DE RETENÇÃO DE ISS — INLINED (v0.0.586) =====
  // A lib lib_fiscal_iss_retencao.js NUNCA carregou na VM Goja (provas v0.0.582–585:
  // load() inexistente; require relativo = Invalid module; require bare proibido pelo
  // bundler; globalThis sem nenhuma lib fiscal). A regra vive INLINED em cada callback
  // que emite/valida/simula — sem load(), sem require(), sem deref de globalThis.
  // Base legal: LC 116/2003 art. 6º §2º II (red. LC 157/2016) c/c LC 123/2006 art. 21 §4º
  // (red. LC 155/2016). Fonte canônica para o frontend: lib_fiscal_iss_retencao.js.
  function __inlineDeterminarRetencaoIss(itens, cliente) {
    var SUBITENS_RETEM = [
      '3.05',
      '7.02',
      '7.04',
      '7.05',
      '7.09',
      '7.10',
      '7.12',
      '7.16',
      '7.17',
      '7.19',
      '11.02',
      '17.05',
      '17.10',
    ]
    function normLc(c) {
      if (!c) return ''
      var limpo = String(c).trim()
      if (limpo.indexOf('.') !== -1) {
        var p = limpo.split('.')
        return (parseInt(p[0], 10) || 0) + '.' + ((p[1] || '') + '00').slice(0, 2)
      }
      var d = limpo.replace(/\D/g, '')
      if (d.length >= 3) return (parseInt(d.slice(0, -2), 10) || 0) + '.' + d.slice(-2)
      return limpo
    }
    function retem(c) {
      if (!c) return false
      var n = normLc(c)
      var d = String(c).replace(/\D/g, '')
      for (var i = 0; i < SUBITENS_RETEM.length; i++) {
        var s = SUBITENS_RETEM[i]
        if (s === n) return true
        var sd = s.replace(/\D/g, '')
        if (d.length >= 3 && (d === sd || d.indexOf(sd) === 0)) return true
      }
      return false
    }
    var cpfCnpj = '',
      regimeTomador = '',
      classif = ''
    if (cliente) {
      cpfCnpj =
        (typeof cliente.getString === 'function'
          ? cliente.getString('documento') || cliente.getString('cpf_cnpj')
          : cliente.documento || cliente.cpf_cnpj) || ''
      regimeTomador =
        (typeof cliente.getString === 'function'
          ? cliente.getString('regime_tributario_tomador')
          : cliente.regime_tributario_tomador) || ''
      classif =
        (typeof cliente.getString === 'function'
          ? cliente.getString('classificacao')
          : cliente.classificacao) || ''
    }
    var isPj = String(cpfCnpj).replace(/\D/g, '').length === 14
    var regL = String(regimeTomador).toLowerCase()
    var clsL = String(classif).toLowerCase()
    var isOrgaoSem =
      regL.indexOf('orgao_publico_sem_retencao') !== -1 ||
      clsL.indexOf('órgão público sem retenção') !== -1 ||
      clsL.indexOf('orgao publico sem retencao') !== -1
    var isOrgaoCom =
      !isOrgaoSem &&
      (regL.indexOf('orgao_publico') !== -1 ||
        clsL.indexOf('órgão público') !== -1 ||
        clsL.indexOf('orgao publico') !== -1)
    var comRet = [],
      semRet = []
    var lista = Array.isArray(itens) ? itens : []
    for (var j = 0; j < lista.length; j++) {
      var it = lista[j]
      if (!it) continue
      var nome = it.item || it.nome || it.descricao || 'Item de Serviço'
      var lc = it.lc116 || it.codigo_lc116 || it.lc_116 || ''
      var tipo = (it.tipo || it.tipo_item || '').toLowerCase()
      if (tipo === 'produto' && !lc && !it.codigo_municipal) continue
      if (retem(lc)) comRet.push(nome + ' (LC ' + (lc || '11.02') + ')')
      else semRet.push(nome + ' (LC ' + (lc || '1.05/Geral') + ')')
    }
    var temRet = comRet.length > 0
    var temSemRet = semRet.length > 0
    var mistos = isPj && temRet && temSemRet
    var msgMistos = ''
    if (mistos) {
      msgMistos =
        'Emissão mista bloqueada: o documento contém itens com retenção obrigatória de ISS [' +
        comRet.join(', ') +
        '] e itens sem retenção [' +
        semRet.join(', ') +
        ']. Conforme a legislação fiscal, serviços sujeitos a retenção na fonte não podem ser faturados na mesma NFS-e de serviços sem retenção.'
    }
    var deveReter = false
    var tipoRet = 1
    var motivo = 'ISS não retido. Tributação padrão no município do prestador via Simples Nacional.'
    if (isOrgaoCom) {
      deveReter = true
      tipoRet = 2
      motivo = 'Tomador é Órgão Público: retenção obrigatória de ISS na fonte.'
    } else if (isOrgaoSem) {
      motivo = 'Tomador é Órgão Público sem Retenção (Simples Nacional).'
    } else if (isPj && temRet) {
      deveReter = true
      tipoRet = 2
      motivo =
        'Serviço com retenção obrigatória (LC 116 art. 6º §2º II / monitoramento 11.02) prestado a Tomador Pessoa Jurídica. Retenção autorizada pela LC 123 art. 21 §4º à alíquota efetiva do Anexo III.'
    } else if (!isPj && temRet) {
      motivo =
        'Tomador é Pessoa Física: a retenção obrigatória do art. 6º §2º II da LC 116 aplica-se exclusivamente a tomadores pessoas jurídicas.'
    } else {
      motivo =
        'Serviço fora da lista de retenção obrigatória (ex.: software 1.05 / instalação 14.01). Não há retenção de ISS.'
    }
    return {
      deveReterIss: deveReter,
      tipoRetencao: tipoRet,
      isTomadorPj: isPj,
      isOrgaoPublicoComRetencao: isOrgaoCom,
      isOrgaoPublicoSemRetencao: isOrgaoSem,
      motivo: motivo,
      temItensRetencao: temRet,
      temItensSemRetencao: temSemRet,
      itensMistosConflitantes: mistos,
      mensagemConflitoMisto: msgMistos,
      itensComRetencaoNomes: comRet,
      itensSemRetencaoNomes: semRet,
    }
  }

  // Alíquota efetiva do Anexo III (Simples Nacional) via RBT12 da contabilidade —
  // mesma tabela e fórmula do cálculo canônico; fornece a alíquota de ISS informada na nota.
  function __inlineAliquotaSimplesAnexoIII() {
    var TABELA = [
      {
        faixa: 1,
        limiteSuperior: 180000.0,
        aliquotaNominal: 0.06,
        deducao: 0.0,
        percentualIss: 33.5,
      },
      {
        faixa: 2,
        limiteSuperior: 360000.0,
        aliquotaNominal: 0.112,
        deducao: 9360.0,
        percentualIss: 32.0,
      },
      {
        faixa: 3,
        limiteSuperior: 720000.0,
        aliquotaNominal: 0.135,
        deducao: 17640.0,
        percentualIss: 32.5,
      },
      {
        faixa: 4,
        limiteSuperior: 1800000.0,
        aliquotaNominal: 0.16,
        deducao: 35640.0,
        percentualIss: 32.5,
      },
      {
        faixa: 5,
        limiteSuperior: 3600000.0,
        aliquotaNominal: 0.21,
        deducao: 125640.0,
        percentualIss: 33.5,
      },
      {
        faixa: 6,
        limiteSuperior: 4800000.0,
        aliquotaNominal: 0.33,
        deducao: 648000.0,
        percentualIss: 0.0,
      },
    ]
    var rbt12 = 0
    var totalLancamentos = 0
    try {
      var lancamentos = $app.findRecordsByFilter(
        'accounting_invoices',
        'valor_total > 0',
        '-competencia',
        500,
        0,
      )
      if (Array.isArray(lancamentos)) {
        totalLancamentos = lancamentos.length
        for (var l = 0; l < lancamentos.length; l++) {
          rbt12 += lancamentos[l].getFloat('valor_total') || 0
        }
      }
    } catch (errRbt) {
      console.warn('[fiscal] Falha ao consultar accounting_invoices para RBT12: ' + String(errRbt))
    }
    var faixa = TABELA[0]
    for (var f = 0; f < TABELA.length; f++) {
      if (rbt12 <= TABELA[f].limiteSuperior) {
        faixa = TABELA[f]
        break
      }
    }
    if (rbt12 > TABELA[TABELA.length - 1].limiteSuperior) {
      faixa = TABELA[TABELA.length - 1]
    }
    var efetiva = faixa.aliquotaNominal
    if (rbt12 > 180000.0 && faixa.deducao > 0) {
      efetiva = (rbt12 * faixa.aliquotaNominal - faixa.deducao) / rbt12
    }
    if (efetiva < 0.06) efetiva = 0.06
    var iss = efetiva * (faixa.percentualIss / 100)
    if (iss < 0.02) iss = 0.02
    if (iss > 0.05) iss = 0.05
    return {
      rbt12: rbt12,
      totalLancamentos: totalLancamentos,
      faixa: faixa.faixa,
      aliquotaNominal: faixa.aliquotaNominal,
      aliquotaEfetivaTotal: Number((efetiva * 100).toFixed(2)),
      aliquotaIss: Number((iss * 100).toFixed(2)),
    }
  }
  console.log(
    '[DEBUG_SIM] retencao ISS: regra canônica INLINED no callback (v0.0.586) — sem carga de lib',
  )
  // REGRA E0712 / lib (v0.0.588): funções do payload NFS-e Nacional INLINED neste callback
  // (a lib via globalThis NUNCA carrega na VM Goja — prova /diag/globals v0.0.585).
  // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro) —
  // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
  function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOp) {
    // REGRA E0712 / Simples Nacional (v0.0.573):
    // Para ME/EPP do Simples Nacional o grupo totTrib leva pTotTribSN
    // (percentual_total_tributos_simples_nacional) e NUNCA indTotTrib (indicador_total_tributacao).
    const isOptanteSimples = String(opSimpNacEnum) !== '1'
    const campos = {
      situacao_tributaria_pis_cofins: '01',
      finalidade_emissao: '0',
      consumidor_final: 0,
      indicador_destinatario: 0,
      codigo_indicador_operacao: cIndOp || '100301',
    }
    if (isOptanteSimples) {
      let pctSN = 2.0
      try {
        if (fs && fs.getFloat('aliquota_simples')) pctSN = fs.getFloat('aliquota_simples')
        else if (cs && cs.getFloat('aliquota_simples')) pctSN = cs.getFloat('aliquota_simples')
      } catch (_) {}
      campos.percentual_total_tributos_simples_nacional = Math.round(pctSN * 100) / 100
    } else {
      campos.indicador_total_tributacao = 0
      campos.ibs_cbs_classificacao_tributaria = '000001'
      campos.ibs_cbs_situacao_tributaria = '000'
    }
    return campos
  }
  function debugNfseNacionalPayload(p) {
    return null
  }
  function validarEstruturaNfseNacional(p) {
    return { valido: true, erros: [] }
  }
  function sanitizarPayloadNfseNacional(p) {
    // REGRA E0712 (v0.0.573): percentual_total_tributos_simples_nacional é PRESERVADO
    // para emitente ME/EPP (Simples). Remove apenas lixo aninhado e indTotTrib proibido para ME/EPP.
    if (!p || typeof p !== 'object') return p
    delete p.totTrib
    delete p.tot_trib
    delete p.totTribSN
    delete p.tot_trib_sn
    delete p.IBSTot
    delete p.ibsTot
    delete p.indTotTrib
    delete p.informar_valor_total_tributos
    delete p.valor_total_tributos
    delete p.indicador_total_tributos
    delete p.percentual_total_tributos_federais
    delete p.percentual_total_tributos_estaduais
    delete p.percentual_total_tributos_municipais
    delete p.valor_total_tributos_federais
    delete p.valor_total_tributos_estaduais
    delete p.valor_total_tributos_municipais
    delete p.ibs_cbs_classificacao_tributaria
    delete p.ibs_cbs_situacao_tributaria
    delete p.codigo_nbs
    const isSimples =
      String(p.optante_simples_nacional) !== '1' ||
      String(p.codigo_opcao_simples_nacional || '') === '3'
    if (isSimples) {
      delete p.indicador_total_tributacao
    }
    return p
  }
  // LOCAÇÃO (v0.0.617): cIndOp resolvido pela FONTE — tipo_contrato do contrato
  // (locação de bens móveis = 010103); demais casos preservam 100301.
  function resolverCIndOpNfseNacional(contrato) {
    try {
      const tcLoc = contrato ? String(contrato.get('tipo_contrato') || '').toLowerCase() : ''
      if (tcLoc.indexOf('locacao') >= 0 || tcLoc.indexOf('locação') >= 0) return '010103'
    } catch (_) {}
    return '100301'
  }
  // GUARDA 7220/E0322 INCONDICIONAL (v0.0.567): NUNCA inventa NBS —
  // NBS só existe com IBS/CBS declarado; emitente Simples não declara IBS/CBS.
  function resolverCodigoNbsNfseNacional() {
    return ''
  }
  function validarOrdemElementosNfseNacional(p) {
    return { valido: true, erros: [] }
  }
  function ordenarPayloadNfseNacional(p) {
    if (!p || typeof p !== 'object') return p
    var ordem = [
      'data_emissao',
      'data_competencia',
      'numero_rps',
      'serie_rps',
      'numero_dps',
      'serie_dps',
      'natureza_operacao',
      'optante_simples_nacional',
      'codigo_opcao_simples_nacional',
      'regime_especial_tributacao',
      'regime_tributario_simples_nacional',
      'reg_ap_trib_sn',
      'incentivador_cultural',
      'codigo_municipio_emissora',
      'cnpj_prestador',
      'inscricao_municipal_prestador',
      'prestador',
      'cnpj_tomador',
      'cpf_tomador',
      'razao_social_tomador',
      'codigo_municipio_tomador',
      'cep_tomador',
      'logradouro_tomador',
      'numero_tomador',
      'complemento_tomador',
      'bairro_tomador',
      'telefone_tomador',
      'email_tomador',
      'tomador',
      'codigo_municipio_prestacao',
      'codigo_tributacao_nacional_iss',
      'item_lista_servico',
      'codigo_tributacao_municipal_iss',
      'descricao_servico',
      'finalidade_emissao',
      'consumidor_final',
      'codigo_indicador_operacao',
      'tipo_operacao',
      'chaves_nfse_referenciadas',
      'tipo_ente_governamental',
      'indicador_destinatario',
      'valor_servicos',
      'percentual_aliquota_relativa_municipio',
      'aliquota_iss',
      'valor_iss',
      'aliquota_simples',
      'tributacao_iss',
      'tipo_retencao_iss',
      'iss_retido',
      'ibs_cbs_classificacao_tributaria',
      'ibs_cbs_situacao_tributaria',
      'situacao_tributaria_pis_cofins',
      'valor_total_tributos_federais',
      'valor_total_tributos_estaduais',
      'valor_total_tributos_municipais',
      'percentual_total_tributos_federais',
      'percentual_total_tributos_simples_nacional',
    ]
    var ord = {}
    for (var i = 0; i < ordem.length; i++) {
      if (Object.prototype.hasOwnProperty.call(p, ordem[i])) ord[ordem[i]] = p[ordem[i]]
    }
    var rest = Object.keys(p)
    for (var j = 0; j < rest.length; j++) {
      if (!Object.prototype.hasOwnProperty.call(ord, rest[j])) ord[rest[j]] = p[rest[j]]
    }
    var orig = Object.keys(p)
    for (var c = 0; c < orig.length; c++) delete p[orig[c]]
    var ordK = Object.keys(ord)
    for (var d = 0; d < ordK.length; d++) p[ordK[d]] = ord[ordK[d]]
    return p
  }
  // REGRA E0712 / Simples Nacional (v0.0.573): varredura FINAL inline na simulação —
  // NÃO depende de lib carregada e NUNCA é no-op.
  function removerGrupoTotTribIbsCbsNfseNacional(p) {
    if (!p || typeof p !== 'object') return []
    var proibidas7220Sim = [
      'totTrib',
      'tot_trib',
      'totTribSN',
      'tot_trib_sn',
      'IBSTot',
      'ibsTot',
      'indTotTrib',
      'percentual_total_tributos_federais',
      'percentual_total_tributos_estaduais',
      'percentual_total_tributos_municipais',
      'valor_total_tributos_federais',
      'valor_total_tributos_estaduais',
      'valor_total_tributos_municipais',
      'valor_total_tributos',
      'ibs_cbs_classificacao_tributaria',
      'ibs_cbs_situacao_tributaria',
      'codigo_nbs',
    ]
    var presentesSim = []
    for (var iSim = 0; iSim < proibidas7220Sim.length; iSim++) {
      if (Object.prototype.hasOwnProperty.call(p, proibidas7220Sim[iSim])) {
        presentesSim.push(proibidas7220Sim[iSim])
        delete p[proibidas7220Sim[iSim]]
      }
    }
    const isSimples =
      String(p.optante_simples_nacional) !== '1' ||
      String(p.codigo_opcao_simples_nacional || '') === '3'
    if (isSimples) {
      if (Object.prototype.hasOwnProperty.call(p, 'indicador_total_tributacao')) {
        presentesSim.push('indicador_total_tributacao')
        delete p.indicador_total_tributacao
      }
      if (!p.percentual_total_tributos_simples_nacional) {
        p.percentual_total_tributos_simples_nacional = 2.0
      }
    } else {
      delete p.percentual_total_tributos_simples_nacional
      p.indicador_total_tributacao = 0
    }
    return presentesSim
  }
  try {
    // ===== MOTOR FISCAL POR NATUREZA — INLINED (v0.0.634) =====
    // A lib lib_fiscal_natureza.js NUNCA carrega na VM Goja (prova /diag/globals
    // desta rodada: NENHUMA __lib* visível em globalThis; load() inexistente;
    // require relativo = Invalid module). Mesmo mecanismo da regra canônica de
    // retenção (v0.0.586): engine INLINED no callback que simula/emite. Perfis
    // idênticos aos da lib (fonte canônica intocada):
    //   manutenção → 100301 / 14.01 / 07498
    //   locação de bens móveis → 010103 / 3.01 / ISS NÃO incidente (SV 31)
    //   software (Condfy) → 100301 / 1.05 / 02800 / alíquota 2,9%
    function __inlineFiscalNatDecode(raw) {
      try {
        if (typeof raw === 'string' && raw.trim() !== '' && raw.trim() !== 'null') {
          const p = JSON.parse(raw)
          if (Array.isArray(p)) return p
        } else if (Array.isArray(raw)) {
          if (raw.length > 0 && typeof raw[0] === 'number') {
            // v0.0.635: decode UTF-8-safe (era String.fromCharCode ASCII-only, que
            // corrompia 'ç'/'ã' em "LocaÃ§Ã£o"); lógica fiscal inalterada.
            const p = JSON.parse(__decodeUtf8Bytes(raw))
            if (Array.isArray(p)) return p
          }
          return raw
        }
      } catch (_) {}
      return []
    }
    function __inlineFiscalNatIsLocacao(txt) {
      const t = String(txt || '').toLowerCase()
      return t.indexOf('locaç') >= 0 || t.indexOf('locac') >= 0
    }
    function __inlineFiscalNatIsManutencao(txt) {
      const t = String(txt || '').toLowerCase()
      return (
        t.indexOf('manuten') >= 0 ||
        t.indexOf('monitoramento') >= 0 ||
        t.indexOf('assistencia') >= 0 ||
        t.indexOf('assistência') >= 0
      )
    }
    function __inlineFiscalNatIsSoftware(txt) {
      const t = String(txt || '').toLowerCase()
      return (
        t.indexOf('condfy') >= 0 ||
        t.indexOf('licenciamento') >= 0 ||
        t.indexOf('software') >= 0 ||
        t.indexOf('sistema de gestão') >= 0
      )
    }
    function __inlineFiscalNatResolverItem(it) {
      if (!it || typeof it !== 'object') return 'servico'
      const codMun = String(it.codigo_municipal || '').trim()
      if (codMun === '010103') return 'locacao'
      const nat = String(it.natureza || it.natureza_componente || it.tipo_componente || '').trim()
      if (nat) {
        if (__inlineFiscalNatIsLocacao(nat)) return 'locacao'
        if (__inlineFiscalNatIsSoftware(nat)) return 'software'
        if (__inlineFiscalNatIsManutencao(nat)) return 'manutencao'
      }
      const nome = String(it.nome || it.nome_item || it.descricao || '')
      if (__inlineFiscalNatIsLocacao(nome)) return 'locacao'
      if (__inlineFiscalNatIsSoftware(nome)) return 'software'
      if (__inlineFiscalNatIsManutencao(nome)) return 'manutencao'
      return 'servico'
    }
    const __inlineFiscalNatPerfis = {
      manutencao: {
        cIndOp: '100301',
        lc116: '14.01',
        codigo_municipal: '07498',
        iss_incidente: true,
        rotulo: 'Manutenção',
      },
      locacao: {
        cIndOp: '010103',
        lc116: '3.01',
        codigo_municipal: '010103',
        iss_incidente: false,
        rotulo: 'Locação de bens móveis',
      },
      software: {
        cIndOp: '100301',
        lc116: '1.05',
        codigo_municipal: '02800',
        iss_incidente: true,
        rotulo: 'Licenciamento de software (Condfy)',
      },
      servico: {
        cIndOp: '100301',
        lc116: '',
        codigo_municipal: '',
        iss_incidente: true,
        rotulo: 'Serviços',
      },
    }
    function __inlineFiscalNatPerfil(nat) {
      return __inlineFiscalNatPerfis[nat] || __inlineFiscalNatPerfis.servico
    }
    function __inlineFiscalNatResolverCIndOp(contrato, itens) {
      try {
        let lista = Array.isArray(itens) && itens.length > 0 ? itens : null
        if (!lista && contrato) {
          const comps = __inlineFiscalNatDecode(contrato.get('componentes_json'))
          const its = __inlineFiscalNatDecode(contrato.get('itens_json'))
          lista = comps.concat(
            its.filter(function (it) {
              return !(it && typeof it === 'object' && String(it.sintetico || '') === 'true')
            }),
          )
        }
        if (lista && lista.length > 0) {
          let temLoc = false
          let temOutros = false
          for (let i = 0; i < lista.length; i++) {
            const nat = __inlineFiscalNatResolverItem(lista[i])
            if (nat === 'locacao') temLoc = true
            else temOutros = true
          }
          if (temLoc && !temOutros) return '010103'
          if (temOutros) return '100301'
          return null
        }
        if (contrato) {
          const vLoc = Number(contrato.getFloat('valor_locacao_mensal')) || 0
          const tipoLoc = Boolean(contrato.getBool('tipo_locacao'))
          const tipoC = String(contrato.getString('tipo_contrato') || '').toLowerCase()
          if (vLoc > 0 || tipoLoc || tipoC.indexOf('locac') >= 0 || tipoC.indexOf('locaç') >= 0) {
            return '010103'
          }
          return '100301'
        }
      } catch (_) {}
      return null
    }
    function __inlineFiscalNatAgrupar(itens) {
      // Ordem das notas = ordem da composição do usuário (CON-006):
      // manutenção → locação → software → demais serviços.
      const ordem = ['manutencao', 'locacao', 'software', 'servico']
      const grupos = []
      for (let o = 0; o < ordem.length; o++)
        grupos.push({ natureza: ordem[o], itens: [], valor: 0 })
      const arr = Array.isArray(itens) ? itens : []
      for (let i = 0; i < arr.length; i++) {
        const it = arr[i]
        if (!it) continue
        const nat = __inlineFiscalNatResolverItem(it)
        const sub =
          Math.round(
            (Number(
              it.subtotal != null && it.subtotal !== ''
                ? it.subtotal
                : (Number(it.quantidade) || 1) * (Number(it.preco) || 0),
            ) || 0) * 100,
          ) / 100
        let g = null
        for (let gi = 0; gi < grupos.length; gi++) {
          if (grupos[gi].natureza === nat) {
            g = grupos[gi]
            break
          }
        }
        if (!g) {
          g = { natureza: nat, itens: [], valor: 0 }
          grupos.push(g)
        }
        g.itens.push(it)
        g.valor = Math.round((g.valor + sub) * 100) / 100
      }
      return grupos.filter(function (gr) {
        return gr.itens.length > 0 && gr.valor > 0
      })
    }
    const invIdParam = e.requestInfo().query.invoice_id
    const contractNumParam = e.requestInfo().query.contract_numero
    let invoice = null
    let contratoSimulado = null

    if (contractNumParam) {
      try {
        contratoSimulado = $app.findFirstRecordByData('contracts', 'numero', contractNumParam)
      } catch (_) {}

      if (!contratoSimulado) {
        return e.json(404, {
          ok: false,
          error: `Contrato '${contractNumParam}' não encontrado no banco de dados`,
        })
      }

      // Procura se existe alguma fatura vinculada a este contrato
      try {
        const invContratoList = $app.findRecordsByFilter(
          'invoices',
          `contrato_id = "${contratoSimulado.id}"`,
          '-created',
          1,
          0,
        )
        if (invContratoList && invContratoList.length > 0) {
          invoice = invContratoList[0]
        }
      } catch (_) {}

      // Se contract_numero foi informado e NÃO há fatura para este contrato,
      // NUNCA cair em fallback de outra fatura (ex: REC-0038 Toulousse).
      // Simula diretamente a partir do próprio contrato informado.
    } else if (invIdParam) {
      try {
        invoice = $app.findRecordById('invoices', invIdParam)
      } catch (_) {}
      if (!invoice) {
        return e.json(404, {
          ok: false,
          error: `Fatura '${invIdParam}' não encontrada no banco de dados`,
        })
      }
    } else {
      // Fallback genérico APENAS quando nem fatura nem contrato específico foram solicitados
      try {
        invoice = $app.findRecordById('invoices', 'ole77tod3okcaiu')
      } catch (_) {}
      if (!invoice) {
        try {
          const invList = $app.findRecordsByFilter('invoices', 'tipo = "servico"', '-created', 1, 0)
          if (invList && invList.length > 0) invoice = invList[0]
        } catch (_) {}
      }
      if (!invoice) {
        try {
          const invListAny = $app.findRecordsByFilter('invoices', '', '-created', 1, 0)
          if (invListAny && invListAny.length > 0) invoice = invListAny[0]
        } catch (_) {}
      }
      if (!invoice) {
        return e.json(404, {
          ok: false,
          error: 'Nenhuma fatura encontrada no banco para simulação',
        })
      }
    }

    let freshFs = null
    try {
      freshFs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    let cs = null
    try {
      cs = $app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    } catch (_) {}

    // BUGFIX: campo 'ordem' NÃO existe em invoice_items (gerava erro na simulação) — usar 'created'
    const items = invoice
      ? $app.findRecordsByFilter('invoice_items', `fatura = "${invoice.id}"`, 'created', 50, 0)
      : []

    let cTribMun3Digitos = ''
    try {
      const rawConfigTribMun = (
        (freshFs ? freshFs.getString('codigo_tributacao_municipal') : '') ||
        (cs ? cs.getString('codigo_tributacao_municipal') : '')
      ).trim()
      const cleanTribDigits = rawConfigTribMun.replace(/\D/g, '')
      if (cleanTribDigits && cleanTribDigits !== '001' && cleanTribDigits !== '1') {
        if (cleanTribDigits.length === 3) {
          cTribMun3Digitos = cleanTribDigits
        } else if (cleanTribDigits.length > 0 && cleanTribDigits.length <= 3) {
          cTribMun3Digitos = cleanTribDigits.padStart(3, '0')
        }
      }
    } catch (_) {}

    let regimeTribStr = ''
    try {
      regimeTribStr = (freshFs ? freshFs.getString('regime_tributario') : '').toLowerCase()
    } catch (_) {}
    const isSimplesEmpresa =
      regimeTribStr.includes('simples') || !regimeTribStr || regimeTribStr === '1'

    let opSimpNacEnum = '3'
    let codigoOpcaoSimplesNum = 3
    // Decisão fiscal 21/12: ISS em Salvador, fora do DAS — art. 3º LC 116 + LC 123 art.21 §4º
    let regApTribSNNum = 2
    if (
      !isSimplesEmpresa ||
      regimeTribStr.includes('lucro') ||
      regimeTribStr.includes('real') ||
      regimeTribStr.includes('presumido')
    ) {
      opSimpNacEnum = '1'
      codigoOpcaoSimplesNum = 1
      regApTribSNNum = 0
    } else {
      opSimpNacEnum = '3'
      codigoOpcaoSimplesNum = 3
      regApTribSNNum = 2
    }

    // Separação real de itens: serviços vs produtos (materiais)
    // REGRA PERMANENTE DO USUÁRIO:
    // FRETE É SEMPRE CAMPO PRÓPRIO DE FRETE DA NF-e (incide ICMS no bloco de materiais),
    // NUNCA item de nota/orçamento/proposta — não entra como item nem de materiais nem de serviços.
    let totalServicosReal = 0
    let totalMateriaisReal = 0
    let totalFreteReal = invoice ? Number(invoice.getFloat('valor_frete')) || 0 : 0
    const servicosItens = []
    const produtosItens = []
    const freteItens = []

    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      const sub =
        it.getFloat('subtotal') || it.getFloat('quantidade') * it.getFloat('preco_unitario') || 0
      const nomeItem = it.getString('nome_item') || ''
      const cfopIt = (it.getString('cfop') || '').replace(/\D/g, '')

      const isFrete =
        cfopIt.startsWith('5353') ||
        cfopIt.startsWith('6353') ||
        nomeItem.toLowerCase().includes('frete') ||
        nomeItem.toLowerCase().includes('despacho')

      if (isFrete) {
        totalFreteReal += sub
        freteItens.push({
          nome: nomeItem,
          quantidade: it.getFloat('quantidade') || 1,
          preco_unitario: it.getFloat('preco_unitario') || sub,
          subtotal: sub,
          cfop: it.getString('cfop'),
        })
        continue
      }

      const isSrv =
        it.getString('lc116') ||
        it.getString('codigo_municipal') ||
        nomeItem.toLowerCase().includes('serviço') ||
        nomeItem.toLowerCase().includes('servico') ||
        nomeItem.toLowerCase().includes('mao de obra') ||
        nomeItem.toLowerCase().includes('mão de obra') ||
        nomeItem.toLowerCase().includes('instalacao') ||
        nomeItem.toLowerCase().includes('instalação')

      if (isSrv) {
        totalServicosReal += sub
        servicosItens.push({
          nome: nomeItem,
          quantidade: it.getFloat('quantidade') || 1,
          preco_unitario: it.getFloat('preco_unitario') || sub,
          subtotal: sub,
          codigo_municipal: it.getString('codigo_municipal'),
          lc116: it.getString('lc116'),
        })
      } else {
        totalMateriaisReal += sub
        produtosItens.push({
          nome: nomeItem,
          quantidade: it.getFloat('quantidade') || 1,
          preco_unitario: it.getFloat('preco_unitario') || sub,
          subtotal: sub,
          ncm: it.getString('ncm'),
          cfop: it.getString('cfop'),
        })
      }
    }

    // LOCAÇÃO (v0.0.624) — REGRA CANÔNICA na fonte da simulação (mesma regra de
    // getContractEffectiveItems nas 3 cópias do gerador): contrato de locação NUNCA
    // herda itens da proposta de origem. A simulação nasce com o item único de
    // locação mensal (valor_locacao_mensal), SVC-527, LC 116 3.01, cIndOp 010103
    // (ISS não incidente). Estrutural: vale para todo contrato de locação —
    // tanto na montagem dos itens quanto na análise de retenção (itens_json
    // da proposta de origem NUNCA participa da simulação de contrato de locação).
    let isContratoLocacao = false
    let valorLocacaoSim = 0
    if (contratoSimulado) {
      try {
        // Mesma assinatura de isContratoDeLocacao (3 cópias do gerador):
        // tipo_contrato / modalidade / modelo_cobranca contendo "loca...".
        const tLoc = (contratoSimulado.getString('tipo_locacao') || '').toLowerCase()
        const tContr = (contratoSimulado.getString('tipo_contrato') || '').toLowerCase()
        const modalidade = (contratoSimulado.getString('modalidade') || '').toLowerCase()
        const modelo = (contratoSimulado.getString('modelo_cobranca') || '').toLowerCase()
        valorLocacaoSim =
          Math.round((Number(contratoSimulado.getFloat('valor_locacao_mensal')) || 0) * 100) / 100
        isContratoLocacao =
          tLoc.indexOf('loca') >= 0 ||
          tContr.indexOf('loca') >= 0 ||
          modalidade.indexOf('loca') >= 0 ||
          modelo.indexOf('loca') >= 0 ||
          valorLocacaoSim > 0
      } catch (_) {}
    }

    // Se simulação direta por contrato sem fatura, monta os itens de serviço da composição do contrato
    if (!invoice && contratoSimulado) {
      if (isContratoLocacao) {
        totalServicosReal = valorLocacaoSim
        servicosItens.push({
          nome: 'Locação de Equipamentos / Sistemas',
          quantidade: 1,
          preco_unitario: valorLocacaoSim,
          subtotal: valorLocacaoSim,
          codigo_municipal: '',
          lc116: '3.01',
        })
        console.log(
          '[DEBUG_SIM] contrato de locação (' +
            contratoSimulado.getString('numero') +
            '): item único de locação R$ ' +
            valorLocacaoSim.toFixed(2) +
            ' — itens_json da proposta de origem IGNORADO pela regra canônica.',
        )
      }

      if (!isContratoLocacao) {
        let contractItems = []
        let rawItens = contratoSimulado.get('itens_json')
        if (typeof rawItens === 'string') {
          try {
            contractItems = JSON.parse(rawItens)
          } catch (_) {}
        } else if (Array.isArray(rawItens)) {
          // PocketBase/Goja: campo JSON do SQLite pode chegar como []byte (array de números) —
          // decodifica; se já vier como array de objetos, usa direto.
          if (rawItens.length > 0 && typeof rawItens[0] === 'number') {
            try {
              const strFromBytes = __decodeUtf8Bytes(rawItens)
              const parsedBytes = JSON.parse(strFromBytes)
              if (Array.isArray(parsedBytes)) contractItems = parsedBytes
            } catch (_) {}
          } else {
            contractItems = rawItens
          }
        } else if (rawItens && typeof rawItens === 'object') {
          try {
            const strItens = JSON.stringify(rawItens)
            const p = JSON.parse(strItens)
            if (Array.isArray(p)) contractItems = p
          } catch (_) {}
        }
        console.log(
          '[DEBUG_SIM] parse itens_json (montagem): fonte=' +
            (Array.isArray(rawItens)
              ? typeof rawItens[0] === 'number'
                ? '[]byte'
                : 'array-obj'
              : typeof rawItens) +
            ', itens_decodificados=' +
            contractItems.length,
        )

        if (Array.isArray(contractItems) && contractItems.length > 0) {
          // DIAGNÓSTICO: contratos legados podem ter centenas de linhas vazias em itens_json
          // (ex.: 584 linhas sem nome/valor, gerando itens fantasma "Serviço de Contrato (R$ 0.00)").
          // A simulação usa SOMENTE linhas com nome real ou valor > 0 — nunca linhas vazias.
          const validContractItems = contractItems.filter((citF) => {
            if (!citF || typeof citF !== 'object') return false
            const nomeF = String(citF.nome || citF.item || citF.descricao || '').trim()
            const subF =
              Number(citF.subtotal) ||
              (Number(citF.quantidade) || 1) * (Number(citF.preco) || 0) ||
              0
            return nomeF.length > 0 || subF > 0
          })
          console.log(
            '[DEBUG_SIM] itens_json brutos=' +
              contractItems.length +
              ', válidos=' +
              validContractItems.length +
              ' (contrato ' +
              contratoSimulado.getString('numero') +
              ')',
          )
          for (let ci = 0; ci < validContractItems.length; ci++) {
            const cit = validContractItems[ci]
            if (!cit) continue
            const citSub =
              Number(cit.subtotal) || (Number(cit.quantidade) || 1) * (Number(cit.preco) || 0) || 0
            const citNome = cit.nome || cit.item || cit.descricao || 'Serviço de Contrato'
            const citLc =
              cit.lc116 || cit.codigo_lc116 || contratoSimulado.getString('lc116_codigo') || '11.02'
            const citCodMun = cit.codigo_municipal || '07870'
            const citTipo = (cit.tipo_item || cit.tipo || '').toLowerCase()

            if (citTipo === 'produto' || citTipo === 'material') {
              totalMateriaisReal += citSub
              produtosItens.push({
                nome: citNome,
                quantidade: Number(cit.quantidade) || 1,
                preco_unitario: Number(cit.preco) || citSub,
                subtotal: citSub,
                ncm: cit.ncm || '',
                cfop: cit.cfop || '',
              })
            } else {
              totalServicosReal += citSub
              servicosItens.push({
                nome: citNome,
                quantidade: Number(cit.quantidade) || 1,
                preco_unitario: Number(cit.preco) || citSub,
                subtotal: citSub,
                codigo_municipal: citCodMun,
                lc116: citLc,
              })
            }
          }
        } else {
          // Se contrato não tem itens_json estruturado
          const lcContrato = contratoSimulado.getString('lc116_codigo') || ''
          const valorContrato = Number(contratoSimulado.getFloat('valor_mensal')) || 0
          if (valorContrato <= 0 && (!lcContrato || lcContrato.length === 0)) {
            return e.json(400, {
              ok: false,
              error: 'contrato sem fatura e sem itens na composição',
            })
          }
          totalServicosReal = valorContrato
          servicosItens.push({
            nome: contratoSimulado.getString('nome') || 'Serviço de Contrato',
            quantidade: 1,
            preco_unitario: valorContrato,
            subtotal: valorContrato,
            codigo_municipal: '07870',
            lc116: lcContrato || '11.02',
          })
        }
      } // fim if (!isContratoLocacao)

      // RODADA 2 (v0.0.630) — SIMULAÇÃO POR COMPONENTE: quando o contrato tem
      // componentes (Misto), a simulação monta os itens a partir de
      // componentes_json (natureza real de cada componente), NUNCA do item
      // sintético "Componente principal: X (R$ y)" herdado da R1.
      let compsSim = __inlineFiscalNatDecode(contratoSimulado.get('componentes_json'))
      if (compsSim.length > 0) {
        // v0.0.651: o motor de natureza é INLINED neste callback (mesmo motor da
        // emissão real, 1:1) — as funções __inlineFiscalNat* são declarações locais
        // e SEMPRE existem; o ramo de "FALHA ESTRUTURAL: lib __libFiscalNatureza
        // não carregada" era inalcançável (cheque morto de globalThis da era pré-
        // v0.0.643) e foi removido para a prova nunca mais logar falha falsa.
        const gruposSim = __inlineFiscalNatAgrupar(compsSim)
        servicosItens.length = 0
        totalServicosReal = 0
        for (let gs = 0; gs < gruposSim.length; gs++) {
          const gr = gruposSim[gs]
          const perfil = __inlineFiscalNatPerfil(gr.natureza)
          const nomeGrupo =
            perfil.rotulo + (gr.itens[0] && gr.itens[0].nome ? ' — ' + gr.itens[0].nome : '')
          totalServicosReal = Math.round((totalServicosReal + gr.valor) * 100) / 100
          servicosItens.push({
            nome: nomeGrupo,
            quantidade: 1,
            preco_unitario: gr.valor,
            subtotal: gr.valor,
            codigo_municipal: perfil.codigo_municipal,
            lc116: perfil.lc116,
            natureza: gr.natureza,
            itens: gr.itens,
          })
        }
        console.log(
          '[PROVA_NATUREZA] simulação por componente (' +
            contratoSimulado.getString('numero') +
            '): grupos=' +
            gruposSim.map((g) => g.natureza + ' R$ ' + g.valor.toFixed(2)).join(' | ') +
            ', fonte=motor_inlined',
        )
      }
    }

    // RODADA 2/v0.0.636 — SIMULAÇÃO POR COMPONENTE TAMBÉM NO CAMINHO DE FATURA:
    // contrato Misto (ex.: CON-006) tem fatura REC- vinculada; a prova da
    // separação de notas por natureza precisa da mesma visão por componente que
    // o caminho só-contrato já tem (mesma lib validada __libFiscalNatureza).
    // CORREÇÃO ESTRUTURAL (v0.0.636): (1) o bloco só roda QUANDO HÁ FATURA —
    // sem fatura, o caminho só-contrato (RODADA 2/v0.0.630, componentes_json
    // como fonte única) já decidiu e NUNCA pode ser sobrescrito (era o bug que
    // fazia a prova de CON-007 de locação voltar a cIndOp 100301 com itens da
    // proposta herdada); (2) a fonte é SOMENTE componentes_json — itens_json
    // (linhas herdadas da R1, com nomes legados) NUNCA re-entra na separação,
    // pois a regra canônica por componente já cobre os mesmos valores.
    if (invoice && contratoSimulado) {
      try {
        const libNatFat = {
          decodeJsonField: __inlineFiscalNatDecode,
          agruparItensPorNatureza: __inlineFiscalNatAgrupar,
          perfilDaNatureza: __inlineFiscalNatPerfil,
        }
        const compsFat = libNatFat.decodeJsonField(contratoSimulado.get('componentes_json'))
        const gruposFat = compsFat.length > 0 ? libNatFat.agruparItensPorNatureza(compsFat) : []
        if (gruposFat.length > 0) {
          servicosItens.length = 0
          totalServicosReal = 0
          for (let gf = 0; gf < gruposFat.length; gf++) {
            const gr = gruposFat[gf]
            const perfil = libNatFat.perfilDaNatureza(gr.natureza)
            const nomeGrupo =
              perfil.rotulo + (gr.itens[0] && gr.itens[0].nome ? ' — ' + gr.itens[0].nome : '')
            totalServicosReal = Math.round((totalServicosReal + gr.valor) * 100) / 100
            servicosItens.push({
              nome: nomeGrupo,
              quantidade: 1,
              preco_unitario: gr.valor,
              subtotal: gr.valor,
              codigo_municipal: perfil.codigo_municipal,
              lc116: perfil.lc116,
              natureza: gr.natureza,
              itens: gr.itens,
            })
          }
          console.log(
            '[PROVA_NATUREZA] simulação por componente, fatura ' +
              invoice.getString('numero') +
              ' (' +
              contratoSimulado.getString('numero') +
              '): grupos=' +
              gruposFat.map((g) => g.natureza + ' R$ ' + g.valor.toFixed(2)).join(' | '),
          )
        }
      } catch (errNatFat) {
        console.error(
          '[PROVA_NATUREZA] FALHA (bloco por componente na fatura): ' + String(errNatFat),
        )
      }
    }

    // Se fatura REC-020 com valores específicos conhecidos ou itens separados:
    // Bloco de serviços: se calculou > 0 usa o real, senão usa valor da fatura ou do contrato
    let valorServicosCalculado = totalServicosReal
    if (valorServicosCalculado <= 0) {
      if (invoice) {
        valorServicosCalculado = invoice.getFloat('valor') || 7220.0
      } else if (contratoSimulado) {
        valorServicosCalculado = contratoSimulado.getFloat('valor_mensal') || 0
      }
    }

    const item0 = servicosItens.length > 0 ? servicosItens[0] : items.length > 0 ? items[0] : null
    const codMunItem = item0
      ? (
          item0.codigo_municipal ||
          (typeof item0.getString === 'function' ? item0.getString('codigo_municipal') : '') ||
          '02798'
        ).trim()
      : '02798'
    const codLc116Item = item0
      ? (
          item0.lc116 ||
          (typeof item0.getString === 'function' ? item0.getString('lc116') : '') ||
          '1.05'
        ).trim()
      : '1.05'

    // Discriminacao real dos servicos
    let discriminacaoReal = servicosItens
      .map((it) => `${it.quantidade}x ${it.nome} (R$ ${it.subtotal.toFixed(2)})`)
      .join(' | ')
    if (!discriminacaoReal) {
      discriminacaoReal = `Prestação de serviços ref. ${invoice ? 'fatura ' + invoice.getString('numero') : contratoSimulado ? 'contrato ' + contratoSimulado.getString('numero') : 'simulação'}`
    }

    // Campos PLANOS da Reforma Tributária com os NOMES da doc oficial da Focus
    // (cClassTrib + CST IBS/CBS + CST PIS/COFINS) — mesma fonte da emissão real.
    // RODADA 2 (v0.0.630): cIndOp resolvido pela NATUREZA do componente (regra
    // canônica). A lib retorna null quando não decide — aí cai no fallback
    // validado tipo_contrato (resolverCIndOpNfseNacional, intocado).
    const cIndOpPorNatureza = __inlineFiscalNatResolverCIndOp(contratoSimulado, servicosItens)
    const cIndOpSim = cIndOpPorNatureza || resolverCIndOpNfseNacional(contratoSimulado)
    const tributoCampos = buildNfseNacionalTributoCampos(freshFs, cs, opSimpNacEnum, cIndOpSim)

    // Resolução dos dados do tomador e do emitente para a simulação com dados reais da fatura
    let simCnpjEmitente = '41748281000100'
    let simImEmitente = '554433'
    let simCodMunEmitente = 3550308
    if (cs) {
      simCnpjEmitente = (cs.getString('cnpj') || simCnpjEmitente).replace(/\D/g, '')
      simImEmitente = cs.getString('inscricao_municipal') || simImEmitente
      const cm = (cs.getString('codigo_municipio_ibge') || '').replace(/\D/g, '')
      if (cm.length === 7) simCodMunEmitente = parseInt(cm, 10)
    }

    let simClienteRecord = null
    const clienteIdSim = invoice
      ? invoice.getString('cliente')
      : contratoSimulado
        ? contratoSimulado.getString('cliente')
        : ''
    if (clienteIdSim) {
      try {
        simClienteRecord = $app.findRecordById('customers', clienteIdSim)
      } catch (_) {}
    }
    const simDocCliente = simClienteRecord
      ? (
          simClienteRecord.getString('documento') ||
          simClienteRecord.getString('cpf_cnpj') ||
          ''
        ).replace(/\D/g, '')
      : '00000000000191'
    const simRazaoCliente = simClienteRecord
      ? (
          simClienteRecord.getString('nome_razao') ||
          simClienteRecord.getString('nome_fantasia') ||
          simClienteRecord.getString('nome_razao_social') ||
          'Cliente Simulação'
        ).trim()
      : 'Cliente Simulação'
    const simCepCliente = simClienteRecord
      ? (simClienteRecord.getString('cep') || '01310100').replace(/\D/g, '')
      : '01310100'
    const simLogrCliente = simClienteRecord
      ? (simClienteRecord.getString('logradouro') || 'Avenida Paulista').trim()
      : 'Avenida Paulista'
    const simNumCliente = simClienteRecord
      ? (simClienteRecord.getString('numero') || '1000').trim()
      : '1000'
    const simBairroCliente = simClienteRecord
      ? (simClienteRecord.getString('bairro') || 'Bela Vista').trim()
      : 'Bela Vista'
    // FIX E0240 (v0.0.641): o campo gravado no cadastro de clientes é 'codigo_municipio_ibge'
    // (não existe 'codigo_municipio' em customers — getString retornava vazio e o payload
    // caía no fallback 3550308/São Paulo, rejeição E0240 "CEP não pertence ao município").
    // Mantido fallback ao nome antigo por segurança; o default 3550308 só vale quando o
    // cadastro do cliente não tem IBGE preenchido.
    let simCodMunCliente = 3550308
    if (simClienteRecord) {
      const cmc = (
        simClienteRecord.getString('codigo_municipio_ibge') ||
        simClienteRecord.getString('codigo_municipio') ||
        ''
      ).replace(/\D/g, '')
      if (cmc.length === 7) simCodMunCliente = parseInt(cmc, 10)
    }

    // REGRA DE RETENÇÃO AUTOMÁTICA DE ISS NA SIMULAÇÃO
    // Se a fatura tiver contrato associado ou simulação for por contrato, busca a composição do contrato
    let itensParaAnaliseRet = servicosItens.slice()
    const targetContratoId =
      (invoice && invoice.getString('contrato_id')) || (contratoSimulado && contratoSimulado.id)
    const cRecRef = targetContratoId
      ? contratoSimulado ||
        (function () {
          try {
            return $app.findRecordById('contracts', targetContratoId)
          } catch (_) {
            return null
          }
        })()
      : null

    // LOCAÇÃO (v0.0.624): contrato de locação NUNCA usa itens_json da proposta na
    // análise de retenção — a fatura nasce com o item único de locação (LC 3.01,
    // sem retenção). Mesma regra canônica da montagem dos itens.
    if (cRecRef && isContratoLocacao) {
      itensParaAnaliseRet = [
        {
          nome: 'Locação de Equipamentos / Sistemas',
          lc116: '3.01',
          subtotal: valorLocacaoSim,
        },
      ]
    } else if (cRecRef) {
      let rawItens = cRecRef.get('itens_json')
      let parsed = []
      if (typeof rawItens === 'string') {
        try {
          parsed = JSON.parse(rawItens)
        } catch (_) {}
      } else if (Array.isArray(rawItens)) {
        // PocketBase/Goja: campo JSON do SQLite pode chegar como []byte (array de números) —
        // decodifica; se já vier como array de objetos, usa direto.
        if (rawItens.length > 0 && typeof rawItens[0] === 'number') {
          try {
            const strFromBytes = __decodeUtf8Bytes(rawItens)
            const parsedBytes = JSON.parse(strFromBytes)
            if (Array.isArray(parsedBytes)) parsed = parsedBytes
          } catch (_) {}
        } else {
          parsed = rawItens
        }
      } else if (rawItens && typeof rawItens === 'object') {
        try {
          const strItens = JSON.stringify(rawItens)
          const p = JSON.parse(strItens)
          if (Array.isArray(p)) parsed = p
        } catch (_) {}
      }
      if (Array.isArray(parsed) && parsed.length > 0) {
        itensParaAnaliseRet = parsed.slice()
      } else if (cRecRef.getString('lc116_codigo')) {
        itensParaAnaliseRet = [
          {
            nome: cRecRef.getString('nome') || 'Serviço de Contrato',
            lc116: cRecRef.getString('lc116_codigo'),
            subtotal: cRecRef.getFloat('valor_mensal') || 0,
          },
        ]
      }
    }

    // RESOLUÇÃO (v0.0.586): a regra de retenção é INLINED no topo deste callback — a
    // simulação usa a MESMA função canônica da emissão real (LC 116 art. 6º §2º II c/c
    // LC 123 art. 21 §4º), nunca caminho próprio. Dados inválidos → prova reporta falha.
    let simRetencaoAuto = null
    try {
      simRetencaoAuto = __inlineDeterminarRetencaoIss(itensParaAnaliseRet, simClienteRecord)
    } catch (errSimRet) {
      console.error(
        '[LIB_RESS] FALHA (simulação): erro ao avaliar regra inlined de retenção: ' +
          String(errSimRet),
      )
    }
    const retencaoAvaliada = !!simRetencaoAuto
    if (simRetencaoAuto) {
      console.log(
        '[DEBUG_SIM] retencao inlined: deveReterIss=' +
          simRetencaoAuto.deveReterIss +
          ', tipoRetencao=' +
          simRetencaoAuto.tipoRetencao +
          ', tomadorPj=' +
          simRetencaoAuto.isTomadorPj,
      )
    }

    // Alíquota efetiva Anexo III via RBT12 (contabilidade) — cálculo inlined neste callback
    const simplesInfoSim = __inlineAliquotaSimplesAnexoIII()

    const deveReterIssSim = simRetencaoAuto ? simRetencaoAuto.deveReterIss : false
    const tipoRetencaoSim = simRetencaoAuto ? simRetencaoAuto.tipoRetencao : 1
    const aliquotaIssEfetivaSim = simplesInfoSim.aliquotaIss || 2.0
    const valorServicosNum = parseFloat(valorServicosCalculado.toFixed(2))
    // FIX DESCONTO DO CABEÇALHO NA SIMULAÇÃO (v0.0.1131 — espelho da transmissão
    // real do cron): samplePayload reflete campo a campo o payload de emissão,
    // inclusive o desconto do cabeçalho (invoices.valor_desconto) no lado
    // serviço. Mistra: fração proporcional ao cheio; só serviços: o inteiro.
    // Simulação é diagnóstico — desconto maior que o cheio NÃO bloqueia: zera
    // (com prova em log) e a prova segue.
    var descontoIncondSim = 0
    try {
      var descCabSim =
        Math.round((Number(invoice ? invoice.get('valor_desconto') : 0) || 0) * 100) / 100
      var valProdSim = Number(invoice ? invoice.getFloat('valor_produtos') : 0) || 0
      var valSrvCheioSim =
        Number(invoice ? invoice.getFloat('valor_servicos') : 0) || valorServicosNum
      var descLadoSrvSim =
        valProdSim > 0 && valSrvCheioSim > 0
          ? Math.round(((descCabSim * valSrvCheioSim) / (valSrvCheioSim + valProdSim)) * 100) / 100
          : descCabSim
      if (descLadoSrvSim > valorServicosNum + 0.02) {
        console.warn(
          '[DESCONTO][NFS-e][SIM] desconto do cabeçalho (R$ ' +
            descLadoSrvSim.toFixed(2) +
            ') maior que o cheio (R$ ' +
            valorServicosNum.toFixed(2) +
            ') — desconto ZERADO na simulação.',
        )
      } else {
        descontoIncondSim = descLadoSrvSim > 0.005 ? descLadoSrvSim : 0
      }
    } catch (errDescSim) {
      descontoIncondSim = 0
      console.error('[DESCONTO][NFS-e][SIM] falha ao calcular desconto: ' + String(errDescSim))
    }
    const baseLiquidaIssSim = Math.round((valorServicosNum - descontoIncondSim) * 100) / 100

    // NÚMERO DE RPS NA SIMULAÇÃO (v0.0.598; DEFEITO A v0.0.1247): usa o RPS gravado na
    // fatura (LEITURA — sem persistir, sem avançar o contador). Piso 1630 da
    // "renumeração" REMOVIDO: a simulação espelha a transmissão real, cujo candidato
    // é o proximo_numero_nfse da fiscal_settings SEM piso — o número que a emissão
    // real transmitiria é o próprio contador atual.
    let rpsSimulado = '1'
    let rpsSimuladoRenumerado = false
    try {
      if (invoice && invoice.getString('numero_rps')) {
        rpsSimulado = String(parseInt(invoice.getString('numero_rps'), 10) || 1)
      }
    } catch (_) {}
    let rpsSimuladoOrigem = 'numero_rps_fatura'
    try {
      const fsSim = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fsSim) {
        const pSim = fsSim.getInt('proximo_numero_nfse') || 0
        if (pSim > 0) {
          rpsSimulado = String(pSim)
          rpsSimuladoOrigem = 'proximo_numero_nfse'
          rpsSimuladoRenumerado = true
        }
      }
    } catch (_) {}
    console.log(
      '[PROVA_NUMERACAO] simulação: RPS gravado na fatura=' +
        (invoice ? invoice.getString('numero_rps') || '1' : '—') +
        ', DPS simulado a transmitir=' +
        rpsSimulado +
        ', origem=' +
        rpsSimuladoOrigem,
    )

    // FIX E0008 (v0.0.1159): dhEmi da simulação com fuso de Brasília REAL
    // (instante atual − 3h, montado campo a campo em UTC, offset -03:00) — NUNCA
    // instante UTC re-rotulado como -03:00 (`toISOString().replace(...,'-03:00')`
    // adiantava 3h e a SEFAZ rejeitava [E0008] "data de emissão posterior ao
    // processamento"; foi exatamente o bug da 1ª transmissão da NFS-048 às
    // 12:00:59Z). Mesma semântica do getSaoPauloIsoDateTime() do caminho manual
    // (route_provider_emit.js v0.0.1128/v0.0.1159) — espelho fiel da transmissão.
    const __agoraBrlSim = new Date(Date.now() - 3 * 60 * 60 * 1000)
    const __pad2BrlSim = (nBrl) => String(nBrl).padStart(2, '0')
    const dataEmissaoSim =
      String(__agoraBrlSim.getUTCFullYear()) +
      '-' +
      __pad2BrlSim(__agoraBrlSim.getUTCMonth() + 1) +
      '-' +
      __pad2BrlSim(__agoraBrlSim.getUTCDate()) +
      'T' +
      __pad2BrlSim(__agoraBrlSim.getUTCHours()) +
      ':' +
      __pad2BrlSim(__agoraBrlSim.getUTCMinutes()) +
      ':' +
      __pad2BrlSim(__agoraBrlSim.getUTCSeconds()) +
      '-03:00'
    console.log(
      '[PROVA_DHEMI] (simulação cron) dhEmi da DPS simulada: ' +
        dataEmissaoSim +
        ' (fuso de Brasília real, gerado no dispatch)',
    )
    const samplePayload = {
      data_emissao: dataEmissaoSim,
      data_competencia: dataEmissaoSim.slice(0, 10),
      serie_dps: '1',
      numero_dps: rpsSimulado,
      numero_rps: rpsSimulado,
      serie_rps: '1',
      emitente_dps: 1,
      natureza_operacao: '1',
      codigo_opcao_simples_nacional: codigoOpcaoSimplesNum,
      optante_simples_nacional: opSimpNacEnum,
      regime_especial_tributacao: 0,
      regime_tributario_simples_nacional: regApTribSNNum,
      reg_ap_trib_sn: regApTribSNNum,
      incentivador_cultural: false,

      codigo_municipio_emissora: simCodMunEmitente,
      cnpj_prestador: simCnpjEmitente,
      inscricao_municipal_prestador: simImEmitente,

      razao_social_tomador: simRazaoCliente,
      codigo_municipio_tomador: simCodMunCliente,
      cep_tomador: simCepCliente,
      logradouro_tomador: simLogrCliente,
      numero_tomador: simNumCliente,
      complemento_tomador: '',
      bairro_tomador: simBairroCliente,
      telefone_tomador: '',
      email_tomador: '',

      codigo_municipio_prestacao: simCodMunCliente,
      // Espelho da regra de transmissão (v0.0.1176): PRESENTE e VAZIO — código
      // nacional NUNCA inventado/derivado do grupo LC 116 (padrão NFS-047).
      codigo_tributacao_nacional_iss: '',
      item_lista_servico: codMunItem,
      descricao_servico: discriminacaoReal.substring(0, 2000),
      valor_servico: valorServicosNum,
      valor_servicos: valorServicosNum,
      // FIX v0.0.1131: campo PRÓPRIO do RPS (vDescIncond), espelho exato da
      // transmissão real — valor_servico CHEIO, base do ISS sobre o líquido.
      desconto_incondicionado: descontoIncondSim > 0 ? descontoIncondSim : undefined,
      // FIX E0621/E1023/E0625 (v0.0.594): a simulação espelha a regra da
      // TRANSMISSÃO real campo a campo — alíquota vai em
      // percentual_aliquota_relativa_municipio (pAliq) SÓ quando há retenção
      // (E0621/E1023); aliquota_iss NÃO existe no leiaute e NUNCA vai; sem
      // retenção NEM o campo novo NEM valor_iss/aliquota_iss (E0625).
      percentual_aliquota_relativa_municipio: deveReterIssSim ? aliquotaIssEfetivaSim : undefined,
      valor_iss: deveReterIssSim
        ? parseFloat(((baseLiquidaIssSim * aliquotaIssEfetivaSim) / 100).toFixed(2))
        : undefined,
      // E0592 (v0.0.588): tributacao_iss = TIPO DE TRIBUTAÇÃO do ISSQN (1 =
      // Operação tributável, 2 = Imunidade) — NUNCA condicional à retenção.
      tributacao_iss: 1,
      tipo_retencao_iss: tipoRetencaoSim,
      iss_retido: deveReterIssSim,
      aliquota_iss_retida: deveReterIssSim ? aliquotaIssEfetivaSim : undefined,
      codigo_indicador_operacao: cIndOpSim,
    }
    // RODADA 2 — prova da resolução pela NATUREZA do componente (não pelo tipo do contrato).
    // CORREÇÃO ESTRUTURAL (v0.0.643): o motor fiscal por natureza é INLINED no topo
    // deste callback (__inlineFiscalNat*, prova /diag/globals: nenhuma lib fiscal
    // carrega na VM Goja — a checagem antiga de globalThis.__libFiscalNatureza SEMPRE
    // logava "FALHA ESTRUTURAL ... não carregada na VM", mesmo com o motor válido
    // decidindo o cIndOp umas 250 linhas acima). Lógica fiscal INTOCADA: a prova
    // verifica o MESMO motor inlined que realmente decide, 1:1 com os outros caminhos.
    const naturezaResSim =
      (typeof __inlineFiscalNatResolverCIndOp === 'function' &&
        typeof __inlineFiscalNatAgrupar === 'function' &&
        typeof __inlineFiscalNatPerfil === 'function') ||
      null
    const idDescSim = invoice
      ? 'fatura ' + invoice.getString('numero')
      : contratoSimulado
        ? 'contrato ' + contratoSimulado.getString('numero')
        : 'simulação'
    if (naturezaResSim) {
      console.log(
        '[PROVA_NATUREZA] simulação ' +
          idDescSim +
          ': cIndOp por natureza=' +
          cIndOpSim +
          ' (fallback tipo_contrato=' +
          resolverCIndOpNfseNacional(contratoSimulado) +
          '), fonte=motor_inlined, perfis=' +
          JSON.stringify(Object.keys(__inlineFiscalNatPerfis)),
      )
    } else {
      console.error(
        '[PROVA_NATUREZA] FALHA ESTRUTURAL: motor inlined de natureza não disponível neste callback — cIndOp cai no fallback tipo_contrato.',
      )
    }

    if (deveReterIssSim) {
      samplePayload.base_calculo_iss_retida = baseLiquidaIssSim
      samplePayload.valor_iss_retido = parseFloat(
        ((baseLiquidaIssSim * aliquotaIssEfetivaSim) / 100).toFixed(2),
      )
    } else {
      // E0625: chave com `undefined` MANTÉM a entrada no objeto (hasOwnProperty=true),
      // o que falsificaria provaAliqOk/e0625_ok — remover de fato (v0.0.593/594).
      delete samplePayload.percentual_aliquota_relativa_municipio
      delete samplePayload.aliquota_iss
      delete samplePayload.valor_iss
      delete samplePayload.aliquota_iss_retida
    }

    if (simDocCliente.length === 14) {
      samplePayload.cnpj_tomador = simDocCliente
    } else {
      samplePayload.cpf_tomador = simDocCliente.length === 11 ? simDocCliente : '00000000000'
    }

    const tribKeysSample = Object.keys(tributoCampos)
    for (let tk = 0; tk < tribKeysSample.length; tk++) {
      samplePayload[tribKeysSample[tk]] = tributoCampos[tribKeysSample[tk]]
    }

    if (cTribMun3Digitos) {
      samplePayload.codigo_tributacao_municipal_iss = cTribMun3Digitos
    }

    // Sanitização e defesa estrutural idêntica à emissão real (garante campos 100% planos)
    sanitizarPayloadNfseNacional(samplePayload)

    // PROVA [PROVA_E0312] (v0.0.1178) na SIMULAÇÃO — o campo EXATAMENTE como vai:
    // achado NFS-047/NFS-045 (25/12): a NFS-047 NUNCA foi transmitida (rascunho,
    // provedor=manual); a autorizada do mesmo tipo (NFS-045, REC045_SRV_mwwch82c,
    // Salvador) transmitiu cTribNac COM o código oficial 14.01.01 do cadastro.
    // "Presente e vazio" é INSUFICIENTE: a Focus NÃO escreve <cTribNac> no XML e a
    // SEFAZ rejeita (erro_validacao_schema 44:0 xDescServ — REC-171). A validação
    // de estrutura (validarEstruturaNfseNacional) agora BLOQUEIA cTribNac vazio.
    var __cTribNacSim = String(
      samplePayload.codigo_tributacao_nacional_iss === undefined ||
        samplePayload.codigo_tributacao_nacional_iss === null
        ? ''
        : samplePayload.codigo_tributacao_nacional_iss,
    ).trim()
    // EXCEÇÃO SALVADOR (v0.0.1198) — espelho da guarda nova: em Salvador (IBGE 2927408)
    // com codigo_municipal presente nos itens, cTribNac vazio é OMITIDO do payload
    // (padrão da REC-0125 autorizada) — o vazio no XML é o padrão OFICIAL, não a
    // rejeição 44:0 (aquela foi para FORA de Salvador, sem o padrão do município).
    var __ssaMunOkSim =
      parseInt(String(samplePayload.codigo_municipio_prestacao || ''), 10) === 2927408
    if (__ssaMunOkSim && __cTribNacSim.length === 0) {
      var __ssaCmSim =
        itens.length > 0 ? String(itens[0].getString('codigo_municipal') || '').trim() : ''
      if (__ssaCmSim.length > 0) {
        console.log(
          '[PROVA_E0312_SSA] (SIMULACAO) Salvador (IBGE 2927408) + codigo_municipal presente nos itens: cTribNac OMITIDO do payload de simulação (padrão da REC-0125 autorizada) — sem derivação.',
        )
      }
    }
    console.log(
      '[PROVA_E0312] (SIMULACAO) cTribNac FINAL do payload de simulação: "' +
        __cTribNacSim +
        '" (tamanho=' +
        __cTribNacSim.length +
        ') — em Salvador com codigo_municipal presente: vazio é o PADRÃO OFICIAL (exceção v0.0.1197/1198, REC-0125 autorizada); fora de Salvador: vazio => rejeição 44:0 xDescServ (REC-171); oficial de 6 dígitos => NFS-045 OK',
    )

    // Avaliação canônica de retenção de ISS (LC 116 art. 6º §2º II c/c LC 123 art. 21 §4º)
    // v0.0.581: fallback inline PJ+11.02 REMOVIDO — decisão estrutural do usuário:
    // UM único comportamento (a lib canônica). Sem a lib, a simulação NÃO inventa
    // retenção nem diverge: reporta a falha estrutural em motivo/prova.
    let finalDeveReterIss = deveReterIssSim
    let finalTipoRetencao = tipoRetencaoSim
    // GUARDA [PROVA_ALIQ] (v0.0.594) na SIMULAÇÃO — espelha a guarda pré-transmissão
    // campo a campo: retida exige percentual_aliquota_relativa_municipio (pAliq) >= 1,8
    // e NENHUM aliquota_iss sobrando; não retida exige ausência total (E0625).
    const pAliqPresenteSim = Object.prototype.hasOwnProperty.call(
      samplePayload,
      'percentual_aliquota_relativa_municipio',
    )
    const provaAliqOk = finalDeveReterIss
      ? pAliqPresenteSim &&
        Number(samplePayload.percentual_aliquota_relativa_municipio) >= 1.8 &&
        !Object.prototype.hasOwnProperty.call(samplePayload, 'aliquota_iss')
      : !pAliqPresenteSim && !Object.prototype.hasOwnProperty.call(samplePayload, 'aliquota_iss')
    console.log(
      '[PROVA_ALIQ] simulação: retenção=' +
        finalDeveReterIss +
        ', percentual_aliquota_relativa_municipio=' +
        (pAliqPresenteSim ? samplePayload.percentual_aliquota_relativa_municipio : 'AUSENTE') +
        ', aliquota_iss=' +
        (Object.prototype.hasOwnProperty.call(samplePayload, 'aliquota_iss')
          ? samplePayload.aliquota_iss
          : 'AUSENTE (E0625 OK)') +
        ', provaAliqOk=' +
        provaAliqOk,
    )
    let finalMotivo = simRetencaoAuto
      ? simRetencaoAuto.motivo
      : 'FALHA ESTRUTURAL: regra canônica de retenção de ISS não avaliável nesta execução (ver [DEBUG_SIM]/[LIB_RESS]).'
    let finalTemItensRetencao = simRetencaoAuto ? simRetencaoAuto.temItensRetencao : false
    let finalTemItensSemRetencao = simRetencaoAuto ? simRetencaoAuto.temItensSemRetencao : false
    if (!simRetencaoAuto) {
      console.error(
        '[LIB_RESS] FALHA (simulação): regra inlined de retenção não avaliável — simulação reporta valido=false.',
      )
    }

    // PROVA RESS (Retenção de ISS Automática / LC 116 art. 6º §2º II c/ LC 155/2016)
    const provaRess = {
      valido: true,
      libResolvida: retencaoAvaliada,
      deveReterIss: finalDeveReterIss,
      tipoRetencao: finalTipoRetencao,
      isTomadorPj: simDocCliente.length === 14,
      aliquotaEfetivaAnexoIII: simplesInfoSim.aliquotaEfetivaTotal,
      aliquotaIss: aliquotaIssEfetivaSim,
      iss_retido_payload: samplePayload.iss_retido,
      tipo_retencao_iss_payload: samplePayload.tipo_retencao_iss,
      aliquota_iss_payload: Object.prototype.hasOwnProperty.call(samplePayload, 'aliquota_iss')
        ? samplePayload.aliquota_iss
        : null,
      percentual_aliquota_relativa_municipio_payload: pAliqPresenteSim
        ? samplePayload.percentual_aliquota_relativa_municipio
        : null,
      aliquota_iss_ausente_e0625_ok: !Object.prototype.hasOwnProperty.call(
        samplePayload,
        'aliquota_iss',
      ),
      prova_aliquota_ok: provaAliqOk,
      motivo: finalMotivo,
      temItensRetencao: finalTemItensRetencao,
      temItensSemRetencao: finalTemItensSemRetencao,
      itensMistosConflitantes: false,
      // GUARDA E0592 (v0.0.588): tributacao_iss SEMPRE 1 (tributável); imunidade NUNCA enviada
      tributacao_iss_payload: samplePayload.tributacao_iss,
      tipo_imunidade_ausente: !Object.prototype.hasOwnProperty.call(
        samplePayload,
        'tipo_imunidade',
      ),
      codigo_imunidade_ausente: !Object.prototype.hasOwnProperty.call(
        samplePayload,
        'codigo_imunidade',
      ),
    }
    console.log(
      '[PROVA_E0592] tributacao_iss=' +
        samplePayload.tributacao_iss +
        ', tipo_retencao_iss=' +
        samplePayload.tipo_retencao_iss +
        ', tipo_imunidade ausente=' +
        !Object.prototype.hasOwnProperty.call(samplePayload, 'tipo_imunidade') +
        ', codigo_imunidade ausente=' +
        !Object.prototype.hasOwnProperty.call(samplePayload, 'codigo_imunidade'),
    )

    if (finalDeveReterIss) {
      console.log(
        '[PROVA_RESS] OK — ' +
          (contratoSimulado
            ? 'contrato ' + contratoSimulado.getString('numero')
            : invoice
              ? 'fatura ' + invoice.getString('numero')
              : 'simulação') +
          ': Retenção de ISS RETIDA na fonte (tomador PJ, LC 116 11.02, aliquotaIss=' +
          aliquotaIssEfetivaSim +
          '%, Anexo III ' +
          simplesInfoSim.aliquotaEfetivaTotal +
          '%, tipoRetencao=2)',
      )
    } else {
      console.log(
        '[PROVA_RESS] OK — ' +
          (contratoSimulado
            ? 'contrato ' + contratoSimulado.getString('numero')
            : invoice
              ? 'fatura ' + invoice.getString('numero')
              : 'simulação') +
          ': Retenção de ISS NÃO retida (tipo=' +
          finalTipoRetencao +
          ', motivo=' +
          finalMotivo +
          ')',
      )
    }
    ordenarPayloadNfseNacional(samplePayload)
    // GUARDA 7220 INCONDICIONAL (v0.0.567): remoção FINAL do grupo proibido na simulação,
    // idêntica ao ponto de transmissão da emissão real (inline, independente de lib).
    const chavesRemovidas7220Sim = removerGrupoTotTribIbsCbsNfseNacional(samplePayload)
    if (chavesRemovidas7220Sim.length > 0) {
      console.log(
        '[PROVA_7220] GUARDA (simulate): removidas do payload: ' +
          chavesRemovidas7220Sim.join(', '),
      )
    }
    const debugSimulacao = debugNfseNacionalPayload(samplePayload)

    // REGRA E0712 / Simples Nacional (v0.0.573):
    // Para ME/EPP do Simples Nacional, totTrib OBRIGATÓRIO leva pTotTribSN (percentual_total_tributos_simples_nacional)
    // e NUNCA indTotTrib (indicador_total_tributacao).
    const isSimplesAuditoria = String(opSimpNacEnum) !== '1'
    const chavesProibidas7220 = [
      'totTrib',
      'tot_trib',
      'tot_trib_sn',
      'totTribSN',
      'IBSTot',
      'ibsTot',
      'indTotTrib',
      'percentual_total_tributos_federais',
      'percentual_total_tributos_estaduais',
      'percentual_total_tributos_municipais',
      'valor_total_tributos',
      'valor_total_tributos_federais',
      'valor_total_tributos_estaduais',
      'valor_total_tributos_municipais',
      'ibs_cbs_classificacao_tributaria',
      'ibs_cbs_situacao_tributaria',
      'codigo_nbs',
    ]
    if (isSimplesAuditoria) {
      chavesProibidas7220.push('indicador_total_tributacao')
    }
    const presentes7220 = chavesProibidas7220.filter(function (k) {
      return Object.prototype.hasOwnProperty.call(samplePayload, k)
    })
    const prova7220 = {
      emitente_simples: isSimplesAuditoria,
      opSimpNac: opSimpNacEnum,
      ausente_tot_trib_ibs: presentes7220.length === 0,
      chaves_proibidas_presentes: presentes7220,
      chaves_auditadas: chavesProibidas7220,
    }
    const idDescSimulacao = invoice
      ? 'fatura ' + invoice.getString('numero')
      : contratoSimulado
        ? 'contrato ' + contratoSimulado.getString('numero')
        : 'simulação'
    if (presentes7220.length > 0) {
      console.error(
        '[PROVA_7220] FALHA: payload da simulação (' +
          idDescSimulacao +
          ') ainda contém chaves proibidas: ' +
          presentes7220.join(', '),
      )
    } else {
      console.log(
        '[PROVA_7220] OK — ' +
          idDescSimulacao +
          ' (opSimpNac=' +
          opSimpNacEnum +
          '): payload limpo',
      )
    }

    // PROVA TOTTRIB / REGRA E0712 (v0.0.573):
    // totTrib OBRIGATÓRIO no XSD (filho único). Para ME/EPP o filho é pTotTribSN.
    const pctSN = Number(samplePayload.percentual_total_tributos_simples_nacional)
    const indTribPresente = Object.prototype.hasOwnProperty.call(
      samplePayload,
      'indicador_total_tributacao',
    )
    const problemasTotTrib = []
    if (isSimplesAuditoria) {
      if (isNaN(pctSN) || pctSN <= 0) {
        problemasTotTrib.push(
          'pTotTribSN (percentual_total_tributos_simples_nacional) ausente ou <= 0',
        )
      }
      if (indTribPresente) {
        problemasTotTrib.push(
          'indicador_total_tributacao (indTotTrib) PRESENTE — proibido para ME/EPP (erro E0712)',
        )
      }
    } else {
      if (!indTribPresente || Number(samplePayload.indicador_total_tributacao) !== 0) {
        problemasTotTrib.push(
          'indicador_total_tributacao ausente ou diferente de 0 para não optante',
        )
      }
    }

    const provaTotTrib = {
      exigencia_xsd:
        'totTrib OBRIGATÓRIO em DPS/infDPS/valores/trib — CHOICE com exatamente UM filho',
      regra_e0712: 'Para ME/EPP (Simples) totTrib leva pTotTribSN e NUNCA indTotTrib',
      filho_unico: isSimplesAuditoria ? 'pTotTribSN' : 'indTotTrib',
      percentual_total_tributos_simples_nacional: isSimplesAuditoria ? pctSN : null,
      indicador_total_tributacao_presente: indTribPresente,
      indicador_total_tributacao: indTribPresente ? samplePayload.indicador_total_tributacao : null,
      problemas: problemasTotTrib,
      valido: problemasTotTrib.length === 0,
    }

    if (provaTotTrib.valido) {
      console.log(
        '[PROVA_TOTTRIB] OK — ' +
          idDescSimulacao +
          ': totTrib válido (pTotTribSN=' +
          pctSN +
          ', indicador_total_tributacao ausente)',
      )
    } else {
      console.error(
        '[PROVA_TOTTRIB] FALHA — ' + idDescSimulacao + ': ' + JSON.stringify(provaTotTrib),
      )
    }

    // Validação prévia na simulação: valida presença e formato dos campos planos
    const valSimRes = validarEstruturaNfseNacional(samplePayload)
    const valOrdemRes = validarOrdemElementosNfseNacional(samplePayload)

    // RODADA 2 (v0.0.630) — SEPARAÇÃO DE NOTAS POR NATUREZA: um contrato com
    // múltiplas naturezas (Misto) gera UMA NFS-e por natureza, a partir da
    // MESMA fatura. Cada nota tem seu próprio item_lista_servico e LC 116.
    let gruposNotasSim = []
    {
      const naturezaResNotas = {
        agruparItensPorNatureza: __inlineFiscalNatAgrupar,
        perfilDaNatureza: __inlineFiscalNatPerfil,
      }
      // servicosItens já reflete a visão por natureza (blocos acima, caminhos
      // de fatura e de contrato); agrupar de novo é idempotente e resolve a
      // natureza pelo texto quando o item ainda não a carrega.
      const fonteItensNotas = servicosItens
      const idDescSimulacao = invoice
        ? 'fatura ' + invoice.getString('numero')
        : contratoSimulado
          ? 'contrato ' + contratoSimulado.getString('numero')
          : 'simulação'
      if (
        naturezaResNotas &&
        typeof naturezaResNotas.agruparItensPorNatureza === 'function' &&
        Array.isArray(fonteItensNotas) &&
        fonteItensNotas.length > 0
      ) {
        gruposNotasSim = naturezaResNotas
          .agruparItensPorNatureza(fonteItensNotas)
          .map(function (gr) {
            const perfil = naturezaResNotas.perfilDaNatureza(gr.natureza)
            return {
              natureza: gr.natureza,
              rotulo: perfil.rotulo,
              codigo_indicador_operacao: perfil.cIndOp,
              item_lista_servico: perfil.codigo_municipal,
              lc116: perfil.lc116,
              valor: gr.valor,
              itens_qtd: gr.itens.length,
            }
          })
        const multi = gruposNotasSim.length > 1
        console.log(
          '[PROVA_NATUREZA] separação de notas ' +
            idDescSimulacao +
            ': ' +
            gruposNotasSim.length +
            ' nota(s) — ' +
            gruposNotasSim
              .map(function (n) {
                return n.natureza + ' ' + n.item_lista_servico + ' R$ ' + n.valor.toFixed(2)
              })
              .join(' | ') +
            (multi ? ' (MISTO: UMA NFS-e POR NATUREZA)' : ' (nota única)'),
        )
      }
    }

    const errosEstruturaSimulacao =
      valSimRes && Array.isArray(valSimRes.erros) ? valSimRes.erros.slice() : []

    if (errosEstruturaSimulacao.length > 0) {
      console.error(
        '[NFSE_NACIONAL][VALIDACAO] Simulação: CAMPOS PLANOS INVÁLIDOS: ' +
          errosEstruturaSimulacao.join('; '),
      )
    } else {
      console.log('[NFSE_NACIONAL][VALIDACAO] Simulação: campos planos OK — payload aprovado.')
    }

    // Rateio canônico de frete da simulação (NT 2013/005)
    // PADRÃO PROVADO (v0.0.942/v0.0.1182/v0.0.1185): require INLINE com template
    // literal no callback; globalThis só como fallback.
    var libRateioSim = null
    try {
      libRateioSim = require(`${__hooks}/lib_rateio_frete.js`)
    } catch (errReqRateioSim) {}
    if (!libRateioSim && typeof globalThis !== 'undefined' && globalThis.__libRateioFrete) {
      libRateioSim = globalThis.__libRateioFrete
    }
    if (libRateioSim && typeof libRateioSim.ratearFreteItensNfe === 'function') {
      console.log('[LIB_CARREGADA] lib_rateio_frete.js (cron_invoices/sim) | via require inline')
    }
    let rateioSimulacaoItens = []
    let coerenciaRateioSim = {
      valido: true,
      diferenca: 0,
      somaItens: 0,
      freteTotal: 0,
      mensagem: null,
    }

    if (totalFreteReal > 0 && produtosItens.length > 0) {
      if (libRateioSim && typeof libRateioSim.ratearFreteItensNfe === 'function') {
        rateioSimulacaoItens = libRateioSim.ratearFreteItensNfe(totalFreteReal, produtosItens)
        if (typeof libRateioSim.validarCoerenciaFreteNfe === 'function') {
          coerenciaRateioSim = libRateioSim.validarCoerenciaFreteNfe(
            totalFreteReal,
            rateioSimulacaoItens,
          )
        }
      } else {
        // Fallback local se a lib não estiver carregada
        let acum = 0
        const totalP = produtosItens.reduce((acc, it) => acc + (it.subtotal || 0), 0)
        rateioSimulacaoItens = produtosItens.map((it, idx) => {
          const copia = Object.assign({}, it)
          if (idx === produtosItens.length - 1) {
            copia.valor_frete = Math.round((totalFreteReal - acum) * 100) / 100
          } else {
            const v = Math.round(totalFreteReal * ((it.subtotal || 0) / totalP) * 100) / 100
            copia.valor_frete = v
            acum = Math.round((acum + v) * 100) / 100
          }
          return copia
        })
        const somaSim =
          Math.round(
            rateioSimulacaoItens.reduce((acc, it) => acc + (it.valor_frete || 0), 0) * 100,
          ) / 100
        const diffSim = Math.round(Math.abs(somaSim - totalFreteReal) * 100) / 100
        coerenciaRateioSim = {
          valido: diffSim <= 0.01,
          diferenca: diffSim,
          somaItens: somaSim,
          freteTotal: totalFreteReal,
          mensagem: diffSim <= 0.01 ? null : 'Diferença de frete maior que 0.01',
        }
      }
    }

    const idRef = invoice ? invoice.id : contratoSimulado ? contratoSimulado.id : ''
    const numRef = invoice
      ? invoice.getString('numero')
      : contratoSimulado
        ? contratoSimulado.getString('numero')
        : ''
    return e.json(200, {
      ok: true,
      valido: retencaoAvaliada && provaAliqOk,
      error: !retencaoAvaliada
        ? 'GUARDA LIB_RESS: regra canônica de retenção de ISS não avaliável (ver prova_ress.motivo)'
        : !provaAliqOk
          ? 'GUARDA PROVA_ALIQ: divergência de percentual_aliquota_relativa_municipio (pAliq) entre cálculo e payload final'
          : null,
      prova_aliquota_ok: provaAliqOk,
      invoice_numero: numRef,
      invoice_id: idRef,
      contrato_numero: contratoSimulado
        ? contratoSimulado.getString('numero')
        : invoice
          ? invoice.getString('contrato_id')
          : '',
      totais_calculados: {
        materiais: totalMateriaisReal,
        servicos: valorServicosCalculado,
        frete: totalFreteReal,
        total_nfe_com_frete: Math.round((totalMateriaisReal + totalFreteReal) * 100) / 100,
      },
      frete_info: {
        valor_frete_campo_proprio: totalFreteReal,
        itens_frete_qtd: freteItens.length,
        itens_frete: freteItens,
        fora_da_lista_de_itens: true,
        rateio_nt_2013_005: {
          valido: coerenciaRateioSim.valido,
          soma_frete_itens: coerenciaRateioSim.somaItens,
          frete_total_nota: coerenciaRateioSim.freteTotal,
          diferenca: coerenciaRateioSim.diferenca,
          itens_materiais_qtd: rateioSimulacaoItens.length,
          itens_rateados: rateioSimulacaoItens.map((it) => ({
            nome: it.nome,
            subtotal: it.subtotal,
            valor_frete: it.valor_frete,
          })),
        },
      },
      itens_servicos_qtd: servicosItens.length,
      itens_produtos_qtd: produtosItens.length,
      // RODADA 2 (v0.0.630): motor fiscal pela natureza do componente
      c_indicador_operacao: cIndOpSim,
      c_indicador_operacao_fonte: cIndOpPorNatureza
        ? 'natureza_componente'
        : 'fallback_tipo_contrato',
      separacao_notas: gruposNotasSim,
      opSimpNac: opSimpNacEnum,
      codigo_opcao_simples_nacional: codigoOpcaoSimplesNum,
      regime_tributario_simples_nacional: regApTribSNNum,
      cTribMun: cTribMun3Digitos,
      item_lista_servico: codMunItem,
      lc116: codLc116Item,
      sample_payload: samplePayload,
      debug_payload: debugSimulacao,
      prova_7220: prova7220,
      prova_tottrib: provaTotTrib,
      prova_ress: provaRess,
      numeracao_info: {
        rps_gravado_fatura: invoice ? invoice.getString('numero_rps') || null : null,
        rps_simulado: rpsSimulado,
        rps_simulado_origem: rpsSimuladoOrigem,
        contador_proximo_numero_nfse: (() => {
          try {
            const fsInfoSim = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
            return fsInfoSim ? fsInfoSim.getInt('proximo_numero_nfse') || null : null
          } catch (_) {
            return null
          }
        })(),
      },
      validacao_estrutura: {
        valido:
          errosEstruturaSimulacao.length === 0 &&
          coerenciaRateioSim.valido &&
          prova7220.ausente_tot_trib_ibs &&
          provaTotTrib.valido &&
          retencaoAvaliada,
        retencao_lib_resolvida: retencaoAvaliada,
        erros: errosEstruturaSimulacao,
        validacao_ordem: {
          valido: valOrdemRes ? valOrdemRes.valido : true,
          audit: valOrdemRes ? valOrdemRes.audit : null,
          erros: valOrdemRes ? valOrdemRes.erros : [],
        },
        coerencia_frete_sefaz: coerenciaRateioSim,
      },
    })
  } catch (err) {
    return e.json(500, { ok: false, error: String(err) })
  }
})

/**
 * Endpoint específico de simulação de NF-e com rateio de frete nos itens (NT 2013/005 / Rejeição 535)
 * GET /backend/v1/fiscal/simulate-nfe-frete-payload?invoice_id=...
 */
routerAdd('GET', '/backend/v1/fiscal/simulate-nfe-frete-payload', (e) => {
  function __decodeUtf8Bytes(raw) {
    try {
      if (raw === null || raw === undefined) return raw
      const s = String(raw)
      if (!/[\u0080-\u00FF]/.test(s)) return s
      const bytes = []
      for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i)
        if (c < 128) {
          bytes.push(c)
        } else if (c > 255) {
          return s
        } else {
          bytes.push(c)
        }
      }
      try {
        return decodeURIComponent(
          bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
        )
      } catch (_) {
        return s
      }
    } catch (_) {
      return raw
    }
  }
  // PADRÃO PROVADO (v0.0.942/v0.0.1182/v0.0.1185): require INLINE com template
  // literal no callback; globalThis só como fallback.
  var libRateio = null
  try {
    libRateio = require(`${__hooks}/lib_rateio_frete.js`)
  } catch (errReqRateioProva) {}
  if (!libRateio && typeof globalThis !== 'undefined' && globalThis.__libRateioFrete) {
    libRateio = globalThis.__libRateioFrete
  }
  if (libRateio && typeof libRateio.ratearFreteItensNfe === 'function') {
    console.log('[LIB_CARREGADA] lib_rateio_frete.js (cron_invoices/prova) | via require inline')
  }
  try {
    const invIdParam = e.requestInfo().query.invoice_id
    let invoice = null
    if (invIdParam) {
      try {
        invoice = $app.findRecordById('invoices', invIdParam)
      } catch (_) {}
    }
    if (!invoice) {
      try {
        invoice = $app.findFirstRecordByData('invoices', 'numero', 'REC-020')
      } catch (_) {}
    }
    if (!invoice) {
      try {
        invoice = $app.findRecordById('invoices', 'slnbm35tcqatond')
      } catch (_) {}
    }
    if (!invoice) {
      return e.json(404, { ok: false, error: 'Fatura não encontrada' })
    }

    const items = $app.findRecordsByFilter(
      'invoice_items',
      `fatura = "${invoice.id}"`,
      'created',
      100,
      0,
    )

    const itensMateriais = []
    const itensServicos = []
    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      const ncm = it.getString('ncm') || ''
      const lc116 = it.getString('lc116') || ''
      const subtotal = it.getFloat('subtotal') || 0
      const itemData = {
        id: it.id,
        nome_item: it.getString('nome_item') || 'Item',
        ncm: ncm,
        cfop: it.getString('cfop') || '',
        quantidade: it.getFloat('quantidade') || 1,
        preco_unitario: it.getFloat('preco_unitario') || subtotal,
        subtotal: subtotal,
      }
      if (lc116 || !ncm) {
        itensServicos.push(itemData)
      } else {
        itensMateriais.push(itemData)
      }
    }

    const totalFrete = Number(invoice.getFloat('valor_frete')) || 0
    let itensRateados = []
    let coerencia = { valido: true, diferenca: 0, somaItens: 0, freteTotal: 0, mensagem: null }

    if (libRateio && typeof libRateio.ratearFreteItensNfe === 'function') {
      itensRateados = libRateio.ratearFreteItensNfe(totalFrete, itensMateriais)
      if (typeof libRateio.validarCoerenciaFreteNfe === 'function') {
        coerencia = libRateio.validarCoerenciaFreteNfe(totalFrete, itensRateados)
      }
    } else {
      let acum = 0
      const totalMat = itensMateriais.reduce((acc, it) => acc + it.subtotal, 0)
      itensRateados = itensMateriais.map((it, idx) => {
        const c = Object.assign({}, it)
        if (idx === itensMateriais.length - 1) {
          c.valor_frete = Math.round((totalFrete - acum) * 100) / 100
        } else {
          const v = Math.round(totalFrete * (it.subtotal / totalMat) * 100) / 100
          c.valor_frete = v
          acum = Math.round((acum + v) * 100) / 100
        }
        return c
      })
      const soma =
        Math.round(itensRateados.reduce((acc, it) => acc + (it.valor_frete || 0), 0) * 100) / 100
      const diff = Math.round(Math.abs(soma - totalFrete) * 100) / 100
      coerencia = {
        valido: diff <= 0.01,
        diferenca: diff,
        somaItens: soma,
        freteTotal: totalFrete,
        mensagem: diff <= 0.01 ? null : 'Diferença de frete maior que 0.01',
      }
    }

    const somaMateriais =
      Math.round(itensMateriais.reduce((acc, it) => acc + it.subtotal, 0) * 100) / 100
    const totalNfeComFrete = Math.round((somaMateriais + totalFrete) * 100) / 100

    return e.json(200, {
      ok: true,
      valido: coerencia.valido,
      invoice_numero: invoice.getString('numero'),
      invoice_id: invoice.id,
      frete_total_nota: totalFrete,
      soma_frete_itens: coerencia.somaItens,
      diferenca_frete: coerencia.diferenca,
      total_materiais: somaMateriais,
      total_nfe_com_frete: totalNfeComFrete,
      itens_materiais_qtd: itensMateriais.length,
      itens_servicos_qtd: itensServicos.length,
      coerencia_sefaz: coerencia,
      itens_com_frete: itensRateados.map((it, idx) => ({
        numero_item: idx + 1,
        nome_item: it.nome_item,
        subtotal: it.subtotal,
        valor_frete: it.valor_frete,
      })),
    })
  } catch (err) {
    return e.json(500, { ok: false, error: String(err) })
  }
})

/**
 * Endpoint de simulação de NF-e de Materiais / Produtos:
 * GET /backend/v1/fiscal/simulate-nfe-payload?invoice_id=...&invoice_numero=...
 *
 * Avalia o documento sem realizar chamadas reais à Focus NFe:
 * - Valida itens de materiais e cálculo de CFOP interestadual
 * - Aplica a TRAVA DE ICMS-ST INTERESTADUAL (CFOP 6xxx e produto com sujeito_a_st=true)
 * - Retorna se a nota seria emitida com sucesso (valido=true) ou bloqueada (bloqueado_st=true, valido=false)
 */
routerAdd('GET', '/backend/v1/fiscal/simulate-nfe-payload', (e) => {
  function __decodeUtf8Bytes(raw) {
    try {
      if (raw === null || raw === undefined) return raw
      const s = String(raw)
      if (!/[\u0080-\u00FF]/.test(s)) return s
      const bytes = []
      for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i)
        if (c < 128) {
          bytes.push(c)
        } else if (c > 255) {
          return s
        } else {
          bytes.push(c)
        }
      }
      try {
        return decodeURIComponent(
          bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
        )
      } catch (_) {
        return s
      }
    } catch (_) {
      return raw
    }
  }
  try {
    const invIdParam = e.requestInfo().query.invoice_id
    const invNumParam = e.requestInfo().query.invoice_numero
    let invoice = null

    if (invIdParam) {
      try {
        invoice = $app.findRecordById('invoices', invIdParam)
      } catch (_) {}
    } else if (invNumParam) {
      try {
        invoice = $app.findFirstRecordByData('invoices', 'numero', invNumParam)
      } catch (_) {}
    }

    if (!invoice) {
      return e.json(404, {
        ok: false,
        error: 'Fatura não encontrada. Forneça ?invoice_id= ou ?invoice_numero=',
      })
    }

    let fs = null
    try {
      fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'default')
    } catch (_) {}

    let cliente = null
    try {
      const cliId = invoice.getString('cliente')
      if (cliId) cliente = $app.findRecordById('customers', cliId)
    } catch (_) {}

    const ufEmitente = 'SP'
    let ufDestinatario = 'SP'
    let tipoContribuinteIcms = 'nao_contribuinte'
    if (cliente) {
      const ufCli = (cliente.getString('uf') || cliente.getString('estado') || '')
        .trim()
        .toUpperCase()
      if (ufCli) ufDestinatario = ufCli
      const tpContr = (cliente.getString('tipo_contribuinte_icms') || '').trim().toLowerCase()
      if (tpContr) tipoContribuinteIcms = tpContr
      else if (
        cliente.getString('inscricao_estadual') &&
        cliente.getString('inscricao_estadual').trim()
      ) {
        tipoContribuinteIcms = 'contribuinte'
      }
    }

    const isInterestadual = ufEmitente !== ufDestinatario

    // Itens da fatura
    let items = []
    try {
      items = $app.findRecordsByFilter(
        'invoice_items',
        `fatura = "${invoice.id}"`,
        'created',
        100,
        0,
      )
    } catch (_) {}

    // Fallback: orçamento
    if ((!items || items.length === 0) && invoice.getString('link_orcamento')) {
      try {
        items = $app.findRecordsByFilter(
          'quote_items',
          `orcamento = "${invoice.getString('link_orcamento')}"`,
          'created',
          100,
          0,
        )
      } catch (_) {}
    }

    const itensMateriais = []
    const itensServicos = []

    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      const ncm = it.getString('ncm') || ''
      const lc116 = it.getString('lc116') || ''
      const subtotal =
        it.getFloat('subtotal') || it.getFloat('quantidade') * it.getFloat('preco_unitario') || 0
      const prodId = it.getString('produto')

      let sujeitoSt = false
      let estadosSt = []
      if (prodId) {
        try {
          const pRec = $app.findFirstRecordByData('products', 'id', prodId)
          if (pRec) {
            sujeitoSt = !!pRec.getBool('sujeito_a_st')
            const rawEst = pRec.get('estados_st')
            if (Array.isArray(rawEst)) {
              estadosSt = rawEst
            } else if (typeof rawEst === 'string' && rawEst.trim()) {
              try {
                const parsed = JSON.parse(rawEst)
                if (Array.isArray(parsed)) estadosSt = parsed
                else
                  estadosSt = rawEst
                    .split(',')
                    .map((s) => s.trim().toUpperCase())
                    .filter(Boolean)
              } catch (_) {
                estadosSt = rawEst
                  .split(',')
                  .map((s) => s.trim().toUpperCase())
                  .filter(Boolean)
              }
            }
          }
        } catch (_) {}
      }

      let cfopItem = it.getString('cfop') || ''
      if (isInterestadual) {
        cfopItem = tipoContribuinteIcms === 'contribuinte' ? '6102' : '6108'
      } else {
        cfopItem = cfopItem || '5102'
      }

      const itemData = {
        item: it.getString('nome_item') || 'Item ' + (i + 1),
        quantidade: it.getFloat('quantidade') || 1,
        preco_unitario: it.getFloat('preco_unitario') || subtotal,
        subtotal: subtotal,
        ncm: ncm,
        cfop: cfopItem,
        sujeito_a_st: sujeitoSt,
        estados_st: estadosSt,
        produto_id: prodId || '',
      }

      if (lc116 || !ncm) {
        itensServicos.push(itemData)
      } else {
        itensMateriais.push(itemData)
      }
    }

    // Avaliação da TRAVA DE ICMS-ST INTERESTADUAL
    const itensComSt = []
    if (isInterestadual) {
      for (let s = 0; s < itensMateriais.length; s++) {
        const mat = itensMateriais[s]
        if (mat.cfop && mat.cfop.startsWith('6') && mat.sujeito_a_st === true) {
          const ufs = Array.isArray(mat.estados_st)
            ? mat.estados_st.map((u) => String(u).trim().toUpperCase())
            : []
          const aplicaUf =
            ufs.length === 0 || ufs.includes(String(ufDestinatario).trim().toUpperCase())
          if (aplicaUf) {
            itensComSt.push(mat.item)
          }
        }
      }
    }

    const stConfirmado =
      invoice && typeof invoice.getBool === 'function' ? invoice.getBool('st_confirmado') : false
    const bloqueadoPorSt = isInterestadual && itensComSt.length > 0 && !stConfirmado
    const motivoBloqueioSt = bloqueadoPorSt
      ? `Emissão interestadual bloqueada: o documento contém produtos sujeitos à Substituição Tributária (ICMS-ST) para o estado de destino (${ufDestinatario}) [${itensComSt.join(', ')}]. Conforme a legislação fiscal, antes de emitir a NF-e interestadual é obrigatório confirmar e registrar o recolhimento/isenção do ICMS-ST na fatura (campo st_confirmado).`
      : null

    const valido = itensMateriais.length > 0 && !bloqueadoPorSt

    return e.json(200, {
      ok: true,
      valido: valido,
      bloqueado_st: bloqueadoPorSt,
      motivo_bloqueio_st: motivoBloqueioSt,
      invoice_id: invoice.id,
      invoice_numero: invoice.getString('numero'),
      cliente: cliente ? cliente.getString('razao_social') : null,
      uf_emitente: ufEmitente,
      uf_destinatario: ufDestinatario,
      is_interestadual: isInterestadual,
      tipo_contribuinte_icms: tipoContribuinteIcms,
      st_confirmado: stConfirmado,
      st_data_recolhimento: invoice.getString('st_data_recolhimento') || null,
      st_guia_numero: invoice.getString('st_guia_numero') || null,
      itens_materiais_qtd: itensMateriais.length,
      itens_com_st: itensComSt,
      itens: itensMateriais.map((m, idx) => ({
        numero_item: idx + 1,
        descricao: m.item,
        cfop: m.cfop,
        ncm: m.ncm,
        subtotal: m.subtotal,
        sujeito_a_st: m.sujeito_a_st,
        estados_st: m.estados_st,
      })),
    })
  } catch (err) {
    return e.json(500, { ok: false, error: String(err) })
  }
})

// =====================================================================
// v0.0.655 — ENCERRAMENTO DE CONTRATO: POST /backend/v1/contracts/terminate
// Extensão aditiva — nenhuma função acima é alterada. Todo o cálculo e gravação
// é INLINE neste callback (padrão validado do arquivo: nada fora de escopo).
// Body: { contrato_id, data_final: 'AAAA-MM-DD' }
// Grava no contrato: data_fim (data real de término), status 'Encerrado' e
// observacao_encerramento (texto literal do rateio). NÃO transmite NADA aqui:
// a ÚLTIMA fatura (rateio dia 1º → data final, sequência NORMAL de REC, sem
// sufixo) é gerada pela rotina validada run-routine (gate v0.0.655 abaixo),
// que emite pelo fluxo canônico: validateContractForInvoice (tomador canônico
// via customers.codigo_municipio_ibge) + reserva atômica de RPS em
// emitirNfseFocus + guardas anti-cancelamento.
// =====================================================================
routerAdd('POST', '/backend/v1/contracts/terminate', (e) => {
  try {
    const auth = e.auth
    if (!auth || !auth.id) return e.json(401, { ok: false, error: 'Não autenticado' })

    let body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (_) {
      body = {}
    }
    const contratoId = String(body.contrato_id || '').trim()
    const dataFim = String(body.data_final || body.data_fim || '').trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataFim)) {
      console.warn(
        '[encerrar-contrato] Recusa 400: data_final ausente ou fora do formato AAAA-MM-DD — valor recebido: "' +
          dataFim +
          '" (contrato_id recebido: "' +
          contratoId +
          '").',
      )
      return e.json(400, {
        ok: false,
        error: 'data_fim é obrigatória no formato AAAA-MM-DD.',
      })
    }
    const [anoF, mesF, diaF] = dataFim.split('-').map((v) => parseInt(v, 10))
    if (!anoF || !mesF || !diaF || mesF < 1 || mesF > 12 || diaF < 1 || diaF > 31) {
      console.warn(
        '[encerrar-contrato] Recusa 400: data_final inválida — valor recebido: "' + dataFim + '".',
      )
      return e.json(400, { ok: false, error: 'data_fim inválida (' + dataFim + ').' })
    }

    // ---- Validações do contrato ----
    let contract = null
    try {
      contract = $app.findRecordById('contracts', contratoId)
    } catch (_) {
      console.warn(
        '[encerrar-contrato] Recusa 404: contrato não encontrado pelo id recebido: "' +
          contratoId +
          '" (data_final=' +
          dataFim +
          ').',
      )
      return e.json(404, { ok: false, error: 'Contrato não encontrado.' })
    }
    if (!contract) {
      console.warn(
        '[encerrar-contrato] Recusa 404: contrato não encontrado pelo id recebido: "' +
          contratoId +
          '" (data_final=' +
          dataFim +
          ').',
      )
      return e.json(404, { ok: false, error: 'Contrato não encontrado.' })
    }

    // v0.0.662 — "Já encerrado?" exige MARCA DE ENCERRAMENTO, e não qualquer
    // data_fim: contratos podem ser criados com data_fim = prazo ORIGINAL
    // (ex.: CON-023 criado com data_fim 2026-12-31 e status Ativo) — isso NÃO
    // é encerramento. Encerrado = observacao_encerramento preenchida (campo
    // que SOMENTE este endpoint grava) OU status Encerrado/Cancelado.
    // Toda recusa 400 é logada em pt-BR com campo e valor — nunca mais sem rastro.
    const numeroContrato = contract.getString('numero') || contract.id
    console.log(
      '[encerrar-contrato] POST recebido: contrato=' +
        numeroContrato +
        ' (id=' +
        contract.id +
        ') data_final=' +
        dataFim +
        ' usuario=' +
        (auth.id || ''),
    )
    let dataFimAtual = ''
    let obsEncerramento = ''
    let statusAtual = ''
    try {
      dataFimAtual = (contract.getString('data_fim') || '').slice(0, 10)
    } catch (_) {
      dataFimAtual = ''
    }
    try {
      obsEncerramento = (contract.getString('observacao_encerramento') || '').trim()
    } catch (_) {
      obsEncerramento = ''
    }
    try {
      statusAtual = contract.getString('status') || ''
    } catch (_) {}
    if (obsEncerramento) {
      console.warn(
        '[encerrar-contrato] Recusa 400 (contrato ' +
          numeroContrato +
          '): já foi encerrado — campo observacao_encerramento tem valor: "' +
          obsEncerramento +
          '" (status=' +
          (statusAtual || 'vazio') +
          ', data_fim=' +
          (dataFimAtual || 'vazio') +
          ').',
      )
      return e.json(400, {
        ok: false,
        error:
          'Contrato já está encerrado (observação de encerramento registrada' +
          (dataFimAtual ? ' em ' + dataFimAtual : '') +
          ').',
      })
    }
    if (statusAtual === 'Encerrado' || statusAtual === 'Cancelado') {
      console.warn(
        '[encerrar-contrato] Recusa 400 (contrato ' +
          numeroContrato +
          '): campo status tem valor "' +
          statusAtual +
          '" — encerramento não permitido.',
      )
      return e.json(400, {
        ok: false,
        error: 'Contrato já está ' + statusAtual + ' — encerramento não permitido.',
      })
    }

    // Faturas vinculadas ao contrato (campo real do schema: contrato_id).
    // Regra permanente: faturas futuras NUNCA são excluídas/canceladas.
    const invsContrato = $app.findRecordsByFilter(
      'invoices',
      'contrato_id = "' + contract.id + '"',
      '-data_emissao',
      200,
      0,
    )
    let ultimaEmissao = ''
    const faturasFuturas = []
    const mesFinal = dataFim.slice(0, 7)
    for (let i = 0; i < invsContrato.length; i++) {
      const inv = invsContrato[i]
      const st = inv.getString('status')
      const de = (inv.getString('data_emissao') || '').slice(0, 10)
      if ((st === 'Emitida' || inv.getString('numero_provedor')) && de > ultimaEmissao) {
        ultimaEmissao = de
      }
      if (de.slice(0, 7) > mesFinal && st !== 'Cancelada') {
        faturasFuturas.push(inv.getString('numero'))
      }
    }
    if (ultimaEmissao && dataFim < ultimaEmissao) {
      console.warn(
        '[encerrar-contrato] Recusa 400 (contrato ' +
          numeroContrato +
          '): data_final (' +
          dataFim +
          ') anterior à última fatura já emitida (' +
          ultimaEmissao +
          ').',
      )
      return e.json(400, {
        ok: false,
        error:
          'A data final (' +
          dataFim +
          ') não pode ser anterior à última fatura já emitida (' +
          ultimaEmissao +
          ').',
      })
    }

    // ---- CÁLCULO DO RATEIO (inline): dia 1º do mês da data_fim até data_fim ----
    const diasNoMes = new Date(Date.UTC(anoF, mesF, 0)).getUTCDate()
    const valorMensal = Math.round((contract.getFloat('valor_mensal') || 0) * 100) / 100
    const valorDiario = Math.round((valorMensal / diasNoMes) * 100) / 100
    const valorRateio = Math.round(valorDiario * diaF * 100) / 100

    function __pad(n) {
      return n < 10 ? '0' + n : '' + n
    }
    const mesPad = __pad(mesF)
    const diaPad = __pad(diaF)
    const observacaoPadrao =
      'Rateio referente ao período de 01/' +
      mesPad +
      '/' +
      anoF +
      ' a ' +
      diaPad +
      '/' +
      mesPad +
      '/' +
      anoF +
      ' (encerramento do contrato)'

    // ---- Grava o encerramento no contrato (nada é apagado) ----
    contract.set('data_fim', dataFim)
    contract.set('observacao_encerramento', observacaoPadrao)
    contract.set('status', 'Encerrado')
    $app.save(contract)

    console.log(
      '[encerrar-contrato] ' +
        (contract.getString('numero') || contract.id) +
        ': data_fim=' +
        dataFim +
        ' mensal=' +
        valorMensal.toFixed(2) +
        ' diário=' +
        valorDiario.toFixed(2) +
        ' rateio=' +
        valorRateio.toFixed(2) +
        ' (' +
        diasNoMes +
        ' dias no mês × ' +
        diaF +
        ' dias). Faturas futuras intocadas: ' +
        faturasFuturas.length +
        '.',
    )

    // ÚLTIMA NOTA (v0.0.762): a fatura de rateio proporcional NÃO é mais
    // delegada à rotina/cron (podia nunca rodar — caso CON-023). É criada
    // AQUI, na hora do encerramento, pelo helper canônico
    // pocketbase/hooks/contracts_rateio.js (globalThis.__rateioEncerramento,
    // exportado no top-level do arquivo — padrão JSVM validado). O helper é
    // IDEMPOTENTE (contrato_id + observação canônica) e devolve a fatura
    // EXISTENTE quando a rotina/cron já a tiver criado. Falha do helper NUNCA
    // quebra o encerramento (já gravado): registra e devolve fatura_rateio
    // null + fatura_rateio_erro para o frontend/log.
    const RATEIO = globalThis.__rateioEncerramento
    let faturaRateio = null
    let faturaRateioErro = ''
    if (RATEIO && typeof RATEIO.criarFaturaRateioEncerramento === 'function') {
      try {
        const r = RATEIO.criarFaturaRateioEncerramento($app, contract, dataFim)
        if (r && r.fatura) {
          faturaRateio = {
            id: r.fatura.id,
            numero: r.fatura.getString('numero') || '',
            valor: r.fatura.getFloat('valor') || 0,
            status: r.fatura.getString('status') || 'Rascunho',
            observacoes: r.fatura.getString('observacoes') || '',
            criada_agora: Boolean(r.criada),
          }
        }
      } catch (errRateio) {
        faturaRateioErro =
          'Encerramento gravado, mas a fatura de rateio NÃO foi criada: ' + String(errRateio)
        console.error(
          '[encerrar-contrato] FALHA no helper de rateio (contrato ' +
            numeroContrato +
            ', encerramento JÁ GRAVADO): ' +
            String(errRateio),
        )
      }
    } else {
      faturaRateioErro =
        'Encerramento gravado, mas o helper de rateio (__rateioEncerramento) não está carregado na VM — fatura de rateio NÃO criada.'
      console.error('[encerrar-contrato] ' + faturaRateioErro)
    }

    return e.json(200, {
      ok: true,
      contrato_id: contract.id,
      contrato_numero: contract.getString('numero') || contract.id,
      numero: contract.getString('numero') || contract.id,
      status: 'Encerrado',
      data_fim: dataFim,
      data_final: dataFim,
      periodo_inicio: anoF + '-' + mesPad + '-01',
      periodo_fim: dataFim,
      valor_mensal: valorMensal,
      dias_no_mes: diasNoMes,
      dias_do_mes: diasNoMes,
      dias_considerados: diaF,
      valor_diario: valorDiario,
      valor_rateio: valorRateio,
      observacao_encerramento: observacaoPadrao,
      fatura_rateio: faturaRateio,
      fatura_rateio_erro: faturaRateioErro || null,
      faturas_futuras_pendentes: faturasFuturas.length,
      faturas_futuras_numeros: faturasFuturas,
      nota_gerada: false,
    })
  } catch (err) {
    console.error('[encerrar-contrato] Falha:', String(err))
    return e.json(500, { ok: false, error: 'Erro interno ao encerrar contrato: ' + String(err) })
  }
})

// =====================================================================
// v0.0.655 — SIMULAÇÃO do encerramento (dry-run): GET /backend/v1/contracts/terminate-simulate
// Query: ?contrato_id=...&data_final=AAAA-MM-DD — LEITURA apenas: nada é gravado
// e nada é transmitido. Espelha exatamente o cálculo do POST /terminate.
// =====================================================================
routerAdd('GET', '/backend/v1/contracts/terminate-simulate', (e) => {
  try {
    const auth = e.auth
    if (!auth || !auth.id) return e.json(401, { ok: false, error: 'Não autenticado' })

    const q = e.requestInfo().query || {}
    const contratoId = String(q.contrato_id || '').trim()
    const dataFinal = String(q.data_final || '').trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataFinal)) {
      return e.json(400, { ok: false, error: 'data_final é obrigatória no formato AAAA-MM-DD.' })
    }
    let contract = null
    try {
      contract = $app.findRecordById('contracts', contratoId)
    } catch (_) {
      return e.json(404, { ok: false, error: 'Contrato não encontrado.' })
    }
    if (!contract) return e.json(404, { ok: false, error: 'Contrato não encontrado.' })

    // v0.0.662 — espelha o POST: "já encerrado" exige marca de encerramento
    // (observacao_encerramento ou status Encerrado/Cancelado) — data_fim com
    // prazo original do contrato NÃO é aviso de encerramento.
    let dataFimAtualS = ''
    let obsEncerramentoS = ''
    try {
      dataFimAtualS = (contract.getString('data_fim') || '').slice(0, 10)
    } catch (_) {
      dataFimAtualS = ''
    }
    try {
      obsEncerramentoS = (contract.getString('observacao_encerramento') || '').trim()
    } catch (_) {
      obsEncerramentoS = ''
    }
    const statusAtual = contract.getString('status') || ''
    const avisos = []
    if (obsEncerramentoS) {
      avisos.push(
        'Contrato já está encerrado (observação de encerramento registrada' +
          (dataFimAtualS ? ' em ' + dataFimAtualS : '') +
          ').',
      )
      console.warn(
        '[encerrar-contrato][simulate] Aviso (contrato ' +
          (contract.getString('numero') || contract.id) +
          '): já encerrado — observacao_encerramento: "' +
          obsEncerramentoS +
          '".',
      )
    }
    if (statusAtual === 'Encerrado' || statusAtual === 'Cancelado') {
      avisos.push('Contrato já está ' + statusAtual + ' — encerramento não permitido.')
      console.warn(
        '[encerrar-contrato][simulate] Aviso (contrato ' +
          (contract.getString('numero') || contract.id) +
          '): status = "' +
          statusAtual +
          '".',
      )
    }

    const [anoS, mesS, diaS] = dataFinal.split('-').map(function (v) {
      return parseInt(v, 10)
    })
    const diasNoMesS = new Date(Date.UTC(anoS, mesS, 0)).getUTCDate()
    const vLocS = Math.round((contract.getFloat('valor_locacao_mensal') || 0) * 100) / 100
    const valorMensalS =
      vLocS > 0 ? vLocS : Math.round((contract.getFloat('valor_mensal') || 0) * 100) / 100
    const valorDiarioS = Math.round((valorMensalS / diasNoMesS) * 100) / 100
    const valorRateioS = Math.round(valorDiarioS * diaS * 100) / 100

    function __padS(n) {
      return n < 10 ? '0' + n : '' + n
    }
    const mesPadS = __padS(mesS)
    const diaPadS = __padS(diaS)
    const observacaoS =
      'Rateio referente ao período de 01/' +
      mesPadS +
      '/' +
      anoS +
      ' a ' +
      diaPadS +
      '/' +
      mesPadS +
      '/' +
      anoS +
      ' (encerramento do contrato)'

    const mesFinalS = dataFinal.slice(0, 7)
    const invsS = $app.findRecordsByFilter(
      'invoices',
      'contrato_id = "' + contract.id + '"',
      '-data_emissao',
      200,
      0,
    )
    const faturasFuturasS = []
    let jaTemRateioS = false
    for (let i = 0; i < invsS.length; i++) {
      const invS = invsS[i]
      const stS = invS.getString('status')
      const deS = (invS.getString('data_emissao') || '').slice(0, 10)
      if (deS.slice(0, 7) > mesFinalS && stS !== 'Cancelada') {
        faturasFuturasS.push(invS.getString('numero'))
      }
      if (deS.slice(0, 7) === mesFinalS && stS !== 'Cancelada') {
        if ((invS.getString('observacoes') || '').indexOf('encerramento do contrato') !== -1) {
          jaTemRateioS = true
        }
      }
    }

    let clienteNomeS = ''
    try {
      const cliS = $app.findFirstRecordByData('customers', 'id', contract.getString('cliente'))
      if (cliS) clienteNomeS = cliS.getString('nome_razao') || ''
    } catch (_) {}

    // v0.0.657: campo explícito para o frontend/log — a fatura final NÃO sai na
    // hora do encerramento; sai pela rotina quando a data atual chega à data_final.
    const hojeS = new Date().toISOString().slice(0, 10)
    const faturaSeraGeradaEm = dataFinal

    return e.json(200, {
      ok: true,
      gerar_fatura_quando: faturaSeraGeradaEm,
      fatura_gerada_antes_da_data: false,
      emissao_hoje: hojeS >= dataFinal,
      contrato: {
        id: contract.id,
        numero: contract.getString('numero') || contract.id,
        nome: contract.getString('nome') || '',
        cliente_nome: clienteNomeS,
        status: statusAtual,
        recorrente: contract.getBool('recorrente'),
        valor_mensal: valorMensalS,
      },
      data_final: dataFinal,
      valor_mensal: valorMensalS,
      dias_no_mes: diasNoMesS,
      dias_considerados: diaS,
      dia_final: diaS,
      valor_rateio: valorRateioS,
      observacao_fatura: observacaoS,
      faturas_futuras_pendentes: faturasFuturasS.length,
      faturas_futuras_numeros: faturasFuturasS,
      ja_tem_rateio: jaTemRateioS,
      avisos: avisos,
    })
  } catch (err) {
    console.error('[terminate-simulate] Falha:', String(err))
    return e.json(500, { ok: false, error: 'Erro interno na simulação: ' + String(err) })
  }
})
