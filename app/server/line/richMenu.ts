export type RichMenuActionInput = {
  label?: unknown;
  type?: unknown;
  value?: unknown;
};

export type RichMenuAction = {
  label: string;
  type: "none" | "message" | "uri";
  value: string;
};

export type ImageMetadata = {
  mime: "image/png" | "image/jpeg";
  width: number;
  height: number;
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function uint32(bytes: Uint8Array, offset: number): number {
  return (((bytes[offset] << 24) >>> 0) + (bytes[offset + 1] << 16) + (bytes[offset + 2] << 8) + bytes[offset + 3]) >>> 0;
}

function inspectPng(bytes: Uint8Array): ImageMetadata | null {
  if (bytes.length < 45 || !PNG_SIGNATURE.every((value, index) => bytes[index] === value)) return null;
  let offset = 8;
  let width = 0;
  let height = 0;
  let sawIhdr = false;
  let sawIend = false;
  while (offset + 12 <= bytes.length) {
    const length = uint32(bytes, offset);
    if (length > bytes.length - offset - 12) return null;
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (!sawIhdr) {
      if (type !== "IHDR" || length !== 13) return null;
      width = uint32(bytes, offset + 8);
      height = uint32(bytes, offset + 12);
      sawIhdr = width > 0 && height > 0;
    }
    offset += length + 12;
    if (type === "IEND") {
      sawIend = length === 0;
      break;
    }
  }
  return sawIhdr && sawIend ? { mime: "image/png", width, height } : null;
}

function inspectJpeg(bytes: Uint8Array): ImageMetadata | null {
  if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8
    || bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) return null;
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset++];
    if (marker === 0xd9 || marker === 0xda || marker === undefined) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) return null;
    const length = (bytes[offset] << 8) | bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length) return null;
    if (JPEG_SOF.has(marker)) {
      if (length < 7) return null;
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
      return width > 0 && height > 0 ? { mime: "image/jpeg", width, height } : null;
    }
    offset += length;
  }
  return null;
}

export function inspectRichMenuImage(bytes: Uint8Array): ImageMetadata | null {
  return inspectPng(bytes) ?? inspectJpeg(bytes);
}

function textLength(value: string): number {
  return Array.from(value).length;
}

export function parseRichMenuActions(value: unknown): RichMenuAction[] {
  if (!Array.isArray(value) || value.length !== 3) throw new Error("actions_invalid");
  const actions = value.map((raw): RichMenuAction => {
    if (!raw || typeof raw !== "object") throw new Error("actions_invalid");
    const input = raw as RichMenuActionInput;
    const label = typeof input.label === "string" ? input.label.trim() : "";
    const type = input.type;
    const actionValue = typeof input.value === "string" ? input.value.trim() : "";
    if (label && textLength(label) > 20) throw new Error("action_label_too_long");
    if (type === "none") return { label, type, value: "" };
    if (type === "message") {
      if (!actionValue || textLength(actionValue) > 300) throw new Error("message_invalid");
      return { label, type, value: actionValue };
    }
    if (type === "uri") {
      if (!actionValue || textLength(actionValue) > 1000) throw new Error("uri_invalid");
      let parsed: URL;
      try { parsed = new URL(actionValue); }
      catch { throw new Error("uri_invalid"); }
      if (!["http:", "https:", "line:", "tel:"].includes(parsed.protocol)) throw new Error("uri_invalid");
      return { label, type, value: parsed.toString() };
    }
    throw new Error("action_type_invalid");
  });
  if (!actions.some((action) => action.type !== "none")) throw new Error("action_required");
  return actions;
}

export function buildThreeColumnRichMenu(
  width: number,
  height: number,
  actions: RichMenuAction[],
  name: string,
  chatBarText: string,
) {
  const areas = actions.flatMap((action, index) => {
    if (action.type === "none") return [];
    const x = Math.floor((width * index) / 3);
    const right = Math.floor((width * (index + 1)) / 3);
    const lineAction = action.type === "message"
      ? { type: "message", ...(action.label ? { label: action.label } : {}), text: action.value }
      : { type: "uri", ...(action.label ? { label: action.label } : {}), uri: action.value };
    return [{ bounds: { x, y: 0, width: right - x, height }, action: lineAction }];
  });
  return { size: { width, height }, selected: true, name, chatBarText, areas };
}
