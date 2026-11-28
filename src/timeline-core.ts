// Pure TypeScript core for Bases Timeline & Gantt.
// Zero Obsidian runtime imports so every algorithm is deterministic and directly unit-tested.

export type ZoomLevel = 'week' | 'month' | 'quarter';

export interface FieldConfig {
	startKeys: readonly string[];
	endKeys: readonly string[];
	groupKey: string;
	statusKey: string;
	priorityKey: string;
	dependsKey: string;
	blockedByKey: string;
	milestoneKey: string;
}

export const DEFAULT_FIELD_CONFIG: FieldConfig = {
	startKeys: ['start', 'start_date'],
	endKeys: ['end', 'due', 'end_date'],
	groupKey: 'group',
	statusKey: 'status',
	priorityKey: 'priority',
	dependsKey: 'depends_on',
	blockedByKey: 'blocked_by',
	milestoneKey: 'milestone',
};

export interface ZoomMetrics {
	dayWidthPx: number;
	paddingDaysBefore: number;
	paddingDaysAfter: number;
	minSpanDays: number;
}

export const ZOOM_METRICS: Record<ZoomLevel, ZoomMetrics> = {
	week: { dayWidthPx: 36, paddingDaysBefore: 3, paddingDaysAfter: 7, minSpanDays: 14 },
	month: { dayWidthPx: 14, paddingDaysBefore: 5, paddingDaysAfter: 10, minSpanDays: 35 },
	quarter: { dayWidthPx: 5, paddingDaysBefore: 10, paddingDaysAfter: 20, minSpanDays: 95 },
};

export const DONE_STATUSES = new Set(['done', 'completed', 'complete', 'closed', 'shipped', 'cancelled', 'canceled']);

export interface NoteTimelineInput {
	path: string;
	basename: string;
	frontmatter: Record<string, unknown> | null | undefined;
	tags?: readonly string[];
}

export interface TimelineItem {
	id: string;
	path: string;
	title: string;
	startDate: string;
	endDate: string;
	startDay: number;
	endDay: number;
	durationDays: number;
	startKeyUsed: string;
	endKeyUsed: string;
	group: string;
	status: string;
	priority: string;
	colorKey: 'done' | 'in-progress' | 'blocked' | 'high' | 'planned' | 'default';
	isMilestone: boolean;
	isDone: boolean;
	datesSwapped: boolean;
	dependsOnRaw: readonly string[];
}

export interface TimelineGroup {
	name: string;
	items: TimelineItem[];
}

export interface TimelineTick {
	label: string;
	startDay: number;
	leftPx: number;
	widthPx: number;
	isMajor: boolean;
}

export interface TimelineWindow {
	zoom: ZoomLevel;
	startDay: number;
	endDay: number;
	totalDays: number;
	dayWidthPx: number;
	totalWidthPx: number;
	todayIso: string;
	todayDay: number;
	todayOffsetPx: number;
	ticks: TimelineTick[];
}

export interface BarGeometry {
	leftPx: number;
	widthPx: number;
	centerPx: number;
	durationDays: number;
	isMilestone: boolean;
}

export interface DependencyEdge {
	id: string;
	fromId: string;
	toId: string;
	violated: boolean;
}

export interface ScheduleAnalysis {
	edges: DependencyEdge[];
	overdueIds: string[];
	cycleIds: string[];
	criticalPathIds: string[];
	criticalEdgeIds: string[];
	projectSpanDays: number;
}

export interface BaseSourceSpec {
	basePath: string;
	folders: string[];
	excludedFolders: string[];
	tags: string[];
	excludedTags: string[];
	groupBy: string | null;
}

export interface DateRewriteUpdate {
	startDate?: string;
	endDate?: string;
	removeStart?: boolean;
	removeEnd?: boolean;
	startKey?: string;
	endKey?: string;
	defaultStartKey?: string;
	defaultEndKey?: string;
}

export interface DateRewriteResult {
	content: string;
	changed: boolean;
	eol: '\r\n' | '\n';
	startKey: string;
	endKey: string;
	previousStart: string | null;
	previousEnd: string | null;
	nextStart: string | null;
	nextEnd: string | null;
	insertedStart: boolean;
	insertedEnd: boolean;
}

export interface MermaidExportOptions {
	title: string;
	includeDependencies?: boolean;
	criticalPathIds?: ReadonlySet<string>;
}

export interface SvgExportOptions {
	title: string;
	showDependencies?: boolean;
	showCriticalPath?: boolean;
	showMilestones?: boolean;
}

const MS_PER_DAY = 86_400_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Normalizes a ZoomLevel value with safe fallback. */
export function normalizeZoomLevel(raw: unknown, fallback: ZoomLevel = 'month'): ZoomLevel {
	if (raw === 'week' || raw === 'month' || raw === 'quarter') return raw;
	return fallback;
}

/** Normalizes a vault-relative path with forward slashes and no leading/trailing slashes. */
export function normalizeVaultPath(raw: string): string {
	return raw
		.replace(/\\/g, '/')
		.replace(/^\/+|\/+$/g, '')
		.replace(/\/{2,}/g, '/');
}

