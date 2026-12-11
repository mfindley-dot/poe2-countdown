/**
 * PATH OF LOOTING II — 2-PLAYER CO-OP NETWORKING CLIENT (V8.0)
 * Manages WebSocket connection, room-code lobby sync, RTT ping,
 * and low-latency Host <-> Guest state/input relay via /ws/poe2-coop.
 */
(function (global) {
  "use strict";

  const DEFAULT_WS_URL = "wss://ofa-online.onrender.com/ws/poe2-coop";

  function resolveWsUrl() {
    try {
      const param = new URLSearchParams(global.location.search).get("coopWs");
      if (param && /^wss?:\/\//i.test(param)) return param;
    } catch (_) {}
    return DEFAULT_WS_URL;
  }

  const listeners = new Map();

  function emit(eventName, payload) {
    const set = listeners.get(eventName);
    if (!set) return;
    set.forEach((fn) => {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[GLGCoop] listener error (${eventName}):`, err);
      }
    });
  }

  let socket = null;
  let pingTimer = null;
  let connectPromise = null;

  const state = {
    role: null, // "host" | "guest" | null
    roomCode: "",
    lobby: null,
    connected: false,
    peerConnected: false,
    pingMs: null,
    inGame: false,
  };

  function clearPingTimer() {
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  }

  function startPingTimer() {
    clearPingTimer();
    pingTimer = setInterval(() => {
      if (socket && socket.readyState === WebSocket.OPEN) {
        sendRaw({ type: "PING", t: Date.now() });
      }
    }, 3000);
  }

  function sendRaw(obj) {
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    try {
      socket.send(JSON.stringify(obj));
      return true;
    } catch (_) {
      return false;
    }
  }

  function handleMessage(rawData) {
    let msg;
    try {
      msg = JSON.parse(rawData);
    } catch (_) {
      return;
    }
    if (!msg || typeof msg.type !== "string") return;

    switch (msg.type) {
      case "PONG":
        if (typeof msg.t === "number") {
          state.pingMs = Math.max(1, Date.now() - msg.t);
          emit("ping", { pingMs: state.pingMs });
        }
        break;
      case "ROOM_CREATED":
        state.role = "host";
        state.roomCode = msg.code || "";
        state.lobby = msg.lobby || null;
        state.peerConnected = Boolean(msg.lobby && msg.lobby.guest);
        emit("roomCreated", msg);
        emit("lobbyUpdate", msg.lobby);
        break;
      case "ROOM_JOINED":
        state.role = "guest";
        state.roomCode = msg.code || "";
        state.lobby = msg.lobby || null;
        state.peerConnected = Boolean(msg.lobby && msg.lobby.host);
        emit("roomJoined", msg);
        emit("lobbyUpdate", msg.lobby);
        break;
      case "LOBBY_UPDATE":
        state.lobby = msg.lobby || null;
        if (state.lobby) {
          state.peerConnected = state.role === "host"
            ? Boolean(state.lobby.guest)
            : Boolean(state.lobby.host);
          if (state.lobby.state === "lobby") state.inGame = false;
        }
        emit("lobbyUpdate", msg.lobby);
        break;
      case "ROOM_ERROR":
        emit("roomError", { message: msg.message || "Unable to join room." });
        break;
      case "GAME_START":
        state.inGame = true;
        emit("gameStart", msg);
        break;
      case "STATE_SNAP":
        emit("stateSnap", msg);
        break;
      case "P2_INPUT":
        emit("p2Input", msg);
        break;
      case "P2_UPGRADE_PICK":
        emit("p2UpgradePick", msg);
        break;
      case "P2_CUTSCENE_DONE":
        emit("p2CutsceneDone", msg);
        break;
      case "EVENT":
        emit("event", msg);
        break;
      case "PEER_LEFT":
        state.peerConnected = false;
        if (msg.role === "host") {
          state.role = null;
          state.roomCode = "";
          state.lobby = null;
          state.inGame = false;
        }
        emit("peerLeft", msg);
        break;
      default:
        break;
    }
  }

  function connect() {
    if (socket && socket.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    if (connectPromise) return connectPromise;

    connectPromise = new Promise((resolve, reject) => {
      const url = resolveWsUrl();
      let settled = false;
      const ws = new WebSocket(url);
      socket = ws;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          connectPromise = null;
          try { ws.close(); } catch (_) {}
          reject(new Error("Co-op server waking up or unreachable. Try again in a few seconds."));
        }
      }, 8000);

      ws.addEventListener("open", () => {
        clearTimeout(timer);
        settled = true;
        connectPromise = null;
        state.connected = true;
        startPingTimer();
        sendRaw({ type: "PING", t: Date.now() });
        emit("connected", { url });
        resolve();
      });

      ws.addEventListener("message", (ev) => {
        handleMessage(ev.data);
      });

      ws.addEventListener("close", () => {
        clearTimeout(timer);
        clearPingTimer();
        const wasConnected = state.connected;
        state.connected = false;
        state.peerConnected = false;
        if (socket === ws) socket = null;
        if (!settled) {
          settled = true;
          connectPromise = null;
          reject(new Error("Could not connect to co-op relay."));
        } else if (wasConnected) {
          emit("disconnected", { role: state.role, inGame: state.inGame });
        }
      });

      ws.addEventListener("error", () => {
        // close event follows immediately
      });
    });

    return connectPromise;
  }

  function leaveRoom() {
    if (socket && socket.readyState === WebSocket.OPEN) {
      sendRaw({ type: "LEAVE_ROOM" });
    }
    clearPingTimer();
    const oldWs = socket;
    socket = null;
    connectPromise = null;
    state.role = null;
    state.roomCode = "";
    state.lobby = null;
    state.connected = false;
    state.peerConnected = false;
    state.pingMs = null;
    state.inGame = false;
    if (oldWs) {
      try { oldWs.close(); } catch (_) {}
    }
  }

  const GLGCoop = {
    get role() { return state.role; },
    get roomCode() { return state.roomCode; },
    get lobby() { return state.lobby; },
    get connected() { return state.connected; },
    get peerConnected() { return state.peerConnected; },
    get pingMs() { return state.pingMs; },
    get inGame() { return state.inGame; },
    get isActive() { return Boolean(state.role && state.roomCode); },

    on(eventName, fn) {
      if (!listeners.has(eventName)) listeners.set(eventName, new Set());
      listeners.get(eventName).add(fn);
      return () => GLGCoop.off(eventName, fn);
    },

    off(eventName, fn) {
      const set = listeners.get(eventName);
      if (set) set.delete(fn);
    },

    connect,

    async hostRoom(meta = {}) {
      await connect();
      sendRaw({ type: "HOST_CREATE", ...meta });
    },

    async joinRoom(code, meta = {}) {
      await connect();
      sendRaw({ type: "JOIN_ROOM", code: String(code || "").trim(), ...meta });
    },

    updateLobbyMe(patch = {}) {
      return sendRaw({ type: "LOBBY_UPDATE_ME", ...patch });
    },

    startCoopRun(config = {}) {
      return sendRaw({ type: "HOST_START", ...config });
    },

    returnToLobby() {
      state.inGame = false;
      return sendRaw({ type: "HOST_RETURN_LOBBY" });
    },

    sendInput(pkt) {
      return sendRaw({ type: "P2_INPUT", ...pkt });
    },

    sendSnapshot(snap) {
      return sendRaw({ type: "STATE_SNAP", ...snap });
    },

    sendEvent(ev) {
      return sendRaw({ type: "EVENT", ...ev });
    },

    sendUpgradePick(pick) {
      return sendRaw({ type: "P2_UPGRADE_PICK", ...pick });
    },

    sendCutsceneDone(sceneId) {
      return sendRaw({ type: "P2_CUTSCENE_DONE", sceneId });
    },

    leaveRoom,
  };

  global.GLGCoop = GLGCoop;
})(window);
