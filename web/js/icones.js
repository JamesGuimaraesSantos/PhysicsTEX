// Ícones da interface (traço, 24×24, cor do texto) e ícones de arquivo (16×16, coloridos por tipo).

const ui = {
  revisao: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4.5"/><path d="M14 3v5h5v3"/><path d="M8.5 12.5h5M8.5 16h3"/><path d="m14 21 .6-2.9 5.3-5.3a1.6 1.6 0 0 1 2.3 2.3l-5.3 5.3z"/>',
  caneta: '<path d="M4 20l1.2-4.3L16.4 4.5a2.1 2.1 0 0 1 3.1 3.1L8.3 18.8z"/><path d="m14.6 6.3 3.1 3.1"/>',
  marcaTexto: '<path d="m14.5 3.5 6 6-8.8 8.8H5.7v-6z"/><path d="m10.8 7.2 6 6"/><path d="M3 21.5h9"/>',
  texto: '<path d="M5 7V4.5h14V7"/><path d="M12 4.5v15M9 19.5h6"/>',
  nota: '<path d="M5 3.5h14A1.5 1.5 0 0 1 20.5 5v10.5l-5 5H5A1.5 1.5 0 0 1 3.5 19V5A1.5 1.5 0 0 1 5 3.5z"/><path d="M15.5 20.5v-3.5a1.5 1.5 0 0 1 1.5-1.5h3.5M7.5 8.5h9M7.5 12h6"/>',
  borracha: '<path d="m7.5 20.5-3.8-3.8a2 2 0 0 1 0-2.8L13.6 4a2 2 0 0 1 2.8 0l4 4a2 2 0 0 1 0 2.8L10.7 20.5z"/><path d="m9 9.2 6 6M7.5 20.5H20"/>',
  desfazer: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  clicavel: '<path d="m9.5 9.5 5 11.5 1.8-5 5-1.8z"/><path d="M7 2.5 7.8 5.4M5.4 7.8 2.5 7M13.4 3.6l-2 2M6 12l-2 2"/>',
  salvar: '<path d="M5.5 3.5h10l4 4V19a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19V5a1.5 1.5 0 0 1 1-1.5z"/><path d="M8 3.5v4.5h7V3.5M8 20.5V14h8v6.5"/>',
  maisOpcoes: '<circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>',
  inicio: '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V19a1 1 0 0 0 1 1h4v-5.5h3V20h4a1 1 0 0 0 1-1V9.5"/>',
  duasPaginas: '<rect x="2.5" y="4.5" width="8.5" height="15" rx="1.5"/><rect x="13" y="4.5" width="8.5" height="15" rx="1.5"/><path d="M5 9h3.5M5 12h3.5M15.5 9H19M15.5 12H19"/>',
  painel: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9.5 4v16M5.5 8.5h1.5M5.5 11.5h1.5"/>',
  sigma: '<path d="M18 5.5V4H6l6.5 8L6 20h12v-1.5"/>',
  recuo: '<path d="M4 6h16M10 10h10M10 14h10M4 18h16M4 9.5l3 2.5-3 2.5"/>',
  arquivos: '<path d="M14.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7.5z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>',
  busca: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  problemas: '<path d="M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4M12 17h.01"/>',
  projetos: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/>',
  config: '<path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.7l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.7v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  compilar: '<path d="M7 4.5v15l12.5-7.5z"/>',
  ok: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  fechar: '<path d="M7 7l10 10M17 7 7 17"/>',
  parar: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  novoArquivo: '<path d="M14.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7.5z"/><path d="M14 3v5h5M12 11.5v6M9 14.5h6"/>',
  novaPasta: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10.5v6M9 13.5h6"/>',
  atualizar: '<path d="M20 11.5A8 8 0 0 0 5.6 7M4 4v4h4M4 12.5A8 8 0 0 0 18.4 17M20 20v-4h-4"/>',
  recolher: '<path d="m7 8 5 5 5-5M7 14l5 5 5-5" transform="rotate(180 12 12)"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  menos: '<path d="M5 12h14"/>',
  lado: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  soCodigo: '<path d="m9 8-4 4 4 4M15 8l4 4-4 4"/>',
  soPdf: '<path d="M14.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7.5z"/><path d="M14 3v5h5"/>',
  lua: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  largura: '<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>',
  pagina: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M9.5 8h5M9.5 12h5"/>',
  minimizar: '<path d="M6 12h12"/>',
  maximizar: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  restaurar: '<rect x="5" y="8.5" width="10.5" height="10.5" rx="1.5"/><path d="M8.5 5.5h8.5a1.5 1.5 0 0 1 1.5 1.5v8.5"/>',
  setaDir: '<path d="m9 6 6 6-6 6"/>',
  setaEsq: '<path d="m15 6-6 6 6 6"/>',
  quebra: '<path d="M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M4 18h5M15 16l-2 2 2 2"/>',
  setaBaixo: '<path d="m6 9 6 6 6-6"/>',
  pastaAbrir: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  lixeira: '<path d="M4 7h16M10 11v6M14 11v6M5.5 7l1 12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2l1-12M9 7V4.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1V7"/>',
  lapis: '<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"/>',
  copiar: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  externo: '<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  estrela: '<path d="m12 3.5 2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8-4.2-4.1 5.9-.9z"/>',
  erro: '<circle cx="12" cy="12" r="8.5"/><path d="m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6"/>',
  aviso: '<path d="M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8h.01"/>',
  caixa: '<rect x="4" y="7" width="16" height="10" rx="1.5"/><path d="M20 12h2M2 12h2"/>',
  sincronizar: '<path d="M4 12h12M12 7l5 5-5 5M20 5v14"/>',
  baixar: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  registro: '<path d="M5 4h14v16H5z"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4"/>',
  maiusculas: '<path d="M3 18 7.5 6 12 18M4.5 14h6M15 18v-6.5a2.5 2.5 0 0 1 5 0V18M15 14.5h5"/>',
  palavra: '<path d="M4 17v3h16v-3M6 14 8.5 6 11 14M6.8 11.5h3.4M14 6v8m0-3.5a2.3 2.3 0 1 1 0 3.5"/>',
  regex: '<path d="M17 4v8M13.5 6l7 4M20.5 6l-7 4"/><rect x="4" y="15" width="5" height="5" rx="1"/>',
  tela: '<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/>',
  inverter: '<path d="M7 7h13M16 3l4 4-4 4M17 17H4M8 13l-4 4 4 4"/>',
  teclado: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M7.5 14h9"/>',
  github: '<path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>',
  assistente: '<path d="M11 3.5c.6 4.6 2.2 6.2 6.8 6.8-4.6.6-6.2 2.2-6.8 6.8-.6-4.6-2.2-6.2-6.8-6.8 4.6-.6 6.2-2.2 6.8-6.8z"/><path d="M18.5 15c.3 2 1 2.7 3 3-2 .3-2.7 1-3 3-.3-2-1-2.7-3-3 2-.3 2.7-1 3-3z"/>',
  enviar: '<path d="M12 19.5v-15M5.5 11 12 4.5l6.5 6.5"/>',
  imagem: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17.5 5-5 4 4 2.5-2.5 4.5 4.5"/>',
  tabela: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 10h17M3.5 14.5h17M10 5v14"/>',
  estrutura: '<path d="M4 5.5h16M9 10.5h11M9 15.5h11M13 20h7"/><path d="M5 8v9.5M5 10.5h2M5 15.5h2"/>',
  // agentes de IA (desenhos genéricos, sem marca): Claude = a faísca do ✦; Antigravity = órbita; Codex = terminal
  agClaude: '<path d="M11 3.5c.6 4.6 2.2 6.2 6.8 6.8-4.6.6-6.2 2.2-6.8 6.8-.6-4.6-2.2-6.2-6.8-6.8 4.6-.6 6.2-2.2 6.8-6.8z"/><path d="M18.5 15c.3 2 1 2.7 3 3-2 .3-2.7 1-3 3-.3-2-1-2.7-3-3 2-.3 2.7-1 3-3z"/>',
  agAgy: '<circle cx="12" cy="12" r="3.1"/><ellipse cx="12" cy="12" rx="9.2" ry="3.9" transform="rotate(-28 12 12)"/><circle cx="19.6" cy="7.4" r="1.15" fill="currentColor" stroke="none"/>',
  agCodex: '<rect x="3" y="4.5" width="18" height="15" rx="3.2"/><path d="m7.5 9.8 3.1 2.6-3.1 2.6M12.6 15.3h4"/>',
  nuvem: '<path d="M7.2 19h10.3a4.2 4.2 0 0 0 .7-8.35 6.2 6.2 0 0 0-11.9-1.2A4.8 4.8 0 0 0 7.2 19z"/>',
  enviarNuvem: '<path d="M7.2 19h10.3a4.2 4.2 0 0 0 .7-8.35 6.2 6.2 0 0 0-11.9-1.2A4.8 4.8 0 0 0 7.2 19z"/><path d="M12 16.5v-6M9.5 13l2.5-2.5 2.5 2.5"/>',
  trazerNuvem: '<path d="M7.2 19h10.3a4.2 4.2 0 0 0 .7-8.35 6.2 6.2 0 0 0-11.9-1.2A4.8 4.8 0 0 0 7.2 19z"/><path d="M12 10.5v6M9.5 14l2.5 2.5 2.5-2.5"/>',
  relogio: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  pdfVoltar: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M20 12H9M14 7l-5 5 5 5"/>',
  // serviços da nuvem (desenhos genéricos, sem logotipo): disco (Google Drive), caixa aberta (Dropbox)
  svDrive: '<path d="M4 14 7.2 5.5h9.6L20 14"/><rect x="3.5" y="14" width="17" height="5.5" rx="1.6"/><path d="M16.5 16.75h.01M13.5 16.75h.01"/>',
  svCaixa: '<path d="M4 9.2 12 12.6l8-3.4M4 9.2v8.3l8 3.5 8-3.5V9.2M4 9.2 8.4 6l3.6 1.9L15.6 6 20 9.2M12 12.6V21"/>',
  // modo leitura: livro aberto (Ler um PDF), balão de pergunta, ferramenta '?' direta, tradução e dicionário
  lerPdf: '<path d="M12 6.5C10 5 7.5 4.5 3.5 4.5v13c4 0 6.5.5 8.5 2 2-1.5 4.5-2 8.5-2v-13c-4 0-6.5.5-8.5 2z"/><path d="M12 6.5v13"/>',
  pergunta: '<path d="M4.5 5.5A1.5 1.5 0 0 1 6 4h12a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 18 16h-7l-4.5 4v-4H6a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M10 8.3a2.1 2.1 0 1 1 2.7 2c-.5.2-.7.6-.7 1.1v.3M12 13.8v.1"/>',
  interrogacao: '<circle cx="12" cy="12" r="9"/><path d="M9.4 9.3a2.7 2.7 0 1 1 3.7 2.5c-.7.3-1.1.8-1.1 1.5v.5"/><circle cx="12" cy="16.8" r=".7" fill="currentColor" stroke="none"/>',
  traducao: '<path d="M4 6h9M8.5 4v2M5.5 6c.7 3.2 2.5 5.8 5.5 7.5M11 6c-.8 2.8-2.6 5.2-5.5 7"/><path d="m13 19 3.5-9 3.5 9M14.3 16h4.4"/>',
  dicionario: '<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v17.5H7.5A2.5 2.5 0 0 0 5 22z"/><path d="M5 19.5A2.5 2.5 0 0 1 7.5 17H19"/><path d="M9 7.5h6M9 11h4.5"/>',
  cartaoRevisao: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5" stroke-dasharray="3.2 2.2"/><path d="M8 10h8M8 14h5"/>',
  cartoesAba: '<rect x="3" y="6.5" width="15" height="12" rx="2.2"/><path d="M6.5 6.5V5a2 2 0 0 1 2-2H19a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-1"/><path d="M6.5 11.2h8M6.5 14.5h5"/>',
};

