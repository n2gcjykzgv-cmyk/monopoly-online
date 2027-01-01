const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const COLORS = ['#e74c3c', '#3498db', '#f1c40f', '#2ecc71'];

function createBoard() {
  return [
    { id: 0, name: 'BAŞLANGIÇ', type: 'start', pos: [6, 6] },
    { id: 1, name: 'Aydın', type: 'prop', price: 60, rent: 15, houseCost: 50, group: 'mor', color: '#8e44ad', houses: 0, mortgaged: false, pos: [6, 5] },
    { id: 2, name: 'ŞANS', type: 'chance', pos: [6, 4] },
    { id: 3, name: 'Muğla', type: 'prop', price: 80, rent: 20, houseCost: 50, group: 'mor', color: '#8e44ad', houses: 0, mortgaged: false, pos: [6, 3] },
    { id: 4, name: 'Vergi', type: 'tax', amount: 100, pos: [6, 2] },
    { id: 5, name: 'ZİYARET', type: 'jail', pos: [6, 1] },
    { id: 6, name: 'Bursa', type: 'prop', price: 120, rent: 30, houseCost: 75, group: 'turuncu', color: '#e67e22', houses: 0, mortgaged: false, pos: [5, 1] },
    { id: 7, name: 'Eskişehir', type: 'prop', price: 140, rent: 35, houseCost: 75, group: 'turuncu', color: '#e67e22', houses: 0, mortgaged: false, pos: [4, 1] },
    { id: 8, name: 'KAMU FONU', type: 'chance', pos: [3, 1] },
    { id: 9, name: 'Adana', type: 'prop', price: 160, rent: 40, houseCost: 75, group: 'turuncu', color: '#e67e22', houses: 0, mortgaged: false, pos: [2, 1] },
    { id: 10, name: 'ÜCRETSİZ PARK', type: 'park', pos: [1, 1] },
    { id: 11, name: 'Trabzon', type: 'prop', price: 200, rent: 50, houseCost: 100, group: 'kirmizi', color: '#e74c3c', houses: 0, mortgaged: false, pos: [1, 2] },
    { id: 12, name: 'ŞANS', type: 'chance', pos: [1, 3] },
    { id: 13, name: 'Gaziantep', type: 'prop', price: 220, rent: 55, houseCost: 100, group: 'kirmizi', color: '#e74c3c', houses: 0, mortgaged: false, pos: [1, 4] },
    { id: 14, name: 'Konya', type: 'prop', price: 240, rent: 60, houseCost: 100, group: 'kirmizi', color: '#e74c3c', houses: 0, mortgaged: false, pos: [1, 5] },
    { id: 15, name: 'HAPSE GİR', type: 'gotojail', pos: [1, 6] },
    { id: 16, name: 'Antalya', type: 'prop', price: 280, rent: 75, houseCost: 150, group: 'mavi', color: '#0984e3', houses: 0, mortgaged: false, pos: [2, 6] },
    { id: 17, name: 'İzmir', type: 'prop', price: 320, rent: 85, houseCost: 150, group: 'mavi', color: '#0984e3', houses: 0, mortgaged: false, pos: [3, 6] },
    { id: 18, name: 'Ankara', type: 'prop', price: 350, rent: 95, houseCost: 200, group: 'yesil', color: '#00b894', houses: 0, mortgaged: false, pos: [4, 6] },
    { id: 19, name: 'İstanbul', type: 'prop', price: 400, rent: 120, houseCost: 200, group: 'yesil', color: '#00b894', houses: 0, mortgaged: false, pos: [5, 6] },
  ];
}

const rooms = {};

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms[code] ? makeRoomCode() : code;
}

function addLog(room, msg) {
  room.logs.unshift(msg);
  if (room.logs.length > 80) room.logs.pop();
}

function getRent(cell) {
  if (cell.mortgaged) return 0;
  const mult = [1, 2, 3, 4, 5, 7][cell.houses || 0];
  return cell.rent * mult;
}

function hasFullGroup(room, playerId, group) {
  return room.board.filter(c => c.group === group).every(c => c.owner === playerId && !c.mortgaged);
}

