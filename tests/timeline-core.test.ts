import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	addDays,
	computeBarGeometry,
	computeScheduleAnalysis,
	computeTimelineWindow,
	dateToEpochDay,
	diffDays,
	epochDayToDate,
	exportMermaidGantt,
	exportSvgGantt,
	extractTimelineItem,
	groupTimelineItems,
	matchesBaseSourceSpec,
	parseBaseSourceSpec,
	parseDependencyRefs,
	parseIsoDate,
	resolveDependencies,
	rewriteFrontmatterDates,
	shiftFrontmatterDatesLive,
	type TimelineItem,
} from '../src/timeline-core';

describe('date parsing and UTC day math', () => {
	it('parses valid YYYY-MM-DD, ISO timestamps, quoted strings, and Date objects', () => {
		expect(parseIsoDate('2026-12-04')).toBe('2026-12-04');
		expect(parseIsoDate('2026-12-04T14:22:00Z')).toBe('2026-12-04');
		expect(parseIsoDate('"2026-11-27"')).toBe('2026-11-27');
		expect(parseIsoDate(new Date(Date.UTC(2026, 11, 1)))).toBe('2026-12-01');
	});

	it('rejects impossible calendar dates and non-date values', () => {
		expect(parseIsoDate('2026-02-29')).toBeNull();
		expect(parseIsoDate('2026-02-30')).toBeNull();
		expect(parseIsoDate('2026-13-01')).toBeNull();
		expect(parseIsoDate('not-a-date')).toBeNull();
		expect(parseIsoDate(null)).toBeNull();
		expect(parseIsoDate(42)).toBeNull();
	});

	it('round-trips epoch days and computes day offsets cleanly across leap years', () => {
		const day = dateToEpochDay('2024-02-28');
		expect(epochDayToDate(day + 1)).toBe('2024-02-29');
		expect(addDays('2024-02-28', 2)).toBe('2024-03-01');
		expect(diffDays('2026-12-01', '2026-12-10')).toBe(9);
	});
});

describe('extractTimelineItem and .base source filtering', () => {
	it('extracts start/end, start_date/due, milestone flags, status colors, and wikilink dependencies', () => {
		const item = extractTimelineItem({
			path: 'Projects/API v2.md',
			basename: 'API v2',
			frontmatter: {
				start_date: '2026-12-02',
				due: '2026-12-08',
				status: 'in-progress',
				group: 'Platform',
				priority: 'high',
				depends_on: ['[[Projects/Design Spec|Spec]]', '[[Auth Audit#section]]'],
			},
		});
		expect(item).not.toBeNull();
		expect(item?.startDate).toBe('2026-12-02');
		expect(item?.endDate).toBe('2026-12-08');
		expect(item?.durationDays).toBe(7);
		expect(item?.startKeyUsed).toBe('start_date');
		expect(item?.endKeyUsed).toBe('due');
		expect(item?.colorKey).toBe('in-progress');
		expect(item?.isMilestone).toBe(false);
		expect(item?.dependsOnRaw).toEqual(['Projects/Design Spec', 'Auth Audit']);
	});

	it('swaps inverted dates safely and marks datesSwapped', () => {
		const item = extractTimelineItem({
			path: 'Projects/Inverted.md',
			basename: 'Inverted',
			frontmatter: { start: '2026-12-15', end: '2026-12-10' },
		});
		expect(item?.startDate).toBe('2026-12-10');
		expect(item?.endDate).toBe('2026-12-15');
		expect(item?.datesSwapped).toBe(true);
		expect(item?.durationDays).toBe(6);
	});

	it('classifies single due-date or milestone: true notes as milestones', () => {
		const dueOnly = extractTimelineItem({
			path: 'Projects/Freeze.md',
			basename: 'Freeze',
			frontmatter: { due: '2026-12-18', group: 'Release' },
		});
		expect(dueOnly?.isMilestone).toBe(true);
		expect(dueOnly?.durationDays).toBe(1);

		const flagged = extractTimelineItem({
			path: 'Projects/GA.md',
			basename: 'GA',
			frontmatter: { start: '2026-12-20', end: '2026-12-21', milestone: true },
		});
		expect(flagged?.isMilestone).toBe(true);
	});

	it('parses .base folder/tag filters including negations, AND tags, nested tags, and groupBy hints', () => {
		const spec = parseBaseSourceSpec(
			`filters:\n  and:\n    - file.inFolder("Projects/Q4")\n    - '!file.inFolder("Projects/Q4/Archive")'\n    - file.hasTag("#roadmap")\n    - file.hasTag("active")\n    - '!file.hasTag("archived")'\nviews:\n  - type: table\n    groupBy: note.group\n`,
			'Projects/Q4/Roadmap.base',
		);
		expect(spec.folders).toEqual(['Projects/Q4']);
		expect(spec.excludedFolders).toEqual(['Projects/Q4/Archive']);
		expect(spec.tags).toEqual(['roadmap', 'active']);
		expect(spec.excludedTags).toEqual(['archived']);
		expect(spec.groupBy).toBe('group');
		expect(matchesBaseSourceSpec('Projects/Q4/Alpha.md', ['#roadmap/2026', '#active'], spec)).toBe(true);
		expect(matchesBaseSourceSpec('Projects/Q4/Alpha.md', ['#roadmap'], spec)).toBe(false);
		expect(matchesBaseSourceSpec('Projects/Q4/Alpha.md', ['#roadmap', '#active', '#archived'], spec)).toBe(false);
		expect(matchesBaseSourceSpec('Projects/Q4/Archive/Old.md', ['#roadmap', '#active'], spec)).toBe(false);
		expect(matchesBaseSourceSpec('Archive/Alpha.md', ['#roadmap', '#active'], spec)).toBe(false);
	});

	it('parses comma-separated and wikilink dependency references without duplicates', () => {
		expect(parseDependencyRefs('[[Task A|A]], [[Task B]], [[Task A]]')).toEqual(['Task A', 'Task B']);
		expect(parseDependencyRefs('Spec.md, Design')).toEqual(['Spec', 'Design']);
	});
});

