import { db, auth } from "../core/firebase-config.js";
import { listarMestresAtivos, obterConfigFidelidade } from "../core/mestres.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { listarEventosAtivos, formatarDataEvento } from "../core/eventos.js";
import { mostrarToast } from "../core/ui.js";

const gridMestresEl = document.getElementById("grid-mestres");
const inputBusca = document.getElementById("busca-mestre");
const navPerfil = document.getElementById("nav-perfil");

let todosOsMestres = [];

onAuthStateChanged(auth, async (user) => {
  if (user) {
    const snap = await getDoc(doc(db, "usuarios", user.uid));
    if (snap.exists()) {
      navPerfil.textContent = `👤 ${snap.data().nome}`;
    }
  } else {
    navPerfil.textContent = "Minha Conta / Badges";
  }
});

function renderizarMestres(termo = "") {
  const busca = termo.trim().toLowerCase();
  const filtrados = todosOsMestres.filter((m) => {
    if (!busca) return true;
    const sistemasStr = (m.sistemas || []).join(" ").toLowerCase();
    return (
      (m.nome || "").toLowerCase().includes(busca) ||
      (m.bio || "").toLowerCase().includes(busca) ||
      sistemasStr.includes(busca)
    );
  });

  gridMestresEl.innerHTML = "";
  if (filtrados.length === 0) {
    gridMestresEl.innerHTML = `<p class="status-msg">Nenhum mestre encontrado no momento.</p>`;
    return;
  }

  filtrados.forEach((m) => {
    const fid = obterConfigFidelidade(m);
    const sistemas = (m.sistemas || []).slice(0, 5);
    const extras = (m.sistemas || []).length - sistemas.length;

    const card = document.createElement("article");
    card.className = "card-mestre";
    card.innerHTML = `
      <div class="card-mestre-topo">
        <img
          src="${m.avatar || "https://placehold.co/120x120/1c1c24/9e9eb3?text=GM"}"
          alt="${m.nome}"
          class="card-mestre-avatar"
        />
        <div>
          <h3>${m.nome}</h3>
          <span class="card-mestre-sub">${m.modalidades || "Online & Presencial"}</span>
          ${
            m.sessoesNarradas > 0
              ? `<div style="margin-top: 4px;"><span class="badge-mini">🎲 ${m.sessoesNarradas} ${m.sessoesNarradas === 1 ? "sessão narrada" : "sessões narradas"}</span></div>`
              : ""
          }
        </div>
      </div>

      <p class="card-mestre-bio">${m.bio || "Mestre de RPG com mesas prontas e campanhas sob medida."}</p>

      ${
        sistemas.length
          ? `<div class="card-mestre-tags">
              ${sistemas.map((s) => `<span class="badge-mini">${s}</span>`).join("")}
              ${extras > 0 ? `<span class="badge-mini">+${extras}</span>` : ""}
            </div>`
          : ""
      }

      <div class="card-mestre-footer">
        <span class="status-msg" style="font-size: 0.78rem;">
          ${fid.ativa ? `Fidelidade: ${fid.meta} sessões = 1 grátis` : "Sessões avulsas"}
        </span>
        <a href="./mestre.html?m=${encodeURIComponent(m.id)}" class="btn btn-primary">
          Ver Mesas →
        </a>
      </div>
    `;

    gridMestresEl.appendChild(card);
  });
}

if (inputBusca) {
  inputBusca.addEventListener("input", (e) => renderizarMestres(e.target.value));
}

async function iniciarHub() {
  await Promise.all([
    carregarEventosHub(),
    (async () => {
      todosOsMestres = await listarMestresAtivos();
      renderizarMestres();
      const perfilJaum = todosOsMestres.find((m) => m.id === "jaum");
      renderizarCreditos(perfilJaum);
    })()
  ]);
}

// === MODAL DE TERMOS ===
const modalTermos = document.getElementById("modal-termos");

document.querySelectorAll(".btn-abrir-termos").forEach((btn) => {
  btn.addEventListener("click", () => modalTermos?.classList.remove("hidden"));
});

if (modalTermos) {
  document.getElementById("fechar-modal-termos")?.addEventListener("click", () => {
    modalTermos.classList.add("hidden");
  });
  document.getElementById("btn-ok-termos")?.addEventListener("click", () => {
    modalTermos.classList.add("hidden");
  });
  modalTermos.addEventListener("click", (e) => {
    if (e.target === modalTermos) modalTermos.classList.add("hidden");
  });
}
// === MODAL DE CRÉDITOS ===
const modalCreditos = document.getElementById("modal-creditos");

