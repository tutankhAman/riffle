// Single-colour printer's marks. The cutouts expose the cloth beneath the foil.
const dies: Record<string, string> = {
	general:
		"M2 5Q10 3 15 8V28Q9 24 2 26Z M30 5Q22 3 17 8V28Q23 24 30 26Z M6 10Q10 10 13 12V14Q10 12 6 12Z M26 10Q22 10 19 12V14Q22 12 26 12Z",
	history:
		"M16 1L31 10H1Z M3 11H29V14H3Z M5 15H9V25H5Z M14 15H18V25H14Z M23 15H27V25H23Z M3 26H29V28H3Z M1 29H31V31H1Z",
	biography:
		"M16 1A12 15 0 1 1 16 31A12 15 0 1 1 16 1 M16 3A10 13 0 1 1 16 29A10 13 0 1 1 16 3 M11 21Q15 18 11 14C6 6 18 2 20 10L23 14H21L20 17H17Q17 20 22 22Q16 27 10 23Z",
	// A two-masted boat
	fiction:
		"M15 2h1v20h-1z M14 4Q6 10 4 19l10-1Q11 11 14 4 M18 7l10 12-10-1z M2 21q13 2 28-1l-6 6H8z M3 28q5-2 9 0t9 0q5-2 9 0-5 0-9 2t-9 0q-4-2-9-2",
	// An Attic amphora
	philosophy:
		"M10 2h12v2H10z M12 5h8q-2 5 3 9 5 5-5 13h-4Q4 19 9 14q5-4 3-9 M10 15h12l-1-1H11z M10 17q0 5 5 8l-3-8z M11 28h10l2 2H9z M10 7Q1 5 7 16l1-2q-3-6 2-5z M22 7q9-2 3 9l-1-2q3-6-2-5z",
	// A watchful cat
	mystery:
		"M7 3l7 5h4l7-5-1 9q5 8-8 14Q3 20 8 12z M9 13q1 5 6 4-1-4-6-4 M23 13q-1 5-6 4 1-4 6-4 M14 20h4l-2 2z M6 18l-6-2 6 1z M7 20l-7 2 6-3z M26 18l6-2-6 1z M25 20l7 2-6-3z M9 25l7 3 7-3-7 6z",
	// A tulip and its folded leaves
	romance:
		"M6 4q5 1 10 9 4-7 10-9-1 13-11 15Q6 18 6 4 M12 6l4-5 4 5-4 4z M15 20h2v11h-2z M14 29Q6 27 3 15q9 3 11 14 M18 27q1-8 11-12-2 9-11 12",
	// A ringed planet
	science:
		"M6 17A10 10 0 0 1 24 9L6 19z M8 23l18-11A10 10 0 0 1 8 23 M5 17Q-5 32 24 11q10-8 2-5 13-2-4 11Q-8 36 5 17 M4 4l1 3 3 1-3 1-1 3-1-3-3-1 3-1z M26 22l1 3 3 1-3 1-1 3-1-3-3-1 3-1z",
	// Two profiles
	psychology:
		"M12 30L4 28q5-6 2-11C-1 3 15-2 21 4 10 3 11 12 14 17l-4 1 2 6 3 1z M18 30l-2-7-3-1-1-3 5-1Q9 3 22 6q4 2 4 7l4 5-4 1-1 5h-5l3 4z M21 12l3 1-3 1z",
	// A young fern
	"self-improvement":
		"M7 31Q14 11 22 8 15 15 9 31z M19 10Q19 1 30 1q-1 9-11 9 M15 13Q10 6 16 1q4 4-1 12 M11 19Q4 15 8 7q5 4 3 12 M8 26Q1 24 2 15q6 3 6 11 M18 14q6-5 12-1-6 6-12 1 M14 20q6-5 12 0-7 5-12 0 M11 26q7-4 12 2-9 3-12-2",
	// An ear of wheat
	business:
		"M15 31V11h2v20z M16 10q-5-4 0-10 5 6 0 10 M14 14Q6 12 6 4q8 3 8 10 M18 14q8-2 8-10-8 3-8 10 M14 21Q5 19 4 11q9 4 10 10 M18 21q9-2 10-10-9 4-10 10 M14 28Q4 26 2 18q9 2 12 10 M18 28q10-2 12-10-9 2-12 10",
};
export function GenreStamp({ genre }: { genre: string }) {
	const key = genre.toLowerCase();
	return (
		<svg
			className="imprint"
			viewBox="0 0 32 32"
			fill="currentColor"
			aria-hidden="true"
		>
			<path
				fillRule="evenodd"
				d={Object.hasOwn(dies, key) ? dies[key] : dies.fiction}
			/>
		</svg>
	);
}
