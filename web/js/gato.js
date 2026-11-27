// O gato do tutorial: de frente (falando) e de costas (apontando). Mesmo gato do ícone: malhado laranja,
// peito e focinho creme, olhos verdes. Desenhado em SVG para o braço poder girar até o botão explicado.
// viewBox 0 0 200 250; o ombro do braço que aponta fica em (128, 142).

// cada desenho tem ids próprios: dois gatos na página (o do cartão escondido e o do tutorial) não se atrapalham
let seq = 0;
const CONTORNO = '#5b2c12', CREME = '#fde7c6', LISTRA = '#c2652a', ROSA = '#f2a0ad';
export const OMBRO = [128, 142];

const defs = (n) => `<defs>
  <linearGradient id="tg-pelo-${n}" x1="0" y1="0" x2="0.3" y2="1">
    <stop offset="0" stop-color="#f7b56a"/><stop offset=".6" stop-color="#ee9a4c"/><stop offset="1" stop-color="#dc7f36"/>
  </linearGradient>
  <radialGradient id="tg-sombra-${n}" cx="0.5" cy="0.5" r="0.5">
    <stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#000" stop-opacity="0"/>
  </radialGradient>
</defs>`;

// forma com contorno: desenha a borda escura por baixo e o pelo por cima
const forma = (d, fill, w = 4) => `<path d="${d}" fill="${fill}" stroke="${CONTORNO}" stroke-width="${w}" stroke-linejoin="round"/>`;
const cauda = (d) => `<g class="tg-cauda"><path d="${d}" fill="none" stroke="${CONTORNO}" stroke-width="17" stroke-linecap="round"/>
  <path d="${d}" fill="none" stroke="#ec9748" stroke-width="11" stroke-linecap="round"/>
  <path d="${d}" fill="none" stroke="${LISTRA}" stroke-width="11" stroke-linecap="butt" stroke-dasharray="5 13" opacity=".75"/></g>`;
const CORPO = 'M58 234 C42 198 52 148 80 128 C92 120 108 120 120 128 C148 148 158 198 142 234 Z';
const CABECA = 'M100 34 C134 34 154 56 154 82 C154 108 130 124 100 124 C70 124 46 108 46 82 C46 56 66 34 100 34 Z';
const sombra = (n) => `<ellipse cx="100" cy="238" rx="72" ry="9" fill="url(#tg-sombra-${n})"/>`;

export function gatoFrente() {
  const n = ++seq, PELO = `url(#tg-pelo-${n})`;
  return `<svg class="tg tg-frente" viewBox="0 0 200 250" xmlns="http://www.w3.org/2000/svg">${defs(n)}${sombra(n)}
  ${cauda('M134 226 C172 230 190 208 184 182 C180 164 188 152 196 148')}
  <g class="tg-corpo">
    ${forma(CORPO, PELO)}
    <path d="M84 134 C90 152 93 172 100 190 C107 172 110 152 116 134 C106 128 94 128 84 134 Z" fill="${CREME}"/>
    <g fill="none" stroke="${LISTRA}" stroke-width="5" stroke-linecap="round" opacity=".8">
      <path d="M62 178 C68 182 72 188 72 196"/><path d="M60 200 C66 204 70 210 70 218"/>
      <path d="M138 178 C132 182 128 188 128 196"/><path d="M140 200 C134 204 130 210 130 218"/>
    </g>
    <rect x="73" y="160" width="24" height="76" rx="12" fill="${PELO}" stroke="${CONTORNO}" stroke-width="4"/>
    <rect x="103" y="160" width="24" height="76" rx="12" fill="${PELO}" stroke="${CONTORNO}" stroke-width="4"/>
    <ellipse cx="85" cy="234" rx="15" ry="8" fill="${CREME}" stroke="${CONTORNO}" stroke-width="3.5"/>
    <ellipse cx="115" cy="234" rx="15" ry="8" fill="${CREME}" stroke="${CONTORNO}" stroke-width="3.5"/>
    <path d="M80 231 L80 237 M90 231 L90 237 M110 231 L110 237 M120 231 L120 237" stroke="${CONTORNO}" stroke-width="2" stroke-linecap="round" opacity=".6"/>
  </g>
  <g class="tg-cabeca">
    ${forma('M54 74 L56 18 L96 44 Z', PELO)}${forma('M146 74 L144 18 L104 44 Z', PELO)}
    <path d="M62 62 L63 30 L87 46 Z" fill="${ROSA}"/><path d="M138 62 L137 30 L113 46 Z" fill="${ROSA}"/>
    ${forma(CABECA, PELO)}
    <g stroke="${LISTRA}" stroke-width="5" stroke-linecap="round" opacity=".85"><path d="M100 38 L100 54"/><path d="M86 41 L90 54"/><path d="M114 41 L110 54"/></g>
    <ellipse cx="68" cy="98" rx="9" ry="5" fill="${ROSA}" opacity=".45"/><ellipse cx="132" cy="98" rx="9" ry="5" fill="${ROSA}" opacity=".45"/>
    <g class="tg-olhos">
      <ellipse cx="80" cy="80" rx="10.5" ry="12.5" fill="#86e3a6" stroke="${CONTORNO}" stroke-width="3"/>
      <ellipse cx="120" cy="80" rx="10.5" ry="12.5" fill="#86e3a6" stroke="${CONTORNO}" stroke-width="3"/>
      <ellipse cx="81" cy="81" rx="3.4" ry="9" fill="#1d0e05"/><ellipse cx="119" cy="81" rx="3.4" ry="9" fill="#1d0e05"/>
      <circle cx="76.5" cy="75" r="3" fill="#fff"/><circle cx="116.5" cy="75" r="3" fill="#fff"/>
    </g>
    <ellipse cx="91" cy="104" rx="11" ry="9" fill="${CREME}"/><ellipse cx="109" cy="104" rx="11" ry="9" fill="${CREME}"/>
    <ellipse class="tg-boca" cx="100" cy="110" rx="5.5" ry="4.5" fill="#a8394a" stroke="${CONTORNO}" stroke-width="1.6"/>
    <path d="M94 95 L106 95 L100 101.5 Z" fill="#e9748f" stroke="${CONTORNO}" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M100 101.5 L100 105 M100 105 C97 109 92 109 90 106 M100 105 C103 109 108 109 110 106" fill="none" stroke="${CONTORNO}" stroke-width="2" stroke-linecap="round"/>
    <g stroke="#fff7ea" stroke-width="1.8" stroke-linecap="round" opacity=".95">
      <path d="M84 102 L52 95"/><path d="M84 106 L50 107"/><path d="M85 110 L54 119"/>
      <path d="M116 102 L148 95"/><path d="M116 106 L150 107"/><path d="M115 110 L146 119"/>
    </g>
  </g></svg>`;
}

