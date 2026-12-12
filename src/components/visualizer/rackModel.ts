export function rackFrame(width: number, length: number, height: number) {
  const tube = Math.min(0.045, Math.min(width, length, height) * 0.09);
  const x = (width - tube) / 2;
  const z = (length - tube) / 2;
  const rails = [];
  for (const sideX of [-x, x]) {
    for (const sideZ of [-z, z]) {
      rails.push({ width: tube, height, length: tube, x: sideX, y: 0, z: sideZ });
    }
  }
  for (const level of [0.23, 0.73, 0.87]) {
    const y = (level - 0.5) * height;
    for (const side of [-1, 1]) {
      rails.push({ width, height: tube, length: tube, x: 0, y, z: side * z });
      rails.push({ width: tube, height: tube, length, x: side * x, y, z: 0 });
    }
  }
  const floor = -height / 2;
  const clearance = Math.min(0.15, height * 0.16, width * 0.24);
  const plate = Math.min(tube * 0.45, clearance * 0.2);
  const pocketWidth = (width - 3 * tube) / 2;
  const deckHeight = clearance + 2 * plate;

  // Three webs separate two open channels that run from front to back.
  const webs = [-x, 0, x].map(x => ({
    width: tube, height: clearance + plate, length, x,
    y: floor + (clearance + plate) / 2, z: 0,
  }));
  const soles = [-1, 1].map(side => ({
    width: pocketWidth, height: plate, length,
    x: side * (pocketWidth + tube) / 2, y: floor + plate / 2, z: 0,
  }));
  const deck = {
    width, length, height: plate, x: 0, y: floor + deckHeight - plate / 2, z: 0,
  };
  return { tube, rails, base: [...webs, ...soles, deck], deckHeight };
}
