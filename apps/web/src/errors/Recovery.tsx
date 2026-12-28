import { Component, type ReactNode } from "react";
import { openLink } from "../navigation";
import lost from "./lost.webp";
import retryCat from "./retry.webp";
import friends from "./letter.webp";
import "./recovery.css";

type Destination = { href: string; label: string };
type Options = {
	title: string;
	message: string;
	art?: "missing" | "friends" | "book" | "retry";
	retry?: { label: string; run: () => void };
	destination?: Destination;
	secondary?: Destination;
	standalone?: boolean;
};

export function Recovery({
	title,
	message,
	art = "retry",
	retry,
	destination,
	secondary,
	standalone,
}: Options) {
	const content = (
		<section className="recovery" role={retry ? "alert" : undefined}>
			<div className="recovery-art" data-art={art} aria-hidden="true">
				<img
					src={art === "friends" ? friends : art === "retry" ? retryCat : lost}
					alt=""
					onError={(event) => {
						event.currentTarget.hidden = true;
					}}
				/>
			</div>
			<h1>{title}</h1>
			<p>{message}</p>
			<div className="recovery-actions">
				{retry && (
					<button type="button" onClick={retry.run}>
						{retry.label}
					</button>
				)}
				{[destination, secondary].map(
					(link) =>
						link && (
							<a
								key={link.href}
								href={link.href}
								onClick={standalone ? undefined : openLink}
							>
								{link.label}
							</a>
						),
				)}
			</div>
		</section>
	);
	return standalone ? (
		<main className="recovery-stage">{content}</main>
	) : (
		content
	);
}

export function MissingPage() {
	return (
		<Recovery
			art="missing"
			title="Page unavailable"
			message="This link may be out of date. Find your next read or pick up a book from your library."
			destination={{ href: "/discover", label: "Discover" }}
			secondary={{ href: "/library", label: "My library" }}
		/>
	);
}

export function StartupError({ catalog = false }: { catalog?: boolean }) {
	return (
		<Recovery
			standalone
			title={catalog ? "Catalog unavailable" : "Couldn’t open Riffle"}
			message={
				catalog
					? "We couldn’t load the book list. Check your connection and try again."
					: "Something went wrong while opening this page. Reload it to try again."
			}
			retry={{ label: "Try again", run: () => location.reload() }}
		/>
	);
}

// Render and lazy import errors happen after the startup promise settles.
export class AppBoundary extends Component<{ children: ReactNode }> {
	state = { failed: false };
	static getDerivedStateFromError() {
		return { failed: true };
	}
	render() {
		return this.state.failed ? <StartupError /> : this.props.children;
	}
}
