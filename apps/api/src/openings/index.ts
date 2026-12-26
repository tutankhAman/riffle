import { editorialCopy, opening } from "@riffle/db/editorial";

export function withSetup<T extends { id: string }>(
	row: T,
): T & { setup?: string } {
	const setup = opening(row.id);
	return setup ? { ...row, ...editorialCopy(row.id), setup } : row;
}
