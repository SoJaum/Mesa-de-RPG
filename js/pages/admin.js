import { db, auth } from "../core/firebase-config.js";
import {
  carregarBadgesMapa,
  calcularNovasBadges,
  renderizarMidiaBadge
} from "../core/gamificacao.js";
import { SISTEMAS } from "../core/sistemas.js";
import {
  EMAIL_SUPER_ADMIN,
  MESTRE_PADRAO_SLUG,
  buscarMestrePorEmail,
  buscarMestrePorSlug,
  obterConfigFidelidade
} from "../core/mestres.js";
import { mostrarToast, formatarMoeda } from "../core/ui.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  getDocs,
  getDoc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  where,
  arrayUnion,
  arrayRemove,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { formatarDataEvento, gerarLinkGoogleAgenda } from "../core/eventos.js";
import { gerarCarrosselEvento } from "../core/gerador-posts.js";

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

let mestreLogado = null;
let isSuperAdmin = false;
let mapaBadges = {};

function ordenarPorCriadoEmDesc(lista) {
  return lista.sort((a, b) => {
    const ta = a.criadoEm?.toMillis ? a.criadoEm.toMillis() : 0;
    const tb = b.criadoEm?.toMillis ? b.criadoEm.toMillis() : 0;
    return tb - ta;
  });
}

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

// === AUTH MULTI-MESTRE ===
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    mestreLogado = null;
    isSuperAdmin = false;
    telaLogin.classList.remove("hidden");
    painelAdmin.classList.add("hidden");
    return;
  }

  const email = user.email.toLowerCase();
  isSuperAdmin = email === EMAIL_SUPER_ADMIN;

  let perfilMestre = await buscarMestrePorEmail(email);

  if (!perfilMestre && isSuperAdmin) {
    const jaumRef = doc(db, "mestres", MESTRE_PADRAO_SLUG);
    const jaumSnap = await getDoc(jaumRef);
    if (!jaumSnap.exists()) {
      await setDoc(jaumRef, {
        nome: "do Jaum",
        email: EMAIL_SUPER_ADMIN,
        ativo: true,
        modalidades: "Online & Presencial",
        chavePix: "5d1afc69-335c-42d4-b40e-80f44273fdaa",
        whatsapp: "5541997534886",
        discord: "@turtlef14",
        fidelidade: {
          ativa: true,
          meta: 5,
          regras: "A cada 5 sessões jogadas com o Jaum, você ganha 1 sessão grátis."
        },
        criadoEm: serverTimestamp()
      });
    }
    perfilMestre = await buscarMestrePorSlug(MESTRE_PADRAO_SLUG);
  }

  if (!perfilMestre) {
    telaLogin.classList.remove("hidden");
    painelAdmin.classList.add("hidden");
    mostrarToast("Acesso restrito. Esta conta não está autorizada como Mestre.", "erro");
    return;
  }

  mestreLogado = perfilMestre;
  telaLogin.classList.add("hidden");
  painelAdmin.classList.remove("hidden");

  document.getElementById("admin-email-info").textContent =
    `Mestre: ${mestreLogado.nome} (${email})`;

  const linkPagina = document.getElementById("link-minha-pagina");
  if (linkPagina) linkPagina.href = `./mestre.html?m=${encodeURIComponent(mestreLogado.id)}`;

  const btnTabMestres = document.getElementById("btn-tab-mestres");
  if (btnTabMestres) btnTabMestres.classList.toggle("hidden", !isSuperAdmin);

  carregarTudo();
});

let modoPrimeiroAcesso = false;
const tabAdminEntrar = document.getElementById("tab-admin-entrar");
const tabAdminPrimeiro = document.getElementById("tab-admin-primeiro");

tabAdminEntrar?.addEventListener("click", () => {
  modoPrimeiroAcesso = false;
  tabAdminEntrar.classList.add("active");
  tabAdminPrimeiro?.classList.remove("active");
});

tabAdminPrimeiro?.addEventListener("click", () => {
  modoPrimeiroAcesso = true;
  tabAdminPrimeiro.classList.add("active");
  tabAdminEntrar?.classList.remove("active");
});

// === LINK DE CONVITE (PREENCHE PRIMEIRO ACESSO AUTOMATICAMENTE) ===
const paramsUrl = new URLSearchParams(window.location.search);
const emailConvite = paramsUrl.get("convite");

if (emailConvite) {
  modoPrimeiroAcesso = true;
  tabAdminPrimeiro?.classList.add("active");
  tabAdminEntrar?.classList.remove("active");

  const inputEmailLogin = document.getElementById("login-email");
  const inputSenhaLogin = document.getElementById("login-senha");

  if (inputEmailLogin) inputEmailLogin.value = emailConvite.trim().toLowerCase();
  if (inputSenhaLogin) inputSenhaLogin.focus();
}

