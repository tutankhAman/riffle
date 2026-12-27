import type { Details } from "@riffle/core/imports";
import { GenreStamp } from "./GenreStamp";
import { useState } from "react";
export function PrivateCover({ details }: { details: Details }) {
	const [failed, set] = useState("");
	const { title, author, color, cover, genre } = details;
	return (
		<span className="jacket personal">
			{cover && failed !== cover ? (
				<img src={cover} draggable={false} alt="" onError={() => set(cover)} />
			) : (
				<span className="cloth-cover" style={{ backgroundColor: color }}>
					<GenreStamp genre={genre} />
					<span
						style={{
							fontSize:
								(title.length > 55 ? 8 : title.length > 24 ? 11 : 15) + "cqw",
						}}
					>
						{title}
					</span>
					<span>{author || "Riffle"}</span>
				</span>
			)}
		</span>
	);
}
