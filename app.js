const API = '/api';
let workshops = [];
let enrollments = [];
let editingWorkshopId = null;
let selectedWorkshopId = null;

const $ = id => document.getElementById(id);

const workshopListView = $('workshopListView');
const workshopDetailView = $('workshopDetailView');
const workshopList = $('workshopList');
const emptyState = $('emptyState');
const workshopDetail = $('workshopDetail');
const participantList = $('participantList');
const enrollForm = $('enrollForm');
const modalOverlay = $('modalOverlay');
const modalTitle = $('modalTitle');
const workshopForm = $('workshopForm');
const workshopName = $('workshopName');
const workshopDate = $('workshopDate');
const workshopDesc = $('workshopDesc');
const workshopCapacity = $('workshopCapacity');

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
}

function getCapacityClass(count, capacity) {
  if (count >= capacity) return 'full';
  if (count / capacity >= 0.8) return 'mid';
  return 'ok';
}

async function loadWorkshops() {
  const res = await fetch(`${API}/workshops`);
  workshops = await res.json();
}

async function loadEnrollments(workshopId) {
  const res = await fetch(`${API}/workshops/${workshopId}/enrollments`);
  enrollments = await res.json();
}

async function renderWorkshopList() {
  await loadWorkshops();

  workshopList.innerHTML = workshops.map(w => {
    return `
      <div class="workshop-card" data-id="${w.id}">
        <h3>${escHtml(w.name)}</h3>
        <div class="meta">${formatDate(w.date)}</div>
        <div class="capacity ${getCapacityClass(w.enrollmentCount, w.capacity)}">
          ${w.enrollmentCount} / ${w.capacity} enrolled
        </div>
      </div>
    `;
  }).join('');

  document.querySelectorAll('.workshop-card').forEach(el => {
    el.addEventListener('click', () => selectWorkshop(el.dataset.id));
  });

  emptyState.classList.toggle('hidden', workshops.length > 0);
}

async function renderDetail() {
  await loadWorkshops();
  const w = workshops.find(x => x.id === selectedWorkshopId);
  if (!w) { showListView(); return; }

  await loadEnrollments(w.id);
  const count = enrollments.length;

  workshopDetail.innerHTML = `
    <h2>${escHtml(w.name)}</h2>
    <div class="meta">${formatDate(w.date)}</div>
    <div class="desc">${escHtml(w.description) || 'No description.'}</div>
    <div class="capacity ${getCapacityClass(count, w.capacity)}">
      ${count} / ${w.capacity} enrolled
    </div>
  `;

  if (enrollments.length === 0) {
    participantList.innerHTML = '<p style="color:#94a3b8;">No participants enrolled yet.</p>';
  } else {
    participantList.innerHTML = `
      <div class="participants-table-wrapper">
        <table class="participants-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th class="action-cell"></th>
            </tr>
          </thead>
          <tbody>
            ${enrollments.map(e => `
              <tr>
                <td class="name-cell">${escHtml(e.participant_name)}</td>
                <td class="email-cell">${escHtml(e.participant_email)}</td>
                <td class="action-cell">
                  <button class="btn btn-danger btn-small" data-enroll-id="${e.id}">Remove</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    participantList.querySelectorAll('[data-enroll-id]').forEach(btn => {
      btn.addEventListener('click', async () => {
        await fetch(`${API}/enrollments/${btn.dataset.enrollId}`, { method: 'DELETE' });
        renderDetail();
      });
    });
  }

  const full = count >= w.capacity;
  enrollForm.querySelector('button[type="submit"]').disabled = full;
  enrollForm.querySelector('button[type="submit"]').textContent = full ? 'Workshop Full' : 'Enroll';
}

function selectWorkshop(id) {
  selectedWorkshopId = id;
  workshopListView.classList.add('hidden');
  workshopDetailView.classList.remove('hidden');
  renderDetail();
}

function showListView() {
  selectedWorkshopId = null;
  workshopDetailView.classList.add('hidden');
  workshopListView.classList.remove('hidden');
  renderWorkshopList();
}

function openModal(workshop) {
  editingWorkshopId = workshop ? workshop.id : null;
  modalTitle.textContent = workshop ? 'Edit Workshop' : 'Add Workshop';
  workshopName.value = workshop ? workshop.name : '';
  workshopDate.value = workshop ? workshop.date : '';
  workshopDesc.value = workshop ? (workshop.description || '') : '';
  workshopCapacity.value = workshop ? workshop.capacity : 20;
  modalOverlay.classList.remove('hidden');
}

function closeModal() {
  modalOverlay.classList.add('hidden');
  workshopForm.reset();
  editingWorkshopId = null;
}

workshopForm.addEventListener('submit', async e => {
  e.preventDefault();
  const name = workshopName.value.trim();
  const date = workshopDate.value;
  const description = workshopDesc.value.trim();
  const capacity = parseInt(workshopCapacity.value, 10);

  if (!name || !date || !capacity) return;

  const body = { name, date, description, capacity };

  if (editingWorkshopId) {
    await fetch(`${API}/workshops/${editingWorkshopId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } else {
    await fetch(`${API}/workshops`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  closeModal();
  if (selectedWorkshopId) { renderDetail(); } else { renderWorkshopList(); }
});

enrollForm.addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('participantName').value.trim();
  const email = $('participantEmail').value.trim();
  if (!name || !email || !selectedWorkshopId) return;

  const res = await fetch(`${API}/enrollments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workshopId: selectedWorkshopId, participantName: name, participantEmail: email }),
  });

  if (res.status === 409) {
    alert('Workshop is full.');
    return;
  }

  enrollForm.reset();
  renderDetail();
});

$('addWorkshopBtn').addEventListener('click', () => openModal(null));
$('cancelModalBtn').addEventListener('click', closeModal);
modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) closeModal(); });
$('backBtn').addEventListener('click', showListView);

function escHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

renderWorkshopList();
