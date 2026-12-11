import { db } from "./firebase-config.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const EMAIL_SUPER_ADMIN = "contato.jaumdev@gmail.com";
export const MESTRE_PADRAO_SLUG = "jaum";

export function obterSlugDaUrl() {
  const params = new URLSearchParams(window.location.search);
  const slug = (params.get("m") || MESTRE_PADRAO_SLUG).trim().toLowerCase();
  return slug || MESTRE_PADRAO_SLUG;
}

export async function buscarMestrePorSlug(slug) {
  try {
    const snap = await getDoc(doc(db, "mestres", slug));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() };
  } catch (erro) {
    console.error("Erro ao buscar mestre:", erro);
    return null;
  }
}

export async function buscarMestrePorEmail(email) {
  try {
    const q = query(collection(db, "mestres"), where("email", "==", email.toLowerCase()));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...d.data() };
  } catch (erro) {
    console.error("Erro ao buscar mestre por e-mail:", erro);
    return null;
  }
}

export async function listarMestresAtivos() {
  try {
    const q = query(collection(db, "mestres"), where("ativo", "==", true));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (erro) {
    console.error("Erro ao listar mestres:", erro);
    return [];
  }
}

export function obterConfigFidelidade(mestre) {
  const fid = mestre?.fidelidade || {};
  return {
    ativa: fid.ativa !== false, // ativa por padrão
    meta: Number(fid.meta) > 0 ? Number(fid.meta) : 5,
    regras:
      fid.regras ||
      "A cada 5 sessões jogadas com este Mestre, você ganha 1 sessão grátis. Créditos são pessoais e intransferíveis."
  };
}