document.getElementById("form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim().toLowerCase();
  const senha = document.getElementById("login-senha").value;

  try {
    if (modoPrimeiroAcesso) {
      const autorizado = await buscarMestrePorEmail(email);
      if (!autorizado) {
        mostrarToast("Este e-mail ainda não foi autorizado como Mestre.", "erro");
        return;
      }

      await createUserWithEmailAndPassword(auth, email, senha);
      mostrarToast("Conta de Mestre ativada com sucesso!");
    } else {
      await signInWithEmailAndPassword(auth, email, senha);
    }
    e.target.reset();
  } catch (erro) {
    console.error("Erro Login Admin:", erro.code, erro.message);
    if (erro.code === "auth/email-already-in-use") {
      mostrarToast("Esse e-mail já tem conta! Use a aba 'Já tenho conta'.", "erro");
    } else {
      mostrarToast(`Erro no login: ${erro.code}`, "erro");
    }
  }
});

document.getElementById("btn-logout").addEventListener("click", () => signOut(auth));

// === ABAS ===
document.querySelectorAll("#painel-admin .tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#painel-admin .tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach((c) => c.classList.add("hidden"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.remove("hidden");
  });
});

async function carregarTudo() {
  await carregarBadgesAdmin();
  carregarMinhaPagina();
  carregarEventosAdmin();
  carregarMesasAdmin();
  carregarFila();
  carregarPedidosCustom();
  carregarJogadores();
  carregarSistemasAdmin();
  carregarFinanceiro();
  if (isSuperAdmin) carregarMestresAdmin();
}

