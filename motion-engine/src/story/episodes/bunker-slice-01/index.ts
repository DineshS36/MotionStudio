import type { StudioTelemetry } from "../../../pipeline";
import { validateTelemetry } from "../../../pipeline";
import { ShotSheet, ShotSheetSchema } from "../../schema/shotSheet.schema";
import mockTelemetryJson from "./mockTelemetry.json";
import shotSheet16x9Json from "./shotSheet.16x9.json";
import shotSheet9x16Json from "./shotSheet.9x16.json";

export const BUNKER_MOCK_TELEMETRY: StudioTelemetry =
  validateTelemetry(mockTelemetryJson);

export const BUNKER_SLICE_9X16: ShotSheet = ShotSheetSchema.parse(shotSheet9x16Json);
export const BUNKER_SLICE_16X9: ShotSheet = ShotSheetSchema.parse(shotSheet16x9Json);
