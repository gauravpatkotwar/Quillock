// OpenClaw Call — UI layer
const ui = (() => {
  const els = {
    localVideo: document.getElementById("local-video"),
    remoteVideo: document.getElementById("remote-video"),
    remoteName: document.getElementById("remote-name"),
    callStatus: document.getElementById("call-status"),
    callTimer: document.getElementById("call-timer"),
    callMode: document.getElementById("call-mode"),
    callOverlay: document.getElementById("call-overlay"),
    incomingCall: document.getElementById("incoming-call"),
    toggleMic: document.getElementById("toggle-mic"),
    toggleCam: document.getElementById("toggle-cam"),
    toggleSpeaker: document.getElementById("toggle-speaker"),
    endCallBtn: document.getElementById("end-call-btn"),
    acceptCall: document.getElementById("accept-call"),
    declineCall: document.getElementById("decline-call"),
    incomingAvatar: document.getElementById("incoming-avatar"),
    incomingName: document.getElementById("incoming-name"),
    incomingMode: document.getElementById("incoming-mode"),
  };

  let timerInterval = null;

  function setLocalStream(stream) {
    if (els.localVideo) els.localVideo.srcObject = stream;
  }

  function setRemoteStream(stream) {
    if (els.remoteVideo) els.remoteVideo.srcObject = stream;
  }

  function setRemoteName(name) {
    if (els.remoteName) els.remoteName.textContent = name;
  }

  function setCallStatus(status) {
    if (els.callStatus) els.callStatus.textContent = status;
  }

  function setCallMode(mode) {
    if (els.callMode) els.callMode.textContent = mode;
  }

  function showCallOverlay() {
    if (els.callOverlay) els.callOverlay.classList.remove("hidden");
    if (els.incomingCall) els.incomingCall.classList.add("hidden");
    startTimer();
  }

  function hideCallOverlay() {
    if (els.callOverlay) els.callOverlay.classList.add("hidden");
    stopTimer();
  }

  function showIncomingCall({ name, mode, avatar }) {
    if (els.incomingCall) els.incomingCall.classList.remove("hidden");
    if (els.incomingName) els.incomingName.textContent = name;
    if (els.incomingMode) els.incomingMode.textContent = (mode || "Video") + " call";
    if (els.incomingAvatar) els.incomingAvatar.textContent = avatar || "?";
  }

  function hideIncomingCall() {
    if (els.incomingCall) els.incomingCall.classList.add("hidden");
  }

  function startTimer() {
    const start = Date.now();
    stopTimer();
    timerInterval = setInterval(() => {
      const secs = Math.floor((Date.now() - start) / 1000);
      const m = Math.floor(secs / 60).toString().padStart(2, "0");
      const s = (secs % 60).toString().padStart(2, "0");
      if (els.callTimer) els.callTimer.textContent = `${m}:${s}`;
    }, 1000);
  }

  function stopTimer() {
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = null;
    if (els.callTimer) els.callTimer.textContent = "00:00";
  }

  return {
    setLocalStream,
    setRemoteStream,
    setRemoteName,
    setCallStatus,
    setCallMode,
    showCallOverlay,
    hideCallOverlay,
    showIncomingCall,
    hideIncomingCall,
  };
})();

// Expose globally for main.js and webrtc.js
window.ui = ui;
