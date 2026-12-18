// Quillock — Messaging logic
// Manages local identity, peer public keys, conversations, and message storage.

const QUILLOCK_MESSAGING = (() => {
  // ---------- State ----------
  let localUser = null;        // { name, publicKeyBase64 }
  let peerKeys = {};           // { [peerId]: publicKeyBase64 }
  let conversations = [];      // [ { id, peerId, peerName, messages: [...] } ]
  let activeConversationId = null;

  // In-memory message store for prototype. In production, store in IndexedDB.
  // Message shape: { id, senderId, text, timestamp, status: 'sending'|'sent'|'delivered'|'read', encrypted: true }

  // ---------- Init ----------
  async function init() {
    // Ensure keys exist
    const keys = await window.QuillockCrypto.ensureLocalKeys();
    const publicKeyBase64 = await window.QuillockCrypto.getLocalPublicKeyBase64();

    localUser = {
      id: "local",
      name: localUser && localUser.name ? localUser.name : "You",
      publicKeyBase64,
    };

    return localUser;
  }

  function setLocalName(name) {
    if (localUser) localUser.name = name;
  }

  // ---------- Peer key management ----------
  // Add a contact's public key so we can encrypt messages to them.
  async function addPeerKey(peerId, peerName, publicKeyBase64) {
    peerKeys[peerId] = publicKeyBase64;

    // Create conversation if it doesn't exist
    let conv = conversations.find((c) => c.peerId === peerId);
    if (!conv) {
      conv = {
        id: "conv_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
        peerId,
        peerName,
        messages: [],
        createdAt: Date.now(),
      };
      conversations.unshift(conv);
    } else {
      conv.peerName = peerName;
    }

    return conv;
  }

  function getPeerKey(peerId) {
    return peerKeys[peerId];
  }

  function getAllPeerKeys() {
    return { ...peerKeys };
  }

  // ---------- Conversations ----------
  function getConversations() {
    return [...conversations].sort((a, b) => b.createdAt - a.createdAt);
  }

  function getConversation(convId) {
    return conversations.find((c) => c.id === convId);
  }

  function setActiveConversation(convId) {
    activeConversationId = convId;
  }

  function getActiveConversation() {
    if (!activeConversationId) return null;
    return getConversation(activeConversationId);
  }

  // ---------- Sending messages ----------
  async function sendMessage(convId, plaintext) {
    const conv = getConversation(convId);
    if (!conv) throw new Error("Conversation not found");

    const peerKey = peerKeys[conv.peerId];
    if (!peerKey) throw new Error("No public key for peer");

    const envelope = await window.QuillockCrypto.encryptMessage(
      plaintext,
      peerKey
    );

    const message = {
      id: "msg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
      senderId: "local",
      text: plaintext,
      envelope, // { iv, ciphertext, ephemeralPublicKey }
      timestamp: Date.now(),
      status: "sent",
      encrypted: true,
    };

    conv.messages.push(message);
    conv.createdAt = Date.now(); // bump to top of list

    return message;
  }

  // ---------- Receiving messages ----------
  // Call this when a message arrives from the signaling server.
  async function receiveMessage(peerId, peerName, envelope) {
    const peerKey = peerKeys[peerId];
    if (!peerKey) {
      // We don't have their key yet — store for later? For now, reject.
      throw new Error("No public key for peer: " + peerId);
    }

    let conv = conversations.find((c) => c.peerId === peerId);
    if (!conv) {
      conv = {
        id: "conv_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
        peerId,
        peerName,
        messages: [],
        createdAt: Date.now(),
      };
      conversations.unshift(conv);
    }

    const plaintext = await window.QuillockCrypto.decryptMessage(
      envelope,
      peerKey
    );

    const message = {
      id: "msg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
      senderId: peerId,
      text: plaintext,
      timestamp: Date.now(),
      status: "read",
      encrypted: true,
    };

    conv.messages.push(message);
    conv.createdAt = Date.now();

    return { conv, message };
  }

  // ---------- Get decrypted messages for a conversation ----------
  function getMessages(convId) {
    const conv = getConversation(convId);
    return conv ? conv.messages : [];
  }

  // ---------- Local user ----------
  function getLocalUser() {
    return localUser;
  }

  return {
    init,
    setLocalName,
    getLocalUser,
    addPeerKey,
    getPeerKey,
    getAllPeerKeys,
    getConversations,
    getConversation,
    setActiveConversation,
    getActiveConversation,
    sendMessage,
    receiveMessage,
    getMessages,
  };
})();

window.QuillockMessaging = QUILLOCK_MESSAGING;
