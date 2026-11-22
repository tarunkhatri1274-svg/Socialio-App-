// src/components/PostCard/usePostSettings.js
//
// Lets the post OWNER change "hide like count / hide comment count /
// disable download / disable comments" AFTER the post is created, from the
// ⋮ menu of any post card (Home, Explore, Explore reels, Shorts, Post view,
// Text post view, Profile reels).
//
// - One shared store keyed by postId, so a change made on one screen shows
//   up instantly on every other mounted card/screen for that post.
// - Optimistic update + rollback if the server rejects it.
// - Listens for the "postSettingsChanged" socket event so OTHER users see
//   the change live (counts / comment button / download button appear or
//   disappear without a reload).
//
// Backend contract (see the notes in the chat):
//   PATCH  /auth/update-post-settings/:postId   body: { hideLikeCount?: bool, ... }
//   -> { success: true, settings: { hideLikeCount, hideCommentCount, disableDownload, disableComments } }
//   server emits:  io.emit("postSettingsChanged", { postId, settings })

import { useEffect, useState } from "react";
import { Alert } from "react-native";
import Config from "react-native-config";
import { apiFetch } from "../../api/authToken";
import socket from "../../sockets/Sockets";

const API = Config.API_URL;
const KEYS = ["hideLikeCount", "hideCommentCount", "disableDownload", "disableComments"];

const store = new Map(); // postId -> partial settings override
const listeners = new Set();

function pick(src) {
  const out = {};
  KEYS.forEach((k) => {
    if (typeof src?.[k] === "boolean") out[k] = src[k];
  });
  return out;
}

export function subscribePostSettings(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function applyPostSettings(postId, patch) {
  if (!postId) return;
  const id = String(postId);
  store.set(id, { ...(store.get(id) || {}), ...pick(patch) });
  listeners.forEach((l) => l(id));
}

// Live updates from the server (other devices / other users viewing the post).
let socketBound = false;
function bindSocket() {
  if (socketBound) return;
  socketBound = true;
  socket.on("postSettingsChanged", ({ postId, settings } = {}) => {
    if (postId && settings) applyPostSettings(postId, settings);
  });
}
bindSocket();

export async function updatePostSettings(postId, patch, current) {
  const id = String(postId);
  const rollback = {};
  Object.keys(patch).forEach((k) => {
    rollback[k] = !!current?.[k];
  });

  applyPostSettings(id, patch); // optimistic
  try {
    const res = await apiFetch(`${API}/auth/update-post-settings/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || "Could not update post settings.");
    if (data.settings) applyPostSettings(id, data.settings);
    return true;
  } catch (err) {
    applyPostSettings(id, rollback);
    Alert.alert("Couldn't update", err?.message || "Something went wrong. Please try again.");
    return false;
  }
}

/**
 * usePostSettings(post, isOwner, { includeDownload })
 *
 * Returns the live settings for the post plus `buildSettingsOptions(menu)`,
 * which gives the extra ⋮-menu entries (owner only). Each entry has
 * `custom: true` and its own `action`, so it works with both menu styles
 * used in the app:
 *   - light menus that call `opt.action`
 *   - dark menus that call `handleMenuAction(opt)` (guard those with
 *     `opt.custom ? opt.action() : handleMenuAction(opt)`).
 */
export default function usePostSettings(post, isOwner, { includeDownload = true } = {}) {
  const postId = post?._id;
  const [, bump] = useState(0);

  useEffect(() => {
    if (!postId) return undefined;
    return subscribePostSettings((id) => {
      if (id === String(postId)) bump((v) => v + 1);
    });
  }, [postId]);

  const override = (postId && store.get(String(postId))) || {};
  const settings = {
    hideLikeCount: override.hideLikeCount ?? !!post?.hideLikeCount,
    hideCommentCount: override.hideCommentCount ?? !!post?.hideCommentCount,
    disableDownload: override.disableDownload ?? !!post?.disableDownload,
    disableComments: override.disableComments ?? !!post?.disableComments,
  };

  const buildSettingsOptions = (menu) => {
    if (!isOwner || !postId) return [];
    const toggle = (key) => () => {
      menu?.close?.();
      updatePostSettings(postId, { [key]: !settings[key] }, settings);
    };
    const opts = [
      {
        key: "settings-hide-like",
        custom: true,
        icon: "eye-slash",
        label: settings.hideLikeCount ? "Show like count" : "Hide like count",
        color: "#333",
        action: toggle("hideLikeCount"),
      },
      {
        key: "settings-hide-comment-count",
        custom: true,
        icon: "eye-slash",
        label: settings.hideCommentCount ? "Show comment count" : "Hide comment count",
        color: "#333",
        action: toggle("hideCommentCount"),
      },
      {
        key: "settings-disable-comments",
        custom: true,
        icon: "comment-slash",
        label: settings.disableComments ? "Turn on comments" : "Turn off comments",
        color: "#333",
        action: toggle("disableComments"),
      },
    ];
    if (includeDownload) {
      opts.push({
        key: "settings-disable-download",
        custom: true,
        icon: "download",
        label: settings.disableDownload ? "Allow download" : "Disable download",
        color: "#333",
        action: toggle("disableDownload"),
      });
    }
    return opts;
  };

  return { ...settings, buildSettingsOptions };
}