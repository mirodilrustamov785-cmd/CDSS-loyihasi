const STORAGE_KEY = 'clinical_cdss_records_v1';
const SETTINGS_KEY = 'clinical_cdss_settings_v1';

const els = {
  form: document.getElementById('patientForm'),
  recordId: document.getElementById('recordId'),
  patientId: document.getElementById('patientId'),
  fullName: document.getElementById('fullName'),
  age: document.getElementById('age'),
  sex: document.getElementById('sex'),
  department: document.getElementById('department'),
  encounterDate: document.getElementById('encounterDate'),
  traumaType: document.getElementById('traumaType'),
  traumaMechanism: document.getElementById('traumaMechanism'),
  sbp: document.getElementById('sbp'),
  dbp: document.getElementById('dbp'),
  heartRate: document.getElementById('heartRate'),
  respRate: document.getElementById('respRate'),
  spo2: document.getElementById('spo2'),
  temperature: document.getElementById('temperature'),
  gcs: document.getElementById('gcs'),
  hemoglobin: document.getElementById('hemoglobin'),
  lactate: document.getElementById('lactate'),
  shockIndex: document.getElementById('shockIndex'),
  notes: document.getElementById('notes'),
  analysisResult: document.getElementById('analysisResult'),
  zoneResult: document.getElementById('zoneResult'),
  shockIndexResult: document.getElementById('shockIndexResult'),
  diagnosisResult: document.getElementById('diagnosisResult'),
  recommendationResult: document.getElementById('recommendationResult'),
  flagResult: document.getElementById('flagResult'),
  formModeBadge: document.getElementById('formModeBadge'),
  recordCount: document.getElementById('recordCount'),
  criticalCount: document.getElementById('criticalCount'),
  mediumRiskCount: document.getElementById('mediumRiskCount'),
  stableCount: document.getElementById('stableCount'),
  avgShockIndex: document.getElementById('avgShockIndex'),
  lastRecommendationLabel: document.getElementById('lastRecommendationLabel'),
  patientTableBody: document.getElementById('patientTableBody'),
  traumaSummaryBody: document.getElementById('traumaSummaryBody'),
  attentionList: document.getElementById('attentionList'),
  tableSummary: document.getElementById('tableSummary'),
  searchInput: document.getElementById('searchInput'),
  zoneFilter: document.getElementById('zoneFilter'),
  traumaFilter: document.getElementById('traumaFilter'),
  sortSelect: document.getElementById('sortSelect'),
  storageBadge: document.getElementById('storageBadge'),
  seedDemoBtn: document.getElementById('seedDemoBtn'),
  calculateBtn: document.getElementById('calculateBtn'),
  exportCsvBtn: document.getElementById('exportCsvBtn'),
  exportJsonBtn: document.getElementById('exportJsonBtn'),
  importJsonInput: document.getElementById('importJsonInput'),
  clearAllBtn: document.getElementById('clearAllBtn'),
  resetFormBtn: document.getElementById('resetFormBtn'),
  resetFiltersBtn: document.getElementById('resetFiltersBtn'),
  toast: document.getElementById('toast')
};

let zoneChart = null;
let traumaChart = null;
let filteredRecordsCache = [];
let filtersInitialized = false;

function nowLocalValue() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => els.toast.classList.remove('show'), 2400);
}

function safeNumber(value, min = 0, max = 9999) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return min;
  return Math.min(max, Math.max(min, parsed));
}

