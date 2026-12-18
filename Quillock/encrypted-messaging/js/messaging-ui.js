// Quillock — Encrypted messaging UI
// Wires the HTML interface to the crypto and messaging logic.

const QUILLOCK_MESSAGING_UI = (() => {
  // ---------- DOM refs ----------
  const els = {
    authScreen: document.getElementById("auth-screen"),
    app: document.getElementById("app"),
    userNameInput: document.getElementById("user-name"),
    setupKeysBtn: document.getElementById("setup-keys"),
    loadKeysBtn: document.getElementById("load-keys"),
    keyStatus: document.getElementById("key-status"),
    convTitle: document.getElementById("conv-title"),
    convList: document.getElementById("conv-items"),
    convSearch: document.getElementById("conv-search"),
    newChatBtn: document.getElementById("new-chat-btn"),
    keysBtn: document.getElementById("keys-btn"),
    backBtn: document.getElementById("back-btn"),
    chatWindow: document.getElementById("chat-window"),
    peerAvatar: document.getElementById("peer-avatar"),
    peerName: document.getElementById("peer-name"),
    peerStatus: document.getElementById("peer-status"),
    messages: document.getElementById("messages"),
    messageInput: document.getElementById("message-input"),
    sendBtn: document.getElementById("send-btn"),
    inputHint: document.getElementById("input-hint"),
    keyModal: document.getElementById("key-modal"),
    publicKeyText: document.getElementById("public-key"),
    copyPublicKeyBtn: document.getElementById("copy-public-key"),
    theirPublicKeyText: document.getElementById("their-public-key"),
    addPeerKeyBtn: document.getElementById("add-peer-key"),
    closeKeyModalBtn: document.getElementById("close-key-modal"),
  };

  let activeConvId = null;

  // ---------- Init ----------
  async function init() {
    // Load or generate keys
    const localUser = await window.QuillockMessaging.init();
    if (localUser) {
      els.userNameInput.value = localUser.name || "";
    }

    // Show public key in modal
    const publicKeyBase64 = await window.QuillockCrypto.getLocalPublicKeyBase64();
    els.publicKeyText.value = publicKeyBase64;

    // Auth flow
    els.setupKeysBtn.addEventListener("click", async () => {
      const name = els.userNameInput.value.trim() || "You";
      window.QuillockMessaging.setLocalName(name);
      await window.QuillockMessaging.init(); // keys already exist
      enterApp();
    });

    els.loadKeysBtn.addEventListener("click", () => {
      enterApp();
    });

    // Navigation
    els.newChatBtn.addEventListener("click", openKeyModal);
    els.keysBtn.addEventListener("click", openKeyModal);
    els.backBtn.addEventListener("click", () => {
      els.chatWindow.classList.add("hidden");
      els.convTitle.textContent = "Conversations";
      activeConvId = null;
      renderConversations();
    });

    // Key modal
    els.copyPublicKeyBtn.addEventListener("click", () => {
      els.publicKeyText.select();
      document.execCommand("copy");
      els.copyPublicKeyBtn.textContent = "Copied!";
      setTimeout(() => (els.copyPublicKeyBtn.textContent = "Copy"), 1500);
    });

    els.addPeerKeyBtn.addEventListener("click", async () => {
      const theirKey = els.theirPublicKeyText.value.trim();
      if (!theirKey) return;
      try {
        // Validate it's a valid base64 public key by importing it
        await window.QuillockCrypto.importKeyBase64(
          theirKey,
          { name: "ECDH", namedCurve: "P-256" },
          false,
          []
        );
        const peerId = "peer_" + Date.now();
        const peerName = "Contact " + peerId.slice(-4);
        await window.QuillockMessaging.addPeerKey(peerId, peerName, theirKey);
        els.theirPublicKeyText.value = "";
        closeKeyModal();
        renderConversations();
        alert("Contact key added. You can now start an encrypted chat.");
      } catch (err) {
        alert("Invalid public key. Please paste a valid key.");
        console.error(err);
      }
    });

    els.closeKeyModalBtn.addEventListener("click", closeKeyModal);

    // Send message
    els.sendBtn.addEventListener("click", sendMessageFromInput);
    els.messageInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessageFromInput();
      }
    });

    // Search
    els.convSearch.addEventListener("input", renderConversations);

    renderConversations();
  }

  function enterApp() {
    els.authScreen.classList.remove("active");
    els.authScreen.classList.add("hidden");
    els.app.classList.remove("hidden");
    els.app.classList.add("active");
  }

  function openKeyModal() {
    els.keyModal.classList.remove("hidden");
  }

  function closeKeyModal() {
    els.keyModal.classList.add("hidden");
  }

  // ---------- Render ----------
  function renderConversations() {
    const search = els.convSearch.value.toLowerCase();
    const convs = window.QuillockMessaging
      .getConversations()
      .filter(
        (c) =>
          c.peerName.toLowerCase().includes(search) ||
          c.messages.some((m) => m.text.toLowerCase().includes(search))
      );

    els.convList.innerHTML = "";

    if (convs.length === 0) {
      els.convList.innerHTML = `
        <div class="empty-conv" style="height:auto; padding:40px 16px;">
          <div class="empty-icon">💬</div>
          <p>No conversations</p>
          <p class="hint">Add a contact's public key to start encrypted messaging.</p>
        </div>`;
      return;
    }

    convs.forEach((conv) => {
      const lastMsg =
        conv.messages.length > 0
          ? conv.messages[conv.messages.length - 1]
          : null;
      const el = document.createElement("div");
      el.className = `conv-item ${activeConvId === conv.id ? "active" : ""}`;
      el.innerHTML = `
        <div class="avatar">${conv.peerName.slice(0, 2).toUpperCase()}</div>
        <div class="conv-info">
          <div class="conv-name">${conv.peerName}</div>
          <div class="conv-preview">
            ${lastMsg ? lastMsg.text : "Start conversation"}
          </div>
        </div>
      `;
      el.addEventListener("click", () => openConversation(conv.id));
      els.convList.appendChild(el);
    });
  }

  async function openConversation(convId) {
    activeConvId = convId;
    const conv = window.QuillockMessaging.getConversation(convId);
    if (!conv) return;

    els.convTitle.textContent = conv.peerName;
    els.peerName.textContent = conv.peerName;
    els.peerAvatar.textContent = conv.peerName.slice(0, 2).toUpperCase();
    els.peerStatus.textContent = "End-to-end encrypted";

    els.chatWindow.classList.remove("hidden");
    els.convTitle.textContent = conv.peerName;

    renderMessages(convId);
    window.QuillockMessaging.setActiveConversation(convId);
    renderConversations(); // refresh active state
  }

  function renderMessages(convId) {
    const conv = window.QuillockMessaging.getConversation(convId);
    if (!conv) return;

    els.messages.innerHTML = "";

    conv.messages.forEach((msg) => {
      const isMe = msg.senderId === "local";
      const el = document.createElement("div");
      el.className = `message ${isMe ? "me" : "them"}`;
      const time = new Date(msg.timestamp).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      el.innerHTML = `
        <div>${escapeHtml(msg.text)}</div>
        <span class="message-time">${time}</span>
        ${isMe ? '<span class="message-status">✓</span>' : ""}
      `;
      els.messages.appendChild(el);
    });

    els.messages.scrollTop = els.messages.scrollHeight;
  }

  async function sendMessageFromInput() {
    if (!activeConvId) return;
    const text = els.messageInput.value.trim();
    if (!text) return;

    els.messageInput.value = "";

    try {
      const message = await window.QuillockMessaging.sendMessage(
        activeConvId,
        text
      );
      renderMessages(activeConvId);
      renderConversations();
    } catch (err) {
      alert("Failed to send message: " + err.message);
      console.error(err);
    }
  }

  // ---------- Expose for external use ----------
  // Called by signaling layer when an encrypted message arrives
  async function onIncomingEncryptedMessage(peerId, peerName, envelope) {
    try {
      const { conv, message } = await window.QuillockMessaging.receiveMessage(
        peerId,
        peerName,
        envelope
      );

      // Notify UI
      const sysEl = document.createElement("div");
      sysEl.className = "system-msg";
      sysEl.textContent = `New encrypted message from ${peerName}`;
      els.messages.appendChild(sysEl);

      if (activeConvId === conv.id) {
        renderMessages(conv.id);
      }
      renderConversations();

      return { conv, message };
    } catch (err) {
      console.error("Failed to decrypt incoming message:", err);
    }
  }

  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  return {
    init,
    onIncomingEncryptedMessage,
  };
})();

window.QuillockMessagingUI = QUILLOCK_MESSAGING_UI;
