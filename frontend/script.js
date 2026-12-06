// script.js — shared frontend code. Each section only runs on the page that has its elements,
// so this one file can be loaded by every page.
//   index.html        -> office directory table loaded from the backend
//   FAQ.html          -> FAQ list loaded from the backend
//   roombooking.html  -> room availability check + booking form submission

(function () {
  // If the page is served by the Express server (port 3000) use relative URLs;
  // otherwise (e.g. VS Code Live Server) point at the backend directly.
  const API_BASE = window.location.port === '3000' ? '' : 'http://localhost:3000';

  async function apiGet(path) {
    const response = await fetch(API_BASE + path);
    if (!response.ok) throw new Error('Request failed: ' + response.status);
    return response.json();
  }

  // ======================================================
  // Home page: office directory
  // The rows already in index.html stay as a fallback if the server is not running.
  // ======================================================
  function initOfficeDirectory() {
    const tbody = document.querySelector('.office-table tbody');
    if (!tbody) return;

    apiGet('/api/offices')
      .then((offices) => {
        if (!Array.isArray(offices) || offices.length === 0) return;
        tbody.textContent = '';
        offices.forEach((office) => {
          const row = document.createElement('tr');
          [office.name, office.room, office.phone].forEach((value) => {
            const cell = document.createElement('td');
            cell.textContent = value;
            row.appendChild(cell);
          });
          tbody.appendChild(row);
        });
      })
      .catch(() => { /* keep the built-in rows */ });
  }

  // ======================================================
  // FAQ page
  // The questions already in FAQ.html stay as a fallback if the server is not running.
  // ======================================================
  function initFaq() {
    const list = document.querySelector('.faq-list');
    if (!list) return;

    apiGet('/api/faqs')
      .then((faqs) => {
        if (!Array.isArray(faqs) || faqs.length === 0) return;
        list.textContent = '';
        faqs.forEach((faq) => {
          const item = document.createElement('details');
          item.className = 'faq-item';
          const summary = document.createElement('summary');
          summary.textContent = faq.question;
          const answer = document.createElement('p');
          answer.textContent = faq.answer;
          item.append(summary, answer);
          list.appendChild(item);
        });
      })
      .catch(() => { /* keep the built-in questions */ });
  }

  // ======================================================
  // Room booking page
  // ======================================================
  function initBookingForm() {
    const form = document.querySelector('#booking-form');
    if (!form) return;

    const fields = {
      name: form.querySelector('#requester-name'),
      email: form.querySelector('#requester-email'),
      roomId: form.querySelector('#room'),
      date: form.querySelector('#booking-date'),
      startTime: form.querySelector('#start-time'),
      endTime: form.querySelector('#end-time'),
      attendees: form.querySelector('#attendees'),
      purpose: form.querySelector('#purpose'),
    };
    const statusMessage = form.querySelector('#form-status');
    const submitButton = form.querySelector('.booking-submit');

    function showStatus(text, type) {
      statusMessage.textContent = text;
      statusMessage.style.color =
        type === 'success' ? '#1e6b2e' : type === 'error' ? '#960C22' : '#4b4f51';
    }

    // ---- Availability check (runs as the person picks a room, date and times) ----
    let latestCheck = 0; // ignore out-of-date responses if the person keeps changing fields

    async function checkAvailability() {
      const { roomId, date, startTime, endTime } = fields;
      if (!roomId.value || !date.value || !startTime.value || !endTime.value) return;
      if (endTime.value <= startTime.value) return; // the page already shows this error

      const thisCheck = ++latestCheck;
      const params = new URLSearchParams({
        roomId: roomId.value,
        date: date.value,
        startTime: startTime.value,
        endTime: endTime.value,
      });

      showStatus('Checking availability...', 'info');
      try {
        const response = await fetch(`${API_BASE}/api/availability?${params}`);
        const data = await response.json();
        if (thisCheck !== latestCheck) return;
        showStatus(data.message, data.available ? 'success' : 'error');
      } catch (err) {
        if (thisCheck !== latestCheck) return;
        showStatus('Could not reach the booking server. Please make sure it is running and try again.', 'error');
      }
    }

    ['roomId', 'date', 'startTime', 'endTime'].forEach((key) => {
      fields[key].addEventListener('change', checkAvailability);
    });

    // ---- Submit the booking request ----
    form.addEventListener('submit', async (event) => {
      event.preventDefault();

      // Uses the page's built-in checks (capacity, end time after start time, required fields)
      if (!form.reportValidity()) return;

      const payload = {
        name: fields.name.value.trim(),
        email: fields.email.value.trim(),
        roomId: fields.roomId.value,
        date: fields.date.value,
        startTime: fields.startTime.value,
        endTime: fields.endTime.value,
        attendees: Number(fields.attendees.value),
        purpose: fields.purpose.value.trim(),
      };

      latestCheck++; // cancel any availability check still in flight
      submitButton.disabled = true;
      showStatus('Submitting your request...', 'info');

      try {
        const response = await fetch(`${API_BASE}/api/book`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await response.json();

        if (data.status === 'confirmed') {
          showStatus(`${data.message} Your booking ID is ${data.booking.bookingId}.`, 'success');
          form.reset();
        } else {
          showStatus(data.message || 'Your booking request was declined.', 'error');
        }
      } catch (err) {
        showStatus('Could not reach the booking server. Please make sure it is running and try again.', 'error');
      } finally {
        submitButton.disabled = false;
      }
    });
  }

  initOfficeDirectory();
  initFaq();
  initBookingForm();
})();
