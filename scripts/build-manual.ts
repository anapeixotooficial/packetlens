import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { marked } from 'marked';

const rootDir = process.cwd();
const mdPath = path.join(rootDir, 'docs', 'manual', 'manual.md');
const pdfPath = path.join(rootDir, 'docs', 'manual', 'Manual-de-Uso.pdf');
const tmpHtmlPath = path.join(rootDir, 'docs', 'manual', 'manual.tmp.html');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

if (!fs.existsSync(edgePath)) {
  throw new Error(`Microsoft Edge not found at: ${edgePath}`);
}

const markdown = fs.readFileSync(mdPath, 'utf-8');
const bodyHtml = marked.parse(markdown) as string;

const fullHtml = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Manual de Uso — PacketLens</title>
  <style>
    @page {
      size: A4;
      margin: 22mm 20mm 22mm 20mm;
    }
    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      color: #0f172a;
      font-size: 11pt;
      line-height: 1.6;
    }
    .cover {
      page-break-after: always;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-height: 245mm;
      border: 2px solid #1e3a8a;
      border-radius: 10px;
      padding: 28mm 18mm;
      background: linear-gradient(160deg, #f8fafc 0%, #e0f2fe 100%);
    }
    .cover-top {
      font-size: 10.5pt;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: #1e3a8a;
      text-transform: uppercase;
    }
    .cover-title {
      font-size: 28pt;
      color: #0f172a;
      margin: 0 0 10px 0;
      line-height: 1.2;
    }
    .cover-sub {
      font-size: 13pt;
      color: #334155;
      margin: 0;
    }
    .cover-footer {
      border-top: 1px solid #94a3b8;
      padding-top: 12px;
      font-size: 10pt;
      color: #334155;
    }
    h1 {
      color: #1e3a8a;
      border-bottom: 2px solid #1e3a8a;
      padding-bottom: 6px;
      font-size: 18pt;
      margin-top: 0;
    }
    h2 {
      color: #0f172a;
      border-left: 4px solid #0284c7;
      padding-left: 10px;
      font-size: 14pt;
      margin-top: 22px;
      page-break-after: avoid;
    }
    h3 {
      color: #1e3a8a;
      font-size: 11.5pt;
      margin-top: 16px;
      page-break-after: avoid;
    }
    p, li {
      text-align: justify;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 14px 0;
      font-size: 10pt;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 8px 10px;
      text-align: left;
    }
    th {
      background: #1e3a8a;
      color: #ffffff;
    }
    tr:nth-child(even) td {
      background: #f8fafc;
    }
    code {
      font-family: Consolas, monospace;
      background: #e2e8f0;
      padding: 1px 5px;
      border-radius: 4px;
      font-size: 9.5pt;
    }
    hr {
      border: none;
      border-top: 1px solid #cbd5e1;
      margin: 18px 0;
    }
  </style>
</head>
<body>
  <section class="cover">
    <div class="cover-top">
      IFBA — Campus Santo Antônio de Jesus • Documentação Técnica
    </div>
    <div>
      <h1 class="cover-title" style="border:none; color:#0f172a;">PacketLens</h1>
      <p class="cover-sub">
        Manual de Uso e Guia de Laboratório<br />
        Simulador Visual e Interativo de Roteamento (Dijkstra/Failover) e QoS (FIFO vs. LLQ + CBWFQ)
      </p>
    </div>
    <div class="cover-footer">
      <strong>Autora:</strong> Ana Beatriz Moreira Peixoto<br />
      <strong>Versão:</strong> 0.1.0 • <strong>Licença:</strong> Apache-2.0 • <strong>Ano:</strong> 2026
    </div>
  </section>
  <main>
    ${bodyHtml}
  </main>
</body>
</html>`;

fs.writeFileSync(tmpHtmlPath, fullHtml, 'utf-8');

try {
  execFileSync(
    edgePath,
    [
      '--headless',
      '--disable-gpu',
      '--no-pdf-header-footer',
      `--print-to-pdf=${pdfPath}`,
      pathToFileURL(tmpHtmlPath).href,
    ],
    { stdio: 'pipe' },
  );
} finally {
  if (fs.existsSync(tmpHtmlPath)) {
    fs.unlinkSync(tmpHtmlPath);
  }
}

const pdfBuf = fs.readFileSync(pdfPath);
const header = pdfBuf.subarray(0, 5).toString('ascii');
if (header !== '%PDF-') {
  throw new Error(`Invalid PDF header: ${header}`);
}

const pdfText = pdfBuf.toString('latin1');
const pageMatches = pdfText.match(/\/Type\s*\/Page\b/g) ?? [];
const pageCount = pageMatches.length;

console.log(`Generated ${pdfPath} (${pdfBuf.length} bytes, ${pageCount} pages, header=${header})`);
if (pageCount < 4) {
  throw new Error(`Expected at least 4 PDF pages, got ${pageCount}`);
}
