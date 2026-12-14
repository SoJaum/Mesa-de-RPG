import { db, auth } from "../core/firebase-config.js";
import { mostrarToast, formatarMoeda } from "../core/ui.js";
import { carregarBadgesMapa, renderizarMidiaBadge } from "../core/gamificacao.js";
import { SISTEMAS } from "../core/sistemas.js";
import {
  obterSlugDaUrl,
  buscarMestrePorSlug,
  obterConfigFidelidade
} from "../core/mestres.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  getDocs,
  getDoc,
  addDoc,
  doc,
  query,
  where,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const TEMPO_RESERVA_MS = 24 * 60 * 60 * 1000;

// Estado
let mestreAtual = null;
let configFidelidade = { ativa: true, meta: 5, regras: "" };
let todasAsMesas = [];
let todosOsSistemas = [...SISTEMAS];
let reservasAtivas = [];
let mesaSelecionadaAtual = null;
let mapaBadges = {};
let filtroAtual = "Todos";
let filtroSistema = "Todos";
let termoBusca = "";
let usuarioLogado = null;
let dadosUsuario = null;

// Elementos do DOM
const marqueeTrackEl = document.getElementById("marquee-track");
const marqueeDetalheEl = document.getElementById("marquee-detalhe");
const listaSistemasEl = document.getElementById("lista-sistemas");
const sistemaDescFiltroEl = document.getElementById("sistema-descricao-filtro");
const inputBusca = document.getElementById("busca-texto");
const listaMesasEl = document.getElementById("lista-mesas");
const navPerfil = document.getElementById("nav-perfil");
const modal = document.getElementById("modal-inscricao");
const formInscricao = document.getElementById("form-inscricao");
const formCustom = document.getElementById("form-custom");

function buscarSistemaAtivo(nome) {
  if (!nome) return null;
  const alvo = nome.trim().toLowerCase();
  return todosOsSistemas.find((s) => s.nome.toLowerCase() === alvo) || null;
}

function obterCreditosNoMestreAtual() {
  if (!dadosUsuario || !mestreAtual || !configFidelidade.ativa) return 0;
  const fidMapa = dadosUsuario.fidelidade || {};
  if (fidMapa[mestreAtual.id]) {
    return Number(fidMapa[mestreAtual.id].creditos || 0);
  }
  // Compatibilidade com créditos antigos do Jaum antes da migração
  if (mestreAtual.id === "jaum") {
    return Number(dadosUsuario.creditosGratis || 0);
  }
  return 0;
}

function aplicarPerfilDoMestre(m) {
  document.title = `Mesas de RPG — ${m.nome}`;

  const eyebrowEl = document.getElementById("mestre-eyebrow");
  const tituloEl = document.getElementById("mestre-titulo");
  const subtituloEl = document.getElementById("mestre-subtitulo");
  const termosFidEl = document.getElementById("termos-fidelidade-texto");
  const qrImgEl = document.getElementById("pix-qrcode-img");
  const discordPixEl = document.getElementById("pix-discord-texto");

  if (eyebrowEl) eyebrowEl.textContent = `✦ ${m.modalidades || "Online & Presencial"}`;
  if (tituloEl) tituloEl.innerHTML = `Mesas de RPG <span>${m.nome}</span>`;
  if (subtituloEl) {
    subtituloEl.textContent =
      m.bio ||
      "Escolha uma aventura pronta para entrar na fila ou solicite uma campanha sob medida para o seu grupo.";
  }

  if (termosFidEl) {
    termosFidEl.innerHTML = configFidelidade.ativa
      ? `<strong>Fidelidade (${m.nome}):</strong> ${configFidelidade.regras}`
      : `<strong>Fidelidade:</strong> Este mestre não utiliza programa de sessões grátis.`;
  }

  if (qrImgEl) {
    qrImgEl.src = m.qrCodePix || "./assets/img/pix-qrcode.png";
  }

  if (discordPixEl) {
    discordPixEl.innerHTML = m.discord
      ? `Ou envie no Discord: <strong>${m.discord}</strong>`
      : "";
  }

  const currBox = document.getElementById("mestre-curriculo-box");
  if (currBox) {
    const curriculo = m.curriculoSistemas || {};
    const entradas = Object.entries(curriculo)
      .filter(([, qtd]) => Number(qtd) > 0)
      .sort((a, b) => b[1] - a[1]);
    const total = Number(m.sessoesNarradas || 0);

    if (total > 0) {
      currBox.innerHTML = `
        <span class="badge-mini" style="border-color: var(--accent); color: var(--text); font-weight: 700;">
          🎲 ${total} ${total === 1 ? "sessão narrada" : "sessões narradas"}
        </span>
        ${entradas
          .slice(0, 6)
          .map(([sis, qtd]) => `<span class="badge-mini">${sis}: <strong>${qtd}</strong></span>`)
          .join("")}
      `;
      currBox.classList.remove("hidden");
    } else {
      currBox.classList.add("hidden");
    }
  }

  renderizarModalRedes(m);
}

