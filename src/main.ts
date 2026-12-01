import { bindGlobalEvents, main } from './app/boot.js';
import { wire } from './app/wiring.js';
import './app/test-hooks.js';

wire();
bindGlobalEvents();
main();
