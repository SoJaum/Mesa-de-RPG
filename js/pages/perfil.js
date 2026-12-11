import { db, auth } from "../core/firebase-config.js";
import { META_SESSAO_GRATIS, carregarBadgesMapa, renderizarMidiaBadge } from "../core/gamificacao.js";
import { mostrarToast } from "../core/ui.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let modoCadastro = false;

const authSection = document.getElementById("auth-jogador");
const dashSection = document.getElementById("dashboard-jogador");
const btnSair = document.getElementById("btn-sair-jogador");

function traduzirErroAuth(codigo) {
  const mapa = {
    "auth/operation-not-allowed": "Login por E-mail/Senha não está ativado no Firebase.",
    "auth/invalid-api-key": "Chave apiKey inválida no firebase-config.js.",
    "auth/email-already-in-use": "Este e-mail já está cadastrado.",
    "auth/invalid-email": "Formato de e-mail inválido.",
    "auth/weak-password": "A senha precisa ter pelo menos 6 caracteres.",
    "auth/invalid-credential": "E-mail ou senha incorretos.",
    "auth/unauthorized-domain": "Domínio não autorizado no Firebase Authentication."
  };
  return mapa[codigo] || `Erro: ${codigo}`;
}

document.getElementById("tab-entrar").addEventListener("click", (e) => {
  modoCadastro = false;
  e.target.classList.add("active");
  document.getElementById("tab-cadastrar").classList.remove("active");
  document.getElementById("grupo-nome").classList.add("hidden");
  document.getElementById("grupo-contato").classList.add("hidden");
  document.getElementById("grupo-lgpd").classList.add("hidden");
  document.getElementById("btn-auth-submit").textContent = "Entrar";
});

document.getElementById("tab-cadastrar").addEventListener("click", (e) => {
  modoCadastro = true;
  e.target.classList.add("active");
  document.getElementById("tab-entrar").classList.remove("active");
  document.getElementById("grupo-nome").classList.remove("hidden");
  document.getElementById("grupo-contato").classList.remove("hidden");
  document.getElementById("grupo-lgpd").classList.remove("hidden");
  document.getElementById("btn-auth-submit").textContent = "Criar Conta";
});

document.getElementById("form-auth-jogador").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("auth-email").value.trim();
  const senha = document.getElementById("auth-senha").value;

  try {
    if (modoCadastro) {
      const nome = document.getElementById("auth-nome").value.trim();
      const contato = document.getElementById("auth-contato").value.trim();
      const aceitouLgpd = document.getElementById("auth-lgpd").checked;

      if (!nome || !contato) {
        mostrarToast("Preencha nome e contato.", "erro");
        return;
      }

      if (!aceitouLgpd) {
        mostrarToast("Você precisa aceitar o termo de uso de dados (LGPD) para criar a conta.", "erro");
        return;
      }

      const cred = await createUserWithEmailAndPassword(auth, email, senha);
      await setDoc(doc(db, "usuarios", cred.user.uid), {
        nome,
        email,
        contato,
        aceiteLgpd: true,
        dataAceiteLgpd: serverTimestamp(),
        sessoesJogadas: 0,
        creditosGratis: 0,
        badges: [],
        historico: [],
        criadoEm: serverTimestamp()
      });
      mostrarToast("Conta criada com sucesso!");
    } else {
      await signInWithEmailAndPassword(auth, email, senha);
    }
  } catch (erro) {
    console.error("Erro Auth:", erro.code, erro.message);
    mostrarToast(traduzirErroAuth(erro.code), "erro");
  }
});

btnSair.addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    authSection.classList.remove("hidden");
    dashSection.classList.add("hidden");
    btnSair.classList.add("hidden");
    return;
  }

  authSection.classList.add("hidden");
  dashSection.classList.remove("hidden");
  btnSair.classList.remove("hidden");

  const [snap, mapaBadges] = await Promise.all([
    getDoc(doc(db, "usuarios", user.uid)),
    carregarBadgesMapa()
  ]);

  if (!snap.exists()) return;

  const dados = snap.data();
  const total = dados.sessoesJogadas || 0;
  const progressoAtual = total % META_SESSAO_GRATIS;
  const porcentagem = (progressoAtual / META_SESSAO_GRATIS) * 100;

  document.getElementById("perfil-nome").textContent = `Olá, ${dados.nome}`;
  document.getElementById("perfil-stats").textContent = `Total de sessões jogadas: ${total}`;
  document.getElementById("progresso-texto").textContent =
    `Progresso para próxima sessão grátis: ${progressoAtual}/${META_SESSAO_GRATIS}`;
  document.getElementById("progresso-barra").style.width = `${porcentagem}%`;

  const creditos = dados.creditosGratis || 0;
  document.getElementById("creditos-disponiveis").textContent =
    creditos > 0
      ? `🎉 Você tem ${creditos} sessão(ões) grátis disponível(is)!`
      : "Continue jogando para acumular sessões grátis.";

  const listaBadges = document.getElementById("lista-badges");
  listaBadges.innerHTML = "";
  const badges = dados.badges || [];

  if (badges.length === 0) {
    listaBadges.innerHTML = `<p class="status-msg">Jogue sua primeira mesa para desbloquear badges.</p>`;
  } else {
    badges.forEach((id) => {
      const b = mapaBadges[id];
      if (!b) return;
      const el = document.createElement("div");
      el.className = "badge-card";
      el.innerHTML = `
        <div class="badge-card-media">${renderizarMidiaBadge(b, 48)}</div>
        <div class="badge-card-info">
          <strong>${b.nome}</strong>
          <p class="badge-desc">${b.desc}</p>
          ${b.lore ? `<p class="badge-lore">"${b.lore}"</p>` : ""}
        </div>
      `;
      listaBadges.appendChild(el);
    });
  }

  const listaHist = document.getElementById("lista-historico");
  listaHist.innerHTML = "";
  const historico = dados.historico || [];

  if (historico.length === 0) {
    listaHist.innerHTML = `<p class="status-msg">Nenhuma sessão registrada ainda.</p>`;
  } else {
    historico.slice().reverse().forEach((h) => {
      const el = document.createElement("div");
      el.className = "admin-card";
      el.innerHTML = `<div><strong>${h.mesaNome}</strong> <span class="badge-mini">${h.sistema}</span></div><span class="status-msg">${h.data}</span>`;
      listaHist.appendChild(el);
    });
  }
});