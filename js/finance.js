import { CONFIG } from "./config.js";

export const fmt = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("es-CO");

export const fmtDec = (n) =>
  "$" + (Number(n) || 0).toLocaleString("es-CO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

export function obtenerEstadoEtapa1(gastos) {
  let extraAndrea = 0;
  let extraNico = 0;
  let extraMariana = 0;

  gastos.forEach((g) => {
    const origen = String(g.pagado_por || "Caja").trim().toLowerCase();
    const monto = Number(g.monto) || 0;
    if (origen === "andrea") extraAndrea += monto;
    else if (origen === "nico") extraNico += monto;
    else if (origen === "mariana") extraMariana += monto;
  });

  const insAndrea = CONFIG.INSUMOS_INICIALES.andrea + extraAndrea;
  const insNico = CONFIG.INSUMOS_INICIALES.nico + extraNico;
  const insMariana = CONFIG.INSUMOS_INICIALES.mariana + extraMariana;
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

export function obtenerAbonadoAcumulado(ventas) {
  let abono =
    CONFIG.BASE.abonado.andrea +
    CONFIG.BASE.abonado.nico +
    CONFIG.BASE.abonado.mariana;

  ventas.forEach((v) => {
    abono +=
      (Number(v.andrea) || 0) +
      (Number(v.nico) || 0) +
      (Number(v.mariana) || 0);
  });

  return abono;
}

export function calcularRepartoPorEtapas(utilidadNueva, ventas, gastos) {
  const etapa1 = obtenerEstadoEtapa1(gastos);
  const abonadoPrevio = obtenerAbonadoAcumulado(ventas);
  const faltaEtapa1 = Math.max(0, etapa1.total - abonadoPrevio);
  const paraEtapa1 = Math.min(utilidadNueva, faltaEtapa1);
  const paraEtapa2 = Math.max(0, utilidadNueva - paraEtapa1);

  return {
    andrea: paraEtapa1 * etapa1.shares.andrea + paraEtapa2 * CONFIG.SHARES_ETAPA2.andrea,
    nico: paraEtapa1 * etapa1.shares.nico + paraEtapa2 * CONFIG.SHARES_ETAPA2.nico,
    mariana: paraEtapa1 * etapa1.shares.mariana + paraEtapa2 * CONFIG.SHARES_ETAPA2.mariana,
    sharesActuales: faltaEtapa1 > 0 ? etapa1.shares : CONFIG.SHARES_ETAPA2,
    enEtapa2: faltaEtapa1 === 0
  };
}

export function calcularResumenGlobal(ventas, gastos) {
  let cajaIngresos = CONFIG.BASE.caja;
  let abonoAndrea = CONFIG.BASE.abonado.andrea;
  let abonoNico = CONFIG.BASE.abonado.nico;
  let abonoMariana = CONFIG.BASE.abonado.mariana;

  ventas.forEach((v) => {
    cajaIngresos += Number(v.caja) || 0;
    abonoAndrea += Number(v.andrea) || 0;
    abonoNico += Number(v.nico) || 0;
    abonoMariana += Number(v.mariana) || 0;
  });

  const gastosDeCaja = gastos
    .filter((g) => String(g.pagado_por || "Caja").toLowerCase() === "caja")
    .reduce((acc, g) => acc + (Number(g.monto) || 0), 0);

  const cajaDisponible = cajaIngresos - gastosDeCaja;
  const etapa1 = obtenerEstadoEtapa1(gastos);

  const deudaTotalAndrea = etapa1.andrea + CONFIG.DEUDA_IMPRESORA.andrea;
  const deudaTotalNico = etapa1.nico + CONFIG.DEUDA_IMPRESORA.nico;
  const deudaTotalMariana = etapa1.mariana + CONFIG.DEUDA_IMPRESORA.mariana;
  const granTotalDeuda = deudaTotalAndrea + deudaTotalNico + deudaTotalMariana;

  const pagadoAndrea = Math.min(deudaTotalAndrea, abonoAndrea);
  const pagadoNico = Math.min(deudaTotalNico, abonoNico);
  const pagadoMariana = Math.min(deudaTotalMariana, abonoMariana);

  const saldoAndrea = Math.max(0, deudaTotalAndrea - pagadoAndrea);
  const saldoNico = Math.max(0, deudaTotalNico - pagadoNico);
  const saldoMariana = Math.max(0, deudaTotalMariana - pagadoMariana);

  const deudaPendiente = saldoAndrea + saldoNico + saldoMariana;
  const totalAbonado = pagadoAndrea + pagadoNico + pagadoMariana;
  const faltaEtapa1 = Math.max(0, etapa1.total - totalAbonado);
  const gananciaLibre = Math.max(0, abonoAndrea + abonoNico + abonoMariana - totalAbonado);
  const pctPagado = ((totalAbonado / granTotalDeuda) * 100).toFixed(1);

  return {
    cajaIngresos,
    gastosDeCaja,
    cajaDisponible,
    deudaPendiente,
    totalAbonado,
    faltaEtapa1,
    gananciaLibre,
    granTotalDeuda,
    pctPagado,
    socios: [
      {
        nombre: `Andrea (${(etapa1.shares.andrea * 100).toFixed(1)}%)`,
        ins: etapa1.andrea,
        imp: CONFIG.DEUDA_IMPRESORA.andrea,
        total: deudaTotalAndrea,
        pagado: abonoAndrea,
        saldo: saldoAndrea
      },
      {
        nombre: `Nico (${(etapa1.shares.nico * 100).toFixed(1)}%)`,
        ins: etapa1.nico,
        imp: CONFIG.DEUDA_IMPRESORA.nico,
        total: deudaTotalNico,
        pagado: abonoNico,
        saldo: saldoNico
      },
      {
        nombre: `Mariana (${(etapa1.shares.mariana * 100).toFixed(1)}%)`,
        ins: etapa1.mariana,
        imp: CONFIG.DEUDA_IMPRESORA.mariana,
        total: deudaTotalMariana,
        pagado: abonoMariana,
        saldo: saldoMariana
      }
    ]
  };
}