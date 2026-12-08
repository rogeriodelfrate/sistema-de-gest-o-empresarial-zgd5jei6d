# Laudo — dropdown de cliente não rola / não digita no mobile (modal Novo Projeto/Obra)

Rodada de diagnóstico (sem alteração de código). Persiste após a v0.0.971.

## 1) Componente exato e onde o toque/rolagem morre

- Modal: `src/pages/financial/projects/ProjectFormDialog.tsx` — importa
  `CustomerCombobox` na **linha 26** e `ClientAddressSelector` na linha 27.
- Seletor de cliente de fato usado: `src/components/customers/CustomerCombobox.tsx`.
  Suspeita (a) refutada: o fix v0.0.971 foi aplicado no componente certo
  (portal linhas 352–372, `pointerEvents:'auto'` linha 370, contêiner
  `max-h-80 overflow-hidden flex flex-col` linha 372, lista
  `flex-1 min-h-0 overflow-y-auto max-h-64 overscroll-contain` linha 427,
  input de busca linhas 378–385 sem readOnly/disabled).
- **Bloqueio real — rolagem:** `react-remove-scroll` (instalado pelo Radix Dialog
  modal, `@radix-ui/react-dialog` 1.1.17 — `DialogOverlayImpl` envolve o overlay
  em `RemoveScroll` com `shards: [context.contentRef]`, ou seja só o
  DialogContent é território permitido). O SideEffect registra
  `document.addEventListener('touchmove', shouldPrevent, { passive:false })`;
  para touchmove com alvo FORA dos shards (o portal do dropdown é filho de
  `document.body`), entra no ramo "outside event":
  `shouldStop = !noIsolation = true` → `event.preventDefault()`. Com o default
  do touchmove cancelado o navegador nem inicia a rolagem — o
  `overflow-y-auto` da linha 427 nunca é consultado. Suspeitas (b), (d) e (e)
  refutadas: não é overlay do modal, nem overflow:hidden, nem max-height em vh.
- **Bloqueio real — digitação:** focus trap do mesmo Dialog.
  `DialogContentModal` usa `FocusScope trapped` + `useFocusGuards`; o `<input>`
  de busca vive no portal fora da subárvore do FocusScope, o trap intercepta o
  `focusin` de fora do escopo e devolve o foco ao diálogo → teclado abre e
  fecha / não abre. O `pointerEvents:'auto'` da v0.0.971 fez o toque CHEGAR ao
  input (dropdown abre), mas o foco é roubado de volta.
- **Por que o seletor de produtos "funciona":** `ProductCombobox` usa o mesmo
  padrão de portal; funciona porque os lugares confirmados pelo usuário
  (Lançamento de Despesas, OS/Proposta) são PÁGINAS, sem Dialog modal — sem
  RemoveScroll e sem focus trap. A diferença está no CONTEXTO (dentro vs. fora
  de Dialog), não no componente.

## 2) Por que a v0.0.971 não pegou

Corrigiu a camada certa dos problemas antigos (pointer-events do body,
min-h-0 do overflow) — tudo presente e correto. Os bloqueios reais vivem em
listeners de nível documento e no focus trap do Radix, que nenhum estilo
inline dentro do portal vence. Validação desktop não exibe os sintomas: no
touch o preventDefault do touchmove cancela a rolagem antes de começar.

## 3) Plano de correção (rodada seguinte)

Princípio: NÃO tocar em ProductCombobox, ClientAddressSelector nem nos
seletores que funcionam. Mudança isolada em `CustomerCombobox.tsx`.

1. Detectar mobile no componente (hook `use-mobile` existente ou
   `matchMedia('(pointer: coarse)')`).
2. No mobile, ao abrir o dropdown, renderizar um **Dialog dedicado** (padrão
   `CommandDialog`/cmdk) em vez do portal para o body: campo de busca + lista
   `overflow-y-auto` DENTRO do DialogContent → input dentro do FocusScope
   (teclado abre e permanece) e lista dentro do lock do RemoveScroll, onde
   `handleScroll` permite rolar conteúdo com espaço disponível (comportamento
   que já funciona em todo Select/Command dentro de modal). Lista com
   `max-h-[60dvh]` para área rolável real.
3. Seleção chama o `handleSelect` existente e fecha dialog + dropdown; estado
   do formulário não muda.
4. Desktop mantém o caminho atual (portal) intocado.
5. Caminho mobile: `touch-action: manipulation` na lista; sem hacks de
   pointerEvents/stopPropagation (desnecessários dentro do Dialog).

Comportamento esperado em mobile: tocar no campo → painel abre; tocar na
busca → teclado abre e digita; deslizar → lista rola; tocar num cliente →
seleciona e fecha; projeto é criado com o cliente vinculado.

Prova: run_qa + build; verificação manual em viewport mobile (390×844, toque
emulado) com base de >20 clientes; git diff provando que ProductCombobox /
ClientAddressSelector / outros seletores não foram tocados. Risco de
regressão limitado ao caminho desktop do CustomerCombobox, que não muda.

Ressalva: mecanismo provado pela leitura dos fontes das libs (Radix Dialog
1.1.17 + react-remove-scroll 2.7.1) e da estrutura do app; a manifestação
exata em cada navegador on-device só é confirmável na rodada de correção.