function checkBankruptcy(room, p) {
  if (p.money < 0) {
    p.bankrupt = true;
    p.props.forEach(id => {
      const c = room.board[id];
      delete c.owner;
      c.houses = 0;
      c.mortgaged = false;
    });
    p.props = [];
    addLog(room, `💀 <b>${p.name}</b> iflas etti!`);
    const alive = room.players.filter(x => !x.bankrupt);
    if (alive.length === 1) {
      room.winner = alive[0].name;
      addLog(room, `🏆 <b>${alive[0].name}</b> oyunu kazandı!`);
    }
  }
}

function broadcast(roomId) {
  const room = rooms[roomId];
  if (!room) return;
  io.to(roomId).emit('stateUpdate', {
    roomId,
    started: room.started,
    winner: room.winner,
    players: room.players.map(p => ({
      id: p.id, name: p.name, color: p.color, money: p.money,
      pos: p.pos, props: p.props, bankrupt: p.bankrupt, jailTurns: p.jailTurns
    })),
    board: room.board,
    currentPlayer: room.currentPlayer,
    canRoll: room.canRoll,
    canBuy: room.canBuy,
    canEnd: room.canEnd,
    diceText: room.diceText,
    pendingTrade: room.pendingTrade,
    logs: room.logs
  });
}

