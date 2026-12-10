import { db, auth } from "../core/firebase-config.js";
import { mostrarToast, formatarMoeda } from "../core/ui.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  getDocs,
  getDoc,
  addDoc,
  doc,
  updateDoc,
  increment,
  query,
  where,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let todasAsMesas = [];
let filtroAtual = "Todos";
let usuarioLogado = null;
let dadosUsuario = null;

const listaMesasEl = document.getElementById("lista-mesas");
const navPerfil = document.getElementById("nav-perfil");
const modal = document.getElementById("modal-inscricao");
const formInscricao = document.getElementById("form-inscricao");
const formCustom = document.getElementById("form-custom");

// Checa se o jogador está logado ou entrando como convidado
onAuthStateChanged(auth, async (user) => {
  usuarioLogado = user;
  if (user) {
    const snap = await getDoc(doc(db, "usuarios", user.uid));
    if (snap.exists()) {
      dadosUsuario = snap.data();
      navPerfil.textContent = `👤 ${dadosUsuario.nome}`;
    }
  } else {
    dadosUsuario = null;
    navPerfil.textContent = "Minha Conta / Badges";
  }
});

// Carrega mesas ativas do Firestore
async function carregarMesas() {
  try {
    const q = query(collection(db, "mesas"), where("ativa", "==", true));
    const snapshot = await getDocs(q);
    todasAsMesas = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderizarMesas();
  } catch (erro) {
    console.error("Erro ao carregar mesas:", erro);
    listaMesasEl.innerHTML = `<p class="status-msg">Não foi possível carregar as mesas agora.</p>`;
  }
}

// Renderiza cards na tela
function renderizarMesas() {
  const filtradas =
    filtroAtual === "Todos"
      ? todasAsMesas
      : todasAsMesas.filter((m) => m.modalidade.toLowerCase() === filtroAtual.toLowerCase());

  listaMesasEl.innerHTML = "";
  if (filtradas.length === 0) {
    listaMesasEl.innerHTML = `<p class="status-msg">Nenhuma mesa disponível no momento.</p>`;
    return;
  }

  filtradas.forEach((mesa) => {
    const card = document.createElement("article");
    card.className = "card-mesa";

    const badgeClasse = mesa.modalidade.toLowerCase() === "online" ? "online" : "presencial";
    const qtdFila = mesa.filaCount || 0;
    const maxFila = mesa.filaMax || 0;
    const filaLotada = maxFila > 0 && qtdFila >= maxFila;

    card.innerHTML = `
      <div class="card-img-wrapper">
        <img src="${mesa.imagem || "https://placehold.co/600x400/1c1c24/9e9eb3?text=RPG"}" alt="${mesa.nome}" />
        <span class="badge ${badgeClasse}">${mesa.modalidade}</span>
      </div>
      <div class="card-body">
        <span class="card-sistema">${mesa.sistema}</span>
        <h3 class="card-titulo">${mesa.nome}</h3>
        <div class="card-meta">
          <span><strong>Nível:</strong> ${mesa.nivel || "A definir"}</span>
          <span><strong>Dia:</strong> ${mesa.diaSemana || "A combinar"}</span>
          <span><strong>Na fila:</strong> ${qtdFila}${maxFila > 0 ? ` / ${maxFila}` : ""} ${filaLotada ? "(Lotada)" : ""}</span>
        </div>
        <p class="card-desc">${mesa.descricao || ""}</p>
        <div class="card-footer">
          <div class="preco">${formatarMoeda(mesa.valor)} <span>/ sessão</span></div>
          <button class="btn btn-primary btn-entrar-fila" ${filaLotada ? "disabled" : ""}>
            ${filaLotada ? "Fila Lotada" : "Entrar na Fila"}
          </button>
        </div>
      </div>
    `;

    if (!filaLotada) {
      card.querySelector(".btn-entrar-fila").addEventListener("click", () => abrirModal(mesa));
    }

    listaMesasEl.appendChild(card);
  });
}

// Filtros Online / Presencial
document.querySelectorAll(".filtro-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".filtro-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    filtroAtual = btn.dataset.filtro;
    renderizarMesas();
  });
});

// Modal de inscrição
function abrirModal(mesa) {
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

  modal.classList.remove("hidden");
}

function fecharModal() {
  modal.classList.add("hidden");
  formInscricao.reset();
}

document.getElementById("fechar-modal").addEventListener("click", fecharModal);
modal.addEventListener("click", (e) => {
  if (e.target === modal) fecharModal();
});

// Envio da inscrição na fila
formInscricao.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btn-enviar-inscricao");
  btn.disabled = true;
  btn.textContent = "Enviando...";

  const mesaId = document.getElementById("inscricao-mesa-id").value;

  try {
    // Atualiza o contador primeiro (se a fila lotou no servidor, já barra aqui)
    await updateDoc(doc(db, "mesas", mesaId), { filaCount: increment(1) });

    await addDoc(collection(db, "inscricoes"), {
      mesaId,
      mesaNome: document.getElementById("inscricao-mesa-nome").value,
      mesaSistema: document.getElementById("inscricao-mesa-sistema").value,
      userId: usuarioLogado ? usuarioLogado.uid : null,
      ehConvidado: !usuarioLogado,
      usarCreditoGratis: document.getElementById("usar-credito-gratis").checked,
      jogadorNome: document.getElementById("jogador-nome").value.trim(),
      contato: document.getElementById("jogador-contato").value.trim(),
      disponibilidade: document.getElementById("jogador-disponibilidade").value.trim(),
      observacoes: document.getElementById("jogador-obs").value.trim(),
      criadoEm: serverTimestamp()
    });

    mostrarToast("Inscrição confirmada! Você entrou na fila.");
    fecharModal();
    carregarMesas();
  } catch (erro) {
    console.error("Erro na inscrição:", erro);
    mostrarToast("Não foi possível entrar na fila (ela pode ter acabado de lotar).", "erro");
    carregarMesas();
  } finally {
    btn.disabled = false;
    btn.textContent = "Confirmar Inscrição na Fila";
  }
});

// Envio de pedido de mesa custom
formCustom.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btn-enviar-custom");
  btn.disabled = true;
  btn.textContent = "Enviando...";

  try {
    await addDoc(collection(db, "pedidos_custom"), {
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

carregarMesas();