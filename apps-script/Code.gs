/**
 * Asistencia – Empaque San Juan
 * Servidor en Google Apps Script. Guarda las marcas en esta hoja de cálculo.
 * 1) Ejecuta "configurar" una vez.  2) Implementa como aplicación web (Cualquier usuario).
 */

const HOJA_CONFIG = 'Config', HOJA_TRAB = 'Trabajadores', HOJA_MARCAS = 'Marcas', HOJA_HORAS = 'Horas';
const ENCABEZADO_MARCAS = ['Fecha', 'Hora', 'Trabajador', 'Tipo', 'Verificación', 'NFC/QR', 'Distancia (m)',
  'Precisión GPS (m)', 'Latitud', 'Longitud', 'Dispositivo', 'Marca de tiempo'];

/** Crea las hojas con sus encabezados. Ejecutar una sola vez. */
function configurar() {
  const ss = SpreadsheetApp.getActive();
  const cfg = ss.getSheetByName(HOJA_CONFIG) || ss.insertSheet(HOJA_CONFIG);
  if (cfg.getLastRow() === 0) {
    cfg.getRange(1, 1, 7, 3).setValues([
      ['Clave', 'Valor', 'Para qué sirve'],
      ['codigo', 'sj' + Math.random().toString(36).slice(2, 8), 'Código grabado en la etiqueta NFC y el QR. Cámbialo si se filtra.'],
      ['latitud', '', 'Latitud del empaque (ej. 29.0729). Cópiala de Google Maps.'],
      ['longitud', '', 'Longitud del empaque (ej. -110.9559).'],
      ['radio_m', 200, 'Distancia máxima en metros para contar como "en el empaque" por GPS.'],
      ['minutos_duplicado', 10, 'No deja repetir la misma marca antes de estos minutos.'],
      ['bloquear_otro_telefono', 'SI', 'SI = cada trabajador solo puede marcar desde su teléfono registrado. NO = deja marcar pero lo señala.'],
    ]);
    cfg.getRange('A1:C1').setFontWeight('bold');
    cfg.autoResizeColumns(1, 3);
  }
  const tr = ss.getSheetByName(HOJA_TRAB) || ss.insertSheet(HOJA_TRAB);
  if (tr.getLastRow() === 0) {
    tr.getRange(1, 1, 3, 5).setValues([
      ['ID', 'Nombre', 'PIN', 'Activo', 'Teléfono (se llena solo; bórralo para cambiar de teléfono)'],
      ['T001', 'Prueba Uno', '1234', 'SI', ''],
      ['T002', 'Prueba Dos', '5678', 'SI', ''],
    ]);
    tr.getRange('A1:E1').setFontWeight('bold');
    tr.getRange('C:C').setNumberFormat('@');
    tr.setFrozenRows(1);
  }
  const mk = ss.getSheetByName(HOJA_MARCAS) || ss.insertSheet(HOJA_MARCAS);
  if (mk.getLastRow() === 0) {
    mk.appendRow(ENCABEZADO_MARCAS);
    mk.getRange(1, 1, 1, ENCABEZADO_MARCAS.length).setFontWeight('bold');
    mk.setFrozenRows(1);
  }
  const s1 = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
  if (s1 && s1.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s1);
}

/** Menú en la hoja para el dueño. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Asistencia')
    .addItem('Calcular horas', 'calcularHoras')
    .addItem('Configurar hojas', 'configurar')
    .addToUi();
}

function leerConfig_() {
  const v = SpreadsheetApp.getActive().getSheetByName(HOJA_CONFIG).getDataRange().getValues();
  const c = {};
  v.slice(1).forEach(r => { if (r[0]) c[String(r[0]).trim()] = r[1]; });
  return c;
}

function leerTrabajadores_() {
  const v = SpreadsheetApp.getActive().getSheetByName(HOJA_TRAB).getDataRange().getValues();
  return v.map((r, i) => ({
    fila: i + 1, id: String(r[0]).trim(), nombre: String(r[1]).trim(), pin: String(r[2]).trim(),
    activo: String(r[3]).trim().toUpperCase() !== 'NO', tel: String(r[4] || '').trim()
  })).slice(1).filter(t => t.id && t.nombre);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** GET: lista de trabajadores activos (sin PIN). */
