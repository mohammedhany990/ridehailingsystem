/**
 * The colours a driver can pick for their vehicle.
 *
 * <p>Stored as a key, never as a word, so the sheet can render it in the interface language: a
 * driver who picked white sees أبيض in Arabic and White in English. Vehicles saved before the
 * picker existed hold whatever the driver typed, and those still render exactly as typed - the
 * key test below is what tells the two apart.</p>
 */
export const VEHICLE_COLORS = [
  'white',
  'black',
  'silver',
  'grey',
  'blue',
  'red',
  'beige',
  'brown',
  'green',
  'other',
] as const;

export type VehicleColor = (typeof VEHICLE_COLORS)[number];

/** The colour key a stored value names, or null when it is free text from before the picker. */
export function colorKey(value: string | null | undefined): VehicleColor | null {
  const v = (value ?? '').trim().toLowerCase();
  return (VEHICLE_COLORS as readonly string[]).includes(v) ? (v as VehicleColor) : null;
}