describe('zoom scale, pixel math, and grouping', () => {
	const items = [
		extractTimelineItem({
			path: 'Projects/B.md',
			basename: 'Beta',
			frontmatter: { start: '2026-12-05', end: '2026-12-10', group: 'Core' },
		}),
		extractTimelineItem({
			path: 'Projects/A.md',
			basename: 'Alpha',
			frontmatter: { start: '2026-12-01', end: '2026-12-04', group: 'Core' },
		}),
		extractTimelineItem({
			path: 'Projects/C.md',
			basename: 'Unassigned',
			frontmatter: { start: '2026-12-02', end: '2026-12-03' },
		}),
	].filter((x): x is TimelineItem => x !== null);

	it('groups alphabetically with Ungrouped last and sorts items by startDay', () => {
		const groups = groupTimelineItems(items);
		expect(groups.map((g) => g.name)).toEqual(['Core', 'Ungrouped']);
		expect(groups[0]?.items.map((i) => i.title)).toEqual(['Alpha', 'Beta']);
	});

	it('computes distinct pixel scales across week, month, and quarter zoom levels', () => {
		const weekWin = computeTimelineWindow(items, '2026-12-06', 'week');
		const monthWin = computeTimelineWindow(items, '2026-12-06', 'month');
		const quarterWin = computeTimelineWindow(items, '2026-12-06', 'quarter');

		expect(weekWin.dayWidthPx).toBeGreaterThan(monthWin.dayWidthPx);
		expect(monthWin.dayWidthPx).toBeGreaterThan(quarterWin.dayWidthPx);
		expect(weekWin.ticks.length).toBeGreaterThan(0);
		expect(monthWin.ticks.length).toBeGreaterThan(0);
		expect(quarterWin.ticks.length).toBeGreaterThan(0);

		const barWeek = computeBarGeometry(items[1]!, weekWin);
		const barQuarter = computeBarGeometry(items[1]!, quarterWin);
		expect(barWeek.widthPx).toBe(4 * weekWin.dayWidthPx);
		expect(barQuarter.widthPx).toBe(4 * quarterWin.dayWidthPx);
	});
});

