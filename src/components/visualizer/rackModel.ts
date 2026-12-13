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
 * a middle post on each long side, and a skid with two fork pockets on four
 * corner caster wheels (racks roll and stand straight on the truck floor, not on a pallet).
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

  // Base: four caster wheels at the corners carry a steel skid with two fork pockets.
  const wheelRadius = Math.min(0.055, height * 0.035);
  const casterHeight = wheelRadius * 2 + Math.min(0.035, wheelRadius * 0.7);
  const skidHeight = Math.min(0.13, height * 0.08);
  const deckHeight = casterHeight + skidHeight;
  const plate = Math.min(tube * 0.45, 0.02);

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
  const skidBottom = floor + casterHeight;
  const skidCenter = skidBottom + skidHeight / 2;
  // Two fork pockets run across the short side, so they open on both long faces.
  const pocketW = Math.min(0.24, longSpan * 0.17);
  const pocketH = skidHeight * 0.6;
  const band = (skidHeight - pocketH) / 2;
  const pocketCenter = longSpan * 0.26;
  const shortSpan = longOnX ? length : width;
  const alongLong = (from: number, to: number, y: number, h: number): RackPart => longOnX
    ? { width: to - from, height: h, length: shortSpan, x: (from + to) / 2, y, z: 0 }
    : { width: shortSpan, height: h, length: to - from, x: 0, y, z: (from + to) / 2 };
  const half = longSpan / 2;
  // Bands above and below the pockets, and solid blocks between them.
  base.push(alongLong(-half, half, skidBottom + band / 2, band));
  base.push(alongLong(-half, half, skidBottom + skidHeight - band / 2, band));
  for (const [from, to] of [
    [-half, -pocketCenter - pocketW / 2],
    [-pocketCenter + pocketW / 2, pocketCenter - pocketW / 2],
    [pocketCenter + pocketW / 2, half],
  ]) base.push(alongLong(from, to, skidCenter, pocketH));
  base.push({ width, length, height: plate, x: 0, y: floor + deckHeight - plate / 2, z: 0 });
  // Dark lining inside each pocket so it reads as an opening.
  const core: RackPart[] = [-1, 1].map((side) => alongLong(
    side * pocketCenter - pocketW / 2 + 0.004, side * pocketCenter + pocketW / 2 - 0.004, skidCenter, pocketH - 0.008));

  // Four swivel casters at the corners, under the skid.
  const inset = Math.min(0.1, width * 0.1, length * 0.1);
  const wheels = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => ({
    x: sx * (width / 2 - inset), z: sz * (length / 2 - inset), y: floor + wheelRadius, radius: wheelRadius, width: wheelRadius * 0.8,
  })));
  const casterForks = wheels.flatMap((wheel) => {
    const forkTop = skidBottom;
    const plateH = Math.min(0.012, (casterHeight - wheel.radius * 2) * 0.5);
    return [
      // Mounting plate and swivel under the skid
      { width: wheel.radius * 2.2, length: wheel.radius * 2.2, height: plateH, x: wheel.x, y: forkTop - plateH / 2, z: wheel.z },
      // Fork legs either side of the wheel, down to the axle
      ...[-1, 1].map((side) => ({
        width: 0.008, length: wheel.radius * 1.1, height: forkTop - plateH - wheel.y,
        x: wheel.x + side * (wheel.width / 2 + 0.006), y: (forkTop - plateH + wheel.y) / 2, z: wheel.z,
      })),
    ];
  });

  return { tube, rails, hooks, base, core, wheels, casterForks, deckHeight, hookRail };
}
