import { formatarDataEvento } from "./eventos.js";
import { formatarMoeda } from "./ui.js";

const LARGURA = 1080;
const ALTURA = 1350;

function carregarImagemSegura(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function quebrarLinhas(ctx, texto, maxLargura, maxLinhas = 4) {
  if (!texto) return [];
  const palavras = texto.split(/\s+/);
  const linhas = [];
  let atual = "";

  for (const p of palavras) {
    const teste = atual ? `${atual} ${p}` : p;
    if (ctx.measureText(teste).width > maxLargura && atual) {
      linhas.push(atual);
      atual = p;
      if (linhas.length >= maxLinhas) break;
    } else {
      atual = teste;
    }
  }
  if (atual && linhas.length < maxLinhas) linhas.push(atual);
  if (linhas.length === maxLinhas && palavras.length > 0) {
    const ultima = linhas[maxLinhas - 1];
    if (ctx.measureText(ultima + "...").width <= maxLargura) {
      linhas[maxLinhas - 1] = ultima;
    }
  }
  return linhas;
}

function desenharFundoBase(ctx) {
  const grad = ctx.createLinearGradient(0, 0, 0, ALTURA);
  grad.addColorStop(0, "#1d141a");
  grad.addColorStop(0.45, "#121216");
  grad.addColorStop(1, "#0b0b0f");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, LARGURA, ALTURA);

  // Moldura sutil
  ctx.strokeStyle = "rgba(201, 59, 75, 0.35)";
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 36, LARGURA - 72, ALTURA - 72);
}

async function desenharSlideCapa(evento, mesas) {
  const canvas = document.createElement("canvas");
  canvas.width = LARGURA;
  canvas.height = ALTURA;
  const ctx = canvas.getContext("2d");

  desenharFundoBase(ctx);

  // Selo superior
  ctx.fillStyle = "rgba(201, 59, 75, 0.18)";
  ctx.fillRect(80, 90, 340, 48);
  ctx.strokeStyle = "#e04657";
  ctx.lineWidth = 2;
  ctx.strokeRect(80, 90, 340, 48);

  ctx.fillStyle = "#e04657";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText("✦ EVENTO DE RPG", 112, 122);

  // Título do Evento
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 66px sans-serif";
  const linhasTitulo = quebrarLinhas(ctx, evento.titulo || "Evento de RPG", LARGURA - 160, 2);
  let y = 220;
  linhasTitulo.forEach((l) => {
    ctx.fillText(l, 80, y);
    y += 76;
  });

  // Data, Horário e Local
  const dataFmt = formatarDataEvento(evento.data);
  const horario = `${evento.horaInicio || "14:00"}${evento.horaFim ? ` às ${evento.horaFim}` : ""}`;
  ctx.fillStyle = "#c9c9d6";
  ctx.font = "bold 30px sans-serif";
  ctx.fillText(`📅 ${dataFmt}  •  🕒 ${horario}`, 80, y + 18);
  y += 62;

  if (evento.local) {
    ctx.fillStyle = "#9e9eb3";
    ctx.font = "26px sans-serif";
    ctx.fillText(`📍 ${evento.local}`, 80, y + 10);
    y += 50;
  }

  // Linha divisória
  ctx.fillStyle = "#c93b4b";
  ctx.fillRect(80, y + 16, 160, 5);
  y += 68;

  // Cabeçalho do Line-up
  ctx.fillStyle = "#e04657";
  ctx.font = "bold 24px sans-serif";
  ctx.fillText(`MESAS CONFIRMADAS (${mesas.length})`, 80, y);
  y += 42;

  // Lista de aventuras
  const maxExibir = Math.min(mesas.length, 8);
  const alturaItem = maxExibir > 5 ? 86 : 104;

  for (let i = 0; i < maxExibir; i++) {
    const m = mesas[i];
    ctx.fillStyle = "#1c1c24";
    ctx.fillRect(80, y, LARGURA - 160, alturaItem - 14);
    ctx.fillStyle = "#c93b4b";
    ctx.fillRect(80, y, 8, alturaItem - 14);

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 28px sans-serif";
    const tituloCurto = m.nome.length > 42 ? m.nome.slice(0, 39) + "..." : m.nome;
    ctx.fillText(tituloCurto, 108, y + 36);

    ctx.fillStyle = "#9e9eb3";
    ctx.font = "22px sans-serif";
    const sub = `${m.sistema}  •  Mestre ${m.mestreNome || m.mestreId}  •  ${formatarMoeda(m.valor)}`;
    ctx.fillText(sub, 108, y + 66);

    y += alturaItem;
  }

  if (mesas.length > maxExibir) {
    ctx.fillStyle = "#9e9eb3";
    ctx.font = "italic 24px sans-serif";
    ctx.fillText(`+ ${mesas.length - maxExibir} outras aventuras nos próximos slides →`, 80, y + 20);
  }

  // Rodapé
  ctx.fillStyle = "#9e9eb3";
  ctx.font = "bold 24px sans-serif";
  ctx.fillText("Deslize para ver cada aventura →", 80, ALTURA - 76);

  return {
    nomeArquivo: `01-capa-${(evento.titulo || "evento").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`,
    titulo: "Slide 1 — Capa / Line-up",
    dataUrl: canvas.toDataURL("image/png")
  };
}

