import { ItemView, TFile, type WorkspaceLeaf } from 'obsidian';
import {
	computeBarGeometry,
	computeScheduleAnalysis,
	computeTimelineWindow,
	formatTodayIso,
	groupTimelineItems,
	normalizeZoomLevel,
	type TimelineItem,
	type ZoomLevel,
} from './timeline-core';
import {
	DATE_EDIT_PRO_LEAD,
	EXPORT_PRO_LEAD,
	isPro,
	proGoUrl,
	proNotice,
} from './pro';
import type BasesTimelineGanttPlugin from './main';
import type { LoadedTimelineData } from './main';

export const VIEW_TYPE_TIMELINE_GANTT = 'bases-timeline-gantt-view';
const SVG_NS = 'http://www.w3.org/2000/svg';
let nextViewInstanceId = 1;

export interface TimelineViewState {
	source?: string;
	zoom?: ZoomLevel;
	filterText?: string;
}

export class BasesTimelineGanttView extends ItemView {
	private source: string;
	private zoom: ZoomLevel;
	private filterText = '';
	private selectedItemPath: string | null = null;
	private collapsedGroups = new Set<string>();
	private scrollContainerEl: HTMLElement | null = null;
	private toolbarHostEl: HTMLElement | null = null;
	private bodyHostEl: HTMLElement | null = null;
	private searchInputEl: HTMLInputElement | null = null;
	private cachedData: LoadedTimelineData | null = null;
	private lastTodayOffsetPx = 0;
	private renderSeq = 0;
	private activeDragCleanup: (() => void) | null = null;
	private readonly svgMarkerPrefix = `btg-v${nextViewInstanceId++}`;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly plugin: BasesTimelineGanttPlugin,
	) {
		super(leaf);
		this.zoom = plugin.settings.defaultZoom;
		this.source = plugin.settings.defaultFolder ? `folder:${plugin.settings.defaultFolder}` : 'vault';
	}

	getViewType(): string {
		return VIEW_TYPE_TIMELINE_GANTT;
	}

	getDisplayText(): string {
		return 'Bases Timeline & Gantt';
	}

	getIcon(): string {
		return 'gantt-chart';
	}

	getState(): Record<string, unknown> {
		return {
			source: this.source,
			zoom: this.zoom,
			filterText: this.filterText,
		};
	}

	async setState(state: unknown, result: { history: boolean }): Promise<void> {
		await super.setState(state, result);
		if (state && typeof state === 'object') {
			const s = state as TimelineViewState;
			if (typeof s.source === 'string' && s.source.trim().length > 0) {
				this.source = s.source.trim();
			}
			if (s.zoom) {
				this.zoom = normalizeZoomLevel(s.zoom, this.plugin.settings.defaultZoom);
			}
			if (typeof s.filterText === 'string') {
				this.filterText = s.filterText;
			}
		}
		await this.render();
	}

	setZoom(zoom: ZoomLevel): void {
		this.zoom = zoom;
		this.app.workspace.requestSaveLayout();
		void this.render();
	}

	setSource(source: string): void {
		this.source = source;
		this.app.workspace.requestSaveLayout();
		void this.render();
	}

	getCurrentSource(): string {
		return this.source;
	}

	getCurrentZoom(): ZoomLevel {
		return this.zoom;
	}

	getCurrentFilterText(): string {
		return this.filterText;
	}

	async onOpen(): Promise<void> {
		this.ensureShell();
		await this.render();
	}

	async onClose(): Promise<void> {
		this.renderSeq += 1;
		this.activeDragCleanup?.();
		this.activeDragCleanup = null;
		this.scrollContainerEl = null;
		this.toolbarHostEl = null;
		this.bodyHostEl = null;
		this.searchInputEl = null;
		this.cachedData = null;
		this.contentEl.empty();
	}

	private ensureShell(): void {
		const root = this.contentEl;
		if (this.toolbarHostEl && this.bodyHostEl && root.contains(this.toolbarHostEl) && root.contains(this.bodyHostEl)) {
			return;
		}
		root.empty();
		root.addClass('btg-view');
		this.toolbarHostEl = root.createDiv({ cls: 'btg-toolbar-host' });
		this.bodyHostEl = root.createDiv({ cls: 'btg-body-host' });
	}

	async render(): Promise<void> {
		const seq = ++this.renderSeq;
		const sources = this.plugin.listAvailableSources();
		if (!sources.some((s) => s.value === this.source)) {
			this.source = 'vault';
		}

		const loaded = await this.plugin.collectTimelineItems(this.source);
		if (seq !== this.renderSeq) return;

		this.cachedData = loaded;
		this.ensureShell();
		this.renderToolbar(sources);
		this.renderBody(loaded);
	}

	private renderToolbar(sources: readonly { value: string; label: string }[]): void {
		const host = this.toolbarHostEl;
		if (!host) return;

		const doc = this.contentEl.doc;
		const hadSearchFocus = this.searchInputEl !== null && doc.activeElement === this.searchInputEl;
		const selStart = this.searchInputEl?.selectionStart ?? null;
		const selEnd = this.searchInputEl?.selectionEnd ?? null;

		host.empty();
		const proActive = isPro();
		const toolbar = host.createDiv({ cls: 'btg-toolbar' });

		const sourceSelect = toolbar.createEl('select', {
			cls: 'btg-source-select dropdown',
			attr: { 'aria-label': 'Timeline source' },
		});
		for (const opt of sources) {
			const optionEl = sourceSelect.createEl('option', { value: opt.value, text: opt.label });
			if (opt.value === this.source) optionEl.selected = true;
		}
		sourceSelect.addEventListener('change', () => {
			this.source = sourceSelect.value;
			this.app.workspace.requestSaveLayout();
			void this.render();
		});

		const zoomGroup = toolbar.createDiv({ cls: 'btg-zoom-group', attr: { role: 'group', 'aria-label': 'Zoom level' } });
		const zoomLevels: readonly { id: ZoomLevel; label: string }[] = [
			{ id: 'week', label: 'Week' },
			{ id: 'month', label: 'Month' },
			{ id: 'quarter', label: 'Quarter' },
		];
		for (const zl of zoomLevels) {
			const btn = zoomGroup.createEl('button', {
				type: 'button',
				text: zl.label,
				cls: zl.id === this.zoom ? 'btg-zoom-btn is-active' : 'btg-zoom-btn',
				attr: { 'data-zoom': zl.id },
			});
			btn.addEventListener('click', () => {
				this.zoom = zl.id;
				this.app.workspace.requestSaveLayout();
				void this.render();
			});
		}

		const searchInput = toolbar.createEl('input', {
			type: 'search',
			cls: 'btg-search-input',
			placeholder: 'Filter items...',
			value: this.filterText,
			attr: { 'aria-label': 'Filter timeline items' },
		});
		this.searchInputEl = searchInput;
		searchInput.addEventListener('input', () => {
			this.filterText = searchInput.value;
			if (this.cachedData) {
				this.renderBody(this.cachedData);
			}
		});

		const todayBtn = toolbar.createEl('button', { type: 'button', text: 'Today', cls: 'btg-action-btn' });
		todayBtn.addEventListener('click', () => {
			if (this.scrollContainerEl) {
				const target = Math.max(0, this.lastTodayOffsetPx - 140);
				this.scrollContainerEl.scrollLeft = target;
			}
		});

		const undoCount = this.plugin.getUndoCount();
		const undoBtn = toolbar.createEl('button', {
			type: 'button',
			text: undoCount > 0 ? `Undo (${undoCount})` : 'Undo',
			cls: 'btg-action-btn btg-undo-btn',
			attr: { 'aria-label': 'Undo last date edit' },
		});
		if (proActive && undoCount === 0) undoBtn.disabled = true;
		undoBtn.addEventListener('click', () => {
			void this.plugin.undoLastDateEdit();
		});

		const mermaidBtn = toolbar.createEl('button', {
			type: 'button',
			text: proActive ? 'Mermaid' : 'Mermaid (Pro)',
			cls: 'btg-action-btn btg-export-mermaid-btn',
		});
		mermaidBtn.addEventListener('click', () => {
			if (!isPro()) {
				proNotice(EXPORT_PRO_LEAD);
				return;
			}
			void this.plugin.exportCurrentTimeline('mermaid', this.source, this.zoom, this.filterText);
		});

		const svgBtn = toolbar.createEl('button', {
			type: 'button',
			text: proActive ? 'SVG' : 'SVG (Pro)',
			cls: 'btg-action-btn btg-export-svg-btn',
		});
		svgBtn.addEventListener('click', () => {
			if (!isPro()) {
				proNotice(EXPORT_PRO_LEAD);
				return;
			}
			void this.plugin.exportCurrentTimeline('svg', this.source, this.zoom, this.filterText);
		});

		if (!proActive) {
			toolbar.createEl('a', {
				text: 'Unlock Pro',
				cls: 'btg-pro-link pf-pro-value-card-cta',
				href: proGoUrl('view-toolbar'),
				attr: { target: '_blank', rel: 'noopener noreferrer' },
			});
		}

		if (hadSearchFocus) {
			searchInput.focus();
			if (selStart !== null && selEnd !== null) {
				searchInput.setSelectionRange(selStart, selEnd);
			}
		}
	}

	private renderBody(loaded: LoadedTimelineData): void {
		const host = this.bodyHostEl;
		if (!host) return;
		this.activeDragCleanup?.();
		this.activeDragCleanup = null;
		const prevScrollLeft = this.scrollContainerEl?.scrollLeft ?? 0;
		const prevScrollTop = this.scrollContainerEl?.scrollTop ?? 0;
		host.empty();

		const proActive = isPro();
		const settings = this.plugin.settings;
		const query = this.filterText.trim().toLowerCase();
		const filteredItems = query
			? loaded.items.filter(
					(i) =>
						i.title.toLowerCase().includes(query) ||
						i.group.toLowerCase().includes(query) ||
						i.status.toLowerCase().includes(query),
				)
			: loaded.items;

		const todayIso = formatTodayIso();
		const windowData = computeTimelineWindow(filteredItems, todayIso, this.zoom);
		this.lastTodayOffsetPx = windowData.todayOffsetPx;
		const groups = groupTimelineItems(filteredItems);
		const analysis = computeScheduleAnalysis(filteredItems, todayIso);

		const overdueSet = new Set(analysis.overdueIds);
		const critSet = new Set(analysis.criticalPathIds);
		const critEdgeSet = new Set(analysis.criticalEdgeIds);

		const showHighlight = proActive && settings.highlightCriticalAndOverdue;
		const showMilestones = proActive && settings.showMilestoneDiamonds;
		const showEditingControls = !proActive || settings.enableDateEditing;

		// Summary bar
		const summary = host.createDiv({ cls: 'btg-summary-bar' });
		const summaryParts = [
			`Source: ${loaded.label}`,
			`Items: ${filteredItems.length}`,
			`Zoom: ${this.zoom}`,
		];
		if (showHighlight) {
			summaryParts.push(`Overdue: ${analysis.overdueIds.length}`);
			if (analysis.criticalPathIds.length > 0) {
				summaryParts.push(`Critical path: ${analysis.criticalPathIds.length}`);
			}
		}
		if (proActive && settings.showDependencyArrows) {
			summaryParts.push(`Dependencies: ${analysis.edges.length}`);
		}
		if (showHighlight && analysis.cycleIds.length > 0) {
			summaryParts.push(`Cycles: ${analysis.cycleIds.length}`);
		}
		summary.setText(summaryParts.join(' · '));

		// Touch-friendly and short-bar-friendly selected-item schedule bar
		const selectedItem: TimelineItem | null =
			(this.selectedItemPath
				? filteredItems.find((i) => i.path === this.selectedItemPath) ?? null
				: null);
		if (selectedItem) {
			const selBar = host.createDiv({ cls: 'btg-selected-bar' });
			selBar.createSpan({
				cls: 'btg-selected-title',
				text: `${selectedItem.title} (${selectedItem.startDate} to ${selectedItem.endDate})`,
			});
			const selActions = selBar.createDiv({ cls: 'btg-selected-actions' });

			if (showEditingControls) {
				const edits: readonly { label: string; startDelta: number; endDelta: number; aria: string }[] = [
					{ label: '-1w', startDelta: -7, endDelta: -7, aria: `Shift ${selectedItem.title} earlier by 1 week` },
					{ label: '-1d', startDelta: -1, endDelta: -1, aria: `Shift ${selectedItem.title} earlier by 1 day` },
					{ label: '+1d', startDelta: 1, endDelta: 1, aria: `Shift ${selectedItem.title} later by 1 day` },
					{ label: '+1w', startDelta: 7, endDelta: 7, aria: `Shift ${selectedItem.title} later by 1 week` },
					{ label: '-start', startDelta: -1, endDelta: 0, aria: `Move ${selectedItem.title} start date earlier by 1 day` },
					{ label: '+start', startDelta: 1, endDelta: 0, aria: `Move ${selectedItem.title} start date later by 1 day` },
					{ label: '-end', startDelta: 0, endDelta: -1, aria: `Shorten ${selectedItem.title} end date by 1 day` },
					{ label: '+end', startDelta: 0, endDelta: 1, aria: `Extend ${selectedItem.title} end date by 1 day` },
				];
				for (const ed of edits) {
					const btn = selActions.createEl('button', {
						type: 'button',
						text: ed.label,
						cls: 'btg-action-btn btg-edit-btn',
						attr: { 'aria-label': ed.aria },
					});
					btn.addEventListener('click', () => {
						if (!isPro()) {
							proNotice(DATE_EDIT_PRO_LEAD);
							return;
						}
						void this.plugin.shiftItemDates(selectedItem, ed.startDelta, ed.endDelta);
					});
				}
			}

			const openBtn = selActions.createEl('button', {
				type: 'button',
				text: 'Open note',
				cls: 'btg-action-btn',
			});
			openBtn.addEventListener('click', () => {
				void this.openNoteInTab(selectedItem.path);
			});

			const clearBtn = selActions.createEl('button', {
				type: 'button',
				text: 'Close',
				cls: 'btg-action-btn',
			});
			clearBtn.addEventListener('click', () => {
				this.selectedItemPath = null;
				this.renderBody(loaded);
			});
		}

		if (filteredItems.length === 0) {
			this.scrollContainerEl = null;
			const empty = host.createDiv({ cls: 'btg-empty-state' });
			if (loaded.items.length > 0 && query.length > 0) {
				empty.createEl('p', {
					text: `No timeline items matched "${this.filterText.trim()}".`,
				});
				empty.createEl('p', {
					cls: 'btg-empty-hint',
					text: 'Clear the filter box above to see all items in this source.',
				});
			} else {
				empty.createEl('p', {
					text: 'No notes with start/end or due YAML frontmatter dates matched this source.',
				});
				empty.createEl('p', {
					cls: 'btg-empty-hint',
					text: 'Add start: YYYY-MM-DD and end: YYYY-MM-DD (or due: YYYY-MM-DD) to note frontmatter, or switch the source dropdown above.',
				});
			}
			return;
		}

		// Unified single-scroll chart container (sticky left sidebar + horizontal grid)
		const body = host.createDiv({ cls: 'btg-chart-body' });
		this.scrollContainerEl = body;

		const sidebar = body.createDiv({ cls: 'btg-sidebar' });
		const sidebarHeader = sidebar.createDiv({ cls: 'btg-sidebar-header', text: 'Task / note' });
		sidebarHeader.setAttr('aria-label', 'Task list');

		const gridScroll = body.createDiv({ cls: 'btg-grid-scroll' });
		const gridCanvas = gridScroll.createDiv({ cls: 'btg-grid-canvas' });
		gridCanvas.style.width = `${windowData.totalWidthPx}px`;

		// Time axis header
		const axisRow = gridCanvas.createDiv({ cls: 'btg-axis-row' });
		for (const tick of windowData.ticks) {
			const tickEl = axisRow.createDiv({
				cls: tick.isMajor ? 'btg-axis-tick is-major' : 'btg-axis-tick',
				text: tick.label,
			});
			tickEl.style.left = `${tick.leftPx}px`;
			tickEl.style.width = `${tick.widthPx}px`;
		}

		// Rows container
		const rowsContainer = gridCanvas.createDiv({ cls: 'btg-rows-container' });
		const rowHeightPx = 34;
		const groupHeightPx = 28;
		const itemCoords = new Map<string, { x1: number; x2: number; cy: number }>();
		let currentY = 0;

		for (const group of groups) {
			const isCollapsed = this.collapsedGroups.has(group.name);
			const groupBtn = sidebar.createEl('button', {
				type: 'button',
				cls: 'btg-group-header',
				text: `${isCollapsed ? '▸' : '▾'} ${group.name} (${group.items.length})`,
				attr: { 'aria-expanded': String(!isCollapsed) },
			});
			groupBtn.addEventListener('click', () => {
				if (this.collapsedGroups.has(group.name)) {
					this.collapsedGroups.delete(group.name);
				} else {
					this.collapsedGroups.add(group.name);
				}
				this.renderBody(loaded);
			});

			const groupTrack = rowsContainer.createDiv({ cls: 'btg-group-track' });
			groupTrack.style.height = `${groupHeightPx}px`;
			currentY += groupHeightPx;

			if (isCollapsed) continue;

			for (const item of group.items) {
				const isSelected = this.selectedItemPath === item.path;
				const sideRow = sidebar.createDiv({
					cls: isSelected ? 'btg-sidebar-row is-selected' : 'btg-sidebar-row',
				});
				const openBtn = sideRow.createEl('button', {
					type: 'button',
					cls: 'btg-note-link',
					text: item.title,
					attr: { title: `${item.path} (${item.startDate} to ${item.endDate})` },
				});
				openBtn.addEventListener('click', () => {
					void this.openNoteInTab(item.path);
				});

				if (item.status) {
					sideRow.createSpan({ cls: `btg-status-pill btg-color-${item.colorKey}`, text: item.status });
				}

				const trackRow = rowsContainer.createDiv({
					cls: isSelected ? 'btg-track-row is-selected' : 'btg-track-row',
				});
				trackRow.style.height = `${rowHeightPx}px`;

				const geom = computeBarGeometry(item, windowData);
				const cy = currentY + rowHeightPx / 2;
				itemCoords.set(item.id, { x1: geom.leftPx, x2: geom.leftPx + geom.widthPx, cy });

				const isOverdue = showHighlight && overdueSet.has(item.id);
				const isCritical = showHighlight && critSet.has(item.id);

				if (item.isMilestone && showMilestones) {
					const diamond = trackRow.createEl('button', {
						type: 'button',
						cls: [
							'btg-milestone',
							`btg-color-${item.colorKey}`,
							isOverdue ? 'is-overdue' : '',
							isCritical ? 'is-critical' : '',
							isSelected ? 'is-selected' : '',
						]
							.filter(Boolean)
							.join(' '),
						attr: {
							'data-path': item.path,
							'data-milestone': 'true',
							'aria-label': `${item.title} milestone ${item.endDate}`,
							title: `${item.title} · Milestone ${item.endDate} (click to select)`,
						},
					});
					diamond.style.left = `${geom.centerPx - 8}px`;
					this.attachBarDragAndSelect(diamond, item, windowData.dayWidthPx, loaded, showEditingControls, true);
				} else {
					const bar = trackRow.createEl('button', {
						type: 'button',
						cls: [
							'btg-bar',
							`btg-color-${item.colorKey}`,
							isOverdue ? 'is-overdue' : '',
							isCritical ? 'is-critical' : '',
							isSelected ? 'is-selected' : '',
						]
							.filter(Boolean)
							.join(' '),
						attr: {
							'data-path': item.path,
							title: `${item.title} (${item.startDate} to ${item.endDate}) — click to select or drag to shift`,
						},
					});
					bar.style.left = `${geom.leftPx}px`;
					bar.style.width = `${geom.widthPx}px`;
					bar.createSpan({ cls: 'btg-bar-label', text: item.title });
					this.attachBarDragAndSelect(bar, item, windowData.dayWidthPx, loaded, showEditingControls, false);
				}

				currentY += rowHeightPx;
			}
		}

		// Today vertical marker line
		if (windowData.todayOffsetPx >= 0 && windowData.todayOffsetPx <= windowData.totalWidthPx) {
			const todayLine = rowsContainer.createDiv({
				cls: 'btg-today-marker',
				attr: { title: `Today (${todayIso})` },
			});
			todayLine.style.left = `${windowData.todayOffsetPx}px`;
		}

		// Pro dependency SVG overlay with arrowheads
		if (proActive && settings.showDependencyArrows && analysis.edges.length > 0) {
			const doc = this.contentEl.doc;
			const svg = doc.createElementNS(SVG_NS, 'svg');
			svg.setAttribute('class', 'btg-deps-svg');
			svg.setAttribute('width', String(windowData.totalWidthPx));
			svg.setAttribute('height', String(Math.max(1, currentY)));
			svg.setAttribute('viewBox', `0 0 ${windowData.totalWidthPx} ${Math.max(1, currentY)}`);

			const defs = doc.createElementNS(SVG_NS, 'defs');
			const addMarker = (id: string, cls: string): void => {
				const marker = doc.createElementNS(SVG_NS, 'marker');
				marker.setAttribute('id', id);
				marker.setAttribute('viewBox', '0 0 8 8');
				marker.setAttribute('refX', '7');
				marker.setAttribute('refY', '4');
				marker.setAttribute('markerWidth', '6');
				marker.setAttribute('markerHeight', '6');
				marker.setAttribute('orient', 'auto');
				const poly = doc.createElementNS(SVG_NS, 'polygon');
				poly.setAttribute('points', '0,1 8,4 0,7');
				poly.setAttribute('class', cls);
				marker.appendChild(poly);
				defs.appendChild(marker);
			};
			const normalMarkerId = `${this.svgMarkerPrefix}-arrow-normal`;
			const critMarkerId = `${this.svgMarkerPrefix}-arrow-critical`;
			addMarker(normalMarkerId, 'btg-dep-arrow');
			addMarker(critMarkerId, 'btg-dep-arrow is-critical');
			svg.appendChild(defs);

			for (const edge of analysis.edges) {
				const from = itemCoords.get(edge.fromId);
				const to = itemCoords.get(edge.toId);
				if (!from || !to) continue;
				const midX = (from.x2 + to.x1) / 2;
				const isCritEdge = showHighlight && (edge.violated || critEdgeSet.has(edge.id));
				const path = doc.createElementNS(SVG_NS, 'path');
				path.setAttribute('d', `M ${from.x2} ${from.cy} C ${midX} ${from.cy}, ${midX} ${to.cy}, ${to.x1} ${to.cy}`);
				path.setAttribute('class', isCritEdge ? 'btg-dep-edge is-critical' : 'btg-dep-edge');
				path.setAttribute('marker-end', `url(#${isCritEdge ? critMarkerId : normalMarkerId})`);
				svg.appendChild(path);
			}
			rowsContainer.appendChild(svg);
		}

		body.scrollLeft = prevScrollLeft;
		body.scrollTop = prevScrollTop;
	}

	private attachBarDragAndSelect(
		el: HTMLElement,
		item: TimelineItem,
		dayWidthPx: number,
		loaded: LoadedTimelineData,
		allowEdit: boolean,
		isDiamond: boolean,
	): void {
		let dragged = false;
		el.addEventListener('pointerdown', (downEv: PointerEvent) => {
			if (downEv.button !== 0 || !allowEdit) return;
			const startX = downEv.clientX;
			let deltaDays = 0;
			dragged = false;
			const win = el.doc.defaultView;
			if (!win) return;

			const onMove = (moveEv: PointerEvent): void => {
				const dx = moveEv.clientX - startX;
				if (!dragged && Math.abs(dx) < 6) return;
				dragged = true;
				deltaDays = Math.round(dx / dayWidthPx);
				const snappedPx = deltaDays * dayWidthPx;
				el.style.transform = isDiamond ? `translateX(${snappedPx}px) rotate(45deg)` : `translateX(${snappedPx}px)`;
			};

			const cleanup = (): void => {
				win.removeEventListener('pointermove', onMove);
				win.removeEventListener('pointerup', onUp);
				win.removeEventListener('pointercancel', onCancel);
				if (this.activeDragCleanup === cleanup) {
					this.activeDragCleanup = null;
				}
			};
			this.activeDragCleanup?.();
			this.activeDragCleanup = cleanup;

			const onCancel = (): void => {
				cleanup();
				el.style.transform = isDiamond ? 'rotate(45deg)' : '';
			};

			const onUp = (): void => {
				cleanup();
				el.style.transform = isDiamond ? 'rotate(45deg)' : '';
				if (!dragged || deltaDays === 0) return;
				if (!isPro()) {
					proNotice(DATE_EDIT_PRO_LEAD);
					return;
				}
				void this.plugin.shiftItemDates(item, deltaDays, deltaDays);
			};

			win.addEventListener('pointermove', onMove);
			win.addEventListener('pointerup', onUp);
			win.addEventListener('pointercancel', onCancel);
		});

		el.addEventListener('click', () => {
			if (dragged) {
				dragged = false;
				return;
			}
			this.selectedItemPath = this.selectedItemPath === item.path ? null : item.path;
			this.renderBody(loaded);
		});
	}

	private async openNoteInTab(path: string): Promise<void> {
		const af = this.app.vault.getAbstractFileByPath(path);
		if (af instanceof TFile) {
			const leaf = this.app.workspace.getLeaf('tab');
			await leaf.openFile(af);
		}
	}
}
