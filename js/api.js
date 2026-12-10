import { CONFIG } from "./config.js";

const ESTADOS_CRONO_VALIDOS = new Set(["Programado", "Imprimiendo", "Terminado", "Fallido"]);

function normalizarItemCronograma(raw = {}, idx = 0) {
  const rawId = raw.id !== undefined && raw.id !== null ? String(raw.id).trim() : "";
  const rawEstado = raw.estado !== undefined && raw.estado !== null ? String(raw.estado).trim() : "";
  const rawNotas = raw.notas !== undefined && raw.notas !== null ? String(raw.notas).trim() : "";

  let id = rawId;
  if (!id) {
    id = /^\d{10,}$/.test(rawEstado) ? rawEstado : `crono_${idx}`;
  }

  let estado = rawEstado;
  let notas = raw.notas ?? "";
  if (!ESTADOS_CRONO_VALIDOS.has(estado)) {
    if (ESTADOS_CRONO_VALIDOS.has(rawNotas)) {
      estado = rawNotas;
      notas = "";
    } else {
      estado = "Programado";
    }
  }

  return {
    ...raw,
    id,
    estado,
    notas
  };
}

export async function fetchAllData() {
  if (CONFIG.SHEETS_URL.includes("PEGA_AQUI") || CONFIG.GASTOS_URL.includes("PEGA_AQUI")) {
    throw new Error("MISSING_URL");
  }

  const mismaUrl =
    String(CONFIG.SHEETS_URL || "").trim() === String(CONFIG.GASTOS_URL || "").trim();

  let dataVentas;
  let dataGastos;
  if (mismaUrl) {
    const res = await fetch(CONFIG.SHEETS_URL);
    dataVentas = await res.json();
    dataGastos = dataVentas;
  } else {
    const [resVentas, resGastos] = await Promise.all([
      fetch(CONFIG.SHEETS_URL),
      fetch(CONFIG.GASTOS_URL)
    ]);
    dataVentas = await resVentas.json();
    dataGastos = await resGastos.json();
  }

  return {
    catalogo: dataVentas.catalogo || [],
    ventas: dataVentas.ventas || [],
    inventario: dataVentas.inventario || [],
    pedidos: dataVentas.pedidos || [],
    cronograma: (dataVentas.cronograma || []).map(normalizarItemCronograma),
    gastos: (dataGastos.gastos || []).map((g, i) => ({
      id: g.id || "g_" + i,
      fecha: g.fecha || "",
      concepto: g.concepto || "Gasto",
      categoria: g.categoria || "General",
      monto: Number(g.monto || 0),
      pagado_por: g.pagado_por || "Caja"
    }))
  };
}

function isReadOnlyMode() {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("readonly") === "1";
}

export async function addRowToSheet(urlDestino, payload) {
  if (isReadOnlyMode()) return;
  await fetch(urlDestino, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
}

export async function deleteRowFromSheet(urlDestino, sheet, id) {
  if (isReadOnlyMode()) return;
  const urlBorrar = `${urlDestino}?action=delete&sheet=${encodeURIComponent(sheet)}&id=${encodeURIComponent(String(id).trim())}`;
  await fetch(urlBorrar);
}

export async function guardarItemInventario(payload) {
  if (isReadOnlyMode()) return;
  await fetch(CONFIG.SHEETS_URL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "inventario", ...payload })
  });
}

export async function guardarPedido(payload) {
  if (isReadOnlyMode()) return;
  await fetch(CONFIG.SHEETS_URL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "pedidos", ...payload })
  });
}

export async function guardarCronograma(payload) {
  if (isReadOnlyMode()) return;
  await fetch(CONFIG.SHEETS_URL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "cronograma", ...payload })
  });
}