function uid() {
  return `case_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
}

function normalizeText(text) {
  return String(text || '').trim();
}

function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
  } catch {
    return {};
  }
}

function saveSettings(partialSettings) {
  const current = loadSettings();
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...current, ...partialSettings }));
}

function loadRecords() {
  try {
    const records = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    return Array.isArray(records) ? records : [];
  } catch {
    return [];
  }
}

function saveRecords(records) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

function calculateShockIndex(heartRate, sbp) {
  const hr = safeNumber(heartRate, 0, 250);
  const systolic = safeNumber(sbp, 0, 300);
  if (!systolic) return 0;
  return Math.round((hr / systolic) * 100) / 100;
}

function getVitals() {
  const vitals = {
    sbp: safeNumber(els.sbp.value, 0, 300),
    dbp: safeNumber(els.dbp.value, 0, 200),
    heartRate: safeNumber(els.heartRate.value, 0, 250),
    respRate: safeNumber(els.respRate.value, 0, 80),
    spo2: safeNumber(els.spo2.value, 0, 100),
    temperature: safeNumber(els.temperature.value, 30, 45),
    gcs: safeNumber(els.gcs.value, 3, 15),
    hemoglobin: safeNumber(els.hemoglobin.value, 0, 25),
    lactate: safeNumber(els.lactate.value, 0, 20)
  };
  vitals.shockIndex = calculateShockIndex(vitals.heartRate, vitals.sbp);
  return vitals;
}

function getZoneMeta(zone) {
  if (zone === 'Qizil zona') return { className: 'xavf', priority: 3, summary: 'Kritik holat' };
  if (zone === 'Sariq zona') return { className: 'qoniqarli', priority: 2, summary: 'O‘rta og‘irlik' };
  return { className: 'a-lo', priority: 1, summary: 'Stabil holat' };
}

function dedupe(items) {
  return [...new Set(items.filter(Boolean))];
}

function inferProbableDiagnoses(record) {
  const diagnoses = [];
  const trauma = record.traumaType.toLowerCase();
  const mechanism = record.traumaMechanism.toLowerCase();

  if (record.gcs <= 12 || trauma.includes('bosh')) {
    diagnoses.push('Bosh miya shikastlanishi ehtimoli');
  }
  if (record.shockIndex >= 1 || record.sbp < 90 || record.lactate >= 4 || record.hemoglobin < 8) {
    diagnoses.push('Gemodinamik beqarorlik / gemorragik shok ehtimoli');
  }
  if ((trauma.includes('ko‘krak') || trauma.includes('ko\'krak')) && record.spo2 < 94) {
    diagnoses.push('Ko‘krak qafasi travmasi fonida nafas yetishmovchiligi xavfi');
  }
  if (trauma.includes('qorin') && (record.sbp < 100 || record.lactate >= 2)) {
    diagnoses.push('Qorin ichki qon ketishi ehtimoli');
  }
  if (trauma.includes('politravma') || mechanism.includes('yo‘l-transport') || mechanism.includes('balandlik')) {
    diagnoses.push('Yuqori energiyali politravma ehtimoli');
  }
  if (record.temperature >= 38.5 && record.heartRate > 110) {
    diagnoses.push('Yallig‘lanish yoki infeksion asorat ehtimoli');
  }

  return dedupe(diagnoses).slice(0, 4);
}

function generateFlags(record) {
  const flags = [];
  if (record.sbp < 90) flags.push('SBP kritik darajada past');
  if (record.spo2 < 90) flags.push('Og‘ir gipoksemiya');
  if (record.gcs <= 8) flags.push('Hush darajasi keskin pasaygan');
  if (record.shockIndex >= 1) flags.push('Shock Index ≥ 1.0');
  if (record.respRate > 30 || record.respRate < 10) flags.push('Nafas soni xavfli diapazonda');
  if (record.lactate >= 4) flags.push('Laktat yuqori, gipoperfuziya ehtimoli');
  if (record.hemoglobin < 8) flags.push('Og‘ir qon yo‘qotish ehtimoli');
  if (record.temperature >= 39) flags.push('Yuqori isitma');
  return flags;
}

function determineZone(record) {
  if (
    record.gcs <= 8 ||
    record.sbp < 90 ||
    record.spo2 < 90 ||
    record.shockIndex >= 1 ||
    record.respRate > 30 ||
    record.respRate < 10 ||
    record.lactate >= 4
  ) {
    return 'Qizil zona';
  }

  if (
    record.gcs <= 12 ||
    record.sbp < 100 ||
    record.spo2 < 94 ||
    record.shockIndex >= 0.9 ||
    record.lactate >= 2 ||
    record.hemoglobin < 9
  ) {
    return 'Sariq zona';
  }

  return 'Yashil zona';
}

function generateRecommendations(record) {
  const recommendations = ['ABCDE algoritmi bo‘yicha birlamchi baholashni davom ettirish'];
  const trauma = record.traumaType.toLowerCase();
  const mechanism = record.traumaMechanism.toLowerCase();

  if (record.gcs <= 8) {
    recommendations.push('Airway himoyasi va intubatsiya ehtiyojini zudlik bilan baholash');
  }
  if (record.spo2 < 94 || trauma.includes('ko‘krak') || trauma.includes('ko\'krak')) {
    recommendations.push('Kislorod terapiyasi, ko‘krak qafasi rentgeni yoki eFAST/USG ko‘rib chiqilsin');
  }
  if (record.shockIndex >= 0.9 || record.sbp < 100 || record.lactate >= 2) {
    recommendations.push('Ikki venoz kirish yo‘li ochish, infuzion terapiya va qon ketishini nazorat qilish');
  }
  if (record.hemoglobin < 8 || record.lactate >= 4) {
    recommendations.push('Massiv transfuzion protokol yoki qon mahsulotlariga ehtiyojni baholash');
  }
  if (trauma.includes('bosh') || record.gcs <= 12) {
    recommendations.push('Nevrologik monitoring va KT bosh miya tekshiruvini ko‘rib chiqish');
  }
  if (trauma.includes('qorin') || mechanism.includes('yo‘l-transport') || mechanism.includes('balandlik')) {
    recommendations.push('eFAST, qorin UTT/KT va ichki qon ketish bo‘yicha diagnostikani jadallashtirish');
  }
  if (trauma.includes('politravma')) {
    recommendations.push('ATLS protokoliga mos multidisiplinar shoshilinch jamoani jalb qilish');
  }

  recommendations.push('Yakuniy qarorni mas’ul shifokor qabul qiladi');
  return dedupe(recommendations).slice(0, 6);
}

function summarizeAnalysis(record) {
  if (record.zone === 'Qizil zona') {
    return 'AI klinik tahlili gemodinamik yoki respirator destabilizatsiya xavfini ko‘rsatmoqda.';
  }
  if (record.zone === 'Sariq zona') {
    return 'AI klinik tahlili kuzatuvni kuchaytirish va maqsadli diagnostikani tavsiya etadi.';
  }
  return 'AI klinik tahlili holatning nisbatan stabil ekanini ko‘rsatmoqda, monitoring davom ettiriladi.';
}

function getPrimaryAction(record) {
  const recommendations = record.recommendations || [];
  return recommendations[0] || 'Monitoringni davom ettirish';
}

function buildRecordPayload(ignoreId = null) {
  const vitals = getVitals();
  els.shockIndex.value = vitals.shockIndex.toFixed(2);

  const draft = {
    id: normalizeText(els.recordId.value) || uid(),
    patientId: normalizeText(els.patientId.value),
    fullName: normalizeText(els.fullName.value),
    age: safeNumber(els.age.value, 0, 120),
    sex: normalizeText(els.sex.value) || 'Erkak',
    department: normalizeText(els.department.value),
    encounterDate: normalizeText(els.encounterDate.value) || nowLocalValue(),
    traumaType: normalizeText(els.traumaType.value),
    traumaMechanism: normalizeText(els.traumaMechanism.value),
    notes: normalizeText(els.notes.value),
    ...vitals
  };

  draft.zone = determineZone(draft);
  draft.zoneMeta = getZoneMeta(draft.zone);
  draft.flags = generateFlags(draft);
  draft.probableDiagnoses = inferProbableDiagnoses(draft);
  draft.recommendations = generateRecommendations(draft);
  draft.analysis = summarizeAnalysis(draft);
  draft.primaryAction = getPrimaryAction(draft);
  draft.createdAt = ignoreId
    ? (loadRecords().find(item => item.id === ignoreId)?.createdAt || new Date().toISOString())
    : new Date().toISOString();
  draft.updatedAt = new Date().toISOString();

  return draft;
}

function updateResultBox(record) {
  els.analysisResult.textContent = record.analysis || '-';
  els.zoneResult.textContent = record.zone || '-';
  els.shockIndexResult.textContent = Number(record.shockIndex || 0).toFixed(2);

  renderPillList(els.diagnosisResult, record.probableDiagnoses || [], 'Hozircha aniqlanmadi');
  renderPillList(els.recommendationResult, record.recommendations || [], 'Tavsiyalar hisoblangandan so‘ng paydo bo‘ladi');
  renderPillList(els.flagResult, record.flags || [], 'Hozircha aniqlanmadi');
}

function renderPillList(container, items, emptyText) {
  container.innerHTML = '';
  if (!items.length) {
    container.textContent = emptyText;
    container.classList.add('empty-text');
    return;
  }

  container.classList.remove('empty-text');
  items.forEach(item => {
    const pill = document.createElement('span');
    pill.className = 'flag-pill';
    pill.textContent = item;
    container.appendChild(pill);
  });
}

function validateForm() {
  const required = [els.patientId, els.fullName, els.age, els.encounterDate, els.traumaType, els.traumaMechanism, els.sbp, els.heartRate, els.respRate, els.spo2, els.gcs];
  const ok = required.every(field => normalizeText(field.value));
  if (!ok) {
    showToast('Majburiy klinik maydonlarni to‘ldiring.');
    return false;
  }
  return true;
}

function formatDateTime(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.toLocaleDateString('uz-UZ')} ${date.toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}`;
}

