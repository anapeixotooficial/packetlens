# Manual de Uso — PacketLens

**Versão:** 0.1.0  
**Autora:** Ana Beatriz Moreira Peixoto (IFBA — Campus Santo Antônio de Jesus)  
**Licença:** Apache-2.0  

---

## 1. Visão Geral do Sistema

O **PacketLens** é um simulador visual e interativo de redes de computadores projetado para execução **100% no navegador (client-side)**, sem dependência de servidores externos ou instalação complexa. Seu objetivo principal é permitir que estudantes, docentes e analistas de redes observem, de forma intuitiva e mensurável, dois pilares fundamentais da engenharia de tráfego moderna:

1. **Qualidade de Serviço (QoS) em Cenários de Congestionamento:** comparação direta entre o escalonamento tradicional **FIFO (First-In, First-Out)** e a combinação **LLQ (Low Latency Queuing) + CBWFQ (Class-Based Weighted Fair Queuing)** aplicada a três classes distintas de tráfego corporativo.
2. **Roteamento Dinâmico e Tolerância a Falhas (Failover):** cálculo do caminho de menor custo pelo algoritmo de **Dijkstra** (modelo *link-state* equivalente ao OSPF/SDN) em uma topologia redundante de seis roteadores (`R1` a `R6`), com simulação instantânea de queda de enlace.

Todos os cenários, endereços, topologias e volumes de tráfego utilizados neste manual e na aplicação são **100% fictícios**, elaborados exclusivamente para fins didáticos e experimentais.

---

## 2. Requisitos e Execução

### 2.1 Execução no Navegador (Modo Visual)

Para utilizar a interface gráfica do PacketLens, basta possuir um navegador moderno compatível com HTML5 Canvas e JavaScript ES2022 (Microsoft Edge, Google Chrome, Mozilla Firefox ou Safari):

1. Acesse a pasta `public/` do repositório.
2. Abra o arquivo `index.html` diretamente no navegador (ou publique a pasta `public/` no GitHub Pages).
3. A animação da topologia e os cálculos de métricas iniciam automaticamente.

### 2.2 Execução via Linha de Comando (Desenvolvedores e Pesquisa)

Para executar a suíte de testes automatizados, o benchmark de 30 rodadas ou recompilar o motor TypeScript, utilize **Node.js 22+**:

| Comando | Finalidade |
| :--- | :--- |
| `npm install` | Instala as dependências de desenvolvimento e testes. |
| `npm run test` | Executa a suíte de testes unitários com Vitest. |
| `npm run benchmark` | Executa 30 rodadas determinísticas comparando FIFO vs. LLQ + CBWFQ. |
| `npm run lint` | Verifica padrões de código com ESLint. |
| `npm run typecheck` | Valida tipagem estrita TypeScript (`tsc --noEmit`). |
| `npm run build` | Compila a biblioteca para o diretório `dist/`. |

---

## 3. Guia da Interface Gráfica

A interface do PacketLens foi estruturada em duas colunas principais e segue as diretrizes de acessibilidade **WCAG 2.1 Nível AA**, incluindo link de salto para o conteúdo principal (*skip-link*), tema escuro de alto contraste, navegação completa por teclado (`Tab`, `Setas`, `Espaço/Enter`) e região `aria-live="polite"` para leitores de tela.

### 3.1 Painel de Controles (Coluna Esquerda)

- **Política de Fila (Scheduling):** alterna instantaneamente entre **FIFO (Sem QoS)** e **LLQ + CBWFQ (Com QoS)**, recalculando a simulação e atualizando o comparativo.
- **Largura de Banda do Link (10 a 200 Mbps):** define a capacidade de transmissão do enlace gargalo. O padrão de `20 Mbps` evidencia o impacto da fila em enlaces WAN de filiais.
- **Carga / Congestionamento (40% a 170%):** controla a taxa de tráfego oferecido em relação à capacidade do link. Valores acima de `100%` provocam saturação do enlace e descarte de pacotes.
- **Tamanho do Buffer (20 a 150 pacotes):** ajusta a capacidade máxima da fila do roteador. Buffers muito pequenos elevam a perda imediata; buffers excessivamente grandes aumentam a latência de fila (*bufferbloat*).
- **Botão "Simular Queda de Link (L3: R2 ↔ R4)":** interrompe o enlace primário central. O algoritmo de Dijkstra recalcula a rota alternativa automaticamente, atualizando o RTT base, o número de saltos e o custo OSPF.
- **Botão "Restaurar Cenário Padrão":** retorna todos os controles para a configuração inicial (`20 Mbps`, `135%`, `60 pacotes`, `FIFO`, todos os enlaces ativos).

### 3.2 Área de Visualização e Métricas (Coluna Direita)

