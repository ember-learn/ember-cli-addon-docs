import { module, test } from 'qunit';
import { setupRenderingTest } from 'ember-qunit';
import { render, click, settled, waitUntil } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

// A backdrop click targets the <dialog> element, at a point outside its box.
function onBackdrop(selector) {
  let { left, top } = document.querySelector(selector).getBoundingClientRect();

  return { clientX: left, clientY: top - 5 };
}

module('Integration | Modifier | docs-dialog', function (hooks) {
  setupRenderingTest(hooks);

  hooks.beforeEach(function () {
    this.set('onClose', () => {});
    this.set('isOpen', true);
  });

  test('it opens the dialog as a modal and focuses it', async function (assert) {
    await render(hbs`
      {{#if this.isOpen}}
        <dialog tabindex="-1" data-dialog {{docs-dialog onClose=this.onClose}}>
          <button type="button" data-inside>Inside</button>
        </dialog>
      {{/if}}
    `);

    let dialog = document.querySelector('[data-dialog]');
    assert.true(dialog.open, 'the dialog is open');
    assert.ok(dialog.matches(':modal'), 'the dialog is modal');
    assert.strictEqual(document.activeElement, dialog, 'the dialog has focus');

    this.set('isOpen', false);
    assert.dom('[data-dialog]').doesNotExist();
  });

  test('it returns focus to the previously focused element when it stops being rendered', async function (assert) {
    this.set('isOpen', false);

    await render(hbs`
      <button type="button" data-opener>Open</button>
      {{#if this.isOpen}}
        <dialog tabindex="-1" data-dialog {{docs-dialog onClose=this.onClose}}>
          <button type="button" data-inside>Inside</button>
        </dialog>
      {{/if}}
    `);

    let opener = document.querySelector('[data-opener]');
    opener.focus();

    this.set('isOpen', true);
    await settled();
    assert.strictEqual(
      document.activeElement,
      document.querySelector('[data-dialog]'),
      'the dialog has focus while it is open',
    );

    // The dialog is still open here: nothing called dialog.close()
    this.set('isOpen', false);
    await settled();
    assert.strictEqual(
      document.activeElement,
      opener,
      'focus is back on the element that had it',
    );
  });

  test('it calls onClose when the dialog closes natively', async function (assert) {
    let closes = 0;
    this.set('onClose', () => closes++);

    await render(hbs`
      <dialog tabindex="-1" data-dialog {{docs-dialog onClose=this.onClose}}>
        <button type="button" data-inside>Inside</button>
      </dialog>
    `);

    document.querySelector('[data-dialog]').close();
    await waitUntil(() => closes === 1);
    assert.strictEqual(closes, 1, 'onClose was called once');
  });

  test('it calls onClose for a backdrop click but not for a click inside', async function (assert) {
    let closes = 0;
    this.set('onClose', () => closes++);

    await render(hbs`
      <dialog tabindex="-1" data-dialog {{docs-dialog onClose=this.onClose}}>
        <button type="button" data-inside>Inside</button>
      </dialog>
    `);

    await click('[data-inside]');
    assert.strictEqual(closes, 0, 'a click inside does not close');

    // The dialog is the target of a click on its own padding too. Without
    // coordinates, click() dispatches just inside the element's top left.
    await click('[data-dialog]');
    assert.strictEqual(closes, 0, 'a click on the dialog box does not close');

    await click('[data-dialog]', onBackdrop('[data-dialog]'));
    assert.strictEqual(closes, 1, 'a backdrop click closes');
  });

  test('it swaps the onClose callback without reopening the dialog', async function (assert) {
    let firstCloses = 0;
    let secondCloses = 0;
    this.set('onClose', () => firstCloses++);

    await render(hbs`
      <dialog tabindex="-1" data-dialog {{docs-dialog onClose=this.onClose}}>
        <button type="button" data-inside>Inside</button>
      </dialog>
    `);

    let dialog = document.querySelector('[data-dialog]');
    let showModalCalls = 0;
    let originalShowModal = dialog.showModal;
    dialog.showModal = function () {
      showModalCalls++;
      return originalShowModal.call(this);
    };

    this.set('onClose', () => secondCloses++);
    await settled();
    await click('[data-dialog]', onBackdrop('[data-dialog]'));

    assert.strictEqual(showModalCalls, 0, 'showModal was not called again');
    assert.true(dialog.open, 'the dialog stayed open');
    assert.strictEqual(firstCloses, 0, 'the old callback was detached');
    assert.strictEqual(secondCloses, 1, 'the new callback is used');
  });
});