function renderizarModalRedes(m) {
  const tituloRedes = document.getElementById("redes-modal-titulo");
  const grid = document.getElementById("redes-grid-dinamico");
  if (tituloRedes) tituloRedes.textContent = `Redes & Links — ${m.nome}`;
  if (!grid) return;

  const redes = m.redes || {};
  const itens = [];

  const icones = {
    tiktok: `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z"/></svg>`,
    youtube: `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8zM9.6 15.6V8.4l6.3 3.6-6.3 3.6z"/></svg>`,
    instagram: `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2zm-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6zm9.65 1.5a1.25 1.25 0 0 1 1.25 1.25A1.25 1.25 0 0 1 17.25 8 1.25 1.25 0 0 1 16 6.75a1.25 1.25 0 0 1 1.25-1.25zM12 7a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5zm0 2a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3z"/></svg>`,
    itch: `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M3 4h18l2 4v2a3 3 0 0 1-3 3 3 3 0 0 1-3-2 3 3 0 0 1-5 0 3 3 0 0 1-5 0 3 3 0 0 1-3 2 3 3 0 0 1-3-3V8l2-4zm2 10h14v6H5v-6zm3 2v2h2v-2H8zm6 0v2h2v-2h-2z"/></svg>`,
    wpp: `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5.1-1.3A10 10 0 1 0 12 2zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.3-.5.1-1.1.1-1.8-.1-.4-.1-1-.3-1.7-.6-3-1.3-4.9-4.3-5.1-4.5-.2-.2-1.2-1.6-1.2-3s.8-2.2 1.1-2.5c.3-.3.6-.4.8-.4h.6c.2 0 .5-.1.7.5.2.6.9 2.1.9 2.2.1.2.1.4 0 .6-.1.2-.2.4-.4.6-.2.2-.3.4-.5.5-.2.2-.3.3-.1.7.2.4.9 1.5 2 2.4 1.4 1.2 2.5 1.6 2.9 1.8.4.2.6.1.8-.1.2-.2.9-1.1 1.2-1.4.2-.4.5-.3.8-.2.3.1 2.1 1 2.4 1.2.4.2.6.3.7.4.1.2.1.8-.1 1.4z"/></svg>`,
    discord: `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3c-.2.4-.4.9-.6 1.3a18.3 18.3 0 0 0-5.6 0C9 3.9 8.8 3.4 8.6 3a19.7 19.7 0 0 0-4.9 1.4C.6 9 .1 13.5.3 17.9a20 20 0 0 0 6 3c.5-.7.9-1.4 1.3-2.1-.7-.3-1.4-.6-2-1 .2-.1.3-.3.5-.4a14 14 0 0 0 11.8 0l.5.4c-.6.4-1.3.7-2 1 .4.7.8 1.4 1.3 2.1a19.9 19.9 0 0 0 6-3c.4-5.1-.7-9.6-3.4-13.5zM8.1 15.2c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4zm7.8 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4z"/></svg>`
  };

  if (redes.tiktok) {
    itens.push(`
      <a href="${redes.tiktok}" target="_blank" rel="noopener noreferrer" class="rede-card rede-tiktok">
        <div class="rede-info">
          <span class="rede-icon">${icones.tiktok}</span>
          <div><strong>TikTok</strong><span>Vídeos curtos de RPG e Dev</span></div>
        </div>
        <span class="rede-arrow">↗</span>
      </a>`);
  }

  if (redes.instagram) {
    itens.push(`
      <a href="${redes.instagram}" target="_blank" rel="noopener noreferrer" class="rede-card rede-instagram">
        <div class="rede-info">
          <span class="rede-icon">${icones.instagram}</span>
          <div><strong>Instagram</strong><span>Bastidores, artes e novidades</span></div>
        </div>
        <span class="rede-arrow">↗</span>
      </a>`);
  }

  if (redes.youtube) {
    itens.push(`
      <a href="${redes.youtube}" target="_blank" rel="noopener noreferrer" class="rede-card rede-youtube">
        <div class="rede-info">
          <span class="rede-icon">${icones.youtube}</span>
          <div><strong>YouTube</strong><span>Canal e conteúdo</span></div>
        </div>
        <span class="rede-arrow">↗</span>
      </a>`);
  }

  if (redes.itch) {
    itens.push(`
      <a href="${redes.itch}" target="_blank" rel="noopener noreferrer" class="rede-card rede-itch">
        <div class="rede-info">
          <span class="rede-icon">${icones.itch}</span>
          <div><strong>itch.io</strong><span>Jogos, sistemas e portfólio</span></div>
        </div>
        <span class="rede-arrow">↗</span>
      </a>`);
  }

  if (m.whatsapp) {
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const baseUrlWpp = isMobile
      ? "https://api.whatsapp.com/send"
      : "https://web.whatsapp.com/send";
    const wppLimpo = m.whatsapp.replace(/\D/g, "");

    itens.push(`
      <a href="${baseUrlWpp}?phone=${wppLimpo}" target="_blank" rel="noopener noreferrer" class="rede-card rede-wpp">
        <div class="rede-info">
          <span class="rede-icon">${icones.wpp}</span>
          <div><strong>WhatsApp</strong><span>Dúvidas, comprovantes e orçamentos</span></div>
        </div>
        <span class="rede-arrow">↗</span>
      </a>`);
  }

  if (m.discord) {
    itens.push(`
      <button type="button" id="btn-copiar-discord" class="rede-card rede-discord">
        <div class="rede-info">
          <span class="rede-icon">${icones.discord}</span>
          <div><strong>Discord</strong><span>${m.discord} • Clique para copiar</span></div>
        </div>
        <span class="rede-pill">Copiar</span>
      </button>`);
  }

  grid.innerHTML = itens.length
    ? itens.join("")
    : `<p class="status-msg">Nenhuma rede cadastrada por este mestre ainda.</p>`;

  document.getElementById("btn-copiar-discord")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(m.discord);
      mostrarToast(`Discord (${m.discord}) copiado!`);
    } catch {
      mostrarToast(`Discord: ${m.discord}`);
    }
  });
}

