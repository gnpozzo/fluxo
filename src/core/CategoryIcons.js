const categoryIcons = [
  [/sueldo|salario|honorario|nomina|nómina|laboral|trabajo|empleo/, '<rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>'],
  [/invers|rendim|dividend|plazo fijo|interes|interés/, '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>'],
  [/reintegro|devoluc|reembolso/, '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>'],
  [/venta|comercio/, '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>'],
  [/super|alimen|comida/, '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>'],
  [/serv|luz|\bgas\b|internet/, '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>'],
  [/auto|combust|nafta|viaje|transporte/, '<rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>'],
  [/salud|farmacia/, '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>'],
  [/vivienda|alquiler|hogar/, '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>'],
  [/educa|colegio|escuela|universidad|curso/, '<path d="m2 10 10-5 10 5-10 5-10-5Z"/><path d="M6 12v5c3 3 9 3 12 0v-5m4-2v6"/>'],
  [/tecnolog|electr[oó]nic|inform[aá]tica/, '<rect x="3" y="4" width="13" height="11" rx="2"/><path d="M7 19h5m-2-4v4"/><rect x="16" y="10" width="5" height="10" rx="1"/>'],
  [/ropa|calzado|indumentaria/, '<path d="M10 6a2 2 0 1 1 3 1.7c-.6.4-1 1-1 1.8L3 16a1 1 0 0 0 .6 1.8h16.8a1 1 0 0 0 .6-1.8L12 9.5"/>'],
  [/compras|tienda/, '<rect x="5" y="7" width="14" height="14" rx="2"/><path d="M9 9V6a3 3 0 1 1 6 0v3"/>'],
  [/entretenimiento|cine|espect[aá]culo/, '<path d="M3 11h18v9H3zM3 11 2 7l17-4 1 4-17 4Zm4-5 3 3m3-5 3 3"/>'],
  [/tarjeta|pago.*\btc\b/, '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h3"/>'],
];

export function categoryIcon(name) {
  const normalized = String(name || '').toLowerCase();
  const shape = categoryIcons.find(([pattern]) => pattern.test(normalized))?.[1];
  if (!shape) return App.Icons.get('wallet', 'icon-sm');
  return `<svg class="category-icon" width="16" height="16" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shape}</svg>`;
}
