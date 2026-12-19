# PacketLens

**Simulador Visual e Interativo de Roteamento (Dijkstra/Failover) e QoS (FIFO vs. LLQ + CBWFQ) no Navegador.**

[![LicenÃ§a Apache-2.0](https://img.shields.io/badge/licen%C3%A7a-Apache--2.0-blue.svg)](LICENSE)
[![Node 22+](https://img.shields.io/badge/node-22%2B-brightgreen.svg)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6.svg)](https://www.typescriptlang.org/)

O **PacketLens** Ã© uma ferramenta educacional e experimental de cÃ³digo aberto que permite visualizar, em tempo real e 100% no navegador (sem backend), como polÃ­ticas de Qualidade de ServiÃ§o (**LLQ + CBWFQ**) protegem trÃ¡fego crÃ­tico (**PDV / Voz**) e streaming (**CÃ¢meras IP**) sob congestionamento severo, alÃ©m de demonstrar o recÃ¡lculo de rotas via algoritmo de **Dijkstra** diante de falhas de enlace (*failover* OSPF/SDN).

---

## Principais Recursos

- **Motor de SimulaÃ§Ã£o Discreta (`src/sim/engine.ts`)**: Simula fila Ãºnica **FIFO** versus **LLQ (Low Latency Queuing) + CBWFQ (Class-Based Weighted Fair Queuing)** com passos de `1 ms` e PRNG determinÃ­stico (Mulberry32).
- **Roteamento Dijkstra com Failover (`src/sim/routing.ts`)**: Topologia corporativa/acadÃªmica de 6 roteadores (`R1` a `R6`) com recÃ¡lculo imediato de caminho mÃ­nimo ao derrubar enlaces.
- **AplicaÃ§Ã£o Web Interativa (`public/`)**: Funciona diretamente em GitHub Pages ou abrindo `public/index.html`, com `<canvas>` animado de topologia e pacotes, grÃ¡fico *sparkline* de RTT, sliders interativos e acessibilidade **WCAG 2.1 AA** (skip-link, `aria-live`, alto contraste).
- **Benchmark EstatÃ­stico (`scripts/benchmark.ts`)**: Executa 30 rodadas determinÃ­sticas comparando FIFO vs. LLQ + CBWFQ e exibe as reduÃ§Ãµes percentuais de RTT, jitter e perda de pacotes.
- **DocumentaÃ§Ã£o Completa**:
  - Manual de Uso em PDF: [`docs/manual/Manual-de-Uso.pdf`](docs/manual/Manual-de-Uso.pdf)

---

## Resultados do Benchmark (30 Rodadas DeterminÃ­sticas)

CenÃ¡rio padrÃ£o: **Link 20 Mbps | Carga 135% | Buffer 60 pacotes | 4.000 ms por rodada**.

| MÃ©trica | FIFO (Sem QoS) | LLQ + CBWFQ (Com QoS) | ReduÃ§Ã£o (%) |
| :--- | :---: | :---: | :---: |
| **PDV / Voz â€” RTT MÃ©dio (ms)** | 29,17 | 12,08 | **58,59%** |
| **PDV / Voz â€” Jitter MÃ©dio (ms)** | 0,46 | 0,01 | **97,83%** |
| **PDV / Voz â€” Perda de Pacotes (%)** | 25,84% | 0,00% | **100,00%** |
| **CÃ¢meras IP â€” RTT MÃ©dio (ms)** | 29,72 | 12,42 | **58,21%** |
| **CÃ¢meras IP â€” Perda de Pacotes (%)** | 25,69% | 0,00% | **100,00%** |
| **Backups / Bulk â€” RTT MÃ©dio (ms)** | 29,99 | 46,44 | -54,85% *(absorve fila)* |
| **Backups / Bulk â€” Perda de Pacotes (%)** | 25,60% | 46,72% | -82,50% *(absorve descarte)* |

---

## Como Executar

### PrÃ©-requisitos
- Node.js 22+ (ou superior)

### InstalaÃ§Ã£o e Comandos

```bash
npm install
npm run lint        # VerificaÃ§Ã£o ESLint
npm run typecheck   # VerificaÃ§Ã£o estrita TypeScript
npm run test        # SuÃ­te de testes unitÃ¡rios (Vitest)
npm run benchmark   # Benchmark de 30 rodadas (FIFO vs. LLQ+CBWFQ)
npm run build       # CompilaÃ§Ã£o TypeScript para dist/
```

### Abrir o Simulador no Navegador

Basta abrir o arquivo `public/index.html` diretamente no navegador ou servir a pasta `public/` com qualquer servidor estÃ¡tico (como GitHub Pages ou `npx serve public`).

### Gerar os Artefatos de DocumentaÃ§Ã£o

```bash
npm run docs:manual # Gera docs/manual/Manual-de-Uso.pdf
```

---

## Estrutura do Projeto

```text
packetlens/
â”œâ”€â”€ .github/workflows/ci.yml   # Pipeline CI (lint, typecheck, test, benchmark, build, Gitleaks)
â”œâ”€â”€ docs/
â”‚   â”œâ”€â”€ apresentacao/          # Slides .pptx (10 slides)
â”‚   â”œâ”€â”€ manual/                # Manual em Markdown e PDF
â”‚   â””â”€â”€ tcc/                   # Monografia acadÃªmica ABNT (.docx)
â”œâ”€â”€ public/                    # AplicaÃ§Ã£o web client-side (HTML5 Canvas + WCAG 2.1 AA)
â”œâ”€â”€ scripts/                   # Scripts de benchmark e geraÃ§Ã£o de PDF/DOCX/PPTX
â”œâ”€â”€ src/sim/                   # Motor de filas (FIFO/LLQ+CBWFQ), PRNG e Dijkstra/Failover
â””â”€â”€ tests/                     # Testes automatizados Vitest
```

---

## LicenÃ§a

DistribuÃ­do sob a licenÃ§a **Apache-2.0**. Consulte o arquivo [`LICENSE`](LICENSE) para mais detalhes.

Copyright Â© 2026 **Ana Beatriz Moreira Peixoto** â€” IFBA Campus Santo AntÃ´nio de Jesus.
