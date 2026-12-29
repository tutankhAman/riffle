import { ResponsiveCover } from "../feed/ResponsiveCover";
import { PrivateCover } from "./PrivateCover";
import { GenreStamp } from "./GenreStamp";
import { bookOrder, isPrepared } from "@riffle/core/catalog";
import { ChevronLeft, ChevronRight, Heart } from "lucide-react";
import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type CSSProperties,
} from "react";
import { coverUrl } from "../feed/covers";
import { coverPalette } from "../feed/palette";
import { PreparedCover } from "../reader/PreparedCover";
import type { LibraryBook } from "./Library";

type Binding = LibraryBook["story"];
export function Jacket({ story }: { story: Binding }) {
	const [failed, setFailed] = useState<string>();
	if ("personal" in story) return <PrivateCover details={story.personal} />;
	const art = isPrepared(story) ? coverUrl(story.bookId) : story.cover;
	return (
		<span className="jacket">
			{!art || failed === art ? (
				<PreparedCover story={story} size="cover" />
			) : (
				<ResponsiveCover
					id={story.bookId}
					src={art}
					onError={() => setFailed(art)}
				/>
			)}
		</span>
	);
}

// The local demo jackets are SVGs, outside the published JPEG palette.
const demoCloth = new Map([
	["/crow.svg", "#183230"],
	["/bell.svg", "#14334a"],
	["/station.svg", "#28443e"],
	["/tide.svg", "#f5d697"],
	["/money.svg", "#183e37"],
	["/crown.svg", "#2c203a"],
	["/marble.svg", "#7d3540"],
]);
// Reflowable editions have no fixed pagination. Estimate a printed page at
// 1,500 characters, then compress the range so even short spines fit a title.
function spineWidth(story: Binding) {
	const characters =
		"personal" in story
			? story.pages * 1500
			: isPrepared(story)
				? story.totalWeight
				: bookOrder(story).reduce(
						(sum, chapter) => sum + chapter.passage.en.join("").length,
						0,
					);
	const pages = Math.max(1, Math.ceil(characters / 1500));
	return 39 + (44 * pages) / (pages + 360);
}
function Spine({ book }: { book: LibraryBook }) {
	const { story, liked, finished } = book;
	const seed = Array.from(story.bookId).reduce(
		(n, c) => (31 * n + c.charCodeAt(0)) >>> 0,
		0,
	);
	const palette =
		"personal" in story
			? {
					dominant: story.personal.color,
					darkInk:
						[0.299, 0.587, 0.114].reduce(
							(v, k, i) =>
								v +
								k *
									Number.parseInt(
										story.personal.color.slice(i * 2 + 1, i * 2 + 3),
										16,
									),
							0,
						) > 155,
				}
			: coverPalette(story.bookId);
	const surname = story.author.split(" ").at(-1) ?? "";
	const style = {
		"--cloth": palette?.dominant ?? demoCloth.get(story.cover) ?? "#354743",
		"--grain-offset": (seed % 100) + "%",
		"--height": 87 + (seed % 14) + "%",
		"--width": spineWidth(story) + "px",
	} as CSSProperties;
	return (
		<span className="binding" style={style}>
			<span
				className="spine"
				data-style={seed % 3}
				data-dark-ink={palette?.darkInk ?? story.cover === "/tide.svg"}
				aria-hidden="true"
			>
				<span className="grain" />
				<span className="tooling">
					{liked ? <Heart fill="currentColor" /> : finished ? "✦" : "◆"}
				</span>
				<span
					className="spine-title"
					data-long={story.title.length > 18}
					data-extended={story.title.length > 35}
				>
					{story.title}
				</span>
				<GenreStamp genre={story.genre} />
				<span className="spine-author">
					{surname.length <= 8
						? surname
						: story.author
								.split(" ")
								.map((word) => word[0])
								.join("·")}
				</span>
			</span>
			<Jacket story={story} />
		</span>
	);
}

function centerBook(
	node: HTMLElement,
	active: HTMLElement,
	behavior: ScrollBehavior,
) {
	node.scrollTo({
		left: active.offsetLeft + (active.offsetWidth - node.clientWidth) / 2,
		behavior,
	});
}

