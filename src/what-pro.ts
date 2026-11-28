// Interactive What Pro adds demos on in-memory sample timeline items. Never reads or modifies vault files.
import type { App } from 'obsidian';
import type { SponsorsManager } from './license/index';
import {
	demoText,
	showWhatProAdds,
	type WhatProDemoFeature,
	type WhatProModal,
} from './license/github-obsidian';
import {
	addDays,
	computeScheduleAnalysis,
	computeTimelineWindow,
	exportMermaidGantt,
	exportSvgGantt,
	extractTimelineItem,
	rewriteFrontmatterDates,
	type TimelineItem,
} from './timeline-core';
import { PRO_FEATURES } from './pro-features';
import { PRO_UI, SPONSORS } from './pro';

const SAMPLE_TODAY = '2026-12-08';

const SAMPLE_YAML = [
	'---',
	'title: API v2 rollout',
	'start: 2026-12-02 # keep launch anchor',
	'end: "2026-12-09" # sprint freeze',
	'status: in-progress',
	'group: Platform',
	'---',
	'',
	'# API v2 rollout',
	'Notes stay completely untouched.',
].join('\r\n');

function buildSampleItems(delayDays = 0, milestoneMode = true): TimelineItem[] {
	const rawNotes = [
		{
			path: 'Projects/Design spec.md',
			basename: 'Design spec',
			frontmatter: {
				start: '2026-12-01',
				end: addDays('2026-12-04', delayDays),
				status: delayDays > 0 ? 'in-progress' : 'done',
				group: 'Platform',
			},
		},
		{
			path: 'Projects/API v2 rollout.md',
			basename: 'API v2 rollout',
			frontmatter: {
				start: '2026-12-05',
				end: '2026-12-09',
				status: 'in-progress',
				group: 'Platform',
				depends_on: ['[[Design spec]]'],
			},
		},
		{
			path: 'Projects/QA sign-off.md',
			basename: 'QA sign-off',
			frontmatter: {
				start: '2026-12-10',
				end: '2026-12-12',
				status: 'planned',
				group: 'Release',
				depends_on: ['[[API v2 rollout]]'],
			},
		},
		{
			path: 'Projects/Public launch.md',
			basename: 'Public launch',
			frontmatter: milestoneMode
				? {
						due: '2026-12-14',
						milestone: true,
						status: 'planned',
						group: 'Release',
						depends_on: ['[[QA sign-off]]'],
					}
				: {
						start: '2026-12-12',
						end: '2026-12-14',
						milestone: false,
						status: 'planned',
						group: 'Release',
						depends_on: ['[[QA sign-off]]'],
					},
		},
	];
	return rawNotes
		.map((n) => extractTimelineItem(n))
		.filter((item): item is TimelineItem => item !== null);
}

function dateEditDemo(el: HTMLElement): void {
	let currentDoc = SAMPLE_YAML;
	const history: string[] = [];
	const out = demoText(el, 'Atomic YAML frontmatter rewrite (comments & CRLF preserved):', '');
	const controls = el.createDiv({ cls: 'btg-demo-controls' });

	const render = (): void => {
		const crlf = currentDoc.includes('\r\n') ? 'CRLF preserved' : 'LF';
		out.setText(`Line endings: ${crlf} | Undo stack: ${history.length}\n\n${currentDoc.replace(/\r\n/g, '\n')}`);
	};

	const shift = (delta: number): void => {
		const startMatch = /^start:\s*(\d{4}-\d{2}-\d{2})/m.exec(currentDoc);
		const endMatch = /^end:\s*"?(\d{4}-\d{2}-\d{2})"?/m.exec(currentDoc);
		const curStart = startMatch?.[1] ?? '2026-12-02';
		const curEnd = endMatch?.[1] ?? '2026-12-09';
		const res = rewriteFrontmatterDates(currentDoc, {
			startDate: addDays(curStart, delta),
			endDate: addDays(curEnd, delta),
		});
		if (res.changed) {
			history.push(currentDoc);
			currentDoc = res.content;
		}
		render();
	};

	const btnPlus = controls.createEl('button', { type: 'button', text: 'Shift +3d' });
	btnPlus.addEventListener('click', () => shift(3));

	const btnMinus = controls.createEl('button', { type: 'button', text: 'Shift -2d' });
	btnMinus.addEventListener('click', () => shift(-2));

	const btnUndo = controls.createEl('button', { type: 'button', text: '1-click Undo' });
	btnUndo.addEventListener('click', () => {
		const prev = history.pop();
		if (prev !== undefined) currentDoc = prev;
		render();
	});

	render();
}

