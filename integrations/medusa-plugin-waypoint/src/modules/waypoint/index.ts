import { Module } from "@medusajs/framework/utils";
import WaypointModuleService from "./service";

export const WAYPOINT_MODULE = "waypoint";

export default Module(WAYPOINT_MODULE, { service: WaypointModuleService });

export type { WaypointPluginOptions } from "./types";
