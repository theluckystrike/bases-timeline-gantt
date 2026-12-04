// Pro facade through GitHub Sponsors + /pro/go attribution links.
// product.yaml holds the matching configuration values.
import type { SponsorsConfig, SponsorsManager } from './license/index';
import { proValueCardUrl, showProNoticeWithWhatPro } from './license/github-obsidian';
import type { Notice } from 'obsidian';

export const PLUGIN_ID = 'bases-timeline-gantt';
export const PRO_LABEL = 'Pro';
export const UPGRADE_COMMAND_ID = 'upgrade-to-pro';
export const UPGRADE_COMMAND_NAME = `Upgrade to ${PRO_LABEL}`;

/** Appends (Pro) to a UI label consistently. */
export function proLabel(label: string): string {
	return `${label} (${PRO_LABEL})`;
}

export const SPONSORS: SponsorsConfig = {
	// Public client id of the seller's OAuth App (device flow on, no client secret anywhere).
	clientId: 'Ov23lic5UPGPZqhBlBGg',
	sponsorLogin: 'theluckystrike',
	minMonthlyUsd: 9,
	oneTimeUsd: 29,
	// 0 = a one-time sponsorship turns Pro on for life.
	oneTimeMonths: 0,
	// Read-only profile access: the sponsorship tier fields need it. No repository or write access.
	scope: 'read:user',
};

export const PRO_UI = {
	proSummary:
		'Pro adds interactive bar date shifting and resizing with atomic YAML frontmatter rewrites and 1-click Undo, dependency arrows with overdue and critical-path highlighting, milestone diamond markers, and SVG and Markdown Mermaid Gantt export.',
	priceText: 'Sponsor $9 a month, or $29 once. When you have paid $29 in total, Pro stays on.',
};

export const DATE_EDIT_PRO_LEAD = `Interactive bar date shifting, resizing, and 1-click Undo are ${PRO_LABEL} features.`;
export const DEPENDENCIES_PRO_LEAD = `Dependency arrows, overdue alerts, and critical-path highlighting are ${PRO_LABEL} features.`;
export const MILESTONES_PRO_LEAD = `Milestone diamond markers are a ${PRO_LABEL} feature.`;
export const EXPORT_PRO_LEAD = `SVG and Markdown Mermaid Gantt export are ${PRO_LABEL} features.`;

type ProListener = () => void;

let manager: SponsorsManager | null = null;
let unbindManager: (() => void) | null = null;
let whatPro: (() => void) | null = null;
const listeners = new Set<ProListener>();

/** True when Pro features are active. Reads cached state and never sends a network request. */
export function isPro(): boolean {
	return manager?.isPro() ?? false;
}

/** Subscribes to Pro state changes and returns a cleanup callback. */
export function onProChange(cb: ProListener): () => void {
	listeners.add(cb);
	return () => {
		listeners.delete(cb);
	};
}

/** Connects the facade to the plugin's GitHub Sponsors manager. */
export function bindPro(pro: SponsorsManager): void {
	unbindManager?.();
	manager = pro;
	unbindManager = pro.onChange(() => {
		for (const cb of [...listeners]) cb();
	});
}

/** Connects the callback that opens the What Pro adds modal from Pro notices. */
export function bindWhatPro(open: (() => void) | null): void {
	whatPro = open;
}

/** Disconnects the manager and listeners on plugin unload. */
export function resetPro(): void {
	unbindManager?.();
	unbindManager = null;
	manager = null;
	whatPro = null;
	listeners.clear();
}

/** Shows the shared Pro notice with the Sponsor button and the What Pro adds link. */
export function proNotice(lead: string): Notice | null {
	return showProNoticeWithWhatPro(manager, lead, () => whatPro?.());
}

/** Builds a clean /pro/go?p=bases-timeline-gantt&s=<surface> URL (never a hardcoded Sponsors URL). */
export function proGoUrl(surface: string): string {
	return proValueCardUrl(PLUGIN_ID, surface);
}

/** Opens the attributed /pro/go upgrade page in the system browser. */
export function openUpgradePage(surface = 'command'): string {
	const url = proGoUrl(surface);
	window.open(url);
	return url;
}
