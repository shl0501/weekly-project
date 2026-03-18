import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';

const app = express();
const server = createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const ROOM_IDS = new Set(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
const rooms = {}; // { roomId: [socket, ...] }

io.on('connection', (socket) => {
  socket.on('joinRoom', ({ roomId, userId, characterKey }) => {
    const id = String(roomId);
    if (!ROOM_IDS.has(id)) {
      socket.emit('error', { message: 'Invalid room' });
      return;
    }

    if (!rooms[id]) rooms[id] = [];
    rooms[id].push(socket);
    socket.roomId = id;
    socket.userId = userId || socket.id;
    socket.characterKey = characterKey || 'character1';
    socket.x = 400;
    socket.y = 300;
    socket.lastDir = 'down';
    socket.isMoving = false;
    socket.flipX = false;

    socket.join(id);

    const existingPlayers = rooms[id]
      .filter((s) => s !== socket)
      .map((s) => ({
        userId: s.userId,
        x: s.x ?? 400,
        y: s.y ?? 300,
        characterKey: s.characterKey || 'character1',
        lastDir: s.lastDir ?? 'down',
        isMoving: s.isMoving ?? false,
        flipX: s.flipX ?? false,
      }));

    socket.emit('existingPlayers', existingPlayers);
    socket.to(id).emit('newPlayer', {
      userId: socket.userId,
      x: 400,
      y: 300,
      characterKey: socket.characterKey,
      lastDir: 'down',
      isMoving: false,
      flipX: false,
    });

    console.log(`[room ${id}] ${socket.userId} joined (${rooms[id].length} in room)`);
  });

  socket.on('move', (data) => {
    socket.x = data.x;
    socket.y = data.y;
    socket.lastDir = data.lastDir ?? socket.lastDir;
    socket.isMoving = data.isMoving ?? false;
    socket.flipX = data.flipX ?? false;
    if (socket.roomId) {
      socket.to(socket.roomId).emit('playerMove', {
        userId: socket.userId,
        x: data.x,
        y: data.y,
        lastDir: socket.lastDir,
        isMoving: socket.isMoving,
        flipX: socket.flipX,
      });
    }
  });

  socket.on('disconnect', () => {
    const id = socket.roomId;
    if (id && rooms[id]) {
      rooms[id] = rooms[id].filter((s) => s !== socket);
      if (rooms[id].length === 0) delete rooms[id];
      socket.to(id).emit('playerLeft', { userId: socket.userId });
      console.log(`[room ${id}] ${socket.userId} left`);
    }
  });
});

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`Socket server http://localhost:${PORT}`);
});