// === 1. MESAS DO MESTRE ===
async function carregarMesasAdmin() {
  if (!mestreLogado) return;
  try {
    const q = query(collection(db, "mesas"), where("mestreId", "==", mestreLogado.id));
    const snap = await getDocs(q);
    listaMesasEl.innerHTML = "";
    if (snap.empty) {
      listaMesasEl.innerHTML = `<p class="status-msg">Nenhuma mesa cadastrada ainda.</p>`;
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
            Limite: <strong>${m.filaMax || "∞"} vagas</strong>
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
  if (!mestreLogado) return;
  const idEdit = document.getElementById("mesa-id-edit").value;
  const dados = {
    mestreId: mestreLogado.id,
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
    eventoId: document.getElementById("mesa-evento")?.value || "",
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
    mostrarToast("Erro ao salvar mesa.", "erro");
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
  const selEv = document.getElementById("mesa-evento");
  if (selEv) selEv.value = m.eventoId || "";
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

// === 2. REGISTRAR SESSÃO E FIDELIDADE POR MESTRE ===
async function registrarSessaoConcluida(userId, mesaNome, sistema, usouCredito = false) {
  const userRef = doc(db, "usuarios", userId);
  const snap = await getDoc(userRef);
  if (!snap.exists()) return;

  const dados = snap.data();
  const cfg = obterConfigFidelidade(mestreLogado);
  const fidelidadeAtual = { ...(dados.fidelidade || {}) };

  const atualMestre = fidelidadeAtual[mestreLogado.id] || {
    sessoes: mestreLogado.id === "jaum" ? (dados.sessoesJogadas || 0) : 0,
    creditos: mestreLogado.id === "jaum" ? (dados.creditosGratis || 0) : 0
  };

  const novasSessoesMestre = (atualMestre.sessoes || 0) + 1;
  let novosCreditosMestre = atualMestre.creditos || 0;

  if (usouCredito && novosCreditosMestre > 0) novosCreditosMestre -= 1;
  if (cfg.ativa && novasSessoesMestre % cfg.meta === 0) novosCreditosMestre += 1;

  fidelidadeAtual[mestreLogado.id] = {
    mestreNome: mestreLogado.nome,
    sessoes: novasSessoesMestre,
    creditos: novosCreditosMestre
  };

  const novasSessoesGlobais = (dados.sessoesJogadas || 0) + 1;
  const badges = calcularNovasBadges(novasSessoesGlobais, dados.badges || [], mapaBadges);

  await updateDoc(userRef, {
    sessoesJogadas: novasSessoesGlobais,
    fidelidade: fidelidadeAtual,
    badges,
    historico: arrayUnion({
      mesaNome,
      sistema: sistema || "RPG",
      mestreNome: mestreLogado.nome,
      data: new Date().toLocaleDateString("pt-BR")
    })
  });

  mostrarToast(`Sessão registrada! ${dados.nome} agora tem ${novasSessoesMestre} sessões com você.`);
  carregarJogadores();
}

// === 3. FILA DE INSCRIÇÕES ===
async function carregarFila() {
  if (!mestreLogado) return;
  try {
    const q = query(collection(db, "inscricoes"), where("mestreId", "==", mestreLogado.id));
    const snap = await getDocs(q);
    listaFilaEl.innerHTML = "";
    if (snap.empty) {
      listaFilaEl.innerHTML = `<p class="status-msg">Ninguém na fila ainda.</p>`;
      return;
    }

    const lista = ordenarPorCriadoEmDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    const agora = Date.now();

    lista.forEach((i) => {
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

      const btnMartelo = item.querySelector(".btn-bater-martelo");
      if (btnMartelo) {
        btnMartelo.addEventListener("click", async () => {
          if (!confirm(`Confirmar pagamento e travar a vaga de ${i.jogadorNome}?`)) return;
          await updateDoc(doc(db, "inscricoes", i.id), { status: "confirmado" });
          if (i.reservaId) {
            await updateDoc(doc(db, "reservas", i.reservaId), { status: "confirmado" });
          }

          const hoje = new Date();
          const mesAno = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
          const qtdVagas = Number(i.qtdVagas || 1);
          const valorFinal = i.usarCreditoGratis && qtdVagas === 1 ? 0 : Number(i.valor || 0);

          await addDoc(collection(db, "financeiro"), {
            mestreId: mestreLogado.id,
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

      const btnConfirmar = item.querySelector(".btn-confirmar");
      if (btnConfirmar) {
        btnConfirmar.addEventListener("click", async () => {
          if (!confirm(`Confirmar que ${i.jogadorNome} jogou "${i.mesaNome}"?`)) return;
          await registrarSessaoConcluida(i.userId, i.mesaNome, i.mesaSistema, i.usarCreditoGratis);
          await deleteDoc(doc(db, "inscricoes", i.id));
          if (i.reservaId) await deleteDoc(doc(db, "reservas", i.reservaId));
          carregarFila();
        });
      }

      item.querySelector(".btn-remover").addEventListener("click", async () => {
        if (!confirm("Remover esta inscrição e liberar a vaga?")) return;
        await deleteDoc(doc(db, "inscricoes", i.id));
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
  if (!mestreLogado) return;
  try {
    const q = query(collection(db, "pedidos_custom"), where("mestreId", "==", mestreLogado.id));
    const snap = await getDocs(q);
    listaCustomEl.innerHTML = "";
    if (snap.empty) {
      listaCustomEl.innerHTML = `<p class="status-msg">Nenhum pedido custom ainda.</p>`;
      return;
    }

    const lista = ordenarPorCriadoEmDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));

    lista.forEach((p) => {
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
        await deleteDoc(doc(db, "pedidos_custom", p.id));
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
  if (!mestreLogado) return;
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
      const fidMestre = (u.fidelidade || {})[mestreLogado.id] || {
        sessoes: mestreLogado.id === "jaum" ? (u.sessoesJogadas || 0) : 0,
        creditos: mestreLogado.id === "jaum" ? (u.creditosGratis || 0) : 0
      };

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
            Sessões com você: <strong>${fidMestre.sessoes || 0}</strong> |
            Créditos grátis com você: <strong>${fidMestre.creditos || 0}</strong>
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

// === 6. SISTEMAS (COMPARTILHADOS) ===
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
    } catch {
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
        await addDoc(collection(db, "sistemas"), { ...dados, criadoEm: serverTimestamp() });
        mostrarToast("Sistema adicionado!");
      }
      resetarFormSistema();
      carregarSistemasAdmin();
      carregarCheckboxesSistemas();
    } catch {
      mostrarToast("Erro ao salvar sistema.", "erro");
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

btnCancelarSisEdit?.addEventListener("click", resetarFormSistema);

// === 7. CRIADOR DE BADGES (COMPARTILHADAS + DO MESTRE) ===
const formBadge = document.getElementById("form-badge");
const formBadgeTitulo = document.getElementById("form-badge-titulo");
const btnCancelarBadgeEdit = document.getElementById("btn-cancelar-badge-edit");
const listaBadgesAdminEl = document.getElementById("admin-lista-badges");
const inputBadgeArquivo = document.getElementById("badge-imagem-arquivo");
const inputBadgeBase64 = document.getElementById("badge-imagem-base64");
const previewBadgeImg = document.getElementById("preview-badge-imagem");

inputBadgeArquivo?.addEventListener("change", async (e) => {
  const arquivo = e.target.files[0];
  if (!arquivo) return;
  try {
    const base64 = await comprimirImagemBadge(arquivo);
    inputBadgeBase64.value = base64;
    previewBadgeImg.src = base64;
    previewBadgeImg.classList.remove("hidden");
  } catch {
    mostrarToast("Erro ao carregar imagem da badge.", "erro");
  }
});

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
    const podeEditar = isSuperAdmin || !b.criadorMestreId || b.criadorMestreId === mestreLogado?.id;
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
        ${podeEditar ? `<button class="btn btn-outline btn-editar-badge">Editar</button><button class="btn btn-primary btn-excluir-badge">Excluir</button>` : ""}
      </div>
    `;

    item.querySelector(".btn-editar-badge")?.addEventListener("click", () => preencherEdicaoBadge(b));
    item.querySelector(".btn-excluir-badge")?.addEventListener("click", async () => {
      if (!confirm(`Excluir a badge "${b.nome}"?`)) return;
      await deleteDoc(doc(db, "badges", b.id));
      mostrarToast("Badge excluída.");
      await carregarBadgesAdmin();
      carregarJogadores();
    });

    listaBadgesAdminEl.appendChild(item);
  });
}

formBadge?.addEventListener("submit", async (e) => {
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
    imagem,
    criadorMestreId: mestreLogado?.id || "jaum"
  };

  try {
    if (idEdit) {
      await updateDoc(doc(db, "badges", idEdit), dados);
      mostrarToast("Badge atualizada!");
    } else {
      await addDoc(collection(db, "badges"), { ...dados, criadoEm: serverTimestamp() });
      mostrarToast("Badge criada!");
    }
    resetarFormBadge();
    await carregarBadgesAdmin();
    carregarJogadores();
  } catch {
    mostrarToast("Erro ao salvar badge.", "erro");
  }
});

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

btnCancelarBadgeEdit?.addEventListener("click", resetarFormBadge);

// === 8. FINANCEIRO DO MESTRE ===
let registrosFinanceiros = [];
const listaFinEl = document.getElementById("admin-lista-financeiro");
const inputFiltroMesFin = document.getElementById("filtro-mes-financeiro");
const btnLimparMesFin = document.getElementById("btn-limpar-mes-fin");
const btnExportarCsv = document.getElementById("btn-exportar-csv");

async function carregarFinanceiro() {
  if (!listaFinEl || !mestreLogado) return;
  try {
    const q = query(collection(db, "financeiro"), where("mestreId", "==", mestreLogado.id));
    const snap = await getDocs(q);
    registrosFinanceiros = ordenarPorCriadoEmDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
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

inputFiltroMesFin?.addEventListener("change", renderizarFinanceiro);
btnLimparMesFin?.addEventListener("click", () => {
  if (inputFiltroMesFin) inputFiltroMesFin.value = "";
  renderizarFinanceiro();
});

btnExportarCsv?.addEventListener("click", () => {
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
  a.href = url;
  a.download = `financeiro-${mestreLogado?.id || "mestre"}-${inputFiltroMesFin?.value || "completo"}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});

// === 9. MINHA PÁGINA, PIX E FIDELIDADE ===
const formPerfilMestre = document.getElementById("form-perfil-mestre");
const inputMpAvatar = document.getElementById("mp-avatar-arquivo");
const inputMpAvatarB64 = document.getElementById("mp-avatar-base64");
const previewMpAvatar = document.getElementById("preview-mp-avatar");

const inputMpQr = document.getElementById("mp-qr-arquivo");
const inputMpQrB64 = document.getElementById("mp-qr-base64");
const previewMpQr = document.getElementById("preview-mp-qr");

inputMpAvatar?.addEventListener("change", async (e) => {
  const arq = e.target.files[0];
  if (!arq) return;
  const b64 = await comprimirImagem(arq, 300, 0.8);
  inputMpAvatarB64.value = b64;
  previewMpAvatar.src = b64;
  previewMpAvatar.classList.remove("hidden");
});

inputMpQr?.addEventListener("change", async (e) => {
  const arq = e.target.files[0];
  if (!arq) return;
  const b64 = await comprimirImagem(arq, 400, 0.85);
  inputMpQrB64.value = b64;
  previewMpQr.src = b64;
  previewMpQr.classList.remove("hidden");
});

async function carregarCheckboxesSistemas() {
  const container = document.getElementById("mp-lista-sistemas-check");
  if (!container || !mestreLogado) return;

  const snap = await getDocs(collection(db, "sistemas"));
  const nomes = new Set(SISTEMAS.map((s) => s.nome));
  snap.forEach((d) => {
    if (d.data().nome) nomes.add(d.data().nome.trim());
  });

  const marcados = new Set((mestreLogado.sistemas || []).map((n) => n.toLowerCase()));
  container.innerHTML = "";

  const listaOrdenada = Array.from(nomes).sort();

  listaOrdenada.forEach((nome) => {
    const label = document.createElement("label");
    label.className = "badge-mini";
    label.style.cssText = "display:inline-flex; align-items:center; gap:6px; padding:6px 10px; cursor:pointer;";
    label.innerHTML = `
      <input type="checkbox" class="check-sis-mestre" value="${nome}" ${marcados.has(nome.toLowerCase()) ? "checked" : ""} />
      <span>${nome}</span>
    `;
    container.appendChild(label);
  });

  const datalist = document.getElementById("lista-sistemas-datalist");
  if (datalist) {
    datalist.innerHTML = listaOrdenada.map((n) => `<option value="${n}"></option>`).join("");
  }
}

async function carregarMinhaPagina() {
  if (!mestreLogado || !formPerfilMestre) return;
  const fid = obterConfigFidelidade(mestreLogado);
  const redes = mestreLogado.redes || {};

  document.getElementById("mp-nome").value = mestreLogado.nome || "";
  document.getElementById("mp-modalidades").value = mestreLogado.modalidades || "";
  document.getElementById("mp-bio").value = mestreLogado.bio || "";
  document.getElementById("mp-pix").value = mestreLogado.chavePix || "";
  document.getElementById("mp-whatsapp").value = mestreLogado.whatsapp || "";
  document.getElementById("mp-discord").value = mestreLogado.discord || "";
  document.getElementById("mp-tiktok").value = redes.tiktok || "";
  document.getElementById("mp-youtube").value = redes.youtube || "";
  document.getElementById("mp-instagram").value = redes.instagram || "";
  document.getElementById("mp-itch").value = redes.itch || "";

  document.getElementById("mp-fid-ativa").checked = fid.ativa;
  document.getElementById("mp-fid-meta").value = fid.meta;
  document.getElementById("mp-fid-regras").value = fid.regras;

  inputMpAvatarB64.value = mestreLogado.avatar || "";
  if (mestreLogado.avatar) {
    previewMpAvatar.src = mestreLogado.avatar;
    previewMpAvatar.classList.remove("hidden");
  }

  inputMpQrB64.value = mestreLogado.qrCodePix || "";
  if (mestreLogado.qrCodePix) {
    previewMpQr.src = mestreLogado.qrCodePix;
    previewMpQr.classList.remove("hidden");
  }

  await carregarCheckboxesSistemas();
  renderizarCurriculoAdmin();
}

formPerfilMestre?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!mestreLogado) return;

  const sistemasEscolhidos = Array.from(document.querySelectorAll(".check-sis-mestre:checked")).map(
    (el) => el.value
  );

  const dados = {
    nome: document.getElementById("mp-nome").value.trim(),
    modalidades: document.getElementById("mp-modalidades").value.trim(),
    bio: document.getElementById("mp-bio").value.trim(),
    avatar: inputMpAvatarB64.value,
    qrCodePix: inputMpQrB64.value,
    chavePix: document.getElementById("mp-pix").value.trim(),
    whatsapp: document.getElementById("mp-whatsapp").value.trim(),
    discord: document.getElementById("mp-discord").value.trim(),
    redes: {
      tiktok: document.getElementById("mp-tiktok").value.trim(),
      youtube: document.getElementById("mp-youtube").value.trim(),
      instagram: document.getElementById("mp-instagram").value.trim(),
      itch: document.getElementById("mp-itch").value.trim()
    },
    fidelidade: {
      ativa: document.getElementById("mp-fid-ativa").checked,
      meta: Math.max(1, Number(document.getElementById("mp-fid-meta").value) || 5),
      regras: document.getElementById("mp-fid-regras").value.trim()
    },
    sistemas: sistemasEscolhidos
  };

  try {
    await updateDoc(doc(db, "mestres", mestreLogado.id), dados);
    mestreLogado = { ...mestreLogado, ...dados };
    mostrarToast("Sua página, Pix e regras de fidelidade foram salvos!");
  } catch (erro) {
    console.error("Erro ao salvar perfil do mestre:", erro);
    mostrarToast("Erro ao salvar configurações.", "erro");
  }
});

// === 10. GERENCIAR MESTRES (SUPER ADMIN) ===
const formNovoMestre = document.getElementById("form-novo-mestre");
const listaMestresAdminEl = document.getElementById("admin-lista-mestres");

async function carregarMestresAdmin() {
  if (!isSuperAdmin || !listaMestresAdminEl) return;
  const snap = await getDocs(collection(db, "mestres"));
  listaMestresAdminEl.innerHTML = "";

  snap.forEach((docSnap) => {
    const m = { id: docSnap.id, ...docSnap.data() };
    const item = document.createElement("div");
    item.className = `admin-card ${!m.ativo ? "inativa" : ""}`;
    item.innerHTML = `
      <div>
        <strong>${m.nome}</strong>
        <span class="badge-mini">?m=${m.id}</span>
        <span class="badge-mini">${m.ativo ? "Ativo no Hub" : "Oculto"}</span>
        <p class="status-msg">Login: ${m.email}</p>
      </div>
      <div class="admin-card-actions">
        <button type="button" class="btn btn-primary btn-copiar-convite">Copiar Convite</button>
        <a href="./mestre.html?m=${encodeURIComponent(m.id)}" target="_blank" class="btn btn-outline">Abrir Página</a>
        <button class="btn btn-outline btn-toggle-mestre">${m.ativo ? "Desativar" : "Ativar"}</button>
      </div>
    `;

    item.querySelector(".btn-toggle-mestre").addEventListener("click", async () => {
      await updateDoc(doc(db, "mestres", m.id), { ativo: !m.ativo });
      carregarMestresAdmin();
    });

    item.querySelector(".btn-copiar-convite").addEventListener("click", async () => {
      const baseUrl = `${window.location.origin}${window.location.pathname}`;
      const linkConvite = `${baseUrl}?convite=${encodeURIComponent(m.email)}`;

      try {
        await navigator.clipboard.writeText(linkConvite);
        mostrarToast(`Link de convite de ${m.nome} copiado!`);
      } catch {
        prompt("Copie o link de convite abaixo:", linkConvite);
      }
    });

    listaMestresAdminEl.appendChild(item);
  });
}

formNovoMestre?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isSuperAdmin) return;

  const slug = document
    .getElementById("nm-slug")
    .value.trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "");
  const nome = document.getElementById("nm-nome").value.trim();
  const email = document.getElementById("nm-email").value.trim().toLowerCase();

  if (!slug) {
    mostrarToast("Informe um slug válido (apenas letras, números e hífen).", "erro");
    return;
  }

  try {
    await setDoc(
      doc(db, "mestres", slug),
      {
        nome,
        email,
        ativo: true,
        fidelidade: {
          ativa: true,
          meta: 5,
          regras: `A cada 5 sessões jogadas com ${nome}, você ganha 1 sessão grátis.`
        },
        criadoEm: serverTimestamp()
      },
      { merge: true }
    );
    mostrarToast(`Mestre "${nome}" autorizado! Página: mestre.html?m=${slug}`);
    formNovoMestre.reset();
    carregarMestresAdmin();
  } catch (erro) {
    console.error("Erro ao autorizar mestre:", erro);
    mostrarToast("Erro ao cadastrar mestre.", "erro");
  }
});

// Migração única para vincular dados antigos ao slug "jaum"
document.getElementById("btn-migrar-jaum")?.addEventListener("click", async () => {
  if (!isSuperAdmin) return;
  if (!confirm('Vincular todas as mesas, reservas, inscrições, pedidos e financeiro sem mestreId ao perfil "jaum"?')) return;

  const colecoes = ["mesas", "reservas", "inscricoes", "pedidos_custom", "financeiro"];
  let totalAtualizados = 0;

  try {
    for (const colNome of colecoes) {
      const snap = await getDocs(collection(db, colNome));
      for (const d of snap.docs) {
        if (!d.data().mestreId) {
          await updateDoc(doc(db, colNome, d.id), { mestreId: MESTRE_PADRAO_SLUG });
          totalAtualizados += 1;
        }
      }
    }
    mostrarToast(`Migração concluída! ${totalAtualizados} registros vinculados a "jaum".`);
    carregarTudo();
  } catch (erro) {
    console.error("Erro na migração:", erro);
    mostrarToast("Erro durante a migração.", "erro");
  }
});
// === 11. EVENTOS COLABORATIVOS + GERADOR DE POSTS ===
const formEvento = document.getElementById("form-evento");
const formEventoTitulo = document.getElementById("form-evento-titulo");
const btnCancelarEvEdit = document.getElementById("btn-cancelar-ev-edit");
const listaEventosEl = document.getElementById("admin-lista-eventos");
const selectMesaEvento = document.getElementById("mesa-evento");

const modalPosts = document.getElementById("modal-posts-insta");
const previewPostsGrid = document.getElementById("preview-posts-grid");
let slidesGeradosAtual = [];

document.getElementById("fechar-modal-posts")?.addEventListener("click", () => {
  modalPosts?.classList.add("hidden");
});
modalPosts?.addEventListener("click", (e) => {
  if (e.target === modalPosts) modalPosts.classList.add("hidden");
});

document.getElementById("btn-baixar-todos-posts")?.addEventListener("click", () => {
  slidesGeradosAtual.forEach((s, idx) => {
    setTimeout(() => {
      const a = document.createElement("a");
      a.href = s.dataUrl;
      a.download = s.nomeArquivo;
      a.click();
    }, idx * 250);
  });
});

async function carregarEventosAdmin() {
  if (!listaEventosEl) return;
  try {
    const [snapEv, snapMesas, snapMestres] = await Promise.all([
      getDocs(collection(db, "eventos")),
      getDocs(collection(db, "mesas")),
      getDocs(collection(db, "mestres"))
    ]);

    const mapaMestres = {};
    snapMestres.forEach((d) => {
      mapaMestres[d.id] = d.data().nome || d.id;
    });

    const todasMesas = snapMesas.docs.map((d) => ({
      id: d.id,
      ...d.data(),
      mestreNome: mapaMestres[d.data().mestreId] || d.data().mestreId
    }));

    const eventos = snapEv.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.data || "").localeCompare(b.data || ""));

    // Atualiza o select de eventos no formulário de mesas
    if (selectMesaEvento) {
      const valorAtual = selectMesaEvento.value;
      selectMesaEvento.innerHTML = `<option value="">Nenhum evento (mesa avulsa)</option>`;
      eventos
        .filter((ev) => ev.ativo !== false)
        .forEach((ev) => {
          const opt = document.createElement("option");
          opt.value = ev.id;
          opt.textContent = `${ev.titulo} (${formatarDataEvento(ev.data)})`;
          selectMesaEvento.appendChild(opt);
        });
      selectMesaEvento.value = valorAtual;
    }

    listaEventosEl.innerHTML = "";
    if (eventos.length === 0) {
      listaEventosEl.innerHTML = `<p class="status-msg">Nenhum evento criado ainda.</p>`;
      return;
    }

    eventos.forEach((ev) => {
      const mesasDoEvento = todasMesas.filter((m) => m.eventoId === ev.id && m.ativa !== false);
      const podeGerenciar = isSuperAdmin || ev.criadorMestreId === mestreLogado?.id;
      const urlPublica = `${window.location.origin}${window.location.pathname.replace("admin.html", "")}evento.html?e=${ev.id}`;
      const linkAgenda = gerarLinkGoogleAgenda(ev, mesasDoEvento, urlPublica);

      const item = document.createElement("div");
      item.className = `admin-card ${ev.ativo === false ? "inativa" : ""}`;
      item.innerHTML = `
        <div style="flex: 1;">
          <strong>${ev.titulo}</strong>
          <span class="badge-mini">${formatarDataEvento(ev.data)} • ${ev.horaInicio || "14:00"}–${ev.horaFim || "19:00"}</span>
          <span class="badge-mini">${mesasDoEvento.length} ${mesasDoEvento.length === 1 ? "mesa" : "mesas"}</span>
          <span class="badge-mini">${ev.ativo === false ? "Oculto" : "Ativo"}</span>
          <p class="status-msg">Local: ${ev.local || "-"} | Criado por: ${mapaMestres[ev.criadorMestreId] || ev.criadorMestreId}</p>
        </div>
        <div class="admin-card-actions" style="flex-wrap: wrap;">
          <button class="btn btn-primary btn-gerar-posts">Gerar Posts Insta</button>
          <a href="${linkAgenda}" target="_blank" rel="noopener noreferrer" class="btn btn-outline">Google Agenda</a>
          ${
            podeGerenciar
              ? `<button class="btn btn-outline btn-editar-ev">Editar</button>
                 <button class="btn btn-outline btn-toggle-ev">${ev.ativo === false ? "Ativar" : "Ocultar"}</button>
                 <button class="btn btn-outline btn-excluir-ev">Excluir</button>`
              : ""
          }
        </div>
      `;

      item.querySelector(".btn-gerar-posts").addEventListener("click", async () => {
        mostrarToast("Gerando slides do carrossel...");
        slidesGeradosAtual = await gerarCarrosselEvento(ev, mesasDoEvento);
        previewPostsGrid.innerHTML = "";

        slidesGeradosAtual.forEach((slide) => {
          const box = document.createElement("div");
          box.style.cssText = "background: var(--bg); border: 1px solid var(--border); border-radius: 8px; padding: 10px; display: flex; flex-direction: column; gap: 8px;";
          box.innerHTML = `
            <img src="${slide.dataUrl}" alt="${slide.titulo}" style="width: 100%; border-radius: 6px;" />
            <small class="status-msg">${slide.titulo}</small>
            <a href="${slide.dataUrl}" download="${slide.nomeArquivo}" class="btn btn-outline" style="text-align: center; font-size: 0.8rem; padding: 6px;">Baixar PNG</a>
          `;
          previewPostsGrid.appendChild(box);
        });

        modalPosts.classList.remove("hidden");
      });

      item.querySelector(".btn-editar-ev")?.addEventListener("click", () => {
        document.getElementById("evento-id-edit").value = ev.id;
        document.getElementById("ev-titulo").value = ev.titulo || "";
        document.getElementById("ev-data").value = ev.data || "";
        document.getElementById("ev-inicio").value = ev.horaInicio || "14:00";
        document.getElementById("ev-fim").value = ev.horaFim || "19:00";
        document.getElementById("ev-local").value = ev.local || "";
        document.getElementById("ev-descricao").value = ev.descricao || "";
        formEventoTitulo.textContent = `Editando Evento: ${ev.titulo}`;
        btnCancelarEvEdit.classList.remove("hidden");
        window.scrollTo({ top: 0, behavior: "smooth" });
      });

      item.querySelector(".btn-toggle-ev")?.addEventListener("click", async () => {
        await updateDoc(doc(db, "eventos", ev.id), { ativo: ev.ativo === false });
        carregarEventosAdmin();
      });

      item.querySelector(".btn-excluir-ev")?.addEventListener("click", async () => {
        if (!confirm(`Excluir o evento "${ev.titulo}"?`)) return;
        await deleteDoc(doc(db, "eventos", ev.id));
        mostrarToast("Evento excluído.");
        carregarEventosAdmin();
      });

      listaEventosEl.appendChild(item);
    });
  } catch (erro) {
    console.error("Erro ao carregar eventos:", erro);
  }
}

formEvento?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!mestreLogado) return;

  const idEdit = document.getElementById("evento-id-edit").value;
  const dados = {
    titulo: document.getElementById("ev-titulo").value.trim(),
    data: document.getElementById("ev-data").value,
    horaInicio: document.getElementById("ev-inicio").value,
    horaFim: document.getElementById("ev-fim").value,
    local: document.getElementById("ev-local").value.trim(),
    descricao: document.getElementById("ev-descricao").value.trim()
  };

  try {
    if (idEdit) {
      await updateDoc(doc(db, "eventos", idEdit), dados);
      mostrarToast("Evento atualizado!");
    } else {
      await addDoc(collection(db, "eventos"), {
        ...dados,
        criadorMestreId: mestreLogado.id,
        ativo: true,
        criadoEm: serverTimestamp()
      });
      mostrarToast("Evento criado! Agora os mestres já podem vincular mesas a ele.");
    }
    resetarFormEvento();
    carregarEventosAdmin();
  } catch (erro) {
    console.error("Erro ao salvar evento:", erro);
    mostrarToast("Erro ao salvar evento.", "erro");
  }
});

function resetarFormEvento() {
  formEvento.reset();
  document.getElementById("evento-id-edit").value = "";
  formEventoTitulo.textContent = "Criar Novo Evento";
  btnCancelarEvEdit.classList.add("hidden");
}

btnCancelarEvEdit?.addEventListener("click", resetarFormEvento);

// === 12. CURRÍCULO DE SESSÕES NARRADAS ===
const formCurriculo = document.getElementById("form-curriculo-mestre");
const listaCurriculoEl = document.getElementById("admin-lista-curriculo");
const totalNarradasEl = document.getElementById("admin-total-narradas");

function calcularTotalNarradas(mapa) {
  return Object.values(mapa || {}).reduce((acc, n) => acc + Number(n || 0), 0);
}

async function salvarCurriculoMestre(novoMapa) {
  const total = calcularTotalNarradas(novoMapa);
  await updateDoc(doc(db, "mestres", mestreLogado.id), {
    curriculoSistemas: novoMapa,
    sessoesNarradas: total
  });
  mestreLogado.curriculoSistemas = novoMapa;
  mestreLogado.sessoesNarradas = total;
  renderizarCurriculoAdmin();
}

function renderizarCurriculoAdmin() {
  if (!listaCurriculoEl || !mestreLogado) return;

  const curriculo = mestreLogado.curriculoSistemas || {};
  const total = calcularTotalNarradas(curriculo);
  if (totalNarradasEl) totalNarradasEl.textContent = total;

  const entradas = Object.entries(curriculo)
    .filter(([, qtd]) => Number(qtd) > 0)
    .sort((a, b) => b[1] - a[1]);

  listaCurriculoEl.innerHTML = "";
  if (entradas.length === 0) {
    listaCurriculoEl.innerHTML = `<p class="status-msg">Nenhuma sessão registrada ainda.</p>`;
    return;
  }

  entradas.forEach(([sistema, qtd]) => {
    const item = document.createElement("div");
    item.className = "admin-card";
    item.innerHTML = `
      <div>
        <strong>${sistema}</strong>
        <span class="badge-mini">${qtd} ${qtd === 1 ? "sessão" : "sessões"}</span>
      </div>
      <div class="admin-card-actions">
        <button type="button" class="btn btn-outline btn-curr-mais">+1</button>
        <button type="button" class="btn btn-outline btn-curr-menos">-1</button>
        <button type="button" class="btn btn-outline btn-curr-del">Remover</button>
      </div>
    `;

    item.querySelector(".btn-curr-mais").addEventListener("click", async () => {
      const novo = { ...curriculo, [sistema]: Number(qtd) + 1 };
      await salvarCurriculoMestre(novo);
      mostrarToast(`+1 sessão em ${sistema}!`);
    });

    item.querySelector(".btn-curr-menos").addEventListener("click", async () => {
      const novo = { ...curriculo };
      if (Number(qtd) <= 1) delete novo[sistema];
      else novo[sistema] = Number(qtd) - 1;
      await salvarCurriculoMestre(novo);
    });

    item.querySelector(".btn-curr-del").addEventListener("click", async () => {
      if (!confirm(`Remover "${sistema}" do seu currículo?`)) return;
      const novo = { ...curriculo };
      delete novo[sistema];
      await salvarCurriculoMestre(novo);
      mostrarToast("Sistema removido do currículo.");
    });

    listaCurriculoEl.appendChild(item);
  });
}

formCurriculo?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!mestreLogado) return;

  const sistema = document.getElementById("curr-sistema").value.trim();
  const qtd = Math.max(1, Number(document.getElementById("curr-qtd").value) || 1);
  if (!sistema) return;

  const atual = { ...(mestreLogado.curriculoSistemas || {}) };
  atual[sistema] = Number(atual[sistema] || 0) + qtd;

  try {
    await salvarCurriculoMestre(atual);
    mostrarToast(`+${qtd} ${qtd === 1 ? "sessão registrada" : "sessões registradas"} em ${sistema}!`);
    formCurriculo.reset();
    document.getElementById("curr-qtd").value = 1;
  } catch (erro) {
    console.error("Erro ao salvar currículo:", erro);
    mostrarToast("Erro ao registrar sessão.", "erro");
  }
});