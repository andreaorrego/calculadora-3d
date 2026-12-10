import { CONFIG } from "./config.js";
import { calcularRepartoPorEtapas, fmt, fmtDec } from "./finance.js";
import {
  fetchAllData,
  addRowToSheet,
  deleteRowFromSheet,
  guardarItemInventario,
  guardarPedido,
  guardarCronograma
} from "./api.js";
import {
  setStatus,
  showToast,
  renderTabBadges,
  renderCatalogo,
  renderGastos,
  renderPedido,
  renderPreviewPedido,
  renderDashboard,
  renderInventario,
  renderPedidos,
  renderOpcionesPiezasPedido,
  renderCronograma,
  renderCronogramaDia,
  renderPiezasPedidoCronograma,
  renderDesplegableFilamentosCrono,
  renderPreviewEntregaPedido,
  normalizarFechaInput,
  parsearDetallePedido
} from "./ui.js";
import {
  obtenerLunesSemana,
  sumarDiasISO,
  normalizarFechaISO,
  normalizarHoraInput,
  fechaLocalAISO,
  calcularFinImpresion,
  detectarSolapamientos,
  formatearDuracion,
  extraerPiezasDePedido,
  extraerPiezasDeDetalleVenta,
  extraerPiezasDeTituloCrono,
  calcularEstadoAutomatico
} from "./cronograma.js";

const state = {
  catalogo: [],
  ventas: [],
  gastos: [],
  pedidoActual: [],
  inventario: [],
  pedidos: [],
  cronograma: [],
  semanaCronograma: obtenerLunesSemana(new Date()),
  fechaCronograma: fechaLocalAISO(new Date()),
  vistaCronograma: typeof window !== "undefined" && window.innerWidth <= 820 ? "dia" : "semana",
  piezasSeleccionadasPedido: new Map(),
  editandoPedidoId: null,
  editandoCronoId: null,
  editandoCatalogoId: null,
  editandoInventarioId: null,
  editandoGastoId: null,
  pedidoEntregandoId: null,
  soloStockBajoInv: false,
  mostrarTodasVentas: false,
  cronoScrollInicialHecho: false
};

let cronoAutoTimerId = null;

function renderizarCatalogoActual() {
  const filtro = document.getElementById("buscar-catalogo")?.value || "";
  renderCatalogo(state.catalogo, filtro);
}

function renderizarDashboardActual() {
  const query = document.getElementById("buscar-ventas")?.value || "";
  renderDashboard(state.ventas, state.gastos, {
    query,
    mostrarTodas: state.mostrarTodasVentas
  });
}

function renderizarGastosActual() {
  const query = document.getElementById("buscar-gastos")?.value || "";
  const origen = document.getElementById("filtro-gastos-origen")?.value || "TODOS";
  renderGastos(state.gastos, query, origen);
}

function manejarSeleccionChipFilamento(nombre) {
  const inputBuscar = document.getElementById("buscar-inv");
  const selectFiltro = document.getElementById("filtro-inv");
  if (!inputBuscar || !selectFiltro) return;

  const actual = inputBuscar.value.trim().toLowerCase();
  const target = String(nombre || "").trim().toLowerCase();

  if (actual && actual === target && selectFiltro.value === "Filamento") {
    inputBuscar.value = "";
    selectFiltro.value = "TODOS";
  } else {
    selectFiltro.value = "Filamento";
    inputBuscar.value = nombre;
  }
  renderizarInventarioActual();
}

function renderizarInventarioActual() {
  const categoria = document.getElementById("filtro-inv")?.value || "TODOS";
  const query = document.getElementById("buscar-inv")?.value || "";
  renderInventario(state.inventario, categoria, manejarAjusteStock, {
    query,
    soloBajo: state.soloStockBajoInv,
    onEditar: abrirModalEditarInventario,
    onSeleccionarFilamento: manejarSeleccionChipFilamento
  });
  renderTabBadges(state.inventario, state.pedidos, state.cronograma);
}

function renderizarPedidosActual() {
  const filtro = document.getElementById("filtro-pedidos")?.value || "PENDIENTES";
  const query = document.getElementById("buscar-pedidos")?.value || "";
  renderPedidos(
    state.pedidos,
    filtro,
    manejarCambioEstadoPedido,
    abrirModalEditarPedido,
    copiarResumenPedidoWhatsApp,
    {
      query,
      onAgendarCrono: abrirModalNuevoCronogramaDesdePedido
    }
  );
  renderTabBadges(state.inventario, state.pedidos, state.cronograma);
}

function abrirModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.remove("hidden");
}

function cerrarModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.add("hidden");
  if (modalId === "modal-pedido") {
    cerrarDropdownPiezas();
    state.editandoPedidoId = null;
  }
  if (modalId === "modal-cronograma") {
    cerrarDropdownFilamento();
    state.editandoCronoId = null;
  }
  if (modalId === "modal-entregar-pedido") {
    state.pedidoEntregandoId = null;
    renderizarPedidosActual();
  }
  if (modalId === "modal-editar-catalogo") {
    state.editandoCatalogoId = null;
  }
  if (modalId === "modal-inventario") {
    state.editandoInventarioId = null;
  }
  if (modalId === "modal-gasto") {
    state.editandoGastoId = null;
  }
}

function abrirDropdownFilamento() {
  const dropdown = document.getElementById("crono-filamento-dropdown");
  const opciones = document.getElementById("crono-filamento-opciones");
  const btn = document.getElementById("btn-crono-filamento");
  if (opciones) opciones.classList.remove("hidden");
  if (dropdown) dropdown.classList.add("is-open");
  if (btn) btn.setAttribute("aria-expanded", "true");
}

function cerrarDropdownFilamento() {
  const dropdown = document.getElementById("crono-filamento-dropdown");
  const opciones = document.getElementById("crono-filamento-opciones");
  const btn = document.getElementById("btn-crono-filamento");
  if (opciones) opciones.classList.add("hidden");
  if (dropdown) dropdown.classList.remove("is-open");
  if (btn) btn.setAttribute("aria-expanded", "false");
}

function abrirDropdownPiezas() {
  const dropdown = document.getElementById("ped-piezas-dropdown");
  const opciones = document.getElementById("ped-opciones-piezas");
  const toggle = document.getElementById("btn-toggle-piezas");
  if (opciones) opciones.classList.remove("hidden");
  if (dropdown) dropdown.classList.add("is-open");
  if (toggle) toggle.setAttribute("aria-expanded", "true");
}

function cerrarDropdownPiezas() {
  const dropdown = document.getElementById("ped-piezas-dropdown");
  const opciones = document.getElementById("ped-opciones-piezas");
  const toggle = document.getElementById("btn-toggle-piezas");
  if (opciones) opciones.classList.add("hidden");
  if (dropdown) dropdown.classList.remove("is-open");
  if (toggle) toggle.setAttribute("aria-expanded", "false");
}

async function sincronizar() {
  setStatus("Sincronizando datos...");
  try {
    const data = await fetchAllData();
    state.catalogo = data.catalogo;
    state.ventas = data.ventas;
    state.gastos = data.gastos;
    state.inventario = data.inventario || [];
    state.pedidos = data.pedidos || [];
    state.cronograma = data.cronograma || [];

    renderizarCatalogoActual();
    renderizarGastosActual();
    renderizarDashboardActual();
    renderPreviewPedido(state.pedidoActual, state.ventas, state.gastos);
    renderizarInventarioActual();
    renderizarPedidosActual();
    renderizarVistaCronograma();
    await sincronizarEstadosAutomaticosCronograma();

    const modalPedido = document.getElementById("modal-pedido");
    if (modalPedido && !modalPedido.classList.contains("hidden")) {
      const buscar = document.getElementById("ped-buscar-piezas")?.value || "";
      renderOpcionesPiezasPedido(
        state.catalogo,
        state.inventario,
        state.piezasSeleccionadasPedido,
        buscar,
        actualizarTotalSugeridoPedido
      );
    }

    setStatus("");
  } catch (err) {
    if (err.message === "MISSING_URL") {
      setStatus("⚠️ Falta configurar la conexión en js/config.js.");
    } else {
      setStatus("Error al conectar con el servidor. Verifica tu conexión e intenta de nuevo.");
    }
  }
}