async function carregarSistemasBanco() {
  try {
    const snap = await getDocs(collection(db, "sistemas"));
    const mapa = new Map();

    SISTEMAS.forEach((s) => mapa.set(s.nome.toLowerCase(), s));
    snap.forEach((docSnap) => {
      const s = docSnap.data();
      if (s.nome) mapa.set(s.nome.trim().toLowerCase(), s);
    });

    const catalogoCompleto = Array.from(mapa.values());

    // Se o mestre escolheu uma lista específica de sistemas, filtra a vitrine dele
    if (mestreAtual?.sistemas && mestreAtual.sistemas.length > 0) {
      const permitidos = new Set(mestreAtual.sistemas.map((n) => n.trim().toLowerCase()));
      todosOsSistemas = catalogoCompleto.filter((s) => permitidos.has(s.nome.toLowerCase()));
    } else {
      todosOsSistemas = catalogoCompleto;
    }
  } catch (erro) {
    console.error("Erro ao carregar sistemas do banco:", erro);
  }
  renderizarMarquee();
}

// === 1. VITRINE MÓVEL DE SISTEMAS ===
function renderizarMarquee() {
  if (!marqueeTrackEl) return;

  const contadorEl = document.getElementById("contador-sistemas");
  if (contadorEl) {
    const total = todosOsSistemas.length;
    contadorEl.innerHTML = `<strong>${total}</strong> ${total === 1 ? "sistema disponível" : "sistemas disponíveis"} para jogar`;
  }

  marqueeTrackEl.innerHTML = "";
  for (let i = 0; i < 2; i++) {
    const grupo = document.createElement("div");
    grupo.className = "marquee-group";
    if (i === 1) grupo.setAttribute("aria-hidden", "true");

    todosOsSistemas.forEach((sis) => {
      const card = document.createElement("div");
      card.className = "sistema-card";
      card.title = sis.descricao;
      card.innerHTML = `
        <img src="${sis.imagem}" alt="${sis.nome}" />
        <span>${sis.nome}</span>
      `;
      card.addEventListener("click", () => abrirDetalheMarquee(sis));
      grupo.appendChild(card);
    });

    marqueeTrackEl.appendChild(grupo);
  }
}

