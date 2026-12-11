import { db } from "./firebase-config.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export async function listarEventosAtivos() {
  try {
    const q = query(collection(db, "eventos"), where("ativo", "==", true));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.data || "").localeCompare(b.data || ""));
  } catch (erro) {
    console.error("Erro ao listar eventos:", erro);
    return [];
  }
}

export async function buscarEventoPorId(eventoId) {
  try {
    const snap = await getDoc(doc(db, "eventos", eventoId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() };
  } catch (erro) {
    console.error("Erro ao buscar evento:", erro);
    return null;
  }
}

export function formatarDataEvento(dataIso) {
  if (!dataIso || !dataIso.includes("-")) return dataIso || "Data a definir";
  const [ano, mes, dia] = dataIso.split("-");
  return `${dia}/${mes}/${ano}`;
}

export function gerarLinkGoogleAgenda(evento, mesasDoEvento = [], urlEvento = "") {
  const dataLimpa = (evento.data || "").replace(/-/g, "");
  const inicioLimpo = (evento.horaInicio || "14:00").replace(":", "") + "00";
  const fimLimpo = (evento.horaFim || "19:00").replace(":", "") + "00";

  const periodo = dataLimpa ? `${dataLimpa}T${inicioLimpo}/${dataLimpa}T${fimLimpo}` : "";

  const linhasDetalhes = [];
  if (evento.descricao) linhasDetalhes.push(evento.descricao);

  if (mesasDoEvento.length > 0) {
    linhasDetalhes.push("");
    linhasDetalhes.push("Mesas confirmadas:");
    mesasDoEvento.forEach((m) => {
      const mestreTxt = m.mestreNome ? ` — Mestre ${m.mestreNome}` : "";
      linhasDetalhes.push(`• ${m.nome} (${m.sistema})${mestreTxt}`);
    });
  }

  if (urlEvento) {
    linhasDetalhes.push("");
    linhasDetalhes.push(`Inscrições e detalhes: ${urlEvento}`);
  }

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: evento.titulo || "Evento de RPG",
    details: linhasDetalhes.join("\n"),
    location: evento.local || evento.modalidade || "Online",
    ctz: "America/Sao_Paulo"
  });

  if (periodo) params.set("dates", periodo);

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}