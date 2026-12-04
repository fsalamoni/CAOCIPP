// Carregado antes do pdfjs: o pdfjs tenta desenhar páginas (canvas) e avisa quando não acha as peças.
// O conector só lê o texto; estas cascas calam os avisos sem mudar a extração.
const g = globalThis as any;
for (const nome of ['DOMMatrix', 'ImageData', 'Path2D']) if (!g[nome]) g[nome] = class {};
