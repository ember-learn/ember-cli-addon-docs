import Modifier from 'ember-modifier';
import { registerDestructor } from '@ember/destroyable';

/**
  Opens a native `<dialog>` as a modal for as long as it is rendered.

  ```hbs
  <dialog closedby="any" tabindex="-1" {{docs-dialog onClose=this.hide}}>
    ...
  </dialog>
  ```

  On insert the dialog is shown with `showModal()` and focused, so the page
  behind it is inert and screen readers announce it. `onClose` is called when
  the dialog closes natively (Escape, `closedby="any"`, a form with
  `method="dialog"`, or `dialog.close()`) and when the backdrop is clicked in
  browsers that do not support `closedby`; the caller is expected to stop
  rendering the dialog in response.

  Focus goes back to the element that had it before the dialog opened,
  whichever way the dialog goes away.

  @class DocsDialogModifier
  @private
*/
export default class DocsDialogModifier extends Modifier {
  _removeListeners = null;
  _previouslyFocused = null;

  constructor(owner, args) {
    super(owner, args);
    registerDestructor(this, () => {
      this._removeListeners?.();
      this._restoreFocus();
    });
  }

  // The browser only hands focus back in `dialog.close()`. When the caller
  // stops rendering a dialog that is still open (the close button does), the
  // focused element is removed with it and focus falls back to <body>.
  _restoreFocus() {
    let previouslyFocused = this._previouslyFocused;
    this._previouslyFocused = null;

    let { activeElement } = document;
    let focusWasLost = !activeElement || activeElement === document.body;

    if (focusWasLost && previouslyFocused?.isConnected) {
      previouslyFocused.focus({ preventScroll: true });
    }
  }

  modify(dialog, positional, { onClose }) {
    if (!dialog.open) {
      this._previouslyFocused = document.activeElement;
      dialog.showModal();
      dialog.focus();
    }

    this._removeListeners?.();
    this._removeListeners = null;

    if (!onClose) {
      return;
    }

    let handleClose = () => onClose();
    // A click on the ::backdrop has the <dialog> element itself as its target,
    // but so does a click on any part of the dialog box that no child covers
    // (its padding, or a child's margin), so the coordinates decide.
    let handleClick = (event) => {
      if (event.target === dialog && isOutside(dialog, event)) {
        onClose();
      }
    };

    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('click', handleClick);
    this._removeListeners = () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('click', handleClick);
    };
  }
}

function isOutside(element, { clientX, clientY }) {
  let { top, right, bottom, left } = element.getBoundingClientRect();

  return clientX < left || clientX > right || clientY < top || clientY > bottom;
}