function makeCell(text) {
  const td = document.createElement('td');
  td.textContent = text;
  return td;
}

function makeBadge(text, className) {
  const span = document.createElement('span');
  span.className = `badge ${className}`;
  span.textContent = text;
  return span;
}

function populateSelect(select, items, defaultLabel, selectedValue) {
  select.innerHTML = '';
  const defaultOption = document.createElement('option');
  defaultOption.value = '';
  defaultOption.textContent = defaultLabel;
  select.appendChild(defaultOption);

  items.forEach(item => {
    const option = document.createElement('option');
    option.value = item;
    option.textContent = item;
    option.selected = item === selectedValue;
    select.appendChild(option);
  });
}

function renderFilters(records) {
  const settings = loadSettings();
  const traumas = [...new Set(records.map(item => item.traumaType).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'uz'));
  populateSelect(els.traumaFilter, traumas, 'Barchasi', normalizeText(els.traumaFilter.value) || settings.traumaFilter || '');
}

function applyFilters(records) {
  const query = normalizeText(els.searchInput.value).toLowerCase();
  const zone = normalizeText(els.zoneFilter.value);
  const trauma = normalizeText(els.traumaFilter.value);
  const sortBy = normalizeText(els.sortSelect.value) || 'date_desc';

  saveSettings({
    searchInput: els.searchInput.value,
    zoneFilter: zone,
    traumaFilter: trauma,
    sortSelect: sortBy
  });

  let result = records.filter(record => {
    const searchable = [
      record.patientId,
      record.fullName,
      record.traumaType,
      record.traumaMechanism,
      record.department,
      record.zone,
      record.notes
    ].join(' ').toLowerCase();

    if (query && !searchable.includes(query)) return false;
    if (zone && record.zone !== zone) return false;
    if (trauma && record.traumaType !== trauma) return false;
    return true;
  });

  const sorters = {
    date_desc: (a, b) => new Date(b.encounterDate) - new Date(a.encounterDate),
    date_asc: (a, b) => new Date(a.encounterDate) - new Date(b.encounterDate),
    zone_desc: (a, b) => b.zoneMeta.priority - a.zoneMeta.priority || b.shockIndex - a.shockIndex,
    shock_desc: (a, b) => b.shockIndex - a.shockIndex,
    name_asc: (a, b) => a.fullName.localeCompare(b.fullName, 'uz')
  };

  result.sort(sorters[sortBy] || sorters.date_desc);
  return result;
}

