import { db, auth } from "../core/firebase-config.js";
import {
  META_SESSAO_GRATIS,
  carregarBadgesMapa,
  calcularNovasBadges,
  renderizarMidiaBadge
} from "../core/gamificacao.js";
import { mostrarToast, formatarMoeda } from "../core/ui.js";
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  orderBy,
  arrayUnion,
  arrayRemove,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const EMAIL_MESTRE = "contato.jaumdev@gmail.com";

const telaLogin = document.getElementById("tela-login");
const painelAdmin = document.getElementById("painel-admin");
const formMesa = document.getElementById("form-mesa");
const formMesaTitulo = document.getElementById("form-mesa-titulo");
const btnCancelarEdit = document.getElementById("btn-cancelar-edit");

const listaMesasEl = document.getElementById("admin-lista-mesas");
const listaFilaEl = document.getElementById("admin-lista-fila");
const listaCustomEl = document.getElementById("admin-lista-custom");
const listaJogadoresEl = document.getElementById("admin-lista-jogadores");

const inputArquivoImg = document.getElementById("mesa-imagem-arquivo");
const inputBase64Img = document.getElementById("mesa-imagem-base64");
const previewImg = document.getElementById("preview-imagem");

let mapaBadges = {};

function comprimirImagemBadge(arquivo, maxTamanho = 200, qualidade = 0.85) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.readAsDataURL(arquivo);
    leitor.onload = (e) => {
      const img = new Image();
      img.src = e.target.result;
      img.onload = () => {
        const escala = Math.min(1, maxTamanho / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = img.width * escala;
        canvas.height = img.height * escala;

        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/webp", qualidade));
      };
      img.onerror = reject;
    };
    leitor.onerror = reject;
  });
}

function comprimirImagem(arquivo, maxLargura = 600, qualidade = 0.75) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.readAsDataURL(arquivo);
    leitor.onload = (e) => {
      const img = new Image();
      img.src = e.target.result;
      img.onload = () => {
        const escala = Math.min(1, maxLargura / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = img.width * escala;
        canvas.height = img.height * escala;

        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", qualidade));
      };
      img.onerror = reject;
    };
    leitor.onerror = reject;
  });
}

inputArquivoImg.addEventListener("change", async (e) => {
  const arquivo = e.target.files[0];
  if (!arquivo) return;

  try {
    const base64 = await comprimirImagem(arquivo);
    inputBase64Img.value = base64;
    previewImg.src = base64;
    previewImg.classList.remove("hidden");
  } catch (erro) {
    console.error("Erro ao processar imagem:", erro);
    mostrarToast("Não foi possível carregar essa imagem.", "erro");
  }
});

// === AUTH ===
onAuthStateChanged(auth, (user) => {
  if (user && user.email.toLowerCase() === EMAIL_MESTRE) {
    telaLogin.classList.add("hidden");
    painelAdmin.classList.remove("hidden");
    document.getElementById("admin-email-info").textContent = `Logado como: ${user.email}`;
    carregarTudo();
  } else {
    telaLogin.classList.remove("hidden");
    painelAdmin.classList.add("hidden");

    if (user) {
      mostrarToast("Acesso restrito. Esta conta não tem permissão de Mestre.", "erro");
    }
  }
});

document.getElementById("form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim().toLowerCase();
  const senha = document.getElementById("login-senha").value;

  if (email !== EMAIL_MESTRE) {
    mostrarToast("Acesso negado. Apenas o e-mail do Mestre pode entrar aqui.", "erro");
    return;
  }

  try {
    await signInWithEmailAndPassword(auth, email, senha);
    e.target.reset();
  } catch (erro) {
    console.error("Erro Login Admin:", erro.code, erro.message);
    mostrarToast(`Erro no login: ${erro.code}`, "erro");
  }
});

document.getElementById("btn-logout").addEventListener("click", () => signOut(auth));

// === ABAS ===
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach((c) => c.classList.add("hidden"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.remove("hidden");
  });
});

async function carregarTudo() {
  await carregarBadgesAdmin();
  carregarMesasAdmin();
  carregarFila();
  carregarPedidosCustom();
  carregarJogadores();
  carregarSistemasAdmin();
  carregarFinanceiro();
}

