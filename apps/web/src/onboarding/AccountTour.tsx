import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	Library,
	CalendarDays,
	UserRound,
	Compass,
	UsersRound,
} from "lucide-react";
import { friendsEnabled } from "../features";
import { update, useSession } from "../library/session";
import { TourWelcome } from "./Walkthrough";
import { useMedia } from "../useMedia";
import "./accountTour.css";

const destinations = [
	{
		stage: 1,
		page: "library",
		label: "Library",
		copy: "Find your saved ideas and books here.",
		icon: Library,
	},
	{
		stage: 2,
		page: "for-you",
		label: "For you",
		copy: "See what’s on your reading plan this week.",
		icon: CalendarDays,
	},
	{
		stage: 3,
		page: "profile",
		label: "Profile",
		copy: "Check your reading stats and streak.",
		icon: UserRound,
	},
	...(friendsEnabled
		? [
				{
					stage: 4,
					page: "friends",
					label: "Friends",
					copy: "Find reading buddies and share a weekly goal.",
					icon: UsersRound,
				},
			]
		: []),
	{
		// Stage 5 was completion in the original tour. Never reopen it.
		stage: 6,
		page: "discover",
		label: "Discover",
		copy: "Head back to find your next read.",
		icon: Compass,
	},
];
const finished = 7;

export function AccountTour({
	page,
	preview,
}: {
	page: string;
	preview: boolean;
}) {
	const { data, owner } = useSession();
	const [sample, setSample] = useState(0);
	const stage = preview ? sample : (data.taste.accountTour ?? 0);
	const index = destinations.findIndex(
		(item) =>
			item.stage === stage ||
			(!friendsEnabled && stage === 4 && item.page === "discover"),
	);
	const target = destinations[index];
	const next = destinations[index + 1]?.stage ?? finished;
	const advance = useCallback(
		(to: number) => {
			if (preview) {
				setSample(to);
				return;
			}
			if (owner !== "account") return;
			update((current) =>
				(current.taste.accountTour ?? 0) >= to
					? current
					: {
							...current,
							taste: { ...current.taste, accountTour: to },
						},
			);
		},
		[owner, preview],
	);
	const arrived = target?.page === page;
	useEffect(() => {
		if (arrived) advance(next);
	}, [arrived, next, advance]);
	if (!destinations.some((item) => item.page === page)) return null;
	function skip() {
		advance(finished);
	}
	if (!stage && (page === "discover" || page === "profile"))
		return (
			<div className="account-tour-intro">
				<TourWelcome signedIn start={() => advance(1)} skip={skip} />
			</div>
		);
	if (!target || arrived) return null;
	return (
		<NavigationHint
			key={target.page}
			target={target}
			stage={index + 1}
			page={page}
			skip={skip}
		/>
	);
}

function NavigationHint({
	page,
	target,
	stage,
	skip,
}: {
	page: string;
	target: (typeof destinations)[number];
	stage: number;
	skip: () => void;
}) {
	const desktop = useMedia("(min-width: 960px)");
	const friendsCard =
		!desktop &&
		target.page === "friends" &&
		page === "profile" &&
		!location.search;
	const viaProfile = !desktop && target.page === "friends" && !friendsCard;
	const ref = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const tip = ref.current;
		if (!tip) return;
		const nav = document.querySelector(
			desktop
				? ".sidebar"
				: friendsCard
					? "[data-page=profile] main"
					: ".mobile-pill",
		);
		if (!nav) return;
		const selector = friendsCard
			? ".circle-panel .circle-main"
			: viaProfile
				? 'a[href="/profile"]'
				: target.page === "discover"
					? 'a[href^="/discover"]'
					: `a[href="/${target.page}"]`;
		let active: HTMLElement | null = null;
		const position = () => {
			const link = nav.querySelector<HTMLElement>(selector);
			if (active !== link) {
				active?.classList.remove("account-tour-target");
				if (active) size.unobserve(active);
				active = link;
				if (link) {
					size.observe(link);
					if (friendsCard) {
						const rect = link.getBoundingClientRect();
						if (
							rect.bottom > innerHeight - 80 ||
							rect.top < tip.offsetHeight + 20
						)
							link.scrollIntoView({ block: "center", behavior: "instant" });
					}
				}
			}
			const box = link?.getBoundingClientRect();
			const frame = friendsCard && box ? box : nav.getBoundingClientRect();
			if (
				!link ||
				!box?.width ||
				(friendsCard && (box.bottom < 0 || box.top > innerHeight)) ||
				box.bottom < frame.top ||
				box.top > frame.bottom
			) {
				tip.style.visibility = "hidden";
				return;
			}
			link.classList.add("account-tour-target");
			tip.style.visibility = "visible";
			const center = box.left + box.width / 2;
			const x = desktop
				? frame.right + 14
				: Math.max(
						10,
						Math.min(
							innerWidth - tip.offsetWidth - 10,
							center - tip.offsetWidth / 2,
						),
					);
			const mid = box.top + box.height / 2;
			const y = desktop
				? Math.min(
						innerHeight - tip.offsetHeight - 10,
						Math.max(10, mid - tip.offsetHeight / 2),
					)
				: frame.top - tip.offsetHeight - 14;
			tip.style.left = `${x}px`;
			const below = friendsCard && y < 10;
			tip.dataset.side = desktop ? "right" : below ? "below" : "above";
			tip.style.top = `${below ? frame.bottom + 12 : y}px`;
			tip.style.setProperty("--tip", `${desktop ? mid - y : center - x}px`);
		};
		const size = new ResizeObserver(position);
		size.observe(nav);
		size.observe(tip);
		const changes = new MutationObserver(position);
		changes.observe(nav, { childList: true, subtree: true });
		position();
		window.addEventListener("resize", position);
		window.addEventListener("scroll", position, true);
		return () => {
			active?.classList.remove("account-tour-target");
			size.disconnect();
			changes.disconnect();
			window.removeEventListener("resize", position);
			window.removeEventListener("scroll", position, true);
		};
	}, [target, desktop, friendsCard, viaProfile]);
	const Icon = target.icon;
	return (
		<div
			className="walkthrough account-hint"
			data-account-step={target.page}
			ref={ref}
		>
			<Icon size={19} aria-hidden="true" />
			<span role="status">
				<strong>
					Step {stage} of {destinations.length} · {target.label}
				</strong>
				{viaProfile ? "Open Profile to find Friends." : target.copy}
			</span>
			<button type="button" onClick={skip} aria-label="Skip tour">
				Skip
			</button>
		</div>
	);
}
