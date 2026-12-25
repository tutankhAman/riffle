import type { PreparedStory } from "@riffle/core/catalog";
import "./prepared.css";

// Each print uses the same sky, paper and ink layers at all three cover sizes.
const prints = {
	fiction: {
		sky: "#df8958",
		paper: "#ffe3a5",
		ink: "#173d43",
		accent: "#aa3f21",
		shape: (
			<>
				<path d="M96 353l157-87 193 84-171 54z" fill="var(--accent)" />
				<path d="M195 370l65-152 99 155z" fill="var(--paper)" />
				<path d="M260 218l8 154 91 1z" opacity=".25" />
				<path d="M96 353l184 11 166-14-90 85H191z" />
				<path d="M96 353l184 11-89 71z" fill="var(--paper)" />
			</>
		),
	},
	mystery: {
		sky: "#294d5d",
		paper: "#ffe2a5",
		ink: "#0e2332",
		accent: "#d25d3d",
		shape: (
			<>
				<path d="M151 461V309a129 129 0 0 1 258 0v152z" />
				<path d="M247 327a58 58 0 1 1 66 0l39 134H208z" fill="var(--paper)" />
				<path d="M208 461l68-83 76 83z" fill="var(--accent)" />
				<path d="M280 386q22 0 19 48h-40q0-48 21-48m-9-12a9 9 0 1 0 18 0 9 9 0 1 0-18 0" />
			</>
		),
	},
	romance: {
		sky: "#db846d",
		paper: "#ffe4bd",
		ink: "#6f2938",
		accent: "#b24443",
		shape: (
			<>
				{[false, true].map((flip) => (
					<g
						key={String(flip)}
						transform={flip ? "translate(560 0) scale(-1 1)" : undefined}
					>
						<path d="M78 343q91 7 142 53c-1-49-62-90-18-139 33-35 72-15 73 31l-17 4c-5-34-36-28-35-1 0 42 71 76 33 128-71 30-145-9-178-76Z" />
						<path d="M105 365q63 43 112 42-47 21-112-42" fill="var(--accent)" />
						<circle cx="256" cy="266" r="4" fill="var(--paper)" />
						<path d="M259 288l13-10 8 37z" fill="var(--accent)" />
					</g>
				))}
			</>
		),
	},
	science: {
		sky: "#32687a",
		paper: "#fde4b4",
		ink: "#122b4d",
		accent: "#d85731",
		shape: (
			<g transform="rotate(-24 280 340)">
				<circle cx="280" cy="340" r="106" />
				<path
					d="M185 301q95 35 190 0"
					stroke="var(--accent)"
					strokeWidth="14"
					fill="none"
				/>
				<path
					d="M184 311C35 330 35 372 280 372S525 330 376 311"
					fill="none"
					stroke="var(--accent)"
					strokeWidth="18"
				/>
				<circle cx="388" cy="240" r="17" />
			</g>
		),
	},
	psychology: {
		sky: "#d8a244",
		paper: "#fff1bd",
		ink: "#244841",
		accent: "#c15332",
		shape: (
			<>
				<path d="M86 338q194-203 388 0-194 204-388 0" />
				<circle cx="280" cy="338" r="88" fill="var(--accent)" />
				<circle cx="280" cy="338" r="52" />
				<circle cx="306" cy="313" r="16" fill="var(--paper)" />
				<path
					d="M182 241l-17-30m115 4v-33m98 59 17-30"
					fill="none"
					stroke="currentColor"
					strokeWidth="7"
				/>
			</>
		),
	},
	philosophy: {
		sky: "#8eab96",
		paper: "#ffe7b6",
		ink: "#253a37",
		accent: "#af4d29",
		shape: (
			<>
				<path d="M139 466V326a141 141 0 0 1 282 0v140z" />
				<path d="M202 466V326a78 78 0 0 1 156 0v140z" fill="var(--paper)" />
				<circle cx="280" cy="324" r="45" fill="var(--accent)" />
				<path d="M202 466l39-68h78l39 68" fill="var(--sky)" />
			</>
		),
	},
	business: {
		sky: "#8498a2",
		paper: "#fae2a3",
		ink: "#203546",
		accent: "#c2542f",
		shape: (
			<>
				<path d="M103 453V318h85v-59h71v194zm219 0V298h82v41h62v114z" />
				<path d="M236 453V240l99-41v254z" fill="var(--accent)" />
				<path
					d="M270 253v134m27-146v146M148 338v51m222-70v66"
					stroke="var(--paper)"
					strokeWidth="9"
				/>
			</>
		),
	},
	"self-improvement": {
		sky: "#c28454",
		paper: "#ffedc2",
		ink: "#293d36",
		accent: "#ae4326",
		shape: (
			<>
				<path d="M121 453v-40h49v-40h49v-40h49v-40h49v-40h49v200z" />
				<path d="M366 253l74 64v136h-74z" fill="var(--accent)" />
				<circle cx="341" cy="208" r="28" fill="var(--accent)" />
			</>
		),
	},
};
export function PreparedCover({
	story,
	size,
}: {
	story: Pick<PreparedStory, "genre">;
	size: "panel" | "thumbnail" | "cover";
}) {
	const genre = story.genre.toLowerCase();
	const { sky, paper, ink, accent, shape } = Object.hasOwn(prints, genre)
		? prints[genre as keyof typeof prints]
		: prints.fiction;
	const palette = {
		color: ink,
		"--sky": sky,
		"--paper": paper,
		"--accent": accent,
	};
	return (
		<svg
			className={"print " + size}
			aria-hidden="true"
			viewBox="0 0 560 680"
			preserveAspectRatio="xMidYMid slice"
			style={palette}
		>
			<path fill={sky} d="M0 0h560v680H0z" />
			<circle cx="280" cy="328" r="184" fill={paper} />
			<circle
				cx="280"
				cy="328"
				r="204"
				fill="none"
				stroke={paper}
				opacity=".6"
			/>
			<path
				d="M45 206h81m-47-13h54m279 4h84m-93-12h44m-12 24h33"
				stroke={paper}
				fill="none"
				strokeWidth="3"
			/>
			<g fill="currentColor">
				{shape}
				<path d="M0 382q130 69 270 49t290-48v297H0z" />
			</g>
			<path d="M0 473q114 51 289 6t271-4v205H0z" fill={accent} />
			<path d="M0 544q150-79 297-22t263-37v195H0z" fill={ink} />
			<path
				d="M184 464h86m-39-12h133m-87 27h46m-35 50h115m-72 14h42"
				stroke={paper}
				strokeWidth="3"
				fill="none"
			/>
		</svg>
	);
}