function abrirDetalheMarquee(sis) {
  marqueeDetalheEl.innerHTML = `
    <div class="sistema-info-texto">
      <h4>${sis.nome}</h4>
      <p>${sis.descricao}</p>
    </div>
    <div class="sistema-info-acoes">
      <button class="btn btn-primary btn-pedir-sistema">Pedir Mesa Custom</button>
      <button class="btn btn-outline btn-fechar-info">&times;</button>
    </div>
  `;

  marqueeDetalheEl.querySelector(".btn-pedir-sistema").addEventListener("click", () => {
    document.getElementById("custom-sistema").value = sis.nome;
    document.getElementById("mesa-custom").scrollIntoView({ behavior: "smooth" });
  });

  marqueeDetalheEl.querySelector(".btn-fechar-info").addEventListener("click", () => {
    marqueeDetalheEl.classList.add("hidden");
  });

  marqueeDetalheEl.classList.remove("hidden");
}

// === 2. AUTENTICAÇÃO E BADGES NA TELA INICIAL ===
function renderizarBadgesHome(listaIds = []) {
  const bar = document.getElementById("home-badges-bar");
  const detalhe = document.getElementById("home-badge-detalhe");
  if (!bar) return;

  const badgesValidas = listaIds.map((id) => mapaBadges[id]).filter(Boolean);
  if (badgesValidas.length === 0) {
    bar.classList.add("hidden");
    if (detalhe) detalhe.classList.add("hidden");
    return;
  }

  bar.innerHTML = `<span class="home-badges-label">Suas Badges:</span>`;
  badgesValidas.forEach((b) => {
    const btn = document.createElement("button");
    btn.className = "home-badge-pill";
    btn.title = b.desc;
    btn.innerHTML = `${renderizarMidiaBadge(b, 24)} <span>${b.nome}</span>`;
    btn.addEventListener("click", () => {
      if (!detalhe) return;
      detalhe.innerHTML = `
        <div style="display:flex; align-items:center; gap:14px;">
          ${renderizarMidiaBadge(b, 48)}
          <div class="sistema-info-texto">
            <h4>${b.nome}</h4>
            <p>${b.desc}</p>
            ${b.lore ? `<p class="badge-lore" style="margin-top:4px;">"${b.lore}"</p>` : ""}
          </div>
        </div>
        <button class="btn btn-outline btn-fechar-badge">&times;</button>
      `;
      detalhe.querySelector(".btn-fechar-badge").addEventListener("click", () => {
        detalhe.classList.add("hidden");
      });
      detalhe.classList.remove("hidden");
    });
    bar.appendChild(btn);
  });

  bar.classList.remove("hidden");
}

onAuthStateChanged(auth, async (user) => {
  usuarioLogado = user;
  if (user) {
    const [snap, badgesCarregadas] = await Promise.all([
      getDoc(doc(db, "usuarios", user.uid)),
      Object.keys(mapaBadges).length ? Promise.resolve(mapaBadges) : carregarBadgesMapa()
    ]);
    mapaBadges = badgesCarregadas;

    if (snap.exists()) {
      dadosUsuario = snap.data();
      navPerfil.textContent = `👤 ${dadosUsuario.nome}`;
      renderizarBadgesHome(dadosUsuario.badges || []);
    } else {
      dadosUsuario = null;
      renderizarBadgesHome([]);
    }
  } else {
    dadosUsuario = null;
    navPerfil.textContent = "Minha Conta / Badges";
    renderizarBadgesHome([]);
  }
});

// === 3. CARREGAR MESAS DO MESTRE E FILTROS ===
async function carregarMesas() {
  if (!mestreAtual) return;
  try {
    const qMesas = query(collection(db, "mesas"), where("mestreId", "==", mestreAtual.id));
    const qReservas = query(collection(db, "reservas"), where("mestreId", "==", mestreAtual.id));

    const [snapMesas, snapReservas] = await Promise.all([getDocs(qMesas), getDocs(qReservas)]);

    const agora = Date.now();
    reservasAtivas = snapReservas.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((r) => r.status === "confirmado" || (r.status === "pendente" && r.expiraEm > agora));

    todasAsMesas = snapMesas.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((m) => m.ativa === true)
      .map((m) => {
        const ocupadas = reservasAtivas
          .filter((r) => r.mesaId === m.id)
          .reduce((acc, r) => acc + Number(r.qtdVagas || 1), 0);
        return { ...m, filaCount: ocupadas };
      });

    renderizarSistemas();
    renderizarMesas();
  } catch (erro) {
    console.error("Erro ao carregar mesas:", erro);
    listaMesasEl.innerHTML = `<p class="status-msg">Não foi possível carregar as mesas agora.</p>`;
  }
}

