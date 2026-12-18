// Quillock — WebRTC calling with real signaling via Socket.IO
// Connects to a signaling server (./server/server.js) to exchange SDP offers,
// answers, and ICE candidates between peers.

// Configurable signaling URL — set via window.SIGNALING_URL before this script loads
const SIGNALING_URL = window.SIGNALING_URL || "http://localhost:3001";

const webrtcModule = (ui) => {
  let localStream = null;
  let remoteStream = null;
  let peerConnection = null;
  let socket = null;
  let roomId = null;
  let myPeerId = null;
  let theirPeerId = null;
  let callType = "video"; // "video" | "voice"
  let micEnabled = true;
  let camEnabled = true;

  const configuration = {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
    ],
  };

  const els = {
    localVideo: document.getElementById("local-video"),
    remoteVideo: document.getElementById("remote-video"),
    toggleMic: document.getElementById("toggle-mic"),
    toggleCam: document.getElementById("toggle-cam"),
    toggleSpeaker: document.getElementById("toggle-speaker"),
    endCallBtn: document.getElementById("end-call-btn"),
    callStatus: document.getElementById("call-status"),
  };

  // ---- Device access ----
  async function startLocalMedia({ video = true, audio = true } = {}) {
    try {
      const constraints = {
        audio: audio ? { echoCancellation: true, noiseSuppression: true } : false,
        video: video ? { width: 1280, height: 720 } : false,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      localStream = stream;
      ui.setLocalStream(stream);
      els.localVideo.srcObject = stream;

      if (peerConnection) {
        stream.getTracks().forEach((track) => {
          peerConnection.addTrack(track, stream);
        });
      }

      micEnabled = audio;
      camEnabled = video;
      updateMicButton();
      updateCamButton();
      return stream;
    } catch (err) {
      console.error("Media access error:", err);
      ui.setCallStatus("Camera/microphone access denied");
      throw err;
    }
  }

  // ---- Peer connection ----
  function createPeerConnection() {
    const pc = new RTCPeerConnection(configuration);

    pc.onicecandidate = (event) => {
      if (event.candidate && socket && theirPeerId) {
        socket.emit("ice-candidate", {
          roomId,
          targetPeerId: theirPeerId,
          candidate: event.candidate,
        });
      }
    };

    pc.ontrack = (event) => {
      const [remoteTrack] = event.streams;
      remoteStream = remoteTrack;
      ui.setRemoteStream(remoteTrack);
      ui.setCallStatus("Connected");
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        ui.setCallStatus("Connected");
      } else if (
        pc.connectionState === "disconnected" ||
        pc.connectionState === "failed"
      ) {
        ui.setCallStatus("Call ended");
        setTimeout(() => ui.onCallEnded(), 1500);
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === "checking") {
        ui.setCallStatus("Connecting...");
      }
    };

    return pc;
  }

  async function addLocalTracks(pc) {
    if (!localStream) {
      await startLocalMedia({ video: callType === "video", audio: true });
    }
    localStream.getTracks().forEach((track) => {
      pc.addTrack(track, localStream);
    });
  }

  // ---- Signaling ----
  function connectSignaling() {
    socket = io(SIGNALING_URL, { transports: ["websocket", "polling"] });

    socket.on("connect", () => {
      myPeerId = socket.id;
      console.log("signaling connected, peerId:", myPeerId);
    });

    socket.on("disconnect", () => {
      console.log("signaling disconnected");
    });

    // Incoming SDP offer → this peer is being called
    socket.on("sdp-offer", async ({ fromPeerId, sdp }) => {
      theirPeerId = fromPeerId;
      roomId = `call-${Date.now()}`;
      socket.emit("join-room", { roomId });

      ui.setRemoteName("Incoming caller");
      ui.setCallStatus("Incoming call...");
      ui.onIncomingCall({
        name: "Incoming caller",
        mode: callType,
        avatar: "?",
      });
    });

    // Incoming SDP answer → the other peer accepted our call
    socket.on("sdp-answer", async ({ fromPeerId, sdp }) => {
      theirPeerId = fromPeerId;
      try {
        await peerConnection.setRemoteDescription(sdp);
        ui.setCallStatus("Connected");
      } catch (err) {
        console.error("setRemoteDescription answer failed:", err);
        ui.setCallStatus("Call failed");
      }
    });

    // Incoming ICE candidate
    socket.on("ice-candidate", async ({ fromPeerId, candidate }) => {
      if (!peerConnection) return;
      try {
        await peerConnection.addIceCandidate(candidate);
      } catch (err) {
        console.error("addIceCandidate failed:", err);
      }
    });

    // Remote peer ended the call
    socket.on("call-ended", () => {
      ui.setCallStatus("Call ended by peer");
      setTimeout(() => {
        endCall();
        ui.onCallEnded();
      }, 1500);
    });

    // Peer left the room
    socket.on("peer-left", ({ peerId }) => {
      if (peerId === theirPeerId) {
        ui.setCallStatus("Peer left");
        setTimeout(() => {
          endCall();
          ui.onCallEnded();
        }, 1500);
      }
    });
  }

  function signalSend(type, payload) {
    if (!socket || !theirPeerId || !roomId) return;
    socket.emit(type, { ...payload, roomId, targetPeerId: theirPeerId });
  }

  // ---- Outgoing call ----
  async function startOutgoingCall(contact) {
    callType = "video";
    theirPeerId = null;
    roomId = `call-${Date.now()}`;

    ui.showCallOverlay();
    ui.setCallStatus("Calling...");
    ui.setRemoteName(contact.name);

    try {
      await startLocalMedia({ video: true, audio: true });
      peerConnection = createPeerConnection();
      await addLocalTracks(peerConnection);

      socket.emit("join-room", { roomId });

      const offer = await peerConnection.createOffer();
      await peerConnection.setLocalDescription(offer);

      signalSend("sdp-offer", { sdp: offer });
      ui.setCallStatus("Waiting for contact to answer…");
    } catch (err) {
      ui.setCallStatus("Failed to start call");
      console.error(err);
    }
  }

  // ---- Incoming call handling ----
  async function acceptIncomingCall() {
    ui.showCallOverlay();
    ui.setCallStatus("Connecting…");

    try {
      await startLocalMedia({ video: callType === "video", audio: true });
      peerConnection = createPeerConnection();
      await addLocalTracks(peerConnection);

      const answer = await peerConnection.createAnswer();
      await peerConnection.setLocalDescription(answer);

      signalSend("sdp-answer", { sdp: answer });
      ui.setCallStatus("Connected");
    } catch (err) {
      ui.setCallStatus("Failed to join call");
      console.error(err);
    }
  }

  function declineIncomingCall() {
    signalSend("call-ended", {});
    endCall();
    ui.onCallEnded();
  }

  // ---- Call controls ----
  function toggleMic() {
    if (!localStream) return;
    micEnabled = !micEnabled;
    const audioTrack = localStream.getAudioTracks()[0];
    if (audioTrack) audioTrack.enabled = micEnabled;
    updateMicButton();
  }

  function toggleCam() {
    if (!localStream) return;
    camEnabled = !camEnabled;
    const videoTrack = localStream.getVideoTracks()[0];
    if (videoTrack) videoTrack.enabled = camEnabled;
    updateCamButton();
  }

  function toggleSpeaker() {
    const remoteVideo = els.remoteVideo;
    if (remoteVideo.setSinkId) {
      remoteVideo.setSinkId("").catch(() => {});
    }
  }

  function updateMicButton() {
    if (!els.toggleMic) return;
    els.toggleMic.textContent = micEnabled ? "🎤" : "🔇";
    els.toggleMic.classList.toggle("danger", !micEnabled);
  }

  function updateCamButton() {
    if (!els.toggleCam) return;
    els.toggleCam.textContent = camEnabled ? "📷" : "📷❌";
    els.toggleCam.classList.toggle("danger", !camEnabled);
  }

  // ---- End call ----
  function endCall() {
    try {
      if (socket && theirPeerId && roomId) {
        socket.emit("call-ended", { roomId, targetPeerId: theirPeerId });
      }
      if (peerConnection) {
        peerConnection.close();
        peerConnection = null;
      }
      if (localStream) {
        localStream.getTracks().forEach((t) => t.stop());
        localStream = null;
      }
      remoteStream = null;
      els.localVideo.srcObject = null;
      els.remoteVideo.srcObject = null;
      ui.setCallStatus("Call ended");
      micEnabled = true;
      camEnabled = true;
      updateMicButton();
      updateCamButton();
      theirPeerId = null;
      roomId = null;
    } catch (err) {
      console.error("End call error:", err);
    }
  }

  // ---- Init ----
  connectSignaling();

  return {
    startOutgoingCall,
    acceptIncomingCall,
    declineIncomingCall,
    endCall,
    toggleMic,
    toggleCam,
    toggleSpeaker,
    startLocalMedia,
  };
};
