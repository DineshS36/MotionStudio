import React from "react";
import type { FxLayer } from "../schema/sceneManifest.schema";
import type { PixelRect } from "../spatial/safeZones";
import type { V2ThemePalette } from "../theme/theme.tokens";
import { FxBentoGrid } from "./FxBentoGrid";
import { FxCodeFocus } from "./FxCodeFocus";
import { FxGlassWidgets } from "./FxGlassWidgets";
import { FxKallawaySplit } from "./FxKallawaySplit";
import { FxSpotlightType } from "./FxSpotlightType";
import { FxSvgDiagram } from "./FxSvgDiagram";
import { FxUiShowcase } from "./FxUiShowcase";

export interface FxLayerRenderInput {
  layer: FxLayer;
  rect: PixelRect;
  theme: V2ThemePalette;
  localFrame: number;
  durationFrames: number;
  aspectRatio: "9:16" | "16:9";
  anchorBottom?: boolean;
}

export function renderFxLayer({
  layer,
  rect,
  theme,
  localFrame,
  durationFrames,
  aspectRatio,
  anchorBottom,
}: FxLayerRenderInput): React.ReactElement {
  const shared = { rect, theme, localFrame, durationFrames, aspectRatio };

  switch (layer.skill) {
    case "fx-code-focus":
      return React.createElement(FxCodeFocus, { ...shared, props: layer.props });
    case "fx-kallaway-split":
      return React.createElement(FxKallawaySplit, { ...shared, props: layer.props });
    case "fx-glass-widgets":
      return React.createElement(FxGlassWidgets, { ...shared, props: layer.props });
    case "fx-bento-grid":
      return React.createElement(FxBentoGrid, { ...shared, props: layer.props });
    case "fx-svg-diagram":
      return React.createElement(FxSvgDiagram, { ...shared, props: layer.props });
    case "fx-ui-showcase":
      return React.createElement(FxUiShowcase, { ...shared, props: layer.props });
    case "fx-spotlight-type":
      return React.createElement(FxSpotlightType, {
        ...shared,
        props: layer.props,
        anchorBottom,
      });
  }
}
