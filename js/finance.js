import { CONFIG } from "./config.js";

/**
 * Convierte valores numéricos o strings con formato moneda ("$102.789,12") a Number válido.
 */
export const toNum = (val) => {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined || val === "") return 0;

  const str = String(val).trim();
  // Si trae coma decimal (formato es-CO: 102.789,12)
  if (str.includes(",")) {
    const limpio = str
      .replace(/[$\s]/g, "")
      .replace(/\./g, "")
      .replace(",", ".");
    return Number(limpio) || 0;
  }

  // Si solo trae puntos, verificamos si es separador de miles (ej. "806.707") o decimal estándar
  const limpio = str.replace(/[$\s]/g, "");
  if (/^-?\d{1,3}(\.\d{3})+$/.test(limpio)) {
    return Number(limpio.replace(/\./g, "")) || 0;
  }

  return Number(limpio) || 0;
};

export const fmt = (n) => "$" + Math.round(toNum(n)).toLocaleString("es-CO");

export const fmtDec = (n) =>
  "$" +
  toNum(n).toLocaleString("es-CO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

export function obtenerEstadoEtapa1(gastos = []) {
  let extraAndrea = 0;
  let extraNico = 0;
  let extraMariana = 0;

  gastos.forEach((g) => {
    const origen = String(g.pagado_por || "Caja").trim().toLowerCase();
    const monto = toNum(g.monto);
    if (origen === "andrea") extraAndrea += monto;
    else if (origen === "nico") extraNico += monto;
    else if (origen === "mariana") extraMariana += monto;
  });

  const insAndrea = toNum(CONFIG.INSUMOS_INICIALES.andrea) + extraAndrea;
  const insNico = toNum(CONFIG.INSUMOS_INICIALES.nico) + extraNico;
  const insMariana = toNum(CONFIG.INSUMOS_INICIALES.mariana) + extraMariana;
  const totalInsumos = insAndrea + insNico + insMariana;

  return {
    andrea: insAndrea,
    nico: insNico,
    mariana: insMariana,
    total: totalInsumos,
    shares: {
      andrea: totalInsumos > 0 ? insAndrea / totalInsumos : 1 / 3,
      nico: totalInsumos > 0 ? insNico / totalInsumos : 1 / 3,
      mariana: totalInsumos > 0 ? insMariana / totalInsumos : 1 / 3
    }
  };
}

/**
 * Calcula los montos brutos recibidos por cada socio desde la base + ventas.
 */
function obtenerBrutoPorSocio(ventas = []) {
  let andrea = toNum(CONFIG.BASE?.abonado?.andrea);
  let nico = toNum(CONFIG.BASE?.abonado?.nico);
  let mariana = toNum(CONFIG.BASE?.abonado?.mariana);

  ventas.forEach((v) => {
    // Ignora filas anuladas o canceladas si existiera una columna de estado
    const estado = String(v.estado || "").trim().toLowerCase();
    if (estado === "anulada" || estado === "cancelada") return;

    andrea += toNum(v.andrea);
    nico += toNum(v.nico);
    mariana += toNum(v.mariana);
  });

  return {
    andrea,
    nico,
    mariana,
    total: andrea + nico + mariana
  };
}

/**
 * Devuelve el abono acumulado aplicable a deuda (con tope por la deuda total de cada socio).
 */
export function obtenerAbonadoAcumulado(ventas = [], gastos = []) {
  const etapa1 = obtenerEstadoEtapa1(gastos);
  const bruto = obtenerBrutoPorSocio(ventas);

  const deudaTotalAndrea = etapa1.andrea + toNum(CONFIG.DEUDA_IMPRESORA?.andrea);
  const deudaTotalNico = etapa1.nico + toNum(CONFIG.DEUDA_IMPRESORA?.nico);
  const deudaTotalMariana = etapa1.mariana + toNum(CONFIG.DEUDA_IMPRESORA?.mariana);

  const pagadoAndrea = Math.min(deudaTotalAndrea, bruto.andrea);
  const pagadoNico = Math.min(deudaTotalNico, bruto.nico);
  const pagadoMariana = Math.min(deudaTotalMariana, bruto.mariana);

  return pagadoAndrea + pagadoNico + pagadoMariana;
}

export function calcularRepartoPorEtapas(utilidadNueva, ventas = [], gastos = []) {
  const utilidad = toNum(utilidadNueva);
  const etapa1 = obtenerEstadoEtapa1(gastos);
  const abonadoPrevio = obtenerAbonadoAcumulado(ventas, gastos);

  // Etapa 1 cubre exclusivamente insumos antes de pasar a shares de Etapa 2
  const faltaEtapa1 = Math.max(0, etapa1.total - abonadoPrevio);
  const paraEtapa1 = Math.min(utilidad, faltaEtapa1);
  const paraEtapa2 = Math.max(0, utilidad - paraEtapa1);

  return {
    andrea: paraEtapa1 * etapa1.shares.andrea + paraEtapa2 * toNum(CONFIG.SHARES_ETAPA2.andrea),
    nico: paraEtapa1 * etapa1.shares.nico + paraEtapa2 * toNum(CONFIG.SHARES_ETAPA2.nico),
    mariana: paraEtapa1 * etapa1.shares.mariana + paraEtapa2 * toNum(CONFIG.SHARES_ETAPA2.mariana),
    sharesActuales: faltaEtapa1 > 0 ? etapa1.shares : CONFIG.SHARES_ETAPA2,
    enEtapa2: faltaEtapa1 === 0
  };
}

export function calcularResumenGlobal(ventas = [], gastos = []) {
  let cajaIngresos = toNum(CONFIG.BASE?.caja);

  ventas.forEach((v) => {
    const estado = String(v.estado || "").trim().toLowerCase();
    if (estado === "anulada" || estado === "cancelada") return;
    cajaIngresos += toNum(v.caja);
  });

  const bruto = obtenerBrutoPorSocio(ventas);

  const gastosDeCaja = gastos
    .filter((g) => String(g.pagado_por || "Caja").trim().toLowerCase() === "caja")
    .reduce((acc, g) => acc + toNum(g.monto), 0);

  const cajaDisponible = cajaIngresos - gastosDeCaja;
  const etapa1 = obtenerEstadoEtapa1(gastos);

  const impAndrea = toNum(CONFIG.DEUDA_IMPRESORA?.andrea);
  const impNico = toNum(CONFIG.DEUDA_IMPRESORA?.nico);
  const impMariana = toNum(CONFIG.DEUDA_IMPRESORA?.mariana);

  const deudaTotalAndrea = etapa1.andrea + impAndrea;
  const deudaTotalNico = etapa1.nico + impNico;
  const deudaTotalMariana = etapa1.mariana + impMariana;
  const granTotalDeuda = deudaTotalAndrea + deudaTotalNico + deudaTotalMariana;

  // Abono real aplicado a deuda (sin exceder lo que se le debe a cada socio)
  const pagadoAndrea = Math.min(deudaTotalAndrea, bruto.andrea);
  const pagadoNico = Math.min(deudaTotalNico, bruto.nico);
  const pagadoMariana = Math.min(deudaTotalMariana, bruto.mariana);

  // Abono aplicado específicamente a Etapa 1 (insumos)
  const pagadoEtapa1Andrea = Math.min(etapa1.andrea, bruto.andrea);
  const pagadoEtapa1Nico = Math.min(etapa1.nico, bruto.nico);
  const pagadoEtapa1Mariana = Math.min(etapa1.mariana, bruto.mariana);
  const totalAbonadoEtapa1 = pagadoEtapa1Andrea + pagadoEtapa1Nico + pagadoEtapa1Mariana;

  const saldoAndrea = Math.max(0, deudaTotalAndrea - pagadoAndrea);
  const saldoNico = Math.max(0, deudaTotalNico - pagadoNico);
  const saldoMariana = Math.max(0, deudaTotalMariana - pagadoMariana);

  const deudaPendiente = saldoAndrea + saldoNico + saldoMariana;
  const totalAbonado = pagadoAndrea + pagadoNico + pagadoMariana;
  const faltaEtapa1 = Math.max(0, etapa1.total - totalAbonadoEtapa1);
  const gananciaLibre = Math.max(0, bruto.total - totalAbonado);
  const pctPagado = granTotalDeuda > 0 ? ((totalAbonado / granTotalDeuda) * 100).toFixed(1) : "0.0";

  return {
    cajaIngresos,
    gastosDeCaja,
    cajaDisponible,
    deudaPendiente,
    totalAbonado,
    totalBrutoRepartido: bruto.total,
    faltaEtapa1,
    gananciaLibre,
    granTotalDeuda,
    pctPagado,
    socios: [
      {
        nombre: `Andrea (${(etapa1.shares.andrea * 100).toFixed(1)}%)`,
        ins: etapa1.andrea,
        imp: impAndrea,
        total: deudaTotalAndrea,
        pagado: pagadoAndrea,
        recibidoBruto: bruto.andrea,
        saldo: saldoAndrea
      },
      {
        nombre: `Nico (${(etapa1.shares.nico * 100).toFixed(1)}%)`,
        ins: etapa1.nico,
        imp: impNico,
        total: deudaTotalNico,
        pagado: pagadoNico,
        recibidoBruto: bruto.nico,
        saldo: saldoNico
      },
      {
        nombre: `Mariana (${(etapa1.shares.mariana * 100).toFixed(1)}%)`,
        ins: etapa1.mariana,
        imp: impMariana,
        total: deudaTotalMariana,
        pagado: pagadoMariana,
        recibidoBruto: bruto.mariana,
        saldo: saldoMariana
      }
    ]
  };
}