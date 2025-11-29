// This plugin allows quick stroke and fill editing with keyboard shortcuts

figma.showUI(__html__, { width: 350, height: 300 });

// Utility function to convert RGB to hex
function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => {
    const hex = Math.round(n * 255).toString(16);
    return hex.length === 1 ? "0" + hex : hex;
  };
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// Utility function to lighten a color
function lightenColor(color: RGB, amount: number = 0.1): RGB {
  return {
    r: Math.min(1, color.r + amount),
    g: Math.min(1, color.g + amount),
    b: Math.min(1, color.b + amount),
  };
}

// Utility function to darken a color
function darkenColor(color: RGB, amount: number = 0.1): RGB {
  return {
    r: Math.max(0, color.r - amount),
    g: Math.max(0, color.g - amount),
    b: Math.max(0, color.b - amount),
  };
}

// Convert RGB to HSL
function rgbToHsl(color: RGB): { h: number; s: number; l: number } {
  const r = color.r;
  const g = color.g;
  const b = color.b;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      case b:
        h = ((r - g) / d + 4) / 6;
        break;
    }
  }

  return { h, s, l };
}

// Convert HSL to RGB
function hslToRgb(h: number, s: number, l: number): RGB {
  let r, g, b;

  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p: number, q: number, t: number) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };

    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;

    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }

  return { r, g, b };
}

// Shift hue while maintaining saturation and lightness
function shiftHue(color: RGB, amount: number): RGB {
  const hsl = rgbToHsl(color);
  let newHue = hsl.h + amount;

  // Wrap around the hue circle (0-1 range)
  if (newHue > 1) newHue -= 1;
  if (newHue < 0) newHue += 1;

  return hslToRgb(newHue, hsl.s, hsl.l);
}

interface SelectionInfo {
  name: string;
  type: NodeType;
  fill: null | string;
  stroke: null | string;
  isFrame: boolean;
  paddingTop: null | number;
  paddingRight: null | number;
  paddingBottom: null | number;
  paddingLeft: null | number;
  hasRadius: boolean;
  cornerRadius: null | number;
}

// Function to get current node info
function getNodeInfo() {
  const selection = figma.currentPage.selection;

  if (selection.length === 0) {
    return null;
  }

  const node = selection[0];
  const info: SelectionInfo = {
    name: node.name,
    type: node.type,
    fill: null,
    stroke: null,
    isFrame: false,
    paddingTop: null,
    paddingRight: null,
    paddingBottom: null,
    paddingLeft: null,
    hasRadius: false,
    cornerRadius: null,
  };

  // Get first fill
  if ("fills" in node && Array.isArray(node.fills) && node.fills.length > 0) {
    const fill = node.fills[0];
    if (fill.type === "SOLID") {
      info.fill = rgbToHex(fill.color.r, fill.color.g, fill.color.b);
    }
  }

  // Get first stroke
  if (
    "strokes" in node &&
    Array.isArray(node.strokes) &&
    node.strokes.length > 0
  ) {
    const stroke = node.strokes[0];
    if (stroke.type === "SOLID") {
      info.stroke = rgbToHex(stroke.color.r, stroke.color.g, stroke.color.b);
    }
  }

  // Get padding if it's a frame or component (supports auto layout)
  if (
    node.type === "FRAME" ||
    node.type === "COMPONENT" ||
    node.type === "INSTANCE"
  ) {
    const layoutNode = node as FrameNode | ComponentNode | InstanceNode;
    info.isFrame = true;
    info.paddingTop = layoutNode.paddingTop;
    info.paddingRight = layoutNode.paddingRight;
    info.paddingBottom = layoutNode.paddingBottom;
    info.paddingLeft = layoutNode.paddingLeft;
  }

  // Get corner radius if the node supports it
  if ("cornerRadius" in node) {
    info.hasRadius = true;
    // Handle mixed corner radius (figma.mixed symbol)
    if (typeof node.cornerRadius === "number") {
      info.cornerRadius = node.cornerRadius;
    } else {
      // If mixed, get the first corner radius as reference
      if ("topLeftRadius" in node) {
        info.cornerRadius = node.topLeftRadius;
      } else {
        info.cornerRadius = 0;
      }
    }
  }

  return info;
}

// Function to send node info to UI
function updateUI() {
  figma.ui.postMessage({ type: "node-info", data: getNodeInfo() });
}

// Listen for selection changes
figma.on("selectionchange", updateUI);

// Send initial node info
updateUI();

