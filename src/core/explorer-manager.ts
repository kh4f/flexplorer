import type { FileExplorerView } from 'obsidian-typings'

import { mountIndicator } from '@/ui/indicator'
import { initLog } from '@/utils'
import type Flexplorer from '@/plugin'

export class ExplorerManager {
	private readonly log = initLog('EXPLORER MANAGER', '#FF3B55')
	private readonly attachedEls = new Map<FileExplorerView, HTMLElement>()
	private onMount: ((view: FileExplorerView, el: HTMLElement, first: boolean) => void) | null = null
	private readonly pollIntervalMs = 500
	private pollInterval = 0

	constructor(private readonly plugin: Flexplorer) {}

	/**
	 * View-based mount detection: resolves the explorer through `getLeavesOfType()` instead of
	 * watching the DOM, so it is immune to class renames, one-batch subtree inserts (which expose
	 * only the top node in `addedNodes`, e.g. the mobile drawer), and pop-out documents.
	 * `first` is true for a view's initial mount, false when its DOM was rebuilt.
	 */
	observeViewMount(onMount: (view: FileExplorerView, el: HTMLElement, first: boolean) => void): void {
		this.onMount = onMount
		this.syncMounts()
		this.plugin.registerEvent(this.plugin.app.workspace.on('layout-change', () => this.syncMounts()))

		if (!this.attachedEls.size) {
			// the drawer may mount lazily (e.g. closed on mobile) without firing `layout-change`,
			// so poll until the first view is found and hand over to the event afterwards
			this.pollInterval = window.setInterval(() => {
				this.syncMounts()
				if (this.attachedEls.size) {
					window.clearInterval(this.pollInterval)
					this.pollInterval = 0
					this.log('Explorer mounted, polling stopped')
				}
			}, this.pollIntervalMs)
			this.plugin.registerInterval(this.pollInterval)
		}
	}

	private syncMounts(): void {
		for (const leaf of this.plugin.app.workspace.getLeavesOfType('file-explorer')) {
			const view = leaf.view as FileExplorerView

			const el = view.navFileContainerEl as HTMLDivElement | undefined
			if (!el) {
				this.log('Explorer view found but its content is not built yet, waiting')
				continue
			}

			if (this.attachedEls.get(view) === el) continue
			const first = !this.attachedEls.has(view)
			this.attachedEls.set(view, el)
			this.log('Explorer mounted:', el)
			this.onMount?.(view, el, first)
		}
	}

	syncIndicators(): void {
		Object.values(this.plugin.getExplorerView().fileItems)
			.forEach(item => mountIndicator(
				item,
				this.plugin.orderManager.getItemSettings(item.file.path),
				this.plugin.hideManager.isHidden(item.file.path),
				this.plugin,
			))
		this.log('Indicators synced')
	}

	disconnectObservers(): void {
		if (this.pollInterval) {
			window.clearInterval(this.pollInterval)
			this.pollInterval = 0
		}
		// the `layout-change` listener is unregistered automatically via `registerEvent`
		this.attachedEls.clear()
		this.log('Mount watchers cleared')
	}
}