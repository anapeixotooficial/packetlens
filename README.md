# PacketLens

**Simulador Visual e Interativo de Roteamento (Dijkstra/Failover) e QoS (FIFO vs. LLQ + CBWFQ) no Navegador.**

[![Licença Apache-2.0](https://img.shields.io/badge/licen%C3%A7a-Apache--2.0-blue.svg)](LICENSE)
[![Node 22+](https://img.shields.io/badge/node-22%2B-brightgreen.svg)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6.svg)](https://www.typescriptlang.org/)

O **PacketLens** é uma ferramenta educacional e experimental de código aberto que permite visualizar, em tempo real e 100% no navegador (sem backend), como políticas de Qualidade de Serviço (**LLQ + CBWFQ**) protegem tráfego crítico (**PDV / Voz**) e streaming (**Câmeras IP**) sob congestionamento severo, além de demonstrar o recálculo de rotas via algoritmo de **Dijkstra** diante de falhas de enlace (*failover* OSPF/SDN).

---

## Principais Recursos

- **Motor de Simulação Discreta (`src/sim/engine.ts`)**: Simula fila única **FIFO** versus **LLQ (Low Latency Queuing) + CBWFQ (Class-Based Weighted Fair Queuing)** com passos de `1 ms` e PRNG determinístico (Mulberry32).
- **Roteamento Dijkstra com Failover (`src/sim/routing.ts`)**: Topologia corporativa/acadêmica de 6 roteadores (`R1` a `R6`) com recálculo imediato de caminho mínimo ao derrubar enlaces.
- **Aplicação Web Interativa (`public/`)**: Funciona diretamente em GitHub Pages ou abrindo `public/index.html`, com `<canvas>` animado de topologia e pacotes, gráfico *sparkline* de RTT, sliders interativos e acessibilidade **WCAG 2.1 AA** (skip-link, `aria-live`, alto contraste).
- **Benchmark Estatístico (`scripts/benchmark.ts`)**: Executa 30 rodadas determinísticas comparando FIFO vs. LLQ + CBWFQ e exibe as reduções percentuais de RTT, jitter e perda de pacotes.
- **Documentação Completa**:
  - Manual de Uso em PDF: [`docs/manual/Manual-de-Uso.pdf`](docs/manual/Manual-de-Uso.pdf)

---

## Resultados do Benchmark (30 Rodadas Determinísticas)

Cenário padrão: **Link 20 Mbps | Carga 135% | Buffer 60 pacotes | 4.000 ms por rodada**.

| Métrica | FIFO (Sem QoS) | LLQ + CBWFQ (Com QoS) | Redução (%) |
| :--- | :---: | :---: | :---: |
| **PDV / Voz — RTT Médio (ms)** | 29,17 | 12,08 | **58,59%** |
| **PDV / Voz — Jitter Médio (ms)** | 0,46 | 0,01 | **97,83%** |
| **PDV / Voz — Perda de Pacotes (%)** | 25,84% | 0,00% | **100,00%** |
| **Câmeras IP — RTT Médio (ms)** | 29,72 | 12,42 | **58,21%** |
| **Câmeras IP — Perda de Pacotes (%)** | 25,69% | 0,00% | **100,00%** |
| **Backups / Bulk — RTT Médio (ms)** | 29,99 | 46,44 | -54,85% *(absorve fila)* |
| **Backups / Bulk — Perda de Pacotes (%)** | 25,60% | 46,72% | -82,50% *(absorve descarte)* |

---

## Como Executar

### Pré-requisitos
- Node.js 22+ (ou superior)

### Instalação e Comandos

```bash
npm install
npm run lint        # Verificação ESLint
npm run typecheck   # Verificação estrita TypeScript
npm run test        # Suíte de testes unitários (Vitest)
npm run benchmark   # Benchmark de 30 rodadas (FIFO vs. LLQ+CBWFQ)
npm run build       # Compilação TypeScript para dist/
```

### Abrir o Simulador no Navegador

Basta abrir o arquivo `public/index.html` diretamente no navegador ou servir a pasta `public/` com qualquer servidor estático (como GitHub Pages ou `npx serve public`).

### Gerar os Artefatos de Documentação

```bash
npm run docs:manual # Gera docs/manual/Manual-de-Uso.pdf
```

---

## Estrutura do Projeto

```text
packetlens/
├── .github/workflows/ci.yml   # Pipeline CI (lint, typecheck, test, benchmark, build, Gitleaks)
├── docs/
│   ├── apresentacao/          # Slides .pptx (10 slides)
│   ├── manual/                # Manual em Markdown e PDF
│   └── tcc/                   # Monografia acadêmica ABNT (.docx)
├── public/                    # Aplicação web client-side (HTML5 Canvas + WCAG 2.1 AA)
├── scripts/                   # Scripts de benchmark e geração de PDF/DOCX/PPTX
├── src/sim/                   # Motor de filas (FIFO/LLQ+CBWFQ), PRNG e Dijkstra/Failover
└── tests/                     # Testes automatizados Vitest
```

---

## Licença

Distribuído sob a licença **Apache-2.0**. Consulte o arquivo [`LICENSE`](LICENSE) para mais detalhes.

Copyright © 2026 **Ana Beatriz Moreira Peixoto** — IFBA Campus Santo Antônio de Jesus.
