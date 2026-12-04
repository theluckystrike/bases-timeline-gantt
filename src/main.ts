import { Notice, Plugin, TFile, TFolder, getAllTags } from 'obsidian';
import { setupHello, type HelloController } from './hello/index';
import type { SponsorsManager } from './license/index';
import { createGitHubSponsors, type WhatProModal } from './license/github-obsidian';
import {
	computeScheduleAnalysis,
	computeTimelineWindow,
	exportMermaidGantt,
	exportSvgGantt,
	extractTimelineItem,
	formatTodayIso,
	matchesBaseSourceSpec,
	normalizeVaultPath,
	parseBaseSourceSpec,
	rewriteFrontmatterDates,
	shiftFrontmatterDatesLive,
	type TimelineItem,
	type ZoomLevel,
} from './timeline-core';
import {
	DATE_EDIT_PRO_LEAD,
	EXPORT_PRO_LEAD,
	PLUGIN_ID,
	SPONSORS,
	UPGRADE_COMMAND_ID,
	UPGRADE_COMMAND_NAME,
	bindPro,
	bindWhatPro,
	isPro,
	openUpgradePage,
	proNotice,
	resetPro,
} from './pro';
import {
	BasesTimelineGanttSettingTab,
	DEFAULT_SETTINGS,
	buildFieldConfig,
	normalizeSettings,
	type BasesTimelineGanttSettings,
} from './settings';
import { openWhatPro } from './what-pro';
import { BasesTimelineGanttView, VIEW_TYPE_TIMELINE_GANTT } from './view';
import whatsNewContent from './whats-new.json';

export interface UndoDateEntry {
	path: string;
	title: string;
	startKey: string;
	endKey: string;
	previousStart: string | null;
	previousEnd: string | null;
	removeStartOnUndo: boolean;
	removeEndOnUndo: boolean;
}

export interface TimelineSourceOption {
	value: string;
	label: string;
}

export interface LoadedTimelineData {
	label: string;
	items: TimelineItem[];
}

const MAX_UNDO_HISTORY = 30;

export default class BasesTimelineGanttPlugin extends Plugin {
	settings: BasesTimelineGanttSettings = { ...DEFAULT_SETTINGS };
	hello: HelloController | null = null;
	pro: SponsorsManager | null = null;
	private undoStack: UndoDateEntry[] = [];
	private refreshTimer: number | null = null;
	private unsubPro: (() => void) | null = null;

