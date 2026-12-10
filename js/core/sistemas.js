// ÚNICO LUGAR PARA ADICIONAR OU EDITAR SISTEMAS
export const SISTEMAS = [
  {
    nome: "Ordem Paranormal",
    imagem: "./assets/img/ordem.jpg",
    descricao: "Investigação paranormal, horror e combate contra criaturas do Outro Lado."
  },
  {
    nome: "Cyberpunk RED",
    imagem: "./assets/img/cyberpunk.jpg",
    descricao: "Ação urbana distópica, implantes cibernéticos e sobrevivência em Night City."
  },
  {
    nome: "Mörk Borg",
    imagem: "./assets/img/morkborg.jpg",
    descricao: "Fantasia sombria apocalíptica, brutal, rápida e com estética doom metal."
  },
  {
    nome: "Fallout RPG",
    imagem: "./assets/img/fallout.jpg",
    descricao: "Exploração, radiação e sobrevivência nos Ermos pós-apocalípticos."
  },
  {
    nome: "Avatar Legends",
    imagem: "./assets/img/avatar.jpg",
    descricao: "Aventuras narrativas focadas em equilíbrio, dobra elemental e drama."
  },
  {
    nome: "D&D 5e",
    imagem: "./assets/img/dnd.jpg",
    descricao: "Fantasia medieval clássica com exploração de masmorras, magia e combates táticos."
  },
  {
    nome: "Picadeiro",
    imagem: "./assets/img/picadeiro.jpg",
    descricao: "Espetáculo, mistério e tensão sob as lonas de um circo nada comum."
  },
  {
    nome: "Warped",
    imagem: "./assets/img/warped.jpg",
    descricao: "Realidades distorcidas, anomalias e escolhas de alto risco."
  },
  {
    nome: "Malditos Goblins",
    imagem: "./assets/img/malditos.jpg",
    descricao: "Caos, humor e missões absurdas na pele de goblins descartáveis que quase nunca voltam inteiros."
  }
];

// Função auxiliar para buscar um sistema pelo nome (ignora maiúsculas/minúsculas)
export function buscarSistema(nome) {
  if (!nome) return null;
  const alvo = nome.trim().toLowerCase();
  return SISTEMAS.find((s) => s.nome.toLowerCase() === alvo) || null;
}