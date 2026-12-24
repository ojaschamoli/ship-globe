/** Our own icons, drawn on a 24 by 24 grid. */
const icon = (body: string): string => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  wind: icon('<path d="M3 9.2h10.6a2.9 2.9 0 1 0-2.7-4M3 13h15.2a2.8 2.8 0 1 1-2.6 3.8M3 16.8h7.4a2.2 2.2 0 1 1-2 3.1"/>'),
  waves: icon('<path d="M2.5 9.5c2.4 0 2.6-3.4 4.8-3.4 2.3 0 2.4 3.4 4.7 3.4s2.5-3.4 4.7-3.4c2.3 0 2.4 3.4 4.8 3.4M2.5 17.5c2.4 0 2.6-3.4 4.8-3.4 2.3 0 2.4 3.4 4.7 3.4s2.5-3.4 4.7-3.4c2.3 0 2.4 3.4 4.8 3.4"/>'),
  swell: icon('<path d="M2 16.5c4.6 0 5.4-9 10-9s5.4 9 10 9"/><path d="M8.5 19.8h7M13.4 17.7l2.1 2.1-2.1 2.1"/>'),
  currents: icon('<path d="M3 18.5c7.5 1.5 4.5-11 12-11h5M17 4.3l3.3 3.2L17 10.7M3 12.5c3.4 0 3.6-5 6.4-6.6M12.8 18.6c1.4-.6 2-2.6 3.4-3.9"/>'),
  rain: icon('<path d="M7.2 13.6a4 4 0 1 1 .7-7.9 5.2 5.2 0 0 1 9.9 1.7 3.2 3.2 0 0 1-.6 6.2M8.6 16.6l-1.2 3M12.6 15l-2 5.4M16.4 16.6l-1.2 3"/>'),
  clouds: icon('<path d="M7.4 18.5a4.6 4.6 0 0 1-.5-9.2 6 6 0 0 1 11.4 1.6 3.9 3.9 0 0 1-.8 7.6Z"/>'),
  pressure: icon('<path d="M12 9.6c1.9 0 3 1 3 2.4s-1.1 2.4-3 2.4-3-1-3-2.4 1.1-2.4 3-2.4Z"/><path d="M12.6 5.9c4.2 0 6.4 2.700 6.400 5.900s-2.800 6.300-7 6.300-7-2.500-7-5.900 3.400-6.300 7.600-6.300Z"/><path d="M4 5.200C6 3.400 8.800 2.300 12.200 2.300M20 18.800c-2 1.800-4.800 2.900-8.200 2.900"/>'),
  planet: icon('<circle cx="12" cy="12" r="9"/><path d="M12 3c-5 5.4-5 12.600 0 18M12 3c5 5.400 5 12.600 0 18M3.500 9h17M3.500 15h17"/>'),
  ship: icon('<path d="M2.500 14.500h19l-2.600 5H5.200ZM15.500 14.500V7h4v7.500M17.500 7V4M5 14.500v-2.500h7.500v2.500"/>'),
  satellite: icon('<path d="m9.700 9.700 4.600 4.600M8.300 11.100l2.800-2.800 4.600 4.600-2.800 2.800ZM8.600 8.600 6.900 10.300 2.700 6.100l3.400-3.400 4.200 4.200ZM15.400 15.400l1.700-1.700 4.200 4.200-3.400 3.400-4.200-4.200ZM4.200 15.600a4.300 4.300 0 0 0 4.200 4.200M4.200 19.800h.01"/>'),
  stars: icon('<path d="m5 5.500 5.500 3.800 3 5.200 6-2.200-1 6.700-5-4.500M10.500 9.300 16.500 4" stroke-width="1.200"/><g fill="currentColor" stroke="none"><circle cx="5" cy="5.500" r="2"/><circle cx="10.500" cy="9.300" r="1.500"/><circle cx="13.500" cy="14.500" r="2"/><circle cx="19.500" cy="12.300" r="1.700"/><circle cx="18.500" cy="19" r="1.500"/><circle cx="16.500" cy="4" r="1.500"/></g>'),
  menu: icon('<path d="M4 6.500h16M4 12h16M4 17.500h16" stroke-width="2.200"/>'),
  close: icon('<path d="m6 6 12 12M18 6 6 18" stroke-width="2.200"/>'),
  play: icon('<path d="M7.500 4.500v15l12-7.500Z" fill="currentColor"/>'),
  pause: icon('<path d="M8 5v14M16 5v14" stroke-width="4"/>'),
  /** Points up: the wind or the water goes that way. */
  arrow: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 1.200 13 14.200 8 11.200 3 14.200Z" fill="currentColor"/></svg>',
};