function renderTable(records) {
  filteredRecordsCache = applyFilters(records);
  els.patientTableBody.innerHTML = '';
  els.tableSummary.textContent = `${filteredRecordsCache.length} ta yozuv`;

  if (!filteredRecordsCache.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 10;
    cell.textContent = 'Mos klinik yozuv topilmadi.';
    cell.className = 'empty-text';
    row.appendChild(cell);
    els.patientTableBody.appendChild(row);
    return;
  }

  filteredRecordsCache.forEach(record => {
    const row = document.createElement('tr');
    row.appendChild(makeCell(formatDateTime(record.encounterDate)));
    row.appendChild(makeCell(record.patientId));
    row.appendChild(makeCell(record.fullName));
    row.appendChild(makeCell(`${record.age} / ${record.sex}`));
    row.appendChild(makeCell(record.traumaType));
    row.appendChild(makeCell(record.gcs));
    row.appendChild(makeCell(Number(record.shockIndex).toFixed(2)));

    const zoneTd = document.createElement('td');
    zoneTd.appendChild(makeBadge(record.zone, record.zoneMeta.className));
    row.appendChild(zoneTd);

    row.appendChild(makeCell(record.primaryAction));

    const actionTd = document.createElement('td');
    const actions = document.createElement('div');
    actions.className = 'row-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'action-btn edit';
    editBtn.textContent = 'Tahrirlash';
    editBtn.addEventListener('click', () => startEdit(record.id));

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'action-btn delete';
    deleteBtn.textContent = 'O‘chirish';
    deleteBtn.addEventListener('click', () => deleteRecord(record.id));

    actions.append(editBtn, deleteBtn);
    actionTd.appendChild(actions);
    row.appendChild(actionTd);
    els.patientTableBody.appendChild(row);
  });
}

function renderStats(records) {
  els.recordCount.textContent = records.length;
  els.criticalCount.textContent = records.filter(item => item.zone === 'Qizil zona').length;
  els.mediumRiskCount.textContent = records.filter(item => item.zone === 'Sariq zona').length;
  els.stableCount.textContent = records.filter(item => item.zone === 'Yashil zona').length;

  const avgShock = records.length
    ? (records.reduce((sum, item) => sum + item.shockIndex, 0) / records.length).toFixed(2)
    : '0.00';
  els.avgShockIndex.textContent = avgShock;

  const last = [...records].sort((a, b) => new Date(b.encounterDate) - new Date(a.encounterDate))[0];
  els.lastRecommendationLabel.textContent = last ? last.primaryAction : '-';
}