describe('dependency graph, overdue detection, and critical path', () => {
	const items = [
		extractTimelineItem({
			path: 'Projects/Spec.md',
			basename: 'Spec',
			frontmatter: { start: '2026-12-01', end: '2026-12-05', status: 'done', group: 'Core' },
		}),
		extractTimelineItem({
			path: 'Projects/Build.md',
			basename: 'Build',
			frontmatter: {
				start: '2026-12-04',
				end: '2026-12-09',
				status: 'in-progress',
				group: 'Core',
				depends_on: ['[[Spec]]'],
			},
		}),
		extractTimelineItem({
			path: 'Projects/QA.md',
			basename: 'QA',
			frontmatter: {
				start: '2026-12-10',
				end: '2026-12-12',
				status: 'planned',
				group: 'Release',
				blocked_by: ['[[Build]]'],
			},
		}),
		extractTimelineItem({
			path: 'Projects/Docs.md',
			basename: 'Docs',
			frontmatter: { start: '2026-12-01', end: '2026-12-03', status: 'in-progress', group: 'Release' },
		}),
	].filter((x): x is TimelineItem => x !== null);

	it('resolves edges, flags violated dependencies, overdue incomplete items, and critical path', () => {
		const edges = resolveDependencies(items);
		expect(edges).toHaveLength(2);
		expect(edges.find((e) => e.fromId === 'Projects/Spec.md')?.violated).toBe(true);
		expect(edges.find((e) => e.fromId === 'Projects/Build.md')?.violated).toBe(false);

		const analysis = computeScheduleAnalysis(items, '2026-12-10');
		// Spec is done, Docs and Build are incomplete and ended before 2026-12-10
		expect(analysis.overdueIds).toEqual(['Projects/Build.md', 'Projects/Docs.md']);
		expect(analysis.cycleIds).toEqual([]);
		expect(analysis.criticalPathIds).toEqual([
			'Projects/Spec.md',
			'Projects/Build.md',
			'Projects/QA.md',
		]);
		expect(analysis.criticalEdgeIds).toHaveLength(2);
	});

	it('keeps critical path when an isolated standalone task is longer than the dependency chain', () => {
		const withLongStandalone = [
			...items,
			extractTimelineItem({
				path: 'Projects/Long Initiative.md',
				basename: 'Long Initiative',
				frontmatter: { start: '2026-11-01', end: '2026-12-30', status: 'in-progress', group: 'Core' },
			})!,
		];
		const analysis = computeScheduleAnalysis(withLongStandalone, '2026-12-10');
		expect(analysis.criticalPathIds).toEqual([
			'Projects/Spec.md',
			'Projects/Build.md',
			'Projects/QA.md',
		]);
		expect(analysis.criticalEdgeIds).toHaveLength(2);
	});

	it('detects dependency cycles cleanly without infinite loops', () => {
		const cyclic = [
			extractTimelineItem({
				path: 'A.md',
				basename: 'A',
				frontmatter: { start: '2026-12-01', end: '2026-12-03', depends_on: ['[[B]]'] },
			})!,
			extractTimelineItem({
				path: 'B.md',
				basename: 'B',
				frontmatter: { start: '2026-12-04', end: '2026-12-06', depends_on: ['[[A]]'] },
			})!,
		];
		const analysis = computeScheduleAnalysis(cyclic, '2026-12-05');
		expect(analysis.cycleIds).toEqual(['A.md', 'B.md']);
	});
});