async function desenharSlideMesa(evento, mesa, indice) {
  const canvas = document.createElement("canvas");
  canvas.width = LARGURA;
  canvas.height = ALTURA;
  const ctx = canvas.getContext("2d");

  desenharFundoBase(ctx);

  // Imagem de capa no topo (metade superior)
  const img = await carregarImagemSegura(mesa.imagem);
  const alturaCapa = 580;

  if (img) {
    const proporcaoImg = img.width / img.height;
    const proporcaoBox = LARGURA / alturaCapa;
    let sx = 0, sy = 0, sw = img.width, sh = img.height;

    if (proporcaoImg > proporcaoBox) {
      sw = img.height * proporcaoBox;
      sx = (img.width - sw) / 2;
    } else {
      sh = img.width / proporcaoBox;
      sy = (img.height - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, LARGURA, alturaCapa);
  }

  // Degradê sobre a capa
  const gradCapa = ctx.createLinearGradient(0, 120, 0, alturaCapa);
  gradCapa.addColorStop(0, "rgba(18, 18, 22, 0.15)");
  gradCapa.addColorStop(1, "#121216");
  ctx.fillStyle = gradCapa;
  ctx.fillRect(0, 0, LARGURA, alturaCapa + 2);

  // Selo do evento no topo
  ctx.fillStyle = "rgba(18, 18, 22, 0.85)";
  ctx.fillRect(72, 68, LARGURA - 144, 56);
  ctx.strokeStyle = "rgba(201, 59, 75, 0.6)";
  ctx.lineWidth = 2;
  ctx.strokeRect(72, 68, LARGURA - 144, 56);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px sans-serif";
  ctx.fillText(
    `${evento.titulo || "Evento"}  •  ${formatarDataEvento(evento.data)}`,
    96,
    105
  );

  // Sistema
  let y = 620;
  ctx.fillStyle = "#e04657";
  ctx.font = "bold 28px sans-serif";
  ctx.fillText((mesa.sistema || "RPG").toUpperCase(), 80, y);
  y += 62;

  // Título da aventura
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 56px sans-serif";
  const linhasNome = quebrarLinhas(ctx, mesa.nome || "Aventura", LARGURA - 160, 2);
  linhasNome.forEach((l) => {
    ctx.fillText(l, 80, y);
    y += 66;
  });

  // Info box (Mestre, Modalidade, Valor)
  y += 14;
  ctx.fillStyle = "#1c1c24";
  ctx.fillRect(80, y, LARGURA - 160, 110);
  ctx.strokeStyle = "#2d2d3a";
  ctx.lineWidth = 2;
  ctx.strokeRect(80, y, LARGURA - 160, 110);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 28px sans-serif";
  ctx.fillText(`Mestre: ${mesa.mestreNome || mesa.mestreId}`, 108, y + 46);

  ctx.fillStyle = "#2ecc71";
  ctx.font = "bold 32px sans-serif";
  ctx.fillText(formatarMoeda(mesa.valor), LARGURA - 290, y + 50);

  ctx.fillStyle = "#9e9eb3";
  ctx.font = "24px sans-serif";
  ctx.fillText(
    `${mesa.modalidade || "Presencial"}  •  ${mesa.duracao || "One-shot"}  •  Vagas: ${mesa.filaMax || 6}`,
    108,
    y + 86
  );

  y += 155;

  // Sinopse
  ctx.fillStyle = "#c9c9d6";
  ctx.font = "28px sans-serif";
  const linhasDesc = quebrarLinhas(ctx, mesa.descricao || "Uma aventura inesquecível espera pelo seu grupo.", LARGURA - 160, 5);
  linhasDesc.forEach((l) => {
    ctx.fillText(l, 80, y);
    y += 40;
  });

  // Rodapé CTA
  ctx.fillStyle = "#c93b4b";
  ctx.fillRect(80, ALTURA - 130, LARGURA - 160, 68);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 26px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("RESERVE SUA VAGA PELO LINK NA BIO", LARGURA / 2, ALTURA - 86);
  ctx.textAlign = "left";

  const num = String(indice + 2).padStart(2, "0");
  return {
    nomeArquivo: `${num}-${(mesa.nome || "mesa").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`,
    titulo: `Slide ${indice + 2} — ${mesa.nome}`,
    dataUrl: canvas.toDataURL("image/png")
  };
}

export async function gerarCarrosselEvento(evento, mesas) {
  const slides = [];
  slides.push(await desenharSlideCapa(evento, mesas));
  for (let i = 0; i < mesas.length; i++) {
    slides.push(await desenharSlideMesa(evento, mesas[i], i));
  }
  return slides;
}