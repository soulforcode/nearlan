// Çizgi simgeler: 24x24 alanda, yazının renginde çizilir.
const PATHS = {
  sohbet: 'M5 5h14a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 16h-7l-4.5 4v-4H5a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 5 5z',
  mod: 'M12 3l8 4.5v9L12 21l-8-4.5v-9z M4 7.5l8 4.5 8-4.5 M12 12v9',
  cikis: 'M10 4H6a1.5 1.5 0 0 0-1.5 1.5v13A1.5 1.5 0 0 0 6 20h4 M15 8l4.5 4-4.5 4 M19.5 12H10',
  ayar: 'M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 5v4 M9 15v4',
  dunya: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M3.5 12h17 M12 3.5c5 5 5 12 0 17 M12 3.5c-5 5-5 12 0 17',
  soru: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M9.5 9.7c.2-3 5-2.8 5 .1 0 1.9-2.5 1.9-2.5 4 M12 16.5v.2',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  oynat: 'M7.5 4.8v14.4L19 12z',
  kopya: 'M9 9h9.5v11H9z M5.5 15V4H15',
  paket: 'M4 8h16v11.5H4z M3 4.5h18V8H3z M10 12h4',
  gunes: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2.5v2 M12 19.5v2 M2.5 12h2 M19.5 12h2 M5.3 5.3l1.4 1.4 M17.3 17.3l1.4 1.4 M18.7 5.3l-1.4 1.4 M6.7 17.3l-1.4 1.4',
  resim: 'M4 5h16v14H4z M4 16l5-5 4 4 2.5-2.5L20 17 M15.5 8.5v.2',
  saat: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M12 7.5V12l3.5 2',
  liste: 'M4 6.5l1.5 1.5L8 5 M4 12.5L5.5 14 8 11 M4 18.5L5.5 20 8 17 M11.5 7H20 M11.5 13H20 M11.5 19H20',
  paketim: 'M4 5h7v7H4z M13 5h7v7h-7z M4 14h7v6H4z M16.5 14.5v5 M14 17h5',
  yardim: 'M3 12h4l2.5-6 4 12 2.5-6h5',
  yenile: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9 M19.5 4.5V9H15',
  arti: 'M12 5v14 M5 12h14',
  ev: 'M4 11l8-7 8 7 M6 9.5V20h12V9.5 M10 20v-5h4v5',
  kapi: 'M6 3.5h12v17H6z M9.5 7h5v10h-5z',
  kazma: 'M5 9.5C8 4.5 15.5 4 20 8.5 M13 6.5L6 20',
  bayrak: 'M6.5 21V4 M6.5 5h11l-2.5 4 2.5 4h-11',
  sandik: 'M4 9.5C4 6.5 5 5.500 7 5.5h10c2 0 3 1 3 4V19H4z M4 11.5h16 M10.5 10v4h3v-4',
  olum: 'M6.5 6.5l11 11 M17.5 6.5l-11 11',
  harita: 'M3.5 6l5.5-2 6 2 5.5-2v14l-5.5 2-6-2-5.5 2z M9 4v14 M15 6v14',
  eksi: 'M5 12h14',
  hedef: 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12z M12 2.5V6 M12 18v3.5 M2.5 12H6 M18 12h3.5',
  oyun: 'M7 8h10a4 4 0 0 1 4 4l.6 4a2.6 2.6 0 0 1-4.6 1.8L15.5 16h-7L7 17.8A2.6 2.6 0 0 1 2.4 16L3 12a4 4 0 0 1 4-4z M8 11v3 M6.5 12.5h3 M16 12.5v.1',
  ag: 'M3 4h7v6H3z M14 4h7v6h-7z M8.5 15h7v6h-7z M6.5 10v2.5h11V10 M12 12.5V15',
  ok: 'M4 12h15 M13 6l6 6-6 6',
  kisi: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M4.5 20c.6-4 3.5-6 7.5-6s6.9 2 7.5 6',
};
const NS = 'http://www.w3.org/2000/svg';

export function icon(name, size = 18) {
  const svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, class: 'ikon', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}
