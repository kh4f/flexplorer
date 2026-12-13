import { App, Modal, Setting } from 'obsidian'

interface ConfirmModalCheckbox {
	label: string
	defaultChecked?: boolean
}

interface ConfirmModalDropdown {
	label?: string
	options: [string, string][]
	defaultValue: string
	checkbox?: {
		defaultChecked?: boolean
	}
}

export class ConfirmModal extends Modal {
	constructor(
		app: App,
		title: string,
		private readonly onSubmit: (
			isConfirmed: boolean,
			checkboxValues: boolean[],
			dropdownValue?: string,
		) => void,
		message: string,
		checkboxes: ConfirmModalCheckbox[] = [],
		dropdown?: ConfirmModalDropdown,
	) {
		super(app)

		this.setTitle(title)
		this.setContent(message)

		const checkboxValues = [
			...(dropdown?.checkbox ? [dropdown.checkbox.defaultChecked ?? false] : []),
			...checkboxes.map(checkbox => checkbox.defaultChecked ?? false),
		]

		let dropdownValue = dropdown?.defaultValue
		if (dropdown) {
			const dropdownLabel = this.contentEl.createDiv({
				cls: `fp-modal-dropdown${dropdown.label ? '' : ' fp-modal-dropdown-no-label'}`,
			})
			if (dropdown.label) dropdownLabel.createSpan({ text: dropdown.label })
			if (dropdown.checkbox) {
				const checkbox = dropdownLabel.createEl('input', {
					attr: { 'type': 'checkbox', 'aria-label': 'Apply sort order' },
				})
				checkbox.checked = checkboxValues[0]
				checkbox.addEventListener('change', () => checkboxValues[0] = checkbox.checked)
			}
			const select = dropdownLabel.createEl('select')
			dropdown.options.forEach(([label, value]) => {
				select.createEl('option', { text: label, attr: { value } })
			})
			select.value = dropdown.defaultValue
			select.addEventListener('change', () => dropdownValue = select.value)
		}

		checkboxes.forEach((checkboxOption, index) => {
			const checkboxLabel = this.contentEl.createEl('label', { cls: 'fp-modal-checkbox' })

			const checkbox = checkboxLabel.createEl('input', {
				attr: { type: 'checkbox' },
			})
			const checkboxIndex = index + (dropdown?.checkbox ? 1 : 0)
			checkbox.checked = checkboxValues[checkboxIndex]
			checkbox.addEventListener('change', () => checkboxValues[checkboxIndex] = checkbox.checked)

			checkboxLabel.createSpan({ text: checkboxOption.label })
		})

		new Setting(this.contentEl)
			.setClass('fp-modal-buttons')
			.addButton(btn => btn
				.setButtonText('Yes')
				.setCta()
				.onClick(() => {
					this.onSubmit(true, checkboxValues, dropdownValue)
					this.close()
				}),
			).addButton(btn => btn
				.setButtonText('No')
				.onClick(() => {
					this.onSubmit(false, checkboxValues, dropdownValue)
					this.close()
				}),
			)
	}
}

void `css
.fp-modal-checkbox {
	display: flex;
	align-items: center;
	gap: var(--size-4-1);
	margin: var(--size-4-3) 0;
	cursor: pointer;
}

.fp-modal-dropdown {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--size-4-1);
	margin: var(--size-4-3) 0;

	& select {
		max-width: 65%;
	}
}

.fp-modal-dropdown-no-label {
	justify-content: flex-start;
}

.modal:not(.mod-settings) .setting-item.fp-modal-buttons:not(.setting-item-heading) {
	border-top: none;
}
`