function renderizarSistemas() {
  if (!listaSistemasEl) return;

  const mapaSistemas = new Map();
  todasAsMesas.forEach((mesa) => {
    const nomeOriginal = (mesa.sistema || "Outros").trim();
    const chave = nomeOriginal.toLowerCase();

    if (!mapaSistemas.has(chave)) {
      const infoSistema = buscarSistemaAtivo(nomeOriginal);
      mapaSistemas.set(chave, {
        nome: nomeOriginal,
        chave,
        qtd: 1,
        capa: infoSistema?.imagem || mesa.imagem || "https://placehold.co/300x160/1c1c24/9e9eb3?text=RPG"
      });
    } else {
      mapaSistemas.get(chave).qtd += 1;
    }
  });

  listaSistemasEl.innerHTML = "";

  const btnTodos = document.createElement("button");
  btnTodos.className = `card-sistema-btn ${filtroSistema === "Todos" ? "active" : ""}`;
  btnTodos.innerHTML = `
    <div class="card-sistema-label">
      <span>Todos os Sistemas</span>
      <small>${todasAsMesas.length} mesas</small>
    </div>
  `;
  btnTodos.addEventListener("click", () => {
    filtroSistema = "Todos";
    renderizarSistemas();
    renderizarMesas();
  });
  listaSistemasEl.appendChild(btnTodos);

  mapaSistemas.forEach((sis) => {
    const btn = document.createElement("button");
    btn.className = `card-sistema-btn ${filtroSistema === sis.chave ? "active" : ""}`;
    btn.innerHTML = `
      <img src="${sis.capa}" alt="${sis.nome}" />
      <div class="card-sistema-label">
        <span>${sis.nome}</span>
        <small>${sis.qtd} ${sis.qtd === 1 ? "mesa" : "mesas"}</small>
      </div>
    `;
    btn.addEventListener("click", () => {
      filtroSistema = sis.chave;
      renderizarSistemas();
      renderizarMesas();
    });
    listaSistemasEl.appendChild(btn);
  });

  if (sistemaDescFiltroEl) {
    if (filtroSistema !== "Todos") {
      const info = buscarSistemaAtivo(filtroSistema);
      if (info && info.descricao) {
        sistemaDescFiltroEl.className = "sistema-info-box filtro-box";
        sistemaDescFiltroEl.innerHTML = `
          <div class="sistema-info-texto">
            <h4>${info.nome}</h4>
            <p>${info.descricao}</p>
          </div>
        `;
        sistemaDescFiltroEl.classList.remove("hidden");
      } else {
        sistemaDescFiltroEl.classList.add("hidden");
      }
    } else {
      sistemaDescFiltroEl.classList.add("hidden");
    }
  }
}

function renderizarMesas() {
  const filtradas = todasAsMesas.filter((m) => {
    const bateModalidade =
      filtroAtual === "Todos" || m.modalidade.toLowerCase() === filtroAtual.toLowerCase();
    const bateSistema =
      filtroSistema === "Todos" || (m.sistema || "").trim().toLowerCase() === filtroSistema;
    const bateBusca =
      !termoBusca ||
      (m.nome || "").toLowerCase().includes(termoBusca) ||
      (m.sistema || "").toLowerCase().includes(termoBusca);

    return bateModalidade && bateSistema && bateBusca;
  });

  listaMesasEl.innerHTML = "";
  if (filtradas.length === 0) {
    listaMesasEl.innerHTML = `<p class="status-msg">Nenhuma mesa disponível no momento.</p>`;
    return;
  }

  filtradas.forEach((mesa) => {
    const card = document.createElement("article");
    card.className = "card-mesa";

    const badgeClasse = mesa.modalidade.toLowerCase() === "online" ? "online" : "presencial";
    const duracaoTexto = mesa.duracao || "";
    const duracaoClasse = duracaoTexto.toLowerCase().includes("longa")
      ? "longa"
      : duracaoTexto.toLowerCase().includes("curta")
      ? "curta"
      : "oneshot";

    const qtdFila = mesa.filaCount || 0;
    const maxFila = mesa.filaMax || 0;
    const filaLotada = maxFila > 0 && qtdFila >= maxFila;

    card.innerHTML = `
      <div class="card-img-wrapper">
        <img src="${mesa.imagem || "https://placehold.co/600x400/1c1c24/9e9eb3?text=RPG"}" alt="${mesa.nome}" />
        ${duracaoTexto ? `<span class="badge-duracao ${duracaoClasse}">${duracaoTexto}</span>` : ""}
        <span class="badge ${badgeClasse}">${mesa.modalidade}</span>
      </div>
      <div class="card-body">
        <span class="card-sistema">${mesa.sistema}</span>
        <h3 class="card-titulo">${mesa.nome}</h3>
        <div class="preco">${formatarMoeda(mesa.valor)} <span>/ sessão</span></div>

        <div class="card-detalhes hidden">
          <div class="card-meta">
            <span><strong>Nível:</strong> ${mesa.nivel || "A definir"}</span>
            <span><strong>Dia:</strong> ${mesa.diaSemana || "A combinar"}</span>
            <span><strong>Na fila:</strong> ${qtdFila}${maxFila > 0 ? ` / ${maxFila}` : ""} ${filaLotada ? "(Lotada)" : ""}</span>
          </div>
          <p class="card-desc">${mesa.descricao || "Sem descrição."}</p>
        </div>

        <div class="card-actions">
          <button class="btn btn-outline btn-ver-desc">Ver descrição</button>
          <button class="btn btn-primary btn-entrar-fila" ${filaLotada ? "disabled" : ""}>
            ${filaLotada ? "Fila Lotada" : "Entrar na Fila"}
          </button>
        </div>
      </div>
    `;

    const btnDesc = card.querySelector(".btn-ver-desc");
    const boxDetalhes = card.querySelector(".card-detalhes");
    btnDesc.addEventListener("click", () => {
      const estaEscondido = boxDetalhes.classList.toggle("hidden");
      btnDesc.textContent = estaEscondido ? "Ver descrição" : "Minimizar";
    });

    if (!filaLotada) {
      card.querySelector(".btn-entrar-fila").addEventListener("click", () => abrirModal(mesa));
    }

    listaMesasEl.appendChild(card);
  });
}

