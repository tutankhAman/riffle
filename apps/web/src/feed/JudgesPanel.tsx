import { ArrowUpRight, ChevronDown, Play, X } from "lucide-react";
import apis from "./sarvam/apis.svg?no-inline";
import contentStudio from "./sarvam/content-studio.svg?no-inline";
import cowork from "./sarvam/cowork.svg?no-inline";
import documentAI from "./sarvam/doc-agents.svg?no-inline";
import mark from "./sarvam/mark.svg?no-inline";
import bulbul from "./sarvam/model-02.svg?no-inline";
import sarvam105b from "./sarvam/model-06.svg?no-inline";
import saaras from "./sarvam/model-08.svg?no-inline";
import translate from "./sarvam/model-13.svg?no-inline";
import prism from "./sarvam/model-15.svg?no-inline";
import voiceAgents from "./sarvam/voice-agents.svg?no-inline";
import wordmark from "./sarvam.svg";
import "./judges.css";

// Sarvam artwork from sarvam.ai/models and sarvam.ai/startup-program.
// Token Factory uses the Sarvam mark and Dictate uses the API family icon.
const products: [string, string, string][] = [
	[
		sarvam105b,
		"Sarvam 105B",
		"Writes Discover cards, translates books and answers Pico questions with citations.",
	],
	[mark, "Token Factory", "Finds related ideas across books."],
	[documentAI, "Document AI", "Extracts text from scanned PDF pages."],
	[
		translate,
		"Sarvam Translate",
		"Translates selections for side-by-side reading in 10 Indian languages.",
	],
	[
		bulbul,
		"Bulbul",
		"Reads passages, translations and recall questions aloud.",
	],
	[
		contentStudio,
		"Content Studio",
		"Dubs the Pride and Prejudice introduction into Hindi.",
	],
	[
		voiceAgents,
		"Voice Agents",
		"Lets you talk to Pico and discuss recall questions aloud.",
	],
	[apis, "Dictate", "Turns spoken notes into editable annotations."],
	[saaras, "Saaras", "Transcribes spoken recall answers for review."],
	[
		prism,
		"Prism",
		"Checks recall answers against the passage and a reviewed answer.",
	],
	[
		cowork,
		"Cowork",
		"Suggests what to read next in Reading Stats for connected workspaces.",
	],
];

export default function JudgesPanel({
	compact = false,
}: {
	compact?: boolean;
}) {
	return (
		<>
			<button
				className="judges-button"
				type="button"
				popoverTarget="judges-guide"
			>
				{compact ? (
					<img src={mark} alt="Sarvam – For judges" />
				) : (
					<>
						<img src={wordmark} alt="Sarvam" />
						<span>For judges</span>
						<ChevronDown size={14} aria-hidden />
					</>
				)}
			</button>
			<section
				className="judges-panel"
				id="judges-guide"
				popover="auto"
				aria-label="For judges"
			>
				<div className="judges-heading">
					<h2>For judges</h2>
					<button
						type="button"
						aria-label="Close guide"
						popoverTarget="judges-guide"
						popoverTargetAction="hide"
					>
						<X size={18} />
					</button>
				</div>
				<a
					href="https://youtu.be/UMfIdvUWmFc"
					target="_blank"
					rel="noopener noreferrer"
				>
					<Play size={17} fill="currentColor" aria-hidden />
					<span>
						<strong>Watch the product demo</strong>Product walkthrough at a
						glance
					</span>
					<ArrowUpRight size={19} aria-hidden />
				</a>
				<h3>How Riffle uses Sarvam</h3>
				<ul>
					{products.map(([icon, name, description]) => (
						<li key={name}>
							<img src={icon} alt="" width={24} height={24} />
							<div>
								<strong>{name}</strong> {description}
							</div>
						</li>
					))}
				</ul>
			</section>
		</>
	);
}
