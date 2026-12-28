import { lazy } from "react";
import { live } from "./account/port";

export const readingRoomEnabled = false;

// Hiding the feature and enabling sample data are independent choices.
export const friendsEnabled = import.meta.env?.VITE_RIFFLE_FRIENDS !== "off";
export const friendsDemo =
	!live || import.meta.env?.VITE_RIFFLE_FRIENDS === "demo";
export const Friends = friendsEnabled
	? lazy(() => import("./friends/Friends"))
	: null;
