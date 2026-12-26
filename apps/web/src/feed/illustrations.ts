const prints = import.meta.glob<string>("./prints/*.webp", {
	eager: true,
	query: "?url",
	import: "default",
});

export function illustration(bookId: string) {
	return prints[`./prints/${bookId}.webp`];
}