if (inputBusca) {
  inputBusca.addEventListener("input", (e) => {
    termoBusca = e.target.value.trim().toLowerCase();
    renderizarMesas();
  });
}

document.querySelectorAll(".filtro-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".filtro-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    filtroAtual = btn.dataset.filtro;
    renderizarMesas();
  });
});

// === 4. MODAL DE INSCRIÇÃO ===
function calcularTotalInscricao() {
  const inputQtd = document.getElementById("jogador-qtd-vagas");
  const checkCredito = document.getElementById("usar-credito-gratis");

  const qtd = Math.max(1, Number(inputQtd?.value) || 1);
  const valorUnitario = Number(mesaSelecionadaAtual?.valor || 0);
  const usarCredito = Boolean(checkCredito?.checked);

  const vagasPagantes = usarCredito ? Math.max(0, qtd - 1) : qtd;
  const valorTotal = vagasPagantes * valorUnitario;

  return { qtd, valorUnitario, usarCredito, vagasPagantes, valorTotal };
}

function atualizarResumoValorInscricao() {
  const { qtd, valorUnitario, usarCredito, vagasPagantes, valorTotal } = calcularTotalInscricao();
  const totalEl = document.getElementById("inscricao-total-texto");
  const detalheEl = document.getElementById("inscricao-detalhe-calculo");

  if (totalEl) totalEl.textContent = formatarMoeda(valorTotal);
  if (detalheEl) {
    if (usarCredito && qtd === 1) {
      detalheEl.textContent = "1 vaga coberta pela sua sessão grátis";
    } else if (usarCredito && qtd > 1) {
      detalheEl.textContent = `${vagasPagantes}x ${formatarMoeda(valorUnitario)} + 1 sessão grátis`;
    } else {
      detalheEl.textContent = `${qtd} ${qtd === 1 ? "vaga" : "vagas"} × ${formatarMoeda(valorUnitario)}`;
    }
  }
}

document.getElementById("jogador-qtd-vagas")?.addEventListener("input", atualizarResumoValorInscricao);
document.getElementById("usar-credito-gratis")?.addEventListener("change", atualizarResumoValorInscricao);

