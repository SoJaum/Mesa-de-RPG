import { db, auth } from "../core/firebase-config.js";
import { carregarBadgesMapa, renderizarMidiaBadge } from "../core/gamificacao.js";
import { listarMestresAtivos, obterConfigFidelidade } from "../core/mestres.js";
import { mostrarToast, formatarMoeda } from "../core/ui.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const authSection = document.getElementById("auth-jogador");
const dashSection = document.getElementById("dashboard-jogador");
const btnSair = document.getElementById("btn-sair-jogador");

const tabEntrar = document.getElementById("tab-entrar");
const tabCadastrar = document.getElementById("tab-cadastrar");
const grupoNome = document.getElementById("grupo-nome");
const grupoContato = document.getElementById("grupo-contato");
const grupoLgpd = document.getElementById("grupo-lgpd");
const btnSubmit = document.getElementById("btn-auth-submit");

const listaReservasEl = document.getElementById("lista-minhas-reservas");
const modalPixPerfil = document.getElementById("modal-pix-perfil");

let modoCadastro = false;

function alternarModo(cadastrar) {
  modoCadastro = cadastrar;
  tabEntrar.classList.toggle("active", !cadastrar);
  tabCadastrar.classList.toggle("active", cadastrar);

  grupoNome.classList.toggle("hidden", !cadastrar);
  grupoContato.classList.toggle("hidden", !cadastrar);
  if (grupoLgpd) grupoLgpd.classList.toggle("hidden", !cadastrar);

  document.getElementById("auth-nome").required = cadastrar;
  document.getElementById("auth-contato").required = cadastrar;
  const checkLgpd = document.getElementById("auth-lgpd");
  if (checkLgpd) checkLgpd.required = cadastrar;

  btnSubmit.textContent = cadastrar ? "Criar Conta" : "Entrar";
}

tabEntrar.addEventListener("click", () => alternarModo(false));
tabCadastrar.addEventListener("click", () => alternarModo(true));

document.getElementById("form-auth-jogador").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("auth-email").value.trim().toLowerCase();
  const senha = document.getElementById("auth-senha").value;

  btnSubmit.disabled = true;
  try {
    if (modoCadastro) {
      const nome = document.getElementById("auth-nome").value.trim();
      const contato = document.getElementById("auth-contato").value.trim();
      const cred = await createUserWithEmailAndPassword(auth, email, senha);

      await setDoc(doc(db, "usuarios", cred.user.uid), {
        nome,
        contato,
        email,
        sessoesJogadas: 0,
        creditosGratis: 0,
        fidelidade: {},
        badges: [],
        historico: [],
        aceiteLgpd: true,
        criadoEm: serverTimestamp()
      });
      mostrarToast("Conta criada com sucesso!");
    } else {
      await signInWithEmailAndPassword(auth, email, senha);
      mostrarToast("Bem-vindo de volta!");
    }
    e.target.reset();
  } catch (erro) {
    console.error("Erro Auth Jogador:", erro.code);
    mostrarToast(`Erro: ${erro.code}`, "erro");
  } finally {
    btnSubmit.disabled = false;
  }
});

btnSair.addEventListener("click", () => signOut(auth));

// === MODAL PIX NO PERFIL ===
document.getElementById("fechar-modal-pix-perfil")?.addEventListener("click", () => {
  modalPixPerfil?.classList.add("hidden");
});

modalPixPerfil?.addEventListener("click", (e) => {
  if (e.target === modalPixPerfil) modalPixPerfil.classList.add("hidden");
});

document.getElementById("btn-copiar-pix-perfil")?.addEventListener("click", async () => {
  const chave = document.getElementById("pix-perfil-chave")?.value;
  if (!chave) return;
  try {
    await navigator.clipboard.writeText(chave);
    mostrarToast("Chave Pix copiada!");
  } catch {
    mostrarToast("Não foi possível copiar automaticamente.");
  }
});

