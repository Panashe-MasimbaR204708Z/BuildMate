export type ColourFamily = 'Whites' | 'Stones' | 'Earths' | 'Greens' | 'Blues' | 'Darks';

export interface Colour {
  id: string;
  name: string;
  hex: string;
  family: ColourFamily;
}

/** Original sample palette for the demo. Names and values are invented. */
export const COLOURS: Colour[] = [
  { id: 'chalk-line', name: 'Chalk Line', hex: '#F2EFE8', family: 'Whites' },
  { id: 'plaster-dust', name: 'Plaster Dust', hex: '#E9E3D8', family: 'Whites' },
  { id: 'lime-wash', name: 'Lime Wash', hex: '#E2DCCD', family: 'Whites' },
  { id: 'cement-board', name: 'Cement Board', hex: '#C9C5BD', family: 'Stones' },
  { id: 'quarry-grey', name: 'Quarry Grey', hex: '#A9A59D', family: 'Stones' },
  { id: 'slate-roof', name: 'Slate Roof', hex: '#6F6E6A', family: 'Stones' },
  { id: 'raw-linen', name: 'Raw Linen', hex: '#D9CBB2', family: 'Earths' },
  { id: 'sandstone', name: 'Sandstone', hex: '#C9AE87', family: 'Earths' },
  { id: 'terracotta-tile', name: 'Terracotta Tile', hex: '#B8693F', family: 'Earths' },
  { id: 'kiln-brick', name: 'Kiln Brick', hex: '#9A4A2E', family: 'Earths' },
  { id: 'red-oxide', name: 'Red Oxide', hex: '#7A3B2A', family: 'Earths' },
  { id: 'walnut-stain', name: 'Walnut Stain', hex: '#5B4636', family: 'Earths' },
  { id: 'sage-render', name: 'Sage Render', hex: '#B5BCA5', family: 'Greens' },
  { id: 'lichen', name: 'Lichen', hex: '#8E9A7B', family: 'Greens' },
  { id: 'moss-course', name: 'Moss Course', hex: '#66714F', family: 'Greens' },
  { id: 'forest-ply', name: 'Forest Ply', hex: '#3E4A3A', family: 'Greens' },
  { id: 'harbour-mist', name: 'Harbour Mist', hex: '#B8C4C6', family: 'Blues' },
  { id: 'tidal-flat', name: 'Tidal Flat', hex: '#8FA3A8', family: 'Blues' },
  { id: 'slate-blue', name: 'Slate Blue', hex: '#58707C', family: 'Blues' },
  { id: 'deep-estuary', name: 'Deep Estuary', hex: '#2F4450', family: 'Blues' },
  { id: 'soot-black', name: 'Soot Black', hex: '#262522', family: 'Darks' },
  { id: 'iron-grey', name: 'Iron Grey', hex: '#3A3937', family: 'Darks' },
  { id: 'bitumen', name: 'Bitumen', hex: '#2C2A27', family: 'Darks' },
  { id: 'night-shift', name: 'Night Shift', hex: '#1F2A33', family: 'Darks' },
];

export const FAMILIES: ColourFamily[] = ['Whites', 'Stones', 'Earths', 'Greens', 'Blues', 'Darks'];

export const SAMPLE_POT_PRICE_CENTS = 450;

/** Relative luminance of a #RRGGBB colour (WCAG). */
export function luminance(hex: string): number {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

export function readableOn(hex: string): '#1C1B19' | '#F7F4EF' {
  return luminance(hex) > 0.28 ? '#1C1B19' : '#F7F4EF';
}
