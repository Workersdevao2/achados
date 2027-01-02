/**
 * Achados AO – Public site logic (Phase 1)
 * Talks only to the Worker. No secrets here.
 */

const API_BASE = window.ACHADOS_API_BASE || 'https://achados-api.dioboss15.workers.dev';

/** Categories with masked name/number + ownership challenge (matches Worker) */
const CHALLENGE_CATEGORIES = ['bi', 'passaporte', 'carta', 'cartoes', 'docs'];

/** Categories that show the Modelo field (register + search filter) */
const MODELO_CATEGORIES = ['telemoveis'];

/** Per-category labels for registration + challenge UI */
const DOC_LABELS = {
  bi: {
    title: 'Encontrei um Bilhete de Identidade',
    intro: 'Registe o nome e a data de nascimento do BI nos campos privados. A pesquisa pública mostra só uma versão mascarada; o titular confirma ao completar os dados.',
    descDefault: 'Bilhete de Identidade',
    descPlaceholder: 'Ex: Bilhete de Identidade',
    nameLabel: 'Nome completo no BI *',
    numberLabel: 'Data de nascimento no documento *',
    numberPartial: 'Data de nascimento (parcial)',
    namePlaceholder: 'Ex: Mateus António Kilande',
    numberPlaceholder: '',
    challengeHint: 'Complete o nome e a data de nascimento exactamente como no documento.'
  },
  passaporte: {
    title: 'Encontrei um Passaporte',
    intro: 'Registe o nome e a data de nascimento do passaporte nos campos privados. A pesquisa pública mostra só uma versão mascarada; o titular confirma ao completar os dados.',
    descDefault: 'Passaporte',
    descPlaceholder: 'Ex: Passaporte',
    nameLabel: 'Nome completo no passaporte *',
    numberLabel: 'Data de nascimento no documento *',
    numberPartial: 'Data de nascimento (parcial)',
    namePlaceholder: 'Ex: Mateus António Kilande',
    numberPlaceholder: '',
    challengeHint: 'Complete o nome e a data de nascimento exactamente como no documento.'
  },
  carta: {
    title: 'Encontrei uma Carta de condução',
    intro: 'Registe o nome e a data de nascimento da carta nos campos privados. A pesquisa pública mostra só uma versão mascarada; o titular confirma ao completar os dados.',
    descDefault: 'Carta de condução',
    descPlaceholder: 'Ex: Carta de condução',
    nameLabel: 'Nome completo na carta de condução *',
    numberLabel: 'Data de nascimento no documento *',
    numberPartial: 'Data de nascimento (parcial)',
    namePlaceholder: 'Ex: Mateus António Kilande',
    numberPlaceholder: '',
    challengeHint: 'Complete o nome e a data de nascimento exactamente como no documento.'
  },
  cartoes: {
    title: 'Encontrei um cartão bancário',
    intro: 'Registe o nome e a data de nascimento nos campos privados. A pesquisa pública mostra só uma versão mascarada; o titular confirma ao completar os dados.',
    descDefault: 'Cartão bancário',
    descPlaceholder: 'Ex: Cartão bancário / carteira',
    nameLabel: 'Nome no cartão *',
    numberLabel: 'Data de nascimento no documento *',
    numberPartial: 'Data de nascimento (parcial)',
    namePlaceholder: 'Ex: Mateus António Kilande',
    numberPlaceholder: '',
    challengeHint: 'Complete o nome e a data de nascimento exactamente como no documento.'
  },
  docs: {
    title: 'Encontrei um documento académico / profissional',
    intro: 'Registe o nome e a data de nascimento nos campos privados. A pesquisa pública mostra só uma versão mascarada; o titular confirma ao completar os dados.',
    descDefault: 'Documento académico / profissional',
    descPlaceholder: 'Ex: Diploma, certificado, cédula profissional…',
    nameLabel: 'Nome no documento *',
    numberLabel: 'Data de nascimento no documento *',
    numberPartial: 'Data de nascimento (parcial)',
    namePlaceholder: 'Ex: Mateus António Kilande',
    numberPlaceholder: '',
    challengeHint: 'Complete o nome e a data de nascimento exactamente como no documento.'
  }
};

function isChallengeCategory(cat) {
  return CHALLENGE_CATEGORIES.includes(cat);
}

function docLabels(cat) {
  return DOC_LABELS[cat] || DOC_LABELS.bi;
}

// Fallback demo catalog when Worker is not yet deployed
const DEMO_CATALOG = {
  categories: [
    { id: 'bi', name: 'Bilhete de Identidade e documentos pessoais', icon: 'bi' },
    { id: 'passaporte', name: 'Passaporte', icon: 'passaporte' },
    { id: 'carta', name: 'Carta de condução', icon: 'carta' },
    { id: 'cartoes', name: 'Cartões bancários e carteiras', icon: 'cartoes' },
    { id: 'telemoveis', name: 'Telemóveis e electrónicos', icon: 'telemoveis' },
    { id: 'chaves', name: 'Chaves', icon: 'chaves' },
    { id: 'malas', name: 'Malas e mochilas', icon: 'malas' },
    { id: 'docs', name: 'Documentos académicos / profissionais', icon: 'docs' },
    { id: 'outros', name: 'Bens diversos e outros', icon: 'outros' },
    { id: 'crianca', name: 'Criança perdida', icon: 'crianca' },
    { id: 'pessoa', name: 'Pessoa perdida (adulto)', icon: 'pessoa' }
  ],
  partners: []
};

/** Map by category id only. Never print the icon field as text (avoids "bi" / "passaporte" in the UI). */
function categoryIcon(c) {
  const id =
    (c && c.id) ||
    (c && typeof c.icon === 'string' && /^[a-z_]+$/.test(c.icon) ? c.icon : '') ||
    'outros';
  if (window.AchadosIcons) {
    return AchadosIcons.category(id);
  }
  // Fallback if icons.js did not load
  const A =
    'class="icon-svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  return (
    '<svg ' +
    A +
    '><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>'
  );
}

function uiIcon(name) {
  if (window.AchadosIcons) return AchadosIcons.svg(name);
  return '';
}

async function fetchCatalog() {
  try {
    const res = await fetch(`${API_BASE}/catalog`, { credentials: 'omit' });
    if (!res.ok) throw new Error('Catalog fetch failed');
    return await res.json();
  } catch (e) {
    console.warn('Using demo catalog (Worker not reachable)', e);
    return DEMO_CATALOG;
  }
}

function statusBadge(status) {
  const map = {
    'Entrega pendente': 'badge-pendente',
    'Sem posto parceiro': 'badge-sem-posto',
    'Ainda com o encontrador': 'badge-com-finder',
    'Recebido no posto': 'badge-recebido',
    'Em validação': 'badge-validacao',
    'Devolvido': 'badge-devolvido',
    'Encerrado': 'badge-encerrado'
  };
  const cls = map[status] || 'badge-pendente';
  return `<span class="badge ${cls}">${status}</span>`;
}

/** Digits only; Angola numbers often start with 9. Returns null if too short. */
function phoneDigits(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  return d.length >= 8 ? d : null;
}

function waMeLink(raw) {
  const d = phoneDigits(raw);
  if (!d) return null;
  // Prefer full international form for Angola if local 9-digit mobile
  const intl = d.length === 9 && d.startsWith('9') ? '244' + d : d;
  return `https://wa.me/${intl}`;
}

/** Public contact line — finder phone is never shown publicly (owner rule). */
function contactLineHtml(it) {
  // Intentionally empty: finder_contact / holder_contact are admin-only.
  return '';
}

