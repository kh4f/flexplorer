import { Menu, setIcon, TAbstractFile, TFolder } from 'obsidian'
import { useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { AbstractFileTreeItem } from 'obsidian-typings'

import { populateSortMenu } from '@/ui/menu'
import type Flexplorer from '@/plugin'
import type { BaseItemSettings, FolderSettings, SortOrder } from '@/types'

const roots = new WeakMap<HTMLElement, ReturnType<typeof createRoot>>()

export function mountIndicator(
	item: AbstractFileTreeItem<TAbstractFile>,
	itemSettings: Readonly<BaseItemSettings>,
	isPatternHidden: boolean,
	plugin: Flexplorer,
) {
	const indicatorEl = item.coverEl.querySelector<HTMLElement>('.fp-indicator')
		?? item.coverEl.createDiv({ cls: 'fp-indicator' })

	let root = roots.get(indicatorEl)
	if (!root) {
		root = createRoot(indicatorEl)
		roots.set(indicatorEl, root)
	}
	const folderSettings = item.file instanceof TFolder
		? plugin.orderManager.getFolderSettings(item.file.path)
		: undefined
	root.render(
		<Indicator
			itemSettings={itemSettings}
			folderSettings={folderSettings}
			folderPath={item.file.path}
			plugin={plugin}
		/>,
	)

	const isHidden = Boolean(itemSettings.isHidden) || isPatternHidden
	const isHiddenAsEmpty = plugin.emptyFoldersManager.isHiddenByEmptiness(item.file.path)
	const isPending = isHiddenAsEmpty && !isHidden && plugin.emptyFoldersManager.isPending(item.file.path)

	item.el.toggleClass('fp-hidden', isHidden)
	item.el.toggleClass('fp-empty-hidden', isHiddenAsEmpty && !isPending)
	item.el.toggleClass('fp-empty-pending', isPending)
}

function Indicator({
	itemSettings,
	folderSettings,
	folderPath,
	plugin,
}: {
	itemSettings: Readonly<BaseItemSettings>
	folderSettings?: FolderSettings
	folderPath: string
	plugin: Flexplorer
}) {
	const sortIndicatorProps = folderSettings && plugin.settings.showFolderSortIndicators && {
		sortOrder: plugin.orderManager.resolveSortOrder(folderSettings),
		folderPath,
		plugin,
	}

	return <>
		{sortIndicatorProps ? <SortIndicator {...sortIndicatorProps}/> : null}
		{itemSettings.isPinned ? <PinIndicator/> : null}
	</>
}

function PinIndicator() {
	const ref = useRef<HTMLDivElement>(null)

	useEffect(() => {
		if (ref.current) setIcon(ref.current, 'pin')
	}, [])

	return <div className='pin-indicator' ref={ref}/>
}

function SortIndicator({
	sortOrder,
	folderPath,
	plugin,
}: {
	sortOrder: SortOrder
	folderPath: string
	plugin: Flexplorer
}) {
	const openSortMenu = (event: React.MouseEvent<HTMLButtonElement>) => {
		event.preventDefault()
		event.stopPropagation()
		showSortMenu(event.currentTarget)
	}

	const showSortMenu = (button: HTMLButtonElement) => {
		const { left, bottom } = button.getBoundingClientRect()
		let reopenAfterHide = false
		const menu = populateSortMenu(
			new Menu(),
			plugin,
			folderPath,
			() => reopenAfterHide = true,
		)
		button.addClass('is-open')
		menu.onHide(() => {
			if (reopenAfterHide && button.isConnected) {
				window.requestAnimationFrame(() => showSortMenu(button))
				return
			}
			button.removeClass('is-open')
		})
		menu.showAtPosition({ x: left, y: bottom }, button.ownerDocument)
	}

	const label = getSortOrderTitle(sortOrder)
	return <button
		className='sort-indicator'
		aria-label={`Sort order: ${label}`}
		title={`Sort order: ${label}`}
		onMouseDown={event => event.stopPropagation()}
		onClick={openSortMenu}
	>
		<SortOrderIcon sortOrder={sortOrder}/>
	</button>
}

function SortOrderIcon({ sortOrder }: { sortOrder: SortOrder }) {
	const direction = sortOrder.endsWith('Desc') ? 'desc' : 'asc'
	const directionArrow = direction === 'desc'
		? 'M18 20V3m-3 3 3-3 3 3'
		: 'M18 3v17m-3-3 3 3 3-3'

	if (sortOrder.startsWith('byName')) {
		return <svg viewBox='0 0 24 24' aria-hidden='true'>
			<path d='M9 7.7H4M4 10V5.9c0-1.6 1.1-2.9 2.5-2.9S9 4.3 9 5.9V10M4 14h5l-5 6h5'/>
			<path d={directionArrow}/>
		</svg>
	}
	if (sortOrder.startsWith('byCreatedTime')) {
		return <svg viewBox='0 0 24 24' aria-hidden='true'>
			<path d='M8 22H6a2 2 0 0 1-2-2V8a2 2 0 0 1 .7-1.7
				l3.6-3.6A2.4 2.4 0 0 1 10 2h8a2 2 0 0 1 2 2v3.5M4 8h5a1 1 0 0 0 1-1V2'/>
			<circle cx='16.5' cy='16.5' r='5.5'/>
			<path d='M16.5 13.5v3l2 1'/>
		</svg>
	}
	if (sortOrder.startsWith('byModifiedTime')) {
		return <svg viewBox='0 0 24 24' aria-hidden='true'>
			<path d='m7 17.8-4.4 1.3a.7.7 0 0 1-.9-.9l1.3-4.4a2 2 0 0 1 .5-.8L14.4 2.8a3.3 3.3 0 0 1 4.7 4.7
				l-.3.3'/>
			<circle cx='16.5' cy='16.5' r='5.5'/>
			<path d='M16.5 13.5v3l2 1'/>
		</svg>
	}
	return <svg viewBox='0 0 24 24' aria-hidden='true'>
		<path d='M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z'/>
	</svg>
}

function getSortOrderTitle(sortOrder: SortOrder): string {
	switch (sortOrder) {
		case 'byNameAsc': return 'Name: A to Z'
		case 'byNameDesc': return 'Name: Z to A'
		case 'byCreatedTimeAsc': return 'Created: old to new'
		case 'byCreatedTimeDesc': return 'Created: new to old'
		case 'byModifiedTimeAsc': return 'Modified: old to new'
		case 'byModifiedTimeDesc': return 'Modified: new to old'
		default: return 'Custom'
	}
}

void `css
[data-type='file-explorer'] .tree-item {
	&.fp-hidden,
	&.fp-empty-hidden {
		display: none;
		opacity: .3;

		body.fp-show-hidden & {
			display: revert;
		}
	}

	&.fp-empty-pending {
		opacity: .3;
	}

	.tree-item-self {
		align-items: center;

		.fp-indicator {
			display: flex;
			align-items: center;
			gap: 4px;
			margin-left: 4px;
			order: 1;

			.pin-indicator {
				height: var(--icon-s);
				width: var(--icon-s);
				padding-top: 0.5px;
				opacity: .3;

				svg {
					margin-bottom: -2px;
					transform: rotate(45deg);
					--icon-size: 14px;
					--icon-stroke: var(--icon-s-stroke-width);
				}
			}

			.sort-indicator {
				display: flex;
				align-items: center;
				justify-content: center;
				width: var(--icon-s);
				height: var(--icon-s);
				padding: 0;
				border: 0;
				background: none;
				box-shadow: none;
				color: var(--icon-color);
				opacity: 0;
				cursor: pointer;
				transition: opacity 0.2s ease;

				svg {
					width: 14px;
					height: 14px;
					fill: none;
					stroke: currentColor;
					stroke-width: 1.5;
					stroke-linecap: round;
					stroke-linejoin: round;
				}

			}
		}

		&:hover .sort-indicator {
			opacity: 0.7;
		}

		.sort-indicator:focus-visible {
			opacity: 1;
		}

		& .sort-indicator.is-open {
			opacity: 0.7;
		}

		&:has(.pin-indicator, .sort-indicator) {
			.tree-item-inner {
				flex-grow: 1;
				min-width: 0;
			}
		}
	}
}
`