function abrirModal(mesa) {
  mesaSelecionadaAtual = mesa;
  formInscricao.classList.remove("hidden");
  document.getElementById("etapa-pix").classList.add("hidden");

  document.getElementById("inscricao-mesa-id").value = mesa.id;
  document.getElementById("inscricao-mesa-nome").value = mesa.nome;
  document.getElementById("inscricao-mesa-sistema").value = mesa.sistema;
  document.getElementById("modal-mesa-titulo").textContent = `${mesa.nome} (${mesa.sistema})`;

  const boxCredito = document.getElementById("box-usar-credito");
  const checkCredito = document.getElementById("usar-credito-gratis");
  checkCredito.checked = false;

  const creditosDisponiveis = obterCreditosNoMestreAtual();

  if (dadosUsuario) {
    document.getElementById("jogador-nome").value = dadosUsuario.nome || "";
    document.getElementById("jogador-contato").value = dadosUsuario.contato || "";

    if (creditosDisponiveis > 0) {
      boxCredito.classList.remove("hidden");
      document.getElementById("texto-usar-credito").textContent =
        `Usar 1 sessão grátis com ${mestreAtual.nome} (você tem ${creditosDisponiveis})`;
    } else {
      boxCredito.classList.add("hidden");
    }
  } else {
    boxCredito.classList.add("hidden");
  }

  const inputQtd = document.getElementById("jogador-qtd-vagas");
  const infoRestantes = document.getElementById("info-vagas-restantes");
  const vagasRestantes = mesa.filaMax > 0 ? Math.max(1, mesa.filaMax - (mesa.filaCount || 0)) : 10;

  if (inputQtd) {
    inputQtd.value = 1;
    inputQtd.max = vagasRestantes;
  }
  if (infoRestantes) {
    infoRestantes.textContent =
      mesa.filaMax > 0
        ? `Restam ${vagasRestantes} ${vagasRestantes === 1 ? "vaga disponível" : "vagas disponíveis"} nesta mesa.`
        : "Você pode inscrever amigos junto com você.";
  }

  atualizarResumoValorInscricao();
  modal.classList.remove("hidden");
}

function fecharModal() {
  modal.classList.add("hidden");
  formInscricao.classList.remove("hidden");
  document.getElementById("etapa-pix").classList.add("hidden");
  formInscricao.reset();
}

document.getElementById("fechar-modal").addEventListener("click", fecharModal);
modal.addEventListener("click", (e) => {
  if (e.target === modal) fecharModal();
});

formInscricao.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btn-enviar-inscricao");
  btn.disabled = true;
  btn.textContent = "Enviando...";

  const mesaId = document.getElementById("inscricao-mesa-id").value;

  try {
    const { qtd, usarCredito, valorTotal } = calcularTotalInscricao();
    const maxPermitido = Number(document.getElementById("jogador-qtd-vagas")?.max) || 10;

    if (qtd > maxPermitido) {
      mostrarToast(`Só restam ${maxPermitido} vaga(s) disponíveis nesta mesa.`, "erro");
      return;
    }

    const expiraEm = Date.now() + TEMPO_RESERVA_MS;
    const nomeJogador = document.getElementById("jogador-nome").value.trim();

    const reservaRef = await addDoc(collection(db, "reservas"), {
      mestreId: mestreAtual.id,
      mesaId,
      qtdVagas: qtd,
      status: "pendente",
      expiraEm
    });

    await addDoc(collection(db, "inscricoes"), {
      mestreId: mestreAtual.id,
      mesaId,
      reservaId: reservaRef.id,
      mesaNome: document.getElementById("inscricao-mesa-nome").value,
      mesaSistema: document.getElementById("inscricao-mesa-sistema").value,
      qtdVagas: qtd,
      valor: valorTotal,
      userId: usuarioLogado ? usuarioLogado.uid : null,
      ehConvidado: !usuarioLogado,
      usarCreditoGratis: usarCredito,
      status: "pendente",
      expiraEm,
      aceiteTermos: true,
      jogadorNome: nomeJogador,
      contato: document.getElementById("jogador-contato").value.trim(),
      disponibilidade: document.getElementById("jogador-disponibilidade").value.trim(),
      observacoes: document.getElementById("jogador-obs").value.trim(),
      criadoEm: serverTimestamp()
    });

    carregarMesas();

    if (valorTotal === 0) {
      mostrarToast("Vaga reservada com sessão grátis! Aguarde a confirmação do Mestre.");
      fecharModal();
    } else {
      const nomeMesa = mesaSelecionadaAtual?.nome || "Mesa de RPG";
      const textoVagas = qtd > 1 ? ` (${qtd} vagas)` : "";
      const msgWpp = encodeURIComponent(
        `Olá! Acabei de fazer o Pix de ${formatarMoeda(valorTotal)} para a mesa "${nomeMesa}"${textoVagas} (Responsável: ${nomeJogador}). Segue o comprovante:`
      );

      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      const baseUrlWpp = isMobile
        ? "https://api.whatsapp.com/send"
        : "https://web.whatsapp.com/send";

      const wppNumero = (mestreAtual.whatsapp || "").replace(/\D/g, "");
      const btnWpp = document.getElementById("btn-enviar-comprovante-wpp");
      if (btnWpp) {
        if (wppNumero) {
          btnWpp.href = `${baseUrlWpp}?phone=${wppNumero}&text=${msgWpp}`;
          btnWpp.classList.remove("hidden");
        } else {
          btnWpp.classList.add("hidden");
        }
      }

      document.getElementById("pix-valor-texto").textContent = formatarMoeda(valorTotal);
      document.getElementById("pix-chave-input").value = mestreAtual.chavePix || "";

      formInscricao.classList.add("hidden");
      document.getElementById("etapa-pix").classList.remove("hidden");
      mostrarToast(`Pré-reserva de ${qtd} ${qtd === 1 ? "vaga" : "vagas"} feita por 24h! Faça o Pix para confirmar.`);
    }
  } catch (erro) {
    console.error("Erro na inscrição:", erro);
    mostrarToast("Não foi possível reservar a vaga.", "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Confirmar Inscrição na Fila";
  }
});

