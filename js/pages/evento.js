import { db, auth } from "../core/firebase-config.js";
import {
  buscarEventoPorId,
  formatarDataEvento,
  gerarLinkGoogleAgenda
} from "../core/eventos.js";
import { formatarMoeda } from "../core/ui.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const navPerfil = document.getElementById("nav-perfil");
const gridMesasEl = document.getElementById("grid-mesas-evento");

onAuthStateChanged(auth, async (user) => {
  if (user) {
    const snap = await getDoc(doc(db, "usuarios", user.uid));
    if (snap.exists()) navPerfil.textContent = `👤 ${snap.data().nome}`;
  } else {
    navPerfil.textContent = "Minha Conta / Badges";
  }
});

async function iniciarEvento() {
  const params = new URLSearchParams(window.location.search);
  const eventoId = params.get("e");

  if (!eventoId) {
    gridMesasEl.innerHTML = `<p class="status-msg">Evento não informado. <a href="./index.html" style="color:var(--accent-hover);">Voltar ao Hub</a></p>`;
    return;
  }

  const evento = await buscarEventoPorId(eventoId);
  if (!evento) {
    document.getElementById("ev-titulo-pagina").textContent = "Evento não encontrado";
    gridMesasEl.innerHTML = `<p class="status-msg">Esse evento não existe ou foi removido.</p>`;
    return;
  }

  const dataFmt = formatarDataEvento(evento.data);
  const horario = `${evento.horaInicio || "14:00"} às ${evento.horaFim || "19:00"}`;

  document.title = `${evento.titulo} — Evento de RPG`;
  document.getElementById("ev-eyebrow").textContent = `✦ ${dataFmt} • ${horario} • ${evento.local || "Online"}`;
  document.getElementById("ev-titulo-pagina").textContent = evento.titulo;
  document.getElementById("ev-desc-pagina").textContent =
    evento.descricao || "Escolha uma aventura abaixo e garanta sua vaga diretamente com o mestre.";

  const [snapMesas, snapMestres, snapReservas] = await Promise.all([
    getDocs(query(collection(db, "mesas"), where("eventoId", "==", eventoId))),
    getDocs(collection(db, "mestres")),
    getDocs(collection(db, "reservas"))
  ]);

  const mapaMestres = {};
  snapMestres.forEach((d) => {
    mapaMestres[d.id] = d.data().nome || d.id;
  });

  const agora = Date.now();
  const reservasAtivas = snapReservas.docs
    .map((d) => d.data())
    .filter((r) => r.status === "confirmado" || (r.status === "pendente" && r.expiraEm > agora));

  const mesas = snapMesas.docs
    .map((d) => {
      const data = d.data();
      const ocupadas = reservasAtivas
        .filter((r) => r.mesaId === d.id)
        .reduce((acc, r) => acc + Number(r.qtdVagas || 1), 0);
      return {
        id: d.id,
        ...data,
        mestreNome: mapaMestres[data.mestreId] || data.mestreId,
        filaCount: ocupadas
      };
    })
    .filter((m) => m.ativa !== false);

  // Botão do Google Agenda
  const btnAgenda = document.getElementById("btn-google-agenda");
  if (btnAgenda) {
    btnAgenda.href = gerarLinkGoogleAgenda(evento, mesas, window.location.href);
    btnAgenda.classList.remove("hidden");
  }

  gridMesasEl.innerHTML = "";
  if (mesas.length === 0) {
    gridMesasEl.innerHTML = `<p class="status-msg">Nenhuma mesa vinculada a este evento ainda.</p>`;
    return;
  }

  mesas.forEach((mesa) => {
    const card = document.createElement("article");
    card.className = "card-mesa";

    const badgeClasse = (mesa.modalidade || "").toLowerCase() === "online" ? "online" : "presencial";
    const qtdFila = mesa.filaCount || 0;
    const maxFila = mesa.filaMax || 0;
    const filaLotada = maxFila > 0 && qtdFila >= maxFila;

    card.innerHTML = `
      <div class="card-img-wrapper">
        <img src="${mesa.imagem || "https://placehold.co/600x400/1c1c24/9e9eb3?text=RPG"}" alt="${mesa.nome}" />
        <span class="badge ${badgeClasse}">${mesa.modalidade || "Presencial"}</span>
      </div>
      <div class="card-body">
        <span class="card-sistema">${mesa.sistema} • Mestre ${mesa.mestreNome}</span>
        <h3 class="card-titulo">${mesa.nome}</h3>
        <div class="preco">${formatarMoeda(mesa.valor)} <span>/ sessão</span></div>

        <div class="card-meta" style="margin-top: 12px;">
          <span><strong>Nível:</strong> ${mesa.nivel || "A definir"}</span>
          <span><strong>Vagas ocupadas:</strong> ${qtdFila}${maxFila > 0 ? ` / ${maxFila}` : ""} ${filaLotada ? "(Lotada)" : ""}</span>
        </div>
        <p class="card-desc">${mesa.descricao || "Sem descrição."}</p>

        <div class="card-actions">
          <a href="./mestre.html?m=${encodeURIComponent(mesa.mestreId)}#mesas-prontas" class="btn btn-primary" style="text-align: center;">
            ${filaLotada ? "Ver página do Mestre" : "Reservar Vaga →"}
          </a>
        </div>
      </div>
    `;

    gridMesasEl.appendChild(card);
  });
}

iniciarEvento();