function dependenciesDemo(el: HTMLElement): void {
	let delayDays = 0;
	const out = demoText(el, 'Dependency graph, overdue detection, and critical path:', '');
	const controls = el.createDiv({ cls: 'btg-demo-controls' });

	const render = (): void => {
		const items = buildSampleItems(delayDays, true);
		const analysis = computeScheduleAnalysis(items, SAMPLE_TODAY);
		const violatedCount = analysis.edges.filter((e) => e.violated).length;
		out.setText(
			[
				`Predecessor delay: +${delayDays}d`,
				`Edges resolved: ${analysis.edges.length} (${violatedCount} schedule conflict${violatedCount === 1 ? '' : 's'})`,
				`Overdue items: ${analysis.overdueIds.join(', ') || 'none'}`,
				`Critical path: ${analysis.criticalPathIds.join(' -> ') || 'none'}`,
			].join('\n'),
		);
	};

	const btnOnTrack = controls.createEl('button', { type: 'button', text: 'On schedule' });
	btnOnTrack.addEventListener('click', () => {
		delayDays = 0;
		render();
	});

	const btnSlip = controls.createEl('button', { type: 'button', text: 'Simulate +4d slip' });
	btnSlip.addEventListener('click', () => {
		delayDays = 4;
		render();
	});

	render();
}

function milestonesDemo(el: HTMLElement): void {
	let milestoneOn = true;
	const out = demoText(el, 'Milestone diamond classification:', '');
	const controls = el.createDiv({ cls: 'btg-demo-controls' });

	const render = (): void => {
		const items = buildSampleItems(0, milestoneOn);
		const launch = items.find((i) => i.title === 'Public launch');
		const dateText = launch?.isMilestone
			? launch.endDate
			: `${launch?.startDate ?? '2026-12-12'} to ${launch?.endDate ?? '2026-12-14'}`;
		out.setText(
			`Item: ${launch?.title ?? 'Public launch'}\nDate: ${dateText}\nMarker: ${launch?.isMilestone ? 'Diamond milestone marker' : 'Standard duration bar'}`,
		);
	};

	const btnToggle = controls.createEl('button', { type: 'button', text: 'Toggle milestone flag' });
	btnToggle.addEventListener('click', () => {
		milestoneOn = !milestoneOn;
		render();
	});

	render();
}

function exportDemo(el: HTMLElement): void {
	let format: 'mermaid' | 'svg' = 'mermaid';
	const out = demoText(el, 'Deterministic Gantt export preview:', '');
	const controls = el.createDiv({ cls: 'btg-demo-controls' });

	const render = (): void => {
		const items = buildSampleItems(0, true);
		const analysis = computeScheduleAnalysis(items, SAMPLE_TODAY);
		if (format === 'mermaid') {
			out.setText(
				exportMermaidGantt(items, analysis.edges, {
					title: 'Q4 Launch Roadmap',
					includeDependencies: true,
					criticalPathIds: new Set(analysis.criticalPathIds),
				}),
			);
		} else {
			const win = computeTimelineWindow(items, SAMPLE_TODAY, 'month');
			const svg = exportSvgGantt(items, analysis, win, {
				title: 'Q4 Launch Roadmap',
				showDependencies: true,
				showCriticalPath: true,
				showMilestones: true,
			});
			out.setText(`${svg.slice(0, 420)}\n... (${svg.length} bytes SVG XML)`);
		}
	};

	const btnMermaid = controls.createEl('button', { type: 'button', text: 'Mermaid Gantt' });
	btnMermaid.addEventListener('click', () => {
		format = 'mermaid';
		render();
	});

	const btnSvg = controls.createEl('button', { type: 'button', text: 'SVG chart' });
	btnSvg.addEventListener('click', () => {
		format = 'svg';
		render();
	});

	render();
}

const DEMOS: Record<string, (el: HTMLElement) => void> = {
	'interactive-date-edit': dateEditDemo,
	'dependencies-critical-path': dependenciesDemo,
	'milestone-diamonds': milestonesDemo,
	'svg-mermaid-export': exportDemo,
};

export function whatProFeatures(): WhatProDemoFeature[] {
	return PRO_FEATURES.map((f) => ({
		...f,
		demo:
			DEMOS[f.id] ??
			((el: HTMLElement) => {
				el.createEl('p', { text: f.line });
			}),
	}));
}

export function openWhatPro(
	app: App,
	pro: SponsorsManager | null,
	pluginId: string,
	pluginName: string,
): WhatProModal {
	return showWhatProAdds(
		app,
		pro,
		{ pluginId, pluginName, features: whatProFeatures(), priceText: PRO_UI.priceText },
		SPONSORS,
	);
}
