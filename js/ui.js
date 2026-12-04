import { CONFIG } from "./config.js";
import { fmt, fmtDec, calcularRepartoPorEtapas, calcularResumenGlobal } from "./finance.js";
import {
  obtenerDiasSemana,
  dividirBloquesImpresion,
  formatearDuracion,
  normalizarHoraInput,
  minutosAHora,
  extraerPiezasDePedido,
  contarPiezasAgendadasPedido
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

export function renderCatalogo(catalogo) {
  const select = document.getElementById("select-pieza");
  const tbody = document.getElementById("tabla-catalogo");

  if (catalogo.length === 0) {
    select.innerHTML = `<option value="">Sin piezas (agrega en la pestaña Catálogo)</option>`;
    tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">Aún no hay piezas registradas en la hoja Catalogo.</td></tr>`;
    return;
  }

  select.innerHTML = catalogo
    .map((p) => {
      const costo = Number(p.mat) + Number(p.luz) + Number(p.desg);
      return `<option value="${p.id}">${p.nombre} (Costo: ${fmt(costo)} | Sug: ${fmt(p.sugerido)})</option>`;
    })
    .join("");

  tbody.innerHTML = catalogo
    .map((p) => {
      const costo = Number(p.mat) + Number(p.luz) + Number(p.desg);
      return `
        <tr>
          <td><strong>${p.nombre}</strong></td>
          <td class="num">${fmtDec(p.mat)}</td>
          <td class="num">${fmtDec(p.luz)}</td>
          <td class="num">${fmtDec(p.desg)}</td>
          <td class="num text-warning font-bold">${fmtDec(costo)}</td>
          <td class="num text-primary font-semibold">${fmt(p.sugerido)}</td>
          <td class="num"><button class="btn btn-danger" data-delete-sheet="Catalogo" data-delete-id="${p.id}">Borrar</button></td>
        </tr>
      `;
    })
    .join("");
}

export function renderGastos(gastos) {
  const tbody = document.getElementById("tabla-gastos");
  if (gastos.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-cell">No hay gastos ni aportes registrados todavía.</td></tr>`;
    return;
  }

  tbody.innerHTML = gastos
    .map((g) => {
      const esCaja = String(g.pagado_por).toLowerCase() === "caja";
      const badgeOrigen = esCaja
        ? `<span class="badge-cat">💵 Caja</span>`
        : `<span class="badge-socio">👤 ${g.pagado_por} (+Deuda)</span>`;
      return `
        <tr>
          <td>${g.fecha}</td>
          <td><strong>${g.concepto}</strong></td>
          <td>${g.categoria}</td>
          <td>${badgeOrigen}</td>
          <td class="num font-bold ${esCaja ? "text-danger" : "text-primary"}">
            ${esCaja ? "-" : "+"}${fmt(g.monto)}
          </td>
          <td class="num"><button class="btn btn-danger" data-delete-sheet="Gastos" data-delete-id="${g.id}">X</button></td>
        </tr>
      `;
    })
    .join("");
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

export function renderDashboard(ventas, gastos) {
  const resumen = calcularResumenGlobal(ventas, gastos);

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

  const tbody = document.getElementById("tabla-historial");
  const ultimasVentas = ventas.slice(0, CONFIG.MAX_VENTAS_VISIBLES);

  let filas = ultimasVentas
    .map(
      (v) => `
      <tr>
        <td>${v.fecha}</td>
        <td><strong>${v.detalle}</strong></td>
        <td class="num">${fmt(v.ingreso)}</td>
        <td class="num text-warning">${fmt(v.caja)}</td>
        <td class="num">${fmt(v.andrea)}</td>
        <td class="num">${fmt(v.nico)}</td>
        <td class="num">${fmt(v.mariana)}</td>
        <td class="num"><button class="btn btn-danger" data-delete-sheet="Ventas" data-delete-id="${v.id}">X</button></td>
      </tr>
    `
    )
    .join("");

  if (ventas.length > CONFIG.MAX_VENTAS_VISIBLES) {
    filas += `
      <tr>
        <td colspan="8" class="table-footer-note">
          Mostrando las últimas ${CONFIG.MAX_VENTAS_VISIBLES} de ${ventas.length} ventas registradas (el historial completo está en Google Sheets).
        </td>
      </tr>
    `;
  }

  tbody.innerHTML = filas;
}

export function renderInventario(items = [], filtro = "TODOS", onGuardarCantidad) {
    const contenedor = document.getElementById("lista-inventario");
    if (!contenedor) return;

    const gridColores = document.getElementById("grid-colores-filamento");
    if (gridColores) {
      const filamentos = items.filter(i => i.categoria === "Filamento");
      gridColores.innerHTML = filamentos.length
        ? filamentos.map(f => {
            const bajo = Number(f.cantidad) <= Number(f.minimo);
            return `
            <div class="color-chip" style="${bajo ? "border-color: var(--danger);" : ""}">
                <span class="color-dot" style="background: ${escapeHtml(f.color_hex || "#cccccc")};"></span>
                <div>
                <div style="font-weight:700; font-size:0.85rem;">${escapeHtml(f.nombre)}</div>
                <div class="subtitle" style="font-size:0.75rem;">${f.cantidad} ${escapeHtml(f.unidad)} ${bajo ? "⚠️" : ""}</div>
                </div>
            </div>
            `;
        }).join("")
        : `<p class="subtitle">Aún no hay filamentos registrados.</p>`;
    }
  
    const filtrados = filtro === "TODOS"
      ? items
      : items.filter(i => i.categoria === filtro);
  
    if (!filtrados.length) {
      contenedor.innerHTML = `<p class="subtitle">No hay ítems registrados en esta categoría.</p>`;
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
          </div>
        </div>
      `;
    }).join("");
  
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
  
  export function renderPedidos(pedidos = [], filtro = "PENDIENTES", onCambiarEstado, onEditarPedido) {
    const contenedor = document.getElementById("lista-pedidos");
    if (!contenedor) return;
  
    const activos = pedidos.filter(p => p.estado !== "Entregado");
    const filtrados = (filtro === "PENDIENTES" ? activos : activos.filter(p => p.estado === filtro))
      .sort((a, b) => new Date(a.fecha_entrega) - new Date(b.fecha_entrega));
  
    if (!filtrados.length) {
      contenedor.innerHTML = `<p class="subtitle">No hay pedidos pendientes en esta etapa.</p>`;
      return;
    }
  
    const claseEstado = {
      "Por imprimir": "estado-imprimir",
      "En pintura": "estado-pintura",
      "Listo": "estado-listo"
    };
  
    contenedor.innerHTML = filtrados.map(p => {
      const saldo = Number(p.total) - Number(p.abono || 0);
      const fechaEntrega = normalizarFechaInput(p.fecha_entrega) || p.fecha_entrega;
      return `
        <div class="inv-item" style="flex-direction: column; align-items: stretch; gap: 8px;">
          <div class="flex-between">
            <strong>${escapeHtml(p.cliente)} — Entrega: ${escapeHtml(fechaEntrega)}</strong>
            <span class="badge-estado ${claseEstado[p.estado] || ""}">${escapeHtml(p.estado)}</span>
          </div>
          <div>${escapeHtml(p.detalle_pedido)}</div>
          <div class="flex-between subtitle">
            <span>Saldo por cobrar: <b>$${saldo.toLocaleString("es-CO")}</b> (Total: $${Number(p.total).toLocaleString("es-CO")})</span>
            <div class="pedido-actions">
              <button type="button" class="btn-mini btn-edit-pedido" data-edit-id="${escapeHtml(p.id)}" title="Editar pedido">✏️ Editar</button>
              <select class="select-estado" data-id="${escapeHtml(p.id)}" style="width:auto; padding:4px 8px;">
                <option value="Por imprimir" ${p.estado === "Por imprimir" ? "selected" : ""}>🖨️ Por imprimir</option>
                <option value="En pintura" ${p.estado === "En pintura" ? "selected" : ""}>🎨 En pintura</option>
                <option value="Listo" ${p.estado === "Listo" ? "selected" : ""}>✅ Listo</option>
                <option value="Entregado">💰 Entregado</option>
              </select>
            </div>
          </div>
        </div>
      `;
    }).join("");
  
    contenedor.querySelectorAll(".select-estado").forEach(sel => {
      sel.addEventListener("change", () => onCambiarEstado(sel.dataset.id, sel.value));
    });

    contenedor.querySelectorAll(".btn-edit-pedido").forEach(btn => {
      btn.addEventListener("click", () => onEditarPedido?.(btn.dataset.editId));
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
    const rangoEl = document.getElementById("crono-rango-semana");
    const resumenEl = document.getElementById("crono-resumen");
    if (!gridCont) return;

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
    let minutosSemana = 0;

    filtrados.forEach(item => {
      const bloques = dividirBloquesImpresion(item);
      bloques.forEach(b => {
        if (bloquesPorFecha.has(b.fecha)) {
          bloquesPorFecha.get(b.fecha).push(b);
          idsEnSemana.add(String(item.id));
          if (String(item.estado || "") !== "Fallido") {
            minutosSemana += b.endMin - b.startMin;
          }
        }
      });
    });

    const enCurso = items.find(i => String(i.estado || "") === "Imprimiendo");
    if (resumenEl) {
      const chips = [
        `<span class="crono-stat-pill">🗓️ ${idsEnSemana.size} trabajo(s) esta semana</span>`,
        `<span class="crono-stat-pill">⏱️ ${formatearDuracion(minutosSemana)} de impresión</span>`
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
      <div class="crono-day-head ${d.esHoy ? "is-today" : ""}">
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

        return `
          <div
            class="crono-event ${claseEstado[it.estado] || "crono-estado-programado"}"
            data-id="${escapeHtml(it.id)}"
            style="top: ${topPx}px; height: ${heightPx}px;"
            title="${escapeHtml(tooltip)}"
          >
            <div class="crono-event-time">${escapeHtml(horaIniLabel)} – ${escapeHtml(horaFinLabel)}</div>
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

    gridCont.querySelectorAll(".crono-event").forEach(ev => {
      ev.addEventListener("click", (e) => {
        e.stopPropagation();
        callbacks.onEditar?.(ev.dataset.id);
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