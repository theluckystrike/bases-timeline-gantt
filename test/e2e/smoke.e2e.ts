import { browser, expect } from '@wdio/globals';
import { lastNotice, pluginId, reloadPlugin } from './load';
import type BasesTimelineGanttPlugin from '../../src/main';

describe(`${pluginId} smoke test`, function () {
	it('is enabled and reloads with no console errors', async function () {
		const state = await reloadPlugin(pluginId);
		expect(state).toEqual({ enabled: true, reloaded: true, errors: [] });
	});

	it('opens the real Settings tab and renders ProValueCard with /pro/go attribution link', async function () {
		const settingsState = await browser.executeObsidian(async ({ app }, id) => {
			const p = (app as unknown as { plugins: { plugins: Record<string, BasesTimelineGanttPlugin> } })
				.plugins.plugins[id]!;
			p.pro?.signOut();
			const setting = (
				app as unknown as {
					setting: {
						open(): void;
						openTabById(tabId: string): void;
						close(): void;
					};
				}
			).setting;
			setting.open();
			setting.openTabById(id);
			await new Promise((r) => setTimeout(r, 350));

			const modal = activeDocument.querySelector('.modal.mod-settings');
			const cardHeadline =
				modal?.querySelector('.pf-pro-value-card-headline')?.textContent?.trim() ?? '';
			const cardHref =
				modal?.querySelector<HTMLAnchorElement>('.pf-pro-value-card-cta')?.getAttribute('href') ?? '';
			const text = modal?.textContent ?? '';
			setting.close();
			return { cardHeadline, cardHref, hasZoomSetting: text.includes('Default zoom level') };
		}, pluginId);

		expect(settingsState.hasZoomSetting).toBe(true);
		expect(settingsState.cardHeadline).toContain('170+ NoteMods plugins');
		expect(settingsState.cardHref).toBe(`https://notemods.com/pro/go?p=${pluginId}&s=settings`);
	});

	it('opens Bases Timeline & Gantt view, switches zoom levels, renders groups, Today marker, and opens notes in a new tab', async function () {
		await browser.executeObsidianCommand(`${pluginId}:open-timeline-view`);

		await browser.waitUntil(
			async () =>
				await browser.execute(
					() => activeDocument.querySelectorAll('.btg-view .btg-bar').length >= 3,
				),
			{ timeout: 8000, timeoutMsg: 'Timeline view did not render project bars' },
		);

		const freeState = await browser.execute(() => {
			const groups = Array.from(activeDocument.querySelectorAll('.btg-group-header')).map(
				(el) => el.textContent ?? '',
			);
			const bars = activeDocument.querySelectorAll('.btg-bar').length;
			const todayMarker = Boolean(activeDocument.querySelector('.btg-today-marker'));
			const toolbarHref =
				activeDocument
					.querySelector<HTMLAnchorElement>('.btg-toolbar a.pf-pro-value-card-cta')
					?.getAttribute('href') ?? '';
			return { groups, bars, todayMarker, toolbarHref };
		});

		expect(freeState.bars).toBeGreaterThanOrEqual(3);
		expect(freeState.todayMarker).toBe(true);
		expect(freeState.groups.some((g) => g.includes('Platform'))).toBe(true);
		expect(freeState.groups.some((g) => g.includes('Release'))).toBe(true);
		expect(freeState.toolbarHref).toBe(`https://notemods.com/pro/go?p=${pluginId}&s=view-toolbar`);

		// Switch zoom to Week and Quarter
		await browser.execute(() => {
			activeDocument.querySelector<HTMLButtonElement>('.btg-zoom-btn[data-zoom="week"]')?.click();
		});
		await browser.waitUntil(
			async () =>
				await browser.execute(() =>
					Boolean(activeDocument.querySelector('.btg-zoom-btn[data-zoom="week"].is-active')),
				),
			{ timeout: 5000 },
		);

		await browser.execute(() => {
			activeDocument.querySelector<HTMLButtonElement>('.btg-zoom-btn[data-zoom="quarter"]')?.click();
		});
		await browser.waitUntil(
			async () =>
				await browser.execute(() =>
					Boolean(activeDocument.querySelector('.btg-zoom-btn[data-zoom="quarter"].is-active')),
				),
			{ timeout: 5000 },
		);

		// Verify typing in search filter keeps focus and filters rows without destroying the input
		const filterState = await browser.execute(() => {
			const input = activeDocument.querySelector<HTMLInputElement>('.btg-search-input');
			if (!input) return { focused: false, filteredBars: 0 };
			input.focus();
			input.value = 'API';
			input.dispatchEvent(new Event('input', { bubbles: true }));
			const focused = activeDocument.activeElement === input;
			const filteredBars = activeDocument.querySelectorAll('.btg-bar').length;
			input.value = '';
			input.dispatchEvent(new Event('input', { bubbles: true }));
			return { focused, filteredBars };
		});
		expect(filterState).toEqual({ focused: true, filteredBars: 1 });

		// Click a bar to reveal the touch-friendly selected-item schedule bar
		const selectedBarVisible = await browser.execute(() => {
			activeDocument.querySelector<HTMLButtonElement>('.btg-bar')?.click();
			const visible = Boolean(activeDocument.querySelector('.btg-selected-bar'));
			activeDocument.querySelector<HTMLButtonElement>('.btg-bar')?.click();
			return visible;
		});
		expect(selectedBarVisible).toBe(true);

		// Click first note link to open note in a separate tab
		await browser.execute(() => {
			activeDocument.querySelector<HTMLButtonElement>('.btg-note-link')?.click();
		});
		await browser.waitUntil(
			async () =>
				await browser.executeObsidian(({ app }) => Boolean(app.workspace.getActiveFile()?.path.endsWith('.md'))),
			{ timeout: 5000, timeoutMsg: 'Clicking a timeline note did not open it in a tab' },
		);
	});

	it('opens What Pro adds modal and runs all interactive demos without errors', async function () {
		await browser.executeObsidianCommand(`${pluginId}:what-pro-adds`);

		await browser.waitUntil(
			async () =>
				await browser.execute(() =>
					Array.from(activeDocument.querySelectorAll('.modal-title')).some((el) =>
						Boolean(el.textContent?.includes('What Pro adds')),
					),
				),
			{ timeout: 6000, timeoutMsg: 'What Pro adds modal did not open' },
		);

		const result = await browser.execute(() => {
			const modal = Array.from(activeDocument.querySelectorAll<HTMLElement>('.modal')).find((m) =>
				Boolean(m.querySelector('.modal-title')?.textContent?.includes('What Pro adds')),
			);
			const tryBtns = Array.from(modal?.querySelectorAll<HTMLButtonElement>('button') ?? []).filter(
				(b) => b.textContent?.trim() === 'Try it',
			);
			for (const btn of tryBtns) btn.click();
			const bodyText = modal?.querySelector('.modal-content')?.textContent ?? '';
			modal?.querySelector<HTMLElement>('.modal-close-button')?.click();
			return { demoCount: tryBtns.length, bodyText };
		});

		expect(result.demoCount).toBe(4);
		expect(result.bodyText).toContain('CRLF preserved');
		expect(result.bodyText).toContain('Critical path:');
		expect(result.bodyText).toContain('Diamond milestone marker');
		expect(result.bodyText).toContain('```mermaid');
	});

	it('with Pro active, renders dependency arrows, milestones, shifts YAML dates with Undo, and exports Mermaid and SVG', async function () {
		const proResult = await browser.executeObsidian(async ({ app }, id) => {
			const p = (app as unknown as { plugins: { plugins: Record<string, BasesTimelineGanttPlugin> } })
				.plugins.plugins[id]!;
			const manager = p.pro as unknown as {
				opts: { http: unknown };
				refreshNow(): Promise<unknown>;
				isPro(): boolean;
			};
			manager.opts.http = async () => ({
				status: 200,
				json: {
					data: {
						viewer: { login: 'e2e-sponsor' },
						user: {
							sponsorshipForViewerAsSponsor: {
								isActive: true,
								isOneTimePayment: false,
								tier: { name: '$5 a month', monthlyPriceInCents: 500 },
							},
						},
					},
				},
			});
			app.secretStorage.setSecret(`${id}-github-token`, `gho_${'0'.repeat(36)}`);
			await manager.refreshNow();

			const view = await p.openTimelineView('base:Projects/Roadmap.base');
			await view?.render();
			await new Promise((r) => setTimeout(r, 350));

			const hasDepsSvg = Boolean(activeDocument.querySelector('.btg-deps-svg path.btg-dep-edge'));
			const hasMilestone = Boolean(activeDocument.querySelector('.btg-milestone[data-milestone="true"]'));

			const apiFile = app.vault.getAbstractFileByPath('Projects/API Migration.md');
			const beforeContent = apiFile ? await app.vault.read(apiFile as never) : '';

			const loaded = await p.collectTimelineItems('base:Projects/Roadmap.base');
			const apiItem = loaded.items.find((i) => i.title === 'API Migration');
			const shifted = apiItem ? await p.shiftItemDates(apiItem, 2, 2) : false;
			const afterShift = apiFile ? await app.vault.read(apiFile as never) : '';

			const undone = await p.undoLastDateEdit();
			const afterUndo = apiFile ? await app.vault.read(apiFile as never) : '';

			const mermaidPath = await p.exportCurrentTimeline('mermaid', 'base:Projects/Roadmap.base', 'month');
			const svgPath = await p.exportCurrentTimeline('svg', 'base:Projects/Roadmap.base', 'month');
			const mermaidOut = mermaidPath
				? await app.vault.read(app.vault.getAbstractFileByPath(mermaidPath) as never)
				: '';
			const svgOut = svgPath
				? await app.vault.read(app.vault.getAbstractFileByPath(svgPath) as never)
				: '';

			p.pro?.signOut();
			p.refreshViews();

			return {
				isPro: true,
				hasDepsSvg,
				hasMilestone,
				shifted,
				commentPreserved: afterShift.includes('# anchor start') && afterShift.includes('2026-11-26'),
				undone,
				undoRestoredExact: afterUndo === beforeContent,
				mermaidOk: mermaidOut.includes('```mermaid') && mermaidOut.includes('gantt'),
				svgOk: svgOut.startsWith('<svg ') && svgOut.includes('</svg>'),
			};
		}, pluginId);

		expect(proResult).toEqual({
			isPro: true,
			hasDepsSvg: true,
			hasMilestone: true,
			shifted: true,
			commentPreserved: true,
			undone: true,
			undoRestoredExact: true,
			mermaidOk: true,
			svgOk: true,
		});

		const noticeText = await lastNotice();
		expect(typeof noticeText).toBe('string');
	});
});
