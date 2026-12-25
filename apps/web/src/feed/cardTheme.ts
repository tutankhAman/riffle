import type { CSSProperties } from "react";
import { coverPalette } from "./palette";

type Theme = CSSProperties &
	Record<`--cover-${"ink" | "muted" | "accent" | "shade"}`, string>;

export function cardTheme(bookId: string): Theme | undefined {
	const colors = coverPalette(bookId);
	if (!colors) return;
	return {
		"--cover-ink": colors.ink,
		"--cover-muted": colors.muted,
		"--cover-accent": colors.accent,
		"--cover-shade": colors.shade,
	};
}
