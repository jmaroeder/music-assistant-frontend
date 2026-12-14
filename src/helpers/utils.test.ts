import { ImageType, MediaType } from "@/plugins/api/interfaces";
import type {
  MediaItemImage,
  MediaItemType,
  QueueItem,
} from "@/plugins/api/interfaces";
import { preferTrackArtwork } from "@/composables/trackArtworkPreference";
import { album } from "../../tests/fixtures/album";
import { artist } from "../../tests/fixtures/artist";
import { track } from "../../tests/fixtures/track";
import { afterEach, describe, expect, it, vi } from "vitest";

// `getProvider` decides whether an image is considered fetchable: an
// unloaded/disabled provider, or a music source the user may not see, is
// absent from the map entirely.
vi.mock("@/plugins/api", () => ({
  api: {
    baseUrl: "http://server",
    providers: {},
    getProvider: (id: string) =>
      ({
        "filesystem--loaded": { available: true },
        "filesystem--offline": { available: false },
      })[id],
  },
}));

vi.mock("@/plugins/auth", () => ({ authManager: { hasScope: vi.fn() } }));

const {
  getMediaItemImage,
  getMediaItemImageUrl,
  getTrackOwnThumb,
  getTrackReleaseYear,
} = await import("./utils");

const image = (
  provider: string,
  remotely_accessible: boolean,
  path = "cover.jpg",
): MediaItemImage =>
  ({
    type: ImageType.THUMB,
    path,
    provider,
    remotely_accessible,
  }) as MediaItemImage;

const albumWith = (images: MediaItemImage[]) =>
  ({ name: "Black to the Blind", metadata: { images } }) as MediaItemType;

describe("getMediaItemImage", () => {
  afterEach(() => vi.restoreAllMocks());

  it("keeps a remote image whose provider is no longer loaded", () => {
    // artwork written by a metadata provider that has since been disabled: the
    // url is self-contained, so the server can still resolve and resize it
    const img = image("theaudiodb", true, "https://r2.theaudiodb.com/a.jpg");
    expect(getMediaItemImage(albumWith([img]))).toEqual(img);
  });

  it("skips a provider-relative image whose provider is no longer loaded", () => {
    // a bare path means only that provider can say what it is relative to
    const stale = image("filesystem--gone", false, "Vader/01.mp3");
    const usable = image("filesystem--loaded", false, "Vader/02.mp3");
    expect(getMediaItemImage(albumWith([stale, usable]))).toEqual(usable);
  });

  it("keeps a proxied image of a music source the user cannot see", () => {
    // another user's private source started the queue: the server serves its
    // artwork through the image proxy to anyone viewing that queue
    const img = {
      ...image("opensubsonic--other-user", false, "cover-id"),
      proxy_id: "abc123",
    };
    expect(getMediaItemImage(albumWith([img]))).toEqual(img);
  });

  it("skips a proxied image whose provider is offline", () => {
    const offline = {
      ...image("filesystem--offline", false, "Vader/01.mp3"),
      proxy_id: "abc123",
    };
    const usable = image("filesystem--loaded", false, "Vader/02.mp3");
    expect(getMediaItemImage(albumWith([offline, usable]))).toEqual(usable);
  });

  it("returns nothing when no image is fetchable", () => {
    const stale = image("filesystem--gone", false, "Vader/01.mp3");
    expect(getMediaItemImage(albumWith([stale]))).toBeUndefined();
  });

  it("applies the same rule to the single image on a summary item", () => {
    // summary/playlog items carry one image only, so a discarded image leaves
    // no second candidate and the item falls back to its media type icon
    const img = image("theaudiodb", true, "https://r2.theaudiodb.com/a.jpg");
    const summaryItem = { name: "Berserker", image: img } as MediaItemType;
    expect(getMediaItemImage(summaryItem)).toEqual(img);
  });

  it("prefers a radio stream's live artwork over the station's own image", () => {
    // a station's own image is generic, while it plays, the live ICY/stream
    // metadata carries the artwork for the track actually on air
    const queueItem = {
      media_item: albumWith([image("theaudiodb", true, "station.jpg")]),
      streamdetails: {
        stream_metadata: { image_url: "https://stream.example/cover.jpg" },
      },
    } as unknown as QueueItem;

    expect(getMediaItemImage(queueItem)).toEqual({
      type: ImageType.THUMB,
      path: "https://stream.example/cover.jpg",
      provider: "builtin",
      remotely_accessible: true,
    });
  });

  it("keeps the station's image when the live artwork cannot be loaded", () => {
    // an http url is blocked as mixed content on an https page, and the proxy
    // has no route for a url it never issued an id for, so the station's own
    // image beats live artwork that would only render broken
    vi.spyOn(window.location, "protocol", "get").mockReturnValue("https:");
    const stationImage = image(
      "theaudiodb",
      true,
      "https://station.example/a.jpg",
    );
    const queueItem = {
      media_item: albumWith([stationImage]),
      streamdetails: {
        stream_metadata: { image_url: "http://stream.example/cover.jpg" },
      },
    } as unknown as QueueItem;

    expect(getMediaItemImage(queueItem)).toEqual(stationImage);
  });
});

