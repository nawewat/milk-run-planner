export interface RackPart {
  width: number;
  height: number;
  length: number;
  x: number;
  y: number;
  z: number;
}

/** Cream-painted steel of the site racks. */
export const RACK_FRAME_COLOR = '#e8dcae';
/** Slightly darker, worn paint on the forklift base. */
export const RACK_BASE_COLOR = '#d6c896';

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
 * a middle post on each long side, and side rails at the lower third.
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

  const clearance = Math.min(0.15, height * 0.16, width * 0.24);
  const plate = Math.min(tube * 0.45, clearance * 0.2);
  const deckHeight = clearance + 2 * plate;

  // Horizontal ring of rails around all four sides at height y.
  const ring = (y: number, size = tube) => {
    for (const side of [-1, 1]) {
      rails.push({ width, height: size, length: size, x: 0, y, z: side * z });
      rails.push({ width: size, height: size, length, x: side * x, y, z: 0 });
    }
  };

  for (const sideX of [-x, x]) {
    for (const sideZ of [-z, z]) {
      rails.push({ width: tube, height: height - deckHeight, length: tube, x: sideX, y: floor + deckHeight + (height - deckHeight) / 2, z: sideZ });
    }
  }
  ring(floor + deckHeight + tube / 2);
  ring(top);
  ring(floor + deckHeight + (height - deckHeight) * 0.36, tube * 0.8);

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

  // Solid steel skid with two narrow fork pockets running front to back.
  const pocket = Math.min(0.28, width * 0.17);
  const pocketCenter = width * 0.27;
  // A bottom plate closes the pockets underneath, so they read as holes in the base.
  const sole = Math.max(plate * 1.6, 0.02);
  const skidHeight = clearance + plate - sole;
  const blocks = [
    [-width / 2, -pocketCenter - pocket / 2],
    [-pocketCenter + pocket / 2, pocketCenter - pocket / 2],
    [pocketCenter + pocket / 2, width / 2],
  ].map(([from, to]) => ({
    width: to - from, height: skidHeight, length, x: (from + to) / 2,
    y: floor + sole + skidHeight / 2, z: 0,
  }));
  const bottom = { width, length, height: sole, x: 0, y: floor + sole / 2, z: 0 };
  const deck = {
    width, length, height: plate, x: 0, y: floor + deckHeight - plate / 2, z: 0,
  };

  // Dark parts standing upright inside, seen through the film.
  const cargo: RackPart[] = [];
  const innerLong = longSpan - 3 * tube;
  const innerShort = (longOnX ? length : width) - 3 * tube;
  const cargoTop = hookRail - tube;
  const cargoBottom = floor + deckHeight + tube * 1.5;
  const panels = Math.max(3, Math.floor(innerLong / 0.16));
  for (let i = 0; i < panels; i++) {
    const offset = -innerLong / 2 + ((i + 0.5) / panels) * innerLong;
    const panelHeight = (cargoTop - cargoBottom) * (i % 3 === 1 ? 0.9 : 1);
    const part = { height: panelHeight, y: cargoBottom + panelHeight / 2 };
    cargo.push(longOnX
      ? { ...part, width: 0.012, length: innerShort, x: offset, z: 0 }
      : { ...part, width: innerShort, length: 0.012, x: 0, z: offset });
  }

  return { tube, rails, hooks, cargo, base: [bottom, ...blocks, deck], deckHeight, hookRail };
}
