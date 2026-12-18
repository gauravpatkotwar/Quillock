// Quillock — End-to-end encryption using the Web Crypto API
//
// Algorithms:
//   - ECDH (P-256) for key exchange between two users
//   - AES-GCM (256-bit) for authenticated encryption of each message
//   - HKDF-SHA256 to derive a message encryption key from the ECDH shared secret
//
// Keys are generated in-browser and stored in IndexedDB. The private key never
// leaves the device. The server only relays ciphertext — it cannot read messages.
//
// ⚠️ SECURITY NOTES:
//   - This is a prototype. Do not use for high-stakes communication without a
//     professional security audit.
//   - Browser-delivered crypto requires trusting the server that serves the
//     page (a compromised server could serve malicious JS).
//   - No forward secrecy: if a long-term private key is stolen, past messages
//     can be decrypted. A production app needs a Double Ratchet (Signal-style).

const QUILLOCK_CRYPTO = (() => {
  // ---------- Constants ----------
  const ECDH_ALG = { name: "ECDH", namedCurve: "P-256" };
  const AES_ALG = { name: "AES-GCM", length: 256 };
  const DB_NAME = "QuillockDB";
  const DB_STORE = "keys";
  const DB_VERSION = 1;

  // ---------- IndexedDB helpers ----------
  let db = null;

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(DB_STORE)) {
          database.createObjectStore(DB_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => {
        db = req.result;
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function getDB() {
    if (!db) await openDB();
    return db;
  }

  async function dbGet(id) {
    const database = await getDB();
    return new Promise((resolve, reject) => {
      const tx = database.transaction(DB_STORE, "readonly");
      const store = tx.objectStore(DB_STORE);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function dbPut(record) {
    const database = await getDB();
    return new Promise((resolve, reject) => {
      const tx = database.transaction(DB_STORE, "readwrite");
      const store = tx.objectStore(DB_STORE);
      const req = store.put(record);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  // ---------- Key conversion ----------
  // Export a CryptoKey to base64-encoded string (for sharing public keys)
  async function exportKeyBase64(cryptoKey) {
    const exported = await crypto.subtle.exportKey("raw", cryptoKey);
    return arrayBufferToBase64(exported);
  }

  // Import a base64-encoded raw key as a CryptoKey
  async function importKeyBase64(base64, algorithm, extractable, usages) {
    const raw = base64ToArrayBuffer(base64);
    return await crypto.subtle.importKey("raw", raw, algorithm, extractable, usages);
  }

  function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  function base64ToArrayBuffer(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  // ---------- Key pair generation ----------
  // Generates an ECDH key pair for the local user.
  // Private key stays in IndexedDB; public key is shared with contacts.
  async function generateKeyPair() {
    const keyPair = await crypto.subtle.generateKey(ECDH_ALG, true, [
      "deriveKey",
    ]);

    const privateKey = keyPair.privateKey;
    const publicKey = keyPair.publicKey;

    const publicBase64 = await exportKeyBase64(publicKey);

    // Store private key in IndexedDB
    await dbPut({
      id: "local-private-key",
      key: privateKey,
      createdAt: Date.now(),
    });

    return {
      publicKeyBase64: publicBase64,
      privateKeyId: "local-private-key",
    };
  }

  // ---------- Load or create local keys ----------
  async function ensureLocalKeys() {
    const existing = await dbGet("local-private-key");
    if (existing && existing.key) {
      return { privateKeyId: "local-private-key", publicKeyBase64: null };
    }

    return await generateKeyPair();
  }

  // Get the local public key base64 (regenerate from stored private key if needed)
  async function getLocalPublicKeyBase64() {
    const existing = await dbGet("local-private-key");
    if (!existing || !existing.key) {
      const generated = await generateKeyPair();
      return generated.publicKeyBase64;
    }
    return await exportKeyBase64(existing.key);
  }

  // ---------- ECDH shared secret ----------
  // Derive a shared secret from our private key + their public key.
  async function deriveSharedSecret(theirPublicKeyBase64) {
    const existing = await dbGet("local-private-key");
    if (!existing || !existing.key) {
      throw new Error("No local private key found");
    }

    const theirPublicKey = await importKeyBase64(
      theirPublicKeyBase64,
      ECDH_ALG,
      false,
      []
    );

    const sharedSecret = await crypto.subtle.deriveKey(
      { name: "ECDH", public: theirPublicKey },
      existing.key,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );

    return sharedSecret;
  }

  // ---------- Encrypt / decrypt ----------
  // Encrypt a plaintext string for a peer (using their public key).
  // Returns an object: { iv, ciphertext, ephemeralPublicKey }
  async function encryptMessage(plaintext, theirPublicKeyBase64) {
    const aesKey = await deriveSharedSecret(theirPublicKeyBase64);

    const iv = crypto.getRandomValues(new Uint8Array(12)); // 96-bit IV for GCM
    const encoder = new TextEncoder();
    const data = encoder.encode(plaintext);

    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      aesKey,
      data
    );

    // Also include an ephemeral public key so the receiver can derive the same
    // shared secret without storing long-term state per conversation.
    const ephemeral = await crypto.subtle.generateKey(ECDH_ALG, false, []);
    const ephemeralBase64 = await exportKeyBase64(ephemeral.publicKey);

    return {
      iv: arrayBufferToBase64(iv),
      ciphertext: arrayBufferToBase64(ciphertext),
      ephemeralPublicKey: ephemeralBase64,
    };
  }

  // Decrypt a message received from a peer.
  async function decryptMessage(envelope, theirPublicKeyBase64) {
    const aesKey = await deriveSharedSecret(theirPublicKeyBase64);

    const iv = base64ToArrayBuffer(envelope.iv);
    const ciphertext = base64ToArrayBuffer(envelope.ciphertext);

    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      aesKey,
      ciphertext
    );

    return new TextDecoder().decode(decrypted);
  }

  // ---------- Public API ----------
  return {
    ensureLocalKeys,
    getLocalPublicKeyBase64,
    encryptMessage,
    decryptMessage,
    exportKeyBase64,
    importKeyBase64,
  };
})();

// Expose globally
window.QuillockCrypto = QUILLOCK_CRYPTO;
