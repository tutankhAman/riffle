import colors from "./palette.generated.json";

const palettes = new Map(Object.entries(colors));

export function coverPalette(bookId: string) {
	return palettes.get(bookId);
}
