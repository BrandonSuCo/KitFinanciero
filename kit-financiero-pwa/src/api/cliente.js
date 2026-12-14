// Cliente HTTP de la API (/api/v1). El token de acceso vive en memoria; la sesión se renueva con la
// cookie httpOnly de refresco (POST /auth/refresh), así un recargo de página no obliga a iniciar sesión.

const BASE = '/api/v1';
let accessToken = null;
let alExpirar = null;
let refrescando = null;

export class ApiError extends Error {
  constructor(status, cuerpo = {}) {
    super(cuerpo.title || `ERROR ${status}`);
    this.status = status;
    this.titulo = cuerpo.title || `ERROR ${status}`;
    this.detalle = cuerpo.detail || '';
    this.errores = cuerpo.errores || [];
    this.cuerpo = cuerpo;
  }
  get mensaje() {
    return this.detalle ? `${this.titulo}: ${this.detalle}` : this.titulo;
  }
}

export const setToken = (t) => (accessToken = t);
export const onSesionExpirada = (fn) => (alExpirar = fn);

export async function refrescarSesion() {
  if (!refrescando) {
    refrescando = fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'include' })
      .then(async (r) => {
        if (!r.ok) return null;
        const d = await r.json();
        accessToken = d.accessToken;
        return d;
      })
      .catch(() => null)
      .finally(() => setTimeout(() => (refrescando = null), 0));
  }
  return refrescando;
}

export async function api(ruta, { method = 'GET', body, form, raw = false, reintento = true } = {}) {
  const headers = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let cuerpo;
  if (form) cuerpo = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    cuerpo = JSON.stringify(body);
  }
  let r;
  try {
    r = await fetch(`${BASE}${ruta}`, { method, headers, body: cuerpo, credentials: 'include' });
  } catch {
    throw new ApiError(0, { title: 'SIN CONEXIÓN CON EL SERVIDOR', detail: 'REVISE SU CONEXIÓN A INTERNET' });
  }
  if (r.status === 401 && reintento && !ruta.startsWith('/auth/')) {
    const ok = await refrescarSesion();
    if (ok) return api(ruta, { method, body, form, raw, reintento: false });
    alExpirar?.();
  }
  if (!r.ok) throw new ApiError(r.status, await r.json().catch(() => ({})));
  if (raw) return r;
  if (r.status === 204) return null;
  return r.json();
}

function nombreDe(r, porDefecto) {
  const cd = r.headers.get('Content-Disposition') || '';
  const m = cd.match(/filename="?([^"]+)"?/i);
  return m ? m[1] : porDefecto;
}

/** Descarga real del archivo (PDF, XLSX, CSV, ZIP). */
export async function descargar(ruta, porDefecto = 'archivo') {
  const r = await api(ruta, { raw: true });
  const blob = await r.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreDe(r, porDefecto);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Abre un PDF en una pestaña nueva. */
export async function abrirPdf(ruta) {
  const ventana = window.open('', '_blank');
  const r = await api(ruta, { raw: true });
  const url = URL.createObjectURL(await r.blob());
  if (ventana) ventana.location.href = url;
  else window.location.href = url;
}

/** Espera un proceso en segundo plano (POST que respondió 202 con un trabajo). */
export async function esperarTrabajo(trabajo, { intervalo = 500, maximo = 240 } = {}) {
  for (let i = 0; i < maximo; i++) {
    const t = await api(`/trabajos/${trabajo.id}`);
    if (t.estado === 'LISTO') return t;
    if (t.estado === 'ERROR') throw new ApiError(409, { title: 'EL PROCESO FALLÓ', detail: t.mensaje });
    await new Promise((res) => setTimeout(res, intervalo));
  }
  throw new ApiError(408, { title: 'EL PROCESO TARDÓ DEMASIADO' });
}
