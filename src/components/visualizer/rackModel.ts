export interface RackPart {
  width: number;
  height: number;
  length: number;
  x: number;
  y: number;
  z: number;
}

/** Cream-painted steel of the site racks. */
export const RACK_FRAME_COLOR = '#f1e6b8';
/** Slightly darker, worn paint on the forklift base. */
export const RACK_BASE_COLOR = '#e3d6a3';

/** Rim/base colours a new Box Master row starts with; on a rack they mean "not set". */
const DEFAULT_BOX_TRIM_COLORS = new Set(['#2b2e33', '#1a1b1f']);

/** Frame and base colours of a rack: the site cream unless the Box Master sets its own. */
export function rackColors(rimColor?: string, baseColor?: string) {
  const custom = (color?: string) => color && !DEFAULT_BOX_TRIM_COLORS.has(color.toLowerCase()) ? color : undefined;
  return { frame: custom(rimColor) ?? RACK_FRAME_COLOR, base: custom(baseColor) ?? RACK_BASE_COLOR };
}

/**
 * Steel transport rack as used on site (centered at the origin, y up): forklift base,
 * four corner posts, a double top rail on the long sides with a row of hanging hooks,
 * a middle post on each long side, side rails, and a base skirt with hidden caster wheels
 * (racks roll and stand straight on the truck floor, not on a pallet).
 */
export function rackFrame(width: number, length: number, height: number) {
  const tube = Math.min(0.045, Math.min(width, length, height) * 0.09);
  const x = (width - tube) / 2;
  const z = (length - tube) / 2;
  const floor = -height / 2;
  const top = height / 2 - tube / 2;
  const longOnX = width >= length;
  const rails: RackPart[] = [];
  const hooks: RackPart[] = [];

  // Wheeled base: casters hidden inside a steel channel skirt with dark slots.
  const deckHeight = Math.min(0.17, height * 0.1);
  const plate = Math.min(tube * 0.45, 0.02);
  const wheelRadius = Math.min(0.05, deckHeight * 0.3);

  // Horizontal ring of rails around all four sides at height y.
  const ring = (y: number, size = tube) => {
    for (const side of [-1, 1]) {
      rails.push({ width, height: size, length: size, x: 0, y, z: side * z });
      rails.push({ width: size, height: size, length, x: side * x, y, z: 0 });
    }
  };

  for (const sideX of [-x, x]) {
    for (const sideZ of [-z, z]) {
      // Corner posts stand a little proud of the top frame, as on the site racks.
      const postTop = height / 2 + Math.min(0.06, height * 0.035);
      rails.push({ width: tube, height: postTop - floor - deckHeight, length: tube, x: sideX, y: (postTop + floor + deckHeight) / 2, z: sideZ });
    }
  }
  ring(floor + deckHeight + tube / 2);
  ring(top);
  ring(floor + deckHeight + (height - deckHeight) * 0.4, tube * 0.8);

  // Long sides: a lower top rail with a comb of hooks hanging between the two top rails,
  // and middle posts that split the side into panels.
  const longSpan = longOnX ? width : length;
  const hookRail = top - Math.min(0.11, height * 0.07);
  const hookSize = Math.max(0.008, tube * 0.28);
  const hookCount = Math.max(4, Math.floor((longSpan - 2 * tube) / 0.09));
  const posts = Math.max(1, Math.round(longSpan / 0.95)) - 1;
  for (const side of [-1, 1]) {
    const along = (offset: number, part: Omit<RackPart, 'x' | 'z'> & { across: number }) => {
      const { across, ...rest } = part;
      return longOnX
        ? { ...rest, x: offset, z: side * across }
        : { ...rest, x: side * across, z: offset };
    };
    const across = longOnX ? z : x;
    rails.push(along(0, {
      width: longOnX ? longSpan : tube * 0.8, length: longOnX ? tube * 0.8 : longSpan,
      height: tube * 0.8, y: hookRail, across,
    }));
    for (let i = 0; i < hookCount; i++) {
      const offset = -longSpan / 2 + tube + ((i + 0.5) / hookCount) * (longSpan - 2 * tube);
      hooks.push(along(offset, {
        width: hookSize, length: hookSize, height: top - hookRail, y: (top + hookRail) / 2, across,
      }));
    }
    for (let i = 1; i <= posts; i++) {
      const offset = -longSpan / 2 + (i / (posts + 1)) * longSpan;
      rails.push(along(offset, {
        width: tube * 0.8, length: tube * 0.8, height: hookRail - floor - deckHeight,
        y: (hookRail + floor + deckHeight) / 2, across,
      }));
    }
  }

  const base: RackPart[] = [];
  const skirtBottom = floor + wheelRadius * 0.7;
  const barH = Math.max(0.02, tube * 0.6);
  // Bottom bar of the skirt, and the deck plate on top.
  for (const side of [-1, 1]) {
    base.push({ width, height: barH, length: tube, x: 0, y: skirtBottom + barH / 2, z: side * z });
    base.push({ width: tube, height: barH, length, x: side * x, y: skirtBottom + barH / 2, z: 0 });
  }
  base.push({ width, length, height: plate, x: 0, y: floor + deckHeight - plate / 2, z: 0 });
  // Vertical webs between the bars leave a row of dark slots along every side.
  const skirtH = floor + deckHeight - skirtBottom;
  const webs = (span: number) => Math.max(2, Math.round(span / 0.3));
  for (const side of [-1, 1]) {
    const nx = webs(width);
    for (let i = 0; i <= nx; i++) {
      base.push({ width: tube, height: skirtH, length: tube, x: -x + (i / nx) * 2 * x, y: skirtBottom + skirtH / 2, z: side * z });
    }
    const nz = webs(length);
    for (let i = 1; i < nz; i++) {
      base.push({ width: tube, height: skirtH, length: tube, x: side * x, y: skirtBottom + skirtH / 2, z: -z + (i / nz) * 2 * z });
    }
  }
  // Dark core behind the slots (wheel wells), and four casters inside the corners.
  const core = { width: width - tube * 1.6, length: length - tube * 1.6, height: skirtH, x: 0, y: skirtBottom + skirtH / 2, z: 0 };
  const inset = Math.min(0.14, width * 0.12, length * 0.12);
  const wheels = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => ({
    x: sx * (width / 2 - inset), z: sz * (length / 2 - inset), y: floor + wheelRadius, radius: wheelRadius, width: wheelRadius * 0.8,
  })));
  const casterForks = wheels.map((wheel) => ({
    width: wheel.width * 1.6, length: wheel.radius * 1.4, height: floor + deckHeight - (wheel.y + wheel.radius * 0.2),
    x: wheel.x, y: (floor + deckHeight + wheel.y + wheel.radius * 0.2) / 2, z: wheel.z,
  }));

  return { tube, rails, hooks, base, core, wheels, casterForks, deckHeight, hookRail };
}
