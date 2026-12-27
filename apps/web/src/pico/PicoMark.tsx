import { useId } from "react";

export function PicoMark() {
	const id = useId();
	return (
		<svg
			aria-hidden="true"
			className="pico-mark"
			width="64"
			height="64"
			viewBox="0 0 100 100"
			fill="none"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<defs>
				<linearGradient id={id} x2="0" y2="1">
					<stop stopColor="#ffc064" />
					<stop offset=".55" stopColor="#ff9437" />
					<stop offset="1" stopColor="#d9531f" />
				</linearGradient>
			</defs>
			<g className="pico-kitten" stroke="#552719" strokeWidth="3">
				<g className="pico-head">
					<path
						fill={`url(#${id})`}
						d="M13 39Q9 22 14 9Q16 4 23 7Q34 11 40 19Q50 16 60 19Q69 9 81 6Q89 4 89 13Q92 27 87 40C101 64 83 79 50 79C17 79 0 64 13 39Z"
					/>
					<g stroke="none">
						<path
							fill="#a73b22"
							d="M19 32Q16 22 19 14Q26 15 33 23ZM68 23Q76 15 83 14Q85 23 81 33Z"
						/>
						<path
							fill="#ff9a82"
							d="M19 32Q18 23 21 19L31 24ZM70 24L81 18L81 32Z"
						/>
						<path
							fill="#c55320"
							d="M39 21L43 31Q46 33 45 20ZM47 19Q50 44 54 19ZM57 20L56 31Q58 32 63 21ZM12 43L23 47L10 49ZM10 53L22 55L12 59ZM88 43L77 47L91 49ZM90 53L78 55L88 59Z"
						/>
						<path
							fill="#fff0cb"
							d="M14 61C26 51 33 61 42 50Q50 42 58 50C67 61 74 51 86 61Q81 77 50 77T14 61"
						/>
						<ellipse cx="23" cy="56" rx="6" ry="3" fill="#f77452" />
						<ellipse cx="77" cy="56" rx="6" ry="3" fill="#f77452" />
					</g>
					{[33, 67].map((x) => (
						<g key={x} className="pico-eye" stroke="none">
							<ellipse cx={x} cy="44" rx="8.3" ry="10" fill="#fff6dc" />
							<ellipse cx={x} cy="44" rx="7.2" ry="9" fill="#301e1a" />
							<circle cx={x - 2} cy="40.5" r="2.6" fill="white" />
							<circle cx={x + 2} cy="48" r="1.4" fill="#ffcb7b" />
						</g>
					))}
					<path
						fill="#59271c"
						stroke="none"
						d="M45 51Q50 49 55 51Q55 54 50 56Q45 54 45 51"
					/>
					<path
						strokeWidth="2.4"
						d="M42 58Q46 62 50 56Q54 62 58 58M17 57L4 55M18 61L6 64M83 57L96 55M82 61L94 64"
					/>
				</g>
				<path
					fill="#fff6db"
					d="M14 66Q33 60 50 72Q67 60 86 66V85L50 95L14 85Z"
				/>
				<path
					fill="#315953"
					d="M10 69Q30 68 50 76Q70 68 90 69L86 89Q65 88 50 95Q35 88 14 89Z"
				/>
				<path d="M50 77V93" stroke="#153c39" strokeWidth="4" />
				<path fill="#ed7348" stroke="none" d="M62 73L69 71V85L65 82L62 86Z" />
				{[27, 73].map((x) => (
					<g key={x} transform={`translate(${x} 70)`}>
						<path
							d="M-10 0Q-10 -10 0 -10Q10 -10 10 0C10 10 -10 10 -10 0Z"
							fill="#fff1ce"
						/>
						<path d="M-3 2V5M3 2V5" stroke="#c68556" strokeWidth="1.7" />
					</g>
				))}
			</g>
		</svg>
	);
}
