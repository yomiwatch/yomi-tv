// Labels for the player UI: times, track names and the playback info.
import type { AudioTrack, Decision, Detail, SubtitleTrack } from "@yomiwatch/sdk/api/types";
import { lang, t } from "../../i18n";

const pad = (n: number) => (n < 10 ? `0${n}` : String(n));

/** 1:02:03 or 2:03. */
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** The top-right title as Meta parts: a movie's title, or the series, the code (`S1 · E3`) and the episode title. */
export function playerTitle(d: Detail): string[] {
  if (d.kind !== "episode") return [d.title];
  const episodeTitle = d.title || t("player.episode", { n: d.episode ?? "" });
  const code = [d.season != null ? `S${d.season}` : "", d.episode != null ? `E${d.episode}` : ""].filter(Boolean).join(" · ");
  return [d.seriesTitle ?? "", code, episodeTitle].filter(Boolean);
}

type DisplayNamesCtor = new (l: string[], o: { type: "language" }) => { of(code: string): string | undefined };

/** "English" for "eng"/"en"; the code itself when the name is unknown. */
export function languageName(code: string | undefined): string {
  if (!code) return t("player.unknownLanguage");
  const DisplayNames = (Intl as unknown as { DisplayNames?: DisplayNamesCtor }).DisplayNames;
  try {
    const name = DisplayNames ? new DisplayNames([lang()], { type: "language" }).of(code) : undefined;
    if (name && name !== code && name !== "root") return name.charAt(0).toLocaleUpperCase() + name.slice(1);
  } catch {
    /* an invalid code: show it as is */
  }
  return code;
}

export function channelsLabel(n: number): string {
  if (n === 1) return t("player.channels.mono");
  if (n === 2) return t("player.channels.stereo");
  if (n === 6) return "5.1";
  if (n === 8) return "7.1";
  return t("player.channels.n", { n });
}

const CODECS: Record<string, string> = {
  eac3: "Dolby Digital Plus",
  ac3: "Dolby Digital",
  truehd: "Dolby TrueHD",
  dts: "DTS",
  aac: "AAC",
  flac: "FLAC",
  opus: "Opus",
  mp3: "MP3",
  vorbis: "Vorbis",
};

export function codecLabel(codec: string): string {
  return CODECS[codec.toLowerCase()] ?? codec.toUpperCase();
}

/** The second line under an audio track's language, as Meta parts: channels and codec. */
export function audioDetail(a: AudioTrack): string[] {
  return [channelsLabel(a.channels), codecLabel(a.codec)];
}

/** The second line under a subtitle track: a note, the track's title, or a "Forced" flag; empty for none. */
export function subtitleDetail(s: SubtitleTrack): { text: string; forced?: boolean } {
  if (s.image) return { text: t("player.imageSubtitle") };
  if (s.title) return { text: s.title };
  if (s.forced) return { text: t("player.forced"), forced: true };
  return { text: "" };
}

/** The PLAYBACK INFO lines for a decision; video and audio as Meta parts. */
export function playbackInfo(d: Decision): { method: string; video: string[]; audio: string[]; subtitles: string } {
  const video =
    d.videoCodec === "copy"
      ? [t("player.info.original")]
      : [d.videoCodec === "hevc" ? "HEVC" : "H.264", t("player.info.transcoded")];
  const audio =
    d.audioCodec === "copy"
      ? [t("player.info.original")]
      : [d.audioCodec === "eac3" ? "E-AC-3" : "AAC", channelsLabel(d.audioChannels)];
  const subtitles =
    d.subtitle === "vtt" ? t("player.info.subText") : d.subtitle === "burnIn" ? t("player.info.subBurnIn") : t("player.info.subOff");
  return { method: t(`player.method.${d.method}`), video, audio, subtitles };
}

/** 0.75× / 1× / 1,25× in the UI language. */
export function speedLabel(r: number): string {
  return `${r.toLocaleString(lang() === "nl" ? "nl-NL" : "en-US")}×`;
}
