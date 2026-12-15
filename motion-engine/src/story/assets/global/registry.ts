import React from "react";
import type {
  StoryAspectRatio,
  StoryLightingMood,
  StoryPalette,
} from "../../schema/shotSheet.schema";
import { BunkerCorridorBg } from "../../series/bunker-rules/BunkerCorridorBg";
import {
  BunkerHazardBeaconProp,
  BunkerWallPanelProp,
} from "../../series/bunker-rules/BunkerProps";
import { SurvivorSilhouette } from "../../series/bunker-rules/SurvivorSilhouette";
import { BunkerHudSkin, ExplainerHudSkin, HudSkinRenderProps } from "./HudSkins";

export interface StorySceneRenderProps {
  width: number;
  height: number;
  frame: number;
  fps: number;
  beatId: string;
  aspectRatio: StoryAspectRatio;
  palette: StoryPalette;
  mood: StoryLightingMood;
  sceneProps?: Record<string, unknown>;
}

export interface StoryActorRenderProps {
  frame: number;
  fps: number;
  pose: string;
  gaze: "left" | "right" | "center" | "down" | "up";
  flipX?: boolean;
  scale?: number;
  opacity?: number;
  palette: StoryPalette;
  mood: StoryLightingMood;
  props?: Record<string, unknown>;
}

export interface StoryPropRenderProps {
  width: number;
  height: number;
  frame: number;
  fps: number;
  palette: StoryPalette;
  mood: StoryLightingMood;
  opacity?: number;
  props?: Record<string, unknown>;
}

const GlobalVoidStage: React.FC<StorySceneRenderProps> = ({ palette }) =>
  React.createElement("div", {
    style: {
      position: "absolute",
      inset: 0,
      background: `radial-gradient(ellipse at 50% 42%, ${palette.mid} 0%, ${palette.bg} 62%, ${palette.bgDeep} 100%)`,
    },
  });

const SCENE_REGISTRY: Record<string, React.FC<StorySceneRenderProps>> = {
  "global/void-stage": GlobalVoidStage,
  "bunker-rules/corridor-bg": BunkerCorridorBg,
};

const ACTOR_REGISTRY: Record<string, React.FC<StoryActorRenderProps>> = {
  "bunker-rules/survivor-silhouette": SurvivorSilhouette,
};

const PROP_REGISTRY: Record<string, React.FC<StoryPropRenderProps>> = {
  "bunker-rules/wall-panel": BunkerWallPanelProp,
  "bunker-rules/hazard-beacon": BunkerHazardBeaconProp,
};

const HUD_REGISTRY: Record<string, React.FC<HudSkinRenderProps>> = {
  "bunker-hud": BunkerHudSkin,
  "explainer-hud": ExplainerHudSkin,
};

export const KNOWN_STORY_SCENE_IDS: readonly string[] = Object.keys(SCENE_REGISTRY);
export const KNOWN_STORY_ACTOR_IDS: readonly string[] = Object.keys(ACTOR_REGISTRY);
export const KNOWN_STORY_PROP_IDS: readonly string[] = Object.keys(PROP_REGISTRY);
export const KNOWN_STORY_HUD_SKINS: readonly string[] = Object.keys(HUD_REGISTRY);

export function resolveStoryScene(
  componentId: string
): React.FC<StorySceneRenderProps> | null {
  return SCENE_REGISTRY[componentId] ?? null;
}

export function resolveStoryActor(
  componentId: string
): React.FC<StoryActorRenderProps> | null {
  return ACTOR_REGISTRY[componentId] ?? null;
}

export function resolveStoryProp(
  componentId: string
): React.FC<StoryPropRenderProps> | null {
  return PROP_REGISTRY[componentId] ?? null;
}

export function resolveStoryHudSkin(
  skinId: string
): React.FC<HudSkinRenderProps> | null {
  return HUD_REGISTRY[skinId] ?? null;
}

export function isKnownStoryAssetId(
  kind: "scene" | "actor" | "prop" | "hud",
  id: string,
  localAssets: readonly string[] = []
): boolean {
  if (localAssets.indexOf(id) !== -1) {
    return true;
  }
  switch (kind) {
    case "scene":
      return Boolean(SCENE_REGISTRY[id]);
    case "actor":
      return Boolean(ACTOR_REGISTRY[id]);
    case "prop":
      return Boolean(PROP_REGISTRY[id]);
    case "hud":
      return id === "none" || Boolean(HUD_REGISTRY[id]);
  }
}

export function registerStoryScene(
  id: string,
  component: React.FC<StorySceneRenderProps>
): void {
  SCENE_REGISTRY[id] = component;
}

export function registerStoryActor(
  id: string,
  component: React.FC<StoryActorRenderProps>
): void {
  ACTOR_REGISTRY[id] = component;
}

export function registerStoryProp(
  id: string,
  component: React.FC<StoryPropRenderProps>
): void {
  PROP_REGISTRY[id] = component;
}

export function registerStoryHudSkin(
  id: string,
  component: React.FC<HudSkinRenderProps>
): void {
  HUD_REGISTRY[id] = component;
}
