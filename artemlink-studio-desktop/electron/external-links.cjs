"use strict";

const SAFE_EXTERNAL_HOSTS = new Set([
  "instagram.com", "www.instagram.com", "tiktok.com", "www.tiktok.com",
  "youtube.com", "www.youtube.com", "youtu.be",
  "twitch.tv", "www.twitch.tv", "clips.twitch.tv",
  "t.me", "telegram.me", "soundcloud.com", "www.soundcloud.com",
  "vk.com", "www.vk.com", "bandcamp.com", "www.bandcamp.com",
  "spotify.com", "open.spotify.com", "music.apple.com"
]);

function getSafeExternalUrl(value) {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    if (!SAFE_EXTERNAL_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

module.exports = { getSafeExternalUrl };