function formatarTempoRestante(expiraEm) {
  const diff = expiraEm - Date.now();
  if (diff <= 0) return "Expirada";
  const horas = Math.floor(diff / (1000 * 60 * 60));
  const minutos = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  return `Expira em ${horas}h ${minutos}min`;
}

function abrirModalPixPerfil(reserva, mestre, valor) {
  document.getElementById("pix-perfil-titulo").textContent = reserva.mesaNome || "Pagamento via Pix";
  document.getElementById("pix-perfil-mestre").textContent = `Mestre: ${mestre.nome || reserva.mestreId || "-"}`;
  document.getElementById("pix-perfil-tempo").textContent = formatarTempoRestante(reserva.expiraEm);
  document.getElementById("pix-perfil-valor").textContent = formatarMoeda(valor);

  const inputChave = document.getElementById("pix-perfil-chave");
  inputChave.value = mestre.pixChave || "Chave não cadastrada — fale com o mestre";

  const qrImg = document.getElementById("pix-perfil-qr");
  if (mestre.pixQrCode) {
    qrImg.src = mestre.pixQrCode;
    qrImg.classList.remove("hidden");
  } else {
    qrImg.classList.add("hidden");
  }

  const btnWpp = document.getElementById("btn-wpp-pix-perfil");
  if (mestre.whatsapp) {
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const base = isMobile ? "https://api.whatsapp.com/send" : "https://web.whatsapp.com/send";
    const wppLimpo = mestre.whatsapp.replace(/\D/g, "");
    const msg = encodeURIComponent(
      `Olá! Segue o comprovante do Pix da minha reserva na mesa "${reserva.mesaNome}" (${formatarMoeda(valor)}).`
    );
    btnWpp.href = `${base}?phone=${wppLimpo}&text=${msg}`;
    btnWpp.classList.remove("hidden");
  } else {
    btnWpp.classList.add("hidden");
  }

  modalPixPerfil?.classList.remove("hidden");
}

async function carregarMinhasReservas(uid, mapaMestres) {
  if (!listaReservasEl) return;

  try {
    const emailUsuario = auth.currentUser?.email?.toLowerCase() || "";

    const consultas = [
      getDocs(query(collection(db, "reservas"), where("usuarioId", "==", uid))),
      getDocs(query(collection(db, "reservas"), where("jogadorUid", "==", uid))),
      getDocs(query(collection(db, "reservas"), where("uid", "==", uid)))
    ];

    if (emailUsuario) {
      consultas.push(
        getDocs(query(collection(db, "reservas"), where("email", "==", emailUsuario)))
      );
    }

    const resultados = await Promise.all(consultas);
    const mapaUnico = new Map();

    resultados.forEach((snap) => {
      snap.forEach((d) => mapaUnico.set(d.id, { id: d.id, ...d.data() }));
    });

    const reservas = [...mapaUnico.values()].sort(
      (a, b) => (b.expiraEm || 0) - (a.expiraEm || 0)
    );

    if (reservas.length === 0) {
      listaReservasEl.innerHTML = `<p class="status-msg">Você ainda não tem nenhuma reserva registrada.</p>`;
      return;
    }

    // Busca apenas mestres que eventualmente não estejam ativos no mapaMestres
    const faltantes = [...new Set(reservas.map((r) => r.mestreId).filter((id) => id && !mapaMestres[id]))];
    if (faltantes.length > 0) {
      await Promise.all(
        faltantes.map(async (mId) => {
          const mSnap = await getDoc(doc(db, "mestres", mId));
          if (mSnap.exists()) mapaMestres[mId] = { id: mSnap.id, ...mSnap.data() };
        })
      );
    }

    const agora = Date.now();
    listaReservasEl.innerHTML = "";

    reservas.forEach((r) => {
      const mestre = mapaMestres[r.mestreId] || {};
      const pendenteAtiva = r.status === "pendente" && (r.expiraEm || 0) > agora;
      const expirada = r.status === "pendente" && (r.expiraEm || 0) <= agora;

      let statusLabel = "Confirmada";
      if (pendenteAtiva) statusLabel = formatarTempoRestante(r.expiraEm);
      if (expirada) statusLabel = "Expirada";
      if (r.status === "cancelado") statusLabel = "Cancelada";

      const valorExibir = r.valorTotal ?? r.valor ?? 0;

      const card = document.createElement("div");
      card.className = "admin-card";
      card.innerHTML = `
        <div style="flex: 1;">
          <strong>${r.mesaNome || "Mesa de RPG"}</strong>
          <span class="badge-mini">${statusLabel}</span>
          <p class="status-msg">
            Mestre: ${mestre.nome || r.mestreId || "-"} • Vagas: ${r.qtdVagas || 1} • ${formatarMoeda(valorExibir)}
          </p>
        </div>
        <div class="admin-card-actions">
          ${
            pendenteAtiva
              ? `<button type="button" class="btn btn-primary btn-ver-pix">Ver Pix / Pagar</button>`
              : ""
          }
        </div>
      `;

      card.querySelector(".btn-ver-pix")?.addEventListener("click", () => {
        abrirModalPixPerfil(r, mestre, valorExibir);
      });

      listaReservasEl.appendChild(card);
    });
  } catch (erro) {
    console.error("Erro ao carregar reservas:", erro);
    listaReservasEl.innerHTML = `<p class="status-msg">Erro ao carregar suas reservas.</p>`;
  }
}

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

  await carregarPerfil(user.uid);
});