function aggregateTrauma(records) {
  const map = new Map();

  records.forEach(record => {
    const current = map.get(record.traumaType) || {
      traumaType: record.traumaType,
      count: 0,
      shockTotal: 0,
      redCount: 0,
      yellowCount: 0
    };

    current.count += 1;
    current.shockTotal += record.shockIndex;
    if (record.zone === 'Qizil zona') current.redCount += 1;
    if (record.zone === 'Sariq zona') current.yellowCount += 1;
    map.set(record.traumaType, current);
  });

  return [...map.values()]
    .map(item => ({
      traumaType: item.traumaType,
      count: item.count,
      avgShock: item.count ? item.shockTotal / item.count : 0,
      redCount: item.redCount,
      yellowCount: item.yellowCount
    }))
    .sort((a, b) => b.avgShock - a.avgShock);
}

function renderTraumaSummary(records) {
  const traumaStats = aggregateTrauma(records);
  els.traumaSummaryBody.innerHTML = '';

  if (!traumaStats.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 6;
    cell.textContent = 'Travma turlari bo‘yicha ma’lumot mavjud emas.';
    cell.className = 'empty-text';
    row.appendChild(cell);
    els.traumaSummaryBody.appendChild(row);
    return;
  }

  traumaStats.forEach(item => {
    const row = document.createElement('tr');
    row.appendChild(makeCell(item.traumaType));
    row.appendChild(makeCell(item.count));
    row.appendChild(makeCell(item.avgShock.toFixed(2)));
    row.appendChild(makeCell(item.redCount));
    row.appendChild(makeCell(item.yellowCount));

    const statusTd = document.createElement('td');
    if (item.avgShock >= 1 || item.redCount > 0) statusTd.appendChild(makeBadge('Yuqori xavf', 'xavf'));
    else if (item.avgShock >= 0.9 || item.yellowCount > 0) statusTd.appendChild(makeBadge('Kuzatuvda', 'qoniqarli'));
    else statusTd.appendChild(makeBadge('Nisbatan stabil', 'a-lo'));
    row.appendChild(statusTd);

    els.traumaSummaryBody.appendChild(row);
  });
}

function renderAttention(records) {
  els.attentionList.innerHTML = '';

  if (!records.length) {
    renderAttentionCard('Hozircha ma’lumot yo‘q', 'Bemor monitoring yozuvi qo‘shilgach AI tavsiyalar shu yerda ko‘rinadi.', ['Monitoring kartasini to‘ldiring'], true);
    return;
  }

  const priority = [...records]
    .sort((a, b) => b.zoneMeta.priority - a.zoneMeta.priority || b.shockIndex - a.shockIndex)
    .slice(0, 5);

  priority.forEach(record => {
    const bullets = dedupe([record.analysis, ...record.flags, ...record.recommendations]).slice(0, 5);
    renderAttentionCard(
      `${record.fullName} — ${record.zone}`,
      `${record.traumaType} | GCS ${record.gcs} | Shock Index ${record.shockIndex.toFixed(2)}`,
      bullets,
      record.zone === 'Yashil zona'
    );
  });
}

function renderAttentionCard(title, meta, bullets, safe = false) {
  const card = document.createElement('article');
  card.className = `attention-card${safe ? ' safe' : ''}`;
  const h3 = document.createElement('h3');
  h3.textContent = title;
  const p = document.createElement('p');
  p.className = 'attention-meta';
  p.textContent = meta;
  card.append(h3, p);

  if (bullets.length) {
    const list = document.createElement('div');
    list.className = 'flag-list';
    bullets.forEach(item => {
      const pill = document.createElement('span');
      pill.className = 'flag-pill';
      pill.textContent = item;
      list.appendChild(pill);
    });
    card.appendChild(list);
  }

  els.attentionList.appendChild(card);
}

function destroyChart(instance) {
  if (instance) instance.destroy();
}