export function icone(nome, classe = '') {
  return `<svg class="ic ${classe}" viewBox="0 0 24 24" aria-hidden="true">${ui[nome] || ''}</svg>`;
}

// ---------------------------------------------------------------- arquivos
const doc = (cor, glifo = '') =>
  `<path d="M3.5 1.5h6l3 3v10h-9z" fill="${cor}" fill-opacity=".14" stroke="${cor}" stroke-width="1.1" stroke-linejoin="round"/>` +
  `<path d="M9.5 1.5v3h3" fill="none" stroke="${cor}" stroke-width="1.1" stroke-linejoin="round"/>${glifo}`;

const linhas = (cor) => `<path d="M5.5 8h5M5.5 10.5h5M5.5 13h3" stroke="${cor}" stroke-width="1.1" stroke-linecap="round"/>`;

const tipos = {
  tex: (c) => doc(c, `<path d="M5.2 7.6h5.6M8 7.6v5.4" stroke="${c}" stroke-width="1.7" stroke-linecap="round"/>`),
  bib: (c) => `<path d="M3 3a1.5 1.5 0 0 1 1.5-1.5h8v10h-8A1.5 1.5 0 0 0 3 13z" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-width="1.1" stroke-linejoin="round"/>` +
    `<path d="M3 13a1.5 1.5 0 0 0 1.5 1.5h8v-3" fill="none" stroke="${c}" stroke-width="1.1" stroke-linejoin="round"/><path d="M6 1.8v5l1.4-1 1.4 1v-5" fill="${c}"/>`,
  pacote: (c) => `<path d="M8 1.5l5.5 3v7L8 14.5l-5.5-3v-7z" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-width="1.1" stroke-linejoin="round"/>` +
    `<path d="M2.7 4.6 8 7.6l5.3-3M8 7.6v6.7" fill="none" stroke="${c}" stroke-width="1.1" stroke-linejoin="round"/>`,
  engrenagem: (c) => `<circle cx="8" cy="8" r="4.7" fill="none" stroke="${c}" stroke-width="2.3" stroke-dasharray="1.9 1.4"/><circle cx="8" cy="8" r="3.3" fill="${c}" fill-opacity=".18" stroke="${c}" stroke-width="1.1"/>`,
  pdf: (c) => doc(c, `<rect x="2" y="8.2" width="9.3" height="4.3" rx="1" fill="${c}"/><path d="M3.6 11.2v-1.8h.9a.6.6 0 0 1 0 1.2h-.9M6.3 9.4v2.2h.6a1 1 0 0 0 0-2.2zM9.1 11.6V9.4h1.2M9.1 10.5h.9" fill="none" stroke="#fff" stroke-width=".75"/>`),
  imagem: (c) => `<rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-width="1.1"/>` +
    `<circle cx="5.4" cy="6.2" r="1.3" fill="${c}"/><path d="M2 12.2 6 8.4l2.8 2.6 2-1.8 3.4 3" fill="none" stroke="${c}" stroke-width="1.1" stroke-linejoin="round"/>`,
  nos: (c) => `<path d="M4 4.5 12 7.5 5 12.5" fill="none" stroke="${c}" stroke-width="1.1"/><circle cx="4" cy="4.5" r="2.2" fill="${c}"/><circle cx="12" cy="7.5" r="2.2" fill="${c}" fill-opacity=".55"/><circle cx="5" cy="12.5" r="2.2" fill="${c}"/>`,
  texto: (c) => doc(c, linhas(c)),
  markdown: (c) => `<rect x="1" y="3.5" width="14" height="9" rx="2" fill="${c}" fill-opacity=".14" stroke="${c}" stroke-width="1.1"/><path d="M3.5 10.2V6l1.8 2 1.8-2v4.2M10.8 6v4.2M9.3 8.8l1.5 1.5 1.5-1.5" fill="none" stroke="${c}" stroke-width="1.1" stroke-linejoin="round" stroke-linecap="round"/>`,
  codigo: (c) => `<path d="M5.5 4.2 1.8 8l3.7 3.8M10.5 4.2 14.2 8l-3.7 3.8" fill="none" stroke="${c}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  terminal: (c) => `<rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="${c}" fill-opacity=".14" stroke="${c}" stroke-width="1.1"/><path d="m4.2 6 2.2 2-2.2 2M8 10.5h3.5" fill="none" stroke="${c}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  chaves: (c) => `<path d="M6 2.5H5a1.5 1.5 0 0 0-1.5 1.5v2.3c0 .9-.7 1.7-1.5 1.7.8 0 1.5.8 1.5 1.7V12A1.5 1.5 0 0 0 5 13.5h1M10 2.5h1A1.5 1.5 0 0 1 12.5 4v2.3c0 .9.7 1.7 1.5 1.7-.8 0-1.5.8-1.5 1.7V12a1.5 1.5 0 0 1-1.5 1.5h-1" fill="none" stroke="${c}" stroke-width="1.3" stroke-linecap="round"/>`,
  tabela: (c) => `<rect x="1.5" y="2.5" width="13" height="11" rx="1.5" fill="${c}" fill-opacity=".14" stroke="${c}" stroke-width="1.1"/><path d="M1.5 6h13M1.5 9.5h13M6 2.5v11" stroke="${c}" stroke-width="1.1"/>`,
  git: (c) => `<path d="M8 1.2 14.8 8 8 14.8 1.2 8z" fill="${c}" fill-opacity=".9"/><path d="M6.2 5.2v5.6M6.2 6.5 9.8 8.6" stroke="#fff" stroke-width="1" fill="none"/><circle cx="6.2" cy="10.8" r=".9" fill="#fff"/><circle cx="9.8" cy="8.6" r=".9" fill="#fff"/><circle cx="6.2" cy="5.2" r=".9" fill="#fff"/>`,
  registro: (c) => doc(c, linhas(c)),
  generico: (c) => doc(c),
};

