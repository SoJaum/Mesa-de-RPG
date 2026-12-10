export function mostrarToast(mensagem, tipo = "sucesso") {
  const toastEl = document.getElementById("toast");
  if (!toastEl) return;

  toastEl.textContent = mensagem;
  toastEl.className = `toast ${tipo === "erro" ? "erro" : ""}`;
  setTimeout(() => toastEl.classList.add("hidden"), 4000);
}

export function formatarMoeda(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}