describe("getMediaItemImage with prefer_track_artwork", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    preferTrackArtwork.value = false;
  });

  it("prefers the album image for a track while the setting is off", () => {
    const albumImage = image("filesystem--loaded", false, "album.jpg");
    const trackImage = image("filesystem--loaded", false, "track.jpg");
    const item = track({
      album: album({ metadata: { images: [albumImage] } }),
      metadata: { images: [trackImage] },
    });
    expect(getMediaItemImage(item)).toEqual(albumImage);
  });

  it("shows a track's own thumb when the setting is on", () => {
    preferTrackArtwork.value = true;
    const albumImage = image("filesystem--loaded", false, "album.jpg");
    const trackImage = image("filesystem--loaded", false, "track.jpg");
    const item = track({
      album: album({ metadata: { images: [albumImage] } }),
      metadata: { images: [trackImage] },
    });
    expect(getMediaItemImage(item)).toEqual(trackImage);
  });

  it("falls back to the album image when a track has no own thumb", () => {
    preferTrackArtwork.value = true;
    const albumImage = image("filesystem--loaded", false, "album.jpg");
    const item = track({
      album: album({ metadata: { images: [albumImage] } }),
    });
    expect(getMediaItemImage(item)).toEqual(albumImage);
  });

  it("leaves album and artist items alone while the setting is on", () => {
    preferTrackArtwork.value = true;
    const albumImage = image("filesystem--loaded", false, "album.jpg");
    expect(
      getMediaItemImage(album({ metadata: { images: [albumImage] } })),
    ).toEqual(albumImage);
    const artistImage = image("filesystem--loaded", false, "artist.jpg");
    expect(
      getMediaItemImage(artist({ metadata: { images: [artistImage] } })),
    ).toEqual(artistImage);
  });
});

describe("getTrackOwnThumb", () => {
  it("returns the track's first fetchable own thumb", () => {
    const stale = image("filesystem--gone", false, "a.jpg");
    const usable = image("filesystem--loaded", false, "b.jpg");
    const item = track({ metadata: { images: [stale, usable] } });
    expect(getTrackOwnThumb(item)).toEqual(usable);
  });

  it("returns nothing when the track has no own thumb", () => {
    expect(getTrackOwnThumb(track())).toBeUndefined();
  });

  it("returns nothing for items that are not tracks", () => {
    const img = image("filesystem--loaded", false, "cover.jpg");
    expect(
      getTrackOwnThumb(album({ metadata: { images: [img] } })),
    ).toBeUndefined();
    expect(
      getTrackOwnThumb(artist({ metadata: { images: [img] } })),
    ).toBeUndefined();
  });
});

describe("getMediaItemImageUrl", () => {
  it("addresses an image that has a proxy_id by its opaque id", () => {
    const img = { ...image("filesystem--loaded", false), proxy_id: "abc123" };
    expect(getMediaItemImageUrl(img, 256)).toBe(
      "http://server/imageproxy/abc123?size=256",
    );
  });

  it("falls back to the url itself for an image with no proxy_id", () => {
    // a server that issues opaque ids refuses the legacy path-based form, so
    // the proxy is no route for an image it never handed an id to, as with
    // one built from a radio stream's live metadata
    const img = image("builtin", true, "https://stream.example/cover.jpg");
    expect(getMediaItemImageUrl(img, 256)).toBe(
      "https://stream.example/cover.jpg",
    );
  });
});

describe("getTrackReleaseYear", () => {
  const track = (release_date?: string) =>
    ({
      media_type: MediaType.TRACK,
      name: "Pressure",
      metadata: { release_date },
    }) as MediaItemType;
  const album = (year?: number) =>
    ({
      media_type: MediaType.ALBUM,
      name: "All We Know",
      year,
    }) as MediaItemType;

  it("hides the year when it repeats the album being listed", () => {
    expect(
      getTrackReleaseYear(track("2005-07-26"), album(2005)),
    ).toBeUndefined();
  });

  it("keeps an original year that differs from the album", () => {
    // a reissue or compilation: the song came out before this release
    expect(getTrackReleaseYear(track("1978-06-01"), album(2015))).toBe(1978);
  });

  it("keeps the year outside an album listing", () => {
    const playlist = {
      media_type: MediaType.PLAYLIST,
      name: "Mix",
    } as MediaItemType;
    expect(getTrackReleaseYear(track("2005-07-26"))).toBe(2005);
    expect(getTrackReleaseYear(track("2005-07-26"), playlist)).toBe(2005);
  });

  it("returns nothing without a release date", () => {
    expect(getTrackReleaseYear(track(), album(2005))).toBeUndefined();
  });
});