io.on('connection', (socket) => {
  socket.on('createRoom', ({ name }) => {
    const roomId = makeRoomCode();
    const playerName = (name || 'Oyuncu 1').trim().slice(0, 16);
    rooms[roomId] = {
      id: roomId,
      started: false,
      winner: null,
      players: [{
        socketId: socket.id, id: 0, name: playerName, color: COLORS[0],
        money: 1500, pos: 0, props: [], bankrupt: false, jailTurns: 0
      }],
      board: createBoard(),
      currentPlayer: 0,
      doubleCount: 0,
      canRoll: true,
      canBuy: false,
      canEnd: false,
      diceText: '🎲 - -',
      pendingTrade: null,
      logs: [`🎮 Oda <b>${roomId}</b> kuruldu.`]
    };
    socket.join(roomId);
    socket.emit('joinedRoom', { roomId, playerId: 0 });
    broadcast(roomId);
  });

  socket.on('joinRoom', ({ roomId, name }) => {
    const code = (roomId || '').trim().toUpperCase();
    const room = rooms[code];
    if (!room) return socket.emit('errorMsg', 'Oda bulunamadı.');
    if (room.started) return socket.emit('errorMsg', 'Oyun zaten başladı.');
    if (room.players.length >= 4) return socket.emit('errorMsg', 'Oda dolu (en fazla 4 kişi).');

    const id = room.players.length;
    const playerName = (name || `Oyuncu ${id + 1}`).trim().slice(0, 16);
    room.players.push({
      socketId: socket.id, id, name: playerName, color: COLORS[id],
      money: 1500, pos: 0, props: [], bankrupt: false, jailTurns: 0
    });
    addLog(room, `➕ <b>${playerName}</b> odaya katıldı.`);
    socket.join(code);
    socket.emit('joinedRoom', { roomId: code, playerId: id });
    broadcast(code);
  });

  socket.on('startGame', ({ roomId }) => {
    const room = rooms[roomId];
    if (!room || room.players[0]?.socketId !== socket.id) return;
    if (room.players.length < 2) return socket.emit('errorMsg', 'En az 2 oyuncu gerekli.');
    room.started = true;
    addLog(room, '🚀 Oyun başladı! Herkese 1500₺ verildi.');
    broadcast(roomId);
  });

  socket.on('rollDice', ({ roomId }) => {
    const room = rooms[roomId];
    if (!room || !room.started || room.winner || !room.canRoll) return;
    const p = room.players[room.currentPlayer];
    if (p.socketId !== socket.id || p.bankrupt) return;

    room.canRoll = false;
    room.canBuy = false;

    if (p.jailTurns > 0) {
      p.jailTurns--;
      addLog(room, `🔒 <b>${p.name}</b> hapiste bir tur bekledi.`);
      room.canEnd = true;
      broadcast(roomId);
      return;
    }

    const d1 = Math.floor(Math.random() * 6) + 1;
    const d2 = Math.floor(Math.random() * 6) + 1;
    const total = d1 + d2;
    const isDouble = d1 === d2;
    room.diceText = `🎲 ${d1} + ${d2} = ${total}`;

    if (isDouble) {
      room.doubleCount++;
      if (room.doubleCount >= 3) {
        p.pos = 5;
        p.jailTurns = 1;
        room.doubleCount = 0;
        addLog(room, `🚨 <b>${p.name}</b> 3 kez üst üste çift attı ve HAPSE girdi!`);
        room.canEnd = true;
        broadcast(roomId);
        return;
      }
    } else {
      room.doubleCount = 0;
    }

    const oldPos = p.pos;
    p.pos = (p.pos + total) % room.board.length;
    if (p.pos < oldPos) {
      p.money += 200;
      addLog(room, `💰 <b>${p.name}</b> Başlangıçtan geçti (+200₺).`);
    }

    const cell = room.board[p.pos];
    addLog(room, `<b>${p.name}</b> ${total} attı${isDouble ? ' (ÇİFT!)' : ''} → <b>${cell.name}</b>`);

    if (cell.type === 'prop') {
      if (cell.owner === undefined) {
        if (p.money >= cell.price) room.canBuy = true;
      } else if (cell.owner !== p.id && !cell.mortgaged) {
        const owner = room.players[cell.owner];
        const rent = getRent(cell);
        p.money -= rent;
        owner.money += rent;
        addLog(room, `💸 <b>${p.name}</b>, ${owner.name}'e <b>${rent}₺</b> kira ödedi.`);
      }
    } else if (cell.type === 'tax') {
      p.money -= cell.amount;
      addLog(room, `🏛️ <b>${p.name}</b> <b>${cell.amount}₺</b> vergi ödedi.`);
    } else if (cell.type === 'gotojail') {
      p.pos = 5;
      p.jailTurns = 1;
      room.doubleCount = 0;
      addLog(room, `🚨 <b>${p.name}</b> hapse gönderildi!`);
    } else if (cell.type === 'chance') {
      const cards = [
        { txt: 'Yatırım değerlendi! +150₺', val: 150 },
        { txt: 'Hız cezası! -80₺', val: -80 },
        { txt: 'İkramiye! +200₺', val: 200 },
        { txt: 'Sağlık ödemesi! -100₺', val: -100 }
      ];
      const card = cards[Math.floor(Math.random() * cards.length)];
      p.money += card.val;
      addLog(room, `🃏 <b>Şans:</b> ${card.txt}`);
    }

    checkBankruptcy(room, p);

    if (isDouble && p.jailTurns === 0 && !p.bankrupt && !room.winner) {
      room.canRoll = true;
      room.canEnd = false;
      addLog(room, `🔁 <b>${p.name}</b> çift attı, tekrar zar atabilir!`);
    } else {
      room.canEnd = true;
    }

    broadcast(roomId);
  });

  socket.on('buyProperty', ({ roomId }) => {
    const room = rooms[roomId];
    if (!room || !room.canBuy) return;
    const p = room.players[room.currentPlayer];
    if (p.socketId !== socket.id) return;
    const cell = room.board[p.pos];
    if (cell.type === 'prop' && cell.owner === undefined && p.money >= cell.price) {
      p.money -= cell.price;
      cell.owner = p.id;
      p.props.push(cell.id);
      room.canBuy = false;
      addLog(room, `✅ <b>${p.name}</b>, <b>${cell.name}</b> mülkünü aldı.`);
      broadcast(roomId);
    }
  });

  socket.on('buildHouse', ({ roomId, cellId }) => {
    const room = rooms[roomId];
    if (!room || !room.started || room.winner) return;
    const p = room.players[room.currentPlayer];
    if (p.socketId !== socket.id) return;
    const cell = room.board[cellId];
    if (!cell || cell.owner !== p.id || !hasFullGroup(room, p.id, cell.group) || cell.houses >= 5) return;
    if (p.money < cell.houseCost) return;
    p.money -= cell.houseCost;
    cell.houses++;
    addLog(room, `🏗️ <b>${p.name}</b>, <b>${cell.name}</b> şehrine ${cell.houses === 5 ? '🏨 OTEL' : `🏠 ${cell.houses}. ev`} dikti.`);
    broadcast(roomId);
  });

  socket.on('toggleMortgage', ({ roomId, cellId }) => {
    const room = rooms[roomId];
    if (!room || !room.started || room.winner) return;
    const p = room.players[room.currentPlayer];
    if (p.socketId !== socket.id) return;
    const cell = room.board[cellId];
    if (!cell || cell.owner !== p.id) return;

    const mortVal = Math.floor(cell.price / 2);
    const unmortCost = Math.floor(mortVal * 1.1);
    if (!cell.mortgaged) {
      if (cell.houses > 0) return;
      cell.mortgaged = true;
      p.money += mortVal;
      addLog(room, `🏦 <b>${p.name}</b>, <b>${cell.name}</b> mülkünü ipotek etti (+${mortVal}₺).`);
    } else if (p.money >= unmortCost) {
      cell.mortgaged = false;
      p.money -= unmortCost;
      addLog(room, `🏦 <b>${p.name}</b>, <b>${cell.name}</b> ipoteğini kaldırdı (-${unmortCost}₺).`);
    }
    broadcast(roomId);
  });

  socket.on('sendTrade', ({ roomId, targetId, offerMoney, reqMoney, offerProps, reqProps }) => {
    const room = rooms[roomId];
    if (!room || room.pendingTrade) return;
    const from = room.players.find(pl => pl.socketId === socket.id);
    const to = room.players[targetId];
    if (!from || !to || from.id === to.id || from.bankrupt || to.bankrupt) return;

    offerMoney = Math.max(0, Number(offerMoney) || 0);
    reqMoney = Math.max(0, Number(reqMoney) || 0);
    if (offerMoney > from.money || reqMoney > to.money) return;

    room.pendingTrade = {
      fromId: from.id, toId: to.id,
      offerMoney, reqMoney,
      offerProps: (offerProps || []).filter(id => room.board[id]?.owner === from.id),
      reqProps: (reqProps || []).filter(id => room.board[id]?.owner === to.id)
    };
    addLog(room, `🤝 <b>${from.name}</b> → <b>${to.name}</b> takas teklifi gönderdi.`);
    broadcast(roomId);
  });

  socket.on('respondTrade', ({ roomId, accept }) => {
    const room = rooms[roomId];
    if (!room || !room.pendingTrade) return;
    const t = room.pendingTrade;
    const to = room.players[t.toId];
    const from = room.players[t.fromId];
    if (to.socketId !== socket.id) return;

    if (accept && from.money >= t.offerMoney && to.money >= t.reqMoney) {
      from.money = from.money - t.offerMoney + t.reqMoney;
      to.money = to.money - t.reqMoney + t.offerMoney;

      t.offerProps.forEach(id => {
        room.board[id].owner = to.id;
        from.props = from.props.filter(x => x !== id);
        to.props.push(id);
      });
      t.reqProps.forEach(id => {
        room.board[id].owner = from.id;
        to.props = to.props.filter(x => x !== id);
        from.props.push(id);
      });
      addLog(room, `✅ <b>${from.name}</b> ve <b>${to.name}</b> takası onaylandı!`);
    } else {
      addLog(room, `❌ <b>${to.name}</b> takası reddetti.`);
    }
    room.pendingTrade = null;
    broadcast(roomId);
  });

  socket.on('endTurn', ({ roomId }) => {
    const room = rooms[roomId];
    if (!room || !room.canEnd || room.winner) return;
    const p = room.players[room.currentPlayer];
    if (p.socketId !== socket.id) return;

    const alive = room.players.filter(x => !x.bankrupt);
    if (alive.length <= 1) return;

    room.doubleCount = 0;
    do {
      room.currentPlayer = (room.currentPlayer + 1) % room.players.length;
    } while (room.players[room.currentPlayer].bankrupt);

    room.canRoll = true;
    room.canBuy = false;
    room.canEnd = false;
    broadcast(roomId);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Sunucu çalışıyor: http://localhost:${PORT}`));
