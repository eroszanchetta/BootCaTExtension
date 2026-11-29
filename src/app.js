import { initWorkspace } from './workspace-controller.js';
import { workspaceServices } from './workspace-services.js';

initWorkspace({
  root: document,
  view: window,
  browserNavigator: navigator,
  urlAPI: URL,
  services: workspaceServices,
});
