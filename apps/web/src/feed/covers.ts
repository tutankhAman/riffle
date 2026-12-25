// Published covers are independent of the full-bleed story illustrations.
const covers = import.meta.glob<string>("./covers/*.jpg", {
	eager: true,
	query: "?url",
	import: "default",
});

export function coverUrl(bookId: string): string | undefined {
	return covers[`./covers/${bookId}.jpg`];
}
