const lines = [
	"Finding the page you fell into…",
	"“Bookkeeper” has three pairs of double letters in a row.",
	"Shushing the library…",
	"“Level” reads the same backwards.",
	"Unfolding a dog-eared corner…",
	"“Listen” and “silent” use the same letters.",
	"Getting the commas in line…",
	"Saving you the window seat…",
];

// Advance once per navigation, not once per loading stage.
let index = Math.floor(Math.random() * lines.length);
export function nextOpening() {
	index = (index + 1) % lines.length;
}
export function openingLine() {
	return lines[index];
}
