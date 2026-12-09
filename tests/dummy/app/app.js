import Application from '@ember/application';
import Resolver from 'ember-resolver';
import loadInitializers from 'ember-load-initializers';
import config from 'dummy/config/environment';
import { registerWarnHandler } from '@ember/debug';

// BEGIN-SNIPPET sample-snippet.js
export default class App extends Application {
  modulePrefix = config.modulePrefix;
  podModulePrefix = config.podModulePrefix;
  Resolver = Resolver;
}
// END-SNIPPET

loadInitializers(App, config.modulePrefix);

registerWarnHandler(function (message, { id }, next) {
  if (id !== 'ember-test-selectors.empty-tag-name') {
    next(...arguments);
  }
});
