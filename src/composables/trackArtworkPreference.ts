// Whether tracks that carry artwork of their own show it instead of the album
// cover, as chosen by the server's prefer_track_artwork metadata setting.
import { api } from "@/plugins/api";
import { Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { ref } from "vue";

/** Reactive mirror of the server's prefer_track_artwork setting. */
export const preferTrackArtwork = ref(false);

// Temporary debug hook for browser-console diagnosis of the gate; remove before merge.
declare global {
  interface Window {
    __maTrackArtwork?: { pref: typeof preferTrackArtwork };
  }
}
if (typeof window !== "undefined") {
  window.__maTrackArtwork = { pref: preferTrackArtwork };
}

/**
 * Read the setting from the metadata controller. The api caches the value, so
 * calling this again after a reconnect is cheap; a failed read leaves the
 * default in place, and a role that may not read the core settings keeps it.
 */
export const loadPreferTrackArtworkPreference = async function () {
  console.debug("[trackArtwork] loader start");
  if (!authManager.hasScope(Scope.CONFIG_CORE_READ)) {
    console.debug("[trackArtwork] loader bail: no CONFIG_CORE_READ scope");
    return;
  }
  try {
    const value = await api.getCoreConfigValue(
      "metadata",
      "prefer_track_artwork",
    );
    console.debug("[trackArtwork] loader got value:", value);
    preferTrackArtwork.value = value === true;
  } catch (err) {
    console.error(
      "[trackArtworkPreference] failed to read setting 'prefer_track_artwork'",
      err,
    );
  }
};
