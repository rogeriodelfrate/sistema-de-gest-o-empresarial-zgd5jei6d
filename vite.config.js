// Wrapper de config do Vite — antídoto do OOM do sandbox (exit 137 em "rendering chunks").
// O build de QA (`vite build --mode development`) gerava sourcemap de 2359 módulos e estourava
// a memória. Este wrapper reusa o config base da plataforma INTACTO e só desliga o sourcemap
// do BUILD — o dev server (`vite dev`) não é afetado e o build continua compilando tudo.
// O Vite resolve este .js ANTES do .ts, então a plataforma não precisa mudar nada.
import baseConfig from './vite.config.ts'

export default {
  ...baseConfig,
  build: {
    ...baseConfig.build,
    sourcemap: false,
  },
}
