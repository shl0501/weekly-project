import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';

const app = express();
const server = createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const ROOM_IDS = new Set(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
const rooms = {}; // { roomId: [socket, ...] }

io.on('connection', (socket) => {
  socket.on('joinRoom', ({ roomId, userId }) => {
    const id = String(roomId);
    if (!ROOM_IDS.has(id)) {
      socket.emit('error', { message: 'Invalid room' });
      return;
    }

    if (!rooms[id]) rooms[id] = [];
    rooms[id].push(socket);
    socket.roomId = id;
    socket.userId = userId || socket.id;
    socket.x = 400;
    socket.y = 300;

    socket.join(id);

    const existingPlayers = rooms[id]
      .filter((s) => s !== socket)
      .map((s) => ({ userId: s.userId, x: s.x ?? 400, y: s.y ?? 300 }));

    socket.emit('existingPlayers', existingPlayers);
    socket.to(id).emit('newPlayer', { userId: socket.userId, x: 400, y: 300 });

    console.log(`[room ${id}] ${socket.userId} joined (${rooms[id].length} in room)`);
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
