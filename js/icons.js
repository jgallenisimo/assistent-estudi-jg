// Icones de línia (24×24, traç 1.75)
const P = {
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  pause: '<path d="M8.5 5v14M15.5 5v14"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  micOff: '<path d="M3 3l18 18M9 9v2a3 3 0 0 0 5 2.2M15 10V6a3 3 0 0 0-5.7-1.3M5.5 11a6.5 6.5 0 0 0 10.6 5M18.5 11c0 .8-.1 1.5-.4 2.2M12 17.5V21"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  bellOff: '<path d="M3 3l18 18M8.6 4.6A6 6 0 0 1 18 9.5c0 3 .8 5 1.6 6.3M6 9.5c0 4-1.5 6.5-2 7h12.5M10 20a2.2 2.2 0 0 0 4 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M14.5 6l-6 6 6 6"/>',
  right: '<path d="M9.5 6l6 6-6 6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  trash: '<path d="M4.5 7h15M10 7V4.5h4V7M6.5 7l1 13h9l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 20V9M7 13.5l5-5 5 5M5 4h14"/>',
  today: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
  week: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 14h1.5M11.25 14h1.5M14.5 14H16M8 17h1.5"/>',
  course: '<path d="M4 20V10M9.33 20V4M14.66 20v-7M20 20V8"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  share: '<path d="M12 15V3.5M7.5 8L12 3.5 16.5 8M5 12.5V20h14v-7.5"/>',
  // benestar
  bat1: '<rect x="2.5" y="7" width="17" height="10" rx="2"/><path d="M21.5 10.5v3"/><rect x="4.5" y="9" width="3.5" height="6" rx=".6" fill="currentColor" stroke="none"/>',
  bat2: '<rect x="2.5" y="7" width="17" height="10" rx="2"/><path d="M21.5 10.5v3"/><rect x="4.5" y="9" width="3.5" height="6" rx=".6" fill="currentColor" stroke="none"/><rect x="9.25" y="9" width="3.5" height="6" rx=".6" fill="currentColor" stroke="none"/>',
  bat3: '<rect x="2.5" y="7" width="17" height="10" rx="2"/><path d="M21.5 10.5v3"/><rect x="4.5" y="9" width="3.5" height="6" rx=".6" fill="currentColor" stroke="none"/><rect x="9.25" y="9" width="3.5" height="6" rx=".6" fill="currentColor" stroke="none"/><rect x="14" y="9" width="3.5" height="6" rx=".6" fill="currentColor" stroke="none"/>',
  focus1: '<circle cx="12" cy="12" r="8.5" stroke-dasharray="3 3"/>',
  focus2: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5" stroke-dasharray="2.5 2.5"/>',
  focus3: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>',
  ten1: '<path d="M3 12h18"/>',
  ten2: '<path d="M3 12c3-3 3 3 6 0s3 3 6 0 3 3 6 0"/>',
  ten3: '<path d="M3 12l2-4 2.5 8 2.5-9 2.5 10 2.5-10 2.5 8 2.5-6"/>',
  mood1: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 16.2c2-1.8 5-1.8 7 0"/><path d="M9 10h.01M15 10h.01" stroke-width="2.4"/>',
  mood2: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 15h7"/><path d="M9 10h.01M15 10h.01" stroke-width="2.4"/>',
  mood3: '<circle cx="12" cy="12" r="8.5"/><path d="M8.3 14c2 2.2 5.4 2.2 7.4 0"/><path d="M9 10h.01M15 10h.01" stroke-width="2.4"/>',
};

