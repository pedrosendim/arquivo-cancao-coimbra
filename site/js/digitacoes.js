// As digitações habituais da guitarra de Coimbra e da viola, indicadas pelo fundador. Passam à frente das sugeridas
// automaticamente (site/js/acordes.js, posicoes). Ainda vazio: preenche-se à medida que o fundador as ensina.
//
// Chave: a forma como se toca, com os nomes de Coimbra (os nomes com que se toca), 'r|t' — r = 0 Dó … 11 Si; t = '' maior,
// 'm', '7', 'm7', 'maj7', 'dim', 'aug', 'sus4'; invertido, 'r|t/b' (b = nota do baixo).
// Valor: uma lista de posições, da preferida para as outras. Cada posição:
//   casas: por corda, da mais aguda (1.ª) para a mais grave (6.ª); 0 = solta, -1 = não se toca
//   dedos: (opcional) o dedo de cada corda, na mesma ordem: 1 indicador … 4 mindinho, 0 ou null = nenhum
// Exemplo (ilustrativo, não usado): 'viola': { '2|': [{ casas: [2, 3, 2, 0, -1, -1], dedos: [1, 3, 2, 0, 0, 0] }] }

export const DIGITACOES = {
  guitarra: {},
  viola: {},
};
