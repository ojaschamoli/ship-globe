import { start } from './app';
import { watchErrors } from './errors';

/** Written in index.html, so that it also works when the rest of the page did not arrive. */
declare function stopLoading(title: string, text: string, again?: boolean): void;

watchErrors();
const canvas = document.createElement('canvas').getContext('webgl2');
canvas?.getExtension('WEBGL_lose_context')?.loseContext();
if (canvas) void start();
else stopLoading('This browser cannot draw the globe', 'It needs 3D graphics (WebGL 2). Open the link in an up-to-date Chrome.');