async function carregarPerfil(uid) {
  try {
    const [snapUser, mapaBadges, listaMestres] = await Promise.all([
      getDoc(doc(db, "usuarios", uid)),
      carregarBadgesMapa(),
      listarMestresAtivos()
    ]);

    const dados = snapUser.exists()
      ? snapUser.data()
      : {
          nome: auth.currentUser?.email?.split("@")[0] || "Jogador",
          contato: "-",
          sessoesJogadas: 0,
          creditosGratis: 0,
          fidelidade: {},
          badges: [],
          historico: []
        };

    const mapaMestres = {};
    listaMestres.forEach((m) => {
      mapaMestres[m.id] = m;
    });

    // Carrega reservas e botão de Pix usando o mesmo mapaMestres
    carregarMinhasReservas(uid, mapaMestres);

    const totalSessoes = dados.sessoesJogadas || 0;
    document.getElementById("perfil-nome").textContent = `Olá, ${dados.nome}!`;
    document.getElementById("perfil-stats").textContent =
      `Total de sessões jogadas na plataforma: ${totalSessoes} | Contato: ${dados.contato || "-"}`;

    // === 1. FIDELIDADE SEPARADA POR MESTRE ===
    const listaFidEl = document.getElementById("lista-fidelidade-mestres");
    const fidObj = { ...(dados.fidelidade || {}) };

    // Compatibilidade com contas antigas que jogaram com o Jaum antes da atualização
    if (!fidObj.jaum && ((dados.sessoesJogadas || 0) > 0 || (dados.creditosGratis || 0) > 0)) {
      fidObj.jaum = {
        mestreNome: mapaMestres.jaum?.nome || "do Jaum",
        sessoes: dados.sessoesJogadas || 0,
        creditos: dados.creditosGratis || 0
      };
    }

    const entradasFid = Object.entries(fidObj);
    listaFidEl.innerHTML = "";

    if (entradasFid.length === 0) {
      listaFidEl.innerHTML = `
        <p class="status-msg">
          Você ainda não concluiu sessões. Escolha um mestre no <a href="./index.html" style="color: var(--accent-hover);">Hub de Mestres</a> para começar a acumular sessões grátis!
        </p>`;
    } else {
      entradasFid.forEach(([mestreId, info]) => {
        const mestreDoc = mapaMestres[mestreId];
        const cfg = obterConfigFidelidade(mestreDoc);
        const nomeExibicao = mestreDoc?.nome || info.mestreNome || mestreId;
        const sessoes = Number(info.sessoes || 0);
        const creditos = Number(info.creditos || 0);

        const progressoAtual = cfg.ativa ? sessoes % cfg.meta : 0;
        const porcentagem = cfg.ativa ? Math.min(100, (progressoAtual / cfg.meta) * 100) : 0;

        const card = document.createElement("div");
        card.className = "admin-card";
        card.style.flexDirection = "column";
        card.style.alignItems = "stretch";
        card.style.gap = "8px";

        card.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
            <div>
              <strong>Mestre ${nomeExibicao}</strong>
              <span class="badge-mini">${sessoes} ${sessoes === 1 ? "sessão" : "sessões"}</span>
            </div>
            <a href="./mestre.html?m=${encodeURIComponent(mestreId)}" class="btn btn-outline" style="padding: 4px 10px; font-size: 0.8rem;">
              Ver Mesas
            </a>
          </div>

          ${
            cfg.ativa
              ? `<div>
                  <small class="status-msg">Progresso para próxima sessão grátis: <strong>${progressoAtual} / ${cfg.meta}</strong></small>
                  <div class="progresso-wrapper" style="margin: 6px 0;">
                    <div class="progresso-barra" style="width: ${porcentagem}%;"></div>
                  </div>
                  <p style="font-size: 0.88rem; font-weight: 700; color: ${creditos > 0 ? "var(--online)" : "var(--text-muted)"};">
                    ${creditos > 0 ? `Você tem ${creditos} sessão(ões) grátis disponível(is) com este Mestre!` : "Nenhum crédito grátis disponível no momento."}
                  </p>
                </div>`
              : `<p class="status-msg">Este mestre não utiliza programa de sessão grátis.</p>`
          }
        `;

        listaFidEl.appendChild(card);
      });
    }

    // === 2. BADGES ===
    const listaBadgesEl = document.getElementById("lista-badges");
    const idsBadges = dados.badges || [];
    listaBadgesEl.innerHTML = "";

    if (idsBadges.length === 0) {
      listaBadgesEl.innerHTML = `<p class="status-msg">Você ainda não desbloqueou nenhuma badge.</p>`;
    } else {
      idsBadges.forEach((id) => {
        const b = mapaBadges[id];
        if (!b) return;
        const card = document.createElement("div");
        card.className = "badge-card";
        card.innerHTML = `
          <div class="badge-card-media">${renderizarMidiaBadge(b, 48)}</div>
          <div>
            <strong>${b.nome}</strong>
            <p class="status-msg">${b.desc || ""}</p>
            ${b.lore ? `<p class="badge-lore">"${b.lore}"</p>` : ""}
          </div>
        `;
        listaBadgesEl.appendChild(card);
      });
    }

    // === 3. HISTÓRICO DE SESSÕES ===
    const listaHistEl = document.getElementById("lista-historico");
    const historico = [...(dados.historico || [])].reverse();
    listaHistEl.innerHTML = "";

    if (historico.length === 0) {
      listaHistEl.innerHTML = `<p class="status-msg">Nenhuma sessão concluída registrada ainda.</p>`;
    } else {
      historico.forEach((h) => {
        const item = document.createElement("div");
        item.className = "admin-card";
        item.innerHTML = `
          <div>
            <strong>${h.mesaNome}</strong>
            <span class="badge-mini">${h.sistema || "RPG"}</span>
            ${h.mestreNome ? `<span class="badge-mini">Mestre: ${h.mestreNome}</span>` : ""}
          </div>
          <span class="status-msg">${h.data || "-"}</span>
        `;
        listaHistEl.appendChild(item);
      });
    }
  } catch (erro) {
    console.error("Erro ao carregar perfil:", erro);
    mostrarToast("Não foi possível carregar os dados do perfil.", "erro");
  }
}