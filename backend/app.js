// app.js — Node.js + Express backend for the UH Sugar Land Student Center site
// Setup:  npm init -y && npm install express cors
// Run:    node app.js   ->   http://localhost:3000/roombooking.html

const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend'); // HTML/CSS/images live in the frontend folder

// ---------- Middleware ----------
app.use(cors());                                  // lets the page call the API even if opened from another origin (e.g. Live Server)
app.use(express.json());                          // parse JSON request bodies
app.use(express.urlencoded({ extended: true }));  // parse regular form posts too
app.use(express.static(FRONTEND_DIR));            // serves index.html, roombooking.html, style.css, script.js, logo.png, etc.

// ---------- Rooms (ids and capacities match the <select> in roombooking.html) ----------
const rooms = {
  'room-a': { id: 'room-a', name: 'Room A', capacity: 12 },
  'room-b': { id: 'room-b', name: 'Room B', capacity: 20 },
  'room-c': { id: 'room-c', name: 'Room C', capacity: 30 },
  'room-d': { id: 'room-d', name: 'Room D', capacity: 60 },
  'room-e': { id: 'room-e', name: 'Room E', capacity: 100 },
};

// ---------- Temporary storage for booked rooms (cleared when the server restarts) ----------
// bookings = {
//   'room-a': [ { bookingId, name, email, date, startTime, endTime, attendees, purpose, createdAt }, ... ],
//   'room-b': [], ...
// }
const bookings = {};
Object.keys(rooms).forEach((id) => { bookings[id] = []; });

let nextBookingNumber = 1;

// ---------- Content for the home page and FAQ page ----------
const offices = [
  { name: 'Student Center Administration', room: '111', phone: '111-111-1111' },
  { name: 'Campus Recreation', room: '222', phone: '222-222-2222' },
  { name: 'Center for Student Involvement', room: '333', phone: '333-333-3333' },
  { name: 'Conference and Event Services', room: '444', phone: '444-444-4444' },
  { name: 'Dean of Students Office', room: '555', phone: '555-555-5555' },
  { name: 'Student Activities', room: '676', phone: '676-767-6767' },
  { name: 'Student Organizations', room: '777', phone: '777-777-7777' },
  { name: 'Student Government Association', room: '888', phone: '888-888-8888' },
  { name: 'Center for Fraternity and Sorority Life', room: '999', phone: '999-999-9999' },
  { name: 'Veteran Services', room: '101', phone: '101-010-1010' },
  { name: 'Commuter Student Services', room: '404', phone: '404-404-4040' },
  { name: 'International Student Services', room: '420', phone: '420-420-4200' },
  { name: 'Student Media', room: '123', phone: '123-123-1234' },
  { name: 'UH Dining Services', room: '456', phone: '456-456-4567' },
  { name: 'UH Bookstore', room: '789', phone: '789-789-7890' },
];

const faqs = [
  { question: 'Where do I go for academic advising?', answer: "Advising is handled by your college, not a central office. The Info Desk can point you to the right building based on your major, or you can check uh.edu for your specific college's advising page." },
  { question: 'Where do I report a lost item?', answer: 'Start at the Info Desk in the Student Centers. They can check for items found in the building or direct you to UHPD for items lost elsewhere on campus.' },
  { question: 'Where do I go for IT help?', answer: 'The UIT Technology Commons is located in the basement of M.D. Anderson Library, across from the Student Centers. Walk-in services are 8:00 AM - 8:00 PM M-F. You can also call at 713-743-1411.' },
  { question: 'Where is the Office of Admissions?', answer: 'The Office of Admissions is in the Welcome Center at 4434 University Drive. Their hours are 8:00 AM - 5:00 PM M-Th and 8:30 AM - 5:00 PM on Fridays. You can also call at 713-743-1010.' },
  { question: 'Where do I get my Cougar Card?', answer: 'The Cougar Card Office is in the Welcome Center at 4434 University Drive. For more information please refer to the Cougar Card section in your UH Go App.' },
];

