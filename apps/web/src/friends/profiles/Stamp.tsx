import type { StampName } from "../types";

const designs = {
	dawn: {
		paper: "#f8daa1",
		ink: "#764325",
		picture: (
			<>
				<path d="M33 56a23 23 0 0 1 46 0" fill="#e79047" />
				<path d="M56 22v6M43 25l2 5M32 32l4 4M25 43l5 2M69 25l-2 5M80 32l-4 4M87 43l-5 2" />
				<path
					d="M22 53q20-1 34 8 14-9 34-8v27q-20-1-34 6-14-7-34-6z"
					fill="#c36a44"
				/>
				<path
					d="M27 48q17 0 29 9 12-9 29-9v27q-17 0-29 8-12-8-29-8z"
					fill="#fff9e7"
				/>
				<path d="M56 57v26M32 56q9 1 17 6M32 62q9 1 17 6M63 62q8-5 17-6M63 68q8-5 17-6" />
			</>
		),
	},
	stack: {
		paper: "#cae3dc",
		ink: "#265452",
		picture: (
			<>
				<path fill="#4d9385" d="M82 81H35a9 9 0 0 1 0-18h47z" />
				<path fill="#fff8df" d="M82 67q-3 5 0 10H35a5 5 0 0 1 0-10z" />
				<path fill="#f1ae6d" d="M35 45h45a9 9 0 0 1 0 18H35z" />
				<path fill="#fff8df" d="M35 49q3 5 0 10h45a5 5 0 0 0 0-10z" />
				<g transform="rotate(-6 24 45)">
					<path d="M79 45H34a9 9 0 0 1 0-18h45z" fill="#7092bc" />
					<path fill="#fff8df" d="M79 31q-3 5 0 10H34a5 5 0 0 1 0-10z" />
				</g>
				<path d="M47 54v16l5-4 5 4V54Z" fill="#e27758" />
				<path d="M34 36h10M60 54h18M40 72h24" opacity=".5" />
			</>
		),
	},
	sprout: {
		paper: "#d6e6b9",
		ink: "#345539",
		picture: (
			<>
				<path d="M48 59Q48 38 35 33M61 58q0-21 15-28" />
				<path d="M43 43Q27 44 26 28q17-1 17 15Z" fill="#6ea482" />
				<path d="M49 48q-1-18 12-20 4 14-12 20Z" fill="#94b95f" />
				<path d="M64 44q8-18 22-13-3 16-22 13Z" fill="#5c9568" />
				<path d="M38 61h37l-5 22H43Z" fill="#dc9368" />
				<path d="M35 56h43v8H35z" fill="#fac491" />
				<path d="M46 69h20M47 73h19" opacity=".4" />
				<path
					d="M28 58q0 7 6 7-6 0-6 7 0-7-6-7 6 0 6-7ZM81 45q0 6 5 6-5 0-5 6 0-6-5-6 5 0 5-6Z"
					fill="#fff6c2"
				/>
			</>
		),
	},
	cheer: {
		paper: "#f8cfc7",
		ink: "#7c4144",
		picture: (
			<>
				<path
					d="M38 60a25 21 0 0 0 30 20l16 5-5-11a25 21 0 1 0-41-14Z"
					fill="#ee987b"
				/>
				<path
					d="M25 77l5-15C13 38 35 25 51 25c17 0 29 10 29 23S66 71 49 71q-4 0-9-1Z"
					fill="#fff6e7"
				/>
				<path d="M51 60c-25-15-9-31 0-18 8-13 24 3 0 18Z" fill="#e76e6b" />
				<path d="M75 26l4-6m2 12 6-3m-3 11 6 1" />
			</>
		),
	},
	letter: {
		paper: "#ddd4f1",
		ink: "#55446f",
		picture: (
			<>
				<path d="M25 47l31-23 31 23v34H25Z" fill="#967dbd" />
				<path d="M35 35h42v39H35Z" fill="#fff8e9" />
				<path d="M44 52h24m-19 6h14" />
				<path d="M56 37q0 6 6 6-6 0-6 6 0-6-6-6 6 0 6-6Z" fill="#ffcc67" />
				<path d="M25 47l31 21 31-21v34H25Z" fill="#cab9e9" />
				<path d="M25 81l31-21 31 21Z" fill="#b7a0dc" />
				<circle cx="56" cy="66" r="6" fill="#f79784" />
				<path d="M28 36l-5-4m12-2-2-6m50 12 5-4m-12-2 2-6" />
			</>
		),
	},
	cup: {
		paper: "#f9e2a0",
		ink: "#74481d",
		picture: (
			<>
				<path
					d="M36 33H24q0 21 20 21m32-21h12q0 21-20 21"
					fill="none"
					strokeWidth={3}
				/>
				<path d="M54 55h4q0 21 10 21v3H44v-3q10 0 10-21Z" fill="#e7a647" />
				<path d="M36 28h40q-1 33-20 34-19-1-20-34Z" fill="#ecac4a" />
				<path d="M56 34l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z" fill="#fff5c7" />
				<rect x="34" y="24" width="44" height="6" rx="2" fill="#ffdb7c" />
				<path d="M39 77h34v6H39Z" fill="#63947e" />
				<path
					d="M30 54q0 8 6 8-6 0-6 8 0-8-6-8 6 0 6-8ZM82 56q0 6 5 6-5 0-5 6 0-6-5-6 5 0 5-6Z"
					fill="#fff9e3"
				/>
			</>
		),
	},
};

export function Stamp({ name }: { name: StampName }) {
	const { paper, ink, picture } = designs[name];
	return (
		<svg
			viewBox="0 0 112 112"
			fill="none"
			aria-hidden="true"
			className="reader-stamp"
		>
			<rect x="7" y="7" width="98" height="98" fill={paper} />
			<rect
				x="7"
				y="7"
				width="98"
				height="98"
				stroke={paper}
				strokeDasharray=".1 8.07"
				strokeLinecap="round"
				style={{ strokeWidth: 11 }}
			/>
			<g stroke={ink} strokeLinecap="round" strokeLinejoin="round">
				<rect x="11" y="11" width="90" height="90" rx="3" opacity=".55" />
				<path
					d="M18 18h25m26 0h25M18 94h25m26 0h25M51 18h10m-10 76h10"
					opacity=".55"
				/>
				{picture}
			</g>
		</svg>
	);
}
