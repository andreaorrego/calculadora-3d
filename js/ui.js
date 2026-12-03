import { CONFIG } from "./config.js";
import { fmt, fmtDec, calcularRepartoPorEtapas, calcularResumenGlobal } from "./finance.js";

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