document.querySelectorAll(".btn-abrir-creditos").forEach((btn) => {
  btn.addEventListener("click", () => modalCreditos?.classList.remove("hidden"));
});

if (modalCreditos) {
  document.getElementById("fechar-modal-creditos")?.addEventListener("click", () => {
    modalCreditos.classList.add("hidden");
  });
  document.getElementById("btn-ok-creditos")?.addEventListener("click", () => {
    modalCreditos.classList.add("hidden");
  });
  modalCreditos.addEventListener("click", (e) => {
    if (e.target === modalCreditos) modalCreditos.classList.add("hidden");
  });
}

async function carregarEventosHub() {
  const secEventos = document.getElementById("sec-eventos");
  const gridEventos = document.getElementById("grid-eventos-hub");
  if (!secEventos || !gridEventos) return;

  const eventos = await listarEventosAtivos();
  if (eventos.length === 0) {
    secEventos.classList.add("hidden");
    return;
  }

  secEventos.classList.remove("hidden");
  gridEventos.innerHTML = "";

  eventos.forEach((ev) => {
    const card = document.createElement("article");
    card.className = "card-mestre";
    card.innerHTML = `
      <div>
        <span class="badge-mini" style="color: var(--accent-hover); border-color: var(--accent);">
          📅 ${formatarDataEvento(ev.data)} • ${ev.horaInicio || "14:00"}–${ev.horaFim || "19:00"}
        </span>
        <h3 style="margin-top: 10px; font-size: 1.2rem;">${ev.titulo}</h3>
        <span class="card-mestre-sub">📍 ${ev.local || "Online"}</span>
      </div>

      <p class="card-mestre-bio">${ev.descricao || "Encontro especial com mesas de vários mestres da guilda."}</p>

      <div class="card-mestre-footer">
        <span class="status-msg" style="font-size: 0.78rem;">Evento Colaborativo</span>
        <a href="./evento.html?e=${encodeURIComponent(ev.id)}" class="btn btn-primary">
          Ver Mesas →
        </a>
      </div>
    `;
    gridEventos.appendChild(card);
  });
}

function renderizarCreditos(mestreJaum) {
  const container = document.getElementById("creditos-links-dinamicos");
  if (!container) return;

  const itens = [];

  // 1. GitHub (fixo)
  itens.push(`
    <a href="https://github.com/SoJaum" target="_blank" rel="noopener noreferrer" class="rede-card rede-discord">
      <div class="rede-info">
        <div><strong>GitHub</strong><span>github.com/SoJaum • Projetos e código</span></div>
      </div>
      <span class="rede-arrow">↗</span>
    </a>
  `);

  // 2. Link para sua página de Mestre
  if (mestreJaum) {
    itens.push(`
      <a href="./mestre.html?m=${encodeURIComponent(mestreJaum.id)}" class="rede-card rede-itch">
        <div class="rede-info">
          <div><strong>Minhas Mesas de RPG</strong><span>Ver perfil e mesas ${mestreJaum.nome || "do Jaum"}</span></div>
        </div>
        <span class="rede-arrow">↗</span>
      </a>
    `);
  }

  // 3. WhatsApp puxado do seu perfil de Mestre
  if (mestreJaum?.whatsapp) {
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const baseUrlWpp = isMobile
      ? "https://api.whatsapp.com/send"
      : "https://web.whatsapp.com/send";
    const wppLimpo = mestreJaum.whatsapp.replace(/\D/g, "");

    itens.push(`
      <a href="${baseUrlWpp}?phone=${wppLimpo}" target="_blank" rel="noopener noreferrer" class="rede-card rede-wpp">
        <div class="rede-info">
          <div><strong>WhatsApp</strong><span>Falar direto comigo</span></div>
        </div>
        <span class="rede-arrow">↗</span>
      </a>
    `);
  }

  // 4. Discord puxado do seu perfil de Mestre
  if (mestreJaum?.discord) {
    itens.push(`
      <button type="button" id="btn-copiar-discord-cred" class="rede-card rede-discord">
        <div class="rede-info">
          <div><strong>Discord</strong><span>${mestreJaum.discord} • Clique para copiar</span></div>
        </div>
        <span class="rede-pill">Copiar</span>
      </button>
    `);
  }

  container.innerHTML = itens.join("");

  document.getElementById("btn-copiar-discord-cred")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(mestreJaum.discord);
      mostrarToast(`Discord (${mestreJaum.discord}) copiado!`);
    } catch {
      mostrarToast(`Discord: ${mestreJaum.discord}`);
    }
  });
}



iniciarHub();