function doGet(e) {
  try {
    const lista = leerTrabajadores_().filter(t => t.activo).map(t => ({ id: t.id, nombre: t.nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
    return json_({ ok: true, trabajadores: lista });
  } catch (err) {
    return json_({ ok: false, error: 'Error del servidor: ' + err.message });
  }
}

function distanciaM_(lat1, lng1, lat2, lng2) {
  const R = 6371000, rad = x => x * Math.PI / 180;
  const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

/** POST: registra una marca. Cuerpo JSON: {trabajador, pin, tipo, codigo, via, lat, lng, precision, dispositivo} */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const d = JSON.parse(e.postData.contents || '{}');
    const cfg = leerConfig_();
    const todos = leerTrabajadores_();
    const t = todos.find(x => x.id === String(d.trabajador));
    if (!t || !t.activo) return json_({ ok: false, error: 'Trabajador no encontrado.' });
    if (t.pin !== String(d.pin || '').trim()) return json_({ ok: false, error: 'PIN incorrecto.' });

    // Amarre al teléfono: el primer registro fija el teléfono del trabajador.
    const disp = String(d.dispositivo || '').slice(0, 20);
    const bloquear = String(cfg.bloquear_otro_telefono || 'SI').toUpperCase() !== 'NO';
    let telAviso = '';
    if (!disp) return json_({ ok: false, error: 'Tu navegador no deja identificar el teléfono. Sal del modo incógnito.' });
    const dueno = todos.find(x => x.tel === disp && x.id !== t.id);
    if (t.tel && t.tel !== disp) {
      if (bloquear) return json_({ ok: false, error: 'Este no es el teléfono registrado de ' + t.nombre + '. Si cambiaste de teléfono, pide al encargado que lo libere.' });
      telAviso = 'Otro teléfono';
    } else if (dueno) {
      if (bloquear) return json_({ ok: false, error: 'Este teléfono ya está registrado a ' + dueno.nombre + '. Cada quien debe marcar desde su propio teléfono.' });
      telAviso = 'Teléfono de ' + dueno.nombre;
    } else if (!t.tel) {
      SpreadsheetApp.getActive().getSheetByName(HOJA_TRAB).getRange(t.fila, 5).setValue(disp);
    }
    const tipo = d.tipo === 'salida' ? 'Salida' : 'Entrada';

    const tz = Session.getScriptTimeZone();
    const ahora = new Date();
    const fecha = Utilities.formatDate(ahora, tz, 'yyyy-MM-dd');
    const hora = Utilities.formatDate(ahora, tz, 'HH:mm');

    const sh = SpreadsheetApp.getActive().getSheetByName(HOJA_MARCAS);
    const n = sh.getLastRow();
    const hoy = [];
    if (n > 1) {
      const desde = Math.max(2, n - 1500);
      sh.getRange(desde, 1, n - desde + 1, 4).getValues().forEach(r => {
        const f = r[0] instanceof Date ? Utilities.formatDate(r[0], tz, 'yyyy-MM-dd') : String(r[0]);
        const h = r[1] instanceof Date ? Utilities.formatDate(r[1], tz, 'HH:mm') : String(r[1]);
        if (f === fecha && r[2] === t.nombre) hoy.push({ tipo: r[3], hora: h });
      });
    }
    const ult = hoy[hoy.length - 1];
    const minDup = Number(cfg.minutos_duplicado) || 10;
    if (ult && ult.tipo === tipo) {
      const [hh, mm] = ult.hora.split(':').map(Number);
      const [ah, am] = hora.split(':').map(Number);
      if ((ah * 60 + am) - (hh * 60 + mm) < minDup)
        return json_({ ok: false, error: 'Ya marcaste ' + tipo.toLowerCase() + ' a las ' + ult.hora + '.', hoy });
    }

    // Verificación
    const metodos = [];
    const codigoOk = cfg.codigo && String(d.codigo || '').toLowerCase() === String(cfg.codigo).toLowerCase();
    const nfcqr = codigoOk ? (d.via === 'qr' ? 'QR' : 'NFC') : '';
    if (nfcqr) metodos.push(nfcqr);
    let dist = '', prec = '', lat = '', lng = '';
    if (typeof d.lat === 'number' && typeof d.lng === 'number') {
      lat = d.lat; lng = d.lng; prec = Math.round(Number(d.precision) || 0);
      if (cfg.latitud !== '' && cfg.longitud !== '') {
        dist = distanciaM_(lat, lng, Number(cfg.latitud), Number(cfg.longitud));
        if (dist <= (Number(cfg.radio_m) || 200)) metodos.push('GPS');
      }
    }
    let verif = metodos.length ? metodos.join(' + ') : (dist !== '' ? 'Fuera del empaque' : 'Sin verificar');
    if (telAviso) verif += ' | ' + telAviso;

    sh.appendRow([fecha, hora, t.nombre, tipo, verif, nfcqr, dist, prec, lat, lng,
      disp, ahora]);
    hoy.push({ tipo, hora });
    return json_({ ok: true, nombre: t.nombre, tipo, hora, verificacion: verif, distancia: dist, hoy });
  } catch (err) {
    return json_({ ok: false, error: 'Error del servidor: ' + err.message });
  } finally {
    lock.releaseLock();
  }
}

/** Crea/actualiza la hoja "Horas": por trabajador y día, primera entrada, última salida y horas trabajadas. */
function calcularHoras() {
  const ss = SpreadsheetApp.getActive(), tz = Session.getScriptTimeZone();
  const v = ss.getSheetByName(HOJA_MARCAS).getDataRange().getValues().slice(1);
  const grupos = {};
  v.forEach(r => {
    const ts = r[11] instanceof Date ? r[11] : null;
    if (!ts) return;
    const f = Utilities.formatDate(ts, tz, 'yyyy-MM-dd');
    (grupos[f + '|' + r[2]] = grupos[f + '|' + r[2]] || []).push({ tipo: r[3], ts, verif: r[4] });
  });
  const filas = [];
  Object.keys(grupos).sort().reverse().forEach(k => {
    const [f, nombre] = k.split('|');
    const ms = grupos[k].sort((a, b) => a.ts - b.ts);
    let abierta = null, total = 0, primera = '', ultima = '', sinVerif = 0;
    ms.forEach(m => {
      if (/Sin verificar|Fuera|tel[eé]fono/i.test(m.verif)) sinVerif++;
      if (m.tipo === 'Entrada') { if (!abierta) abierta = m.ts; if (!primera) primera = m.ts; }
      else if (abierta) { total += m.ts - abierta; abierta = null; ultima = m.ts; }
    });
    filas.push([f, nombre, primera ? Utilities.formatDate(primera, tz, 'HH:mm') : '',
      ultima ? Utilities.formatDate(ultima, tz, 'HH:mm') : '', Math.round(total / 36e5 * 100) / 100,
      abierta ? 'Falta salida' : '', sinVerif]);
  });
  const sh = ss.getSheetByName(HOJA_HORAS) || ss.insertSheet(HOJA_HORAS);
  sh.clear();
  sh.getRange(1, 1, 1, 7).setValues([['Fecha', 'Trabajador', 'Entrada', 'Salida', 'Horas', 'Nota', 'Marcas con alerta']]).setFontWeight('bold');
  if (filas.length) sh.getRange(2, 1, filas.length, 7).setValues(filas);
  sh.setFrozenRows(1);
  sh.autoResizeColumns(1, 7);
}
