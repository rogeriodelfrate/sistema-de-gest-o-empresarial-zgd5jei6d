# Plano: Reestruturação Fiscal — mover emissão de notas do Financeiro para módulo próprio

> Registro de necessidade futura (usuário). Regra registrada no painel Combinados
> (categoria Fiscal): "Módulo de emissão de notas pertence à área Fiscal, não ao Financeiro".
> Este documento é o plano de execução pronto — nada muda no comportamento atual até que
> cada fase seja executada em rodada própria.

## Princípios (regras permanentes do projeto)

- Toda correção é estrutural e vale para todo o sistema, nunca restrita a um caso.
- Extensão por novos módulos; não alterar funções validadas; entrega modular (uma peça por rodada, nunca encerrar com build quebrado).
- Prova obrigatória: simulação com dados reais respondendo valido=true no backend implantado antes de dizer pronto.
- Dados NÃO migram: a coleção invoices e todo o backend (hooks, cron, route_provider_emit) ficam intocados — a mudança é de NAVEGAÇÃO/ORIGEM DE TELA apenas. Isso elimina risco de travar o processo fiscal.

## Fase 1 — Criar o módulo Fiscal (1 rodada)

- Novo item no menu lateral: "Fiscal", entre "Ordens de Serviço" e "Estoque".
- Mover para lá (reatribuindo rotas, sem reescrever os componentes): telas de emissão de nota, lista de notas emitidas/em autorização, histórico de notas, cancelamento, DANFE/visualização de XML, e as configurações fiscais (provedor Nuvem Fiscal/Focus NFe/eNotas, credenciais, NCM, CFOP, códigos de serviço LC 116).
- Prova: navegação funciona, emissão de teste em ambiente de simulação responde valido=true, nenhuma rota quebrada.

## Fase 2 — Financeiro fica só com o financeiro (1 rodada)

- A aba Financeiro mantém: contas a receber (duplicatas/recebíveis), contas a pagar/despesas, fluxo de caixa, conciliação.
- As faturas-mãe (invoices) permanecem visíveis no Financeiro APENAS na perspectiva financeira (valores, vencimentos, recebimentos — incluindo duplicatas_json), sem botões de emissão fiscal.
- Todo botão/ação de emissão, reemitir, cancelar nota migra para o módulo Fiscal.

## Fase 3 — Atalhos cruzados (1 rodada, opcional)

- No recebível do Financeiro, link "ver nota fiscal" que abre o documento no módulo Fiscal; no documento do Fiscal, link "ver recebíveis" que abre no Financeiro.

## Cuidados críticos (checar em cada fase)

- Cron de contratos (emissão automática na virada) não depende de rota de frontend — confirmar que nada nele referencia telas movidas.
- Fluxos provados que NÃO podem regredir: agrupamento LC 116 (proposta/OS e cron), locação como NF-e com CFOP 5658/6558, ICMS interestadual 7%/12%, contratos vencendo pelo dia_vencimento, duplicatas_json gravado como array direto, "à vista = 7 dias" só em OS/propostas.
- Emitir a cada fase QA verde + prova no banco real; nunca commitar com QA vermelho.

## Pendências que a reestruturação NÃO resolve

- Envio real do aviso de reajuste e busca da alíquota oficial: ficam para quando o envio automático for ativado.
