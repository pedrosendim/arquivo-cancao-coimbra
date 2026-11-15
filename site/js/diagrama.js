// Diagrama de um acorde, ao alto, como nos livros de cifras: as cordas na vertical (a mais grave à esquerda), as casas na
// horizontal, a pestana do braço grossa em cima (ou o número da primeira casa, quando o desenho começa mais acima), os
// cordas duplas na guitarra de Coimbra (seis ordens de duas), dedos como pontos (com o número do dedo, quando se sabe), uma barra quando um dedo prende várias cordas, e por baixo
// × (não se toca), ● (a corda do baixo) e ○ (soa). Com capotraste, desenha-se a forma (as casas contam a partir dele).
// Cores por currentColor: serve no tema claro e no escuro.

/** pos = { trastes: [por corda, da mais aguda para a mais grave; -1 = não se toca], capo, dedos? }. Devolve o SVG. */
export function diagramaAcorde(pos, { titulo = '', duplas = false } = {}) {
  const W = 120, H = 150, X0 = 22, X1 = 104, Y0 = 26, CASAS = 4, DY = 24;
  if (!pos) return `<svg class="diagrama diagrama-vazio" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sem acorde"></svg>`; // vazio: o nome por cima já mostra «—»
  const capo = pos.capo || 0, n = pos.trastes.length, DX = (X1 - X0) / (n - 1);
  // da corda mais grave (esquerda) para a mais aguda (direita)
  const casas = [...pos.trastes].reverse().map((f) => (f < 0 ? -1 : f - capo)), dedos = pos.dedos ? [...pos.dedos].reverse() : null;
  const premidas = casas.filter((f) => f > 0), max = premidas.length ? Math.max(...premidas) : 0, min = premidas.length ? Math.min(...premidas) : 0;
  const base = max <= CASAS ? 1 : min, x = (k) => X0 + k * DX, y = (f) => Y0 + (f - base + 0.5) * DY;
  let s = '';
  // duplas: as ordens da guitarra de Coimbra (duas cordas cada), desenhadas como um par de linhas finas
  for (let k = 0; k < n; k++) {
    for (const d of duplas ? [-1.7, 1.7] : [0]) s += `<line x1="${x(k) + d}" y1="${Y0}" x2="${x(k) + d}" y2="${Y0 + CASAS * DY}" stroke="currentColor" stroke-width="${duplas ? 0.9 : 1.2}"/>`;
  }
  for (let f = 0; f <= CASAS; f++) s += `<line x1="${X0}" y1="${Y0 + f * DY}" x2="${X1}" y2="${Y0 + f * DY}" stroke="currentColor" stroke-width="1.2"/>`;
  if (base === 1) s += `<rect x="${X0 - 1}" y="${Y0 - 5}" width="${X1 - X0 + 2}" height="5" fill="currentColor"/>`;
  else s += `<text x="${X0 - 9}" y="${Y0 + DY / 2 + 4}" font-size="11" text-anchor="end" fill="currentColor">${base}</text>`;
  // a barra: o dedo da casa mais baixa prende todas as cordas entre a primeira e a última que a usam
  const naMin = casas.map((f, k) => (f === min && min > 0 ? k : -1)).filter((k) => k >= 0);
  let barra = null;
  if (naMin.length >= 2) {
    const a = naMin[0], b = naMin[naMin.length - 1];
    if (b - a >= 2 && casas.slice(a, b + 1).every((f) => f >= min)) barra = [a, b];
  }
  if (barra) s += `<rect x="${x(barra[0]) - 7}" y="${y(min) - 7}" width="${x(barra[1]) - x(barra[0]) + 14}" height="14" rx="7" fill="currentColor"/>`;
  const baixo = casas.findIndex((f) => f >= 0);
  casas.forEach((f, k) => {
    if (f > 0 && !(barra && f === min && k > barra[0] && k < barra[1])) {
      s += `<circle cx="${x(k)}" cy="${y(f)}" r="8" fill="currentColor"/>`;
      if (dedos?.[k]) s += `<text x="${x(k)}" y="${y(f) + 3.8}" font-size="10.5" font-weight="700" text-anchor="middle" class="diagrama-dedo">${dedos[k]}</text>`;
    }
    const yb = Y0 + CASAS * DY + 15;
    if (f < 0) s += `<text x="${x(k)}" y="${yb + 4}" font-size="12" text-anchor="middle" fill="currentColor">×</text>`;
    else s += `<circle cx="${x(k)}" cy="${yb}" r="4" ${k === baixo ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.3"'}/>`;
  });
  return `<svg class="diagrama" viewBox="0 0 ${W} ${H}" role="img" aria-label="${titulo.replace(/"/g, '')}">${s}</svg>`;
}
