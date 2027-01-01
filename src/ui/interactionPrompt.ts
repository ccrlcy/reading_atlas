import type { CharacterPromptInfo } from '../character/CharacterController';

export class InteractionPromptUI {
  readonly el: HTMLButtonElement;

  constructor(parent: HTMLElement, onInteract: () => void) {
    this.el = document.createElement('button');
    this.el.type = 'button';
    this.el.className = 'prompt-chip pl-prompt-chip';
    this.el.id = 'pl-prompt-chip';
    this.el.hidden = true;
    this.el.innerHTML = `
      <span class="prompt-chip__key" data-pl-prompt-key>E</span>
      <span class="prompt-chip__label" data-pl-prompt-label></span>
    `;
    this.el.addEventListener('click', onInteract);
    parent.appendChild(this.el);
  }

  setPrompt(prompt: CharacterPromptInfo | null, isTouch: boolean): void {
    if (!prompt) {
      this.el.hidden = true;
      return;
    }
    const keyEl = this.el.querySelector<HTMLElement>('[data-pl-prompt-key]');
    const labelEl = this.el.querySelector<HTMLElement>('[data-pl-prompt-label]');
    if (keyEl) keyEl.textContent = isTouch ? 'TAP' : 'E';
    if (labelEl) labelEl.textContent = prompt.labelKo;
    this.el.hidden = false;
  }

  dispose(): void {
    this.el.remove();
  }
}