	async onload(): Promise<void> {
		this.hello = setupHello(this, whatsNewContent);
		this.settings = normalizeSettings(await this.loadData());

		this.pro = createGitHubSponsors(this.app, this.manifest.id, SPONSORS, this);
		this.pro.init();
		bindPro(this.pro);
		bindWhatPro(() => {
			this.openWhatPro();
		});
		this.unsubPro = this.pro.onChange(() => {
			this.refreshViews();
		});
		this.app.workspace.onLayoutReady(() => {
			void this.pro?.refresh();
		});

		this.registerView(VIEW_TYPE_TIMELINE_GANTT, (leaf) => new BasesTimelineGanttView(leaf, this));

		this.addRibbonIcon('gantt-chart', 'Open Bases Timeline & Gantt', () => {
			void this.openTimelineView();
		});

		this.addCommand({
			id: 'open-timeline-view',
			name: 'Open timeline view',
			callback: () => {
				void this.openTimelineView();
			},
		});

		this.addCommand({
			id: 'open-active-base-timeline',
			name: 'Open timeline for active base or folder',
			callback: () => {
				const source = this.resolveActiveSource();
				void this.openTimelineView(source);
			},
		});

		this.addCommand({
			id: 'zoom-week',
			name: 'Switch timeline zoom to week',
			callback: () => {
				void this.setActiveZoom('week');
			},
		});

		this.addCommand({
			id: 'zoom-month',
			name: 'Switch timeline zoom to month',
			callback: () => {
				void this.setActiveZoom('month');
			},
		});

		this.addCommand({
			id: 'zoom-quarter',
			name: 'Switch timeline zoom to quarter',
			callback: () => {
				void this.setActiveZoom('quarter');
			},
		});

		this.addCommand({
			id: 'undo-last-date-edit',
			name: 'Undo last timeline date edit',
			callback: () => {
				void this.undoLastDateEdit();
			},
		});

		this.addCommand({
			id: 'export-mermaid-gantt',
			name: 'Export timeline as Mermaid Gantt',
			callback: () => {
				if (!isPro()) {
					proNotice(EXPORT_PRO_LEAD);
					return;
				}
				const view = this.getActiveTimelineView();
				void this.exportCurrentTimeline(
					'mermaid',
					view?.getCurrentSource() ?? this.resolveActiveSource(),
					view?.getCurrentZoom() ?? this.settings.defaultZoom,
					view?.getCurrentFilterText() ?? '',
				);
			},
		});

		this.addCommand({
			id: 'export-svg-gantt',
			name: 'Export timeline as SVG',
			callback: () => {
				if (!isPro()) {
					proNotice(EXPORT_PRO_LEAD);
					return;
				}
				const view = this.getActiveTimelineView();
				void this.exportCurrentTimeline(
					'svg',
					view?.getCurrentSource() ?? this.resolveActiveSource(),
					view?.getCurrentZoom() ?? this.settings.defaultZoom,
					view?.getCurrentFilterText() ?? '',
				);
			},
		});

		this.addCommand({
			id: 'what-pro-adds',
			name: 'What Pro adds',
			callback: () => {
				this.openWhatPro();
			},
		});

		this.addCommand({
			id: UPGRADE_COMMAND_ID,
			name: UPGRADE_COMMAND_NAME,
			callback: () => {
				openUpgradePage('command');
			},
		});

		this.addSettingTab(new BasesTimelineGanttSettingTab(this.app, this));

		this.app.workspace.onLayoutReady(() => {
			this.registerEvent(
				this.app.metadataCache.on('changed', () => {
					this.scheduleRefresh();
				}),
			);
			this.registerEvent(
				this.app.vault.on('create', () => {
					this.scheduleRefresh();
				}),
			);
			this.registerEvent(
				this.app.vault.on('delete', () => {
					this.scheduleRefresh();
				}),
			);
			this.registerEvent(
				this.app.vault.on('modify', (file) => {
					if (file.path.endsWith('.base')) {
						this.scheduleRefresh();
					}
				}),
			);
			this.registerEvent(
				this.app.vault.on('rename', () => {
					this.scheduleRefresh();
				}),
			);
		});
	}

	onunload(): void {
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
			this.refreshTimer = null;
		}
		this.unsubPro?.();
		this.unsubPro = null;
		resetPro();
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	openWhatPro(): WhatProModal {
		return openWhatPro(this.app, this.pro, PLUGIN_ID, this.manifest.name);
	}

	getUndoCount(): number {
		return this.undoStack.length;
	}