export function Bookshelf({
	books,
	selected,
	choose,
}: {
	books: LibraryBook[];
	selected: string;
	choose: (id: string) => void;
}) {
	const rail = useRef<HTMLElement>(null);
	const [preview, setPreview] = useState<string>();
	const open = preview ?? selected;
	const drag = useRef<{
		x: number;
		left: number;
		moving: boolean;
		time: number;
		last: number;
		velocity: number;
	} | null>(null);
	const [edges, setEdges] = useState({ left: false, right: false });
	const measure = useCallback(() => {
		const node = rail.current;
		if (!node) return;
		const left = node.scrollLeft > 1;
		const right = node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
		setEdges((prev) =>
			prev.left === left && prev.right === right ? prev : { left, right },
		);
	}, []);
	useEffect(() => {
		const node = rail.current;
		if (!node) return;
		const observer = new ResizeObserver(() => {
			const active = node.querySelector<HTMLElement>('[aria-pressed="true"]');
			if (active) centerBook(node, active, "instant");
			measure();
		});
		observer.observe(node);
		node.addEventListener("scroll", measure);
		return () => {
			observer.disconnect();
			node.removeEventListener("scroll", measure);
		};
	}, [measure]);
	useEffect(() => {
		const node = rail.current;
		if (!node) return;
		const active = node.querySelector<HTMLElement>('[aria-pressed="true"]');
		if (active) centerBook(node, active, "auto");
		measure();
	}, [selected, books.length, measure]);
	function scroll(direction: number) {
		const node = rail.current;
		if (node) node.scrollBy({ left: direction * node.clientWidth * 0.72 });
	}
	return (
		<div className="oak">
			<section
				className="volumes"
				ref={rail}
				aria-label="Books on your shelf"
				onPointerDown={(e) => {
					if (e.pointerType !== "mouse" || e.button !== 0) return;
					drag.current = {
						x: e.clientX,
						left: e.currentTarget.scrollLeft,
						moving: false,
						time: e.timeStamp,
						last: e.clientX,
						velocity: 0,
					};
				}}
				onPointerMove={(e) => {
					const d = drag.current;
					if (!d || !(e.buttons & 1)) return;
					const delta = e.clientX - d.x;
					if (!d.moving && Math.abs(delta) < 5) return;
					if (!d.moving) {
						e.currentTarget.setPointerCapture(e.pointerId);
						e.currentTarget.dataset.dragging = "true";
						setPreview(undefined);
						d.moving = true;
					}
					const elapsed = e.timeStamp - d.time;
					if (elapsed > 0) {
						d.velocity = (d.last - e.clientX) / elapsed;
						d.last = e.clientX;
						d.time = e.timeStamp;
					}
					e.currentTarget.scrollLeft = d.left - delta;
				}}
				onPointerUp={(e) => {
					const d = drag.current;
					drag.current = null;
					delete e.currentTarget.dataset.dragging;
					if (
						d?.moving &&
						e.timeStamp - d.time < 80 &&
						!matchMedia("(prefers-reduced-motion: reduce)").matches
					) {
						const limit = e.currentTarget.clientWidth * 0.75;
						e.currentTarget.scrollBy({
							left: Math.max(-limit, Math.min(limit, d.velocity * 130)),
						});
					}
				}}
				onLostPointerCapture={(e) => {
					delete e.currentTarget.dataset.dragging;
					drag.current = null;
				}}
				onKeyDown={(e) => {
					const targets = e.currentTarget.querySelectorAll("button");
					const i = Array.from(targets).indexOf(e.target as HTMLButtonElement);
					const next = (
						{
							ArrowRight: i + 1,
							ArrowLeft: i - 1,
							Home: 0,
							End: targets.length - 1,
						} as Record<string, number>
					)[e.key];
					if (next === undefined) return;
					e.preventDefault();
					targets[next]?.focus();
				}}
			>
				{books.map((book) => (
					<button
						key={book.story.bookId}
						type="button"
						data-open={open === book.story.bookId}
						onPointerMove={(e) => {
							if (preview === book.story.bookId) return;
							if (e.pointerType !== "mouse" || e.buttons || !rail.current)
								return;
							const node = e.currentTarget;
							const x =
								node.offsetLeft +
								node.offsetWidth / 2 -
								rail.current.scrollLeft;
							const half = node.offsetHeight * 0.39;
							const nudge = Math.max(
								half - x,
								Math.min(0, rail.current.clientWidth - half - x),
							);
							node.style.setProperty("--nudge", nudge + "px");
							setPreview(book.story.bookId);
						}}
						onPointerLeave={(e) => {
							e.currentTarget.style.removeProperty("--nudge");
							setPreview(undefined);
						}}
						onFocus={(e) => {
							if (e.currentTarget.matches(":focus-visible"))
								setPreview(book.story.bookId);
						}}
						onBlur={() => setPreview(undefined)}
						aria-label={book.story.title}
						aria-pressed={selected === book.story.bookId}
						onClick={() => choose(book.story.bookId)}
					>
						<Spine book={book} />
					</button>
				))}
				{!books.length && (
					<span className="bare-shelf">Books appear here as you read.</span>
				)}
			</section>
			{edges.left && (
				<button
					type="button"
					className="shelf-arrow previous"
					aria-label="Scroll shelf left"
					onClick={() => scroll(-1)}
				>
					<ChevronLeft />
				</button>
			)}
			{edges.right && (
				<button
					type="button"
					className="shelf-arrow next"
					aria-label="Scroll shelf right"
					onClick={() => scroll(1)}
				>
					<ChevronRight />
				</button>
			)}
		</div>
	);
}
