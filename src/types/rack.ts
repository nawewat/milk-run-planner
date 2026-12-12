/** Match the Rack type and named variants such as Glass Rack. */
export function isRackType(boxType: string): boolean {
  return /\brack\b/i.test(boxType) || boxType.includes('แร็ค') || boxType.includes('แร็ก');
}
