import { lazy, Suspense } from "react";

const JudgesPanel = lazy(() =>
	import("./JudgesPanel").catch(() => ({ default: () => <></> })),
);

export function JudgesGuide({ compact = false }: { compact?: boolean }) {
	return (
		<Suspense fallback={null}>
			<JudgesPanel compact={compact} />
		</Suspense>
	);
}
