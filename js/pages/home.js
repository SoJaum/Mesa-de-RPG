import { db, auth } from "../core/firebase-config.js";
import { mostrarToast, formatarMoeda } from "../core/ui.js";
import { carregarBadgesMapa, renderizarMidiaBadge } from "../core/gamificacao.js";
import { SISTEMAS } from "../core/sistemas.js";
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

// Configurações de Pix e Reserva
const CHAVE_PIX = "5d1afc69-335c-42d4-b40e-80f44273fdaa";
const SEU_WHATSAPP = "5541997534886";
const TEMPO_RESERVA_MS = 24 * 60 * 60 * 1000;

// Estado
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

async function carregarSistemasBanco() {
  try {
    const snap = await getDocs(collection(db, "sistemas"));
    const mapa = new Map();

    SISTEMAS.forEach((s) => mapa.set(s.nome.toLowerCase(), s));

    snap.forEach((docSnap) => {
      const s = docSnap.data();
      if (s.nome) mapa.set(s.nome.trim().toLowerCase(), s);
    });

    todosOsSistemas = Array.from(mapa.values());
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

// === 3. CARREGAR MESAS E FILTROS ===
async function carregarMesas() {
  try {
    const qMesas = query(collection(db, "mesas"), where("ativa", "==", true));
    const [snapMesas, snapReservas] = await Promise.all([
      getDocs(qMesas),
      getDocs(collection(db, "reservas"))
    ]);

    const agora = Date.now();
    reservasAtivas = snapReservas.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((r) => r.status === "confirmado" || (r.status === "pendente" && r.expiraEm > agora));

    todasAsMesas = snapMesas.docs.map((d) => {
      const data = d.data();
      const ocupadas = reservasAtivas
        .filter((r) => r.mesaId === d.id)
        .reduce((acc, r) => acc + Number(r.qtdVagas || 1), 0);
      return { id: d.id, ...data, filaCount: ocupadas };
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

  if (dadosUsuario) {
    document.getElementById("jogador-nome").value = dadosUsuario.nome || "";
    document.getElementById("jogador-contato").value = dadosUsuario.contato || "";

    if ((dadosUsuario.creditosGratis || 0) > 0) {
      boxCredito.classList.remove("hidden");
      document.getElementById("texto-usar-credito").textContent =
        `Usar 1 sessão grátis (você tem ${dadosUsuario.creditosGratis})`;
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

    // 1. Reserva pública com a quantidade de vagas bloqueadas por 24h
    const reservaRef = await addDoc(collection(db, "reservas"), {
      mesaId,
      qtdVagas: qtd,
      status: "pendente",
      expiraEm
    });

    // 2. Inscrição completa com o valor total calculado
    await addDoc(collection(db, "inscricoes"), {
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

    // Se o total zerou (ex: 1 vaga usando crédito grátis), não precisa de Pix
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

      const btnWpp = document.getElementById("btn-enviar-comprovante-wpp");
      if (btnWpp) {
        btnWpp.href = `${baseUrlWpp}?phone=${SEU_WHATSAPP}&text=${msgWpp}`;
      }

      document.getElementById("pix-valor-texto").textContent = formatarMoeda(valorTotal);
      document.getElementById("pix-chave-input").value = CHAVE_PIX;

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
  try {
    await navigator.clipboard.writeText(CHAVE_PIX);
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

    mostrarToast("Pedido de mesa custom enviado! Entrarei em contato em breve.");
    formCustom.reset();
  } catch (erro) {
    console.error("Erro no pedido custom:", erro);
    mostrarToast("Erro ao enviar pedido.", "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Enviar Pedido de Mesa Custom";
  }
});

// === 6. MODAL DE TERMOS E SEGURANÇA ===
const modalTermos = document.getElementById("modal-termos");

function abrirModalTermos() {
  if (modalTermos) modalTermos.classList.remove("hidden");
}

function fecharModalTermos() {
  if (modalTermos) modalTermos.classList.add("hidden");
}

document.querySelectorAll(".btn-abrir-termos").forEach((btn) => {
  btn.addEventListener("click", abrirModalTermos);
});

if (modalTermos) {
  document.getElementById("fechar-modal-termos")?.addEventListener("click", fecharModalTermos);
  document.getElementById("btn-ok-termos")?.addEventListener("click", fecharModalTermos);
  modalTermos.addEventListener("click", (e) => {
    if (e.target === modalTermos) fecharModalTermos();
  });
}

// === 7. MODAL DE REDES & LINKS ===
const modalRedes = document.getElementById("modal-redes");

document.querySelectorAll(".btn-abrir-redes").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (modalRedes) modalRedes.classList.remove("hidden");
  });
});

if (modalRedes) {
  document.getElementById("fechar-modal-redes")?.addEventListener("click", () => {
    modalRedes.classList.add("hidden");
  });
  modalRedes.addEventListener("click", (e) => {
    if (e.target === modalRedes) modalRedes.classList.add("hidden");
  });
}

document.getElementById("btn-copiar-discord")?.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText("@turtlef14");
    mostrarToast("Discord (@turtlef14) copiado!");
  } catch {
    mostrarToast("Discord: @turtlef14");
  }
});

async function iniciarHome() {
  await carregarSistemasBanco();
  await carregarMesas();
}

iniciarHome();