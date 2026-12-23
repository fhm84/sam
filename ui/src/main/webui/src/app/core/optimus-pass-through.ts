import type { BaseComponent } from '@openng/optimus-ui/basecomponent';
import type { Chip } from '@openng/optimus-ui/chip';
import type { GlobalPassThrough } from '@openng/optimus-ui/config';
import type { Panel } from '@openng/optimus-ui/panel';
import type { ButtonPassThrough } from '@openng/optimus-ui/types/button';
import type { ChipPassThrough } from '@openng/optimus-ui/types/chip';
import type { TabPassThrough } from '@openng/optimus-ui/types/tabs';

import { TranslationService } from './translation.service';

/** The app's translations, reached from the Optimus component that asks for its attributes. */
const i18n = (instance: unknown) => (instance as BaseComponent).injector.get(TranslationService);

/** Names an icon-only close button. */
const closeButton: ButtonPassThrough = ({ instance }) => ({
  root: { 'aria-label': i18n(instance).t('optimus.aria.close') },
});

/**
 * Optimus puts the title and the open state of a foldable panel on a wrapper with `role="button"`.
 * The button inside, which gets the focus, has neither: give it both, and make the wrapper plain.
 */
const panelToggle: ButtonPassThrough = ({ instance }) => {
  const panel = instance as Panel;
  return {
    host: { role: null },
    root: {
      'aria-label': panel._header,
      'aria-expanded': !panel.collapsed,
      'aria-controls': `${panel.id}_content`,
    },
  };
};

/** Names the "x" of an entry in a field with several values after that entry. */
const chip: ChipPassThrough = ({ instance }) => ({
  removeIcon: { 'aria-label': i18n(instance).t('aria.removeEntry', { entry: (instance as Chip).label ?? '' }) },
});

/**
 * A tab stops every key it gets, so Escape wouldn't close the dialog or drawer around it: send
 * Escape on from the tab's parent.
 */
const tab: TabPassThrough = {
  root: {
    onKeydown: (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const { key, code, keyCode, which } = event; // p-drawer looks at `which`
      const parent = (event.currentTarget as HTMLElement).parentElement;
      parent?.dispatchEvent(
        new KeyboardEvent('keydown', { key, code, keyCode, which, bubbles: true, cancelable: true }),
      );
    },
  },
};

/**
 * Attributes and listeners for elements inside Optimus components, app-wide. By themselves dialogs and drawers
 * name their close button only if each one sets an input, and `p-confirmdialog` not even then.
 */
export const passThrough: GlobalPassThrough = {
  dialog: { pcCloseButton: closeButton }, // p-confirmdialog too: it is a p-dialog inside
  drawer: { pcCloseButton: closeButton },
  panel: { pcToggleButton: panelToggle },
  chip,
  tab,
};
