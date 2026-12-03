import { CONFIG } from "./config.js";
import { calcularRepartoPorEtapas } from "./finance.js";
import {
  fetchAllData,
  addRowToSheet,
  deleteRowFromSheet,
  guardarItemInventario,
  guardarPedido
} from "./api.js";
import {
  setStatus,
  showToast,
  renderCatalogo,
  renderGastos,
  renderPedido,
  renderPreviewPedido,
  renderDashboard,
  renderInventario,
  renderPedidos
} from "./ui.js";

const state = {
  catalogo: [],
  ventas: [],
  gastos: [],
  pedidoActual: [],
  inventario: [],
  pedidos: []
};

async function sincronizar() {
  setStatus("Sincronizando datos con Google Sheets...");
  try {
    const data = await fetchAllData();
    state.catalogo = data.catalogo;
    state.ventas = data.ventas;
    state.gastos = data.gastos;
    state.inventario = data.inventario || [];
    state.pedidos = data.pedidos || [];

    renderCatalogo(state.catalogo);
    renderGastos(state.gastos);
    renderDashboard(state.ventas, state.gastos);
    renderPreviewPedido(state.pedidoActual, state.ventas, state.gastos);
    renderInventario(state.inventario, "TODOS", manejarAjusteStock);
    renderPedidos(state.pedidos, "PENDIENTES", manejarCambioEstadoPedido);
    setStatus("");
  } catch (err) {
    if (err.message === "MISSING_URL") {
      setStatus("⚠️ Falta configurar las URLs de Google Apps Script en js/config.js.");
    } else {
      setStatus("Error al conectar con Google Sheets. Verifica los permisos o el servidor local.");
    }
  }
}

async function guardarEnSheets(urlDestino, payload) {
  setStatus("Guardando cambios en Google Sheets...");
  try {
    await addRowToSheet(urlDestino, payload);
  } catch (e) {
    console.error(e);
  }
  setTimeout(sincronizar, 2200);
}

async function manejarEliminacion(sheet, id) {
    if (!confirm("¿Eliminar este registro de Google Sheets?")) return;
    let urlDestino = CONFIG.SHEETS_URL;
  
    if (sheet === "Ventas") {
      const ventaEliminada = state.ventas.find((v) => String(v.id).trim() === String(id).trim());
  
      // Devolver unidades al inventario si la venta tenía productos terminados
      if (ventaEliminada && ventaEliminada.detalle) {
        const limpio = String(ventaEliminada.detalle).replace(" (+pintura)", "");
        const partes = limpio.split(" + ");
  
        for (const parte of partes) {
          const match = parte.trim().match(/^(\d+)x\s+(.+)$/i);
          if (match) {
            const cant = Number(match[1]);
            const nombrePieza = match[2].trim().toLowerCase();
            const itemInv = state.inventario.find(
              (inv) =>
                inv.categoria === "Producto Terminado" &&
                inv.nombre.trim().toLowerCase() === nombrePieza
            );
  
            if (itemInv) {
              itemInv.cantidad = Number(itemInv.cantidad) + cant;
              await guardarItemInventario({ tipo: "ajustar", id: itemInv.id, cantidad: itemInv.cantidad });
            }
          }
        }
  
        const filtroActual = document.getElementById("filtro-inv")?.value || "TODOS";
        renderInventario(state.inventario, filtroActual, manejarAjusteStock);
      }
  
      state.ventas = state.ventas.filter((v) => String(v.id).trim() !== String(id).trim());
      renderDashboard(state.ventas, state.gastos);
      renderPreviewPedido(state.pedidoActual, state.ventas, state.gastos);
    } else if (sheet === "Catalogo") {
      state.catalogo = state.catalogo.filter((p) => String(p.id).trim() !== String(id).trim());
      renderCatalogo(state.catalogo);
    } else if (sheet === "Gastos") {
      urlDestino = CONFIG.GASTOS_URL;
      state.gastos = state.gastos.filter((g) => String(g.id).trim() !== String(id).trim());
      renderGastos(state.gastos);
      renderDashboard(state.ventas, state.gastos);
      renderPreviewPedido(state.pedidoActual, state.ventas, state.gastos);
    }
  
    setStatus("Eliminando en Google Sheets...");
    try {
      await deleteRowFromSheet(urlDestino, sheet, id);
      await sincronizar();
    } catch (e) {
      setStatus("Error al borrar en Google Sheets.");
    }
  }