// === 1. MESAS ===
async function carregarMesasAdmin() {
  try {
    const snap = await getDocs(collection(db, "mesas"));
    listaMesasEl.innerHTML = "";
    if (snap.empty) {
      listaMesasEl.innerHTML = `<p class="status-msg">Nenhuma mesa cadastrada.</p>`;
      return;
    }

    snap.forEach((docSnap) => {
      const m = { id: docSnap.id, ...docSnap.data() };
      const item = document.createElement("div");
      item.className = `admin-card ${!m.ativa ? "inativa" : ""}`;
      item.innerHTML = `
        <div>
          <strong>${m.nome}</strong>
          <span class="badge-mini">${m.sistema} • ${m.modalidade}</span>
          ${m.duracao ? `<span class="badge-mini">${m.duracao}</span>` : ""}
          <span class="badge-mini">${m.ativa ? "Visível" : "Oculta"}</span>
          <p class="status-msg">
            Nível: ${m.nivel || "-"} | Dia: ${m.diaSemana || "-"} |
            Valor: ${formatarMoeda(m.valor)} |
            Fila: <strong>${m.filaCount || 0} / ${m.filaMax || "∞"}</strong>
          </p>
        </div>
        <div class="admin-card-actions">
          <button class="btn btn-outline btn-editar">Editar</button>
          <button class="btn btn-outline btn-toggle">${m.ativa ? "Ocultar" : "Ativar"}</button>
          <button class="btn btn-primary btn-excluir">Excluir</button>
        </div>
      `;

      item.querySelector(".btn-editar").addEventListener("click", () => preencherEdicao(m));
      item.querySelector(".btn-toggle").addEventListener("click", async () => {
        await updateDoc(doc(db, "mesas", m.id), { ativa: !m.ativa });
        carregarMesasAdmin();
      });
      item.querySelector(".btn-excluir").addEventListener("click", async () => {
        if (!confirm(`Excluir a mesa "${m.nome}"?`)) return;
        await deleteDoc(doc(db, "mesas", m.id));
        mostrarToast("Mesa excluída.");
        carregarMesasAdmin();
      });

      listaMesasEl.appendChild(item);
    });
  } catch (erro) {
    console.error("Erro ao carregar mesas admin:", erro);
  }
}

formMesa.addEventListener("submit", async (e) => {
  e.preventDefault();
  const idEdit = document.getElementById("mesa-id-edit").value;
  const dados = {
    nome: document.getElementById("mesa-nome").value.trim(),
    sistema: document.getElementById("mesa-sistema").value.trim(),
    modalidade: document.getElementById("mesa-modalidade").value,
    duracao: document.getElementById("mesa-duracao").value,
    nivel: document.getElementById("mesa-nivel").value.trim(),
    diaSemana: document.getElementById("mesa-dia").value.trim(),
    valor: Number(document.getElementById("mesa-valor").value),
    filaCount: Number(document.getElementById("mesa-fila").value),
    filaMax: Number(document.getElementById("mesa-fila-max").value),
    imagem: inputBase64Img.value,
    descricao: document.getElementById("mesa-descricao").value.trim()
  };

  try {
    if (idEdit) {
      await updateDoc(doc(db, "mesas", idEdit), dados);
      mostrarToast("Mesa atualizada!");
    } else {
      await addDoc(collection(db, "mesas"), {
        ...dados,
        ativa: true,
        criadoEm: serverTimestamp()
      });
      mostrarToast("Mesa adicionada!");
    }
    resetarFormMesa();
    carregarMesasAdmin();
  } catch (erro) {
    console.error("Erro ao salvar mesa:", erro);
    mostrarToast("Erro ao salvar. Confira se logou com o e-mail de Mestre.", "erro");
  }
});

