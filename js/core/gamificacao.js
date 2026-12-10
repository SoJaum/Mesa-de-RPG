export const META_SESSAO_GRATIS = 5;

export const BADGES = {
  primeira_aventura: {
    id: "primeira_aventura",
    nome: "Primeira Aventura",
    desc: "Jogou sua primeira sessão na mesa.",
    icone: "🎲"
  },
  fiel_da_taverna: {
    id: "fiel_da_taverna",
    nome: "Fiel da Taverna",
    desc: "Completou 5 sessões e ganhou 1 sessão grátis.",
    icone: "🍺"
  },
  lenda_viva: {
    id: "lenda_viva",
    nome: "Lenda Viva",
    desc: "Completou 10 sessões.",
    icone: "👑"
  }
};

export function calcularNovasBadges(sessoesJogadas, badgesAtuais = []) {
  const conjunto = new Set(badgesAtuais);

  if (sessoesJogadas >= 1) conjunto.add("primeira_aventura");
  if (sessoesJogadas >= 5) conjunto.add("fiel_da_taverna");
  if (sessoesJogadas >= 10) conjunto.add("lenda_viva");

  return Array.from(conjunto);
}