function agregarAlPedido() {
  const id = document.getElementById("select-pieza").value;
  const cant = Math.max(1, parseInt(document.getElementById("cant-pieza").value, 10) || 1);
  const pieza = state.catalogo.find((p) => String(p.id) === String(id));
  if (!pieza) return;

  const existente = state.pedidoActual.find((i) => String(i.id) === String(id));
  if (existente) existente.cant += cant;
  else state.pedidoActual.push({ ...pieza, cant });

  const sumaSugerida = state.pedidoActual.reduce((acc, i) => acc + Number(i.sugerido) * i.cant, 0);
  document.getElementById("precio-venta").value = sumaSugerida;
  renderPedido(state.pedidoActual, state.ventas, state.gastos);
}

function quitarDelPedido(id) {
  state.pedidoActual = state.pedidoActual.filter((i) => String(i.id) !== String(id));
  const sumaSugerida = state.pedidoActual.reduce((acc, i) => acc + Number(i.sugerido) * i.cant, 0);
  document.getElementById("precio-venta").value = sumaSugerida;
  renderPedido(state.pedidoActual, state.ventas, state.gastos);
}

function registrarVenta() {
    if (state.pedidoActual.length === 0) return alert("Agrega al menos una pieza al pedido.");
  
    let mat = 0;
    let luz = 0;
    let desg = 0;
    const nombres = [];
  
    state.pedidoActual.forEach((i) => {
      mat += Number(i.mat) * i.cant;
      luz += Number(i.luz) * i.cant;
      desg += Number(i.desg) * i.cant;
      nombres.push(`${i.cant}x ${i.nombre}`);
    });
  
    const pint = Math.max(0, parseFloat(document.getElementById("pintura-extra").value) || 0);
    const ingreso = Math.max(0, parseFloat(document.getElementById("precio-venta").value) || 0);
    const caja = Number((mat + luz + desg + pint).toFixed(2));
    const utilidad = Number(Math.max(0, ingreso - caja).toFixed(2));
    const rep = calcularRepartoPorEtapas(utilidad, state.ventas, state.gastos);
  
    const ahora = new Date();
    const fecha =
      ahora.toLocaleDateString("es-CO", { day: "2-digit", month: "short" }) +
      " " +
      ahora.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
  
    const row = {
      id: "v_" + Date.now(),
      fecha,
      detalle: nombres.join(" + ") + (pint > 0 ? " (+pintura)" : ""),
      ingreso,
      caja,
      utilidad,
      andrea: Number(rep.andrea.toFixed(2)),
      nico: Number(rep.nico.toFixed(2)),
      mariana: Number(rep.mariana.toFixed(2))
    };
  
    // Descontar automáticamente del Inventario (Productos Terminados)
    for (const piezaVendida of state.pedidoActual) {
      const itemInv = state.inventario.find(
        (inv) =>
          inv.categoria === "Producto Terminado" &&
          inv.nombre.trim().toLowerCase() === piezaVendida.nombre.trim().toLowerCase()
      );
  
      if (itemInv) {
        itemInv.cantidad = Math.max(0, Number(itemInv.cantidad) - Number(piezaVendida.cant));
        guardarItemInventario({ tipo: "ajustar", id: itemInv.id, cantidad: itemInv.cantidad });
      }
    }
  
    const filtroActual = document.getElementById("filtro-inv")?.value || "TODOS";
    renderInventario(state.inventario, filtroActual, manejarAjusteStock);
  
    state.pedidoActual = [];
    document.getElementById("pintura-extra").value = 0;
    renderPedido(state.pedidoActual, state.ventas, state.gastos);
    guardarEnSheets(CONFIG.SHEETS_URL, { sheet: "Ventas", action: "add", row });
  }

