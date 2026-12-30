type Face = [family: string, weight: string, style: string, range?: string];
type Ask = [font: string, text: string | undefined, places: number[]];
export const CASES: { readonly faces: Face[]; readonly asks: Ask[] }[];
