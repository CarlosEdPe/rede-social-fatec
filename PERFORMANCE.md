# Verificação de desempenho — 25/11/2026

Publicação: https://rede-social-fatec.carlosed-pe.workers.dev

Versão: `a5578ff3-c2db-49d6-a2c4-0ea7c1128ff4`.

## Feed autenticado

| Medida | Antes | Depois |
| --- | ---: | ---: |
| Consultas SQL | 20 | 10 |
| Chamadas ao D1 | 20 | 6 |
| Mediana do TTFB | 2.685,5 ms | 591,5 ms |
| Amostras de TTFB | 2.727 / 2.602 / 2.644 / 2.766 ms | 610 / 593 / 574 / 590 ms |

Redução aproximada: 50% nas consultas, 70% nas chamadas ao banco e 78% no TTFB medido. As dez consultas atuais são distribuídas em cinco chamadas simples e um lote de cinco consultas. Comentários de dez publicações são obtidos em uma consulta, limitada aos três mais recentes de cada publicação. Originais de compartilhamentos também são obtidos em lote.

Medição HTTP executada pelo mesmo computador contra `/feed`, com login de demonstração, uma requisição de aquecimento e quatro amostras por versão. A comparação final foi feita após remover a conta temporária do teste HTTP, com o conjunto de conteúdo importado preservado. O script encerra a sessão ao terminar. Relatórios brutos estão no diretório privado local e não entram no pacote.

TTFB mede o tempo até receber os cabeçalhos da resposta; não mede renderização completa, Core Web Vitals nem download de todas as imagens. É uma amostra pequena, sujeita a rede, região e carga. Smart Placement foi habilitado, mas seu efeito isolado não foi medido. O cabeçalho `Server-Timing` permite acompanhar duração e número de chamadas; a soma dos tempos individuais do banco pode superar a duração da requisição quando há consultas em paralelo.

Para repetir:

```powershell
node scripts/benchmark.mjs https://rede-social-fatec.carlosed-pe.workers.dev
```

## Imagens e interação

Teste no navegador com JPEG sintético de 2.400 × 1.600 pixels: a foto de perfil foi convertida para WebP de 512 × 341, de 942 KB para 112 KB, e salva no R2 local. A redução varia conforme a imagem. A conversão preserva JPEG/PNG/WebP original quando não há benefício nem necessidade de reduzir dimensões; o servidor mantém a validação e os limites de tamanho.

Curtidas e comentários usam JSON e atualizam apenas a publicação. Ações simultâneas na mesma publicação são enfileiradas para evitar respostas antigas sobrescrevendo contadores. Erros conservam o texto digitado. O envio normal continua disponível sem JavaScript.

Assets usam o atendimento direto de arquivos estáticos da Cloudflare e seus validadores HTTP. A folha antiga de compatibilidade deixou de ser solicitada pelas páginas. Imagens privadas usam `Cache-Control: private, no-cache`, ETag e `Vary: Cookie`, com sessão e permissão verificadas antes de qualquer 304. Páginas autenticadas mantêm `no-store`.

## Validação

22 testes automatizados e checagem de sintaxe aprovados. O teste HTTP publicado cobre cadastro e recuperação por código, login, imagem no R2, revalidação privada com 304, feed, curtida e comentário assíncronos, portfólio e remoção da própria conta temporária. Os dados importados não foram modificados por esses testes.

No navegador local foram conferidos o visual, a preservação do rascunho ao curtir, comentário sem navegação, compressão e salvamento da foto, e campos preservados com erro no formulário de perfil.
