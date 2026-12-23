import pg from "pg";

/* Conexión a Neon. La cadena llega por DATABASE_URL (nunca en el código).
   El certificado del servidor se verifica (evita que alguien en medio de la red lea o cambie los datos);
   solo se omite en una base local o si la cadena trae sslmode=no-verify a propósito. */
const URL_BD = process.env.DATABASE_URL || "";
const SIN_VERIFICAR = /@(localhost|127\.0\.0\.1)[:/]|sslmode=no-verify/.test(URL_BD);
export const pool = new pg.Pool({
  connectionString: URL_BD,
  ssl: { rejectUnauthorized: !SIN_VERIFICAR },
  max: 8,
  idleTimeoutMillis: 30000,
});

export const q = (text, params) => pool.query(text, params);

/* Esquema: usuarios con contraseña cifrada; el resto de la información son
   documentos JSON por colección (doctores, citas, planes, solicitudes,
   mensajes). Los permisos y validaciones viven en rules.js, no en la base. */
export async function crearEsquema() {
  await q(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id            TEXT PRIMARY KEY,
      usuario       TEXT UNIQUE NOT NULL,
      rol           TEXT NOT NULL,
      doctor_id     TEXT,
      nombre        TEXT,
      hash          TEXT NOT NULL,
      activo        BOOLEAN NOT NULL DEFAULT TRUE,
      debe_cambiar  BOOLEAN NOT NULL DEFAULT FALSE,
      intentos      INT NOT NULL DEFAULT 0,
      bloqueo_hasta TIMESTAMPTZ,
      ultimo_acceso TIMESTAMPTZ,
      sesion_ver    INT NOT NULL DEFAULT 1,
      creado        TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS docs (
      col         TEXT NOT NULL,
      id          TEXT NOT NULL,
      data        JSONB NOT NULL,
      actualizado TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (col, id)
    );
    CREATE INDEX IF NOT EXISTS docs_doctor ON docs ((data->>'doctorId'));
    CREATE INDEX IF NOT EXISTS docs_conv   ON docs ((data->>'conv'));
    CREATE TABLE IF NOT EXISTS bitacora (
      id      BIGSERIAL PRIMARY KEY,
      fecha   TIMESTAMPTZ NOT NULL DEFAULT now(),
      usuario TEXT,
      accion  TEXT NOT NULL,
      detalle TEXT
    );
    CREATE TABLE IF NOT EXISTS meta (
      clave TEXT PRIMARY KEY,
      valor TEXT
    );
    ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_rol_check;
    ALTER TABLE usuarios ADD CONSTRAINT usuarios_rol_check CHECK (rol IN ('admin','medico','recepcion','studio'));
    ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS studio_id TEXT;
    CREATE INDEX IF NOT EXISTS docs_studio ON docs ((data->>'studioId'));
    ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS foto TEXT;
    ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS banner TEXT;
    ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS bio TEXT;
    ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS insignias TEXT[] NOT NULL DEFAULT '{}';
  `);
}

export async function docsDe(col, filtro, valor) {
  const r = filtro
    ? await q(`SELECT data FROM docs WHERE col=$1 AND data->>$2 = $3`, [col, filtro, valor])
    : await q(`SELECT data FROM docs WHERE col=$1`, [col]);
  return r.rows.map(x => x.data);
}
export async function docGet(col, id) {
  const r = await q(`SELECT data FROM docs WHERE col=$1 AND id=$2`, [col, id]);
  return r.rows[0]?.data || null;
}
/* ¿A quién afecta un cambio? Al consultorio del documento; planes y configuración, a todos.
   Así cada médico o secretaria solo recarga cuando cambia algo suyo. */
export function alcanceDe(col, id, data) {
  if (col === "studios") return "st:" + id;
  if (data?.studioId) return "st:" + data.studioId;
  if (col === "doctores") return id;
  if (col === "planes" || col === "config") return "*";
  return data?.doctorId || data?.conv || "*";
}
/* Cada escritura deja una revisión nueva (_rev): si alguien guarda una copia vieja, el servidor lo detecta. */
const nuevaRev = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export async function docPut(col, id, data) {
  data._rev = nuevaRev();
  await q(`INSERT INTO docs (col,id,data,actualizado) VALUES ($1,$2,$3,now())
           ON CONFLICT (col,id) DO UPDATE SET data=EXCLUDED.data, actualizado=now()`, [col, id, data]);
  await tocar(alcanceDe(col, id, data));
}
export async function docDel(col, id, data) {
  await q(`DELETE FROM docs WHERE col=$1 AND id=$2`, [col, id]);
  await tocar(alcanceDe(col, id, data));
}
/* Versión global de los datos: el cliente la consulta para saber si recargar. */
export async function tocar(alcance) {
  const v = String(Date.now());
  if (alcance) await q(`INSERT INTO meta (clave,valor) VALUES ('version', $1), ($2, $1)
           ON CONFLICT (clave) DO UPDATE SET valor=EXCLUDED.valor`, [v, "version:" + alcance]);
  else await q(`INSERT INTO meta (clave,valor) VALUES ('version', $1)
           ON CONFLICT (clave) DO UPDATE SET valor=EXCLUDED.valor`, [v]);
}
/* Assistant ve la versión global; un médico o su secretaria, la de su consultorio más la general (planes). */
export async function version(u) {
  if (!u || u.rol === "admin") {
    const r = await q(`SELECT valor FROM meta WHERE clave='version'`);
    return r.rows[0]?.valor || "0";
  }
  const propia = "version:" + (u.rol === "studio" ? "st:" + u.studioId : u.doctorId);
  const r = await q(`SELECT clave, valor FROM meta WHERE clave IN ('version:*', $1)`, [propia]);
  const v = k => r.rows.find(x => x.clave === k)?.valor || "0";
  return `${v("version:*")}|${v(propia)}`;
}
export async function bitacora(usuario, accion, detalle = "") {
  await q(`INSERT INTO bitacora (usuario,accion,detalle) VALUES ($1,$2,$3)`,
    [usuario || "—", String(accion).slice(0, 120), String(detalle || "").slice(0, 300)]);
  // la bitácora solo conserva lo más reciente
  await q(`DELETE FROM bitacora WHERE id < (SELECT COALESCE(MAX(id),0) - 2000 FROM bitacora)`);
}