// Handle messages from UI
figma.ui.onmessage = (msg: {
  type: string;
  direction?: string;
  wasInMode?: boolean;
}) => {
  if (msg.type === "close-plugin") {
    figma.closePlugin();
    return;
  }

  const selection = figma.currentPage.selection;

  if (selection.length === 0) {
    figma.notify("Please select a node first");
    return;
  }

  const nodes = selection;

  if (msg.type === "add-stroke") {
    nodes.forEach((node) => {
      if (!("strokes" in node)) return;

      // If already in stroke mode, remove the stroke
      if (msg.wasInMode) {
        node.strokes = [];
      } else if (!Array.isArray(node.strokes) || node.strokes.length === 0) {
        // Only add stroke if it doesn't exist
        node.strokes = [
          { type: "SOLID", color: { r: 0.667, g: 0.667, b: 0.667 } },
        ];
        if ("strokeWeight" in node) {
          node.strokeWeight = 1;
        }
      }
    });

    figma.notify(
      msg.wasInMode
        ? `Stroke removed (${nodes.length} nodes)`
        : `Stroke added (${nodes.length} nodes)`
    );
    updateUI();
  } else if (msg.type === "add-fill") {
    nodes.forEach((node) => {
      if (!("fills" in node)) return;

      // If already in fill mode, remove the fill
      if (msg.wasInMode) {
        node.fills = [];
      } else if (!Array.isArray(node.fills) || node.fills.length === 0) {
        // Only add fill if it doesn't exist
        node.fills = [
          { type: "SOLID", color: { r: 0.667, g: 0.667, b: 0.667 } },
        ];
      }
    });

    figma.notify(
      msg.wasInMode
        ? `Fill removed (${nodes.length} nodes)`
        : `Fill added (${nodes.length} nodes)`
    );
    updateUI();
  } else if (msg.type === "adjust-stroke") {
    nodes.forEach((node) => {
      if (
        !("strokes" in node) ||
        !Array.isArray(node.strokes) ||
        node.strokes.length === 0
      )
        return;

      const stroke = node.strokes[0];
      if (stroke.type !== "SOLID") return;

      const newColor =
        msg.direction === "up"
          ? lightenColor(stroke.color, 0.05)
          : darkenColor(stroke.color, 0.05);

      node.strokes = [{ type: "SOLID", color: newColor }];
    });

    updateUI();
  } else if (msg.type === "adjust-fill") {
    nodes.forEach((node) => {
      if (
        !("fills" in node) ||
        !Array.isArray(node.fills) ||
        node.fills.length === 0
      )
        return;

      const fill = node.fills[0];
      if (fill.type !== "SOLID") return;

      let newColor: RGB;

      if (msg.direction === "up") {
        newColor = lightenColor(fill.color, 0.05);
      } else if (msg.direction === "down") {
        newColor = darkenColor(fill.color, 0.05);
      } else if (msg.direction === "right") {
        // Shift hue to the right (positive direction on color wheel)
        newColor = shiftHue(fill.color, 0.05); // 5% of hue circle (about 18 degrees)
      } else if (msg.direction === "left") {
        // Shift hue to the left (negative direction on color wheel)
        newColor = shiftHue(fill.color, -0.05);
      } else {
        return;
      }

      node.fills = [{ type: "SOLID", color: newColor }];
    });

    updateUI();
  } else if (msg.type === "adjust-padding") {
    nodes.forEach((node) => {
      if (
        node.type !== "FRAME" &&
        node.type !== "COMPONENT" &&
        node.type !== "INSTANCE"
      )
        return;

      const layoutNode = node as FrameNode | ComponentNode | InstanceNode;
      const amount = 4; // Adjust by 4px each time

      if (msg.direction === "up") {
        // Increase vertical padding
        layoutNode.paddingTop += amount;
        layoutNode.paddingBottom += amount;
      } else if (msg.direction === "down") {
        // Decrease vertical padding
        layoutNode.paddingTop = Math.max(0, layoutNode.paddingTop - amount);
        layoutNode.paddingBottom = Math.max(
          0,
          layoutNode.paddingBottom - amount
        );
      } else if (msg.direction === "right") {
        // Increase horizontal padding
        layoutNode.paddingLeft += amount;
        layoutNode.paddingRight += amount;
      } else if (msg.direction === "left") {
        // Decrease horizontal padding
        layoutNode.paddingLeft = Math.max(0, layoutNode.paddingLeft - amount);
        layoutNode.paddingRight = Math.max(0, layoutNode.paddingRight - amount);
      }
    });

    updateUI();
  } else if (msg.type === "adjust-radius") {
    nodes.forEach((node) => {
      if (!("cornerRadius" in node)) return;

      const amount = 2; // Adjust by 2px each time

      // Get current radius - handle both uniform and mixed corner radii
      let currentRadius: number;
      if (typeof node.cornerRadius === "number") {
        currentRadius = node.cornerRadius;
      } else if ("topLeftRadius" in node) {
        // If mixed, use topLeftRadius as reference
        currentRadius = node.topLeftRadius;
      } else {
        currentRadius = 0;
      }

      let newRadius: number;
      if (msg.direction === "up" || msg.direction === "right") {
        newRadius = currentRadius + amount;
      } else if (msg.direction === "down" || msg.direction === "left") {
        newRadius = Math.max(0, currentRadius - amount);
      } else {
        return;
      }

      // Set all corner radii to the same value (unifies mixed radii)
      if ("topLeftRadius" in node) {
        node.topLeftRadius = newRadius;
        node.topRightRadius = newRadius;
        node.bottomLeftRadius = newRadius;
        node.bottomRightRadius = newRadius;
      }
    });

    updateUI();
  }
};
