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

// Function to get current node info
function getNodeInfo() {
  const selection = figma.currentPage.selection;

  if (selection.length === 0) {
    return null;
  }

  const node = selection[0];
  const info: any = {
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
  if (node.type === "FRAME" || node.type === "COMPONENT" || node.type === "INSTANCE") {
    const layoutNode = node as FrameNode | ComponentNode | InstanceNode;
    info.isFrame = true;
    info.paddingTop = layoutNode.paddingTop;
    info.paddingRight = layoutNode.paddingRight;
    info.paddingBottom = layoutNode.paddingBottom;
    info.paddingLeft = layoutNode.paddingLeft;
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
          node.strokeWeight = 2;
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
        node.fills = [{ type: "SOLID", color: { r: 0.667, g: 0.667, b: 0.667 } }];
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

      const newColor =
        msg.direction === "up"
          ? lightenColor(fill.color, 0.05)
          : darkenColor(fill.color, 0.05);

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
        layoutNode.paddingBottom = Math.max(0, layoutNode.paddingBottom - amount);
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
  }
};