function agregarPiezaCatalogo() {
  const nombre = document.getElementById("cat-nombre").value.trim();
  const mat = parseFloat(document.getElementById("cat-mat").value) || 0;
  const luz = parseFloat(document.getElementById("cat-luz").value) || 0;
  const desg = parseFloat(document.getElementById("cat-desg").value) || 0;
  const sugerido = parseFloat(document.getElementById("cat-sug").value) || 0;
  if (!nombre) return alert("Escribe un nombre para la pieza.");

  const row = { id: "p_" + Date.now(), nombre, mat, luz, desg, sugerido };
  document.getElementById("cat-nombre").value = "";
  document.getElementById("cat-mat").value = "";
  document.getElementById("cat-luz").value = "";
  document.getElementById("cat-desg").value = "";
  document.getElementById("cat-sug").value = "";
  guardarEnSheets(CONFIG.SHEETS_URL, { sheet: "Catalogo", action: "add", row });
}

function registrarGasto() {
  const concepto = document.getElementById("gas-concepto").value.trim();
  const categoria = document.getElementById("gas-categoria").value;
  const monto = parseFloat(document.getElementById("gas-monto").value) || 0;
  const pagado_por = document.getElementById("gas-origen").value;
  if (!concepto || monto <= 0) return alert("Escribe una descripción y un valor mayor a $0.");

  const ahora = new Date();
  const fecha =
    ahora.toLocaleDateString("es-CO", { day: "2-digit", month: "short" }) +
    " " +
    ahora.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });

  const row = { id: "g_" + Date.now(), fecha, concepto, categoria, monto, pagado_por };
  document.getElementById("gas-concepto").value = "";
  document.getElementById("gas-monto").value = "";
  guardarEnSheets(CONFIG.GASTOS_URL, { sheet: "Gastos", action: "add", row });
}

function copiarResumen() {
  const deuda = document.getElementById("kpi-deuda").textContent;
  const caja = document.getElementById("kpi-caja").textContent;
  const abonado = document.getElementById("kpi-abonado").textContent;
  const texto = `📊 *Resumen Caja y Deudas 3D*\n• Disponible en caja (insumos): ${caja}\n• Total abonado a socios: ${abonado}\n• Deuda pendiente total: ${deuda}`;
  navigator.clipboard.writeText(texto);
  showToast("Resumen copiado al portapapeles");
}

async function manejarAjusteStock(id, delta) {
  const item = state.inventario.find((i) => String(i.id) === String(id));
  if (!item) return;
  const filtroActual = document.getElementById("filtro-inv")?.value || "TODOS";
  item.cantidad = Math.max(0, Number(item.cantidad) + delta);
  renderInventario(state.inventario, filtroActual, manejarAjusteStock);
  await guardarItemInventario({ tipo: "ajustar", id: item.id, cantidad: item.cantidad });
}

async function manejarCambioEstadoPedido(id, nuevoEstado) {
  const pedido = state.pedidos.find((p) => String(p.id) === String(id));
  if (!pedido) return;
  const filtroActual = document.getElementById("filtro-pedidos")?.value || "PENDIENTES";
  pedido.estado = nuevoEstado;
  renderPedidos(state.pedidos, filtroActual, manejarCambioEstadoPedido);
  await guardarPedido({ tipo: "estado", id: pedido.id, estado: nuevoEstado });
}