export const icon = (name, size = 22, cls = '') =>
  `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;

// Logotip: el remolí de Purgatònic amb el punt turquesa (família visual compartida)
export const LOGO_PATH = 'M-30.6 8.2L-29.3 7.1L-27.8 6.1L-26.1 5.3L-24.4 4.8L-22.5 4.4L-20.5 4.3L-18.6 4.5L-16.6 5.0L-14.6 5.7L-12.8 6.7L-11.0 8.0L-9.4 9.5L-8.0 11.3L-6.9 13.2L-5.9 15.4L-5.3 17.7L-5.0 20.1L-5.0 22.6L-5.3 25.1L-6.0 27.6L-7.0 30.1L-8.4 32.4L-10.1 34.6L-12.1 36.5L-14.5 38.2L-17.0 39.6L-19.8 40.7L-22.8 41.4L-25.9 41.7L-29.1 41.6L-32.3 41.0L-35.5 40.0L-38.6 38.6L-41.5 36.7L-44.2 34.4L-46.6 31.7L-48.6 28.6L-50.3 25.3L-51.5 21.6L-52.3 17.8L-52.5 13.8L-52.2 9.7L-51.3 5.6L-49.8 1.6L-47.8 -2.2L-45.3 -5.8L-42.2 -9.2L-38.6 -12.1L-34.6 -14.6L-30.2 -16.5L-25.5 -17.9L-20.5 -18.6L-15.4 -18.7L-10.2 -18.1L-5.1 -16.8L-0.0 -14.7L4.8 -12.0L9.3 -8.5L13.4 -4.4L17.0 0.3L19.9 5.6L22.2 11.3L23.7 17.4L24.4 23.8L24.3 30.3L23.2 37.0L21.3 43.5L18.4 49.8L14.6 55.9L9.9 61.4L4.5 66.4L-1.7 70.8L-8.6 74.3L-16.1 76.9L-23.9 78.5L-32.1 79.1L-40.5 78.6L-48.9 76.9L-57.2 74.0L-65.1 70.0L-72.6 64.9L-79.5 58.7L-85.7 51.4L-90.9 43.2L-95.0 34.3L-98.0 24.6L-99.7 14.5L-100.0 3.9L-98.9 -6.7L-96.3 -17.4L-92.2 -27.8L-86.7 -37.8L-79.7 -47.1L-71.4 -55.6L-61.8 -63.1L-51.1 -69.3L-39.4 -74.2L-26.9 -77.5L-13.8 -79.1L-0.4 -79.0L13.2 -77.0L26.7 -73.2L39.8 -67.4L52.3 -59.8L63.9 -50.5L74.3 -39.4L83.4 -26.7L90.8 -12.7L96.4 2.5L100.0 18.6L100.0 18.6L93.9 2.8L86.0 -11.4L76.7 -23.9L66.2 -34.5L54.9 -43.3L43.0 -50.2L30.9 -55.2L18.7 -58.4L6.7 -60.0L-4.8 -60.0L-15.8 -58.6L-26.1 -55.9L-35.5 -52.1L-44.1 -47.3L-51.7 -41.7L-58.3 -35.5L-63.9 -28.7L-68.5 -21.6L-72.0 -14.2L-74.6 -6.7L-76.2 0.8L-76.9 8.3L-76.7 15.7L-75.5 22.8L-73.4 29.6L-70.5 35.9L-66.9 41.6L-62.6 46.6L-57.8 51.0L-52.5 54.6L-46.9 57.4L-41.2 59.4L-35.3 60.6L-29.4 61.0L-23.7 60.6L-18.2 59.4L-13.0 57.6L-8.1 55.1L-3.8 52.1L0.0 48.6L3.3 44.7L5.9 40.5L8.0 36.0L9.3 31.5L10.1 26.8L10.2 22.2L9.7 17.8L8.6 13.5L7.0 9.5L4.9 5.8L2.5 2.5L-0.4 -0.4L-3.6 -2.8L-6.9 -4.7L-10.5 -6.2L-14.1 -7.1L-17.7 -7.5L-21.3 -7.5L-24.8 -6.9L-28.1 -6.0L-31.1 -4.6L-34.0 -2.9L-36.5 -0.8L-38.6 1.5L-40.4 4.0L-41.8 6.7L-42.8 9.5L-43.4 12.4L-43.7 15.2L-43.5 18.0L-43.0 20.7L-42.1 23.3L-41.0 25.6L-39.5 27.8L-37.8 29.7L-36.0 31.3L-33.9 32.6L-31.8 33.6L-29.6 34.3L-27.3 34.7L-25.1 34.8L-22.9 34.6L-20.8 34.1L-18.9 33.3L-17.0 32.4L-15.4 31.2L-14.0 29.8L-12.8 28.3L-11.8 26.6L-11.1 24.9L-10.6 23.2L-10.4 21.4L-10.4 19.7L-10.6 18.0L-11.1 16.4L-11.7 14.9L-12.5 13.5L-13.5 12.2L-14.6 11.2L-15.9 10.3L-17.2 9.6L-18.5 9.1L-19.9 8.7L-21.3 8.6L-22.7 8.7L-24.0 8.9L-25.2 9.3L-26.4 9.9L-27.4 10.5L-28.4 11.4Z';
export const logoMark = (size = 34) =>
  `<svg width="${size}" height="${size}" viewBox="-110 -110 220 220" aria-hidden="true"><g transform="rotate(-90)"><path fill="currentColor" d="${LOGO_PATH}"/><circle cx="-23.09" cy="18.61" r="29.06" fill="#6ECEDA"/></g></svg>`;