const EXT = {
  tex: ['tex', 'var(--ic-tex)'], ltx: ['tex', 'var(--ic-tex)'], dtx: ['tex', 'var(--ic-tex)'],
  bib: ['bib', 'var(--ic-bib)'],
  sty: ['pacote', 'var(--ic-sty)'], cls: ['pacote', 'var(--ic-cls)'],
  bst: ['engrenagem', 'var(--ic-cfg)'], bbx: ['engrenagem', 'var(--ic-cfg)'], cbx: ['engrenagem', 'var(--ic-cfg)'],
  latexmkrc: ['engrenagem', 'var(--ic-cfg)'], cfg: ['engrenagem', 'var(--ic-cfg)'], def: ['engrenagem', 'var(--ic-cfg)'],
  pdf: ['pdf', 'var(--ic-pdf)'], eps: ['imagem', 'var(--ic-img)'], ps: ['imagem', 'var(--ic-img)'],
  png: ['imagem', 'var(--ic-img)'], jpg: ['imagem', 'var(--ic-img)'], jpeg: ['imagem', 'var(--ic-img)'],
  gif: ['imagem', 'var(--ic-img)'], svg: ['imagem', 'var(--ic-img)'], webp: ['imagem', 'var(--ic-img)'], bmp: ['imagem', 'var(--ic-img)'],
  tikz: ['nos', 'var(--ic-tikz)'], pgf: ['nos', 'var(--ic-tikz)'],
  md: ['markdown', 'var(--ic-md)'], txt: ['texto', 'var(--ic-txt)'],
  py: ['codigo', 'var(--ic-py)'], js: ['codigo', 'var(--ic-js)'], lua: ['codigo', 'var(--ic-lua)'],
  sh: ['terminal', 'var(--ic-sh)'],
  json: ['chaves', 'var(--ic-json)'], yaml: ['chaves', 'var(--ic-json)'], yml: ['chaves', 'var(--ic-json)'], toml: ['chaves', 'var(--ic-json)'],
  csv: ['tabela', 'var(--ic-csv)'], dat: ['tabela', 'var(--ic-csv)'], tsv: ['tabela', 'var(--ic-csv)'],
  log: ['registro', 'var(--ic-log)'], aux: ['registro', 'var(--ic-log)'], out: ['registro', 'var(--ic-log)'], toc: ['registro', 'var(--ic-log)'],
  gitignore: ['git', 'var(--ic-git)'], gitattributes: ['git', 'var(--ic-git)'], gitkeep: ['git', 'var(--ic-git)'],
};

