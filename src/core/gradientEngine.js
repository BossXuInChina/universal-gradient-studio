/**
 * Universal Gradient Code Studio — Standalone Core AST & Handoff Engine
 * Zero external dependencies; portable to any browser or downstream preview host.
 */

export const CARRIER_ARCHETYPES = [
  { id: 'surface', name: '容器表面背景', desc: 'Surface / Card / Panel' },
  { id: 'isolated-opacity', name: '独立透明度背景层', desc: '::before 隔离透明度' },
  { id: 'border-ring', name: '渐变细描边环', desc: '::after mask-composite' },
  { id: 'text-clip', name: '文字渐变裁切', desc: 'background-clip: text' },
  { id: 'icon-mask', name: '矢量图标渐变', desc: 'SVG / Icon Mask' },
  { id: 'spotlight', name: '内容跟随高光光斑', desc: '自动追踪高亮文本中心' }
];

export function cleanNum(n, digits = 2) {
  if (!Number.isFinite(n)) return 0;
  return Number(Number(n).toFixed(digits));
}

export function splitCss(value, separator = ',') {
  const parts = [];
  let depth = 0, quote = '', start = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '\\') { i++; continue; }
    if (quote) { if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (!depth && (separator === ' ' ? /\s/.test(ch) : ch === separator)) {
      const part = value.slice(start, i).trim();
      if (part) parts.push(part);
      start = i + 1;
    }
  }
  const tail = value.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

export function parseAnyColor(raw) {
  if (!raw) return null;
  const value = raw.trim();
  if (value.toLowerCase() === 'transparent') {
    return { hex: '#FFFFFF', r: 255, g: 255, b: 255, alpha: 0, source: 'transparent' };
  }
  let r = 0, g = 0, b = 0, alpha = 1;
  const hexMatch = value.match(/^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i);
  const rgbMatch = value.match(/^rgba?\((.*)\)$/i);
  if (hexMatch) {
    let d = hexMatch[1];
    if (d.length === 3 || d.length === 4) d = [...d].map(c => c + c).join('');
    r = parseInt(d.slice(0, 2), 16);
    g = parseInt(d.slice(2, 4), 16);
    b = parseInt(d.slice(4, 6), 16);
    if (d.length === 8) alpha = parseInt(d.slice(6, 8), 16) / 255;
  } else if (rgbMatch && !/var|calc|from/i.test(rgbMatch[1])) {
    const parts = rgbMatch[1].trim().split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const parseCh = (s) => s.endsWith('%') ? Math.round(parseFloat(s) * 255 / 100) : Math.round(parseFloat(s));
    r = parseCh(parts[0]); g = parseCh(parts[1]); b = parseCh(parts[2]);
    if (parts[3] !== undefined) {
      alpha = parseFloat(parts[3]) / (parts[3].endsWith('%') ? 100 : 1);
    }
  } else if (typeof document !== 'undefined' && typeof CSS !== 'undefined' && CSS.supports('color', value)) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = value;
    ctx.fillRect(0, 0, 1, 1);
    const data = ctx.getImageData(0, 0, 1, 1).data;
    r = data[0]; g = data[1]; b = data[2]; alpha = data[3] / 255;
  } else {
    return null;
  }
  if ([r, g, b, alpha].some(n => !Number.isFinite(n))) return null;
  r = Math.min(255, Math.max(0, r));
  g = Math.min(255, Math.max(0, g));
  b = Math.min(255, Math.max(0, b));
  alpha = Math.min(1, Math.max(0, alpha));
  const hex = '#' + [r, g, b].map(n => n.toString(16).padStart(2, '0')).join('').toUpperCase();
  return { hex, r, g, b, alpha: cleanNum(alpha, 4), source: value };
}

export function formatStopColor(stop, syntax = 'modern-rgb') {
  if (syntax === 'preserve' && stop.color === stop.originalColor && Math.abs(stop.alpha - stop.originalAlpha) < 0.0001 && stop.sourceColor) {
    return stop.sourceColor;
  }
  const c = parseAnyColor(stop.color) || { r: 255, g: 255, b: 255, hex: '#FFFFFF' };
  const a = cleanNum(stop.alpha, 4);
  if (syntax === 'legacy-rgba') return `rgba(${c.r}, ${c.g}, ${c.b}, ${a})`;
  if (syntax === 'hex8') {
    if (a >= 0.9999) return c.hex;
    const alphaHex = Math.round(a * 255).toString(16).padStart(2, '0').toUpperCase();
    return `${c.hex}${alphaHex}`;
  }
  return `rgb(${c.r} ${c.g} ${c.b} / ${cleanNum(a * 100, 2)}%)`;
}