describe('atomic YAML frontmatter date rewrite', () => {
	it('preserves inline comments, quotes, key order, body text, and CRLF line endings', () => {
		const input = [
			'---',
			'title: API v2',
			'start_date: 2026-12-02 # launch anchor',
			'due: "2026-12-09" # code freeze',
			"status: 'in-progress'",
			'---',
			'',
			'# API v2',
			'Keep every byte here.',
		].join('\r\n');

		const res = rewriteFrontmatterDates(input, {
			startDate: '2026-12-04',
			endDate: '2026-12-11',
			startKey: 'start_date',
			endKey: 'due',
		});

		expect(res.changed).toBe(true);
		expect(res.eol).toBe('\r\n');
		expect(res.previousStart).toBe('2026-12-02');
		expect(res.previousEnd).toBe('2026-12-09');
		expect(res.content).toBe(
			[
				'---',
				'title: API v2',
				'start_date: 2026-12-04 # launch anchor',
				'due: "2026-12-11" # code freeze',
				"status: 'in-progress'",
				'---',
				'',
				'# API v2',
				'Keep every byte here.',
			].join('\r\n'),
		);

		// Undo restores byte-for-byte
		const undo = rewriteFrontmatterDates(res.content, {
			startDate: res.previousStart ?? undefined,
			endDate: res.previousEnd ?? undefined,
			startKey: res.startKey,
			endKey: res.endKey,
		});
		expect(undo.content).toBe(input);
	});

	it('inserts missing frontmatter cleanly when note has none', () => {
		const res = rewriteFrontmatterDates('# Plain note\nHello\n', {
			startDate: '2026-12-01',
			endDate: '2026-12-05',
		});
		expect(res.changed).toBe(true);
		expect(res.insertedStart).toBe(true);
		expect(res.insertedEnd).toBe(true);
		expect(res.content).toBe('---\nstart: 2026-12-01\nend: 2026-12-05\n---\n# Plain note\nHello\n');
	});

	it('removes newly inserted start key on undo of a due-only note', () => {
		const dueOnly = '---\ndue: 2026-12-10 # launch\nstatus: planned\n---\n# Launch\n';
		const shifted = rewriteFrontmatterDates(dueOnly, {
			startDate: '2026-12-12',
			endDate: '2026-12-12',
			startKey: 'start',
			endKey: 'due',
		});
		expect(shifted.insertedStart).toBe(true);
		expect(shifted.insertedEnd).toBe(false);
		expect(shifted.content).toContain('start: 2026-12-12');
		expect(shifted.content).toContain('due: 2026-12-12 # launch');

		const undone = rewriteFrontmatterDates(shifted.content, {
			removeStart: shifted.insertedStart,
			endDate: shifted.previousEnd ?? undefined,
			startKey: shifted.startKey,
			endKey: shifted.endKey,
		});
		expect(undone.content).toBe(dueOnly);
	});

	it('applies rapid consecutive live shifts cumulatively and avoids inserting start on due-only equal shift', () => {
		const initial = '---\nstart: 2026-12-01\nend: 2026-12-05\n---\nBody\n';
		const first = shiftFrontmatterDatesLive(initial, {
			startDeltaDays: 1,
			endDeltaDays: 1,
			startKey: 'start',
			endKey: 'end',
			fallbackStart: '2026-12-01',
			fallbackEnd: '2026-12-05',
		});
		const second = shiftFrontmatterDatesLive(first.content, {
			startDeltaDays: 1,
			endDeltaDays: 1,
			startKey: 'start',
			endKey: 'end',
			fallbackStart: '2026-12-01',
			fallbackEnd: '2026-12-05',
		});
		expect(second.content).toBe('---\nstart: 2026-12-03\nend: 2026-12-07\n---\nBody\n');

		const dueOnly = '---\ndue: 2026-12-10 # launch\n---\nBody\n';
		const movedDue = shiftFrontmatterDatesLive(dueOnly, {
			startDeltaDays: 2,
			endDeltaDays: 2,
			startKey: 'start',
			endKey: 'due',
			fallbackStart: '2026-12-10',
			fallbackEnd: '2026-12-10',
		});
		expect(movedDue.insertedStart).toBe(false);
		expect(movedDue.content).toBe('---\ndue: 2026-12-12 # launch\n---\nBody\n');

		const startOnly = '---\nstart: 2026-12-10\n---\nBody\n';
		const extendedStartOnly = shiftFrontmatterDatesLive(startOnly, {
			startDeltaDays: 0,
			endDeltaDays: 1,
			startKey: 'start',
			endKey: 'end',
			fallbackStart: '2026-12-10',
			fallbackEnd: '2026-12-10',
		});
		expect(extendedStartOnly.changed).toBe(true);
		expect(extendedStartOnly.insertedEnd).toBe(true);
		expect(extendedStartOnly.content).toBe('---\nstart: 2026-12-10\nend: 2026-12-11\n---\nBody\n');

		const expandedDueEarlier = shiftFrontmatterDatesLive(dueOnly, {
			startDeltaDays: -1,
			endDeltaDays: 0,
			startKey: 'start',
			endKey: 'due',
			fallbackStart: '2026-12-10',
			fallbackEnd: '2026-12-10',
		});
		expect(expandedDueEarlier.changed).toBe(true);
		expect(expandedDueEarlier.insertedStart).toBe(true);
		expect(expandedDueEarlier.content).toBe('---\nstart: 2026-12-09\ndue: 2026-12-10 # launch\n---\nBody\n');

		const expandedStartEarlier = shiftFrontmatterDatesLive(startOnly, {
			startDeltaDays: -1,
			endDeltaDays: 0,
			startKey: 'start',
			endKey: 'end',
			fallbackStart: '2026-12-10',
			fallbackEnd: '2026-12-10',
		});
		expect(expandedStartEarlier.changed).toBe(true);
		expect(expandedStartEarlier.insertedEnd).toBe(true);
		expect(expandedStartEarlier.content).toBe('---\nstart: 2026-12-09\nend: 2026-12-10\n---\nBody\n');
	});
});