function initEventListeners() {
  document.getElementById("btn-sync").addEventListener("click", sincronizar);
  document.getElementById("btn-agregar-pedido").addEventListener("click", agregarAlPedido);
  document.getElementById("btn-registrar-venta").addEventListener("click", registrarVenta);
  document.getElementById("btn-copiar-resumen").addEventListener("click", copiarResumen);
  document.getElementById("btn-agregar-catalogo").addEventListener("click", agregarPiezaCatalogo);
  document.getElementById("btn-registrar-gasto").addEventListener("click", registrarGasto);

  document.getElementById("pintura-extra").addEventListener("input", () =>
    renderPreviewPedido(state.pedidoActual, state.ventas, state.gastos)
  );
  document.getElementById("precio-venta").addEventListener("input", () =>
    renderPreviewPedido(state.pedidoActual, state.ventas, state.gastos)
  );

  // Navegación por pestañas
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-content").forEach((el) => el.classList.remove("active"));
      document.querySelectorAll(".tab-btn").forEach((el) => el.classList.remove("active"));
      document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
      btn.classList.add("active");
    });
  });

  // Delegación de eventos para botones dinámicos
  document.body.addEventListener("click", (e) => {
    const deleteBtn = e.target.closest("[data-delete-sheet]");
    if (deleteBtn) {
      manejarEliminacion(deleteBtn.dataset.deleteSheet, deleteBtn.dataset.deleteId);
      return;
    }

    const removePiezaBtn = e.target.closest("[data-remove-pieza]");
    if (removePiezaBtn) {
      quitarDelPedido(removePiezaBtn.dataset.removePieza);
    }
  });

  // --- EVENTOS INVENTARIO ---
  const formInv = document.getElementById("form-inventario");
  const filtroInv = document.getElementById("filtro-inv");

  if (formInv) {
    formInv.addEventListener("submit", async (e) => {
      e.preventDefault();
      const nuevo = {
        id: Date.now().toString(),
        categoria: document.getElementById("inv-categoria").value,
        nombre: document.getElementById("inv-nombre").value.trim(),
        cantidad: Number(document.getElementById("inv-cantidad").value),
        unidad: document.getElementById("inv-unidad").value,
        minimo: Number(document.getElementById("inv-minimo").value || 0),
        color_hex: document.getElementById("inv-color").value
      };
      state.inventario.push(nuevo);
      renderInventario(state.inventario, filtroInv.value, manejarAjusteStock);
      formInv.reset();
      await guardarItemInventario({ tipo: "nuevo", item: nuevo });
    });
  }

  if (filtroInv) {
    filtroInv.addEventListener("change", () => {
      renderInventario(state.inventario, filtroInv.value, manejarAjusteStock);
    });
  }

  // --- EVENTOS PEDIDOS ---
  const formPedidos = document.getElementById("form-pedidos");
  const filtroPedidos = document.getElementById("filtro-pedidos");

  if (formPedidos) {
    formPedidos.addEventListener("submit", async (e) => {
      e.preventDefault();
      const nuevoPedido = {
        id: Date.now().toString(),
        fecha_pedido: new Date().toISOString().split("T")[0],
        fecha_entrega: document.getElementById("ped-entrega").value,
        cliente: document.getElementById("ped-cliente").value.trim(),
        detalle_pedido: document.getElementById("ped-detalle").value.trim(),
        total: Number(document.getElementById("ped-total").value),
        abono: Number(document.getElementById("ped-abono").value || 0),
        estado: "Por imprimir"
      };
      state.pedidos.push(nuevoPedido);
      renderPedidos(state.pedidos, filtroPedidos.value, manejarCambioEstadoPedido);
      formPedidos.reset();
      await guardarPedido({ tipo: "nuevo", pedido: nuevoPedido });
    });
  }

  if (filtroPedidos) {
    filtroPedidos.addEventListener("change", () => {
      renderPedidos(state.pedidos, filtroPedidos.value, manejarCambioEstadoPedido);
    });
  }
}

function iniciarConAutenticacion() {
  const overlay = document.getElementById("auth-overlay");
  const appContainer = document.getElementById("app-container");
  const form = document.getElementById("auth-form");
  const input = document.getElementById("auth-input");
  const errorMsg = document.getElementById("auth-error");

  const desbloquear = () => {
    sessionStorage.setItem("auth_3d_ok", "1");
    overlay.classList.add("hidden");
    appContainer.classList.remove("hidden");
    initEventListeners();
    sincronizar();
  };

  if (sessionStorage.getItem("auth_3d_ok") === "1") {
    desbloquear();
    return;
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (input.value.trim() === CONFIG.ACCESS_PIN) {
      errorMsg.style.display = "none";
      desbloquear();
    } else {
      errorMsg.style.display = "block";
      input.value = "";
      input.focus();
    }
  });
}

iniciarConAutenticacion();