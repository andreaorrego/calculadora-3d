const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function pad2(n) {
  return String(n).padStart(2, "0");
}

export function fechaLocalAISO(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseFechaLocalISO(fechaISO) {
  const iso = normalizarFechaISO(fechaISO);
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

export function normalizarFechaISO(fecha) {
  if (fecha instanceof Date && !Number.isNaN(fecha.getTime())) {
    return fechaLocalAISO(fecha);
  }
  const raw = String(fecha ?? "").trim().replace(/^'+/, "");
  if (!raw) return "";
  const isoMatch = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "";
  return fechaLocalAISO(parsed);
}

export function normalizarHoraInput(hora) {
  if (hora instanceof Date && !Number.isNaN(hora.getTime())) {
    return `${pad2(hora.getHours())}:${pad2(hora.getMinutes())}`;
  }
  const raw = String(hora ?? "").trim().replace(/^'+/, "");
  if (!raw) return "";

  const hmMatch = raw.match(/^(\d{1,2}):(\d{1,2})(?::\d{1,2})?$/);
  if (hmMatch) {
    const h = Math.min(23, Math.max(0, parseInt(hmMatch[1], 10)));
    const m = Math.min(59, Math.max(0, parseInt(hmMatch[2], 10)));
    return `${pad2(h)}:${pad2(m)}`;
  }

  if (raw.includes("T")) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return `${pad2(parsed.getHours())}:${pad2(parsed.getMinutes())}`;
    }
  }

  return "";
}

export function horaAMinutos(hhmm) {
  const norm = normalizarHoraInput(hhmm);
  if (!norm) return 0;
  const [h, m] = norm.split(":").map(Number);
  return h * 60 + m;
}

export function minutosAHora(mins) {
  const total = ((Math.round(mins) % 1440) + 1440) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

export function formatearDuracion(duracionMin) {
  const total = Math.max(0, Math.round(Number(duracionMin) || 0));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

export function obtenerLunesSemana(fechaBase = new Date()) {
  const base =
    fechaBase instanceof Date
      ? new Date(fechaBase.getFullYear(), fechaBase.getMonth(), fechaBase.getDate(), 0, 0, 0, 0)
      : parseFechaLocalISO(fechaBase) || new Date();
  const day = base.getDay();
  const diffALunes = day === 0 ? -6 : 1 - day;
  base.setDate(base.getDate() + diffALunes);
  base.setHours(0, 0, 0, 0);
  return base;
}

export function sumarDiasISO(fechaISO, dias) {
  const d = parseFechaLocalISO(fechaISO);
  if (!d) return "";
  d.setDate(d.getDate() + Number(dias || 0));
  return fechaLocalAISO(d);
}

export function obtenerDiasSemana(lunesDate) {
  const lunes = obtenerLunesSemana(lunesDate);
  const hoyISO = fechaLocalAISO(new Date());
  const dias = [];

  for (let i = 0; i < 7; i++) {
    const d = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + i, 0, 0, 0, 0);
    const iso = fechaLocalAISO(d);
    dias.push({
      iso,
      date: d,
      diaCorto: DIAS_CORTOS[d.getDay()],
      numeroDia: d.getDate(),
      esHoy: iso === hoyISO
    });
  }

  return dias;
}

export function calcularFinImpresion(fechaISO, horaInicio, duracionMin) {
  const fechaNorm = normalizarFechaISO(fechaISO);
  const horaNorm = normalizarHoraInput(horaInicio);
  const dur = Math.max(0, Math.round(Number(duracionMin) || 0));

  if (!fechaNorm || !horaNorm || dur <= 0) {
    return { fechaFin: "", horaFin: "", diasExtra: 0, etiqueta: "—" };
  }

  const startMin = horaAMinutos(horaNorm);
  const endTotal = startMin + dur;
  const diasExtra = Math.floor((endTotal - 1) / 1440);
  const minEnDiaFin = endTotal - diasExtra * 1440;
  const horaFin = minEnDiaFin === 1440 ? "24:00" : minutosAHora(minEnDiaFin);
  const fechaFin = sumarDiasISO(fechaNorm, diasExtra);

  if (diasExtra === 0) {
    return {
      fechaFin,
      horaFin,
      diasExtra,
      etiqueta: `Termina el mismo día a las ${horaFin}`
    };
  }

  const dFin = parseFechaLocalISO(fechaFin);
  const fechaCorta = dFin
    ? dFin.toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short" })
    : fechaFin;

  return {
    fechaFin,
    horaFin,
    diasExtra,
    etiqueta: `Termina el ${fechaCorta} a las ${horaFin}`
  };
}

export function dividirBloquesImpresion(item) {
  const fechaNorm = normalizarFechaISO(item.fecha);
  const horaNorm = normalizarHoraInput(item.hora_inicio);
  const dur = Math.max(0, Math.round(Number(item.duracion_min) || 0));
  if (!fechaNorm || !horaNorm || dur <= 0) return [];

  const bloques = [];
  let cursorDia = 0;
  let inicioEnDia = horaAMinutos(horaNorm);
  let restante = dur;

  while (restante > 0) {
    const disponible = 1440 - inicioEnDia;
    const tramo = Math.min(restante, disponible);
    const finEnDia = inicioEnDia + tramo;
    const fechaSeg = sumarDiasISO(fechaNorm, cursorDia);

    bloques.push({
      item,
      fecha: fechaSeg,
      startMin: inicioEnDia,
      endMin: finEnDia,
      esContinuacion: cursorDia > 0,
      continuaDespues: restante > tramo
    });

    restante -= tramo;
    cursorDia += 1;
    inicioEnDia = 0;
  }

  return bloques;
}

function obtenerRangoAbsolutoMin(item) {
  const d = parseFechaLocalISO(item.fecha);
  const horaNorm = normalizarHoraInput(item.hora_inicio);
  const dur = Math.max(0, Math.round(Number(item.duracion_min) || 0));
  if (!d || !horaNorm || dur <= 0) return null;

  const startMs = d.getTime() + horaAMinutos(horaNorm) * 60000;
  const start = Math.round(startMs / 60000);
  return { start, end: start + dur };
}

export function detectarSolapamientos(candidato, lista = [], excluirId = null) {
  if (String(candidato?.estado || "").trim() === "Fallido") return [];
  const rangoCand = obtenerRangoAbsolutoMin(candidato);
  if (!rangoCand) return [];

  const excluirStr = excluirId !== null && excluirId !== undefined ? String(excluirId).trim() : null;

  return lista.filter((otro) => {
    if (!otro) return false;
    if (excluirStr && String(otro.id).trim() === excluirStr) return false;
    if (String(otro.estado || "").trim() === "Fallido") return false;

    const rangoOtro = obtenerRangoAbsolutoMin(otro);
    if (!rangoOtro) return false;
    return rangoCand.start < rangoOtro.end && rangoCand.end > rangoOtro.start;
  });
}

function normalizarClaveTexto(str) {
  return String(str ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function extraerPiezasDePedido(detallePedido = "") {
  const raw = String(detallePedido ?? "").trim();
  if (!raw) return { piezas: [], descripcion: "" };

  const idxNotas = raw.indexOf(" — ");
  const partePiezas = idxNotas >= 0 ? raw.slice(0, idxNotas).trim() : raw;
  const notasExtra = idxNotas >= 0 ? raw.slice(idxNotas + 3).trim() : "";

  const mapaPiezas = new Map();
  const notasNoReconocidas = [];
  const segmentos = partePiezas.split(" + ").map((s) => s.trim()).filter(Boolean);

  for (const seg of segmentos) {
    const match = seg.match(/^(\d+)\s*x\s+(.+)$/i);
    if (match) {
      const cantidad = Math.max(1, parseInt(match[1], 10) || 1);
      const nombre = match[2].trim();
      const key = normalizarClaveTexto(nombre);
      const prev = mapaPiezas.get(key);
      if (prev) {
        prev.cantidad += cantidad;
      } else {
        mapaPiezas.set(key, { key, nombre, cantidad });
      }
    } else {
      notasNoReconocidas.push(seg);
    }
  }

  const partesDesc = [...notasNoReconocidas];
  if (notasExtra) partesDesc.push(notasExtra);

  return {
    piezas: Array.from(mapaPiezas.values()),
    descripcion: partesDesc.join(" — ")
  };
}

export function extraerPiezasDeDetalleVenta(detalle = "") {
  const limpio = String(detalle ?? "")
    .trim()
    .replace(/\s*\(\+pintura\)\s*$/i, "")
    .trim();
  if (!limpio) return [];

  const idxDosPuntos = limpio.indexOf(": ");
  if (idxDosPuntos >= 0) {
    const despues = limpio.slice(idxDosPuntos + 2).trim();
    const { piezas } = extraerPiezasDePedido(despues);
    if (piezas.length > 0) return piezas;
  }

  return extraerPiezasDePedido(limpio).piezas;
}

export function extraerPiezasDeTituloCrono(titulo = "") {
  const raw = String(titulo ?? "").trim();
  const res = new Map();
  if (!raw) return res;

  const idxDosPuntos = raw.indexOf(": ");
  const cuerpo = idxDosPuntos >= 0 ? raw.slice(idxDosPuntos + 2).trim() : raw;
  const { piezas } = extraerPiezasDePedido(cuerpo);
  piezas.forEach((p) => {
    res.set(p.key, (res.get(p.key) || 0) + p.cantidad);
  });
  return res;
}

export function contarPiezasAgendadasPedido(pedidoId, cronograma = [], excluirCronoId = null) {
  const conteo = new Map();
  if (!pedidoId) return conteo;

  const targetId = String(pedidoId).trim();
  const excluirStr =
    excluirCronoId !== null && excluirCronoId !== undefined ? String(excluirCronoId).trim() : null;

  for (const c of cronograma) {
    if (!c) continue;
    if (String(c.pedido_id || "").trim() !== targetId) continue;
    if (String(c.estado || "").trim() === "Fallido") continue;
    if (excluirStr && String(c.id).trim() === excluirStr) continue;

    const piezas = extraerPiezasDeTituloCrono(c.titulo);
    piezas.forEach((cant, key) => {
      conteo.set(key, (conteo.get(key) || 0) + cant);
    });
  }

  return conteo;
}

export function calcularEstadoAutomatico(item, ahora = new Date()) {
  const estadoActual = String(item?.estado || "Programado").trim();
  if (estadoActual === "Fallido" || estadoActual === "Terminado") {
    return estadoActual;
  }

  const d = parseFechaLocalISO(item?.fecha);
  const horaNorm = normalizarHoraInput(item?.hora_inicio);
  const dur = Math.max(0, Math.round(Number(item?.duracion_min) || 0));
  if (!d || !horaNorm || dur <= 0) return estadoActual;

  const startMs = d.getTime() + horaAMinutos(horaNorm) * 60000;
  const endMs = startMs + dur * 60000;
  const nowMs = ahora instanceof Date ? ahora.getTime() : Number(ahora);

  if (nowMs >= endMs) return "Terminado";
  if (nowMs >= startMs && estadoActual === "Programado") return "Imprimiendo";
  return estadoActual;
}

export function calcularHuecosLibresDia(bloquesDia = [], minGapMin = 15) {
  const ocupados = (bloquesDia || [])
    .filter((b) => b && String(b.item?.estado || "").trim() !== "Fallido")
    .map((b) => ({
      startMin: Math.max(0, Number(b.startMin) || 0),
      endMin: Math.min(1440, Number(b.endMin) || 0)
    }))
    .filter((b) => b.endMin > b.startMin)
    .sort((a, b) => a.startMin - b.startMin);

  const huecos = [];
  let cursor = 0;

  for (const b of ocupados) {
    if (b.startMin - cursor >= minGapMin) {
      huecos.push({
        startMin: cursor,
        endMin: b.startMin,
        duracionMin: b.startMin - cursor
      });
    }
    cursor = Math.max(cursor, b.endMin);
  }

  if (1440 - cursor >= minGapMin) {
    huecos.push({
      startMin: cursor,
      endMin: 1440,
      duracionMin: 1440 - cursor
    });
  }

  return huecos;
}
