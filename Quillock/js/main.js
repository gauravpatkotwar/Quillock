// OpenClaw Call — Application state & navigation
const app = (() => {
  const state = {
    user: null,
    isAuthenticated: false,
    currentView: "calls",
    contacts: [],
    calls: [],
    chats: [],
    activeCall: null,
  };

  // DOM refs
  const els = {
    authScreen: document.getElementById("auth-screen"),
    app: document.getElementById("app"),
    authForm: document.getElementById("auth-form"),
    authBtn: document.getElementById("auth-btn"),
    guestBtn: document.getElementById("guest-btn"),
    tabs: document.querySelectorAll(".tab"),
    navItems: document.querySelectorAll(".nav-item"),
    views: document.querySelectorAll(".view"),
    sidebarAvatar: document.getElementById("sidebar-avatar"),
    sidebarName: document.getElementById("sidebar-name"),
    newCallBtn: document.getElementById("new-call-btn"),
    startCallBtn: document.getElementById("start-call-btn"),
    logoutBtn: document.getElementById("logout-btn"),
    callsList: document.getElementById("calls-list"),
    contactsList: document.getElementById("contacts-list"),
  };

  // ---- Auth ----
  function initAuth() {
    els.authForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const phone = document.getElementById("phone").value.trim();
      const isSignup = els.authBtn.dataset.mode === "signup";
      if (!phone) return;
      els.authBtn.disabled = true;
      els.authBtn.textContent = isSignup ? "Creating account…" : "Logging in…";

      setTimeout(() => {
        state.user = {
          id: "user_" + Math.random().toString(36).slice(2, 9),
          phone,
          name: "You",
          avatar: phone.slice(-2).toUpperCase(),
          online: true,
        };
        state.isAuthenticated = true;
        els.authBtn.disabled = false;
        els.authBtn.textContent = isSignup ? "Create account" : "Log in";
        enterApp();
      }, 900);
    });

    els.guestBtn.addEventListener("click", () => {
      state.user = {
        id: "guest_" + Math.random().toString(36).slice(2, 9),
        phone: "Guest",
        name: "Guest",
        avatar: "G",
        online: true,
      };
      state.isAuthenticated = true;
      enterApp();
    });

    els.tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const mode = tab.dataset.tab;
        els.tabs.forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        const pwdGroup = document.getElementById("password-group");
        const btn = els.authBtn;
        if (mode === "signup") {
          pwdGroup.style.display = "block";
          btn.textContent = "Create account";
          btn.dataset.mode = "signup";
        } else {
          pwdGroup.style.display = "none";
          btn.textContent = "Log in";
          btn.dataset.mode = "login";
        }
      });
    });
  }

  function enterApp() {
    els.authScreen.classList.remove("active");
    els.authScreen.classList.add("hidden");
    els.app.classList.remove("hidden");
    els.app.classList.add("active");

    if (els.sidebarAvatar) els.sidebarAvatar.textContent = state.user.avatar;
    if (els.sidebarName) els.sidebarName.textContent = state.user.name;

    seedData();
    renderCalls();
    renderContacts();

    els.navItems.forEach((item) => {
      item.addEventListener("click", () => {
        const view = item.dataset.view;
        switchView(view);
        els.navItems.forEach((i) => i.classList.remove("active"));
        item.classList.add("active");
      });
    });

    els.newCallBtn.addEventListener("click", openContactPicker);
    els.startCallBtn.addEventListener("click", openContactPicker);
    els.logoutBtn.addEventListener("click", () => {
      window.webrtc.endCall();
      location.reload();
    });

    window.webrtc.endCallBtn = els.endCallBtn; // not used, keep clean

    // Incoming call actions
    document.getElementById("accept-call").addEventListener("click", () => {
      window.ui.hideIncomingCall();
      window.webrtc.acceptIncomingCall();
    });
    document.getElementById("decline-call").addEventListener("click", () => {
      window.ui.hideIncomingCall();
      window.webrtc.declineIncomingCall();
    });
  }

  function switchView(view) {
    state.currentView = view;
    els.views.forEach((v) => v.classList.remove("active"));
    const target = document.getElementById(`view-${view}`);
    if (target) target.classList.add("active");
    if (view === "calls") renderCalls();
    if (view === "contacts") renderContacts();
  }

  function openContactPicker() {
    const contact = state.contacts[0];
    if (!contact) {
      alert("No contacts available. Add a contact first.");
      return;
    }
    startOutgoingCall(contact);
  }

  function startOutgoingCall(contact) {
    state.activeCall = {
      id: "call_" + Date.now(),
      contact,
      type: "video",
      startedAt: Date.now(),
    };
    window.webrtc.startOutgoingCall(contact);
  }

  // ---- Mock data ----
  function seedData() {
    state.contacts = [
      { id: "c1", name: "Alex Rivera", phone: "+1 555 0101", avatar: "AR", online: true },
      { id: "c2", name: "Samira Khan", phone: "+1 555 0102", avatar: "SK", online: false },
      { id: "c3", name: "Jordan Lee", phone: "+1 555 0103", avatar: "JL", online: true },
    ];
    state.calls = [
      { id: "r1", contact: state.contacts[0], type: "video", duration: "12:04", at: "Today, 9:41 AM", missed: false },
      { id: "r2", contact: state.contacts[1], type: "voice", duration: "4:22", at: "Yesterday", missed: true },
    ];
    state.chats = [
      { id: "m1", contact: state.contacts[0], preview: "Hey, are you free for a call?", at: "10:15 AM", unread: 1 },
    ];
  }

  function renderCalls() {
    els.callsList.innerHTML = "";
    if (state.calls.length === 0) {
      els.callsList.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">📭</div>
          <p>No recent calls</p>
          <p class="hint">Start a voice or video call with a contact.</p>
        </div>`;
      return;
    }
    state.calls.forEach((call) => {
      const el = document.createElement("div");
      el.className = "call-item";
      el.innerHTML = `
        <div class="avatar">${call.contact.avatar}</div>
        <div class="item-info">
          <div class="item-name">${call.contact.name}</div>
          <div class="item-sub">${call.type} call • ${call.at}</div>
        </div>
        <div class="item-time">${call.duration}</div>
      `;
      el.addEventListener("click", () => startOutgoingCall(call.contact));
      els.callsList.appendChild(el);
    });
  }

  function renderContacts() {
    els.contactsList.innerHTML = "";
    state.contacts.forEach((c) => {
      const el = document.createElement("div");
      el.className = "contact-item";
      el.innerHTML = `
        <div class="avatar">${c.avatar}</div>
        <div class="item-info">
          <div class="item-name">${c.name}</div>
          <div class="item-sub">${c.online ? "Online" : "Offline"} • ${c.phone}</div>
        </div>
        <button class="btn btn-primary" style="padding:6px 12px;font-size:13px" onclick="event.stopPropagation();app.startCall('${c.id}')">Call</button>
      `;
      el.addEventListener("click", () => startOutgoingCall(c));
      els.contactsList.appendChild(el);
    });
  }

  // ---- Expose ----
  const api = {
    startCall: (id) => {
      const c = state.contacts.find((x) => x.id === id);
      if (c) startOutgoingCall(c);
    },
  };

  window.app = api;

  initAuth();
})();
