import { App, Modal, Setting } from 'obsidian'

interface ConfirmModalCheckbox {
	label: string
	defaultChecked?: boolean
}

export class ConfirmModal extends Modal {
	constructor(
		app: App,
		private readonly onSubmit: (isConfirmed: boolean, checkboxValues: boolean[]) => void,
		message: string,
		checkboxes: ConfirmModalCheckbox[] = [],
	) {
		super(app)

		this.setTitle('Flexplorer')
		this.setContent(message)

		const checkboxValues = checkboxes.map(checkbox => checkbox.defaultChecked ?? false)
		checkboxes.forEach((checkboxOption, index) => {
			const checkboxLabel = this.contentEl.createEl('label', { cls: 'fp-modal-checkbox' })

			const checkbox = checkboxLabel.createEl('input', {
				attr: { type: 'checkbox' },
			})
			checkbox.checked = checkboxValues[index]
			checkbox.addEventListener('change', () => checkboxValues[index] = checkbox.checked)

			checkboxLabel.createSpan({ text: checkboxOption.label })
		})

		new Setting(this.contentEl)
			.setClass('fp-modal-buttons')
			.addButton(btn => btn
				.setButtonText('Yes')
				.setCta()
				.onClick(() => {
					this.onSubmit(true, checkboxValues)
					this.close()
				}),
			).addButton(btn => btn
				.setButtonText('No')
				.onClick(() => {
					this.onSubmit(false, checkboxValues)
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

.modal:not(.mod-settings) .setting-item.fp-modal-buttons:not(.setting-item-heading) {
	border-top: none;
}
`