	private getActiveTimelineView(): BasesTimelineGanttView | null {
		const active = this.app.workspace.getActiveViewOfType(BasesTimelineGanttView);
		if (active) return active;
		const leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_TIMELINE_GANTT)[0];
		return leaf?.view instanceof BasesTimelineGanttView ? leaf.view : null;
	}

	private resolveActiveSource(): string {
		const activeFile = this.app.workspace.getActiveFile();
		if (activeFile?.extension === 'base') {
			return `base:${activeFile.path}`;
		}
		if (activeFile?.parent && activeFile.parent.path && activeFile.parent.path !== '/') {
			const norm = normalizeVaultPath(activeFile.parent.path);
			if (norm) return `folder:${norm}`;
		}
		if (this.settings.defaultFolder) {
			return `folder:${this.settings.defaultFolder}`;
		}
		return 'vault';
	}

	async openTimelineView(source?: string): Promise<BasesTimelineGanttView | null> {
		const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_TIMELINE_GANTT)[0];
		if (existing) {
			await this.app.workspace.revealLeaf(existing);
			if (source !== undefined && existing.view instanceof BasesTimelineGanttView) {
				existing.view.setSource(source);
			}
			return existing.view instanceof BasesTimelineGanttView ? existing.view : null;
		}
		const leaf = this.app.workspace.getLeaf('tab');
		await leaf.setViewState({
			type: VIEW_TYPE_TIMELINE_GANTT,
			active: true,
			state: {
				source: source ?? (this.settings.defaultFolder ? `folder:${this.settings.defaultFolder}` : 'vault'),
				zoom: this.settings.defaultZoom,
			},
		});
		await this.app.workspace.revealLeaf(leaf);
		return leaf.view instanceof BasesTimelineGanttView ? leaf.view : null;
	}

	private async setActiveZoom(zoom: ZoomLevel): Promise<void> {
		const view = this.getActiveTimelineView() ?? (await this.openTimelineView());
		view?.setZoom(zoom);
	}

	private scheduleRefresh(): void {
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
		}
		this.refreshTimer = window.setTimeout(() => {
			this.refreshTimer = null;
			this.refreshViews();
		}, 150);
	}

	refreshViews(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_TIMELINE_GANTT)) {
			if (leaf.view instanceof BasesTimelineGanttView) {
				void leaf.view.render();
			}
		}
	}

	listAvailableSources(): TimelineSourceOption[] {
		const options: TimelineSourceOption[] = [{ value: 'vault', label: 'Entire vault' }];

		const baseFiles = this.app.vault
			.getFiles()
			.filter((f) => f.extension === 'base')
			.sort((a, b) => a.path.localeCompare(b.path));
		for (const bf of baseFiles) {
			options.push({ value: `base:${bf.path}`, label: `Base: ${bf.path}` });
		}

		const folders = this.app.vault
			.getAllLoadedFiles()
			.filter((af): af is TFolder => af instanceof TFolder && af.path.length > 0)
			.sort((a, b) => a.path.localeCompare(b.path));
		for (const folder of folders) {
			const norm = normalizeVaultPath(folder.path);
			if (norm) options.push({ value: `folder:${norm}`, label: `Folder: ${norm}` });
		}

		return options;
	}

	async collectTimelineItems(source: string): Promise<LoadedTimelineData> {
		const config = buildFieldConfig(this.settings);
		const markdownFiles = this.app.vault.getMarkdownFiles();

		let label = 'Entire vault';
		let scopedFiles = markdownFiles;

		if (source.startsWith('base:')) {
			const basePath = source.slice('base:'.length);
			label = basePath;
			const baseFile = this.app.vault.getAbstractFileByPath(basePath);
			if (baseFile instanceof TFile) {
				const rawYaml = await this.app.vault.cachedRead(baseFile);
				const spec = parseBaseSourceSpec(rawYaml, basePath);
				if (spec.groupBy) {
					config.groupKey = spec.groupBy;
				}
				scopedFiles = markdownFiles.filter((file) => {
					const cache = this.app.metadataCache.getFileCache(file);
					const tags = cache ? (getAllTags(cache) ?? []) : [];
					return matchesBaseSourceSpec(file.path, tags, spec);
				});
			}
		} else if (source.startsWith('folder:')) {
			const folder = normalizeVaultPath(source.slice('folder:'.length));
			label = folder || 'Entire vault';
			if (folder) {
				scopedFiles = markdownFiles.filter((f) => {
					const p = normalizeVaultPath(f.path);
					return p.startsWith(`${folder}/`);
				});
			}
		}

		const items: TimelineItem[] = [];
		for (const file of scopedFiles) {
			const cache = this.app.metadataCache.getFileCache(file);
			const item = extractTimelineItem(
				{
					path: file.path,
					basename: file.basename,
					frontmatter: cache?.frontmatter,
				},
				config,
			);
			if (item) items.push(item);
		}

		return { label, items };
	}

	async shiftItemDates(item: TimelineItem, startDeltaDays: number, endDeltaDays: number): Promise<boolean> {
		if (!isPro()) {
			proNotice(DATE_EDIT_PRO_LEAD);
			return false;
		}
		const af = this.app.vault.getAbstractFileByPath(item.path);
		if (!(af instanceof TFile)) return false;

		let undoEntry: UndoDateEntry | null = null;
		let appliedRange: { start: string; end: string } | null = null;
		await this.app.vault.process(af, (content) => {
			const res = shiftFrontmatterDatesLive(content, {
				startDeltaDays,
				endDeltaDays,
				startKey: item.startKeyUsed,
				endKey: item.endKeyUsed,
				fallbackStart: item.startDate,
				fallbackEnd: item.endDate,
			});
			if (res.changed) {
				undoEntry = {
					path: item.path,
					title: item.title,
					startKey: res.startKey,
					endKey: res.endKey,
					previousStart: res.previousStart,
					previousEnd: res.previousEnd,
					removeStartOnUndo: res.insertedStart,
					removeEndOnUndo: res.insertedEnd,
				};
				appliedRange = {
					start: res.nextStart ?? res.nextEnd ?? item.startDate,
					end: res.nextEnd ?? res.nextStart ?? item.endDate,
				};
			}
			return res.content;
		});

		if (undoEntry) {
			this.undoStack.push(undoEntry);
			if (this.undoStack.length > MAX_UNDO_HISTORY) {
				this.undoStack.shift();
			}
			if (this.settings.showConfirmationNotices && appliedRange) {
				const range = appliedRange as { start: string; end: string };
				new Notice(`Updated ${item.title}: ${range.start} to ${range.end}`);
			}
			this.scheduleRefresh();
			return true;
		}
		return false;
	}

	async undoLastDateEdit(): Promise<boolean> {
		if (!isPro()) {
			proNotice(DATE_EDIT_PRO_LEAD);
			return false;
		}
		const entry = this.undoStack.pop();
		if (!entry) {
			new Notice('No timeline date edits to undo.');
			return false;
		}
		const af = this.app.vault.getAbstractFileByPath(entry.path);
		if (!(af instanceof TFile)) {
			new Notice(`Cannot undo: ${entry.path} no longer exists.`);
			return false;
		}

		await this.app.vault.process(af, (content) => {
			const res = rewriteFrontmatterDates(content, {
				startDate: entry.removeStartOnUndo ? undefined : (entry.previousStart ?? undefined),
				endDate: entry.removeEndOnUndo ? undefined : (entry.previousEnd ?? undefined),
				removeStart: entry.removeStartOnUndo,
				removeEnd: entry.removeEndOnUndo,
				startKey: entry.startKey,
				endKey: entry.endKey,
			});
			return res.content;
		});

		if (this.settings.showConfirmationNotices) {
			new Notice(`Undid date edit for ${entry.title}.`);
		}
		this.scheduleRefresh();
		return true;
	}

	async exportCurrentTimeline(
		format: 'mermaid' | 'svg',
		source: string,
		zoom: ZoomLevel,
		filterText = '',
	): Promise<string | null> {
		if (!isPro()) {
			proNotice(EXPORT_PRO_LEAD);
			return null;
		}

		const loaded = await this.collectTimelineItems(source);
		const query = filterText.trim().toLowerCase();
		const exportItems = query
			? loaded.items.filter(
					(i) =>
						i.title.toLowerCase().includes(query) ||
						i.group.toLowerCase().includes(query) ||
						i.status.toLowerCase().includes(query),
				)
			: loaded.items;

		if (exportItems.length === 0) {
			new Notice('No timeline items to export for this view.');
			return null;
		}

		const todayIso = formatTodayIso();
		const analysis = computeScheduleAnalysis(exportItems, todayIso);
		const safeSlug = loaded.label
			.replace(/[^a-zA-Z0-9_-]+/g, '-')
			.replace(/^-+|-+$/g, '') || 'vault';
		const exportFolder = normalizeVaultPath(this.settings.exportFolder) || DEFAULT_SETTINGS.exportFolder;
		await this.ensureFolder(exportFolder);

		const ext = format === 'mermaid' ? 'md' : 'svg';
		const outPath = `${exportFolder}/${safeSlug}-timeline.${ext}`;

		const payload =
			format === 'mermaid'
				? exportMermaidGantt(exportItems, analysis.edges, {
						title: loaded.label,
						includeDependencies: this.settings.showDependencyArrows,
						criticalPathIds: this.settings.highlightCriticalAndOverdue
							? new Set(analysis.criticalPathIds)
							: undefined,
					})
				: exportSvgGantt(
						exportItems,
						analysis,
						computeTimelineWindow(exportItems, todayIso, zoom),
						{
							title: loaded.label,
							showDependencies: this.settings.showDependencyArrows,
							showCriticalPath: this.settings.highlightCriticalAndOverdue,
							showMilestones: this.settings.showMilestoneDiamonds,
						},
					);

		const existing = this.app.vault.getAbstractFileByPath(outPath);
		if (existing instanceof TFile) {
			await this.app.vault.modify(existing, payload);
		} else {
			await this.app.vault.create(outPath, payload);
		}

		if (this.settings.showConfirmationNotices) {
			new Notice(`Exported ${format.toUpperCase()} timeline to ${outPath}`);
		}
		return outPath;
	}

	private async ensureFolder(folderPath: string): Promise<void> {
		const parts = normalizeVaultPath(folderPath).split('/').filter(Boolean);
		let current = '';
		for (const part of parts) {
			current = current ? `${current}/${part}` : part;
			if (!this.app.vault.getAbstractFileByPath(current)) {
				await this.app.vault.createFolder(current);
			}
		}
	}
}

export const NOTEMODS_TIER2_META = { cutoff: '2026-12-04T00:00:00Z', oneTimeTier: 690565, monthlyTier: 690564, oneTimeUsd: 29, monthlyUsd: 9 };
