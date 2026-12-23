import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Model } from "../model.js";
import { ball, GLASS, GOLD, tube } from "../models.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const WHITE = "#fdfbf6";
const WHITE_SHADE = "#c9d3d8";
const STONE = "#e2d8c6";
const GRASS = "#86b557";
const GRASS_SHADE = "#5b8f45";
const PINE = "#3f7f4c";
const PINE_SHADE = "#2a5c3c";
const JADE = "#4aa78c";

const EIGHTH = Math.PI / 8;

/** A wall between two rings, without lids. */
const ring = (top: number, bottom: number, height: number, sides = 8) =>
  new THREE.CylinderGeometry(top, bottom, height, sides, 1, true);

/**
 * An eight-sided temple roof on y = 0: hollow slopes, and corners that turn up.
 * Two corners point left and right on screen, so the eaves end in tips. It has
 * no lids: what carries it and what stands on its top hide both ends.
 */
function templeRoof(radius: number, height: number, top: number) {
  const roof = new THREE.CylinderGeometry(1, 1, 1, 16, 2, true);
  const position = roof.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const [x, z] = [position.getX(vertex), position.getZ(vertex)];
    const level = Math.round((position.getY(vertex) + 0.5) * 2);
    const turn = Math.atan2(x, z) / EIGHTH;
    // Every other point is a corner; the points between lie on straight edges.
    const corner = Math.round(turn) % 2 === 0;
    const reach = [radius, radius * 0.55, top][level];
    const away = reach * (corner ? 1 : Math.cos(EIGHTH));
    const lift = level === 0 && corner ? height * 0.16 : 0;
    position.setXYZ(
      vertex,
      Math.sin(turn * EIGHTH) * away,
      [0, height * 0.34, height][level] + lift,
      Math.cos(turn * EIGHTH) * away,
    );
  }
  return facet(roof);
}

/** A slim pine; its open foot stands in the grass. */
const pine = (x: number, y: number, z: number, scale: number): Part => ({
  geometry: facet(
    new THREE.ConeGeometry(0.034 * scale, 0.1 * scale, 7, 1, true),
  ),
  color: PINE,
  fade: PINE_SHADE,
  position: [x, y + 0.05 * scale, z],
});

/** A white tower with a glass crown on a green hill, beside a jade pavilion. */
export function busan(): Model {
  const tower = { x: -0.17, z: -0.01, foot: PLINTH_TOP + 0.05 };
  const hall = { x: 0.19, z: 0, foot: PLINTH_TOP + 0.045 };
  const at = (y: number) => [tower.x, y, tower.z] as const;
  const inHall = (y: number) => [hall.x, y, hall.z] as const;
  return hotelModel(
    [
      // The hill.
      {
        geometry: facet(
          new THREE.SphereGeometry(1, 12, 3, 0, Math.PI * 2, 0, Math.PI / 2),
        ),
        color: GRASS,
        fade: GRASS_SHADE,
        position: [tower.x, PLINTH_TOP - 0.004, 0],
        scale: [0.2, 0.07, 0.143],
      },
      pine(-0.3, 0.07, 0.035, 1),
      pine(-0.265, 0.075, -0.08, 1.15),
      pine(-0.205, 0.07, 0.093, 0.85),
      pine(-0.075, 0.07, 0.075, 1),
      pine(-0.09, 0.075, -0.09, 0.9),
      // The tower: a round foot, a slim shaft and a flared crown of glass.
      {
        geometry: tube(0.058, 0.066, 0.03, 12),
        color: STONE,
        position: at(tower.foot + 0.015),
      },
      {
        geometry: ring(0.029, 0.039, 0.46, 12),
        color: WHITE,
        fade: WHITE_SHADE,
        position: at(tower.foot + 0.03 + 0.23),
      },
      {
        geometry: ring(0.07, 0.029, 0.05, 12),
        color: WHITE,
        fade: WHITE_SHADE,
        position: at(0.565),
      },
      {
        geometry: ring(0.078, 0.069, 0.044, 12),
        color: GLASS,
        position: at(0.612),
      },
      {
        geometry: tube(0.026, 0.034, 0.04, 8),
        color: WHITE,
        position: at(0.69),
      },
      {
        geometry: tube(0.009, 0.012, 0.06, 6),
        color: WHITE,
        position: at(0.738),
      },
      { geometry: ball(0.014, 5), color: GOLD, position: at(0.775) },
      // The pavilion: jade columns on a stone terrace.
      {
        geometry: facet(tube(0.135, 0.145, 0.045, 8)),
        color: STONE,
        fade: "#bfb29c",
        position: inHall(hall.foot - 0.0225),
      },
      ...Array.from({ length: 8 }, (_, corner): Part => {
        const turn = corner * 2 * EIGHTH;
        return {
          geometry: new THREE.CylinderGeometry(
            0.0125,
            0.0125,
            0.13,
            5,
            1,
            true,
          ),
          color: JADE,
          position: [
            hall.x + Math.sin(turn) * 0.108,
            hall.foot + 0.065,
            hall.z + Math.cos(turn) * 0.108,
          ],
        };
      }),
      {
        geometry: facet(ring(0.134, 0.116, 0.052)),
        color: JADE,
        position: inHall(hall.foot + 0.124),
      },
      {
        geometry: ball(0.02, 6),
        color: GOLD,
        position: inHall(hall.foot + 0.275),
      },
    ],
    [
      {
        geometry: templeRoof(0.166, 0.115, 0.014),
        color: "#ffffff",
        position: inHall(hall.foot + 0.148),
      },
      {
        geometry: templeRoof(0.094, 0.055, 0.02),
        color: "#ffffff",
        position: at(0.632),
      },
    ],
  );
}