// ---------- Helpers ----------
function isValidDate(str) {
  // Expects YYYY-MM-DD (the value format of <input type="date">)
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const d = new Date(str + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === str;
}

function isValidTime(str) {
  // Expects HH:MM in 24-hour format (the value format of <input type="time">)
  return typeof str === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(str);
}

function localDateString(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function localTimeString(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function to12Hour(time) {
  const [h, m] = time.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${suffix}`;
}

// Two bookings on the same date overlap when each starts before the other ends.
// Back-to-back bookings (one ends at 10:00, next starts at 10:00) are allowed.
// "HH:MM" strings compare correctly as plain strings.
function findConflicts(roomId, date, startTime, endTime) {
  return bookings[roomId].filter(
    (b) => b.date === date && startTime < b.endTime && endTime > b.startTime
  );
}

// Validates the room/date/time part of a request. Returns an error string or null.
function validateSlot({ roomId, date, startTime, endTime }) {
  if (typeof roomId !== 'string' || !Object.prototype.hasOwnProperty.call(rooms, roomId)) {
    return 'Please select a valid room.';
  }
  if (!isValidDate(date)) return 'Please provide a valid date.';
  if (!isValidTime(startTime) || !isValidTime(endTime)) return 'Please provide valid start and end times.';
  if (endTime <= startTime) return 'End time must be later than start time.';

  const today = localDateString();
  if (date < today) return 'The booking date cannot be in the past.';
  if (date === today && startTime < localTimeString()) return 'The start time has already passed today.';

  return null;
}

function slotDescription(roomId, date, startTime, endTime) {
  return `${rooms[roomId].name} on ${date} from ${to12Hour(startTime)} to ${to12Hour(endTime)}`;
}

function describeConflicts(conflicts) {
  return conflicts.map((b) => `${to12Hour(b.startTime)}–${to12Hour(b.endTime)}`).join(', ');
}

// ---------- Routes ----------

// GET /api/offices — office directory for index.html
app.get('/api/offices', (req, res) => {
  res.json(offices);
});

// GET /api/faqs — questions and answers for FAQ.html
app.get('/api/faqs', (req, res) => {
  res.json(faqs);
});

// GET /api/rooms — list of rooms and capacities
app.get('/api/rooms', (req, res) => {
  res.json(Object.values(rooms));
});

// GET /api/availability?roomId=room-a&date=2026-12-10&startTime=09:00&endTime=10:30
// Checks whether a room is free for the requested time slot.
app.get('/api/availability', (req, res) => {
  const { roomId, date, startTime, endTime } = req.query;

  const error = validateSlot({ roomId, date, startTime, endTime });
  if (error) return res.status(400).json({ available: false, message: error });

  const conflicts = findConflicts(roomId, date, startTime, endTime);
  if (conflicts.length > 0) {
    return res.json({
      available: false,
      message: `${rooms[roomId].name} is not available at that time. Already booked: ${describeConflicts(conflicts)}.`,
      bookedSlots: conflicts.map((b) => ({ startTime: b.startTime, endTime: b.endTime })),
    });
  }

  res.json({
    available: true,
    message: `${slotDescription(roomId, date, startTime, endTime)} is available.`,
  });
});

// GET /api/bookings?roomId=room-a&date=2026-12-10
// Lists booked time slots (times only, no personal details). Both query params are optional filters.
app.get('/api/bookings', (req, res) => {
  const { roomId, date } = req.query;
  if (roomId && !Object.prototype.hasOwnProperty.call(rooms, roomId)) {
    return res.status(400).json({ message: 'Unknown room.' });
  }

  const ids = roomId ? [roomId] : Object.keys(rooms);
  const slots = [];
  ids.forEach((id) => {
    bookings[id]
      .filter((b) => !date || b.date === date)
      .forEach((b) => slots.push({ roomId: id, room: rooms[id].name, date: b.date, startTime: b.startTime, endTime: b.endTime }));
  });
  res.json(slots);
});

// POST /api/book — process the room booking form
app.post('/api/book', (req, res) => {
  const { name, email, roomId, date, startTime, endTime, attendees, purpose } = req.body || {};
  const decline = (status, message) => res.status(status).json({ status: 'declined', message });

  // Contact + event details
  if (typeof name !== 'string' || !name.trim() || name.length > 100) {
    return decline(400, 'Please enter your name (up to 100 characters).');
  }
  if (typeof email !== 'string' || email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)) {
    return decline(400, 'Please enter a valid email address.');
  }
  if (typeof purpose !== 'string' || !purpose.trim() || purpose.length > 500) {
    return decline(400, 'Please describe the event purpose (up to 500 characters).');
  }

  // Room, date and times
  const slotError = validateSlot({ roomId, date, startTime, endTime });
  if (slotError) return decline(400, slotError);

  // Capacity
  const guestCount = Number(attendees);
  if (!Number.isInteger(guestCount) || guestCount < 1) {
    return decline(400, 'Please enter a valid number of attendees.');
  }
  const room = rooms[roomId];
  if (guestCount > room.capacity) {
    return decline(400, `${room.name} holds up to ${room.capacity} attendees. Choose a larger room or reduce the attendee count.`);
  }

  // Availability check (check + save happen in one synchronous step, so two requests can't double-book)
  const conflicts = findConflicts(roomId, date, startTime, endTime);
  if (conflicts.length > 0) {
    return decline(
      409,
      `Sorry, ${room.name} is not available at that time. Already booked: ${describeConflicts(conflicts)}. Please choose another time or room.`
    );
  }

  // Save the booking
  const booking = {
    bookingId: 'BK' + String(nextBookingNumber++).padStart(4, '0'),
    name: name.trim(),
    email: email.trim(),
    roomId,
    date,
    startTime,
    endTime,
    attendees: guestCount,
    purpose: purpose.trim(),
    createdAt: new Date().toISOString(),
  };
  bookings[roomId].push(booking);

  res.status(201).json({
    status: 'confirmed',
    message: `Booking confirmed: ${slotDescription(roomId, date, startTime, endTime)}.`,
    booking: { ...booking, room: room.name },
  });
});

// Home page
app.get('/', (req, res) => {
  res.sendFile(path.join(FRONTEND_DIR, 'index.html'));
});

// ---------- Start ----------
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