export function tipoArquivo(nome) {
  const n = nome.toLowerCase();
  const ext = n.includes('.') ? n.slice(n.lastIndexOf('.') + 1) : n;
  return EXT[ext] ? EXT[ext][0] : 'generico';
}

export function iconeArquivo(nome, principal = false) {
  const n = nome.toLowerCase();
  const ext = n.includes('.') ? n.slice(n.lastIndexOf('.') + 1) : n;
  const [tipo, cor] = EXT[ext] || ['generico', 'var(--ic-txt)'];
  let svg = tipos[tipo](cor);
  if (principal) svg += '<circle cx="12.6" cy="12.6" r="3.4" fill="var(--fundo-2)"/><path d="m12.6 10.1.8 1.6 1.7.2-1.3 1.2.4 1.7-1.6-.9-1.6.9.4-1.7-1.3-1.2 1.7-.2z" fill="var(--ic-principal)"/>';
  return `<svg class="ic-arq" viewBox="0 0 16 16" aria-hidden="true">${svg}</svg>`;
}

// ---------------------------------------------------------------- pastas
const PASTAS = [
  [/^(imagens|imagem|figuras|figs?|images?|img|graficos|gráficos|pictures)$/, 'var(--ic-img)', 'img'],
  [/^(capitulos|capítulos|chapters?|secoes|seções|sections?|partes?|cap\d*)$/, 'var(--ic-tex)', 'linhas'],
  [/^(configuracoes|configurações|config|configs?|settings|preambulo|preâmbulo|estilos?|styles?)$/, 'var(--ic-cfg)', 'eng'],
  [/^(referencias|referências|bibliografia|bib|biblio|references)$/, 'var(--ic-bib)', 'livro'],
  [/^(apendices|apêndices|apendice|appendix|appendices|anexos?)$/, 'var(--ic-sty)', 'linhas'],
  [/^(ferramentas|tools|scripts|bin)$/, 'var(--ic-py)', 'codigo'],
  [/^(scans?|digitalizacoes|rascunhos|notas|drafts?)$/, 'var(--ic-cls)', 'linhas'],
  [/^\.git(hub)?$/, 'var(--ic-git)', null],
];