document.getElementById("btn-copiar-pix")?.addEventListener("click", async () => {
  const chave = mestreAtual?.chavePix || "";
  if (!chave) return;
  try {
    await navigator.clipboard.writeText(chave);
    mostrarToast("Chave Pix copiada!");
  } catch {
    mostrarToast("Copie a chave manualmente no campo.", "erro");
  }
});

document.getElementById("btn-fechar-pix")?.addEventListener("click", fecharModal);

// === 5. PEDIDO DE MESA CUSTOM ===
formCustom.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btn-enviar-custom");
  btn.disabled = true;
  btn.textContent = "Enviando...";

  try {
    await addDoc(collection(db, "pedidos_custom"), {
      mestreId: mestreAtual.id,
      aceiteTermos: true,
      responsavel: document.getElementById("custom-nome").value.trim(),
      contato: document.getElementById("custom-contato").value.trim(),
      sistema: document.getElementById("custom-sistema").value.trim(),
      modalidade: document.getElementById("custom-modalidade").value,
      qtdJogadores: Number(document.getElementById("custom-jogadores").value),
      disponibilidade: document.getElementById("custom-disponibilidade").value.trim(),
      detalhes: document.getElementById("custom-detalhes").value.trim(),
      criadoEm: serverTimestamp()
    });

    mostrarToast("Pedido de mesa custom enviado! O Mestre entrará em contato em breve.");
    formCustom.reset();
  } catch (erro) {
    console.error("Erro no pedido custom:", erro);
    mostrarToast("Erro ao enviar pedido.", "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Enviar Pedido de Mesa Custom";
  }
});

// === 6. MODAIS DE TERMOS E REDES ===
const modalTermos = document.getElementById("modal-termos");
document.querySelectorAll(".btn-abrir-termos").forEach((btn) => {
  btn.addEventListener("click", () => modalTermos?.classList.remove("hidden"));
});
if (modalTermos) {
  document.getElementById("fechar-modal-termos")?.addEventListener("click", () => modalTermos.classList.add("hidden"));
  document.getElementById("btn-ok-termos")?.addEventListener("click", () => modalTermos.classList.add("hidden"));
  modalTermos.addEventListener("click", (e) => {
    if (e.target === modalTermos) modalTermos.classList.add("hidden");
  });
}

const modalRedes = document.getElementById("modal-redes");
document.querySelectorAll(".btn-abrir-redes").forEach((btn) => {
  btn.addEventListener("click", () => modalRedes?.classList.remove("hidden"));
});
if (modalRedes) {
  document.getElementById("fechar-modal-redes")?.addEventListener("click", () => modalRedes.classList.add("hidden"));
  modalRedes.addEventListener("click", (e) => {
    if (e.target === modalRedes) modalRedes.classList.add("hidden");
  });
}

// === INICIALIZAÇÃO ===
async function iniciarHome() {
  const slug = obterSlugDaUrl();
  mestreAtual = await buscarMestrePorSlug(slug);

  if (!mestreAtual) {
    listaMesasEl.innerHTML = `
      <div class="custom-box" style="text-align: center;">
        <h3>Mestre não encontrado</h3>
        <p class="status-msg" style="margin: 10px 0 18px;">O perfil "${slug}" não existe ou está inativo.</p>
        <a href="./index.html" class="btn btn-primary">Ver todos os Mestres</a>
      </div>`;
    return;
  }

  configFidelidade = obterConfigFidelidade(mestreAtual);
  aplicarPerfilDoMestre(mestreAtual);
  await carregarSistemasBanco();
  await carregarMesas();
}

iniciarHome();