export function gatoCostas() {
  const n = ++seq, PELO = `url(#tg-pelo-${n})`;
  return `<svg class="tg tg-costas" viewBox="0 0 200 250" xmlns="http://www.w3.org/2000/svg">${defs(n)}${sombra(n)}
  ${cauda('M66 226 C28 230 10 208 16 182 C20 164 12 152 4 148')}
  <g class="tg-corpo">
    ${forma(CORPO, PELO)}
    <g fill="none" stroke="${LISTRA}" stroke-width="5.5" stroke-linecap="round" opacity=".8">
      <path d="M100 128 L100 226"/>
      <path d="M74 150 C84 158 116 158 126 150"/><path d="M64 172 C80 182 120 182 136 172"/>
      <path d="M58 196 C76 206 124 206 142 196"/><path d="M56 218 C74 226 126 226 144 218"/>
    </g>
    <ellipse cx="76" cy="234" rx="17" ry="7.5" fill="${PELO}" stroke="${CONTORNO}" stroke-width="3.5"/>
    <ellipse cx="124" cy="234" rx="17" ry="7.5" fill="${PELO}" stroke="${CONTORNO}" stroke-width="3.5"/>
  </g>
  <g class="tg-cabeca">
    ${forma('M54 74 L56 18 L96 44 Z', PELO)}${forma('M146 74 L144 18 L104 44 Z', PELO)}
    <path d="M60 60 L61 30" stroke="#c97a3a" stroke-width="3" stroke-linecap="round"/><path d="M140 60 L139 30" stroke="#c97a3a" stroke-width="3" stroke-linecap="round"/>
    ${forma(CABECA, PELO)}
    <g fill="none" stroke="${LISTRA}" stroke-width="5" stroke-linecap="round" opacity=".85">
      <path d="M100 40 L100 70"/><path d="M84 44 C82 56 82 64 85 74"/><path d="M116 44 C118 56 118 64 115 74"/>
      <path d="M66 92 C78 100 122 100 134 92"/>
    </g>
  </g>
  <g class="tg-braco" style="transform-origin:${OMBRO[0]}px ${OMBRO[1]}px">
    <path d="M${OMBRO[0] - 4} ${OMBRO[1]} L${OMBRO[0] + 52} ${OMBRO[1]}" stroke="${CONTORNO}" stroke-width="25" stroke-linecap="round"/>
    <path d="M${OMBRO[0] - 4} ${OMBRO[1]} L${OMBRO[0] + 52} ${OMBRO[1]}" stroke="#ef9c4f" stroke-width="18" stroke-linecap="round"/>
    <path d="M${OMBRO[0] + 18} ${OMBRO[1] - 6} L${OMBRO[0] + 22} ${OMBRO[1] + 6} M${OMBRO[0] + 32} ${OMBRO[1] - 6} L${OMBRO[0] + 36} ${OMBRO[1] + 6}" stroke="${LISTRA}" stroke-width="4" stroke-linecap="round" opacity=".8"/>
    <circle cx="${OMBRO[0] + 60}" cy="${OMBRO[1]}" r="12.5" fill="${CREME}" stroke="${CONTORNO}" stroke-width="3.5"/>
    <path d="M${OMBRO[0] + 66} ${OMBRO[1] - 6} L${OMBRO[0] + 70} ${OMBRO[1] - 8} M${OMBRO[0] + 67} ${OMBRO[1]} L${OMBRO[0] + 72} ${OMBRO[1]} M${OMBRO[0] + 66} ${OMBRO[1] + 6} L${OMBRO[0] + 70} ${OMBRO[1] + 8}" stroke="${CONTORNO}" stroke-width="2" stroke-linecap="round" opacity=".6"/>
  </g></svg>`;
}
