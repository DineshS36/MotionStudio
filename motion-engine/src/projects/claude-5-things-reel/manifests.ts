import rawManifestJson from "./manifest.json";
import {
  SceneManifest,
  SceneManifestSchema,
  V2AspectRatio,
  V2PlatformTarget,
} from "../../v2";

function deriveManifestTarget(
  base: SceneManifest,
  aspectRatio: V2AspectRatio,
  platformTarget: V2PlatformTarget,
  projectIdSuffix: string,
  titleSuffix: string
): SceneManifest {
  return SceneManifestSchema.parse({
    ...base,
    meta: {
      ...base.meta,
      projectId: `${base.meta.projectId.replace(/-(9x16|16x9)$/, "")}-${projectIdSuffix}`,
      title: `${base.meta.title.replace(/\s*\((9:16|16:9)\)$/, "")} (${titleSuffix})`,
      aspectRatio,
      platformTarget,
    },
  });
}

export const CLAUDE_REEL_BASE_MANIFEST: SceneManifest =
  SceneManifestSchema.parse(rawManifestJson);

export const CLAUDE_REEL_MANIFEST_9X16: SceneManifest = deriveManifestTarget(
  CLAUDE_REEL_BASE_MANIFEST,
  "9:16",
  "ig-reels",
  "9x16",
  "9:16"
);

export const CLAUDE_REEL_MANIFEST_16X9: SceneManifest = deriveManifestTarget(
  CLAUDE_REEL_BASE_MANIFEST,
  "16:9",
  "yt-long",
  "16x9",
  "16:9"
);
