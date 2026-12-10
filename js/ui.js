import { CONFIG } from "./config.js";
import { fmt, fmtDec, calcularRepartoPorEtapas, calcularResumenGlobal } from "./finance.js";
import {
  obtenerDiasSemana,
  obtenerLunesSemana,
  parseFechaLocalISO,
  normalizarFechaISO,
  fechaLocalAISO,
  sumarDiasISO,
  dividirBloquesImpresion,
  formatearDuracion,
  normalizarHoraInput,
  minutosAHora,
  extraerPiezasDePedido,
  contarPiezasAgendadasPedido,
  calcularHuecosLibresDia
} from "./cronograma.js";

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizarTexto(str) {
  return String(str ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function normalizarFechaInput(fecha) {
  const raw = String(fecha ?? "").trim();
  if (!raw) return "";
  const isoMatch = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "";
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, "0");
  const d = String(parsed.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function obtenerOpcionesPiezas(catalogo = [], inventario = []) {
  const nombresCatalogo = new Set(
    catalogo.map(p => String(p.nombre || "").trim().toLowerCase())
  );

  return [
    ...catalogo.map(p => ({
      key: `cat:${p.id}`,
      nombre: String(p.nombre || "").trim(),
      sugerido: Number(p.sugerido) || 0,
      meta: `Sug: ${fmt(p.sugerido)}`
    })),
    ...inventario
      .filter(i => i.categoria === "Producto Terminado" && !nombresCatalogo.has(String(i.nombre || "").trim().toLowerCase()))
      .map(i => ({
        key: `inv:${i.id}`,
        nombre: String(i.nombre || "").trim(),
        sugerido: 0,
        meta: `Stock: ${i.cantidad} ${i.unidad}`
      }))
  ];
}

export function parsearDetallePedido(detalle = "", catalogo = [], inventario = []) {
  const raw = String(detalle ?? "").trim();
  const seleccionadas = new Map();
  if (!raw) return { seleccionadas, notas: "" };

  const opciones = obtenerOpcionesPiezas(catalogo, inventario);
  const opcionesPorNombre = new Map(
    opciones.map(op => [normalizarTexto(op.nombre), op])
  );

  const idxNotas = raw.indexOf(" — ");
  const partePiezas = idxNotas >= 0 ? raw.slice(0, idxNotas).trim() : raw;
  const notasExtra = idxNotas >= 0 ? raw.slice(idxNotas + 3).trim() : "";

  const notasNoReconocidas = [];
  const segmentos = partePiezas.split(" + ").map(s => s.trim()).filter(Boolean);

  for (const seg of segmentos) {
    const match = seg.match(/^(\d+)\s*x\s+(.+)$/i);
    if (match) {
      const cantidad = Math.max(1, parseInt(match[1], 10) || 1);
      const nombreNorm = normalizarTexto(match[2].trim());
      const opcion = opcionesPorNombre.get(nombreNorm);
      if (opcion) {
        const prev = seleccionadas.get(opcion.key);
        if (prev) {
          prev.cantidad += cantidad;
        } else {
          seleccionadas.set(opcion.key, {
            key: opcion.key,
            nombre: opcion.nombre,
            sugerido: opcion.sugerido,
            cantidad
          });
        }
        continue;
      }
    }
    notasNoReconocidas.push(seg);
  }

  const partesNotas = [...notasNoReconocidas];
  if (notasExtra) partesNotas.push(notasExtra);

  return {
    seleccionadas,
    notas: partesNotas.join(" — ")
  };
}

export function setStatus(msg) {
  const bar = document.getElementById("status-bar");
  if (!msg) {
    bar.style.display = "none";
    return;
  }
  bar.textContent = msg;
  bar.style.display = "block";
}

export function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.style.display = "block";
  setTimeout(() => {
    t.style.display = "none";
  }, 2500);
}

export function renderTabBadges(inventario = [], pedidos = [], cronograma = []) {
  const badgeInv = document.getElementById("badge-tab-inventario");
  if (badgeInv) {
    const stockBajo = inventario.filter((i) => Number(i.cantidad) <= Number(i.minimo)).length;
    if (stockBajo > 0) {
      badgeInv.textContent = String(stockBajo);
      badgeInv.className = "tab-badge is-danger";
    } else {
      badgeInv.textContent = "";
      badgeInv.className = "tab-badge hidden";
    }
  }

  const badgePed = document.getElementById("badge-tab-pedidos");
  if (badgePed) {
    const hoyISO = fechaLocalAISO(new Date());
    const activos = pedidos.filter((p) => p.estado !== "Entregado");
    const vencidos = activos.filter((p) => {
      const f = normalizarFechaInput(p.fecha_entrega) || p.fecha_entrega;
      return f && /^\d{4}-\d{2}-\d{2}$/.test(f) && f < hoyISO;
    }).length;

    if (activos.length > 0) {
      badgePed.textContent = String(activos.length);
      badgePed.className = vencidos > 0 ? "tab-badge is-danger" : "tab-badge is-primary";
    } else {
      badgePed.textContent = "";
      badgePed.className = "tab-badge hidden";
    }
  }

  const badgeCrono = document.getElementById("badge-tab-cronograma");
  if (badgeCrono) {
    const imprimiendo = cronograma.filter((c) => String(c.estado || "").trim() === "Imprimiendo").length;
    if (imprimiendo > 0) {
      badgeCrono.textContent = "🔥";
      badgeCrono.className = "tab-badge is-live";
    } else {
      badgeCrono.textContent = "";
      badgeCrono.className = "tab-badge hidden";
    }
  }
}

export function renderCatalogo(catalogo, filtroTexto = "") {
  const select = document.getElementById("select-pieza");
  const tbody = document.getElementById("tabla-catalogo");

  if (catalogo.length === 0) {
    select.innerHTML = `<option value="">Sin piezas (agrega en la pestaña Catálogo)</option>`;
    tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">Aún no hay piezas registradas en el catálogo.</td></tr>`;
    return;
  }

  select.innerHTML = catalogo
    .map((p) => {
      const costo = Number(p.mat) + Number(p.luz) + Number(p.desg);
      return `<option value="${escapeHtml(p.id)}">${escapeHtml(p.nombre)} (Costo: ${fmt(costo)} | Sug: ${fmt(p.sugerido)})</option>`;
    })
    .join("");

  const qNorm = normalizarTexto(String(filtroTexto || "").trim());
  const filtradas = qNorm
    ? catalogo.filter((p) => normalizarTexto(p.nombre).includes(qNorm))
    : catalogo;

  if (filtradas.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">No se encontraron piezas para "${escapeHtml(String(filtroTexto || "").trim())}".</td></tr>`;
    return;
  }

  tbody.innerHTML = filtradas
    .map((p) => {
      const costo = Number(p.mat) + Number(p.luz) + Number(p.desg);
      return `
        <tr>
          <td><strong>${escapeHtml(p.nombre)}</strong></td>
          <td class="num">${fmtDec(p.mat)}</td>
          <td class="num">${fmtDec(p.luz)}</td>
          <td class="num">${fmtDec(p.desg)}</td>
          <td class="num text-warning font-bold">${fmtDec(costo)}</td>
          <td class="num text-primary font-semibold">${fmt(p.sugerido)}</td>
          <td class="num">
            <div class="table-row-actions">
              <button type="button" class="btn-mini btn-edit-pedido" data-edit-catalogo="${escapeHtml(p.id)}" title="Editar pieza">✏️ Editar</button>
              <button type="button" class="btn btn-danger" data-delete-sheet="Catalogo" data-delete-id="${escapeHtml(p.id)}">Borrar</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");
}

export function renderGastos(gastos, filtroTexto = "", filtroOrigen = "TODOS") {
  const tbody = document.getElementById("tabla-gastos");
  if (!tbody) return;

  if (gastos.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-cell">No hay gastos ni aportes registrados todavía.</td></tr>`;
    return;
  }

  const qNorm = normalizarTexto(String(filtroTexto || "").trim());
  const filtrados = gastos.filter((g) => {
    const origenOk =
      filtroOrigen === "TODOS" ||
      String(g.pagado_por || "").trim().toLowerCase() === String(filtroOrigen).trim().toLowerCase();
    if (!origenOk) return false;
    if (!qNorm) return true;
    const texto = `${g.concepto || ""} ${g.categoria || ""} ${g.pagado_por || ""} ${g.fecha || ""}`;
    return normalizarTexto(texto).includes(qNorm);
  });

  if (filtrados.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-cell">No se encontraron gastos con el filtro aplicado.</td></tr>`;
    return;
  }

  const totalMostrado = filtrados.reduce((acc, g) => acc + (Number(g.monto) || 0), 0);

  let filas = filtrados
    .map((g) => {
      const esCaja = String(g.pagado_por).toLowerCase() === "caja";
      const badgeOrigen = esCaja
        ? `<span class="badge-cat">💵 Caja</span>`
        : `<span class="badge-socio">👤 ${escapeHtml(g.pagado_por)} (+Deuda)</span>`;
      return `
        <tr>
          <td>${escapeHtml(g.fecha)}</td>
          <td><strong>${escapeHtml(g.concepto)}</strong></td>
          <td>${escapeHtml(g.categoria)}</td>
          <td>${badgeOrigen}</td>
          <td class="num font-bold ${esCaja ? "text-danger" : "text-primary"}">
            ${esCaja ? "-" : "+"}${fmt(g.monto)}
          </td>
          <td class="num">
            <div class="table-row-actions">
              <button type="button" class="btn-mini btn-edit-pedido" data-edit-gasto="${escapeHtml(g.id)}" title="Editar gasto">✏️ Editar</button>
              <button type="button" class="btn btn-danger" data-delete-sheet="Gastos" data-delete-id="${escapeHtml(g.id)}">X</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");

  filas += `
    <tr>
      <td colspan="6" class="table-footer-note">
        Mostrando ${filtrados.length} registro(s) · Total: <strong>${fmt(totalMostrado)}</strong>
      </td>
    </tr>
  `;

  tbody.innerHTML = filas;
}

export function renderPedido(pedidoActual, ventas, gastos) {
  const cont = document.getElementById("lista-pedido");
  if (pedidoActual.length === 0) {
    cont.innerHTML = `<div class="cart-empty">Agrega piezas arriba para sumar sus costos automáticamente.</div>`;
  } else {
    cont.innerHTML = pedidoActual
      .map((i) => {
        const costoUnit = Number(i.mat) + Number(i.luz) + Number(i.desg);
        return `
          <div class="cart-item">
            <div><strong>${i.cant}x ${i.nombre}</strong></div>
            <div class="cart-item-actions">
              <strong>${fmt(costoUnit * i.cant)}</strong>
              <button class="btn btn-danger" data-remove-pieza="${i.id}">X</button>
            </div>
          </div>
        `;
      })
      .join("");
  }
  renderPreviewPedido(pedidoActual, ventas, gastos);
}

export function renderPreviewPedido(pedidoActual, ventas, gastos) {
  let mat = 0;
  let luz = 0;
  let desg = 0;

  pedidoActual.forEach((i) => {
    mat += Number(i.mat) * i.cant;
    luz += Number(i.luz) * i.cant;
    desg += Number(i.desg) * i.cant;
  });

  const pint = Math.max(0, parseFloat(document.getElementById("pintura-extra").value) || 0);
  const precioVenta = Math.max(0, parseFloat(document.getElementById("precio-venta").value) || 0);
  const cajaTotal = mat + luz + desg + pint;
  const utilidad = Math.max(0, precioVenta - cajaTotal);

  const rep = calcularRepartoPorEtapas(utilidad, ventas, gastos);
  const pA = (rep.sharesActuales.andrea * 100).toFixed(1);
  const pN = (rep.sharesActuales.nico * 100).toFixed(1);
  const pM = (rep.sharesActuales.mariana * 100).toFixed(1);

  document.getElementById("res-mat").textContent = fmtDec(mat);
  document.getElementById("res-luz").textContent = fmtDec(luz);
  document.getElementById("res-desg").textContent = fmtDec(desg);
  document.getElementById("res-pint").textContent = fmt(pint);
  document.getElementById("res-caja").textContent = fmt(cajaTotal);
  document.getElementById("res-util").textContent = fmt(utilidad);

  document.getElementById("lbl-andrea").textContent = `→ Andrea (${pA}%):`;
  document.getElementById("lbl-nico").textContent = `→ Nico (${pN}%):`;
  document.getElementById("lbl-mariana").textContent = `→ Mariana (${pM}%):`;

  document.getElementById("res-andrea").textContent = fmt(rep.andrea);
  document.getElementById("res-nico").textContent = fmt(rep.nico);
  document.getElementById("res-mariana").textContent = fmt(rep.mariana);
}

export function renderDashboard(ventas, gastos, opcionesVentas = {}) {
  const resumen = calcularResumenGlobal(ventas, gastos);

  const miniPreview = document.getElementById("balance-mini-preview");
  if (miniPreview) {
    miniPreview.textContent = `Caja: ${fmt(resumen.cajaDisponible)} · Deuda: ${fmt(resumen.deudaPendiente)}`;
  }

  document.getElementById("kpi-deuda").textContent = fmt(resumen.deudaPendiente);
  document.getElementById("kpi-pct").textContent =
    resumen.faltaEtapa1 > 0
      ? `Etapa 1 (Insumos): falta ${fmt(resumen.faltaEtapa1)} | Global: ${resumen.pctPagado}%`
      : `Etapa 2 (Impresora): ${resumen.pctPagado}% pagado de ${fmt(resumen.granTotalDeuda)}`;
  document.getElementById("kpi-caja").textContent = fmt(resumen.cajaDisponible);
  document.getElementById("kpi-caja-detalle").textContent = `Ahorrado: ${fmt(resumen.cajaIngresos)} | Gastado caja: ${fmt(resumen.gastosDeCaja)}`;
  document.getElementById("kpi-abonado").textContent = fmt(resumen.totalAbonado);
  document.getElementById("kpi-libre").textContent = fmt(resumen.gananciaLibre);

  document.getElementById("lista-socios").innerHTML = resumen.socios
    .map((s) => {
      const pct = Math.min(100, (s.pagado / s.total) * 100).toFixed(1);
      const etapaTexto =
        s.pagado < s.ins
          ? `Etapa 1 (Insumos): ${fmt(s.pagado)} / ${fmt(s.ins)}`
          : `Etapa 2 (Impresora): ${fmt(Math.min(s.imp, s.pagado - s.ins))} / ${fmt(s.imp)}`;
      return `
        <div class="partner-item">
          <div class="partner-header">
            <span>${s.nombre}</span>
            <span>${s.saldo === 0 ? '<span class="badge">¡Saldado!</span>' : "Falta total: " + fmt(s.saldo)}</span>
          </div>
          <div class="partner-meta">
            <span>${etapaTexto}</span>
            <span>${pct}% global</span>
          </div>
          <div class="progress-bg"><div class="progress-fill" style="width:${pct}%"></div></div>
        </div>
      `;
    })
    .join("");

  const query = String(opcionesVentas?.query || "").trim();
  const mostrarTodas = Boolean(opcionesVentas?.mostrarTodas);

  const btnTodas = document.getElementById("btn-toggle-todas-ventas");
  if (btnTodas) {
    btnTodas.textContent = mostrarTodas
      ? "Ver últimas 5"
      : `Ver todas (${ventas.length})`;
  }

  const qNorm = normalizarTexto(query);
  const ventasFiltradas = qNorm
    ? ventas.filter((v) => normalizarTexto(`${v.detalle || ""} ${v.fecha || ""}`).includes(qNorm))
    : ventas;

  const tbody = document.getElementById("tabla-historial");
  if (!tbody) return;

  if (ventasFiltradas.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-cell">${qNorm ? `No se encontraron ventas para "${escapeHtml(query)}".` : "No hay ventas registradas todavía."}</td></tr>`;
    return;
  }

  const visibles = qNorm || mostrarTodas
    ? ventasFiltradas
    : ventasFiltradas.slice(0, CONFIG.MAX_VENTAS_VISIBLES);

  let filas = visibles
    .map(
      (v) => `
      <tr>
        <td>${escapeHtml(v.fecha)}</td>
        <td><strong>${escapeHtml(v.detalle)}</strong></td>
        <td class="num">${fmt(v.ingreso)}</td>
        <td class="num text-warning">${fmt(v.caja)}</td>
        <td class="num">${fmt(v.andrea)}</td>
        <td class="num">${fmt(v.nico)}</td>
        <td class="num">${fmt(v.mariana)}</td>
        <td class="num"><button class="btn btn-danger" data-delete-sheet="Ventas" data-delete-id="${escapeHtml(v.id)}">X</button></td>
      </tr>
    `
    )
    .join("");

  if (qNorm || mostrarTodas) {
    const totalVentasVisibles = visibles.reduce((acc, v) => acc + (Number(v.ingreso) || 0), 0);
    filas += `
      <tr>
        <td colspan="8" class="table-footer-note">
          Mostrando ${visibles.length} venta(s) · Total vendido: <strong>${fmt(totalVentasVisibles)}</strong>
        </td>
      </tr>
    `;
  } else if (ventas.length > CONFIG.MAX_VENTAS_VISIBLES) {
    filas += `
      <tr>
        <td colspan="8" class="table-footer-note">
          Mostrando las últimas ${CONFIG.MAX_VENTAS_VISIBLES} de ${ventas.length} ventas registradas.
        </td>
      </tr>
    `;
  }

  tbody.innerHTML = filas;
}

export function renderInventario(items = [], filtro = "TODOS", onGuardarCantidad, opciones = {}) {
    const contenedor = document.getElementById("lista-inventario");
    if (!contenedor) return;

    const totalStockBajo = items.filter((i) => Number(i.cantidad) <= Number(i.minimo)).length;
    const soloBajo = Boolean(opciones?.soloBajo);
    const btnStockBajo = document.getElementById("btn-filtro-stock-bajo");
    if (btnStockBajo) {
      btnStockBajo.textContent = totalStockBajo > 0
        ? `⚠️ Stock bajo (${totalStockBajo})`
        : "⚠️ Stock bajo";
      btnStockBajo.classList.toggle("is-active", soloBajo);
      btnStockBajo.setAttribute("aria-pressed", soloBajo ? "true" : "false");
    }

    const qNorm = normalizarTexto(String(opciones?.query || "").trim());

    const gridColores = document.getElementById("grid-colores-filamento");
    if (gridColores) {
      const filamentos = items.filter(i => i.categoria === "Filamento");
      gridColores.innerHTML = filamentos.length
        ? filamentos.map(f => {
            const bajo = Number(f.cantidad) <= Number(f.minimo);
            const nombreFil = String(f.nombre || "").trim();
            const activo = Boolean(qNorm && normalizarTexto(nombreFil) === qNorm);
            return `
            <button
              type="button"
              class="color-chip ${activo ? "is-active" : ""}"
              data-chip-nombre="${escapeHtml(nombreFil)}"
              title="Filtrar por ${escapeHtml(nombreFil)}"
              style="${bajo && !activo ? "border-color: var(--danger);" : ""}"
            >
                <span class="color-dot" style="background: ${escapeHtml(f.color_hex || "#cccccc")};"></span>
                <div>
                <div style="font-weight:700; font-size:0.85rem;">${escapeHtml(f.nombre)}</div>
                <div class="subtitle" style="font-size:0.75rem;">${f.cantidad} ${escapeHtml(f.unidad)} ${bajo ? "⚠️" : ""}</div>
                </div>
            </button>
            `;
        }).join("")
        : `<p class="subtitle">Aún no hay filamentos registrados.</p>`;

      gridColores.querySelectorAll(".color-chip").forEach(btn => {
        btn.addEventListener("click", () => {
          opciones?.onSeleccionarFilamento?.(btn.dataset.chipNombre);
        });
      });
    }

    const filtrados = items.filter((i) => {
      if (filtro !== "TODOS" && i.categoria !== filtro) return false;
      if (soloBajo && Number(i.cantidad) > Number(i.minimo)) return false;
      if (qNorm && !normalizarTexto(`${i.nombre || ""} ${i.categoria || ""}`).includes(qNorm)) return false;
      return true;
    });
  
    if (!filtrados.length) {
      contenedor.innerHTML = `<p class="subtitle">No hay ítems que coincidan con el filtro seleccionado.</p>`;
      return;
    }
  
    contenedor.innerHTML = filtrados.map(item => {
      const bajo = Number(item.cantidad) <= Number(item.minimo);
      const colorDot = item.categoria === "Filamento"
        ? `<span class="color-dot" style="background: ${escapeHtml(item.color_hex || "#cccccc")};"></span>`
        : "";
      return `
        <div class="inv-item ${bajo ? "stock-bajo" : ""}">
          <div class="inv-info">
            ${colorDot}
            <div class="inv-info-text">
              <strong>${escapeHtml(item.nombre)}</strong>
              <div class="subtitle">${escapeHtml(item.categoria)} ${bajo ? "⚠️ Stock bajo" : ""}</div>
            </div>
          </div>
          <div class="inv-controls">
            <div class="inv-qty-group">
              <input
                type="number"
                class="inv-qty-input"
                value="${escapeHtml(item.cantidad)}"
                data-id="${escapeHtml(item.id)}"
                data-original="${escapeHtml(item.cantidad)}"
                min="0"
                step="any"
                aria-label="Cantidad restante de ${escapeHtml(item.nombre)}"
              />
              <span class="inv-unit">${escapeHtml(item.unidad)}</span>
            </div>
            <button type="button" class="btn-mini btn-undo" title="Deshacer cambios" aria-label="Deshacer cambios" disabled>↩</button>
            <button type="button" class="btn-mini btn-accept" title="Aceptar cambios" aria-label="Aceptar cambios" disabled>✓</button>
            <button type="button" class="btn-mini btn-edit-inv" data-edit-inv="${escapeHtml(item.id)}" title="Editar ítem" aria-label="Editar ${escapeHtml(item.nombre)}">✏️</button>
          </div>
        </div>
      `;
    }).join("");

    contenedor.querySelectorAll(".btn-edit-inv").forEach(btn => {
      btn.addEventListener("click", () => {
        opciones?.onEditar?.(btn.dataset.editInv);
      });
    });
  
    contenedor.querySelectorAll(".inv-item").forEach(row => {
      const input = row.querySelector(".inv-qty-input");
      const btnUndo = row.querySelector(".btn-undo");
      const btnAccept = row.querySelector(".btn-accept");
      if (!input || !btnUndo || !btnAccept) return;

      const originalNum = Number(input.dataset.original);

      const actualizarEstadoFila = () => {
        const raw = input.value.trim();
        const val = Number(raw);
        const esValido = raw !== "" && !Number.isNaN(val) && val >= 0;
        const cambio = raw !== String(input.dataset.original) && (!esValido || val !== originalNum);

        row.classList.toggle("is-dirty", cambio);
        btnUndo.disabled = !cambio;
        btnAccept.disabled = !(cambio && esValido);
      };

      input.addEventListener("input", actualizarEstadoFila);

      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (!btnAccept.disabled) btnAccept.click();
        } else if (e.key === "Escape") {
          e.stopPropagation();
          if (!btnUndo.disabled) btnUndo.click();
        }
      });

      btnUndo.addEventListener("click", () => {
        input.value = input.dataset.original;
        row.classList.remove("is-dirty");
        btnUndo.disabled = true;
        btnAccept.disabled = true;
      });

      btnAccept.addEventListener("click", () => {
        const raw = input.value.trim();
        const val = Number(raw);
        if (raw === "" || Number.isNaN(val) || val < 0) return;
        onGuardarCantidad(input.dataset.id, val);
      });
    });
  }

  export function renderChipsPiezasPedido(seleccionadas, onQuitar) {
    const chipsCont = document.getElementById("ped-seleccionadas");
    if (!chipsCont) return;

    const entries = Array.from(seleccionadas.entries());
    if (!entries.length) {
      chipsCont.innerHTML = "";
      chipsCont.classList.add("hidden");
      return;
    }

    chipsCont.classList.remove("hidden");
    chipsCont.innerHTML = entries
      .map(([key, item]) => `
        <span class="selected-chip">
          <span>${item.cantidad}x ${escapeHtml(item.nombre)}</span>
          <button type="button" class="chip-remove" data-remove-key="${escapeHtml(key)}" aria-label="Quitar ${escapeHtml(item.nombre)}">&times;</button>
        </span>
      `)
      .join("");

    chipsCont.querySelectorAll(".chip-remove").forEach(btn => {
      btn.addEventListener("click", () => {
        onQuitar(btn.dataset.removeKey);
      });
    });
  }

  export function renderOpcionesPiezasPedido(
    catalogo = [],
    inventario = [],
    seleccionadas = new Map(),
    query = "",
    onActualizarSeleccion
  ) {
    const opcionesCont = document.getElementById("ped-opciones-piezas");
    if (!opcionesCont) return;

    const opciones = obtenerOpcionesPiezas(catalogo, inventario);

    const qNorm = normalizarTexto(query.trim());
    const filtradas = qNorm
      ? opciones.filter(op => normalizarTexto(op.nombre).includes(qNorm))
      : opciones;

    const manejarQuitarChip = (key) => {
      seleccionadas.delete(key);
      const fila = opcionesCont.querySelector(`.checklist-item[data-key="${CSS.escape(key)}"]`);
      if (fila) {
        fila.classList.remove("is-checked");
        const check = fila.querySelector(".ped-pieza-check");
        const qtyInput = fila.querySelector(".checklist-qty");
        if (check) check.checked = false;
        if (qtyInput) {
          qtyInput.disabled = true;
          qtyInput.value = 1;
        }
      }
      renderChipsPiezasPedido(seleccionadas, manejarQuitarChip);
      if (onActualizarSeleccion) onActualizarSeleccion();
    };

    renderChipsPiezasPedido(seleccionadas, manejarQuitarChip);

    if (!opciones.length) {
      opcionesCont.innerHTML = `<div class="checklist-empty">No hay piezas registradas en el catálogo o productos terminados.</div>`;
      return;
    }

    if (!filtradas.length) {
      opcionesCont.innerHTML = `<div class="checklist-empty">No se encontraron piezas para "${escapeHtml(query.trim())}".</div>`;
      return;
    }

    const opcionesPorKey = new Map(opciones.map(op => [op.key, op]));

    opcionesCont.innerHTML = filtradas.map(op => {
      const sel = seleccionadas.get(op.key);
      const checked = Boolean(sel);
      const cant = sel ? sel.cantidad : 1;
      return `
        <div class="checklist-item ${checked ? "is-checked" : ""}" data-key="${escapeHtml(op.key)}">
          <label class="checklist-label">
            <input type="checkbox" class="ped-pieza-check" ${checked ? "checked" : ""} />
            <span>
              <strong>${escapeHtml(op.nombre)}</strong>
              <span class="checklist-meta">${escapeHtml(op.meta)}</span>
            </span>
          </label>
          <input
            type="number"
            class="checklist-qty"
            min="1"
            step="1"
            value="${cant}"
            ${checked ? "" : "disabled"}
            aria-label="Cantidad de ${escapeHtml(op.nombre)}"
          />
        </div>
      `;
    }).join("");

    opcionesCont.querySelectorAll(".checklist-item").forEach(row => {
      const key = row.dataset.key;
      const op = opcionesPorKey.get(key);
      const check = row.querySelector(".ped-pieza-check");
      const qtyInput = row.querySelector(".checklist-qty");
      if (!op || !check || !qtyInput) return;

      check.addEventListener("change", () => {
        if (check.checked) {
          const cant = Math.max(1, parseInt(qtyInput.value, 10) || 1);
          qtyInput.value = cant;
          qtyInput.disabled = false;
          row.classList.add("is-checked");
          seleccionadas.set(key, {
            key,
            nombre: op.nombre,
            sugerido: op.sugerido,
            cantidad: cant
          });
        } else {
          qtyInput.disabled = true;
          row.classList.remove("is-checked");
          seleccionadas.delete(key);
        }
        renderChipsPiezasPedido(seleccionadas, manejarQuitarChip);
        if (onActualizarSeleccion) onActualizarSeleccion();
      });

      qtyInput.addEventListener("input", () => {
        if (!check.checked) return;
        const cant = Math.max(1, parseInt(qtyInput.value, 10) || 1);
        const actual = seleccionadas.get(key);
        if (actual) {
          actual.cantidad = cant;
          renderChipsPiezasPedido(seleccionadas, manejarQuitarChip);
          if (onActualizarSeleccion) onActualizarSeleccion();
        }
      });

      qtyInput.addEventListener("blur", () => {
        if (check.checked) {
          qtyInput.value = Math.max(1, parseInt(qtyInput.value, 10) || 1);
        }
      });
    });
  }
  
  export function renderPedidos(pedidos = [], filtro = "PENDIENTES", onCambiarEstado, onEditarPedido, onCopiarWsp, opciones = {}) {
    const contenedor = document.getElementById("lista-pedidos");
    if (!contenedor) return;

    const query = String(opciones?.query || "").trim();
    const onAgendarCrono = opciones?.onAgendarCrono;
    const resumenEl = document.getElementById("pedidos-resumen");

    const esHistorialEntregados = filtro === "Entregado";
    const hoyISO = fechaLocalAISO(new Date());
    const mananaISO = sumarDiasISO(hoyISO, 1);

    if (resumenEl) {
      if (esHistorialEntregados) {
        const entregados = pedidos.filter(p => p.estado === "Entregado");
        const totalEntregados = entregados.reduce((acc, p) => acc + (Number(p.total) || 0), 0);
        resumenEl.innerHTML = [
          `<span class="crono-stat-pill">💰 ${entregados.length} entregado(s)</span>`,
          `<span class="crono-stat-pill">Total vendido: ${fmt(totalEntregados)}</span>`
        ].join("");
      } else {
        const activos = pedidos.filter(p => p.estado !== "Entregado");
        const porCobrar = activos.reduce(
          (acc, p) => acc + Math.max(0, (Number(p.total) || 0) - (Number(p.abono) || 0)),
          0
        );
        const vencidos = activos.filter(p => {
          const f = normalizarFechaInput(p.fecha_entrega) || p.fecha_entrega;
          return f && /^\d{4}-\d{2}-\d{2}$/.test(f) && f < hoyISO;
        }).length;

        const chips = [
          `<span class="crono-stat-pill">📦 ${activos.length} pendiente(s)</span>`,
          `<span class="crono-stat-pill">💵 Por cobrar: ${fmt(porCobrar)}</span>`
        ];
        if (vencidos > 0) {
          chips.push(`<span class="crono-stat-pill is-danger">⚠️ ${vencidos} vencido(s)</span>`);
        }
        resumenEl.innerHTML = chips.join("");
      }
    }

    let filtrados = [];

    if (esHistorialEntregados) {
      filtrados = pedidos
        .filter(p => p.estado === "Entregado")
        .sort((a, b) => new Date(b.fecha_entrega) - new Date(a.fecha_entrega));
    } else {
      const activos = pedidos.filter(p => p.estado !== "Entregado");
      filtrados = (filtro === "PENDIENTES" ? activos : activos.filter(p => p.estado === filtro))
        .sort((a, b) => new Date(a.fecha_entrega) - new Date(b.fecha_entrega));
    }

    const qNorm = normalizarTexto(query);
    if (qNorm) {
      filtrados = filtrados.filter(p => {
        const fechaEntrega = normalizarFechaInput(p.fecha_entrega) || p.fecha_entrega || "";
        return normalizarTexto(`${p.cliente || ""} ${p.detalle_pedido || ""} ${fechaEntrega} ${p.estado || ""}`).includes(qNorm);
      });
    }

    if (!filtrados.length) {
      contenedor.innerHTML = `<p class="subtitle">${
        qNorm
          ? `No se encontraron pedidos para "${escapeHtml(query)}".`
          : (esHistorialEntregados ? "No hay pedidos entregados todavía." : "No hay pedidos pendientes en esta etapa.")
      }</p>`;
      return;
    }

    const claseEstado = {
      "Por imprimir": "estado-imprimir",
      "En pintura": "estado-pintura",
      "Listo": "estado-listo",
      "Entregado": "estado-listo"
    };

    contenedor.innerHTML = filtrados.map(p => {
      const total = Number(p.total) || 0;
      const abono = Number(p.abono || 0);
      const saldo = total - abono;
      const fechaEntrega = normalizarFechaInput(p.fecha_entrega) || p.fecha_entrega;

      let urgenciaClass = "";
      let urgenciaBadge = "";
      if (!esHistorialEntregados && fechaEntrega && /^\d{4}-\d{2}-\d{2}$/.test(fechaEntrega)) {
        if (fechaEntrega < hoyISO) {
          urgenciaClass = "pedido-vencido";
          urgenciaBadge = `<span class="badge-urgencia urg-vencido">⚠️ Vencido</span>`;
        } else if (fechaEntrega === hoyISO) {
          urgenciaClass = "pedido-hoy";
          urgenciaBadge = `<span class="badge-urgencia urg-hoy">⏰ Entrega hoy</span>`;
        } else if (fechaEntrega === mananaISO) {
          urgenciaBadge = `<span class="badge-urgencia urg-pronto">📅 Mañana</span>`;
        }
      }

      const controlesEstado = esHistorialEntregados
        ? `<span class="badge-estado estado-listo">💰 Entregado</span>`
        : `
            <button type="button" class="btn-mini btn-agendar-pedido" data-agendar-id="${escapeHtml(p.id)}" title="Agendar impresión en el cronograma">🖨️ Agendar</button>
            <button type="button" class="btn-mini btn-edit-pedido" data-edit-id="${escapeHtml(p.id)}" title="Editar pedido">✏️ Editar</button>
            <select class="select-estado" data-id="${escapeHtml(p.id)}" style="width:auto; padding:4px 8px;">
              <option value="Por imprimir" ${p.estado === "Por imprimir" ? "selected" : ""}>🖨️ Por imprimir</option>
              <option value="En pintura" ${p.estado === "En pintura" ? "selected" : ""}>🎨 En pintura</option>
              <option value="Listo" ${p.estado === "Listo" ? "selected" : ""}>✅ Listo</option>
              <option value="Entregado">💰 Entregado</option>
            </select>
          `;

      return `
        <div class="inv-item ${urgenciaClass}" style="flex-direction: column; align-items: stretch; gap: 8px;">
          <div class="flex-between">
            <strong>${escapeHtml(p.cliente)} — Entrega: ${escapeHtml(fechaEntrega)}${urgenciaBadge}</strong>
            <span class="badge-estado ${claseEstado[p.estado] || ""}">${escapeHtml(p.estado)}</span>
          </div>
          <div>${escapeHtml(p.detalle_pedido)}</div>
          <div class="flex-between subtitle">
            <span>Total: $${total.toLocaleString("es-CO")} · Abono: $${abono.toLocaleString("es-CO")} · Saldo: <b>$${saldo.toLocaleString("es-CO")}</b></span>
            <div class="pedido-actions">
              <button type="button" class="btn-mini btn-wsp-pedido" data-wsp-id="${escapeHtml(p.id)}" title="Copiar resumen para WhatsApp">📋 WhatsApp</button>
              ${controlesEstado}
            </div>
          </div>
        </div>
      `;
    }).join("");

    contenedor.querySelectorAll(".select-estado").forEach(sel => {
      sel.addEventListener("change", () => onCambiarEstado(sel.dataset.id, sel.value));
    });

    contenedor.querySelectorAll(".btn-agendar-pedido").forEach(btn => {
      btn.addEventListener("click", () => onAgendarCrono?.(btn.dataset.agendarId));
    });

    contenedor.querySelectorAll(".btn-edit-pedido").forEach(btn => {
      btn.addEventListener("click", () => onEditarPedido?.(btn.dataset.editId));
    });

    contenedor.querySelectorAll(".btn-wsp-pedido").forEach(btn => {
      btn.addEventListener("click", () => onCopiarWsp?.(btn.dataset.wspId));
    });
  }

  export function renderCronograma(
    items = [],
    lunesSemana = new Date(),
    filtroEstado = "TODOS",
    inventario = [],
    callbacks = {}
  ) {
    const gridCont = document.getElementById("cronograma-grid");
    const scrollWrap = document.getElementById("crono-scroll-wrap");
    const rangoEl = document.getElementById("crono-rango-semana");
    const resumenEl = document.getElementById("crono-resumen");
    if (!gridCont) return;
    if (scrollWrap) scrollWrap.classList.remove("is-agenda-mode");

    const dias = obtenerDiasSemana(lunesSemana);
    const primerDia = dias[0];
    const ultimoDia = dias[6];

    if (rangoEl) {
      const fmtDiaMes = (d) =>
        d.toLocaleDateString("es-CO", { day: "numeric", month: "short" });
      rangoEl.textContent = `Semana del ${fmtDiaMes(primerDia.date)} al ${fmtDiaMes(ultimoDia.date)} ${ultimoDia.date.getFullYear()}`;
    }

    const filtrados = filtroEstado === "TODOS"
      ? items
      : items.filter(i => String(i.estado || "") === filtroEstado);

    const coloresPorNombre = new Map(
      inventario
        .filter(i => i.categoria === "Filamento")
        .map(f => [normalizarTexto(f.nombre), f.color_hex || "#cccccc"])
    );

    const bloquesPorFecha = new Map(dias.map(d => [d.iso, []]));
    const idsEnSemana = new Set();
    const gramosPorIdSemana = new Map();
    let minutosSemana = 0;

    filtrados.forEach((item, idx) => {
      const bloques = dividirBloquesImpresion(item);
      const claveId = String(item.id || `idx_${idx}`);
      bloques.forEach(b => {
        if (bloquesPorFecha.has(b.fecha)) {
          bloquesPorFecha.get(b.fecha).push(b);
          idsEnSemana.add(claveId);
          if (String(item.estado || "") !== "Fallido") {
            minutosSemana += b.endMin - b.startMin;
            if (!gramosPorIdSemana.has(claveId)) {
              gramosPorIdSemana.set(claveId, Number(item.gramos) || 0);
            }
          }
        }
      });
    });

    let gramosSemana = 0;
    gramosPorIdSemana.forEach((g) => {
      gramosSemana += g;
    });

    const enCurso = items.find(i => String(i.estado || "") === "Imprimiendo");
    if (resumenEl) {
      const chips = [
        `<span class="crono-stat-pill">🗓️ ${idsEnSemana.size} trabajo(s) esta semana</span>`,
        `<span class="crono-stat-pill">⏱️ ${formatearDuracion(minutosSemana)} de impresión</span>`,
        `<span class="crono-stat-pill">🧵 ${Math.round(gramosSemana).toLocaleString("es-CO")}g</span>`
      ];
      if (enCurso) {
        chips.push(`<span class="crono-stat-pill is-live">🔥 Imprimiendo ahora: ${escapeHtml(enCurso.titulo)}</span>`);
      }
      resumenEl.innerHTML = chips.join("");
    }

    const claseEstado = {
      "Programado": "crono-estado-programado",
      "Imprimiendo": "crono-estado-imprimiendo",
      "Terminado": "crono-estado-terminado",
      "Fallido": "crono-estado-fallido"
    };

    const ahora = new Date();
    const minutosAhora = ahora.getHours() * 60 + ahora.getMinutes();

    const horasEje = Array.from({ length: 24 }, (_, h) => {
      const label = `${String(h).padStart(2, "0")}:00`;
      return `<div class="crono-time-slot">${label}</div>`;
    }).join("");

    const cabecerasDias = dias.map(d => `
      <div class="crono-day-head ${d.esHoy ? "is-today" : ""}" data-fecha="${d.iso}" title="Ver agenda de este día">
        <div>${escapeHtml(d.diaCorto)}</div>
        <div class="crono-day-num">${d.numeroDia}</div>
      </div>
    `).join("");

    const columnasDias = dias.map(d => {
      const bloques = bloquesPorFecha.get(d.iso) || [];
      const lineaAhora = d.esHoy
        ? `<div class="crono-now-line" style="top: ${(minutosAhora / 60) * 48}px;"></div>`
        : "";

      const eventosHtml = bloques.map(b => {
        const it = b.item;
        const topPx = (b.startMin / 60) * 48;
        const durBloque = Math.max(15, b.endMin - b.startMin);
        const heightPx = Math.max(22, (durBloque / 60) * 48);
        const horaIniLabel = b.esContinuacion ? "↳ 00:00" : normalizarHoraInput(it.hora_inicio);
        const horaFinLabel = b.continuaDespues ? "24:00 ↴" : (b.endMin === 1440 ? "24:00" : minutosAHora(b.endMin));
        const filamentoNombre = String(it.filamento || "").trim();
        const colorHex = filamentoNombre ? coloresPorNombre.get(normalizarTexto(filamentoNombre)) : "";
        const dotHtml = colorHex
          ? `<span class="crono-event-dot" style="background: ${escapeHtml(colorHex)};"></span>`
          : "";

        const metaParts = [formatearDuracion(it.duracion_min)];
        if (it.responsable) metaParts.push(it.responsable);
        if (Number(it.gramos) > 0) metaParts.push(`${it.gramos}g`);
        if (filamentoNombre) metaParts.push(filamentoNombre);

        const tooltip = [
          `${it.titulo}`,
          `Horario: ${horaIniLabel} – ${horaFinLabel} (${formatearDuracion(it.duracion_min)})`,
          `Estado: ${it.estado || "Programado"}`,
          it.responsable ? `Responsable: ${it.responsable}` : "",
          filamentoNombre ? `Filamento: ${filamentoNombre}` : "",
          Number(it.gramos) > 0 ? `Gramos: ${it.gramos}g` : "",
          it.notas ? `Notas: ${it.notas}` : ""
        ].filter(Boolean).join("\n");

        const iconoEstado = {
          "Programado": "🕒",
          "Imprimiendo": "🔥",
          "Terminado": "✅",
          "Fallido": "⚠️"
        }[it.estado] || "🕒";

        return `
          <div
            class="crono-event ${claseEstado[it.estado] || "crono-estado-programado"}"
            data-id="${escapeHtml(it.id)}"
            style="top: ${topPx}px; height: ${heightPx}px;"
            title="${escapeHtml(tooltip)}"
          >
            <div class="crono-event-top">
              <div class="crono-event-time">${escapeHtml(horaIniLabel)} – ${escapeHtml(horaFinLabel)}</div>
              <div class="crono-event-actions">
                <button type="button" class="crono-quick-edit" data-id="${escapeHtml(it.id)}" title="Editar impresión" aria-label="Editar ${escapeHtml(it.titulo)}">✏️</button>
                <div class="crono-quick-wrap" title="Cambiar estado rápido">
                  <span class="crono-quick-badge" aria-hidden="true">${iconoEstado}</span>
                  <select class="crono-quick-select" data-id="${escapeHtml(it.id)}" aria-label="Cambiar estado de ${escapeHtml(it.titulo)}">
                    <option value="Programado" ${it.estado === "Programado" ? "selected" : ""}>🕒 Programado</option>
                    <option value="Imprimiendo" ${it.estado === "Imprimiendo" ? "selected" : ""}>🔥 Imprimiendo</option>
                    <option value="Terminado" ${it.estado === "Terminado" ? "selected" : ""}>✅ Terminado</option>
                    <option value="Fallido" ${it.estado === "Fallido" ? "selected" : ""}>⚠️ Fallido</option>
                  </select>
                </div>
              </div>
            </div>
            <div class="crono-event-title">${dotHtml}<span>${escapeHtml(it.titulo)}</span></div>
            ${heightPx >= 44 ? `<div class="crono-event-meta">${escapeHtml(metaParts.join(" · "))}</div>` : ""}
          </div>
        `;
      }).join("");

      return `
        <div class="crono-day-col ${d.esHoy ? "is-today" : ""}" data-fecha="${d.iso}">
          ${lineaAhora}
          ${eventosHtml}
        </div>
      `;
    }).join("");

    gridCont.innerHTML = `
      <div class="crono-calendar">
        <div class="crono-header-row">
          <div class="crono-corner">Hora</div>
          ${cabecerasDias}
        </div>
        <div class="crono-body-grid">
          <div class="crono-time-axis">${horasEje}</div>
          ${columnasDias}
        </div>
      </div>
    `;

    gridCont.querySelectorAll(".crono-quick-edit").forEach(btn => {
      btn.addEventListener("mousedown", (e) => e.stopPropagation());
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        callbacks.onEditar?.(btn.dataset.id);
      });
    });

    gridCont.querySelectorAll(".crono-quick-select").forEach(sel => {
      sel.addEventListener("mousedown", (e) => e.stopPropagation());
      sel.addEventListener("click", (e) => e.stopPropagation());
      sel.addEventListener("change", (e) => {
        e.stopPropagation();
        callbacks.onCambiarEstado?.(sel.dataset.id, sel.value);
      });
    });

    gridCont.querySelectorAll(".crono-event").forEach(ev => {
      ev.addEventListener("click", (e) => {
        e.stopPropagation();
        callbacks.onEditar?.(ev.dataset.id);
      });
    });

    gridCont.querySelectorAll(".crono-day-head").forEach(head => {
      head.addEventListener("click", () => {
        callbacks.onAbrirDia?.(head.dataset.fecha);
      });
    });

    gridCont.querySelectorAll(".crono-day-col").forEach(col => {
      col.addEventListener("click", (e) => {
        const rect = col.getBoundingClientRect();
        const y = Math.max(0, e.clientY - rect.top);
        const rawMin = (y / 48) * 60;
        const slotMin = Math.min(1410, Math.max(0, Math.floor(rawMin / 30) * 30));
        callbacks.onClickCelda?.(col.dataset.fecha, minutosAHora(slotMin));
      });
    });
  }

  export function renderCronogramaDia(
    items = [],
    fechaISO = "",
    filtroEstado = "TODOS",
    inventario = [],
    callbacks = {}
  ) {
    const gridCont = document.getElementById("cronograma-grid");
    const scrollWrap = document.getElementById("crono-scroll-wrap");
    const rangoEl = document.getElementById("crono-rango-semana");
    const resumenEl = document.getElementById("crono-resumen");
    if (!gridCont) return;
    if (scrollWrap) scrollWrap.classList.add("is-agenda-mode");

    const fechaActual = normalizarFechaISO(fechaISO) || normalizarFechaISO(new Date());
    const dateObj = parseFechaLocalISO(fechaActual) || new Date();

    if (rangoEl) {
      const textoFecha = dateObj.toLocaleDateString("es-CO", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
      });
      rangoEl.textContent = textoFecha.charAt(0).toUpperCase() + textoFecha.slice(1);
    }

    const filtrados = filtroEstado === "TODOS"
      ? items
      : items.filter(i => String(i.estado || "") === filtroEstado);

    const coloresPorNombre = new Map(
      inventario
        .filter(i => i.categoria === "Filamento")
        .map(f => [normalizarTexto(f.nombre), f.color_hex || "#cccccc"])
    );

    const diasSemana = obtenerDiasSemana(obtenerLunesSemana(fechaActual));
    const bloquesPorFecha = new Map(diasSemana.map(d => [d.iso, []]));
    const bloquesTodosDia = [];

    items.forEach(item => {
      const bloques = dividirBloquesImpresion(item);
      bloques.forEach(b => {
        if (b.fecha === fechaActual) {
          bloquesTodosDia.push(b);
        }
      });
    });

    filtrados.forEach(item => {
      const bloques = dividirBloquesImpresion(item);
      bloques.forEach(b => {
        if (bloquesPorFecha.has(b.fecha)) {
          bloquesPorFecha.get(b.fecha).push(b);
        }
      });
    });

    const bloquesDia = (bloquesPorFecha.get(fechaActual) || [])
      .slice()
      .sort((a, b) => a.startMin - b.startMin);

    let minutosDia = 0;
    let gramosDia = 0;
    const idsGramosDia = new Set();
    bloquesDia.forEach((b, idx) => {
      if (String(b.item.estado || "") !== "Fallido") {
        minutosDia += b.endMin - b.startMin;
        const claveId = String(b.item.id || `idx_${idx}`);
        if (!idsGramosDia.has(claveId)) {
          idsGramosDia.add(claveId);
          gramosDia += Number(b.item.gramos) || 0;
        }
      }
    });

    const enCurso = items.find(i => String(i.estado || "") === "Imprimiendo");
    if (resumenEl) {
      const chips = [
        `<span class="crono-stat-pill">🗓️ ${bloquesDia.length} trabajo(s) este día</span>`,
        `<span class="crono-stat-pill">⏱️ ${formatearDuracion(minutosDia)} en este día</span>`,
        `<span class="crono-stat-pill">🧵 ${Math.round(gramosDia).toLocaleString("es-CO")}g</span>`
      ];
      if (enCurso) {
        chips.push(`<span class="crono-stat-pill is-live">🔥 Imprimiendo ahora: ${escapeHtml(enCurso.titulo)}</span>`);
      }
      resumenEl.innerHTML = chips.join("");
    }

    const tiraDiasHtml = `
      <div class="crono-day-strip">
        ${diasSemana.map(d => {
          const cant = (bloquesPorFecha.get(d.iso) || []).length;
          const esSel = d.iso === fechaActual;
          return `
            <button
              type="button"
              class="crono-day-pill ${d.esHoy ? "is-today" : ""} ${esSel ? "is-selected" : ""}"
              data-fecha="${d.iso}"
            >
              <span class="crono-day-pill-name">${escapeHtml(d.diaCorto)}</span>
              <span class="crono-day-pill-num">${d.numeroDia}</span>
              ${cant > 0 ? `<span class="crono-day-pill-count">${cant}</span>` : ""}
            </button>
          `;
        }).join("")}
      </div>
    `;

    const claseEstado = {
      "Programado": "crono-estado-programado",
      "Imprimiendo": "crono-estado-imprimiendo",
      "Terminado": "crono-estado-terminado",
      "Fallido": "crono-estado-fallido"
    };

    const renderTarjetaAgenda = (b) => {
      const it = b.item;
      const horaIni = b.esContinuacion ? "↳ 00:00" : normalizarHoraInput(it.hora_inicio);
      const horaFin = b.continuaDespues ? "24:00 ↴" : (b.endMin === 1440 ? "24:00" : minutosAHora(b.endMin));
      const filamentoNombre = String(it.filamento || "").trim();
      const colorHex = filamentoNombre ? coloresPorNombre.get(normalizarTexto(filamentoNombre)) : "";
      const dotHtml = colorHex
        ? `<span class="filamento-dot" style="background: ${escapeHtml(colorHex)};"></span>`
        : "";

      const chipsMeta = [];
      if (filamentoNombre) {
        chipsMeta.push(`<span class="crono-agenda-chip">${dotHtml}<span>${escapeHtml(filamentoNombre)}</span></span>`);
      }
      if (Number(it.gramos) > 0) {
        chipsMeta.push(`<span class="crono-agenda-chip">⚖️ ${escapeHtml(it.gramos)}g</span>`);
      }
      if (it.responsable) {
        chipsMeta.push(`<span class="crono-agenda-chip">👤 ${escapeHtml(it.responsable)}</span>`);
      }

      return `
        <div class="crono-agenda-card ${claseEstado[it.estado] || "crono-estado-programado"}">
          <div class="crono-agenda-time-col">
            <div class="crono-agenda-hours">${escapeHtml(horaIni)} – ${escapeHtml(horaFin)}</div>
            <div class="crono-agenda-dur">⏱️ Total: ${escapeHtml(formatearDuracion(it.duracion_min))}</div>
          </div>
          <div class="crono-agenda-body">
            <div class="crono-agenda-title">${escapeHtml(it.titulo)}</div>
            ${chipsMeta.length ? `<div class="crono-agenda-meta">${chipsMeta.join("")}</div>` : ""}
            ${it.notas ? `<div class="crono-agenda-notes">📝 ${escapeHtml(it.notas)}</div>` : ""}
          </div>
          <div class="crono-agenda-actions">
            <select class="crono-agenda-select" data-id="${escapeHtml(it.id)}" aria-label="Estado de ${escapeHtml(it.titulo)}">
              <option value="Programado" ${it.estado === "Programado" ? "selected" : ""}>🕒 Programado</option>
              <option value="Imprimiendo" ${it.estado === "Imprimiendo" ? "selected" : ""}>🔥 Imprimiendo</option>
              <option value="Terminado" ${it.estado === "Terminado" ? "selected" : ""}>✅ Terminado</option>
              <option value="Fallido" ${it.estado === "Fallido" ? "selected" : ""}>⚠️ Fallido</option>
            </select>
            <button type="button" class="btn-mini btn-edit-pedido crono-agenda-edit" data-id="${escapeHtml(it.id)}">✏️ Editar</button>
          </div>
        </div>
      `;
    };

    const renderHuecoAgenda = (h) => {
      const horaIni = minutosAHora(h.startMin);
      const horaFin = h.endMin === 1440 ? "24:00" : minutosAHora(h.endMin);
      return `
        <button type="button" class="crono-gap-slot" data-hora="${escapeHtml(horaIni)}">
          <span>➕ Tiempo libre · ${escapeHtml(horaIni)} – ${escapeHtml(horaFin)}</span>
          <span class="crono-gap-right">
            <span class="crono-gap-dur">${escapeHtml(formatearDuracion(h.duracionMin))}</span>
            <span class="crono-gap-cta">+ Agendar</span>
          </span>
        </button>
      `;
    };

    let contenidoDiaHtml = "";
    if (bloquesDia.length) {
      const huecos = calcularHuecosLibresDia(bloquesTodosDia, 15);
      const timeline = [
        ...huecos.map(h => ({ tipo: "hueco", startMin: h.startMin, data: h })),
        ...bloquesDia.map(b => ({ tipo: "evento", startMin: b.startMin, data: b }))
      ].sort((a, b) => {
        if (a.startMin !== b.startMin) return a.startMin - b.startMin;
        return a.tipo === "hueco" ? -1 : 1;
      });

      contenidoDiaHtml = `
        <div class="crono-agenda-list">
          ${timeline.map(entry =>
            entry.tipo === "hueco" ? renderHuecoAgenda(entry.data) : renderTarjetaAgenda(entry.data)
          ).join("")}
        </div>
      `;
    } else {
      contenidoDiaHtml = `
        <div class="crono-agenda-empty">
          <div>No hay impresiones programadas para este día (24h disponibles).</div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-agenda-agendar-dia">+ Agendar impresión para este día</button>
        </div>
      `;
    }

    gridCont.innerHTML = tiraDiasHtml + contenidoDiaHtml;

    gridCont.querySelectorAll(".crono-day-pill").forEach(btn => {
      btn.addEventListener("click", () => {
        callbacks.onSeleccionarFecha?.(btn.dataset.fecha);
      });
    });

    gridCont.querySelectorAll(".crono-gap-slot").forEach(btn => {
      btn.addEventListener("click", () => {
        callbacks.onAgendarDia?.(fechaActual, btn.dataset.hora);
      });
    });

    gridCont.querySelectorAll(".crono-agenda-select").forEach(sel => {
      sel.addEventListener("change", () => {
        callbacks.onCambiarEstado?.(sel.dataset.id, sel.value);
      });
    });

    gridCont.querySelectorAll(".crono-agenda-edit").forEach(btn => {
      btn.addEventListener("click", () => {
        callbacks.onEditar?.(btn.dataset.id);
      });
    });

    document.getElementById("btn-agenda-agendar-dia")?.addEventListener("click", () => {
      callbacks.onAgendarDia?.(fechaActual);
    });
  }

  export function renderPiezasPedidoCronograma(
    pedido,
    cronograma = [],
    excluirCronoId = null,
    seleccionInicial = new Map(),
    onCambio
  ) {
    const wrapEl = document.getElementById("crono-piezas-pedido-wrap");
    const descEl = document.getElementById("crono-pedido-desc");
    const listEl = document.getElementById("crono-piezas-pedido-list");
    if (!wrapEl || !descEl || !listEl) return;

    if (!pedido) {
      wrapEl.classList.add("hidden");
      descEl.textContent = "";
      descEl.classList.add("hidden");
      listEl.innerHTML = "";
      return;
    }

    wrapEl.classList.remove("hidden");
    const { piezas, descripcion } = extraerPiezasDePedido(pedido.detalle_pedido);
    const agendadas = contarPiezasAgendadasPedido(pedido.id, cronograma, excluirCronoId);

    if (descripcion) {
      descEl.textContent = `📝 Descripción / notas del pedido: ${descripcion}`;
      descEl.classList.remove("hidden");
    } else {
      descEl.textContent = "";
      descEl.classList.add("hidden");
    }

    if (!piezas.length) {
      listEl.innerHTML = `<div class="checklist-empty">Este pedido no tiene piezas en formato "Nx Pieza". Puedes editar el título libremente o actualizar el pedido en la pestaña Pedidos.</div>`;
      return;
    }

    const seleccionadas = new Map();
    const autoUnica =
      seleccionInicial.size === 0 && piezas.length === 1 && excluirCronoId === null;

    const piezasPorKey = new Map(piezas.map(p => [p.key, p]));

    listEl.innerHTML = piezas.map(p => {
      const cantAgendada = agendadas.get(p.key) || 0;
      const cantRestante = Math.max(1, p.cantidad - cantAgendada);
      let checked = false;
      let cantInicial = cantRestante;

      if (seleccionInicial.has(p.key)) {
        checked = true;
        cantInicial = Math.max(1, Number(seleccionInicial.get(p.key)) || 1);
      } else if (autoUnica) {
        checked = true;
        cantInicial = cantRestante;
      }

      if (checked) {
        seleccionadas.set(p.key, { key: p.key, nombre: p.nombre, cantidad: cantInicial });
      }

      const meta = cantAgendada > 0
        ? `en pedido: ${p.cantidad} · agendadas: ${cantAgendada}`
        : `en pedido: ${p.cantidad}`;

      return `
        <div class="checklist-item ${checked ? "is-checked" : ""}" data-key="${escapeHtml(p.key)}">
          <label class="checklist-label">
            <input type="checkbox" class="crono-pieza-check" ${checked ? "checked" : ""} />
            <span>
              <strong>${escapeHtml(p.nombre)}</strong>
              <span class="checklist-meta">${escapeHtml(meta)}</span>
            </span>
          </label>
          <input
            type="number"
            class="checklist-qty"
            min="1"
            step="1"
            value="${cantInicial}"
            ${checked ? "" : "disabled"}
            aria-label="Cantidad a imprimir de ${escapeHtml(p.nombre)}"
          />
        </div>
      `;
    }).join("");

    if (autoUnica && onCambio) {
      onCambio(Array.from(seleccionadas.values()));
    }

    listEl.querySelectorAll(".checklist-item").forEach(row => {
      const key = row.dataset.key;
      const pieza = piezasPorKey.get(key);
      const check = row.querySelector(".crono-pieza-check");
      const qtyInput = row.querySelector(".checklist-qty");
      if (!pieza || !check || !qtyInput) return;

      check.addEventListener("change", () => {
        if (check.checked) {
          const cant = Math.max(1, parseInt(qtyInput.value, 10) || 1);
          qtyInput.value = cant;
          qtyInput.disabled = false;
          row.classList.add("is-checked");
          seleccionadas.set(key, { key, nombre: pieza.nombre, cantidad: cant });
        } else {
          qtyInput.disabled = true;
          row.classList.remove("is-checked");
          seleccionadas.delete(key);
        }
        if (onCambio) onCambio(Array.from(seleccionadas.values()));
      });

      qtyInput.addEventListener("input", () => {
        if (!check.checked) return;
        const cant = Math.max(1, parseInt(qtyInput.value, 10) || 1);
        const actual = seleccionadas.get(key);
        if (actual) {
          actual.cantidad = cant;
          if (onCambio) onCambio(Array.from(seleccionadas.values()));
        }
      });

      qtyInput.addEventListener("blur", () => {
        if (check.checked) {
          qtyInput.value = Math.max(1, parseInt(qtyInput.value, 10) || 1);
        }
      });
    });
  }

  export function renderDesplegableFilamentosCrono(inventario = [], valorActual = "", onSeleccionar) {
    const hiddenInput = document.getElementById("crono-filamento");
    const displayEl = document.getElementById("crono-filamento-display");
    const opcionesCont = document.getElementById("crono-filamento-opciones");
    if (!hiddenInput || !displayEl || !opcionesCont) return;

    const valorTrim = String(valorActual || "").trim();
    const filamentos = inventario
      .filter(i => i.categoria === "Filamento" && String(i.nombre || "").trim())
      .map(f => ({
        nombre: String(f.nombre).trim(),
        color_hex: f.color_hex || "#cccccc",
        cantidad: f.cantidad,
        unidad: f.unidad || "g"
      }));

    const existeValor = valorTrim && filamentos.some(
      f => normalizarTexto(f.nombre) === normalizarTexto(valorTrim)
    );
    if (valorTrim && !existeValor) {
      filamentos.push({ nombre: valorTrim, color_hex: "#cccccc", cantidad: null, unidad: "" });
    }

    const seleccionado = filamentos.find(
      f => normalizarTexto(f.nombre) === normalizarTexto(valorTrim)
    );

    hiddenInput.value = seleccionado ? seleccionado.nombre : "";

    if (seleccionado) {
      displayEl.innerHTML = `
        <span class="filamento-dot" style="background: ${escapeHtml(seleccionado.color_hex)};"></span>
        <span>${escapeHtml(seleccionado.nombre)}</span>
      `;
    } else {
      displayEl.textContent = "— Sin especificar —";
    }

    const opcionesHtml = [
      `
        <button type="button" class="filamento-option ${!seleccionado ? "is-selected" : ""}" data-nombre="">
          <span class="filamento-option-left">
            <span>— Sin especificar —</span>
          </span>
        </button>
      `,
      ...filamentos.map(f => {
        const isSel = seleccionado && normalizarTexto(f.nombre) === normalizarTexto(seleccionado.nombre);
        const stockText = f.cantidad !== null && f.cantidad !== undefined
          ? `${f.cantidad} ${f.unidad}`
          : "";
        return `
          <button type="button" class="filamento-option ${isSel ? "is-selected" : ""}" data-nombre="${escapeHtml(f.nombre)}">
            <span class="filamento-option-left">
              <span class="filamento-dot" style="background: ${escapeHtml(f.color_hex)};"></span>
              <span>${escapeHtml(f.nombre)}</span>
            </span>
            ${stockText ? `<span class="checklist-meta">${escapeHtml(stockText)}</span>` : ""}
          </button>
        `;
      })
    ];

    opcionesCont.innerHTML = opcionesHtml.join("");

    opcionesCont.querySelectorAll(".filamento-option").forEach(btn => {
      btn.addEventListener("click", () => {
        onSeleccionar?.(btn.dataset.nombre || "");
      });
    });
  }

  export function renderPreviewEntregaPedido(pedido, catalogo = [], ventas = [], gastos = []) {
    const detalle = String(pedido?.detalle_pedido || "").trim();
    const { seleccionadas } = parsearDetallePedido(detalle, catalogo, []);

    const catPorKey = new Map(catalogo.map(p => [`cat:${p.id}`, p]));
    const piezasCatalogo = [];
    let mat = 0;
    let luz = 0;
    let desg = 0;

    seleccionadas.forEach((sel, key) => {
      const cat = catPorKey.get(key);
      if (!cat) return;
      piezasCatalogo.push({ ...cat, cant: sel.cantidad });
      mat += (Number(cat.mat) || 0) * sel.cantidad;
      luz += (Number(cat.luz) || 0) * sel.cantidad;
      desg += (Number(cat.desg) || 0) * sel.cantidad;
    });

    const pint = Math.max(0, parseFloat(document.getElementById("ent-pintura")?.value) || 0);
    const ingreso = Math.max(0, parseFloat(document.getElementById("ent-precio")?.value) || 0);
    const caja = Number((mat + luz + desg + pint).toFixed(2));
    const utilidad = Number(Math.max(0, ingreso - caja).toFixed(2));
    const rep = calcularRepartoPorEtapas(utilidad, ventas, gastos);

    const pA = (rep.sharesActuales.andrea * 100).toFixed(1);
    const pN = (rep.sharesActuales.nico * 100).toFixed(1);
    const pM = (rep.sharesActuales.mariana * 100).toFixed(1);

    document.getElementById("ent-res-mat").textContent = fmtDec(mat);
    document.getElementById("ent-res-luz").textContent = fmtDec(luz);
    document.getElementById("ent-res-desg").textContent = fmtDec(desg);
    document.getElementById("ent-res-pint").textContent = fmt(pint);
    document.getElementById("ent-res-caja").textContent = fmt(caja);
    document.getElementById("ent-res-util").textContent = fmt(utilidad);

    document.getElementById("ent-lbl-andrea").textContent = `→ Andrea (${pA}%):`;
    document.getElementById("ent-lbl-nico").textContent = `→ Nico (${pN}%):`;
    document.getElementById("ent-lbl-mariana").textContent = `→ Mariana (${pM}%):`;

    document.getElementById("ent-res-andrea").textContent = fmt(rep.andrea);
    document.getElementById("ent-res-nico").textContent = fmt(rep.nico);
    document.getElementById("ent-res-mariana").textContent = fmt(rep.mariana);

    const avisoEl = document.getElementById("ent-aviso-catalogo");
    if (avisoEl) {
      const partePiezas = detalle.includes(" — ") ? detalle.split(" — ")[0] : detalle;
      const segmentos = partePiezas.split(" + ").map(s => s.trim()).filter(Boolean);
      const nombresCat = new Set(catalogo.map(p => normalizarTexto(p.nombre)));
      const sinCatalogo = segmentos.filter(seg => {
        const m = seg.match(/^(\d+)\s*x\s+(.+)$/i);
        return !m || !nombresCat.has(normalizarTexto(m[2].trim()));
      });

      if (piezasCatalogo.length === 0) {
        avisoEl.textContent = "⚠️ Ninguna pieza coincidió con el Catálogo; el costo a Caja será $0 salvo pintura extra.";
        avisoEl.classList.remove("hidden");
      } else if (sinCatalogo.length > 0) {
        avisoEl.textContent = `ℹ️ Partes sin costo en Catálogo (se incluirán en la descripción): ${sinCatalogo.join(", ")}`;
        avisoEl.classList.remove("hidden");
      } else {
        avisoEl.textContent = "";
        avisoEl.classList.add("hidden");
      }
    }

    return { piezasCatalogo, mat, luz, desg, pint, ingreso, caja, utilidad, rep };
  }