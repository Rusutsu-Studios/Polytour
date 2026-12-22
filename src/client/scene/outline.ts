import * as THREE from "three";

/** A flat frame around a lot, centred on it. */
export function outlineGeometry(width: number, depth: number, border: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, -depth / 2);
  shape.lineTo(width / 2, -depth / 2);
  shape.lineTo(width / 2, depth / 2);
  shape.lineTo(-width / 2, depth / 2);
  shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-width / 2 + border, -depth / 2 + border);
  hole.lineTo(-width / 2 + border, depth / 2 - border);
  hole.lineTo(width / 2 - border, depth / 2 - border);
  hole.lineTo(width / 2 - border, -depth / 2 + border);
  hole.closePath();
  shape.holes.push(hole);
  return new THREE.ShapeGeometry(shape);
}