async function guardarEnSheets(urlDestino, payload) {
  setStatus("Guardando cambios...");
  try {
    await addRowToSheet(urlDestino, payload);
  } catch (e) {
    console.error(e);
  }
  setTimeout(sincronizar, 2200);
}

async function manejarEliminacion(sheet, id) {
    if (!confirm("¿Eliminar este registro?")) return;
    let urlDestino = CONFIG.SHEETS_URL;
  
    if (sheet === "Ventas") {
      const ventaEliminada = state.ventas.find((v) => String(v.id).trim() === String(id).trim());
  
      // Devolver unidades al inventario si la venta tenía productos terminados
      if (ventaEliminada && ventaEliminada.detalle) {
        const piezas = extraerPiezasDeDetalleVenta(ventaEliminada.detalle);
        for (const pieza of piezas) {
          const nombrePieza = pieza.nombre.trim().toLowerCase();
          const itemInv = state.inventario.find(
            (inv) =>
              inv.categoria === "Producto Terminado" &&
              inv.nombre.trim().toLowerCase() === nombrePieza
          );

          if (itemInv) {
            itemInv.cantidad = Number(itemInv.cantidad) + Number(pieza.cantidad);
            await guardarItemInventario({ tipo: "ajustar", id: itemInv.id, cantidad: itemInv.cantidad });
          }
        }

        renderizarInventarioActual();
      }
  
      state.ventas = state.ventas.filter((v) => String(v.id).trim() !== String(id).trim());
      renderizarDashboardActual();
      renderPreviewPedido(state.pedidoActual, state.ventas, state.gastos);
    } else if (sheet === "Catalogo") {
      state.catalogo = state.catalogo.filter((p) => String(p.id).trim() !== String(id).trim());
      renderizarCatalogoActual();
    } else if (sheet === "Gastos") {
      urlDestino = CONFIG.GASTOS_URL;
      state.gastos = state.gastos.filter((g) => String(g.id).trim() !== String(id).trim());
      renderizarGastosActual();
      renderizarDashboardActual();
      renderPreviewPedido(state.pedidoActual, state.ventas, state.gastos);
    }
  
    setStatus("Eliminando registro...");
    try {
      await deleteRowFromSheet(urlDestino, sheet, id);
      await sincronizar();
    } catch (e) {
      setStatus("Error al eliminar el registro.");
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

async function registrarVenta() {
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
  
    state.ventas.unshift(row);
    state.pedidoActual = [];
    document.getElementById("pintura-extra").value = 0;
    document.getElementById("precio-venta").value = 0;

    renderizarInventarioActual();
    renderizarDashboardActual();
    renderPedido(state.pedidoActual, state.ventas, state.gastos);
    showToast("Venta registrada");
    await guardarEnSheets(CONFIG.SHEETS_URL, { sheet: "Ventas", action: "add", row });
  }

function copiarResumen() {
  const deuda = document.getElementById("kpi-deuda").textContent;
  const caja = document.getElementById("kpi-caja").textContent;
  const abonado = document.getElementById("kpi-abonado").textContent;
  const texto = `📊 *Resumen Caja y Deudas 3D*\n• Disponible en caja (insumos): ${caja}\n• Total abonado a socios: ${abonado}\n• Deuda pendiente total: ${deuda}`;
  navigator.clipboard.writeText(texto);
  showToast("Resumen copiado al portapapeles");
}

function copiarResumenPedidoWhatsApp(id) {
  const p = state.pedidos.find((ped) => String(ped.id) === String(id));
  if (!p) return;
  const total = Number(p.total) || 0;
  const abono = Number(p.abono || 0);
  const saldo = total - abono;
  const fechaEntrega = normalizarFechaInput(p.fecha_entrega) || p.fecha_entrega;

  const texto = [
    `📦 *Resumen de tu pedido 3D*`,
    `• Cliente: ${p.cliente || ""}`,
    `• Detalle: ${p.detalle_pedido || ""}`,
    `• Fecha de entrega: ${fechaEntrega}`,
    `• Total: ${fmt(total)}`,
    `• Abono recibido: ${fmt(abono)}`,
    `• Saldo pendiente: ${fmt(saldo)}`
  ].join("\n");

  navigator.clipboard.writeText(texto);
  showToast("Resumen del pedido copiado para WhatsApp");
}

async function manejarAjusteStock(id, nuevaCantidad) {
  const item = state.inventario.find((i) => String(i.id) === String(id));
  if (!item) return;
  item.cantidad = Math.max(0, Number(nuevaCantidad));
  renderizarInventarioActual();
  showToast("Stock actualizado");
  await guardarItemInventario({ tipo: "ajustar", id: item.id, cantidad: item.cantidad });
}

function abrirModalNuevoInventario() {
  const formInv = document.getElementById("form-inventario");
  if (!formInv) return;
  state.editandoInventarioId = null;
  formInv.reset();
  document.getElementById("inv-color").value = "#ffffff";
  document.getElementById("inv-minimo").value = 100;
  document.getElementById("modal-inv-titulo").textContent = "📦 Nuevo Ítem de Inventario";
  document.getElementById("btn-submit-inv").textContent = "Guardar en Inventario";
  document.getElementById("btn-eliminar-inv")?.classList.add("hidden");
  abrirModal("modal-inventario");
  document.getElementById("inv-nombre")?.focus();
}

function abrirModalEditarInventario(id) {
  const item = state.inventario.find((i) => String(i.id) === String(id));
  const formInv = document.getElementById("form-inventario");
  if (!item || !formInv) return;

  state.editandoInventarioId = item.id;
  formInv.reset();

  document.getElementById("inv-categoria").value = item.categoria || "Filamento";
  document.getElementById("inv-color").value = item.color_hex || "#ffffff";
  document.getElementById("inv-nombre").value = item.nombre || "";
  document.getElementById("inv-cantidad").value = Number(item.cantidad) || 0;
  document.getElementById("inv-unidad").value = item.unidad || "g";
  document.getElementById("inv-minimo").value = Number(item.minimo) || 0;

  document.getElementById("modal-inv-titulo").textContent = "✏️ Editar Ítem de Inventario";
  document.getElementById("btn-submit-inv").textContent = "Guardar Cambios";
  document.getElementById("btn-eliminar-inv")?.classList.remove("hidden");

  abrirModal("modal-inventario");
  document.getElementById("inv-nombre")?.focus();
}

let ultimoTotalSugeridoPedido = null;

function actualizarTotalSugeridoPedido() {
  const inputTotal = document.getElementById("ped-total");
  if (!inputTotal) return;

  const suma = Array.from(state.piezasSeleccionadasPedido.values()).reduce(
    (acc, p) => acc + (Number(p.sugerido) || 0) * p.cantidad,
    0
  );

  if (state.piezasSeleccionadasPedido.size === 0) {
    if (ultimoTotalSugeridoPedido !== null && Number(inputTotal.value) === ultimoTotalSugeridoPedido) {
      inputTotal.value = "";
    }
    ultimoTotalSugeridoPedido = null;
    return;
  }

  if (suma > 0) {
    inputTotal.value = Math.round(suma);
    ultimoTotalSugeridoPedido = Math.round(suma);
  }
}

async function manejarCambioEstadoPedido(id, nuevoEstado) {
  const pedido = state.pedidos.find((p) => String(p.id) === String(id));
  if (!pedido) return;
  if (nuevoEstado === "Entregado") {
    abrirModalEntregarPedido(id);
    return;
  }
  pedido.estado = nuevoEstado;
  renderizarPedidosActual();
  await guardarPedido({ tipo: "estado", id: pedido.id, estado: nuevoEstado });
}

function abrirModalEntregarPedido(id) {
  const pedido = state.pedidos.find((p) => String(p.id) === String(id));
  const form = document.getElementById("form-entregar-pedido");
  if (!pedido || !form) return;

  state.pedidoEntregandoId = pedido.id;
  form.reset();

  const infoEl = document.getElementById("ent-pedido-info");
  if (infoEl) {
    infoEl.textContent = `Cliente: ${pedido.cliente || "Sin nombre"} — ${pedido.detalle_pedido || ""}`;
  }

  document.getElementById("ent-pintura").value = 0;
  document.getElementById("ent-precio").value = Number(pedido.total) || 0;

  renderPreviewEntregaPedido(pedido, state.catalogo, state.ventas, state.gastos);
  abrirModal("modal-entregar-pedido");
  document.getElementById("ent-precio")?.focus();
}

function abrirModalNuevoPedido() {
  const formPedidos = document.getElementById("form-pedidos");
  if (!formPedidos) return;

  state.editandoPedidoId = null;
  formPedidos.reset();
  state.piezasSeleccionadasPedido.clear();
  ultimoTotalSugeridoPedido = null;

  const inputBuscar = document.getElementById("ped-buscar-piezas");
  if (inputBuscar) inputBuscar.value = "";

  const refBox = document.getElementById("ped-referencia-anterior");
  if (refBox) {
    refBox.textContent = "";
    refBox.classList.add("hidden");
  }

  const titulo = document.getElementById("modal-ped-titulo");
  const btnSubmit = document.getElementById("btn-submit-pedido");
  if (titulo) titulo.textContent = "🗓️ Nuevo Pedido Pendiente";
  if (btnSubmit) btnSubmit.textContent = "Agendar Pedido";
  document.getElementById("btn-eliminar-pedido")?.classList.add("hidden");

  cerrarDropdownPiezas();
  renderOpcionesPiezasPedido(
    state.catalogo,
    state.inventario,
    state.piezasSeleccionadasPedido,
    "",
    actualizarTotalSugeridoPedido
  );
  abrirModal("modal-pedido");
  document.getElementById("ped-cliente")?.focus();
}

function abrirModalEditarPedido(id) {
  const pedido = state.pedidos.find((p) => String(p.id) === String(id));
  const formPedidos = document.getElementById("form-pedidos");
  if (!pedido || !formPedidos) return;

  state.editandoPedidoId = pedido.id;
  formPedidos.reset();
  state.piezasSeleccionadasPedido.clear();
  ultimoTotalSugeridoPedido = null;

  document.getElementById("ped-cliente").value = pedido.cliente || "";
  document.getElementById("ped-entrega").value = normalizarFechaInput(pedido.fecha_entrega);
  document.getElementById("ped-total").value = pedido.total ?? "";
  document.getElementById("ped-abono").value = pedido.abono ?? 0;

  const { seleccionadas, notas } = parsearDetallePedido(
    pedido.detalle_pedido,
    state.catalogo,
    state.inventario
  );
  seleccionadas.forEach((val, key) => state.piezasSeleccionadasPedido.set(key, val));
  const inputNotas = document.getElementById("ped-notas");
  if (inputNotas) inputNotas.value = notas;

  const refBox = document.getElementById("ped-referencia-anterior");
  if (refBox) {
    const detalleActual = String(pedido.detalle_pedido || "").trim();
    if (detalleActual) {
      refBox.textContent = `Detalle actual: ${detalleActual}`;
      refBox.classList.remove("hidden");
    } else {
      refBox.textContent = "";
      refBox.classList.add("hidden");
    }
  }

  const inputBuscar = document.getElementById("ped-buscar-piezas");
  if (inputBuscar) inputBuscar.value = "";

  const titulo = document.getElementById("modal-ped-titulo");
  const btnSubmit = document.getElementById("btn-submit-pedido");
  if (titulo) titulo.textContent = "✏️ Editar Pedido";
  if (btnSubmit) btnSubmit.textContent = "Guardar Cambios";
  document.getElementById("btn-eliminar-pedido")?.classList.remove("hidden");

  cerrarDropdownPiezas();
  renderOpcionesPiezasPedido(
    state.catalogo,
    state.inventario,
    state.piezasSeleccionadasPedido,
    "",
    actualizarTotalSugeridoPedido
  );
  abrirModal("modal-pedido");
  document.getElementById("ped-cliente")?.focus();
}

let ultimoTituloCronoAuto = "";

function manejarSeleccionPiezasCronograma(pedido, piezasMarcadas) {
  const tituloInput = document.getElementById("crono-titulo");
  if (!tituloInput || !pedido) return;

  const textoPiezas = piezasMarcadas
    .map((p) => `${p.cantidad}x ${p.nombre}`)
    .join(" + ");

  if (piezasMarcadas.length > 0) {
    const sugerido = `${pedido.cliente}: ${textoPiezas}`;
    tituloInput.value = sugerido;
    ultimoTituloCronoAuto = sugerido;
  } else if (tituloInput.value.trim() === ultimoTituloCronoAuto) {
    tituloInput.value = "";
    ultimoTituloCronoAuto = "";
  }
}

function actualizarSelectorPiezasPedidoCrono(pedidoId, seleccionInicial = new Map()) {
  const pedido = pedidoId
    ? state.pedidos.find((p) => String(p.id) === String(pedidoId))
    : null;

  renderPiezasPedidoCronograma(
    pedido,
    state.cronograma,
    state.editandoCronoId,
    seleccionInicial,
    (marcadas) => manejarSeleccionPiezasCronograma(pedido, marcadas)
  );
}

function renderizarVistaCronograma() {
  const filtroEstado = document.getElementById("filtro-cronograma")?.value || "TODOS";

  document.querySelectorAll(".crono-view-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.cronoVista === state.vistaCronograma);
  });

  const btnPrev = document.getElementById("btn-crono-prev");
  const btnNext = document.getElementById("btn-crono-next");
  if (btnPrev) btnPrev.title = state.vistaCronograma === "dia" ? "Día anterior" : "Semana anterior";
  if (btnNext) btnNext.title = state.vistaCronograma === "dia" ? "Día siguiente" : "Semana siguiente";

  renderTabBadges(state.inventario, state.pedidos, state.cronograma);

  if (state.vistaCronograma === "dia") {
    renderCronogramaDia(
      state.cronograma,
      state.fechaCronograma,
      filtroEstado,
      state.inventario,
      {
        onSeleccionarFecha: (fechaISO) => {
          state.fechaCronograma = fechaISO;
          state.semanaCronograma = obtenerLunesSemana(fechaISO);
          renderizarVistaCronograma();
        },
        onCambiarEstado: manejarCambioEstadoRapidoCronograma,
        onEditar: abrirModalEditarCronograma,
        onAgendarDia: (fechaISO, horaISO = "") => abrirModalNuevoCronograma(fechaISO, horaISO)
      }
    );
    return;
  }

  renderCronograma(
    state.cronograma,
    state.semanaCronograma,
    filtroEstado,
    state.inventario,
    {
      onEditar: abrirModalEditarCronograma,
      onClickCelda: (fecha, hora) => abrirModalNuevoCronograma(fecha, hora),
      onCambiarEstado: manejarCambioEstadoRapidoCronograma,
      onAbrirDia: (fechaISO) => {
        state.fechaCronograma = fechaISO;
        state.semanaCronograma = obtenerLunesSemana(fechaISO);
        state.vistaCronograma = "dia";
        renderizarVistaCronograma();
      }
    }
  );
}

async function ofrecerDescuentoFilamentoSiTermino(item, estadoAnterior) {
  if (!item || estadoAnterior === "Terminado" || item.estado !== "Terminado") return;
  const filamentoNombre = String(item.filamento || "").trim();
  const gramos = Number(item.gramos || 0);
  if (!filamentoNombre || gramos <= 0) return;

  const itemInv = state.inventario.find(
    (inv) =>
      inv.categoria === "Filamento" &&
      inv.nombre.trim().toLowerCase() === filamentoNombre.toLowerCase()
  );
  if (!itemInv) return;

  const actual = Number(itemInv.cantidad) || 0;
  const restante = Math.max(0, actual - gramos);
  const msg = `La impresión "${item.titulo}" terminó.\n¿Descontar ${gramos} ${itemInv.unidad || "g"} de "${itemInv.nombre}" del inventario?\n(${actual} → ${restante} ${itemInv.unidad || "g"})`;
  if (!confirm(msg)) return;

  itemInv.cantidad = restante;
  renderizarInventarioActual();
  showToast(`Descontados ${gramos} ${itemInv.unidad || "g"} de ${itemInv.nombre}`);
  await guardarItemInventario({ tipo: "ajustar", id: itemInv.id, cantidad: itemInv.cantidad });
}

async function manejarCambioEstadoRapidoCronograma(id, nuevoEstado) {
  const item = state.cronograma.find((c) => String(c.id).trim() === String(id).trim());
  if (!item) return;
  const estadoAnterior = item.estado;
  item.estado = nuevoEstado;
  renderizarVistaCronograma();
  showToast("Estado de impresión actualizado");
  await guardarCronograma({
    tipo: "editar",
    item: {
      ...item,
      fecha: normalizarFechaISO(item.fecha),
      hora_inicio: normalizarHoraInput(item.hora_inicio)
    }
  });
  await ofrecerDescuentoFilamentoSiTermino(item, estadoAnterior);
}

async function sincronizarEstadosAutomaticosCronograma() {
  if (!Array.isArray(state.cronograma) || state.cronograma.length === 0) return;
  const ahora = new Date();
  const actualizados = [];

  for (const item of state.cronograma) {
    const nuevoEstado = calcularEstadoAutomatico(item, ahora);
    if (nuevoEstado !== String(item.estado || "Programado").trim()) {
      item.estado = nuevoEstado;
      actualizados.push({
        ...item,
        fecha: normalizarFechaISO(item.fecha),
        hora_inicio: normalizarHoraInput(item.hora_inicio)
      });
    }
  }

  if (actualizados.length === 0) return;

  renderizarVistaCronograma();
  showToast("Estados del cronograma actualizados según la hora");
  await Promise.all(
    actualizados.map((item) => guardarCronograma({ tipo: "editar", item }))
  );
}

function seleccionarFilamentoCrono(nombre) {
  renderDesplegableFilamentosCrono(state.inventario, nombre, seleccionarFilamentoCrono);
  cerrarDropdownFilamento();
}

function poblarSelectsCronograma(pedidoIdActual = "", filamentoActual = "") {
  const selPedido = document.getElementById("crono-pedido");

  if (selPedido) {
    const activos = state.pedidos.filter(
      (p) => p.estado !== "Entregado" || String(p.id) === String(pedidoIdActual)
    );
    const opcionesPed = activos.map((p) => {
      const f = normalizarFechaInput(p.fecha_entrega) || p.fecha_entrega;
      return `<option value="${String(p.id).replace(/"/g, "&quot;")}">${p.cliente} — ${p.detalle_pedido} (${f})</option>`;
    });
    selPedido.innerHTML =
      `<option value="">— Sin pedido vinculado (stock / prueba) —</option>` +
      opcionesPed.join("");
    selPedido.value = pedidoIdActual ? String(pedidoIdActual) : "";
  }

  cerrarDropdownFilamento();
  renderDesplegableFilamentosCrono(state.inventario, filamentoActual, seleccionarFilamentoCrono);
}

function actualizarPreviewCronograma() {
  const fecha = document.getElementById("crono-fecha")?.value || "";
  const horaInicio = document.getElementById("crono-hora-inicio")?.value || "";
  const horas = Math.max(0, parseInt(document.getElementById("crono-horas")?.value, 10) || 0);
  const minutos = Math.max(0, parseInt(document.getElementById("crono-minutos")?.value, 10) || 0);
  const estado = document.getElementById("crono-estado")?.value || "Programado";
  const duracionMin = horas * 60 + minutos;

  const previewEl = document.getElementById("crono-fin-preview");
  const alertaEl = document.getElementById("crono-alerta-choque");

  if (previewEl) {
    if (duracionMin <= 0) {
      previewEl.textContent = "La duración debe ser mayor a 0 min";
    } else {
      const fin = calcularFinImpresion(fecha, horaInicio, duracionMin);
      previewEl.textContent = `${fin.etiqueta} (${formatearDuracion(duracionMin)})`;
    }
  }

  if (alertaEl) {
    const choques = detectarSolapamientos(
      { fecha, hora_inicio: horaInicio, duracion_min: duracionMin, estado },
      state.cronograma,
      state.editandoCronoId
    );
    if (choques.length > 0) {
      const resumenChoques = choques
        .map((c) => `"${c.titulo}" (${normalizarFechaISO(c.fecha)} ${normalizarHoraInput(c.hora_inicio)}, ${formatearDuracion(c.duracion_min)})`)
        .join(", ");
      alertaEl.textContent = `⚠️ Se cruza en la Bambu Lab A1 con: ${resumenChoques}`;
      alertaEl.classList.remove("hidden");
    } else {
      alertaEl.textContent = "";
      alertaEl.classList.add("hidden");
    }
  }
}

function aplicarPedidoSeleccionadoCrono(pedidoId) {
  const tituloInput = document.getElementById("crono-titulo");

  if (!pedidoId) {
    actualizarSelectorPiezasPedidoCrono("");
    if (tituloInput && tituloInput.value.trim() === ultimoTituloCronoAuto) {
      tituloInput.value = "";
      ultimoTituloCronoAuto = "";
    }
    return;
  }

  const p = state.pedidos.find((ped) => String(ped.id) === String(pedidoId));
  if (!p) {
    actualizarSelectorPiezasPedidoCrono("");
    return;
  }

  const { piezas } = extraerPiezasDePedido(p.detalle_pedido);
  if (piezas.length === 0) {
    actualizarSelectorPiezasPedidoCrono(pedidoId);
    if (tituloInput) {
      const actual = tituloInput.value.trim();
      if (!actual || actual === ultimoTituloCronoAuto) {
        const sugerido = `${p.cliente}: ${p.detalle_pedido}`;
        tituloInput.value = sugerido;
        ultimoTituloCronoAuto = sugerido;
      }
    }
    return;
  }

  if (tituloInput && tituloInput.value.trim() === ultimoTituloCronoAuto) {
    tituloInput.value = "";
    ultimoTituloCronoAuto = "";
  }
  actualizarSelectorPiezasPedidoCrono(pedidoId);
}

function abrirModalNuevoCronograma(fechaDefault = "", horaDefault = "") {
  const form = document.getElementById("form-cronograma");
  if (!form) return;

  state.editandoCronoId = null;
  ultimoTituloCronoAuto = "";
  form.reset();

  const ahora = new Date();
  const proxHora = (ahora.getHours() + 1) % 24;
  const fechaInicial = normalizarFechaISO(fechaDefault) || fechaLocalAISO(ahora);
  const horaInicial =
    normalizarHoraInput(horaDefault) || `${String(proxHora).padStart(2, "0")}:00`;

  poblarSelectsCronograma("", "");
  actualizarSelectorPiezasPedidoCrono("");

  document.getElementById("crono-fecha").value = fechaInicial;
  document.getElementById("crono-hora-inicio").value = horaInicial;
  document.getElementById("crono-horas").value = 2;
  document.getElementById("crono-minutos").value = 0;
  document.getElementById("crono-estado").value = "Programado";

  document.getElementById("modal-crono-titulo").textContent = "🖨️ Agendar Impresión";
  document.getElementById("btn-submit-crono").textContent = "Agendar Impresión";
  document.getElementById("btn-eliminar-crono")?.classList.add("hidden");

  actualizarPreviewCronograma();
  abrirModal("modal-cronograma");
  document.getElementById("crono-titulo")?.focus();
}

function abrirModalNuevoCronogramaDesdePedido(pedidoId) {
  abrirModalNuevoCronograma("");
  const selPedido = document.getElementById("crono-pedido");
  if (selPedido && pedidoId) {
    selPedido.value = String(pedidoId);
    aplicarPedidoSeleccionadoCrono(pedidoId);
  }
}

function abrirModalEditarCronograma(id) {
  const item = state.cronograma.find((c) => String(c.id).trim() === String(id).trim());
  const form = document.getElementById("form-cronograma");
  if (!item || !form) return;

  state.editandoCronoId = item.id;
  ultimoTituloCronoAuto = "";
  form.reset();

  poblarSelectsCronograma(item.pedido_id || "", item.filamento || "");
  const selInicialPiezas = item.pedido_id
    ? extraerPiezasDeTituloCrono(item.titulo)
    : new Map();
  actualizarSelectorPiezasPedidoCrono(item.pedido_id || "", selInicialPiezas);

  const dur = Math.max(0, Math.round(Number(item.duracion_min) || 0));
  document.getElementById("crono-titulo").value = item.titulo || "";
  document.getElementById("crono-fecha").value = normalizarFechaISO(item.fecha);
  document.getElementById("crono-hora-inicio").value = normalizarHoraInput(item.hora_inicio);
  document.getElementById("crono-horas").value = Math.floor(dur / 60);
  document.getElementById("crono-minutos").value = dur % 60;
  document.getElementById("crono-gramos").value = item.gramos ? Number(item.gramos) : "";
  document.getElementById("crono-responsable").value = item.responsable || "";
  document.getElementById("crono-estado").value = item.estado || "Programado";
  document.getElementById("crono-notas").value = item.notas || "";

  document.getElementById("modal-crono-titulo").textContent = "✏️ Editar Impresión";
  document.getElementById("btn-submit-crono").textContent = "Guardar Cambios";
  document.getElementById("btn-eliminar-crono")?.classList.remove("hidden");

  actualizarPreviewCronograma();
  abrirModal("modal-cronograma");
  document.getElementById("crono-titulo")?.focus();
}

function actualizarPreviewCostoCatalogo() {
  const mat = parseFloat(document.getElementById("edit-cat-mat")?.value) || 0;
  const luz = parseFloat(document.getElementById("edit-cat-luz")?.value) || 0;
  const desg = parseFloat(document.getElementById("edit-cat-desg")?.value) || 0;
  const preview = document.getElementById("edit-cat-costo-preview");
  if (preview) preview.textContent = fmtDec(mat + luz + desg);
}

function obtenerTarifas3D() {
  const t = CONFIG?.TARIFAS_3D || {};
  return {
    precioFilamentoKg: Number(t.precioFilamentoKg) || 75000,
    luzPorHora: Number(t.luzPorHora) || 85,
    desgastePorHora: Number(t.desgastePorHora) || 400,
    multiplicadorSugerido: Number(t.multiplicadorSugerido) || 3
  };
}

function abrirModalNuevoCatalogo() {
  const form = document.getElementById("form-editar-catalogo");
  if (!form) return;

  state.editandoCatalogoId = null;
  form.reset();
  const tarifas = obtenerTarifas3D();
  document.getElementById("calc-cat-precio-kg").value = tarifas.precioFilamentoKg;
  const calcDetails = document.getElementById("cat-calc-details");
  if (calcDetails) calcDetails.open = false;

  document.getElementById("modal-edit-cat-titulo").textContent = "➕ Nueva Pieza en el Catálogo";
  document.getElementById("btn-submit-cat").textContent = "Guardar Pieza";
  actualizarPreviewCostoCatalogo();
  abrirModal("modal-editar-catalogo");
  document.getElementById("edit-cat-nombre")?.focus();
}

function abrirModalEditarCatalogo(id) {
  const pieza = state.catalogo.find((p) => String(p.id).trim() === String(id).trim());
  const form = document.getElementById("form-editar-catalogo");
  if (!pieza || !form) return;

  state.editandoCatalogoId = pieza.id;
  form.reset();
  const tarifas = obtenerTarifas3D();
  document.getElementById("calc-cat-precio-kg").value = tarifas.precioFilamentoKg;
  const calcDetails = document.getElementById("cat-calc-details");
  if (calcDetails) calcDetails.open = false;

  document.getElementById("edit-cat-nombre").value = pieza.nombre || "";
  document.getElementById("edit-cat-mat").value = Number(pieza.mat) || 0;
  document.getElementById("edit-cat-luz").value = Number(pieza.luz) || 0;
  document.getElementById("edit-cat-desg").value = Number(pieza.desg) || 0;
  document.getElementById("edit-cat-sug").value = Number(pieza.sugerido) || 0;

  document.getElementById("modal-edit-cat-titulo").textContent = "✏️ Editar Pieza del Catálogo";
  document.getElementById("btn-submit-cat").textContent = "Guardar Cambios";
  actualizarPreviewCostoCatalogo();
  abrirModal("modal-editar-catalogo");
  document.getElementById("edit-cat-nombre")?.focus();
}

function abrirModalNuevoGasto() {
  const formGasto = document.getElementById("form-gasto");
  if (!formGasto) return;
  state.editandoGastoId = null;
  formGasto.reset();
  document.getElementById("modal-gasto-titulo").textContent = "🧾 Registrar Compra o Gasto";
  const btnSubmit = document.getElementById("btn-submit-gasto");
  if (btnSubmit) btnSubmit.textContent = "Guardar Gasto";
  abrirModal("modal-gasto");
  document.getElementById("gas-concepto")?.focus();
}

function abrirModalEditarGasto(id) {
  const gasto = state.gastos.find((g) => String(g.id).trim() === String(id).trim());
  const formGasto = document.getElementById("form-gasto");
  if (!gasto || !formGasto) return;

  state.editandoGastoId = gasto.id;
  formGasto.reset();

  document.getElementById("gas-concepto").value = gasto.concepto || "";
  document.getElementById("gas-monto").value = Number(gasto.monto) || 0;

  const selCat = document.getElementById("gas-categoria");
  if (selCat) {
    const catMatch = Array.from(selCat.options).find(
      (opt) => opt.value.trim().toLowerCase() === String(gasto.categoria || "").trim().toLowerCase()
    );
    selCat.value = catMatch ? catMatch.value : "Otro";
  }

  const selOrigen = document.getElementById("gas-origen");
  if (selOrigen) {
    const orgMatch = Array.from(selOrigen.options).find(
      (opt) => opt.value.trim().toLowerCase() === String(gasto.pagado_por || "").trim().toLowerCase()
    );
    selOrigen.value = orgMatch ? orgMatch.value : "Caja";
  }

  document.getElementById("modal-gasto-titulo").textContent = "✏️ Editar Gasto / Aporte";
  const btnSubmit = document.getElementById("btn-submit-gasto");
  if (btnSubmit) btnSubmit.textContent = "Guardar Cambios";

  abrirModal("modal-gasto");
  document.getElementById("gas-concepto")?.focus();
}

async function ejecutarConBloqueo(btn, fn) {
  if (btn && btn.disabled) return;
  if (btn) btn.disabled = true;
  try {
    return await fn();
  } finally {
    if (btn) btn.disabled = false;
  }
}

function initEventListeners() {
  document.getElementById("btn-sync").addEventListener("click", sincronizar);
  document.getElementById("btn-agregar-pedido").addEventListener("click", agregarAlPedido);
  document.getElementById("btn-registrar-venta").addEventListener("click", (e) =>
    ejecutarConBloqueo(e.currentTarget, registrarVenta)
  );
  document.getElementById("btn-copiar-resumen").addEventListener("click", copiarResumen);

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

      if (btn.dataset.tab === "cronograma") {
        sincronizarEstadosAutomaticosCronograma();
        renderizarVistaCronograma();
        if (state.vistaCronograma === "semana" && !state.cronoScrollInicialHecho) {
          const wrap = document.getElementById("crono-scroll-wrap");
          if (wrap) {
            const horaFocus = Math.max(0, new Date().getHours() - 2);
            wrap.scrollTop = Math.min(336, horaFocus * 48);
          }
          state.cronoScrollInicialHecho = true;
        }
      }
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
      return;
    }

    const editCatalogoBtn = e.target.closest("[data-edit-catalogo]");
    if (editCatalogoBtn) {
      abrirModalEditarCatalogo(editCatalogoBtn.dataset.editCatalogo);
      return;
    }

    const editGastoBtn = e.target.closest("[data-edit-gasto]");
    if (editGastoBtn) {
      abrirModalEditarGasto(editGastoBtn.dataset.editGasto);
    }
  });

  // --- EVENTOS VENTAS HISTORIAL ---
  document.getElementById("buscar-ventas")?.addEventListener("input", renderizarDashboardActual);
  document.getElementById("btn-toggle-todas-ventas")?.addEventListener("click", () => {
    state.mostrarTodasVentas = !state.mostrarTodasVentas;
    renderizarDashboardActual();
  });

  // --- EVENTOS CATÁLOGO ---
  document.getElementById("buscar-catalogo")?.addEventListener("input", renderizarCatalogoActual);
  document.getElementById("btn-abrir-modal-cat")?.addEventListener("click", abrirModalNuevoCatalogo);

  document.getElementById("btn-aplicar-calc-cat")?.addEventListener("click", () => {
    const gramos = Math.max(0, parseFloat(document.getElementById("calc-cat-gramos")?.value) || 0);
    const horas = Math.max(0, parseFloat(document.getElementById("calc-cat-horas")?.value) || 0);
    const precioKg = Math.max(0, parseFloat(document.getElementById("calc-cat-precio-kg")?.value) || 0);

    if (gramos <= 0 && horas <= 0) {
      alert("Ingresa gramos de filamento o tiempo de impresión en horas.");
      document.getElementById("calc-cat-gramos")?.focus();
      return;
    }

    const tarifas = obtenerTarifas3D();
    const mat = Number(((gramos / 1000) * precioKg).toFixed(2));
    const luz = Number((horas * tarifas.luzPorHora).toFixed(2));
    const desg = Number((horas * tarifas.desgastePorHora).toFixed(2));
    const sug = Math.round(((mat + luz + desg) * tarifas.multiplicadorSugerido) / 500) * 500;

    document.getElementById("edit-cat-mat").value = mat;
    document.getElementById("edit-cat-luz").value = luz;
    document.getElementById("edit-cat-desg").value = desg;
    document.getElementById("edit-cat-sug").value = sug;
    actualizarPreviewCostoCatalogo();
  });

  ["edit-cat-mat", "edit-cat-luz", "edit-cat-desg"].forEach((elId) => {
    document.getElementById(elId)?.addEventListener("input", actualizarPreviewCostoCatalogo);
  });

  const formEditCat = document.getElementById("form-editar-catalogo");
  if (formEditCat) {
    formEditCat.addEventListener("submit", async (e) => {
      e.preventDefault();
      await ejecutarConBloqueo(document.getElementById("btn-submit-cat"), async () => {
        const nombre = document.getElementById("edit-cat-nombre").value.trim();
        if (!nombre) {
          alert("Escribe un nombre para la pieza.");
          document.getElementById("edit-cat-nombre")?.focus();
          return;
        }

        const campos = {
          nombre,
          mat: parseFloat(document.getElementById("edit-cat-mat").value) || 0,
          luz: parseFloat(document.getElementById("edit-cat-luz").value) || 0,
          desg: parseFloat(document.getElementById("edit-cat-desg").value) || 0,
          sugerido: parseFloat(document.getElementById("edit-cat-sug").value) || 0
        };

        if (state.editandoCatalogoId === null) {
          const nuevaPieza = { id: "p_" + Date.now(), ...campos };
          state.catalogo.push(nuevaPieza);
          renderizarCatalogoActual();
          formEditCat.reset();
          cerrarModal("modal-editar-catalogo");
          showToast("Pieza agregada al catálogo");
          await guardarEnSheets(CONFIG.SHEETS_URL, {
            sheet: "Catalogo",
            action: "add",
            row: nuevaPieza
          });
          return;
        }

        const pieza = state.catalogo.find(
          (p) => String(p.id).trim() === String(state.editandoCatalogoId).trim()
        );
        if (!pieza) return;

        Object.assign(pieza, campos);
        state.pedidoActual = state.pedidoActual.map((item) =>
          String(item.id).trim() === String(pieza.id).trim()
            ? { ...pieza, cant: item.cant }
            : item
        );

        renderizarCatalogoActual();
        renderPedido(state.pedidoActual, state.ventas, state.gastos);
        formEditCat.reset();
        cerrarModal("modal-editar-catalogo");
        showToast("Pieza actualizada en el catálogo");

        await guardarEnSheets(CONFIG.SHEETS_URL, {
          sheet: "Catalogo",
          action: "update",
          row: {
            id: pieza.id,
            nombre: pieza.nombre,
            mat: pieza.mat,
            luz: pieza.luz,
            desg: pieza.desg,
            sugerido: pieza.sugerido
          }
        });
      });
    });
  }

  // --- EVENTOS GASTOS ---
  document.getElementById("buscar-gastos")?.addEventListener("input", renderizarGastosActual);
  document.getElementById("filtro-gastos-origen")?.addEventListener("change", renderizarGastosActual);

  const formGasto = document.getElementById("form-gasto");
  document.getElementById("btn-abrir-modal-gasto")?.addEventListener("click", abrirModalNuevoGasto);

  if (formGasto) {
    formGasto.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btnSubmit = document.getElementById("btn-submit-gasto") || formGasto.querySelector('button[type="submit"]');
      await ejecutarConBloqueo(btnSubmit, async () => {
        const concepto = document.getElementById("gas-concepto").value.trim();
        const categoria = document.getElementById("gas-categoria").value;
        const monto = parseFloat(document.getElementById("gas-monto").value) || 0;
        const pagado_por = document.getElementById("gas-origen").value;
        if (!concepto || monto <= 0) {
          alert("Escribe una descripción y un valor mayor a $0.");
          return;
        }

        if (state.editandoGastoId !== null) {
          const gasto = state.gastos.find(
            (g) => String(g.id).trim() === String(state.editandoGastoId).trim()
          );
          if (!gasto) return;

          gasto.concepto = concepto;
          gasto.categoria = categoria;
          gasto.monto = monto;
          gasto.pagado_por = pagado_por;

          renderizarGastosActual();
          renderizarDashboardActual();
          renderPreviewPedido(state.pedidoActual, state.ventas, state.gastos);

          formGasto.reset();
          cerrarModal("modal-gasto");
          showToast("Gasto actualizado");
          await guardarEnSheets(CONFIG.GASTOS_URL, {
            sheet: "Gastos",
            action: "update",
            row: {
              id: gasto.id,
              fecha: gasto.fecha,
              concepto: gasto.concepto,
              categoria: gasto.categoria,
              monto: gasto.monto,
              pagado_por: gasto.pagado_por
            }
          });
          return;
        }

        const ahora = new Date();
        const fecha =
          ahora.toLocaleDateString("es-CO", { day: "2-digit", month: "short" }) +
          " " +
          ahora.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });

        const row = { id: "g_" + Date.now(), fecha, concepto, categoria, monto, pagado_por };
        state.gastos.unshift(row);
        renderizarGastosActual();
        renderizarDashboardActual();
        renderPreviewPedido(state.pedidoActual, state.ventas, state.gastos);

        formGasto.reset();
        cerrarModal("modal-gasto");
        showToast("Gasto registrado");
        await guardarEnSheets(CONFIG.GASTOS_URL, { sheet: "Gastos", action: "add", row });
      });
    });
  }

  // --- EVENTOS MODALES ---
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => cerrarModal(btn.dataset.closeModal));
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const opcionesPiezas = document.getElementById("ped-opciones-piezas");
      if (opcionesPiezas && !opcionesPiezas.classList.contains("hidden")) {
        cerrarDropdownPiezas();
      }
      const opcionesFil = document.getElementById("crono-filamento-opciones");
      if (opcionesFil && !opcionesFil.classList.contains("hidden")) {
        cerrarDropdownFilamento();
      }
    }
  });

  // --- EVENTOS INVENTARIO ---
  const formInv = document.getElementById("form-inventario");
  const filtroInv = document.getElementById("filtro-inv");
  const btnAbrirModalInv = document.getElementById("btn-abrir-modal-inv");

  if (btnAbrirModalInv && formInv) {
    btnAbrirModalInv.addEventListener("click", abrirModalNuevoInventario);
  }

  document.getElementById("buscar-inv")?.addEventListener("input", renderizarInventarioActual);

  document.getElementById("btn-filtro-stock-bajo")?.addEventListener("click", () => {
    state.soloStockBajoInv = !state.soloStockBajoInv;
    renderizarInventarioActual();
  });

  document.getElementById("btn-eliminar-inv")?.addEventListener("click", async (e) => {
    await ejecutarConBloqueo(e.currentTarget, async () => {
      if (state.editandoInventarioId === null) return;
      if (!confirm("¿Eliminar este ítem del inventario?")) return;
      const id = state.editandoInventarioId;
      state.inventario = state.inventario.filter((i) => String(i.id) !== String(id));
      renderizarInventarioActual();
      cerrarModal("modal-inventario");
      showToast("Ítem eliminado del inventario");
      await deleteRowFromSheet(CONFIG.SHEETS_URL, "Inventario", id);
    });
  });

  if (formInv) {
    formInv.addEventListener("submit", async (e) => {
      e.preventDefault();
      await ejecutarConBloqueo(document.getElementById("btn-submit-inv"), async () => {
        const campos = {
          categoria: document.getElementById("inv-categoria").value,
          nombre: document.getElementById("inv-nombre").value.trim(),
          cantidad: Number(document.getElementById("inv-cantidad").value),
          unidad: document.getElementById("inv-unidad").value,
          minimo: Number(document.getElementById("inv-minimo").value || 0),
          color_hex: document.getElementById("inv-color").value
        };

        if (state.editandoInventarioId !== null) {
          const item = state.inventario.find((i) => String(i.id) === String(state.editandoInventarioId));
          if (!item) return;
          Object.assign(item, campos);
          renderizarInventarioActual();
          formInv.reset();
          cerrarModal("modal-inventario");
          showToast("Ítem actualizado");
          await guardarItemInventario({ tipo: "editar", item });
          return;
        }

        const nuevo = {
          id: Date.now().toString(),
          ...campos
        };
        state.inventario.push(nuevo);
        renderizarInventarioActual();
        formInv.reset();
        cerrarModal("modal-inventario");
        showToast("Ítem guardado en inventario");
        await guardarItemInventario({ tipo: "nuevo", item: nuevo });
      });
    });
  }

  if (filtroInv) {
    filtroInv.addEventListener("change", renderizarInventarioActual);
  }

  // --- EVENTOS PEDIDOS ---
  const formPedidos = document.getElementById("form-pedidos");
  const filtroPedidos = document.getElementById("filtro-pedidos");
  const btnAbrirModalPedido = document.getElementById("btn-abrir-modal-pedido");
  const inputBuscarPiezas = document.getElementById("ped-buscar-piezas");
  const dropdownPiezas = document.getElementById("ped-piezas-dropdown");
  const btnTogglePiezas = document.getElementById("btn-toggle-piezas");
  const opcionesPiezasCont = document.getElementById("ped-opciones-piezas");

  if (btnAbrirModalPedido && formPedidos) {
    btnAbrirModalPedido.addEventListener("click", abrirModalNuevoPedido);
  }

  if (inputBuscarPiezas) {
    inputBuscarPiezas.addEventListener("focus", abrirDropdownPiezas);
    inputBuscarPiezas.addEventListener("click", abrirDropdownPiezas);
    inputBuscarPiezas.addEventListener("input", (e) => {
      abrirDropdownPiezas();
      renderOpcionesPiezasPedido(
        state.catalogo,
        state.inventario,
        state.piezasSeleccionadasPedido,
        e.target.value,
        actualizarTotalSugeridoPedido
      );
    });
  }

  if (btnTogglePiezas) {
    btnTogglePiezas.addEventListener("click", () => {
      if (opcionesPiezasCont && opcionesPiezasCont.classList.contains("hidden")) {
        abrirDropdownPiezas();
        inputBuscarPiezas?.focus();
      } else {
        cerrarDropdownPiezas();
      }
    });
  }

  document.addEventListener("click", (e) => {
    if (
      dropdownPiezas &&
      opcionesPiezasCont &&
      !opcionesPiezasCont.classList.contains("hidden") &&
      !dropdownPiezas.contains(e.target)
    ) {
      cerrarDropdownPiezas();
    }
  });

  if (formPedidos) {
    formPedidos.addEventListener("submit", async (e) => {
      e.preventDefault();
      await ejecutarConBloqueo(document.getElementById("btn-submit-pedido"), async () => {
        const partes = Array.from(state.piezasSeleccionadasPedido.values()).map(
          (p) => `${p.cantidad}x ${p.nombre}`
        );
        const notas = document.getElementById("ped-notas")?.value.trim() || "";
        let detallePedido = partes.join(" + ");
        if (notas) {
          detallePedido = detallePedido ? `${detallePedido} — ${notas}` : notas;
        }

        if (!detallePedido) {
          alert("Selecciona al menos una pieza o escribe una especificación.");
          inputBuscarPiezas?.focus();
          return;
        }

        if (state.editandoPedidoId !== null) {
          const pedido = state.pedidos.find((p) => String(p.id) === String(state.editandoPedidoId));
          if (!pedido) return;

          pedido.fecha_entrega = document.getElementById("ped-entrega").value;
          pedido.cliente = document.getElementById("ped-cliente").value.trim();
          pedido.detalle_pedido = detallePedido;
          pedido.total = Number(document.getElementById("ped-total").value);
          pedido.abono = Number(document.getElementById("ped-abono").value || 0);

          renderizarPedidosActual();
          formPedidos.reset();
          state.piezasSeleccionadasPedido.clear();
          ultimoTotalSugeridoPedido = null;
          cerrarModal("modal-pedido");
          showToast("Pedido actualizado");
          await guardarPedido({ tipo: "editar", pedido });
          return;
        }

        const nuevoPedido = {
          id: Date.now().toString(),
          fecha_pedido: new Date().toISOString().split("T")[0],
          fecha_entrega: document.getElementById("ped-entrega").value,
          cliente: document.getElementById("ped-cliente").value.trim(),
          detalle_pedido: detallePedido,
          total: Number(document.getElementById("ped-total").value),
          abono: Number(document.getElementById("ped-abono").value || 0),
          estado: "Por imprimir"
        };
        state.pedidos.push(nuevoPedido);
        renderizarPedidosActual();
        formPedidos.reset();
        state.piezasSeleccionadasPedido.clear();
        ultimoTotalSugeridoPedido = null;
        cerrarModal("modal-pedido");
        showToast("Pedido agendado");
        await guardarPedido({ tipo: "nuevo", pedido: nuevoPedido });
      });
    });
  }

  if (filtroPedidos) {
    filtroPedidos.addEventListener("change", renderizarPedidosActual);
  }

  document.getElementById("buscar-pedidos")?.addEventListener("input", renderizarPedidosActual);

  document.getElementById("btn-eliminar-pedido")?.addEventListener("click", async (e) => {
    await ejecutarConBloqueo(e.currentTarget, async () => {
      if (state.editandoPedidoId === null) return;
      if (!confirm("¿Eliminar este pedido?")) return;
      const id = state.editandoPedidoId;
      state.pedidos = state.pedidos.filter((p) => String(p.id).trim() !== String(id).trim());
      renderizarPedidosActual();
      cerrarModal("modal-pedido");
      showToast("Pedido eliminado");
      await deleteRowFromSheet(CONFIG.SHEETS_URL, "Pedidos", id);
    });
  });

  // --- EVENTOS CRONOGRAMA ---
  document.querySelectorAll(".crono-view-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.vistaCronograma = btn.dataset.cronoVista === "dia" ? "dia" : "semana";
      renderizarVistaCronograma();
      if (state.vistaCronograma === "semana" && !state.cronoScrollInicialHecho) {
        const wrap = document.getElementById("crono-scroll-wrap");
        if (wrap) {
          const horaFocus = Math.max(0, new Date().getHours() - 2);
          wrap.scrollTop = Math.min(336, horaFocus * 48);
        }
        state.cronoScrollInicialHecho = true;
      }
    });
  });

  document.getElementById("btn-crono-prev")?.addEventListener("click", () => {
    if (state.vistaCronograma === "dia") {
      state.fechaCronograma = sumarDiasISO(state.fechaCronograma, -1);
      state.semanaCronograma = obtenerLunesSemana(state.fechaCronograma);
    } else {
      const lunesISO = fechaLocalAISO(state.semanaCronograma);
      state.semanaCronograma = obtenerLunesSemana(sumarDiasISO(lunesISO, -7));
      state.fechaCronograma = fechaLocalAISO(state.semanaCronograma);
    }
    renderizarVistaCronograma();
  });

  document.getElementById("btn-crono-hoy")?.addEventListener("click", () => {
    const hoy = new Date();
    state.fechaCronograma = fechaLocalAISO(hoy);
    state.semanaCronograma = obtenerLunesSemana(hoy);
    renderizarVistaCronograma();
  });

  document.getElementById("btn-crono-next")?.addEventListener("click", () => {
    if (state.vistaCronograma === "dia") {
      state.fechaCronograma = sumarDiasISO(state.fechaCronograma, 1);
      state.semanaCronograma = obtenerLunesSemana(state.fechaCronograma);
    } else {
      const lunesISO = fechaLocalAISO(state.semanaCronograma);
      state.semanaCronograma = obtenerLunesSemana(sumarDiasISO(lunesISO, 7));
      state.fechaCronograma = fechaLocalAISO(state.semanaCronograma);
    }
    renderizarVistaCronograma();
  });

  document.getElementById("filtro-cronograma")?.addEventListener("change", renderizarVistaCronograma);

  document.getElementById("btn-abrir-modal-crono")?.addEventListener("click", () => {
    const fechaDefault = state.vistaCronograma === "dia" ? state.fechaCronograma : "";
    abrirModalNuevoCronograma(fechaDefault);
  });

  document.getElementById("crono-pedido")?.addEventListener("change", (e) => {
    aplicarPedidoSeleccionadoCrono(e.target.value);
  });

  ["crono-fecha", "crono-hora-inicio", "crono-horas", "crono-minutos", "crono-estado"].forEach((elId) => {
    const el = document.getElementById(elId);
    if (el) {
      el.addEventListener("input", actualizarPreviewCronograma);
      el.addEventListener("change", actualizarPreviewCronograma);
    }
  });

  document.getElementById("btn-eliminar-crono")?.addEventListener("click", async (e) => {
    await ejecutarConBloqueo(e.currentTarget, async () => {
      if (state.editandoCronoId === null) return;
      if (!confirm("¿Eliminar esta impresión del cronograma?")) return;
      const id = state.editandoCronoId;
      state.cronograma = state.cronograma.filter((c) => String(c.id).trim() !== String(id).trim());
      renderizarVistaCronograma();
      cerrarModal("modal-cronograma");
      showToast("Impresión eliminada");
      await guardarCronograma({ tipo: "eliminar", id });
    });
  });

  const formCrono = document.getElementById("form-cronograma");
  const btnFilamentoCrono = document.getElementById("btn-crono-filamento");
  const dropdownFilamentoCrono = document.getElementById("crono-filamento-dropdown");
  const opcionesFilamentoCrono = document.getElementById("crono-filamento-opciones");

  if (btnFilamentoCrono) {
    btnFilamentoCrono.addEventListener("click", () => {
      if (opcionesFilamentoCrono && opcionesFilamentoCrono.classList.contains("hidden")) {
        abrirDropdownFilamento();
      } else {
        cerrarDropdownFilamento();
      }
    });
  }

  document.addEventListener("click", (e) => {
    if (
      dropdownFilamentoCrono &&
      opcionesFilamentoCrono &&
      !opcionesFilamentoCrono.classList.contains("hidden") &&
      !dropdownFilamentoCrono.contains(e.target)
    ) {
      cerrarDropdownFilamento();
    }
  });

  // --- EVENTOS ENTREGA DE PEDIDO A VENTAS ---
  ["ent-pintura", "ent-precio"].forEach((elId) => {
    document.getElementById(elId)?.addEventListener("input", () => {
      if (state.pedidoEntregandoId === null) return;
      const pedido = state.pedidos.find((p) => String(p.id) === String(state.pedidoEntregandoId));
      if (pedido) renderPreviewEntregaPedido(pedido, state.catalogo, state.ventas, state.gastos);
    });
  });

  const formEntregar = document.getElementById("form-entregar-pedido");
  if (formEntregar) {
    formEntregar.addEventListener("submit", async (e) => {
      e.preventDefault();
      await ejecutarConBloqueo(formEntregar.querySelector('button[type="submit"]'), async () => {
        const pedido = state.pedidos.find((p) => String(p.id) === String(state.pedidoEntregandoId));
        if (!pedido) return;

        const calc = renderPreviewEntregaPedido(pedido, state.catalogo, state.ventas, state.gastos);
        const ahora = new Date();
        const fecha =
          ahora.toLocaleDateString("es-CO", { day: "2-digit", month: "short" }) +
          " " +
          ahora.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });

        const detalleBase = `${pedido.cliente ? pedido.cliente + ": " : ""}${pedido.detalle_pedido || ""}`.trim();
        const row = {
          id: "v_" + Date.now(),
          fecha,
          detalle: detalleBase + (calc.pint > 0 ? " (+pintura)" : ""),
          ingreso: calc.ingreso,
          caja: calc.caja,
          utilidad: calc.utilidad,
          andrea: Number(calc.rep.andrea.toFixed(2)),
          nico: Number(calc.rep.nico.toFixed(2)),
          mariana: Number(calc.rep.mariana.toFixed(2))
        };

        const { piezas } = extraerPiezasDePedido(pedido.detalle_pedido);
        for (const piezaEntregada of piezas) {
          const itemInv = state.inventario.find(
            (inv) =>
              inv.categoria === "Producto Terminado" &&
              inv.nombre.trim().toLowerCase() === piezaEntregada.nombre.trim().toLowerCase()
          );
          if (itemInv) {
            itemInv.cantidad = Math.max(0, Number(itemInv.cantidad) - Number(piezaEntregada.cantidad));
            await guardarItemInventario({ tipo: "ajustar", id: itemInv.id, cantidad: itemInv.cantidad });
          }
        }

        state.ventas.unshift(row);
        pedido.estado = "Entregado";
        state.pedidoEntregandoId = null;

        renderizarInventarioActual();
        renderizarPedidosActual();
        renderizarDashboardActual();
        renderPreviewPedido(state.pedidoActual, state.ventas, state.gastos);

        formEntregar.reset();
        cerrarModal("modal-entregar-pedido");
        showToast("Pedido entregado y venta registrada");

        await guardarPedido({ tipo: "estado", id: pedido.id, estado: "Entregado" });
        await guardarEnSheets(CONFIG.SHEETS_URL, { sheet: "Ventas", action: "add", row });
      });
    });
  }

  if (formCrono) {
    formCrono.addEventListener("submit", async (e) => {
      e.preventDefault();
      await ejecutarConBloqueo(document.getElementById("btn-submit-crono"), async () => {
        const horas = Math.max(0, parseInt(document.getElementById("crono-horas").value, 10) || 0);
        const minutos = Math.max(0, parseInt(document.getElementById("crono-minutos").value, 10) || 0);
        const duracionMin = horas * 60 + minutos;
        if (duracionMin <= 0) {
          alert("La duración debe ser mayor a 0 minutos.");
          document.getElementById("crono-horas")?.focus();
          return;
        }

        const payloadCampos = {
          fecha: document.getElementById("crono-fecha").value,
          hora_inicio: document.getElementById("crono-hora-inicio").value,
          duracion_min: duracionMin,
          titulo: document.getElementById("crono-titulo").value.trim(),
          pedido_id: document.getElementById("crono-pedido").value,
          filamento: document.getElementById("crono-filamento").value,
          gramos: Number(document.getElementById("crono-gramos").value || 0),
          responsable: document.getElementById("crono-responsable").value,
          estado: document.getElementById("crono-estado").value,
          notas: document.getElementById("crono-notas").value.trim()
        };

        if (state.editandoCronoId !== null) {
          const item = state.cronograma.find((c) => String(c.id).trim() === String(state.editandoCronoId).trim());
          if (!item) return;
          const estadoAnterior = item.estado;
          Object.assign(item, payloadCampos);
          renderizarVistaCronograma();
          formCrono.reset();
          cerrarModal("modal-cronograma");
          showToast("Cronograma actualizado");
          await guardarCronograma({ tipo: "editar", item });
          await ofrecerDescuentoFilamentoSiTermino(item, estadoAnterior);
          return;
        }

        const nuevoItem = {
          id: Date.now().toString(),
          ...payloadCampos
        };
        state.cronograma.push(nuevoItem);
        state.fechaCronograma = normalizarFechaISO(nuevoItem.fecha);
        state.semanaCronograma = obtenerLunesSemana(nuevoItem.fecha);
        renderizarVistaCronograma();
        formCrono.reset();
        cerrarModal("modal-cronograma");
        showToast("Impresión agendada");
        await guardarCronograma({ tipo: "nuevo", item: nuevoItem });
        await ofrecerDescuentoFilamentoSiTermino(nuevoItem, "");
      });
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
    if (!cronoAutoTimerId) {
      cronoAutoTimerId = setInterval(sincronizarEstadosAutomaticosCronograma, 60000);
    }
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