function preencherEdicao(m) {
  document.getElementById("mesa-id-edit").value = m.id;
  document.getElementById("mesa-nome").value = m.nome || "";
  document.getElementById("mesa-sistema").value = m.sistema || "";
  document.getElementById("mesa-modalidade").value = m.modalidade || "Online";
  document.getElementById("mesa-duracao").value = m.duracao || "One-shot";
  document.getElementById("mesa-nivel").value = m.nivel || "";
  document.getElementById("mesa-dia").value = m.diaSemana || "";
  document.getElementById("mesa-valor").value = m.valor ?? 0;
  document.getElementById("mesa-fila").value = m.filaCount ?? 0;
  document.getElementById("mesa-fila-max").value = m.filaMax ?? 6;
  inputArquivoImg.value = "";
  inputBase64Img.value = m.imagem || "";
  if (m.imagem) {
    previewImg.src = m.imagem;
    previewImg.classList.remove("hidden");
  } else {
    previewImg.classList.add("hidden");
  }
  document.getElementById("mesa-descricao").value = m.descricao || "";

  formMesaTitulo.textContent = `Editando: ${m.nome}`;
  btnCancelarEdit.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetarFormMesa() {
  formMesa.reset();
  document.getElementById("mesa-id-edit").value = "";
  formMesaTitulo.textContent = "Adicionar Nova Mesa";
  btnCancelarEdit.classList.add("hidden");
  inputBase64Img.value = "";
  previewImg.classList.add("hidden");
}

btnCancelarEdit.addEventListener("click", resetarFormMesa);

// === 2. REGISTRAR SESSÃO E GAMIFICAÇÃO ===
async function registrarSessaoConcluida(userId, mesaNome, sistema, usouCredito = false) {
  const userRef = doc(db, "usuarios", userId);
  const snap = await getDoc(userRef);
  if (!snap.exists()) return;

  const dados = snap.data();
  const novasSessoes = (dados.sessoesJogadas || 0) + 1;
  let novosCreditos = dados.creditosGratis || 0;

  if (usouCredito && novosCreditos > 0) novosCreditos -= 1;
  if (novasSessoes % META_SESSAO_GRATIS === 0) novosCreditos += 1;

  const badges = calcularNovasBadges(novasSessoes, dados.badges || [], mapaBadges);

  await updateDoc(userRef, {
    sessoesJogadas: novasSessoes,
    creditosGratis: novosCreditos,
    badges,
    historico: arrayUnion({
      mesaNome,
      sistema: sistema || "RPG",
      data: new Date().toLocaleDateString("pt-BR")
    })
  });

  mostrarToast(`Sessão registrada! ${dados.nome} agora tem ${novasSessoes} sessões.`);
  carregarJogadores();
}

// === 3. FILA DE INSCRIÇÕES ===
async function carregarFila() {
  try {
    const q = query(collection(db, "inscricoes"), orderBy("criadoEm", "desc"));
    const snap = await getDocs(q);
    listaFilaEl.innerHTML = "";
    if (snap.empty) {
      listaFilaEl.innerHTML = `<p class="status-msg">Ninguém na fila ainda.</p>`;
      return;
    }

    const agora = Date.now();

    snap.forEach((docSnap) => {
      const i = docSnap.data();
      const status = i.status || "pendente";
      const expirada = status === "pendente" && i.expiraEm && agora > i.expiraEm;
      const horasRestantes = i.expiraEm ? Math.max(0, Math.ceil((i.expiraEm - agora) / (1000 * 60 * 60))) : 0;

      let statusBadge = "";
      if (status === "confirmado") {
        statusBadge = `<span class="badge-mini" style="color: var(--online); border-color: var(--online);">Pago / Confirmado</span>`;
      } else if (expirada) {
        statusBadge = `<span class="badge-mini" style="color: var(--accent-hover);">Expirada (+24h)</span>`;
      } else {
        statusBadge = `<span class="badge-mini" style="color: #eab308;">Aguardando Pix (${horasRestantes}h restantes)</span>`;
      }

      const item = document.createElement("div");
      item.className = `admin-card ${expirada ? "inativa" : ""}`;
      item.innerHTML = `
        <div>
          <strong>${i.jogadorNome}</strong> → <span class="badge-mini">${i.mesaNome}</span>
          ${(i.qtdVagas || 1) > 1 ? `<span class="badge-mini" style="color: var(--accent-hover);">${i.qtdVagas} vagas</span>` : ""}
          ${statusBadge}
          <span class="badge-mini">${formatarMoeda(i.valor || 0)}</span>
          ${i.usarCreditoGratis ? `<span class="badge-mini" style="color: var(--online);">Sessão Grátis</span>` : ""}
          <p class="status-msg">Contato: ${i.contato} | Disponibilidade: ${i.disponibilidade}</p>
          ${i.observacoes ? `<p class="status-msg">Obs: ${i.observacoes}</p>` : ""}
        </div>
        <div class="admin-card-actions">
          ${status === "pendente" && !expirada ? `<button class="btn btn-primary btn-bater-martelo">Confirmar Pagamento</button>` : ""}
          ${i.userId && status === "confirmado" ? `<button class="btn btn-success btn-confirmar">Concluir Sessão (+1)</button>` : ""}
          <button class="btn btn-outline btn-remover">${expirada ? "Limpar" : "Cancelar / Liberar Vaga"}</button>
        </div>
      `;

      // Bater o martelo (confirma a vaga de vez e lança no financeiro)
      const btnMartelo = item.querySelector(".btn-bater-martelo");
      if (btnMartelo) {
        btnMartelo.addEventListener("click", async () => {
          if (!confirm(`Confirmar pagamento e travar a vaga de ${i.jogadorNome}?`)) return;
          await updateDoc(doc(db, "inscricoes", docSnap.id), { status: "confirmado" });
          if (i.reservaId) {
            await updateDoc(doc(db, "reservas", i.reservaId), { status: "confirmado" });
          }

          const hoje = new Date();
          const mesAno = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
          const qtdVagas = Number(i.qtdVagas || 1);
          const valorFinal = i.usarCreditoGratis && qtdVagas === 1 ? 0 : Number(i.valor || 0);

          await addDoc(collection(db, "financeiro"), {
            jogadorNome: qtdVagas > 1 ? `${i.jogadorNome} (${qtdVagas} vagas)` : i.jogadorNome,
            mesaNome: i.mesaNome,
            sistema: i.mesaSistema || "RPG",
            valor: valorFinal,
            tipo: valorFinal === 0 ? "Sessão Grátis" : "Pix",
            dataFormatada: hoje.toLocaleDateString("pt-BR"),
            mesAno,
            criadoEm: serverTimestamp()
          });

          mostrarToast("Vaga confirmada e registrada no financeiro!");
          carregarFila();
          carregarFinanceiro();
        });
      }

      // Concluir sessão jogada (+1 fidelidade) e liberar vaga
      const btnConfirmar = item.querySelector(".btn-confirmar");
      if (btnConfirmar) {
        btnConfirmar.addEventListener("click", async () => {
          if (!confirm(`Confirmar que ${i.jogadorNome} jogou "${i.mesaNome}"?`)) return;
          await registrarSessaoConcluida(i.userId, i.mesaNome, i.mesaSistema, i.usarCreditoGratis);
          await deleteDoc(doc(db, "inscricoes", docSnap.id));
          if (i.reservaId) await deleteDoc(doc(db, "reservas", i.reservaId));
          carregarFila();
        });
      }

      // Cancelar ou limpar (libera a vaga imediatamente)
      item.querySelector(".btn-remover").addEventListener("click", async () => {
        if (!confirm("Remover esta inscrição e liberar a vaga?")) return;
        await deleteDoc(doc(db, "inscricoes", docSnap.id));
        if (i.reservaId) await deleteDoc(doc(db, "reservas", i.reservaId));
        mostrarToast("Inscrição removida e vaga liberada.");
        carregarFila();
      });

      listaFilaEl.appendChild(item);
    });
  } catch (erro) {
    console.error("Erro ao carregar fila:", erro);
  }
}

// === 4. PEDIDOS CUSTOM ===
async function carregarPedidosCustom() {
  try {
    const q = query(collection(db, "pedidos_custom"), orderBy("criadoEm", "desc"));
    const snap = await getDocs(q);
    listaCustomEl.innerHTML = "";
    if (snap.empty) {
      listaCustomEl.innerHTML = `<p class="status-msg">Nenhum pedido custom ainda.</p>`;
      return;
    }

    snap.forEach((docSnap) => {
      const p = docSnap.data();
      const item = document.createElement("div");
      item.className = "admin-card";
      item.innerHTML = `
        <div>
          <strong>${p.responsavel}</strong> (${p.qtdJogadores} jogadores)
          <span class="badge-mini">${p.sistema} • ${p.modalidade}</span>
          <p class="status-msg">Contato: ${p.contato} | Horários: ${p.disponibilidade || "-"}</p>
          <p style="margin-top: 6px; font-size: 0.9rem;">${p.detalhes}</p>
        </div>
        <div class="admin-card-actions">
          <button class="btn btn-outline btn-remover">Concluir / Apagar</button>
        </div>
      `;

      item.querySelector(".btn-remover").addEventListener("click", async () => {
        if (!confirm("Remover este pedido?")) return;
        await deleteDoc(doc(db, "pedidos_custom", docSnap.id));
        carregarPedidosCustom();
      });

      listaCustomEl.appendChild(item);
    });
  } catch (erro) {
    console.error("Erro ao carregar pedidos custom:", erro);
  }
}

// === 5. JOGADORES CADASTRADOS ===
async function carregarJogadores() {
  try {
    const snap = await getDocs(collection(db, "usuarios"));
    listaJogadoresEl.innerHTML = "";
    if (snap.empty) {
      listaJogadoresEl.innerHTML = `<p class="status-msg">Nenhuma conta de jogador cadastrada ainda.</p>`;
      return;
    }

    const listaTodasBadges = Object.values(mapaBadges);
    const opcoesBadges = listaTodasBadges.length
      ? listaTodasBadges.map((b) => `<option value="${b.id}">${b.nome}</option>`).join("")
      : `<option value="">Crie uma badge primeiro</option>`;

    snap.forEach((docSnap) => {
      const u = docSnap.data();
      const badgesDoJogador = u.badges || [];

      const badgesHtml = badgesDoJogador.length
        ? badgesDoJogador
            .map((id) => {
              const b = mapaBadges[id];
              if (!b) return "";
              return `<span class="badge-mini" style="display:inline-flex;align-items:center;gap:5px;" title="${b.desc}">
                ${renderizarMidiaBadge(b, 18)} ${b.nome}
                <button class="btn-rm-badge" data-badge="${id}" style="background:none;border:none;color:var(--accent-hover);cursor:pointer;margin-left:2px;font-weight:bold;">&times;</button>
              </span>`;
            })
            .join("")
        : `<span class="status-msg">Sem badges</span>`;

      const item = document.createElement("div");
      item.className = "admin-card";
      item.innerHTML = `
        <div style="flex: 1; min-width: 240px;">
          <strong>${u.nome}</strong> <span class="badge-mini">${u.contato}</span>
          <p class="status-msg">
            Sessões: <strong>${u.sessoesJogadas || 0}</strong> |
            Créditos grátis: <strong>${u.creditosGratis || 0}</strong>
          </p>
          <div style="margin-top: 8px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center;">
            ${badgesHtml}
          </div>
        </div>

        <div class="admin-card-actions" style="flex-direction: column; align-items: flex-end;">
          <button class="btn btn-success btn-add-sessao">+1 Sessão Manual</button>
          <div style="display: flex; gap: 6px; margin-top: 6px;">
            <select class="select-badge" style="background: var(--bg); color: var(--text); border: 1px solid var(--border); border-radius: 6px; padding: 6px 8px;">
              ${opcoesBadges}
            </select>
            <button class="btn btn-outline btn-dar-badge" ${listaTodasBadges.length === 0 ? "disabled" : ""}>Dar Badge</button>
          </div>
        </div>
      `;

      item.querySelector(".btn-add-sessao").addEventListener("click", async () => {
        const nomeMesa = prompt("Qual mesa/aventura foi jogada?", "Sessão Avulsa");
        if (!nomeMesa) return;
        const sistema = prompt("Qual sistema?", "RPG");
        await registrarSessaoConcluida(docSnap.id, nomeMesa, sistema || "RPG", false);
      });

      item.querySelector(".btn-dar-badge").addEventListener("click", async () => {
        const badgeId = item.querySelector(".select-badge").value;
        if (!badgeId || !mapaBadges[badgeId]) return;
        await updateDoc(doc(db, "usuarios", docSnap.id), {
          badges: arrayUnion(badgeId)
        });
        mostrarToast(`Badge "${mapaBadges[badgeId].nome}" entregue para ${u.nome}!`);
        carregarJogadores();
      });

      item.querySelectorAll(".btn-rm-badge").forEach((btnRm) => {
        btnRm.addEventListener("click", async () => {
          const badgeId = btnRm.dataset.badge;
          if (!confirm(`Remover a badge "${mapaBadges[badgeId]?.nome}" de ${u.nome}?`)) return;
          await updateDoc(doc(db, "usuarios", docSnap.id), {
            badges: arrayRemove(badgeId)
          });
          mostrarToast("Badge removida.");
          carregarJogadores();
        });
      });

      listaJogadoresEl.appendChild(item);
    });
  } catch (erro) {
    console.error("Erro ao carregar jogadores:", erro);
  }
}

// === 6. GERENCIAR SISTEMAS ===
const formSistema = document.getElementById("form-sistema");
const formSistemaTitulo = document.getElementById("form-sistema-titulo");
const btnCancelarSisEdit = document.getElementById("btn-cancelar-sis-edit");
const listaSistemasAdminEl = document.getElementById("admin-lista-sistemas");

const inputSisArquivo = document.getElementById("sis-imagem-arquivo");
const inputSisBase64 = document.getElementById("sis-imagem-base64");
const previewSisImg = document.getElementById("preview-sis-imagem");

if (inputSisArquivo) {
  inputSisArquivo.addEventListener("change", async (e) => {
    const arquivo = e.target.files[0];
    if (!arquivo) return;
    try {
      const base64 = await comprimirImagem(arquivo, 500, 0.75);
      inputSisBase64.value = base64;
      previewSisImg.src = base64;
      previewSisImg.classList.remove("hidden");
    } catch (erro) {
      console.error("Erro ao processar capa do sistema:", erro);
      mostrarToast("Erro ao carregar imagem.", "erro");
    }
  });
}

async function carregarSistemasAdmin() {
  if (!listaSistemasAdminEl) return;
  try {
    const snap = await getDocs(collection(db, "sistemas"));
    listaSistemasAdminEl.innerHTML = "";

    if (snap.empty) {
      listaSistemasAdminEl.innerHTML = `<p class="status-msg">Nenhum sistema extra cadastrado pelo painel ainda.</p>`;
      return;
    }

    snap.forEach((docSnap) => {
      const s = { id: docSnap.id, ...docSnap.data() };
      const item = document.createElement("div");
      item.className = "admin-card";
      item.innerHTML = `
        <div style="display: flex; align-items: center; gap: 14px;">
          ${s.imagem ? `<img src="${s.imagem}" alt="${s.nome}" style="width: 72px; height: 48px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border);" />` : ""}
          <div>
            <strong>${s.nome}</strong>
            <p class="status-msg">${s.descricao || ""}</p>
          </div>
        </div>
        <div class="admin-card-actions">
          <button class="btn btn-outline btn-editar-sis">Editar</button>
          <button class="btn btn-primary btn-excluir-sis">Excluir</button>
        </div>
      `;

      item.querySelector(".btn-editar-sis").addEventListener("click", () => preencherEdicaoSistema(s));
      item.querySelector(".btn-excluir-sis").addEventListener("click", async () => {
        if (!confirm(`Excluir o sistema "${s.nome}"?`)) return;
        await deleteDoc(doc(db, "sistemas", s.id));
        mostrarToast("Sistema excluído.");
        carregarSistemasAdmin();
      });

      listaSistemasAdminEl.appendChild(item);
    });
  } catch (erro) {
    console.error("Erro ao carregar sistemas:", erro);
  }
}

if (formSistema) {
  formSistema.addEventListener("submit", async (e) => {
    e.preventDefault();
    const idEdit = document.getElementById("sistema-id-edit").value;
    const imagem = inputSisBase64.value;

    if (!imagem) {
      mostrarToast("Escolha uma imagem de capa para o sistema.", "erro");
      return;
    }

    const dados = {
      nome: document.getElementById("sis-nome").value.trim(),
      descricao: document.getElementById("sis-descricao").value.trim(),
      imagem
    };

    try {
      if (idEdit) {
        await updateDoc(doc(db, "sistemas", idEdit), dados);
        mostrarToast("Sistema atualizado!");
      } else {
        await addDoc(collection(db, "sistemas"), {
          ...dados,
          criadoEm: serverTimestamp()
        });
        mostrarToast("Sistema adicionado!");
      }
      resetarFormSistema();
      carregarSistemasAdmin();
    } catch (erro) {
      console.error("Erro ao salvar sistema:", erro);
      mostrarToast("Erro ao salvar sistema. Verifique as regras do Firestore.", "erro");
    }
  });
}

function preencherEdicaoSistema(s) {
  document.getElementById("sistema-id-edit").value = s.id;
  document.getElementById("sis-nome").value = s.nome || "";
  document.getElementById("sis-descricao").value = s.descricao || "";
  inputSisArquivo.value = "";
  inputSisBase64.value = s.imagem || "";

  if (s.imagem) {
    previewSisImg.src = s.imagem;
    previewSisImg.classList.remove("hidden");
  } else {
    previewSisImg.classList.add("hidden");
  }

  formSistemaTitulo.textContent = `Editando: ${s.nome}`;
  btnCancelarSisEdit.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetarFormSistema() {
  formSistema.reset();
  document.getElementById("sistema-id-edit").value = "";
  inputSisBase64.value = "";
  previewSisImg.classList.add("hidden");
  formSistemaTitulo.textContent = "Adicionar Novo Sistema";
  btnCancelarSisEdit.classList.add("hidden");
}

if (btnCancelarSisEdit) {
  btnCancelarSisEdit.addEventListener("click", resetarFormSistema);
}

// === 7. CRIADOR DE BADGES ===
const formBadge = document.getElementById("form-badge");
const formBadgeTitulo = document.getElementById("form-badge-titulo");
const btnCancelarBadgeEdit = document.getElementById("btn-cancelar-badge-edit");
const listaBadgesAdminEl = document.getElementById("admin-lista-badges");

const inputBadgeArquivo = document.getElementById("badge-imagem-arquivo");
const inputBadgeBase64 = document.getElementById("badge-imagem-base64");
const previewBadgeImg = document.getElementById("preview-badge-imagem");

if (inputBadgeArquivo) {
  inputBadgeArquivo.addEventListener("change", async (e) => {
    const arquivo = e.target.files[0];
    if (!arquivo) return;
    try {
      const base64 = await comprimirImagemBadge(arquivo);
      inputBadgeBase64.value = base64;
      previewBadgeImg.src = base64;
      previewBadgeImg.classList.remove("hidden");
    } catch (erro) {
      console.error("Erro ao processar arte da badge:", erro);
      mostrarToast("Erro ao carregar imagem da badge.", "erro");
    }
  });
}

async function carregarBadgesAdmin() {
  mapaBadges = await carregarBadgesMapa();
  if (!listaBadgesAdminEl) return;

  const lista = Object.values(mapaBadges);
  listaBadgesAdminEl.innerHTML = "";

  if (lista.length === 0) {
    listaBadgesAdminEl.innerHTML = `<p class="status-msg">Nenhuma badge criada ainda.</p>`;
    return;
  }

  lista.forEach((b) => {
    const item = document.createElement("div");
    item.className = "admin-card";
    const metaTexto = b.sessoesMinimas > 0 ? `Auto: ${b.sessoesMinimas} sessões` : "Entrega manual";

    item.innerHTML = `
      <div style="display: flex; align-items: center; gap: 14px; flex: 1;">
        <div class="badge-card-media">${renderizarMidiaBadge(b, 44)}</div>
        <div>
          <strong>${b.nome}</strong>
          <span class="badge-mini">${metaTexto}</span>
          <p class="status-msg">${b.desc || ""}</p>
          ${b.lore ? `<p class="badge-lore" style="margin-top: 4px;">"${b.lore}"</p>` : ""}
        </div>
      </div>
      <div class="admin-card-actions">
        <button class="btn btn-outline btn-editar-badge">Editar</button>
        <button class="btn btn-primary btn-excluir-badge">Excluir</button>
      </div>
    `;

    item.querySelector(".btn-editar-badge").addEventListener("click", () => preencherEdicaoBadge(b));
    item.querySelector(".btn-excluir-badge").addEventListener("click", async () => {
      if (!confirm(`Excluir a badge "${b.nome}"?`)) return;
      await deleteDoc(doc(db, "badges", b.id));
      mostrarToast("Badge excluída.");
      await carregarBadgesAdmin();
      carregarJogadores();
    });

    listaBadgesAdminEl.appendChild(item);
  });
}

if (formBadge) {
  formBadge.addEventListener("submit", async (e) => {
    e.preventDefault();
    const idEdit = document.getElementById("badge-id-edit").value;
    const imagem = inputBadgeBase64.value;

    if (!imagem) {
      mostrarToast("Escolha a imagem da badge.", "erro");
      return;
    }

    const dados = {
      nome: document.getElementById("badge-nome").value.trim(),
      sessoesMinimas: Number(document.getElementById("badge-sessoes").value) || 0,
      desc: document.getElementById("badge-desc").value.trim(),
      lore: document.getElementById("badge-lore").value.trim(),
      imagem
    };

    try {
      if (idEdit) {
        await updateDoc(doc(db, "badges", idEdit), dados);
        mostrarToast("Badge atualizada!");
      } else {
        await addDoc(collection(db, "badges"), {
          ...dados,
          criadoEm: serverTimestamp()
        });
        mostrarToast("Badge criada!");
      }
      resetarFormBadge();
      await carregarBadgesAdmin();
      carregarJogadores();
    } catch (erro) {
      console.error("Erro ao salvar badge:", erro);
      mostrarToast("Erro ao salvar badge. Verifique as regras do Firestore.", "erro");
    }
  });
}

function preencherEdicaoBadge(b) {
  document.getElementById("badge-id-edit").value = b.id;
  document.getElementById("badge-nome").value = b.nome || "";
  document.getElementById("badge-sessoes").value = b.sessoesMinimas ?? 0;
  document.getElementById("badge-desc").value = b.desc || "";
  document.getElementById("badge-lore").value = b.lore || "";
  inputBadgeArquivo.value = "";
  inputBadgeBase64.value = b.imagem || "";

  if (b.imagem) {
    previewBadgeImg.src = b.imagem;
    previewBadgeImg.classList.remove("hidden");
  } else {
    previewBadgeImg.classList.add("hidden");
  }

  formBadgeTitulo.textContent = `Editando Badge: ${b.nome}`;
  btnCancelarBadgeEdit.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetarFormBadge() {
  formBadge.reset();
  document.getElementById("badge-id-edit").value = "";
  inputBadgeBase64.value = "";
  previewBadgeImg.classList.add("hidden");
  formBadgeTitulo.textContent = "Criar Nova Badge";
  btnCancelarBadgeEdit.classList.add("hidden");
}

if (btnCancelarBadgeEdit) {
  btnCancelarBadgeEdit.addEventListener("click", resetarFormBadge);
}

// === 8. FINANCEIRO E EXPORTAÇÃO CSV ===
let registrosFinanceiros = [];
const listaFinEl = document.getElementById("admin-lista-financeiro");
const inputFiltroMesFin = document.getElementById("filtro-mes-financeiro");
const btnLimparMesFin = document.getElementById("btn-limpar-mes-fin");
const btnExportarCsv = document.getElementById("btn-exportar-csv");

async function carregarFinanceiro() {
  if (!listaFinEl) return;
  try {
    const q = query(collection(db, "financeiro"), orderBy("criadoEm", "desc"));
    const snap = await getDocs(q);
    registrosFinanceiros = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderizarFinanceiro();
  } catch (erro) {
    console.error("Erro ao carregar financeiro:", erro);
    listaFinEl.innerHTML = `<p class="status-msg">Erro ao carregar dados financeiros.</p>`;
  }
}

function obterRegistrosFiltrados() {
  const mesSelecionado = inputFiltroMesFin?.value || "";
  if (!mesSelecionado) return registrosFinanceiros;
  return registrosFinanceiros.filter((r) => r.mesAno === mesSelecionado);
}

function renderizarFinanceiro() {
  if (!listaFinEl) return;

  const filtrados = obterRegistrosFiltrados();
  const totalPeriodo = filtrados.reduce((acc, r) => acc + Number(r.valor || 0), 0);
  const totalGeral = registrosFinanceiros.reduce((acc, r) => acc + Number(r.valor || 0), 0);

  document.getElementById("fin-total-periodo").textContent = formatarMoeda(totalPeriodo);
  document.getElementById("fin-total-geral").textContent = formatarMoeda(totalGeral);
  document.getElementById("fin-qtd-registros").textContent = filtrados.length;

  listaFinEl.innerHTML = "";
  if (filtrados.length === 0) {
    listaFinEl.innerHTML = `<p class="status-msg">Nenhum pagamento registrado neste período.</p>`;
    return;
  }

  filtrados.forEach((r) => {
    const item = document.createElement("div");
    item.className = "admin-card";
    item.innerHTML = `
      <div>
        <strong>${r.jogadorNome}</strong> → <span class="badge-mini">${r.mesaNome}</span>
        <span class="badge-mini">${r.sistema}</span>
        <span class="badge-mini" style="color: ${r.tipo === "Pix" ? "var(--online)" : "var(--text-muted)"};">${r.tipo}</span>
        <p class="status-msg">Data: ${r.dataFormatada || "-"} | Valor: <strong>${formatarMoeda(r.valor)}</strong></p>
      </div>
      <div class="admin-card-actions">
        <button class="btn btn-outline btn-excluir-fin">Excluir</button>
      </div>
    `;

    item.querySelector(".btn-excluir-fin").addEventListener("click", async () => {
      if (!confirm(`Remover este registro financeiro de ${r.jogadorNome}?`)) return;
      await deleteDoc(doc(db, "financeiro", r.id));
      mostrarToast("Registro removido.");
      carregarFinanceiro();
    });

    listaFinEl.appendChild(item);
  });
}

if (inputFiltroMesFin) {
  inputFiltroMesFin.addEventListener("change", renderizarFinanceiro);
}

if (btnLimparMesFin) {
  btnLimparMesFin.addEventListener("click", () => {
    if (inputFiltroMesFin) inputFiltroMesFin.value = "";
    renderizarFinanceiro();
  });
}

if (btnExportarCsv) {
  btnExportarCsv.addEventListener("click", () => {
    const dados = obterRegistrosFiltrados();
    if (dados.length === 0) {
      mostrarToast("Não há registros para exportar.", "erro");
      return;
    }

    const cabecalho = ["Data", "Jogador", "Mesa", "Sistema", "Tipo", "Valor (R$)"];
    const linhas = dados.map((r) => [
      r.dataFormatada || "",
      `"${(r.jogadorNome || "").replace(/"/g, '""')}"`,
      `"${(r.mesaNome || "").replace(/"/g, '""')}"`,
      `"${(r.sistema || "").replace(/"/g, '""')}"`,
      r.tipo || "Pix",
      Number(r.valor || 0).toFixed(2).replace(".", ",")
    ]);

    const csv = "\uFEFF" + [cabecalho.join(";"), ...linhas.map((l) => l.join(";"))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    const sufixo = inputFiltroMesFin?.value || "completo";
    a.href = url;
    a.download = `financeiro-mesas-${sufixo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });
}