function renderCharts(records) {
  if (typeof Chart === 'undefined') return;

  const zones = ['Qizil zona', 'Sariq zona', 'Yashil zona'];
  const zoneData = zones.map(zone => records.filter(item => item.zone === zone).length);

  destroyChart(zoneChart);
  zoneChart = new Chart(document.getElementById('zoneChart'), {
    type: 'doughnut',
    data: {
      labels: zones,
      datasets: [{
        data: zoneData,
        backgroundColor: ['#d93025', '#d17b00', '#0f9d58'],
        borderWidth: 0
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { position: 'bottom' } }
    }
  });

  const traumaStats = aggregateTrauma(records).slice(0, 8);
  destroyChart(traumaChart);
  traumaChart = new Chart(document.getElementById('traumaChart'), {
    type: 'bar',
    data: {
      labels: traumaStats.map(item => item.traumaType),
      datasets: [{
        label: 'O‘rtacha Shock Index',
        data: traumaStats.map(item => Number(item.avgShock.toFixed(2))),
        backgroundColor: '#2f6fed',
        borderRadius: 10
      }]
    },
    options: {
      responsive: true,
      scales: {
        y: { beginAtZero: true, suggestedMax: 1.5 }
      },
      plugins: { legend: { display: false } }
    }
  });
}

function refreshUI() {
  const records = loadRecords().map(item => ({
    ...item,
    zoneMeta: getZoneMeta(item.zone)
  }));
  renderFilters(records);
  renderStats(records);
  renderTable(records);
  renderTraumaSummary(records);
  renderAttention(records);
  renderCharts(records);
}

function resetForm() {
  els.form.reset();
  els.recordId.value = '';
  els.age.value = '35';
  els.sex.value = 'Erkak';
  els.encounterDate.value = nowLocalValue();
  els.sbp.value = '110';
  els.dbp.value = '70';
  els.heartRate.value = '92';
  els.respRate.value = '18';
  els.spo2.value = '97';
  els.temperature.value = '36.8';
  els.gcs.value = '15';
  els.hemoglobin.value = '13.2';
  els.lactate.value = '1.4';
  els.shockIndex.value = calculateShockIndex(els.heartRate.value, els.sbp.value).toFixed(2);
  els.formModeBadge.textContent = 'Yangi yozuv';
  updateResultBox({
    analysis: '-',
    zone: '-',
    shockIndex: 0,
    probableDiagnoses: [],
    recommendations: [],
    flags: []
  });
}

function saveRecord(event) {
  event.preventDefault();
  if (!validateForm()) return;

  const editingId = normalizeText(els.recordId.value) || null;
  const record = buildRecordPayload(editingId);
  const records = loadRecords();

  let nextRecords;
  if (editingId) {
    nextRecords = records.map(item => item.id === editingId ? record : item);
    showToast('Klinik monitoring yozuvi yangilandi.');
  } else {
    nextRecords = [record, ...records];
    showToast('Yangi bemor monitoring kartasi saqlandi.');
  }

  saveRecords(nextRecords);
  updateResultBox(record);
  resetForm();
  refreshUI();
}

function startEdit(id) {
  const record = loadRecords().find(item => item.id === id);
  if (!record) return;

  els.recordId.value = record.id;
  els.patientId.value = record.patientId;
  els.fullName.value = record.fullName;
  els.age.value = record.age;
  els.sex.value = record.sex;
  els.department.value = record.department || '';
  els.encounterDate.value = record.encounterDate || nowLocalValue();
  els.traumaType.value = record.traumaType;
  els.traumaMechanism.value = record.traumaMechanism;
  els.sbp.value = record.sbp;
  els.dbp.value = record.dbp;
  els.heartRate.value = record.heartRate;
  els.respRate.value = record.respRate;
  els.spo2.value = record.spo2;
  els.temperature.value = record.temperature;
  els.gcs.value = record.gcs;
  els.hemoglobin.value = record.hemoglobin;
  els.lactate.value = record.lactate;
  els.shockIndex.value = Number(record.shockIndex).toFixed(2);
  els.notes.value = record.notes || '';
  els.formModeBadge.textContent = 'Tahrirlash rejimi';
  updateResultBox(record);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function deleteRecord(id) {
  const ok = confirm('Tanlangan klinik yozuv o‘chirilsinmi?');
  if (!ok) return;
  const nextRecords = loadRecords().filter(item => item.id !== id);
  saveRecords(nextRecords);
  refreshUI();
  showToast('Yozuv o‘chirildi.');
}

function calculatePreview() {
  const candidate = buildRecordPayload(normalizeText(els.recordId.value) || null);
  updateResultBox(candidate);
  showToast('AI tahlil va klinik tavsiyalar hisoblandi.');
}

function downloadBlob(content, fileName, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function exportCSV() {
  const records = filteredRecordsCache.length ? filteredRecordsCache : loadRecords();
  if (!records.length) {
    showToast('Eksport uchun ma’lumot topilmadi.');
    return;
  }

  const headers = [
    'Sana va vaqt', 'Bemor ID', 'F.I.Sh.', 'Yosh', 'Jinsi', 'Bo‘lim', 'Travma turi', 'Travma mexanizmi',
    'SBP', 'DBP', 'HR', 'RR', 'SpO2', 'Harorat', 'GCS', 'Gemoglobin', 'Laktat', 'Shock Index',
    'Xavf zonasi', 'AI tahlil', 'Ehtimoliy tashxislar', 'Klinik tavsiyalar', 'Ogohlantirishlar', 'Izoh'
  ];

  const rows = records.map(item => [
    item.encounterDate,
    item.patientId,
    item.fullName,
    item.age,
    item.sex,
    item.department || '',
    item.traumaType,
    item.traumaMechanism,
    item.sbp,
    item.dbp,
    item.heartRate,
    item.respRate,
    item.spo2,
    item.temperature,
    item.gcs,
    item.hemoglobin,
    item.lactate,
    item.shockIndex,
    item.zone,
    item.analysis,
    item.probableDiagnoses.join('; '),
    item.recommendations.join('; '),
    item.flags.join('; '),
    item.notes || ''
  ]);

  const csv = [headers, ...rows]
    .map(row => row.map(value => `"${String(value ?? '').replaceAll('"', '""')}"`).join(','))
    .join('\n');

  downloadBlob(csv, 'clinical-cdss-export.csv', 'text/csv;charset=utf-8;');
  showToast('CSV fayl tayyorlandi.');
}

function exportJSON() {
  const payload = {
    exportedAt: new Date().toISOString(),
    version: 1,
    author: 'Xolmatov Azizbek',
    appName: 'Klinik qaror qabul qilishni qo‘llab-quvvatlovchi intellektual tizim',
    records: loadRecords()
  };

  downloadBlob(JSON.stringify(payload, null, 2), 'clinical-cdss-backup.json', 'application/json;charset=utf-8;');
  showToast('JSON zaxira fayli tayyorlandi.');
}

function normalizeImportedRecord(item) {
  if (!item || typeof item !== 'object') return null;

  const record = {
    id: normalizeText(item.id) || uid(),
    patientId: normalizeText(item.patientId || item.patient_id || item.idNumber),
    fullName: normalizeText(item.fullName || item.name),
    age: safeNumber(item.age, 0, 120),
    sex: normalizeText(item.sex) || 'Erkak',
    department: normalizeText(item.department),
    encounterDate: normalizeText(item.encounterDate || item.date) || nowLocalValue(),
    traumaType: normalizeText(item.traumaType || item.trauma || item.injuryType),
    traumaMechanism: normalizeText(item.traumaMechanism || item.mechanism),
    notes: normalizeText(item.notes),
    sbp: safeNumber(item.sbp, 0, 300),
    dbp: safeNumber(item.dbp, 0, 200),
    heartRate: safeNumber(item.heartRate || item.hr, 0, 250),
    respRate: safeNumber(item.respRate || item.rr, 0, 80),
    spo2: safeNumber(item.spo2, 0, 100),
    temperature: safeNumber(item.temperature, 30, 45),
    gcs: safeNumber(item.gcs, 3, 15),
    hemoglobin: safeNumber(item.hemoglobin || item.hb, 0, 25),
    lactate: safeNumber(item.lactate, 0, 20)
  };

  if (!record.patientId || !record.fullName || !record.traumaType || !record.traumaMechanism) return null;

  record.shockIndex = calculateShockIndex(record.heartRate, record.sbp);
  record.zone = determineZone(record);
  record.zoneMeta = getZoneMeta(record.zone);
  record.flags = generateFlags(record);
  record.probableDiagnoses = inferProbableDiagnoses(record);
  record.recommendations = generateRecommendations(record);
  record.analysis = summarizeAnalysis(record);
  record.primaryAction = getPrimaryAction(record);
  record.createdAt = item.createdAt || new Date().toISOString();
  record.updatedAt = item.updatedAt || new Date().toISOString();
  return record;
}

function importJSON(event) {
  const [file] = event.target.files || [];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const importedRecords = Array.isArray(parsed) ? parsed : parsed.records;
      if (!Array.isArray(importedRecords)) throw new Error('Noto‘g‘ri format');

      const normalized = importedRecords.map(normalizeImportedRecord).filter(Boolean);
      saveRecords(normalized);
      refreshUI();
      resetForm();
      showToast('JSON ma’lumot muvaffaqiyatli import qilindi.');
    } catch (error) {
      console.error(error);
      showToast('JSON faylni o‘qishda xatolik yuz berdi.');
    } finally {
      event.target.value = '';
    }
  };
  reader.readAsText(file);
}

function clearAll() {
  const ok = confirm('Barcha klinik monitoring ma’lumotlari o‘chirilsinmi?');
  if (!ok) return;
  localStorage.removeItem(STORAGE_KEY);
  refreshUI();
  resetForm();
  showToast('Baza tozalandi.');
}

function resetFilters() {
  els.searchInput.value = '';
  els.zoneFilter.value = '';
  els.traumaFilter.value = '';
  els.sortSelect.value = 'date_desc';
  saveSettings({ searchInput: '', zoneFilter: '', traumaFilter: '', sortSelect: 'date_desc' });
  refreshUI();
}

function seedDemoData() {
  const existing = loadRecords();
  if (existing.length && !confirm('Demo ma’lumotlar joriy ma’lumot ustiga yoziladi. Davom etilsinmi?')) return;

  const demo = [
    {
      patientId: 'ER-2026-001',
      fullName: 'Karimov Jahongir',
      age: 29,
      sex: 'Erkak',
      department: 'Shoshilinch yordam',
      encounterDate: nowLocalValue(),
      traumaType: 'Politravma',
      traumaMechanism: 'Yo‘l-transport hodisasi',
      notes: 'Bemor hushi pasaygan, ko‘krak va qorin sohasida og‘riq.',
      sbp: 82,
      dbp: 54,
      heartRate: 126,
      respRate: 32,
      spo2: 88,
      temperature: 36.1,
      gcs: 8,
      hemoglobin: 7.8,
      lactate: 4.6
    },
    {
      patientId: 'ER-2026-002',
      fullName: 'Usmonova Mohira',
      age: 41,
      sex: 'Ayol',
      department: 'Travmatologiya',
      encounterDate: nowLocalValue(),
      traumaType: 'Ko‘krak qafasi travmasi',
      traumaMechanism: 'To‘mtoq travma',
      notes: 'Nafas qisilishi va ko‘krakda og‘riq mavjud.',
      sbp: 104,
      dbp: 68,
      heartRate: 108,
      respRate: 24,
      spo2: 92,
      temperature: 37.1,
      gcs: 14,
      hemoglobin: 11.2,
      lactate: 2.4
    },
    {
      patientId: 'ER-2026-003',
      fullName: 'Tursunov Behruz',
      age: 36,
      sex: 'Erkak',
      department: 'Qabul bo‘limi',
      encounterDate: nowLocalValue(),
      traumaType: 'Qo‘l-oyoq travmasi',
      traumaMechanism: 'Balandlikdan yiqilish',
      notes: 'O‘ng oyoqda deformatsiya, qon aylanishi barqaror.',
      sbp: 118,
      dbp: 76,
      heartRate: 94,
      respRate: 18,
      spo2: 97,
      temperature: 36.7,
      gcs: 15,
      hemoglobin: 13.1,
      lactate: 1.3
    },
    {
      patientId: 'ER-2026-004',
      fullName: 'Nabiyeva Dilnoza',
      age: 33,
      sex: 'Ayol',
      department: 'Shoshilinch yordam',
      encounterDate: nowLocalValue(),
      traumaType: 'Qorin travmasi',
      traumaMechanism: 'O‘tkir predmet bilan shikastlanish',
      notes: 'Qorin sohasida og‘riq va taxikardiya.',
      sbp: 96,
      dbp: 60,
      heartRate: 112,
      respRate: 22,
      spo2: 95,
      temperature: 36.9,
      gcs: 13,
      hemoglobin: 9.1,
      lactate: 3.1
    }
  ].map(normalizeImportedRecord);

  saveRecords(demo);
  refreshUI();
  showToast('Demo klinik ma’lumotlar yuklandi.');
}

function attachEvents() {
  els.form.addEventListener('submit', saveRecord);
  els.calculateBtn.addEventListener('click', calculatePreview);
  els.resetFormBtn.addEventListener('click', resetForm);
  els.exportCsvBtn.addEventListener('click', exportCSV);
  els.exportJsonBtn.addEventListener('click', exportJSON);
  els.importJsonInput.addEventListener('change', importJSON);
  els.clearAllBtn.addEventListener('click', clearAll);
  els.resetFiltersBtn.addEventListener('click', resetFilters);
  els.seedDemoBtn.addEventListener('click', seedDemoData);

  [els.searchInput, els.zoneFilter, els.traumaFilter, els.sortSelect].forEach(input => {
    input.addEventListener('input', refreshUI);
    input.addEventListener('change', refreshUI);
  });

  [
    els.sbp,
    els.dbp,
    els.heartRate,
    els.respRate,
    els.spo2,
    els.temperature,
    els.gcs,
    els.hemoglobin,
    els.lactate,
    els.traumaType,
    els.traumaMechanism
  ].forEach(input => {
    input.addEventListener('input', () => {
      const preview = buildRecordPayload(normalizeText(els.recordId.value) || null);
      updateResultBox(preview);
    });
    input.addEventListener('change', () => {
      const preview = buildRecordPayload(normalizeText(els.recordId.value) || null);
      updateResultBox(preview);
    });
  });
}

function init() {
  const settings = loadSettings();
  if (!filtersInitialized) {
    if (typeof settings.searchInput === 'string') els.searchInput.value = settings.searchInput;
    if (settings.zoneFilter) els.zoneFilter.value = settings.zoneFilter;
    if (settings.traumaFilter) els.traumaFilter.value = settings.traumaFilter;
    if (settings.sortSelect) els.sortSelect.value = settings.sortSelect;
    filtersInitialized = true;
  }

  els.storageBadge.textContent = 'Mahalliy saqlash';
  attachEvents();
  resetForm();
  refreshUI();
}

init();
