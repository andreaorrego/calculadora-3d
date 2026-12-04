import { CONFIG } from "./config.js";

export async function fetchAllData() {
  if (CONFIG.SHEETS_URL.includes("PEGA_AQUI") || CONFIG.GASTOS_URL.includes("PEGA_AQUI")) {
    throw new Error("MISSING_URL");
  }

  const [resVentas, resGastos] = await Promise.all([
    fetch(CONFIG.SHEETS_URL),
    fetch(CONFIG.GASTOS_URL)
  ]);

  const dataVentas = await resVentas.json();
  const dataGastos = await resGastos.json();

  return {
    catalogo: dataVentas.catalogo || [],
    ventas: dataVentas.ventas || [],
    inventario: dataVentas.inventario || [],
    pedidos: dataVentas.pedidos || [],
    cronograma: dataVentas.cronograma || [],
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

export async function addRowToSheet(urlDestino, payload) {
  await fetch(urlDestino, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
}

export async function deleteRowFromSheet(urlDestino, sheet, id) {
  const urlBorrar = `${urlDestino}?action=delete&sheet=${encodeURIComponent(sheet)}&id=${encodeURIComponent(String(id).trim())}`;
  await fetch(urlBorrar);
}

export async function guardarItemInventario(payload) {
  await fetch(CONFIG.SHEETS_URL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "inventario", ...payload })
  });
}

export async function guardarPedido(payload) {
  await fetch(CONFIG.SHEETS_URL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "pedidos", ...payload })
  });
}

export async function guardarCronograma(payload) {
  await fetch(CONFIG.SHEETS_URL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "cronograma", ...payload })
  });
}