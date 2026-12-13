/* Dirección de la API (backend en el VPS de Hostinger, api.nouve.mx). En local apunta al servidor de pruebas. */
window.EC_API = (location.hostname === "localhost" || location.hostname === "127.0.0.1")
  ? "http://localhost:4600"
  : "https://api.nouve.mx";
