// Maxfiy: server faqat shifrlangan xabarni uzatadi. Xabar matnini o'qiy olmaydi va saqlamaydi.
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e6 });
app.use(express.static('public'));

const users = new Map(); // telefon -> { pub, name, color, sticker, sid }
const queue = new Map(); // telefon -> [shifrlangan xabarlar] (faqat oflayn odam uchun, yetkazilgach o'chadi)

const okPhone = (p) => typeof p === 'string' && /^\+?\d{9,15}$/.test(p);
const okColor = (c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);
const clean = (s, n) => String(s || '').slice(0, n);

io.on('connection', (socket) => {
  socket.on('register', (p, cb) => {
    if (!p || !okPhone(p.phone)) return cb({ error: "Telefon raqami noto'g'ri" });
    if (!okColor(p.color) || typeof p.pub !== 'object') return cb({ error: "Ma'lumot noto'g'ri" });
    const old = users.get(p.phone);
    // Prototipda SMS tasdiqlash yo'q. Haqiqiy versiyada shu yerda SMS kod tekshiriladi.
    users.set(p.phone, {
      pub: p.pub, name: clean(p.name, 30), color: p.color, sticker: clean(p.sticker, 8), sid: socket.id,
    });
    socket.phone = p.phone;
    (queue.get(p.phone) || []).forEach((m) => socket.emit('msg', m));
    queue.delete(p.phone);
    cb({ ok: true, replaced: !!old });
  });

  socket.on('lookup', (phone, cb) => {
    const u = okPhone(phone) && users.get(phone);
    cb(u ? { phone, pub: u.pub, name: u.name, color: u.color, sticker: u.sticker } : null);
  });

  socket.on('send', (m) => {
    if (!socket.phone || !m || !okPhone(m.to)) return;
    const msg = { from: socket.phone, iv: clean(m.iv, 40), ct: clean(m.ct, 20000), t: Date.now() };
    const target = users.get(m.to);
    const live = target && io.sockets.sockets.get(target.sid);
    if (live) return live.emit('msg', msg);
    const q = queue.get(m.to) || [];
    if (q.length < 200) q.push(msg);
    queue.set(m.to, q);
  });

  socket.on('disconnect', () => {
    const u = socket.phone && users.get(socket.phone);
    if (u && u.sid === socket.id) u.sid = null;
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Maxfiy ishga tushdi: http://localhost:${PORT}`));