export function parseDimToken(raw, fallbackUnit = '%') {
  if (!raw) return { value: 50, unit: fallbackUnit };
  const str = raw.trim();
  const plain = str.match(/^(-?\d*\.?\d+)(px|%|deg|cqw|cqh|rem|em)?$/i);
  if (plain) return { value: cleanNum(parseFloat(plain[1]), 4), unit: plain[2] || fallbackUnit };
  const calcCoeff = str.match(/^calc\(\s*(-?\d*\.?\d+)\s*\*([\s\S]+)\)$/i);
  if (calcCoeff) {
    const rhs = calcCoeff[2].trim();
    const isRefCanvasCalc = /100cqw\s*\/|100cqh\s*\//i.test(rhs);
    return {
      value: cleanNum(parseFloat(calcCoeff[1]), 4),
      unit: 'px',
      ...(isRefCanvasCalc ? {} : { calcTemplate: `* ${rhs}` })
    };
  }
  return { value: 50, unit: fallbackUnit };
}

export function parseGradientCssToLayers(cssInput, layerNames = []) {
  let cleaned = cssInput.trim();
  if (cleaned.includes('{') && cleaned.includes('}')) {
    const blockMatch = cleaned.match(/\{([\s\S]*)\}/);
    if (blockMatch) cleaned = blockMatch[1].trim();
  }
  if (cleaned.includes(';')) {
    const decls = cleaned.split(';').map(s => s.trim()).filter(Boolean);
    const gradDecl = decls.find(d => /gradient\(/i.test(d));
    if (gradDecl) cleaned = gradDecl;
  }
  const propMatch = cleaned.match(/^(?:--[\w-]+|background(?:-image)?)\s*:\s*([\s\S]+?)\s*;?$/i);
  if (propMatch) cleaned = propMatch[1].trim();

  const rawLayers = splitCss(cleaned, ',');
  const layers = [];

  for (let idx = 0; idx < rawLayers.length; idx++) {
    const raw = rawLayers[idx];
    const fnMatch = raw.match(/^(repeating-)?(linear|radial|conic)-gradient\(([\s\S]*)\)$/i);
    if (!fnMatch) continue;
    const kind = fnMatch[2].toLowerCase();
    const args = splitCss(fnMatch[3], ',');
    if (args.length < 2) continue;

    let firstArg = args[0].trim();
    let colorSpace = '';
    const spaceMatch = firstArg.match(/\b(in\s+(?:oklch|oklab|srgb-linear|srgb|hsl|hwb))\b/i);
    if (spaceMatch) {
      colorSpace = spaceMatch[1].toLowerCase();
      firstArg = firstArg.replace(spaceMatch[0], '').trim();
    }

    const isFirstStop = (() => {
      const words = splitCss(firstArg, ' ');
      for (let e = words.length; e > 0; e--) {
        if (parseAnyColor(words.slice(0, e).join(' '))) return true;
      }
      return false;
    })();

    let geometryStr = '';
    if (!isFirstStop) {
      geometryStr = firstArg;
      args.shift();
    } else if (spaceMatch) {
      args.shift();
    }

    const stops = [];
    args.forEach((stopRaw, sIdx) => {
      const words = splitCss(stopRaw, ' ');
      let parsedColor = null, colorEnd = 0;
      for (let e = words.length; e > 0; e--) {
        const candidate = words.slice(0, e).join(' ');
        const c = parseAnyColor(candidate);
        if (c) { parsedColor = c; colorEnd = e; break; }
      }
      if (!parsedColor) return;
      const posTokens = words.slice(colorEnd);
      const pos = posTokens.length
        ? parseDimToken(posTokens[0], '%').value
        : cleanNum((sIdx / Math.max(1, args.length - 1)) * 100, 2);
      stops.push({
        color: parsedColor.hex,
        alpha: cleanNum(parsedColor.alpha, 4),
        originalColor: parsedColor.hex,
        originalAlpha: cleanNum(parsedColor.alpha, 4),
        sourceColor: parsedColor.source,
        position: pos
      });
    });

    if (stops.length < 2) continue;

    const layer = {
      id: `layer-${idx + 1}`,
      name: layerNames[idx] || `图层 ${idx + 1}`,
      enabled: true,
      colorSpace,
      repeating: Boolean(fnMatch[1]),
      type: 'radial-circle',
      angle: 135,
      shape: 'circle',
      radiusX: { value: 60, unit: 'px' },
      radiusY: { value: 60, unit: '%' },
      centerX: { value: 50, unit: '%' },
      centerY: { value: 50, unit: '%' },
      stops
    };

    if (kind === 'linear') {
      layer.type = 'linear';
      const degMatch = geometryStr.match(/(-?\d*\.?\d+)deg/i);
      if (degMatch) layer.angle = cleanNum(parseFloat(degMatch[1]), 1);
      else if (/to\s+right/i.test(geometryStr)) layer.angle = 90;
      else if (/to\s+left/i.test(geometryStr)) layer.angle = 270;
      else if (/to\s+top/i.test(geometryStr)) layer.angle = 0;
      else layer.angle = 180;
    } else if (kind === 'conic') {
      layer.type = 'conic';
      const fromMatch = geometryStr.match(/from\s+(-?\d*\.?\d+)deg/i);
      layer.angle = fromMatch ? cleanNum(parseFloat(fromMatch[1]), 1) : 0;
      const atMatch = geometryStr.match(/\bat\s+(.+)$/i);
      if (atMatch) {
        const coords = splitCss(atMatch[1], ' ');
        if (coords[0]) layer.centerX = parseDimToken(coords[0], '%');
        if (coords[1]) layer.centerY = parseDimToken(coords[1], '%');
      }
    } else {
      const atParts = geometryStr.split(/\bat\b/i);
      const shapeSizePart = (atParts[0] || '').trim();
      const centerPart = (atParts[1] || '').trim();
      const shapeTokens = splitCss(shapeSizePart, ' ');
      let shape = 'circle';
      if (shapeTokens[0] === 'circle' || shapeTokens[0] === 'ellipse') {
        shape = shapeTokens.shift();
      } else if (shapeTokens.length >= 2) {
        shape = 'ellipse';
      }
      layer.shape = shape;
      layer.type = shape === 'circle' ? 'radial-circle' : 'radial-ellipse';
      if (shape === 'circle') {
        layer.radiusX = shapeTokens[0] ? parseDimToken(shapeTokens[0], 'px') : { value: 80, unit: 'px' };
        layer.radiusY = { ...layer.radiusX };
      } else {
        layer.radiusX = shapeTokens[0] ? parseDimToken(shapeTokens[0], '%') : { value: 60, unit: '%' };
        layer.radiusY = shapeTokens[1] ? parseDimToken(shapeTokens[1], '%') : { value: 80, unit: '%' };
      }
      if (centerPart) {
        const centerTokens = splitCss(centerPart, ' ');
        if (centerTokens[0]) layer.centerX = parseDimToken(centerTokens[0], '%');
        if (centerTokens[1]) layer.centerY = parseDimToken(centerTokens[1], '%');
      }
    }
    layers.push(layer);
  }
  return layers;
}

export function formatDimCss(dim, axis, refCanvas, forExport = true) {
  const val = cleanNum(dim.value, 4);
  if (dim.calcTemplate) {
    return `calc(${val} ${dim.calcTemplate})`;
  }
  if (refCanvas && refCanvas.enabled && dim.unit === 'px' && forExport) {
    const w = Math.max(1, refCanvas.width || 420);
    const h = Math.max(1, refCanvas.height || 784);
    if (axis === 'radius') return `calc(${val} * ((100cqw / ${w} + 100cqh / ${h}) / 2))`;
    if (axis === 'x') return `calc(${val} * 100cqw / ${w})`;
    if (axis === 'y') return `calc(${val} * 100cqh / ${h})`;
  }
  return `${val}${dim.unit}`;
}

export function compileLayerGeometry(layer, refCanvas = null, forExport = true) {
  const space = layer.colorSpace ? ` ${layer.colorSpace}` : '';
  if (layer.type === 'linear') return `${cleanNum(layer.angle, 1)}deg${space}`;
  if (layer.type === 'conic') {
    const cx = formatDimCss(layer.centerX, 'x', refCanvas, forExport);
    const cy = formatDimCss(layer.centerY, 'y', refCanvas, forExport);
    return `from ${cleanNum(layer.angle, 1)}deg at ${cx} ${cy}${space}`;
  }
  const cx = formatDimCss(layer.centerX, 'x', refCanvas, forExport);
  const cy = formatDimCss(layer.centerY, 'y', refCanvas, forExport);
  if (layer.type === 'radial-circle') {
    const r = formatDimCss(layer.radiusX, 'radius', refCanvas, forExport);
    return `circle ${r} at ${cx} ${cy}${space}`;
  }
  const rx = formatDimCss(layer.radiusX, 'x', refCanvas, forExport);
  const ry = formatDimCss(layer.radiusY, 'y', refCanvas, forExport);
  return `ellipse ${rx} ${ry} at ${cx} ${cy}${space}`;
}

export function compileLayerCss(layer, options = {}) {
  const { syntax = 'modern-rgb', refCanvas = null, forExport = true } = options;
  const fn = layer.type === 'linear' ? 'linear-gradient'
    : layer.type === 'conic' ? 'conic-gradient'
    : 'radial-gradient';
  const geo = compileLayerGeometry(layer, refCanvas, forExport);
  const stopsStr = layer.stops.map(s => `${formatStopColor(s, syntax)} ${cleanNum(s.position, 2)}%`).join(', ');
  return `${layer.repeating ? 'repeating-' : ''}${fn}(${geo}, ${stopsStr})`;
}

export function compileAllLayersCss(layers, options = {}) {
  const { soloIndex = null, annotated = false, indent = '  ' } = options;
  const activeLayers = layers.filter((l, idx) => soloIndex !== null ? idx === soloIndex : l.enabled);
  if (!activeLayers.length) return 'none';
  if (!annotated) return activeLayers.map(l => compileLayerCss(l, options)).join(', ');
  return activeLayers.map((l, i) => {
    const comment = `${indent}/* Layer ${i + 1}: ${l.name || l.type} */\n`;
    return `${comment}${indent}${compileLayerCss(l, options)}`;
  }).join(',\n');
}
