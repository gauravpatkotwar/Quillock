/*
 * OpenClaw Call — WebRTC signaling server
 *
 * Relays SDP offers/answers and ICE candidates between call peers.
 * Rooms are keyed by a call ID. Any two peers in the same room can signal.
 */
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");

const app = express();
app.use(cors());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*", // tighten this in production: e.g. your website domain
    methods: ["GET", "POST"],
  },
});

const PORT = process.env.PORT || 3001;

// In-memory room state (resets on restart — fine for local testing)
const rooms = new Map();

io.on("connection", (socket) => {
  console.log("peer connected:", socket.id);

  socket.on("join-room", ({ roomId }) => {
    socket.join(roomId);
    if (!rooms.has(roomId)) rooms.set(roomId, new Set());
    rooms.get(roomId).add(socket.id);
    socket.to(roomId).emit("peer-joined", { peerId: socket.id });
    console.log(`peer ${socket.id} joined room ${roomId}`);
  });

  socket.on("leave-room", ({ roomId }) => {
    socket.leave(roomId);
    const room = rooms.get(roomId);
    if (room) {
      room.delete(socket.id);
      if (room.size === 0) rooms.delete(roomId);
    }
    socket.to(roomId).emit("peer-left", { peerId: socket.id });
  });

  // Relay an SDP offer from caller → callee
  socket.on("sdp-offer", ({ roomId, targetPeerId, sdp }) => {
    socket.to(targetPeerId).emit("sdp-offer", {
      fromPeerId: socket.id,
      sdp,
    });
  });

  // Relay an SDP answer from callee → caller
  socket.on("sdp-answer", ({ roomId, targetPeerId, sdp }) => {
    socket.to(targetPeerId).emit("sdp-answer", {
      fromPeerId: socket.id,
      sdp,
    });
  });

  // Relay ICE candidates in both directions
  socket.on("ice-candidate", ({ roomId, targetPeerId, candidate }) => {
    socket.to(targetPeerId).emit("ice-candidate", {
      fromPeerId: socket.id,
      candidate,
    });
  });

  socket.on("call-ended", ({ roomId, targetPeerId }) => {
    socket.to(targetPeerId).emit("call-ended", {
      fromPeerId: socket.id,
    });
  });

  socket.on("disconnect", () => {
    console.log("peer disconnected:", socket.id);
    rooms.forEach((members, roomId) => {
      if (members.has(socket.id)) {
        members.delete(socket.id);
        if (members.size === 0) {
          rooms.delete(roomId);
        } else {
          socket.to(roomId).emit("peer-left", { peerId: socket.id });
        }
      }
    });
  });
});

server.listen(PORT, () => {
  console.log(`Signaling server listening on http://localhost:${PORT}`);
});
