/**
 * Achados AO – inline SVG icons (no emoji).
 * Usage: AchadosIcons.svg('key') or AchadosIcons.category(id)
 */
(function (global) {
  const ATTR =
    'class="icon-svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

  function path(d) {
    return '<svg ' + ATTR + '><path d="' + d + '"/></svg>';
  }

  function multi(inner) {
    return '<svg ' + ATTR + '>' + inner + '</svg>';
  }

  const ICONS = {
    // Categories
    bi: multi(
      '<rect x="3" y="5" width="18" height="14" rx="2"/>' +
        '<circle cx="9" cy="12" r="2.25"/>' +
        '<path d="M14 10h5M14 14h3"/>'
    ),
    passaporte: multi(
      '<path d="M6 4h9a3 3 0 0 1 3 3v13H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/>' +
        '<circle cx="12" cy="11" r="2"/>' +
        '<path d="M9 16h6"/>'
    ),
    carta: multi(
      '<circle cx="12" cy="12" r="8"/>' +
        '<circle cx="12" cy="12" r="2.5"/>' +
        '<path d="M12 4v2.5M12 17.5V20M4 12h2.5M17.5 12H20"/>'
    ),
    cartoes: multi(
      '<rect x="2" y="6" width="20" height="13" rx="2"/>' +
        '<path d="M2 10h20"/>' +
        '<path d="M6 15h4"/>'
    ),
    telemoveis: multi(
      '<rect x="7" y="2" width="10" height="20" rx="2"/>' +
        '<path d="M11 18h2"/>'
    ),
    chaves: multi(
      '<circle cx="8" cy="15" r="4"/>' +
        '<path d="M10.5 12.5L20 3M17 6l2.5 2.5"/>'
    ),
    malas: multi(
      '<rect x="3" y="8" width="18" height="12" rx="2"/>' +
        '<path d="M8 8V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>' +
        '<path d="M3 13h18"/>'
    ),
    docs: multi(
      '<path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/>' +
        '<path d="M14 3v5h5M9 13h6M9 17h4"/>'
    ),
    outros: multi(
      '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/>' +
        '<path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>'
    ),
    crianca: multi(
      '<circle cx="12" cy="8" r="3.5"/>' +
        '<path d="M6 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1"/>'
    ),
    pessoa: multi(
      '<circle cx="12" cy="8" r="3.5"/>' +
        '<path d="M5.5 20v-1.5A5.5 5.5 0 0 1 11 13h2a5.5 5.5 0 0 1 5.5 5.5V20"/>'
    ),

    // UI states
    empty: multi(
      '<path d="M4 8h16v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8z"/>' +
        '<path d="M4 8l2-4h12l2 4"/>' +
        '<path d="M10 13h4"/>'
    ),
    check: multi(
      '<circle cx="12" cy="12" r="9"/>' +
        '<path d="M8 12.5l2.5 2.5L16 9.5"/>'
    ),
    pin: multi(
      '<path d="M12 21s7-5.2 7-11a7 7 0 1 0-14 0c0 5.8 7 11 7 11z"/>' +
        '<circle cx="12" cy="10" r="2.5"/>'
    ),
    search: multi(
      '<circle cx="11" cy="11" r="6.5"/>' +
        '<path d="M16.5 16.5L21 21"/>'
    ),

    // Admin nav
    package: multi(
      '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/>' +
        '<path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>'
    ),
    clipboard: multi(
      '<rect x="6" y="4" width="12" height="17" rx="2"/>' +
        '<path d="M9 4V3h6v1"/>' +
        '<path d="M9 10h6M9 14h6M9 18h4"/>'
    ),
    partners: multi(
      '<circle cx="8" cy="9" r="2.5"/>' +
        '<circle cx="16" cy="9" r="2.5"/>' +
        '<path d="M3.5 18v-1A3.5 3.5 0 0 1 7 13.5h2"/>' +
        '<path d="M20.5 18v-1A3.5 3.5 0 0 0 17 13.5h-2"/>' +
        '<path d="M10 16.5h4"/>'
    ),
    star: multi(
      '<path d="M12 3.5l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.2 7.2 18.4l.9-5.4-3.9-3.8 5.4-.8L12 3.5z"/>'
    ),
    heart: multi(
      '<path d="M12 20s-7-4.4-7-9.2A3.8 3.8 0 0 1 12 8.2 3.8 3.8 0 0 1 19 10.8C19 15.6 12 20 12 20z"/>'
    ),

    // PWA share mock
    chat: multi(
      '<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-4 3v-3H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/>'
    ),
    mail: multi(
      '<rect x="3" y="6" width="18" height="12" rx="2"/>' +
        '<path d="M3 8l9 6 9-6"/>'
    ),
    share: multi(
      '<circle cx="18" cy="5" r="2.5"/>' +
        '<circle cx="6" cy="12" r="2.5"/>' +
        '<circle cx="18" cy="19" r="2.5"/>' +
        '<path d="M8.3 13.2l7.4 4.1M15.7 6.7l-7.4 4.1"/>'
    ),
    calendar: multi(
      '<rect x="3" y="5" width="18" height="16" rx="2"/>' +
        '<path d="M3 10h18M8 3v4M16 3v4"/>'
    ),
    building: multi(
      '<path d="M4 21V7l8-4 8 4v14"/>' +
        '<path d="M9 21v-6h6v6M9 10h.01M15 10h.01M9 14h.01M15 14h.01"/>'
    ),
    tag: multi(
      '<path d="M20.5 13.5L12 22l-9-9V4h9l8.5 9.5z"/>' +
        '<circle cx="7.5" cy="8.5" r="1.5"/>'
    )
  };

  const CATEGORY_KEYS = {
    bi: 'bi',
    passaporte: 'passaporte',
    carta: 'carta',
    cartoes: 'cartoes',
    telemoveis: 'telemoveis',
    chaves: 'chaves',
    malas: 'malas',
    docs: 'docs',
    outros: 'outros',
    crianca: 'crianca',
    pessoa: 'pessoa'
  };

  function svg(name) {
    return ICONS[name] || ICONS.outros;
  }

  function category(id) {
    return svg(CATEGORY_KEYS[id] || 'outros');
  }

  global.AchadosIcons = {
    svg: svg,
    category: category,
    keys: Object.keys(ICONS)
  };

  function hydrate() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('[data-icon]').forEach(function (el) {
      if (el.getAttribute('data-hydrated') === '1') return;
      el.innerHTML = svg(el.getAttribute('data-icon'));
      el.setAttribute('data-hydrated', '1');
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', hydrate);
    } else {
      hydrate();
    }
  }
  global.AchadosIcons.hydrate = hydrate;
})(typeof window !== 'undefined' ? window : globalThis);
