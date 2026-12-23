/**
 * Deterministic maths.
 *
 * ECMAScript only pins down + - * / and Math.sqrt to the last bit. Math.sin,
 * Math.cos, Math.pow, Math.hypot and friends may differ between browsers, and
 * one differing bit is enough to change who wins a race. Everything under
 * src/sim therefore uses only exact operations, plus the functions below.
 * test/purity.test.ts enforces that.
 *
 * The polynomial coefficients are the fdlibm __kernel_sin/__kernel_cos ones
 * (Copyright (C) 1993 by Sun Microsystems, Inc., freely redistributable).
 */
export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;
const HALF_PI = 1.5707963267948966;

function kernelSin(x: number): number {
  const z = x * x;
  const r =
    8.33333333332248946124e-3 +
    z *
      (-1.98412698298579493134e-4 +
        z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10)));
  return x + z * x * (-1.66666666666666324348e-1 + z * r);
}

function kernelCos(x: number): number {
  const z = x * x;
  const r =
    z *
    (4.16666666666666019037e-2 +
      z *
        (-1.38888888888741095749e-3 +
          z *
            (2.48015872894767294178e-5 +
              z * (-2.75573143513906633035e-7 + z * (2.08757232129817482790e-9 + z * -1.13596475577881948265e-11)))));
  return 1 - (0.5 * z - z * r);
}

/** Sine, accurate to about 1e-14 for |x| < 1e4 and bit-identical everywhere. */
export function dsin(x: number): number {
  const q = Math.floor(x / HALF_PI + 0.5);
  const r = x - q * HALF_PI;
  switch (((q % 4) + 4) % 4) {
    case 0:
      return kernelSin(r);
    case 1:
      return kernelCos(r);
    case 2:
      return -kernelSin(r);
    default:
      return -kernelCos(r);
  }
}

/** Cosine, with the same guarantees as {@link dsin}. */
export function dcos(x: number): number {
  const q = Math.floor(x / HALF_PI + 0.5);
  const r = x - q * HALF_PI;
  switch (((q % 4) + 4) % 4) {
    case 0:
      return kernelCos(r);
    case 1:
      return -kernelSin(r);
    case 2:
      return -kernelCos(r);
    default:
      return kernelSin(r);
  }
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}
