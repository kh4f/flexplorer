import { TAbstractFile, TFolder } from 'obsidian'
import type { AbstractFileTreeItem } from 'obsidian-typings'

import { initLog } from '@/utils'
import type Flexplorer from '@/plugin'

const PENDING_TTL_MS = 10_000
const FOCUS_OUT_DELAY_MS = 300

export class EmptyFoldersManager {
	private readonly log = initLog('EMPTY FOLDERS MANAGER', '#4dd0e1')
	private readonly emptinessCache = new Map<string, boolean>()
	// freshly created folders stay dimmed and visible until the user finishes naming them
	private readonly pending = new Set<string>()
	private readonly pendingTimers = new Map<string, number>()
	private focusOutTimer = 0

	constructor(private readonly plugin: Flexplorer) {}

	observeFocus(): void {
		this.plugin.registerDomEvent(document, 'focusout', () => {
			if (!this.pending.size) return
			if (this.focusOutTimer) window.clearTimeout(this.focusOutTimer)
			this.focusOutTimer = window.setTimeout(() => {
				this.focusOutTimer = 0
				this.resolvePending([...this.pending])
			}, FOCUS_OUT_DELAY_MS)
		})
	}

	isHiddenByEmptiness(path: string): boolean {
		if (!this.plugin.settings.hideEmptyFolders || path === '/') return false
		const folder = this.plugin.app.vault.getFolderByPath(path)
		return folder !== null && this.isEmptyFolder(folder)
	}

	isPending(path: string): boolean {
		return this.pending.has(path)
	}

	handleCreate(item: TAbstractFile): void {
		this.invalidateSubtree(item.path)
		this.invalidateAncestors(item.path)
		this.clearNonEmptyPendingAncestors(item.path)

		if (item instanceof TFolder && this.plugin.settings.hideEmptyFolders) {
			this.markPending(item.path)
		}
	}

	handleDelete(item: TAbstractFile): void {
		this.invalidateSubtree(item.path)
		this.invalidateAncestors(item.path)
		this.clearPendingSubtree(item.path)
	}

	handleRename(item: TAbstractFile, oldPath: string): void {
		this.invalidateSubtree(oldPath)
		this.invalidateAncestors(oldPath)
		this.invalidateAncestors(item.path)
		this.transferPendingSubtree(oldPath, item.path)
	}

	destroy(): void {
		if (this.focusOutTimer) {
			window.clearTimeout(this.focusOutTimer)
			this.focusOutTimer = 0
		}
		for (const timer of this.pendingTimers.values()) window.clearTimeout(timer)
		this.pendingTimers.clear()
		this.pending.clear()
		this.emptinessCache.clear()
	}

	private isEmptyFolder(folder: TFolder): boolean {
		const cached = this.emptinessCache.get(folder.path)
		if (cached !== undefined) return cached

		// a folder is empty only when it has neither files nor non-empty subfolders
		const isEmpty = folder.children.every(child =>
			child instanceof TFolder && this.isEmptyFolder(child))
		this.emptinessCache.set(folder.path, isEmpty)
		return isEmpty
	}

	private invalidateSubtree(path: string): void {
		this.emptinessCache.delete(path)
		const prefix = `${path}/`
		for (const cachedPath of this.emptinessCache.keys()) {
			if (cachedPath.startsWith(prefix)) this.emptinessCache.delete(cachedPath)
		}
	}

	private invalidateAncestors(path: string): void {
		let parent = this.plugin.orderManager.getParentPath(path)
		while (parent !== '/') {
			this.emptinessCache.delete(parent)
			parent = this.plugin.orderManager.getParentPath(parent)
		}
	}

	private clearNonEmptyPendingAncestors(path: string): void {
		let current = this.plugin.orderManager.getParentPath(path)
		while (current !== '/') {
			if (this.pending.has(current)) {
				const folder = this.plugin.app.vault.getFolderByPath(current)
				if (!folder || !this.isEmptyFolder(folder)) this.clearPending(current)
			}
			current = this.plugin.orderManager.getParentPath(current)
		}
	}

	private markPending(path: string): void {
		this.clearPending(path)
		this.log(`Keeping newly created folder '${path}' visible until naming finishes`)
		this.pending.add(path)
		this.armPendingTimer(path)
	}

	private armPendingTimer(path: string): void {
		const existingTimer = this.pendingTimers.get(path)
		if (existingTimer !== undefined) window.clearTimeout(existingTimer)

		const timer = window.setTimeout(() => {
			this.pendingTimers.delete(path)
			this.resolvePending([path])
		}, PENDING_TTL_MS)
		this.pendingTimers.set(path, timer)
	}

	private resolvePending(paths: string[]): void {
		let changed = false
		for (const path of paths) {
			if (!this.pending.has(path) || this.isPathFocused(path)) continue
			this.clearPending(path)
			changed = true
		}
		if (changed && this.plugin.settings.hideEmptyFolders) {
			this.log('Pending folders resolved, resyncing explorer')
			this.plugin.explorerManager.syncIndicators()
		}
	}

	private isPathFocused(path: string): boolean {
		const activeEl = document.activeElement
		if (!activeEl) return false
		const view = this.plugin.getExplorerView()
		const item = view.fileItems[path] as AbstractFileTreeItem<TAbstractFile> | undefined
		return item?.el.contains(activeEl) ?? false
	}

	private clearPending(path: string): void {
		if (!this.pending.delete(path)) return
		const timer = this.pendingTimers.get(path)
		if (timer !== undefined) {
			window.clearTimeout(timer)
			this.pendingTimers.delete(path)
		}
	}

	private clearPendingSubtree(path: string): void {
		const prefix = `${path}/`
		for (const pendingPath of [...this.pending]) {
			if (pendingPath === path || pendingPath.startsWith(prefix)) this.clearPending(pendingPath)
		}
	}

	private transferPendingSubtree(oldPath: string, newPath: string): void {
		const prefix = `${oldPath}/`
		for (const pendingPath of [...this.pending]) {
			if (pendingPath !== oldPath && !pendingPath.startsWith(prefix)) continue

			const newPendingPath = newPath + pendingPath.slice(oldPath.length)
			this.clearPending(pendingPath)
			this.pending.add(newPendingPath)
			this.armPendingTimer(newPendingPath)
		}
	}
}