const glifosPasta = {
  img: '<circle cx="7" cy="9.3" r="1" fill="#fff" fill-opacity=".9"/><path d="m5.3 12.3 2.6-2 1.6 1.2 1.4-1 1.8 1.8" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width=".9"/>',
  linhas: '<path d="M5.5 9h5M5.5 11.3h3.5" stroke="#fff" stroke-opacity=".9" stroke-width="1" stroke-linecap="round"/>',
  eng: '<circle cx="8" cy="10" r="2" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="1.3" stroke-dasharray="1 .8"/>',
  livro: '<path d="M6 8.3h3.5a1 1 0 0 1 1 1v3H7a1 1 0 0 1-1-1z" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width=".9"/>',
  codigo: '<path d="M6.6 8.6 5.2 10.2l1.4 1.6M9.4 8.6l1.4 1.6-1.4 1.6" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width=".9" stroke-linecap="round"/>',
};

export function iconePasta(nome, aberta) {
  const n = nome.toLowerCase();
  let cor = 'var(--ic-pasta)', glifo = null;
  for (const [rx, c, g] of PASTAS) if (rx.test(n)) { cor = c; glifo = g; break; }
  const corpo = aberta
    ? `<path d="M1.5 4a1.5 1.5 0 0 1 1.5-1.5h3l1.6 1.7h4.9A1.5 1.5 0 0 1 14 5.7V7H4.3L1.5 12.8z" fill="${cor}" fill-opacity=".55"/><path d="M3.9 7.3H15l-2.3 6.2H1.6z" fill="${cor}"/>`
    : `<path d="M1.5 4a1.5 1.5 0 0 1 1.5-1.5h3l1.6 1.7H13a1.5 1.5 0 0 1 1.5 1.5v6.8A1.5 1.5 0 0 1 13 14H3a1.5 1.5 0 0 1-1.5-1.5z" fill="${cor}"/><path d="M1.5 6h13" stroke="#000" stroke-opacity=".12"/>`;
  return `<svg class="ic-arq" viewBox="0 0 16 16" aria-hidden="true">${corpo}${glifo && !aberta ? glifosPasta[glifo] : ''}</svg>`;
}

// Logotipo: o gato de Schrödinger (metade vivo, metade fantasma) numa caixa |ψ⟩. O mesmo desenho é o ícone do app.
export const LOGO = '<img class="logo" src="img/icone.svg" alt="" draggable="false">';
