/* Register Achados AO service worker + install-app UI. Safe on every page. */
(function () {
  function isStandalone() {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true
    );
  }

  function phoneMockHtml() {
    return (
      '<div class="iphone-mock" aria-hidden="true">' +
      '<div class="iphone-frame">' +
      '<div class="iphone-notch"></div>' +
      '<div class="iphone-screen">' +
      '<div class="iphone-status"><span>9:41</span><span>●●●</span></div>' +
      '<div class="iphone-page">' +
      '<div class="iphone-page-bar">achados.ao</div>' +
      '<div class="iphone-page-title">Achados <span>AO</span></div>' +
      '</div>' +
      '<div class="iphone-share-sheet">' +
      '<div class="sheet-label">Partilhar</div>' +
      '<div class="iphone-share-icons">' +
      (window.AchadosIcons
        ? '<span>' + AchadosIcons.svg('chat') + '</span><span>' + AchadosIcons.svg('mail') + '</span><span>' + AchadosIcons.svg('share') + '</span>'
        : '<span data-icon="chat"></span><span data-icon="mail"></span><span data-icon="share"></span>') +
      '</div>' +
      '<div class="iphone-share-row">' +
      '<span class="plus-icon">+</span>' +
      '<span>Adicionar ao Ecrã Principal</span>' +
      '</div>' +
      '</div>' +
      '<div class="iphone-home-bar"></div>' +
      '</div></div></div>'
    );
  }

  function appDisplayName() {
    var n = document.body && document.body.getAttribute('data-pwa-app');
    return (n && n.trim()) || 'Achados AO';
  }

  function installModalHtml() {
    var appName = appDisplayName();
    return (
      '<div id="installModal" class="modal-overlay" hidden aria-hidden="true">' +
      '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="installModalTitle">' +
      '<h2 id="installModalTitle" class="modal-title">Instalar ' + appName + '</h2>' +
      '<div class="modal-body">' +
      '<div class="install-modal-grid">' +
      phoneMockHtml() +
      '<div>' +
      '<p style="font-weight:700;margin-bottom:0.5rem;color:var(--color-gray-900);">iPhone / iPad (Safari)</p>' +
      '<ol class="install-steps" style="margin-bottom:1rem;">' +
      '<li><span class="step-num">1</span><span>Abra esta página no <strong>Safari</strong> (não no Chrome).</span></li>' +
      '<li><span class="step-num">2</span><span>Toque no botão <strong>Partilhar</strong> (quadrado com seta para cima) na barra inferior ou superior.</span></li>' +
      '<li><span class="step-num">3</span><span>Desça a lista e toque em <strong>Adicionar ao Ecrã Principal</strong>.</span></li>' +
      '<li><span class="step-num">4</span><span>Confirme em <strong>Adicionar</strong>. O ícone <strong>' + appName + '</strong> aparece no ecrã principal.</span></li>' +
      '</ol>' +
      '<div class="install-platform" style="margin-top:0;padding-top:0.75rem;">' +
      '<h3>Android (Chrome)</h3>' +
      '<p>Menu ⋮ → <strong>Instalar aplicação</strong> ou <strong>Adicionar ao ecrã principal</strong>.</p>' +
      '<h3>Computador (Chrome / Edge)</h3>' +
      '<p>Ícone de instalação na barra de endereço, ou Menu → <strong>Instalar ' + appName + '</strong>.</p>' +
      '</div>' +
      '<p class="install-note">Depois de instalada, a app actualiza sozinha quando o site é actualizado. Basta fechar e reabrir.</p>' +
      '</div></div></div>' +
      '<div class="modal-actions">' +
      '<button type="button" class="btn btn-primary" id="installModalClose">Fechar</button>' +
      '</div></div></div>'
    );
  }

  function ensureModal() {
    if (document.getElementById('installModal')) return;
    document.body.insertAdjacentHTML('beforeend', installModalHtml());
    var modal = document.getElementById('installModal');
    var closeBtn = document.getElementById('installModalClose');
    function close() {
      modal.hidden = true;
      modal.setAttribute('aria-hidden', 'true');
    }
    closeBtn.addEventListener('click', close);
    modal.addEventListener('click', function (e) {
      if (e.target === modal) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !modal.hidden) close();
    });
  }

  function openModal() {
    ensureModal();
    var modal = document.getElementById('installModal');
    modal.hidden = false;
    modal.setAttribute('aria-hidden', 'false');
    var btn = document.getElementById('installModalClose');
    if (btn) btn.focus();
  }

  function wireInstallTriggers() {
    document.querySelectorAll('[data-install-app]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.preventDefault();
        if (tryNativeInstall()) return;
        openModal();
        var nav = document.getElementById('mainNav');
        if (nav) nav.classList.remove('open');
      });
    });
  }

  function hideIfStandalone() {
    if (!isStandalone()) return;
    document.body.classList.add('is-standalone');
    // Hide install CTAs when already running as installed app
    document.querySelectorAll('[data-install-app], .admin-install-login').forEach(function (el) {
      el.hidden = true;
      el.style.display = 'none';
    });
  }

  // Chrome/Edge: capture native install prompt when available (esp. admin PWA)
  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    document.body.classList.add('can-native-install');
  });
  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    document.body.classList.remove('can-native-install');
    document.querySelectorAll('[data-install-app], .admin-install-login').forEach(function (el) {
      el.hidden = true;
      el.style.display = 'none';
    });
  });

  function tryNativeInstall() {
    if (!deferredPrompt) return false;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.finally(function () {
      deferredPrompt = null;
    });
    return true;
  }

  // Service worker
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker
        .register('./sw.js', { scope: './' })
        .then(function (reg) {
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          reg.addEventListener('updatefound', function () {
            var nw = reg.installing;
            if (!nw) return;
            nw.addEventListener('statechange', function () {
              /* next navigation picks up new SW */
            });
          });
        })
        .catch(function () {
          /* progressive enhancement */
        });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      hideIfStandalone();
      wireInstallTriggers();
    });
  } else {
    hideIfStandalone();
    wireInstallTriggers();
  }
})();
