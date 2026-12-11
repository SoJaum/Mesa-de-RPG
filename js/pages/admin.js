import { db, auth } from "../core/firebase-config.js";
import { META_SESSAO_GRATIS, calcularNovasBadges } from "../core/gamificacao.js";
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
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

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
  if (user) {
    telaLogin.classList.add("hidden");
    painelAdmin.classList.remove("hidden");
    document.getElementById("admin-email-info").textContent = `Logado como: ${user.email}`;
    carregarTudo();
  } else {
    telaLogin.classList.remove("hidden");
    painelAdmin.classList.add("hidden");
  }
});

document.getElementById("form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await signInWithEmailAndPassword(
      auth,
      document.getElementById("login-email").value.trim(),
      document.getElementById("login-senha").value
    );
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

function carregarTudo() {
  carregarMesasAdmin();
  carregarFila();
  carregarPedidosCustom();
  carregarJogadores();
  carregarSistemasAdmin();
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

  const badges = calcularNovasBadges(novasSessoes, dados.badges || []);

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

    snap.forEach((docSnap) => {
      const i = docSnap.data();
      const item = document.createElement("div");
      item.className = "admin-card";
      item.innerHTML = `
        <div>
          <strong>${i.jogadorNome}</strong> → <span class="badge-mini">${i.mesaNome}</span>
          <span class="badge-mini">${i.ehConvidado ? "Convidado" : "Conta Registrada"}</span>
          ${i.usarCreditoGratis ? `<span class="badge-mini" style="color: var(--online);">Quer usar Sessão Grátis</span>` : ""}
          <p class="status-msg">Contato: ${i.contato} | Disponibilidade: ${i.disponibilidade}</p>
          ${i.observacoes ? `<p class="status-msg">Obs: ${i.observacoes}</p>` : ""}
        </div>
        <div class="admin-card-actions">
          ${i.userId ? `<button class="btn btn-success btn-confirmar">Confirmar Sessão (+1)</button>` : ""}
          <button class="btn btn-outline btn-remover">Remover</button>
        </div>
      `;

      const btnConfirmar = item.querySelector(".btn-confirmar");
      if (btnConfirmar) {
        btnConfirmar.addEventListener("click", async () => {
          if (!confirm(`Confirmar que ${i.jogadorNome} jogou "${i.mesaNome}"?`)) return;
          await registrarSessaoConcluida(i.userId, i.mesaNome, i.mesaSistema, i.usarCreditoGratis);
          await deleteDoc(doc(db, "inscricoes", docSnap.id));
          carregarFila();
        });
      }

      item.querySelector(".btn-remover").addEventListener("click", async () => {
        if (!confirm("Remover esta inscrição?")) return;
        await deleteDoc(doc(db, "inscricoes", docSnap.id));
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

    snap.forEach((docSnap) => {
      const u = docSnap.data();
      const item = document.createElement("div");
      item.className = "admin-card";
      item.innerHTML = `
        <div>
          <strong>${u.nome}</strong> <span class="badge-mini">${u.contato}</span>
          <p class="status-msg">
            Sessões: <strong>${u.sessoesJogadas || 0}</strong> |
            Créditos grátis: <strong>${u.creditosGratis || 0}</strong> |
            Badges: ${(u.badges || []).length}
          </p>
        </div>
        <div class="admin-card-actions">
          <button class="btn btn-success btn-add-sessao">+1 Sessão Manual</button>
        </div>
      `;

      item.querySelector(".btn-add-sessao").addEventListener("click", async () => {
        const nomeMesa = prompt("Qual mesa/aventura foi jogada?", "Sessão Avulsa");
        if (!nomeMesa) return;
        const sistema = prompt("Qual sistema?", "RPG");
        await registrarSessaoConcluida(docSnap.id, nomeMesa, sistema || "RPG", false);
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