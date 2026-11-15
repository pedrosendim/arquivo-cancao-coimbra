// Muda o tom do som sem mudar a velocidade (página dos acordes, ficheiros de áudio de quem ouve). Dois leitores de uma
// memória circular, desfasados meia janela, leem com um atraso que varia continuamente: o som sai à razão pedida
// (2^(meios tons/12)); as janelas sin² dos dois somam sempre 1, por isso a passagem de um para o outro não se ouve.
class Tom extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'razao', defaultValue: 1, minValue: 0.5, maxValue: 2 }]; }

  constructor() {
    super();
    this.N = 8192; this.jan = 2400; this.w = 0; this.fase = 0;
    this.buf = [new Float32Array(this.N), new Float32Array(this.N)];
  }

  ler(b, pos) {
    const p = (pos % this.N + this.N) % this.N, i = Math.floor(p), f = p - i;
    return b[i] * (1 - f) + b[(i + 1) % this.N] * f;
  }

  process(entradas, saidas, parametros) {
    const ent = entradas[0], sai = saidas[0], r = parametros.razao[0];
    if (!ent || !ent.length) return true;
    for (let i = 0; i < ent[0].length; i++) {
      for (let c = 0; c < 2; c++) this.buf[c][this.w] = (ent[c] || ent[0])[i];
      this.fase = ((this.fase + 1 - r) % this.jan + this.jan) % this.jan;
      const d1 = this.fase, d2 = (this.fase + this.jan / 2) % this.jan;
      const g1 = Math.sin(Math.PI * d1 / this.jan) ** 2, g2 = Math.sin(Math.PI * d2 / this.jan) ** 2;
      for (let c = 0; c < sai.length; c++) {
        const b = this.buf[c % 2];
        sai[c][i] = g1 * this.ler(b, this.w - d1) + g2 * this.ler(b, this.w - d2);
      }
      this.w = (this.w + 1) % this.N;
    }
    return true;
  }
}
registerProcessor('tom', Tom);