- **Topologia Animada (`<canvas>`):** exibe os seis roteadores (`R1-Acesso` até `R6-DC`). A rota ativa é destacada em verde esmeralda; enlaces inativos aparecem em vermelho tracejado (`✕ FALHA`). Bolinhas coloridas representam pacotes em trânsito e marcadores `✕` vermelhos indicam descartes por *tail-drop*.
- **Cartões de Métricas por Classe:** apresentam **RTT Médio (ms)**, **Jitter (ms)** e **Perda de Pacotes (%)** separadamente para:
  - **PDV / Voz (Azul):** transações de ponto de venda e telefonia VoIP (pacotes pequenos de 160–240 bytes, 12% da carga).
  - **Câmeras IP (Âmbar):** streaming contínuo de videomonitoramento (pacotes de 900–1200 bytes, 33% da carga).
  - **Backups / Bulk (Lilás):** transferências em lote e sincronização de arquivos (pacotes grandes de 1380–1500 bytes, 55% da carga).
- **Gráfico Sparkline de Evolução do RTT:** plota a curva temporal de latência (ms) das três classes, permitindo visualizar a estabilidade obtida com QoS.

---

## 4. Entendendo o Modelo de Simulação

### 4.1 Disciplina FIFO (First-In, First-Out)

No modo FIFO, todas as classes compartilham uma única fila de saída. Quando o tráfego oferecido excede 100% da largura de banda, ocorrem dois fenômenos críticos:

1. **Bloqueio de Cabeça de Fila (*Head-of-Line Blocking*):** pacotes pequenos e sensíveis do PDV ficam presos atrás de rajadas de pacotes grandes de Backup (1500 bytes), elevando o RTT médio e o jitter.
2. **Descarte Indiscriminado (*Tail-Drop*):** quando o buffer atinge sua capacidade máxima, novos pacotes são descartados independentemente de sua criticidade, causando falhas em transações de caixa e cortes de áudio.

### 4.2 Disciplina LLQ + CBWFQ (Com QoS)

No modo QoS, o buffer é particionado entre as três filas e o escalonador aplica duas camadas de controle:

1. **LLQ (Low Latency Queuing):** fila de prioridade estrita dedicada à classe **PDV / Voz**, com policiamento de rajada (limite de 40% da capacidade por janela) para impedir inanição (*starvation*) das demais classes.
2. **CBWFQ (Class-Based Weighted Fair Queuing):** a banda remanescente é dividida via *Deficit Round Robin* com peso **65% para Câmeras IP** e **35% para Backups / Bulk**.

Dessa forma, sob congestionamento de 135%, a classe **Backups / Bulk** absorve o enfileiramento e o descarte (comportamento desejado, pois transferências TCP reagem naturalmente ao controle de congestionamento), enquanto **PDV / Voz** e **Câmeras IP** operam com perda praticamente nula e latência próxima ao RTT base de propagação.

---

## 5. Roteiro de Atividades Práticas em Laboratório

Este roteiro pode ser aplicado em disciplinas de Redes de Computadores (Ensino Técnico ou Graduação):

### Experimento 1 — Impacto do Congestionamento em FIFO
1. Mantenha a política em **FIFO (Sem QoS)**, banda em `20 Mbps`, buffer em `60 pacotes`.
2. Ajuste a carga gradualmente de `60%` para `100%` e depois `135%`.
3. Observe o aumento abrupto do RTT e o surgimento de descartes (`✕`) afetando igualmente o tráfego de PDV (~25% de perda).

### Experimento 2 — Proteção de Tráfego Crítico com LLQ + CBWFQ
1. Com a carga mantida em `135%`, alterne a política para **LLQ + CBWFQ (Com QoS)**.
2. Compare os valores no cartão **PDV / Voz**: o RTT médio cai de ~29,2 ms para ~12,1 ms (redução superior a 58%) e a perda cai de ~25,8% para 0%.
3. Verifique no cartão **Backups / Bulk** que o excesso de tráfego passou a ser contido exclusivamente na classe *best-effort*.

### Experimento 3 — Failover de Enlace com Dijkstra
1. Clique em **"Simular Queda de Link (L3: R2 ↔ R4)"**.
2. Observe no painel **Rota Ativa (Dijkstra)** a transição automática da rota primária `R1 → R2 → R4 → R6` (custo 30, RTT base 12 ms) para a rota de contingência (maior custo e RTT base mais elevado).
3. Avalie como a combinação de failover + QoS mantém o tráfego crítico operacional mesmo em caminho degradado.

---

## 6. Solução de Problemas e Suporte

- **Os gráficos não aparecem ao abrir o arquivo:** verifique se os arquivos `index.html`, `styles.css` e `app.js` permanecem na mesma pasta `public/` e se o JavaScript está habilitado no navegador.
- **Diferenças entre a interface web e o benchmark CLI:** o benchmark CLI executa a média de **30 rodadas** com sementes distintas (`1000` a `2073`) e duração de `4000 ms`, enquanto a interface web executa uma simulação interativa instantânea (`seed = 2026`, `3000 ms`) para garantir resposta fluida ao arrastar os sliders.
- **Contribuições e relatos de bugs:** utilize o repositório oficial do projeto sob licença Apache-2.0.