describe('SVG and Mermaid Gantt export', () => {
	const items = [
		extractTimelineItem({
			path: 'Projects/Design.md',
			basename: 'Design: UI & UX',
			frontmatter: { start: '2026-12-01', end: '2026-12-04', status: 'done', group: 'Platform' },
		})!,
		extractTimelineItem({
			path: 'Projects/Launch.md',
			basename: 'Launch <GA>',
			frontmatter: {
				due: '2026-12-10',
				milestone: true,
				status: 'planned',
				group: 'Release',
				depends_on: ['[[Design: UI & UX]]'],
			},
		})!,
	];

	it('exports valid Mermaid Gantt syntax with sanitized titles, sections, milestone, and after dependency', () => {
		const analysis = computeScheduleAnalysis(items, '2026-12-05');
		const md = exportMermaidGantt(items, analysis.edges, {
			title: 'Q4: Roadmap',
			includeDependencies: true,
			criticalPathIds: new Set(analysis.criticalPathIds),
		});
		expect(md).toContain('```mermaid');
		expect(md).toContain('gantt');
		expect(md).toContain('title Q4 Roadmap');
		expect(md).toContain('section Platform');
		expect(md).toContain('section Release');
		expect(md).toContain('done, crit,');
		expect(md).toContain('milestone,');
		expect(md).toContain('after t1_design_ui_ux');
	});

	it('exports valid XML-escaped standalone SVG with diamond milestone and dependency curve', () => {
		const analysis = computeScheduleAnalysis(items, '2026-12-05');
		const win = computeTimelineWindow(items, '2026-12-05', 'month');
		const svg = exportSvgGantt(items, analysis, win, {
			title: 'Q4 <Roadmap> & Gantt',
			showDependencies: true,
			showCriticalPath: true,
			showMilestones: true,
		});
		expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
		expect(svg.endsWith('</svg>')).toBe(true);
		expect(svg).toContain('Q4 &lt;Roadmap&gt; &amp; Gantt');
		expect(svg).toContain('Launch &lt;GA&gt;');
		expect(svg).toContain('<polygon points=');
		expect(svg).toContain('<path d="M ');
	});
});

describe('golden spec vectors', () => {
	it('passes every case in packages/spec/vectors/bases-timeline-gantt.json', () => {
		const vectorPath = resolve(
			__dirname,
			'../../../packages/spec/vectors/bases-timeline-gantt.json',
		);
		if (!existsSync(vectorPath)) {
			// Standalone exported plugin repo does not bundle the monorepo packages/spec directory.
			return;
		}
		const raw = readFileSync(vectorPath, 'utf8');
		const spec = JSON.parse(raw) as {
			slug: string;
			module: string;
			function: string;
			cases: Array<{
				name: string;
				args: Parameters<typeof extractTimelineItem>;
				expected: unknown;
			}>;
		};
		expect(spec.slug).toBe('bases-timeline-gantt');
		expect(spec.module).toBe('bases-timeline-gantt/src/timeline-core');
		expect(spec.function).toBe('extractTimelineItem');
		expect(spec.cases.length).toBeGreaterThanOrEqual(4);

		for (const c of spec.cases) {
			const actual = extractTimelineItem(...c.args);
			expect(actual, c.name).toEqual(c.expected);
		}
	});
});
