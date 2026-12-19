// 只音 · 手绘 SVG 图标库（24×24，stroke 跟随 currentColor）
const P = {
  home: '<path d="M3.5 10.6 12 3.8l8.5 6.8v8.2a1.7 1.7 0 0 1-1.7 1.7H5.2a1.7 1.7 0 0 1-1.7-1.7Z"/><path d="M9.2 20.5v-6.3h5.6v6.3"/>',
  list: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.3 9.2h7.4M8.3 12.7h7.4M8.3 16.2h4.2"/><circle cx="7.6" cy="9.2" r=".6" fill="currentColor" stroke="none"/>',
  mic: '<rect x="8.5" y="3" width="7" height="12" rx="3.5"/><path d="M5.5 11.4a6.5 6.5 0 0 0 13 0M12 17.9v3.1M8.7 21h6.6"/>',
  heart: '<path d="M12 20.2s-7.8-4.6-7.8-10.2A4.5 4.5 0 0 1 12 7.2a4.5 4.5 0 0 1 7.8 2.8c0 5.6-7.8 10.2-7.8 10.2Z"/>',
  heartFill: '<path d="M12 20.2s-7.8-4.6-7.8-10.2A4.5 4.5 0 0 1 12 7.2a4.5 4.5 0 0 1 7.8 2.8c0 5.6-7.8 10.2-7.8 10.2Z" fill="currentColor"/>',
  folder: '<path d="M3.4 7.5A2 2 0 0 1 5.4 5.5h4.1l2.1 2.4h6.9a2 2 0 0 1 2 2v7.7a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2Z"/><path d="M3.7 10.2h16.6"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9M4 12h3M11 12h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/><circle cx="9" cy="12" r="2"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.6 4.6"/>',
  play: '<path d="M8 5.6v12.8a1 1 0 0 0 1.5.86l10.1-6.4a1 1 0 0 0 0-1.72L9.5 4.74A1 1 0 0 0 8 5.6Z" fill="currentColor"/>',
  pause: '<rect x="6.2" y="4.6" width="4.2" height="14.8" rx="1.6" fill="currentColor"/><rect x="13.6" y="4.6" width="4.2" height="14.8" rx="1.6" fill="currentColor"/>',
  prev: '<path d="M6.3 5v14"/><path d="M19 6.2v11.6a1 1 0 0 1-1.55.83L8.7 12.83a1 1 0 0 1 0-1.66l8.75-5.8A1 1 0 0 1 19 6.2Z" fill="currentColor"/>',
  next: '<path d="M17.7 5v14"/><path d="M5 6.2v11.6a1 1 0 0 0 1.55.83l8.75-5.8a1 1 0 0 0 0-1.66L6.55 5.37A1 1 0 0 0 5 6.2Z" fill="currentColor"/>',
  shuffle: '<path d="M3.5 7h2.8c4.4 0 6.2 10 10.6 10h3.6M3.5 17h2.8c1.6 0 2.9-1.3 4-3M17.2 4.8 20.5 7l-3.3 2.2M17.2 14.8l3.3 2.2-3.3 2.2"/>',
  repeat: '<path d="M17.7 3.8 20.8 7l-3.1 3.2M4.2 11.3V9.4A2.4 2.4 0 0 1 6.6 7h13.8M6.3 20.2 3.2 17l3.1-3.2M19.8 12.7v1.9a2.4 2.4 0 0 1-2.4 2.4H3.6"/>',
  repeatOne: '<path d="M17.7 3.8 20.8 7l-3.1 3.2M4.2 11.3V9.4A2.4 2.4 0 0 1 6.6 7h13.8M6.3 20.2 3.2 17l3.1-3.2M19.8 12.7v1.9a2.4 2.4 0 0 1-2.4 2.4H3.6"/><path d="M10.1 9.8 12 8.8v6.1M9.8 14.9h4.4"/>',
  volume: '<path d="M4 9.5h3.3l4.2-3.6a.7.7 0 0 1 1.1.55v11.1a.7.7 0 0 1-1.1.55l-4.2-3.6H4Z"/><path d="M15.7 9.4a4 4 0 0 1 0 5.2M18.2 7a7.3 7.3 0 0 1 0 10"/>',
  mute: '<path d="M4 9.5h3.3l4.2-3.6a.7.7 0 0 1 1.1.55v11.1a.7.7 0 0 1-1.1.55l-4.2-3.6H4Z"/><path d="m16 9.5 4.5 5M20.5 9.5l-4.5 5"/>',
  more: '<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  bell: '<path d="M6 10a6 6 0 0 1 12 0c0 5 2 6.1 2 6.1H4S6 15 6 10ZM9.8 19.2a2.4 2.4 0 0 0 4.4 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  arrow: '<path d="M4.5 12h15M13.5 6l6 6-6 6"/>',
  arrowUpRight: '<path d="M7 17 17 7M8.5 7H17v8.5"/>',
  chevronRight: '<path d="m9.2 5.5 6.5 6.5-6.5 6.5"/>',
  chevronDown: '<path d="m6 9.2 6 6 6-6"/>',
  clock: '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.4V12l3 1.8"/>',
  download: '<path d="M12 3.8v11.4M7.6 11.2 12 15.6l4.4-4.4M4.5 19.7h15"/>',
  share: '<circle cx="6" cy="12" r="2.3"/><circle cx="17.4" cy="5.7" r="2.3"/><circle cx="17.4" cy="18.3" r="2.3"/><path d="m8 10.9 7.4-4M8 13.1l7.4 4"/>',
  lyrics: '<path d="M4.5 6.2h15v9.6h-8.1L7 19.4v-3.6H4.5ZM8 9.2h8M8 12.2h5.5"/>',
  spark: '<path d="M12 2.8c.6 5.3 3.8 8.5 9.2 9.2-5.4.7-8.6 3.9-9.2 9.2-.6-5.3-3.8-8.5-9.2-9.2 5.4-.7 8.6-3.9 9.2-9.2Z"/>',
  cloud: '<path d="M7.2 18.6h10a3.8 3.8 0 0 0 .6-7.55A5.8 5.8 0 0 0 6.8 10a4.3 4.3 0 0 0 .4 8.6Z"/><path d="M12 11.4v5.3M9.8 13.5 12 11.3l2.2 2.2"/>',
  upload: '<path d="M12 15.5V4.3M7.8 8.3 12 4.1l4.2 4.2M4.5 17.2v2.5h15v-2.5"/>',
  trash: '<path d="M4.5 6.8h15M9.2 6.8V4.4h5.6v2.4M6.8 6.8l.9 13h8.6l.9-13M10.1 10.5v5.8M13.9 10.5v5.8"/>',
  wafe: '<path d="M4 18.5V14M8.2 18.5v-7M12.4 18.5V8M16.6 18.5v-6M20.5 18.5V5.5"/>',
  check: '<path d="m4.8 12.5 4.6 4.5L19.4 6.8"/>',
  info: '<circle cx="12" cy="12" r="8.8"/><path d="M12 10.6v6M12 7.3v.3"/>',
  wave: '<path d="M3 12h2.2l1.6-4.8L9.4 19l2.3-11 2 8 1.5-4H21"/>',
  disc: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="2.2"/><path d="M12 3.4v4M12 16.6v4M3.4 12h4M16.6 12h4"/>',
  sun: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M18.7 5.3l-1.5 1.5M6.8 17.2l-1.5 1.5"/>',
  moon: '<path d="M19.7 14.6A8.5 8.5 0 0 1 9.4 4.3a8.6 8.6 0 1 0 10.3 10.3Z"/>',
  glass: '<path d="m5 5 14 14M5 19 19 5" opacity=".0"/><path d="M5 5h14l-7 8-7-8ZM12 13v5M8.3 19h7.4"/>',
  headphone: '<path d="M4.2 14v-2a7.8 7.8 0 0 1 15.6 0v2"/><rect x="3.5" y="12.6" width="4" height="6.6" rx="2"/><rect x="16.5" y="12.6" width="4" height="6.6" rx="2"/><path d="M19 19.2a3.4 3.4 0 0 1-3.4 2H13.5"/>',
  usb: '<rect x="6.6" y="4.5" width="10.8" height="16" rx="2.4"/><path d="M10 8h4M10 12h4M12 17.2h.1"/>',
  manage: '<path d="M5 6.6h14M5 12h14M5 17.4h14"/><circle cx="8.5" cy="6.6" r="1.9" fill="var(--white,#fff)"/><circle cx="15" cy="12" r="1.9" fill="var(--white,#fff)"/><circle cx="10" cy="17.4" r="1.9" fill="var(--white,#fff)"/>',
};

export function icon(name, cls = '') {
  const body = P[name] || P.info;
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function equalizer(cls = '') {
  return `<span class="eq ${cls}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>`;
}

export function logoMark(size = 40) {
  return `<span class="logo-mark" style="--logo-size:${size}px" aria-hidden="true">
    <svg viewBox="0 0 48 48" fill="none">
      <circle cx="24" cy="24" r="16.2" stroke="rgba(255,255,255,.55)" stroke-width="1.4"/>
      <circle cx="24" cy="24" r="10.2" stroke="rgba(255,255,255,.32)" stroke-width="1.1"/>
      <circle cx="24" cy="24" r="4.4" fill="#ffffff"/>
      <path d="M14.5 25.6c1.3-4 3.2-4 4.4 0s2.8 4 4.1 0 3-4.1 4.3 0 2.8 4 4.2 0" stroke="#ffffff" stroke-width="2.15" stroke-linecap="round"/>
    </svg>
  </span>`;
}