/** Parses a YYYY-MM-DD or ISO datetime string (or Date) into a validated canonical YYYY-MM-DD string. */
export function parseIsoDate(raw: unknown): string | null {
	if (raw instanceof Date) {
		if (!Number.isFinite(raw.getTime())) return null;
		const y = raw.getUTCFullYear();
		const m = raw.getUTCMonth() + 1;
		const d = raw.getUTCDate();
		return formatDateParts(y, m, d);
	}
	if (typeof raw !== 'string') return null;
	const trimmed = raw.trim().replace(/^["']|["']$/g, '');
	const match = ISO_DATE_RE.exec(trimmed);
	if (!match) return null;
	const year = Number.parseInt(match[1] ?? '', 10);
	const month = Number.parseInt(match[2] ?? '', 10);
	const day = Number.parseInt(match[3] ?? '', 10);
	if (month < 1 || month > 12 || day < 1 || day > 31) return null;
	const dt = new Date(Date.UTC(year, month - 1, day));
	if (dt.getUTCFullYear() !== year || dt.getUTCMonth() + 1 !== month || dt.getUTCDate() !== day) {
		return null;
	}
	return formatDateParts(year, month, day);
}

function formatDateParts(year: number, month: number, day: number): string {
	const y = String(year).padStart(4, '0');
	const m = String(month).padStart(2, '0');
	const d = String(day).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

/** Converts a valid YYYY-MM-DD date into UTC epoch days since 1970-01-01. */
export function dateToEpochDay(iso: string): number {
	const parsed = parseIsoDate(iso);
	if (!parsed) throw new Error(`Invalid ISO date: ${iso}`);
	const year = Number.parseInt(parsed.slice(0, 4), 10);
	const month = Number.parseInt(parsed.slice(5, 7), 10);
	const day = Number.parseInt(parsed.slice(8, 10), 10);
	return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

/** Converts UTC epoch days back to YYYY-MM-DD. */
export function epochDayToDate(epochDay: number): string {
	const dt = new Date(Math.trunc(epochDay) * MS_PER_DAY);
	return formatDateParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** Adds integer days to a YYYY-MM-DD date string. */
export function addDays(iso: string, deltaDays: number): string {
	return epochDayToDate(dateToEpochDay(iso) + Math.trunc(deltaDays));
}

/** Returns inclusive calendar day difference (endDay - startDay). */
export function diffDays(startIso: string, endIso: string): number {
	return dateToEpochDay(endIso) - dateToEpochDay(startIso);
}

/** Formats local today as YYYY-MM-DD. */
export function formatTodayIso(now: Date = new Date()): string {
	return formatDateParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Parses a comma-separated list of frontmatter property keys into a non-empty array. */
export function parseKeyList(raw: string, fallback: readonly string[]): string[] {
	const keys = raw
		.split(/[,\n]/)
		.map((part) => part.trim())
		.filter((part) => part.length > 0);
	return keys.length > 0 ? [...new Set(keys)] : [...fallback];
}

function readFirstDateField(
	fm: Record<string, unknown>,
	keys: readonly string[],
): { key: string; iso: string } | null {
	for (const key of keys) {
		if (!(key in fm)) continue;
		const iso = parseIsoDate(fm[key]);
		if (iso) return { key, iso };
	}
	return null;
}

function readStringField(fm: Record<string, unknown>, key: string): string {
	const val = fm[key];
	if (typeof val === 'string') return val.trim();
	if (typeof val === 'number' || typeof val === 'boolean') return String(val);
	if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'string') return val[0].trim();
	return '';
}

/** Extracts wikilink or plain note references from depends_on / blocked_by values. */
export function parseDependencyRefs(raw: unknown): string[] {
	if (raw === null || raw === undefined) return [];
	const parts: string[] = [];
	if (Array.isArray(raw)) {
		for (const item of raw) {
			if (typeof item === 'string') parts.push(...splitDependencyString(item));
		}
	} else if (typeof raw === 'string') {
		parts.push(...splitDependencyString(raw));
	}
	const out: string[] = [];
	const seen = new Set<string>();
	for (const part of parts) {
		const cleaned = cleanDependencyRef(part);
		if (!cleaned) continue;
		const key = cleaned.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		out.push(cleaned);
	}
	return out;
}

function splitDependencyString(raw: string): string[] {
	const wikiMatches = raw.match(/\[\[[^\]]+\]\]/g);
	if (wikiMatches && wikiMatches.length > 0) return wikiMatches;
	return raw.split(',').map((s) => s.trim());
}

function cleanDependencyRef(raw: string): string {
	let s = raw.trim().replace(/^["']|["']$/g, '');
	if (s.startsWith('[[') && s.endsWith(']]')) {
		s = s.slice(2, -2);
	}
	const pipeIdx = s.indexOf('|');
	if (pipeIdx >= 0) s = s.slice(0, pipeIdx);
	const hashIdx = s.indexOf('#');
	if (hashIdx >= 0) s = s.slice(0, hashIdx);
	s = normalizeVaultPath(s.trim());
	if (s.toLowerCase().endsWith('.md')) s = s.slice(0, -3);
	return s.trim();
}

/** Maps status and priority values to a semantic bar color key. */
export function resolveBarColorKey(status: string, priority: string): TimelineItem['colorKey'] {
	const st = status.trim().toLowerCase();
	const pr = priority.trim().toLowerCase();
	if (DONE_STATUSES.has(st)) return 'done';
	if (st.includes('block') || st.includes('risk') || st.includes('hold')) return 'blocked';
	if (st.includes('progress') || st.includes('active') || st.includes('doing') || st.includes('review')) {
		return 'in-progress';
	}
	if (pr === 'high' || pr === 'urgent' || pr === 'critical' || pr === 'p0' || pr === 'p1') return 'high';
	if (st.includes('plan') || st.includes('todo') || st.includes('backlog') || st.includes('draft')) return 'planned';
	return 'default';
}

/** Extracts a normalized TimelineItem from a note's frontmatter, or returns null when no date range exists. */
export function extractTimelineItem(
	input: NoteTimelineInput,
	config: FieldConfig = DEFAULT_FIELD_CONFIG,
): TimelineItem | null {
	const fm = input.frontmatter;
	if (!fm || typeof fm !== 'object') return null;

	const startFound = readFirstDateField(fm, config.startKeys);
	const endFound = readFirstDateField(fm, config.endKeys);
	if (!startFound && !endFound) return null;

	const defaultStartKey = config.startKeys[0] ?? 'start';
	const defaultEndKey = config.endKeys[0] ?? 'end';

	const rawStart = startFound?.iso ?? endFound!.iso;
	const rawEnd = endFound?.iso ?? startFound!.iso;
	const rawStartDay = dateToEpochDay(rawStart);
	const rawEndDay = dateToEpochDay(rawEnd);

	const datesSwapped = rawStartDay > rawEndDay;
	const startDate = datesSwapped ? rawEnd : rawStart;
	const endDate = datesSwapped ? rawStart : rawEnd;
	const startDay = datesSwapped ? rawEndDay : rawStartDay;
	const endDay = datesSwapped ? rawStartDay : rawEndDay;
	const durationDays = Math.max(1, endDay - startDay + 1);

	const rawMilestone = fm[config.milestoneKey];
	const milestoneFlag =
		rawMilestone === true || (typeof rawMilestone === 'string' && rawMilestone.trim().toLowerCase() === 'true');
	const singleEndOnly = !startFound && Boolean(endFound);
	const isMilestone = milestoneFlag || singleEndOnly || startDay === endDay;

	const status = readStringField(fm, config.statusKey);
	const priority = readStringField(fm, config.priorityKey);
	const group = readStringField(fm, config.groupKey) || 'Ungrouped';
	const isDone = DONE_STATUSES.has(status.trim().toLowerCase());
	const colorKey = resolveBarColorKey(status, priority);

	const dependsOnRaw = [
		...parseDependencyRefs(fm[config.dependsKey]),
		...parseDependencyRefs(fm[config.blockedByKey]),
	];
	const dedupDeps: string[] = [];
	const seen = new Set<string>();
	for (const dep of dependsOnRaw) {
		const k = dep.toLowerCase();
		if (seen.has(k)) continue;
		seen.add(k);
		dedupDeps.push(dep);
	}

	const normPath = normalizeVaultPath(input.path);
	return {
		id: normPath,
		path: normPath,
		title: input.basename.trim() || normPath,
		startDate,
		endDate,
		startDay,
		endDay,
		durationDays,
		startKeyUsed: startFound?.key ?? defaultStartKey,
		endKeyUsed: endFound?.key ?? defaultEndKey,
		group,
		status,
		priority,
		colorKey,
		isMilestone,
		isDone,
		datesSwapped,
		dependsOnRaw: dedupDeps,
	};
}

/** Parses a .base YAML file to infer positive/negated folder and tag filters and optional groupBy property. */
export function parseBaseSourceSpec(baseYaml: string, basePath: string): BaseSourceSpec {
	const folders: string[] = [];
	const excludedFolders: string[] = [];
	const tags: string[] = [];
	const excludedTags: string[] = [];
	let groupBy: string | null = null;

	const folderRegexes = [
		/(!?)\s*file\.inFolder\(\s*["']([^"']+)["']\s*\)/g,
		/(!?)\s*file\.folder\s*(?:==|===)\s*["']([^"']+)["']/g,
		/(!?)\s*file\.folder\.startsWith\(\s*["']([^"']+)["']\s*\)/g,
	];
	const tagRegexes = [
		/(!?)\s*file\.hasTag\(\s*["']#?([^"']+)["']\s*\)/g,
		/(!?)\s*file\.tags\.contains\(\s*["']#?([^"']+)["']\s*\)/g,
	];

	const lines = baseYaml.split(/\r\n|\n/);
	let notBlockIndent: number | null = null;

	for (const rawLine of lines) {
		const trimmed = rawLine.trim();
		if (!trimmed || trimmed.startsWith('#')) continue;
		const indent = rawLine.length - rawLine.trimStart().length;
		if (notBlockIndent !== null && indent <= notBlockIndent) {
			notBlockIndent = null;
		}
		if (/^(?:-\s*)?not\s*:/.test(trimmed)) {
			notBlockIndent = indent;
		}
		const inNotBlock = notBlockIndent !== null && indent > notBlockIndent;

		for (const re of folderRegexes) {
			for (const m of trimmed.matchAll(re)) {
				const isNegated = inNotBlock || m[1] === '!' || /file\.folder\s*!=/.test(trimmed);
				const val = normalizeVaultPath(m[2] ?? '');
				if (!val) continue;
				const target = isNegated ? excludedFolders : folders;
				if (!target.includes(val)) target.push(val);
			}
		}

		for (const re of tagRegexes) {
			for (const m of trimmed.matchAll(re)) {
				const isNegated = inNotBlock || m[1] === '!';
				const val = (m[2] ?? '').trim().replace(/^#/, '').toLowerCase();
				if (!val) continue;
				const target = isNegated ? excludedTags : tags;
				if (!target.includes(val)) target.push(val);
			}
		}
	}

	const groupByMatch = /^\s*groupBy:\s*["']?([A-Za-z0-9_.-]+)["']?\s*$/m.exec(baseYaml);
	if (groupByMatch?.[1]) {
		groupBy = groupByMatch[1].replace(/^note\./, '');
	} else {
		const nestedProp = /groupBy:\s*\r?\n\s+property:\s*["']?([A-Za-z0-9_.-]+)["']?/m.exec(baseYaml);
		if (nestedProp?.[1]) {
			groupBy = nestedProp[1].replace(/^note\./, '');
		}
	}

	return {
		basePath: normalizeVaultPath(basePath),
		folders,
		excludedFolders,
		tags,
		excludedTags,
		groupBy,
	};
}

function matchesTagOrNested(noteTags: readonly string[], targetTag: string): boolean {
	const prefix = `${targetTag}/`;
	return noteTags.some((t) => t === targetTag || t.startsWith(prefix));
}

/** Returns true when a note path + tag list matches a parsed BaseSourceSpec. */
export function matchesBaseSourceSpec(
	notePath: string,
	noteTags: readonly string[],
	spec: BaseSourceSpec,
): boolean {
	const norm = normalizeVaultPath(notePath);
	if (spec.folders.length > 0) {
		const folderOk = spec.folders.some((folder) => norm === folder || norm.startsWith(`${folder}/`));
		if (!folderOk) return false;
	}
	if (spec.excludedFolders.length > 0) {
		const isExcluded = spec.excludedFolders.some((folder) => norm === folder || norm.startsWith(`${folder}/`));
		if (isExcluded) return false;
	}

	const normalizedTags = noteTags
		.map((t) => t.trim().replace(/^#/, '').toLowerCase())
		.filter((t) => t.length > 0);

	if (spec.tags.length > 0) {
		const tagsOk = spec.tags.every((req) => matchesTagOrNested(normalizedTags, req));
		if (!tagsOk) return false;
	}
	if (spec.excludedTags.length > 0) {
		const hasExcludedTag = spec.excludedTags.some((exc) => matchesTagOrNested(normalizedTags, exc));
		if (hasExcludedTag) return false;
	}
	return true;
}

/** Deterministically groups and sorts timeline items by group name, start date, end date, and title. */
export function groupTimelineItems(items: readonly TimelineItem[]): TimelineGroup[] {
	const map = new Map<string, TimelineItem[]>();
	for (const item of items) {
		const key = item.group || 'Ungrouped';
		const list = map.get(key);
		if (list) list.push(item);
		else map.set(key, [item]);
	}

	const groupNames = [...map.keys()].sort((a, b) => {
		if (a === 'Ungrouped' && b !== 'Ungrouped') return 1;
		if (b === 'Ungrouped' && a !== 'Ungrouped') return -1;
		return a.localeCompare(b);
	});

	return groupNames.map((name) => {
		const list = [...(map.get(name) ?? [])].sort(
			(a, b) => a.startDay - b.startDay || a.endDay - b.endDay || a.title.localeCompare(b.title),
		);
		return { name, items: list };
	});
}

/** Computes the timeline date window, axis ticks, and Today pixel offset for a zoom level. */
export function computeTimelineWindow(
	items: readonly TimelineItem[],
	todayIso: string,
	zoom: ZoomLevel,
): TimelineWindow {
	const metrics = ZOOM_METRICS[zoom];
	const todayDay = dateToEpochDay(todayIso);

	let minDay = todayDay;
	let maxDay = todayDay;
	if (items.length > 0) {
		minDay = Math.min(...items.map((i) => i.startDay), todayDay);
		maxDay = Math.max(...items.map((i) => i.endDay), todayDay);
	}

	const startDay = minDay - metrics.paddingDaysBefore;
	const rawEndDay = maxDay + metrics.paddingDaysAfter;
	const endDay = Math.max(rawEndDay, startDay + metrics.minSpanDays - 1);
	const totalDays = endDay - startDay + 1;
	const totalWidthPx = totalDays * metrics.dayWidthPx;
	const todayOffsetPx = (todayDay - startDay) * metrics.dayWidthPx;
	const ticks = buildTimelineTicks(startDay, endDay, zoom, metrics.dayWidthPx);

	return {
		zoom,
		startDay,
		endDay,
		totalDays,
		dayWidthPx: metrics.dayWidthPx,
		totalWidthPx,
		todayIso,
		todayDay,
		todayOffsetPx,
		ticks,
	};
}

function buildTimelineTicks(
	startDay: number,
	endDay: number,
	zoom: ZoomLevel,
	dayWidthPx: number,
): TimelineTick[] {
	const ticks: TimelineTick[] = [];
	if (zoom === 'week') {
		for (let day = startDay; day <= endDay; day++) {
			const dt = new Date(day * MS_PER_DAY);
			const dow = dt.getUTCDay();
			const dom = dt.getUTCDate();
			const mon = MONTH_NAMES[dt.getUTCMonth()] ?? '';
			const isMonday = dow === 1;
			ticks.push({
				label: isMonday || day === startDay ? `${mon} ${dom}` : String(dom),
				startDay: day,
				leftPx: (day - startDay) * dayWidthPx,
				widthPx: dayWidthPx,
				isMajor: isMonday,
			});
		}
		return ticks;
	}

	if (zoom === 'month') {
		let cursor = startDay;
		while (cursor <= endDay) {
			const dt = new Date(cursor * MS_PER_DAY);
			const dow = dt.getUTCDay();
			const daysUntilNextMonday = dow === 0 ? 1 : 8 - dow;
			const spanEnd = Math.min(endDay, cursor + daysUntilNextMonday - 1);
			const spanDays = spanEnd - cursor + 1;
			const mon = MONTH_NAMES[dt.getUTCMonth()] ?? '';
			ticks.push({
				label: `${mon} ${dt.getUTCDate()}`,
				startDay: cursor,
				leftPx: (cursor - startDay) * dayWidthPx,
				widthPx: spanDays * dayWidthPx,
				isMajor: dt.getUTCDate() <= 7,
			});
			cursor = spanEnd + 1;
		}
		return ticks;
	}

	// quarter zoom: monthly ticks
	let cursor = startDay;
	while (cursor <= endDay) {
		const dt = new Date(cursor * MS_PER_DAY);
		const year = dt.getUTCFullYear();
		const month = dt.getUTCMonth();
		const nextMonthStart = Math.floor(Date.UTC(year, month + 1, 1) / MS_PER_DAY);
		const spanEnd = Math.min(endDay, nextMonthStart - 1);
		const spanDays = spanEnd - cursor + 1;
		const mon = MONTH_NAMES[month] ?? '';
		ticks.push({
			label: `${mon} ${year}`,
			startDay: cursor,
			leftPx: (cursor - startDay) * dayWidthPx,
			widthPx: spanDays * dayWidthPx,
			isMajor: month % 3 === 0,
		});
		cursor = spanEnd + 1;
	}
	return ticks;
}

/** Computes horizontal pixel geometry for a timeline bar or milestone diamond. */
export function computeBarGeometry(item: TimelineItem, window: TimelineWindow): BarGeometry {
	const leftPx = (item.startDay - window.startDay) * window.dayWidthPx;
	const rawWidth = item.durationDays * window.dayWidthPx;
	const widthPx = item.isMilestone ? Math.max(14, window.dayWidthPx) : Math.max(12, rawWidth);
	const centerPx = leftPx + widthPx / 2;
	return {
		leftPx,
		widthPx,
		centerPx,
		durationDays: item.durationDays,
		isMilestone: item.isMilestone,
	};
}

/** Resolves depends_on / blocked_by references into directed predecessor -> successor edges. */
export function resolveDependencies(items: readonly TimelineItem[]): DependencyEdge[] {
	const byPathNoExt = new Map<string, TimelineItem>();
	const byTitle = new Map<string, TimelineItem>();
	for (const item of items) {
		const pathKey = item.path.replace(/\.md$/i, '').toLowerCase();
		byPathNoExt.set(pathKey, item);
		const titleKey = item.title.toLowerCase();
		if (!byTitle.has(titleKey)) {
			byTitle.set(titleKey, item);
		}
	}

	const edges: DependencyEdge[] = [];
	const seen = new Set<string>();
	for (const successor of items) {
		for (const rawRef of successor.dependsOnRaw) {
			const key = rawRef.toLowerCase();
			const predecessor = byPathNoExt.get(key) ?? byTitle.get(key);
			if (!predecessor || predecessor.id === successor.id) continue;
			const edgeId = `${predecessor.id}->${successor.id}`;
			if (seen.has(edgeId)) continue;
			seen.add(edgeId);
			edges.push({
				id: edgeId,
				fromId: predecessor.id,
				toId: successor.id,
				violated: predecessor.endDay > successor.startDay,
			});
		}
	}
	return edges;
}

/** Computes overdue items, dependency cycles, and the longest-duration critical path. */
export function computeScheduleAnalysis(
	items: readonly TimelineItem[],
	todayIso: string,
): ScheduleAnalysis {
	const edges = resolveDependencies(items);
	const todayDay = dateToEpochDay(todayIso);

	const overdueIds = items
		.filter((item) => !item.isDone && item.endDay < todayDay)
		.map((item) => item.id)
		.sort();

	if (items.length === 0) {
		return {
			edges,
			overdueIds,
			cycleIds: [],
			criticalPathIds: [],
			criticalEdgeIds: [],
			projectSpanDays: 0,
		};
	}

	const itemMap = new Map<string, TimelineItem>();
	const inDegree = new Map<string, number>();
	const outgoing = new Map<string, DependencyEdge[]>();
	for (const item of items) {
		itemMap.set(item.id, item);
		inDegree.set(item.id, 0);
		outgoing.set(item.id, []);
	}
	for (const edge of edges) {
		outgoing.get(edge.fromId)?.push(edge);
		inDegree.set(edge.toId, (inDegree.get(edge.toId) ?? 0) + 1);
	}

	// Kahn's topological sort
	const queue: string[] = [];
	for (const item of items) {
		if ((inDegree.get(item.id) ?? 0) === 0) queue.push(item.id);
	}
	queue.sort();

	const topo: string[] = [];
	while (queue.length > 0) {
		const cur = queue.shift()!;
		topo.push(cur);
		for (const edge of outgoing.get(cur) ?? []) {
			const nextDeg = (inDegree.get(edge.toId) ?? 0) - 1;
			inDegree.set(edge.toId, nextDeg);
			if (nextDeg === 0) {
				queue.push(edge.toId);
				queue.sort();
			}
		}
	}

	const topoSet = new Set(topo);
	const cycleIds = items
		.filter((item) => !topoSet.has(item.id))
		.map((item) => item.id)
		.sort();

	// Longest duration path on DAG nodes
	const dist = new Map<string, number>();
	const prevEdge = new Map<string, DependencyEdge | null>();
	for (const id of topo) {
		const dur = itemMap.get(id)?.durationDays ?? 1;
		dist.set(id, dur);
		prevEdge.set(id, null);
	}

	for (const id of topo) {
		const curDist = dist.get(id) ?? 0;
		for (const edge of outgoing.get(id) ?? []) {
			if (!topoSet.has(edge.toId)) continue;
			const nextDur = itemMap.get(edge.toId)?.durationDays ?? 1;
			const candidate = curDist + nextDur;
			if (candidate > (dist.get(edge.toId) ?? 0)) {
				dist.set(edge.toId, candidate);
				prevEdge.set(edge.toId, edge);
			}
		}
	}

	let bestEnd: string | null = null;
	let bestScore = -1;
	for (const id of topo) {
		if (prevEdge.get(id) === null) continue;
		const score = dist.get(id) ?? 0;
		if (score > bestScore) {
			bestScore = score;
			bestEnd = id;
		}
	}

	const criticalPathIds: string[] = [];
	const criticalEdgeIds: string[] = [];
	if (bestEnd) {
		let cur: string | null = bestEnd;
		while (cur) {
			criticalPathIds.unshift(cur);
			const e: DependencyEdge | null = prevEdge.get(cur) ?? null;
			if (e) {
				criticalEdgeIds.unshift(e.id);
				cur = e.fromId;
			} else {
				cur = null;
			}
		}
	}

	const minStart = Math.min(...items.map((i) => i.startDay));
	const maxEnd = Math.max(...items.map((i) => i.endDay));
	const projectSpanDays = maxEnd - minStart + 1;

	return {
		edges,
		overdueIds,
		cycleIds,
		criticalPathIds,
		criticalEdgeIds,
		projectSpanDays,
	};
}

/**
 * Atomically rewrites YAML frontmatter start/end dates while preserving key order,
 * inline # comments, single/double quotes, body bytes, and CRLF vs LF line endings.
 */
export function rewriteFrontmatterDates(
	content: string,
	update: DateRewriteUpdate,
): DateRewriteResult {
	const eol: '\r\n' | '\n' = content.includes('\r\n') ? '\r\n' : '\n';
	const targetStartKey = update.startKey ?? update.defaultStartKey ?? 'start';
	const targetEndKey = update.endKey ?? update.defaultEndKey ?? 'end';

	const nextStart = update.startDate !== undefined ? parseIsoDate(update.startDate) : null;
	const nextEnd = update.endDate !== undefined ? parseIsoDate(update.endDate) : null;

	const lines = content.split(/\r\n|\n/);
	const hasFrontmatter = lines.length >= 2 && lines[0] === '---';
	let closingIdx = -1;
	if (hasFrontmatter) {
		for (let i = 1; i < lines.length; i++) {
			if (lines[i] === '---' || lines[i] === '...') {
				closingIdx = i;
				break;
			}
		}
	}

	if (closingIdx === -1) {
		const inserted: string[] = ['---'];
		if (nextStart) inserted.push(`${targetStartKey}: ${nextStart}`);
		if (nextEnd) inserted.push(`${targetEndKey}: ${nextEnd}`);
		inserted.push('---');
		if (inserted.length === 2) {
			return {
				content,
				changed: false,
				eol,
				startKey: targetStartKey,
				endKey: targetEndKey,
				previousStart: null,
				previousEnd: null,
				nextStart,
				nextEnd,
				insertedStart: false,
				insertedEnd: false,
			};
		}
		const prefix = inserted.join(eol);
		const joined = content.length > 0 ? `${prefix}${eol}${content}` : `${prefix}${eol}`;
		return {
			content: joined,
			changed: joined !== content,
			eol,
			startKey: targetStartKey,
			endKey: targetEndKey,
			previousStart: null,
			previousEnd: null,
			nextStart,
			nextEnd,
			insertedStart: Boolean(nextStart),
			insertedEnd: Boolean(nextEnd),
		};
	}

	const fmLines = lines.slice(1, closingIdx);
	const bodyLines = lines.slice(closingIdx);

	let startIdx = -1;
	let endIdx = -1;
	let previousStart: string | null = null;
	let previousEnd: string | null = null;

	const startRe = new RegExp(`^(${escapeRegex(targetStartKey)}\\s*:\\s*)(.*)$`);
	const endRe = new RegExp(`^(${escapeRegex(targetEndKey)}\\s*:\\s*)(.*)$`);

	for (let i = 0; i < fmLines.length; i++) {
		const line = fmLines[i] ?? '';
		if (startIdx === -1) {
			const m = startRe.exec(line);
			if (m) {
				startIdx = i;
				previousStart = extractDateFromYamlValue(m[2] ?? '');
			}
		}
		if (endIdx === -1) {
			const m = endRe.exec(line);
			if (m) {
				endIdx = i;
				previousEnd = extractDateFromYamlValue(m[2] ?? '');
			}
		}
	}

	let insertedStart = false;
	let insertedEnd = false;

	if (update.removeStart && startIdx >= 0) {
		fmLines.splice(startIdx, 1);
		if (endIdx > startIdx) endIdx -= 1;
		else if (endIdx === startIdx) endIdx = -1;
		startIdx = -1;
	} else if (nextStart) {
		if (startIdx >= 0) {
			fmLines[startIdx] = replaceYamlScalarPreservingComment(fmLines[startIdx]!, nextStart);
		} else {
			const insertAt = endIdx >= 0 ? endIdx : fmLines.length;
			fmLines.splice(insertAt, 0, `${targetStartKey}: ${nextStart}`);
			if (endIdx >= insertAt) endIdx += 1;
			startIdx = insertAt;
			insertedStart = true;
		}
	}

	if (update.removeEnd && endIdx >= 0) {
		fmLines.splice(endIdx, 1);
		endIdx = -1;
	} else if (nextEnd) {
		if (endIdx >= 0) {
			fmLines[endIdx] = replaceYamlScalarPreservingComment(fmLines[endIdx]!, nextEnd);
		} else {
			const insertAt = startIdx >= 0 ? startIdx + 1 : fmLines.length;
			fmLines.splice(insertAt, 0, `${targetEndKey}: ${nextEnd}`);
			insertedEnd = true;
		}
	}

	const out = ['---', ...fmLines, ...bodyLines].join(eol);
	return {
		content: out,
		changed: out !== content,
		eol,
		startKey: targetStartKey,
		endKey: targetEndKey,
		previousStart,
		previousEnd,
		nextStart: update.removeStart ? null : (nextStart ?? previousStart),
		nextEnd: update.removeEnd ? null : (nextEnd ?? previousEnd),
		insertedStart,
		insertedEnd,
	};
}

export interface LiveDateShiftOptions {
	startDeltaDays: number;
	endDeltaDays: number;
	startKey: string;
	endKey: string;
	fallbackStart: string;
	fallbackEnd: string;
}

/**
 * Reads the live start/end dates directly from YAML frontmatter and applies a delta shift/resize
 * atomically. Prevents stale-closure overwrites during rapid clicks and avoids inserting an
 * unsolicited start key when shifting a due-only note by an equal delta.
 */
export function shiftFrontmatterDatesLive(
	content: string,
	opts: LiveDateShiftOptions,
): DateRewriteResult {
	const lines = content.split(/\r\n|\n/);
	let liveStart: string | null = null;
	let liveEnd: string | null = null;

	if (lines.length >= 2 && lines[0] === '---') {
		let closingIdx = -1;
		for (let i = 1; i < lines.length; i++) {
			if (lines[i] === '---' || lines[i] === '...') {
				closingIdx = i;
				break;
			}
		}
		if (closingIdx > 0) {
			const startRe = new RegExp(`^${escapeRegex(opts.startKey)}\\s*:\\s*(.*)$`);
			const endRe = new RegExp(`^${escapeRegex(opts.endKey)}\\s*:\\s*(.*)$`);
			for (let i = 1; i < closingIdx; i++) {
				const line = lines[i] ?? '';
				if (liveStart === null) {
					const m = startRe.exec(line);
					if (m) liveStart = extractDateFromYamlValue(m[1] ?? '');
				}
				if (liveEnd === null) {
					const m = endRe.exec(line);
					if (m) liveEnd = extractDateFromYamlValue(m[1] ?? '');
				}
			}
		}
	}

	const baseStart = liveStart ?? liveEnd ?? opts.fallbackStart;
	const baseEnd = liveEnd ?? liveStart ?? opts.fallbackEnd;
	const nextStart = addDays(baseStart, opts.startDeltaDays);
	const candidateEnd = addDays(baseEnd, opts.endDeltaDays);
	const nextEnd = candidateEnd < nextStart ? nextStart : candidateEnd;

	// For a single-date note whose resulting span is still 1 day, update only the existing key.
	const dueOnlyNoStart = liveStart === null && liveEnd !== null && nextStart === nextEnd;
	const startOnlyNoEnd = liveStart !== null && liveEnd === null && nextStart === nextEnd;

	return rewriteFrontmatterDates(content, {
		startDate: dueOnlyNoStart ? undefined : nextStart,
		endDate: startOnlyNoEnd ? undefined : nextEnd,
		startKey: opts.startKey,
		endKey: opts.endKey,
	});
}

function escapeRegex(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitYamlValueAndComment(rawVal: string): { valuePart: string; commentPart: string } {
	let inSingle = false;
	let inDouble = false;
	for (let i = 0; i < rawVal.length; i++) {
		const ch = rawVal[i];
		if (ch === "'" && !inDouble) inSingle = !inSingle;
		else if (ch === '"' && !inSingle) inDouble = !inDouble;
		else if (ch === '#' && !inSingle && !inDouble && (i === 0 || /\s/.test(rawVal[i - 1] ?? ''))) {
			const before = rawVal.slice(0, i);
			const trimmedBefore = before.trimEnd();
			const gap = before.slice(trimmedBefore.length);
			return { valuePart: trimmedBefore, commentPart: `${gap}${rawVal.slice(i)}` };
		}
	}
	return { valuePart: rawVal.trimEnd(), commentPart: '' };
}

function extractDateFromYamlValue(rawVal: string): string | null {
	const { valuePart } = splitYamlValueAndComment(rawVal);
	return parseIsoDate(valuePart);
}

function replaceYamlScalarPreservingComment(line: string, newIso: string): string {
	const colonIdx = line.indexOf(':');
	if (colonIdx === -1) return line;
	const prefix = line.slice(0, colonIdx + 1);
	const afterColon = line.slice(colonIdx + 1);
	const leadingWsMatch = /^(\s*)/.exec(afterColon);
	const leadingWs = leadingWsMatch?.[1] && leadingWsMatch[1].length > 0 ? leadingWsMatch[1] : ' ';
	const rest = afterColon.slice(leadingWsMatch?.[1]?.length ?? 0);
	const { valuePart, commentPart } = splitYamlValueAndComment(rest);

	let formatted = newIso;
	if (valuePart.startsWith('"') && valuePart.endsWith('"') && valuePart.length >= 2) {
		formatted = `"${newIso}"`;
	} else if (valuePart.startsWith("'") && valuePart.endsWith("'") && valuePart.length >= 2) {
		formatted = `'${newIso}'`;
	}
	return `${prefix}${leadingWs}${formatted}${commentPart}`;
}

function sanitizeMermaidText(text: string): string {
	return text.replace(/[:\r\n]/g, ' ').replace(/\s+/g, ' ').trim() || 'Untitled';
}

function makeMermaidId(index: number, title: string): string {
	const slug = title
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '_')
		.replace(/^_+|_+$/g, '')
		.slice(0, 20);
	return `t${index + 1}_${slug || 'item'}`;
}

/** Exports timeline items and dependencies as a Markdown Mermaid Gantt code block. */
export function exportMermaidGantt(
	items: readonly TimelineItem[],
	edges: readonly DependencyEdge[],
	options: MermaidExportOptions,
): string {
	const groups = groupTimelineItems(items);
	const idMap = new Map<string, string>();
	let counter = 0;
	for (const group of groups) {
		for (const item of group.items) {
			idMap.set(item.id, makeMermaidId(counter, item.title));
			counter += 1;
		}
	}

	const depsBySuccessor = new Map<string, string[]>();
	if (options.includeDependencies !== false) {
		for (const edge of edges) {
			const predId = idMap.get(edge.fromId);
			if (!predId) continue;
			const list = depsBySuccessor.get(edge.toId);
			if (list) list.push(predId);
			else depsBySuccessor.set(edge.toId, [predId]);
		}
	}

	const lines: string[] = [
		'```mermaid',
		'gantt',
		`    title ${sanitizeMermaidText(options.title)}`,
		'    dateFormat YYYY-MM-DD',
	];

	for (const group of groups) {
		lines.push(`    section ${sanitizeMermaidText(group.name)}`);
		for (const item of group.items) {
			const mId = idMap.get(item.id)!;
			const tags: string[] = [];
			if (item.isDone) tags.push('done');
			if (options.criticalPathIds?.has(item.id)) tags.push('crit');
			if (item.isMilestone) tags.push('milestone');
			const preds = depsBySuccessor.get(item.id);
			const startToken = preds && preds.length > 0 ? `after ${preds.join(' ')}` : item.startDate;
			const durationToken = item.isMilestone ? '0d' : `${item.durationDays}d`;
			const tagPrefix = tags.length > 0 ? `${tags.join(', ')}, ` : '';
			lines.push(`    ${sanitizeMermaidText(item.title)} :${tagPrefix}${mId}, ${startToken}, ${durationToken}`);
		}
	}

	lines.push('```');
	return lines.join('\n');
}

function escapeXml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

const SVG_BAR_COLORS: Record<TimelineItem['colorKey'], string> = {
	done: '#2f9e44',
	'in-progress': '#228be6',
	blocked: '#e03131',
	high: '#f08c00',
	planned: '#7950f2',
	default: '#4c6ef5',
};

/** Exports the timeline as a deterministic standalone SVG graphic. */
export function exportSvgGantt(
	items: readonly TimelineItem[],
	analysis: ScheduleAnalysis,
	window: TimelineWindow,
	options: SvgExportOptions,
): string {
	const groups = groupTimelineItems(items);
	const sidebarWidth = 220;
	const headerHeight = 64;
	const groupHeight = 28;
	const rowHeight = 32;
	const paddingBottom = 24;

	const totalRowsHeight = groups.reduce(
		(acc, g) => acc + groupHeight + g.items.length * rowHeight,
		0,
	);
	const width = Math.max(640, sidebarWidth + window.totalWidthPx + 24);
	const height = Math.max(160, headerHeight + totalRowsHeight + paddingBottom);

	const overdueSet = new Set(analysis.overdueIds);
	const critSet = new Set(analysis.criticalPathIds);
	const critEdgeSet = new Set(analysis.criticalEdgeIds);

	const parts: string[] = [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
		`<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff" />`,
		`<rect x="0" y="0" width="${width}" height="${headerHeight}" fill="#f8f9fa" />`,
		`<text x="16" y="24" font-family="sans-serif" font-size="14" font-weight="700" fill="#1e293b">${escapeXml(options.title)}</text>`,
		`<line x1="${sidebarWidth}" y1="0" x2="${sidebarWidth}" y2="${height}" stroke="#cbd5e1" stroke-width="1" />`,
		`<line x1="0" y1="${headerHeight}" x2="${width}" y2="${headerHeight}" stroke="#cbd5e1" stroke-width="1" />`,
	];

	for (const tick of window.ticks) {
		const x = sidebarWidth + tick.leftPx;
		parts.push(
			`<line x1="${x}" y1="${headerHeight - 24}" x2="${x}" y2="${height}" stroke="${tick.isMajor ? '#cbd5e1' : '#e2e8f0'}" stroke-width="1" />`,
		);
		parts.push(
			`<text x="${x + 4}" y="${headerHeight - 8}" font-family="sans-serif" font-size="11" fill="#475569">${escapeXml(tick.label)}</text>`,
		);
	}

	const itemCoords = new Map<string, { x1: number; x2: number; cy: number }>();
	let y = headerHeight;
	for (const group of groups) {
		parts.push(`<rect x="0" y="${y}" width="${width}" height="${groupHeight}" fill="#f1f5f9" />`);
		parts.push(
			`<text x="12" y="${y + 18}" font-family="sans-serif" font-size="12" font-weight="600" fill="#334155">${escapeXml(group.name)}</text>`,
		);
		y += groupHeight;

		for (const item of group.items) {
			const geom = computeBarGeometry(item, window);
			const x = sidebarWidth + geom.leftPx;
			const cy = y + rowHeight / 2;
			itemCoords.set(item.id, { x1: x, x2: x + geom.widthPx, cy });

			parts.push(
				`<line x1="0" y1="${y + rowHeight}" x2="${width}" y2="${y + rowHeight}" stroke="#f1f5f9" stroke-width="1" />`,
			);
			const labelText = item.title.length > 26 ? `${item.title.slice(0, 25)}…` : item.title;
			parts.push(
				`<text x="16" y="${cy + 4}" font-family="sans-serif" font-size="12" fill="#0f172a">${escapeXml(labelText)}</text>`,
			);

			const isCrit = options.showCriticalPath !== false && critSet.has(item.id);
			const isOverdue = options.showCriticalPath !== false && overdueSet.has(item.id);
			const fill = isOverdue ? '#dc2626' : SVG_BAR_COLORS[item.colorKey];
			const stroke = isCrit ? '#b91c1c' : 'none';
			const strokeWidth = isCrit ? 2 : 0;

			if (item.isMilestone && options.showMilestones !== false) {
				const cx = sidebarWidth + geom.centerPx;
				const r = 8;
				parts.push(
					`<polygon points="${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" />`,
				);
			} else {
				parts.push(
					`<rect x="${x}" y="${y + 6}" width="${geom.widthPx}" height="${rowHeight - 12}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" />`,
				);
			}
			y += rowHeight;
		}
	}

	if (options.showDependencies !== false) {
		for (const edge of analysis.edges) {
			const from = itemCoords.get(edge.fromId);
			const to = itemCoords.get(edge.toId);
			if (!from || !to) continue;
			const midX = (from.x2 + to.x1) / 2;
			const stroke = edge.violated || critEdgeSet.has(edge.id) ? '#dc2626' : '#64748b';
			parts.push(
				`<path d="M ${from.x2} ${from.cy} C ${midX} ${from.cy}, ${midX} ${to.cy}, ${to.x1} ${to.cy}" fill="none" stroke="${stroke}" stroke-width="1.5" />`,
			);
		}
	}

	const todayX = sidebarWidth + window.todayOffsetPx;
	if (todayX >= sidebarWidth && todayX <= width) {
		parts.push(
			`<line x1="${todayX}" y1="${headerHeight - 24}" x2="${todayX}" y2="${height}" stroke="#ef4444" stroke-width="2" stroke-dasharray="4 3" />`,
		);
	}

	parts.push('</svg>');
	return parts.join('\n');
}
