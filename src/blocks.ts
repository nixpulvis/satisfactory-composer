// What the blueprints of the app have in common: the foundations that they stand on, and the openings that their belts and pipes join.
import { Building, type BuildingPort, type Factory } from "satisfactory-engine/factory";
import type { Vec3 } from "./router.ts";

/** Foundations of 1 m in a place of this width and length. */
export const floorOf = (width: number, length: number) =>
  Array.from({ length: Math.ceil(width / 8) }, (_, i) => 4 + 8 * i).flatMap((x) =>
    Array.from({ length: Math.ceil(length / 8) }, (_, i) => 4 + 8 * i).map((z) => new Building("Foundation_8x1_01", { id: `floor ${x} ${z}`, at: [x, 0.5, z] })),
  );
/** The opening of a splitter, a merger or a junction that looks in this direction. */
export const facing = (b: Building, way: Vec3): BuildingPort => b.ports.find((p) => p.way.every((v, i) => Math.abs(v - way[i]) < 0.01))!;
/** An opening whose place the library does not know. */
export const openingAt = (building: Building, name: string, at: Vec3, way: Vec3, pipe: boolean): BuildingPort => ({ building, name, at, way, pipe, items: [] });
/** The factory with other settings in each building of a class. */
export const withChanged = <B extends Building>(factory: Factory, type: abstract new (...options: never[]) => B, settings: Partial<B>): Factory =>
  factory.with({ buildings: factory.buildings.map((b) => (b instanceof type ? Object.assign(Building.from({ ...b }), settings) : b)) });
