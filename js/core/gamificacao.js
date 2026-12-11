import { db } from "./firebase-config.js";
import { collection, getDocs } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const META_SESSAO_GRATIS = 5;

export async function carregarBadgesMapa() {
  try {
    const snap = await getDocs(collection(db, "badges"));
    const mapa = {};
    snap.forEach((docSnap) => {
      mapa[docSnap.id] = { id: docSnap.id, ...docSnap.data() };
    });
    return mapa;
  } catch (erro) {
    console.error("Erro ao carregar badges:", erro);
    return {};
  }
}

export function calcularNovasBadges(sessoesJogadas, badgesAtuais = [], mapaBadges = {}) {
  const conjunto = new Set(badgesAtuais);

  Object.values(mapaBadges).forEach((badge) => {
    const meta = Number(badge.sessoesMinimas || 0);
    if (meta > 0 && sessoesJogadas >= meta) {
      conjunto.add(badge.id);
    }
  });

  return Array.from(conjunto);
}

export function renderizarMidiaBadge(badge, tamanho = 42) {
  const src = badge.imagem || "https://placehold.co/100x100/1c1c24/9e9eb3?text=Badge";
  return `<img src="${src}" alt="${badge.nome}" class="badge-art" style="width:${tamanho}px;height:${tamanho}px;" />`;
}