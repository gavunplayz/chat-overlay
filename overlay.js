import { db } from "./firebase.js";
import { ref, onValue } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

const params = new URLSearchParams(location.search);
const projectId = params.get("id");
const debugMode = params.get("debug") === "1";
const chat = document.getElementById("chat");
const error = document.getElementById("overlay-error");

let debugLine = null;
if (debugMode) {
  debugLine = document.createElement("div");
  debugLine.style.cssText = "position:fixed;top:8px;left:8px;z-index:99999;padding:8px;background:rgba(0,0,0,.8);color:white;font:12px system-ui;max-width:90vw";
  debugLine.textContent = "YouTube: starting";
  document.body.appendChild(debugLine);
}
function setDebug(message) {
  if (debugLine) debugLine.textContent = "YouTube: " + message;
}

if (!projectId) {
  error.classList.remove("hidden");
} else {
  let settings = {
    fontSize: 16, maxMessages: 8, duration: 0, showAvatars: true,
    showPlatform: true, showBadges: true, messageColor: "#f4f6fb",
    width: 520, roles: {}
  };
  let settingsReady = false;
  let messagesReady = false;
  let initialRenderDone = false;
  let allMessages = {};
  const seenMessageIds = new Set();

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function applyVisualSettings() {
    chat.style.setProperty("--message-size", settings.fontSize + "px");
    chat.style.setProperty("--message-color", settings.messageColor);
    chat.style.setProperty("--overlay-width", settings.width + "px");
  }

  function messageHTML(m) {
    const role = settings.roles[m.role] || settings.roles.normal || { color: "#fff", badge: "" };
    const avatar = settings.showAvatars
      ? (m.avatar
        ? `<img class="chat-avatar" src="${escapeHTML(m.avatar)}" alt="" referrerpolicy="no-referrer">`
        : `<span class="chat-avatar avatar-fallback">${escapeHTML((m.username || "?").slice(0, 1).toUpperCase())}</span>`)
      : "";
    const badge = settings.showBadges && role.badge
      ? `<span class="role-badge" style="background:${escapeHTML(role.color)}25;color:${escapeHTML(role.color)}">${escapeHTML(role.badge)}</span>`
      : "";
    const platform = settings.showPlatform
      ? `<span class="platform-tag">${escapeHTML(m.platform || "")}</span>`
      : "";
    return `<article class="chat-message">${avatar}<div class="message-content"><div class="message-meta"><span class="username" style="color:${escapeHTML(role.color || "#fff")}">${escapeHTML(m.username || "Viewer")}</span>${badge}${platform}</div><div class="message-text">${escapeHTML(m.text || "")}</div></div></article>`;
  }

  function appendMessages(messages) {
    if (!messages.length) return;
    applyVisualSettings();
    for (const item of messages) {
      chat.insertAdjacentHTML("beforeend", messageHTML(item.message));
      seenMessageIds.add(item.id);
    }
    const max = Math.max(1, Number(settings.maxMessages) || 8);
    while (chat.children.length > max) chat.firstElementChild.remove();
    // New chat is appended only; existing message elements are never rebuilt.
  }

  function tryInitialRender() {
    if (initialRenderDone || !settingsReady || !messagesReady) return;
    initialRenderDone = true;
    const initial = Object.entries(allMessages)
      .map(([id, message]) => ({ id, message }))
      .sort((a, b) => (a.message.createdAt || 0) - (b.message.createdAt || 0))
      .slice(-Math.max(1, Number(settings.maxMessages) || 8));
    appendMessages(initial);
  }

  onValue(ref(db, `publicOverlays/${projectId}/settings`), snap => {
    if (snap.exists()) {
      settings = { ...settings, ...snap.val() };
      settingsReady = true;
      // Do not rebuild existing chat when settings change; apply styling only.
      if (initialRenderDone) applyVisualSettings();
      tryInitialRender();
    } else {
      error.classList.remove("hidden");
    }
  });

  onValue(ref(db, `publicOverlays/${projectId}/messages`), snap => {
    const nextMessages = snap.val() || {};
    allMessages = nextMessages;
    messagesReady = true;

    if (!initialRenderDone) {
      tryInitialRender();
      return;
    }

    const added = Object.entries(nextMessages)
      .filter(([id]) => !seenMessageIds.has(id))
      .map(([id, message]) => ({ id, message }))
      .sort((a, b) => (a.message.createdAt || 0) - (b.message.createdAt || 0));

    // A Firebase update containing no previously unseen message causes no DOM change.
    appendMessages(added);
  });

  async function pollYouTube() {
    let delay = 10000;
    try {
      const response = await fetch(
        "https://chat-overlay-api.gavunblake.workers.dev/api/youtube/poll?projectId=" + encodeURIComponent(projectId),
        { cache: "no-store" }
      );
      const result = await response.json();
      if (!response.ok || result.error) throw new Error(result.error || ("Worker HTTP " + response.status));
      if (result.pollingIntervalMillis) delay = Math.max(5000, result.pollingIntervalMillis);
      setDebug(!result.connected
        ? "No YouTube account is connected to this overlay project."
        : result.live === false
          ? "Connected to " + (result.channelTitle || "YouTube") + ", waiting for a live stream."
          : "Connected to " + (result.channelTitle || "YouTube") + "; " + (result.written ?? result.received ?? 0) + " messages received this poll.");
    } catch (e) {
      setDebug("Polling error: " + e.message);
      console.warn("[Chat Overlay] YouTube poll failed", e);
    }
    setTimeout(pollYouTube, delay);
  }
  pollYouTube();
}