/** Normalize province/municipio for matching free-text partner fields */
function normGeo(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function geoProvinces() {
  return (window.ACHADOS_GEO && window.ACHADOS_GEO.provinces) || [
    'Bengo', 'Benguela', 'Bié', 'Cabinda', 'Cuando', 'Cubango',
    'Cuanza Norte', 'Cuanza Sul', 'Cunene', 'Huambo', 'Huíla',
    'Icolo e Bengo', 'Luanda', 'Lunda Norte', 'Lunda Sul', 'Malanje',
    'Moxico', 'Moxico Leste', 'Namibe', 'Uíge', 'Zaire'
  ];
}

function geoMunicipalities(province) {
  const map = (window.ACHADOS_GEO && window.ACHADOS_GEO.municipalities) || {};
  return map[province] || [];
}

/**
 * Build province options: official list + any extra provinces found on partners.
 * Prefer exact official spelling when a partner value matches normGeo.
 */
function provinceOptionsFromPartners(partners) {
  const official = geoProvinces();
  const byNorm = new Map();
  official.forEach((p) => byNorm.set(normGeo(p), p));
  (partners || []).forEach((p) => {
    const raw = (p.provincia || '').trim();
    if (!raw) return;
    const n = normGeo(raw);
    if (!byNorm.has(n)) byNorm.set(n, raw);
  });
  // Official order first, then extras sorted
  const extras = [...byNorm.values()].filter((p) => !official.includes(p)).sort((a, b) => a.localeCompare(b, 'pt'));
  return [...official, ...extras];
}

function municipalitiesForProvince(province, partners) {
  const official = geoMunicipalities(province);
  const byNorm = new Map();
  official.forEach((m) => byNorm.set(normGeo(m), m));
  const pn = normGeo(province);
  (partners || []).forEach((p) => {
    if (normGeo(p.provincia) !== pn) return;
    const raw = (p.municipio || '').trim();
    if (!raw) return;
    const n = normGeo(raw);
    if (!byNorm.has(n)) byNorm.set(n, raw);
  });
  const extras = [...byNorm.values()].filter((m) => !official.includes(m)).sort((a, b) => a.localeCompare(b, 'pt'));
  return [...official, ...extras];
}

function filterPartners(partners, province, municipio) {
  const list = partners || [];
  if (!province) return list;
  const pn = normGeo(province);
  let out = list.filter((p) => normGeo(p.provincia) === pn || (!p.provincia && pn === 'luanda'));
  if (municipio && municipio !== '__all__') {
    const mn = normGeo(municipio);
    out = out.filter((p) => normGeo(p.municipio) === mn);
  }
  return out;
}

function partnerCardHtml(p) {
  return `
    <div class="card">
      <strong>${escapeHtml(p.name)}</strong>
      <p style="font-size:0.9rem;color:var(--color-gray-700);margin-top:0.35rem;">
        ${escapeHtml(p.address || '')}<br />
        ${escapeHtml(p.municipio || '')}${p.provincia ? ', ' + escapeHtml(p.provincia) : ''}
      </p>
      <p style="font-size:0.8rem;color:var(--color-gray-500);margin-top:0.4rem;text-transform:capitalize;">
        ${escapeHtml(p.type || 'parceiro')}
      </p>
    </div>`;
}

const AchadosPublic = {
  async renderHomeCategories() {
    const grid = document.getElementById('categoryGrid');
    if (!grid) return;
    const catalog = await fetchCatalog();
    grid.innerHTML = catalog.categories.map(c => `
      <a href="pesquisar.html?category=${encodeURIComponent(c.id)}" class="card-category">
        <span class="icon">${categoryIcon(c)}</span>
        <span>${c.name}</span>
      </a>
    `).join('');
  },

  async initFoundForm() {
    const catalog = await fetchCatalog();
    const catSelect = document.getElementById('category');
    const partnerSelect = document.getElementById('partner_id');

    catalog.categories.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name;
      catSelect.appendChild(opt);
    });

    if (partnerSelect) {
      this._initPartnerCascade(catalog.partners || []);
    }

    // Default date = today
    const dateInput = document.getElementById('found_date_approx');
    if (dateInput) dateInput.valueAsDate = new Date();

    // Toggle people / BI vs object fields and copy
    const peopleBlock = document.getElementById('peopleFields');
    const biBlock = document.getElementById('biFields');
    const objectOnly = document.getElementById('objectOnlyFields');
    const pageTitle = document.getElementById('foundPageTitle');
    const pageIntro = document.getElementById('foundPageIntro');
    const descInput = document.getElementById('description_public');
    const descHint = document.getElementById('descriptionHint');
    const partnerHint = document.getElementById('partnerHint');
    const photoHint = document.getElementById('photoHint');
    const vqHint = document.getElementById('vqHint');
    const vq1 = document.getElementById('vq1');
    const vq2 = document.getElementById('vq2');
    const vq3 = document.getElementById('vq3');

    const COPY = {
      object: {
        title: 'Encontrei um objecto',
        intro: 'Registe apenas o necessário. Nunca coloque números de documentos, nomes completos ou fotografias legíveis de BI/cartões.',
        descPlaceholder: 'Ex: Carteira preta, Mochila azul, Telemóvel preto com capa vermelha...',
        descHint: 'Não escreva números de documentos, nomes ou dados sensíveis.',
        partnerHint: 'Se escolher um posto, entregue o objecto físico lá e mostre o código de registo.',
        photoHint: 'Apenas fotos genéricas (ex: mochila azul). Nunca documentos legíveis.',
        photoLabel: 'Fotografia do objecto (opcional)',
        vqHint: 'Até 3 perguntas que só o verdadeiro dono deve saber. Aparecem só quando alguém reclama o item.',
        vq1: 'Ex: Qual a cor da capa?',
        vq2: 'Ex: Últimos 4 dígitos do número?',
        vq3: 'Ex: O que estava dentro?',
        situationLegend: '3. Situação actual do objecto *',
        sitWithMe: 'Ainda está comigo',
        sitPublic: 'Já deixei (ou vou deixar) num local público',
        sitPartner: 'Já entreguei (ou vou entregar) num posto parceiro',
        situationHint: 'Prefira locais públicos (farmácia 24h, loja, escola, esquadra parceira…). Evite ficar com o objecto.',
        deliveryLegend: '4. Onde vai entregar / já entregou',
        receivedByLabel: 'Quem recebeu (nome da pessoa)',
        holderContactLabel: 'Telefone de quem guarda o objecto *',
        holderContactHint: 'Contacto da pessoa no local (só a equipa Achados AO vê; não é público).'
      },
      bi: {
        title: 'Encontrei um Bilhete de Identidade',
        intro: 'Registe o nome e a data de nascimento do BI nos campos privados. A pesquisa pública mostra só uma versão mascarada; o titular confirma ao completar os dados.',
        descPlaceholder: 'Ex: Bilhete de Identidade',
        descHint: 'Descrição genérica apenas (ex.: Bilhete de Identidade). Nome e data de nascimento vão nos campos privados acima.',
        partnerHint: 'Se escolher um posto, entregue o documento físico lá e mostre o código de registo.',
        photoHint: 'Se enviar foto, aproxime a câmara até o documento inteiro preencher a imagem (sem espaços grandes à volta). Fotos de longe falham o recorte público do rosto e podem mostrar o cartão completo. A equipa Achados AO continua a ver a foto original completa.',
        photoLabel: 'Fotografia (opcional)',
        vqHint: 'Visíveis na reclamação para o titular responder. Evite dados que identifiquem demais o documento.',
        vq1: 'Ex: Cor da capa do BI?',
        vq2: 'Ex: Outro detalhe só o dono sabe?',
        vq3: 'Ex: Em que ano foi emitido?',
        situationLegend: '3. Situação actual do documento *',
        sitWithMe: 'Ainda está comigo',
        sitPublic: 'Já deixei (ou vou deixar) num local público',
        sitPartner: 'Já entreguei (ou vou entregar) num posto parceiro',
        situationHint: 'Prefira um posto parceiro ou local público seguro. Evite ficar com o documento.',
        deliveryLegend: '4. Onde vai entregar / já entregou',
        receivedByLabel: 'Quem recebeu (nome da pessoa)',
        holderContactLabel: 'Telefone de quem guarda o documento *',
        holderContactHint: 'Contacto da pessoa no local (só a equipa Achados AO vê; não é público).'
      },
      people: {
        title: 'Encontrei uma pessoa / criança',
        intro: 'Registe só o essencial. Dados sensíveis ficam privados; a pesquisa mostra informação limitada.',
        descPlaceholder: 'Ex: Rapaz ~6 anos, camisola vermelha, calções azuis, cabelo curto...',
        descHint: 'Descreva aspeto e roupa. Não escreva nomes completos nem contactos aqui.',
        partnerHint: 'Local onde a pessoa / criança deve ser encaminhada ou entregue.',
        photoHint: 'Evite rostos identificáveis quando possível. Preferir descrição por escrito.',
        photoLabel: 'Fotografia (opcional)',
        vqHint: 'Até 3 perguntas opcionais que só a família deve saber. Aparecem só quando alguém reclama o item.',
        vq1: 'Ex: Que roupa vestia?',
        vq2: 'Ex: Nome de um familiar próximo?',
        vq3: 'Ex: Tem algum sinal particular?',
        situationLegend: '3. Situação actual *',
        sitWithMe: 'Ainda está comigo / sob a minha guarda',
        sitPublic: 'Está (ou vai ficar) num local público / instituição',
        sitPartner: 'Já foi (ou vai ser) entregue num posto parceiro',
        situationHint: 'Prefira um posto parceiro (esquadra, hospital…). Só use local público / instituição se for seguro e houver alguém responsável.',
        deliveryLegend: '4. Onde está / para onde vai',
        receivedByLabel: 'Quem ficou responsável no local',
        holderContactLabel: 'Telefone de quem está a cuidar / guardar *',
        holderContactHint: 'Contacto de quem está com a pessoa / criança (só a equipa Achados AO vê; não é público).'
      }
    };

    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    const toggleCategoryFields = () => {
      const isPeople = catSelect.value === 'crianca' || catSelect.value === 'pessoa';
      const isDoc = isChallengeCategory(catSelect.value);
      const labels = isDoc ? docLabels(catSelect.value) : null;
      const c = isPeople ? COPY.people : (isDoc ? COPY.bi : COPY.object);

      if (peopleBlock) peopleBlock.style.display = isPeople ? 'block' : 'none';
      if (biBlock) biBlock.style.display = isDoc ? 'block' : 'none';
      const showModelo = MODELO_CATEGORIES.includes(catSelect.value);
      if (objectOnly) {
        objectOnly.style.display = showModelo ? 'block' : 'none';
        if (!showModelo) {
          const modeloInp = document.getElementById('modelo');
          if (modeloInp) modeloInp.value = '';
        }
      }

      if (pageTitle) pageTitle.textContent = labels ? labels.title : c.title;
      if (pageIntro) pageIntro.textContent = labels ? labels.intro : c.intro;
      if (descInput) descInput.placeholder = labels ? labels.descPlaceholder : c.descPlaceholder;
      if (descHint) descHint.textContent = c.descHint;
      if (partnerHint) partnerHint.textContent = c.partnerHint;
      if (photoHint) photoHint.textContent = c.photoHint;
      if (vqHint) vqHint.textContent = isDoc
        ? 'Visíveis na reclamação para o titular responder. Evite dados que identifiquem demais o documento.'
        : c.vqHint;
      if (vq1) vq1.placeholder = c.vq1;
      if (vq2) vq2.placeholder = c.vq2;
      if (vq3) vq3.placeholder = c.vq3;

      setText('photoLabel', c.photoLabel);
      setText('situationLegend', c.situationLegend);
      setText('sitLabelWithMe', c.sitWithMe);
      setText('sitLabelPublic', c.sitPublic);
      setText('sitLabelPartner', c.sitPartner);
      setText('situationHint', c.situationHint);
      setText('deliveryLegend', c.deliveryLegend);
      setText('receivedByLabel', c.receivedByLabel);
      setText('holderContactLabel', c.holderContactLabel);
      setText('holderContactHint', c.holderContactHint);

      // Dynamic private-field labels for document categories
      if (isDoc && labels) {
        const nameLab = document.querySelector('label[for="bi_full_name"]');
        const numLab = document.querySelector('label[for="bi_dob"]');
        const nameInp = document.getElementById('bi_full_name');
        if (nameLab) nameLab.textContent = labels.nameLabel;
        if (numLab) numLab.textContent = labels.numberLabel;
        if (nameInp) nameInp.placeholder = labels.namePlaceholder;
      }

      // Default public description for document categories
      if (isDoc && labels && descInput && !descInput.value.trim()) {
        descInput.value = labels.descDefault;
      }
    };
    catSelect.addEventListener('change', toggleCategoryFields);
    toggleCategoryFields();

    // Situation / delivery mode UI
    const deliverySection = document.getElementById('deliverySection');
    const partnerFields = document.getElementById('partnerFields');
    const publicPlaceFields = document.getElementById('publicPlaceFields');

    const updateDeliveryUI = () => {
      const sit = document.querySelector('input[name="situation"]:checked')?.value || 'with_finder';
      if (deliverySection) deliverySection.style.display = sit === 'with_finder' ? 'none' : 'block';
      if (partnerFields) partnerFields.style.display = sit === 'partner' ? 'block' : 'none';
      if (publicPlaceFields) publicPlaceFields.style.display = sit === 'public' ? 'block' : 'none';
    };
    document.querySelectorAll('input[name="situation"]').forEach((el) => {
      el.addEventListener('change', updateDeliveryUI);
    });
    updateDeliveryUI();

    async function uploadImage(file) {
      if (!file) return null;
      if (file.size > 5 * 1024 * 1024) throw new Error('A fotografia deve ter menos de 5 MB.');
      if (!file.type.startsWith('image/')) throw new Error('Apenas imagens são permitidas.');

      const signRes = await fetch(`${API_BASE}/cloudinary/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const signData = await signRes.json().catch(() => ({}));
      if (!signRes.ok || !signData.ok || !signData.signature) {
        throw new Error(signData.error || 'Não foi possível autorizar o upload da fotografia.');
      }

      const fd = new FormData();
      fd.append('file', file);
      fd.append('api_key', signData.api_key);
      fd.append('timestamp', String(signData.timestamp));
      fd.append('signature', signData.signature);
      fd.append('folder', signData.folder);

      const cloudName = signData.cloud_name || 'cbr4gsjm';
      const upRes = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
        method: 'POST',
        body: fd
      });
      if (!upRes.ok) {
        const errBody = await upRes.json().catch(() => ({}));
        throw new Error(errBody.error?.message || 'Falha no upload da fotografia');
      }
      const upData = await upRes.json();
      if (!upData.secure_url) throw new Error('Resposta inválida do serviço de imagens');
      return upData.secure_url;
    }

    const form = document.getElementById('foundForm');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('submitBtn');
      const msg = document.getElementById('formMessage');
      btn.disabled = true;
      btn.textContent = 'A registar...';
      msg.innerHTML = '';

      const validation_questions = [1, 2, 3]
        .map((n) => (document.getElementById('vq' + n)?.value || '').trim())
        .filter(Boolean)
        .slice(0, 3);

      const isPeople = form.category.value === 'crianca' || form.category.value === 'pessoa';
      const isDoc = isChallengeCategory(form.category.value);
      let private_data = null;
      if (isPeople) {
        private_data = {
          first_name: (document.getElementById('pd_first_name')?.value || '').trim(),
          last_name: (document.getElementById('pd_last_name')?.value || '').trim(),
          nickname: (document.getElementById('pd_nickname')?.value || '').trim(),
          approx_age: (document.getElementById('pd_approx_age')?.value || '').trim(),
          father_contact: (document.getElementById('pd_father_contact')?.value || '').trim(),
          notes: (document.getElementById('pd_notes')?.value || '').trim()
        };
      } else if (isDoc) {
        private_data = {
          full_name: (document.getElementById('bi_full_name')?.value || '').trim(),
          date_of_birth: (document.getElementById('bi_dob')?.value || '').trim()
        };
      }

      const situation = document.querySelector('input[name="situation"]:checked')?.value || 'with_finder';
      const partnerId = (form.partner_id?.value || '').trim() || null;
      const publicPlaceName = (document.getElementById('public_place_name')?.value || '').trim();
      const publicPlaceAddress = (document.getElementById('public_place_address')?.value || '').trim();
      const receivedBy = (document.getElementById('received_by')?.value || '').trim();
      const holderContact = (document.getElementById('holder_contact')?.value || '').trim();
      const finderWhatsapp = (document.getElementById('finder_whatsapp')?.value || '').trim();

      // Build human-readable deixei from situation + optional details
      let deixei = '';
      if (situation === 'with_finder') {
        deixei = 'Ainda está comigo';
      } else if (situation === 'public') {
        const parts = ['Local público'];
        if (publicPlaceName) parts.push(publicPlaceName);
        if (publicPlaceAddress) parts.push(publicPlaceAddress);
        if (receivedBy) parts.push('Recebido por: ' + receivedBy);
        deixei = parts.join(' · ');
      } else if (situation === 'partner') {
        deixei = partnerId ? 'Posto parceiro seleccionado' : 'Entrega em posto parceiro';
      }

      const payload = {
        type: 'found',
        category: form.category.value,
        description_public: form.description_public.value.trim(),
        zone: form.zone.value.trim(),
        municipio: form.municipio.value.trim(),
        modelo: (form.modelo?.value || '').trim(),
        deixei,
        provincia: form.provincia.value.trim() || 'Luanda',
        found_date_approx: form.found_date_approx.value,
        partner_id: situation === 'partner' ? partnerId : null,
        delivery_mode: situation,
        public_place_name: situation === 'public' ? publicPlaceName : '',
        public_place_address: situation === 'public' ? publicPlaceAddress : '',
        received_by: situation === 'public' ? receivedBy : '',
        finder_contact: form.finder_contact.value.trim(),
        finder_whatsapp: finderWhatsapp,
        holder_contact: situation === 'public' ? holderContact : '',
        validation_questions,
        private_data
      };

      // Basic client validation: partner no longer required
      if (!payload.category || !payload.description_public || !payload.zone || !payload.finder_contact) {
        msg.innerHTML = `<div class="alert alert-danger">Preencha todos os campos obrigatórios.</div>`;
        btn.disabled = false;
        btn.textContent = 'Registar achado';
        return;
      }
      if (situation === 'public' && !holderContact) {
        msg.innerHTML = `<div class="alert alert-danger">Indique o telefone de quem guarda o objecto no local público.</div>`;
        btn.disabled = false;
        btn.textContent = 'Registar achado';
        return;
      }
      if (isPeople && !private_data.first_name && !private_data.nickname) {
        msg.innerHTML = `<div class="alert alert-danger">Indique pelo menos o primeiro nome ou a alcunha.</div>`;
        btn.disabled = false;
        btn.textContent = 'Registar achado';
        return;
      }
      if (isDoc && (!private_data.full_name || private_data.full_name.length < 3)) {
        msg.innerHTML = `<div class="alert alert-danger">Indique o nome completo que aparece no documento.</div>`;
        btn.disabled = false;
        btn.textContent = 'Registar achado';
        return;
      }
      if (isDoc && !/^\d{4}-\d{2}-\d{2}$/.test(private_data.date_of_birth || '')) {
        msg.innerHTML = `<div class="alert alert-danger">Indique a data de nascimento que aparece no documento.</div>`;
        btn.disabled = false;
        btn.textContent = 'Registar achado';
        return;
      }

      try {
        const photo_urls = [];
        const objectFile = document.getElementById('photo')?.files?.[0];
        if (objectFile) {
          const url = await uploadImage(objectFile);
          if (url) photo_urls.push(url);
        }
        const facadeFile = document.getElementById('facade_photo')?.files?.[0];
        if (facadeFile && situation === 'public') {
          const url = await uploadImage(facadeFile);
          if (url) photo_urls.push(url);
        }

        payload.photo_urls = photo_urls;
        try {
          const us = sessionStorage.getItem('achados_user_session');
          if (us) payload.session = us;
        } catch (_) { /* ignore */ }

        const res = await fetch(`${API_BASE}/submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Erro ao registar');
        }

        // Success UI
        document.getElementById('formContainer').style.display = 'none';
        document.getElementById('successContainer').style.display = 'block';
        document.getElementById('publicCode').textContent = data.public_code;

        const statusEl = document.getElementById('successStatus');
        const hintEl = document.getElementById('successHint');
        if (statusEl) statusEl.textContent = data.status || '-';
        if (hintEl) {
          if (data.status === 'Entrega pendente') {
            hintEl.textContent = 'Guarde este código. Entregue o objecto físico no posto escolhido e mostre o código.';
          } else if (data.status === 'Sem posto parceiro') {
            hintEl.textContent = 'Guarde este código. O objecto ficou num local público. A equipa / dono poderá usar estes detalhes.';
          } else {
            hintEl.textContent = 'Guarde este código. Quando deixar o objecto num local público ou posto, actualize a situação se possível.';
          }
        }
      } catch (err) {
        console.error(err);
        msg.innerHTML = `<div class="alert alert-danger">${err.message || 'Erro de rede. Tente novamente.'}</div>`;
        btn.disabled = false;
        btn.textContent = 'Registar achado';
      }
    });
  },


  async initSearchPage() {
    const catalog = await fetchCatalog();
    const catSelect = document.getElementById('category');
    catalog.categories.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name;
      catSelect.appendChild(opt);
    });

    const modeloInput = document.getElementById('modelo');
    const modeloGroup = modeloInput ? modeloInput.closest('.form-group') : null;

    const toggleModeloFilter = () => {
      const show = MODELO_CATEGORIES.includes(catSelect.value);
      if (modeloGroup) modeloGroup.style.display = show ? '' : 'none';
      if (!show && modeloInput) modeloInput.value = '';
    };
    catSelect.addEventListener('change', toggleModeloFilter);

    // Pre-fill from URL
    const params = new URLSearchParams(window.location.search);
    if (params.get('q')) document.getElementById('q').value = params.get('q');
    if (params.get('category')) document.getElementById('category').value = params.get('category');
    if (params.get('municipio')) document.getElementById('municipio').value = params.get('municipio');
    if (params.get('descricao')) document.getElementById('descricao').value = params.get('descricao');
    // Only keep modelo from URL when category is a modelo category
    if (params.get('modelo') && MODELO_CATEGORIES.includes(catSelect.value)) {
      modeloInput.value = params.get('modelo');
    }
    toggleModeloFilter();

    const form = document.getElementById('searchForm');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.doSearch();
    });

    // Auto-search if any param present
    if (params.get('q') || params.get('category') || params.get('municipio') ||
        params.get('descricao') || params.get('modelo')) {
      this.doSearch();
    }
  },

  async doSearch() {
    const area = document.getElementById('resultsArea');
    area.innerHTML = `<div class="state-box"><div class="spinner"></div><p>A pesquisar...</p></div>`;

    const q = document.getElementById('q').value.trim();
    const category = document.getElementById('category').value;
    const municipio = document.getElementById('municipio').value.trim();
    const descricao = document.getElementById('descricao')?.value.trim() || '';
    const modelo = document.getElementById('modelo')?.value.trim() || '';

    try {
      const qs = new URLSearchParams({
        q,
        category,
        municipio,
        descricao,
        modelo
      });
      const res = await fetch(`${API_BASE}/items/public?${qs.toString()}`);
      let items = [];
      let errMsg = '';
      if (res.ok) {
        const data = await res.json();
        items = data.items || [];
      } else {
        try {
          const data = await res.json();
          errMsg = data.error || '';
        } catch (_) {}
      }

      if (items.length === 0) {
        area.innerHTML = `
          <div class="state-box">
            <div class="icon">${uiIcon('empty')}</div>
            <p>${errMsg
              ? escapeHtml(errMsg)
              : 'Nenhum resultado encontrado com estes filtros.'}</p>
            <p style="font-size:0.85rem;margin-top:0.5rem;">${errMsg
              ? 'Preencha um filtro ou um texto de pesquisa com pelo menos 3 caracteres.'
              : 'Tente só a categoria, só o município (ex.: Kilamba Kiaxi), ou corrija a palavra-chave. Evite combinar muitos filtros de uma vez.'}</p>
          </div>`;
        return;
      }

      this._lastSearchItems = items;
      area.innerHTML = `
        <p style="margin-bottom:0.75rem;color:var(--color-gray-500);font-size:0.9rem;">${items.length} resultado(s)</p>
        <div class="card-grid">
          ${items.map((it, idx) => `
            <div class="item-card">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;">
                <h3>${escapeHtml(it.description_public || it.category)}
                  ${it.is_priority ? '<span class="badge" style="background:#b91c1c;color:#fff;margin-left:0.4rem;font-size:0.7rem;">Prioridade – Criança</span>' : ''}
                </h3>
                ${statusBadge(it.status)}
              </div>
              ${it.challenge_required && it.challenge_available ? `
                <div style="margin:0.5rem 0;padding:0.6rem 0.75rem;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:8px;font-size:0.9rem;">
                  <div>Nome (parcial): <strong>${escapeHtml(it.name_masked || '*****')}</strong></div>
                  <div style="margin-top:0.25rem;">${escapeHtml(docLabels(it.category).numberPartial)}: <strong>${escapeHtml(it.dob_masked || it.bi_masked || '**/**/****')}</strong></div>
                </div>
              ` : ''}
              ${Array.isArray(it.photo_urls) && it.photo_urls.length ? `
                <div class="item-photo-row" style="margin:0.5rem 0;">
                  ${it.photo_urls.filter((u) => typeof u === 'string' && u.startsWith('https://')).slice(0, 2).map((u) => `
                    <img class="item-photo-thumb" src="${escapeHtml(u)}" alt="" loading="lazy" width="96" height="96"
                      style="object-fit:cover;border-radius:8px;border:1px solid #e2e8f0;" />
                  `).join('')}
                </div>
              ` : ''}
              <div class="meta">
                ${it.zone ? `<div class="meta-row"><span class="meta-label">Onde foi encontrado</span><span class="meta-value">${escapeHtml(it.zone)}</span></div>` : ''}
                ${it.municipio ? `<div class="meta-row"><span class="meta-label">Município</span><span class="meta-value">${escapeHtml(it.municipio)}</span></div>` : ''}
                ${it.modelo ? `<div class="meta-row"><span class="meta-label">Modelo</span><span class="meta-value">${escapeHtml(it.modelo)}</span></div>` : ''}
                ${it.deixei ? `<div class="meta-row"><span class="meta-label">Onde foi deixado</span><span class="meta-value">${escapeHtml(it.deixei)}</span></div>` : ''}
                ${it.found_date_approx ? `<div class="meta-row"><span class="meta-label">Data (aprox.)</span><span class="meta-value">${escapeHtml(it.found_date_approx)}</span></div>` : ''}
                ${it.partner_name ? `<div class="meta-row"><span class="meta-label">Posto</span><span class="meta-value">${escapeHtml(it.partner_name)}</span></div>` : ''}
                <div class="meta-row"><span class="meta-label">Código</span><span class="meta-value"><code>${escapeHtml(it.public_code || '')}</code></span></div>
              </div>
              ${contactLineHtml(it)}
              ${it.challenge_required && it.challenge_available ? `
                <div style="margin-top:0.75rem;">
                  <button type="button" class="btn btn-primary" style="padding:0.45rem 1rem;font-size:0.85rem;"
                    onclick="AchadosPublic.openChallengeForm(${idx})">Sou o titular – completar dados</button>
                </div>
              ` : it.claimable ? `
                <div style="margin-top:0.75rem;">
                  <button type="button" class="btn btn-primary" style="padding:0.45rem 1rem;font-size:0.85rem;"
                    onclick="AchadosPublic.openClaimForm(${idx})">Este é meu</button>
                </div>
              ` : `
                <p style="font-size:0.8rem;color:var(--color-gray-500);margin-top:0.5rem;">
                  ${it.challenge_required && !it.challenge_available
                    ? 'Registo antigo sem dados de validação. Contacte a equipa Achados AO.'
                    : 'Disponível para reclamação após confirmação de recepção no posto.'}
                </p>
              `}
            </div>
          `).join('')}
        </div>
        <div class="alert alert-warning" style="margin-top:1.25rem;">
          Encontrar uma correspondência provável <strong>não confirma</strong> a propriedade. Para documentos de identidade, complete os dados mascarados. Nos restantes casos, valide junto do posto / equipa.
        </div>
        <div id="claimPanel" style="display:none;margin-top:1.25rem;"></div>
      `;
    } catch (err) {
      console.error(err);
      area.innerHTML = `<div class="state-box"><p>Erro ao pesquisar. Verifique a ligação e tente novamente.</p></div>`;
    }
  },

  openChallengeForm(idx) {
    const it = (this._lastSearchItems || [])[idx];
    const panel = document.getElementById('claimPanel');
    if (!it || !panel) return;

    const labels = docLabels(it.category);
    const questions = Array.isArray(it.validation_questions) ? it.validation_questions : [];
    const qFields = questions.length
      ? questions.map((q, i) => `
          <div class="form-group">
            <label for="challenge_a${i}">${escapeHtml(q)}</label>
            <input type="text" id="challenge_a${i}" class="form-control" maxlength="200"
              placeholder="Resposta" autocomplete="off" />
          </div>
        `).join('')
      : '';

    panel.style.display = 'block';
    panel.innerHTML = `
      <div class="form-card">
        <h2 style="font-size:1.1rem;font-weight:800;margin-bottom:0.35rem;">Confirmar titularidade: ${escapeHtml(it.public_code)}</h2>
        <p style="font-size:0.9rem;color:var(--color-gray-500);margin-bottom:0.75rem;">
          ${escapeHtml(labels.challengeHint)}
          Se corresponder, a reclamação vai para a equipa (o contacto do encontrador não é público).
        </p>
        <div style="margin-bottom:1rem;padding:0.6rem 0.75rem;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:8px;font-size:0.9rem;">
          <div>Nome (parcial): <strong>${escapeHtml(it.name_masked || '*****')}</strong></div>
          <div style="margin-top:0.25rem;">${escapeHtml(labels.numberPartial)}: <strong>${escapeHtml(it.dob_masked || it.bi_masked || '**/**/****')}</strong></div>
        </div>
        <form id="challengeForm">
          <div class="form-group">
            <label for="challenge_full_name">${escapeHtml(labels.nameLabel)}</label>
            <input type="text" id="challenge_full_name" class="form-control" required maxlength="120"
              placeholder="${escapeHtml(labels.namePlaceholder)}" autocomplete="off" />
          </div>
          <div class="form-group">
            <label for="challenge_dob">${escapeHtml(labels.numberLabel)}</label>
            <input type="date" id="challenge_dob" class="form-control" required autocomplete="off" />
          </div>
          ${qFields}
          <div class="form-group">
            <label for="challenge_contact">O seu contacto (telefone / WhatsApp) *</label>
            <input type="text" id="challenge_contact" class="form-control" required maxlength="120"
              placeholder="Só a equipa Achados AO verá este contacto" autocomplete="tel" />
          </div>
          <div id="challengeMessage"></div>
          <div class="form-actions" style="display:flex;gap:0.5rem;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary" id="challengeSubmitBtn">Verificar e reclamar</button>
            <button type="button" class="btn btn-secondary" id="challengeCancelBtn">Cancelar</button>
          </div>
        </form>
      </div>
    `;
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });

    document.getElementById('challengeCancelBtn')?.addEventListener('click', () => {
      panel.style.display = 'none';
      panel.innerHTML = '';
    });

    document.getElementById('challengeForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('challengeSubmitBtn');
      const msg = document.getElementById('challengeMessage');
      const full_name = (document.getElementById('challenge_full_name')?.value || '').trim();
      const date_of_birth = (document.getElementById('challenge_dob')?.value || '').trim();
      const claimant_contact = (document.getElementById('challenge_contact')?.value || '').trim();
      const answers = questions.map((_, i) => (document.getElementById('challenge_a' + i)?.value || '').trim());

      if (!full_name || !date_of_birth) {
        msg.innerHTML = `<div class="alert alert-danger">Preencha o nome e a data de nascimento do documento.</div>`;
        return;
      }
      if (!claimant_contact || claimant_contact.length < 5) {
        msg.innerHTML = `<div class="alert alert-danger">Indique o seu contacto para a equipa o poder contactar.</div>`;
        return;
      }

      btn.disabled = true;
      btn.textContent = 'A verificar...';
      msg.innerHTML = '';

      try {
        const res = await fetch(`${API_BASE}/items/challenge`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            public_code: it.public_code,
            full_name,
            date_of_birth,
            answers,
            claimant_contact,
            session: (() => { try { return sessionStorage.getItem('achados_user_session'); } catch (_) { return null; } })()
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Falha na verificação');
        }
        if (!data.matched) {
          msg.innerHTML = `<div class="alert alert-danger">Os dados não correspondem. Verifique o nome e a data de nascimento exactamente como no documento.</div>`;
          btn.disabled = false;
          btn.textContent = 'Verificar e reclamar';
          return;
        }

        const item = data.item || {};
        panel.innerHTML = `
          <div class="form-card" style="border-color:#86efac;background:#f0fdf4;">
            <h2 style="font-size:1.1rem;font-weight:800;margin-bottom:0.5rem;color:#166534;">Correspondência confirmada</h2>
            <p style="font-size:0.95rem;margin-bottom:0.75rem;">${escapeHtml(data.message || 'Reclamação enviada à equipa.')}</p>
            <div style="font-size:0.9rem;line-height:1.5;">
              <div><strong>Código:</strong> <code>${escapeHtml(item.public_code || it.public_code)}</code></div>
              <div><strong>Estado:</strong> ${escapeHtml(item.status || '')}</div>
              ${item.zone ? `<div><strong>Onde foi encontrado:</strong> ${escapeHtml(item.zone)}</div>` : ''}
              ${item.municipio ? `<div><strong>Município:</strong> ${escapeHtml(item.municipio)}</div>` : ''}
              ${item.deixei ? `<div><strong>Onde foi deixado:</strong> ${escapeHtml(item.deixei)}</div>` : ''}
              ${item.partner_name ? `<div><strong>Posto:</strong> ${escapeHtml(item.partner_name)}</div>` : ''}
            </div>
            <p style="font-size:0.85rem;color:var(--color-gray-600);margin-top:0.75rem;">
              A equipa Achados AO vê o seu contacto e o do encontrador e fará a mediação. O telefone do encontrador continua privado.
            </p>
            <button type="button" class="btn btn-secondary" style="margin-top:0.75rem;" id="challengeCloseBtn">Fechar</button>
          </div>
        `;
        document.getElementById('challengeCloseBtn')?.addEventListener('click', () => {
          panel.style.display = 'none';
          panel.innerHTML = '';
        });
      } catch (err) {
        msg.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message || 'Erro de rede')}</div>`;
        btn.disabled = false;
        btn.textContent = 'Verificar';
      }
    });
  },

  openClaimForm(idx) {
    const it = (this._lastSearchItems || [])[idx];
    const panel = document.getElementById('claimPanel');
    if (!it || !panel) return;

    const questions = Array.isArray(it.validation_questions) ? it.validation_questions : [];
    const qFields = questions.length
      ? questions.map((q, i) => `
          <div class="form-group">
            <label for="claim_a${i}">${escapeHtml(q)}</label>
            <input type="text" id="claim_a${i}" class="form-control" required maxlength="200" />
          </div>
        `).join('')
      : `<p class="hint" style="margin-bottom:0.75rem;">Não há perguntas específicas. Indique o seu contacto para o posto o contactar.</p>`;

    panel.style.display = 'block';
    panel.innerHTML = `
      <div class="form-card">
        <h2 style="font-size:1.1rem;font-weight:800;margin-bottom:0.35rem;">Reclamar: ${escapeHtml(it.public_code)}</h2>
        <p style="font-size:0.9rem;color:var(--color-gray-500);margin-bottom:1rem;">
          ${escapeHtml(it.description_public || '')}
        </p>
        <form id="claimForm">
          ${qFields}
          <div class="form-group">
            <label for="claim_contact">O seu contacto (telefone / WhatsApp / e-mail) *</label>
            <input type="text" id="claim_contact" class="form-control" required maxlength="120"
              placeholder="Só o posto / admin verá este contacto" />
          </div>
          ${it.is_people ? `
          <div class="form-group" style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:0.75rem;">
            <label style="display:flex;gap:0.5rem;align-items:flex-start;cursor:pointer;">
              <input type="checkbox" id="ownership_confirmed" required style="margin-top:0.2rem;" />
              <span style="font-size:0.9rem;line-height:1.4;">
                Confirmo que sou o responsável / dono legítimo. Sei que declarar falsamente é crime e a polícia será acionada.
              </span>
            </label>
          </div>` : ''}
          <div id="claimMessage"></div>
          <div class="form-actions" style="display:flex;gap:0.5rem;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary" id="claimSubmitBtn">Enviar reclamação</button>
            <button type="button" class="btn btn-secondary" id="claimCancelBtn">Cancelar</button>
          </div>
        </form>
      </div>
    `;
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });

    document.getElementById('claimCancelBtn')?.addEventListener('click', () => {
      panel.style.display = 'none';
      panel.innerHTML = '';
    });

    document.getElementById('claimForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('claimSubmitBtn');
      const msg = document.getElementById('claimMessage');
      const contact = (document.getElementById('claim_contact')?.value || '').trim();
      const answers = questions.map((_, i) => (document.getElementById('claim_a' + i)?.value || '').trim());

      if (!contact) {
        msg.innerHTML = `<div class="alert alert-danger">Indique um contacto.</div>`;
        return;
      }
      if (questions.length && answers.some((a) => !a)) {
        msg.innerHTML = `<div class="alert alert-danger">Responda a todas as perguntas.</div>`;
        return;
      }

      btn.disabled = true;
      btn.textContent = 'A enviar...';
      msg.innerHTML = '';

      const ownership_confirmed = document.getElementById('ownership_confirmed')
        ? document.getElementById('ownership_confirmed').checked
        : true;
      if (it.is_people && !ownership_confirmed) {
        msg.innerHTML = `<div class="alert alert-danger">Deve confirmar que é o responsável legítimo.</div>`;
        return;
      }

      try {
        const res = await fetch(`${API_BASE}/claim`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            public_code: it.public_code,
            claimant_contact: contact,
            answers,
            ownership_confirmed,
            session: (() => { try { return sessionStorage.getItem('achados_user_session'); } catch (_) { return null; } })()
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || 'Falha ao registar reclamação');

        panel.innerHTML = `
          <div class="form-card" style="text-align:center;">
            <div class="icon icon-success">${uiIcon('check')}</div>
            <h2 style="font-size:1.15rem;margin-bottom:0.5rem;">Reclamação enviada</h2>
            <p style="color:var(--color-gray-500);font-size:0.95rem;margin-bottom:1.25rem;">${escapeHtml(data.message || 'O posto irá analisar.')}</p>
            <div style="border-top:1px solid #e5e7eb;padding-top:1rem;text-align:left;">
              <h3 style="font-size:1rem;margin-bottom:0.5rem;">Ajudar o projecto Achados AO</h3>
              <p style="font-size:0.85rem;color:var(--color-gray-500);margin-bottom:0.75rem;">
                Após a devolução bem-sucedida pode deixar uma contribuição voluntária para manter o projecto (ONG).
              </p>
              <div class="form-group">
                <label for="don_contact">Contacto (opcional)</label>
                <input type="text" id="don_contact" class="form-control" maxlength="120" placeholder="Telefone ou e-mail" />
              </div>
              <div class="form-group">
                <label for="don_note">Nota / valor pretendido (opcional)</label>
                <input type="text" id="don_note" class="form-control" maxlength="120" placeholder="Ex: quero ajudar com 2000 Kz" />
              </div>
              <button type="button" class="btn btn-secondary" id="donIntentBtn" style="margin-right:0.5rem;">Registar intenção de apoio</button>
              <a class="btn btn-primary" id="donExternalLink" href="apoiar.html" rel="noopener">Abrir página de doação</a>
              <div id="donMessage" style="margin-top:0.75rem;"></div>
            </div>
          </div>
        `;
        document.getElementById('donIntentBtn')?.addEventListener('click', async () => {
          const dmsg = document.getElementById('donMessage');
          try {
            const r = await fetch(`${API_BASE}/donation-intent`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                public_code: it.public_code,
                contact: (document.getElementById('don_contact')?.value || '').trim(),
                amount_note: (document.getElementById('don_note')?.value || '').trim()
              })
            });
            const d = await r.json().catch(() => ({}));
            if (!r.ok || !d.ok) throw new Error(d.error || 'Falha ao registar');
            if (d.donation_url) {
              const a = document.getElementById('donExternalLink');
              if (a) a.href = d.donation_url;
            }
            dmsg.innerHTML = `<div class="alert alert-success">${escapeHtml(d.message || 'Obrigado!')}</div>`;
          } catch (err) {
            dmsg.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
          }
        });
      } catch (err) {
        msg.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
        btn.disabled = false;
        btn.textContent = 'Enviar reclamação';
      }
    });
  },

  async renderPartnersList() {
    const el = document.getElementById('partnersList');
    const provSelect = document.getElementById('filterProvince');
    const munSelect = document.getElementById('filterMunicipio');
    const catalog = await fetchCatalog();
    const partners = catalog.partners || [];

    if (partners.length === 0) {
      if (provSelect) provSelect.disabled = true;
      if (munSelect) munSelect.disabled = true;
      el.innerHTML = `
        <div class="state-box" style="text-align:left;max-width:36rem;">
          <p style="font-weight:700;margin-bottom:0.5rem;">Ainda não há postos parceiros registados</p>
          <p style="color:var(--color-gray-700);margin-bottom:0.75rem;">
            Deixe o objecto num local público adequado (farmácia, loja, escola, etc.) e registe o sítio no formulário
            <a href="encontrei.html">Encontrei</a>. Os pontos de entrega parceiros estarão disponíveis em breve.
          </p>
        </div>`;
      return;
    }

    const provinces = provinceOptionsFromPartners(partners);
    const defaultProv = provinces.find((p) => normGeo(p) === 'luanda') || provinces[0];

    const fillProvinces = (selected) => {
      if (!provSelect) return;
      provSelect.innerHTML = provinces
        .map((p) => `<option value="${escapeHtml(p)}" ${p === selected ? 'selected' : ''}>${escapeHtml(p)}</option>`)
        .join('');
    };

    const fillMunicipalities = (province, selected) => {
      if (!munSelect) return;
      const muns = municipalitiesForProvince(province, partners);
      const opts = [
        `<option value="__all__">Todos os municípios</option>`,
        ...muns.map((m) => `<option value="${escapeHtml(m)}" ${m === selected ? 'selected' : ''}>${escapeHtml(m)}</option>`)
      ];
      munSelect.innerHTML = opts.join('');
    };

    const renderCards = () => {
      const province = provSelect?.value || defaultProv;
      const municipio = munSelect?.value || '__all__';
      const filtered = filterPartners(partners, province, municipio);
      if (filtered.length === 0) {
        el.innerHTML = `
          <div class="state-box" style="text-align:left;">
            <p style="font-weight:600;margin-bottom:0.35rem;">Ainda não há postos neste local</p>
            <p style="color:var(--color-gray-600);font-size:0.95rem;margin:0;">
              Experimente outro município ou registe a entrega num local público em
              <a href="encontrei.html">Encontrei</a>.
            </p>
          </div>`;
        return;
      }
      // Group by município when showing "all"
      if (municipio === '__all__') {
        const groups = new Map();
        filtered.forEach((p) => {
          const key = (p.municipio || 'Outro').trim() || 'Outro';
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(p);
        });
        const keys = [...groups.keys()].sort((a, b) => a.localeCompare(b, 'pt'));
        el.innerHTML = keys.map((mun) => `
          <h2 style="font-size:1.05rem;font-weight:700;margin:1.25rem 0 0.65rem;color:var(--color-gray-800);">${escapeHtml(mun)}</h2>
          <div class="card-grid" style="margin-bottom:0.5rem;">
            ${groups.get(mun).map((p) => partnerCardHtml(p)).join('')}
          </div>
        `).join('');
      } else {
        el.innerHTML = `<div class="card-grid">${filtered.map((p) => partnerCardHtml(p)).join('')}</div>`;
      }
    };

    fillProvinces(defaultProv);
    fillMunicipalities(defaultProv, '__all__');
    renderCards();

    if (provSelect && !provSelect._geoWired) {
      provSelect._geoWired = true;
      provSelect.addEventListener('change', () => {
        fillMunicipalities(provSelect.value, '__all__');
        renderCards();
      });
    }
    if (munSelect && !munSelect._geoWired) {
      munSelect._geoWired = true;
      munSelect.addEventListener('change', () => renderCards());
    }
  },

  /**
   * Encontrei: province → município → posto cascade for partner delivery.
   */
  _initPartnerCascade(partners) {
    const partnerSelect = document.getElementById('partner_id');
    const provSelect = document.getElementById('partner_province');
    const munSelect = document.getElementById('partner_municipio');
    const partnerHintEl = document.getElementById('partnerHint');
    const partnerEmptyNotice = document.getElementById('partnerEmptyNotice');
    if (!partnerSelect) return;

    if (!partners.length) {
      partnerSelect.innerHTML = '<option value="">Nenhum posto parceiro disponível ainda</option>';
      partnerSelect.disabled = true;
      if (provSelect) provSelect.disabled = true;
      if (munSelect) munSelect.disabled = true;
      if (partnerEmptyNotice) partnerEmptyNotice.style.display = 'block';
      if (partnerHintEl) {
        partnerHintEl.textContent = 'Ainda não há postos parceiros registados. Deixe o objecto num local público adequado e registe o sítio no formulário.';
      }
      return;
    }

    if (partnerEmptyNotice) partnerEmptyNotice.style.display = 'none';
    partnerSelect.disabled = false;

    // If cascade selects missing (old HTML), fall back to flat list
    if (!provSelect || !munSelect) {
      partnerSelect.innerHTML = '<option value="">Seleccione um posto (opcional)...</option>';
      partners.forEach((p) => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `${p.name} (${p.municipio || ''}${p.provincia ? ', ' + p.provincia : ''})`;
        partnerSelect.appendChild(opt);
      });
      return;
    }

    const provinces = provinceOptionsFromPartners(partners);
    const defaultProv = provinces.find((p) => normGeo(p) === 'luanda') || provinces[0];

    const fillProv = (selected) => {
      provSelect.innerHTML = provinces
        .map((p) => `<option value="${escapeHtml(p)}" ${p === selected ? 'selected' : ''}>${escapeHtml(p)}</option>`)
        .join('');
    };

    const fillMun = (province, selected) => {
      const muns = municipalitiesForProvince(province, partners);
      const withPosts = muns.filter((m) => filterPartners(partners, province, m).length > 0);
      const list = withPosts.length ? withPosts : muns;
      munSelect.innerHTML = [
        `<option value="">Seleccione o município...</option>`,
        ...list.map((m) => `<option value="${escapeHtml(m)}" ${m === selected ? 'selected' : ''}>${escapeHtml(m)}</option>`)
      ].join('');
    };

    const fillPostos = () => {
      const province = provSelect.value;
      const municipio = munSelect.value;
      const prev = partnerSelect.value;
      partnerSelect.innerHTML = '<option value="">Seleccione um posto (opcional)...</option>';
      if (!municipio) {
        partnerSelect.disabled = true;
        return;
      }
      const filtered = filterPartners(partners, province, municipio);
      partnerSelect.disabled = filtered.length === 0;
      if (filtered.length === 0) {
        partnerSelect.innerHTML = '<option value="">Nenhum posto neste município</option>';
        return;
      }
      filtered
        .slice()
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt'))
        .forEach((p) => {
          const opt = document.createElement('option');
          opt.value = p.id;
          opt.textContent = p.name + (p.address ? ` – ${p.address}` : '');
          if (p.id === prev) opt.selected = true;
          partnerSelect.appendChild(opt);
        });
    };

    fillProv(defaultProv);
    fillMun(defaultProv, '');
    fillPostos();

    if (!provSelect._geoWired) {
      provSelect._geoWired = true;
      provSelect.addEventListener('change', () => {
        fillMun(provSelect.value, '');
        fillPostos();
      });
      munSelect.addEventListener('change', () => fillPostos());
    }
  },

  initRecompensas() {
    const form = document.getElementById('pointsLookupForm');
    if (!form) return;
    const msg = document.getElementById('pointsLookupMessage');
    const btn = document.getElementById('pointsLookupBtn');
    const input = document.getElementById('points_contact');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const contact = (input?.value || '').trim();
      if (!contact || contact.length < 5) {
        msg.innerHTML = `<div class="alert alert-danger">Indique o telefone ou e-mail usado no registo.</div>`;
        return;
      }
      btn.disabled = true;
      btn.textContent = 'A consultar…';
      msg.innerHTML = '';
      try {
        const res = await fetch(`${API_BASE}/points/lookup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'omit',
          body: JSON.stringify({ contact })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || data.message || 'Não foi possível consultar.');
        }
        const total = Number(data.total_points) || 0;
        if (total > 0) {
          msg.innerHTML = `<div class="alert alert-success" style="text-align:center;">
            <p style="margin:0 0 0.35rem;font-size:0.9rem;">Total de pontos</p>
            <p style="margin:0;font-size:2rem;font-weight:800;color:var(--color-primary);">${total}</p>
          </div>`;
        } else {
          msg.innerHTML = `<div class="alert alert-info">Ainda não tem pontos com este contacto. Os pontos são atribuídos quando o posto confirma a recepção do objecto.</div>`;
        }
      } catch (err) {
        msg.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message || 'Erro de rede.')}</div>`;
      } finally {
        btn.disabled = false;
        btn.textContent = 'Consultar';
      }
    });
  }
};

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

window.AchadosPublic = AchadosPublic;

/**
 * Mobile / tablet hamburger nav
 * - Toggle open/close + aria-expanded
 * - Close on outside click, Escape, or nav link click
 */
function initMobileNav() {
  var toggle = document.getElementById('navToggle');
  var nav = document.getElementById('mainNav');
  if (!toggle || !nav) return;

  function setOpen(open) {
    nav.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'mainNav');

  // On hamburger viewports, Conta links are flattened — keep details open for a11y/AT
  function syncContaForViewport() {
    var isHamburger = window.matchMedia('(max-width: 1099px)').matches;
    nav.querySelectorAll('details.nav-dropdown').forEach(function (d) {
      if (isHamburger) d.setAttribute('open', '');
      else d.removeAttribute('open');
    });
  }
  syncContaForViewport();
  window.addEventListener('resize', syncContaForViewport);

  toggle.addEventListener('click', function (e) {
    e.stopPropagation();
    setOpen(!nav.classList.contains('open'));
  });

  nav.querySelectorAll('a').forEach(function (a) {
    a.addEventListener('click', function () {
      setOpen(false);
    });
  });

  document.addEventListener('click', function (e) {
    if (nav.classList.contains('open')) {
      if (!nav.contains(e.target) && !toggle.contains(e.target)) {
        setOpen(false);
      }
    }
    // Close Conta dropdown when clicking outside it (desktop only)
    if (!window.matchMedia('(max-width: 1099px)').matches) {
      document.querySelectorAll('details.nav-dropdown[open]').forEach(function (d) {
        if (!d.contains(e.target)) d.removeAttribute('open');
      });
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      setOpen(false);
      if (!window.matchMedia('(max-width: 1099px)').matches) {
        document.querySelectorAll('details.nav-dropdown[open]').forEach(function (d) {
          d.removeAttribute('open');
        });
      }
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMobileNav);
} else {
  initMobileNav();
}

